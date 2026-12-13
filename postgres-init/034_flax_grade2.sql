-- Поле льна и сборочная льна: грейд II в UI «Постройки» (вкладка «Грейд II»).
-- След 2×2 (поле) и 5×5 (сборочная) как CONFIG.BUILDING_TILES.

INSERT INTO building_type_max_level (building_type, max_level) VALUES
    ('flax_field', 1),
    ('flax_workshop', 1)
ON CONFLICT (building_type) DO NOTHING;

INSERT INTO building_level_row (
    building_type, level, tiles_w, tiles_h,
    worker_move_speed, work_duration_factor, production_factor,
    upgrade_cost, upgrade_work_ms, special_items, grade
) VALUES
    ('flax_field', 1, 2, 2, 5.0, 1.0, 1.0, '{}'::jsonb, 0, '{}'::jsonb, 2),
    ('flax_workshop', 1, 5, 5, 5.0, 1.0, 1.0, '{}'::jsonb, 0, '{}'::jsonb, 2)
ON CONFLICT (building_type, level) DO UPDATE SET
    tiles_w = EXCLUDED.tiles_w,
    tiles_h = EXCLUDED.tiles_h,
    grade = EXCLUDED.grade,
    worker_move_speed = EXCLUDED.worker_move_speed,
    work_duration_factor = EXCLUDED.work_duration_factor,
    production_factor = EXCLUDED.production_factor;
