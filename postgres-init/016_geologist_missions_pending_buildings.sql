-- Миссии геолога: вид миссии и очередь появления залежей на карте после истечения времени.

ALTER TABLE user_specialist
    ADD COLUMN IF NOT EXISTS active_mission_kind VARCHAR(32) NULL;

COMMENT ON COLUMN user_specialist.active_mission_kind IS 'find_sand | find_clay | find_stone — пока в on_mission';

CREATE TABLE IF NOT EXISTS user_pending_settlement_building (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    payload JSONB NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_user_pending_settlement_user ON user_pending_settlement_building(user_id);

UPDATE specialist_type
SET
    name = 'Геолог',
    description = 'Миссии: найти залежи песка (10 мин), глины (12 мин), камня (15 мин). По завершении на карте снова появляется одна залежь в стартовой точке с полным запасом.'
WHERE id = 'geologist';
