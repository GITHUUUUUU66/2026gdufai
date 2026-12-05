import { afterAll, describe, expect, it } from 'vitest';
import { buildApp } from '../../src/app.ts';
import type { AppConfig } from '../../src/config/index.ts';
import { openDatabase } from '../../src/db/client.ts';
import { seedCategories } from '../../src/db/seed/categories.ts';
import { seedDemoUser } from '../../src/db/seed/users.ts';
import { collectBudgetRecalcMonths } from '../../src/modules/budget/service.ts';

const config: AppConfig = {
  port: 0,
  nodeEnv: 'test',
  databasePath: ':memory:',
  uploadDir: './uploads',
  authToken: null,
  demoUserId: 'u_001'
};

const db = openDatabase(':memory:');
seedCategories(db);
seedDemoUser(db, config.demoUserId);
const app = buildApp({ config, db });

afterAll(async () => {
  await app.close();
  db.close();
});

function insertTransaction(id: string, occurredDate: string): void {
  db.prepare(
    `INSERT INTO transactions
       (id, user_id, direction, direction_source, amount_cents, merchant, note,
        occurred_at, occurred_date, time_source, category_id, category_source,
        category_confidence, status, source_modality, anomaly_flag, idempotency_key,
        created_at, updated_at, entry_type, matched_transaction_id)
     VALUES (?, 'u_001', 'expense', 'category', 10000, '测试商户', NULL,
             ?, ?, 'explicit', 1, 'rule', 0.9, 'confirmed', 'text', 0, ?,
             '2026-11-10T12:00:00+08:00', '2026-11-10T12:00:00+08:00', 'normal', NULL)`
  ).run(id, `${occurredDate}T12:00:00+08:00`, occurredDate, `k-${id}`);
}

describe('跨月退款预算重算月份', () => {
  it('把原账单所属月份与本批账单月份一起纳入重算', () => {
    insertTransaction('tx_nov_original', '2026-11-10');

    const months = collectBudgetRecalcMonths(db, 'u_001', [
      {
        status: 'confirmed',
        occurredAt: '2026-12-03T12:00:00+08:00',
        matchedTransactionId: 'tx_nov_original'
      },
      {
        status: 'confirmed',
        occurredAt: '2026-12-05T12:00:00+08:00',
        matchedTransactionId: null
      },
      {
        status: 'pending_followup',
        occurredAt: '2026-12-06T12:00:00+08:00',
        matchedTransactionId: null
      }
    ]);

    expect(months.sort()).toEqual(['2026-11', '2026-12']);
  });

  it('原账单与本批账单同月时只重算一次', () => {
    insertTransaction('tx_dec_original', '2026-12-01');

    const months = collectBudgetRecalcMonths(db, 'u_001', [
      {
        status: 'confirmed',
        occurredAt: '2026-12-03T12:00:00+08:00',
        matchedTransactionId: 'tx_dec_original'
      }
    ]);

    expect(months).toEqual(['2026-12']);
  });
});
