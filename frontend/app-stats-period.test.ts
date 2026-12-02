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

it('统计页请求类别拆分并显示每个时段的类别金额和占比', async () => {
  const sample = mockGetStats({ dimension: 'recent7' });
  const category = { categoryId: 1, name: '测试餐饮', kind: 'expense' as const, color: '#F97316', custom: false, totalCents: 3600, count: 1, ratio: 0.75 };
  const last = sample.buckets.at(-1)!;
  const detailed = { ...sample, meta: { ...sample.meta, isEmpty: false }, buckets: [...sample.buckets.slice(0, -1), { ...last, expenseCents: 4800, categories: [category] }] };
  vi.mocked(getStats).mockResolvedValue(detailed);
  const mounted = mountUi(StatsView, {});
  try {
    await new Promise(resolve => setTimeout(resolve, 0));
    expect(getStats).toHaveBeenCalledWith({ dimension: 'recent7', direction: 'expense', breakdownBy: 'category' });
    expect(visibleText(mounted.root)).toContain('分类支出');
    expect(visibleText(mounted.root)).toContain('测试餐饮');
    expect(visibleText(mounted.root)).toContain('36.00');
    expect(visibleText(mounted.root)).toContain('75%');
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
