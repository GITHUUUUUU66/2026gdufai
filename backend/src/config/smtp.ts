/** SMTP 凭证仅用于服务端的预算邮件。 */
export interface SmtpConfig {
  readonly host: string;
  readonly port: number;
  readonly user: string;
  readonly password: string;
  readonly to: string;
}

const MAILBOX = /^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]+$/;

/** 只有填写了完整的发件和收件配置，才启用邮箱通知。 */
export function loadSmtpConfig(env: NodeJS.ProcessEnv): {
  smtp?: SmtpConfig;
  smtpMissingFields?: readonly string[];
} {
  const required = {
    SMTP_HOST: env.SMTP_HOST?.trim(),
    SMTP_USER: env.SMTP_USER?.trim(),
    SMTP_PASSWORD: env.SMTP_PASSWORD,
    SMTP_TO: env.SMTP_TO?.trim()
  };
  const portText = env.SMTP_PORT?.trim();
  const values = Object.entries(required);
  if (!portText && values.every(([, value]) => !value?.trim())) {
    return {};
  }
  const { SMTP_HOST: host, SMTP_USER: user, SMTP_PASSWORD: password, SMTP_TO: to } = required;
  if (!host || !user || !password?.trim() || !to) {
    return { smtpMissingFields: values.filter(([, value]) => !value?.trim()).map(([name]) => name) };
  }
  const port = Number(portText || '465');
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error('SMTP_PORT 必须是 1 到 65535 之间的整数');
  }
  if (!MAILBOX.test(user) || !MAILBOX.test(to)) {
    throw new Error('SMTP_USER 和 SMTP_TO 必须各填写一个完整邮箱地址');
  }
  return { smtp: { host, port, user, password, to } };
}
