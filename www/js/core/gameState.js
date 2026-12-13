// Глобальные переменные
let gameTime = 0;
let cameraX = 0, cameraY = 0;
let isDragging = false;
let lastMouseX = 0, lastMouseY = 0;
let buildings = [];
let warehouses = [];
let forests = [];
/** Пшеничные поля (2×2), отрисовка вместе с лесами. */
let wheatFields = [];
/** Поля льна (2×2), отрисовка вместе с лесами. */
let flaxFields = [];
/** Колодцы (1 тайл), источник воды; отрисовка с рыбой / лесами. */
let wells = [];
/** Участки с рыбой (1 тайл), отрисовка вместе с лесами. */
let fishSchools = [];
/** Дикие животные (1 тайл), отрисовка с fish_school / лесами. */
let wildAnimalHerds = [];
/** Месторождения песка (отрисовка вместе с лесами). */
let sandDeposits = [];
/** Месторождения глины. */
let clayDeposits = [];
/** Месторождения камня. */
let stoneDeposits = [];
/** Месторождения меди. */
let copperDeposits = [];
/** Месторождения олова. */
let tinDeposits = [];
let sawmills = [];
let carpenterShops = [];
let potteryShops = [];

/**
 * Удаляет здание из всех индексов и обновляет сетку навигации.
 * @param {Building} b
 */
function removeBuildingFromWorld(b) {
    if (!b) return;
    if ((b.type === 'copper_mine' || b.type === 'tin_mine') && Array.isArray(buildings)) {
        for (const ob of buildings) {
            if (!ob || ob.type !== 'residential_house' || !Array.isArray(ob.slots)) continue;
            for (const s of ob.slots) {
                const w = s && s.worker;
                if (!w || w.currentMine !== b) continue;
                if (typeof b.releaseWorkerSlot === 'function') b.releaseWorkerSlot(w.id);
                w.currentMine = null;
                w.state = 'idle_home';
                w.pathWaypoints = [];
                w.shiftWorkCyclesDone = 0;
            }
        }
    }
    if (b.type === 'residential_house' && Array.isArray(b.slots)) {
        for (const s of b.slots) {
            const w = s && s.worker;
            if (!w || !w.currentMine) continue;
            const m = w.currentMine;
            if (m && typeof m.releaseWorkerSlot === 'function') m.releaseWorkerSlot(w.id);
            w.currentMine = null;
        }
    }
    const idx = buildings.indexOf(b);
    if (idx >= 0) buildings.splice(idx, 1);

    const si = sandDeposits.indexOf(b);
    if (si >= 0) sandDeposits.splice(si, 1);

    const ci = clayDeposits.indexOf(b);
    if (ci >= 0) clayDeposits.splice(ci, 1);

    const sti = stoneDeposits.indexOf(b);
    if (sti >= 0) stoneDeposits.splice(sti, 1);

    const cui = copperDeposits.indexOf(b);
    if (cui >= 0) copperDeposits.splice(cui, 1);

    const tini = tinDeposits.indexOf(b);
    if (tini >= 0) tinDeposits.splice(tini, 1);

    if (b.type === 'copper_deposit' && typeof window.releaseHiddenDepositAnchor === 'function') {
        window.releaseHiddenDepositAnchor('copper', b.position.x, b.position.y);
    } else if (b.type === 'tin_deposit' && typeof window.releaseHiddenDepositAnchor === 'function') {
        window.releaseHiddenDepositAnchor('tin', b.position.x, b.position.y);
    }

    const fi = forests.indexOf(b);
    if (fi >= 0) forests.splice(fi, 1);

    const wfi = wheatFields.indexOf(b);
    if (wfi >= 0) wheatFields.splice(wfi, 1);

    const ffi = flaxFields.indexOf(b);
    if (ffi >= 0) flaxFields.splice(ffi, 1);

    const wellIdx = wells.indexOf(b);
    if (wellIdx >= 0) wells.splice(wellIdx, 1);

    const fsi = fishSchools.indexOf(b);
    if (fsi >= 0) fishSchools.splice(fsi, 1);

    const wai = wildAnimalHerds.indexOf(b);
    if (wai >= 0) wildAnimalHerds.splice(wai, 1);

    const whi = warehouses.indexOf(b);
    if (whi >= 0) warehouses.splice(whi, 1);

    const sawI = sawmills.indexOf(b);
    if (sawI >= 0) sawmills.splice(sawI, 1);

    const capI = carpenterShops.indexOf(b);
    if (capI >= 0) carpenterShops.splice(capI, 1);

    const potI = potteryShops.indexOf(b);
    if (potI >= 0) potteryShops.splice(potI, 1);

    if (typeof updateNavGrid === 'function') updateNavGrid();
}
window.removeBuildingFromWorld = removeBuildingFromWorld;
/** Здание или склад по id (для доставки на стройку / улучшение). */
function findSettlementTargetById(id) {
    if (!id) {
        return null;
    }
    const b = buildings.find((x) => x && x.id === id);
    if (b) {
        return b;
    }
    return warehouses.find((x) => x && x.id === id) || null;
}
window.findSettlementTargetById = findSettlementTargetById;

let globalQueue = null;
var showNavGrid = false; // var для доступа из onclick в HTML
var isometricView = true; // изометрическая проекция
const ZOOM_LEVELS = [1, 1.5, 2, 2.5];
var cameraScaleIndex = 0;
var cameraScale = 1;

function zoomIn() {
    if (cameraScaleIndex < ZOOM_LEVELS.length - 1) {
        cameraScaleIndex++;
        cameraScale = ZOOM_LEVELS[cameraScaleIndex];
        updateZoomButtons();
        if (typeof clampCameraToContentBounds === 'function') clampCameraToContentBounds();
        if (typeof window.invalidateGrassLandScreenTileCache === 'function') {
            window.invalidateGrassLandScreenTileCache();
        }
    }
}
function zoomOut() {
    if (cameraScaleIndex > 0) {
        cameraScaleIndex--;
        cameraScale = ZOOM_LEVELS[cameraScaleIndex];
        updateZoomButtons();
        if (typeof clampCameraToContentBounds === 'function') clampCameraToContentBounds();
        if (typeof window.invalidateGrassLandScreenTileCache === 'function') {
            window.invalidateGrassLandScreenTileCache();
        }
    }
}
function updateZoomButtons() {
    const el = document.getElementById('zoom-display');
    if (el) el.textContent = '×' + cameraScale;
}
window.zoomIn = zoomIn;
window.zoomOut = zoomOut;
window.updateZoomButtons = updateZoomButtons;

/** Множитель игрового времени для модератора (онлайн). В оффлайн-симуляции не применяется. */
window.moderatorGameTimeScale = 1;

window.getEffectiveGameTimeScale = function getEffectiveGameTimeScale() {
    if (typeof isOfflineSimulationRunning !== 'undefined' && isOfflineSimulationRunning) {
        return 1;
    }
    const raw = Number(window.moderatorGameTimeScale);
    if (!Number.isFinite(raw) || raw < 1) {
        return 1;
    }
    return Math.min(50, raw);
};

window.setModeratorGameTimeScale = function setModeratorGameTimeScale(n) {
    const allowed = [1, 2, 5, 10, 20, 50];
    const x = Number(n);
    window.moderatorGameTimeScale = allowed.includes(x) ? x : 1;
};

// Переменные для оффлайн-режима
let isOfflineSimulationRunning = false;
let offlineSimulationTime = 0;
let selectedOfflineTime = 3600;
let originalGameTime = 0;
let simulationStartState = null;
