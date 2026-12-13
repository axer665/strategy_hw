-- Скрытые залежи меди/олова: учёт открытых геологом; цель миссии фиксируется при старте.

CREATE TABLE IF NOT EXISTS user_discovered_hidden_deposit (
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    pool_kind VARCHAR(16) NOT NULL,
    anchor_x INT NOT NULL,
    anchor_y INT NOT NULL,
    discovered_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (user_id, pool_kind, anchor_x, anchor_y)
);

CREATE INDEX IF NOT EXISTS idx_user_discovered_hidden_deposit_user
    ON user_discovered_hidden_deposit(user_id);

ALTER TABLE user_specialist
    ADD COLUMN IF NOT EXISTS mission_deposit_target JSONB NULL;

COMMENT ON COLUMN user_specialist.mission_deposit_target IS 'Цель find_copper/find_tin: {"x":4985,"y":2055}';

COMMENT ON COLUMN user_specialist.active_mission_kind IS
    'find_sand | find_clay | find_stone | find_copper | find_tin';

UPDATE specialist_type
SET description =
    'Миссии: песок (10 мин), глина (12 мин), камень (15 мин), медь (20 мин), олово (25 мин). Медь и олово открываются в открытых регионах.'
WHERE id = 'geologist';
