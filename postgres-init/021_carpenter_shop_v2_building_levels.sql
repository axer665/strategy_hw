-- Столярная мастерская v2: те же уровни/грейд/6×6, что у carpenter_shop.

INSERT INTO building_type_max_level (building_type, max_level) VALUES ('carpenter_shop_v2', 5)
ON CONFLICT (building_type) DO NOTHING;

INSERT INTO building_level_row (
    building_type, level, tiles_w, tiles_h,
    worker_move_speed, work_duration_factor, production_factor,
    upgrade_cost, upgrade_work_ms, special_items, grade
)
SELECT
    'carpenter_shop_v2',
    level, tiles_w, tiles_h,
    worker_move_speed, work_duration_factor, production_factor,
    upgrade_cost, upgrade_work_ms, special_items, grade
FROM building_level_row
WHERE building_type = 'carpenter_shop'
ON CONFLICT (building_type, level) DO UPDATE SET
    tiles_w = EXCLUDED.tiles_w,
    tiles_h = EXCLUDED.tiles_h,
    worker_move_speed = EXCLUDED.worker_move_speed,
    work_duration_factor = EXCLUDED.work_duration_factor,
    production_factor = EXCLUDED.production_factor,
    upgrade_cost = EXCLUDED.upgrade_cost,
    upgrade_work_ms = EXCLUDED.upgrade_work_ms,
    special_items = EXCLUDED.special_items,
    grade = EXCLUDED.grade;
