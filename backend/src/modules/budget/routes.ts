import type { FastifyInstance } from 'fastify';
import { isBudgetEmailEnabled } from './email-settings.ts';
import { registerBudgetEmailSettingsRoutes } from './email-settings-routes.ts';
import { listBudgets, removeBudget, upsertBudget } from './service.ts';

function firstValue(value: unknown): string | undefined {
  if (typeof value === 'string') {
    return value;
  }
  if (Array.isArray(value) && typeof value[0] === 'string') {
    return value[0];
  }
  return undefined;
}

/** 注册 M4 预算读写路由；鉴权由 app.ts 的全局 onRequest 钩子统一处理。 */
export async function registerBudgetRoutes(app: FastifyInstance): Promise<void> {
  registerBudgetEmailSettingsRoutes(app);
  app.get('/api/budgets', async (request, reply) => {
    const query = request.query as Record<string, unknown>;
    return reply.send(listBudgets(app.db, request.authUserId, firstValue(query.month)));
  });

  app.put('/api/budgets', async (request, reply) => {
    const emailEnabled = isBudgetEmailEnabled(app.config, request.authUserId, app.db);
    return reply.send(upsertBudget(app.db, request.authUserId, request.body, emailEnabled));
  });

  app.delete('/api/budgets/:id', async (request, reply) => {
    const params = request.params as { id?: string };
    removeBudget(app.db, request.authUserId, params.id);
    return reply.status(204).send();
  });
}
