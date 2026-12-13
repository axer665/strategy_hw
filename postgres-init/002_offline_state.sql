CREATE TABLE IF NOT EXISTS offline_states (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    session_id VARCHAR(128) NOT NULL,
    user_id UUID NULL REFERENCES users(id) ON DELETE SET NULL,
    state JSONB NOT NULL,
    reason VARCHAR(64) NULL,
    disconnected_at TIMESTAMPTZ NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (session_id),
    UNIQUE (user_id)
);

CREATE INDEX IF NOT EXISTS idx_offline_states_user_id ON offline_states(user_id);
CREATE INDEX IF NOT EXISTS idx_offline_states_updated_at ON offline_states(updated_at);
