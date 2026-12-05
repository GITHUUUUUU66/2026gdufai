import type { FastifyInstance } from 'fastify';
import { DEFAULT_AUDIT_CONFIG } from '../../config/audit.ts';
import { AppError } from '../../shared/errors.ts';
import { buildMonthlyAudit } from './service.ts';

/**
 * 省略 `month` 时回落到上一个完整自然月；一旦出现就必须是非空字符串。
 * 重复参数（数组）、空串与非字符串在契约 §2.15.2 里明确返回 422。
 */
function readMonth(value: unknown): string | undefined {
  if (value === undefined) {
    return undefined;
  }
  if (typeof value !== 'string' || value.trim() === '') {
    throw new AppError('INVALID_QUERY_PARAM', 422, 'month 必须且只能出现一次，格式为 YYYY-MM', {
      field: 'month'
    });
  }
  return value.trim();
}

/** 注册月度收支异常审计路由；鉴权由 app.ts 的全局 onRequest 钩子统一处理。 */
export async function registerAuditRoutes(app: FastifyInstance): Promise<void> {
  app.get('/api/audit/monthly', async (request, reply) => {
    const query = request.query as Record<string, unknown>;
    const result = buildMonthlyAudit(
      app.db,
      request.authUserId,
      readMonth(query.month),
      app.config.audit ?? DEFAULT_AUDIT_CONFIG
    );
    return reply.send(result);
  });
}
