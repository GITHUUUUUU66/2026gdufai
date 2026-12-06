import Database from 'better-sqlite3';
import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const MIGRATIONS_DIR = join(dirname(fileURLToPath(import.meta.url)), 'migrations');

export type Db = Database.Database;

/** 打开数据库、设置 pragma 并按序号执行未应用的迁移。 */
export function openDatabase(path: string): Db {
  const db = new Database(path);
  db.pragma('journal_mode = WAL');
  db.pragma('foreign_keys = ON');
  applyMigrations(db);
  return db;
}

/** 从 `NNN_name.sql` 读取迁移编号；编号必须是正整数。 */
function migrationVersion(file: string): number {
  const version = Number(file.slice(0, 3));
  if (!Number.isInteger(version) || version <= 0) {
    throw new Error(`迁移文件名必须以三位正整数编号开头：${file}`);
  }
  return version;
}

/**
 * 重建表的迁移需要关闭外键，而 `PRAGMA foreign_keys` 在事务内是 no-op。
 * 这类迁移在文件首行声明 `-- @no-transaction`，由本函数在事务外执行；
 * `foreign_key_check` 在提交前执行，发现违规即回滚，不会写入版本号。
 */
export function applyOutsideTransaction(db: Db, sql: string, version: number): void {
  db.pragma('foreign_keys = OFF');
  db.exec('BEGIN');
  try {
    db.exec(sql);
    const violations = db.pragma('foreign_key_check') as unknown[];
    if (violations.length > 0) {
      throw new Error(`迁移 ${version} 执行后存在外键违规：${JSON.stringify(violations)}`);
    }
    db.pragma(`user_version = ${version}`);
    db.exec('COMMIT');
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  } finally {
    db.pragma('foreign_keys = ON');
  }
}

function applyMigrations(db: Db): void {
  const files = readdirSync(MIGRATIONS_DIR)
    .filter((file) => file.endsWith('.sql'))
    .sort();
  const currentVersion = Number(db.pragma('user_version', { simple: true }));

  for (const file of files) {
    const version = migrationVersion(file);
    if (version <= currentVersion) {
      continue;
    }
    const sql = readFileSync(join(MIGRATIONS_DIR, file), 'utf8');
    if (sql.startsWith('-- @no-transaction')) {
      applyOutsideTransaction(db, sql, version);
      continue;
    }
    db.exec('BEGIN');
    try {
      db.exec(sql);
      db.pragma(`user_version = ${version}`);
      db.exec('COMMIT');
    } catch (error) {
      db.exec('ROLLBACK');
      throw error;
    }
  }
}
