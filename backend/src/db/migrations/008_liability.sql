-- @no-transaction
-- v1.17：负债类别（kind='liability'）与非损益贷款到账（entry_type='loan'）。
--
-- categories 与 transactions 的 SQLite CHECK 需要整体重建；重建期间必须关闭外键，
-- 而 `PRAGMA foreign_keys` 在事务内是 no-op，因此本迁移由 client.ts 在事务外执行
-- （文件首行 `-- @no-transaction`），执行后统一做 `PRAGMA foreign_key_check`。

-- 1) 重建 categories：新增 direction（现金流方向）与 liability_type（贷款/借款）。
CREATE TABLE categories_new (
  id             INTEGER PRIMARY KEY AUTOINCREMENT,
  name           TEXT    NOT NULL,
  kind           TEXT    NOT NULL CHECK (kind IN ('expense', 'income', 'liability')),
  direction      TEXT    CHECK (direction IN ('expense', 'income')),
  liability_type TEXT    CHECK (liability_type IN ('loan', 'borrowing')),
  keywords       TEXT    NOT NULL DEFAULT '[]',
  color          TEXT    NOT NULL DEFAULT '#6B7280',
  icon           TEXT    NOT NULL DEFAULT '',
  sort_order     INTEGER NOT NULL DEFAULT 0,
  is_preset      INTEGER NOT NULL DEFAULT 0 CHECK (is_preset IN (0, 1)),
  is_active      INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0, 1)),
  created_at     TEXT    NOT NULL,
  UNIQUE (kind, name),
  CHECK (liability_type IS NULL OR kind = 'liability')
);

INSERT INTO categories_new
  (id, name, kind, direction, liability_type, keywords, color, icon,
   sort_order, is_preset, is_active, created_at)
SELECT id, name, kind,
       CASE kind WHEN 'income' THEN 'income' ELSE 'expense' END,
       NULL, keywords, color, icon, sort_order, is_preset, is_active, created_at
  FROM categories;

DROP TABLE categories;
ALTER TABLE categories_new RENAME TO categories;
CREATE INDEX idx_categories_kind ON categories (kind, sort_order);

-- 2) 重建 transactions：entry_type 增加非损益的 loan。
CREATE TABLE transactions_new (
  id                  TEXT    PRIMARY KEY,
  user_id             TEXT    NOT NULL REFERENCES users(id),
  direction           TEXT    NOT NULL CHECK (direction IN ('expense', 'income')),
  direction_source    TEXT    NOT NULL CHECK (direction_source IN ('explicit', 'category')),
  amount_cents        INTEGER NOT NULL CHECK (amount_cents > 0),
  merchant            TEXT    NOT NULL,
  note                TEXT,
  occurred_at         TEXT    NOT NULL,
  occurred_date       TEXT    NOT NULL,
  time_source         TEXT    NOT NULL DEFAULT 'explicit'
                      CHECK (time_source IN ('explicit', 'chat_time')),
  chat_at             TEXT,
  category_id         INTEGER REFERENCES categories(id),
  category_source     TEXT    CHECK (category_source IN
                        ('rule', 'user_rule', 'llm', 'fallback', 'manual')),
  category_confidence REAL,
  status              TEXT    NOT NULL DEFAULT 'confirmed'
                      CHECK (status IN ('confirmed', 'void')),
  source_modality     TEXT    NOT NULL
                      CHECK (source_modality IN ('text', 'voice', 'image', 'csv')),
  source_ref          TEXT,
  anomaly_flag        INTEGER NOT NULL DEFAULT 0 CHECK (anomaly_flag IN (0, 1)),
  anomaly_reason      TEXT,
  idempotency_key     TEXT    NOT NULL UNIQUE,
  entry_type          TEXT    NOT NULL DEFAULT 'normal'
                      CHECK (entry_type IN ('normal', 'refund', 'repayment', 'loan')),
  matched_transaction_id TEXT,
  settled_at          TEXT,
  principal_cents     INTEGER CHECK (principal_cents IS NULL OR principal_cents >= 0),
  created_at          TEXT    NOT NULL,
  updated_at          TEXT    NOT NULL
);

INSERT INTO transactions_new
  (id, user_id, direction, direction_source, amount_cents, merchant, note,
   occurred_at, occurred_date, time_source, chat_at, category_id, category_source,
   category_confidence, status, source_modality, source_ref, anomaly_flag,
   anomaly_reason, idempotency_key, entry_type, matched_transaction_id,
   settled_at, principal_cents, created_at, updated_at)
SELECT id, user_id, direction, direction_source, amount_cents, merchant, note,
       occurred_at, occurred_date, time_source, chat_at, category_id, category_source,
       category_confidence, status, source_modality, source_ref, anomaly_flag,
       anomaly_reason, idempotency_key, entry_type, matched_transaction_id,
       settled_at, principal_cents, created_at, updated_at
  FROM transactions;

DROP TABLE transactions;
ALTER TABLE transactions_new RENAME TO transactions;

CREATE INDEX idx_tx_user_date ON transactions (user_id, occurred_date);
CREATE INDEX idx_tx_user_category_date ON transactions (user_id, category_id, occurred_date);
CREATE INDEX idx_tx_status ON transactions (status);
CREATE INDEX idx_tx_user_entry_date ON transactions (user_id, entry_type, occurred_date);
CREATE INDEX idx_tx_matched_entry
  ON transactions (matched_transaction_id, entry_type, status);

-- 3) 若 16/17 已被自定义类别占用，先整体挪到 MAX(id,17)+n（至少 18），再插入预设。
-- 基准至少取 17，保证挪动后的 id 落在 18 起，不会与本次要插入的 16/17 预设撞车
-- （否则 ON CONFLICT DO NOTHING 会跳过预设，还款被静默归进用户自定义类别）。
CREATE TEMP TABLE _liability_reassign AS
SELECT c.id AS old_id,
       MAX(COALESCE((SELECT MAX(id) FROM categories), 17), 17) +
       ROW_NUMBER() OVER (ORDER BY c.id) AS new_id
  FROM categories c
 WHERE c.id IN (16, 17) AND c.is_preset = 0;

UPDATE categories
   SET id = (SELECT r.new_id FROM _liability_reassign r WHERE r.old_id = categories.id)
 WHERE id IN (SELECT old_id FROM _liability_reassign);

UPDATE transactions
   SET category_id = (SELECT r.new_id FROM _liability_reassign r WHERE r.old_id = category_id)
 WHERE category_id IN (SELECT old_id FROM _liability_reassign);

UPDATE budgets
   SET category_id = (SELECT r.new_id FROM _liability_reassign r WHERE r.old_id = category_id)
 WHERE category_id IN (SELECT old_id FROM _liability_reassign);

UPDATE user_category_rules
   SET category_id = (SELECT r.new_id FROM _liability_reassign r WHERE r.old_id = category_id)
 WHERE category_id IN (SELECT old_id FROM _liability_reassign);

DROP TABLE _liability_reassign;

-- 4) 预设：贷款（12）改为负债；新增借款（16，资金流入）与本金还款（17，资金流出）。
UPDATE categories
   SET kind = 'liability', direction = 'income', liability_type = 'loan',
       keywords = '["贷款","放款","下款"]'
 WHERE id = 12 AND is_preset = 1;

INSERT INTO categories
  (id, name, kind, direction, liability_type, keywords, color, icon,
   sort_order, is_preset, is_active, created_at)
VALUES
  (16, '借款', 'liability', 'income', 'borrowing',
   '["借款","借入","借到","借钱","向朋友借","向家人借","周转"]',
   '#0EA5E9', '💳', 16, 1, 1, '2026-12-06T00:00:00+08:00'),
  (17, '本金还款', 'liability', 'expense', NULL,
   '["还本金","本金还款","还借款","还贷款","偿还本金","还款"]',
   '#6366F1', '🧮', 17, 1, 1, '2026-12-06T00:00:00+08:00')
ON CONFLICT(id) DO NOTHING;

-- 5) 历史回填：类别 12 的 normal 收入改为非损益 loan，并清掉旧的单笔异常标记。
UPDATE transactions
   SET entry_type = 'loan', anomaly_flag = 0, anomaly_reason = NULL
 WHERE category_id = 12 AND direction = 'income' AND entry_type = 'normal';

-- 所有本金还款（含未匹配原单的兜底还款）统一归入「本金还款」类别。
UPDATE transactions
   SET category_id = 17
 WHERE entry_type = 'repayment';

-- 贷款到账保持非损益；旧预算/审计不重算（v1.17 契约 §5 说明）。
