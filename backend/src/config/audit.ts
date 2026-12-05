/**
 * 月度收支异常审计的阈值配置（契约 v1.13 §2.15）。
 * 所有阈值都允许环境变量覆盖，并在 `GET /api/audit/monthly` 的响应里原样回显。
 */
export interface AuditConfig {
  /** 基线月数：审计月之前取最近 N 个有有效账单的完整自然月。 */
  readonly baselineMonths: number;
  /** 冷启动门限：基线窗口内有效月份少于此值时返回 `insufficient_history`。 */
  readonly minBaselineMonths: number;
  /** 支出类别触发异常的最小增额（分）。 */
  readonly expenseMinDeltaCents: number;
  /** 支出类别触发异常的最小涨幅（百分比，正数）。 */
  readonly expenseMinPercent: number;
  /** 收入类别触发异常的最小缺口（分，正数）。 */
  readonly incomeMinDeltaCents: number;
  /** 收入类别触发异常的最小跌幅（百分比，正数）。 */
  readonly incomeMinPercent: number;
  /** 新增类别进入审计结果的最小金额（分）。 */
  readonly newCategoryMinCents: number;
}

export const DEFAULT_AUDIT_CONFIG: AuditConfig = {
  baselineMonths: 3,
  minBaselineMonths: 2,
  expenseMinDeltaCents: 3000,
  expenseMinPercent: 30,
  incomeMinDeltaCents: 10000,
  incomeMinPercent: 20,
  newCategoryMinCents: 5000
};

function readInt(
  env: NodeJS.ProcessEnv,
  name: string,
  fallback: number,
  min: number,
  max: number
): number {
  const raw = env[name];
  if (raw === undefined || raw.trim() === '') {
    return fallback;
  }
  const trimmed = raw.trim();
  // 只接受纯十进制整数：`Number.parseInt` 会把 `3abc`、`3.5`、`0x10` 悄悄截成 3/3/0。
  if (!/^\d+$/u.test(trimmed)) {
    throw new Error(`环境变量 ${name} 必须是 ${min} 到 ${max} 之间的整数，当前值: ${raw}`);
  }
  const parsed = Number(trimmed);
  if (!Number.isInteger(parsed) || parsed < min || parsed > max) {
    throw new Error(`环境变量 ${name} 必须是 ${min} 到 ${max} 之间的整数，当前值: ${raw}`);
  }
  return parsed;
}

/**
 * 读取并校验审计阈值；非法值在启动期直接抛错，避免运行期静默降级。
 */
export function loadAuditConfig(env: NodeJS.ProcessEnv = process.env): AuditConfig {
  const baselineMonths = readInt(env, 'AUDIT_BASELINE_MONTHS', DEFAULT_AUDIT_CONFIG.baselineMonths, 1, 24);
  const minBaselineMonths = readInt(
    env,
    'AUDIT_MIN_BASELINE_MONTHS',
    // 未显式配置时，冷启动门限不能超过基线窗口本身。
    Math.min(DEFAULT_AUDIT_CONFIG.minBaselineMonths, baselineMonths),
    1,
    baselineMonths
  );
  return {
    baselineMonths,
    minBaselineMonths,
    expenseMinDeltaCents: readInt(
      env,
      'AUDIT_EXPENSE_MIN_DELTA_CENTS',
      DEFAULT_AUDIT_CONFIG.expenseMinDeltaCents,
      0,
      100_000_000
    ),
    expenseMinPercent: readInt(
      env,
      'AUDIT_EXPENSE_MIN_PERCENT',
      DEFAULT_AUDIT_CONFIG.expenseMinPercent,
      0,
      1000
    ),
    incomeMinDeltaCents: readInt(
      env,
      'AUDIT_INCOME_MIN_DELTA_CENTS',
      DEFAULT_AUDIT_CONFIG.incomeMinDeltaCents,
      0,
      100_000_000
    ),
    incomeMinPercent: readInt(env, 'AUDIT_INCOME_MIN_PERCENT', DEFAULT_AUDIT_CONFIG.incomeMinPercent, 0, 1000),
    newCategoryMinCents: readInt(
      env,
      'AUDIT_NEW_CATEGORY_MIN_CENTS',
      DEFAULT_AUDIT_CONFIG.newCategoryMinCents,
      0,
      100_000_000
    )
  };
}
