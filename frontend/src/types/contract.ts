import type { CaptureFeedbackCode } from '@gduf/capture-flow';

// 与确认流程复用唯一只读话术表；反馈码/文案变更统一在共享包维护。
export { captureFeedbackText as feedbackText } from '@gduf/capture-flow';

export type Direction = 'expense' | 'income';
/** 类别类型：负债类别（贷款/借款/本金还款）不参与收支统计。 */
export type CategoryKind = Direction | 'liability';
export type LiabilityType = 'loan' | 'borrowing';
export type StatsDirection = 'all' | Direction;
export type Modality = 'text' | 'voice' | 'image';
export type ImportStatus = 'confirmed' | 'pending_followup' | 'duplicate' | 'rejected';
export type FeedbackSeverity = 'blocking' | 'warning';
export type BudgetLevel = 'normal' | 'near' | 'over';
export type StatsDimension = 'day' | 'month' | 'year' | 'recent7';
export type StatsBasisDateField = 'occurred_date';

export type FeedbackCode = CaptureFeedbackCode;

export type HttpErrorCode =
  | 'INVALID_BATCH'
  | 'INVALID_DIMENSION_PARAM'
  | 'INVALID_QUERY_PARAM'
  | 'CATEGORY_NOT_FOUND'
  | 'CATEGORY_IN_USE'
  | 'TRANSACTION_NOT_FOUND'
  | 'RECEIPT_NOT_FOUND'
  | 'CATEGORY_NAME_TAKEN'
  | 'CATEGORY_PRESET_PROTECTED'
  | 'CATEGORY_KIND_MISMATCH'
  | 'BUDGET_NOT_FOUND'
  | 'BUDGET_CONFLICT'
  | 'EMAIL_NOT_CONFIGURED'
  | 'INVALID_EMAIL'
  | 'EMAIL_CODE_INVALID'
  | 'EMAIL_CODE_EXPIRED'
  | 'EMAIL_ALREADY_BOUND'
  | 'EMAIL_NOT_VERIFIED'
  | 'EMAIL_RATE_LIMITED'
  | 'INVALID_ASSISTANT_INPUT'
  | 'INVALID_UPLOAD'
  | 'INVALID_CAPTURE_INPUT'
  | 'CAPTURE_EMPTY_RECOGNITION'
  | 'AI_UPSTREAM_ERROR'
  | 'INTERNAL_ERROR'
  | 'UNAUTHORIZED'
  | 'INVALID_AUTH_INPUT'
  | 'AUTH_USERNAME_TAKEN'
  | 'AUTH_RATE_LIMITED'
  | 'AUTH_REGISTRATION_DISABLED'
  | 'AUTH_SESSION_NOT_FOUND'
  | 'FORBIDDEN';

export interface ImportRecord {
  recordId: string;
  userId: string;
  direction: Direction | null;
  amount: number | null;
  merchant: string | null;
  occurredAt: string | null;
  chatAt: string | null;
  /** 契约 §1.3：退款/还款场景下的原账单 id；普通记账不传。 */
  originalTransactionId?: string | null;
  rawText: string;
  modality: Modality;
  sourceRef: string | null;
  confidence: number | null;
  idempotencyKey: string;
}

export interface ImportBatch {
  version: 1;
  batchId: string;
  sentAt: string;
  records: ImportRecord[];
}

export interface ImportCategoryRef {
  id: number;
  name: string;
  kind: Direction;
}

export interface FeedbackItem {
  field: string | null;
  code: FeedbackCode;
  severity: FeedbackSeverity;
  candidates?: { id: number; name: string }[];
}

export interface ImportResultItem {
  recordId: string;
  status: ImportStatus;
  transactionId: string | null;
  /** 契约 §1.4：匹配到的原账单 id；未匹配或普通记账为 null。 */
  matchedTransactionId?: string | null;
  direction: Direction;
  occurredAt: string | null;
  category: ImportCategoryRef | null;
  confidence: number | null;
  feedback: FeedbackItem[];
}

export interface ImportResult {
  batchId: string;
  results: ImportResultItem[];
}

export interface CategoryItem {
  id: number;
  name: string;
  kind: CategoryKind;
  /** 现金流方向；负债类别必填，普通类别等于 kind。 */
  direction: Direction;
  liabilityType: LiabilityType | null;
  color: string;
  icon: string;
  isPreset: boolean;
  isActive: boolean;
}

export interface CategoryRef {
  id: number;
  name: string;
  color: string;
  icon: string;
}

export interface TopCategory {
  categoryId: number;
  name: string;
  totalCents: number;
  ratio: number;
}

export interface StatsRange {
  start: string;
  end: string;
}

export interface StatsSummary {
  expenseCents: number;
  incomeCents: number;
  netCents: number;
  count: number;
  topCategory: TopCategory | null;
}

export interface StatsCategory {
  categoryId: number;
  name: string;
  kind: Direction;
  color: string;
  custom: boolean;
  totalCents: number;
  count: number;
  ratio: number;
}

export interface StatsBucket {
  period: string;
  expenseCents: number;
  incomeCents: number;
  count: number;
  categories: StatsCategory[];
}

export interface StatsMeta {
  unit: 'cent';
  basis: { dateField: StatsBasisDateField; timezone: string; includeVoid: boolean };
  generatedAt: string;
  isEmpty: boolean;
}

export interface StatsResponse {
  dimension: StatsDimension;
  range: StatsRange;
  direction: StatsDirection;
  summary: StatsSummary;
  buckets: StatsBucket[];
  meta: StatsMeta;
}

export interface RecordingStage {
  level: number;
  name: string;
  thresholdDays: number;
}

export interface RecordingProgress {
  totalRecordedDays: number;
  today: string;
  stage: RecordingStage;
  nextStage: RecordingStage | null;
  daysToNextStage: number | null;
  recent7: StatsBucket[];
}

export interface TransactionFilter {
  categoryId: number | null;
  categoryIds: number[] | null;
  from: string | null;
  to: string | null;
  direction: Direction | null;
  entryType: 'normal' | 'refund' | 'repayment' | 'loan' | 'all';
  keyword: string | null;
}

export interface TransactionSummary {
  expenseCents: number;
  incomeCents: number;
  count: number;
}

export interface TransactionItem {
  id: string;
  direction: Direction;
  amountCents: number;
  merchant: string | null;
  /** 契约 §2.3 v1.10：入库原文快照前缀（先 trim 再截断 200 code point，PATCH 不更新）。 */
  rawText?: string | null;
  rawTextTruncated?: boolean;
  occurredAt: string;
  occurredDate: string;
  category: CategoryRef | null;
  categoryConfidence: number | null;
  sourceModality: Modality;
  sourceRef: string | null;
  status: string;
  anomalyFlag: boolean | null;
  /** 契约 §2.3 v1.16：单笔异常原因；非异常或 mock 数据为 null/缺省。 */
  anomalyReason?: {
    code: 'amount_above_category_median';
    categoryId: number;
    medianCents: number;
    deltaCents: number;
    deltaPercent: number;
    baselineMonthCount: number;
    baselineTransactionCount: number;
  } | null;
  entryType?: 'normal' | 'refund' | 'repayment' | 'loan';
  settledAt?: string | null;
  /** 契约 §2.3 v1.6：退款/还款匹配到的原账单 id；normal 或未匹配为 null。 */
  matchedTransactionId?: string | null;
}

export interface TransactionPage {
  limit: number;
  hasMore: boolean;
  nextCursor: string | null;
}

export interface TransactionMeta {
  unit: 'cent';
  isEmpty: boolean;
}

export interface TransactionListResponse {
  filter: TransactionFilter;
  summary: TransactionSummary;
  items: TransactionItem[];
  page: TransactionPage;
  meta: TransactionMeta;
}

export interface BudgetCategoryRef {
  id: number;
  name: string;
}

export interface BudgetItem {
  id: number;
  scope: 'total' | 'category';
  category: BudgetCategoryRef | null;
  amountCents: number;
  spentCents: number;
  remainingCents: number;
  usageRatio: number;
  level: BudgetLevel;
  alertThresholds: number[];
}

export interface BudgetInput {
  month: string;
  scope: 'total' | 'category';
  categoryId: number | null;
  amountCents: number;
  alertThresholds: number[];
}

export interface ErrorDetail {
  code: HttpErrorCode;
  message: string;
  field?: string | null;
}

export interface ApiErrorBody {
  error: ErrorDetail;
}

export interface StatsQuery {
  categoryIds?: number[];
  breakdownBy?: 'category';
  dimension: StatsDimension;
  direction?: StatsDirection;
  date?: string;
  month?: string;
  year?: string;
}

export interface TransactionQuery {
  cursor?: string | null;
  limit?: number;
  categoryId?: number | null;
  categoryIds?: number[];
  direction?: Direction | null;
  from?: string | null;
  to?: string | null;
  entryType?: 'normal' | 'refund' | 'repayment' | 'loan' | 'all';
  keyword?: string | null;
}

export interface PatchTransactionInput {
  categoryId?: number;
  amountCents?: number;
  merchant?: string;
  occurredAt?: string;
}

export interface PatchedTransaction {
  id: string;
  direction: Direction;
  amountCents: number;
  merchant: string | null;
  occurredAt: string;
  status: string;
  category: { id: number; name: string; kind: CategoryKind } | null;
}

export interface VoidTransactionResult {
  id: string;
  status: 'void';
}

export interface LiabilityBalance {
  totalCents: number;
  loanCents: number;
  borrowingCents: number;
  openLoanCount: number;
  openBorrowingCount: number;
  asOf: string;
}
