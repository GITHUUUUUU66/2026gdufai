import { describe, expect, it, vi } from 'vitest';
import type { AppConfig } from '../../src/config/index.ts';
import type { Db } from '../../src/db/client.ts';
import { createAuthRateLimiter } from '../../src/modules/auth/rate-limit.ts';
import { loginWithPassword } from '../../src/modules/auth/service.ts';

vi.mock('../../src/modules/auth/crypto.ts', async (importOriginal) => {
  const original = await importOriginal<typeof import('../../src/modules/auth/crypto.ts')>();
  return {
    ...original,
    verifyPassword: vi.fn(async () => {
      throw new Error('scrypt failed');
    })
  };
});

vi.mock('../../src/modules/auth/repository.ts', async (importOriginal) => {
  const original = await importOriginal<typeof import('../../src/modules/auth/repository.ts')>();
  return {
    ...original,
    findAccountByUsername: vi.fn(() => ({
      userId: 'u_rate_limit',
      username: 'alice',
      nickname: 'Alice',
      passwordHash: 'test-hash',
      role: 'admin' as const,
      disabled: false
    }))
  };
});

describe('登录限流预占释放', () => {
  it('密码校验抛异常时释放本次预占，后续仍可用满 5 次额度', async () => {
    const limiter = createAuthRateLimiter({ maxAttempts: 5, windowMs: 60_000, lockMs: 60_000 });

    await expect(
      loginWithPassword(
        {} as Db,
        {} as AppConfig,
        limiter,
        { username: 'alice', password: 'password123' },
        { ipAddress: '203.0.113.50', userAgent: 'test' }
      )
    ).rejects.toThrow('scrypt failed');

    const attempts = Array.from({ length: 5 }, () => limiter.beginAttempt('203.0.113.50', 'alice'));
    expect(attempts.every((result) => result.allowed)).toBe(true);
    expect(limiter.beginAttempt('203.0.113.50', 'alice')).toMatchObject({ allowed: false });
  });
});
