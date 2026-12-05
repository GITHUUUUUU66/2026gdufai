import type { TransactionItem } from '../../types/contract';
import { formatCents } from '../../utils/money';

/** 将单笔异常原因结构格式化为可读说明（契约 v1.16）。 */
export function formatTransactionAnomalyReason(tx: TransactionItem): string | null {
  if (!tx.anomalyFlag || !tx.anomalyReason) return null;
  const r = tx.anomalyReason;
  return `较同类历史中位数（${formatCents(r.medianCents)}）高出 ${formatCents(r.deltaCents)}（+${r.deltaPercent.toFixed(1)}%，基线 ${r.baselineMonthCount} 个月 ${r.baselineTransactionCount} 笔）`;
}
