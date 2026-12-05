import type { AuditFinding, AuditSummaryEntry, AuditThresholds, MonthlyAuditResult } from '../api/audit';
import { createApiError } from '../api/request';
import { deviceDateKey } from '../utils/datetime';
import { MOCK_CATEGORIES } from './data';
import { getMockTransactions } from './db';
import { MOCK_BASELINE_TRANSACTIONS } from './history';

const MONTH_RE = /^\d{4}-(0[1-9]|1[0-2])$/;

const THRESHOLDS: AuditThresholds = {
  baselineMonths: 3,
  minBaselineMonths: 2,
  expenseMinDeltaCents: 3000,
  expenseMinPercent: 30,
  incomeMinDeltaCents: 10000,
  incomeMinPercent: 20,
  newCategoryMinCents: 5000,
};

const CATEGORY_KIND = new Map<number, 'expense' | 'income'>(
  MOCK_CATEGORIES.map(cat => [cat.id, cat.kind] as [number, 'expense' | 'income']),
);

function shiftMonth(month: string, delta: number): string {
  const [year, monthNumber] = month.split('-').map(Number);
  const index = year * 12 + monthNumber - 1 + delta;
  return `${Math.floor(index / 12)}-${String((index % 12) + 1).padStart(2, '0')}`;
}

/** 中位数：偶数个取中间两值均值并四舍五入到分（与后端契约 §2.15.5 一致）。 */
function median(values: number[]): number {
  if (values.length === 0) return 0;
  const sorted = values.slice().sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? sorted[middle]! : Math.round((sorted[middle - 1]! + sorted[middle]!) / 2);
}

function roundPercent(value: number): number {
  return Math.round(value * 10) / 10;
}

function summaryEntry(observedCents: number, baseline: number[], ok: boolean): AuditSummaryEntry {
  if (!ok) return { observedCents, medianCents: null, deltaCents: null, deltaPercent: null };
  const medianCents = median(baseline);
  const deltaCents = observedCents - medianCents;
  return { observedCents, medianCents, deltaCents, deltaPercent: medianCents === 0 ? null : roundPercent((deltaCents / medianCents) * 100) };
}

/**
 * 模拟 `GET /api/audit/monthly`（契约 v1.13 §2.15），用 mock 账单实时计算。
 * @param monthRaw 审计月（YYYY-MM）；省略时取设备东八区当前时间的上一个完整自然月
 * @param now 设备当前时间，测试可注入固定值
 */
export function mockMonthlyAudit(monthRaw?: string | null, now: Date = new Date()): MonthlyAuditResult {
  const nowMonth = deviceDateKey(now).slice(0, 7);
  const month = monthRaw ?? shiftMonth(nowMonth, -1);
  const [year] = month.split('-').map(Number);
  if (!MONTH_RE.test(month) || year < 1970 || year > 2100) {
    throw createApiError('INVALID_QUERY_PARAM', 'month 必须是 1970 到 2100 之间的 YYYY-MM', 'month');
  }
  if (month >= nowMonth) {
    throw createApiError('INVALID_QUERY_PARAM', 'month 必须是已经结束的自然月', 'month');
  }

  const valid = [...getMockTransactions(), ...MOCK_BASELINE_TRANSACTIONS].filter(tx =>
    tx.status === 'confirmed' && (tx.entryType ?? 'normal') === 'normal'
    && tx.direction !== undefined && tx.category !== null,
  );
  const totals = new Map<string, { expense: number; income: number }>();
  const byCategory = new Map<number, Map<string, number>>();
  const monthSet = new Set<string>();
  for (const tx of valid) {
    const key = tx.occurredDate.slice(0, 7);
    const bucket = totals.get(key) ?? { expense: 0, income: 0 };
    bucket[tx.direction] += tx.amountCents;
    totals.set(key, bucket);
    const categoryId = tx.category!.id;
    if (CATEGORY_KIND.get(categoryId) === tx.direction) {
      const perMonth = byCategory.get(categoryId) ?? new Map<string, number>();
      perMonth.set(key, (perMonth.get(key) ?? 0) + tx.amountCents);
      byCategory.set(categoryId, perMonth);
      monthSet.add(key);
    }
  }

  const available = [...monthSet].filter(key => key < month).sort();
  const baselineMonths = available.slice(-THRESHOLDS.baselineMonths);
  const current = totals.get(month);
  const sumOf = (categoryId: number, key: string): number => byCategory.get(categoryId)?.get(key) ?? 0;
  const baselineTotal = (direction: 'expense' | 'income'): number[] =>
    baselineMonths.map(key => totals.get(key)?.[direction] ?? 0);

  const observedExpense = current?.expense ?? 0;
  const observedIncome = current?.income ?? 0;

  if (current === undefined) {
    return {
      month, status: 'empty_month', baselineMonths, availableBaselineMonths: available.length, thresholds: THRESHOLDS,
      summary: { expense: summaryEntry(0, [], false), income: summaryEntry(0, [], false) },
      expenseAboveMedian: [], incomeBelowMedian: [], newIncomeCategories: [],
      meta: { unit: 'cent', timezone: 'Asia/Shanghai', generatedAt: `${deviceDateKey(now)}T00:00:00+08:00` },
    };
  }

  const ok = baselineMonths.length >= THRESHOLDS.minBaselineMonths;
  const expenseAboveMedian: AuditFinding[] = [];
  const incomeBelowMedian: AuditFinding[] = [];
  const newIncomeCategories: AuditFinding[] = [];

  for (const category of MOCK_CATEGORIES) {
    if (category.kind !== 'expense' && category.kind !== 'income') continue;
    const observed = sumOf(category.id, month);
    const baseline = baselineMonths.map(key => sumOf(category.id, key));
    const medianCents = median(baseline);
    const base = { categoryId: category.id, categoryName: category.name, direction: category.kind, observedCents: observed, medianCents };
    if (!ok) continue;
    if (medianCents === 0) {
      if (observed > 0 && observed >= THRESHOLDS.newCategoryMinCents) {
        const finding: AuditFinding = { ...base, deltaCents: observed, deltaPercent: null, isNew: true };
        if (category.kind === 'expense') expenseAboveMedian.push(finding);
        else newIncomeCategories.push(finding);
      }
      continue;
    }
    const deltaCents = observed - medianCents;
    const rawPercent = (deltaCents / medianCents) * 100;
    if (category.kind === 'expense') {
      if (deltaCents > 0 && deltaCents >= THRESHOLDS.expenseMinDeltaCents && rawPercent >= THRESHOLDS.expenseMinPercent) {
        expenseAboveMedian.push({ ...base, deltaCents, deltaPercent: roundPercent(rawPercent), isNew: false });
      }
    } else if (observed === 0 || (deltaCents < 0 && -deltaCents >= THRESHOLDS.incomeMinDeltaCents && rawPercent <= -THRESHOLDS.incomeMinPercent)) {
      incomeBelowMedian.push({ ...base, deltaCents, deltaPercent: observed === 0 ? -100 : roundPercent(rawPercent), isNew: false });
    }
  }

  expenseAboveMedian.sort((a, b) => b.deltaCents - a.deltaCents || a.categoryId - b.categoryId);
  incomeBelowMedian.sort((a, b) => a.deltaCents - b.deltaCents || a.categoryId - b.categoryId);
  newIncomeCategories.sort((a, b) => b.observedCents - a.observedCents || a.categoryId - b.categoryId);

  return {
    month,
    status: ok ? 'ok' : 'insufficient_history',
    baselineMonths,
    availableBaselineMonths: available.length,
    thresholds: THRESHOLDS,
    summary: {
      expense: summaryEntry(observedExpense, baselineTotal('expense'), ok),
      income: summaryEntry(observedIncome, baselineTotal('income'), ok),
    },
    expenseAboveMedian: ok ? expenseAboveMedian : [],
    incomeBelowMedian: ok ? incomeBelowMedian : [],
    newIncomeCategories: ok ? newIncomeCategories : [],
    meta: { unit: 'cent', timezone: 'Asia/Shanghai', generatedAt: `${deviceDateKey(now)}T00:00:00+08:00` },
  };
}
