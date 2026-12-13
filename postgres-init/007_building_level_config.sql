-- Каталог уровней зданий: размеры, скорости, множители производства, стоимость улучшения.
-- Клиент загружает через GET /api/game/building-level-config

CREATE TABLE IF NOT EXISTS building_type_max_level (
    building_type VARCHAR(64) PRIMARY KEY,
    max_level INTEGER NOT NULL CHECK (max_level >= 1)
);

CREATE TABLE IF NOT EXISTS building_level_row (
    building_type VARCHAR(64) NOT NULL,
    level INTEGER NOT NULL CHECK (level >= 1),
    tiles_w INTEGER NOT NULL,
    tiles_h INTEGER NOT NULL,
    worker_move_speed DOUBLE PRECISION NOT NULL DEFAULT 5,
    work_duration_factor DOUBLE PRECISION NOT NULL DEFAULT 1,
    production_factor DOUBLE PRECISION NOT NULL DEFAULT 1,
    upgrade_cost JSONB NOT NULL DEFAULT '{}'::jsonb,
    -- Время работы строителя на объекте после доставки материалов (мс), переход на этот level (для level=1 не используется).
    upgrade_work_ms BIGINT NOT NULL DEFAULT 720000,
    -- Особые предметы на уровне: { "item_code": { "capacity": N, "craftMs": M } }
    special_items JSONB NOT NULL DEFAULT '{}'::jsonb,
    PRIMARY KEY (building_type, level)
);

ALTER TABLE building_level_row ADD COLUMN IF NOT EXISTS upgrade_work_ms BIGINT NOT NULL DEFAULT 720000;
ALTER TABLE building_level_row ADD COLUMN IF NOT EXISTS special_items JSONB NOT NULL DEFAULT '{}'::jsonb;

INSERT INTO building_type_max_level (building_type, max_level) VALUES
    ('lumberjack_hut', 5),
    ('lumberjack_hut_oak', 5),
    ('fisher_hut', 5),
    ('hunter_hut', 5),
    ('sand_digger_hut', 5),
    ('clay_miner_hut', 5),
    ('stone_mason_hut', 5),
    ('sawmill', 5),
    ('carpenter_shop', 5),
    ('builder_hut', 5),
    ('warehouse', 5),
    ('townhall', 10)
ON CONFLICT (building_type) DO NOTHING;

-- Уровни 1..N: upgrade_cost на строке L — цена перехода с L-1 на L (для L=1 пусто).
INSERT INTO building_level_row (building_type, level, tiles_w, tiles_h, worker_move_speed, work_duration_factor, production_factor, upgrade_cost)
SELECT * FROM (
    SELECT 'lumberjack_hut'::varchar AS bt, g.l, 4, 4,
           5.0 + (g.l - 1) * 0.35,
           GREATEST(0.38, 1.0 - (g.l - 1) * 0.11),
           1.0 + (g.l - 1) * 0.1,
           CASE WHEN g.l = 1 THEN '{}'::jsonb
                ELSE jsonb_build_object('wood', 6 * g.l * g.l, 'planks', 2 * g.l * g.l) END
    FROM generate_series(1, 5) AS g(l)
    UNION ALL
    SELECT 'lumberjack_hut_oak', g.l, 4, 4,
           5.0 + (g.l - 1) * 0.35,
           GREATEST(0.38, 1.0 - (g.l - 1) * 0.11),
           1.0 + (g.l - 1) * 0.1,
           CASE WHEN g.l = 1 THEN '{}'::jsonb
                ELSE jsonb_build_object('wood', 8 * g.l * g.l, 'planks', 3 * g.l * g.l) END
    FROM generate_series(1, 5) AS g(l)
    UNION ALL
    SELECT 'fisher_hut', g.l, 4, 4,
           5.0 + (g.l - 1) * 0.35,
           GREATEST(0.38, 1.0 - (g.l - 1) * 0.11),
           1.0 + (g.l - 1) * 0.1,
           CASE WHEN g.l = 1 THEN '{}'::jsonb
                ELSE jsonb_build_object('wood', 6 * g.l * g.l, 'planks', 2 * g.l * g.l) END
    FROM generate_series(1, 5) AS g(l)
    UNION ALL
    SELECT 'hunter_hut', g.l, 4, 4,
           5.0 + (g.l - 1) * 0.35,
           GREATEST(0.38, 1.0 - (g.l - 1) * 0.11),
           1.0 + (g.l - 1) * 0.1,
           CASE WHEN g.l = 1 THEN '{}'::jsonb
                ELSE jsonb_build_object('wood', 6 * g.l * g.l, 'planks', 2 * g.l * g.l) END
    FROM generate_series(1, 5) AS g(l)
    UNION ALL
    SELECT 'sand_digger_hut', g.l, 4, 4,
           5.0 + (g.l - 1) * 0.35,
           GREATEST(0.38, 1.0 - (g.l - 1) * 0.11),
           1.0 + (g.l - 1) * 0.1,
           CASE WHEN g.l = 1 THEN '{}'::jsonb
                ELSE jsonb_build_object('wood', 7 * g.l * g.l, 'planks', 3 * g.l * g.l) END
    FROM generate_series(1, 5) AS g(l)
    UNION ALL
    SELECT 'clay_miner_hut', g.l, 4, 4,
           5.0 + (g.l - 1) * 0.35,
           GREATEST(0.38, 1.0 - (g.l - 1) * 0.11),
           1.0 + (g.l - 1) * 0.1,
           CASE WHEN g.l = 1 THEN '{}'::jsonb
                ELSE jsonb_build_object('wood', 7 * g.l * g.l, 'planks', 3 * g.l * g.l) END
    FROM generate_series(1, 5) AS g(l)
    UNION ALL
    SELECT 'stone_mason_hut', g.l, 4, 4,
           5.0 + (g.l - 1) * 0.35,
           GREATEST(0.38, 1.0 - (g.l - 1) * 0.11),
           1.0 + (g.l - 1) * 0.1,
           CASE WHEN g.l = 1 THEN '{}'::jsonb
                ELSE jsonb_build_object('wood', 7 * g.l * g.l, 'planks', 3 * g.l * g.l) END
    FROM generate_series(1, 5) AS g(l)
    UNION ALL
    SELECT 'sawmill', g.l, 4, 4,
           5.0 + (g.l - 1) * 0.3,
           GREATEST(0.36, 1.0 - (g.l - 1) * 0.12),
           1.0 + (g.l - 1) * 0.12,
           CASE WHEN g.l = 1 THEN '{}'::jsonb
                ELSE jsonb_build_object('wood', 10 * g.l * g.l, 'planks', 8 * g.l * g.l) END
    FROM generate_series(1, 5) AS g(l)
    UNION ALL
    SELECT 'carpenter_shop', g.l, 6, 6,
           5.0 + (g.l - 1) * 0.3,
           GREATEST(0.36, 1.0 - (g.l - 1) * 0.12),
           1.0 + (g.l - 1) * 0.12,
           CASE WHEN g.l = 1 THEN '{}'::jsonb
                ELSE jsonb_build_object('wood', 12 * g.l * g.l, 'planks', 10 * g.l * g.l) END
    FROM generate_series(1, 5) AS g(l)
    UNION ALL
    SELECT 'builder_hut', g.l, 4, 4,
           5.0 + (g.l - 1) * 0.35,
           GREATEST(0.4, 1.0 - (g.l - 1) * 0.1),
           1.0 + (g.l - 1) * 0.08,
           CASE WHEN g.l = 1 THEN '{}'::jsonb
                ELSE jsonb_build_object('wood', 5 * g.l * g.l, 'planks', 2 * g.l * g.l) END
    FROM generate_series(1, 5) AS g(l)
    UNION ALL
    SELECT 'warehouse', g.l, 4, 6,
           5.0 + (g.l - 1) * 0.35,
           GREATEST(0.4, 1.0 - (g.l - 1) * 0.1),
           1.0 + (g.l - 1) * 0.08,
           CASE WHEN g.l = 1 THEN '{}'::jsonb
                ELSE jsonb_build_object('wood', 15 * g.l * g.l, 'planks', 10 * g.l * g.l) END
    FROM generate_series(1, 5) AS g(l)
    UNION ALL
    SELECT 'townhall', g.l, 7, 12,
           5.0 + (g.l - 1) * 0.25,
           GREATEST(0.32, 1.0 - (g.l - 1) * 0.07),
           1.0 + (g.l - 1) * 0.06,
           CASE WHEN g.l = 1 THEN '{}'::jsonb
                ELSE jsonb_build_object(
                    'wood', 20 * g.l * g.l,
                    'planks', 15 * g.l * g.l,
                    'stone', 5 * g.l * g.l
                ) END
    FROM generate_series(1, 10) AS g(l)
) AS t(building_type, level, tiles_w, tiles_h, worker_move_speed, work_duration_factor, production_factor, upgrade_cost)
ON CONFLICT (building_type, level) DO NOTHING;
