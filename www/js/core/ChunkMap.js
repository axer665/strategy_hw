// Контролируемая карта: чанки 50x50 тайлов
// Размеры карты и мира задаются после загрузки map.json (MapData.js)
// NAV_CELL из NavGrid.js
const CHUNK_TILES = 50;
const CHUNK_SIZE_PX = CHUNK_TILES * NAV_CELL;

function getMapWorldSize() {
    return { w: mapWidth * NAV_CELL, h: mapHeight * NAV_CELL };
}
function getMAP_WORLD_W() { return getMapWorldSize().w; }
function getMAP_WORLD_H() { return getMapWorldSize().h; }

// Буфер чанков вокруг видимой области (1 = соседние)
const CHUNK_BUFFER = 1;

function getChunkAt(worldX, worldY) {
    const cx = Math.floor(worldX / CHUNK_SIZE_PX);
    const cy = Math.floor(worldY / CHUNK_SIZE_PX);
    const maxCx = Math.ceil(mapWidth / CHUNK_TILES) - 1;
    const maxCy = Math.ceil(mapHeight / CHUNK_TILES) - 1;
    return { cx: Math.max(0, Math.min(maxCx, cx)), cy: Math.max(0, Math.min(maxCy, cy)) };
}

function getVisibleChunkRange(cameraX, cameraY, viewW, viewH) {
    let vx = cameraX, vy = cameraY, vw = viewW, vh = viewH;
    if (typeof isometricView !== 'undefined' && isometricView) {
        vx = cameraX - viewW;
        vy = cameraY;
        vw = viewW * 3;
        vh = viewH * 2;
    }
    const maxChunkX = Math.max(0, Math.ceil(mapWidth / CHUNK_TILES) - 1);
    const maxChunkY = Math.max(0, Math.ceil(mapHeight / CHUNK_TILES) - 1);
    const minCx = Math.max(0, Math.floor(vx / CHUNK_SIZE_PX) - CHUNK_BUFFER);
    const minCy = Math.max(0, Math.floor(vy / CHUNK_SIZE_PX) - CHUNK_BUFFER);
    const maxCx = Math.min(maxChunkX, Math.ceil((vx + vw) / CHUNK_SIZE_PX) + CHUNK_BUFFER);
    const maxCy = Math.min(maxChunkY, Math.ceil((vy + vh) / CHUNK_SIZE_PX) + CHUNK_BUFFER);
    return { minCx, minCy, maxCx, maxCy };
}

function isInVisibleChunks(worldX, worldY, cameraX, cameraY, viewW, viewH) {
    const { cx, cy } = getChunkAt(worldX, worldY);
    const { minCx, minCy, maxCx, maxCy } = getVisibleChunkRange(cameraX, cameraY, viewW, viewH);
    return cx >= minCx && cx <= maxCx && cy >= minCy && cy <= maxCy;
}

function isBuildingInVisibleChunks(building, cameraX, cameraY, viewW, viewH) {
    const { minC, maxC, minR, maxR } = getBuildingTileBounds(building);
    const left = minC * 25, top = minR * 25, right = (maxC + 1) * 25, bottom = (maxR + 1) * 25;
    const chunkLeft = Math.floor(left / CHUNK_SIZE_PX);
    const chunkTop = Math.floor(top / CHUNK_SIZE_PX);
    const chunkRight = Math.floor(right / CHUNK_SIZE_PX);
    const chunkBottom = Math.floor(bottom / CHUNK_SIZE_PX);
    const { minCx, minCy, maxCx, maxCy } = getVisibleChunkRange(cameraX, cameraY, viewW, viewH);
    return chunkRight >= minCx && chunkLeft <= maxCx && chunkBottom >= minCy && chunkTop <= maxCy;
}
