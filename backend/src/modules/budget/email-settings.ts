import { createHmac, randomInt, randomUUID, timingSafeEqual } from 'node:crypto';
import type { AppConfig } from '../../config/index.ts';
import type { Db } from '../../db/client.ts';
import { AppError } from '../../shared/errors.ts';
import {
  bindVerifiedEmail, cancelPendingEmails, consumeVerification, deleteEmailSetting,
  deleteOldVerificationRequests, emailBelongsToAnotherUser, incrementVerificationAttempts,
  readEmailSetting, readVerification, recordVerificationRequest, saveEmailEnabled, saveVerification,
  verificationRetryAfter
} from './email-settings-repository.ts';

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;
const MAX_ATTEMPTS = 5;
const MAILBOX = /^[a-z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-z0-9-]+(?:\.[a-z0-9-]+)+$/i;
type SettingsConfig = Pick<AppConfig, 'smtp' | 'demoUserId'>;

/** 新告警只为实际有收件人的账号进入邮件队列。 */
export function isBudgetEmailEnabled(config: SettingsConfig, userId: string, db: Db): boolean {
  if (!config.smtp) return false;
  const personal = readEmailSetting(db, userId);
  return personal !== undefined ? personal.enabled === 1 : userId === config.demoUserId && !!config.smtp.to;
}

/** 固定收件地址是部署隐私，响应只告诉用户是否使用回退。 */
export function getBudgetEmailSettings(db: Db, config: SettingsConfig, userId: string, now = Date.now()) {
  const personal = readEmailSetting(db, userId);
  const verification = readVerification(db, userId);
  const pending = verification && verification.expiresAt > now ? verification : undefined;
  const usesServerDefault =
    (personal === undefined || personal.email === null)
    && userId === config.demoUserId
    && Boolean(config.smtp?.to);
  return {
    available: config.smtp !== undefined,
    email: personal?.email ?? null,
    pendingEmail: pending?.email ?? null,
    verificationStatus: pending?.delivery ?? null,
    enabled: personal !== undefined ? personal.enabled === 1 : usesServerDefault,
    usesServerDefault
  };
}

function digest(secret: string, purpose: 'target' | 'code', value: string): string {
  return createHmac('sha256', secret).update(`budget-email:${purpose}:${value}`).digest('hex');
}

/** 在一个写事务内消耗发送额度并替换旧验证码。明文仅交给本次发信调用。 */
export function startEmailVerification(db: Db, userId: string, value: unknown, secret: string, now = Date.now()) {
  const email = typeof value === 'string' ? value.trim().toLowerCase() : '';
  if (email.length > 254 || email.split('@', 1)[0]!.length > 64 || !MAILBOX.test(email)) {
    throw new AppError('INVALID_EMAIL', 422, '请输入一个有效的邮箱地址', { field: 'email' });
  }
  const target = digest(secret, 'target', email);
  const code = String(randomInt(1_000_000)).padStart(6, '0');
  const challengeId = randomUUID();

  db.transaction(() => {
    deleteOldVerificationRequests(db, now - DAY);
    const retryAfterSec = Math.max(
      verificationRetryAfter(db, now, MINUTE, 1, ['user_id', userId]),
      verificationRetryAfter(db, now, HOUR, 5, ['user_id', userId]),
      verificationRetryAfter(db, now, DAY, 10, ['user_id', userId]),
      verificationRetryAfter(db, now, DAY, 3, ['target_digest', target]),
      verificationRetryAfter(db, now, DAY, 100)
    );
    if (retryAfterSec > 0) {
      throw new AppError('EMAIL_RATE_LIMITED', 429, '发送验证码过于频繁，请稍后重试', {
        details: { retryAfterSec }
      });
    }
    recordVerificationRequest(db, userId, target, now);
    saveVerification(db, userId, {
      email, challengeId, codeDigest: digest(secret, 'code', `${challengeId}:${code}`),
      expiresAt: now + 10 * MINUTE, attempts: 0, delivery: 'sending'
    });
  }).immediate();

  return { email, challengeId, code };
}

/** 校验次数、验码、地址唯一性与换绑一次提交。 */
export function confirmEmailVerification(
  db: Db, userId: string, code: unknown, secret: string, now = Date.now()
): void {
  const result = db.transaction(() => {
    const pending = readVerification(db, userId);
    if (!pending || pending.expiresAt <= now) return 'expired';
    if (pending.delivery !== 'sent' || pending.attempts >= MAX_ATTEMPTS) return 'invalid';

    const candidate = typeof code === 'string' ? code.trim() : '';
    const given = digest(secret, 'code', `${pending.challengeId}:${candidate}`);
    if (!timingSafeEqual(Buffer.from(given, 'hex'), Buffer.from(pending.codeDigest, 'hex'))) {
      incrementVerificationAttempts(db, userId);
      return 'invalid';
    }
    if (emailBelongsToAnotherUser(db, userId, pending.email)) {
      consumeVerification(db, userId);
      return 'taken';
    }
    bindVerifiedEmail(db, userId, pending.email);
    consumeVerification(db, userId);
    return 'ok';
  }).immediate();

  if (result === 'expired') throw new AppError('EMAIL_CODE_EXPIRED', 422, '验证码已过期，请重新发送', { field: 'code' });
  if (result === 'invalid') throw new AppError('EMAIL_CODE_INVALID', 422, '验证码错误、尚未送出或尝试次数已用尽', { field: 'code' });
  if (result === 'taken') throw new AppError('EMAIL_ALREADY_BOUND', 409, '此邮箱已绑定其他账号', { field: 'email' });
}

/** 显式关闭优先于固定地址回退，并保留站内告警。 */
export function updateEmailEnabled(db: Db, config: SettingsConfig, userId: string, value: unknown): void {
  if (typeof value !== 'boolean') {
    throw new AppError('INVALID_QUERY_PARAM', 422, '请提供布尔值 enabled', { field: 'enabled' });
  }
  db.transaction(() => {
    const personal = readEmailSetting(db, userId);
    const serverDefault = userId === config.demoUserId && Boolean(config.smtp?.to);
    if (!config.smtp) throw new AppError('EMAIL_NOT_CONFIGURED', 503, '服务器未配置邮件服务');
    if (value && !personal?.email && !serverDefault) {
      throw new AppError('EMAIL_NOT_VERIFIED', 422, '请先验证收件邮箱');
    }
    if (value && !personal?.email) deleteEmailSetting(db, userId);
    else saveEmailEnabled(db, userId, personal?.email ?? null, value);
    if (!value) cancelPendingEmails(db, userId);
  }).immediate();
}
