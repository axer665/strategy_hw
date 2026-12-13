-- Синхронизация tiles_w / tiles_h в building_level_row с актуальными следами зданий (как CONFIG.BUILDING_TILES).
-- Клиент в getBuildingTiles сначала берёт размер из каталога уровней (GET /api/game/building-level-config).

-- Ратуша 6×9 (все уровни)
UPDATE building_level_row SET tiles_w = 6, tiles_h = 9 WHERE building_type = 'townhall';

-- Пшеничное поле 2×2
UPDATE building_level_row SET tiles_w = 2, tiles_h = 2 WHERE building_type = 'wheat_field';

-- Поле льна 2×2
UPDATE building_level_row SET tiles_w = 2, tiles_h = 2 WHERE building_type = 'flax_field';

-- Ферма и прочие постройки 5×5 (кроме уже обработанных townhall / wheat_field / карьеров ниже)
UPDATE building_level_row SET tiles_w = 5, tiles_h = 5
WHERE building_type IN (
    'lumberjack_hut',
    'lumberjack_hut_oak',
    'oak_lumberjack_hut',
    'fisher_hut',
    'hunter_hut',
    'sand_digger_hut',
    'clay_miner_hut',
    'stone_mason_hut',
    'sawmill',
    'carpenter_shop',
    'carpenter_shop_v2',
    'builder_hut',
    'warehouse',
    'forester_hut',
    'forester_hut_oak',
    'tavern',
    'specialists_hall',
    'farm',
    'mill',
    'bakery',
    'charcoal_burner_hut',
    'copper_smeltery',
    'tin_smeltery',
    'bronze_smeltery',
    'boilermaker_hut',
    'pig_farm',
    'butcher_shop',
    'sausage_factory',
    'tannery',
    'flax_workshop',
    'spinning_workshop',
    'paper_factory',
    'book_workshop',
    'armor_workshop',
    'bronze_forge',
    'bronze_weapons_workshop',
    'copper_mine',
    'tin_mine',
    'residential_house'
);

-- Карьеры 3×3 (если строки есть в каталоге)
UPDATE building_level_row SET tiles_w = 3, tiles_h = 3
WHERE building_type IN ('sand_quarry', 'clay_quarry', 'stone_quarry');
