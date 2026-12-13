-- Длительность работы строителя после доставки материалов (мс) на переход к данному level.
-- Выполняется после 007; на существующих БД добавляет столбец при необходимости.

ALTER TABLE building_level_row ADD COLUMN IF NOT EXISTS upgrade_work_ms BIGINT NOT NULL DEFAULT 720000;

UPDATE building_level_row SET upgrade_work_ms = 0 WHERE level <= 1;

UPDATE building_level_row SET upgrade_work_ms = (
    420000
    + (level * level * 55000)
    + CASE building_type
        WHEN 'townhall' THEN 500000 + level * 120000
        WHEN 'warehouse' THEN 320000
        WHEN 'carpenter_shop' THEN 300000
        WHEN 'sawmill' THEN 260000
        WHEN 'builder_hut' THEN 100000
        ELSE 90000
    END
)::bigint
WHERE level >= 2;
