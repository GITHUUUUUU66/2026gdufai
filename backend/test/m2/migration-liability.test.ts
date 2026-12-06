import Database from 'better-sqlite3';
import { mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, describe, expect, it } from 'vitest';
import { applyOutsideTransaction, openDatabase } from '../../src/db/client.ts';
import { seedCategories } from '../../src/db/seed/categories.ts';
import { classify } from '../../src/modules/ledger/classifier.ts';
import { listCategories } from '../../src/modules/ledger/repository.ts';

const migrationsDir = fileURLToPath(new URL('../../src/db/migrations/', import.meta.url));

const dirs: string[] = [];
const opened: Database.Database[] = [];
afterAll(() => {
  for (const db of opened) {
    try {
      db.close();
    } catch {
      // ignore
    }
  }
  for (const dir of dirs) {
    try {
      rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 50 });
    } catch {
      // Windows 上 SQLite 句柄释放可能略滞后，允许残留临时目录。
    }
  }
});

/** 构造 user_version=7 的旧库。 */
function legacyDb(path: string, customIds: number[]): void {
  const raw = new Database(path);
  for (const file of readdirSync(migrationsDir).filter((f) => f.endsWith('.sql')).sort()) {
    const version = Number(file.slice(0, 3));
    if (version > 7) continue;
    raw.exec(readFileSync(join(migrationsDir, file), 'utf8'));
    raw.pragma(`user_version = ${version}`);
  }
  raw.prepare("INSERT INTO users (id, nickname, created_at) VALUES ('u_001', 'u_001', '2026-11-01T00:00:00+08:00')").run();
  raw
    .prepare(
      `INSERT INTO categories (id, name, kind, keywords, color, icon, sort_order, is_preset, is_active, created_at)
       VALUES (12, '贷款', 'income', '[]', '#000000', '🏦', 12, 1, 1, '2026-11-01T00:00:00+08:00')`
    )
    .run();
  for (const id of customIds) {
    raw
      .prepare(
        `INSERT INTO categories (id, name, kind, keywords, color, icon, sort_order, is_preset, is_active, created_at)
         VALUES (?, ?, 'expense', '[]', '#000000', '📦', ?, 0, 1, '2026-11-01T00:00:00+08:00')`
      )
      .run(id, `自定义${id}`, id);
  }
  const insertTx = raw.prepare(
    `INSERT INTO transactions
       (id, user_id, direction, direction_source, amount_cents, merchant, note, occurred_at, occurred_date,
        time_source, chat_at, category_id, category_source, category_confidence, status, source_modality,
        source_ref, anomaly_flag, idempotency_key, created_at, updated_at, entry_type, principal_cents)
     VALUES (?, 'u_001', 'income', 'category', 100000, '贷款', NULL, '2026-11-02T12:00:00+08:00',
             '2026-11-02', 'explicit', NULL, 12, 'rule', 0.9, 'confirmed', 'text', NULL, 0, ?,
             '2026-11-02T12:00:00+08:00', '2026-11-02T12:00:00+08:00', ?, ?)`
  );
  insertTx.run('tx_loan_legacy', 'key_loan_legacy', 'normal', null);
  insertTx.run('tx_repay_legacy', 'key_repay_legacy', 'repayment', 100000);
  raw.close();
}

function openLegacy(path: string): Database.Database {
  const db = openDatabase(path);
  opened.push(db);
  return db;
}

describe('迁移 008：负债类别', () => {
  it('旧库含未匹配还款时升级到 17，外键完整且版本推进', () => {
    const dir = mkdtempSync(join(tmpdir(), 'm2-migration-liability-'));
    dirs.push(dir);
    const path = join(dir, 'legacy.db');
    legacyDb(path, []);

    const db = openLegacy(path);

    const repay = db.prepare('SELECT category_id FROM transactions WHERE id = ?').get('tx_repay_legacy') as {
      category_id: number;
    };
    expect(repay.category_id).toBe(17);
    const loan = db.prepare('SELECT entry_type FROM transactions WHERE id = ?').get('tx_loan_legacy') as {
      entry_type: string;
    };
    expect(loan.entry_type).toBe('loan');
    expect(db.pragma('user_version', { simple: true })).toBe(8);
    expect(db.pragma('foreign_key_check')).toEqual([]);
    const preset = db.prepare('SELECT name, liability_type FROM categories WHERE id = 17').get();
    expect(preset).toMatchObject({ name: '本金还款', liability_type: null });
  });

  it('自定义类别占用 14/15/16 时顺延到 18 起，预设 17 不被覆盖', () => {
    const dir = mkdtempSync(join(tmpdir(), 'm2-migration-liability-custom-'));
    dirs.push(dir);
    const path = join(dir, 'legacy.db');
    legacyDb(path, [14, 15, 16]);

    const db = openLegacy(path);

    // 16 的自定义类别被顺延到 18，16/17 两个预设都在。
    const moved = db.prepare('SELECT id, name FROM categories WHERE name = ?').get('自定义16') as {
      id: number;
      name: string;
    };
    expect(moved.id).toBe(18);
    expect(db.prepare('SELECT name FROM categories WHERE id = 16').get()).toMatchObject({ name: '借款' });
    expect(db.prepare('SELECT name FROM categories WHERE id = 17').get()).toMatchObject({ name: '本金还款' });
    // 顺延后的引用同步、还款仍归 17。
    expect(db.prepare('SELECT category_id FROM transactions WHERE id = ?').get('tx_repay_legacy')).toMatchObject({
      category_id: 17
    });
    expect(db.pragma('foreign_key_check')).toEqual([]);
  });

  it('升级库覆盖预设 12 的关键词，「借款」改由类别 16 命中', () => {
    const dir = mkdtempSync(join(tmpdir(), 'm2-migration-liability-keywords-'));
    dirs.push(dir);
    const path = join(dir, 'legacy.db');
    legacyDb(path, []);

    const db = openLegacy(path);
    seedCategories(db);
    const categories = listCategories(db);
    const loan = categories.find((c) => c.id === 12);
    expect(loan?.keywords).toEqual(['贷款', '放款', '下款']);
    const result = classify({ merchant: '借款', rawText: '借款 500', direction: 'income' }, { categories, userRules: [] });
    expect(result.categoryId).toBe(16);
  });
});

describe('迁移器：事务外迁移的外键检查', () => {
  it('外键违规时回滚且不推进 user_version', () => {
    const db = new Database(':memory:');
    opened.push(db);
    db.pragma('foreign_keys = ON');
    db.exec('CREATE TABLE parent (id INTEGER PRIMARY KEY);');
    db.exec('CREATE TABLE child (id INTEGER PRIMARY KEY, parent_id INTEGER REFERENCES parent(id));');

    expect(() =>
      applyOutsideTransaction(
        db,
        'INSERT INTO child (id, parent_id) VALUES (1, 999);',
        99
      )
    ).toThrow(/外键违规/);
    expect(db.pragma('user_version', { simple: true })).toBe(0);
    expect(db.prepare('SELECT COUNT(*) AS total FROM child').get()).toMatchObject({ total: 0 });
  });
});
