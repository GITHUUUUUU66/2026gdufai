export { clearSessionCookie, hashPassword, SESSION_COOKIE_NAME } from './crypto.ts';
export { countAuthAccounts } from './repository.ts';
export { createAuthRateLimiter, type AuthRateLimiter } from './rate-limit.ts';
export { registerAuthRoutes, type AuthRoutesOptions } from './routes.ts';
export {
  authenticateRequest,
  getUserSessions,
  loginWithPassword,
  logoutSession,
  registerAccount,
  revokeOtherUserSessions,
  revokeUserSession,
  seedAdminAccount,
  type AuthMethod,
  type AuthRole,
  type AuthSessionView,
  type AuthUserView,
  type RequestAuthContext
} from './service.ts';
