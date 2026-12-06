import { beforeEach, vi } from 'vitest';

beforeEach(() => {
  if (typeof Document === 'undefined') {
    vi.stubGlobal('Document', class {});
  }
  if (typeof ShadowRoot === 'undefined') {
    vi.stubGlobal('ShadowRoot', class {});
  }
});
