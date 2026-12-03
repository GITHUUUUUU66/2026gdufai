import { afterAll, describe, expect, it, vi } from 'vitest';
import { buildApp } from '../../src/app.ts';
import type { AppConfig } from '../../src/config/index.ts';
import { openDatabase } from '../../src/db/client.ts';
import { seedCategories } from '../../src/db/seed/categories.ts';

vi.useFakeTimers({ toFake: ['Date'] });
vi.setSystemTime(new Date('2026-12-02T12:00:00+08:00'));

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
db.prepare('INSERT INTO users (id, nickname, created_at) VALUES (?, ?, ?)').run(
  'u_001',
  'u_001',
  '2026-11-01T00:00:00+08:00'
);
const app = buildApp({ config, db });

let sequence = 0;

function insert(occurredDate: string, status: 'confirmed' | 'void', entryType: 'normal' | 'refund' | 'repayment'): void {
  const id = `tx_progress_${++sequence}`;
  db.prepare(
    `INSERT INTO transactions
       (id, user_id, direction, direction_source, amount_cents, merchant, occurred_at, occurred_date,
        time_source, status, source_modality, entry_type, idempotency_key, created_at, updated_at)
     VALUES (?, 'u_001', 'expense', 'explicit', 1200, '虚构商户', ?, ?, 'explicit', ?, 'text', ?, ?, ?, ?)`
  ).run(id, `${occurredDate}T12:00:00+08:00`, occurredDate, status, entryType, `key_${id}`,
    `${occurredDate}T12:00:00+08:00`, `${occurredDate}T12:00:00+08:00`);
}

insert('2026-11-27', 'confirmed', 'normal');
insert('2026-11-28', 'confirmed', 'normal');
insert('2026-11-28', 'confirmed', 'normal');
insert('2026-11-29', 'void', 'normal');
insert('2026-11-30', 'confirmed', 'refund');
insert('2026-12-01', 'confirmed', 'repayment');
insert('2026-12-03', 'confirmed', 'normal');

afterAll(async () => {
  vi.useRealTimers();
  await app.close();
  db.close();
});

describe('GET /api/stats/recording-progress', () => {
  it('按正常已确认账单累计去重天数，排除 void、中性记录和未来日期', async () => {
    const response = await app.inject({ method: 'GET', url: '/api/stats/recording-progress' });
    expect(response.statusCode).toBe(200);
    const body = response.json();
    expect(body.totalRecordedDays).toBe(2);
    expect(body.today).toBe('2026-12-02');
    expect(body.stage).toEqual({ level: 2, name: '星苗', thresholdDays: 1 });
    expect(body.nextStage).toEqual({ level: 3, name: '星树', thresholdDays: 3 });
    expect(body.daysToNextStage).toBe(1);
    expect(body.recent7.map((day: { period: string; count: number }) => [day.period, day.count])).toEqual([
      ['2026-11-26', 0],
      ['2026-11-27', 1],
      ['2026-11-28', 2],
      ['2026-11-29', 0],
      ['2026-11-30', 0],
      ['2026-12-01', 0],
      ['2026-12-02', 0]
    ]);
  });

  it('空账本返回第一阶段的 0 天', async () => {
    const empty = openDatabase(':memory:');
    const emptyApp = buildApp({ config: { ...config, demoUserId: 'u_empty' }, db: empty });
    empty.prepare('INSERT INTO users (id, nickname, created_at) VALUES (?, ?, ?)').run(
      'u_empty',
      'u_empty',
      '2026-11-01T00:00:00+08:00'
    );
    try {
      const response = await emptyApp.inject({ method: 'GET', url: '/api/stats/recording-progress' });
      expect(response.statusCode).toBe(200);
      expect(response.json()).toMatchObject({
        totalRecordedDays: 0,
        stage: { level: 1, name: '星芽', thresholdDays: 0 },
        nextStage: { level: 2, name: '星苗', thresholdDays: 1 },
        daysToNextStage: 1
      });
    } finally {
      await emptyApp.close();
      empty.close();
    }
  });
});
