-- Оружейная мастерская (бронза): грейд II в UI «Постройки» (вкладка «Грейд II»).
-- След 5×5 как CONFIG.BUILDING_TILES.bronze_weapons_workshop.

INSERT INTO building_type_max_level (building_type, max_level) VALUES
    ('bronze_weapons_workshop', 1)
ON CONFLICT (building_type) DO NOTHING;

INSERT INTO building_level_row (
    building_type, level, tiles_w, tiles_h,
    worker_move_speed, work_duration_factor, production_factor,
    upgrade_cost, upgrade_work_ms, special_items, grade
) VALUES
    ('bronze_weapons_workshop', 1, 5, 5, 5.0, 1.0, 1.0, '{}'::jsonb, 0, '{}'::jsonb, 2)
ON CONFLICT (building_type, level) DO UPDATE SET
    tiles_w = EXCLUDED.tiles_w,
    tiles_h = EXCLUDED.tiles_h,
    grade = EXCLUDED.grade,
    worker_move_speed = EXCLUDED.worker_move_speed,
    work_duration_factor = EXCLUDED.work_duration_factor,
    production_factor = EXCLUDED.production_factor;

-- Миграция с ошибочного типа copper_weapons_workshop (если уже применяли старый 040)
DELETE FROM building_level_row WHERE building_type = 'copper_weapons_workshop';
DELETE FROM building_type_max_level WHERE building_type = 'copper_weapons_workshop';
