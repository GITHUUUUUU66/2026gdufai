-- 多用户认证凭据与服务端会话表（v1.12 DSH 风格鉴权）
-- 保留原有 users 表结构，密码哈希与活跃会话拆表存储。

CREATE TABLE auth_accounts (
  user_id       TEXT    PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  username      TEXT    NOT NULL UNIQUE COLLATE NOCASE,
  password_hash TEXT    NOT NULL,
  role          TEXT    NOT NULL DEFAULT 'user' CHECK (role IN ('admin', 'user')),
  disabled      INTEGER NOT NULL DEFAULT 0 CHECK (disabled IN (0, 1)),
  created_at    TEXT    NOT NULL,
  updated_at    TEXT    NOT NULL
);

CREATE TABLE auth_sessions (
  id           TEXT PRIMARY KEY,
  token_hash   TEXT NOT NULL UNIQUE,
  user_id      TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  user_agent   TEXT NOT NULL DEFAULT '',
  ip_address   TEXT NOT NULL DEFAULT '',
  created_at   TEXT NOT NULL,
  last_seen_at TEXT NOT NULL,
  expires_at   TEXT NOT NULL,
  revoked_at   TEXT
);

CREATE INDEX idx_auth_sessions_user ON auth_sessions (user_id, revoked_at, expires_at);
CREATE INDEX idx_auth_sessions_expires ON auth_sessions (expires_at);

-- v1.12 升级：旧库的全局幂等键统一迁移为 `${userId}::${原键}` 命名空间。
-- 使用 UPDATE OR IGNORE，保证升级中断后重复执行不会因唯一约束失败。
UPDATE OR IGNORE transactions
   SET idempotency_key = user_id || '::' || idempotency_key
 WHERE substr(idempotency_key, 1, length(user_id) + 2) <> user_id || '::';

-- intake_log 无 user_id，仅回填能通过 transaction_id 关联到账单的行；
-- 孤立行（如升级前未完成的追问）保持原键，契约 §2.14.14 已说明重放口径。
UPDATE OR IGNORE intake_log
   SET idempotency_key = (
         SELECT t.user_id || '::' || intake_log.idempotency_key
           FROM transactions t
          WHERE t.id = intake_log.transaction_id
       )
 WHERE transaction_id IS NOT NULL
   AND EXISTS (
         SELECT 1
           FROM transactions t
          WHERE t.id = intake_log.transaction_id
            AND substr(intake_log.idempotency_key, 1, length(t.user_id) + 2) <> t.user_id || '::'
       );
