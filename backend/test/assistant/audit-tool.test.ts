import { describe, expect, it } from 'vitest';
import { DEFAULT_AUDIT_CONFIG } from '../../src/config/audit.ts';
import { openDatabase } from '../../src/db/client.ts';
import { seedCategories } from '../../src/db/seed/categories.ts';
import {
  ASSISTANT_TOOLS,
  executeAssistantTool,
  type AssistantToolContext
} from '../../src/modules/assistant/index.ts';

const USER = 'u_001';

const db = openDatabase(':memory:');
seedCategories(db);
for (const id of [USER, 'u_other']) {
  db.prepare('INSERT INTO users (id, nickname, created_at) VALUES (?, ?, ?)').run(
    id,
    id,
    '2026-08-01T00:00:00+08:00'
  );
}

function insertTx(
  id: string,
  date: string,
  amountCents: number,
  categoryId: number,
  direction: 'expense' | 'income' = 'expense',
  userId = USER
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

for (const [month, dining] of [
  ['2026-08', 10000],
  ['2026-09', 12000],
  ['2026-10', 14000]
] as const) {
  insertTx(`dining_${month}`, `${month}-10`, dining, 1);
  insertTx(`salary_${month}`, `${month}-15`, 100000, 9, 'income');
}
insertTx('dining_audit', '2026-11-10', 30000, 1);
insertTx('salary_audit', '2026-11-15', 50000, 9, 'income');
insertTx('other_user_dining', '2026-11-10', 999900, 1, 'expense', 'u_other');

const ctx: AssistantToolContext = {
  db,
  userId: USER,
  sentAt: '2026-12-03T22:15:00+08:00',
  captureExtractor: {
    async extractFromText() {
      return { ok: false, failure: { code: 'EMPTY_INPUT', message: 'stub' } };
    },
    async extractFollowupPatch() {
      return { ok: true, promptVersion: 'stub', patch: {} };
    },
    async extractFromVoice() {
      return { ok: false, failure: { code: 'EMPTY_INPUT', message: 'stub' } };
    },
    async extractFromImage() {
      return { ok: false, failure: { code: 'EMPTY_INPUT', message: 'stub' } };
    }
  },
  collectedDrafts: [],
  auditConfig: DEFAULT_AUDIT_CONFIG
};

describe('audit_last_month 工具', () => {
  it('注册在受控工具清单中', () => {
    expect(ASSISTANT_TOOLS.map((tool) => tool.name)).toContain('audit_last_month');
  });

  it('缺省查询上一个完整自然月并返回元/分双写结果', async () => {
    const result = JSON.parse(await executeAssistantTool('audit_last_month', '{}', ctx));

    expect(result.month).toBe('2026-11');
    expect(result.status).toBe('ok');
    expect(result.baselineMonths).toEqual(['2026-08', '2026-09', '2026-10']);
    expect(result.thresholds).toEqual(DEFAULT_AUDIT_CONFIG);

    const dining = result.expenseAboveMedian.find(
      (item: { categoryId: number }) => item.categoryId === 1
    );
    expect(dining).toMatchObject({
      observedCents: 30000,
      observedYuan: '300.00',
      medianCents: 12000,
      deltaCents: 18000,
      deltaYuan: '180.00'
    });

    const salary = result.incomeBelowMedian.find(
      (item: { categoryId: number }) => item.categoryId === 9
    );
    expect(salary).toMatchObject({
      observedCents: 50000,
      medianCents: 100000,
      deltaCents: -50000,
      deltaYuan: '-500.00'
    });
  });

  it('按当前用户隔离，不包含其他用户账单', async () => {
    const result = JSON.parse(await executeAssistantTool('audit_last_month', '{"month":"2026-11"}', ctx));
    const allAmounts = [
      ...result.expenseAboveMedian,
      ...result.incomeBelowMedian,
      ...result.newIncomeCategories
    ].map((item: { observedCents: number }) => item.observedCents);

    expect(allAmounts).not.toContain(999900);
  });

  it('拒绝未结束月份并返回工具错误', async () => {
    const result = JSON.parse(await executeAssistantTool('audit_last_month', '{"month":"2026-12"}', ctx));
    expect(result.ok).toBe(false);
    expect(String(result.error)).toContain('当前月份');
  });
});
