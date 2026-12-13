// Загрузка и кэш спрайтов зданий для изометрии
const BUILDING_SPRITES = {};
const SPRITE_PATHS = {
    lumberjack_hut: 'images/buildings/lumberjack/lumberjack_house.png',
    sawmill: 'images/buildings/sawmill/sawmill.png',
    mill: 'images/buildings/sawmill/sawmill.png',
    bakery: 'images/buildings/sawmill/sawmill.png',
    charcoal_burner_hut: 'images/buildings/clay_mixer/clay_mixer_house.png',
    copper_smeltery: 'images/buildings/mine/mine.png',
    tin_smeltery: 'images/buildings/mine/mine.png',
    bronze_smeltery: 'images/buildings/mine/mine.png',
    bronze_forge: 'images/buildings/mine/mine.png',
    bronze_weapons_workshop: 'images/buildings/sawmill/sawmill.png',
    boilermaker_hut: 'images/buildings/clay_mixer/clay_mixer_house.png',
    pig_farm: 'images/buildings/sawmill/sawmill.png',
    butcher_shop: 'images/buildings/sawmill/sawmill.png',
    sausage_factory: 'images/buildings/sawmill/sawmill.png',
    tannery: 'images/buildings/sawmill/sawmill.png',
    flax_workshop: 'images/buildings/sawmill/sawmill.png',
    spinning_workshop: 'images/buildings/sawmill/sawmill.png',
    paper_factory: 'images/buildings/sawmill/sawmill.png',
    book_workshop: 'images/buildings/sawmill/sawmill.png',
    armor_workshop: 'images/buildings/sawmill/sawmill.png',
    warehouse: 'images/buildings/warehouse.png',
    warehouse_small: 'images/buildings/warehouse/warehouse.png',
    carpenter_shop: 'images/buildings/carpenter_shop.png',
    carpenter_shop_v2: 'images/buildings/carpenter_shop.png',
    pottery_shop: 'images/buildings/carpenter_shop.png',
    universal_workshop: 'images/buildings/carpenter_shop.png',
    forest: 'images/buildings/forest-tile-1x1-v2.svg',
    oak_forest: 'images/buildings/oak-forest-tile-1x1.svg',
    fish_school: 'images/buildings/fish-school-tile.svg',
    well: 'images/buildings/kolodec/kolodec.png',
    fisher_hut: 'images/buildings/lumberjack_hut.png',
    wild_animals: 'images/buildings/wild-animals-tile.svg',
    hunter_hut: 'images/buildings/lumberjack_hut.png',
    sand_deposit: 'images/buildings/sand-deposit-tile.svg',
    sand_quarry: 'images/buildings/sand_quarry/sand_quarry.png',
    sand_digger_hut: 'images/buildings/lumberjack_hut.png',
    clay_deposit: 'images/buildings/clay-deposit-tile.svg',
    clay_quarry: 'images/buildings/clay_quarry/clay_quarry.png',
    clay_miner_hut: 'images/buildings/clay_mixer/clay_mixer_house.png',
    stone_deposit: 'images/buildings/stone-deposit-tile.svg',
    stone_quarry: 'images/buildings/quarry/quarry.png',
    stone_mason_hut: 'images/buildings/lumberjack_hut.png',
    copper_deposit: 'images/buildings/clay-deposit-tile.svg',
    copper_mine: 'images/buildings/mine/mine.png',
    tin_deposit: 'images/buildings/stone-deposit-tile.svg',
    tin_mine: 'images/buildings/mine/mine.png',
    residential_house: 'images/buildings/sand-quarry-2x2.svg',
    townhall: 'images/buildings/townhall.svg',
    builder_hut: 'images/buildings/builder_hut.png',
    oak_lumberjack_hut: 'images/buildings/lumberjack/lumberjack_house.png',
    drovosek_hut: 'images/buildings/lumberjack/lumberjack_house.png',
    lumberjack_hut_oak: 'images/buildings/lumberjack/lumberjack_house.png',
    forester_hut: 'images/buildings/forester/forester_house.png',
    forester_hut_oak: 'images/buildings/forester/forester_house.png',
    wheat_field: 'images/buildings/wheat_field.svg',
    flax_field: 'images/buildings/wheat_field.svg',
    farm: 'images/buildings/lumberjack_hut.png'
};

/** Рисовать без растягивания под слот 2:1 — сохранять пропорции PNG внутри изометрического прямоугольника. */
const BUILDING_SPRITES_PRESERVE_ASPECT = new Set([
    'lumberjack_hut',
    'oak_lumberjack_hut',
    'drovosek_hut',
    'lumberjack_hut_oak',
    'well',
    'warehouse_small',
    'sand_quarry',
    'stone_quarry',
    'copper_mine',
    'tin_mine',
    'clay_quarry',
    'sawmill',
    'mill',
    'bakery',
    'charcoal_burner_hut',
    'copper_smeltery',
    'tin_smeltery',
    'bronze_smeltery',
    'bronze_forge',
    'boilermaker_hut',
    'pig_farm',
    'butcher_shop',
    'sausage_factory',
    'tannery',
    'flax_workshop',
    'forester_hut',
    'forester_hut_oak',
    'clay_miner_hut',
]);

/** Доп. масштаб поверх вписывания в слот (1 = строго внутри screenW×screenH). */
const BUILDING_SPRITE_VISUAL_SCALE = {
    lumberjack_hut: 1,
    oak_lumberjack_hut: 1,
    drovosek_hut: 1,
    lumberjack_hut_oak: 1,
    well: 1,
    warehouse_small: 1,
    sand_quarry: 1,
    stone_quarry: 1,
    copper_mine: 1,
    tin_mine: 1,
    clay_quarry: 1,
    sawmill: 1,
    mill: 1,
    bakery: 1,
    charcoal_burner_hut: 1,
    forester_hut: 1,
    forester_hut_oak: 1,
    clay_miner_hut: 1,
};

/**
 * Непрозрачный прямоугольник в PNG (пиксели): масштаб и якорь к клеткам от него.
 * Проанализировано: images/buildings/lumberjack/lumberjack_house.png, 500×500, альфа bbox.
 */
const BUILDING_SPRITE_FIT_CONTENT_BBOX = {
    lumberjack_hut: [15, 300, 470, 300],
    oak_lumberjack_hut: [15, 300, 470, 300],
    drovosek_hut: [53, 31, 455, 409],
    lumberjack_hut_oak: [15, 300, 470, 300],
    well: [50, -10, 455, 230],
    warehouse_small: [95, 50, 410, 285],
    sand_quarry: [130, 95, 380, 255],
    stone_quarry: [80, 70, 430, 225],
    copper_mine: [95, 105, 425, 235],
    tin_mine: [95, 105, 425, 235],
    clay_quarry: [80, 90, 410, 245],
    sawmill: [90, 80, 390, 305],
    mill: [90, 80, 390, 305],
    bakery: [90, 80, 390, 305],
    charcoal_burner_hut: [130, 65, 440, 350],
    copper_smeltery: [95, 105, 425, 235],
    tin_smeltery: [95, 105, 425, 235],
    bronze_smeltery: [95, 105, 425, 235],
    bronze_forge: [95, 105, 425, 235],
    boilermaker_hut: [130, 65, 440, 350],
    pig_farm: [90, 80, 390, 305],
    butcher_shop: [90, 80, 390, 305],
    sausage_factory: [90, 80, 390, 305],
    tannery: [90, 80, 390, 305],
    flax_workshop: [90, 80, 390, 305],
    spinning_workshop: [90, 80, 390, 305],
    paper_factory: [90, 80, 390, 305],
    book_workshop: [90, 80, 390, 305],
    armor_workshop: [90, 80, 390, 305],
    bronze_weapons_workshop: [90, 80, 390, 305],
    forester_hut: [160, 90, 470, 375],
    forester_hut_oak: [160, 90, 470, 375],
    clay_miner_hut: [130, 65, 440, 350],
};
// left, top, right, bottom

/** Ключ спрайта: малый склад — warehouse_small, остальные склады — warehouse. */
function getBuildingSpriteKey(building) {
    if (!building) return '';
    const t = building.type;
    if (t === 'warehouse_small') return 'warehouse_small';
    if (t === 'warehouse' && building.warehouseType && building.warehouseType.kind === 'small') {
        return 'warehouse_small';
    }
    return t;
}

function loadBuildingSprites() {
    return Promise.all(
        Object.entries(SPRITE_PATHS).map(([type, path]) =>
            new Promise((resolve) => {
                const img = new Image();
                img.onload = () => { BUILDING_SPRITES[type] = img; resolve(); };
                img.onerror = () => { console.warn('Sprite not found:', path); resolve(); };
                img.src = path;
            })
        )
    );
}

function getBuildingSprite(type) {
    return BUILDING_SPRITES[type] || null;
}

function drawBuildingSprite(ctx, building) {
    if (typeof isometricView === 'undefined' || !isometricView) return false;
    const spriteKey = getBuildingSpriteKey(building);
    const img = getBuildingSprite(spriteKey);
    if (!img || !img.complete) return false;
    // Размер «слота» на экране: getBuildingPixelSize → CONFIG.BUILDING_TILES × NAV_CELL (см. NavGrid.js).
    const size = getBuildingPixelSize(spriteKey === 'warehouse_small' ? 'warehouse' : building);
    // Центр картинки = мир.координаты здания → экран (см. worldToScreenWithCamera в game / изометрия).
    const screen = typeof worldToScreenWithCamera === 'function'
        ? worldToScreenWithCamera(building.position.x, building.position.y)
        : { x: building.position.x, y: building.position.y };
    const scale = (typeof cameraScale !== 'undefined') ? cameraScale : 1;
    // Слот на экране для изометрии (одинаково для всех зданий).
    const screenW = (size.w + size.h) / 2 * scale;
    const screenH = (size.w + size.h) / 4 * scale;
    const visualScale = BUILDING_SPRITE_VISUAL_SCALE[spriteKey] ?? 1;
    const iw = img.naturalWidth;
    const ih = img.naturalHeight;
    let dw;
    let dh;
    const contentBb = BUILDING_SPRITE_FIT_CONTENT_BBOX[spriteKey];
    if (BUILDING_SPRITES_PRESERVE_ASPECT.has(spriteKey) && iw > 0 && ih > 0) {
        let cw = iw;
        let ch = ih;
        if (Array.isArray(contentBb) && contentBb.length === 4) {
            cw = Math.max(1, contentBb[2] - contentBb[0]);
            ch = Math.max(1, contentBb[3] - contentBb[1]);
        }
        // Один масштаб: «дом» (bbox) вписывается в слот сетки, пропорции PNG не меняются.
        const uniformScale = Math.min(screenW / cw, screenH / ch) * visualScale;
        dw = iw * uniformScale;
        dh = ih * uniformScale;
    } else {
        dw = screenW * visualScale;
        dh = screenH * visualScale;
    }
    let nx = 0.5;
    let ny = 0.5;
    if (Array.isArray(contentBb) && contentBb.length === 4 && iw > 0 && ih > 0) {
        nx = (contentBb[0] + contentBb[2]) / 2 / iw;
        ny = contentBb[3] / ih;
    }
    const destX = screen.x - nx * dw;
    const destY = screen.y - ny * dh;
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.drawImage(img, destX, destY, dw, dh);
    ctx.restore();
    return true;
}
window.drawBuildingSprite = drawBuildingSprite;
