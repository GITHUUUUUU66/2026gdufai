/** SMTP 凭证仅用于服务端的预算邮件。 */
export interface SmtpConfig {
  readonly host: string;
  readonly port: number;
  readonly user: string;
  readonly password: string;
  /** 验证码摘要密钥；未单独配置时回落 SMTP_PASSWORD。 */
  readonly codeSecret: string;
  readonly to?: string;
}

const MAILBOX = /^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]+$/;

/** 发件配置启用邮箱服务；固定收件人是主账号的兼容回退。 */
export function loadSmtpConfig(env: NodeJS.ProcessEnv): {
  smtp?: SmtpConfig;
  smtpMissingFields?: readonly string[];
} {
  const required = {
    SMTP_HOST: env.SMTP_HOST?.trim(),
    SMTP_USER: env.SMTP_USER?.trim(),
    SMTP_PASSWORD: env.SMTP_PASSWORD
  };
  const to = env.SMTP_TO?.trim() || undefined;
  const portText = env.SMTP_PORT?.trim();
  const values = Object.entries(required);
  if (!portText && !to && values.every(([, value]) => !value?.trim())) {
    return {};
  }
  const { SMTP_HOST: host, SMTP_USER: user, SMTP_PASSWORD: password } = required;
  if (!host || !user || !password?.trim()) {
    return { smtpMissingFields: values.filter(([, value]) => !value?.trim()).map(([name]) => name) };
  }
  const port = Number(portText || '465');
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error('SMTP_PORT 必须是 1 到 65535 之间的整数');
  }
  if (!MAILBOX.test(user) || (to !== undefined && !MAILBOX.test(to))) {
    throw new Error('SMTP_USER 和 SMTP_TO 必须各填写一个完整邮箱地址');
  }
  const codeSecret = env.EMAIL_CODE_SECRET?.trim() || password;
  return { smtp: { host, port, user, password, codeSecret, to } };
}
