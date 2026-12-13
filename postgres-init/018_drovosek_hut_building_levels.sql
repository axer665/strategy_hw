-- Дом лесоруба дуба: building_type `oak_lumberjack_hut` (в коде — OakLumberjackHut), уровни с `lumberjack_hut_oak`.
-- Грейд II: вкладка «Грейд II» в панели построек (getBuildingGradeForType смотрит grade на level=1).

INSERT INTO building_type_max_level (building_type, max_level) VALUES ('oak_lumberjack_hut', 5)
ON CONFLICT (building_type) DO NOTHING;

INSERT INTO building_level_row (
    building_type, level, tiles_w, tiles_h,
    worker_move_speed, work_duration_factor, production_factor,
    upgrade_cost, upgrade_work_ms, special_items, grade
)
SELECT
    'oak_lumberjack_hut',
    level, tiles_w, tiles_h,
    worker_move_speed, work_duration_factor, production_factor,
    upgrade_cost, upgrade_work_ms, special_items,
    2
FROM building_level_row
WHERE building_type = 'lumberjack_hut_oak'
ON CONFLICT (building_type, level) DO UPDATE SET
    grade = EXCLUDED.grade,
    tiles_w = EXCLUDED.tiles_w,
    tiles_h = EXCLUDED.tiles_h,
    worker_move_speed = EXCLUDED.worker_move_speed,
    work_duration_factor = EXCLUDED.work_duration_factor,
    production_factor = EXCLUDED.production_factor,
    upgrade_cost = EXCLUDED.upgrade_cost,
    upgrade_work_ms = EXCLUDED.upgrade_work_ms,
    special_items = EXCLUDED.special_items;
