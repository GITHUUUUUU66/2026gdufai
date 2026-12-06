import { afterEach, expect, it, vi } from 'vitest';
import { nextTick } from 'vue';
import { getMonthlyAudit } from './src/api/audit';
import { mockMonthlyAudit } from './src/mock/audit';
import { storeTransactions } from './src/mock/store';
import StatsAuditCard from './src/components/StatsAuditCard.vue';
import { dispatch, findNode, mountUi, visibleText } from './test-support/app-renderer';

vi.mock('./src/api/audit', async importOriginal => ({
  ...(await importOriginal<typeof import('./src/api/audit')>()),
  getMonthlyAudit: vi.fn(),
}));
afterEach(() => {
  vi.resetAllMocks();
  vi.unstubAllGlobals();
});

/** 固定 mock 时钟，避免用例随真实日期漂移。 */
const MOCK_NOW = new Date('2026-12-05T00:00:00+08:00');

it('mock 审计按类别与方向对比基线中位数，并给出金额与百分比', () => {
  const res = mockMonthlyAudit('2026-11', MOCK_NOW);
  expect(res.status).toBe('ok');
  expect(res.baselineMonths).toEqual(['2026-08', '2026-09', '2026-10']);
  expect(res.availableBaselineMonths).toBe(3);
  expect(res.thresholds).toMatchObject({ baselineMonths: 3, minBaselineMonths: 2, expenseMinDeltaCents: 3000, incomeMinDeltaCents: 10000 });

  const dining = res.expenseAboveMedian.find(item => item.categoryId === 1)!;
  expect(dining).toMatchObject({ observedCents: 6250, medianCents: 3200, deltaCents: 3050, deltaPercent: 95.3, isNew: false });
  const education = res.expenseAboveMedian.find(item => item.categoryId === 7)!;
  expect(education).toMatchObject({ observedCents: 8900, isNew: true, deltaPercent: null });
  const shopping = res.expenseAboveMedian.find(item => item.categoryId === 3)!;
  expect(shopping).toMatchObject({ observedCents: 16800, isNew: true });
  expect(res.expenseAboveMedian.map(item => item.categoryId)).toEqual([3, 7, 1]);

  const salary = res.incomeBelowMedian.find(item => item.categoryId === 9)!;
  expect(salary).toMatchObject({ observedCents: 150000, medianCents: 200000, deltaCents: -50000, deltaPercent: -25, isNew: false });
  expect(res.newIncomeCategories).toEqual([]);

  expect(res.summary.expense).toEqual({ observedCents: 32350, medianCents: 3800, deltaCents: 28550, deltaPercent: 751.3 });
  expect(res.summary.income).toEqual({ observedCents: 150000, medianCents: 200000, deltaCents: -50000, deltaPercent: -25 });
});

it('基线不足、空月与非法月份分别返回对应状态或 422', () => {
  const insufficient = mockMonthlyAudit('2026-09', MOCK_NOW);
  expect(insufficient.status).toBe('insufficient_history');
  expect(insufficient.availableBaselineMonths).toBe(1);
  expect(insufficient.summary.expense).toEqual({ observedCents: 3800, medianCents: null, deltaCents: null, deltaPercent: null });
  expect(insufficient.expenseAboveMedian).toEqual([]);

  const empty = mockMonthlyAudit('2026-07', MOCK_NOW);
  expect(empty.status).toBe('empty_month');
  expect(empty.summary.expense.observedCents).toBe(0);

  expect(() => mockMonthlyAudit('2026-13', MOCK_NOW)).toThrowError(/YYYY-MM/);
  expect(() => mockMonthlyAudit('2026-12', MOCK_NOW)).toThrowError(/已经结束的自然月/);
  expect(mockMonthlyAudit(null, new Date('2027-02-10T00:00:00+08:00')).month).toBe('2027-01');
});

it('卡片展示支出偏高、收入偏低与新增类别，并支持切换审计月', async () => {
  const result = mockMonthlyAudit('2026-11', MOCK_NOW);
  result.newIncomeCategories = [{ categoryId: 11, categoryName: '其他收入', direction: 'income', observedCents: 12000, medianCents: 0, deltaCents: 12000, deltaPercent: null, isNew: true }];
  vi.mocked(getMonthlyAudit).mockResolvedValue(result);
  const mounted = mountUi(StatsAuditCard, {});
  try {
    await new Promise(resolve => setTimeout(resolve, 0));
    await nextTick();
    expect(getMonthlyAudit).toHaveBeenCalledTimes(1);
    const text = visibleText(mounted.root);
    expect(text).toContain('月度收支异常');
    expect(text).toContain('审计月');
    expect(text).not.toContain('本月');
    expect(text).toContain('阈值：支出偏高 ≥ ¥30.00 且 ≥ 30%');
    expect(text).toContain('收入偏低 ≥ ¥100.00 且 ≥ 20%');
    expect(text).toContain('新增类别 ≥ ¥50.00');
    expect(text).toContain('支出高于中位数');
    expect(text).toContain('收入低于中位数');
    expect(text).toContain('餐饮');
    expect(text).toContain('新增');
    expect(text).toContain('+¥30.50');
    expect(text).toContain('+95.3%');
    expect(text).toContain('工资');
    expect(text).toContain('-¥500.00');
    expect(text).toContain('-25.0%');
    expect(text).toContain('新增收入类别');

    vi.mocked(getMonthlyAudit).mockResolvedValue(mockMonthlyAudit('2026-10', MOCK_NOW));
    await dispatch(findNode(mounted.root, 'audit-month-input'), 'change', '2026-10');
    expect(getMonthlyAudit).toHaveBeenLastCalledWith('2026-10');
  } finally {
    mounted.unmount();
  }
});

it('汇总行基线为 0 时显示“—”而不是“新增类别”', async () => {
  const result = mockMonthlyAudit('2026-11', MOCK_NOW);
  result.summary.expense = { observedCents: 10000, medianCents: 0, deltaCents: 10000, deltaPercent: null };
  vi.mocked(getMonthlyAudit).mockResolvedValue(result);
  const mounted = mountUi(StatsAuditCard, {});
  try {
    await new Promise(resolve => setTimeout(resolve, 0));
    await nextTick();
    const text = visibleText(mounted.root);
    expect(text).toContain('+¥100.00（—）');
    expect(text).not.toContain('+¥100.00（新增类别）');
  } finally {
    mounted.unmount();
  }
});

it('收入归零时按 -100% 入列，不受金额门限限制', () => {
  // 基线月「转账」收入 50 元（低于 incomeMinDeltaCents=100 元），审计月无该类收入。
  const appended = ['2026-08', '2026-09', '2026-10'].map(month => ({
    id: `tx-transfer-${month}-01`,
    direction: 'income' as const,
    amountCents: 5000,
    merchant: '转账收入',
    rawText: '转账收入 50.00 元',
    occurredAt: `${month}-10T12:00:00+08:00`,
    occurredDate: `${month}-10`,
    category: { id: 10, name: '转账', color: '#F472B6', icon: 'swap' },
    categoryConfidence: 0.95,
    sourceModality: 'text',
    sourceRef: null,
    status: 'confirmed',
    anomalyFlag: null,
  }));
  storeTransactions.push(...appended);
  try {
    const result = mockMonthlyAudit('2026-11', MOCK_NOW);
    const transfer = result.incomeBelowMedian.find(item => item.categoryId === 10);
    expect(transfer).toMatchObject({
      observedCents: 0,
      medianCents: 5000,
      deltaCents: -5000,
      deltaPercent: -100,
      isNew: false,
    });
  } finally {
    const ids = new Set(appended.map(item => item.id));
    for (let index = storeTransactions.length - 1; index >= 0; index -= 1) {
      if (ids.has(storeTransactions[index]!.id)) storeTransactions.splice(index, 1);
    }
  }
});
