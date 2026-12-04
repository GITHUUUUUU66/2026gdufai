import { request } from './request';

export type AuthRole = 'admin' | 'user';
export type AuthMethod = 'cookie' | 'bearer' | 'open';

export interface AuthUser {
  id: string;
  username: string;
  nickname: string;
  role: AuthRole;
}

export interface AuthStatusResponse {
  authRequired: boolean;
  allowRegister: boolean;
  hasAccounts: boolean;
  bearerEnabled: boolean;
  authenticated: boolean;
  method: AuthMethod | null;
  user: AuthUser | null;
  sessionId: string | null;
}

export interface AuthLoginResponse {
  user: AuthUser;
  sessionId: string;
  method: 'cookie';
}

export interface AuthSessionItem {
  id: string;
  userAgent: string;
  ipAddress: string;
  createdAt: string;
  lastSeenAt: string;
  expiresAt: string;
  isCurrent: boolean;
}

/** 读取服务端当前认证状态（支持 HttpOnly Cookie 与 Bearer 兼容探测）。 */
export function getAuthStatus(): Promise<AuthStatusResponse> {
  return request<AuthStatusResponse>('/api/auth/status', { cache: 'no-store' });
}

/** 使用用户名与密码登录，由服务端写入 HttpOnly 会话 Cookie。 */
export function loginWithPasswordApi(username: string, password: string): Promise<AuthLoginResponse> {
  return request<AuthLoginResponse>('/api/auth/login', {
    method: 'POST',
    body: JSON.stringify({ username, password }),
  });
}

/** 注册新用户并自动建立首个持久化会话。 */
export function registerAccountApi(
  username: string,
  password: string,
  nickname?: string,
): Promise<AuthLoginResponse> {
  const payload = nickname?.trim() ? { username, password, nickname: nickname.trim() } : { username, password };
  return request<AuthLoginResponse>('/api/auth/register', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

/** 退出登录并吊销当前服务端会话。 */
export function logoutSessionApi(): Promise<{ ok: boolean }> {
  return request<{ ok: boolean }>('/api/auth/logout', { method: 'POST' });
}

/** 获取当前账号全部活跃设备会话。 */
export function listAuthSessions(): Promise<AuthSessionItem[]> {
  return request<AuthSessionItem[]>('/api/auth/sessions', { expectArray: true, cache: 'no-store' });
}

/** 踢出指定设备会话。 */
export function revokeAuthSession(id: string): Promise<void> {
  return request<void>(`/api/auth/sessions/${encodeURIComponent(id)}`, { method: 'DELETE' });
}

/** 踢出除当前设备外的其他所有活跃会话。 */
export function revokeOtherAuthSessions(): Promise<{ revoked: number }> {
  return request<{ revoked: number }>('/api/auth/sessions/revoke-others', { method: 'POST' });
}
