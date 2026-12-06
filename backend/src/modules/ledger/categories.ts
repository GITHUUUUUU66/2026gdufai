import type { Db } from '../../db/client.ts';
import { AppError, categoryNotFound } from '../../shared/errors.ts';
import { nowIsoShanghai } from '../../shared/time.ts';
import type { CategoryKind, Direction, LiabilityType } from './types.ts';

export interface CategoryRecord {
  readonly id: number;
  readonly name: string;
  readonly kind: CategoryKind;
  readonly direction: Direction;
  readonly liabilityType: LiabilityType | null;
  readonly color: string;
  readonly icon: string;
  readonly keywords: string[];
  readonly sortOrder: number;
  readonly isPreset: boolean;
  readonly isActive: boolean;
}

interface CategoryRow {
  id: number;
  name: string;
  kind: CategoryKind;
  direction: Direction;
  liability_type: LiabilityType | null;
  color: string;
  icon: string;
  keywords: string;
  sort_order: number;
  is_preset: number;
  is_active: number;
}

function toRecord(row: CategoryRow): CategoryRecord {
  return {
    id: row.id,
    name: row.name,
    kind: row.kind,
    direction: row.direction,
    liabilityType: row.liability_type,
    color: row.color,
    icon: row.icon,
    keywords: JSON.parse(row.keywords) as string[],
    sortOrder: row.sort_order,
    isPreset: row.is_preset === 1,
    isActive: row.is_active === 1
  };
}

function invalid(message: string, field: string): never {
  throw new AppError('INVALID_QUERY_PARAM', 422, message, { field });
}

export function findCategory(db: Db, id: number): CategoryRecord | null {
  const row = db
    .prepare(
      'SELECT id, name, kind, direction, liability_type, color, icon, keywords, sort_order, is_preset, is_active FROM categories WHERE id = ?'
    )
    .get(id) as CategoryRow | undefined;
  return row === undefined ? null : toRecord(row);
}

function assertName(db: Db, kind: CategoryKind, name: string, excludeId?: number): void {
  const row = db
    .prepare('SELECT id FROM categories WHERE kind = ? AND name = ? AND id <> ?')
    .get(kind, name, excludeId ?? -1) as { id: number } | undefined;
  if (row !== undefined) {
    throw new AppError('CATEGORY_NAME_TAKEN', 409, `类别名「${name}」已存在`, {
      field: 'name',
      details: { categoryId: row.id }
    });
  }
}

function normalizeName(value: unknown): string {
  if (typeof value !== 'string' || value.trim() === '') {
    invalid('name 必须是非空字符串', 'name');
  }
  return value.trim();
}

function normalizeColor(value: unknown): string {
  if (typeof value !== 'string' || !/^#[0-9A-Fa-f]{6}$/.test(value)) {
    invalid('color 必须是 #RRGGBB', 'color');
  }
  return value;
}

function normalizeKeywords(value: unknown): string[] {
  if (!Array.isArray(value) || value.some((item) => typeof item !== 'string' || item.trim() === '')) {
    invalid('keywords 必须是非空字符串数组', 'keywords');
  }
  return value.map((item) => (item as string).trim());
}

function normalizeKind(value: unknown): CategoryKind {
  if (value !== 'expense' && value !== 'income' && value !== 'liability') {
    invalid('kind 必须是 expense / income / liability', 'kind');
  }
  return value;
}

function normalizeDirection(value: unknown, kind: CategoryKind): Direction {
  if (value === undefined) {
    if (kind === 'liability') {
      invalid('kind=liability 时必须提供 direction', 'direction');
    }
    return kind;
  }
  if (value !== 'expense' && value !== 'income') {
    invalid('direction 必须是 expense / income', 'direction');
  }
  if (kind !== 'liability' && value !== kind) {
    invalid('expense / income 类别的 direction 必须与 kind 一致', 'direction');
  }
  return value;
}

function normalizeLiabilityType(value: unknown, kind: CategoryKind): LiabilityType | null {
  if (value === undefined || value === null) {
    return null;
  }
  if (kind !== 'liability') {
    invalid('只有 liability 类别可以设置 liabilityType', 'liabilityType');
  }
  if (value !== 'loan' && value !== 'borrowing') {
    invalid('liabilityType 必须是 loan / borrowing', 'liabilityType');
  }
  return value;
}

/**
 * liability 类别的 direction 与 liabilityType 必须一致：
 * loan / borrowing 只表示资金流入，direction=expense 的本金还款不带类型。
 */
function assertLiabilityCombination(
  kind: CategoryKind,
  direction: Direction,
  liabilityType: LiabilityType | null
): void {
  if (kind !== 'liability' || liabilityType === null) {
    return;
  }
  if (direction !== 'income') {
    invalid('liabilityType=loan/borrowing 仅适用于 direction=income 的负债类别', 'liabilityType');
  }
}

function normalizeIcon(value: unknown): string {
  if (typeof value !== 'string') {
    invalid('icon 必须是字符串', 'icon');
  }
  return value;
}

export interface CreateCategoryInput {
  readonly name?: unknown;
  readonly kind?: unknown;
  readonly direction?: unknown;
  readonly liabilityType?: unknown;
  readonly color?: unknown;
  readonly icon?: unknown;
  readonly keywords?: unknown;
  readonly sortOrder?: unknown;
}

export function createCategory(db: Db, input: CreateCategoryInput): CategoryRecord {
  const name = normalizeName(input.name);
  const kind = normalizeKind(input.kind);
  const direction = normalizeDirection(input.direction, kind);
  const liabilityType = normalizeLiabilityType(input.liabilityType, kind);
  assertLiabilityCombination(kind, direction, liabilityType);
  const color = input.color === undefined ? '#6B7280' : normalizeColor(input.color);
  const icon = input.icon === undefined ? '' : normalizeIcon(input.icon);
  const keywords = input.keywords === undefined ? [] : normalizeKeywords(input.keywords);
  const sortOrder =
    input.sortOrder === undefined
      ? 100
      : Number.isInteger(input.sortOrder)
        ? Number(input.sortOrder)
        : invalid('sortOrder 必须是整数', 'sortOrder');

  assertName(db, kind, name);
  const result = db
    .prepare(
      `INSERT INTO categories
         (name, kind, direction, liability_type, keywords, color, icon,
          sort_order, is_preset, is_active, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0, 1, ?)`
    )
    .run(
      name,
      kind,
      direction,
      liabilityType,
      JSON.stringify(keywords),
      color,
      icon,
      sortOrder,
      nowIsoShanghai()
    );

  return findCategory(db, Number(result.lastInsertRowid)) as CategoryRecord;
}

export interface UpdateCategoryInput {
  readonly name?: unknown;
  readonly kind?: unknown;
  readonly direction?: unknown;
  readonly liabilityType?: unknown;
  readonly color?: unknown;
  readonly icon?: unknown;
  readonly keywords?: unknown;
  readonly sortOrder?: unknown;
  readonly isActive?: unknown;
}

export function updateCategory(db: Db, id: number, input: UpdateCategoryInput): CategoryRecord {
  if (input === null || typeof input !== 'object' || Array.isArray(input)) {
    invalid('请求体必须是包含可更新字段的对象', 'body');
  }
  const keys = Object.keys(input);
  if (keys.length === 0) {
    invalid('至少需要提供一个可更新字段', 'body');
  }
  const unknown = keys.filter(
    (key) =>
      !['name', 'kind', 'direction', 'liabilityType', 'color', 'icon', 'keywords', 'sortOrder', 'isActive'].includes(
        key
      )
  );
  if (unknown.length > 0) {
    invalid(`不支持的字段: ${unknown.join(', ')}`, 'body');
  }
  const current = findCategory(db, id);
  if (current === null) {
    throw categoryNotFound(id);
  }
  if (input.kind !== undefined) {
    invalid('kind 创建后不可变', 'kind');
  }
  if (
    current.isPreset &&
    (input.name !== undefined ||
      input.color !== undefined ||
      input.icon !== undefined ||
      input.keywords !== undefined ||
      input.sortOrder !== undefined ||
      input.direction !== undefined ||
      input.liabilityType !== undefined)
  ) {
    throw new AppError('CATEGORY_PRESET_PROTECTED', 403, '预设类别只能停用，不能修改其他字段', {
      field: 'categoryId'
    });
  }

  const name = input.name === undefined ? current.name : normalizeName(input.name);
  const direction =
    input.direction === undefined
      ? current.direction
      : normalizeDirection(input.direction, current.kind);
  const liabilityType =
    input.liabilityType === undefined
      ? current.liabilityType
      : normalizeLiabilityType(input.liabilityType, current.kind);
  assertLiabilityCombination(current.kind, direction, liabilityType);
  const color = input.color === undefined ? current.color : normalizeColor(input.color);
  const icon = input.icon === undefined ? current.icon : normalizeIcon(input.icon);
  const keywords = input.keywords === undefined ? current.keywords : normalizeKeywords(input.keywords);
  const sortOrder =
    input.sortOrder === undefined
      ? current.sortOrder
      : Number.isInteger(input.sortOrder)
        ? Number(input.sortOrder)
        : invalid('sortOrder 必须是整数', 'sortOrder');
  const isActive =
    input.isActive === undefined
      ? current.isActive
      : typeof input.isActive === 'boolean'
        ? input.isActive
        : invalid('isActive 必须是布尔值', 'isActive');

  assertName(db, current.kind, name, id);
  db.prepare(
    `UPDATE categories SET name = ?, direction = ?, liability_type = ?, color = ?, icon = ?,
       keywords = ?, sort_order = ?, is_active = ?
      WHERE id = ?`
  ).run(
    name,
    direction,
    liabilityType,
    color,
    icon,
    JSON.stringify(keywords),
    sortOrder,
    isActive ? 1 : 0,
    id
  );

  return findCategory(db, id) as CategoryRecord;
}

export interface CategoryCounts {
  readonly transactions: number;
  readonly budgets: number;
  readonly rules: number;
}

function countReferenced(db: Db, id: number): CategoryCounts {
  const count = (sql: string): number =>
    (db.prepare(sql).get(id) as { total: number }).total;
  return {
    transactions: count('SELECT COUNT(*) AS total FROM transactions WHERE category_id = ?'),
    budgets: count('SELECT COUNT(*) AS total FROM budgets WHERE category_id = ?'),
    rules: count('SELECT COUNT(*) AS total FROM user_category_rules WHERE category_id = ?')
  };
}

export function deleteCategory(db: Db, id: number): void {
  const current = findCategory(db, id);
  if (current === null) {
    throw categoryNotFound(id);
  }
  if (current.isPreset) {
    throw new AppError('CATEGORY_PRESET_PROTECTED', 403, '预设类别只能停用，不能删除', {
      field: 'categoryId'
    });
  }
  db.transaction(() => {
    const counts = countReferenced(db, id);
    if (counts.transactions > 0 || counts.budgets > 0 || counts.rules > 0) {
      throw new AppError('CATEGORY_IN_USE', 409, '该类别仍有引用，不能删除', {
        field: 'categoryId',
        details: { counts }
      });
    }
    db.prepare('DELETE FROM user_category_rules WHERE category_id = ?').run(id);
    db.prepare('DELETE FROM categories WHERE id = ?').run(id);
  })();
}

export interface ReassignResult {
  readonly targetCategoryId: number;
  readonly movedTransactions: number;
  readonly movedBudgets: number;
  readonly movedRules: number;
}

export function reassignCategory(
  db: Db,
  sourceId: number,
  targetId: number,
  userId?: string
): ReassignResult {
  return db.transaction(() => {
    const source = findCategory(db, sourceId);
    if (source === null) {
      throw categoryNotFound(sourceId);
    }
    if (source.isPreset) {
      throw new AppError('CATEGORY_PRESET_PROTECTED', 403, '预设类别不能被迁移', {
        field: 'categoryId'
      });
    }
    const target = findCategory(db, targetId);
    if (target === null) {
      throw new AppError('CATEGORY_NOT_FOUND', 404, `类别 ${targetId} 不存在`, {
        field: 'targetCategoryId'
      });
    }
    if (!target.isActive) {
      invalid('目标类别已停用', 'targetCategoryId');
    }
    if (source.id === target.id) {
      return { targetCategoryId: target.id, movedTransactions: 0, movedBudgets: 0, movedRules: 0 };
    }

    const mismatch = (
      userId
        ? db
            .prepare(
              'SELECT COUNT(*) AS total FROM transactions WHERE category_id = ? AND direction <> ? AND user_id = ?'
            )
            .get(source.id, target.direction, userId)
        : db
            .prepare(
              'SELECT COUNT(*) AS total FROM transactions WHERE category_id = ? AND direction <> ?'
            )
            .get(source.id, target.direction)
    ) as { total: number };
    if (mismatch.total > 0) {
      throw new AppError('CATEGORY_KIND_MISMATCH', 409, '目标类别方向与已有账单不一致', {
        field: 'targetCategoryId'
      });
    }

    const conflict = (
      userId
        ? db
            .prepare(
              `SELECT s.id AS sourceBudgetId, t.id AS targetBudgetId, s.month
                 FROM budgets s
                 JOIN budgets t ON t.user_id = s.user_id AND t.month = s.month AND t.category_id = ?
                WHERE s.category_id = ? AND s.user_id = ?
                LIMIT 1`
            )
            .get(target.id, source.id, userId)
        : db
            .prepare(
              `SELECT s.id AS sourceBudgetId, t.id AS targetBudgetId, s.month
                 FROM budgets s
                 JOIN budgets t ON t.user_id = s.user_id AND t.month = s.month AND t.category_id = ?
                WHERE s.category_id = ?
                LIMIT 1`
            )
            .get(target.id, source.id)
    ) as
      | { sourceBudgetId: number; targetBudgetId: number; month: string }
      | undefined;
    if (conflict !== undefined) {
      throw new AppError('BUDGET_CONFLICT', 409, '目标类别在同一月份已有预算', {
        field: 'targetCategoryId',
        details: {
          sourceBudgetId: conflict.sourceBudgetId,
          targetBudgetId: conflict.targetBudgetId,
          month: conflict.month
        }
      });
    }

    const transactions = userId
      ? db
          .prepare('UPDATE transactions SET category_id = ? WHERE category_id = ? AND user_id = ?')
          .run(target.id, source.id, userId)
      : db
          .prepare('UPDATE transactions SET category_id = ? WHERE category_id = ?')
          .run(target.id, source.id);
    const budgets = userId
      ? db
          .prepare('UPDATE budgets SET category_id = ? WHERE category_id = ? AND user_id = ?')
          .run(target.id, source.id, userId)
      : db
          .prepare('UPDATE budgets SET category_id = ? WHERE category_id = ?')
          .run(target.id, source.id);
    const rules = (
      userId
        ? db
            .prepare(
              'SELECT id, user_id, pattern, hit_count FROM user_category_rules WHERE category_id = ? AND user_id = ?'
            )
            .all(source.id, userId)
        : db
            .prepare('SELECT id, user_id, pattern, hit_count FROM user_category_rules WHERE category_id = ?')
            .all(source.id)
    ) as Array<{ id: number; user_id: string; pattern: string; hit_count: number }>;
    for (const rule of rules) {
      const existing = db
        .prepare('SELECT id FROM user_category_rules WHERE user_id = ? AND pattern = ? AND id <> ?')
        .get(rule.user_id, rule.pattern, rule.id) as { id: number } | undefined;
      if (existing === undefined) {
        db.prepare('UPDATE user_category_rules SET category_id = ? WHERE id = ?').run(target.id, rule.id);
      } else {
        db.prepare('UPDATE user_category_rules SET hit_count = hit_count + ? WHERE id = ?').run(
          rule.hit_count,
          existing.id
        );
        db.prepare('DELETE FROM user_category_rules WHERE id = ?').run(rule.id);
      }
    }

    return {
      targetCategoryId: target.id,
      movedTransactions: transactions.changes,
      movedBudgets: budgets.changes,
      movedRules: rules.length
    };
  })();
}
