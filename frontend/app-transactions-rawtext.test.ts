import { afterEach, expect, it, vi } from 'vitest';
import { nextTick } from 'vue';
import { getCategories, listTransactions } from './src/api/index';
import { mockListTransactions } from './src/mock/db';
import TransactionsView from './src/views/TransactionsView.vue';
import { allNodes, dispatch, mountUi, visibleText } from './test-support/app-renderer';

vi.mock('./src/api/index', async importOriginal => ({
  ...(await importOriginal<typeof import('./src/api/index')>()),
  getCategories: vi.fn(),
  listTransactions: vi.fn(),
}));

afterEach(() => vi.resetAllMocks());

it('展开账单详情时展示原始文本，超长时标注已截断', async () => {
  const base = mockListTransactions({ limit: 1 });
  const tx = { ...base.items[0]!, rawText: '虚构的原始小票文本', rawTextTruncated: true };
  vi.mocked(getCategories).mockResolvedValue([]);
  vi.mocked(listTransactions).mockResolvedValue({
    ...base,
    items: [tx],
    summary: { ...base.summary, count: 1 },
    page: { limit: 10, hasMore: false, nextCursor: null },
  });
  const ui = mountUi(TransactionsView, {});
  try {
    await vi.waitFor(() => expect(allNodes(ui.root).some(node => node.kind === 'details')).toBe(true));
    const details = allNodes(ui.root).find(node => node.kind === 'details')!;
    details.props.open = true;
    await dispatch(details, 'toggle');
    await nextTick();
    const text = visibleText(ui.root);
    expect(text).toContain('原始文本');
    expect(text).toContain('虚构的原始小票文本');
    expect(text).toContain('已截断');
  } finally {
    ui.unmount();
  }
});
