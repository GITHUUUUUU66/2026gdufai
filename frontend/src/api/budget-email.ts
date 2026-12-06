import { request } from './request';

export interface BudgetEmailSettings {
  available: boolean;
  email: string | null;
  pendingEmail: string | null;
  verificationStatus: 'sending' | 'sent' | 'failed' | null;
  enabled: boolean;
  usesServerDefault: boolean;
}

const SETTINGS_PATH = '/api/budgets/email-settings';

/** 读取当前登录账号的邮件提醒设置。 */
export function getBudgetEmailSettings(signal?: AbortSignal): Promise<BudgetEmailSettings> {
  return request(SETTINGS_PATH, { signal });
}

/** 请求向收件地址发送一次性验证码。 */
export function requestBudgetEmailCode(email: string, signal?: AbortSignal): Promise<BudgetEmailSettings> {
  return request(`${SETTINGS_PATH}/verification`, { method: 'POST', body: JSON.stringify({ email }), signal });
}

/** 核对验证码并完成绑定或换绑。 */
export function confirmBudgetEmailCode(code: string, signal?: AbortSignal): Promise<BudgetEmailSettings> {
  return request(`${SETTINGS_PATH}/verification/confirm`, { method: 'POST', body: JSON.stringify({ code }), signal });
}

/** 更新当前账号的预算邮件提醒开关。 */
export function setBudgetEmailEnabled(enabled: boolean, signal?: AbortSignal): Promise<BudgetEmailSettings> {
  return request(SETTINGS_PATH, { method: 'PATCH', body: JSON.stringify({ enabled }), signal });
}
