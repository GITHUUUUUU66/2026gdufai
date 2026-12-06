import { afterEach, describe, expect, it, vi } from 'vitest';
import { buildApp } from '../../src/app.ts';
import type { AppConfig } from '../../src/config/index.ts';
import { loadSmtpConfig } from '../../src/config/smtp.ts';
import { openDatabase } from '../../src/db/client.ts';
import { seedCategories } from '../../src/db/seed/categories.ts';
import { seedDemoUser } from '../../src/db/seed/users.ts';
import { seedAdminAccount } from '../../src/modules/auth/index.ts';
import { dispatchBudgetEmail } from '../../src/modules/budget/email.ts';

const sendMail = vi.hoisted(() => vi.fn<(message: { to: string; subject: string; text: string }) => Promise<void>>());
vi.mock('nodemailer', () => ({ default: { createTransport: () => ({ sendMail }) } }));

const settingsPath = '/api/budgets/email-settings';
const testSmtp = {
  host: 'smtp.example.test', port: 465, user: 'sender@example.test', password: 'test-only',
  codeSecret: 'test-only-code-secret'
};
const resources: Array<() => Promise<void>> = [];

afterEach(async () => {
  for (const close of resources.splice(0)) await close();
  sendMail.mockReset();
  vi.restoreAllMocks();
});

async function setup(smtp: AppConfig['smtp'] = testSmtp) {
  sendMail.mockResolvedValue(undefined);
  const db = openDatabase(':memory:');
  const config: AppConfig = {
    port: 0, nodeEnv: 'test', databasePath: ':memory:', uploadDir: './uploads',
    authToken: 'test-bearer', demoUserId: 'u_001', authRequired: true, authAllowRegister: true,
    authAdminUsername: 'test_admin', authAdminPassword: 'test-only-admin42', smtp
  };
  seedDemoUser(db, config.demoUserId);
  seedCategories(db);
  await seedAdminAccount(db, config);
  const app = buildApp({ db, config });
  resources.push(async () => { await app.close(); db.close(); });

  async function account(username: string, admin = false) {
    const login = await app.inject({
      method: 'POST', url: admin ? '/api/auth/login' : '/api/auth/register',
      payload: { username, password: admin ? 'test-only-admin42' : 'test-only-user42' }
    });
    expect(login.statusCode).toBe(admin ? 200 : 201);
    const cookie = String(login.headers['set-cookie']).split(';')[0]!;
    const userId = login.json().user.id as string;
    const headers = { cookie };
    const get = () => app.inject({ method: 'GET', url: settingsPath, headers });
    const requestCode = (email: string) =>
      app.inject({ method: 'POST', url: `${settingsPath}/verification`, headers, payload: { email } });
    const confirm = (code: string) =>
      app.inject({ method: 'POST', url: `${settingsPath}/verification/confirm`, headers, payload: { code } });
    const toggle = (enabled: boolean) => app.inject({ method: 'PATCH', url: settingsPath, headers, payload: { enabled } });
    const setBudget = (month = '2026-11') => app.inject({
      method: 'PUT', url: '/api/budgets', headers,
      payload: { month, scope: 'total', categoryId: null, amountCents: 10000, alertThresholds: [80, 100] }
    });
    const record = (amount: number, sequence: number, month = '2026-11') => app.inject({
      method: 'POST', url: '/api/transactions/import', headers,
      payload: {
        version: 1, batchId: `mail-batch-${sequence}`, sentAt: `${month}-15T21:00:00+08:00`,
        records: [{
          recordId: `mail-record-${sequence}`, userId, rawText: `虚构支出 ${amount}`, amount,
          merchant: '测试商户', direction: 'expense', occurredAt: `${month}-14T09:00:00+08:00`,
          chatAt: null, modality: 'text', sourceRef: null, confidence: 0.9, idempotencyKey: `mail-key-${sequence}`
        }]
      }
    });
    return { get, requestCode, confirm, toggle, setBudget, record };
  }

  const deliver = () => dispatchBudgetEmail(db, config, (message, to) => sendMail({ ...message, to }), { warn: vi.fn() });
  return { app, db, account, deliver };
}

function receivedCode(): string {
  const text = sendMail.mock.lastCall?.[0].text ?? '';
  const code = text.match(/(?<!\d)\d{6}(?!\d)/)?.[0];
  expect(code).toBeDefined();
  return code!;
}

describe('预算邮件的个人邮箱设置', () => {
  it('两个账号独立绑定，真实入账入口触发两档告警，关闭取消队列且重开不补发', async () => {
    const { account, deliver, db } = await setup();
    const alice = await account('test_alice');
    const bob = await account('test_bob');
    expect((await alice.toggle(true)).json()).toMatchObject({ error: { code: 'EMAIL_NOT_VERIFIED' } });

    expect((await alice.requestCode(' Alice@Example.Test ')).statusCode).toBe(202);
    const aliceCode = receivedCode();
    expect((await bob.get()).json()).toMatchObject({ email: null, pendingEmail: null });
    expect((await bob.confirm(aliceCode)).statusCode).toBe(422);
    expect((await alice.confirm(aliceCode)).json()).toMatchObject({ email: 'alice@example.test', enabled: true });
    expect((await alice.confirm(aliceCode)).statusCode).toBe(422);
    expect((await bob.requestCode('bob@example.test')).statusCode).toBe(202);
    expect((await bob.confirm(receivedCode())).json()).toMatchObject({ email: 'bob@example.test', enabled: true });

    sendMail.mockClear();
    expect((await alice.setBudget()).statusCode).toBe(200);
    expect((await alice.record(79, 1)).statusCode).toBe(201);
    await deliver();
    expect(sendMail).not.toHaveBeenCalled();
    expect((await alice.record(1, 2)).statusCode).toBe(201);
    await deliver();
    expect(sendMail).toHaveBeenLastCalledWith(expect.objectContaining({
      to: 'alice@example.test', subject: expect.stringContaining('80%')
    }));
    expect((await alice.record(20, 3)).statusCode).toBe(201);
    await deliver();
    expect(sendMail).toHaveBeenLastCalledWith(expect.objectContaining({
      to: 'alice@example.test', subject: expect.stringContaining('100%')
    }));
    await deliver();
    expect(sendMail).toHaveBeenCalledTimes(2);

    expect((await bob.setBudget('2026-10')).statusCode).toBe(200);
    expect((await bob.record(80, 4, '2026-10')).statusCode).toBe(201);
    expect((await bob.toggle(false)).json()).toMatchObject({ enabled: false });
    await deliver();
    expect((await bob.toggle(true)).statusCode).toBe(200);
    await deliver();
    expect(sendMail).toHaveBeenCalledTimes(2);
    expect(db.prepare('SELECT channel FROM budget_alerts WHERE delivered = 0').all()).toEqual([{ channel: 'log' }]);
  });

  it('发信独立于请求，发送失败可查看，限制重发和错误尝试，并在确认时检查唯一性', async () => {
    const { account, db } = await setup();
    const alice = await account('test_alice');
    const bob = await account('test_bob');
    let now = Date.now();
    vi.spyOn(Date, 'now').mockImplementation(() => now);
    let release!: () => void;
    sendMail.mockImplementationOnce(() => new Promise<void>(resolve => { release = resolve; }));

    const pending = await alice.requestCode('alice@example.test');
    release();
    expect(pending.statusCode).toBe(202);
    expect(pending.json()).toMatchObject({ verificationStatus: 'sending' });
    const firstCode = receivedCode();
    const stored = db.prepare('SELECT code_digest FROM budget_email_verifications').get() as { code_digest: string };
    expect(stored.code_digest).toMatch(/^[a-f0-9]{64}$/);
    expect(stored.code_digest).not.toBe(firstCode);
    expect((await alice.requestCode('another@example.test')).json()).toMatchObject({
      error: { code: 'EMAIL_RATE_LIMITED', details: { retryAfterSec: 60 } }
    });

    const wrong = firstCode === '000000' ? '000001' : '000000';
    for (let i = 0; i < 5; i++) expect((await alice.confirm(wrong)).statusCode).toBe(422);
    expect((await alice.confirm(firstCode)).statusCode).toBe(422);
    now += 60_000;
    expect((await alice.requestCode('alice@example.test')).statusCode).toBe(202);
    expect((await alice.confirm(receivedCode())).statusCode).toBe(200);
    expect((await bob.requestCode('ALICE@example.test')).statusCode).toBe(202);
    expect((await bob.confirm(receivedCode())).json()).toMatchObject({ error: { code: 'EMAIL_ALREADY_BOUND' } });

    now += 60_000;
    sendMail.mockRejectedValueOnce(new Error('private SMTP diagnostic'));
    expect((await bob.requestCode('bob@example.test')).statusCode).toBe(202);
    expect((await bob.get()).json()).toMatchObject({ verificationStatus: 'failed' });
    now += 60_000;
    expect((await bob.requestCode('bob@example.test')).statusCode).toBe(202);
    const expired = receivedCode();
    now += 10 * 60_000;
    expect((await bob.confirm(expired)).json()).toMatchObject({ error: { code: 'EMAIL_CODE_EXPIRED' } });
  });

  it('旧固定收件人不对外暴露，主账号停用后换绑保留关闭状态，重新开启只发送至已验证的新地址', async () => {
    const { app, account, deliver } = await setup({ ...testSmtp, to: 'legacy@example.test' });
    expect((await app.inject({ url: settingsPath, headers: { authorization: 'Bearer test-bearer' } })).statusCode).toBe(401);
    const admin = await account('test_admin', true);
    expect((await admin.get()).body).not.toContain('legacy@example.test');
    expect((await admin.get()).json()).toMatchObject({ usesServerDefault: true, enabled: true });

    expect((await admin.toggle(false)).json()).toMatchObject({ usesServerDefault: true, enabled: false });
    expect((await admin.toggle(true)).statusCode).toBe(200);
    expect((await admin.get()).json()).toMatchObject({ usesServerDefault: true, enabled: true, email: null });
    expect((await admin.toggle(false)).statusCode).toBe(200);
    expect((await admin.requestCode('first@example.test')).statusCode).toBe(202);
    expect((await admin.confirm(receivedCode())).json()).toMatchObject({ email: 'first@example.test', enabled: false });
    expect((await admin.toggle(true)).statusCode).toBe(200);
    expect((await admin.setBudget()).statusCode).toBe(200);
    expect((await admin.record(80, 5)).statusCode).toBe(201);
    const now = Date.now();
    vi.spyOn(Date, 'now').mockReturnValue(now + 60_000);
    expect((await admin.requestCode('new@example.test')).statusCode).toBe(202);
    expect((await admin.get()).json()).toMatchObject({ email: 'first@example.test', pendingEmail: 'new@example.test' });
    expect((await admin.confirm(receivedCode())).json()).toMatchObject({ email: 'new@example.test', enabled: true });

    sendMail.mockClear();
    await deliver();
    expect(sendMail).toHaveBeenCalledOnce();
    expect(sendMail).toHaveBeenCalledWith(expect.objectContaining({
      to: 'new@example.test', subject: expect.stringContaining('80%')
    }));
  });

  it('EMAIL_CODE_SECRET 独立于 SMTP_PASSWORD，未配置时回落', () => {
    const base = {
      SMTP_HOST: 'smtp.example.test', SMTP_PORT: '465', SMTP_USER: 'sender@example.test',
      SMTP_PASSWORD: 'password-only'
    };
    expect(loadSmtpConfig(base).smtp?.codeSecret).toBe('password-only');
    expect(loadSmtpConfig({ ...base, EMAIL_CODE_SECRET: 'dedicated-code-secret' }).smtp?.codeSecret)
      .toBe('dedicated-code-secret');
  });
});
