interface RateBucket {
  failures: number[];
  successes: number[];
  /** 已通过检查、但尚未落账的并发尝试；用于避免异步校验期间突破上限。 */
  pending: number[];
  lockedUntil: number;
}

export interface AuthRateLimitCheck {
  readonly allowed: boolean;
  readonly retryAfterSec: number;
}

export interface AuthRateLimiter {
  /** 同步检查并预占一次尝试；允许时写入 pending，结果落账后由 record* / cancel* 释放。 */
  beginAttempt(ip: string, username?: string): AuthRateLimitCheck;
  recordFailure(ip: string, username?: string): void;
  /** 记录一次成功操作，用于给开放注册等成功路径独立封顶（不复用失败桶、不被成功清零）。 */
  recordSuccess(ip: string, username?: string): void;
  /** 释放一次预占但不计入失败/成功（用于双桶检查失败或异常退出）。 */
  cancelAttempt(ip: string, username?: string): void;
  reset(ip: string, username?: string): void;
}

export interface AuthRateLimiterOptions {
  readonly maxAttempts?: number;
  readonly windowMs?: number;
  readonly lockMs?: number;
  readonly now?: () => number;
}

/**
 * 登录/注册失败滑窗限流器（按 IP 与 IP+用户名 双维度计数，防暴力破解）。
 */
export function createAuthRateLimiter(options: AuthRateLimiterOptions = {}): AuthRateLimiter {
  const maxAttempts = options.maxAttempts ?? 5;
  const windowMs = options.windowMs ?? 15 * 60_000;
  const lockMs = options.lockMs ?? 15 * 60_000;
  const nowFn = options.now ?? (() => Date.now());
  const buckets = new Map<string, RateBucket>();

  function keysFor(ip: string, username?: string): string[] {
    const cleanIp = ip.trim() || 'unknown';
    const keys = [`ip:${cleanIp}`];
    const cleanUser = username?.trim().toLowerCase();
    if (cleanUser) {
      keys.push(`acct:${cleanIp}::${cleanUser}`);
    }
    return keys;
  }

  function pruneBucket(key: string, now: number): RateBucket | null {
    const bucket = buckets.get(key);
    if (!bucket) {
      return null;
    }
    bucket.failures = bucket.failures.filter((ts) => now - ts < windowMs);
    bucket.successes = bucket.successes.filter((ts) => now - ts < windowMs);
    bucket.pending = bucket.pending.filter((ts) => now - ts < windowMs);
    if (
      bucket.lockedUntil <= now &&
      bucket.failures.length === 0 &&
      bucket.successes.length === 0 &&
      bucket.pending.length === 0
    ) {
      buckets.delete(key);
      return null;
    }
    return bucket;
  }

  function cleanup(now: number): void {
    if (buckets.size < 256) {
      return;
    }
    for (const key of buckets.keys()) {
      pruneBucket(key, now);
    }
  }

  function emptyBucket(): RateBucket {
    return { failures: [], successes: [], pending: [], lockedUntil: 0 };
  }

  function consumePending(bucket: RateBucket): void {
    bucket.pending.shift();
  }

  /**
   * 原子地检查多个桶并预占额度。
   * 关键点：在返回 allowed 之前同步写入 pending，异步 scrypt 期间到达的请求会看到这些在途额度。
   */
  function beginForKeys(keys: readonly string[]): AuthRateLimitCheck {
    const now = nowFn();
    let retryAt = 0;
    for (const key of keys) {
      const bucket = pruneBucket(key, now);
      if (!bucket) {
        continue;
      }
      if (bucket.lockedUntil > now) {
        retryAt = Math.max(retryAt, bucket.lockedUntil);
      }
      const attempts = bucket.failures.length + bucket.successes.length + bucket.pending.length;
      if (attempts >= maxAttempts) {
        const oldest = Math.min(...bucket.failures, ...bucket.successes, ...bucket.pending);
        retryAt = Math.max(retryAt, oldest + windowMs);
      }
    }
    if (retryAt > now) {
      return {
        allowed: false,
        retryAfterSec: Math.max(1, Math.ceil((retryAt - now) / 1000))
      };
    }
    for (const key of keys) {
      const bucket = pruneBucket(key, now) ?? emptyBucket();
      bucket.pending.push(now);
      buckets.set(key, bucket);
    }
    return { allowed: true, retryAfterSec: 0 };
  }

  return {
    beginAttempt(ip: string, username?: string): AuthRateLimitCheck {
      return beginForKeys(keysFor(ip, username));
    },

    recordFailure(ip: string, username?: string): void {
      const now = nowFn();
      cleanup(now);
      for (const key of keysFor(ip, username)) {
        const bucket = pruneBucket(key, now) ?? emptyBucket();
        consumePending(bucket);
        bucket.failures.push(now);
        if (bucket.failures.length >= maxAttempts) {
          bucket.lockedUntil = now + lockMs;
        }
        buckets.set(key, bucket);
      }
    },

    recordSuccess(ip: string, username?: string): void {
      const now = nowFn();
      cleanup(now);
      for (const key of keysFor(ip, username)) {
        const bucket = pruneBucket(key, now) ?? emptyBucket();
        consumePending(bucket);
        bucket.successes.push(now);
        if (bucket.successes.length >= maxAttempts) {
          bucket.lockedUntil = Math.max(bucket.lockedUntil, now + lockMs);
        }
        buckets.set(key, bucket);
      }
    },

    cancelAttempt(ip: string, username?: string): void {
      const now = nowFn();
      for (const key of keysFor(ip, username)) {
        const bucket = pruneBucket(key, now);
        if (!bucket) {
          continue;
        }
        consumePending(bucket);
        if (
          bucket.lockedUntil <= now &&
          bucket.failures.length === 0 &&
          bucket.successes.length === 0 &&
          bucket.pending.length === 0
        ) {
          buckets.delete(key);
        }
      }
    },

    reset(ip: string, username?: string): void {
      const now = nowFn();
      for (const key of keysFor(ip, username)) {
        const bucket = pruneBucket(key, now);
        if (!bucket) {
          continue;
        }
        consumePending(bucket);
        bucket.failures = [];
        bucket.successes = [];
        bucket.lockedUntil = 0;
        if (bucket.pending.length === 0) {
          buckets.delete(key);
        }
      }
    }
  };
}
