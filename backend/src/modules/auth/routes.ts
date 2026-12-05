import type { FastifyInstance, FastifyRequest } from 'fastify';
import { AppError } from '../../shared/errors.ts';
import { clearSessionCookie, serializeSessionCookie } from './crypto.ts';
import type { AuthRateLimitCheck, AuthRateLimiter } from './rate-limit.ts';
import { countAuthAccounts } from './repository.ts';
import {
  getUserSessions,
  loginWithPassword,
  logoutSession,
  registerAccount,
  revokeOtherUserSessions,
  revokeUserSession,
  type RequestClientMeta
} from './service.ts';

export interface AuthRoutesOptions {
  readonly rateLimiter: AuthRateLimiter;
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function clientMeta(request: FastifyRequest): RequestClientMeta {
  const ua = request.headers['user-agent'];
  return {
    userAgent: typeof ua === 'string' ? ua : '',
    ipAddress: request.ip || 'unknown'
  };
}

function isSecureCookie(request: FastifyRequest): boolean {
  const proto = request.server.config.trustProxy === true ? request.headers['x-forwarded-proto'] : undefined;
  const forwardedHttps =
    typeof proto === 'string' && proto.split(',')[0]?.trim().toLowerCase() === 'https';
  return request.server.config.authCookieSecure === true || forwardedHttps;
}

function rateLimitedError(limit: AuthRateLimitCheck): AppError {
  return new AppError(
    'AUTH_RATE_LIMITED',
    429,
    `尝试过于频繁，请在 ${limit.retryAfterSec} 秒后重试`,
    { details: { retryAfterSec: limit.retryAfterSec } }
  );
}

/** 注册 DSH 风格账号密码认证与多设备会话管理路由。 */
export async function registerAuthRoutes(
  app: FastifyInstance,
  options: AuthRoutesOptions
): Promise<void> {
  app.get('/api/auth/status', async (request, reply) => {
    const authRequired =
      app.config.authRequired === true || app.config.authToken !== null;
    const hasAccounts = countAuthAccounts(app.db) > 0;
    const allowRegister = app.config.authAllowRegister !== false;
    const bearerEnabled = app.config.authToken !== null;
    const authenticated =
      request.authMethod !== null || !authRequired;

    return reply.send({
      authRequired,
      allowRegister,
      hasAccounts,
      bearerEnabled,
      authenticated,
      method: request.authMethod ?? (authRequired ? null : 'open'),
      user: request.authUser ?? (authRequired
        ? null
        : {
            id: app.config.demoUserId,
            username: app.config.demoUserId,
            nickname: app.config.demoUserId,
            role: 'admin' as const
          }),
      sessionId: request.authSessionId
    });
  });

  app.post('/api/auth/register', async (request, reply) => {
    // 注册关闭时不参与限流，保留原来的 403 语义。
    const limiter = app.config.authAllowRegister === false ? null : options.rateLimiter;
    const clientIp = request.ip || 'unknown';
    // 失败与成功分桶：失败沿用 `register:` 桶，成功次数用 `register-success:` 桶独立封顶，防开放注册被批量刷号。
    const limiterKey = `register:${clientIp}`;
    const successKey = `register-success:${clientIp}`;
    if (limiter) {
      const failureLimit = limiter.beginAttempt(limiterKey);
      if (!failureLimit.allowed) {
        throw rateLimitedError(failureLimit);
      }
      const successLimit = limiter.beginAttempt(successKey);
      if (!successLimit.allowed) {
        limiter.cancelAttempt(limiterKey);
        throw rateLimitedError(successLimit);
      }
    }
    try {
      if (!isPlainObject(request.body)) {
        throw new AppError('INVALID_AUTH_INPUT', 422, '请求体必须是 JSON 对象', { field: 'body' });
      }
      const issued = await registerAccount(
        app.db,
        app.config,
        {
          username: request.body.username,
          password: request.body.password,
          nickname: request.body.nickname
        },
        clientMeta(request)
      );
      limiter?.reset(limiterKey);
      limiter?.recordSuccess(successKey);
      const maxAgeSec = app.config.authSessionTtlSec ?? 7 * 24 * 3600;
      reply.header(
        'Set-Cookie',
        serializeSessionCookie(issued.token, { maxAgeSec, secure: isSecureCookie(request) })
      );
      return reply.status(201).send({
        user: issued.user,
        sessionId: issued.sessionId,
        method: 'cookie' as const
      });
    } catch (error) {
      limiter?.recordFailure(limiterKey);
      limiter?.cancelAttempt(successKey);
      throw error;
    }
  });

  app.post('/api/auth/login', async (request, reply) => {
    if (!isPlainObject(request.body)) {
      throw new AppError('INVALID_AUTH_INPUT', 422, '请求体必须是 JSON 对象', { field: 'body' });
    }
    const issued = await loginWithPassword(
      app.db,
      app.config,
      options.rateLimiter,
      {
        username: request.body.username,
        password: request.body.password
      },
      clientMeta(request)
    );
    const maxAgeSec = app.config.authSessionTtlSec ?? 7 * 24 * 3600;
    reply.header(
      'Set-Cookie',
      serializeSessionCookie(issued.token, { maxAgeSec, secure: isSecureCookie(request) })
    );
    return reply.status(200).send({
      user: issued.user,
      sessionId: issued.sessionId,
      method: 'cookie' as const
    });
  });

  app.post('/api/auth/logout', async (request, reply) => {
    logoutSession(app.db, request.headers.cookie);
    reply.header('Set-Cookie', clearSessionCookie(isSecureCookie(request)));
    return reply.status(200).send({ ok: true });
  });

  app.get('/api/auth/sessions', async (request, reply) => {
    return reply.send(getUserSessions(app.db, request.authUserId, request.authSessionId));
  });

  app.delete('/api/auth/sessions/:id', async (request, reply) => {
    const id = (request.params as { id?: string }).id?.trim();
    if (!id) {
      throw new AppError('INVALID_AUTH_INPUT', 422, '会话 id 不能为空', { field: 'id' });
    }
    revokeUserSession(app.db, request.authUserId, id);
    if (request.authSessionId === id) {
      reply.header('Set-Cookie', clearSessionCookie(isSecureCookie(request)));
    }
    return reply.status(204).send();
  });

  app.post('/api/auth/sessions/revoke-others', async (request, reply) => {
    const revoked = revokeOtherUserSessions(app.db, request.authUserId, request.authSessionId);
    return reply.status(200).send({ revoked });
  });
}
