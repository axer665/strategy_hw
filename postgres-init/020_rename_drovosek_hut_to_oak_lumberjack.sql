-- Переименование building_type: drovosek_hut → oak_lumberjack_hut (уже накатанный 018 с прежним именем).
UPDATE building_type_max_level SET building_type = 'oak_lumberjack_hut' WHERE building_type = 'drovosek_hut';
UPDATE building_level_row SET building_type = 'oak_lumberjack_hut' WHERE building_type = 'drovosek_hut';
