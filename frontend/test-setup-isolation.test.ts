import { afterAll, describe, expect, it, vi } from 'vitest';

const originalDocument = globalThis.Document;
const originalShadowRoot = globalThis.ShadowRoot;

describe.sequential('test-setup 全局桩', () => {
  it('为每个测试注入 Document/ShadowRoot 占位类', () => {
    expect(typeof Document).toBe('function');
    expect(typeof ShadowRoot).toBe('function');
  });

  it('afterEach 清理测试内新增的全局桩', () => {
    vi.stubGlobal('__testSetupLeakProbe', true);
    expect((globalThis as Record<string, unknown>).__testSetupLeakProbe).toBe(true);
  });

  it('下一个测试看不到上一个测试的全局桩', () => {
    expect((globalThis as Record<string, unknown>).__testSetupLeakProbe).toBeUndefined();
  });

  afterAll(() => {
    expect(globalThis.Document).toBe(originalDocument);
    expect(globalThis.ShadowRoot).toBe(originalShadowRoot);
  });
});
