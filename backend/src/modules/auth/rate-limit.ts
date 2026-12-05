interface RateBucket {
  failures: number[];
  successes: number[];
  lockedUntil: number;
}

export interface AuthRateLimitCheck {
  readonly allowed: boolean;
  readonly retryAfterSec: number;
}

export interface AuthRateLimiter {
  check(ip: string, username?: string): AuthRateLimitCheck;
  recordFailure(ip: string, username?: string): void;
  /** 记录一次成功操作，用于给开放注册等成功路径独立封顶（不复用失败桶、不被成功清零）。 */
  recordSuccess(ip: string, username?: string): void;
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
    if (bucket.lockedUntil <= now && bucket.failures.length === 0 && bucket.successes.length === 0) {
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

  return {
    check(ip: string, username?: string): AuthRateLimitCheck {
      const now = nowFn();
      let maxLockedUntil = 0;
      for (const key of keysFor(ip, username)) {
        const bucket = pruneBucket(key, now);
        if (bucket && bucket.lockedUntil > now && bucket.lockedUntil > maxLockedUntil) {
          maxLockedUntil = bucket.lockedUntil;
        }
      }
      if (maxLockedUntil > now) {
        return {
          allowed: false,
          retryAfterSec: Math.max(1, Math.ceil((maxLockedUntil - now) / 1000))
        };
      }
      return { allowed: true, retryAfterSec: 0 };
    },

    recordFailure(ip: string, username?: string): void {
      const now = nowFn();
      cleanup(now);
      for (const key of keysFor(ip, username)) {
        const bucket = pruneBucket(key, now) ?? { failures: [], successes: [], lockedUntil: 0 };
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
        const bucket = pruneBucket(key, now) ?? { failures: [], successes: [], lockedUntil: 0 };
        bucket.successes.push(now);
        if (bucket.successes.length >= maxAttempts) {
          bucket.lockedUntil = Math.max(bucket.lockedUntil, now + lockMs);
        }
        buckets.set(key, bucket);
      }
    },

    reset(ip: string, username?: string): void {
      const cleanIp = ip.trim() || 'unknown';
      const cleanUser = username?.trim().toLowerCase();
      if (cleanUser) {
        buckets.delete(`acct:${cleanIp}::${cleanUser}`);
      }
      buckets.delete(`ip:${cleanIp}`);
    }
  };
}
