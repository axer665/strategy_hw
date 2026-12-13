-- Медная и оловянная шахта: след 3×3 (как карьеры), синхронно с CONFIG.BUILDING_TILES.

UPDATE building_level_row SET tiles_w = 3, tiles_h = 3
WHERE building_type IN ('copper_mine', 'tin_mine');
