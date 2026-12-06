import { randomBytes } from 'node:crypto';
import type { IncomingHttpHeaders } from 'node:http';
import type { AppConfig } from '../../config/index.ts';
import type { Db } from '../../db/client.ts';
import { AppError } from '../../shared/errors.ts';
import { nowIsoShanghai } from '../../shared/time.ts';
import {
  SESSION_COOKIE_NAME,
  generateSessionToken,
  getDummyPasswordHash,
  hashPassword,
  hashSessionToken,
  isValidPasswordHash,
  parseCookies,
  timingSafeStringEqual,
  verifyPassword
} from './crypto.ts';
import type { AuthRateLimiter } from './rate-limit.ts';
import {
  countAuthAccounts,
  createUserAndAccount,
  findAccountByUserId,
  findAccountByUsername,
  findActiveSessionByTokenHash,
  insertSession,
  linkAccountToExistingUser,
  listActiveSessionsForUser,
  pruneExpiredSessions,
  revokeAllOtherSessions,
  revokeSessionById,
  revokeSessionByTokenHash,
  touchSession,
  type AuthRole
} from './repository.ts';

export type { AuthRole };
export type AuthMethod = 'cookie' | 'bearer' | 'open';

export interface AuthUserView {
  readonly id: string;
  readonly username: string;
  readonly nickname: string;
  readonly role: AuthRole;
}

export interface AuthSessionView {
  readonly id: string;
  readonly userAgent: string;
  readonly ipAddress: string;
  readonly createdAt: string;
  readonly lastSeenAt: string;
  readonly expiresAt: string;
  readonly isCurrent: boolean;
}

export interface RequestAuthContext {
  readonly authenticated: boolean;
  readonly method: AuthMethod | null;
  readonly user: AuthUserView | null;
  readonly sessionId: string | null;
}

export interface RequestClientMeta {
  readonly userAgent: string;
  readonly ipAddress: string;
}

export interface SessionIssueResult {
  readonly user: AuthUserView;
  readonly sessionId: string;
  readonly token: string;
}

const DEFAULT_SESSION_TTL_SEC = 7 * 24 * 3600;
const USERNAME_PATTERN = /^[a-zA-Z0-9_-]{3,32}$/;

function invalidAuth(message: string, field?: string): never {
  throw new AppError('INVALID_AUTH_INPUT', 422, message, { field });
}

function normalizeUsername(raw: unknown): string {
  if (typeof raw !== 'string') {
    invalidAuth('用户名必须是字符串', 'username');
  }
  const trimmed = raw.trim();
  if (!USERNAME_PATTERN.test(trimmed)) {
    invalidAuth('用户名须为 3–32 位字母、数字、下划线或短横线', 'username');
  }
  return trimmed;
}

function normalizePassword(raw: unknown): string {
  if (typeof raw !== 'string') {
    invalidAuth('密码必须是字符串', 'password');
  }
  if (raw.length < 8 || raw.length > 128) {
    invalidAuth('密码长度须在 8–128 位之间', 'password');
  }
  if (/\s/.test(raw)) {
    invalidAuth('密码不能包含空白字符', 'password');
  }
  if (!/[a-zA-Z]/.test(raw) || !/\d/.test(raw)) {
    invalidAuth('密码须同时包含英文字母和数字', 'password');
  }
  return raw;
}

function normalizeNickname(raw: unknown, fallback: string): string {
  if (raw === undefined || raw === null) {
    return fallback;
  }
  if (typeof raw !== 'string') {
    invalidAuth('昵称必须是字符串', 'nickname');
  }
  const trimmed = raw.trim();
  if (!trimmed) {
    return fallback;
  }
  const codepoints = [...trimmed];
  if (codepoints.length > 24) {
    invalidAuth('昵称长度不能超过 24 个字符', 'nickname');
  }
  return trimmed;
}

function isUniqueConstraintError(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    (error as { code?: string }).code === 'SQLITE_CONSTRAINT_UNIQUE'
  );
}

function computeExpiresAt(config: AppConfig): string {
  const ttlSec = config.authSessionTtlSec ?? DEFAULT_SESSION_TTL_SEC;
  return nowIsoShanghai(new Date(Date.now() + ttlSec * 1000));
}

function createSessionRecord(
  db: Db,
  config: AppConfig,
  userId: string,
  meta: RequestClientMeta
): { sessionId: string; token: string } {
  const now = nowIsoShanghai();
  const expiresAt = computeExpiresAt(config);
  const sessionId = `sess_${randomBytes(8).toString('hex')}`;
  const token = generateSessionToken();
  insertSession(db, {
    id: sessionId,
    tokenHash: hashSessionToken(token),
    userId,
    userAgent: meta.userAgent.slice(0, 240),
    ipAddress: meta.ipAddress.slice(0, 64),
    createdAt: now,
    lastSeenAt: now,
    expiresAt
  });
  return { sessionId, token };
}

/** 启动期按环境变量幂等预置管理员登录账号（绑定到 demoUserId）。 */
export async function seedAdminAccount(db: Db, config: AppConfig): Promise<void> {
  const rawUsername = config.authAdminUsername;
  const rawHash = config.authAdminPasswordHash;
  const rawPassword = config.authAdminPassword;
  if (!rawUsername || (!rawHash && !rawPassword)) {
    return;
  }
  const username = normalizeUsername(rawUsername);
  let passwordHash: string;
  if (rawHash) {
    if (!isValidPasswordHash(rawHash)) {
      throw new Error('AUTH_ADMIN_PASSWORD_HASH 格式非法，须为 scrypt$N$r$p$salt$hash');
    }
    passwordHash = rawHash;
  } else {
    passwordHash = await hashPassword(normalizePassword(rawPassword));
  }

  if (findAccountByUserId(db, config.demoUserId) || findAccountByUsername(db, username)) {
    return;
  }
  const now = nowIsoShanghai();
  db.transaction(() => {
    db.prepare('INSERT OR IGNORE INTO users (id, nickname, created_at) VALUES (?, ?, ?)').run(
      config.demoUserId,
      username,
      now
    );
    linkAccountToExistingUser(db, {
      userId: config.demoUserId,
      username,
      passwordHash,
      role: 'admin',
      now
    });
  })();
}

/** 自助注册新用户并自动签发首个持久化会话（系统首个账号为 admin，其余为 user）。 */
export async function registerAccount(
  db: Db,
  config: AppConfig,
  input: { readonly username?: unknown; readonly password?: unknown; readonly nickname?: unknown },
  meta: RequestClientMeta
): Promise<SessionIssueResult> {
  if (config.authAllowRegister === false) {
    throw new AppError('AUTH_REGISTRATION_DISABLED', 403, '当前已关闭自助注册，请联系管理员');
  }
  const username = normalizeUsername(input.username);
  const password = normalizePassword(input.password);
  const nickname = normalizeNickname(input.nickname, username);

  if (findAccountByUsername(db, username)) {
    throw new AppError('AUTH_USERNAME_TAKEN', 409, `用户名「${username}」已被占用`, {
      field: 'username'
    });
  }

  const passwordHash = await hashPassword(password);
  const userId = `u_${randomBytes(8).toString('hex')}`;
  const now = nowIsoShanghai();

  try {
    return db.transaction(() => {
      const role: AuthRole = countAuthAccounts(db) === 0 ? 'admin' : 'user';
      createUserAndAccount(db, {
        userId,
        username,
        nickname,
        passwordHash,
        role,
        now
      });
      const { sessionId, token } = createSessionRecord(db, config, userId, meta);
      return {
        user: { id: userId, username, nickname, role },
        sessionId,
        token
      };
    })();
  } catch (error) {
    if (isUniqueConstraintError(error)) {
      throw new AppError('AUTH_USERNAME_TAKEN', 409, `用户名「${username}」已被占用`, {
        field: 'username'
      });
    }
    throw error;
  }
}

/** 校验用户名与密码并签发持久化会话（含失败滑窗限流与恒定时间哈希）。 */
export async function loginWithPassword(
  db: Db,
  config: AppConfig,
  rateLimiter: AuthRateLimiter,
  input: { readonly username?: unknown; readonly password?: unknown },
  meta: RequestClientMeta
): Promise<SessionIssueResult> {
  if (typeof input.username !== 'string' || input.username.trim() === '') {
    invalidAuth('请输入用户名', 'username');
  }
  if (typeof input.password !== 'string' || input.password.length === 0) {
    invalidAuth('请输入密码', 'password');
  }
  const username = input.username.trim();
  const limit = rateLimiter.beginAttempt(meta.ipAddress, username);
  if (!limit.allowed) {
    throw new AppError('AUTH_RATE_LIMITED', 429, `尝试过于频繁，请在 ${limit.retryAfterSec} 秒后重试`, {
      details: { retryAfterSec: limit.retryAfterSec }
    });
  }

  // 预占额度必须在所有退出路径释放；正常失败/成功落账后不再重复释放。
  let reservationSettled = false;
  try {
    const account = findAccountByUsername(db, username);
    const storedHash = account?.passwordHash ?? (await getDummyPasswordHash());
    const matched = await verifyPassword(input.password, storedHash);
    if (!account || account.disabled || !matched) {
      rateLimiter.recordFailure(meta.ipAddress, username);
      reservationSettled = true;
      throw new AppError('UNAUTHORIZED', 401, '用户名或密码错误');
    }

    rateLimiter.reset(meta.ipAddress, username);
    reservationSettled = true;
    const now = nowIsoShanghai();
    pruneExpiredSessions(db, now);
    const { sessionId, token } = createSessionRecord(db, config, account.userId, meta);
    return {
      user: {
        id: account.userId,
        username: account.username,
        nickname: account.nickname,
        role: account.role
      },
      sessionId,
      token
    };
  } catch (error) {
    if (!reservationSettled) {
      rateLimiter.cancelAttempt(meta.ipAddress, username);
    }
    throw error;
  }
}

/** 从请求头解析 Cookie 会话或兼容 Bearer Token。 */
export function authenticateRequest(
  db: Db,
  config: AppConfig,
  headers: IncomingHttpHeaders
): RequestAuthContext {
  const cookies = parseCookies(headers.cookie);
  const sessionToken = cookies[SESSION_COOKIE_NAME];
  if (sessionToken) {
    const now = nowIsoShanghai();
    const row = findActiveSessionByTokenHash(db, hashSessionToken(sessionToken), now);
    if (row) {
      const lastSeenMs = Date.parse(row.lastSeenAt);
      if (Number.isNaN(lastSeenMs) || Date.now() - lastSeenMs > 60_000) {
        touchSession(db, row.sessionId, now);
      }
      return {
        authenticated: true,
        method: 'cookie',
        user: {
          id: row.userId,
          username: row.username,
          nickname: row.nickname,
          role: row.role
        },
        sessionId: row.sessionId
      };
    }
  }

  const authHeader = headers.authorization;
  if (
    config.authToken !== null &&
    typeof authHeader === 'string' &&
    authHeader.startsWith('Bearer ')
  ) {
    const candidate = authHeader.slice('Bearer '.length);
    if (timingSafeStringEqual(candidate, config.authToken)) {
      return {
        authenticated: true,
        method: 'bearer',
        user: {
          id: config.demoUserId,
          username: config.demoUserId,
          nickname: config.demoUserId,
          role: 'admin'
        },
        sessionId: null
      };
    }
  }

  return {
    authenticated: false,
    method: null,
    user: null,
    sessionId: null
  };
}

/** 吊销当前请求 Cookie 对应的服务端会话。 */
export function logoutSession(db: Db, cookieHeader: string | string[] | undefined): void {
  const cookies = parseCookies(cookieHeader);
  const sessionToken = cookies[SESSION_COOKIE_NAME];
  if (!sessionToken) {
    return;
  }
  revokeSessionByTokenHash(db, hashSessionToken(sessionToken), nowIsoShanghai());
}

/** 获取指定用户的活跃设备会话列表。 */
export function getUserSessions(
  db: Db,
  userId: string,
  currentSessionId: string | null
): AuthSessionView[] {
  const now = nowIsoShanghai();
  return listActiveSessionsForUser(db, userId, now).map((row) => ({
    ...row,
    isCurrent: currentSessionId !== null && row.id === currentSessionId
  }));
}

/** 吊销指定会话（限定本人 userId）。 */
export function revokeUserSession(db: Db, userId: string, targetSessionId: string): void {
  const changed = revokeSessionById(db, targetSessionId, userId, nowIsoShanghai());
  if (changed === 0) {
    throw new AppError('AUTH_SESSION_NOT_FOUND', 404, '会话不存在或已失效', { field: 'id' });
  }
}

/** 踢出除当前会话外的全部设备。 */
export function revokeOtherUserSessions(
  db: Db,
  userId: string,
  currentSessionId: string | null
): number {
  if (!currentSessionId) {
    return 0;
  }
  return revokeAllOtherSessions(db, userId, currentSessionId, nowIsoShanghai());
}
