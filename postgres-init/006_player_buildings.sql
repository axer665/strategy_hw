-- Player buildings persistence
-- Stores level, world position, and storage contents for each player's building.

CREATE TABLE IF NOT EXISTS player_buildings (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    type VARCHAR(64) NOT NULL,
    level INTEGER NOT NULL DEFAULT 1,
    pos_x INTEGER NOT NULL,
    pos_y INTEGER NOT NULL,
    storage JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT player_buildings_level_chk CHECK (level >= 1)
);

CREATE INDEX IF NOT EXISTS idx_player_buildings_user_id ON player_buildings(user_id);
CREATE INDEX IF NOT EXISTS idx_player_buildings_user_type ON player_buildings(user_id, type);

-- Only one townhall per user (island) for now.
CREATE UNIQUE INDEX IF NOT EXISTS uniq_player_buildings_user_townhall
    ON player_buildings(user_id)
    WHERE type = 'townhall';

