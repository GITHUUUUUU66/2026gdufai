import type { FastifyInstance, FastifyBaseLogger } from 'fastify';
import nodemailer from 'nodemailer';
import type { AppConfig } from '../../config/index.ts';
import type { SmtpConfig } from '../../config/smtp.ts';
import type { Db } from '../../db/client.ts';
import { claimBudgetAlertEmail, finishBudgetAlertEmail, MAX_BUDGET_EMAIL_ATTEMPTS } from './repository.ts';

const POLL_INTERVAL_MS = 2000;
const DELIVERY_LEASE_MS = 5 * 60 * 1000;
const RETRY_DELAY_MS = 30 * 1000;

const SMTP_COMMANDS = new Set([
  'CONN', 'EHLO', 'HELO', 'STARTTLS', 'AUTH', 'AUTH PLAIN', 'AUTH LOGIN', 'AUTH CRAM-MD5',
  'MAIL FROM', 'RCPT TO', 'DATA', 'QUIT'
]);

/** 当前部署的固定收件邮箱只接收主账号的预算提醒。 */
export function isBudgetEmailEnabled(config: AppConfig, userId: string): boolean {
  return config.smtp !== undefined && userId === config.demoUserId;
}

function smtpErrorDetails(error: unknown): Record<string, string | number> {
  const details: Record<string, string | number> = {};
  if (error !== null && typeof error === 'object') {
    const { code, responseCode, command } = error as Record<string, unknown>;
    if (typeof code === 'string' && /^E[A-Z0-9_]{1,31}$/.test(code)) {
      details.code = code;
    }
    if (typeof responseCode === 'number' && Number.isInteger(responseCode) && responseCode >= 100 && responseCode <= 599) {
      details.responseCode = responseCode;
    }
    if (typeof command === 'string' && SMTP_COMMANDS.has(command)) {
      details.command = command;
    }
  }
  return details;
}

interface BudgetEmailContent {
  subject: string;
  text: string;
}

/** 投递一封到期邮件，SMTP 操作在预算和账单的 SQLite 事务外执行。 */
export async function dispatchBudgetEmail(
  db: Db,
  userId: string,
  send: (message: BudgetEmailContent) => Promise<void>,
  log: Pick<FastifyBaseLogger, 'warn'>,
  clock: () => number = Date.now
): Promise<void> {
  const now = clock();
  const alert = claimBudgetAlertEmail(db, userId, now, now + DELIVERY_LEASE_MS);
  if (alert === undefined) {
    return;
  }

  try {
    await send({
      subject: `记账助手预算提醒 · ${alert.month} · 达到 ${alert.threshold}%`,
      text: [
        `预算：${alert.month} ${alert.categoryName ?? '月度总预算'}`,
        `告警阈值：${alert.threshold}%`,
        `触发时已用：${(alert.spentCents / 100).toFixed(2)} 元`,
        `触发时预算：${(alert.amountCents / 100).toFixed(2)} 元`,
        `触发时间：${alert.triggeredAt}`
      ].join('\n')
    });
  } catch (error) {
    const exhausted = alert.attempts >= MAX_BUDGET_EMAIL_ATTEMPTS;
    finishBudgetAlertEmail(db, alert, false, exhausted ? 0 : clock() + RETRY_DELAY_MS);
    log.warn(
      { alertId: alert.id, attempts: alert.attempts, exhausted, ...smtpErrorDetails(error) },
      '预算提醒 SMTP 投递失败'
    );
    return;
  }
  finishBudgetAlertEmail(db, alert, true, 0);
}

/** 仅在 SMTP 配置完整且 HTTP 服务实际监听时启动投递。 */
export function registerBudgetEmailNotifications(app: FastifyInstance, smtp: SmtpConfig): void {
  const transport = nodemailer.createTransport({
    host: smtp.host,
    port: smtp.port,
    secure: smtp.port === 465,
    requireTLS: smtp.port !== 465,
    auth: { user: smtp.user, pass: smtp.password },
    connectionTimeout: 10000,
    greetingTimeout: 10000,
    socketTimeout: 15000
  });
  const send = async (message: BudgetEmailContent): Promise<void> => {
    await transport.sendMail({ from: smtp.user, to: smtp.to, ...message });
  };

  let timer: ReturnType<typeof setInterval> | undefined;
  let inFlight: Promise<void> | undefined;
  const poll = (): void => {
    inFlight ??= dispatchBudgetEmail(app.db, app.config.demoUserId, send, app.log)
      .catch(() => app.log.error('处理预算邮件待发记录失败'))
      .finally(() => { inFlight = undefined; });
  };

  app.addHook('onListen', async () => {
    timer = setInterval(poll, POLL_INTERVAL_MS);
    timer.unref();
    poll();
  });
  app.addHook('onClose', async () => {
    clearInterval(timer);
    await inFlight;
  });
}
