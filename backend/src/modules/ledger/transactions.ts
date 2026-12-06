import type { Db } from '../../db/client.ts';
import { AppError } from '../../shared/errors.ts';
import {
  readTransactionAnomalyReason,
  type TransactionAnomalyReason
} from '../audit/transaction-anomaly.ts';
import type { Direction } from './types.ts';

export interface TransactionListQuery {
  readonly categoryId?: number;
  /** v1.14：多选类别；与 categoryId 互斥。 */
  readonly categoryIds?: readonly number[];
  readonly from?: string;
  readonly to?: string;
  readonly direction?: 'expense' | 'income';
  readonly limit?: number;
  readonly cursor?: string;
  /** 默认只列正常账单；all 表示包含退款/还款的中性记录。 */
  readonly entryType?: 'normal' | 'refund' | 'repayment' | 'loan' | 'all';
  /** 按商户或完整备注模糊匹配（trim 后最长 50 个 Unicode code point）。 */
  readonly keyword?: string;
}

export interface TransactionItem {
  id: string;
  direction: Direction;
  amountCents: number;
  merchant: string;
  rawText: string | null;
  rawTextTruncated: boolean;
  occurredAt: string;
  occurredDate: string;
  category: { id: number; name: string; color: string; icon: string } | null;
  categoryConfidence: number | null;
  sourceModality: string;
  sourceRef: string | null;
  status: string;
  anomalyFlag: boolean;
  /** v1.16：单笔异常原因；非异常为 null。 */
  anomalyReason: TransactionAnomalyReason | null;
  entryType: 'normal' | 'refund' | 'repayment' | 'loan';
  settledAt: string | null;
  /** v1.6：退款/还款匹配到的原账单 id；normal 或未匹配为 null。 */
  matchedTransactionId: string | null;
}

export interface TransactionListResult {
  filter: {
    categoryId: number | null;
    categoryIds: number[] | null;
    from: string | null;
    to: string | null;
    direction: 'expense' | 'income' | null;
    entryType: 'normal' | 'refund' | 'repayment' | 'loan' | 'all';
    keyword: string | null;
  };
  summary: { count: number; expenseCents: number; incomeCents: number };
  items: TransactionItem[];
  page: { limit: number; hasMore: boolean; nextCursor: string | null };
  meta: { unit: 'cent'; isEmpty: boolean };
}

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
/** 游标携带 occurred_at，用于同日精确翻页；兼容历史非 +08:00 偏移。 */
const DATETIME_RE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?(?:Z|[+-]\d{2}:\d{2})$/;
const MAX_LIMIT = 100;
const MAX_KEYWORD_CODE_POINTS = 50;
const MAX_RAW_TEXT_CODE_POINTS = 200;

/** 校验 YYYY-MM-DD 是真实日历日期，拒绝 2026-02-31 这类会被 Date 滚动的输入。 */
function isCalendarDate(value: string): boolean {
  if (!DATE_RE.test(value)) {
    return false;
  }
  const [year, month, day] = value.split('-').map(Number) as [number, number, number];
  const date = new Date(Date.UTC(year, month - 1, day));
  return (
    date.getUTCFullYear() === year &&
    date.getUTCMonth() + 1 === month &&
    date.getUTCDate() === day
  );
}

function invalid(message: string, field?: string): never {
  throw new AppError(
    'INVALID_QUERY_PARAM',
    422,
    message,
    field !== undefined ? { field } : undefined
  );
}

/** 规范化 keyword：先 trim，空白视为未传（null），再按 Unicode code point 限制 50 字符。 */
function normalizeKeyword(raw: string | undefined): string | null {
  if (raw === undefined) {
    return null;
  }
  const trimmed = raw.trim();
  if (trimmed === '') {
    return null;
  }
  if ([...trimmed].length > MAX_KEYWORD_CODE_POINTS) {
    invalid(`keyword 最长 ${MAX_KEYWORD_CODE_POINTS} 个字符`, 'keyword');
  }
  return trimmed;
}

/** 转义 SQL LIKE 通配符：必须先替换反斜杠，再替换 % 与 _。 */
function escapeLikePattern(keyword: string): string {
  return keyword.replaceAll('\\', '\\\\').replaceAll('%', '\\%').replaceAll('_', '\\_');
}

/** 生成入库原文快照的预览前缀：先 trim，空值归一 null，超 200 code point 截断。 */
function formatRawTextPreview(note: string | null): { rawText: string | null; rawTextTruncated: boolean } {
  if (note === null) {
    return { rawText: null, rawTextTruncated: false };
  }
  const trimmed = note.trim();
  if (trimmed === '') {
    return { rawText: null, rawTextTruncated: false };
  }
  const codePoints = [...trimmed];
  if (codePoints.length > MAX_RAW_TEXT_CODE_POINTS) {
    return {
      rawText: codePoints.slice(0, MAX_RAW_TEXT_CODE_POINTS).join(''),
      rawTextTruncated: true
    };
  }
  return { rawText: trimmed, rawTextTruncated: false };
}

function encodeCursor(occurredAt: string, id: string): string {
  return Buffer.from(`${occurredAt}|${id}`, 'utf8').toString('base64url');
}

function decodeCursor(cursor: string): { occurredAt: string; id: string } {
  let decoded: string;
  try {
    decoded = Buffer.from(cursor, 'base64url').toString('utf8');
  } catch {
    invalid('cursor 无效');
  }
  const separator = decoded.indexOf('|');
  if (separator <= 0) {
    invalid('cursor 无效');
  }
  const occurredAt = decoded.slice(0, separator);
  const id = decoded.slice(separator + 1);
  if (!DATETIME_RE.test(occurredAt) || id === '') {
    invalid('cursor 无效');
  }
  return { occurredAt, id };
}

interface ListRow {
  id: string;
  direction: Direction;
  amount_cents: number;
  merchant: string;
  note: string | null;
  occurred_at: string;
  occurred_date: string;
  category_confidence: number | null;
  source_modality: string;
  source_ref: string | null;
  status: string;
  anomaly_flag: number;
  anomaly_reason: string | null;
  category_id: number | null;
  category_name: string | null;
  category_color: string | null;
  category_icon: string | null;
  entry_type: 'normal' | 'refund' | 'repayment' | 'loan';
  settled_at: string | null;
  matched_transaction_id: string | null;
}

/** 按契约 §2.3 返回账单一览：游标分页 + 整个筛选集汇总。 */
export function listTransactions(db: Db, userId: string, query: TransactionListQuery): TransactionListResult {
  const limit = query.limit ?? 20;
  if (!Number.isInteger(limit) || limit < 1 || limit > MAX_LIMIT) {
    invalid(`limit 必须是 1–${MAX_LIMIT} 的整数`);
  }
  for (const value of [query.from, query.to]) {
    if (value !== undefined && !isCalendarDate(value)) {
      invalid('from/to 必须是真实日历日期 YYYY-MM-DD');
    }
  }
  if (query.from !== undefined && query.to !== undefined && query.from > query.to) {
    invalid('from 不能晚于 to');
  }
  const keyword = normalizeKeyword(query.keyword);
  if (query.categoryId !== undefined && query.categoryIds !== undefined) {
    invalid('categoryId 与 categoryIds 不能同时使用', 'categoryIds');
  }
  if (query.categoryIds !== undefined) {
    if (query.categoryIds.length === 0 || query.categoryIds.some((id) => !Number.isInteger(id) || id <= 0)) {
      invalid('categoryIds 必须是逗号分隔的正整数', 'categoryIds');
    }
  }

  const filterConditions: string[] = [];
  const filterParams: Array<string | number> = [];
  if (query.categoryId !== undefined) {
    filterConditions.push('t.category_id = ?');
    filterParams.push(query.categoryId);
  }
  if (query.categoryIds !== undefined) {
    filterConditions.push(`t.category_id IN (${query.categoryIds.map(() => '?').join(', ')})`);
    filterParams.push(...query.categoryIds);
  }
  if (query.from !== undefined) {
    filterConditions.push('t.occurred_date >= ?');
    filterParams.push(query.from);
  }
  if (query.to !== undefined) {
    filterConditions.push('t.occurred_date <= ?');
    filterParams.push(query.to);
  }
  if (query.direction !== undefined) {
    filterConditions.push('t.direction = ?');
    filterParams.push(query.direction);
  }
  if (keyword !== null) {
    const likePattern = `%${escapeLikePattern(keyword)}%`;
    filterConditions.push("(t.merchant LIKE ? ESCAPE '\\' OR t.note LIKE ? ESCAPE '\\')");
    filterParams.push(likePattern, likePattern);
  }

  const entryType = query.entryType ?? 'normal';
  const baseConditions = ['t.user_id = ?', "t.status = 'confirmed'", ...filterConditions];
  const baseParams: Array<string | number> = [userId, ...filterParams];
  if (entryType !== 'all') {
    baseConditions.push('t.entry_type = ?');
    baseParams.push(entryType);
  }

  const summaryConditions = [
    't.user_id = ?',
    "t.status = 'confirmed'",
    "t.entry_type = 'normal'",
    ...filterConditions
  ];
  const summaryParams: Array<string | number> = [userId, ...filterParams];
  if (entryType !== 'all' && entryType !== 'normal') {
    // 筛选集与 normal 的交集为空（例如 entryType=refund），summary 计 0。
    summaryConditions.push('t.entry_type = ?');
    summaryParams.push(entryType);
  }

  const conditions = [...baseConditions];
  const params = [...baseParams];
  if (query.cursor !== undefined) {
    const cursor = decodeCursor(query.cursor);
    conditions.push('(t.occurred_at < ? OR (t.occurred_at = ? AND t.id < ?))');
    params.push(cursor.occurredAt, cursor.occurredAt, cursor.id);
  }

  const rows = db
    .prepare(
      `SELECT t.id, t.direction, t.amount_cents, t.merchant, t.note, t.occurred_at, t.occurred_date,
              t.category_confidence, t.source_modality, t.source_ref, t.status, t.anomaly_flag, t.anomaly_reason, t.entry_type,
              t.settled_at, t.matched_transaction_id,
              c.id AS category_id, c.name AS category_name, c.color AS category_color, c.icon AS category_icon
         FROM transactions t
         LEFT JOIN categories c ON c.id = t.category_id
        WHERE ${conditions.join(' AND ')}
        ORDER BY t.occurred_at DESC, t.id DESC
        LIMIT ?`
    )
    .all(...params, limit + 1) as ListRow[];

  const hasMore = rows.length > limit;
  const pageRows = hasMore ? rows.slice(0, limit) : rows;
  const lastRow = pageRows[pageRows.length - 1];

  const summaryRow = db
    .prepare(
      `SELECT COUNT(*) AS count,
              COALESCE(SUM(CASE WHEN direction = 'expense' THEN amount_cents END), 0) AS expense_cents,
              COALESCE(SUM(CASE WHEN direction = 'income' THEN amount_cents END), 0) AS income_cents
         FROM transactions t
        WHERE ${summaryConditions.join(' AND ')}`
    )
    .get(...summaryParams) as { count: number; expense_cents: number; income_cents: number };

  const items: TransactionItem[] = pageRows.map((row) => {
    const preview = formatRawTextPreview(row.note);
    return {
      id: row.id,
      direction: row.direction,
      amountCents: row.amount_cents,
      merchant: row.merchant,
      rawText: preview.rawText,
      rawTextTruncated: preview.rawTextTruncated,
      occurredAt: row.occurred_at,
      occurredDate: row.occurred_date,
      category:
        row.category_id === null || row.category_name === null
          ? null
          : {
              id: row.category_id,
              name: row.category_name,
              color: row.category_color ?? '#6B7280',
              icon: row.category_icon ?? ''
            },
      categoryConfidence: row.category_confidence,
      sourceModality: row.source_modality,
      sourceRef: row.source_ref,
      status: row.status,
      anomalyFlag: row.anomaly_flag === 1,
      anomalyReason: row.anomaly_flag === 1 ? readTransactionAnomalyReason(row.anomaly_reason) : null,
      entryType: row.entry_type,
      settledAt: row.settled_at,
      matchedTransactionId: row.matched_transaction_id
    };
  });

  const anyRow = db
    .prepare(
      `SELECT EXISTS(
         SELECT 1 FROM transactions t WHERE ${baseConditions.join(' AND ')}
       ) AS present`
    )
    .get(...baseParams) as { present: number };

  return {
    filter: {
      categoryId: query.categoryId ?? null,
      categoryIds: query.categoryIds === undefined ? null : [...query.categoryIds],
      from: query.from ?? null,
      to: query.to ?? null,
      direction: query.direction ?? null,
      entryType,
      keyword
    },
    summary: {
      count: summaryRow.count,
      expenseCents: summaryRow.expense_cents,
      incomeCents: summaryRow.income_cents
    },
    items,
    page: {
      limit,
      hasMore,
      nextCursor: hasMore && lastRow !== undefined ? encodeCursor(lastRow.occurred_at, lastRow.id) : null
    },
    meta: { unit: 'cent', isEmpty: anyRow.present === 0 }
  };
}
