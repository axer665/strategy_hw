ALTER TABLE offline_states
    ADD COLUMN IF NOT EXISTS last_simulated_at TIMESTAMPTZ NULL,
    ADD COLUMN IF NOT EXISTS processing_started_at TIMESTAMPTZ NULL,
    ADD COLUMN IF NOT EXISTS processing_owner VARCHAR(128) NULL;

CREATE INDEX IF NOT EXISTS idx_offline_states_last_simulated_at
    ON offline_states(last_simulated_at);

CREATE INDEX IF NOT EXISTS idx_offline_states_processing_started_at
    ON offline_states(processing_started_at);
