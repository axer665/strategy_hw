-- Прядильная мастерская: грейд II в UI «Постройки» (вкладка «Грейд II»).
-- След 5×5 как CONFIG.BUILDING_TILES.spinning_workshop.

INSERT INTO building_type_max_level (building_type, max_level) VALUES
    ('spinning_workshop', 1)
ON CONFLICT (building_type) DO NOTHING;

INSERT INTO building_level_row (
    building_type, level, tiles_w, tiles_h,
    worker_move_speed, work_duration_factor, production_factor,
    upgrade_cost, upgrade_work_ms, special_items, grade
) VALUES
    ('spinning_workshop', 1, 5, 5, 5.0, 1.0, 1.0, '{}'::jsonb, 0, '{}'::jsonb, 2)
ON CONFLICT (building_type, level) DO UPDATE SET
    tiles_w = EXCLUDED.tiles_w,
    tiles_h = EXCLUDED.tiles_h,
    grade = EXCLUDED.grade,
    worker_move_speed = EXCLUDED.worker_move_speed,
    work_duration_factor = EXCLUDED.work_duration_factor,
    production_factor = EXCLUDED.production_factor;
