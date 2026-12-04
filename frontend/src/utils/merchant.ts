import type { TransactionItem } from '../types/contract';

const PLACEHOLDER_MERCHANTS = new Set(['未知账号', '未命名账单', '未知', '—']);

/** 判断商户字段是否缺失或为后端/旧版兜底占位词。 */
export function isPlaceholderMerchant(merchant: string | null | undefined): boolean {
  if (typeof merchant !== 'string') return true;
  const trimmed = merchant.trim();
  return trimmed === '' || PLACEHOLDER_MERCHANTS.has(trimmed);
}

/** 统一账单商户展示文本，消除“未知账号”或“未命名账单”并标注未填商户。 */
export function formatMerchantDisplay(
  tx: Pick<TransactionItem, 'merchant' | 'rawText' | 'category' | 'direction'>,
): { label: string; isDefaulted: boolean } {
  if (!isPlaceholderMerchant(tx.merchant)) {
    return { label: tx.merchant!.trim(), isDefaulted: false };
  }
  const raw = typeof tx.rawText === 'string'
    ? tx.rawText.trim().replace(/\s*\d+(?:\.\d{1,2})?\s*[元块人民币¥￥]?$/u, '').trim()
    : '';
  if (raw) {
    const chars = [...raw];
    return {
      label: chars.length > 18 ? `${chars.slice(0, 18).join('')}…` : raw,
      isDefaulted: true,
    };
  }
  const catName = tx.category?.name ?? '日常';
  return {
    label: `${catName}${tx.direction === 'income' ? '收入' : '消费'}`,
    isDefaulted: true,
  };
}
