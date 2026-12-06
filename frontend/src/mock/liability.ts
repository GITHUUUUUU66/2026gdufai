import type { LiabilityBalance } from '../types/contract';
import { deviceDateKey } from '../utils/datetime';
import { MOCK_CATEGORIES } from './data';
import { getMockTransactions } from './db';

/** 模拟契约 v1.17 §2.16：未结清贷款/借款的剩余本金合计。 */
export function mockLiabilityBalance(now: Date = new Date()): LiabilityBalance {
  const byId = new Map<number, (typeof MOCK_CATEGORIES)[number]>(MOCK_CATEGORIES.map(cat => [cat.id, cat]));
  const confirmed = getMockTransactions().filter(tx => tx.status === 'confirmed');
  const repaid = new Map<string, number>();
  for (const tx of confirmed) {
    if (tx.entryType !== 'repayment' || !tx.matchedTransactionId) continue;
    repaid.set(tx.matchedTransactionId, (repaid.get(tx.matchedTransactionId) ?? 0) + tx.amountCents);
  }
  let totalCents = 0;
  let loanCents = 0;
  let borrowingCents = 0;
  let openLoanCount = 0;
  let openBorrowingCount = 0;
  for (const tx of confirmed) {
    if (tx.entryType !== 'loan' || !tx.category) continue;
    const remaining = Math.max(0, tx.amountCents - (repaid.get(tx.id) ?? 0));
    if (remaining <= 0) continue;
    totalCents += remaining;
    const liabilityType = byId.get(tx.category.id)?.liabilityType ?? null;
    if (liabilityType === 'loan') { loanCents += remaining; openLoanCount += 1; }
    else if (liabilityType === 'borrowing') { borrowingCents += remaining; openBorrowingCount += 1; }
  }
  return { totalCents, loanCents, borrowingCents, openLoanCount, openBorrowingCount, asOf: deviceDateKey(now) };
}

