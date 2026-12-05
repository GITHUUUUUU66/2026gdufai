import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { nextTick } from 'vue';
import { listTransactions } from './src/api/index';
import { mockListTransactions } from './src/mock/db';
import type { TransactionListResponse } from './src/types/contract';
import TransactionsView from './src/views/TransactionsView.vue';
import { allNodes, dispatch, findNode, mountUi, visibleText, type TestNode } from './test-support/app-renderer';

vi.mock('./src/api/index', async importOriginal => ({
  ...(await importOriginal<typeof import('./src/api/index')>()),
  listTransactions: vi.fn(),
}));

const base = mockListTransactions({ limit: 1 });
const list = vi.mocked(listTransactions);

function page(merchant: string, nextCursor: string | null = null): TransactionListResponse {
  return { ...base, items: [{ ...base.items[0]!, id: merchant, merchant }],
    page: { ...base.page, hasMore: nextCursor !== null, nextCursor } };
}

async function settle(): Promise<void> {
  await new Promise(resolve => setTimeout(resolve, 0));
  await nextTick();
}

function button(root: TestNode, text: string): TestNode {
  return allNodes(root).find(node => node.kind === 'button' && visibleText(node).trim() === text)!;
}

beforeEach(() => {
  vi.stubGlobal('Document', class {});
  vi.stubGlobal('ShadowRoot', class {});
  vi.stubGlobal('document', { activeElement: null });
});

afterEach(() => {
  list.mockReset();
  vi.unstubAllGlobals();
});

it.each(['成功', '失败'])('修改筛选后忽略旧分页的%s回执', async outcome => {
  const pending = Promise.withResolvers<TransactionListResponse>();
  list.mockResolvedValueOnce(page('旧类别首页', 'old-cursor'))
    .mockImplementationOnce(() => pending.promise)
    .mockResolvedValueOnce(page('餐饮筛选结果', 'filtered-cursor'))
    .mockResolvedValueOnce(page('餐饮追加结果'));
  const mounted = mountUi(TransactionsView, {});
  try {
    await settle();
    const loadingOldPage = dispatch(button(mounted.root, '加载更多'), 'click');
    await nextTick();
    const filter = findNode(mounted.root, 'tx-cat-select');
    const category = filter.options.find(option => typeof option.value === 'number')!;
    for (const option of filter.options) option.selected = option === category;
    await dispatch(filter, 'change');
    expect(visibleText(mounted.root)).toContain('餐饮筛选结果');
    expect(list.mock.calls[2]?.[0]).toMatchObject({ categoryId: category.value, cursor: null });

    if (outcome === '成功') pending.resolve(page('旧类别第二页', 'stale-cursor'));
    else pending.reject(new Error('旧分页错误'));
    await loadingOldPage;
    expect(visibleText(mounted.root)).not.toContain('旧类别第二页');
    expect(visibleText(mounted.root)).not.toContain('旧分页错误');
    expect(visibleText(mounted.root)).toContain('餐饮筛选结果');

    await dispatch(button(mounted.root, '加载更多'), 'click');
    expect(list.mock.calls[3]?.[0]).toMatchObject({ categoryId: category.value, cursor: 'filtered-cursor' });
    expect(visibleText(mounted.root)).toContain('餐饮追加结果');
  } finally {
    pending.resolve(page('旧类别第二页'));
    mounted.unmount();
  }
});

it('下一页失败时保留首屏账单，重试原游标且只追加一页', async () => {
  list.mockResolvedValueOnce(page('首屏账单', 'next-cursor'))
    .mockRejectedValueOnce(new Error('下一页暂不可用'))
    .mockResolvedValueOnce(page('第二页账单'));
  const mounted = mountUi(TransactionsView, {});
  try {
    await settle();
    await dispatch(button(mounted.root, '加载更多'), 'click');
    expect(visibleText(mounted.root)).toContain('首屏账单');
    expect(visibleText(mounted.root)).toContain('下一页暂不可用');
    await dispatch(button(mounted.root, '重试加载更多'), 'click');
    expect(list.mock.calls.map(([query]) => query?.cursor)).toEqual([null, 'next-cursor', 'next-cursor']);
    const listText = visibleText(mounted.root);
    expect(listText).toContain('首屏账单');
    expect(listText).toContain('第二页账单');
    expect(listText).not.toContain('下一页暂不可用');
  } finally {
    mounted.unmount();
  }
});

it('每条列表账单都可展开查看来源、时间和记录类型', async () => {
  list.mockResolvedValueOnce(page('虚构小票商户'));
  const mounted = mountUi(TransactionsView, {});
  try {
    await settle();
    const disclosure = allNodes(mounted.root).find(node => node.kind === 'details')!;
    expect(allNodes(disclosure).some(node => node.kind === 'summary')).toBe(true);
    expect(visibleText(disclosure)).toContain('录入方式');
    expect(visibleText(disclosure)).toContain('发生时间');
    expect(visibleText(disclosure)).toContain('账单类型');
  } finally {
    mounted.unmount();
  }
});

it('筛选面板默认折叠并展示当前摘要与已加载笔数，空状态提供智能记账入口', async () => {
  list.mockResolvedValueOnce({ ...base, items: [], page: { limit: 10, hasMore: false, nextCursor: null } });
  const mounted = mountUi(TransactionsView, {});
  try {
    await settle();
    const toggle = allNodes(mounted.root).find(node => node.kind === 'button' && visibleText(node).includes('筛选'))!;
    expect(toggle.props['aria-expanded']).toBe(false);
    expect(visibleText(mounted.root)).toContain('已加载 0 笔');
    expect(visibleText(mounted.root)).toContain('去智能记账');
    await dispatch(toggle, 'click');
    expect(toggle.props['aria-expanded']).toBe(true);
  } finally {
    mounted.unmount();
  }
});

it('多选类别与关键词均透传服务端筛选参数', async () => {
  list.mockResolvedValue(page('筛选结果'));
  const mounted = mountUi(TransactionsView, {});
  try {
    await settle();
    const pills = allNodes(mounted.root).filter(
      node => node.kind === 'button' && String(node.props.class).includes('legend-pill')
    );
    expect(pills.length).toBeGreaterThan(1);

    await dispatch(pills[0]!, 'click');
    await settle();
    const nextPill = allNodes(mounted.root).find(
      node => node.kind === 'button'
        && String(node.props.class).includes('legend-pill')
        && !String(node.props.class).includes('is-active')
    )!;
    await dispatch(nextPill, 'click');
    await settle();
    const multiQuery = list.mock.calls.at(-1)?.[0];
    expect(multiQuery).toMatchObject({ cursor: null, categoryId: null, categoryIds: expect.any(Array) });
    expect(multiQuery?.categoryIds).toHaveLength(2);

    const search = allNodes(mounted.root).find(node => node.kind === 'input' && node.props.type === 'search')!;
    await dispatch(search, 'input', '奶茶');
    await new Promise(resolve => setTimeout(resolve, 300));
    await settle();
    expect(list.mock.calls.at(-1)?.[0]).toMatchObject({
      keyword: '奶茶',
      categoryIds: multiQuery?.categoryIds
    });
  } finally {
    mounted.unmount();
  }
});

it('关键词命中数使用服务端 summary.count，而非当前页条数', async () => {
  const items = Array.from({ length: 10 }, (_, index) => ({
    ...base.items[0]!, id: `tx_page_${index}`, merchant: `关键词商户${index}`
  }));
  list.mockResolvedValue({
    ...base, items,
    summary: { count: 33, expenseCents: 0, incomeCents: 0 },
    page: { limit: 10, hasMore: true, nextCursor: 'next-cursor' }
  });
  const mounted = mountUi(TransactionsView, {});
  try {
    await settle();
    const search = allNodes(mounted.root).find(node => node.kind === 'input' && node.props.type === 'search')!;
    await dispatch(search, 'input', '关键词');
    await new Promise(resolve => setTimeout(resolve, 300));
    await settle();
    expect(visibleText(mounted.root)).toContain('命中 33 笔');
    expect(visibleText(mounted.root)).not.toContain('命中 10 笔');
  } finally {
    mounted.unmount();
  }
});
