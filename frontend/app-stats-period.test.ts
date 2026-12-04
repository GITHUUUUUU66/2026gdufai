import { afterEach, expect, it, vi } from 'vitest';
import { nextTick } from 'vue';
import { getStats } from './src/api/index';
import { mockGetStats } from './src/mock/stats';
import type { StatsResponse } from './src/types/contract';
import StatsView from './src/views/StatsView.vue';
import { allNodes, dispatch, findNode, mountUi, visibleText } from './test-support/app-renderer';

vi.mock('./src/api/index', async importOriginal => ({
  ...(await importOriginal<typeof import('./src/api/index')>()),
  getStats: vi.fn(),
}));
afterEach(() => {
  vi.resetAllMocks();
  vi.unstubAllGlobals();
});

it.each(['success', 'error'] as const)('切换周期后，忽略旧请求的 %s 响应', async (outcome) => {
  vi.stubGlobal('Document', class {});
  vi.stubGlobal('ShadowRoot', class {});
  vi.stubGlobal('document', { activeElement: null });
  const previous = Promise.withResolvers<StatsResponse>();
  const sample = mockGetStats({ dimension: 'recent7' });
  const summary = { ...sample.summary, expenseCents: 9900 };
  vi.mocked(getStats).mockImplementation(({ dimension }) =>
    dimension === 'recent7' ? previous.promise : Promise.resolve({ ...sample, summary }));
  const mounted = mountUi(StatsView, {});
  try {
    const select = findNode(mounted.root, 'stats-dim-select');
    for (const option of select.options) option.selected = option.value === 'month';
    await dispatch(select, 'change');
    await new Promise(resolve => setTimeout(resolve, 0));
    expect(visibleText(mounted.root)).toContain('99.00');

    if (outcome === 'success') previous.resolve(sample);
    else previous.reject(new Error('旧请求失败'));
    await new Promise(resolve => setTimeout(resolve, 0));
    await nextTick();
    expect(visibleText(mounted.root)).toContain('99.00');
    expect(visibleText(mounted.root)).not.toContain('旧请求失败');
  } finally {
    mounted.unmount();
  }
});

it('统计页请求含收支全维度与类别拆分，展示总收入及支出/收入分类切换', async () => {
  const sample = mockGetStats({ dimension: 'recent7', direction: 'all' });
  const expCat = { categoryId: 1, name: '测试餐饮', kind: 'expense' as const, color: '#F97316', custom: false, totalCents: 3600, count: 1, ratio: 0.75 };
  const incCat = { categoryId: 9, name: '测试工资', kind: 'income' as const, color: '#22C55E', custom: false, totalCents: 150000, count: 1, ratio: 1 };
  const last = sample.buckets.at(-1)!;
  const detailed = {
    ...sample,
    summary: { ...sample.summary, incomeCents: 150000 },
    meta: { ...sample.meta, isEmpty: false },
    buckets: [...sample.buckets.slice(0, -1), { ...last, expenseCents: 4800, incomeCents: 150000, categories: [expCat, incCat] }],
  };
  vi.mocked(getStats).mockResolvedValue(detailed);
  const mounted = mountUi(StatsView, {});
  try {
    await new Promise(resolve => setTimeout(resolve, 0));
    await nextTick();
    expect(getStats).toHaveBeenCalledWith({ dimension: 'recent7', direction: 'all', breakdownBy: 'category' });
    const text = visibleText(mounted.root);
    expect(text).toContain('总收入');
    expect(text).toContain('1500.00');
    expect(text).toContain('分类支出');
    expect(text).toContain('测试餐饮');
    expect(text).toContain('36.00');
    expect(text).toContain('75%');

    const incRadio = allNodes(mounted.root).find(node => node.kind === 'input' && node.props.name === 'stats-cat-kind' && node.props.value === 'income')!;
    await dispatch(incRadio, 'change');
    expect(visibleText(mounted.root)).toContain('分类收入');
    expect(visibleText(mounted.root)).toContain('测试工资');
  } finally {
    mounted.unmount();
  }
});

it('默认展示分类面板，切换分段控件至趋势时渲染柱图并切回分类', async () => {
  const sample = mockGetStats({ dimension: 'recent7' });
  vi.mocked(getStats).mockResolvedValue({ ...sample, meta: { ...sample.meta, isEmpty: false } });
  const mounted = mountUi(StatsView, {});
  try {
    await new Promise(resolve => setTimeout(resolve, 0));
    await nextTick();
    expect(visibleText(mounted.root)).toContain('分类支出');

    const trendRadio = allNodes(mounted.root).find(node => node.kind === 'input' && node.props.value === 'trend')!;
    const catRadio = allNodes(mounted.root).find(node => node.kind === 'input' && node.props.value === 'category')!;
    await dispatch(trendRadio, 'change');
    expect(visibleText(mounted.root)).not.toContain('分类支出');
    expect(allNodes(mounted.root).some(node => typeof node.props.class === 'string' && node.props.class.includes('bar-label'))).toBe(true);

    await dispatch(catRadio, 'change');
    expect(visibleText(mounted.root)).toContain('分类支出');
  } finally {
    mounted.unmount();
  }
});
