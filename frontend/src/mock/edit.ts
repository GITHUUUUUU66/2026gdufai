import type { PatchedTransaction, PatchTransactionInput, VoidTransactionResult } from '../types/contract';
import { createApiError } from '../api/request';
import { normalizeIsoOffset, toDateKey } from '../utils/datetime';
import { MOCK_CATEGORIES } from './data';
import { storeTransactions } from './store';

/**
 * 模拟修改已确认普通账单（对齐 backend/src/modules/ledger/transaction-edit.ts）。
 */
export function mockPatchTransaction(id: string, input: PatchTransactionInput): PatchedTransaction {
  const tx = storeTransactions.find(item => item.id === id);
  if (!tx) throw createApiError('TRANSACTION_NOT_FOUND', `账单 ${id} 不存在`, 'id');
  if ((tx.entryType ?? 'normal') !== 'normal') {
    throw createApiError('INVALID_QUERY_PARAM', '中性记录不允许直接修改', 'entryType');
  }
  if (tx.status !== 'confirmed') {
    throw createApiError('INVALID_QUERY_PARAM', '已作废的账单不可修改', 'status');
  }
  if (input.categoryId !== undefined) {
    const cat = MOCK_CATEGORIES.find(c => c.id === input.categoryId);
    if (!cat) throw createApiError('CATEGORY_NOT_FOUND', `类别 ${input.categoryId} 不存在`, 'categoryId');
    tx.category = { id: cat.id, name: cat.name, color: cat.color, icon: cat.icon };
    tx.direction = cat.kind === 'income' ? 'income' : 'expense';
  }
  if (input.amountCents !== undefined) {
    if (!Number.isSafeInteger(input.amountCents) || input.amountCents <= 0) {
      throw createApiError('INVALID_QUERY_PARAM', 'amountCents 必须是正整数', 'amountCents');
    }
    tx.amountCents = input.amountCents;
  }
  if (input.merchant !== undefined) {
    const trimmed = input.merchant.trim();
    if (!trimmed || [...trimmed].length > 100) {
      throw createApiError('INVALID_QUERY_PARAM', 'merchant 须为 1–100 字符', 'merchant');
    }
    tx.merchant = trimmed;
  }
  if (input.occurredAt !== undefined) {
    const normalized = normalizeIsoOffset(input.occurredAt);
    if (!normalized) throw createApiError('INVALID_QUERY_PARAM', 'occurredAt 必须是合法日期时间', 'occurredAt');
    tx.occurredAt = normalized;
    tx.occurredDate = toDateKey(normalized);
  }
  const catMeta = tx.category ? MOCK_CATEGORIES.find(c => c.id === tx.category!.id) : undefined;
  return {
    id: tx.id,
    direction: tx.direction,
    amountCents: tx.amountCents,
    merchant: tx.merchant,
    occurredAt: tx.occurredAt,
    status: tx.status,
    category: tx.category ? { id: tx.category.id, name: tx.category.name, kind: catMeta?.kind ?? tx.direction } : null,
  };
}

/**
 * 模拟软作废账单（幂等）。
 */
export function mockVoidTransaction(id: string): VoidTransactionResult {
  const tx = storeTransactions.find(item => item.id === id);
  if (!tx) throw createApiError('TRANSACTION_NOT_FOUND', `账单 ${id} 不存在`, 'id');
  if ((tx.entryType ?? 'normal') !== 'normal') {
    throw createApiError('INVALID_QUERY_PARAM', '中性记录不允许直接作废', 'entryType');
  }
  tx.status = 'void';
  return { id: tx.id, status: 'void' };
}
