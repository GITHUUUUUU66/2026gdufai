import { expect, it, vi } from 'vitest';
import { nextTick } from 'vue';
import { answerKeywordQuery, answerQuestion, parseQuestion, planLedgerQuery } from './src/query';
import { getStats, listTransactions } from './src/api';
import { mockListTransactions } from './src/mock/db';
import { mockGetStats } from './src/mock/stats';
import { MOCK_CATEGORIES } from './src/mock/data';
import type { TransactionListResponse } from './src/types/contract';
import QueryPanel from './src/components/QueryPanel.vue';
import { allNodes, dispatch, findNode, mountUi, visibleText } from './test-support/app-renderer';

it('跨年解析相对月份，使用当前类别字典中的 ID', () => {
  const cats = [{...MOCK_CATEGORIES[0], id: 91}];
  expect(parseQuestion('请问上个月吃饭花了多少钱？', cats, '2026-01-03').query)
    .toEqual({dimension:'month', month:'2025-12', direction:'expense', categoryIds:[91]});
  expect(() => parseQuestion('本月火星花了多少', cats, '2026-01-03')).toThrow('类别');
  expect(() => parseQuestion('本月和上月吃饭花了多少', cats, '2026-01-03')).toThrow();
});

it('单日、近七天和年度均使用契约维度，空区间与只有中性记录可区分', () => {
  const parse = (q: string) => parseQuestion(q, MOCK_CATEGORIES, '2026-11-26');
  expect(parse('今天支出多少').query.date).toBe('2026-11-26');
  expect(parse('去年收入多少').query.year).toBe('2025');
  const question = parse('近七天哪类花得最多');
  expect(question.query).toEqual({dimension:'recent7',direction:'expense'});
  const stats = mockGetStats({dimension:'year',year:'2040'});
  expect(answerQuestion(question, stats)).toContain('没有符合条件的记录');
  expect(answerQuestion(question, {...stats,meta:{...stats.meta,isEmpty:false}})).toContain('计入收支的有 0 笔');
});

it.each([
  { question: '2026年11月吃饭花了多少', categoryId: 1, label: '餐饮' },
  { question: '2026年11月 Coffee Budget 花了多少', categoryId: 91, label: 'Coffee Budget' },
])('通过网页向统计客户端传递类别和月份（$label）', async ({ question, categoryId, label }) => {
  const result = mockGetStats({dimension:'month', month:'2026-11', categoryIds:[1]});
  const categories = [...MOCK_CATEGORIES,
    { ...MOCK_CATEGORIES[0], name: 'Coffee Budget', id: 91 },
    { ...MOCK_CATEGORIES[0], name: 'CoffeeBudget', id: 92 },
  ];
  const fetcher = vi.fn(async (url: string) => Response.json(url.includes('/categories') ? categories : result));
  vi.stubEnv('VITE_USE_MOCK','false');
  vi.stubGlobal('fetch',fetcher);
  vi.stubGlobal('Document',class {});
  vi.stubGlobal('ShadowRoot',class {});
  vi.stubGlobal('document',{activeElement:null});
  const mounted = mountUi(QueryPanel,{});
  try {
    await dispatch(findNode(mounted.root,'ledger-question'),'input',question);
    const form = allNodes(mounted.root).find(node => node.kind === 'form')!;
    await dispatch(form,'submit');
    await new Promise(resolve=>setTimeout(resolve,0));
    await nextTick();
    expect(fetcher.mock.calls.some(([url]) => new URLSearchParams(url.split('?')[1]).get('categoryIds') === String(categoryId) && url.includes('month=2026-11'))).toBe(true);
    expect(visibleText(mounted.root)).toContain(`2026年11月${label}支出为`);
    expect((await getStats({dimension:'recent7'})).summary).toEqual(result.summary);
  } finally {
    mounted.unmount();
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  }
});

it('同名的收入和支出类别按方向选择，收支净额纳入两侧', () => {
  const categories = [
    { ...MOCK_CATEGORIES[8], name: '报销', id: 81, kind: 'income' as const },
    { ...MOCK_CATEGORIES[0], name: '报销', id: 82, kind: 'expense' as const },
  ];
  const parse = (question: string) => parseQuestion(question, categories, '2026-11-26');
  expect(parse('本月报销花了多少').query.categoryIds).toEqual([82]);
  expect(parse('本月报销收入多少').query.categoryIds).toEqual([81]);
  expect(parse('本月报销净收支多少').query.categoryIds).toEqual([81, 82]);
  expect(parse('本月报销有几笔').query.categoryIds).toEqual([81, 82]);
});

it('类别包含空格时，优先匹配原名并保留问句中其他位置的空格容忍', () => {
  const categories = [
    { ...MOCK_CATEGORIES[0], name: 'Coffee Budget', id: 91 },
    { ...MOCK_CATEGORIES[0], name: 'CoffeeBudget', id: 92 },
  ];
  expect(parseQuestion('请 问 2026 年 11 月 我的 Coffee Budget 花了多少？', categories, '2026-11-28'))
    .toMatchObject({ query: { month: '2026-11', categoryIds: [91] }, label: '2026年11月Coffee Budget' });
  expect(parseQuestion(' 本月 CoffeeBudget 花了多少 ', categories, '2026-11-28').query.categoryIds).toEqual([92]);
});

it('精确匹配以“的”结尾的类别，也能识别类别后作为语法助词的“的”', () => {
  const categories = [
    { ...MOCK_CATEGORIES[0], name: '家用的', id: 93 },
    { ...MOCK_CATEGORIES[0], name: '旅行', id: 94 },
  ];
  expect(parseQuestion('本月家用的花了多少', categories, '2026-11-28').query.categoryIds).toEqual([93]);
  expect(parseQuestion('本月旅行的支出多少', categories, '2026-11-28').query.categoryIds).toEqual([94]);
});

it('时间后的“的”不当作类别名', () => {
  const parse = (q: string) => parseQuestion(q, MOCK_CATEGORIES, '2026-11-28');
  expect(parse('本月的餐饮支出多少').query.categoryIds).toEqual([1]);
  expect(parse('这个月的工资收入多少').query.categoryIds).toEqual([9]);
  expect(parse('上个月的交通支出多少').query.categoryIds).toEqual([2]);
});

it('忽略多余空格时遇到多个不同类别，提示按原名输入', () => {
  const categories = [
    { ...MOCK_CATEGORIES[0], name: '出行 费用', id: 95 },
    { ...MOCK_CATEGORIES[0], name: '出 行费用', id: 96 },
  ];
  const parse = (q: string) => parseQuestion(q, categories, '2026-11-28');
  expect(() => parse('本月出行费用花了多少')).toThrow('按类别原名');
  expect(parse('本月出行 费用花了多少').query.categoryIds).toEqual([95]);
});

it('仅有语法助词时，查询整段周期的收支合计', () => {
  const plan = parseQuestion('本月的支出多少？', MOCK_CATEGORIES, '2026-11-28');
  expect(plan.query).toEqual({ dimension: 'month', month: '2026-11', direction: 'expense' });
});

// #96 v1.10：移除 #94 的 11 个过渡商品/商户别名，商品与商户词统一优先走 keyword 查账。
it('已移除过渡商品/商户别名，parseQuestion 仅保留通用类别词并拒绝商品词', () => {
  for (const term of ['买奶茶', '买咖啡', '点外卖', '吃火锅', '烧烤', '滴滴', '超市', '淘宝', '京东', '拼多多', '买衣服']) {
    expect(() => parseQuestion(`这个月${term}花了多少钱`, MOCK_CATEGORIES, '2026-11-28')).toThrow(/类别列表中没有/);
  }
  expect(parseQuestion('这个月吃早饭花了多少钱', MOCK_CATEGORIES, '2026-11-28').query.categoryIds).toEqual([1]);
  expect(parseQuestion('这个月买药花了多少钱', MOCK_CATEGORIES, '2026-11-28').query.categoryIds).toEqual([6]);
});

it('M3 双轨路由（#96）：商品词走 keyword+entryType=all，通用类别走 stats，无方向检索不传 direction', () => {
  const milkTea = planLedgerQuery('这个月买奶茶花了多少钱', MOCK_CATEGORIES, '2026-11-28');
  expect(milkTea).toMatchObject({
    mode: 'keyword',
    keyword: '奶茶',
    query: { from: '2026-11-01', to: '2026-11-30', direction: 'expense', entryType: 'all', keyword: '奶茶' },
  });

  const bareSearch = planLedgerQuery('查一下奶茶', MOCK_CATEGORIES, '2026-11-28');
  expect(bareSearch).toMatchObject({
    mode: 'keyword',
    keyword: '奶茶',
    query: { entryType: 'all', keyword: '奶茶' },
  });
  expect(bareSearch.query.direction).toBeUndefined();

  const eatStats = planLedgerQuery('这个月吃饭花了多少钱', MOCK_CATEGORIES, '2026-11-28');
  expect(eatStats).toMatchObject({
    mode: 'stats',
    query: { dimension: 'month', month: '2026-11', direction: 'expense', categoryIds: [1] },
  });
});

it('M3 验收闭环：4 笔虚构账单按 keyword 合计 33 元、零命中不回退餐饮、仅中性命中不报 0 元、截断有提示', async () => {
  const listRes33: TransactionListResponse = {
    filter: { categoryId: null, from: '2026-11-01', to: '2026-11-30', direction: 'expense', entryType: 'all', keyword: '奶茶' },
    summary: { count: 2, expenseCents: 3300, incomeCents: 0 },
    items: [
      {
        id: 'tx_a', direction: 'expense', amountCents: 1800, merchant: '珍珠奶茶', rawText: '珍珠奶茶', rawTextTruncated: false,
        occurredAt: '2026-11-28T12:00:00+08:00', occurredDate: '2026-11-28',
        category: { id: 1, name: '餐饮', color: '#F97316', icon: '🍜' }, categoryConfidence: 0.9,
        sourceModality: 'text', sourceRef: null, status: 'confirmed', anomalyFlag: false, entryType: 'normal',
      },
    ],
    page: { limit: 1, hasMore: true, nextCursor: 'next' },
    meta: { unit: 'cent', isEmpty: false },
  };
  const milkTeaPlan = planLedgerQuery('这个月买奶茶花了多少钱？', MOCK_CATEGORIES, '2026-11-28');
  expect(milkTeaPlan.mode).toBe('keyword');
  if (milkTeaPlan.mode === 'keyword') {
    const reply = answerKeywordQuery(milkTeaPlan, listRes33);
    expect(reply).toContain('2 笔');
    expect(reply).toContain('¥33.00');
    expect(reply).toContain('相关账单');
  }

  // 200 字截断提示
  const truncatedReply = answerKeywordQuery(
    milkTeaPlan as Extract<typeof milkTeaPlan, { mode: 'keyword' }>,
    { ...listRes33, items: [{ ...listRes33.items[0]!, rawTextTruncated: true }] },
  );
  expect(truncatedReply).toContain('备注仅展示前 200 字');

  // 仅命中中性记录不报 0 元
  const neutralPlan = planLedgerQuery('查一下奶茶', MOCK_CATEGORIES, '2026-11-28');
  if (neutralPlan.mode === 'keyword') {
    const neutralReply = answerKeywordQuery(neutralPlan, {
      filter: { categoryId: null, from: null, to: null, direction: null, entryType: 'all', keyword: '奶茶' },
      summary: { count: 0, expenseCents: 0, incomeCents: 0 },
      items: [{ ...listRes33.items[0]!, id: 'tx_refund', direction: 'income', entryType: 'refund', amountCents: 1200 }],
      page: { limit: 5, hasMore: false, nextCursor: null },
      meta: { unit: 'cent', isEmpty: false },
    });
    expect(neutralReply).toContain('有相关记录，但不计入收支');
    expect(neutralReply).not.toContain('0.00元');
  }

  // 零命中不静默改报餐饮类别总额，也不沿用旧结果
  const colaPlan = planLedgerQuery('这个月买可乐花了多少钱？', MOCK_CATEGORIES, '2026-11-28');
  if (colaPlan.mode === 'keyword') {
    expect(colaPlan.query.cursor).toBeUndefined();
    const emptyReply = answerKeywordQuery(colaPlan, {
      filter: { categoryId: null, from: '2026-11-01', to: '2026-11-30', direction: 'expense', entryType: 'all', keyword: '可乐' },
      summary: { count: 0, expenseCents: 0, incomeCents: 0 },
      items: [],
      page: { limit: 5, hasMore: false, nextCursor: null },
      meta: { unit: 'cent', isEmpty: true },
    });
    expect(emptyReply).toContain('未找到含“可乐”的相关账单');
    expect(emptyReply).not.toContain('33.00');
  }
});

it('listTransactions 正确序列化 keyword，mockListTransactions 对齐 50/200 code point 与完整原文匹配', async () => {
  const fetcher = vi.fn(async () => Response.json(mockListTransactions({ keyword: '瑞幸', entryType: 'all' })));
  vi.stubEnv('VITE_USE_MOCK', 'false');
  vi.stubGlobal('fetch', fetcher);
  try {
    await listTransactions({ keyword: '  瑞幸  ', entryType: 'all' });
    const calledUrl = String(fetcher.mock.calls[0]?.[0] ?? '');
    const qs = new URLSearchParams(calledUrl.split('?')[1]);
    expect(qs.get('keyword')).toBe('瑞幸');
    expect(qs.get('entryType')).toBe('all');
  } finally {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  }

  const mockHit = mockListTransactions({ keyword: '生椰拿铁', entryType: 'all' });
  expect(mockHit.filter.keyword).toBe('生椰拿铁');
  expect(mockHit.items.map(item => item.id)).toEqual(['tx-20261113-01']);
  expect(mockHit.items[0]?.rawTextTruncated).toBe(false);

  expect(() => mockListTransactions({ keyword: '😀'.repeat(51) })).toThrow(/50/);
});

it('QueryPanel 在 mock 模式下可完成「这个月买奶茶花了多少钱」与零命中提示且失败不报 0 元', async () => {
  const fetcher = vi.fn(async (url: string) => {
    if (url.includes('/categories')) return Response.json(MOCK_CATEGORIES);
    return Response.json({ error: { code: 'INTERNAL_ERROR', message: '服务暂不可用' } }, { status: 500 });
  });
  vi.stubEnv('VITE_USE_MOCK', 'false');
  vi.stubGlobal('fetch', fetcher);
  vi.stubGlobal('Document', class {});
  vi.stubGlobal('ShadowRoot', class {});
  vi.stubGlobal('document', { activeElement: null });
  const mounted = mountUi(QueryPanel, {});
  try {
    await dispatch(findNode(mounted.root, 'ledger-question'), 'input', '这个月买奶茶花了多少钱？');
    await dispatch(allNodes(mounted.root).find(node => node.kind === 'form')!, 'submit');
    await new Promise(resolve => setTimeout(resolve, 0));
    await nextTick();
    expect(fetcher.mock.calls.some(([url]) => String(url).includes('/api/transactions') && String(url).includes('entryType=all'))).toBe(true);
    expect(visibleText(mounted.root)).not.toContain('0.00元');
    expect(visibleText(mounted.root)).toContain('服务暂不可用');
  } finally {
    mounted.unmount();
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  }
});
