import type {
  CategoryItem,
  TransactionItem,
  TransactionListResponse,
  TransactionQuery,
} from '../types/contract';
import { createApiError } from '../api/request';
import { MOCK_CATEGORIES } from './data';
import { storeTransactions } from './store';

const MAX_KEYWORD_CODE_POINTS = 50;
const MAX_RAW_TEXT_CODE_POINTS = 200;

function normalizeKeyword(raw: string | null | undefined): string | null {
  if (typeof raw !== 'string') {
    return null;
  }
  const trimmed = raw.trim();
  if (trimmed === '') {
    return null;
  }
  if ([...trimmed].length > MAX_KEYWORD_CODE_POINTS) {
    throw createApiError('INVALID_QUERY_PARAM', `keyword 最长 ${MAX_KEYWORD_CODE_POINTS} 个字符`, 'keyword');
  }
  return trimmed;
}

function formatRawTextPreview(rawText: string | null | undefined): {
  rawText: string | null;
  rawTextTruncated: boolean;
} {
  if (typeof rawText !== 'string') {
    return { rawText: null, rawTextTruncated: false };
  }
  const trimmed = rawText.trim();
  if (trimmed === '') {
    return { rawText: null, rawTextTruncated: false };
  }
  const codePoints = [...trimmed];
  if (codePoints.length > MAX_RAW_TEXT_CODE_POINTS) {
    return {
      rawText: codePoints.slice(0, MAX_RAW_TEXT_CODE_POINTS).join(''),
      rawTextTruncated: true,
    };
  }
  return { rawText: trimmed, rawTextTruncated: false };
}

/** 模拟 SQLite LIKE 对 ASCII 大小写不敏感、对中文按字面匹配。 */
function foldAscii(value: string): string {
  return value.replace(/[A-Z]/g, (ch) => ch.toLowerCase());
}

export { mockDeleteBudget, mockGetBudgets, mockPutBudget } from './budget';
export { mockPatchTransaction, mockVoidTransaction } from './edit';

/**
 * 读取当前内存账单列表供统计模块聚合使用。
 */
export function getMockTransactions(): readonly TransactionItem[] {
  return storeTransactions;
}

/**
 * 向本地 mock 账单库追加一条已确认记录。
 * @param item 账单条目
 */
export function appendMockTransaction(item: TransactionItem): void {
  storeTransactions.unshift(item);
}

/**
 * 返回全量预设类别字典。
 */
export function mockGetCategories(): CategoryItem[] {
  const list: CategoryItem[] = [];
  for (const cat of MOCK_CATEGORIES) {
    list.push({ ...cat });
  }
  return list;
}

/**
 * 模拟游标分页查询账单明细（对齐契约 §2.3：默认只列 normal，summary 恒只统计 normal）。
 * @param query 查询筛选参数
 */
export function mockListTransactions(query: TransactionQuery): TransactionListResponse {
  const limit = query.limit ?? 10;
  const entryType = query.entryType ?? 'normal';
  const keyword = normalizeKeyword(query.keyword);
  const foldedKeyword = keyword === null ? null : foldAscii(keyword);
  const filtered: TransactionItem[] = [];
  let summaryExpenseCents = 0;
  let summaryIncomeCents = 0;
  let summaryCount = 0;

  for (const tx of storeTransactions) {
    if (tx.status !== 'confirmed') {
      continue;
    }
    if (query.categoryId !== null && query.categoryId !== undefined && tx.category?.id !== query.categoryId) {
      continue;
    }
    if (query.categoryIds?.length && !query.categoryIds.includes(tx.category?.id ?? -1)) {
      continue;
    }
    if (query.direction && tx.direction !== query.direction) {
      continue;
    }
    if (query.from && tx.occurredDate < query.from) {
      continue;
    }
    if (query.to && tx.occurredDate > query.to) {
      continue;
    }
    if (entryType !== 'all' && (tx.entryType ?? 'normal') !== entryType) {
      continue;
    }
    if (foldedKeyword !== null) {
      const merchant = foldAscii(tx.merchant ?? '');
      const note = foldAscii(tx.rawText ?? '');
      if (!merchant.includes(foldedKeyword) && !note.includes(foldedKeyword)) {
        continue;
      }
    }
    if ((tx.entryType ?? 'normal') === 'normal') {
      summaryCount += 1;
      if (tx.direction === 'expense') {
        summaryExpenseCents += tx.amountCents;
      } else {
        summaryIncomeCents += tx.amountCents;
      }
    }
    filtered.push(tx);
  }

  const startIdx = query.cursor ? Math.max(0, Number(query.cursor) || 0) : 0;
  // 对齐真实列表：每条必回 entryType、matchedTransactionId 与 rawText 预览。
  const items = filtered.slice(startIdx, startIdx + limit).map((tx) => {
    const preview = formatRawTextPreview(tx.rawText);
    return {
      ...tx,
      rawText: preview.rawText,
      rawTextTruncated: preview.rawTextTruncated,
      anomalyFlag: tx.anomalyFlag ?? false,
      anomalyReason: tx.anomalyReason ?? null,
      entryType: tx.entryType ?? 'normal',
      matchedTransactionId: tx.matchedTransactionId ?? null,
    };
  });
  const nextIdx = startIdx + items.length;
  const hasMore = nextIdx < filtered.length;

  return {
    filter: {
      categoryId: query.categoryId ?? null,
      categoryIds: query.categoryIds?.length ? [...new Set(query.categoryIds)] : null,
      from: query.from ?? null,
      to: query.to ?? null,
      direction: query.direction ?? null,
      entryType: query.entryType ?? 'normal',
      keyword,
    },
    summary: {
      expenseCents: summaryExpenseCents,
      incomeCents: summaryIncomeCents,
      count: summaryCount,
    },
    items,
    page: {
      limit,
      hasMore,
      nextCursor: hasMore ? String(nextIdx) : null,
    },
    meta: {
      unit: 'cent',
      isEmpty: filtered.length === 0,
    },
  };
}
