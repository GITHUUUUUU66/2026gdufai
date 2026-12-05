import Fastify, { type FastifyInstance } from 'fastify';
import { loadAiConfig, type AppConfig } from './config/index.ts';
import type { Db } from './db/client.ts';
import {
  createAssistantService,
  createResponsesClient,
  registerAssistantRoutes,
  type AssistantResponsesClient
} from './modules/assistant/index.ts';
import {
  authenticateRequest,
  createAuthRateLimiter,
  registerAuthRoutes,
  type AuthMethod,
  type AuthRateLimiter,
  type AuthRole,
  type AuthUserView
} from './modules/auth/index.ts';
import { registerAuditRoutes } from './modules/audit/index.ts';
import { registerBudgetEmailNotifications, registerBudgetRoutes } from './modules/budget/index.ts';
import {
  createCaptureExtractor,
  createOpenAiCompatibleProvider,
  readCaptureUpload,
  registerCaptureRoutes,
  type CaptureExtractor
} from './modules/capture/index.ts';
import { registerLedgerRoutes } from './modules/ledger/routes.ts';
import { AppError } from './shared/errors.ts';

export interface AppDeps {
  readonly config: AppConfig;
  readonly db: Db;
  /** 可选注入的 M1 抽取服务；测试可通过 `app.inject` 传入 stub。 */
  readonly captureExtractor?: CaptureExtractor;
  /** 可选注入的 AI 对话 Responses 客户端；测试可通过 `app.inject` 传入 stub。 */
  readonly assistantClient?: AssistantResponsesClient;
  /** 可选注入的认证限流器；默认使用进程内滑窗限流。 */
  readonly rateLimiter?: AuthRateLimiter;
}

declare module 'fastify' {
  interface FastifyInstance {
    db: Db;
    config: AppConfig;
  }
  interface FastifyRequest {
    authUserId: string;
    authMethod: AuthMethod | null;
    authSessionId: string | null;
    authRole: AuthRole;
    authUser: AuthUserView | null;
  }
}

const PUBLIC_AUTH_ROUTES = new Set([
  'GET /api/auth/status',
  'POST /api/auth/login',
  'POST /api/auth/register',
  'POST /api/auth/logout'
]);

function verifySameOriginForCookieMutation(
  headers: Record<string, string | string[] | undefined>,
  method: string,
  trustProxy: boolean
): void {
  if (method === 'GET' || method === 'HEAD' || method === 'OPTIONS') {
    return;
  }
  const originHeader = headers.origin;
  if (typeof originHeader !== 'string' || originHeader === '') {
    return;
  }
  const forwardedHost = trustProxy ? headers['x-forwarded-host'] : undefined;
  const rawHost =
    typeof forwardedHost === 'string'
      ? forwardedHost.split(',')[0]?.trim()
      : Array.isArray(forwardedHost)
        ? forwardedHost[0]?.trim()
        : typeof headers.host === 'string'
          ? headers.host.trim()
          : '';
  const expectedHost = rawHost?.toLowerCase();
  let originHost = '';
  try {
    originHost = new URL(originHeader).host.toLowerCase();
  } catch {
    originHost = '';
  }
  if (!originHost || !expectedHost || originHost !== expectedHost) {
    throw new AppError('FORBIDDEN', 403, '跨站写请求被拒绝');
  }
}

/**
 * 创建 Fastify 实例。测试用 `app.inject` 直接调用，不监听端口。
 * M1 上传/抽取与 M2 业务路由按契约注册。
 */
export function buildApp(deps: AppDeps): FastifyInstance {
  const app = Fastify({
    logger: { level: deps.config.nodeEnv === 'development' ? 'info' : 'warn' },
    trustProxy: deps.config.trustProxy === true
  });

  app.decorate('db', deps.db);
  app.decorate('config', deps.config);

  const aiConfig = deps.config.ai ?? loadAiConfig({});
  const rateLimiter = deps.rateLimiter ?? createAuthRateLimiter();
  const captureExtractor =
    deps.captureExtractor ??
    createCaptureExtractor({
      uploadDir: deps.config.uploadDir,
      provider: createOpenAiCompatibleProvider(aiConfig)
    });
  const assistantService = createAssistantService({
    db: deps.db,
    userId: deps.config.demoUserId,
    client: deps.assistantClient ?? createResponsesClient(aiConfig, globalThis.fetch, app.log),
    captureExtractor,
    auditConfig: deps.config.audit
  });

  // 鉴权：支持 SQLite auth_sessions HttpOnly Cookie 与兼容 Bearer Token，放行非 API 与未知路由 404。
  app.addHook('onRequest', async (request) => {
    request.authUserId = deps.config.demoUserId;
    request.authMethod = null;
    request.authSessionId = null;
    request.authRole = 'admin';
    request.authUser = null;

    const routeUrl = request.routeOptions?.url;
    if (!request.url.startsWith('/api/') || !routeUrl || !routeUrl.startsWith('/api/')) {
      return;
    }

    const auth = authenticateRequest(deps.db, deps.config, request.headers);
    if (auth.authenticated && auth.user) {
      request.authUserId = auth.user.id;
      request.authMethod = auth.method;
      request.authSessionId = auth.sessionId;
      request.authRole = auth.user.role;
      request.authUser = auth.user;
    }

    if (auth.method === 'cookie') {
      verifySameOriginForCookieMutation(request.headers, request.method, deps.config.trustProxy === true);
    }

    if (PUBLIC_AUTH_ROUTES.has(`${request.method} ${routeUrl}`)) {
      return;
    }

    const requireAuth = deps.config.authRequired === true || deps.config.authToken !== null;
    if (!auth.authenticated) {
      if (requireAuth) {
        throw new AppError('UNAUTHORIZED', 401, '缺少或无效的登录会话与鉴权头');
      }
      request.authMethod = 'open';
      request.authUserId = deps.config.demoUserId;
      request.authRole = 'admin';
    }
  });

  void app.register(registerAuthRoutes, { rateLimiter });
  void app.register(registerLedgerRoutes, { readUpload: (sourceRef: string) => readCaptureUpload(deps.config.uploadDir, sourceRef) });
  void app.register(registerBudgetRoutes);
  void app.register(registerAuditRoutes);
  if (deps.config.smtpMissingFields !== undefined) {
    app.log.warn({ fields: deps.config.smtpMissingFields }, '预算邮件 SMTP 配置缺项，邮件通知未启用');
  }
  if (deps.config.smtp !== undefined) {
    registerBudgetEmailNotifications(app, deps.config.smtp);
  }
  void app.register(registerCaptureRoutes, { extractor: captureExtractor });
  void app.register(registerAssistantRoutes, { service: assistantService });

  app.setErrorHandler((error, request, reply) => {
    if (error instanceof AppError) {
      void reply.status(error.statusCode).send({
        error: {
          code: error.code,
          message: error.message,
          field: error.field,
          ...(error.details === undefined ? {} : { details: error.details })
        }
      });
      return;
    }
    const statusCode =
      typeof (error as { statusCode?: unknown }).statusCode === 'number'
        ? (error as { statusCode: number }).statusCode
        : 500;
    if (statusCode < 500) {
      // Fastify 自身的 4xx（如 JSON 解析失败）不能把内部错误码泄漏给客户端。
      const code =
        statusCode === 401 ? 'UNAUTHORIZED' : statusCode === 422 ? 'INVALID_QUERY_PARAM' : 'INVALID_BATCH';
      void reply.status(statusCode).send({
        error: { code, message: '请求格式不正确' }
      });
      return;
    }
    request.log.error({ err: error }, 'unhandled error');
    void reply.status(500).send({
      error: { code: 'INTERNAL_ERROR', message: '服务器内部错误' }
    });
  });

  return app;
}
