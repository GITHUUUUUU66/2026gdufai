import type { AuditConfig } from '../../config/audit.ts';
import type { Db } from '../../db/client.ts';
import { AppError } from '../../shared/errors.ts';
import { nowIsoShanghai, todayShanghai } from '../../shared/time.ts';
import { countMonthTransactions, listCategoryMonthTotals, listMonthsWithData } from './repository.ts';
import type { AuditDirection, AuditFinding, AuditSummaryEntry, MonthlyAuditResult } from './types.ts';

const MONTH_RE = /^\d{4}-(0[1-9]|1[0-2])$/;

/** 在 YYYY-MM 上做月偏移（`delta` 可为负）。 */
function shiftMonth(month: string, delta: number): string {
  const [yearText, monthText] = month.split('-');
  const totalMonths = Number(yearText) * 12 + (Number(monthText) - 1) + delta;
  const year = Math.floor(totalMonths / 12);
  const monthIndex = totalMonths % 12;
  return `${String(year).padStart(4, '0')}-${String(monthIndex + 1).padStart(2, '0')}`;
}

function roundPercent(value: number): number {
  return Math.round(value * 10) / 10;
}

/**
 * 中位数；偶数个时取中间两值均值并按「分」四舍五入，
 * 保证 `*Cents` 始终是整数（契约 v1.13 §2.15）。
 */
export function medianCents(values: readonly number[]): number {
  if (values.length === 0) {
    return 0;
  }
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  if (sorted.length % 2 === 1) {
    return sorted[middle] as number;
  }
  return Math.round(((sorted[middle - 1] as number) + (sorted[middle] as number)) / 2);
}

/** 省略 `month` 时的默认审计月：上海时区的上一个完整自然月。 */
export function defaultAuditMonth(now: Date = new Date()): string {
  return shiftMonth(todayShanghai(now).slice(0, 7), -1);
}

function invalidMonth(message: string): never {
  throw new AppError('INVALID_QUERY_PARAM', 422, message, { field: 'month' });
}

function emptySummaryEntry(): AuditSummaryEntry {
  return { observedCents: 0, medianCents: null, deltaCents: null, deltaPercent: null };
}

function summarize(observedCents: number, monthlyTotals: readonly number[]): AuditSummaryEntry {
  const median = medianCents(monthlyTotals);
  const deltaCents = observedCents - median;
  return {
    observedCents,
    medianCents: median,
    deltaCents,
    deltaPercent: median === 0 ? null : roundPercent((deltaCents / median) * 100)
  };
}

/**
 * 计算某月的收支异常审计。
 *
 * 基线取「审计月之前最近 N 个有有效账单的完整自然月」；类别在某个基线月没有记录时按 0 计入中位数。
 * 支出类别高于中位数、收入类别低于中位数才进入结果；中位数为 0 的新增类别单独标记（不给百分比）。
 */
export function buildMonthlyAudit(
  db: Db,
  userId: string,
  requestedMonth: string | undefined,
  config: AuditConfig,
  now: Date = new Date()
): MonthlyAuditResult {
  const currentMonth = todayShanghai(now).slice(0, 7);
  const month = requestedMonth === undefined || requestedMonth === '' ? defaultAuditMonth(now) : requestedMonth;
  if (!MONTH_RE.test(month)) {
    invalidMonth('month 必须是 YYYY-MM 格式的完整自然月');
  }
  const year = Number(month.slice(0, 4));
  if (year < 1970 || year > 2100) {
    invalidMonth('month 必须在 1970-01 到 2100-12 之间');
  }
  if (month >= currentMonth) {
    invalidMonth('month 必须早于当前月份（只审计已结束的自然月）');
  }

  const availableMonths = listMonthsWithData(db, userId, month);
  const baselineMonths = availableMonths.slice(0, config.baselineMonths).slice().sort();
  const base = {
    month,
    baselineMonths,
    availableBaselineMonths: availableMonths.length,
    thresholds: config,
    meta: { unit: 'cent' as const, timezone: 'Asia/Shanghai' as const, generatedAt: nowIsoShanghai(now) }
  };

  if (countMonthTransactions(db, userId, month) === 0) {
    return {
      ...base,
      status: 'empty_month',
      summary: { expense: emptySummaryEntry(), income: emptySummaryEntry() },
      expenseAboveMedian: [],
      incomeBelowMedian: [],
      newIncomeCategories: []
    };
  }

  const rows = listCategoryMonthTotals(db, userId, [...baselineMonths, month]);
  const monthlyTotals: Record<AuditDirection, Map<string, number>> = {
    expense: new Map(),
    income: new Map()
  };
  interface CategorySeries {
    direction: AuditDirection;
    values: Map<string, number>;
  }
  const series = new Map<number, CategorySeries>();
  const names = new Map<number, string>();

  for (const row of rows) {
    names.set(row.categoryId, row.categoryName);
    const entry = series.get(row.categoryId) ?? { direction: row.direction, values: new Map<string, number>() };
    entry.values.set(row.month, (entry.values.get(row.month) ?? 0) + row.totalCents);
    series.set(row.categoryId, entry);
    const directionTotals = monthlyTotals[row.direction];
    directionTotals.set(row.month, (directionTotals.get(row.month) ?? 0) + row.totalCents);
  }

  const observedTotals: Record<AuditDirection, number> = {
    expense: monthlyTotals.expense.get(month) ?? 0,
    income: monthlyTotals.income.get(month) ?? 0
  };

  if (availableMonths.length < config.minBaselineMonths) {
    return {
      ...base,
      status: 'insufficient_history',
      summary: {
        expense: { observedCents: observedTotals.expense, medianCents: null, deltaCents: null, deltaPercent: null },
        income: { observedCents: observedTotals.income, medianCents: null, deltaCents: null, deltaPercent: null }
      },
      expenseAboveMedian: [],
      incomeBelowMedian: [],
      newIncomeCategories: []
    };
  }

  const baselineMonthly = (direction: AuditDirection): number[] =>
    baselineMonths.map((m) => monthlyTotals[direction].get(m) ?? 0);

  const expenseFindings: AuditFinding[] = [];
  const incomeFindings: AuditFinding[] = [];
  const newIncomeCategories: AuditFinding[] = [];

  for (const [categoryId, category] of series) {
    const observedCents = category.values.get(month) ?? 0;
    const baselineValues = baselineMonths.map((m) => category.values.get(m) ?? 0);
    const median = medianCents(baselineValues);
    const isNew = median === 0 && observedCents > 0;
    const deltaCents = observedCents - median;
    const rawPercent = median === 0 ? null : (deltaCents / median) * 100;

    const finding: AuditFinding = {
      categoryId,
      categoryName: names.get(categoryId) ?? '',
      direction: category.direction,
      observedCents,
      medianCents: median,
      deltaCents,
      deltaPercent: rawPercent === null ? null : roundPercent(rawPercent),
      isNew
    };

    if (category.direction === 'expense') {
      if (isNew) {
        if (observedCents >= config.newCategoryMinCents) {
          expenseFindings.push(finding);
        }
        continue;
      }
      if (
        deltaCents > 0 &&
        deltaCents >= config.expenseMinDeltaCents &&
        rawPercent !== null &&
        rawPercent >= config.expenseMinPercent
      ) {
        expenseFindings.push(finding);
      }
      continue;
    }

    if (isNew) {
      if (observedCents >= config.newCategoryMinCents) {
        newIncomeCategories.push(finding);
      }
      continue;
    }
    // #108 口径 #8：收入归零（observed = 0 且 median > 0）直接按 -100% 入列，不受金额/百分比门限限制。
    if (
      (observedCents === 0 && median > 0) ||
      (deltaCents < 0 &&
        -deltaCents >= config.incomeMinDeltaCents &&
        rawPercent !== null &&
        rawPercent <= -config.incomeMinPercent)
    ) {
      incomeFindings.push(finding);
    }
  }

  expenseFindings.sort((a, b) => b.deltaCents - a.deltaCents || a.categoryId - b.categoryId);
  incomeFindings.sort((a, b) => a.deltaCents - b.deltaCents || a.categoryId - b.categoryId);
  newIncomeCategories.sort((a, b) => b.observedCents - a.observedCents || a.categoryId - b.categoryId);

  return {
    ...base,
    status: 'ok',
    summary: {
      expense: summarize(observedTotals.expense, baselineMonthly('expense')),
      income: summarize(observedTotals.income, baselineMonthly('income'))
    },
    expenseAboveMedian: expenseFindings,
    incomeBelowMedian: incomeFindings,
    newIncomeCategories
  };
}
