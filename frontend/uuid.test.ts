import { afterEach, describe, expect, it, vi } from 'vitest';
import { createUuid } from './src/utils/uuid';

const UUID_V4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('createUuid', () => {
  it('优先使用原生 randomUUID', () => {
    vi.stubGlobal('crypto', { randomUUID: () => 'native-id' });
    expect(createUuid()).toBe('native-id');
  });

  it('缺少 randomUUID 时用 getRandomValues 生成 RFC 4122 v4 UUID', () => {
    vi.stubGlobal('crypto', {
      getRandomValues: (target: Uint8Array) => {
        target.fill(0);
        return target;
      }
    });
    expect(createUuid()).toBe('00000000-0000-4000-8000-000000000000');
  });

  it('Web Crypto 完全不可用时仍返回 v4 格式而不是抛错', () => {
    vi.stubGlobal('crypto', undefined);
    expect(createUuid()).toMatch(UUID_V4);
  });
});
