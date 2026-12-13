-- Харчевня (tavern) 4×4 — пища и харчевник; зал найма (specialists_hall) 4×5 — только специалисты.
-- Справочник типов специалистов и экземпляры у игрока (миссии геолога).

INSERT INTO building_type_max_level (building_type, max_level) VALUES ('tavern', 1)
ON CONFLICT (building_type) DO UPDATE SET max_level = EXCLUDED.max_level;

INSERT INTO building_type_max_level (building_type, max_level) VALUES ('specialists_hall', 1)
ON CONFLICT (building_type) DO UPDATE SET max_level = EXCLUDED.max_level;

INSERT INTO building_level_row (
    building_type, level, tiles_w, tiles_h,
    worker_move_speed, work_duration_factor, production_factor,
    upgrade_cost, upgrade_work_ms, special_items, grade
) VALUES (
    'tavern', 1, 4, 4,
    5.0, 1.0, 1.0,
    '{}'::jsonb, 720000, '{}'::jsonb, 1
)
ON CONFLICT (building_type, level) DO UPDATE SET
    tiles_w = EXCLUDED.tiles_w,
    tiles_h = EXCLUDED.tiles_h,
    worker_move_speed = EXCLUDED.worker_move_speed,
    work_duration_factor = EXCLUDED.work_duration_factor,
    production_factor = EXCLUDED.production_factor,
    grade = EXCLUDED.grade;

INSERT INTO building_level_row (
    building_type, level, tiles_w, tiles_h,
    worker_move_speed, work_duration_factor, production_factor,
    upgrade_cost, upgrade_work_ms, special_items, grade
) VALUES (
    'specialists_hall', 1, 4, 5,
    5.0, 1.0, 1.0,
    '{}'::jsonb, 720000, '{}'::jsonb, 1
)
ON CONFLICT (building_type, level) DO UPDATE SET
    tiles_w = EXCLUDED.tiles_w,
    tiles_h = EXCLUDED.tiles_h,
    worker_move_speed = EXCLUDED.worker_move_speed,
    work_duration_factor = EXCLUDED.work_duration_factor,
    production_factor = EXCLUDED.production_factor,
    grade = EXCLUDED.grade;

-- Справочник типов специалистов (id — стабильный код для клиента и API)
CREATE TABLE IF NOT EXISTS specialist_type (
    id VARCHAR(32) PRIMARY KEY,
    name VARCHAR(128) NOT NULL,
    description TEXT NOT NULL DEFAULT ''
);

INSERT INTO specialist_type (id, name, description) VALUES
    (
        'geologist',
        'Геолог',
        'Ищет полезные ископаемые. Миссия длится 1,5 часа; по завершении статус снова «свободен».'
    ),
    (
        'scout',
        'Разведчик',
        'Скоро будет доступен для заданий разведки.'
    ),
    (
        'general',
        'Генерал',
        'Скоро будет доступен для военных заданий.'
    ),
    (
        'lieutenant',
        'Лейтенант',
        'Скоро будет доступен для оперативных заданий.'
    )
ON CONFLICT (id) DO UPDATE SET
    name = EXCLUDED.name,
    description = EXCLUDED.description;

-- Экземпляры специалистов у пользователя
CREATE TABLE IF NOT EXISTS user_specialist (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    specialist_type_id VARCHAR(32) NOT NULL REFERENCES specialist_type(id) ON DELETE RESTRICT,
    status VARCHAR(32) NOT NULL DEFAULT 'idle',
    mission_ends_at TIMESTAMPTZ NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT user_specialist_status_chk CHECK (status IN ('idle', 'on_mission'))
);

CREATE INDEX IF NOT EXISTS idx_user_specialist_user ON user_specialist(user_id);
CREATE INDEX IF NOT EXISTS idx_user_specialist_user_type ON user_specialist(user_id, specialist_type_id);
