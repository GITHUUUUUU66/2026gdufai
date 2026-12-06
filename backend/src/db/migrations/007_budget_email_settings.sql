CREATE TABLE budget_email_settings (
  user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  email TEXT UNIQUE,
  enabled INTEGER NOT NULL CHECK (enabled IN (0, 1)),
  CHECK (email IS NOT NULL OR enabled = 0)
);

CREATE TABLE budget_email_verifications (
  user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  email TEXT NOT NULL,
  challenge_id TEXT NOT NULL,
  code_digest TEXT NOT NULL,
  expires_at INTEGER NOT NULL,
  attempts INTEGER NOT NULL DEFAULT 0,
  delivery TEXT NOT NULL DEFAULT 'sending' CHECK (delivery IN ('sending', 'sent', 'failed'))
);

CREATE TABLE budget_email_verification_requests (
  id INTEGER PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  target_digest TEXT NOT NULL,
  requested_at INTEGER NOT NULL
);

CREATE INDEX idx_budget_email_verification_time ON budget_email_verification_requests(requested_at);
CREATE INDEX idx_budget_email_verification_user ON budget_email_verification_requests(user_id, requested_at);
CREATE INDEX idx_budget_email_verification_target ON budget_email_verification_requests(target_digest, requested_at);
