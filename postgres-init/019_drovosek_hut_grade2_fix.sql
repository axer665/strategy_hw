-- Совместимость: старое имя типа в 018 (drovosek_hut) — грейд II.
UPDATE building_level_row SET grade = 2 WHERE building_type IN ('drovosek_hut', 'oak_lumberjack_hut');
