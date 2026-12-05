import { isMockEnabled, request } from './request';
import { mockMonthlyAudit } from '../mock/audit';

export type AuditStatus = 'ok' | 'insufficient_history' | 'empty_month';
export type AuditDirection = 'expense' | 'income';

/** 服务端本次实际生效的审计阈值（与 AUDIT_* 环境变量一一对应）。 */
export interface AuditThresholds {
  baselineMonths: number;
  minBaselineMonths: number;
  expenseMinDeltaCents: number;
  expenseMinPercent: number;
  incomeMinDeltaCents: number;
  incomeMinPercent: number;
  newCategoryMinCents: number;
}

export interface AuditSummaryEntry {
  observedCents: number;
  medianCents: number | null;
  deltaCents: number | null;
  deltaPercent: number | null;
}

export interface AuditFinding {
  categoryId: number;
  categoryName: string;
  direction: AuditDirection;
  observedCents: number;
  medianCents: number;
  deltaCents: number;
  /** 中位数为 0（新增类别）时为 null。 */
  deltaPercent: number | null;
  isNew: boolean;
}

export interface MonthlyAuditResult {
  month: string;
  status: AuditStatus;
  baselineMonths: string[];
  availableBaselineMonths: number;
  thresholds: AuditThresholds;
  summary: { expense: AuditSummaryEntry; income: AuditSummaryEntry };
  expenseAboveMedian: AuditFinding[];
  incomeBelowMedian: AuditFinding[];
  newIncomeCategories: AuditFinding[];
  meta: { unit: 'cent'; timezone: string; generatedAt: string };
}

/**
 * 获取指定月份（省略则上一个完整自然月）的月度收支异常审计结果。
 * 契约 v1.13 §2.15；只读，不写 anomaly_flag。
 * @param month 审计月（YYYY-MM）
 * @param signal 可选的请求取消信号
 */
export async function getMonthlyAudit(month?: string, signal?: AbortSignal): Promise<MonthlyAuditResult> {
  if (isMockEnabled()) {
    return mockMonthlyAudit(month);
  }
  const qs = month === undefined ? '' : `?month=${encodeURIComponent(month)}`;
  return request<MonthlyAuditResult>(`/api/audit/monthly${qs}`, { signal });
}
