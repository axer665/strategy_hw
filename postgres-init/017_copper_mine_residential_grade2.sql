-- Медная шахта и жилой дом: грейд II в каталоге построек (вкладка «Грейд II»).
-- Размеры как в CONFIG.BUILDING_TILES: copper_mine 2×2, residential_house 4×4.

INSERT INTO building_type_max_level (building_type, max_level) VALUES
    ('copper_mine', 5),
    ('residential_house', 5)
ON CONFLICT (building_type) DO NOTHING;

-- Уровни 1..5 (как у домов добычи); грейд 2 на всех строках для UI.
INSERT INTO building_level_row (
    building_type, level, tiles_w, tiles_h,
    worker_move_speed, work_duration_factor, production_factor,
    upgrade_cost, upgrade_work_ms, special_items, grade
) VALUES
    ('copper_mine', 1, 2, 2, 5.0, 1.0, 1.0, '{}'::jsonb, 0, '{}'::jsonb, 2),
    ('copper_mine', 2, 2, 2, 5.35, 0.89, 1.1, '{"wood":32,"planks":16,"stone":12}'::jsonb, 720000, '{}'::jsonb, 2),
    ('copper_mine', 3, 2, 2, 5.7, 0.78, 1.2, '{"wood":72,"planks":36,"stone":27}'::jsonb, 720000, '{}'::jsonb, 2),
    ('copper_mine', 4, 2, 2, 6.05, 0.67, 1.3, '{"wood":128,"planks":64,"stone":48}'::jsonb, 720000, '{}'::jsonb, 2),
    ('copper_mine', 5, 2, 2, 6.4, 0.56, 1.4, '{"wood":200,"planks":100,"stone":75}'::jsonb, 720000, '{}'::jsonb, 2),
    ('residential_house', 1, 4, 4, 5.0, 1.0, 1.0, '{}'::jsonb, 0, '{}'::jsonb, 2),
    ('residential_house', 2, 4, 4, 5.35, 0.89, 1.1, '{"wood":40,"planks":24,"stone":16}'::jsonb, 720000, '{}'::jsonb, 2),
    ('residential_house', 3, 4, 4, 5.7, 0.78, 1.2, '{"wood":90,"planks":54,"stone":36}'::jsonb, 720000, '{}'::jsonb, 2),
    ('residential_house', 4, 4, 4, 6.05, 0.67, 1.3, '{"wood":160,"planks":96,"stone":64}'::jsonb, 720000, '{}'::jsonb, 2),
    ('residential_house', 5, 4, 4, 6.4, 0.56, 1.4, '{"wood":250,"planks":150,"stone":100}'::jsonb, 720000, '{}'::jsonb, 2)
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
