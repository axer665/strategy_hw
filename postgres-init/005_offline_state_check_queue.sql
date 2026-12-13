ALTER TABLE offline_states
    ADD COLUMN IF NOT EXISTS "check" INTEGER NOT NULL DEFAULT 0;

CREATE INDEX IF NOT EXISTS idx_offline_states_check
    ON offline_states("check");

CREATE INDEX IF NOT EXISTS idx_offline_states_check_updated
    ON offline_states("check", updated_at);
