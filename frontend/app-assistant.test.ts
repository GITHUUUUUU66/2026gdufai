import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { defineComponent, h, nextTick, provide } from 'vue';
import { getCategories, getStats, listTransactions } from './src/api/index';
import { MOCK_CATEGORIES } from './src/mock/data';
import { mockGetStats } from './src/mock/stats';
import AssistantView from './src/views/AssistantView.vue';
import { allNodes, dispatch, findNode, mountUi, visibleText } from './test-support/app-renderer';

vi.mock('./src/api/index', async importOriginal => ({
  ...(await importOriginal<typeof import('./src/api/index')>()),
  getCategories: vi.fn(),
  getStats: vi.fn(),
  listTransactions: vi.fn(),
}));

beforeEach(() => {
  vi.stubGlobal('Document', class {});
  vi.stubGlobal('ShadowRoot', class {});
  vi.stubGlobal('document', { activeElement: null });
  vi.mocked(getCategories).mockResolvedValue(MOCK_CATEGORIES);
  vi.mocked(getStats).mockResolvedValue(mockGetStats({ dimension: 'month', month: '2026-11' }));
});

afterEach(() => {
  vi.resetAllMocks();
  vi.unstubAllGlobals();
});

it('自然语言查账走 planLedgerQuery：类别走 getStats，商品词走 listTransactions(keyword)', async () => {
  vi.mocked(listTransactions).mockResolvedValue({
    filter: { categoryId: null, from: null, to: null, direction: null, entryType: 'all', keyword: '奶茶' },
    summary: { count: 2, expenseCents: 3300, incomeCents: 0 },
    items: [],
    page: { limit: 5, hasMore: false, nextCursor: null },
    meta: { unit: 'cent', isEmpty: false },
  });
  const mounted = mountUi(AssistantView, {});
  try {
    const form = allNodes(mounted.root).find(node => node.kind === 'form')!;
    await dispatch(form, 'submit');
    expect(getStats).not.toHaveBeenCalled();

    const input = findNode(mounted.root, 'assistant-input');
    await dispatch(input, 'input', '上个月吃饭花了多少？');
    await dispatch(form, 'submit');
    await new Promise(resolve => setTimeout(resolve, 0));
    await nextTick();

    expect(getCategories).toHaveBeenCalled();
    expect(getStats).toHaveBeenCalled();
    expect(visibleText(mounted.root)).toContain('上个月餐饮支出为');

    await dispatch(input, 'input', '这个月买奶茶花了多少钱？');
    await dispatch(form, 'submit');
    await new Promise(resolve => setTimeout(resolve, 0));
    await nextTick();

    expect(listTransactions).toHaveBeenCalledWith(
      expect.objectContaining({ keyword: '奶茶', entryType: 'all', direction: 'expense' }),
      expect.any(AbortSignal),
    );
    expect(visibleText(mounted.root)).toContain('¥33.00');
  } finally {
    mounted.unmount();
  }
});

it('快捷问句 Chips 可触发查询，且遇到 401 错误时触发 openAccessPanel 并渲染提示', async () => {
  const openAccessPanel = vi.fn();
  const authErr = Object.assign(new Error('请核对令牌'), { code: 'UNAUTHORIZED' });
  vi.mocked(getCategories).mockRejectedValueOnce(authErr);

  const Harness = defineComponent({
    setup() {
      provide('openAccessPanel', openAccessPanel);
      return () => h(AssistantView);
    },
  });
  const mounted = mountUi(Harness, {});
  try {
    const chip = allNodes(mounted.root).find(node => node.kind === 'button' && visibleText(node).includes('本月花了多少？'))!;
    await dispatch(chip, 'click');
    await new Promise(resolve => setTimeout(resolve, 0));
    await nextTick();

    expect(openAccessPanel).toHaveBeenCalledTimes(1);
    expect(visibleText(mounted.root)).toContain('请核对令牌');
  } finally {
    mounted.unmount();
  }
});

it('AssistantView 与 AssistantCard 满足 <= 185 行及静态安全门禁', () => {
  for (const rel of ['src/views/AssistantView.vue', 'src/components/AssistantCard.vue']) {
    const code = readFileSync(join(process.cwd(), rel), 'utf8');
    expect(code.split('\n').length, rel).toBeLessThanOrEqual(185);
    expect(code, rel).not.toContain('fetch(');
    expect(code, rel).not.toContain('v-html');
  }
});
