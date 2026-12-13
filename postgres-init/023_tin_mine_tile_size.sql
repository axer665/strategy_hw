-- Оловянная шахта: запись в каталог уровней (аналог copper_mine из 017, размер следа 5×5 как CONFIG.BUILDING_TILES / 022).

INSERT INTO building_type_max_level (building_type, max_level) VALUES ('tin_mine', 5)
ON CONFLICT (building_type) DO NOTHING;

INSERT INTO building_level_row (
    building_type, level, tiles_w, tiles_h,
    worker_move_speed, work_duration_factor, production_factor,
    upgrade_cost, upgrade_work_ms, special_items, grade
) VALUES
    ('tin_mine', 1, 5, 5, 5.0, 1.0, 1.0, '{}'::jsonb, 0, '{}'::jsonb, 2),
    ('tin_mine', 2, 5, 5, 5.35, 0.89, 1.1, '{"wood":32,"planks":16,"stone":12}'::jsonb, 720000, '{}'::jsonb, 2),
    ('tin_mine', 3, 5, 5, 5.7, 0.78, 1.2, '{"wood":72,"planks":36,"stone":27}'::jsonb, 720000, '{}'::jsonb, 2),
    ('tin_mine', 4, 5, 5, 6.05, 0.67, 1.3, '{"wood":128,"planks":64,"stone":48}'::jsonb, 720000, '{}'::jsonb, 2),
    ('tin_mine', 5, 5, 5, 6.4, 0.56, 1.4, '{"wood":200,"planks":100,"stone":75}'::jsonb, 720000, '{}'::jsonb, 2)
ON CONFLICT (building_type, level) DO UPDATE SET
    tiles_w = EXCLUDED.tiles_w,
    tiles_h = EXCLUDED.tiles_h,
    grade = EXCLUDED.grade,
    worker_move_speed = EXCLUDED.worker_move_speed,
    work_duration_factor = EXCLUDED.work_duration_factor,
    production_factor = EXCLUDED.production_factor,
    upgrade_cost = EXCLUDED.upgrade_cost,
    upgrade_work_ms = EXCLUDED.upgrade_work_ms,
    special_items = EXCLUDED.special_items;
