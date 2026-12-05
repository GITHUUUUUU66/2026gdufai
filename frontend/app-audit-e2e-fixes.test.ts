import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { nextTick } from 'vue';
import { getCategories, listTransactions } from './src/api/index';
import { getMonthlyAudit } from './src/api/audit';
import { mockMonthlyAudit } from './src/mock/audit';
import CaptureConfirmDialogs from './src/components/capture/CaptureConfirmDialogs.vue';
import TransactionEditDialog from './src/components/transactions/TransactionEditDialog.vue';
import StatsAuditCard from './src/components/StatsAuditCard.vue';
import TransactionsView from './src/views/TransactionsView.vue';
import { allNodes, dispatch, findNode, mountUi, visibleOpenText, visibleText } from './test-support/app-renderer';

vi.mock('./src/api/index', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./src/api/index')>()),
  getCategories: vi.fn(),
  listTransactions: vi.fn(),
}));
vi.mock('./src/api/audit', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./src/api/audit')>()),
  getMonthlyAudit: vi.fn(),
}));

async function settle(): Promise<void> {
  await new Promise(resolve => setTimeout(resolve, 0));
  await nextTick();
}

beforeEach(() => {
  vi.stubGlobal('Document', class {});
  vi.stubGlobal('ShadowRoot', class {});
  vi.stubGlobal('document', { activeElement: null, hidden: false, addEventListener: vi.fn(), removeEventListener: vi.fn(), querySelector: vi.fn(() => null) });
});

afterEach(() => {
  vi.useRealTimers();
  vi.resetAllMocks();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

it('编辑与重复提醒弹窗不静态绑定 :open，通过 showModal 进入模态 Top Layer', async () => {
  const editSrc = readFileSync(join(process.cwd(), 'src/components/transactions/TransactionEditDialog.vue'), 'utf8');
  const dupSrc = readFileSync(join(process.cwd(), 'src/components/capture/CaptureConfirmDialogs.vue'), 'utf8');
  expect(editSrc).not.toContain(':open=');
  expect(dupSrc).not.toContain(':open=');

  const dupMounted = mountUi(CaptureConfirmDialogs, {
    retrying: false,
    busy: false,
    duplicateNotice: { match: { merchant: '星河奶茶店', occurredAt: '2026-12-05T10:00:00+08:00', amountCents: 1800 } },
    discardRequested: false,
    discardAcknowledged: false,
  });
  try {
    await settle();
    const dupDialog = allNodes(dupMounted.root).find(n => n.kind === 'dialog')!;
    expect(dupDialog.props.open).toBe(true);
    expect(visibleOpenText(dupMounted.root)).toContain('返回核对');
  } finally {
    dupMounted.unmount();
  }

  const editMounted = mountUi(TransactionEditDialog, {
    open: true,
    transaction: {
      id: 'tx_1', direction: 'expense', amountCents: 280000, merchant: '虚构数码店',
      occurredAt: '2026-12-05T12:00:00+08:00', occurredDate: '2026-12-05',
      category: { id: 3, name: '购物', color: '#EC4899', icon: 'bag' },
      categoryConfidence: 0.9, sourceModality: 'text', sourceRef: null, status: 'confirmed', anomalyFlag: false,
    },
    categories: [{ id: 3, name: '购物', kind: 'expense', color: '#EC4899', icon: 'bag', isPreset: true, isActive: true }],
  });
  try {
    await settle();
    const editDialog = allNodes(editMounted.root).find(n => n.kind === 'dialog')!;
    expect(editDialog.props.open).toBe(true);
    expect(visibleOpenText(editMounted.root)).toContain('保存修改');
  } finally {
    editMounted.unmount();
  }
});

it('TransactionsView 展示单笔异常原因、修复中性记录命中数与分类型空态', async () => {
  vi.stubEnv('VITE_USE_MOCK', 'false');
  vi.mocked(getCategories).mockResolvedValue([
    { id: 1, name: '餐饮', kind: 'expense', color: '#F97316', icon: 'utensils', isPreset: true, isActive: true },
    { id: 11, name: '其他收入', kind: 'income', color: '#9CA3AF', icon: 'plus', isPreset: true, isActive: true },
  ]);
  vi.mocked(listTransactions).mockResolvedValue({
    filter: { categoryId: null, categoryIds: null, from: null, to: null, direction: null, entryType: 'all', keyword: '咖啡' },
    summary: { expenseCents: 0, incomeCents: 0, count: 0 },
    items: [
      {
        id: 'tx_anom_1', direction: 'expense', amountCents: 30000, merchant: '异常餐饮店',
        occurredAt: '2026-12-05T12:00:00+08:00', occurredDate: '2026-12-05',
        category: { id: 1, name: '餐饮', color: '#F97316', icon: 'utensils' },
        categoryConfidence: 0.9, sourceModality: 'text', sourceRef: null, status: 'confirmed',
        anomalyFlag: true,
        anomalyReason: { code: 'amount_above_category_median', categoryId: 1, medianCents: 10000, deltaCents: 20000, deltaPercent: 200, baselineMonthCount: 3, baselineTransactionCount: 5 },
      },
      {
        id: 'tx_refund_1', direction: 'income', amountCents: 1800, merchant: '咖啡退款',
        occurredAt: '2026-12-05T13:00:00+08:00', occurredDate: '2026-12-05',
        category: { id: 11, name: '其他收入', color: '#9CA3AF', icon: 'plus' },
        categoryConfidence: 0.9, sourceModality: 'text', sourceRef: null, status: 'confirmed',
        anomalyFlag: false, entryType: 'refund',
      },
    ],
    page: { limit: 10, hasMore: false, nextCursor: null },
    meta: { unit: 'cent', isEmpty: false },
  });

  const mounted = mountUi(TransactionsView, {});
  try {
    await settle();
    const searchInput = allNodes(mounted.root).find(n => n.kind === 'input' && n.props.type === 'search')!;
    await dispatch(searchInput, 'input', '咖啡');
    await new Promise(resolve => setTimeout(resolve, 300));
    await settle();
    const text = visibleText(mounted.root);
    expect(text).toContain('单笔异常');
    expect(text).toContain('较同类历史中位数（¥100.00）高出 ¥200.00（+200.0%，基线 3 个月 5 笔）');
    expect(text).toContain('命中 2 笔');

    vi.mocked(listTransactions).mockResolvedValueOnce({
      filter: { categoryId: null, categoryIds: null, from: null, to: null, direction: null, entryType: 'refund', keyword: null },
      summary: { expenseCents: 0, incomeCents: 0, count: 0 },
      items: [],
      page: { limit: 10, hasMore: false, nextCursor: null },
      meta: { unit: 'cent', isEmpty: true },
    });
    const entrySelect = findNode(mounted.root, 'tx-entry-select');
    await dispatch(entrySelect, 'change', 'refund');
    await settle();
    expect(visibleText(mounted.root)).toContain('当前检索条件下没有匹配账单。');
    expect(visibleText(mounted.root)).not.toContain('暂无账单明细');
  } finally {
    mounted.unmount();
  }
});

it('StatsAuditCard 客户端拦截当前自然月且不触发 422 请求', async () => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date('2026-12-05T10:00:00+08:00'));
  vi.mocked(getMonthlyAudit).mockResolvedValue(mockMonthlyAudit('2026-11', new Date('2026-12-05T10:00:00+08:00')));
  const mounted = mountUi(StatsAuditCard, {});
  try {
    await Promise.resolve();
    await nextTick();
    await nextTick();
    expect(getMonthlyAudit).toHaveBeenCalledTimes(1);

    const monthInput = findNode(mounted.root, 'audit-month-input');
    await dispatch(monthInput, 'change', '2026-12');
    expect(getMonthlyAudit).toHaveBeenCalledTimes(1);
    expect(visibleText(mounted.root)).toContain('只能审计已结束的自然月（最晚 2026-11）');
  } finally {
    mounted.unmount();
  }
});
