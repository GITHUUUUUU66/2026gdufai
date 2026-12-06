import { afterEach, beforeEach, vi } from 'vitest';

// 占位类只满足 `typeof Document !== 'undefined'` 的运行时分支。
// 它们不是真实 DOM 构造器，测试不要依赖 `instanceof Document/ShadowRoot`。
class DocumentPlaceholder {}
class ShadowRootPlaceholder {}

beforeEach(() => {
  if (typeof Document === 'undefined') {
    vi.stubGlobal('Document', DocumentPlaceholder);
  }
  if (typeof ShadowRoot === 'undefined') {
    vi.stubGlobal('ShadowRoot', ShadowRootPlaceholder);
  }
});

afterEach(() => {
  vi.unstubAllGlobals();
});
