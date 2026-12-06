import type { Db } from '../../db/client.ts';

export interface EmailSettingRow {
  email: string | null;
  enabled: 0 | 1;
}

export interface VerificationRow {
  email: string;
  challengeId: string;
  codeDigest: string;
  expiresAt: number;
  attempts: number;
  delivery: 'sending' | 'sent' | 'failed';
}

/** 根据当前账户读取设置，缺少个人设置时由调用方处理兼容回退。 */
export function readEmailSetting(db: Db, userId: string): EmailSettingRow | undefined {
  return db.prepare('SELECT email, enabled FROM budget_email_settings WHERE user_id = ?')
    .get(userId) as EmailSettingRow | undefined;
}

export function readVerification(db: Db, userId: string): VerificationRow | undefined {
  return db.prepare(
    `SELECT email, challenge_id AS challengeId, code_digest AS codeDigest, expires_at AS expiresAt, attempts, delivery
       FROM budget_email_verifications WHERE user_id = ?`
  ).get(userId) as VerificationRow | undefined;
}

export function saveVerification(db: Db, userId: string, row: VerificationRow): void {
  db.prepare(
    `INSERT INTO budget_email_verifications (user_id, email, challenge_id, code_digest, expires_at)
     VALUES (?, ?, ?, ?, ?)
     ON CONFLICT(user_id) DO UPDATE SET email = excluded.email, challenge_id = excluded.challenge_id,
       code_digest = excluded.code_digest, expires_at = excluded.expires_at, attempts = 0, delivery = 'sending'`
  ).run(userId, row.email, row.challengeId, row.codeDigest, row.expiresAt);
}

/** 完成投递时只更新对应请求，避免旧请求覆盖重发后的状态。 */
export function markVerificationDelivery(
  db: Db, userId: string, challengeId: string, delivery: 'sent' | 'failed'
): void {
  db.prepare('UPDATE budget_email_verifications SET delivery = ? WHERE user_id = ? AND challenge_id = ?')
    .run(delivery, userId, challengeId);
}

export function incrementVerificationAttempts(db: Db, userId: string): void {
  db.prepare('UPDATE budget_email_verifications SET attempts = attempts + 1 WHERE user_id = ?').run(userId);
}

export function consumeVerification(db: Db, userId: string): void {
  db.prepare('DELETE FROM budget_email_verifications WHERE user_id = ?').run(userId);
}

export function emailBelongsToAnotherUser(db: Db, userId: string, email: string): boolean {
  return db.prepare('SELECT 1 FROM budget_email_settings WHERE email = ? AND user_id <> ?')
    .get(email, userId) !== undefined;
}

/** 首次绑定默认开启；换绑保留用户已经选择的开关。 */
export function bindVerifiedEmail(db: Db, userId: string, email: string): void {
  db.prepare(
    `INSERT INTO budget_email_settings (user_id, email, enabled) VALUES (?, ?, 1)
     ON CONFLICT(user_id) DO UPDATE SET email = excluded.email`
  ).run(userId, email);
}

export function saveEmailEnabled(db: Db, userId: string, email: string | null, enabled: boolean): void {
  db.prepare(
    `INSERT INTO budget_email_settings (user_id, email, enabled) VALUES (?, ?, ?)
     ON CONFLICT(user_id) DO UPDATE SET enabled = excluded.enabled`
  ).run(userId, email, Number(enabled));
}

/** 主账号重新开启服务器默认收件人时删除个人覆盖行，恢复 SMTP_TO 回退。 */
export function deleteEmailSetting(db: Db, userId: string): void {
  db.prepare('DELETE FROM budget_email_settings WHERE user_id = ?').run(userId);
}

/** 关闭提醒时把未送达的任务降为普通告警，重开后不会补发。 */
export function cancelPendingEmails(db: Db, userId: string): void {
  db.prepare(
    `UPDATE budget_alerts SET channel = 'log'
      WHERE channel = 'email' AND delivered = 0 AND budget_id IN (SELECT id FROM budgets WHERE user_id = ?)`
  ).run(userId);
}

export function deleteOldVerificationRequests(db: Db, cutoff: number): void {
  db.prepare('DELETE FROM budget_email_verification_requests WHERE requested_at <= ?').run(cutoff);
  db.prepare('DELETE FROM budget_email_verifications WHERE expires_at <= ?').run(cutoff);
}

/** 计算滚动窗口何时恢复额度。维度只由服务端常量决定。 */
export function verificationRetryAfter(
  db: Db, now: number, windowMs: number, limit: number, scope?: ['user_id' | 'target_digest', string]
): number {
  const filter = scope ? ` AND ${scope[0]} = ?` : '';
  const params = scope ? [now - windowMs, scope[1], limit - 1] : [now - windowMs, limit - 1];
  const row = db.prepare(
    `SELECT requested_at FROM budget_email_verification_requests
      WHERE requested_at > ?${filter} ORDER BY requested_at DESC LIMIT 1 OFFSET ?`
  ).get(...params) as { requested_at: number } | undefined;
  return row ? Math.ceil((row.requested_at + windowMs - now) / 1000) : 0;
}

export function recordVerificationRequest(db: Db, userId: string, targetDigest: string, now: number): void {
  db.prepare(
    'INSERT INTO budget_email_verification_requests (user_id, target_digest, requested_at) VALUES (?, ?, ?)'
  ).run(userId, targetDigest, now);
}
