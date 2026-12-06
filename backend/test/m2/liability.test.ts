import { afterAll, describe, expect, it } from 'vitest';
import { buildApp } from '../../src/app.ts';
import type { AppConfig } from '../../src/config/index.ts';
import { openDatabase } from '../../src/db/client.ts';
import { seedCategories } from '../../src/db/seed/categories.ts';
import { todayShanghai } from '../../src/shared/time.ts';

const USER = 'u_001';
const OTHER_USER = 'u_other';

const config: AppConfig = {
  port: 0,
  nodeEnv: 'test',
  databasePath: ':memory:',
  uploadDir: './uploads',
  authToken: null,
  demoUserId: USER
};

const db = openDatabase(':memory:');
seedCategories(db);
const app = buildApp({ config, db });

for (const userId of [USER, OTHER_USER]) {
  db.prepare('INSERT OR IGNORE INTO users (id, nickname, created_at) VALUES (?, ?, ?)').run(
    userId,
    userId,
    '2026-11-01T00:00:00+08:00'
  );
}

interface SeedTx {
  id: string;
  userId?: string;
  direction: 'expense' | 'income';
  amountCents: number;
  categoryId: number;
  entryType?: 'normal' | 'loan' | 'repayment';
  matchedTransactionId?: string | null;
  principalCents?: number | null;
  status?: 'confirmed' | 'void';
}

function insertTx(tx: SeedTx): void {
  db.prepare(
    `INSERT INTO transactions
       (id, user_id, direction, direction_source, amount_cents, merchant, note, occurred_at, occurred_date,
        time_source, chat_at, category_id, category_source, category_confidence, status, source_modality,
        source_ref, anomaly_flag, idempotency_key, created_at, updated_at, entry_type, matched_transaction_id,
        principal_cents)
     VALUES (?, ?, ?, 'category', ?, '测试商户', NULL, ?, ?, 'explicit', NULL, ?, 'rule', 0.9, ?,
             'text', NULL, 0, ?, ?, ?, ?, ?, ?)`
  ).run(
    tx.id,
    tx.userId ?? USER,
    tx.direction,
    tx.amountCents,
    '2026-11-20T12:00:00+08:00',
    '2026-11-20',
    tx.categoryId,
    tx.status ?? 'confirmed',
    `key_${tx.id}`,
    '2026-11-20T00:00:00+08:00',
    '2026-11-20T00:00:00+08:00',
    tx.entryType ?? 'normal',
    tx.matchedTransactionId ?? null,
    tx.principalCents ?? null
  );
}

// 贷款 1000 元 + 已还本金 400 元；另有一笔借款 500 元与一个已结清的贷款 200 元。
insertTx({ id: 'tx_loan_a', direction: 'income', amountCents: 100000, categoryId: 12, entryType: 'loan' });
insertTx({
  id: 'tx_repay_a',
  direction: 'expense',
  amountCents: 40000,
  categoryId: 17,
  entryType: 'repayment',
  matchedTransactionId: 'tx_loan_a',
  principalCents: 40000
});
insertTx({ id: 'tx_borrow_a', direction: 'income', amountCents: 50000, categoryId: 16, entryType: 'loan' });
insertTx({ id: 'tx_loan_settled', direction: 'income', amountCents: 20000, categoryId: 12, entryType: 'loan' });
insertTx({
  id: 'tx_repay_settled',
  direction: 'expense',
  amountCents: 20000,
  categoryId: 17,
  entryType: 'repayment',
  matchedTransactionId: 'tx_loan_settled',
  principalCents: 20000
});
// 其他用户的数据不应计入。
insertTx({
  id: 'tx_loan_other',
  userId: OTHER_USER,
  direction: 'income',
  amountCents: 99900,
  categoryId: 12,
  entryType: 'loan'
});
// 普通支出与利息不计入本金。
insertTx({ id: 'tx_interest', direction: 'expense', amountCents: 3000, categoryId: 13, entryType: 'normal' });

/** 逐字节检查响应里没有乱码。 */
function assertClean(text: string): void {
  expect(text.includes('\uFFFD')).toBe(false);
}

afterAll(async () => {
  await app.close();
});

describe('负债类别与当前负债余额', () => {
  it('类别接口返回 direction 与 liabilityType', async () => {
    const res = await app.inject({ method: 'GET', url: '/api/categories' });
    expect(res.statusCode).toBe(200);
    assertClean(res.body);
    const items = res.json() as Array<{
      id: number;
      kind: string;
      direction: string;
      liabilityType: string | null;
      name: string;
    }>;
    expect(items.find((item) => item.id === 12)).toMatchObject({
      name: '贷款',
      kind: 'liability',
      direction: 'income',
      liabilityType: 'loan'
    });
    expect(items.find((item) => item.id === 16)).toMatchObject({
      name: '借款',
      kind: 'liability',
      direction: 'income',
      liabilityType: 'borrowing'
    });
    expect(items.find((item) => item.id === 17)).toMatchObject({
      name: '本金还款',
      kind: 'liability',
      direction: 'expense',
      liabilityType: null
    });
  });

  it('贷款到账不计入收支统计，可用 entryType=loan 查询', async () => {
    const stats = await app.inject({
      method: 'GET',
      url: '/api/stats?dimension=month&month=2026-11&direction=all'
    });
    expect(stats.statusCode).toBe(200);
    const body = stats.json() as {
      summary: { expenseCents: number; incomeCents: number };
      buckets: Array<{ key: string; expenseCents: number; incomeCents: number }>;
    };
    expect(body.summary.expenseCents).toBe(3000);
    expect(body.summary.incomeCents).toBe(0);

    const list = await app.inject({ method: 'GET', url: '/api/transactions?entryType=loan' });
    expect(list.statusCode).toBe(200);
    const items = (list.json() as { items: Array<{ id: string; entryType: string }> }).items;
    expect(items.map((item) => item.id).sort()).toEqual(['tx_borrow_a', 'tx_loan_a', 'tx_loan_settled']);
    expect(items.every((item) => item.entryType === 'loan')).toBe(true);
  });

  it('当前负债余额按剩余本金计算且用户隔离', async () => {
    const res = await app.inject({ method: 'GET', url: '/api/stats/liability-balance' });
    expect(res.statusCode).toBe(200);
    assertClean(res.body);
    expect(res.json()).toMatchObject({
      totalCents: 110000,
      loanCents: 60000,
      borrowingCents: 50000,
      openLoanCount: 1,
      openBorrowingCount: 1,
      asOf: todayShanghai()
    });
  });

  it('有本金还款的负债原单不可修改、不可作废', async () => {
    const patch = await app.inject({
      method: 'PATCH',
      url: '/api/transactions/tx_loan_a',
      payload: { amountCents: 100001 }
    });
    expect(patch.statusCode).toBe(422);
    expect(patch.json()).toMatchObject({ error: { code: 'INVALID_QUERY_PARAM', field: 'entryType' } });

    const del = await app.inject({ method: 'POST', url: '/api/transactions/tx_loan_a/void' });
    expect(del.statusCode).toBe(422);
    expect(del.json()).toMatchObject({ error: { code: 'INVALID_QUERY_PARAM', field: 'entryType' } });
  });

  it('无还款的负债原单可改金额与时间，余额随之变化', async () => {
    const patch = await app.inject({
      method: 'PATCH',
      url: '/api/transactions/tx_borrow_a',
      payload: { amountCents: 45000 }
    });
    expect(patch.statusCode).toBe(200);
    const balance = await app.inject({ method: 'GET', url: '/api/stats/liability-balance' });
    expect(balance.json()).toMatchObject({ totalCents: 105000, borrowingCents: 45000 });
  });

  it('负债原单不允许改类别', async () => {
    const res = await app.inject({
      method: 'PATCH',
      url: '/api/transactions/tx_borrow_a',
      payload: { categoryId: 1 }
    });
    expect(res.statusCode).toBe(422);
    expect(res.json()).toMatchObject({ error: { field: 'categoryId' } });
  });

  it('导入类别 12 的收入自动记为非损益 loan', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/api/transactions/import',
      payload: {
        version: 1,
        batchId: 'b_liability_import',
        sentAt: '2026-11-21T10:00:00+08:00',
        records: [
          {
            recordId: 'rec_liability_1',
            userId: 'u_001',
            direction: 'income',
            amount: 2000,
            merchant: '银行',
            occurredAt: '2026-11-21T09:00:00+08:00',
            chatAt: null,
            rawText: '贷款到账 2000',
            modality: 'text',
            sourceRef: null,
            confidence: 0.9,
            idempotencyKey: 'key_liability_1'
          }
        ]
      }
    });
    expect(res.statusCode).toBe(201);
    const row = db
      .prepare("SELECT entry_type, category_id FROM transactions WHERE idempotency_key = ?")
      .get('u_001::key_liability_1') as { entry_type: string; category_id: number };
    expect(row).toMatchObject({ entry_type: 'loan', category_id: 12 });
  });


  it('「借款」按类别关键词归入借款类别 16，而不是贷款 12', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/api/transactions/import',
      payload: {
        version: 1,
        batchId: 'b_liability_borrow',
        sentAt: '2026-12-01T10:00:00+08:00',
        records: [
          {
            recordId: 'rec_borrow_1',
            userId: 'u_001',
            direction: 'income',
            amount: 500,
            merchant: '借款',
            occurredAt: '2026-12-01T09:00:00+08:00',
            chatAt: null,
            rawText: '借款 500',
            modality: 'text',
            sourceRef: null,
            confidence: 0.9,
            idempotencyKey: 'key_liability_borrow_1'
          }
        ]
      }
    });
    expect(res.statusCode).toBe(201);
    const row = db
      .prepare("SELECT entry_type, category_id FROM transactions WHERE idempotency_key = ?")
      .get('u_001::key_liability_borrow_1') as { entry_type: string; category_id: number };
    expect(row).toMatchObject({ entry_type: 'loan', category_id: 16 });
  });

  it('创建负债类别必须显式 direction，且 kind=liability 与方向绑定', async () => {
    const missing = await app.inject({
      method: 'POST',
      url: '/api/categories',
      payload: { name: '垫付', kind: 'liability', color: '#000000', icon: '🧾' }
    });
    expect(missing.statusCode).toBe(422);
    expect(missing.json()).toMatchObject({ error: { field: 'direction' } });

    const ok = await app.inject({
      method: 'POST',
      url: '/api/categories',
      payload: { name: '垫付', kind: 'liability', direction: 'expense', color: '#000000', icon: '🧾' }
    });
    expect(ok.statusCode).toBe(201);
    expect(ok.json()).toMatchObject({ kind: 'liability', direction: 'expense', liabilityType: null });

    const normalWithLiability = await app.inject({
      method: 'POST',
      url: '/api/categories',
      payload: { name: '坏数据', kind: 'liability', direction: 'expense', liabilityType: 'loan' }
    });
    expect(normalWithLiability.statusCode).toBe(422);
    expect(normalWithLiability.json()).toMatchObject({ error: { field: 'liabilityType' } });

    const presetDirection = await app.inject({
      method: 'PATCH',
      url: '/api/categories/12',
      payload: { direction: 'expense' }
    });
    expect(presetDirection.statusCode).toBe(403);
    expect(presetDirection.json()).toMatchObject({ error: { code: 'CATEGORY_PRESET_PROTECTED' } });
  });
});
