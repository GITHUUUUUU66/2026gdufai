import type { AuditConfig } from '../../config/audit.ts';

/** 审计结果状态：正常、历史不足、审计月无账单。 */
export type AuditStatus = 'ok' | 'insufficient_history' | 'empty_month';

export type AuditDirection = 'expense' | 'income';

/** 回显的阈值，键名与契约 §2.15 一致（金额为整数分）。 */
export type AuditThresholds = AuditConfig;

/** 单方向的汇总对比；非 `ok` 状态下中位数/差额/百分比为 null。 */
export interface AuditSummaryEntry {
  readonly observedCents: number;
  readonly medianCents: number | null;
  readonly deltaCents: number | null;
  readonly deltaPercent: number | null;
}

export interface AuditFinding {
  readonly categoryId: number;
  readonly categoryName: string;
  readonly direction: AuditDirection;
  readonly observedCents: number;
  readonly medianCents: number;
  /** 观察值 − 中位数；新增类别即观察值。 */
  readonly deltaCents: number;
  /** 相对中位数的百分比（保留 1 位小数）；中位数为 0 时为 null。 */
  readonly deltaPercent: number | null;
  readonly isNew: boolean;
}

export interface MonthlyAuditResult {
  readonly month: string;
  readonly status: AuditStatus;
  /** 参与计算的基线月（升序）；历史不足时仍是窗口内的有效月份。 */
  readonly baselineMonths: string[];
  /** 审计月之前有有效账单的完整自然月数量（不限于窗口）。 */
  readonly availableBaselineMonths: number;
  readonly thresholds: AuditThresholds;
  readonly summary: {
    readonly expense: AuditSummaryEntry;
    readonly income: AuditSummaryEntry;
  };
  /** 支出高于中位数的类别，按增额降序。 */
  readonly expenseAboveMedian: AuditFinding[];
  /** 收入低于中位数的类别，按差额升序（缺口最大在前）。 */
  readonly incomeBelowMedian: AuditFinding[];
  /** 新增收入类别，按观察金额降序。 */
  readonly newIncomeCategories: AuditFinding[];
  readonly meta: {
    readonly unit: 'cent';
    readonly timezone: 'Asia/Shanghai';
    readonly generatedAt: string;
  };
}
