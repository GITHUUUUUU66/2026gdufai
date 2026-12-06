import Database from 'better-sqlite3';
import { mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';
import { buildApp } from '../../src/app.ts';
import type { AppConfig } from '../../src/config/index.ts';
import { openDatabase, type Db } from '../../src/db/client.ts';
import { seedCategories } from '../../src/db/seed/categories.ts';
import { seedDemoUser } from '../../src/db/seed/users.ts';
import { createAuthRateLimiter, seedAdminAccount } from '../../src/modules/auth/index.ts';
import type { AssistantResponsesClient } from '../../src/modules/assistant/index.ts';

function extractCookie(setCookieHeader: string | string[] | undefined): string {
  const first = Array.isArray(setCookieHeader) ? setCookieHeader[0] : setCookieHeader;
  if (!first) {
    throw new Error('缺少 Set-Cookie 响应头');
  }
  return first.split(';')[0]!;
}

const migrationsDir = fileURLToPath(new URL('../../src/db/migrations/', import.meta.url));
const latestMigrationVersion = Math.max(
  ...readdirSync(migrationsDir)
    .filter((file) => file.endsWith('.sql'))
    .map((file) => Number(file.slice(0, 3)))
);

function makeConfig(overrides: Partial<AppConfig> = {}): AppConfig {
  return {
    port: 0,
    nodeEnv: 'test',
    databasePath: ':memory:',
    uploadDir: './uploads',
    authToken: 'bearer-compat-token',
    demoUserId: 'u_001',
    authRequired: true,
    authAllowRegister: true,
    authSessionTtlSec: 3600,
    authCookieSecure: false,
    ...overrides
  };
}

describe('DSH 风格多用户鉴权与 SQLite 会话隔离', () => {
  const cleanups: Array<() => Promise<void>> = [];

  afterEach(async () => {
    while (cleanups.length > 0) {
      const fn = cleanups.pop()!;
      await fn();
    }
  });

  function setup(configOverrides: Partial<AppConfig> = {}, assistantClient?: AssistantResponsesClient) {
    const db = openDatabase(':memory:');
    seedCategories(db);
    const config = makeConfig(configOverrides);
    seedDemoUser(db, config.demoUserId);
    const rateLimiter = createAuthRateLimiter({ maxAttempts: 5, windowMs: 60_000, lockMs: 60_000 });
    const app = buildApp({ config, db, rateLimiter, assistantClient });
    cleanups.push(async () => {
      await app.close();
      db.close();
    });
    return { db, config, app, rateLimiter };
  }

  it('未登录拦截业务接口（401），未知路由保留 404，首注册为 admin 且重名 409', async () => {
    const { app } = setup();

    const unauth = await app.inject({ method: 'GET', url: '/api/categories' });
    expect(unauth.statusCode).toBe(401);
    expect(unauth.json()).toMatchObject({ error: { code: 'UNAUTHORIZED' } });

    const missing = await app.inject({ method: 'GET', url: '/api/ci-not-found' });
    expect(missing.statusCode).toBe(404);

    const status0 = await app.inject({ method: 'GET', url: '/api/auth/status' });
    expect(status0.statusCode).toBe(200);
    expect(status0.json()).toMatchObject({
      authRequired: true,
      allowRegister: true,
      hasAccounts: false,
      authenticated: false
    });

    const badUser = await app.inject({
      method: 'POST',
      url: '/api/auth/register',
      payload: { username: 'a', password: 'password123' }
    });
    expect(badUser.statusCode).toBe(422);
    expect(badUser.json()).toMatchObject({ error: { code: 'INVALID_AUTH_INPUT', field: 'username' } });

    const weakPassword = await app.inject({
      method: 'POST',
      url: '/api/auth/register',
      payload: { username: 'Weak_01', password: 'abcdefgh' }
    });
    expect(weakPassword.statusCode).toBe(422);
    expect(weakPassword.json()).toMatchObject({
      error: { code: 'INVALID_AUTH_INPUT', field: 'password' }
    });

    const spacedPassword = await app.inject({
      method: 'POST',
      url: '/api/auth/register',
      payload: { username: 'Weak_02', password: 'pass 1234' }
    });
    expect(spacedPassword.statusCode).toBe(422);
    expect(spacedPassword.json()).toMatchObject({
      error: { code: 'INVALID_AUTH_INPUT', field: 'password' }
    });

    const regA = await app.inject({
      method: 'POST',
      url: '/api/auth/register',
      payload: { username: 'Alice_01', password: 'password123', nickname: '爱丽丝' }
    });
    expect(regA.statusCode).toBe(201);
    const rawSetCookie = String(regA.headers['set-cookie']);
    expect(rawSetCookie).toContain('HttpOnly');
    expect(rawSetCookie).toContain('SameSite=Lax');
    expect(regA.json()).toMatchObject({
      method: 'cookie',
      user: { username: 'Alice_01', nickname: '爱丽丝', role: 'admin' }
    });

    const dupA = await app.inject({
      method: 'POST',
      url: '/api/auth/register',
      payload: { username: 'alice_01', password: 'password123' }
    });
    expect(dupA.statusCode).toBe(409);
    expect(dupA.json()).toMatchObject({ error: { code: 'AUTH_USERNAME_TAKEN' } });

    const regB = await app.inject({
      method: 'POST',
      url: '/api/auth/register',
      payload: { username: 'Bob_02', password: 'password456' }
    });
    expect(regB.statusCode).toBe(201);
    expect(regB.json()).toMatchObject({ user: { username: 'Bob_02', role: 'user' } });
  });

  it('普通账号只记录自身预算告警，固定收件邮箱只接收主账号的提醒', async () => {
    const { app, db, config } = setup({
      authAdminUsername: 'demo_admin',
      authAdminPassword: 'demo-password123',
      smtp: {
        host: 'smtp.example.test', port: 465, user: 'from@example.test', password: 'test', codeSecret: 'test-code', to: 'to@example.test'
      }
    });
    await seedAdminAccount(db, config);
    const mainLogin = await app.inject({
      method: 'POST', url: '/api/auth/login',
      payload: { username: 'demo_admin', password: 'demo-password123' }
    });
    expect(mainLogin.statusCode).toBe(200);
    expect(mainLogin.json()).toMatchObject({ user: { id: config.demoUserId, role: 'admin' } });

    const ordinaryLogin = await app.inject({
      method: 'POST', url: '/api/auth/register',
      payload: { username: 'ordinary', password: 'ordinary-password123' }
    });
    expect(ordinaryLogin.statusCode).toBe(201);
    expect(ordinaryLogin.json()).toMatchObject({ user: { role: 'user' } });
    const ordinaryUserId = ordinaryLogin.json<{ user: { id: string } }>().user.id;

    for (const [userId, login] of [[config.demoUserId, mainLogin], [ordinaryUserId, ordinaryLogin]] as const) {
      const headers = { cookie: extractCookie(login.headers['set-cookie']) };
      const budget = await app.inject({
        method: 'PUT', url: '/api/budgets', headers,
        payload: { month: '2026-11', scope: 'total', categoryId: null, amountCents: 10000, alertThresholds: [80] }
      });
      expect(budget.statusCode).toBe(200);
      const occurredAt = '2026-11-14T09:12:00+08:00';
      const imported = await app.inject({
        method: 'POST', url: '/api/transactions/import', headers,
        payload: {
          version: 1, batchId: 'm4-budget-email', sentAt: occurredAt,
          records: [{
            recordId: 'm4-budget-email', userId, direction: 'expense', amount: 80,
            merchant: '邮件验收商户', occurredAt, chatAt: null, rawText: '测试支出 80',
            modality: 'text', sourceRef: null, confidence: 0.9, idempotencyKey: 'm4-budget-email'
          }]
        }
      });
      expect(imported.statusCode).toBe(201);
      expect(imported.json()).toMatchObject({ results: [{ status: 'confirmed' }] });
    }

    expect(db.prepare(
      'SELECT b.user_id, a.channel FROM budget_alerts a JOIN budgets b ON b.id = a.budget_id ORDER BY a.id'
    ).all()).toEqual([
      { user_id: config.demoUserId, channel: 'email' },
      { user_id: ordinaryUserId, channel: 'log' }
    ]);
  });

  it('登录失败连续 5 次触发 429 限流，关闭自助注册返回 403', async () => {
    const { app } = setup();
    await app.inject({
      method: 'POST',
      url: '/api/auth/register',
      payload: { username: 'tester', password: 'secret-pass1' }
    });

    for (let i = 0; i < 5; i++) {
      const res = await app.inject({
        method: 'POST',
        url: '/api/auth/login',
        payload: { username: 'tester', password: `wrong-${i}` }
      });
      expect(res.statusCode).toBe(401);
    }

    const locked = await app.inject({
      method: 'POST',
      url: '/api/auth/login',
      payload: { username: 'tester', password: 'secret-pass1' }
    });
    expect(locked.statusCode).toBe(429);
    expect(locked.json()).toMatchObject({ error: { code: 'AUTH_RATE_LIMITED' } });

    const { app: closedApp } = setup({ authAllowRegister: false });
    const closedReg = await closedApp.inject({
      method: 'POST',
      url: '/api/auth/register',
      payload: { username: 'new_user', password: 'password123' }
    });
    expect(closedReg.statusCode).toBe(403);
    expect(closedReg.json()).toMatchObject({ error: { code: 'AUTH_REGISTRATION_DISABLED' } });
  });

  it('注册失败连续 5 次后第 6 次返回 429', async () => {
    const { app } = setup();
    for (let i = 0; i < 5; i += 1) {
      const failed = await app.inject({
        method: 'POST',
        url: '/api/auth/register',
        payload: { username: 'a', password: 'password123' }
      });
      expect(failed.statusCode).toBe(422);
    }

    const limited = await app.inject({
      method: 'POST',
      url: '/api/auth/register',
      payload: { username: 'a', password: 'password123' }
    });
    expect(limited.statusCode).toBe(429);
    expect(limited.json()).toMatchObject({
      error: { code: 'AUTH_RATE_LIMITED', details: { retryAfterSec: expect.any(Number) } }
    });
  });

  it('注册成功连续 5 次后第 6 次返回 429（成功次数独立封顶，成功后不清零）', async () => {
    const { app } = setup();
    for (let i = 0; i < 5; i += 1) {
      const ok = await app.inject({
        method: 'POST',
        url: '/api/auth/register',
        payload: { username: `bulk_user_${i}`, password: 'password123' }
      });
      expect(ok.statusCode).toBe(201);
    }

    const limited = await app.inject({
      method: 'POST',
      url: '/api/auth/register',
      payload: { username: 'bulk_user_5', password: 'password123' }
    });
    expect(limited.statusCode).toBe(429);
    expect(limited.json()).toMatchObject({
      error: { code: 'AUTH_RATE_LIMITED', details: { retryAfterSec: expect.any(Number) } }
    });
  });

  it('限流器同步预占，在并发结果落账前只放行 5 次尝试', () => {
    const limiter = createAuthRateLimiter({ maxAttempts: 5, windowMs: 60_000, lockMs: 60_000 });
    const results = Array.from({ length: 6 }, () => limiter.beginAttempt('203.0.113.10', 'alice'));
    expect(results.filter((result) => result.allowed)).toHaveLength(5);
    expect(results[5]).toMatchObject({ allowed: false });
  });

  it('并发登录失败请求不会突破 5 次限流', async () => {
    const { app } = setup();
    await app.inject({
      method: 'POST',
      url: '/api/auth/register',
      payload: { username: 'concurrent_login', password: 'secret-pass1' }
    });

    const responses = await Promise.all(
      Array.from({ length: 6 }, (_, i) =>
        app.inject({
          method: 'POST',
          url: '/api/auth/login',
          payload: { username: 'concurrent_login', password: `wrong-${i}` }
        })
      )
    );
    const statuses = responses.map((response) => response.statusCode);
    expect(statuses.filter((status) => status === 401)).toHaveLength(5);
    expect(statuses.filter((status) => status === 429)).toHaveLength(1);
  });

  it('并发注册不会突破成功次数上限', async () => {
    const { app } = setup();
    const responses = await Promise.all(
      Array.from({ length: 6 }, (_, i) =>
        app.inject({
          method: 'POST',
          url: '/api/auth/register',
          payload: { username: `concurrent_reg_${i}`, password: 'password123' }
        })
      )
    );
    const statuses = responses.map((response) => response.statusCode);
    expect(statuses.filter((status) => status === 201)).toHaveLength(5);
    expect(statuses.filter((status) => status === 429)).toHaveLength(1);
  });

  it('普通用户不能修改全站类别，admin 可以', async () => {
    const { app } = setup();
    const alice = await app.inject({
      method: 'POST',
      url: '/api/auth/register',
      payload: { username: 'Alice_Admin', password: 'password123' }
    });
    const bob = await app.inject({
      method: 'POST',
      url: '/api/auth/register',
      payload: { username: 'Bob_User', password: 'password456' }
    });
    expect(alice.statusCode).toBe(201);
    expect(bob.statusCode).toBe(201);

    const bobCookie = extractCookie(bob.headers['set-cookie']);
    const denied = await app.inject({
      method: 'POST',
      url: '/api/categories',
      headers: { cookie: bobCookie },
      payload: { name: '普通用户类别', kind: 'expense', color: '#0EA5E9' }
    });
    expect(denied.statusCode).toBe(403);
    expect(denied.json()).toMatchObject({ error: { code: 'FORBIDDEN' } });

    const aliceCookie = extractCookie(alice.headers['set-cookie']);
    const allowed = await app.inject({
      method: 'POST',
      url: '/api/categories',
      headers: { cookie: aliceCookie },
      payload: { name: '管理员类别', kind: 'expense', color: '#0EA5E9' }
    });
    expect(allowed.statusCode).toBe(201);

    const sourceId = allowed.json<{ id: number }>().id;
    const bobReassign = await app.inject({
      method: 'POST',
      url: `/api/categories/${sourceId}/reassign`,
      headers: { cookie: bobCookie },
      payload: { targetCategoryId: 1 }
    });
    expect(bobReassign.statusCode).toBe(403);
    expect(bobReassign.json()).toMatchObject({ error: { code: 'FORBIDDEN' } });

    const aliceReassign = await app.inject({
      method: 'POST',
      url: `/api/categories/${sourceId}/reassign`,
      headers: { cookie: aliceCookie },
      payload: { targetCategoryId: 1 }
    });
    expect(aliceReassign.statusCode).toBe(200);
  });

  it('多用户账单、幂等键、统计、预算、纠错与 AI 对话工具严格隔离', async () => {
    const capturedMessages: string[] = [];
    const stubAssistant: AssistantResponsesClient = {
      async createResponse(input) {
        const toolOut = input.input.find((item) => 'type' in item && item.type === 'function_call_output') as
          | { output: string }
          | undefined;
        if (!toolOut) {
          return {
            rawOutput: [{ type: 'function_call', call_id: 'c1', name: 'list_transactions', arguments: '{}' }],
            functionCalls: [{ type: 'function_call', call_id: 'c1', name: 'list_transactions', arguments: '{}' }],
            outputText: ''
          };
        }
        capturedMessages.push(toolOut.output);
        return { rawOutput: [], functionCalls: [], outputText: `已查询:${toolOut.output}` };
      }
    };

    const { app } = setup({}, stubAssistant);

    const regA = await app.inject({
      method: 'POST',
      url: '/api/auth/register',
      payload: { username: 'userA', password: 'password123' }
    });
    const cookieA = extractCookie(regA.headers['set-cookie']);
    const userAId = regA.json<{ user: { id: string } }>().user.id;

    const regB = await app.inject({
      method: 'POST',
      url: '/api/auth/register',
      payload: { username: 'userB', password: 'password123' }
    });
    const cookieB = extractCookie(regB.headers['set-cookie']);
    const userBId = regB.json<{ user: { id: string } }>().user.id;
    expect(userAId).not.toBe(userBId);

    // 两个用户使用相同的 idempotencyKey 导入不同金额的账单，互不冲突
    const importA = await app.inject({
      method: 'POST',
      url: '/api/transactions/import',
      headers: { cookie: cookieA },
      payload: {
        version: 1,
        batchId: 'b_a',
        sentAt: '2026-12-01T12:00:00+08:00',
        records: [{
          recordId: 'r_1',
          userId: userAId,
          direction: 'expense',
          amount: 88.5,
          merchant: 'A专属商户',
          occurredAt: '2026-12-01T12:00:00+08:00',
          chatAt: null,
          rawText: 'A午饭',
          modality: 'text',
          sourceRef: null,
          confidence: 0.9,
          idempotencyKey: 'shared-idem-key'
        }]
      }
    });
    expect(importA.statusCode).toBe(201);
    const txAId = importA.json<{ results: Array<{ transactionId: string; status: string }> }>().results[0]!.transactionId;
    expect(importA.json<{ results: Array<{ status: string }> }>().results[0]!.status).toBe('confirmed');

    const importB = await app.inject({
      method: 'POST',
      url: '/api/transactions/import',
      headers: { cookie: cookieB },
      payload: {
        version: 1,
        batchId: 'b_b',
        sentAt: '2026-12-01T12:00:00+08:00',
        records: [{
          recordId: 'r_1',
          userId: userBId,
          direction: 'expense',
          amount: 12,
          merchant: 'B专属商户',
          occurredAt: '2026-12-01T12:00:00+08:00',
          chatAt: null,
          rawText: 'B奶茶',
          modality: 'text',
          sourceRef: null,
          confidence: 0.9,
          idempotencyKey: 'shared-idem-key'
        }]
      }
    });
    expect(importB.statusCode).toBe(201);
    expect(importB.json<{ results: Array<{ status: string }> }>().results[0]!.status).toBe('confirmed');

    // 用户 B 列表、统计、进度中绝不出现 A 的数据
    const listB = await app.inject({ method: 'GET', url: '/api/transactions', headers: { cookie: cookieB } });
    expect(listB.statusCode).toBe(200);
    expect(listB.json<{ items: Array<{ merchant: string }> }>().items.map((i) => i.merchant)).toEqual(['B专属商户']);

    const statsB = await app.inject({
      method: 'GET',
      url: '/api/stats?dimension=month&month=2026-12',
      headers: { cookie: cookieB }
    });
    expect(statsB.json<{ summary: { expenseCents: number } }>().summary.expenseCents).toBe(1200);

    // 用户 B 越权 PATCH / void / receipt A 的账单返回 404
    const patchCross = await app.inject({
      method: 'PATCH',
      url: `/api/transactions/${txAId}`,
      headers: { cookie: cookieB },
      payload: { merchant: '篡改' }
    });
    expect(patchCross.statusCode).toBe(404);

    const voidCross = await app.inject({
      method: 'POST',
      url: `/api/transactions/${txAId}/void`,
      headers: { cookie: cookieB }
    });
    expect(voidCross.statusCode).toBe(404);

    // 用户 A 预算不与用户 B 混淆
    const putBudgetA = await app.inject({
      method: 'PUT',
      url: '/api/budgets',
      headers: { cookie: cookieA },
      payload: { month: '2026-12', scope: 'total', categoryId: null, amountCents: 20000, alertThresholds: [80] }
    });
    expect(putBudgetA.statusCode).toBe(200);
    const budgetAId = putBudgetA.json<{ id: number }>().id;

    const budgetsB = await app.inject({
      method: 'GET',
      url: '/api/budgets?month=2026-12',
      headers: { cookie: cookieB }
    });
    expect(budgetsB.json()).toEqual([]);

    const delCrossBudget = await app.inject({
      method: 'DELETE',
      url: `/api/budgets/${budgetAId}`,
      headers: { cookie: cookieB }
    });
    expect(delCrossBudget.statusCode).toBe(404);

    // 用户 B 调 AI 对话工具只读到 B 的记录
    const chatB = await app.inject({
      method: 'POST',
      url: '/api/assistant/chat',
      headers: { cookie: cookieB },
      payload: { messages: [{ role: 'user', content: '查一下我的账单' }], sentAt: '2026-12-01T18:00:00+08:00' }
    });
    expect(chatB.statusCode).toBe(200);
    expect(capturedMessages[0]).toContain('B专属商户');
    expect(capturedMessages[0]).not.toContain('A专属商户');
  });

  it('SQLite 会话支持跨实例持久化、踢出单设备、踢出其他设备与主动登出，且拦截跨站 Origin 与兼容 Bearer', async () => {
    const db: Db = openDatabase(':memory:');
    seedCategories(db);
    const config = makeConfig({
      authAdminUsername: 'root_admin',
      authAdminPassword: 'admin-password-123'
    });
    seedDemoUser(db, config.demoUserId);
    await seedAdminAccount(db, config);
    // 重复调用应幂等
    await seedAdminAccount(db, config);

    const app1 = buildApp({ config, db });
    cleanups.push(async () => {
      await app1.close();
      db.close();
    });

    const login1 = await app1.inject({
      method: 'POST',
      url: '/api/auth/login',
      headers: { 'user-agent': 'Device-One' },
      payload: { username: 'root_admin', password: 'admin-password-123' }
    });
    expect(login1.statusCode).toBe(200);
    const cookie1 = extractCookie(login1.headers['set-cookie']);
    const sess1Id = login1.json<{ sessionId: string }>().sessionId;

    const login2 = await app1.inject({
      method: 'POST',
      url: '/api/auth/login',
      headers: { 'user-agent': 'Device-Two' },
      payload: { username: 'root_admin', password: 'admin-password-123' }
    });
    const cookie2 = extractCookie(login2.headers['set-cookie']);
    const sess2Id = login2.json<{ sessionId: string }>().sessionId;

    // 模拟进程重启：新建 app2 共享同一 SQLite，cookie1 仍有效
    const app2 = buildApp({ config, db });
    cleanups.push(() => app2.close());

    const sessionsRes = await app2.inject({
      method: 'GET',
      url: '/api/auth/sessions',
      headers: { cookie: cookie1 }
    });
    expect(sessionsRes.statusCode).toBe(200);
    const list = sessionsRes.json<Array<{ id: string; isCurrent: boolean }>>();
    expect(list).toHaveLength(2);
    expect(list.find((s) => s.id === sess1Id)?.isCurrent).toBe(true);
    expect(list.find((s) => s.id === sess2Id)?.isCurrent).toBe(false);

    // 踢出设备 2
    const kick2 = await app2.inject({
      method: 'DELETE',
      url: `/api/auth/sessions/${sess2Id}`,
      headers: { cookie: cookie1 }
    });
    expect(kick2.statusCode).toBe(204);

    const check2 = await app2.inject({ method: 'GET', url: '/api/categories', headers: { cookie: cookie2 } });
    expect(check2.statusCode).toBe(401);

    // 再登录设备 3 后一键踢出其他设备
    const login3 = await app2.inject({
      method: 'POST',
      url: '/api/auth/login',
      payload: { username: 'root_admin', password: 'admin-password-123' }
    });
    const cookie3 = extractCookie(login3.headers['set-cookie']);
    const revokeOthers = await app2.inject({
      method: 'POST',
      url: '/api/auth/sessions/revoke-others',
      headers: { cookie: cookie1 }
    });
    expect(revokeOthers.statusCode).toBe(200);
    expect(revokeOthers.json()).toEqual({ revoked: 1 });
    expect((await app2.inject({ method: 'GET', url: '/api/categories', headers: { cookie: cookie3 } })).statusCode).toBe(401);

    // Cookie 跨站写请求被 CSRF 拦截（403）
    const csrfBlocked = await app2.inject({
      method: 'POST',
      url: '/api/auth/sessions/revoke-others',
      headers: { host: 'localhost:3000', origin: 'https://evil.example', cookie: cookie1 }
    });
    expect(csrfBlocked.statusCode).toBe(403);
    expect(csrfBlocked.json()).toMatchObject({ error: { code: 'FORBIDDEN' } });

    // 主动登出清除 Cookie 并吊销会话
    const logoutRes = await app2.inject({
      method: 'POST',
      url: '/api/auth/logout',
      headers: { cookie: cookie1 }
    });
    expect(logoutRes.statusCode).toBe(200);
    expect(String(logoutRes.headers['set-cookie'])).toContain('Max-Age=0');
    expect((await app2.inject({ method: 'GET', url: '/api/categories', headers: { cookie: cookie1 } })).statusCode).toBe(401);

    // Bearer 令牌向后兼容仍放行 u_001
    const bearerRes = await app2.inject({
      method: 'GET',
      url: '/api/categories',
      headers: { authorization: 'Bearer bearer-compat-token' }
    });
    expect(bearerRes.statusCode).toBe(200);
  });

  it('未开启 TRUST_PROXY 时不信任 X-Forwarded-Host，跨站 Origin 仍被拒绝', async () => {
    const { app } = setup({ trustProxy: false });
    const register = await app.inject({
      method: 'POST',
      url: '/api/auth/register',
      payload: { username: 'proxy_admin_off', password: 'proxy-password-123' }
    });
    expect(register.statusCode).toBe(201);
    const cookie = extractCookie(register.headers['set-cookie']);

    const blocked = await app.inject({
      method: 'POST',
      url: '/api/auth/sessions/revoke-others',
      headers: {
        host: 'localhost:3000',
        'x-forwarded-host': 'evil.example',
        origin: 'https://evil.example',
        cookie
      }
    });
    expect(blocked.statusCode).toBe(403);
    expect(blocked.json()).toMatchObject({ error: { code: 'FORBIDDEN' } });
  });

  it('开启 TRUST_PROXY 时按受信反代 Host 校验 Origin', async () => {
    const { app } = setup({ trustProxy: true });
    const register = await app.inject({
      method: 'POST',
      url: '/api/auth/register',
      payload: { username: 'proxy_admin_on', password: 'proxy-password-123' }
    });
    const cookie = extractCookie(register.headers['set-cookie']);

    const allowed = await app.inject({
      method: 'POST',
      url: '/api/auth/sessions/revoke-others',
      headers: {
        host: 'localhost:3000',
        'x-forwarded-host': 'app.example',
        origin: 'https://app.example',
        cookie
      }
    });
    expect(allowed.statusCode).toBe(200);

    const blocked = await app.inject({
      method: 'POST',
      url: '/api/auth/sessions/revoke-others',
      headers: {
        host: 'localhost:3000',
        'x-forwarded-host': 'app.example',
        origin: 'https://evil.example',
        cookie
      }
    });
    expect(blocked.statusCode).toBe(403);
    expect(blocked.json()).toMatchObject({ error: { code: 'FORBIDDEN' } });
  });

  it('迁移 004 将旧全局幂等键回填为 userId 命名空间，孤立追问记录保持原键', () => {
    const dir = mkdtempSync(join(tmpdir(), 'm2-idem-migration-'));
    const path = join(dir, 'legacy.db');
    try {
      const raw = new Database(path);
      raw.exec(readFileSync(join(migrationsDir, '001_init.sql'), 'utf8'));
      raw.exec(readFileSync(join(migrationsDir, '002_refund_neutral.sql'), 'utf8'));
      raw.exec(readFileSync(join(migrationsDir, '003_loan_interest.sql'), 'utf8'));
      raw.pragma('user_version = 3');
      raw
        .prepare(
          "INSERT INTO users (id, nickname, created_at) VALUES ('u_001', 'u_001', '2026-11-01T00:00:00+08:00')"
        )
        .run();
      raw
        .prepare(
          `INSERT INTO transactions
             (id, user_id, direction, direction_source, amount_cents, merchant, note, occurred_at, occurred_date,
              time_source, chat_at, category_id, category_source, category_confidence, status, source_modality,
              source_ref, anomaly_flag, idempotency_key, created_at, updated_at)
           VALUES ('tx_legacy', 'u_001', 'expense', 'explicit', 1000, '旧商户', NULL,
                   '2026-11-02T12:00:00+08:00', '2026-11-02', 'explicit', NULL, NULL, 'rule', 0.9, 'confirmed',
                   'text', NULL, 0, 'legacy-key', '2026-11-02T12:00:00+08:00', '2026-11-02T12:00:00+08:00')`
        )
        .run();
      raw
        .prepare(
          `INSERT INTO intake_log
             (idempotency_key, record_id, batch_id, status, followup_round, transaction_id, last_codes, created_at, updated_at)
           VALUES ('legacy-key', 'r_legacy', 'b_legacy', 'confirmed', 0, 'tx_legacy', '[]',
                   '2026-11-02T12:00:00+08:00', '2026-11-02T12:00:00+08:00'),
                  ('orphan-pending', 'r_orphan', 'b_legacy', 'pending_followup', 0, NULL, '[]',
                   '2026-11-02T12:00:00+08:00', '2026-11-02T12:00:00+08:00')`
        )
        .run();
      raw.close();

      const db = openDatabase(path);
      try {
        expect(Number(db.pragma('user_version', { simple: true }))).toBe(latestMigrationVersion);
        const tx = db
          .prepare("SELECT idempotency_key FROM transactions WHERE id = 'tx_legacy'")
          .get() as { idempotency_key: string };
        expect(tx.idempotency_key).toBe('u_001::legacy-key');
        const intakeKeys = db
          .prepare('SELECT idempotency_key FROM intake_log ORDER BY idempotency_key')
          .all() as Array<{ idempotency_key: string }>;
        expect(intakeKeys.map((row) => row.idempotency_key)).toEqual([
          'orphan-pending',
          'u_001::legacy-key'
        ]);
      } finally {
        db.close();
      }
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
