-- Если ранее в 014 ошибочно задали tavern как 4×5: вернуть харчевню 4×4 и зафиксировать specialists_hall 4×5 в каталоге.
UPDATE building_level_row SET tiles_w = 4, tiles_h = 4
WHERE building_type = 'tavern' AND level = 1;

INSERT INTO building_type_max_level (building_type, max_level) VALUES ('specialists_hall', 1)
ON CONFLICT (building_type) DO UPDATE SET max_level = EXCLUDED.max_level;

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
