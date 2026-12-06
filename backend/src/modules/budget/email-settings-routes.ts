import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { AppError } from '../../shared/errors.ts';
import { createBudgetMailSender, smtpErrorDetails } from './email.ts';
import { markVerificationDelivery } from './email-settings-repository.ts';
import {
  confirmEmailVerification, getBudgetEmailSettings, startEmailVerification, updateEmailEnabled
} from './email-settings.ts';

const SETTINGS_PATH = '/api/budgets/email-settings';

async function requireAccount(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  reply.header('Cache-Control', 'private, no-store');
  if (request.authMethod !== 'cookie') throw new AppError('UNAUTHORIZED', 401, '请登录账号后设置邮件提醒');
}

function bodyField(body: unknown, field: string): unknown {
  return typeof body === 'object' && body !== null ? (body as Record<string, unknown>)[field] : undefined;
}

/** 邮箱由已登录用户设置；验证码发信独立于 HTTP 请求和数据库事务。 */
export function registerBudgetEmailSettingsRoutes(app: FastifyInstance): void {
  const { db, config } = app;
  const smtp = config.smtp;
  const send = smtp ? createBudgetMailSender(smtp) : undefined;
  const sending = new Set<Promise<void>>();

  app.get(SETTINGS_PATH, { preHandler: requireAccount }, async (request) =>
    getBudgetEmailSettings(db, config, request.authUserId)
  );
  app.post(`${SETTINGS_PATH}/verification`, { preHandler: requireAccount }, async (request, reply) => {
    if (!smtp || !send) throw new AppError('EMAIL_NOT_CONFIGURED', 503, '服务器未配置邮件服务');
    const userId = request.authUserId;
    const { email, challengeId, code } = startEmailVerification(db, userId, bodyField(request.body, 'email'), smtp.codeSecret);

    const task = send({
      subject: '其喵理财 · 邮箱验证',
      text: `你的邮箱验证码是 ${code}，10 分钟有效。如果这不是你的操作，请忽略此邮件。`
    }, email).then(() => {
      markVerificationDelivery(db, userId, challengeId, 'sent');
    }, (error: unknown) => {
      markVerificationDelivery(db, userId, challengeId, 'failed');
      app.log.warn(smtpErrorDetails(error), '邮箱验证码 SMTP 投递失败');
    }).catch(() => app.log.error('保存邮箱验证码投递结果失败')).finally(() => { sending.delete(task); });

    sending.add(task);
    return reply.status(202).send(getBudgetEmailSettings(db, config, userId));
  });
  app.post(`${SETTINGS_PATH}/verification/confirm`, { preHandler: requireAccount }, async (request) => {
    if (!smtp) throw new AppError('EMAIL_NOT_CONFIGURED', 503, '服务器未配置邮件服务');
    confirmEmailVerification(db, request.authUserId, bodyField(request.body, 'code'), smtp.codeSecret);
    return getBudgetEmailSettings(db, config, request.authUserId);
  });
  app.patch(SETTINGS_PATH, { preHandler: requireAccount }, async (request) => {
    updateEmailEnabled(db, config, request.authUserId, bodyField(request.body, 'enabled'));
    return getBudgetEmailSettings(db, config, request.authUserId);
  });

  app.addHook('onClose', async () => { await Promise.all(sending); });
}
