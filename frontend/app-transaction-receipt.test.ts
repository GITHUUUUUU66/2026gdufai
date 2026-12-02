import { afterEach, expect, it, vi } from 'vitest';
import { setAccessToken } from './src/api/access-token';
import TransactionReceipt from './src/components/TransactionReceipt.vue';
import TransactionsView from './src/views/TransactionsView.vue';
import { mockListTransactions } from './src/mock/db';
import { allNodes, mountUi, visibleText } from './test-support/app-renderer';

afterEach(() => {
  setAccessToken('');
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

it('使用当前 Bearer 令牌获取小票，令牌变化和卸载时释放对象 URL', async () => {
  vi.stubEnv('VITE_USE_MOCK', 'false');
  setAccessToken('example-first');
  const load = vi.fn(async (_url: string, _init: RequestInit) =>
    new Response(new Uint8Array([0x89, 0x50, 0x4e, 0x47]), { headers: { 'content-type': 'image/png' } }));
  vi.stubGlobal('fetch', load);
  const create = vi.spyOn(URL, 'createObjectURL').mockReturnValueOnce('blob:receipt-first').mockReturnValueOnce('blob:receipt-second');
  const revoke = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
  const ui = mountUi(TransactionReceipt, { transactionId: 'tx_example', hasReceipt: true });
  try {
    await vi.waitFor(() => expect(allNodes(ui.root).find(node => node.kind === 'img')?.props.src).toBe('blob:receipt-first'));
    expect(load.mock.calls[0]?.[0]).toBe('/api/transactions/tx_example/receipt');
    expect(new Headers(load.mock.calls[0]?.[1].headers).get('Authorization')).toBe('Bearer example-first');
    setAccessToken('example-second');
    await vi.waitFor(() => expect(allNodes(ui.root).find(node => node.kind === 'img')?.props.src).toBe('blob:receipt-second'));
    expect(new Headers(load.mock.calls[1]?.[1].headers).get('Authorization')).toBe('Bearer example-second');
    expect(revoke).toHaveBeenCalledWith('blob:receipt-first');
    expect(create).toHaveBeenCalledTimes(2);
  } finally {
    ui.unmount();
  }
  expect(revoke.mock.calls).toEqual([['blob:receipt-first'], ['blob:receipt-second']]);
});

it('图片服务返回 404 时展示可读提示', async () => {
  vi.stubEnv('VITE_USE_MOCK', 'false');
  vi.stubGlobal('fetch', vi.fn(async () => Response.json({ error: { code: 'RECEIPT_NOT_FOUND' } }, { status: 404 })));
  const ui = mountUi(TransactionReceipt, { transactionId: 'tx_example', hasReceipt: true });
  try {
    await vi.waitFor(() => expect(visibleText(ui.root)).toContain('原始小票不可用'));
    expect(allNodes(ui.root).some(node => node.kind === 'img')).toBe(false);
  } finally {
    ui.unmount();
  }
});

it('刷新后重新保存令牌会重新加载账单列表', async () => {
  vi.stubEnv('VITE_USE_MOCK', 'false');
  const entries = mockListTransactions({ limit: 1 });
  vi.stubGlobal('fetch', vi.fn(async (url: string, init: RequestInit) => {
    if (url.endsWith('/api/categories')) return Response.json([]);
    if (!new Headers(init.headers).has('Authorization')) {
      return Response.json({ error: { code: 'UNAUTHORIZED', message: '缺少访问令牌' } }, { status: 401 });
    }
    return Response.json(entries);
  }));
  const ui = mountUi(TransactionsView, {});
  try {
    await vi.waitFor(() => expect(visibleText(ui.root)).toContain('缺少访问令牌'));
    setAccessToken('example-token');
    await vi.waitFor(() => expect(visibleText(ui.root)).toContain(entries.items[0]!.merchant));
  } finally {
    ui.unmount();
  }
});
