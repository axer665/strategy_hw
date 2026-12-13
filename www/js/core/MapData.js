// Загрузка и хранение карты из JSON
/**
 * Пока без текстуры grass.png — обычная заливка в drawMapTiles (#3d5a3d).
 * Вернуть PNG: раскомментировать два больших блока ниже, удалить заглушку ensureGrassLandScreenTileCache,
 * восстановить второй проход в drawMapTiles и вызов getGrassLandTileImage() в loadMap.
 */
/*
const GRASS_TILE_ROTATION_EXTRA = Math.PI / 4 - Math.atan(3.5);
const GRASS_LAND_TILE_SRC = 'images/grass.png';
let grassLandTileImage = null;
function getGrassLandTileImage() {
    if (!grassLandTileImage) {
        grassLandTileImage = new Image();
        grassLandTileImage.onload = () => { invalidateGrassLandScreenTileCache(); };
        grassLandTileImage.src = GRASS_LAND_TILE_SRC;
    }
    return grassLandTileImage;
}
function ensureGrassLandScreenTileCache() {
    const img = getGrassLandTileImage();
    if (!img.complete || img.naturalWidth <= 0 || typeof worldToScreenWithCamera !== 'function') {
        return null;
    }
    const sc = typeof cameraScale === 'number' ? cameraScale : 1;
    if (grassLandScreenTileCache && grassLandScreenTileCache.cameraScale === sc) {
        return grassLandScreenTileCache;
    }
    const navCell = 25;
    const pTL = worldToScreenWithCamera(0, 0);
    const pTR = worldToScreenWithCamera(navCell, 0);
    const pBL = worldToScreenWithCamera(0, navCell);
    const pBR = worldToScreenWithCamera(navCell, navCell);
    const iw = img.naturalWidth;
    const ih = img.naturalHeight;
    const cx = (pTL.x + pTR.x + pBR.x + pBL.x - 5) / 4;
    const cy = (pTL.y + pTR.y + pBR.y + pBL.y - 5) / 4;
    const rCell = Math.max(
        Math.hypot(pTL.x - cx, pTL.y - cy),
        Math.hypot(pTR.x - cx, pTR.y - cy),
        Math.hypot(pBR.x - cx, pBR.y - cy),
        Math.hypot(pBL.x - cx, pBL.y - cy)
    );
    const texHalfW = iw / 2;
    const s = texHalfW > 0 ? rCell / texHalfW : 1;
    const ang = Math.atan2(pTR.y - pTL.y, pTR.x - pTL.x);
    const rot = (ang + GRASS_TILE_ROTATION_EXTRA);
    const c = Math.cos(rot);
    const si = Math.sin(rot);
    const hw = (iw * s) / 2;
    const hh = (ih * s) / 2;
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    for (const lx of [-hw, hw]) {
        for (const ly of [-hh, hh]) {
            const sx = lx * c - ly * si + cx;
            const sy = lx * si + ly * c + cy;
            minX = Math.min(minX, sx);
            minY = Math.min(minY, sy);
            maxX = Math.max(maxX, sx);
            maxY = Math.max(maxY, sy);
        }
    }
    const pad = 2;
    const cw = Math.ceil(maxX - minX + pad * 2);
    const ch = Math.ceil(maxY - minY + pad * 2);
    const cvs = document.createElement('canvas');
    cvs.width = cw;
    cvs.height = ch;
    const g = cvs.getContext('2d', { alpha: true });
    if (g && 'imageSmoothingEnabled' in g) g.imageSmoothingEnabled = true;
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.translate(pad - minX, pad - minY);
    g.translate(cx, cy);
    g.rotate(rot);
    g.scale(s, s);
    g.drawImage(img, -iw / 2, -ih / 2);
    const acx = cx - minX + pad;
    const acy = cy - minY + pad;
    grassLandScreenTileCache = { cameraScale: sc, canvas: cvs, cw, ch, acx, acy };
    return grassLandScreenTileCache;
}

/** @type {{ cameraScale: number, canvas: HTMLCanvasElement, cw: number, ch: number, acx: number, acy: number } | null} */
let grassLandScreenTileCache = null;

function invalidateGrassLandScreenTileCache() {
    grassLandScreenTileCache = null;
}

function ensureGrassLandScreenTileCache() {
    return null;
}

function isPlainLandGrassCell(col, row) {
    if (!isMapTileValid(col, row)) return false;
    const biome = mapBiomes ? mapBiomes[`${col},${row}`] : null;
    if (biome === 'water') return false;
    if (mapBiomes) {
        if (biome === 'forest' || biome === 'mountain' || biome === 'beach' || biome === 'clay' || biome === 'stone') {
            return false;
        }
    }
    return true;
}

/*
function drawPlainLandTileInScreenSpace(ctx, col, row, navCell) {
    const img = getGrassLandTileImage();
    const x0 = col * navCell;
    const y0 = row * navCell;
    if (!img.complete || img.naturalWidth <= 0 || typeof worldToScreenWithCamera !== 'function') {
        return;
    }
    const x1 = x0 + navCell;
    const y1 = y0 + navCell;
    const pTL = worldToScreenWithCamera(x0, y0);
    const pTR = worldToScreenWithCamera(x1, y0);
    const pBL = worldToScreenWithCamera(x0, y1);
    const pBR = worldToScreenWithCamera(x1, y1);
    const cx = (pTL.x + pTR.x + pBR.x + pBL.x) / 4;
    const cy = (pTL.y + pTR.y + pBR.y + pBL.y) / 4;
    const cache = grassLandScreenTileCache;
    if (!cache) return;
    ctx.fillStyle = '#3d5a3d';
    ctx.beginPath();
    ctx.moveTo(pTL.x, pTL.y);
    ctx.lineTo(pTR.x, pTR.y);
    ctx.lineTo(pBR.x, pBR.y);
    ctx.lineTo(pBL.x, pBL.y);
    ctx.closePath();
    ctx.fill();
    ctx.drawImage(cache.canvas, cx - cache.acx, cy - cache.acy);
}
*/

let mapTiles = null;
let mapBiomes = null;
/** Цвета тайлов — из data/map-biome-palette.json (тот же источник, что экспорт PNG). */
let mapBiomePalette = null;
const DEFAULT_MAP_BIOME_PALETTE = {
    water: '#1998d9',
    forest: '#2f8f3f',
    mountain: '#6f6f73',
    beach: '#d9c26e',
    clay: '#a0522d',
    stone: '#757575',
    land: '#3d5a3d',
    void: '#0f1822'
};
let mapEditSession = null;
var mapWidth = 48;
var mapHeight = 48;
let contentBoundsCache = null;

function mapBiomeColor(biome) {
    const key = biome || 'land';
    if (mapBiomePalette && typeof mapBiomePalette[key] === 'string') {
        return mapBiomePalette[key];
    }
    return DEFAULT_MAP_BIOME_PALETTE[key] || DEFAULT_MAP_BIOME_PALETTE.land;
}

async function loadMap(url = 'data/map.json') {
    const res = await fetch(url);
    const data = await res.json();
    mapWidth = data.width;
    mapHeight = data.height;
    contentBoundsCache = null;
    contentBoundsIsometricCache = null;

    if (data.chunkSize) {
        const chunkSize = data.chunkSize;
        const chunksX = Math.ceil(mapWidth / chunkSize);
        const chunksY = Math.ceil(mapHeight / chunkSize);
        const baseUrl = url.replace(/[^/]+$/, 'chunks/');
        const chunkPromises = [];
        for (let cy = 0; cy < chunksY; cy++) {
            for (let cx = 0; cx < chunksX; cx++) {
                chunkPromises.push(
                    fetch(baseUrl + cx + '_' + cy + '.json').then(r => r.json())
                        .then(chunk => ({ cx: chunk.cx, cy: chunk.cy, tiles: chunk.tiles }))
                );
            }
        }
        const chunks = await Promise.all(chunkPromises);
        mapTiles = [];
        for (let r = 0; r < mapHeight; r++) mapTiles[r] = [];
        for (const c of chunks) {
            const startRow = c.cy * chunkSize, startCol = c.cx * chunkSize;
            for (let dr = 0; dr < c.tiles.length; dr++) {
                const row = startRow + dr;
                for (let dc = 0; dc < (c.tiles[dr]?.length ?? 0); dc++) {
                    const col = startCol + dc;
                    if (row < mapHeight && col < mapWidth) mapTiles[row][col] = c.tiles[dr][dc];
                }
            }
        }
    } else {
        mapTiles = data.tiles;
        mapHeight = mapHeight || mapTiles.length;
        mapWidth = mapWidth || (mapTiles[0]?.length ?? 0);
    }

    if (typeof updateNavGridSize === 'function') updateNavGridSize(mapWidth, mapHeight);
    if (typeof invalidateMinimapCache === 'function') invalidateMinimapCache();

    // Optional biome overlay layer
    mapBiomes = null;
    try {
        const bRes = await fetch('data/biomes.json');
        if (bRes.ok) {
            const bData = await bRes.json();
            if (bData && typeof bData === 'object' && bData.biomeByCell) {
                mapBiomes = bData.biomeByCell;
            }
        }
    } catch (_) {
        mapBiomes = null;
    }
    try {
        const pRes = await fetch('data/map-biome-palette.json');
        if (pRes.ok) {
            const pData = await pRes.json();
            mapBiomePalette = pData && typeof pData === 'object' ? pData : null;
        } else {
            mapBiomePalette = null;
        }
    } catch (_) {
        mapBiomePalette = null;
    }

    // getGrassLandTileImage();

    return { mapTiles, mapWidth, mapHeight };
}

function beginMapEditSession() {
    if (mapEditSession) return;
    mapEditSession = {
        tileChanges: new Map(),
        biomeChanges: new Map(),
    };
}

function clearMapEditSession() {
    mapEditSession = null;
}

function setMapTile(col, row, value) {
    if (!mapTiles || row < 0 || row >= mapHeight || col < 0 || col >= mapWidth) return false;
    const next = value ? 1 : 0;
    if (mapTiles[row][col] === next) return false;
    mapTiles[row][col] = next;
    contentBoundsCache = null;
    contentBoundsIsometricCache = null;
    if (mapEditSession) {
        mapEditSession.tileChanges.set(`${col},${row}`, { col, row, value: next });
    }
    return true;
}

function getBiomeAt(col, row) {
    if (!mapBiomes) return null;
    return mapBiomes[`${col},${row}`] || null;
}

function getNavTerrainConfig() {
    const t = typeof CONFIG !== 'undefined' && CONFIG.NAV_TERRAIN;
    return t && typeof t === 'object' ? t : {};
}

function getBiomeAtNavCell(col, row) {
    if (typeof getBiomeAt === 'function') return getBiomeAt(col, row);
    return mapBiomes ? mapBiomes[`${col},${row}`] || null : null;
}

/** Непроходимые биомы оверлея (горы, лес, вода). */
function isBiomeBlockedForPathfinding(biome) {
    if (!biome) return false;
    const blocked = getNavTerrainConfig().BLOCKED_BIOMES;
    const list = Array.isArray(blocked) ? blocked : ['water', 'forest', 'mountain'];
    return list.indexOf(biome) >= 0;
}

function isSandBiomeForPathfinding(biome) {
    if (!biome) return false;
    const sand = getNavTerrainConfig().SAND_BIOMES;
    const list = Array.isArray(sand) ? sand : ['beach', 'sand'];
    return list.indexOf(biome) >= 0;
}

/** Клетка проходима для A* (базовая суша + не заблокированный биом). */
function isNavTerrainWalkable(col, row) {
    if (typeof isMapTileValid === 'function' && !isMapTileValid(col, row)) return false;
    return !isBiomeBlockedForPathfinding(getBiomeAtNavCell(col, row));
}

/** Стоимость шага в A* (песок — выше; блок — Infinity). */
function getNavTerrainMoveCost(col, row) {
    if (!isNavTerrainWalkable(col, row)) return Infinity;
    const cfg = getNavTerrainConfig();
    const normal = Number.isFinite(cfg.NORMAL_MOVE_COST) ? cfg.NORMAL_MOVE_COST : 1;
    const sandCost = Number.isFinite(cfg.SAND_MOVE_COST) ? cfg.SAND_MOVE_COST : 2;
    return isSandBiomeForPathfinding(getBiomeAtNavCell(col, row)) ? sandCost : normal;
}

/** Множитель скорости на клетке (песок = 0.5 → в 2 раза дольше). */
function getNavMovementSpeedMultiplier(wx, wy) {
    const cell = typeof NAV_CELL !== 'undefined' ? NAV_CELL : 25;
    const col = Math.floor(wx / cell);
    const row = Math.floor(wy / cell);
    const cost = getNavTerrainMoveCost(col, row);
    if (!Number.isFinite(cost) || cost <= 0) return 1;
    const normal = getNavTerrainConfig().NORMAL_MOVE_COST;
    const base = Number.isFinite(normal) && normal > 0 ? normal : 1;
    return base / cost;
}

function setBiomeAt(col, row, biome) {
    if (row < 0 || row >= mapHeight || col < 0 || col >= mapWidth) return false;
    if (!mapBiomes) mapBiomes = {};
    const key = `${col},${row}`;
    const prev = mapBiomes[key] || null;
    const next = biome || null;
    if (prev === next) return false;
    if (next === null) delete mapBiomes[key];
    else mapBiomes[key] = next;
    if (mapEditSession) {
        mapEditSession.biomeChanges.set(key, { col, row, biome: next });
    }
    return true;
}

function getMapEditPayload() {
    if (!mapEditSession) {
        return {
            width: mapWidth,
            height: mapHeight,
            tileChanges: [],
            biomeChanges: [],
        };
    }
    return {
        width: mapWidth,
        height: mapHeight,
        tileChanges: Array.from(mapEditSession.tileChanges.values()),
        biomeChanges: Array.from(mapEditSession.biomeChanges.values()),
    };
}

// Границы области с валидными тайлами (без пустоты)
function getMapContentBounds() {
    if (contentBoundsCache) return contentBoundsCache;
    if (!mapTiles || mapTiles.length === 0) {
        return { minCol: 0, maxCol: mapWidth - 1, minRow: 0, maxRow: mapHeight - 1 };
    }
    let minCol = mapWidth, maxCol = -1, minRow = mapHeight, maxRow = -1;
    for (let row = 0; row < mapHeight; row++) {
        for (let col = 0; col < mapWidth; col++) {
            if (getMapTile(col, row) === 1) {
                minCol = Math.min(minCol, col);
                maxCol = Math.max(maxCol, col);
                minRow = Math.min(minRow, row);
                maxRow = Math.max(maxRow, row);
            }
        }
    }
    if (maxCol < minCol) {
        minCol = maxCol = 0;
        minRow = maxRow = 0;
    }
    contentBoundsCache = { minCol, maxCol, minRow, maxRow };
    return contentBoundsCache;
}

function getMapContentBoundsPx() {
    const CELL = (typeof NAV_CELL !== 'undefined' ? NAV_CELL : 25);
    const { minCol, maxCol, minRow, maxRow } = getMapContentBounds();
    return {
        minX: minCol * CELL,
        minY: minRow * CELL,
        maxX: (maxCol + 1) * CELL,
        maxY: (maxRow + 1) * CELL
    };
}

// Границы суши в изометрических осях (u,v): u = x-y, v = x+y
// Считаем по реальным тайлам суши, а не по AABB — соответствует ромбовидной границе
let contentBoundsIsometricCache = null;
function getMapContentBoundsIsometric() {
    if (contentBoundsIsometricCache) return contentBoundsIsometricCache;
    const CELL = (typeof NAV_CELL !== 'undefined' ? NAV_CELL : 25);
    if (!mapTiles || mapTiles.length === 0) {
        return { minU: 0, maxU: 0, minV: 0, maxV: 0 };
    }
    let minU = Infinity, maxU = -Infinity, minV = Infinity, maxV = -Infinity;
    for (let row = 0; row < mapHeight; row++) {
        for (let col = 0; col < mapWidth; col++) {
            if (getMapTile(col, row) === 1) {
                // Учитываем все 4 угла тайла — иначе граница обрезается
                const corners = [
                    [col * CELL, row * CELL],
                    [(col + 1) * CELL, row * CELL],
                    [col * CELL, (row + 1) * CELL],
                    [(col + 1) * CELL, (row + 1) * CELL]
                ];
                for (const [x, y] of corners) {
                    const u = x - y, v = x + y;
                    minU = Math.min(minU, u); maxU = Math.max(maxU, u);
                    minV = Math.min(minV, v); maxV = Math.max(maxV, v);
                }
            }
        }
    }
    if (minU === Infinity) minU = maxU = minV = maxV = 0;
    contentBoundsIsometricCache = { minU, maxU, minV, maxV };
    return contentBoundsIsometricCache;
}

// Границы суши, расширенные на margin пикселей (камера может выходить за сушу не более чем на margin)
// margin = 2 тайла = максимум 2 тайла воды за пределами суши
function getMapContentBoundsPxWithMargin(margin = 50) {
    const { minX, minY, maxX, maxY } = getMapContentBoundsPx();
    return {
        minX: minX - margin,
        maxX: maxX + margin,
        minY: minY - margin,
        maxY: maxY + margin
    };
}

function getMapTile(col, row) {
    if (!mapTiles || row < 0 || row >= mapHeight || col < 0 || col >= mapWidth) return 0;
    return mapTiles[row][col] ?? 0;
}

function isMapTileValid(col, row) {
    return getMapTile(col, row) === 1;
}

function drawMapTiles(ctx, camX, camY, viewW, viewH) {
    if (!mapTiles) return;
    const NAV_CELL = 25;
    const { minCx, minCy, maxCx, maxCy } = getVisibleChunkRange(camX, camY, viewW, viewH);
    const minCol = Math.max(0, minCx * 50);
    const maxCol = Math.min(mapWidth, (maxCx + 1) * 50);
    const minRow = Math.max(0, minCy * 50);
    const maxRow = Math.min(mapHeight, (maxCy + 1) * 50);
    ctx.save();
    for (let row = minRow; row < maxRow; row++) {
        for (let col = minCol; col < maxCol; col++) {
            const biome = mapBiomes ? mapBiomes[`${col},${row}`] : null;
            // Водоем рисуем даже если базовый тайл = 0 (для режима редактора/новой местности).
            if (biome === 'water') {
                ctx.fillStyle = mapBiomeColor('water');
                ctx.fillRect(col * NAV_CELL, row * NAV_CELL, NAV_CELL, NAV_CELL);
                continue;
            }
            if (isMapTileValid(col, row)) {
                if (isPlainLandGrassCell(col, row)) {
                    ctx.fillStyle = mapBiomeColor('land');
                    ctx.fillRect(col * NAV_CELL, row * NAV_CELL, NAV_CELL, NAV_CELL);
                } else if (mapBiomes) {
                    if (biome === 'forest') {
                        ctx.fillStyle = mapBiomeColor('forest');
                        ctx.fillRect(col * NAV_CELL, row * NAV_CELL, NAV_CELL, NAV_CELL);
                    } else if (biome === 'mountain') {
                        ctx.fillStyle = mapBiomeColor('mountain');
                        ctx.fillRect(col * NAV_CELL, row * NAV_CELL, NAV_CELL, NAV_CELL);
                    } else if (biome === 'beach') {
                        ctx.fillStyle = mapBiomeColor('beach');
                        ctx.fillRect(col * NAV_CELL, row * NAV_CELL, NAV_CELL, NAV_CELL);
                    } else if (biome === 'clay') {
                        ctx.fillStyle = mapBiomeColor('clay');
                        ctx.fillRect(col * NAV_CELL, row * NAV_CELL, NAV_CELL, NAV_CELL);
                    } else if (biome === 'stone') {
                        ctx.fillStyle = mapBiomeColor('stone');
                        ctx.fillRect(col * NAV_CELL, row * NAV_CELL, NAV_CELL, NAV_CELL);
                    }
                } else {
                    ctx.fillStyle = mapBiomeColor('land');
                    ctx.fillRect(col * NAV_CELL, row * NAV_CELL, NAV_CELL, NAV_CELL);
                }
            }
        }
    }
    ctx.restore();
}

if (typeof window !== 'undefined') {
    window.beginMapEditSession = beginMapEditSession;
    window.clearMapEditSession = clearMapEditSession;
    window.setMapTile = setMapTile;
    window.setBiomeAt = setBiomeAt;
    window.getBiomeAt = getBiomeAt;
    window.isNavTerrainWalkable = isNavTerrainWalkable;
    window.getNavTerrainMoveCost = getNavTerrainMoveCost;
    window.getNavMovementSpeedMultiplier = getNavMovementSpeedMultiplier;
    window.getMapEditPayload = getMapEditPayload;
    window.invalidateGrassLandScreenTileCache = invalidateGrassLandScreenTileCache;
}
