import type {
  BudgetInput,
  BudgetItem,
  CategoryItem,
  ImportBatch,
  ImportResult,
  LiabilityBalance,
  PatchedTransaction,
  PatchTransactionInput,
  RecordingProgress,
  StatsQuery,
  StatsResponse,
  TransactionListResponse,
  TransactionQuery,
  VoidTransactionResult,
} from '../types/contract';
import { createApiError, isMockEnabled, request } from './request';
import { nowIso } from '../utils/datetime';
import {
  mockDeleteBudget,
  mockGetBudgets,
  mockGetCategories,
  mockListTransactions,
  mockPatchTransaction,
  mockPutBudget,
  mockVoidTransaction,
} from '../mock/db';
import { mockGetRecordingProgress, mockGetStats } from '../mock/stats';
import { mockLiabilityBalance } from '../mock/liability';
import { mockImportBatch } from '../mock/import';

/**
 * 获取全量预设类别字典（裸数组）。
 */
export async function getCategories(): Promise<CategoryItem[]> {
  if (isMockEnabled()) {
    return mockGetCategories();
  }
  return request<CategoryItem[]>('/api/categories', { expectArray: true });
}

/**
 * 按维度获取收支统计与桶分布数据。
 * @param query 统计维度与可选时间参数
 */
export async function getStats(query: StatsQuery): Promise<StatsResponse> {
  if (isMockEnabled()) {
    return mockGetStats(query);
  }
  const params = new URLSearchParams();
  params.set('dimension', query.dimension);
  if (query.breakdownBy) params.set('breakdownBy', query.breakdownBy);
  if (query.categoryIds?.length) params.set('categoryIds', query.categoryIds.join(','));
  if (query.direction) {
    params.set('direction', query.direction);
  }
  if (query.dimension !== 'recent7') {
    const today = nowIso().slice(0, 10);
    if (query.dimension === 'day') {
      params.set('date', query.date ?? today);
    } else if (query.dimension === 'month') {
      params.set('month', query.month ?? today.slice(0, 7));
    } else if (query.dimension === 'year') {
      params.set('year', query.year ?? today.slice(0, 4));
    }
  }
  return request<StatsResponse>(`/api/stats?${params.toString()}`);
}

/** 首页记账树读取累计记账天数、成长阶段与最近七天明细。 */
export function getRecordingProgress(): Promise<RecordingProgress> {
  return isMockEnabled()
    ? Promise.resolve(mockGetRecordingProgress(nowIso().slice(0, 10)))
    : request<RecordingProgress>('/api/stats/recording-progress');
}

/**
 * 按游标分页查询账单明细列表（严禁传 page/offset）。
 * @param query 筛选与游标参数
 * @param signal 可选的请求取消信号
 */
export async function listTransactions(query: TransactionQuery = {}, signal?: AbortSignal): Promise<TransactionListResponse> {
  if (isMockEnabled()) {
    return mockListTransactions(query);
  }
  const params = new URLSearchParams();
  if (query.cursor) params.set('cursor', query.cursor);
  if (query.limit !== undefined) params.set('limit', String(query.limit));
  if (query.categoryId !== null && query.categoryId !== undefined) {
    params.set('categoryId', String(query.categoryId));
  }
  if (query.categoryIds?.length) params.set('categoryIds', query.categoryIds.join(','));
  if (query.direction) params.set('direction', query.direction);
  if (query.from) params.set('from', query.from);
  if (query.to) params.set('to', query.to);
  if (query.entryType) params.set('entryType', query.entryType);
  if (typeof query.keyword === 'string') {
    const keyword = query.keyword.trim();
    if (keyword) params.set('keyword', keyword);
  }
  const qs = params.toString();
  return request<TransactionListResponse>(qs ? `/api/transactions?${qs}` : '/api/transactions', { signal });
}

/**
 * 获取指定月份的预算执行列表（裸数组）。
 * @param month 目标月份（YYYY-MM）
 */
export async function getBudgets(month: string): Promise<BudgetItem[]> {
  if (isMockEnabled()) {
    return mockGetBudgets(month);
  }
  const params = new URLSearchParams({ month });
  return request<BudgetItem[]>(`/api/budgets?${params.toString()}`, { expectArray: true });
}

/** 以当前权限获取账单原始小票。图片地址不包含令牌或文件路径。 */
export async function getTransactionReceipt(id: string, signal: AbortSignal): Promise<Blob> {
  if (isMockEnabled()) throw createApiError('RECEIPT_NOT_FOUND', '原始小票不可用', 'receipt');
  const image = await request(`/api/transactions/${encodeURIComponent(id)}/receipt`, {
    responseType: 'blob', cache: 'no-store', signal,
  });
  if (!image.size || !['image/jpeg', 'image/png', 'image/webp'].includes(image.type)) {
    throw createApiError('INVALID_RESPONSE', '原始小票的图片格式无效', 'receipt');
  }
  return image;
}

/**
 * 新增或幂等覆盖预算。
 * @param input 预算写入参数
 */
export async function putBudget(input: BudgetInput): Promise<BudgetItem> {
  if (isMockEnabled()) {
    return mockPutBudget(input);
  }
  return request<BudgetItem>('/api/budgets', {
    method: 'PUT',
    body: JSON.stringify(input),
  });
}

/**
 * 删除预算；成功时后端返回 204。
 * @param id 预算 id
 */
export async function deleteBudget(id: number): Promise<void> {
  if (isMockEnabled()) {
    mockDeleteBudget(id);
    return;
  }
  await request<void>(`/api/budgets/${id}`, { method: 'DELETE' });
}

/**
 * 提交多模态记账批次并返回完整入站结果（N1：返回完整 ImportResult）。
 * @param batch 入站批次对象
 */
export async function importBatch(batch: ImportBatch): Promise<ImportResult> {
  const res = isMockEnabled()
    ? await mockImportBatch(batch)
    : await request<ImportResult>('/api/transactions/import', {
        method: 'POST',
        body: JSON.stringify(batch),
      });
  if (!Array.isArray(res.results) || res.results.length === 0) {
    throw createApiError('INVALID_RESPONSE', '入站响应缺少有效的 results 列表');
  }
  return res;
}

/**
 * 读取当前用户截至服务端当天的未结清负债本金余额（契约 v1.17 §2.16）。
 */
export async function getLiabilityBalance(signal?: AbortSignal): Promise<LiabilityBalance> {
  if (isMockEnabled()) return mockLiabilityBalance();
  return request<LiabilityBalance>('/api/stats/liability-balance', { signal });
}

/**
 * 修改已确认普通账单的分类、金额、商户或发生时间。
 */
export async function patchTransaction(id: string, input: PatchTransactionInput): Promise<PatchedTransaction> {
  if (isMockEnabled()) return mockPatchTransaction(id, input);
  return request<PatchedTransaction>(`/api/transactions/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    body: JSON.stringify(input),
  });
}

/**
 * 软作废已确认普通账单（幂等）。
 */
export async function voidTransaction(id: string): Promise<VoidTransactionResult> {
  if (isMockEnabled()) return mockVoidTransaction(id);
  return request<VoidTransactionResult>(`/api/transactions/${encodeURIComponent(id)}/void`, {
    method: 'POST',
  });
}
