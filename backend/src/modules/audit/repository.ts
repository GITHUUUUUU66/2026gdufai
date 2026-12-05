import type { Db } from '../../db/client.ts';
import type { AuditDirection } from './types.ts';

export interface CategoryMonthTotalRow {
  readonly categoryId: number;
  readonly categoryName: string;
  readonly direction: AuditDirection;
  /** YYYY-MM，取自 occurred_date。 */
  readonly month: string;
  readonly totalCents: number;
}

interface CategoryMonthTotalDbRow {
  readonly category_id: number;
  readonly category_name: string;
  readonly direction: AuditDirection;
  readonly month: string;
  readonly total_cents: number;
}

/** `YYYY-MM` → 当月首日，配合 `occurred_date` 的 TEXT 日期做范围比较，避免函数包裹列。 */
function monthStart(month: string): string {
  return `${month}-01`;
}

/** `YYYY-MM` → 下月首日（不含），用于左闭右开月份区间。 */
function nextMonthStart(month: string): string {
  const [yearText, monthText] = month.split('-');
  const totalMonths = Number(yearText) * 12 + Number(monthText);
  const year = Math.floor(totalMonths / 12);
  const monthIndex = totalMonths % 12;
  return `${String(year).padStart(4, '0')}-${String(monthIndex + 1).padStart(2, '0')}-01`;
}

/**
 * 审计月之前（严格早于 `beforeMonth`）有有效账单的完整自然月，倒序。
 * 「有效账单」= confirmed、非退款/还款的中性记录、方向为支出或收入且与所属类别方向一致；
 * 未分类账单（`category_id IS NULL`）与方向同类别不一致的账单不参与审计与月份计数。
 * 用日期范围替代 `substr(occurred_date, 1, 7)`，让 `(user_id, entry_type, occurred_date)` 索引可用。
 */
export function listMonthsWithData(db: Db, userId: string, beforeMonth: string): string[] {
  const rows = db
    .prepare(
      `SELECT DISTINCT substr(t.occurred_date, 1, 7) AS month
         FROM transactions t
         JOIN categories c ON c.id = t.category_id
        WHERE t.user_id = ?
          AND t.status = 'confirmed'
          AND t.entry_type = 'normal'
          AND t.direction IN ('expense', 'income')
          AND t.direction = c.kind
          AND t.occurred_date < ?
        ORDER BY month DESC`
    )
    .all(userId, monthStart(beforeMonth)) as Array<{ month: string }>;
  return rows.map((row) => row.month);
}

/** 审计月内有效账单笔数，用于区分 `empty_month`（未分类账单不参与审计与月份计数）。 */
export function countMonthTransactions(db: Db, userId: string, month: string): number {
  const row = db
    .prepare(
      `SELECT COUNT(*) AS total
         FROM transactions t
         JOIN categories c ON c.id = t.category_id
        WHERE t.user_id = ?
          AND t.status = 'confirmed'
          AND t.entry_type = 'normal'
          AND t.direction IN ('expense', 'income')
          AND t.direction = c.kind
          AND t.occurred_date >= ?
          AND t.occurred_date < ?`
    )
    .get(userId, monthStart(month), nextMonthStart(month)) as { total: number };
  return row.total;
}

/**
 * 按「类别 × 月份」汇总金额；只统计方向与类别方向一致的正常收支。
 * 未出现在结果里的类别/月份，调用方按 0 处理。
 */
export function listCategoryMonthTotals(
  db: Db,
  userId: string,
  months: readonly string[]
): CategoryMonthTotalRow[] {
  if (months.length === 0) {
    return [];
  }
  // 基线月可能不连续，用多段左闭右开日期区间替代 substr IN，保留原有月份集合语义。
  const ranges = months.map(() => '(t.occurred_date >= ? AND t.occurred_date < ?)').join(' OR ');
  const rangeParams = months.flatMap((month) => [monthStart(month), nextMonthStart(month)]);
  const rows = db
    .prepare(
      `SELECT c.id AS category_id,
              c.name AS category_name,
              c.kind AS direction,
              substr(t.occurred_date, 1, 7) AS month,
              SUM(t.amount_cents) AS total_cents
         FROM transactions t
         JOIN categories c ON c.id = t.category_id
        WHERE t.user_id = ?
          AND t.status = 'confirmed'
          AND t.entry_type = 'normal'
          AND t.direction IN ('expense', 'income')
          AND t.direction = c.kind
          AND (${ranges})
        GROUP BY c.id, substr(t.occurred_date, 1, 7)`
    )
    .all(userId, ...rangeParams) as CategoryMonthTotalDbRow[];

  return rows.map((row) => ({
    categoryId: row.category_id,
    categoryName: row.category_name,
    direction: row.direction,
    month: row.month,
    totalCents: row.total_cents
  }));
}
