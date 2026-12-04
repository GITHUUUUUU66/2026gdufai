ALTER TABLE budget_alerts ADD COLUMN amount_cents_at_trigger INTEGER;
ALTER TABLE budget_alerts ADD COLUMN email_attempts INTEGER NOT NULL DEFAULT 0;
ALTER TABLE budget_alerts ADD COLUMN email_next_attempt_at INTEGER NOT NULL DEFAULT 0;

CREATE INDEX idx_budget_alerts_email_due
  ON budget_alerts (email_next_attempt_at, id)
  WHERE channel = 'email' AND delivered = 0;
