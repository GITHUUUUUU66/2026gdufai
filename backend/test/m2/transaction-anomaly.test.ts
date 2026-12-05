import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { buildApp } from '../../src/app.ts';
import type { AppConfig } from '../../src/config/index.ts';
import { openDatabase } from '../../src/db/client.ts';
import { seedCategories } from '../../src/db/seed/categories.ts';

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

let db: ReturnType<typeof openDatabase>;
let app: ReturnType<typeof buildApp>;

function insertBaselineTx(
  id: string,
  date: string,
  amountCents: number,
  categoryId: number,
  userId = USER,
  direction: 'expense' | 'income' = 'expense'
): void {
  db.prepare(
    `INSERT INTO transactions
       (id, user_id, direction, direction_source, amount_cents, merchant, note, occurred_at, occurred_date,
        time_source, chat_at, category_id, category_source, category_confidence, status, source_modality,
        source_ref, anomaly_flag, idempotency_key, created_at, updated_at, entry_type, matched_transaction_id)
     VALUES (?, ?, ?, 'explicit', ?, '测试商户', NULL, ?, ?, 'explicit', NULL, ?, 'rule', 0.9, 'confirmed',
             'text', NULL, 0, ?, '2026-08-01T00:00:00+08:00', '2026-08-01T00:00:00+08:00', 'normal', NULL)`
  ).run(id, userId, direction, amountCents, `${date}T12:00:00+08:00`, date, categoryId, `key_${id}`);
}

async function importTx(
  idempotencyKey: string,
  amount: number,
  occurredAt: string,
  merchant = '午餐',
  direction: 'expense' | 'income' = 'expense'
): Promise<string> {
  const res = await app.inject({
    method: 'POST',
    url: '/api/transactions/import',
    payload: {
      version: 1,
      batchId: `b_${idempotencyKey}`,
      sentAt: occurredAt,
      records: [
        {
          recordId: `r_${idempotencyKey}`,
          userId: USER,
          direction,
          amount: amount / 100,
          merchant,
          occurredAt,
          chatAt: null,
          rawText: `${merchant} ${amount} 元`,
          modality: 'text',
          sourceRef: null,
          confidence: 0.99,
          idempotencyKey
        }
      ]
    }
  });
  expect(res.statusCode).toBe(201);
  const body = res.json() as { results: Array<{ transactionId: string | null }> };
  const transactionId = body.results[0]?.transactionId ?? null;
  expect(transactionId).not.toBeNull();
  return transactionId as string;
}

async function listItem(id: string): Promise<{
  anomalyFlag: boolean;
  anomalyReason: Record<string, unknown> | null;
}> {
  const res = await app.inject({ method: 'GET', url: '/api/transactions?limit=100' });
  expect(res.statusCode).toBe(200);
  const body = res.json() as {
    items: Array<{ id: string; anomalyFlag: boolean; anomalyReason: Record<string, unknown> | null }>;
  };
  const item = body.items.find((row) => row.id === id);
  expect(item).toBeDefined();
  return item as { anomalyFlag: boolean; anomalyReason: Record<string, unknown> | null };
}

beforeEach(() => {
  db = openDatabase(':memory:');
  seedCategories(db);
  for (const id of [USER, OTHER_USER]) {
    db.prepare('INSERT INTO users (id, nickname, created_at) VALUES (?, ?, ?)').run(
      id,
      id,
      '2026-08-01T00:00:00+08:00'
    );
  }
  app = buildApp({ config, db });
});

afterEach(async () => {
  await app.close();
  db.close();
});

describe('单笔消费异常 anomalyFlag', () => {
  it('支出高于同类别历史单笔中位数时标记并返回原因', async () => {
    insertBaselineTx('dining_08', '2026-08-10', 10000, 1);
    insertBaselineTx('dining_09', '2026-09-10', 12000, 1);
    insertBaselineTx('dining_10', '2026-10-10', 14000, 1);

    const id = await importTx('k_high', 30000, '2026-11-10T12:00:00+08:00');
    const item = await listItem(id);

    expect(item.anomalyFlag).toBe(true);
    expect(item.anomalyReason).toMatchObject({
      code: 'amount_above_category_median',
      categoryId: 1,
      medianCents: 12000,
      deltaCents: 18000,
      deltaPercent: 150,
      baselineMonthCount: 3,
      baselineTransactionCount: 3
    });
  });

  it('差额未达阈值时不标记', async () => {
    insertBaselineTx('dining_08', '2026-08-10', 10000, 1);
    insertBaselineTx('dining_09', '2026-09-10', 12000, 1);
    insertBaselineTx('dining_10', '2026-10-10', 14000, 1);

    const id = await importTx('k_low', 12900, '2026-11-11T12:00:00+08:00');
    const item = await listItem(id);
    expect(item.anomalyFlag).toBe(false);
    expect(item.anomalyReason).toBeNull();
  });

  it('基线不足 3 笔时不标记', async () => {
    insertBaselineTx('shop_10_a', '2026-10-10', 10000, 3);
    insertBaselineTx('shop_10_b', '2026-10-20', 12000, 3);

    const id = await importTx('k_shop', 30000, '2026-11-12T12:00:00+08:00', '淘宝');
    const item = await listItem(id);
    expect(item.anomalyFlag).toBe(false);
  });

  it('其他用户的历史账单不参与基线', async () => {
    insertBaselineTx('dining_08', '2026-08-10', 10000, 1);
    insertBaselineTx('dining_09', '2026-09-10', 12000, 1);
    insertBaselineTx('dining_10', '2026-10-10', 14000, 1);
    insertBaselineTx('other_high', '2026-10-11', 999999, 1, OTHER_USER);

    const id = await importTx('k_iso', 30000, '2026-11-13T12:00:00+08:00');
    const item = await listItem(id);
    expect(item.anomalyFlag).toBe(true);
    expect(item.anomalyReason).toMatchObject({ medianCents: 12000 });
  });

  it('收入账单不标记', async () => {
    insertBaselineTx('salary_08', '2026-08-15', 100000, 9, USER, 'income');
    insertBaselineTx('salary_09', '2026-09-15', 100000, 9, USER, 'income');
    insertBaselineTx('salary_10', '2026-10-15', 100000, 9, USER, 'income');

    const id = await importTx('k_income', 50000, '2026-11-14T12:00:00+08:00', '工资', 'income');
    const item = await listItem(id);
    expect(item.anomalyFlag).toBe(false);
  });

  it('PATCH 金额后重算，作废后清除', async () => {
    insertBaselineTx('dining_08', '2026-08-10', 10000, 1);
    insertBaselineTx('dining_09', '2026-09-10', 12000, 1);
    insertBaselineTx('dining_10', '2026-10-10', 14000, 1);

    const id = await importTx('k_patch', 13000, '2026-11-15T12:00:00+08:00');
    expect((await listItem(id)).anomalyFlag).toBe(false);

    const raised = await app.inject({
      method: 'PATCH',
      url: `/api/transactions/${id}`,
      payload: { amountCents: 50000 }
    });
    expect(raised.statusCode).toBe(200);
    expect((await listItem(id)).anomalyFlag).toBe(true);

    const lowered = await app.inject({
      method: 'PATCH',
      url: `/api/transactions/${id}`,
      payload: { amountCents: 13000 }
    });
    expect(lowered.statusCode).toBe(200);
    expect((await listItem(id)).anomalyFlag).toBe(false);

    const voided = await app.inject({ method: 'POST', url: `/api/transactions/${id}/void` });
    expect(voided.statusCode).toBe(200);
    const voidedRow = db
      .prepare('SELECT anomaly_flag, anomaly_reason FROM transactions WHERE id = ?')
      .get(id) as { anomaly_flag: number; anomaly_reason: string | null };
    expect(voidedRow).toEqual({ anomaly_flag: 0, anomaly_reason: null });
  });
});
