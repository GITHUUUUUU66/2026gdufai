import type { TransactionItem } from '../types/contract';
import { MOCK_CATEGORIES } from './data';

function categoryRef(id: number): TransactionItem['category'] {
  const found = MOCK_CATEGORIES.find(cat => cat.id === id);
  return found ? { id: found.id, name: found.name, color: found.color, icon: found.icon } : null;
}

function historic(
  id: string,
  direction: 'expense' | 'income',
  amountCents: number,
  merchant: string,
  occurredDate: string,
  categoryId: number,
): TransactionItem {
  return {
    id,
    direction,
    amountCents,
    merchant,
    rawText: `${merchant} ${(amountCents / 100).toFixed(2)} 元`,
    occurredAt: `${occurredDate}T12:00:00+08:00`,
    occurredDate,
    category: categoryRef(categoryId),
    categoryConfidence: 0.95,
    sourceModality: 'text',
    sourceRef: null,
    status: 'confirmed',
    anomalyFlag: false,
  };
}

/**
 * 2026-08 ~ 2026-10 的历史账单，为 mock 模式提供月度异常审计的基线月份。
 * 餐饮逐月抬升、工资固定 2000 元/月，因此 2026-11 会分别触发「支出高于中位数」与「收入低于中位数」。
 */
export const MOCK_BASELINE_TRANSACTIONS: TransactionItem[] = [
  historic('tx-20260808-01', 'expense', 3000, '一食堂', '2026-08-08', 1),
  historic('tx-20260818-01', 'expense', 500, '广州地铁', '2026-08-18', 2),
  historic('tx-20260810-01', 'income', 200000, '助研津贴', '2026-08-10', 9),
  historic('tx-20260909-01', 'expense', 3200, '一食堂', '2026-09-09', 1),
  historic('tx-20260919-01', 'expense', 600, '广州地铁', '2026-09-19', 2),
  historic('tx-20260910-01', 'income', 200000, '助研津贴', '2026-09-10', 9),
  historic('tx-20261011-01', 'expense', 3400, '一食堂', '2026-10-11', 1),
  historic('tx-20261021-01', 'expense', 550, '广州地铁', '2026-10-21', 2),
  historic('tx-20261010-01', 'income', 200000, '助研津贴', '2026-10-10', 9),
];
