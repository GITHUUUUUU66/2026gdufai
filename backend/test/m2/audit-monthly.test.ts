import { afterAll, describe, expect, it } from 'vitest';
import { buildApp } from '../../src/app.ts';
import type { AppConfig } from '../../src/config/index.ts';
import { DEFAULT_AUDIT_CONFIG, loadAuditConfig, type AuditConfig } from '../../src/config/audit.ts';
import { openDatabase } from '../../src/db/client.ts';
import { seedCategories } from '../../src/db/seed/categories.ts';
import {
  buildMonthlyAudit,
  countMonthTransactions,
  defaultAuditMonth,
  listCategoryMonthTotals,
  listMonthsWithData,
  medianCents
} from '../../src/modules/audit/index.ts';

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
for (const id of [USER, OTHER_USER]) {
  db.prepare('INSERT OR IGNORE INTO users (id, nickname, created_at) VALUES (?, ?, ?)').run(
    id,
    id,
    '2026-08-01T00:00:00+08:00'
  );
}

const app = buildApp({ config, db });

interface SeedTx {
  id: string;
  userId?: string;
  date: string;
  direction?: 'expense' | 'income';
  amountCents: number;
  categoryId: number;
  entryType?: 'normal' | 'refund' | 'repayment';
  status?: 'confirmed' | 'void';
}

function insertTxInto(target: typeof db, tx: SeedTx): void {
  target
    .prepare(
      `INSERT INTO transactions
         (id, user_id, direction, direction_source, amount_cents, merchant, note, occurred_at, occurred_date,
          time_source, chat_at, category_id, category_source, category_confidence, status, source_modality,
          source_ref, anomaly_flag, idempotency_key, created_at, updated_at, entry_type, matched_transaction_id)
       VALUES (?, ?, ?, 'explicit', ?, '测试商户', NULL, ?, ?, 'explicit', NULL, ?, 'rule', 0.9, ?,
               'text', NULL, 0, ?, '2026-08-01T00:00:00+08:00', '2026-08-01T00:00:00+08:00', ?, NULL)`
    )
    .run(
      tx.id,
      tx.userId ?? USER,
      tx.direction ?? 'expense',
      tx.amountCents,
      `${tx.date}T12:00:00+08:00`,
      tx.date,
      tx.categoryId,
      tx.status ?? 'confirmed',
      `key_${tx.id}`,
      tx.entryType ?? 'normal'
    );
}

function insertTx(tx: SeedTx): void {
  insertTxInto(db, tx);
}

// 基线 3 个月（2026-08/09/10）：餐饮 100/120/140 元，交通每月 50 元，医疗每月 80 元；工资每月 1000 元，转账每月 200 元。
for (const [month, dining] of [
  ['2026-08', 10000],
  ['2026-09', 12000],
  ['2026-10', 14000]
] as const) {
  insertTx({ id: `dining_${month}`, date: `${month}-10`, amountCents: dining, categoryId: 1 });
  insertTx({ id: `transport_${month}`, date: `${month}-11`, amountCents: 5000, categoryId: 2 });
  insertTx({ id: `medical_${month}`, date: `${month}-12`, amountCents: 8000, categoryId: 6 });
  insertTx({ id: `salary_${month}`, date: `${month}-15`, direction: 'income', amountCents: 100000, categoryId: 9 });
  insertTx({ id: `transfer_${month}`, date: `${month}-16`, direction: 'income', amountCents: 20000, categoryId: 10 });
}

// 审计月 2026-11：餐饮 200 元（高于中位数 120 元）、交通 60 元（涨幅不足）、娱乐 60 元（新增）、教育 40 元（未达新增阈值）
insertTx({ id: 'dining_audit', date: '2026-11-03', amountCents: 20000, categoryId: 1 });
insertTx({ id: 'transport_audit', date: '2026-11-04', amountCents: 6000, categoryId: 2 });
insertTx({ id: 'entertainment_audit', date: '2026-11-05', amountCents: 6000, categoryId: 5 });
insertTx({ id: 'education_audit', date: '2026-11-06', amountCents: 4000, categoryId: 7 });

// 收入：工资 600 元（缺口 400 元）、转账 190 元（缺口 10 元，不足阈值）、其他收入 120 元（新增收入类别）
insertTx({ id: 'salary_audit', date: '2026-11-08', direction: 'income', amountCents: 60000, categoryId: 9 });
insertTx({ id: 'transfer_audit', date: '2026-11-09', direction: 'income', amountCents: 19000, categoryId: 10 });
insertTx({ id: 'other_income_audit', date: '2026-11-10', direction: 'income', amountCents: 12000, categoryId: 11 });

// 干扰项：作废、退款中性记录、其他用户，均不得进入统计
insertTx({ id: 'void_audit', date: '2026-11-11', amountCents: 99900, categoryId: 1, status: 'void' });
insertTx({
  id: 'refund_audit',
  date: '2026-11-12',
  direction: 'income',
  amountCents: 50000,
  categoryId: 11,
  entryType: 'refund'
});
insertTx({ id: 'other_user_audit', userId: OTHER_USER, date: '2026-11-13', amountCents: 99999, categoryId: 1 });

function audit(query = 'month=2026-11') {
  return app.inject({ method: 'GET', url: `/api/audit/monthly?${query}` });
}

afterAll(async () => {
  await app.close();
  db.close();
});

describe('GET /api/audit/monthly（#108 v1.13 / §2.15）', () => {
  it('返回 3 个月基线、支出高于中位数与收入低于中位数的类别', async () => {
    const res = await audit();
    expect(res.statusCode).toBe(200);
    const body = res.json();
    expect(body.status).toBe('ok');
    expect(body.month).toBe('2026-11');
    expect(body.baselineMonths).toEqual(['2026-08', '2026-09', '2026-10']);
    expect(body.availableBaselineMonths).toBe(3);
    expect(body.thresholds).toEqual(DEFAULT_AUDIT_CONFIG);
    expect(body.meta.unit).toBe('cent');
    expect(body.meta.timezone).toBe('Asia/Shanghai');

    expect(body.expenseAboveMedian.map((row: { categoryId: number }) => row.categoryId)).toEqual([1, 5]);
    const dining = body.expenseAboveMedian[0];
    expect(dining).toMatchObject({
      categoryName: '餐饮',
      direction: 'expense',
      observedCents: 20000,
      medianCents: 12000,
      deltaCents: 8000,
      deltaPercent: 66.7,
      isNew: false
    });
    const entertainment = body.expenseAboveMedian[1];
    expect(entertainment).toMatchObject({
      categoryName: '娱乐',
      categoryId: 5,
      observedCents: 6000,
      medianCents: 0,
      deltaCents: 6000,
      deltaPercent: null,
      isNew: true
    });

    expect(body.incomeBelowMedian).toHaveLength(1);
    expect(body.incomeBelowMedian[0]).toMatchObject({
      categoryName: '工资',
      observedCents: 60000,
      medianCents: 100000,
      deltaCents: -40000,
      deltaPercent: -40,
      isNew: false
    });
    expect(body.newIncomeCategories).toHaveLength(1);
    expect(body.newIncomeCategories[0]).toMatchObject({
      categoryName: '其他收入',
      observedCents: 12000,
      deltaPercent: null,
      isNew: true
    });

    expect(body.summary.expense).toEqual({
      observedCents: 36000,
      medianCents: 25000,
      deltaCents: 11000,
      deltaPercent: 44
    });
    expect(body.summary.income).toEqual({
      observedCents: 91000,
      medianCents: 120000,
      deltaCents: -29000,
      deltaPercent: -24.2
    });
  });

  it('按认证用户隔离数据', async () => {
    const otherApp = buildApp({ config: { ...config, demoUserId: OTHER_USER }, db });
    try {
      const res = await otherApp.inject({ method: 'GET', url: '/api/audit/monthly?month=2026-11' });
      expect(res.statusCode).toBe(200);
      const body = res.json();
      // OTHER_USER 只有 2026-11 一笔 999 元支出，没有基线 → 历史不足且金额只能看到自己的。
      expect(body.status).toBe('insufficient_history');
      expect(body.summary.expense.observedCents).toBe(99999);
    } finally {
      await otherApp.close();
    }
  });

  it('历史不足时返回 insufficient_history 与空中位数', async () => {
    const body = (await audit('month=2026-09')).json();
    expect(body.status).toBe('insufficient_history');
    expect(body.baselineMonths).toEqual(['2026-08']);
    expect(body.availableBaselineMonths).toBe(1);
    expect(body.summary.expense).toEqual({
      observedCents: 25000,
      medianCents: null,
      deltaCents: null,
      deltaPercent: null
    });
    expect(body.summary.income.observedCents).toBe(120000);
    expect(body.expenseAboveMedian).toEqual([]);
  });

  it('审计月无账单时返回 empty_month', async () => {
    const body = (await audit('month=2026-07')).json();
    expect(body.status).toBe('empty_month');
    expect(body.baselineMonths).toEqual([]);
    expect(body.summary.expense).toEqual({
      observedCents: 0,
      medianCents: null,
      deltaCents: null,
      deltaPercent: null
    });
  });

  it('month 非法、早于 1970 或未结束都返回 422 field=month', async () => {
    for (const month of ['2026-13', '2026-1', 'abcdef', '1969-12', '2999-01']) {
      const res = await audit(`month=${month}`);
      expect(res.statusCode).toBe(422);
      expect(res.json().error).toMatchObject({ code: 'INVALID_QUERY_PARAM', field: 'month' });
    }
  });

  it('month 重复、空串或未提供值都返回 422 field=month', async () => {
    for (const query of ['month=', 'month=2026-11&month=2026-10']) {
      const res = await app.inject({ method: 'GET', url: `/api/audit/monthly?${query}` });
      expect(res.statusCode).toBe(422);
      expect(res.json().error).toMatchObject({ code: 'INVALID_QUERY_PARAM', field: 'month' });
    }
  });

  it('省略 month 时默认审计上一个完整自然月', async () => {
    const body = (await audit('')).json();
    expect(body.month).toBe(defaultAuditMonth());
  });

  it('阈值可通过配置覆盖并在响应中回显', async () => {
    const custom: AuditConfig = {
      ...DEFAULT_AUDIT_CONFIG,
      expenseMinDeltaCents: 100000,
      newCategoryMinCents: 100000
    };
    const customApp = buildApp({ config: { ...config, audit: custom }, db });
    try {
      const res = await customApp.inject({ method: 'GET', url: '/api/audit/monthly?month=2026-11' });
      expect(res.statusCode).toBe(200);
      const body = res.json();
      expect(body.thresholds).toEqual(custom);
      expect(body.expenseAboveMedian).toEqual([]);
      expect(body.newIncomeCategories).toEqual([]);
      expect(body.incomeBelowMedian).toHaveLength(1);
    } finally {
      await customApp.close();
    }
  });

  it('收入归零时直接按 -100% 入列，不受金额门限限制', () => {
    const zeroDb = openDatabase(':memory:');
    seedCategories(zeroDb);
    zeroDb
      .prepare('INSERT OR IGNORE INTO users (id, nickname, created_at) VALUES (?, ?, ?)')
      .run(USER, USER, '2026-08-01T00:00:00+08:00');
    try {
      // 基线月转账收入 50 元（低于默认 incomeMinDeltaCents=100 元），审计月无该类别收入。
      for (const month of ['2026-08', '2026-09', '2026-10']) {
        insertTxInto(zeroDb, {
          id: `small_transfer_${month}`,
          date: `${month}-10`,
          direction: 'income',
          amountCents: 5000,
          categoryId: 10
        });
        insertTxInto(zeroDb, { id: `small_expense_${month}`, date: `${month}-11`, amountCents: 1000, categoryId: 1 });
      }
      insertTxInto(zeroDb, { id: 'small_expense_audit', date: '2026-11-10', amountCents: 1000, categoryId: 1 });

      const result = buildMonthlyAudit(
        zeroDb,
        USER,
        '2026-11',
        DEFAULT_AUDIT_CONFIG,
        new Date('2026-12-15T00:00:00+08:00')
      );
      expect(result.status).toBe('ok');
      expect(result.incomeBelowMedian).toEqual([
        expect.objectContaining({
          categoryId: 10,
          observedCents: 0,
          medianCents: 5000,
          deltaCents: -5000,
          deltaPercent: -100,
          isNew: false
        })
      ]);
    } finally {
      zeroDb.close();
    }
  });

  it('未登录且开启鉴权时返回 401', async () => {
    const guarded = buildApp({ config: { ...config, authRequired: true, authToken: 'secret' }, db });
    try {
      const res = await guarded.inject({ method: 'GET', url: '/api/audit/monthly?month=2026-11' });
      expect(res.statusCode).toBe(401);
      expect(res.json().error.code).toBe('UNAUTHORIZED');
    } finally {
      await guarded.close();
    }
  });
});

describe('审计算法单元行为', () => {
  it('AUDIT_* 非纯数字、越界与冲突都在启动期报错', () => {
    for (const raw of ['3abc', '3.5', '0x10', '0', '25']) {
      expect(() => loadAuditConfig({ AUDIT_BASELINE_MONTHS: raw })).toThrow('AUDIT_BASELINE_MONTHS');
    }
    expect(() => loadAuditConfig({ AUDIT_MIN_BASELINE_MONTHS: '9' })).toThrow('AUDIT_MIN_BASELINE_MONTHS');
  });

  it('AUDIT_* 空白取默认、合法值允许首尾空格', () => {
    const cfg = loadAuditConfig({ AUDIT_BASELINE_MONTHS: ' 4 ', AUDIT_MIN_BASELINE_MONTHS: '2' });
    expect(cfg.baselineMonths).toBe(4);
    expect(cfg.minBaselineMonths).toBe(2);
    expect(cfg.expenseMinDeltaCents).toBe(DEFAULT_AUDIT_CONFIG.expenseMinDeltaCents);
  });

  it('基线月数为 1 时冷启动门限默认收敛到 1', () => {
    const cfg = loadAuditConfig({ AUDIT_BASELINE_MONTHS: '1' });
    expect(cfg.baselineMonths).toBe(1);
    expect(cfg.minBaselineMonths).toBe(1);
  });

  it('偶数个基线月的中位数按整数分四舍五入', () => {
    expect(medianCents([1000, 1001])).toBe(1001);
    expect(medianCents([1000, 1002])).toBe(1001);
    expect(medianCents([900, 1000, 1100])).toBe(1000);
  });

  it('空月与历史不足的判定优先于类别计算', () => {
    const empty = buildMonthlyAudit(db, USER, '2026-07', DEFAULT_AUDIT_CONFIG, new Date('2026-12-15T00:00:00+08:00'));
    expect(empty.status).toBe('empty_month');
    const insufficient = buildMonthlyAudit(
      db,
      USER,
      '2026-09',
      DEFAULT_AUDIT_CONFIG,
      new Date('2026-12-15T00:00:00+08:00')
    );
    expect(insufficient.status).toBe('insufficient_history');
  });

  it('默认审计月为上海时区的上一个完整自然月', () => {
    expect(defaultAuditMonth(new Date('2026-01-05T10:00:00+08:00'))).toBe('2025-12');
    expect(defaultAuditMonth(new Date('2026-12-31T23:59:00+08:00'))).toBe('2026-11');
  });
});

describe('审计查询月份边界（P3 索引优化后语义不变）', () => {
  it('用左闭右开日期区间替代 substr，跨月与不连续基线月均正确', () => {
    const edgeDb = openDatabase(':memory:');
    seedCategories(edgeDb);
    for (const id of [USER, OTHER_USER]) {
      edgeDb
        .prepare('INSERT OR IGNORE INTO users (id, nickname, created_at) VALUES (?, ?, ?)')
        .run(id, id, '2026-08-01T00:00:00+08:00');
    }
    try {
      insertTxInto(edgeDb, { id: 'edge_oct31', date: '2026-10-31', amountCents: 1000, categoryId: 1 });
      insertTxInto(edgeDb, { id: 'edge_nov01', date: '2026-11-01', amountCents: 2000, categoryId: 1 });
      insertTxInto(edgeDb, { id: 'edge_nov30', date: '2026-11-30', amountCents: 3000, categoryId: 1 });
      insertTxInto(edgeDb, { id: 'edge_dec01', date: '2026-12-01', amountCents: 4000, categoryId: 1 });
      insertTxInto(edgeDb, { id: 'edge_refund', date: '2026-11-15', direction: 'income', amountCents: 9999, categoryId: 11, entryType: 'refund' });
      insertTxInto(edgeDb, { id: 'edge_void', date: '2026-11-20', amountCents: 8888, categoryId: 1, status: 'void' });
      insertTxInto(edgeDb, { id: 'edge_other', userId: OTHER_USER, date: '2026-11-21', amountCents: 7777, categoryId: 1 });

      expect(listMonthsWithData(edgeDb, USER, '2026-12')).toEqual(['2026-11', '2026-10']);
      expect(listMonthsWithData(edgeDb, USER, '2026-11')).toEqual(['2026-10']);
      expect(countMonthTransactions(edgeDb, USER, '2026-11')).toBe(2);

      const totals = listCategoryMonthTotals(edgeDb, USER, ['2026-10', '2026-11'])
        .sort((a, b) => a.month.localeCompare(b.month));
      expect(totals).toEqual([
        { categoryId: 1, categoryName: '餐饮', direction: 'expense', month: '2026-10', totalCents: 1000 },
        { categoryId: 1, categoryName: '餐饮', direction: 'expense', month: '2026-11', totalCents: 5000 }
      ]);

      const gapped = listCategoryMonthTotals(edgeDb, USER, ['2026-10', '2026-12'])
        .sort((a, b) => a.month.localeCompare(b.month));
      expect(gapped.map((row) => [row.month, row.totalCents])).toEqual([
        ['2026-10', 1000],
        ['2026-12', 4000]
      ]);

      // direction 与类别 kind 不一致（如支出挂载收入类）及未分类记录不得计入有效审计月份或笔数
      insertTxInto(edgeDb, { id: 'edge_mismatch', date: '2026-09-10', direction: 'expense', amountCents: 9999, categoryId: 9 });
      expect(listMonthsWithData(edgeDb, USER, '2026-12')).toEqual(['2026-11', '2026-10']);
      expect(countMonthTransactions(edgeDb, USER, '2026-09')).toBe(0);
    } finally {
      edgeDb.close();
    }
  });
});
