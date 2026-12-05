import { afterAll, describe, expect, it } from 'vitest';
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

const db = openDatabase(':memory:');
seedCategories(db);
const app = buildApp({ config, db });

db.prepare('INSERT OR IGNORE INTO users (id, nickname, created_at) VALUES (?, ?, ?)').run(
  USER,
  USER,
  '2026-11-01T00:00:00+08:00'
);
db.prepare('INSERT OR IGNORE INTO users (id, nickname, created_at) VALUES (?, ?, ?)').run(
  OTHER_USER,
  OTHER_USER,
  '2026-11-01T00:00:00+08:00'
);

interface SeedTx {
  id: string;
  userId?: string;
  date: string;
  direction?: 'expense' | 'income';
  amountCents: number;
  categoryId: number;
  merchant: string;
  note: string | null;
  entryType?: 'normal' | 'refund' | 'repayment';
  status?: 'confirmed' | 'void';
}

function insertTx(tx: SeedTx): void {
  db.prepare(
    `INSERT INTO transactions
       (id, user_id, direction, direction_source, amount_cents, merchant, note, occurred_at, occurred_date,
        time_source, chat_at, category_id, category_source, category_confidence, status, source_modality,
        source_ref, anomaly_flag, idempotency_key, created_at, updated_at, entry_type, matched_transaction_id)
     VALUES (?, ?, ?, 'explicit', ?, ?, ?, ?, ?, 'explicit', NULL, ?, 'rule', 0.9, ?,
             'text', NULL, 0, ?, ?, ?, ?, NULL)`
  ).run(
    tx.id,
    tx.userId ?? USER,
    tx.direction ?? 'expense',
    tx.amountCents,
    tx.merchant,
    tx.note,
    `${tx.date}T12:00:00+08:00`,
    tx.date,
    tx.categoryId,
    tx.status ?? 'confirmed',
    `key_${tx.id}`,
    '2026-11-01T00:00:00+08:00',
    '2026-11-01T00:00:00+08:00',
    tx.entryType ?? 'normal'
  );
}

// 4 笔核心验收样例（#96 M3 约定）：A 珍珠奶茶 18、B 午饭 25、C 奶茶销售收入 60、D 奶茶店/买奶茶 15
insertTx({ id: 'tx_a', date: '2026-11-28', amountCents: 1800, categoryId: 1, merchant: '珍珠奶茶', note: '珍珠奶茶少冰' });
insertTx({ id: 'tx_b', date: '2026-11-27', amountCents: 2500, categoryId: 1, merchant: '食堂午饭', note: '盖浇饭套餐' });
insertTx({ id: 'tx_c', date: '2026-11-26', direction: 'income', amountCents: 6000, categoryId: 10, merchant: '奶茶销售', note: '闲置转让奶茶券收入' });
insertTx({ id: 'tx_d', date: '2026-11-25', amountCents: 1500, categoryId: 1, merchant: '奶茶店', note: '买奶茶两杯' });

// 中性退款记录、作废记录与跨用户隔离样本
insertTx({ id: 'tx_refund_tea', date: '2026-11-24', direction: 'income', amountCents: 1200, categoryId: 11, merchant: '清河茶饮店', note: '招牌水果茶退款', entryType: 'refund' });
insertTx({ id: 'tx_void_tea', date: '2026-11-23', amountCents: 9900, categoryId: 1, merchant: '作废奶茶店', note: '作废奶茶', status: 'void' });
insertTx({ id: 'tx_other_user', userId: OTHER_USER, date: '2026-11-22', amountCents: 8800, categoryId: 1, merchant: '别人的奶茶店', note: '别人奶茶' });

// 特殊字符、ASCII 大小写、空白与超长 200+ code point 样本
insertTx({ id: 'tx_special_pct', date: '2026-11-21', amountCents: 1000, categoryId: 3, merchant: '折扣100%店', note: '立减 \\% 优惠' });
insertTx({ id: 'tx_special_slash', date: '2026-11-20', amountCents: 1100, categoryId: 3, merchant: '路径\\专营店', note: 'a_b_test\\tail' });
insertTx({ id: 'tx_case', date: '2026-11-19', amountCents: 3200, categoryId: 1, merchant: 'Luckin Coffee', note: '冰美式' });
insertTx({ id: 'tx_blank_note', date: '2026-11-18', amountCents: 500, categoryId: 8, merchant: '纯空白备注店', note: '   \n\t  ' });
insertTx({ id: 'tx_null_note', date: '2026-11-17', amountCents: 600, categoryId: 8, merchant: '无备注历史店', note: null });

const exact200WithSpaces = `  ${'😀'.repeat(100)}${'字'.repeat(100)}  `;
const longNoteTailMatch = `${'测'.repeat(205)}第200字后关键词`;
insertTx({ id: 'tx_trim_200', date: '2026-11-16', amountCents: 700, categoryId: 8, merchant: '200字边界店', note: exact200WithSpaces });
insertTx({ id: 'tx_long_tail', date: '2026-11-15', amountCents: 4500, categoryId: 3, merchant: '长备注商户', note: longNoteTailMatch });

afterAll(async () => {
  await app.close();
  db.close();
});

async function queryTx(qs: string) {
  const res = await app.inject({ method: 'GET', url: qs ? `/api/transactions?${qs}` : '/api/transactions' });
  return { status: res.statusCode, body: res.json() };
}

describe('GET /api/transactions v1.14 categoryIds 多选筛选', () => {
  it('按多个类别过滤并与 keyword 取交集，summary 按筛选集计算', async () => {
    const multi = await queryTx('from=2026-11-01&to=2026-11-30&direction=expense&entryType=all&categoryIds=1,3');
    expect(multi.status).toBe(200);
    expect(multi.body.filter).toMatchObject({ categoryId: null, categoryIds: [1, 3] });
    expect(multi.body.items.map((x: { id: string }) => x.id)).toEqual([
      'tx_a', 'tx_b', 'tx_d', 'tx_special_pct', 'tx_special_slash', 'tx_case', 'tx_long_tail'
    ]);
    expect(multi.body.summary).toEqual({ count: 7, expenseCents: 15600, incomeCents: 0 });
    expect(multi.body.meta.isEmpty).toBe(false);

    const withKeyword = await queryTx(`categoryIds=1,3&keyword=${encodeURIComponent('奶茶')}`);
    expect(withKeyword.body.items.map((x: { id: string }) => x.id)).toEqual(['tx_a', 'tx_d']);
    expect(withKeyword.body.summary).toEqual({ count: 2, expenseCents: 3300, incomeCents: 0 });
  });

  it('重复 id 去重；与 categoryId 互斥；非法项返回 422 且 field 为 categoryIds', async () => {
    const deduped = await queryTx('categoryIds=1,1,3');
    expect(deduped.status).toBe(200);
    expect(deduped.body.filter.categoryIds).toEqual([1, 3]);

    const empty = await queryTx('categoryIds=');
    expect(empty.status).toBe(200);
    expect(empty.body.filter.categoryIds).toBeNull();

    const conflict = await queryTx('categoryId=1&categoryIds=2,3');
    expect(conflict.status).toBe(422);
    expect(conflict.body).toMatchObject({ error: { code: 'INVALID_QUERY_PARAM', field: 'categoryIds' } });

    const invalid = await queryTx('categoryIds=1,abc');
    expect(invalid.status).toBe(422);
    expect(invalid.body).toMatchObject({ error: { code: 'INVALID_QUERY_PARAM', field: 'categoryIds' } });
  });

  it('去重后最多 50 个 id：50 个通过，51 个返回 422 且 field 为 categoryIds', async () => {
    const ids50 = Array.from({ length: 50 }, (_, index) => index + 1);
    const ok50 = await queryTx(`categoryIds=${ids50.join(',')}`);
    expect(ok50.status).toBe(200);
    expect(ok50.body.filter.categoryIds).toEqual(ids50);

    const dedupeThenCap = await queryTx(`categoryIds=${[...ids50, 50].join(',')}`);
    expect(dedupeThenCap.status).toBe(200);
    expect(dedupeThenCap.body.filter.categoryIds).toEqual(ids50);

    const ids51 = Array.from({ length: 51 }, (_, index) => index + 1);
    const err51 = await queryTx(`categoryIds=${ids51.join(',')}`);
    expect(err51.status).toBe(422);
    expect(err51.body).toMatchObject({ error: { code: 'INVALID_QUERY_PARAM', field: 'categoryIds' } });
    expect(err51.body.error.message).toContain('50');
  });
});

describe('GET /api/transactions #96 v1.10 keyword 与 rawText', () => {
  it('覆盖 4 笔核心样例：按商户/完整备注过滤，不重复计数且排除收入/作废/跨用户', async () => {
    const res = await queryTx('from=2026-11-01&to=2026-11-30&direction=expense&entryType=all&keyword=%E5%A5%B6%E8%8C%B6');
    expect(res.status).toBe(200);
    expect(res.body.filter.keyword).toBe('奶茶');
    expect(res.body.items.map((x: { id: string }) => x.id)).toEqual(['tx_a', 'tx_d']);
    expect(res.body.summary).toEqual({ count: 2, expenseCents: 3300, incomeCents: 0 });
    expect(res.body.meta.isEmpty).toBe(false);
  });

  it('仅匹配 merchant 与 note，不匹配 category.name（如搜“餐饮”不返回无“餐饮”字样的餐饮账单）', async () => {
    const res = await queryTx('keyword=%E9%A4%90%E9%A5%AE');
    expect(res.status).toBe(200);
    expect(res.body.items).toEqual([]);
    expect(res.body.summary).toEqual({ count: 0, expenseCents: 0, incomeCents: 0 });
    expect(res.body.meta.isEmpty).toBe(true);
  });

  it('命中位置在第 200 code point 之后时仍返回并计入 summary，且 rawText 截断为前 200 字', async () => {
    const res = await queryTx(`keyword=${encodeURIComponent('第200字后关键词')}`);
    expect(res.status).toBe(200);
    expect(res.body.items).toHaveLength(1);
    const item = res.body.items[0];
    expect(item.id).toBe('tx_long_tail');
    expect(item.rawTextTruncated).toBe(true);
    expect([...item.rawText]).toHaveLength(200);
    expect(item.rawText).toBe('测'.repeat(200));
    expect(res.body.summary).toEqual({ count: 1, expenseCents: 4500, incomeCents: 0 });
  });

  it('rawText 统一先 trim 再截断；空串/纯空白/NULL 返回 null 且 rawTextTruncated=false；PATCH 不改 rawText', async () => {
    const trim200 = await queryTx(`keyword=${encodeURIComponent('200字边界店')}`);
    expect(trim200.body.items[0]).toMatchObject({
      id: 'tx_trim_200',
      rawText: `${'😀'.repeat(100)}${'字'.repeat(100)}`,
      rawTextTruncated: false
    });

    const blank = await queryTx(`keyword=${encodeURIComponent('纯空白备注店')}`);
    expect(blank.body.items[0]).toMatchObject({ rawText: null, rawTextTruncated: false });

    const nulled = await queryTx(`keyword=${encodeURIComponent('无备注历史店')}`);
    expect(nulled.body.items[0]).toMatchObject({ rawText: null, rawTextTruncated: false });

    const patched = await app.inject({
      method: 'PATCH',
      url: '/api/transactions/tx_trim_200',
      payload: { merchant: '200字边界店改名' }
    });
    expect(patched.statusCode).toBe(200);
    const afterPatch = await queryTx(`keyword=${encodeURIComponent('200字边界店改名')}`);
    expect(afterPatch.body.items[0].rawText).toBe(`${'😀'.repeat(100)}${'字'.repeat(100)}`);
  });

  it('LIKE 转义顺序正确（先 \\ 后 % 与 _），并保持 ASCII 大小写不敏感', async () => {
    expect((await queryTx(`keyword=${encodeURIComponent('\\%')}`)).body.items.map((x: { id: string }) => x.id))
      .toEqual(['tx_special_pct']);
    expect((await queryTx(`keyword=${encodeURIComponent('\\')}`)).body.items.map((x: { id: string }) => x.id))
      .toEqual(['tx_special_pct', 'tx_special_slash']);
    expect((await queryTx(`keyword=${encodeURIComponent('100%')}`)).body.items.map((x: { id: string }) => x.id))
      .toEqual(['tx_special_pct']);
    expect((await queryTx(`keyword=${encodeURIComponent('a_b')}`)).body.items.map((x: { id: string }) => x.id))
      .toEqual(['tx_special_slash']);
    expect((await queryTx('keyword=luckin')).body.items.map((x: { id: string }) => x.id))
      .toEqual(['tx_case']);
  });

  it('keyword 校验：trim 后为空视未传，50 code point 通过、51 返回 422，重复参数取首值，SQL 注入串不泄漏', async () => {
    const empty = await queryTx('keyword=%20%20%09');
    expect(empty.status).toBe(200);
    expect(empty.body.filter.keyword).toBeNull();

    const padded = await queryTx(`keyword=${encodeURIComponent('  奶茶  ')}`);
    expect(padded.status).toBe(200);
    expect(padded.body.filter.keyword).toBe('奶茶');

    const ok50 = await queryTx(`keyword=${encodeURIComponent('😀'.repeat(50))}`);
    expect(ok50.status).toBe(200);

    const err51 = await queryTx(`keyword=${encodeURIComponent('😀'.repeat(51))}`);
    expect(err51.status).toBe(422);
    expect(err51.body.error).toMatchObject({ code: 'INVALID_QUERY_PARAM', field: 'keyword' });

    const dup = await queryTx(`keyword=${encodeURIComponent('奶茶')}&keyword=${encodeURIComponent('咖啡')}`);
    expect(dup.status).toBe(200);
    expect(dup.body.filter.keyword).toBe('奶茶');

    const sqli = await queryTx(`keyword=${encodeURIComponent("' OR 1=1 --")}`);
    expect(sqli.status).toBe(200);
    expect(sqli.body.items).toEqual([]);
    expect(sqli.body.meta.isEmpty).toBe(true);
  });

  it('带 keyword 跨页 summary 与游标翻页、AND 组合、仅命中中性记录与 entryType=refund 语义正确', async () => {
    const p1 = await queryTx(`from=2026-11-01&to=2026-11-30&direction=expense&entryType=all&keyword=${encodeURIComponent('奶茶')}&limit=1`);
    expect(p1.body.summary).toEqual({ count: 2, expenseCents: 3300, incomeCents: 0 });
    expect(p1.body.items.map((x: { id: string }) => x.id)).toEqual(['tx_a']);
    expect(p1.body.page.hasMore).toBe(true);

    const p2 = await queryTx(
      `from=2026-11-01&to=2026-11-30&direction=expense&entryType=all&keyword=${encodeURIComponent('奶茶')}&limit=1&cursor=${encodeURIComponent(p1.body.page.nextCursor)}`
    );
    expect(p2.body.items.map((x: { id: string }) => x.id)).toEqual(['tx_d']);
    expect(p2.body.page.hasMore).toBe(false);

    // AND 组合：categoryId=3 不应因 OR 优先级漏出 categoryId=1 的奶茶
    const andFilter = await queryTx(`categoryId=3&keyword=${encodeURIComponent('奶茶')}`);
    expect(andFilter.body.items).toEqual([]);
    expect(andFilter.body.meta.isEmpty).toBe(true);

    // entryType=all 仅命中中性记录：items 非空、isEmpty=false、summary=0
    const neutralOnly = await queryTx(`entryType=all&keyword=${encodeURIComponent('招牌水果茶退款')}`);
    expect(neutralOnly.body.items.map((x: { id: string }) => x.id)).toEqual(['tx_refund_tea']);
    expect(neutralOnly.body.meta.isEmpty).toBe(false);
    expect(neutralOnly.body.summary).toEqual({ count: 0, expenseCents: 0, incomeCents: 0 });

    // entryType=refund 时 summary 仍为 0
    const refundOnly = await queryTx(`entryType=refund&keyword=${encodeURIComponent('招牌水果茶退款')}`);
    expect(refundOnly.body.items.map((x: { id: string }) => x.id)).toEqual(['tx_refund_tea']);
    expect(refundOnly.body.summary).toEqual({ count: 0, expenseCents: 0, incomeCents: 0 });
  });

  it('开启 APP_AUTH_TOKEN 时未认证请求返回 401', async () => {
    const authedApp = buildApp({ config: { ...config, authToken: 'secret-token' }, db });
    try {
      const unauth = await authedApp.inject({ method: 'GET', url: '/api/transactions?keyword=奶茶' });
      expect(unauth.statusCode).toBe(401);
      const ok = await authedApp.inject({
        method: 'GET',
        url: '/api/transactions?keyword=%E5%A5%B6%E8%8C%B6',
        headers: { authorization: 'Bearer secret-token' }
      });
      expect(ok.statusCode).toBe(200);
    } finally {
      await authedApp.close();
    }
  });
});
