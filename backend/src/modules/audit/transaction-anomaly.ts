import { DEFAULT_AUDIT_CONFIG, type AuditConfig } from '../../config/audit.ts';
import type { Db } from '../../db/client.ts';
import { medianCents } from './service.ts';

/** 单笔异常原因（契约 v1.16 §2.3）；金额均为整数分。 */
export interface TransactionAnomalyReason {
  readonly code: 'amount_above_category_median';
  readonly categoryId: number;
  readonly medianCents: number;
  readonly deltaCents: number;
  readonly deltaPercent: number;
  readonly baselineMonthCount: number;
  readonly baselineTransactionCount: number;
}

interface TransactionRow {
  id: string;
  direction: 'expense' | 'income';
  amount_cents: number;
  category_id: number | null;
  occurred_date: string;
  status: string;
  entry_type: string;
}

interface BaselineRow {
  amount_cents: number;
  month: string;
}

function shiftMonth(month: string, delta: number): string {
  const [yearText, monthText] = month.split('-');
  const totalMonths = Number(yearText) * 12 + (Number(monthText) - 1) + delta;
  const year = Math.floor(totalMonths / 12);
  const monthIndex = totalMonths % 12;
  return `${String(year).padStart(4, '0')}-${String(monthIndex + 1).padStart(2, '0')}`;
}

/** 解析数据库中的 `anomaly_reason`；损坏或旧格式按无原因处理。 */
export function readTransactionAnomalyReason(raw: string | null): TransactionAnomalyReason | null {
  if (raw === null) {
    return null;
  }
  try {
    return JSON.parse(raw) as TransactionAnomalyReason;
  } catch {
    return null;
  }
}

/**
 * 重算单笔账单的异常标记（契约 v1.16）。
 *
 * 仅比较同一用户、同一类别、账单所属月之前最近 N 个自然月的普通支出单笔金额；
 * 基线不足 2 个月或 3 笔时不标记。只更新被调用账单，不回填历史存量。
 */
export function refreshTransactionAnomaly(
  db: Db,
  userId: string,
  transactionId: string,
  config: AuditConfig = DEFAULT_AUDIT_CONFIG
): void {
  const row = db
    .prepare(
      `SELECT id, direction, amount_cents, category_id, occurred_date, status, entry_type
         FROM transactions WHERE id = ? AND user_id = ?`
    )
    .get(transactionId, userId) as TransactionRow | undefined;
  if (row === undefined) {
    return;
  }

  const clear = (): void => {
    db.prepare('UPDATE transactions SET anomaly_flag = 0, anomaly_reason = NULL WHERE id = ? AND user_id = ?').run(
      transactionId,
      userId
    );
  };

  if (
    row.status !== 'confirmed' ||
    row.entry_type !== 'normal' ||
    row.direction !== 'expense' ||
    row.category_id === null
  ) {
    clear();
    return;
  }

  const month = row.occurred_date.slice(0, 7);
  const baselineFrom = `${shiftMonth(month, -config.baselineMonths)}-01`;
  const baselineTo = `${month}-01`;
  const baseline = db
    .prepare(
      `SELECT amount_cents, substr(occurred_date, 1, 7) AS month
         FROM transactions
        WHERE user_id = ? AND category_id = ? AND direction = 'expense'
          AND status = 'confirmed' AND entry_type = 'normal'
          AND occurred_date >= ? AND occurred_date < ?`
    )
    .all(userId, row.category_id, baselineFrom, baselineTo) as BaselineRow[];

  const baselineMonthCount = new Set(baseline.map((item) => item.month)).size;
  if (baseline.length < 3 || baselineMonthCount < config.minBaselineMonths) {
    clear();
    return;
  }

  const median = medianCents(baseline.map((item) => item.amount_cents));
  if (median <= 0) {
    clear();
    return;
  }
  const deltaCents = row.amount_cents - median;
  const rawPercent = (deltaCents / median) * 100;
  if (deltaCents < config.expenseMinDeltaCents || rawPercent < config.expenseMinPercent) {
    clear();
    return;
  }
  const deltaPercent = Math.round(rawPercent * 10) / 10;

  const reason: TransactionAnomalyReason = {
    code: 'amount_above_category_median',
    categoryId: row.category_id,
    medianCents: median,
    deltaCents,
    deltaPercent,
    baselineMonthCount,
    baselineTransactionCount: baseline.length
  };
  db.prepare('UPDATE transactions SET anomaly_flag = 1, anomaly_reason = ? WHERE id = ? AND user_id = ?').run(
    JSON.stringify(reason),
    transactionId,
    userId
  );
}
