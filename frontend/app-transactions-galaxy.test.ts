import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { nextTick } from 'vue';
import { getCategories, listTransactions } from './src/api/index';
import { buildTxStarGraph } from './src/components/cosmos/andromeda-tx-data';
import { createAndromedaTxEngine } from './src/components/cosmos/andromeda-tx-engine';
import { renderAndromedaTxFrame } from './src/components/cosmos/andromeda-tx-render';
import { renderStarfieldFrame } from './src/components/cosmos/home-starfield-render';
import { buildAndromedaDust, buildStarLayers } from './src/components/cosmos/starfield-data';
import TransactionsGalaxyStage from './src/components/transactions/TransactionsGalaxyStage.vue';
import { isSlashFocusEvent, stepTxId } from './src/components/transactions/tx-query-helpers';
import { MOCK_CATEGORIES } from './src/mock/data';
import { mockListTransactions } from './src/mock/db';
import type { TransactionItem, TransactionListResponse } from './src/types/contract';
import TransactionsView from './src/views/TransactionsView.vue';
import { allNodes, dispatch, mountUi, TestNode, visibleText } from './test-support/app-renderer';

vi.mock('./src/api/index', async importOriginal => ({
  ...(await importOriginal<typeof import('./src/api/index')>()),
  getCategories: vi.fn(),
  listTransactions: vi.fn(),
}));

const base = mockListTransactions({ limit: 1 });
const templateTx = base.items[0]!;

function makeTx(patch: Partial<TransactionItem> & { id: string }): TransactionItem {
  return {
    ...templateTx,
    category: { id: 1, name: '餐饮', color: '#f97316' },
    matchedTransactionId: null,
    entryType: 'normal',
    settledAt: null,
    ...patch,
  };
}

const sampleItems: TransactionItem[] = [
  makeTx({ id: 'tx_loan', merchant: '助学贷款', direction: 'income', entryType: 'normal', amountCents: 120000, occurredDate: '2026-11-28', category: { id: 12, name: '贷款', color: '#0ea5e9' } }),
  makeTx({ id: 'tx_repay', merchant: '还款记录', direction: 'expense', entryType: 'repayment', matchedTransactionId: 'tx_loan', amountCents: 30000, occurredDate: '2026-11-30', category: { id: 12, name: '贷款', color: '#0ea5e9' } }),
  makeTx({ id: 'tx_coffee', merchant: '星尘咖啡', direction: 'expense', entryType: 'normal', amountCents: 2800, occurredDate: '2026-11-30', category: { id: 1, name: '餐饮', color: '#f97316' } }),
  makeTx({ id: 'tx_salary', merchant: '兼职报酬', direction: 'income', entryType: 'normal', amountCents: 85000, occurredDate: '2026-11-25', category: { id: 11, name: '兼职', color: '#10b981' } }),
];

function listResponse(items: TransactionItem[]): TransactionListResponse {
  return { ...base, items, summary: { ...base.summary, count: items.length }, page: { limit: 10, hasMore: false, nextCursor: null } };
}

async function settle(): Promise<void> {
  await new Promise(resolve => setTimeout(resolve, 0));
  await nextTick();
}

beforeEach(() => {
  vi.stubGlobal('Document', class {});
  vi.stubGlobal('ShadowRoot', class {});
  vi.stubGlobal('document', {
    activeElement: null,
    hidden: false,
    querySelector: vi.fn(() => null),
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  });
  vi.mocked(getCategories).mockResolvedValue(MOCK_CATEGORIES);
  vi.mocked(listTransactions).mockImplementation(async (query) => {
    const keyword = query.keyword?.trim().toLowerCase();
    const items = keyword
      ? sampleItems.filter(tx => `${tx.merchant} ${tx.rawText ?? ''}`.toLowerCase().includes(keyword))
      : sampleItems;
    return listResponse(items);
  });
});

afterEach(() => {
  vi.mocked(getCategories).mockReset();
  vi.mocked(listTransactions).mockReset();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('P3 账单仙女座星图与查询联动', () => {
  it('1. 查询联动：关键词检索、快捷作用域、金额排序切换与清空检索复位', async () => {
    const mounted = mountUi(TransactionsView, {});
    try {
      await settle();
      const searchInput = allNodes(mounted.root).find(n => n.kind === 'input' && n.props.type === 'search')!;
      expect(searchInput).toBeDefined();

      await dispatch(searchInput, 'input', '星尘咖啡');
      await new Promise(resolve => setTimeout(resolve, 300));
      expect(visibleText(mounted.root)).toContain('命中 1 笔');
      expect(visibleText(mounted.root)).not.toContain('命中 1 / 1 笔');
      expect(visibleText(mounted.root)).toContain('星尘咖啡');
      expect(visibleText(mounted.root)).not.toContain('兼职报酬');

      const searchAgain = allNodes(mounted.root).find(node => node.kind === 'input' && node.props.type === 'search')!;
      await dispatch(searchAgain, 'input', '不存在的商户');
      await new Promise(resolve => setTimeout(resolve, 300));
      expect(visibleText(mounted.root)).toContain('当前检索条件下没有匹配账单');
      const clearBtn = allNodes(mounted.root).find(n => n.kind === 'button' && visibleText(n).trim() === '清空检索')!;
      await dispatch(clearBtn, 'click');
      await new Promise(resolve => setTimeout(resolve, 300));
      expect(visibleText(mounted.root)).toContain('兼职报酬');

      const neutralBtn = allNodes(mounted.root).find(n => n.kind === 'button' && visibleText(n).trim() === '退款·还款')!;
      await dispatch(neutralBtn, 'click');
      expect(visibleText(mounted.root)).toContain('命中 1 / 4 笔');
      expect(visibleText(mounted.root)).toContain('还款记录');

      const allBtn = allNodes(mounted.root).find(n => n.kind === 'button' && visibleText(n).trim() === '全部')!;
      await dispatch(allBtn, 'click');
      const sortBtn = allNodes(mounted.root).find(n => n.kind === 'button' && visibleText(n).includes('时间 ↓'))!;
      await dispatch(sortBtn, 'click');
      expect(visibleText(mounted.root)).toContain('金额 ↓');
      const merchants = allNodes(mounted.root)
        .filter(n => n.kind === 'details')
        .map(d => visibleText(d));
      expect(merchants[0]).toContain('助学贷款');
    } finally {
      mounted.unmount();
    }
  });

  it('1b. 清空检索同时清除关键词与类别时取消防抖，仅发起一次请求', async () => {
    const mounted = mountUi(TransactionsView, {});
    try {
      await settle();
      const categoryBtn = allNodes(mounted.root)
        .find(n => n.kind === 'button' && visibleText(n).includes('餐饮'))!;
      await dispatch(categoryBtn, 'click');
      await new Promise(resolve => setTimeout(resolve, 300));

      const searchInput = allNodes(mounted.root).find(n => n.kind === 'input' && n.props.type === 'search')!;
      await dispatch(searchInput, 'input', '不存在的商户');
      await new Promise(resolve => setTimeout(resolve, 300));
      expect(visibleText(mounted.root)).toContain('当前检索条件下没有匹配账单');

      const before = vi.mocked(listTransactions).mock.calls.length;
      const clearBtn = allNodes(mounted.root).find(n => n.kind === 'button' && visibleText(n).trim() === '清空检索')!;
      await dispatch(clearBtn, 'click');
      await new Promise(resolve => setTimeout(resolve, 400));
      expect(vi.mocked(listTransactions).mock.calls.length - before).toBe(1);
      expect(visibleText(mounted.root)).toContain('兼职报酬');
    } finally {
      mounted.unmount();
    }
  });

  it('2. 1-hop 关联构建与星图/列表互跳联动（聚焦、关联星群与全景巡航复位）', async () => {
    const graph = buildTxStarGraph(sampleItems);
    expect(graph.edges.some(e => e.kind === 'match')).toBe(true);
    const loanIdx = graph.indexById.get('tx_loan')!;
    const repayIdx = graph.indexById.get('tx_repay')!;
    expect(graph.adj[loanIdx]).toContain(repayIdx);

    const mounted = mountUi(TransactionsView, {});
    try {
      await settle();
      const repayCard = allNodes(mounted.root).find(n => n.kind === 'details' && n.props['data-tx-id'] === 'tx_repay')!;
      repayCard.props.open = true;
      const handler = repayCard.props.onToggle as ((ev: unknown) => void) | undefined;
      handler?.({ target: { open: true } });
      await nextTick();

      const pod = allNodes(mounted.root).find(n => n.props.class === 'inspector-pod')!;
      expect(pod).toBeDefined();
      expect(visibleText(pod)).toContain('还款记录');
      expect(visibleText(pod)).toContain('关联星群 2 笔');
      expect(visibleText(mounted.root)).toContain('全景巡航');

      const inspectBtn = allNodes(pod).find(n => n.kind === 'button' && visibleText(n).includes('定位账单详情'))!;
      await dispatch(inspectBtn, 'click');
      expect(document.querySelector).toHaveBeenCalledWith('[data-tx-id="tx_repay"]');

      const resetFocusBtn = allNodes(mounted.root).find(n => n.kind === 'button' && visibleText(n).trim() === '全景巡航')!;
      await dispatch(resetFocusBtn, 'click');
      expect(allNodes(mounted.root).some(n => n.props.class === 'inspector-pod')).toBe(false);
    } finally {
      mounted.unmount();
    }
  });

  it('3. 暂停开关响应手动切换，且 prefers-reduced-motion=true 时默认暂停', async () => {
    vi.stubGlobal('window', {
      matchMedia: vi.fn(() => ({ matches: true })),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    });
    const reduced = mountUi(TransactionsView, {});
    try {
      await settle();
      const toggleBtn = allNodes(reduced.root).find(n => n.kind === 'button' && visibleText(n).includes('星图'))!;
      expect(toggleBtn.props['aria-pressed']).toBe(true);
      expect(visibleText(toggleBtn)).toContain('恢复星图');
      await dispatch(toggleBtn, 'click');
      expect(toggleBtn.props['aria-pressed']).toBe(false);
      expect(visibleText(toggleBtn)).toContain('暂停星图');
    } finally {
      reduced.unmount();
    }
  });

  it('4. Canvas 守卫降级与 B4 窄屏（320px）粒子上限安全通过', () => {
    const stage = mountUi(TransactionsGalaxyStage, {
      items: sampleItems,
      matchedIds: null,
      focusedId: null,
      hoveredId: null,
      paused: false,
    });
    expect(visibleText(stage.root)).toContain('M31 账单星系 · 4 颗恒星');
    stage.unmount();

    const fakeCanvas = {
      getContext: () => null,
      getBoundingClientRect: () => ({ width: 320, height: 260, left: 0, top: 0 }),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      clientWidth: 320,
      clientHeight: 260,
      width: 320,
      height: 260,
    } as unknown as HTMLCanvasElement;
    const engine = createAndromedaTxEngine(fakeCanvas, false, {
      onSelect: vi.fn(),
      onHover: vi.fn(),
      onHudUpdate: vi.fn(),
    });
    expect(() => {
      engine.start();
      engine.setItems(sampleItems);
      engine.setMatched(['tx_coffee']);
      engine.setActive('tx_coffee', null);
      engine.setPaused(true);
      engine.resetView();
      engine.stop();
    }).not.toThrow();

    const makeMockCtx = () => {
      const fillRect = vi.fn();
      const arc = vi.fn();
      const grad = { addColorStop: vi.fn() };
      return {
        ctx: {
          fillStyle: '',
          strokeStyle: '',
          lineWidth: 1,
          fillRect,
          beginPath: vi.fn(),
          moveTo: vi.fn(),
          lineTo: vi.fn(),
          quadraticCurveTo: vi.fn(),
          stroke: vi.fn(),
          arc,
          fill: vi.fn(),
          createLinearGradient: () => grad,
          createRadialGradient: () => grad,
        } as unknown as CanvasRenderingContext2D,
        fillRect,
        arc,
      };
    };

    const narrowAndro = makeMockCtx();
    renderAndromedaTxFrame(narrowAndro.ctx, {
      w: 320,
      h: 260,
      yaw: 0.42,
      pitch: -0.54,
      zoom: 1,
      time: 0,
      dust: Array.from({ length: 2600 }, () => ({ x: 0.1, y: 0, z: 0.1, size: 1, alpha: 0.5, rgb: '199,231,255' })),
      graph: buildTxStarGraph(sampleItems),
      activeId: null,
      matchedSet: null,
    });
    expect(narrowAndro.fillRect.mock.calls.length).toBeLessThanOrEqual(965);

    const narrowHome = makeMockCtx();
    renderStarfieldFrame(narrowHome.ctx, {
      w: 320,
      h: 640,
      time: 0,
      yaw: 0.42,
      pitch: 1.02,
      curX: 0.5,
      curY: 0.5,
      pointerActive: false,
      dust: buildAndromedaDust(2400),
      stars: buildStarLayers(320),
      meteors: [],
      ripples: [],
    });
    expect(narrowHome.fillRect.mock.calls.length).toBeLessThanOrEqual(910);
    expect(narrowHome.arc.mock.calls.length).toBeLessThanOrEqual(160);
  });

  it('5. 键盘导航保护与分类语料条筛选联动', async () => {
    expect(stepTxId(sampleItems, null, 1)).toBe('tx_loan');
    expect(stepTxId(sampleItems, 'tx_loan', 1)).toBe('tx_repay');
    expect(stepTxId(sampleItems, 'tx_repay', -1)).toBe('tx_loan');

    vi.stubGlobal('document', {
      activeElement: { tagName: 'INPUT' },
      hidden: false,
      querySelector: vi.fn(() => null),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    });
    expect(isSlashFocusEvent({ key: '/', ctrlKey: false, metaKey: false, altKey: false } as KeyboardEvent)).toBe(false);

    vi.stubGlobal('document', {
      activeElement: null,
      hidden: false,
      querySelector: vi.fn(() => null),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    });
    expect(isSlashFocusEvent({ key: '/', ctrlKey: false, metaKey: false, altKey: false } as KeyboardEvent)).toBe(true);

    const mounted = mountUi(TransactionsView, {});
    try {
      await settle();
      const searchInput = allNodes(mounted.root).find(n => n.kind === 'input' && n.props.type === 'search')!;
      Object.assign(searchInput, { blur: vi.fn() });
      const sendKey = async (key: string) => {
        const event = { key, isComposing: false, preventDefault: vi.fn(), stopPropagation: vi.fn() };
        const handler = searchInput.props.onKeydown as ((ev: unknown) => void) | undefined;
        handler?.(event);
        await nextTick();
      };
      await sendKey('ArrowDown');
      await sendKey('Enter');
      expect(document.querySelector).toHaveBeenCalledWith('[data-tx-id="tx_loan"]');
      await sendKey('ArrowDown');
      await sendKey('ArrowUp');
      await sendKey('Escape');

      const legendBtn = allNodes(mounted.root).find(
        n => n.kind === 'button' && typeof n.props.class === 'string' && n.props.class.includes('legend-pill'),
      )!;
      await dispatch(legendBtn, 'click');
      await settle();
      expect(vi.mocked(listTransactions).mock.calls.length).toBeGreaterThanOrEqual(2);
    } finally {
      mounted.unmount();
    }
  });
});
