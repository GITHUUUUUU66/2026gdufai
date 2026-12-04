import type { Db } from '../../db/client.ts';

export type AuthRole = 'admin' | 'user';

export interface AuthAccountRow {
  readonly userId: string;
  readonly username: string;
  readonly nickname: string;
  readonly passwordHash: string;
  readonly role: AuthRole;
  readonly disabled: boolean;
}

export interface ActiveSessionRow {
  readonly sessionId: string;
  readonly userId: string;
  readonly username: string;
  readonly nickname: string;
  readonly role: AuthRole;
  readonly lastSeenAt: string;
}

export interface AuthSessionListRow {
  readonly id: string;
  readonly userAgent: string;
  readonly ipAddress: string;
  readonly createdAt: string;
  readonly lastSeenAt: string;
  readonly expiresAt: string;
}

/** 统计已注册账号总数，用于判断首个注册用户角色。 */
export function countAuthAccounts(db: Db): number {
  const row = db.prepare('SELECT COUNT(*) AS total FROM auth_accounts').get() as { total: number };
  return row.total;
}

/** 按用户名（大小写不敏感）查询登录账号。 */
export function findAccountByUsername(db: Db, username: string): AuthAccountRow | null {
  const row = db
    .prepare(
      `SELECT a.user_id, a.username, u.nickname, a.password_hash, a.role, a.disabled
         FROM auth_accounts a
         JOIN users u ON u.id = a.user_id
        WHERE a.username = ?`
    )
    .get(username) as
    | {
        user_id: string;
        username: string;
        nickname: string;
        password_hash: string;
        role: AuthRole;
        disabled: number;
      }
    | undefined;
  if (!row) {
    return null;
  }
  return {
    userId: row.user_id,
    username: row.username,
    nickname: row.nickname,
    passwordHash: row.password_hash,
    role: row.role,
    disabled: row.disabled === 1
  };
}

/** 按 userId 查询已关联登录账号。 */
export function findAccountByUserId(db: Db, userId: string): AuthAccountRow | null {
  const row = db
    .prepare(
      `SELECT a.user_id, a.username, u.nickname, a.password_hash, a.role, a.disabled
         FROM auth_accounts a
         JOIN users u ON u.id = a.user_id
        WHERE a.user_id = ?`
    )
    .get(userId) as
    | {
        user_id: string;
        username: string;
        nickname: string;
        password_hash: string;
        role: AuthRole;
        disabled: number;
      }
    | undefined;
  if (!row) {
    return null;
  }
  return {
    userId: row.user_id,
    username: row.username,
    nickname: row.nickname,
    passwordHash: row.password_hash,
    role: row.role,
    disabled: row.disabled === 1
  };
}

/** 在同一事务内创建新用户与登录凭据。 */
export function createUserAndAccount(
  db: Db,
  input: {
    readonly userId: string;
    readonly username: string;
    readonly nickname: string;
    readonly passwordHash: string;
    readonly role: AuthRole;
    readonly now: string;
  }
): void {
  db.prepare('INSERT INTO users (id, nickname, created_at) VALUES (?, ?, ?)').run(
    input.userId,
    input.nickname,
    input.now
  );
  db.prepare(
    `INSERT INTO auth_accounts (user_id, username, password_hash, role, disabled, created_at, updated_at)
     VALUES (?, ?, ?, ?, 0, ?, ?)`
  ).run(input.userId, input.username, input.passwordHash, input.role, input.now, input.now);
}

/** 为既有用户（如 DEMO_USER_ID）绑定管理员登录凭据。 */
export function linkAccountToExistingUser(
  db: Db,
  input: {
    readonly userId: string;
    readonly username: string;
    readonly passwordHash: string;
    readonly role: AuthRole;
    readonly now: string;
  }
): void {
  db.prepare(
    `INSERT INTO auth_accounts (user_id, username, password_hash, role, disabled, created_at, updated_at)
     VALUES (?, ?, ?, ?, 0, ?, ?)`
  ).run(input.userId, input.username, input.passwordHash, input.role, input.now, input.now);
}

/** 写入新的持久化服务端会话。 */
export function insertSession(
  db: Db,
  input: {
    readonly id: string;
    readonly tokenHash: string;
    readonly userId: string;
    readonly userAgent: string;
    readonly ipAddress: string;
    readonly createdAt: string;
    readonly lastSeenAt: string;
    readonly expiresAt: string;
  }
): void {
  db.prepare(
    `INSERT INTO auth_sessions
       (id, token_hash, user_id, user_agent, ip_address, created_at, last_seen_at, expires_at, revoked_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, NULL)`
  ).run(
    input.id,
    input.tokenHash,
    input.userId,
    input.userAgent,
    input.ipAddress,
    input.createdAt,
    input.lastSeenAt,
    input.expiresAt
  );
}

/** 按 token 摘要查询未吊销、未过期且账号未禁用的有效会话。 */
export function findActiveSessionByTokenHash(
  db: Db,
  tokenHash: string,
  nowIso: string
): ActiveSessionRow | null {
  const row = db
    .prepare(
      `SELECT s.id AS session_id, s.user_id, s.last_seen_at,
              a.username, a.role, u.nickname
         FROM auth_sessions s
         JOIN users u ON u.id = s.user_id
         JOIN auth_accounts a ON a.user_id = u.id
        WHERE s.token_hash = ?
          AND s.revoked_at IS NULL
          AND s.expires_at > ?
          AND a.disabled = 0`
    )
    .get(tokenHash, nowIso) as
    | {
        session_id: string;
        user_id: string;
        last_seen_at: string;
        username: string;
        role: AuthRole;
        nickname: string;
      }
    | undefined;
  if (!row) {
    return null;
  }
  return {
    sessionId: row.session_id,
    userId: row.user_id,
    username: row.username,
    nickname: row.nickname,
    role: row.role,
    lastSeenAt: row.last_seen_at
  };
}

/** 更新会话最近活跃时间。 */
export function touchSession(db: Db, sessionId: string, lastSeenAt: string): void {
  db.prepare('UPDATE auth_sessions SET last_seen_at = ? WHERE id = ?').run(lastSeenAt, sessionId);
}

/** 查询某用户的全部活跃设备会话（按最近活跃时间倒序）。 */
export function listActiveSessionsForUser(
  db: Db,
  userId: string,
  nowIso: string
): AuthSessionListRow[] {
  const rows = db
    .prepare(
      `SELECT id, user_agent, ip_address, created_at, last_seen_at, expires_at
         FROM auth_sessions
        WHERE user_id = ? AND revoked_at IS NULL AND expires_at > ?
        ORDER BY last_seen_at DESC, created_at DESC`
    )
    .all(userId, nowIso) as Array<{
    id: string;
    user_agent: string;
    ip_address: string;
    created_at: string;
    last_seen_at: string;
    expires_at: string;
  }>;
  return rows.map((row) => ({
    id: row.id,
    userAgent: row.user_agent,
    ipAddress: row.ip_address,
    createdAt: row.created_at,
    lastSeenAt: row.last_seen_at,
    expiresAt: row.expires_at
  }));
}

/** 吊销指定会话（限定本人 userId）。 */
export function revokeSessionById(
  db: Db,
  sessionId: string,
  userId: string,
  revokedAt: string
): number {
  return db
    .prepare(
      'UPDATE auth_sessions SET revoked_at = ? WHERE id = ? AND user_id = ? AND revoked_at IS NULL'
    )
    .run(revokedAt, sessionId, userId).changes;
}

/** 按 token 摘要吊销当前会话。 */
export function revokeSessionByTokenHash(db: Db, tokenHash: string, revokedAt: string): number {
  return db
    .prepare('UPDATE auth_sessions SET revoked_at = ? WHERE token_hash = ? AND revoked_at IS NULL')
    .run(revokedAt, tokenHash).changes;
}

/** 吊销除当前会话外的该用户其他所有活跃会话。 */
export function revokeAllOtherSessions(
  db: Db,
  userId: string,
  currentSessionId: string,
  revokedAt: string
): number {
  return db
    .prepare(
      `UPDATE auth_sessions
          SET revoked_at = ?
        WHERE user_id = ? AND id <> ? AND revoked_at IS NULL`
    )
    .run(revokedAt, userId, currentSessionId).changes;
}

/** 清理已过期会话行，控制表体积。 */
export function pruneExpiredSessions(db: Db, nowIso: string): number {
  return db.prepare('DELETE FROM auth_sessions WHERE expires_at <= ?').run(nowIso).changes;
}
