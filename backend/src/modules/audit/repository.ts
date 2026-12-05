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

/**
 * 审计月之前（严格早于 `beforeMonth`）有有效账单的完整自然月，倒序。
 * 「有效账单」= confirmed、非退款/还款的中性记录、方向为支出或收入。
 */
export function listMonthsWithData(db: Db, userId: string, beforeMonth: string): string[] {
  const rows = db
    .prepare(
      `SELECT DISTINCT substr(occurred_date, 1, 7) AS month
         FROM transactions
        WHERE user_id = ?
          AND status = 'confirmed'
          AND entry_type = 'normal'
          AND direction IN ('expense', 'income')
          AND substr(occurred_date, 1, 7) < ?
        ORDER BY month DESC`
    )
    .all(userId, beforeMonth) as Array<{ month: string }>;
  return rows.map((row) => row.month);
}

/** 审计月内有效账单笔数，用于区分 `empty_month`。 */
export function countMonthTransactions(db: Db, userId: string, month: string): number {
  const row = db
    .prepare(
      `SELECT COUNT(*) AS total
         FROM transactions
        WHERE user_id = ?
          AND status = 'confirmed'
          AND entry_type = 'normal'
          AND direction IN ('expense', 'income')
          AND substr(occurred_date, 1, 7) = ?`
    )
    .get(userId, month) as { total: number };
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
  const placeholders = months.map(() => '?').join(', ');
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
          AND substr(t.occurred_date, 1, 7) IN (${placeholders})
        GROUP BY c.id, substr(t.occurred_date, 1, 7)`
    )
    .all(userId, ...months) as CategoryMonthTotalDbRow[];

  return rows.map((row) => ({
    categoryId: row.category_id,
    categoryName: row.category_name,
    direction: row.direction,
    month: row.month,
    totalCents: row.total_cents
  }));
}
