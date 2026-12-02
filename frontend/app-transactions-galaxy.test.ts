import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { nextTick } from 'vue';
import { listTransactions } from './src/api/index';
import type { CategoryRef, TransactionItem, TransactionListResponse } from './src/types/contract';
import TransactionsView from './src/views/TransactionsView.vue';
import TransactionsGalaxyStage from './src/components/transactions/TransactionsGalaxyStage.vue';
import {
  buildCategorySegments,
  filterAndSortTransactions,
  stepTxId,
} from './src/components/transactions/tx-query-helpers';
import { allNodes, dispatch, mountUi, visibleText, type TestNode } from './test-support/app-renderer';

vi.mock('./src/api/index', async importOriginal => ({
  ...(await importOriginal<typeof import('./src/api/index')>()),
  listTransactions: vi.fn(),
}));

const list = vi.mocked(listTransactions);

function cat(id: number, name: string): CategoryRef {
  return { id, name, color: '#8b7cf6', icon: 'dot' };
}

function makeTx(id: string, patch: Partial<TransactionItem> = {}): TransactionItem {
  return {
    id,
    direction: 'expense',
    amountCents: 1000,
    merchant: id,
    occurredAt: '2026-11-17T12:00:00+08:00',
    occurredDate: '2026-11-17',
    category: cat(1, '餐饮'),
    categoryConfidence: null,
    sourceModality: 'text',
    sourceRef: null,
    status: 'confirmed',
    anomalyFlag: null,
    entryType: 'normal',
    settledAt: null,
    matchedTransactionId: null,
    ...patch,
  };
}

function response(items: TransactionItem[]): TransactionListResponse {
  return {
    filter: { categoryId: null, from: null, to: null, direction: null, entryType: 'all' },
    summary: { expenseCents: 0, incomeCents: 0, count: items.length },
    items,
    meta: { unit: 'cent', isEmpty: items.length === 0 },
    page: { limit: 10, hasMore: false, nextCursor: null },
  };
}

async function settle(): Promise<void> {
  await new Promise(resolve => setTimeout(resolve, 0));
  await nextTick();
}

function byText(root: TestNode, text: string): TestNode {
  return allNodes(root).find(node => node.kind === 'button' && visibleText(node).trim() === text)!;
}

function searchInput(root: TestNode): TestNode {
  return allNodes(root).find(node => node.kind === 'input' && node.props.type === 'search')!;
}

function detailIds(root: TestNode): string[] {
  return allNodes(root)
    .filter(node => node.kind === 'details' && typeof node.props['data-tx-id'] === 'string')
    .map(node => String(node.props['data-tx-id']));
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

describe('账单星图查询辅助函数', () => {
  const dining = makeTx('a', { merchant: '食堂', amountCents: 1200, occurredDate: '2026-11-10' });
  const salary = makeTx('b', {
    merchant: '工资', amountCents: 900000, direction: 'income',
    occurredDate: '2026-11-15', category: cat(9, '工资'),
  });
  const refund = makeTx('c', {
    merchant: '退款', amountCents: 500, direction: 'income',
    entryType: 'refund', category: null,
  });
  const repayment = makeTx('d', { merchant: '还款', amountCents: 3000, entryType: 'repayment', category: null });
  const all = [dining, salary, refund, repayment];

  it('按收支方向、记录类型与关键词过滤，并按金额降序排序', () => {
    expect(filterAndSortTransactions(all, '', 'all', 'time').map(tx => tx.id)).toEqual(['a', 'b', 'c', 'd']);
    expect(filterAndSortTransactions(all, '', 'expense', 'time').map(tx => tx.id)).toEqual(['a', 'd']);
    expect(filterAndSortTransactions(all, '', 'income', 'time').map(tx => tx.id)).toEqual(['b', 'c']);
    expect(filterAndSortTransactions(all, '', 'neutral', 'time').map(tx => tx.id)).toEqual(['c', 'd']);

    expect(filterAndSortTransactions(all, '餐饮', 'all', 'time').map(tx => tx.id)).toEqual(['a']);
    expect(filterAndSortTransactions(all, '工资', 'all', 'time').map(tx => tx.id)).toEqual(['b']);
    expect(filterAndSortTransactions(all, '11-15', 'all', 'time').map(tx => tx.id)).toEqual(['b']);
    expect(filterAndSortTransactions(all, '', 'all', 'amount').map(tx => tx.id)).toEqual(['b', 'd', 'a', 'c']);
  });

  it('方向键步进会夹紧边界，空列表返回 null', () => {
    expect(stepTxId(all, 'a', 1)).toBe('b');
    expect(stepTxId(all, 'a', -1)).toBe('a');
    expect(stepTxId(all, 'd', 1)).toBe('d');
    expect(stepTxId(all, null, 1)).toBe('a');
    expect(stepTxId(all, 'missing', 1)).toBe('a');
    expect(stepTxId([], null, 1)).toBeNull();
  });

  it('类别分段按数量降序、未知类别归并为未分类，且最多保留 5 段', () => {
    const segments = buildCategorySegments(all);
    expect(segments.map(seg => seg.id)).toEqual([0, 1, 9]);
    expect(segments[0]).toMatchObject({ name: '未分类', count: 2, pct: 50 });
    expect(segments[1]).toMatchObject({ name: '餐饮', count: 1, pct: 25 });

    const many = Array.from({ length: 7 }, (_, idx) =>
      makeTx(`m${idx}`, { category: cat(idx + 1, `类别${idx + 1}`) }));
    const top = buildCategorySegments(many);
    expect(top).toHaveLength(5);
    expect(top.map(seg => seg.id)).toEqual([1, 2, 3, 4, 5]);
    expect(top[0]?.pct).toBe(14);
  });
});

it('账单页检索、快捷范围、排序、类别与星图数量联动', async () => {
  const items = [
    makeTx('a', { merchant: '食堂', amountCents: 1200 }),
    makeTx('b', { merchant: '工资', amountCents: 900000, direction: 'income', category: cat(9, '工资') }),
    makeTx('d', { merchant: '还款', amountCents: 3000, entryType: 'repayment', category: null }),
  ];
  list.mockResolvedValue(response(items));
  const mounted = mountUi(TransactionsView, {});
  try {
    await settle();
    expect(detailIds(mounted.root)).toEqual(['a', 'b', 'd']);
    expect(visibleText(mounted.root)).toContain('M31 账单星系 · 3 颗恒星');

    const input = searchInput(mounted.root);
    await dispatch(input, 'input', '餐饮');
    expect(detailIds(mounted.root)).toEqual(['a']);
    expect(visibleText(mounted.root)).toMatch(/命中\s+1\s*\/\s*3\s*笔/);

    await dispatch(input, 'input', '不存在的商户');
    expect(visibleText(mounted.root)).toContain('当前检索条件下没有匹配账单。');
    await dispatch(byText(mounted.root, '清空检索'), 'click');
    expect(detailIds(mounted.root)).toEqual(['a', 'b', 'd']);

    await dispatch(byText(mounted.root, '收入'), 'click');
    expect(detailIds(mounted.root)).toEqual(['b']);

    await dispatch(byText(mounted.root, '时间 ↓'), 'click');
    expect(byText(mounted.root, '金额 ↓')).toBeDefined();

    const legend = allNodes(mounted.root).find(
      node => node.kind === 'button' && typeof node.props.class === 'string' && node.props.class.includes('legend-pill'),
    )!;
    await dispatch(legend, 'click');
    await settle();
    expect(list.mock.calls.length).toBeGreaterThanOrEqual(2);
    expect(list.mock.calls.at(-1)?.[0]).toMatchObject({ categoryId: expect.any(Number), cursor: null });
  } finally {
    mounted.unmount();
  }
});

it('仙女座星图宿主在无 Canvas 环境安全渲染，按钮事件可冒泡', async () => {
  const onSelect = vi.fn();
  const onTogglePause = vi.fn();
  const mounted = mountUi(TransactionsGalaxyStage, {
    items: [makeTx('a', { merchant: '食堂' })],
    matchedIds: null,
    focusedId: 'a',
    hoveredId: null,
    paused: false,
    onSelect,
    onTogglePause,
  });
  try {
    const text = visibleText(mounted.root);
    expect(text).toContain('M31 账单星系 · 1 颗恒星');
    expect(text).toContain('定位账单详情');

    await dispatch(byText(mounted.root, '重置视角'), 'click');
    expect(onSelect).toHaveBeenCalledWith(null);

    await dispatch(byText(mounted.root, '暂停星图'), 'click');
    expect(onTogglePause).toHaveBeenCalledTimes(1);
  } finally {
    mounted.unmount();
  }
});
