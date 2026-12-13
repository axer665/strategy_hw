// Навигационная сетка и pathfinding
const NAV_CELL = 25;
if (typeof window !== 'undefined') window.NAV_CELL = NAV_CELL;
const CANVAS_W = 1200, CANVAS_H = 800;
// Размеры сетки из map.json (обновляются после loadMap)
let NAV_COLS = 48;
let NAV_ROWS = 48;
function updateNavGridSize(w, h) { NAV_COLS = w; NAV_ROWS = h; }
let navGrid = null;
const buildingCells = new Map();

// Изометрическая проекция: мир (x,y) -> экран (sx,sy)
// Центр мира (600,400) -> центр экрана (600,400)
const ISO_OFFSET_X = 500;  // CANVAS_W/2 - (600-400)/2
const ISO_OFFSET_Y = 150;  // CANVAS_H/2 - (600+400)/4

function worldToScreen(wx, wy) {
    if (!isometricView) return { x: wx, y: wy };
    return {
        x: (wx - wy) / 2 + ISO_OFFSET_X,
        y: (wx + wy) / 4 + ISO_OFFSET_Y
    };
}

// Мировые координаты -> экран с учётом камеры и масштаба (для спрайтов)
function worldToScreenWithCamera(wx, wy) {
    const scale = (typeof cameraScale !== 'undefined') ? cameraScale : 1;
    const cx = CANVAS_W / 2, cy = CANVAS_H / 2;
    let sx, sy;
    if (!isometricView) {
        sx = wx - cameraX;
        sy = wy - cameraY;
    } else {
        sx = (wx - wy) / 2 + ISO_OFFSET_X - 0.5 * cameraX + 0.5 * cameraY;
        sy = (wx + wy) / 4 + ISO_OFFSET_Y - 0.25 * cameraX - 0.25 * cameraY;
    }
    return {
        x: cx + scale * (sx - cx),
        y: cy + scale * (sy - cy)
    };
}

/**
 * Порядок отрисовки зданий в изометрии: сначала дальние (выше на экране), затем ближние (ниже) — поверх.
 * Совпадает с worldToScreen: sy растёт с (wx+wy).
 */
function sortBuildingsIsometricDrawOrder(buildings) {
    if (!Array.isArray(buildings) || buildings.length < 2) return buildings;
    return [...buildings].sort((a, b) => {
        const ax = a.position?.x ?? 0;
        const ay = a.position?.y ?? 0;
        const bx = b.position?.x ?? 0;
        const by = b.position?.y ?? 0;
        const sa = ax + ay;
        const sb = bx + by;
        if (sa !== sb) return sa - sb;
        return ax - bx;
    });
}
if (typeof window !== 'undefined') window.sortBuildingsIsometricDrawOrder = sortBuildingsIsometricDrawOrder;

function screenToWorld(sx, sy) {
    const scale = (typeof cameraScale !== 'undefined') ? cameraScale : 1;
    const cx = CANVAS_W / 2, cy = CANVAS_H / 2;
    const ux = scale !== 1 ? cx + (sx - cx) / scale : sx;
    const uy = scale !== 1 ? cy + (sy - cy) / scale : sy;
    if (!isometricView) return { x: ux + cameraX, y: uy + cameraY };
    const viewX = ux + 2 * uy - ISO_OFFSET_X - 2 * ISO_OFFSET_Y;
    const viewY = -ux + 2 * uy + ISO_OFFSET_X - 2 * ISO_OFFSET_Y;
    return { x: viewX + cameraX, y: viewY + cameraY };
}

// Применить изометрический transform к ctx (перед отрисовкой)
// cameraX, cameraY — смещение камеры, cameraScale — масштаб (1, 1.5, 2, 4)
function applyViewTransform(ctx) {
    const scale = (typeof cameraScale !== 'undefined') ? cameraScale : 1;
    const cw = ctx.canvas.width, ch = ctx.canvas.height;
    const cx = cw / 2, cy = ch / 2;
    if (!isometricView) {
        const tx = cx * (1 - scale) - scale * cameraX;
        const ty = cy * (1 - scale) - scale * cameraY;
        ctx.setTransform(scale, 0, 0, scale, tx, ty);
        return;
    }
    const tx = ISO_OFFSET_X - 0.5 * cameraX + 0.5 * cameraY;
    const ty = ISO_OFFSET_Y - 0.25 * cameraX - 0.25 * cameraY;
    const stx = cx + scale * (tx - cx);
    const sty = cy + scale * (ty - cy);
    ctx.setTransform(0.5 * scale, 0.25 * scale, -0.5 * scale, 0.25 * scale, stx, sty);
}

// Сбросить transform (после отрисовки)
function resetViewTransform(ctx) {
    ctx.setTransform(1, 0, 0, 1, 0, 0);
}

// Видимая область: 4 угла экрана -> мир (x,y) -> (u,v). Используем реальный параллелограмм, не bbox.
function getIsometricVisibleViewBounds(viewW, viewH) {
    const scale = (typeof cameraScale !== 'undefined') ? cameraScale : 1;
    const cx = viewW / 2, cy = viewH / 2;
    const stx = cx + scale * (ISO_OFFSET_X - cx);
    const sty = cy + scale * (ISO_OFFSET_Y - cy);
    const corners = [[0, 0], [viewW, 0], [0, viewH], [viewW, viewH]];
    let minU = Infinity, maxU = -Infinity, minV = Infinity, maxV = -Infinity;
    for (const [sx, sy] of corners) {
        const vx = (sx - stx) / scale + 2 * (sy - sty) / scale;
        const vy = 2 * (sy - sty) / scale - (sx - stx) / scale;
        const u = vx - vy, v = vx + vy;
        minU = Math.min(minU, u); maxU = Math.max(maxU, u);
        minV = Math.min(minV, v); maxV = Math.max(maxV, v);
    }
    return { minU_view: minU, maxU_view: maxU, minV_view: minV, maxV_view: maxV };
}

// Границы камеры: контент (суша + допуск) и видимая область в (u,v)
function getIsometricCameraBounds(contentMinX, contentMaxX, contentMinY, contentMaxY, viewW, viewH) {
    const { minU_view, maxU_view, minV_view, maxV_view } = getIsometricVisibleViewBounds(viewW, viewH);
    let minU, maxU, minV, maxV;
    if (typeof getMapContentBoundsIsometric === 'function') {
        const { minU: mu, maxU: Mu, minV: mv, maxV: Mv } = getMapContentBoundsIsometric();
        const CELL = (typeof NAV_CELL !== 'undefined' ? NAV_CELL : 25);
        const m = 8 * CELL; // допуск 8 тайлов за сушу
        minU = mu - m; maxU = Mu + m; minV = mv - m; maxV = Mv + m;
    } else {
        minU = contentMinX - contentMaxY; maxU = contentMaxX - contentMinY;
        minV = contentMinX + contentMinY; maxV = contentMaxX + contentMaxY;
    }
    return {
        minU_cam: minU - minU_view,
        maxU_cam: maxU - maxU_view,
        minV_cam: minV - minV_view,
        maxV_cam: maxV - maxV_view
    };
}

function getBuildingTiles(buildingOrType) {
    let type;
    if (buildingOrType && typeof buildingOrType === 'object' && buildingOrType.type) {
        type = buildingOrType.type;
        if (typeof getBuildingLevelModifiers === 'function') {
            const m = getBuildingLevelModifiers(buildingOrType);
            if (m.tilesW != null && m.tilesH != null && m.tilesW > 0 && m.tilesH > 0) {
                return { w: m.tilesW, h: m.tilesH };
            }
        }
    } else {
        type = buildingOrType;
    }
    const t = CONFIG.BUILDING_TILES?.[type] || [2, 2];
    return { w: t[0], h: t[1] };
}

function getBuildingPixelSize(buildingOrType) {
    const { w, h } = getBuildingTiles(buildingOrType);
    return { w: w * NAV_CELL, h: h * NAV_CELL };
}

function getBuildingTileBounds(building) {
    const { w, h } = getBuildingTiles(building);
    const cx = building.position.x, cy = building.position.y;
    const centerC = Math.floor(cx / NAV_CELL);
    const centerR = Math.floor(cy / NAV_CELL);
    const minC = Math.max(0, centerC - Math.floor(w / 2));
    const minR = Math.max(0, centerR - Math.floor(h / 2));
    const maxC = Math.min(NAV_COLS - 1, minC + w - 1);
    const maxR = Math.min(NAV_ROWS - 1, minR + h - 1);
    return { minC, maxC, minR, maxR };
}

function drawNavGrid(ctx, camX, camY, viewW, viewH) {
    if (!navGrid) updateNavGrid();
    camX = camX ?? 0;
    camY = camY ?? 0;
    viewW = viewW ?? CANVAS_W;
    viewH = viewH ?? CANVAS_H;
    const { minCx, minCy, maxCx, maxCy } = getVisibleChunkRange(camX, camY, viewW, viewH);
    const minCol = minCx * 50;
    const maxCol = Math.min(NAV_COLS, (maxCx + 1) * 50);
    const minRow = minCy * 50;
    const maxRow = Math.min(NAV_ROWS, (maxCy + 1) * 50);
    ctx.save();
    ctx.strokeStyle = 'rgba(80, 80, 80, 0.22)';
    ctx.lineWidth = 1;
    const valid = (c, r) => !(typeof isMapTileValid === 'function') || isMapTileValid(c, r);
    for (let c = minCol; c <= maxCol; c++) {
        ctx.beginPath();
        ctx.moveTo(c * NAV_CELL, minRow * NAV_CELL);
        ctx.lineTo(c * NAV_CELL, (maxRow + 1) * NAV_CELL);
        ctx.stroke();
    }
    for (let r = minRow; r <= maxRow; r++) {
        ctx.beginPath();
        ctx.moveTo(minCol * NAV_CELL, r * NAV_CELL);
        ctx.lineTo((maxCol + 1) * NAV_CELL, r * NAV_CELL);
        ctx.stroke();
    }
    ctx.fillStyle = 'rgba(255, 80, 80, 0.18)';
    for (let row = minRow; row < maxRow; row++) {
        for (let col = minCol; col < maxCol; col++) {
            if (valid(col, row) && navGrid[row * NAV_COLS + col] === 1) {
                ctx.fillRect(col * NAV_CELL, row * NAV_CELL, NAV_CELL, NAV_CELL);
            }
        }
    }
    // Тайл входа (зелёный) и рабочий тайл (голубой) зданий — см. CONFIG.BUILDING_ACCESS / getBuildingAccessOffsets
    if (typeof buildings !== 'undefined' && Array.isArray(buildings) && typeof getBuildingTileBounds === 'function') {
        for (const b of buildings) {
            if (!b || !b.id) continue;
            const tb = getBuildingTileBounds(b);
            const off = typeof getBuildingAccessOffsets === 'function' ? getBuildingAccessOffsets(b) : { ec: 0, er: 0, wc: 0, wr: 0 };
            const drawCell = (lc, lr, fill) => {
                const c = tb.minC + lc;
                const r = tb.minR + lr;
                if (c < minCol || c >= maxCol || r < minRow || r >= maxRow) return;
                ctx.fillStyle = fill;
                ctx.fillRect(c * NAV_CELL, r * NAV_CELL, NAV_CELL, NAV_CELL);
            };
            drawCell(off.ec, off.er, 'rgba(0, 200, 85, 0.28)');
            if (off.wc !== off.ec || off.wr !== off.er) {
                drawCell(off.wc, off.wr, 'rgba(70, 165, 255, 0.24)');
            }
        }
    }
    ctx.restore();
}

function updateNavGrid() {
    navGrid = new Int8Array(NAV_COLS * NAV_ROWS);
    buildingCells.clear();
    for (const b of buildings) {
        const t = getBuildingTileBounds(b);
        const minC = Math.max(0, t.minC);
        const maxC = Math.min(NAV_COLS - 1, t.maxC);
        const minR = Math.max(0, t.minR);
        const maxR = Math.min(NAV_ROWS - 1, t.maxR);
        const cells = [];
        for (let row = minR; row <= maxR; row++) {
            for (let col = minC; col <= maxC; col++) {
                const idx = row * NAV_COLS + col;
                navGrid[idx] = 1;
                cells.push(idx);
            }
        }
        buildingCells.set(b.id, cells);
    }
}

function isWalkable(col, row, excludeIds) {
    if (col < 0 || col >= NAV_COLS || row < 0 || row >= NAV_ROWS) return false;
    if (typeof isNavTerrainWalkable === 'function') {
        if (!isNavTerrainWalkable(col, row)) return false;
    } else if (typeof isMapTileValid === 'function' && !isMapTileValid(col, row)) {
        return false;
    }
    const idx = row * NAV_COLS + col;
    if (navGrid[idx] === 0) return true;
    for (const eid of (excludeIds || [])) {
        const cells = buildingCells.get(eid);
        if (cells && cells.includes(idx)) return true;
    }
    return false;
}

function findPath(from, to, excludeIds = []) {
    if (!navGrid) updateNavGrid();
    const toCell = (x, y) => ({ c: Math.floor(x / NAV_CELL), r: Math.floor(y / NAV_CELL) });
    const start = toCell(from.x, from.y);
    const end = toCell(to.x, to.y);
    if (!isWalkable(start.c, start.r, excludeIds)) {
        for (let d = 1; d <= 3; d++) {
            for (let dr = -d; dr <= d; dr++) for (let dc = -d; dc <= d; dc++) {
                if (isWalkable(start.c + dc, start.r + dr, excludeIds))
                    return findPath({ x: (start.c + dc + 0.5) * NAV_CELL, y: (start.r + dr + 0.5) * NAV_CELL }, to, excludeIds);
            }
        }
    }
    if (!isWalkable(end.c, end.r, excludeIds)) {
        for (let d = 1; d <= 3; d++) {
            for (let dr = -d; dr <= d; dr++) for (let dc = -d; dc <= d; dc++) {
                if (isWalkable(end.c + dc, end.r + dr, excludeIds)) {
                    const near = { x: (end.c + dc + 0.5) * NAV_CELL, y: (end.r + dr + 0.5) * NAV_CELL };
                    const path = findPath(from, near, excludeIds);
                    if (path && path.length > 0) {
                        path.push(new Vector2(to.x, to.y));
                        return path;
                    }
                    return [new Vector2(to.x, to.y)];
                }
            }
        }
    }
    const open = [{ ...start, g: 0, h: Math.abs(end.c - start.c) + Math.abs(end.r - start.r) }];
    const closed = new Set();
    const parent = new Map();
    const key = (c, r) => r * NAV_COLS + c;
    const dirs = [[0,1],[1,0],[0,-1],[-1,0],[1,1],[1,-1],[-1,-1],[-1,1]];
    while (open.length) {
        open.sort((a, b) => a.g + a.h - (b.g + b.h));
        const n = open.shift();
        const k = key(n.c, n.r);
        if (closed.has(k)) continue;
        closed.add(k);
        if (n.c === end.c && n.r === end.r) {
            const waypoints = [];
            let cur = { c: end.c, r: end.r };
            while (cur) {
                waypoints.unshift(new Vector2((cur.c + 0.5) * NAV_CELL, (cur.r + 0.5) * NAV_CELL));
                cur = parent.get(key(cur.c, cur.r));
            }
            waypoints.push(new Vector2(to.x, to.y));
            return waypoints;
        }
        for (const [dc, dr] of dirs) {
            const nc = n.c + dc, nr = n.r + dr;
            if (!isWalkable(nc, nr, excludeIds)) continue;
            const nk = key(nc, nr);
            if (closed.has(nk)) continue;
            const terrainCost =
                typeof getNavTerrainMoveCost === 'function' ? getNavTerrainMoveCost(nc, nr) : 1;
            if (!Number.isFinite(terrainCost) || terrainCost <= 0) continue;
            const stepCost = dc && dr ? terrainCost * 1.414 : terrainCost;
            const g = n.g + stepCost;
            const existing = open.find(o => o.c === nc && o.r === nr);
            if (existing) {
                if (g < existing.g) { existing.g = g; parent.set(nk, { c: n.c, r: n.r }); }
            } else {
                open.push({ c: nc, r: nr, g, h: Math.abs(end.c - nc) + Math.abs(end.r - nr) });
                parent.set(nk, { c: n.c, r: n.r });
            }
        }
    }
    return [new Vector2(to.x, to.y)];
}

/**
 * Если findPath вернул [] (в JS [] truthy — нельзя писать findPath() || [цель]),
 * подставляем прямую цель, иначе грузчик зависает в движении без waypoints.
 */
function pathWaypointsOrFallback(path, goalPosition) {
    if (Array.isArray(path) && path.length > 0) return path;
    if (goalPosition && Number.isFinite(goalPosition.x) && Number.isFinite(goalPosition.y)) {
        return [new Vector2(goalPosition.x, goalPosition.y)];
    }
    return [];
}

function getBuildingAccessOffsets(building) {
    if (!building) return { ec: 0, er: 0, wc: 0, wr: 0 };
    const { w, h } = getBuildingTiles(building);
    const type = building.type;
    const BA = typeof CONFIG !== 'undefined' && CONFIG.BUILDING_ACCESS;
    const cfg = BA && BA[type];
    let ec;
    let er;
    let wc;
    let wr;
    if (cfg && Array.isArray(cfg.entry) && cfg.entry.length >= 2 && Array.isArray(cfg.work) && cfg.work.length >= 2) {
        ec = cfg.entry[0];
        er = cfg.entry[1];
        wc = cfg.work[0];
        wr = cfg.work[1];
    } else {
        ec = Math.max(0, Math.min(w - 1, Math.floor((w - 1) / 2)));
        er = Math.max(0, h - 1);
        wc = ec;
        wr = h >= 2 ? h - 2 : 0;
    }
    ec = Math.max(0, Math.min(w - 1, ec));
    er = Math.max(0, Math.min(h - 1, er));
    wc = Math.max(0, Math.min(w - 1, wc));
    wr = Math.max(0, Math.min(h - 1, wr));
    return { ec, er, wc, wr };
}

/** Центр мира тайла входа (посетители сначала идут сюда). */
function getBuildingEntryWorldPosition(building) {
    if (!building || !building.position) return building ? new Vector2(building.position.x, building.position.y) : new Vector2(0, 0);
    const tb = getBuildingTileBounds(building);
    const { ec, er } = getBuildingAccessOffsets(building);
    const col = tb.minC + ec;
    const row = tb.minR + er;
    return new Vector2((col + 0.5) * NAV_CELL, (row + 0.5) * NAV_CELL);
}

/** Центр мира тайла рабочего места (доставка/сбор завершены; штатный работник в простое здесь). */
function getBuildingWorkWorldPosition(building) {
    if (!building || !building.position) return building ? new Vector2(building.position.x, building.position.y) : new Vector2(0, 0);
    const tb = getBuildingTileBounds(building);
    const { wc, wr } = getBuildingAccessOffsets(building);
    const col = tb.minC + wc;
    const row = tb.minR + wr;
    return new Vector2((col + 0.5) * NAV_CELL, (row + 0.5) * NAV_CELL);
}

function mergePathWaypointsForBuilding(w1, w2) {
    if (!w1 || w1.length === 0) return w2 && w2.length ? w2 : [];
    if (!w2 || w2.length === 0) return w1;
    const last = w1[w1.length - 1];
    const first = w2[0];
    if (last && first && last.distanceTo(first) < 1) return w1.concat(w2.slice(1));
    return w1.concat(w2);
}

function _pathWaypointPathCost(waypoints) {
    if (!waypoints || waypoints.length < 2) return waypoints && waypoints.length === 1 ? 0 : Infinity;
    let s = 0;
    for (let i = 1; i < waypoints.length; i++) {
        s += waypoints[i].distanceTo(waypoints[i - 1]);
    }
    return s;
}

/** Клетка тайла входа в координатах навигации. */
function getBuildingEntryCellCR(building) {
    const tb = getBuildingTileBounds(building);
    const o = getBuildingAccessOffsets(building);
    return { c: tb.minC + o.ec, r: tb.minR + o.er };
}

/**
 * excludeIds для подхода снаружи: нельзя включать целевое здание — иначе A* пойдёт сквозь стены следа.
 * Дополнительные id (склад, чужая хижина и т.д.) оставляем — это «разрешённые проходы» через другие здания.
 */
function listApproachExcludeIds(extraExcludeIds, targetBuilding) {
    const out = [];
    const tid = targetBuilding && targetBuilding.id;
    if (Array.isArray(extraExcludeIds)) {
        for (const id of extraExcludeIds) {
            if (id && id !== tid && !out.includes(id)) out.push(id);
        }
    }
    return out;
}

function listInteriorExcludeIds(extraExcludeIds, targetBuilding) {
    const out = listApproachExcludeIds(extraExcludeIds, targetBuilding);
    if (targetBuilding && targetBuilding.id && !out.includes(targetBuilding.id)) out.push(targetBuilding.id);
    return out;
}

/** Соседние с тайлом входа клетки, проходимые без «разрешения» следа цели (крыльцо у двери). */
function getDoorstepCellsForBuildingEntry(building, exApproach) {
    if (!navGrid) updateNavGrid();
    const { c: ec, r: er } = getBuildingEntryCellCR(building);
    const dirs = [[0, 1], [1, 0], [0, -1], [-1, 0], [1, 1], [1, -1], [-1, 1], [-1, -1]];
    const res = [];
    for (const [dc, dr] of dirs) {
        const nc = ec + dc;
        const nr = er + dr;
        if (isWalkable(nc, nr, exApproach)) res.push({ c: nc, r: nr });
    }
    return res;
}

function cellCenterWorldVec(c, r) {
    return new Vector2((c + 0.5) * NAV_CELL, (r + 0.5) * NAV_CELL);
}

/**
 * Маршрут к рабочему тайлу: снаружи обходим слеп (без exclude цели), у двери заходим внутрь.
 * Для 1×1 вход и работа совпадают — подход к соседям тайла, затем внутрь.
 * @param {Vector2} fromVec
 * @param {*} building
 * @param {string[]} [extraExcludeIds]
 */
function pathWaypointsToBuildingInterior(fromVec, building, extraExcludeIds) {
    if (!building || !fromVec) return [];
    const exApproach = listApproachExcludeIds(extraExcludeIds, building);
    const exInterior = listInteriorExcludeIds(extraExcludeIds, building);
    const entry = getBuildingEntryWorldPosition(building);
    const work = getBuildingWorkWorldPosition(building);
    const doorSteps = getDoorstepCellsForBuildingEntry(building, exApproach);

    if (entry.distanceTo(work) < 0.5) {
        if (doorSteps.length === 0) {
            return pathWaypointsOrFallback(findPath(fromVec, work, exInterior), work);
        }
        let best = null;
        let bestCost = Infinity;
        for (const st of doorSteps) {
            const dWorld = cellCenterWorldVec(st.c, st.r);
            const pA = findPath(fromVec, dWorld, exApproach);
            if (!pA || pA.length === 0) continue;
            const lastA = pA[pA.length - 1];
            const pB = pathWaypointsOrFallback(findPath(lastA, work, exInterior), work);
            const merged = mergePathWaypointsForBuilding(pA, pB);
            const cost = _pathWaypointPathCost(merged);
            if (cost < bestCost) {
                bestCost = cost;
                best = merged;
            }
        }
        return best && best.length ? best : pathWaypointsOrFallback(findPath(fromVec, work, exInterior), work);
    }

    if (doorSteps.length === 0) {
        const p1 = pathWaypointsOrFallback(findPath(fromVec, entry, exInterior), entry);
        const start2 = p1.length > 0 ? p1[p1.length - 1] : fromVec;
        const p2 = pathWaypointsOrFallback(findPath(start2, work, exInterior), work);
        return mergePathWaypointsForBuilding(p1, p2);
    }

    let best = null;
    let bestCost = Infinity;
    for (const st of doorSteps) {
        const dWorld = cellCenterWorldVec(st.c, st.r);
        const pA = findPath(fromVec, dWorld, exApproach);
        if (!pA || pA.length === 0) continue;
        const lastA = pA[pA.length - 1];
        const pB = pathWaypointsOrFallback(findPath(lastA, entry, exInterior), entry);
        const lastB = pB.length > 0 ? pB[pB.length - 1] : lastA;
        const pC = pathWaypointsOrFallback(findPath(lastB, work, exInterior), work);
        const merged = mergePathWaypointsForBuilding(mergePathWaypointsForBuilding(pA, pB), pC);
        const cost = _pathWaypointPathCost(merged);
        if (cost < bestCost) {
            bestCost = cost;
            best = merged;
        }
    }
    if (best && best.length) return best;
    const p1 = pathWaypointsOrFallback(findPath(fromVec, entry, exInterior), entry);
    const start2 = p1.length > 0 ? p1[p1.length - 1] : fromVec;
    const p2 = pathWaypointsOrFallback(findPath(start2, work, exInterior), work);
    return mergePathWaypointsForBuilding(p1, p2);
}

/**
 * Выход из здания: сначала к тайлу входа (с исключением своего id), затем к цели без исключения своего здания
 * (иначе путь «режет» слеп через любую клетку следа).
 * @param {Vector2} fromVec — обычно рабочий тайл
 * @param {*} fromBuilding
 * @param {Vector2} toVec — конечная точка (напр. рабочий тайл другого здания)
 * @param {string[]} [secondLegExcludeIds] — доп. id для второго отрезка (без id fromBuilding)
 * @param {*} [toBuilding] — если toVec — рабочий тайл этого здания, подход к цели только через дверь
 */
function pathWaypointsFromBuildingInterior(fromVec, fromBuilding, toVec, secondLegExcludeIds, toBuilding) {
    if (!fromBuilding || !fromVec || !toVec) {
        return pathWaypointsOrFallback(findPath(fromVec, toVec, secondLegExcludeIds || []), toVec);
    }
    const bid = fromBuilding.id;
    const interiorEx = bid ? [bid] : [];
    const ex2 = [];
    if (Array.isArray(secondLegExcludeIds)) {
        for (const id of secondLegExcludeIds) {
            if (id && id !== bid && !ex2.includes(id)) ex2.push(id);
        }
    }
    const leg2ExtraForToBuilding = () => {
        const extra = [];
        if (Array.isArray(secondLegExcludeIds)) {
            for (const id of secondLegExcludeIds) {
                if (id && toBuilding && id !== toBuilding.id) extra.push(id);
            }
        }
        return extra;
    };
    const entry = getBuildingEntryWorldPosition(fromBuilding);
    const work = getBuildingWorkWorldPosition(fromBuilding);
    if (entry.distanceTo(work) < 0.5) {
        // 1×1: сначала выход к клетке у «двери», иначе сразу pathWaypointsToBuildingInterior режет угол без выхода
        const exApproachExit = listApproachExcludeIds(secondLegExcludeIds, fromBuilding);
        const doorFrom = getDoorstepCellsForBuildingEntry(fromBuilding, exApproachExit);
        let pExit = [];
        if (doorFrom.length > 0) {
            let bestCost = Infinity;
            for (const st of doorFrom) {
                const dw = cellCenterWorldVec(st.c, st.r);
                const pTry = pathWaypointsOrFallback(findPath(fromVec, dw, interiorEx), dw);
                const c = _pathWaypointPathCost(pTry);
                if (pTry.length > 0 && c < bestCost) {
                    bestCost = c;
                    pExit = pTry;
                }
            }
        }
        const startAfter = pExit.length > 0 ? pExit[pExit.length - 1] : fromVec;
        let pTail;
        if (toBuilding && toBuilding.id) {
            pTail = pathWaypointsToBuildingInterior(startAfter, toBuilding, leg2ExtraForToBuilding());
        } else {
            pTail = pathWaypointsOrFallback(findPath(startAfter, toVec, ex2), toVec);
        }
        return mergePathWaypointsForBuilding(pExit, pTail);
    }
    const p1 = pathWaypointsOrFallback(findPath(fromVec, entry, interiorEx), entry);
    const start2 = p1.length > 0 ? p1[p1.length - 1] : fromVec;
    let p2;
    if (toBuilding && toBuilding.id) {
        p2 = pathWaypointsToBuildingInterior(start2, toBuilding, leg2ExtraForToBuilding());
    } else {
        p2 = pathWaypointsOrFallback(findPath(start2, toVec, ex2), toVec);
    }
    return mergePathWaypointsForBuilding(p1, p2);
}

function tilesOverlap(t1, t2) {
    return t1.minC <= t2.maxC && t1.maxC >= t2.minC && t1.minR <= t2.maxR && t1.maxR >= t2.minR;
}

function tilesOverlapOrTooClose(t1, t2, gap = 1) {
    const e1 = { minC: t1.minC - gap, maxC: t1.maxC + gap, minR: t1.minR - gap, maxR: t1.maxR + gap };
    return tilesOverlap(e1, t2);
}

function isAreaValidForBuilding(minC, maxC, minR, maxR) {
    if (typeof isMapTileValid !== 'function') return true;
    for (let r = minR; r <= maxR; r++) for (let c = minC; c <= maxC; c++) {
        if (!isMapTileValid(c, r)) return false;
    }
    return true;
}

function findRandomFreePosition(buildingType, bounds) {
    const { w, h } = getBuildingTiles(buildingType);
    const minCol = bounds ? bounds.minCol : 0;
    const minRow = bounds ? bounds.minRow : 0;
    const maxCol = bounds ? Math.min(bounds.maxCol, NAV_COLS - w) : NAV_COLS - w;
    const maxRow = bounds ? Math.min(bounds.maxRow, NAV_ROWS - h) : NAV_ROWS - h;
    if (minCol > maxCol || minRow > maxRow) return null;
    for (let i = 0; i < 100; i++) {
        const col = minCol + Math.floor(Math.random() * (maxCol - minCol + 1));
        const row = minRow + Math.floor(Math.random() * (maxRow - minRow + 1));
        if (!isAreaValidForBuilding(col, col + w - 1, row, row + h - 1)) continue;
        const centerX = (col + w / 2) * NAV_CELL;
        const centerY = (row + h / 2) * NAV_CELL;
        const tNew = { minC: col, maxC: col + w - 1, minR: row, maxR: row + h - 1 };
        let overlaps = false;
        for (const b of buildings) {
            const tOther = getBuildingTileBounds(b);
            if (tilesOverlapOrTooClose(tNew, tOther, getBuildingPlacementClearanceTiles())) { overlaps = true; break; }
        }
        if (!overlaps) return new Vector2(centerX, centerY);
    }
    return null;
}

function findFreePosition(buildingType) {
    const { w, h } = getBuildingTiles(buildingType);
    const maxCol = NAV_COLS - w;
    const maxRow = NAV_ROWS - h;
    for (let row = 0; row <= maxRow; row++) {
        for (let col = 0; col <= maxCol; col++) {
            if (!isAreaValidForBuilding(col, col + w - 1, row, row + h - 1)) continue;
            const centerX = (col + w / 2) * NAV_CELL;
            const centerY = (row + h / 2) * NAV_CELL;
            const tNew = { minC: col, maxC: col + w - 1, minR: row, maxR: row + h - 1 };
            let overlaps = false;
            for (const b of buildings) {
                const tOther = getBuildingTileBounds(b);
                if (tilesOverlapOrTooClose(tNew, tOther, 1)) { overlaps = true; break; }
            }
            if (!overlaps) return new Vector2(centerX, centerY);
        }
    }
    for (let i = 0; i < 50; i++) {
        const col = Math.floor(Math.random() * (maxCol + 1));
        const row = Math.floor(Math.random() * (maxRow + 1));
        if (!isAreaValidForBuilding(col, col + w - 1, row, row + h - 1)) continue;
        const centerX = (col + w / 2) * NAV_CELL;
        const centerY = (row + h / 2) * NAV_CELL;
        const tNew = { minC: col, maxC: col + w - 1, minR: row, maxR: row + h - 1 };
        let overlaps = false;
        for (const b of buildings) {
            const tOther = getBuildingTileBounds(b);
            if (tilesOverlapOrTooClose(tNew, tOther, getBuildingPlacementClearanceTiles())) { overlaps = true; break; }
        }
        if (!overlaps) return new Vector2(centerX, centerY);
    }
    const size = getMapWorldSize ? getMapWorldSize() : { w: 1200, h: 800 };
    return new Vector2(size.w / 2, size.h / 2);
}

function snapBuildingPositionToGrid(x, y, buildingType) {
    const { w, h } = getBuildingTiles(buildingType);
    let col = Math.max(0, Math.min(NAV_COLS - w, Math.floor(x / NAV_CELL - w/2 + 0.5)));
    let row = Math.max(0, Math.min(NAV_ROWS - h, Math.floor(y / NAV_CELL - h/2 + 0.5)));
    if (typeof isAreaValidForBuilding === 'function' && !isAreaValidForBuilding(col, col + w - 1, row, row + h - 1)) {
        for (let dr = -2; dr <= 2; dr++) for (let dc = -2; dc <= 2; dc++) {
            const nc = Math.max(0, Math.min(NAV_COLS - w, col + dc));
            const nr = Math.max(0, Math.min(NAV_ROWS - h, row + dr));
            if (isAreaValidForBuilding(nc, nc + w - 1, nr, nr + h - 1))
                return new Vector2((nc + w/2) * NAV_CELL, (nr + h/2) * NAV_CELL);
        }
    }
    return new Vector2((col + w/2) * NAV_CELL, (row + h/2) * NAV_CELL);
}
