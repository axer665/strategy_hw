function forceSync() {
    console.log('🔄 Принудительная синхронизация задач...');
    globalQueue.syncAssignedTasks();
    updateQueueInfo();
}

// Функция для обновления информации об очередях
function updateQueueInfo() {
    if (typeof window !== 'undefined' && window.showTaskQueueInfo === false) {
        return;
    }
    const globalQueueElement = document.getElementById('global-queue');
    const warehouseQueuesElement = document.getElementById('warehouse-queues');

    globalQueueElement.innerHTML = '<strong>Глобальная очередь (приоритеты динамические):</strong><br>';

    // Показываем информацию о синхронизации
    const assignmentInfo = globalQueue.getAssignmentInfo();
    const taskCounts = {
        pending: globalQueue.getPendingTaskCount(),
        assigned: globalQueue.getAssignedTaskCount(),
        inProgress: globalQueue.getInProgressTaskCount(),
        total: globalQueue.getTaskCount()
    };

    globalQueueElement.innerHTML += `
        <div style="font-size: 10px; color: #ccc; margin-bottom: 5px;">
            Задачи: ${taskCounts.pending}⏳ ${taskCounts.assigned}📋 ${taskCounts.inProgress}⚡ | Всего: ${taskCounts.total}<br>
            Назначено: ${assignmentInfo.totalAssigned} |
            <button onclick="forceSync()" style="font-size: 10px; padding: 2px 5px;">Синхронизировать</button>
        </div>
    `;

    const globalTasks = globalQueue.getTasksInfo();
    if (globalTasks.length === 0) {
        globalQueueElement.innerHTML += 'Нет задач<br>';
    } else {
        globalTasks.forEach(task => {
            const statusColor = task.status === 'pending' ? '#FFA500' :
                task.status === 'assigned' ? '#00FF00' :
                    task.status === 'in_progress' ? '#FF4444' : '#808080';

            // Проверяем синхронизацию для назначенных задач
            let syncStatus = '';
            if (task.status === 'assigned') {
                const assignment = assignmentInfo.assignments.find(a => a.taskId === task.id);
                if (assignment && !assignment.taskInQueue) {
                    syncStatus = ' ❌ НЕ СИНХРОНИЗИРОВАНА';
                } else {
                    syncStatus = ' ✅ Синхронизирована';
                }
            }

            let priorityColor = '#FFFFFF';
            if (task.priority > 800) priorityColor = '#FF4444';
            else if (task.priority > 500) priorityColor = '#FFA500';
            else if (task.priority > 200) priorityColor = '#FFFF00';
            else priorityColor = '#00FF00';

            globalQueueElement.innerHTML +=
                `<div class="queue-item" style="border-left: 3px solid ${statusColor}">
                ${task.description}<br>
                Приоритет: <span style="color: ${priorityColor}; font-weight: bold">${Math.round(task.priority)}</span> |
                Статус: ${task.status} | Работник: ${task.worker}${syncStatus}<br>
                Назначено: ${task.assignedTo}
            </div>`;
        });
    }

    warehouseQueuesElement.innerHTML = '<strong>Очереди складов:</strong><br>';
    if (warehouses.length === 0) {
        warehouseQueuesElement.innerHTML += 'Нет складов<br>';
    } else {
        warehouses.forEach((warehouse, index) => {
            const queueInfo = warehouse.getQueueInfo();
            warehouseQueuesElement.innerHTML +=
                `<div style="margin: 10px 0; padding: 5px; background: #555; border-radius: 5px;">
                    <strong>${warehouse.name}:</strong> ${queueInfo.tasksCount} задач,
                    ${queueInfo.freeWorkers}/${queueInfo.totalWorkers} свободных грузчиков<br>`;

            if (queueInfo.tasks.length > 0) {
                queueInfo.tasks.forEach(task => {
                    let taskPriorityColor = '#FFFFFF';
                    if (task.priority > 800) taskPriorityColor = '#FF4444';
                    else if (task.priority > 500) taskPriorityColor = '#FFA500';
                    else if (task.priority > 200) taskPriorityColor = '#FFFF00';
                    else taskPriorityColor = '#00FF00';

                    warehouseQueuesElement.innerHTML +=
                        `<div class="queue-item">${task.description} (приоритет: <span style="color: ${taskPriorityColor}">${task.priority}</span>, статус: ${task.status})</div>`;
                });
            }
            warehouseQueuesElement.innerHTML += `</div>`;
        });
    }

    globalQueue.validateNoDuplicates();
}

function updateConstructionInfo() {
    const el = document.getElementById('construction-info');
    if (!el) return;
    const builderHut = (Array.isArray(buildings) ? buildings : []).find((b) => b && b.type === 'builder_hut' && b.builder);
    const builder = builderHut ? builderHut.builder : null;
    if (builder) {
        const current = builder.currentBuildingId ? builder.currentBuildingId.substring(0, 6) : '—';
        el.innerHTML = `<strong>Стройки:</strong><br>
            <div class="queue-item">Строитель: <strong>${builder.state}</strong> | цель: ${current}</div>`;
    } else {
        el.innerHTML = '<strong>Стройки:</strong><br><div class="queue-item">Строитель не найден</div>';
    }

    const sites = (Array.isArray(buildings) ? buildings : []).filter(b => b && b.underConstruction && b.construction);
    if (sites.length === 0) {
        el.innerHTML += 'Нет строек<br>';
        return;
    }
    sites.forEach((s) => {
        const req = s.construction.required || {};
        const del = s.construction.delivered || {};
        const parts = Object.keys(req).map((k) => {
            const needTotal = Math.max(0, Math.floor(Number(req[k] || 0)));
            const delivered = Math.max(0, Math.floor(Number(del[k] || 0)));
            const stillNeeded = Math.max(0, needTotal - delivered);
            const whStock = getTotalWarehouseStockForMaterial(k);
            const label = getWarehouseResourceLabelRu(k);
            const missing = stillNeeded > 0 && whStock <= 0;
            const style = missing ? ' style="color:#ff8a80;font-weight:600"' : '';
            return `<span${style}>${escapeHtml(label)}: ${delivered}/${needTotal} (склад: ${whStock})</span>`;
        });
        let progressText = '';
        if (s.construction.status === 'building') {
            const total = Math.max(1, Number(s.construction.buildTimeMs || 0));
            const elapsed = Math.max(0, Number(s.construction.progressMs || 0));
            const pct = Math.min(100, Math.round((elapsed / total) * 100));
            const remainSec = Math.max(0, Math.ceil((total - elapsed) / 1000));
            progressText = `<br>Прогресс стройки: ${pct}% | осталось: ${remainSec}с`;
        } else if (s.construction.status === 'ready_to_build') {
            progressText = `<br>Прогресс стройки: 0% | ожидает строителя`;
        }
        el.innerHTML += `<div class="queue-item">
            ${s.plannedBuildCode || s.type} (${s.construction.status})<br>
            ${parts.join(' | ')}${progressText}
        </div>`;
    });

    const te = document.getElementById('terrain-editor-info');
    if (te) {
        te.innerHTML = `<strong>Редактор местности:</strong><br>
            <div class="queue-item">mode: ${window.terrainEditorMode ? 'ON' : 'OFF'} | brush: ${window.terrainBrush || 'land'}</div>`;
    }
}

// Функция для обновления информации о складах
function updateWarehouseInfo() {
    if (typeof window !== 'undefined' && window.showWarehouseInfo === false) {
        return;
    }
    const warehousesListElement = document.getElementById('warehouses-list');

    if (warehouses.length === 0) {
        warehousesListElement.innerHTML = '<div style="color: #888;">Нет складов</div>';
        return;
    }

    warehousesListElement.innerHTML = '';

    warehouses.forEach((warehouse, index) => {
        const info = warehouse.getWarehouseInfo();

        const warehouseElement = document.createElement('div');
        warehouseElement.className = 'warehouse-item';
        warehouseElement.style.borderLeftColor = warehouse.color;

        let fillColor = '#4CAF50';
        if (info.storagePercentage > 80) fillColor = '#FF4444';
        else if (info.storagePercentage > 60) fillColor = '#FFA500';

        warehouseElement.innerHTML = `
            <div style="margin-bottom: 8px;">
                <strong>${escapeHtml(info.name)}</strong>
                <span style="float: right; font-size: 10px; color: #ccc;">ID: ${escapeHtml(info.id.substr(0, 6))}</span>
            </div>

            <div style="font-size: 11px; margin-bottom: 5px;">
                📍 Позиция: (${Math.round(info.position.x)}, ${Math.round(info.position.y)})
            </div>

            ${buildWarehouseResourcesBlocksHtml(warehouse, info)}

            <div style="font-size: 11px; margin-bottom: 5px;">
                👷 Грузчики: ${info.workers.free}/${info.workers.total} свободно |
                📋 Задач: ${info.tasksInQueue}
            </div>

            <div style="font-size: 11px; margin-bottom: 3px;">
                💾 Хранилище: ${info.usedStorage}/${info.totalStorage} (${info.storagePercentage.toFixed(1)}%)
            </div>

            <div class="resource-bar">
                <div class="resource-fill" style="width: ${info.storagePercentage}%; background: ${fillColor};"></div>
            </div>

            <div style="font-size: 10px; color: #ccc; margin-top: 3px;">
                Свободно: ${info.freeStorage} мест
            </div>
        `;

        warehousesListElement.appendChild(warehouseElement);
    });
}

function spawnRandomBuildings() {
    // Random generation is disabled by design.
}

function clampCameraToContentBounds() {
    const canvas = document.getElementById('gameCanvas');
    if (!canvas) return;
    const viewW = canvas.width, viewH = canvas.height; // полный канвас — видимая область
    const WATER_MARGIN = 10 * ((typeof window !== 'undefined' && window.NAV_CELL) || 25); // макс. 10 тайлов за пределами суши
    const { minX, maxX, minY, maxY } = getMapContentBoundsPxWithMargin ? getMapContentBoundsPxWithMargin(WATER_MARGIN) : (() => {
        const b = getMapContentBoundsPx ? getMapContentBoundsPx() : { minX: 0, minY: 0, maxX: 1200, maxY: 800 };
        return { minX: b.minX - WATER_MARGIN, maxX: b.maxX + WATER_MARGIN, minY: b.minY - WATER_MARGIN, maxY: b.maxY + WATER_MARGIN };
    })();
    if (typeof isometricView !== 'undefined' && isometricView && getIsometricCameraBounds) {
        const { minU_cam, maxU_cam, minV_cam, maxV_cam } = getIsometricCameraBounds(minX, maxX, minY, maxY, viewW, viewH);
        let u = cameraX - cameraY, v = cameraX + cameraY;
        u = Math.max(minU_cam, Math.min(maxU_cam, u));
        v = Math.max(minV_cam, Math.min(maxV_cam, v));
        cameraX = (u + v) / 2;
        cameraY = (v - u) / 2;
    } else {
        const scale = (typeof cameraScale !== 'undefined') ? cameraScale : 1;
        const vw = viewW / scale, vh = viewH / scale;
        const minCamX = minX, maxCamX = Math.max(minX, maxX - vw);
        const minCamY = minY, maxCamY = Math.max(minY, maxY - vh);
        cameraX = Math.max(minCamX, Math.min(maxCamX, cameraX));
        cameraY = Math.max(minCamY, Math.min(maxCamY, cameraY));
    }
}

/** --- Панель сведений о здании (перетаскиваемый pop-up, без модалки) --- */
window.__buildingPopupBuildingId = null;
/** @type {null | { buildingId: string, role: string, index: number, labelRu: string }} */
window.__workerPopupState = null;

function escapeHtml(text) {
    if (text == null) return '';
    return String(text)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;');
}

/** Подписи ресурсов склада в UI (ключ из capacities / storage). */
const WAREHOUSE_RESOURCE_LABELS_RU = {
    wood: 'Дерево',
    wood_oak: 'Дубовая древесина',
    fish: 'Рыба',
    meat: 'Мясо',
    pig: 'Свинья',
    hides: 'Шкуры',
    leather: 'Кожа',
    sand: 'Песок',
    clay: 'Глина',
    copper: 'Медь',
    copper_ingot: 'Медный слиток',
    tin_ingot: 'Оловянный слиток',
    bronze_ingot: 'Бронзовый слиток',
    bronze_weapon_blank: 'Бронзовая оружейная болванка',
    bronze_spear: 'Бронзовое копьё',
    bronze_knife: 'Бронзовый нож',
    simple_wooden_bow: 'Простой деревянный лук',
    bronze_arrow_quiver: 'Колчан бронзовых стрел',
    work_tools: 'Рабочие инструменты',
    tin: 'Олово',
    stone: 'Камень',
    planks: 'Доски',
    wheat: 'Пшеница',
    flax: 'Лён',
    linen_thread: 'Льняная нить',
    paper: 'Бумага',
    flour: 'Мука',
    bread: 'Хлеб',
    sausage: 'Колбаса',
    coal: 'Уголь',
    water: 'Вода',
    fried_fish: 'Жареная рыба',
    fried_meat: 'Жареное мясо',
    drinking_water: 'Питьевая вода',
    tables: 'Столы',
    chairs: 'Стулья',
    stools: 'Табуреты',
    furniture: 'Мебель',
    wooden_tableware: 'Деревянные столовые приборы',
    roof_tiles: 'Черепица',
    clay_wares: 'Глиняная посуда',
    fish_feed: 'Прикорм для рыб',
    beast_lure: 'Приманка для зверей',
};

function getWarehouseResourceLabelRu(key) {
    if (!key) return '';
    return WAREHOUSE_RESOURCE_LABELS_RU[key] || String(key);
}

/** Код текущего/ожидающего заказа в мастерской с очередью craftQueue. */
function getCraftWorkshopOrderCode(building, craftWorker) {
    const queuedEntry = (building.craftQueue || []).find((q) => q && q.amount > 0);
    return (
        (building.activeOrder && building.activeOrder.itemCode) ||
        (queuedEntry && queuedEntry.itemCode) ||
        (craftWorker && craftWorker.currentOrder && craftWorker.currentOrder.itemCode) ||
        ''
    );
}

/** Нехватка материалов на внутреннем складе здания для рецепта (до списания при старте). */
function formatWorkshopMaterialShortage(building, recipe, materialsConsumed) {
    if (!recipe || typeof building.getResourceAmount !== 'function') return '—';
    if (materialsConsumed) return 'материалы уже списаны, идёт изготовление';
    const missing = [];
    for (const key of Object.keys(recipe)) {
        if (key === 'workMs') continue;
        const need = Number(recipe[key]) || 0;
        if (need <= 0) continue;
        const have = building.getResourceAmount(key);
        if (have < need) {
            missing.push(
                `${getWarehouseResourceLabelRu(key)}: не хватает ${need - have} (есть ${have} из ${need})`
            );
        }
    }
    return missing.length > 0 ? missing.join('; ') : 'всё в наличии на складе мастерской';
}

/** Типы задач доставки материалов в мастерские с заказным производством. */
const CRAFT_WORKSHOP_DELIVERY_TASKS = {
    armor_workshop: {
        leather: 'deliver_leather_armor_workshop',
        linen_thread: 'deliver_linen_thread_armor_workshop',
        work_tools: 'deliver_work_tools_armor_workshop',
    },
    bronze_weapons_workshop: {
        wood: 'deliver_wood_bronze_weapons_workshop',
        leather: 'deliver_leather_bronze_weapons_workshop',
        linen_thread: 'deliver_linen_thread_bronze_weapons_workshop',
        bronze_weapon_blank: 'deliver_bronze_weapon_blank_bronze_weapons_workshop',
    },
};

function countWorkshopDeliveryInFlight(buildingId, taskType) {
    if (!buildingId || !taskType || !globalQueue || !globalQueue.tasks) return 0;
    let n = 0;
    for (const t of globalQueue.tasks.values()) {
        if (!t || t.type !== taskType || t.targetId !== buildingId) continue;
        if (t.status === 'pending' || t.status === 'assigned' || t.status === 'in_progress') n += 1;
    }
    return n;
}

/** Сводка по складам поселения и доставке в мастерскую (для диагностики «нет ресурсов» vs «ждут грузчиков»). */
function formatCraftWorkshopWarehouseSupply(building, materialKeys) {
    if (!building || !Array.isArray(materialKeys) || materialKeys.length === 0) return '—';
    const deliveryMap = CRAFT_WORKSHOP_DELIVERY_TASKS[building.type] || {};
    const bid = building.id;
    const lines = [];
    for (const key of materialKeys) {
        const whStock = getTotalWarehouseStockForMaterial(key);
        const taskType = deliveryMap[key];
        const inFlight = taskType ? countWorkshopDeliveryInFlight(bid, taskType) : 0;
        const label = getWarehouseResourceLabelRu(key);
        const parts = [`на складах: ${whStock}`];
        if (inFlight > 0) parts.push(`в пути: ${inFlight}`);
        if (whStock <= 0) {
            parts.push(inFlight > 0 ? 'ждём привоз' : 'нет на складах — грузчики не смогут привезти');
        } else if (inFlight <= 0) {
            parts.push('есть на складах — ждёт грузчиков склада (очередь задач)');
        }
        lines.push(`${label}: ${parts.join(', ')}`);
    }
    return lines.join('; ');
}

function getCraftWorkshopDeliveryMaterialKeys(buildingType, recipe) {
    const fromRecipe = [];
    if (recipe) {
        for (const key of Object.keys(recipe)) {
            if (key === 'workMs') continue;
            if ((Number(recipe[key]) || 0) > 0 && !fromRecipe.includes(key)) fromRecipe.push(key);
        }
    }
    const deliveryMap = CRAFT_WORKSHOP_DELIVERY_TASKS[buildingType];
    if (!deliveryMap) return fromRecipe;
    const keys = Object.keys(deliveryMap);
    if (fromRecipe.length === 0) return keys;
    const merged = [...fromRecipe];
    for (const k of keys) {
        if (!merged.includes(k)) merged.push(k);
    }
    return merged;
}

function getCraftWorkshopOrderStatusText(building, craftWorker, workTimeDefault) {
    const queuedEntry = (building.craftQueue || []).find((q) => q && q.amount > 0);
    const orderCode = getCraftWorkshopOrderCode(building, craftWorker);
    if (!orderCode) return 'нет — можно выбрать заказ ниже';
    const orderLabel = getWarehouseResourceLabelRu(orderCode);
    if (building.activeOrder && craftWorker && craftWorker.state === 'working') {
        const workMs =
            typeof craftWorker._workTimeMs === 'function' ? craftWorker._workTimeMs() : workTimeDefault;
        const pct = workMs > 0 ? Math.min(100, Math.round((craftWorker.craftWorkProgress / workMs) * 100)) : 0;
        return `${orderLabel} — изготовление, ${pct}%`;
    }
    if (building.activeOrder || (craftWorker && (craftWorker.state === 'preparing' || craftWorker.state === 'working'))) {
        return craftWorker && craftWorker.state === 'preparing'
            ? `${orderLabel} — подготовка к работе`
            : `${orderLabel} — в работе`;
    }
    if (queuedEntry) return `${orderLabel} — заказано, ожидает мастера`;
    return orderLabel;
}

/** HTML-блоки со строками «ресурс: текущий/ёмкость» для панели складов. */
function buildWarehouseResourcesBlocksHtml(warehouse, info) {
    if (!warehouse || !info || !info.capacities) return '';
    const cap = info.capacities;
    const order = [
        'wood',
        'wood_oak',
        'planks',
        'sand',
        'clay',
        'stone',
        'copper',
        'copper_ingot',
        'tin',
        'tin_ingot',
        'bronze_ingot',
        'bronze_weapon_blank',
        'work_tools',
        'fish',
        'meat',
        'pig',
        'hides',
        'wheat',
        'flour',
        'bread',
        'coal',
        'water',
        'fried_fish',
        'fried_meat',
        'drinking_water',
        'tables',
        'chairs',
        'stools',
        'furniture',
        'wooden_tableware',
        'roof_tiles',
        'clay_wares',
        'fish_feed',
        'beast_lure',
    ];
    const used = new Set();
    const bulk = [];
    const furniture = [];
    const pushKey = (k, targetArr) => {
        const max = Number(cap[k]);
        if (!Number.isFinite(max) || max <= 0) return;
        if (used.has(k)) return;
        used.add(k);
        const cur = Math.max(0, Math.floor(Number(warehouse.getResourceAmount(k)) || 0));
        const label = escapeHtml(getWarehouseResourceLabelRu(k));
        targetArr.push(`${label}: <strong>${cur}/${max}</strong>`);
    };
    const isFurn = (k) =>
        k === 'tables' ||
        k === 'chairs' ||
        k === 'stools' ||
        k === 'furniture' ||
        k === 'wooden_tableware' ||
        k === 'roof_tiles' ||
        k === 'clay_wares';
    for (const k of order) {
        pushKey(k, isFurn(k) ? furniture : bulk);
    }
    const rest = Object.keys(cap)
        .filter((k) => !used.has(k))
        .sort();
    for (const k of rest) {
        pushKey(k, isFurn(k) ? furniture : bulk);
    }
    let out = '';
    if (bulk.length) {
        out += `<div style="font-size: 11px; margin-bottom: 5px;">${bulk.join(' | ')}</div>`;
    }
    if (furniture.length) {
        out += `<div style="font-size: 11px; margin-bottom: 5px;">${furniture.join(' | ')}</div>`;
    }
    return out;
}

/** Оставшееся время для UI (мс → краткая строка). */
function formatMsCountdownRu(ms) {
    if (ms == null || !Number.isFinite(ms) || ms <= 0) return 'скоро';
    const sec = Math.ceil(ms / 1000);
    if (sec < 60) return `${sec} с`;
    const min = Math.floor(sec / 60);
    const s2 = sec % 60;
    if (min >= 60) {
        const h = Math.floor(min / 60);
        const m2 = min % 60;
        return `${h} ч ${m2} мин`;
    }
    return s2 > 0 ? `${min} мин ${s2} с` : `${min} мин`;
}

function getBuildingPickLayer(type) {
    const order = {
        forest: 0,
        oak_forest: 0,
        wheat_field: 0,
        flax_field: 0,
        fish_school: 1,
        well: 1,
        wild_animals: 2,
        sand_deposit: 3,
        sand_quarry: 3,
        clay_deposit: 4,
        clay_quarry: 4,
        stone_deposit: 5,
        stone_quarry: 5,
        copper_deposit: 4,
        tin_deposit: 4,
        copper_mine: 4,
        tin_mine: 4,
        residential_house: 6
    };
    return Object.prototype.hasOwnProperty.call(order, type) ? order[type] : 100;
}

function pointInBuildingFootprint(wx, wy, building) {
    if (!building || !building.position) return false;
    const fs = typeof getBuildingPixelSize === 'function' ? getBuildingPixelSize(building) : { w: 50, h: 50 };
    const halfW = fs.w / 2;
    const halfH = fs.h / 2;
    const bx = building.position.x;
    const by = building.position.y;
    return wx >= bx - halfW && wx <= bx + halfW && wy >= by - halfH && wy <= by + halfH;
}

function pickBuildingAtWorld(wx, wy) {
    if (!Array.isArray(buildings)) return null;
    let best = null;
    let bestScore = -Infinity;
    for (let i = 0; i < buildings.length; i++) {
        const b = buildings[i];
        if (!b) continue;
        if (!pointInBuildingFootprint(wx, wy, b)) continue;
        const layer = getBuildingPickLayer(b.type);
        const score = layer * 100000 + i;
        if (score > bestScore) {
            bestScore = score;
            best = b;
        }
    }
    return best;
}

/** Слоты персонала здания: роль, индекс (для грузчиков), подпись, ссылка на агента. */
function getStaffWorkerDescriptors(building) {
    const out = [];
    if (!building) return out;
    const t = building.type;
    const pushIf = (agent, role, index, labelRu) => {
        if (agent) out.push({ role, index, labelRu, agent });
    };
    if (t === 'warehouse') {
        (building.workers || []).forEach((agent, i) => {
            pushIf(agent, 'warehouse', i, `Грузчик ${i + 1}`);
        });
        return out;
    }
    if (t === 'builder_hut') {
        pushIf(building.builder, 'builder', 0, 'Строитель');
        pushIf(building.hauler, 'hauler', 0, 'Возчик');
        return out;
    }
    if (t === 'tavern') {
        pushIf(building.cook, 'cook', 0, 'Харчевник (трактирщик)');
        return out;
    }
    if (t === 'specialists_hall') {
        pushIf(building.owner, 'specialists_hall_owner', 0, 'Владелец зала');
        return out;
    }
    if (t === 'lumberjack_hut' || t === 'oak_lumberjack_hut' || t === 'drovosek_hut' || t === 'lumberjack_hut_oak') {
        pushIf(building.lumberjack, 'lumberjack', 0, 'Лесоруб');
    }
    if (t === 'forester_hut' || t === 'forester_hut_oak') pushIf(building.forester, 'forester', 0, 'Лесник');
    if (t === 'fisher_hut') pushIf(building.fisher, 'fisher', 0, 'Рыбак');
    if (t === 'hunter_hut') pushIf(building.hunter, 'hunter', 0, 'Охотник');
    if (t === 'farm') pushIf(building.farmer, 'farmer', 0, 'Фермер');
    if (t === 'sand_digger_hut') pushIf(building.sandDigger, 'sand_digger', 0, 'Пескокопатель');
    if (t === 'clay_miner_hut') pushIf(building.clayMiner, 'clay_miner', 0, 'Глиномес');
    if (t === 'stone_mason_hut') pushIf(building.stoneMason, 'stone_mason', 0, 'Каменотёс');
    if (t === 'sawmill') pushIf(building.carpenter, 'carpenter', 0, 'Плотник');
    if (t === 'mill') pushIf(building.miller, 'miller', 0, 'Мельник');
    if (t === 'bakery') pushIf(building.baker, 'baker', 0, 'Пекарь');
    if (t === 'charcoal_burner_hut') pushIf(building.charcoalBurner, 'charcoal_burner', 0, 'Углежог');
    if (t === 'copper_smeltery') pushIf(building.smelter, 'copper_smelter', 0, 'Плавильщик');
    if (t === 'tin_smeltery') pushIf(building.smelter, 'tin_smelter', 0, 'Плавильщик');
    if (t === 'bronze_smeltery') pushIf(building.smelter, 'bronze_smelter', 0, 'Плавильщик');
    if (t === 'boilermaker_hut') pushIf(building.boilermaker, 'boilermaker', 0, 'Котельщик');
    if (t === 'pig_farm') pushIf(building.pigFarmer, 'pig_farmer', 0, 'Свиновод');
    if (t === 'butcher_shop') pushIf(building.butcher, 'butcher', 0, 'Мясник');
    if (t === 'sausage_factory') pushIf(building.sausageMaker, 'sausage_maker', 0, 'Колбасник');
    if (t === 'tannery') pushIf(building.tanner, 'tanner', 0, 'Дубильщик');
    if (t === 'flax_workshop') pushIf(building.flaxGatherer, 'flax_gatherer', 0, 'Сборщик льна');
    if (t === 'spinning_workshop') pushIf(building.spinner, 'spinner', 0, 'Пряха');
    if (t === 'paper_factory') pushIf(building.paperMaster, 'paper_master', 0, 'Мастер бумажной продукции');
    if (t === 'book_workshop') pushIf(building.bookBinder, 'book_binder', 0, 'Переплетчик');
    if (t === 'armor_workshop') pushIf(building.armorer, 'armorer', 0, 'Мастер-бронник');
    if (t === 'bronze_forge') pushIf(building.bronzeSmith, 'bronze_smith', 0, 'Кузнец (бронза)');
    if (t === 'bronze_weapons_workshop')
        pushIf(building.bronzeWeaponsmith, 'bronze_weaponsmith', 0, 'Оружейник (бронза)');
    if (t === 'carpenter_shop' || t === 'carpenter_shop_v2') pushIf(building.carpenter, 'carpenter', 0, 'Столяр');
    if (t === 'pottery_shop') pushIf(building.potter, 'potter', 0, 'Гончар');
    if (t === 'universal_workshop') pushIf(building.master, 'universal_master', 0, 'Мастер');
    if (t === 'residential_house' && Array.isArray(building.slots)) {
        building.slots.forEach((slot, i) => {
            if (!slot || !slot.worker) return;
            const lab =
                slot.worker.profession === 'soldier'
                    ? `Солдат (${i + 1})`
                    : slot.worker.profession === 'miner'
                      ? `Шахтёр (${i + 1})`
                      : `Жилец (${i + 1})`;
            pushIf(slot.worker, 'resident', i, lab);
        });
    }
    return out;
}

function resolveStaffWorkerAgent(building, role, index) {
    if (!building) return null;
    switch (role) {
        case 'warehouse':
            return (building.workers || [])[index] || null;
        case 'builder':
            return building.builder || null;
        case 'hauler':
            return building.hauler || null;
        case 'cook':
            return building.cook || null;
        case 'specialists_hall_owner':
            return building.owner || null;
        case 'lumberjack':
            return building.lumberjack || null;
        case 'forester':
            return building.forester || null;
        case 'fisher':
            return building.fisher || null;
        case 'hunter':
            return building.hunter || null;
        case 'farmer':
            return building.farmer || null;
        case 'sand_digger':
            return building.sandDigger || null;
        case 'clay_miner':
            return building.clayMiner || null;
        case 'stone_mason':
            return building.stoneMason || null;
        case 'carpenter':
            return building.carpenter || null;
        case 'miller':
            return building.miller || null;
        case 'baker':
            return building.baker || null;
        case 'charcoal_burner':
            return building.charcoalBurner || null;
        case 'copper_smelter':
        case 'tin_smelter':
        case 'bronze_smelter':
            return building.smelter || null;
        case 'boilermaker':
            return building.boilermaker || null;
        case 'pig_farmer':
            return building.pigFarmer || null;
        case 'butcher':
            return building.butcher || null;
        case 'sausage_maker':
            return building.sausageMaker || null;
        case 'tanner':
            return building.tanner || null;
        case 'flax_gatherer':
            return building.flaxGatherer || null;
        case 'spinner':
            return building.spinner || null;
        case 'paper_master':
            return building.paperMaster || null;
        case 'book_binder':
            return building.bookBinder || null;
        case 'armorer':
            return building.armorer || null;
        case 'bronze_smith':
            return building.bronzeSmith || null;
        case 'bronze_weaponsmith':
            return building.bronzeWeaponsmith || null;
        case 'potter':
            return building.potter || null;
        case 'universal_master':
            return building.master || null;
        case 'resident':
            return building.slots && building.slots[index] ? building.slots[index].worker || null : null;
        default:
            return null;
    }
}

function pickStaffWorkerAtWorld(wx, wy) {
    const R = 28;
    if (!Array.isArray(buildings)) return null;
    let best = null;
    let bestD = Infinity;
    for (let i = 0; i < buildings.length; i++) {
        const b = buildings[i];
        if (!b) continue;
        const descs = getStaffWorkerDescriptors(b);
        for (let j = 0; j < descs.length; j++) {
            const d = descs[j];
            const agent = d.agent;
            if (!agent) continue;
            let px;
            let py;
            if (agent.position) {
                px = agent.position.x;
                py = agent.position.y;
            } else {
                continue;
            }
            const dist = Math.hypot(wx - px, wy - py);
            if (dist <= R && dist < bestD) {
                bestD = dist;
                best = { building: b, role: d.role, index: d.index, labelRu: d.labelRu, agent };
            }
        }
    }
    return best;
}

function staffNeedPhaseLabelRu(phase) {
    const map = {
        eating: 'приём пищи в здании',
        drinking: 'питьё в здании',
        walk_tavern: 'путь в харчевню',
        walk_home_provision: 'несёт провиант со харчевни домой',
        walk_forest_emergency: 'путь в лес (ягоды)',
        forest_emergency_forage: 'в лесу: ягоды (реальное время)',
        walk_fish_emergency: 'путь к косяку рыбы (вода)',
        fish_emergency_water: 'у косяка: вода (реальное время)',
        walk_home_after_emergency: 'возврат после самообеспечения',
    };
    if (!phase) return '—';
    return map[phase] || String(phase);
}

function staffNeedWantLabelRu(want) {
    if (want === 'water') return 'питьевая вода';
    if (want === 'food') return 'жареная еда (рыба или мясо)';
    return want ? String(want) : '—';
}

function staffNeedCarryLabelRu(carry) {
    if (carry === 'drinking_water') return 'питьевая вода';
    if (carry === 'fried_fish') return 'жареная рыба';
    if (carry === 'fried_meat') return 'жареное мясо';
    return carry ? String(carry) : '—';
}

function staffNeedEmergencyForageTotalMs() {
    const w = typeof CONFIG !== 'undefined' && CONFIG.WORKER_NEEDS;
    const v = w && typeof w.EMERGENCY_FORAGE_MS === 'number' ? w.EMERGENCY_FORAGE_MS : 20 * 60 * 1000;
    return Math.max(1, v);
}

function staffNeedEmergencyForageRemainingMs(agent) {
    const total = staffNeedEmergencyForageTotalMs();
    const elapsed = typeof agent.staffNeedTimer === 'number' && agent.staffNeedTimer > 0 ? agent.staffNeedTimer : 0;
    return Math.max(0, total - elapsed);
}

/** Человекочитаемый остаток реального времени (мс → «N мин M с»). */
function formatWallDurationShortRu(ms) {
    const msCeil = Math.max(0, Math.ceil(ms));
    const totalSec = Math.ceil(msCeil / 1000);
    const m = Math.floor(totalSec / 60);
    const s = totalSec % 60;
    if (totalSec <= 0) return 'меньше секунды';
    if (m <= 0) return `${s} с`;
    if (s === 0) return `${m} мин`;
    return `${m} мин ${s} с`;
}

/** Доп. строки в карточке работника: куда идёт в харчевню и что несёт обратно. */
function staffNeedTavernTripExtraRowsHtml(agent) {
    if (!agent) return '';
    const parts = [];
    if (agent.staffNeedPhase === 'walk_tavern' && agent.staffNeedTavernId) {
        const tavern =
            typeof buildings !== 'undefined' && Array.isArray(buildings)
                ? buildings.find((b) => b && b.id === agent.staffNeedTavernId)
                : null;
        const idFull = String(agent.staffNeedTavernId);
        const idShort = idFull.length > 14 ? `${idFull.slice(0, 14)}…` : idFull;
        let where = `харчевня, id ${idShort}`;
        if (tavern && tavern.position) {
            where += ` · коорд. (${Math.round(tavern.position.x)}, ${Math.round(tavern.position.y)})`;
        }
        const prov = staffNeedWantLabelRu(agent.staffNeedWant);
        parts.push(binfoRow('Цель похода', escapeHtml(`${where}; провиант: ${prov}`)));
    } else if (agent.staffNeedPhase === 'walk_home_provision' && agent.staffNeedTavernId) {
        const tavern =
            typeof buildings !== 'undefined' && Array.isArray(buildings)
                ? buildings.find((b) => b && b.id === agent.staffNeedTavernId)
                : null;
        const idFull = String(agent.staffNeedTavernId);
        const idShort = idFull.length > 14 ? `${idFull.slice(0, 14)}…` : idFull;
        let where = `харчевня id ${idShort}`;
        if (tavern && tavern.position) {
            where += ` · (${Math.round(tavern.position.x)}, ${Math.round(tavern.position.y)})`;
        }
        const cargo = staffNeedCarryLabelRu(agent.staffNeedCarryType);
        parts.push(binfoRow('Несёт со харчевни', escapeHtml(`${where}: ${cargo}`)));
    }
    return parts.join('');
}

/** Карточка работника: поход в лес / к косяку при отсутствии провианта дома и в харчевнях. */
function staffNeedEmergencyTripExtraRowsHtml(agent) {
    if (!agent || !agent.staffNeedEmergencyTargetId) return '';
    const tid = String(agent.staffNeedEmergencyTargetId);
    const idShort = tid.length > 14 ? `${tid.slice(0, 14)}…` : tid;
    const parts = [];
    const ph = agent.staffNeedPhase;
    const totalDur = formatWallDurationShortRu(staffNeedEmergencyForageTotalMs());
    if (ph === 'walk_forest_emergency') {
        const fr =
            typeof forests !== 'undefined' && Array.isArray(forests)
                ? forests.find((f) => f && f.id === agent.staffNeedEmergencyTargetId)
                : null;
        let where = `лес, id ${idShort}`;
        if (fr && fr.position) {
            where += ` · (${Math.round(fr.position.x)}, ${Math.round(fr.position.y)})`;
        }
        parts.push(
            binfoRow(
                'Самообеспечение',
                escapeHtml(
                    `${where}; идёт к месту сбора ягод. После прибытия — ${totalDur} реального времени без ускорения игры`
                )
            )
        );
    } else if (ph === 'forest_emergency_forage') {
        const left = formatWallDurationShortRu(staffNeedEmergencyForageRemainingMs(agent));
        parts.push(
            binfoRow(
                'Самообеспечение',
                escapeHtml(`В лесу: ягоды. Осталось ${left} реального времени (всего ${totalDur})`)
            )
        );
    } else if (ph === 'walk_fish_emergency') {
        const fsch =
            typeof fishSchools !== 'undefined' && Array.isArray(fishSchools)
                ? fishSchools.find((s) => s && s.id === agent.staffNeedEmergencyTargetId)
                : null;
        let where = `косяк рыбы, id ${idShort}`;
        if (fsch && fsch.position) {
            where += ` · (${Math.round(fsch.position.x)}, ${Math.round(fsch.position.y)})`;
        }
        parts.push(
            binfoRow(
                'Самообеспечение',
                escapeHtml(
                    `${where}; идёт к воде. После прибытия — ${totalDur} реального времени (вода, костёр) без ускорения игры`
                )
            )
        );
    } else if (ph === 'fish_emergency_water') {
        const left = formatWallDurationShortRu(staffNeedEmergencyForageRemainingMs(agent));
        parts.push(
            binfoRow(
                'Самообеспечение',
                escapeHtml(`У косяка: вода и кипячение. Осталось ${left} реального времени (всего ${totalDur})`)
            )
        );
    } else if (ph === 'walk_home_after_emergency') {
        parts.push(binfoRow('Самообеспечение', escapeHtml('Возврат к месту работы')));
    }
    return parts.join('');
}

function formatTavernVisitorReservationsHtml(building) {
    if (
        !building ||
        building.type !== 'tavern' ||
        typeof building.getVisitorProvisionReservationsForDisplay !== 'function'
    ) {
        return '';
    }
    const rows = building.getVisitorProvisionReservationsForDisplay();
    if (!rows.length) return '';
    const kindRu = (k) => (k === 'water' ? 'питьевая вода' : k === 'food' ? 'жареная еда' : String(k));
    const lines = [];
    lines.push('<div class="building-staff-section">');
    lines.push('<div class="building-staff-section__subtitle">Резерв провианта для гостей (в пути)</div>');
    rows.forEach((r, idx) => {
        const k = kindRu(r.kind);
        const wid =
            r.workerId != null && r.workerId !== ''
                ? `id работника: ${r.workerId}`
                : 'id работника не задан (роль без поля id)';
        lines.push(binfoRow(`Очередь ${idx + 1}`, escapeHtml(`${k} · ${wid}`)));
    });
    lines.push('</div>');
    return lines.join('');
}

function formatStaffProvisionsAndStaffSectionHtml(building) {
    if (typeof getStaffWorkerCount !== 'function' || typeof getStaffProvisionCapacity !== 'function') {
        return '';
    }
    const w = getStaffWorkerCount(building);
    if (w <= 0 || typeof building.getResourceAmount !== 'function') {
        return '';
    }
    const capF = getStaffProvisionCapacity(building, 'fried_fish');
    const capM = getStaffProvisionCapacity(building, 'fried_meat');
    const capD = getStaffProvisionCapacity(building, 'drinking_water');
    const isTavern = building.type === 'tavern';
    const ff = isTavern
        ? building.getResourceAmount('staff_fried_fish') || 0
        : building.getResourceAmount('fried_fish') || 0;
    const fm = isTavern
        ? building.getResourceAmount('staff_fried_meat') || 0
        : building.getResourceAmount('fried_meat') || 0;
    const dw = isTavern
        ? building.getResourceAmount('staff_drinking_water') || 0
        : building.getResourceAmount('drinking_water') || 0;
    const foodTotal = ff + fm;
    const mealsNote =
        foodTotal >= w ? `порций еды хватает на приём для всех (${w})` : `мало еды для одновременного приёма (${foodTotal} порц. при ${w} сотр.)`;
    const waterNote = dw >= w ? 'воды хватает на приём для всех' : `мало воды для одновременного приёма (${dw} при ${w} сотр.)`;
    const descs = getStaffWorkerDescriptors(building);
    const bid = String(building.id || '').replace(/"/g, '&quot;');
    const lines = [];
    lines.push('<div class="building-staff-section">');
    lines.push('<div class="building-staff-section__title">Провиант персонала</div>');
    lines.push(
        binfoRow(
            'Сотрудников',
            escapeHtml(String(w))
        )
    );
    lines.push(binfoRow('Жареная рыба', escapeHtml(`${ff} / ${capF}`)));
    lines.push(binfoRow('Жареное мясо', escapeHtml(`${fm} / ${capM}`)));
    lines.push(binfoRow('Питьевая вода', escapeHtml(`${dw} / ${capD}`)));
    lines.push(binfoRow('Еда (оценка)', escapeHtml(mealsNote)));
    lines.push(binfoRow('Вода (оценка)', escapeHtml(waterNote)));
    if (descs.length) {
        lines.push('<div class="building-staff-section__subtitle">Карточки сотрудников</div>');
        lines.push('<div class="building-staff-section__buttons">');
        descs.forEach((d) => {
            const lr = escapeHtml(d.labelRu);
            lines.push(
                '<button type="button" class="staff-worker-info-btn" data-building-id="' +
                    bid +
                    '" data-worker-role="' +
                    escapeHtml(d.role) +
                    '" data-worker-index="' +
                    d.index +
                    '" data-worker-label="' +
                    lr +
                    '">' +
                    lr +
                    '</button>'
            );
        });
        lines.push('</div>');
    }
    lines.push('</div>');
    return lines.join('');
}

function formatWorkerDetailsHtml(agent, building, labelRu) {
    const parts = [];
    const btitle = building ? getBuildingTypeTitleRu(building.type) : '—';
    parts.push(binfoRow('Здание', escapeHtml(btitle)));
    parts.push(binfoRow('Должность', escapeHtml(labelRu || '—')));
    if (building && building.id) {
        parts.push(binfoRow('ID здания', escapeHtml(String(building.id).slice(0, 12))));
    }
    let px;
    let py;
    if (agent && agent.position) {
        px = agent.position.x;
        py = agent.position.y;
    } else if (agent && agent.tavern && agent.tavern.position) {
        px = agent.tavern.position.x;
        py = agent.tavern.position.y;
    } else if (agent && agent.specialistsHall && agent.specialistsHall.position) {
        px = agent.specialistsHall.position.x;
        py = agent.specialistsHall.position.y;
    }
    if (px != null && py != null) {
        parts.push(binfoRow('Позиция', `${Math.round(px)}, ${Math.round(py)}`));
    }
    const crit =
        (typeof CONFIG !== 'undefined' &&
            CONFIG.WORKER_NEEDS &&
            typeof CONFIG.WORKER_NEEDS.CRITICAL_LEVEL === 'number' &&
            CONFIG.WORKER_NEEDS.CRITICAL_LEVEL) ||
        0.95;
    const critPct = Math.round(crit * 100);
    if (typeof agent.hunger === 'number' || typeof agent.thirst === 'number') {
        const h = typeof agent.hunger === 'number' ? Math.round(agent.hunger * 100) : '—';
        const t = typeof agent.thirst === 'number' ? Math.round(agent.thirst * 100) : '—';
        const hWarn = typeof agent.hunger === 'number' && agent.hunger >= crit ? ' (критично)' : '';
        const tWarn = typeof agent.thirst === 'number' && agent.thirst >= crit ? ' (критично)' : '';
        parts.push(binfoRow('Голод', escapeHtml(`${h}%${hWarn}`)));
        parts.push(binfoRow('Жажда', escapeHtml(`${t}%${tWarn}`)));
        parts.push(binfoRow('Порог критичности', escapeHtml(`${critPct}%`)));
    } else {
        parts.push(binfoRow('Голод / жажда', 'не симулируются для этой роли'));
    }
    if (agent.staffNeedPhase != null && agent.staffNeedPhase !== '') {
        parts.push(binfoRow('Потребность (фаза)', escapeHtml(staffNeedPhaseLabelRu(agent.staffNeedPhase))));
    }
    const tavernTripRows = staffNeedTavernTripExtraRowsHtml(agent);
    if (tavernTripRows) parts.push(tavernTripRows);
    const emergencyTripRows = staffNeedEmergencyTripExtraRowsHtml(agent);
    if (emergencyTripRows) parts.push(emergencyTripRows);
    if (typeof agent.staffNeedsAllowSelfFetch === 'boolean') {
        parts.push(
            binfoRow(
                'Самовыезд в харчевню',
                agent.staffNeedsAllowSelfFetch ? 'да' : 'нет (только запас в здании)'
            )
        );
    }
    if (agent.state != null) {
        parts.push(binfoRow('Состояние', escapeHtml(String(agent.state))));
    }
    if (agent.currentTask && typeof agent.currentTask.getDescription === 'function') {
        parts.push(binfoRow('Текущая задача', escapeHtml(agent.currentTask.getDescription())));
    }
    if (agent.pendingDish != null) {
        parts.push(binfoRow('Рецепт (харчевня)', escapeHtml(String(agent.pendingDish))));
    }
    if (agent.isCarrying === true) {
        const bits = [];
        if (agent.carryAmount != null) bits.push(String(agent.carryAmount) + ' ед.');
        if (agent.carryingType) bits.push(String(agent.carryingType));
        parts.push(binfoRow('Несёт', escapeHtml(bits.join(', ') || 'да')));
    }
    if (agent.staffNeedCarryType) {
        parts.push(binfoRow('Несёт (провиант)', escapeHtml(String(agent.staffNeedCarryType))));
    }
    return parts.join('');
}

function showWorkerInfoPopup(building, descriptor) {
    const popup = document.getElementById('worker-info-popup');
    if (!popup || !building || !descriptor) return;
    window.__workerPopupState = {
        buildingId: building.id,
        role: descriptor.role,
        index: descriptor.index,
        labelRu: descriptor.labelRu || 'Работник',
    };
    const titleEl = popup.querySelector('.worker-info-popup__title');
    const body = popup.querySelector('.worker-info-popup__body');
    const agent = resolveStaffWorkerAgent(building, descriptor.role, descriptor.index);
    if (titleEl) titleEl.textContent = descriptor.labelRu || 'Работник';
    if (body && agent) body.innerHTML = formatWorkerDetailsHtml(agent, building, descriptor.labelRu);
    else if (body) body.innerHTML = '<p class="worker-info-popup__empty">Работник недоступен.</p>';
    popup.classList.add('is-visible');
    popup.setAttribute('aria-hidden', 'false');
}

function hideWorkerInfoPopup() {
    const popup = document.getElementById('worker-info-popup');
    if (!popup) return;
    window.__workerPopupState = null;
    popup.classList.remove('is-visible');
    popup.setAttribute('aria-hidden', 'true');
}

function refreshInfoPopupsLive() {
    if (window.__buildingPopupBuildingId != null) {
        const id = window.__buildingPopupBuildingId;
        const b =
            typeof findSettlementTargetById === 'function'
                ? findSettlementTargetById(id)
                : Array.isArray(buildings)
                  ? buildings.find((x) => x && x.id === id)
                  : null;
        const popup = document.getElementById('building-info-popup');
        const body = popup ? popup.querySelector('.building-info-popup__body') : null;
        if (b && body) {
            const nextHtml = formatBuildingDetailsHtml(b);
            // Не перезаписывать разметку без изменений (иначе каждый кадр сбрасывается блок специалистов в таверне).
            if (body.__economicLastBuildingInfoHtml !== nextHtml) {
                body.__economicLastBuildingInfoHtml = nextHtml;
                body.innerHTML = nextHtml;
                if (b.type === 'specialists_hall' && !b.underConstruction) {
                    void refreshSpecialistsHallStripForBuilding(b);
                }
            }
        } else if (!b) {
            hideBuildingInfoPopup();
        }
    }
    const ws = window.__workerPopupState;
    if (ws && typeof findSettlementTargetById === 'function') {
        const b = findSettlementTargetById(ws.buildingId);
        const popup = document.getElementById('worker-info-popup');
        const body = popup ? popup.querySelector('.worker-info-popup__body') : null;
        if (!b || !body) {
            hideWorkerInfoPopup();
            return;
        }
        const agent = resolveStaffWorkerAgent(b, ws.role, ws.index);
        if (!agent) {
            hideWorkerInfoPopup();
            return;
        }
        body.innerHTML = formatWorkerDetailsHtml(agent, b, ws.labelRu);
    }
}

function setupWorkerInfoPopup() {
    if (window.__workerInfoPopupSetupDone) return;
    window.__workerInfoPopupSetupDone = true;
    const popup = document.getElementById('worker-info-popup');
    if (!popup) return;
    const header = popup.querySelector('.worker-info-popup__header');
    const closeBtn = popup.querySelector('.worker-info-popup__close');

    if (closeBtn) {
        closeBtn.addEventListener('click', (e) => {
            e.stopPropagation();
            hideWorkerInfoPopup();
        });
    }

    let drag = false;
    let startX = 0;
    let startY = 0;
    let origLeft = 0;
    let origTop = 0;

    if (header) {
        header.addEventListener('mousedown', (e) => {
            if (e.button !== 0) return;
            if (e.target.closest('button')) return;
            drag = true;
            startX = e.clientX;
            startY = e.clientY;
            const r = popup.getBoundingClientRect();
            origLeft = r.left;
            origTop = r.top;
            popup.style.right = 'auto';
            popup.style.bottom = 'auto';
            popup.style.transform = 'none';
            popup.style.left = `${origLeft}px`;
            popup.style.top = `${origTop}px`;
            e.preventDefault();
        });
    }

    document.addEventListener('mousemove', (e) => {
        if (!drag) return;
        const dx = e.clientX - startX;
        const dy = e.clientY - startY;
        let nl = origLeft + dx;
        let nt = origTop + dy;
        const pw = popup.offsetWidth;
        const ph = popup.offsetHeight;
        nl = Math.max(0, Math.min(window.innerWidth - pw, nl));
        nt = Math.max(0, Math.min(window.innerHeight - ph, nt));
        popup.style.left = `${nl}px`;
        popup.style.top = `${nt}px`;
    });

    document.addEventListener('mouseup', () => {
        drag = false;
    });
}

function getBuildingTypeTitleRu(type) {
    const map = {
        forest: 'Лес',
        oak_forest: 'Дубовый лес',
        fish_school: 'Косяк рыбы',
        wild_animals: 'Дикие животные',
        lumberjack_hut: 'Дом лесоруба',
        oak_lumberjack_hut: 'Дом лесоруба (дуб)',
        drovosek_hut: 'Дом лесоруба (дуб)',
        lumberjack_hut_oak: 'Дом лесоруба (дуб)',
        forester_hut: 'Дом лесника',
        forester_hut_oak: 'Дом лесника (дуб)',
        fisher_hut: 'Дом рыбака',
        hunter_hut: 'Дом охотника',
        warehouse: 'Склад',
        warehouse_small: 'Малый склад',
        warehouse_large: 'Большой склад',
        warehouse_furniture: 'Мебельный склад',
        warehouse_grocery: 'Продовольственный склад',
        sawmill: 'Лесопилка',
        mill: 'Мельница',
        bakery: 'Пекарня',
        charcoal_burner_hut: 'Дом углежога',
        copper_smeltery: 'Плавильня — медь',
        tin_smeltery: 'Плавильня — олово',
        bronze_smeltery: 'Плавильня — бронза',
        boilermaker_hut: 'Хижина котельщика',
        pig_farm: 'Свиноферма',
        butcher_shop: 'Мясницкая',
        sausage_factory: 'Ливерная',
        tannery: 'Дубильня',
        flax_workshop: 'Сборочная льна',
        spinning_workshop: 'Прядильная мастерская',
        paper_factory: 'Бумажная фабрика',
        book_workshop: 'Книжная мастерская',
        armor_workshop: 'Мастерская брони',
        bronze_forge: 'Кузница — бронза',
        bronze_weapons_workshop: 'Оружейная мастерская (бронза)',
        flax_field: 'Поле льна',
        carpenter_shop: 'Столярная',
        carpenter_shop_v2: 'Столярная мастерская v2',
        pottery_shop: 'Гончарная мастерская',
        universal_workshop: 'Универсальная мастерская',
        tavern: 'Харчевня',
        specialists_hall: 'Таверна',
        townhall: 'Ратуша',
        builder_hut: 'Дом строителя',
        sand_deposit: 'Месторождение песка',
        sand_quarry: 'Песчаный карьер',
        sand_digger_hut: 'Дом пескокопателя',
        clay_deposit: 'Месторождение глины',
        clay_quarry: 'Глиняный карьер',
        clay_miner_hut: 'Дом глиномеса',
        stone_deposit: 'Месторождение камня',
        stone_quarry: 'Каменоломня',
        stone_mason_hut: 'Дом каменотёса',
        copper_deposit: 'Месторождение меди',
        tin_deposit: 'Месторождение олова',
        copper_mine: 'Медная шахта',
        tin_mine: 'Оловянная шахта',
        residential_house: 'Жилой дом',
        wheat_field: 'Пшеничное поле',
        farm: 'Ферма',
        well: 'Колодец'
    };
    return map[type] || type || 'Объект';
}

function binfoRow(key, valHtml) {
    return `<div class="binfo-row"><span class="binfo-k">${escapeHtml(key)}</span><span class="binfo-v">${valHtml}</span></div>`;
}

/** Суммарный запас материала на всех складах поселения. */
function getTotalWarehouseStockForMaterial(mat) {
    if (!mat || !Array.isArray(warehouses)) return 0;
    let sum = 0;
    for (let i = 0; i < warehouses.length; i++) {
        const wh = warehouses[i];
        if (!wh || wh.underConstruction || typeof wh.getResourceAmount !== 'function') continue;
        sum += Math.max(0, Math.floor(Number(wh.getResourceAmount(mat)) || 0));
    }
    return sum;
}

/**
 * HTML: материалы стройки/улучшения с подсветкой отсутствующих на складах.
 * @param {Building} target
 * @param {'construction'|'upgradeConstruction'} propName
 */
function formatConstructionMaterialsHtml(target, propName) {
    const con = target && target[propName];
    if (!con || con.status === 'done') return '';
    const req = con.required || {};
    const del = con.delivered || {};
    const keys = Object.keys(req);
    if (!keys.length) return '';

    const missingLabels = [];
    const rows = [];
    keys.forEach((mat) => {
        const needTotal = Math.max(0, Math.floor(Number(req[mat] || 0)));
        const delivered = Math.max(0, Math.floor(Number(del[mat] || 0)));
        const stillNeeded = Math.max(0, needTotal - delivered);
        const whStock = getTotalWarehouseStockForMaterial(mat);
        const inFlight =
            typeof getBuildMaterialActiveTripCount === 'function' && target.id
                ? getBuildMaterialActiveTripCount(target.id, mat)
                : 0;
        const missingOnWh = stillNeeded > 0 && whStock <= 0;
        const label = getWarehouseResourceLabelRu(mat);

        const parts = [`на площадке: <strong>${delivered}</strong> / ${needTotal}`];
        parts.push(`на складах: <strong>${whStock}</strong>`);
        if (inFlight > 0) {
            parts.push(`в пути: ${inFlight}`);
        }
        if (missingOnWh) {
            parts.push('<span class="binfo-v--missing-wh">нет на складах</span>');
            missingLabels.push(label);
        } else if (stillNeeded > 0 && whStock < stillNeeded) {
            parts.push(`нужно ещё довезти: ${stillNeeded}`);
        }

        const rowCls = missingOnWh ? ' binfo-row--missing-wh' : '';
        const valCls = missingOnWh ? ' binfo-v--missing-wh' : '';
        rows.push(
            `<div class="binfo-row${rowCls}"><span class="binfo-k">${escapeHtml(label)}</span>` +
                `<span class="binfo-v${valCls}">${parts.join(' · ')}</span></div>`
        );
    });

    let hint = '';
    if (missingLabels.length) {
        hint =
            `<p class="construction-mats-hint construction-mats-hint--warn">` +
            `<strong>На складах нет:</strong> ${escapeHtml(missingLabels.join(', '))}. ` +
            `Возчики ждут поставки — произведите или привезите эти ресурсы.</p>`;
    } else if (con.status === 'pending_materials') {
        const allOnSite = keys.every((mat) => {
            const needTotal = Math.max(0, Math.floor(Number(req[mat] || 0)));
            const delivered = Math.max(0, Math.floor(Number(del[mat] || 0)));
            return delivered >= needTotal;
        });
        if (allOnSite) {
            hint =
                '<p class="construction-mats-hint">Материалы на площадке — ожидается строитель.</p>';
        }
    }

    return hint + rows.join('');
}

/** Приоритет стройки/улучшения (число в construction.priorityRank и на здании). */
function getConstructionPriorityForBuilding(building) {
    if (!building) return 0;
    let pr = Math.max(0, Math.floor(Number(building.constructionPriority) || 0));
    if (building.construction && building.construction.status !== 'done') {
        pr = Math.max(pr, Math.floor(Number(building.construction.priorityRank) || 0));
    }
    if (building.upgradeConstruction && building.upgradeConstruction.status !== 'done') {
        pr = Math.max(pr, Math.floor(Number(building.upgradeConstruction.priorityRank) || 0));
    }
    return pr;
}

function getConstructionPriorityForTargetId(targetId) {
    const target =
        typeof findSettlementTargetById === 'function' ? findSettlementTargetById(targetId) : null;
    let pr = getConstructionPriorityForBuilding(target);
    if (pr <= 0 && targetId && globalQueue && globalQueue.tasks) {
        for (const task of globalQueue.tasks.values()) {
            if (!task || task.targetId !== targetId) continue;
            const tp = Math.max(0, Math.floor(Number(task.siteConstructionPriority) || 0));
            if (tp > pr) pr = tp;
        }
    }
    return pr;
}
window.getConstructionPriorityForTargetId = getConstructionPriorityForTargetId;
window.getConstructionPriorityForBuilding = getConstructionPriorityForBuilding;

function setConstructionPriorityRank(building, rank) {
    if (!building) return;
    const r = Math.max(0, Math.floor(Number(rank) || 0));
    if (r <= 0) return;
    building.constructionPriority = r;
    if (building.construction && building.construction.status !== 'done') {
        building.construction.priorityRank = r;
    }
    if (building.upgradeConstruction && building.upgradeConstruction.status !== 'done') {
        building.upgradeConstruction.priorityRank = r;
    }
}

function syncConstructionPriorityFromConstruction(building) {
    if (!building) return;
    const pr = getConstructionPriorityForBuilding(building);
    if (pr > 0) {
        building.constructionPriority = pr;
    }
}
window.syncConstructionPriorityFromConstruction = syncConstructionPriorityFromConstruction;

function syncAllConstructionPrioritiesFromWorld() {
    const scan = (list) => {
        if (!Array.isArray(list)) return;
        for (let i = 0; i < list.length; i++) {
            syncConstructionPriorityFromConstruction(list[i]);
        }
    };
    scan(buildings);
    scan(warehouses);
}
window.syncAllConstructionPrioritiesFromWorld = syncAllConstructionPrioritiesFromWorld;

function syncConstructionPrioritySeqFromWorld() {
    let max = typeof window.__constructionPrioritySeq === 'number' ? window.__constructionPrioritySeq : 0;
    const scan = (list) => {
        if (!Array.isArray(list)) return;
        for (let i = 0; i < list.length; i++) {
            const p = getConstructionPriorityForBuilding(list[i]);
            if (p > max) max = p;
        }
    };
    scan(buildings);
    scan(warehouses);
    window.__constructionPrioritySeq = max;
}
window.syncConstructionPrioritySeqFromWorld = syncConstructionPrioritySeqFromWorld;

function applyConstructionPriorityToBuildMaterialTasks(targetId) {
    if (!targetId || !globalQueue || !globalQueue.tasks) return;
    const pr = getConstructionPriorityForTargetId(targetId);
    if (pr <= 0) return;
    for (const task of globalQueue.tasks.values()) {
        if (!task || task.type !== 'deliver_build_material' || task.targetId !== targetId) continue;
        task.siteConstructionPriority = pr;
    }
    if (typeof globalQueue.updateTaskPriorities === 'function') {
        globalQueue.updateTaskPriorities();
    }
}
window.applyConstructionPriorityToBuildMaterialTasks = applyConstructionPriorityToBuildMaterialTasks;

function persistLocalRuntimeSnapshotBackup() {
    if (typeof window.serializeRuntimeState !== 'function') return;
    try {
        sessionStorage.setItem(
            'offline_state_latest',
            JSON.stringify({
                state: window.serializeRuntimeState(),
                updated_at: new Date().toISOString(),
                catch_up_seconds: 0,
                client_saved: true,
            })
        );
    } catch (e) {
        /* ignore quota */
    }
}
window.persistLocalRuntimeSnapshotBackup = persistLocalRuntimeSnapshotBackup;

function bumpConstructionSitePriority(building) {
    if (!building) return false;
    const active =
        (building.underConstruction && building.construction && building.construction.status !== 'done') ||
        (building.upgradeConstruction && building.upgradeConstruction.status !== 'done');
    if (!active) return false;
    if (typeof window.__constructionPrioritySeq !== 'number') {
        window.__constructionPrioritySeq = 0;
    }
    window.__constructionPrioritySeq += 1;
    setConstructionPriorityRank(building, window.__constructionPrioritySeq);
    applyConstructionPriorityToBuildMaterialTasks(building.id);
    persistLocalRuntimeSnapshotBackup();
    if (typeof window.economicRequestSaveNow === 'function') {
        window.economicRequestSaveNow();
    }
    return true;
}
window.bumpConstructionSitePriority = bumpConstructionSitePriority;

function formatConstructionPriorityButtonHtml(building) {
    if (!building) return '';
    const active =
        (building.underConstruction && building.construction && building.construction.status !== 'done') ||
        (building.upgradeConstruction && building.upgradeConstruction.status !== 'done');
    if (!active) return '';
    const bid = String(building.id).replace(/"/g, '&quot;');
    const boosted = getConstructionPriorityForBuilding(building) > 0;
    const label = boosted ? 'Повышенный приоритет ✓' : 'Повышенный приоритет';
    const cls = boosted ? ' building-construction-priority-btn--active' : '';
    return (
        '<div class="building-upgrade-actions">' +
        `<button type="button" class="building-construction-priority-btn${cls}" data-building-id="${bid}">${escapeHtml(label)}</button>` +
        '</div>'
    );
}

function countSpecialistsByType(specialistsList) {
    const c = { geologist: 0, scout: 0, general: 0, lieutenant: 0 };
    for (const r of specialistsList || []) {
        const id = String(r.specialist_type_id || '');
        if (Object.prototype.hasOwnProperty.call(c, id)) c[id]++;
    }
    return c;
}

/**
 * Блок таверны (найм): стройка — всё недоступно; после загрузки — счётчики и кнопки найма.
 * @param {object} opts
 * @param {'construction'|'loading'|'ready'} opts.phase
 * @param {object} [opts.counts]
 * @param {string} [opts.buildingId]
 * @param {boolean} [opts.unauthorized]
 * @param {string} [opts.fetchError]
 */
function buildSpecialistsHallStripHtml(opts) {
    const o = opts || {};
    const phase = o.phase || 'loading';
    const bidRaw = o.buildingId != null ? String(o.buildingId) : '';
    const getLimit =
        typeof window.getSpecialistHireLimit === 'function'
            ? window.getSpecialistHireLimit
            : (typeId) => (typeId === 'geologist' ? 3 : 0);

    const roles = [
        { id: 'geologist', label: 'Геолог', glyph: '⛏' },
        { id: 'scout', label: 'Разведчик', glyph: '🧭' },
        { id: 'general', label: 'Генерал', glyph: '⚔' },
        { id: 'lieutenant', label: 'Лейтенант', glyph: '★' },
    ];

    if (phase === 'construction') {
        const mkLocked = (id, label, glyph) =>
            `<button type="button" class="tavern-spec-icon tavern-spec-icon--locked" disabled title="После завершения стройки">` +
            `<span class="tavern-spec-icon__glyph" aria-hidden="true">${glyph}</span>` +
            `<span class="tavern-spec-icon__name">${escapeHtml(label)}</span>` +
            `<span class="tavern-spec-icon__meta">стройка…</span></button>`;
        return (
            '<div class="tavern-specialists-strip tavern-specialists-strip--disabled">' +
            '<div class="tavern-specialists-strip__label">Специалисты<span class="tavern-specialists-strip__hint">(после стройки)</span></div>' +
            '<div class="tavern-specialists-strip__row" role="group">' +
            roles.map((r) => mkLocked(r.id, r.label, r.glyph)).join('') +
            '</div></div>'
        );
    }

    if (phase === 'loading') {
        return (
            '<div id="specialists-hall-strip-root" class="tavern-specialists-strip">' +
            '<div class="tavern-specialists-strip__label">Специалисты</div>' +
            '<p class="tavern-specialists-strip__loading">Загрузка…</p>' +
            '</div>'
        );
    }

    const counts = o.counts || countSpecialistsByType([]);
    const unauthorized = !!o.unauthorized;
    const fetchErr = o.fetchError ? String(o.fetchError) : '';

    const mkReady = (r) => {
        const lim = getLimit(r.id);
        const n = counts[r.id] || 0;
        const soon = lim <= 0;
        const atCap = !soon && n >= lim;
        const noAuth = unauthorized && !soon;
        const disabled = soon || atCap || noAuth || !!fetchErr;
        let meta = soon ? 'скоро' : `у вас ${n} / ${lim}`;
        if (noAuth) meta = 'нужен вход';
        if (fetchErr && !soon) meta = 'ошибка загрузки';
        const extraClass = soon ? 'tavern-spec-icon--locked' : 'tavern-spec-icon--active';
        const titleHire = soon
            ? `${r.label} (скоро)`
            : noAuth
              ? 'Войдите в аккаунт для найма'
              : atCap
                ? `Лимит: ${lim}`
                : `Нанять ${r.label.toLowerCase()} (${n} из ${lim})`;
        const dis = disabled ? ' disabled' : '';
        if (soon) {
            return (
                `<button type="button" class="tavern-spec-icon ${extraClass}" disabled title="${escapeHtml(titleHire)}">` +
                `<span class="tavern-spec-icon__glyph" aria-hidden="true">${r.glyph}</span>` +
                `<span class="tavern-spec-icon__name">${escapeHtml(r.label)}</span>` +
                `<span class="tavern-spec-icon__meta">${escapeHtml(meta)}</span></button>`
            );
        }
        return (
            `<button type="button" class="tavern-spec-icon ${extraClass} tavern-spec-hire"` +
            ` data-specialist-hire="${escapeHtml(r.id)}"` +
            ` data-specialists-hall-id="${escapeHtml(bidRaw)}"` +
            ` title="${escapeHtml(titleHire)}"${dis}>` +
            `<span class="tavern-spec-icon__glyph" aria-hidden="true">${r.glyph}</span>` +
            `<span class="tavern-spec-icon__name">${escapeHtml(r.label)}</span>` +
            `<span class="tavern-spec-icon__meta">${escapeHtml(meta)}</span></button>`
        );
    };

    let note = '';
    if (unauthorized) {
        note = '<p class="tavern-specialists-strip__loading">Войдите в аккаунт, чтобы нанимать специалистов.</p>';
    } else if (fetchErr) {
        note = `<p class="tavern-specialists-strip__loading">${escapeHtml(fetchErr)}</p>`;
    }

    return (
        '<div id="specialists-hall-strip-root" class="tavern-specialists-strip">' +
        '<div class="tavern-specialists-strip__label">Специалисты<span class="tavern-specialists-strip__hint">(найм здесь)</span></div>' +
        note +
        '<div class="tavern-specialists-strip__row" role="group" aria-label="Найм специалистов">' +
        roles.map((r) => mkReady(r)).join('') +
        '</div></div>'
    );
}

function replaceSpecialistsHallStripInDom(html) {
    const el = document.getElementById('specialists-hall-strip-root');
    if (!el || !el.parentNode) return;
    el.outerHTML = html;
}

async function refreshSpecialistsHallStripForBuilding(building) {
    if (!building || building.type !== 'specialists_hall' || building.underConstruction) return;
    if (!document.getElementById('specialists-hall-strip-root')) return;

    if (typeof window.fetchGameMySpecialists !== 'function') {
        const html = buildSpecialistsHallStripHtml({
            phase: 'ready',
            counts: countSpecialistsByType([]),
            buildingId: building.id,
            fetchError: 'API специалистов недоступен',
        });
        replaceSpecialistsHallStripInDom(html);
        return;
    }

    const res = await window.fetchGameMySpecialists();
    if (String(window.__buildingPopupBuildingId || '') !== String(building.id || '')) {
        return;
    }
    const counts = countSpecialistsByType(res.specialists || []);
    const html = buildSpecialistsHallStripHtml({
        phase: 'ready',
        counts,
        buildingId: building.id,
        unauthorized: !!res.unauthorized,
        fetchError: !res.ok && !res.unauthorized ? res.error || '' : '',
    });
    replaceSpecialistsHallStripInDom(html);
}

function formatBuildingDetailsHtml(building) {
    const parts = [];
    const idShort = building.id ? String(building.id).slice(0, 10) : '—';
    parts.push(binfoRow('ID', escapeHtml(idShort)));
    parts.push(binfoRow('Координаты', `${Math.round(building.position.x)}, ${Math.round(building.position.y)}`));

    if (building.underConstruction && building.construction) {
        parts.push(binfoRow('Этап', escapeHtml(String(building.construction.status || '—'))));
        parts.push(formatConstructionMaterialsHtml(building, 'construction'));
        if (building.construction.status === 'building') {
            const total = Math.max(1, Number(building.construction.buildTimeMs || 0));
            const elapsed = Math.max(0, Number(building.construction.progressMs || 0));
            parts.push(binfoRow('Стройка', `${Math.min(100, Math.round((elapsed / total) * 100))}%`));
        }
        parts.push(formatConstructionPriorityButtonHtml(building));
    }

    if (building.upgradeConstruction && building.upgradeConstruction.status !== 'done') {
        const uc = building.upgradeConstruction;
        parts.push(binfoRow('Улучшение', escapeHtml(String(uc.status || '—'))));
        parts.push(formatConstructionMaterialsHtml(building, 'upgradeConstruction'));
        if (uc.status === 'building') {
            const total = Math.max(1, Number(uc.buildTimeMs || 0));
            const elapsed = Math.max(0, Number(uc.progressMs || 0));
            parts.push(binfoRow('Работа строителя', `${Math.min(100, Math.round((elapsed / total) * 100))}%`));
        }
        if (uc.targetLevel != null) {
            parts.push(binfoRow('Целевой уровень', escapeHtml(String(uc.targetLevel))));
        }
        parts.push(formatConstructionPriorityButtonHtml(building));
    }

    const t = building.type;

    if (t === 'warehouse' && typeof building.getWarehouseInfo === 'function') {
        const info = building.getWarehouseInfo();
        parts.push(binfoRow('Название', escapeHtml(info.name)));
        const cap = info.capacities || {};
        Object.keys(cap).forEach((key) => {
            const max = cap[key];
            if (max > 0) {
                const cur = typeof info[key] === 'number' ? info[key] : building.getResourceAmount(key);
                parts.push(binfoRow(key, escapeHtml(`${cur} / ${max}`)));
            }
        });
        parts.push(binfoRow('Грузчики', escapeHtml(`${info.workers.free} своб. / ${info.workers.total}`)));
        parts.push(binfoRow('Задач в очереди', escapeHtml(String(info.tasksInQueue))));
        let wh = parts.join('');
        wh += formatStaffProvisionsAndStaffSectionHtml(building) || '';
        if (typeof formatBuildingUpgradeHtml === 'function') {
            wh += formatBuildingUpgradeHtml(building);
        }
        return wh;
    }

    if (t === 'forest' || t === 'oak_forest' || t === 'fish_school' || t === 'wild_animals' || t === 'flax_field') {
        parts.push(binfoRow('Тип ресурса', escapeHtml(building.resourceType || '—')));
        if (building.currentResource !== undefined && building.maxResource !== undefined) {
            parts.push(binfoRow('Запас', `${building.currentResource} / ${building.maxResource}`));
        }
        return parts.join('');
    }

    if (t === 'wheat_field') {
        parts.push(binfoRow('Тип ресурса', escapeHtml(building.resourceType || '—')));
        if (building.currentResource !== undefined && building.maxResource !== undefined) {
            parts.push(binfoRow('Запас', `${building.currentResource} / ${building.maxResource}`));
        }
        let wf = parts.join('');
        if (typeof formatBuildingUpgradeHtml === 'function') {
            wf += formatBuildingUpgradeHtml(building);
        }
        return wf;
    }

    if (t === 'well') {
        parts.push(binfoRow('Тип ресурса', escapeHtml(building.resourceType || '—')));
        if (building.currentResource !== undefined && building.maxResource !== undefined) {
            parts.push(binfoRow('Запас', `${building.currentResource} / ${building.maxResource}`));
        }
        let wh = parts.join('');
        if (typeof formatBuildingUpgradeHtml === 'function') {
            wh += formatBuildingUpgradeHtml(building);
        }
        return wh;
    }

    if (t === 'sand_deposit' || t === 'clay_deposit' || t === 'stone_deposit' || t === 'copper_deposit' || t === 'tin_deposit') {
        parts.push(binfoRow('Запас', `${building.currentResource} / ${building.maxResource}`));
        return parts.join('');
    }

    if (t === 'sand_quarry' || t === 'clay_quarry' || t === 'stone_quarry') {
        if (!building.underConstruction) {
            parts.push(binfoRow('Запас карьера', `${building.currentResource} / ${building.maxResource}`));
        }
    }

    if (t === 'lumberjack_hut' || t === 'oak_lumberjack_hut' || t === 'drovosek_hut' || t === 'lumberjack_hut_oak') {
        const hRes = building.harvestResourceType || (t === 'lumberjack_hut' ? 'wood' : 'wood_oak');
        const capW = building.getStorageCapacity(hRes);
        const amt = building.getResourceAmount(hRes);
        const skladLabel = hRes === 'wood_oak' ? 'дуб' : 'древесина';
        parts.push(binfoRow(`Склад (${skladLabel})`, `${amt} / ${capW}`));
        if (building.lumberjack) {
            parts.push(binfoRow('Лесоруб', escapeHtml(building.lumberjack.state)));
            parts.push(binfoRow('Несёт', building.lumberjack.isCarrying ? escapeHtml(`${building.lumberjack.carryAmount} ед.`): 'нет'));
        }
    }

    if (t === 'forester_hut' || t === 'forester_hut_oak') {
        if (building.forester) {
            parts.push(binfoRow('Лесник', escapeHtml(building.forester.state)));
            parts.push(binfoRow('Саженцы', building.forester.isCarrying ? 'несёт' : 'нет'));
        }
    }

    if (t === 'farm') {
        const capWh = building.getStorageCapacity(building.harvestResourceType || 'wheat');
        const amtWh = building.getResourceAmount(building.harvestResourceType || 'wheat');
        parts.push(binfoRow('Склад (пшеница)', `${amtWh} / ${capWh}`));
        if (building.farmer) {
            parts.push(binfoRow('Фермер', escapeHtml(building.farmer.state)));
            parts.push(binfoRow('Несёт', building.farmer.isCarrying ? escapeHtml(`${building.farmer.carryAmount} ед.`) : 'нет'));
        }
    }

    if (t === 'fisher_hut') {
        parts.push(binfoRow('Склад рыбы', `${building.getResourceAmount('fish')} / ${building.getStorageCapacity('fish')}`));
        if (building.fisher) {
            parts.push(binfoRow('Рыбак', escapeHtml(building.fisher.state)));
            parts.push(binfoRow('Улов в пути', building.fisher.isCarrying ? escapeHtml(String(building.fisher.carryAmount)) : '—'));
        }
        const spec =
            typeof window.getBuildingSpecialItemsAtLevel === 'function'
                ? window.getBuildingSpecialItemsAtLevel(
                      building.type,
                      Math.max(1, parseInt(building.level, 10) || 1)
                  )
                : {};
        Object.keys(spec).forEach((code) => {
            const def = spec[code];
            if (!def || def.capacity <= 0) {
                return;
            }
            const label =
                typeof window.getSpecialItemLabel === 'function' ? window.getSpecialItemLabel(code) : code;
            const cur = building.getResourceAmount(code);
            const max = def.capacity;
            parts.push(binfoRow(label, `${cur} / ${max}`));
            if (building.specialCraft && building.specialCraft.itemCode === code) {
                const d = Math.max(1, Number(building.specialCraft.durationMs) || 1);
                const p = Math.max(0, Number(building.specialCraft.progressMs) || 0);
                parts.push(binfoRow('Идёт производство', `${Math.min(100, Math.round((p / d) * 100))}%`));
            }
            const busy = !!building.specialCraft;
            const full = cur >= max;
            const disabled = busy || full ? ' disabled' : '';
            const bid = String(building.id).replace(/"/g, '&quot;');
            parts.push(
                '<div class="building-special-craft"><button type="button" class="building-special-craft-btn"' +
                    disabled +
                    ' data-building-id="' +
                    bid +
                    '" data-item-code="' +
                    escapeHtml(code) +
                    '">Произвести «' +
                    escapeHtml(label) +
                    '»</button></div>'
            );
        });
    }

    if (t === 'hunter_hut') {
        parts.push(binfoRow('Мясо', `${building.getResourceAmount('meat')} / ${building.getStorageCapacity('meat')}`));
        parts.push(binfoRow('Шкуры', `${building.getResourceAmount('hides')} / ${building.getStorageCapacity('hides')}`));
        if (building.hunter) {
            parts.push(binfoRow('Охотник', escapeHtml(building.hunter.state)));
            parts.push(binfoRow('Туша', building.hunter.isCarrying ? escapeHtml(String(building.hunter.carryAmount)) : '—'));
        }
    }

    if (t === 'sand_digger_hut') {
        parts.push(binfoRow('Песок в доме', `${building.getResourceAmount('sand')} / ${building.getStorageCapacity('sand')}`));
        if (building.sandDigger) {
            parts.push(binfoRow('Пескокопатель', escapeHtml(building.sandDigger.state)));
        }
    }

    if (t === 'clay_miner_hut') {
        parts.push(binfoRow('Глина', `${building.getResourceAmount('clay')} / ${building.getStorageCapacity('clay')}`));
        if (building.clayMiner) parts.push(binfoRow('Глиномес', escapeHtml(building.clayMiner.state)));
    }

    if (t === 'stone_mason_hut') {
        parts.push(binfoRow('Камень', `${building.getResourceAmount('stone')} / ${building.getStorageCapacity('stone')}`));
        if (building.stoneMason) parts.push(binfoRow('Каменотёс', escapeHtml(building.stoneMason.state)));
    }

    if (t === 'copper_mine' && !building.underConstruction) {
        parts.push(
            binfoRow(
                'Медь на шахте',
                `${building.getResourceAmount('copper')} / ${building.getStorageCapacity('copper')}`
            )
        );
        const depRem =
            typeof building.copperDepositRemaining === 'number' && Number.isFinite(building.copperDepositRemaining)
                ? Math.floor(building.copperDepositRemaining)
                : null;
        const depMax =
            typeof building.copperDepositMax === 'number' && Number.isFinite(building.copperDepositMax)
                ? Math.floor(building.copperDepositMax)
                : null;
        if (depRem != null && depMax != null) {
            parts.push(binfoRow('Залежи меди (под шахтой)', `${depRem} / ${depMax}`));
        }
        parts.push(
            binfoRow(
                'Шахтёры',
                `${(building.workerSlots || []).filter(Boolean).length} / ${typeof building.getMaxWorkers === 'function' ? building.getMaxWorkers() : 1}`
            )
        );
    }

    if (t === 'tin_mine' && !building.underConstruction) {
        parts.push(
            binfoRow(
                'Олово на шахте',
                `${building.getResourceAmount('tin')} / ${building.getStorageCapacity('tin')}`
            )
        );
        const depRem =
            typeof building.tinDepositRemaining === 'number' && Number.isFinite(building.tinDepositRemaining)
                ? Math.floor(building.tinDepositRemaining)
                : null;
        const depMax =
            typeof building.tinDepositMax === 'number' && Number.isFinite(building.tinDepositMax)
                ? Math.floor(building.tinDepositMax)
                : null;
        if (depRem != null && depMax != null) {
            parts.push(binfoRow('Залежи олова (под шахтой)', `${depRem} / ${depMax}`));
        }
        parts.push(
            binfoRow(
                'Шахтёры',
                `${(building.workerSlots || []).filter(Boolean).length} / ${typeof building.getMaxWorkers === 'function' ? building.getMaxWorkers() : 1}`
            )
        );
    }

    if (t === 'residential_house' && !building.underConstruction && Array.isArray(building.slots)) {
        const bid = String(building.id).replace(/"/g, '&quot;');
        for (let i = 0; i < building.slots.length; i++) {
            const s = building.slots[i];
            parts.push(binfoRow(`Жилая ячейка ${i + 1}`, '—'));
            if (!s) {
                parts.push('<p class="building-upgrade-note">—</p>');
                continue;
            }
            if (s.pendingUntil != null && !s.worker && s.profession) {
                const left = s.pendingUntil - (typeof gameTime !== 'undefined' ? gameTime : 0);
                const label = s.profession === 'soldier' ? 'солдат' : 'шахтёр';
                parts.push(
                    '<p class="building-upgrade-note">Ожидание появления (' +
                        escapeHtml(label) +
                        '): ' +
                        escapeHtml(formatMsCountdownRu(left)) +
                        '</p>'
                );
            } else if (!s.worker && !s.pendingUntil) {
                parts.push(
                    '<div class="building-special-craft">' +
                        '<button type="button" class="residential-hire-btn" data-building-id="' +
                        bid +
                        '" data-slot="' +
                        i +
                        '" data-profession="miner">Шахтёр</button> ' +
                        '<button type="button" class="residential-hire-btn" data-building-id="' +
                        bid +
                        '" data-slot="' +
                        i +
                        '" data-profession="soldier">Солдат</button>' +
                        '</div>'
                );
            } else if (s.worker) {
                parts.push(binfoRow('Профессия', escapeHtml(String(s.worker.profession || '—'))));
                parts.push(binfoRow('Состояние', escapeHtml(String(s.worker.state || '—'))));
                if (s.worker.profession === 'miner') {
                    const specRu =
                        s.worker.specialization === 'copper'
                            ? 'медь'
                            : s.worker.specialization === 'tin'
                              ? 'олово'
                              : 'не назначена';
                    parts.push(binfoRow('Специализация', specRu));
                    if (s.worker.specialization !== 'copper' && s.worker.specialization !== 'tin') {
                        parts.push(
                            '<div class="building-special-craft">' +
                                '<button type="button" class="residential-miner-spec-btn" data-building-id="' +
                                bid +
                                '" data-slot="' +
                                i +
                                '" data-spec="copper">Добывать медь</button> ' +
                                '<button type="button" class="residential-miner-spec-btn" data-building-id="' +
                                bid +
                                '" data-slot="' +
                                i +
                                '" data-spec="tin">Добывать олово</button>' +
                                '</div>'
                        );
                    } else if (s.worker.specialization === 'copper') {
                        parts.push(
                            '<div class="building-special-craft">' +
                                '<button type="button" class="residential-miner-spec-btn" data-building-id="' +
                                bid +
                                '" data-slot="' +
                                i +
                                '" data-spec="tin">Переключить на олово</button>' +
                                '</div>'
                        );
                    } else if (s.worker.specialization === 'tin') {
                        parts.push(
                            '<div class="building-special-craft">' +
                                '<button type="button" class="residential-miner-spec-btn" data-building-id="' +
                                bid +
                                '" data-slot="' +
                                i +
                                '" data-spec="copper">Переключить на медь</button>' +
                                '</div>'
                        );
                    }
                }
            }
        }
    }

    if (t === 'sawmill' && building.carpenter) {
        parts.push(binfoRow('Плотник', escapeHtml(building.carpenter.state)));
        parts.push(binfoRow('Дерево', `${building.getResourceAmount('wood')} / ${building.getStorageCapacity('wood')}`));
        parts.push(binfoRow('Доски', `${building.getResourceAmount('planks')} / ${building.getStorageCapacity('planks')}`));
    }

    if (t === 'mill' && building.miller) {
        parts.push(binfoRow('Мельник', escapeHtml(building.miller.state)));
        parts.push(binfoRow('Пшеница', `${building.getResourceAmount('wheat')} / ${building.getStorageCapacity('wheat')}`));
        parts.push(binfoRow('Мука', `${building.getResourceAmount('flour')} / ${building.getStorageCapacity('flour')}`));
    }

    if (t === 'bakery' && building.baker) {
        parts.push(binfoRow('Пекарь', escapeHtml(building.baker.state)));
        parts.push(binfoRow('Мука', `${building.getResourceAmount('flour')} / ${building.getStorageCapacity('flour')}`));
        parts.push(binfoRow('Вода', `${building.getResourceAmount('water')} / ${building.getStorageCapacity('water')}`));
        parts.push(binfoRow('Хлеб', `${building.getResourceAmount('bread')} / ${building.getStorageCapacity('bread')}`));
    }

    if (t === 'charcoal_burner_hut' && building.charcoalBurner) {
        parts.push(binfoRow('Углежог', escapeHtml(building.charcoalBurner.state)));
        parts.push(binfoRow('Дерево', `${building.getResourceAmount('wood')} / ${building.getStorageCapacity('wood')}`));
        parts.push(binfoRow('Уголь', `${building.getResourceAmount('coal')} / ${building.getStorageCapacity('coal')}`));
    }

    if (t === 'copper_smeltery' && building.smelter) {
        parts.push(binfoRow('Плавильщик', escapeHtml(building.smelter.state)));
        parts.push(binfoRow('Медь', `${building.getResourceAmount('copper')} / ${building.getStorageCapacity('copper')}`));
        parts.push(binfoRow('Уголь', `${building.getResourceAmount('coal')} / ${building.getStorageCapacity('coal')}`));
        parts.push(
            binfoRow(
                'Медные слитки',
                `${building.getResourceAmount('copper_ingot')} / ${building.getStorageCapacity('copper_ingot')}`
            )
        );
    }

    if (t === 'tin_smeltery' && building.smelter) {
        parts.push(binfoRow('Плавильщик', escapeHtml(building.smelter.state)));
        parts.push(binfoRow('Олово', `${building.getResourceAmount('tin')} / ${building.getStorageCapacity('tin')}`));
        parts.push(binfoRow('Уголь', `${building.getResourceAmount('coal')} / ${building.getStorageCapacity('coal')}`));
        parts.push(
            binfoRow(
                'Оловянные слитки',
                `${building.getResourceAmount('tin_ingot')} / ${building.getStorageCapacity('tin_ingot')}`
            )
        );
    }

    if (t === 'bronze_smeltery' && building.smelter) {
        parts.push(binfoRow('Плавильщик', escapeHtml(building.smelter.state)));
        parts.push(
            binfoRow(
                'Оловянные слитки',
                `${building.getResourceAmount('tin_ingot')} / ${building.getStorageCapacity('tin_ingot')}`
            )
        );
        parts.push(
            binfoRow(
                'Медные слитки',
                `${building.getResourceAmount('copper_ingot')} / ${building.getStorageCapacity('copper_ingot')}`
            )
        );
        parts.push(binfoRow('Уголь', `${building.getResourceAmount('coal')} / ${building.getStorageCapacity('coal')}`));
        parts.push(
            binfoRow(
                'Бронзовые слитки',
                `${building.getResourceAmount('bronze_ingot')} / ${building.getStorageCapacity('bronze_ingot')}`
            )
        );
    }

    if (t === 'bronze_forge' && building.bronzeSmith) {
        parts.push(binfoRow('Кузнец (бронза)', escapeHtml(building.bronzeSmith.state)));
        parts.push(
            binfoRow(
                'Бронзовые слитки',
                `${building.getResourceAmount('bronze_ingot')} / ${building.getStorageCapacity('bronze_ingot')}`
            )
        );
        parts.push(binfoRow('Уголь', `${building.getResourceAmount('coal')} / ${building.getStorageCapacity('coal')}`));
        parts.push(
            binfoRow(
                'Оружейные болванки',
                `${building.getResourceAmount('bronze_weapon_blank')} / ${building.getStorageCapacity('bronze_weapon_blank')}`
            )
        );
        const C = CONFIG.BRONZE_FORGE;
        parts.push(
            binfoRow(
                'Рецепт',
                escapeHtml(`1 слиток + 1 уголь; подготовка ${C.PREPARE_TIME / 1000} с, ковка ${C.WORK_TIME / 1000} с`)
            )
        );
    }

    if (t === 'boilermaker_hut' && building.boilermaker) {
        parts.push(binfoRow('Котельщик', escapeHtml(building.boilermaker.state)));
        parts.push(
            binfoRow(
                'Оловянные слитки',
                `${building.getResourceAmount('tin_ingot')} / ${building.getStorageCapacity('tin_ingot')}`
            )
        );
        parts.push(
            binfoRow(
                'Медные слитки',
                `${building.getResourceAmount('copper_ingot')} / ${building.getStorageCapacity('copper_ingot')}`
            )
        );
        parts.push(binfoRow('Уголь', `${building.getResourceAmount('coal')} / ${building.getStorageCapacity('coal')}`));
        parts.push(
            binfoRow(
                'Рабочие инструменты',
                `${building.getResourceAmount('work_tools')} / ${building.getStorageCapacity('work_tools')}`
            )
        );
    }

    if (t === 'pig_farm' && building.pigFarmer) {
        const sum = typeof building.getAnimalsSummary === 'function' ? building.getAnimalsSummary() : { piglets: 0, young: 0 };
        parts.push(binfoRow('Свиновод', escapeHtml(building.pigFarmer.state)));
        parts.push(binfoRow('Пшеница', `${building.getResourceAmount('wheat')} / ${building.getStorageCapacity('wheat')}`));
        parts.push(binfoRow('Вода', `${building.getResourceAmount('water')} / ${building.getStorageCapacity('water')}`));
        parts.push(binfoRow('Свиньи', `${building.getResourceAmount('pig')} / ${building.getStorageCapacity('pig')}`));
        parts.push(binfoRow('Поросята', String(sum.piglets)));
        parts.push(binfoRow('Свинки', String(sum.young)));
    }

    if (t === 'butcher_shop' && building.butcher) {
        parts.push(binfoRow('Мясник', escapeHtml(building.butcher.state)));
        parts.push(binfoRow('Свиньи', `${building.getResourceAmount('pig')} / ${building.getStorageCapacity('pig')}`));
        parts.push(binfoRow('Мясо', `${building.getResourceAmount('meat')} / ${building.getStorageCapacity('meat')}`));
        parts.push(binfoRow('Шкуры', `${building.getResourceAmount('hides')} / ${building.getStorageCapacity('hides')}`));
    }

    if (t === 'sausage_factory' && building.sausageMaker) {
        parts.push(binfoRow('Колбасник', escapeHtml(building.sausageMaker.state)));
        parts.push(binfoRow('Мясо', `${building.getResourceAmount('meat')} / ${building.getStorageCapacity('meat')}`));
        parts.push(binfoRow('Колбаса', `${building.getResourceAmount('sausage')} / ${building.getStorageCapacity('sausage')}`));
    }

    if (t === 'tannery' && building.tanner) {
        parts.push(binfoRow('Дубильщик', escapeHtml(building.tanner.state)));
        parts.push(binfoRow('Шкуры', `${building.getResourceAmount('hides')} / ${building.getStorageCapacity('hides')}`));
        parts.push(binfoRow('Кожа', `${building.getResourceAmount('leather')} / ${building.getStorageCapacity('leather')}`));
    }

    if (t === 'flax_workshop' && building.flaxGatherer) {
        parts.push(binfoRow('Сборщик льна', escapeHtml(building.flaxGatherer.state)));
        parts.push(binfoRow('Лён', `${building.getResourceAmount('flax')} / ${building.getStorageCapacity('flax')}`));
    }

    if (t === 'spinning_workshop' && building.spinner) {
        parts.push(binfoRow('Пряха', escapeHtml(building.spinner.state)));
        parts.push(binfoRow('Лён', `${building.getResourceAmount('flax')} / ${building.getStorageCapacity('flax')}`));
        parts.push(
            binfoRow(
                'Льняная нить',
                `${building.getResourceAmount('linen_thread')} / ${building.getStorageCapacity('linen_thread')}`
            )
        );
    }

    if (t === 'paper_factory' && building.paperMaster) {
        parts.push(binfoRow('Мастер бумажной продукции', escapeHtml(building.paperMaster.state)));
        parts.push(binfoRow('Дерево', `${building.getResourceAmount('wood')} / ${building.getStorageCapacity('wood')}`));
        parts.push(binfoRow('Бумага', `${building.getResourceAmount('paper')} / ${building.getStorageCapacity('paper')}`));
    }

    if (t === 'book_workshop' && building.bookBinder) {
        const C = CONFIG.BOOK_WORKSHOP;
        const bb = building.bookBinder;
        parts.push(binfoRow('Переплетчик', escapeHtml(bb.state)));
        parts.push(binfoRow('Бумага', `${building.getResourceAmount('paper')} / ${C.PAPER_CAPACITY}`));
        parts.push(binfoRow('Инструменты', `${building.getResourceAmount('work_tools')} / ${C.WORK_TOOLS_CAPACITY}`));
        parts.push(binfoRow('Книги', `${building.getBookCount()} / ${C.BOOK_CAPACITY}`));
        const queued = building.getQueuedCount('simple_book');
        parts.push(binfoRow('В очереди', escapeHtml(String(queued))));
        if (building.activeOrder && bb.state === 'working') {
            const workMs =
                typeof bb._workTimeMs === 'function'
                    ? bb._workTimeMs()
                    : C.WORK_TIME;
            const pct = workMs > 0 ? Math.min(100, Math.round((bb.bookWorkProgress / workMs) * 100)) : 0;
            parts.push(binfoRow('Изготовление', escapeHtml(`${pct}%`)));
        }
        const bid = String(building.id).replace(/"/g, '&quot;');
        const canOrder = typeof building.canEnqueueSimpleBook === 'function' && building.canEnqueueSimpleBook();
        parts.push(
            '<div class="building-special-craft"><button type="button" class="book-workshop-order-btn"' +
                (canOrder ? '' : ' disabled') +
                ' data-building-id="' +
                bid +
                '">Заказать простую книгу</button></div>'
        );
        parts.push(
            binfoRow(
                'Рецепт',
                escapeHtml(`10 бумаги, 5 инструментов; ${Math.round(C.WORK_TIME / 3600000)} ч`)
            )
        );
    }

    if (t === 'armor_workshop' && building.armorer) {
        const C = CONFIG.ARMOR_WORKSHOP;
        const ar = building.armorer;
        const armorCode = 'leather_armor';
        const orderCode = getCraftWorkshopOrderCode(building, ar);
        const materialsConsumed = !!building.activeOrder;
        const orderRecipe =
            (orderCode && typeof building.getRecipe === 'function' ? building.getRecipe(orderCode) : null) ||
            C.LEATHER_ARMOR_RECIPE;
        const shortageText = formatWorkshopMaterialShortage(building, orderRecipe, materialsConsumed);

        parts.push(binfoRow('Мастер-бронник', escapeHtml(ar.state)));
        parts.push(binfoRow('Кожа', `${building.getResourceAmount('leather')} / ${C.LEATHER_CAPACITY}`));
        parts.push(binfoRow('Льняная нить', `${building.getResourceAmount('linen_thread')} / ${C.LINEN_THREAD_CAPACITY}`));
        parts.push(binfoRow('Инструменты', `${building.getResourceAmount('work_tools')} / ${C.WORK_TOOLS_CAPACITY}`));
        parts.push(
            binfoRow('Текущий заказ', escapeHtml(getCraftWorkshopOrderStatusText(building, ar, C.WORK_TIME)))
        );
        parts.push(binfoRow('Не хватает материалов', escapeHtml(shortageText)));
        const armorWhKeys = getCraftWorkshopDeliveryMaterialKeys('armor_workshop', orderRecipe);
        parts.push(
            binfoRow(
                'На складах поселения',
                escapeHtml(formatCraftWorkshopWarehouseSupply(building, armorWhKeys))
            )
        );
        if (!orderCode) {
            parts.push(
                binfoRow(
                    'Доставка',
                    'грузчики склада везут ресурсы только при активном заказе на броню'
                )
            );
        }
        const armorStock = building.getArmorCount();
        const armorLabel = getWarehouseResourceLabelRu(armorCode);
        let armorMark = '';
        if (orderCode === armorCode) {
            if (building.activeOrder && ar.state === 'working') armorMark = ' · делается сейчас';
            else if (building.activeOrder || ar.state === 'preparing') armorMark = ' · в работе';
            else armorMark = ' · заказано';
        }
        parts.push(
            binfoRow(
                'Склад брони',
                escapeHtml(`${armorStock} / ${C.ARMOR_CAPACITY} — ${armorLabel}${armorMark}`)
            )
        );

        const bid = String(building.id).replace(/"/g, '&quot;');
        const canOrderSlot = typeof building.hasProductionSlot === 'function' && building.hasProductionSlot();
        const canOrderCapacity = armorStock < C.ARMOR_CAPACITY;
        const isThisOrder = orderCode === armorCode;
        const canOrderArmor = canOrderSlot && canOrderCapacity && !isThisOrder && building.canEnqueueLeatherArmor();
        let btnHint = armorStock > 0 ? ` (на складе: ${armorStock})` : ' (на складе: нет)';
        if (isThisOrder) btnHint += ' — уже в заказе';
        else if (!canOrderSlot) btnHint += ' — занят другой заказ';
        else if (!canOrderCapacity) btnHint += ' — склад брони полон';
        parts.push(
            '<div class="building-special-craft"><button type="button" class="armor-workshop-order-btn"' +
                (canOrderArmor ? '' : ' disabled') +
                ' data-building-id="' +
                bid +
                '">' +
                escapeHtml('Заказать простую кожаную броню' + btnHint) +
                '</button></div>'
        );
        parts.push(
            binfoRow(
                'Рецепт',
                escapeHtml(`5 кожи, 4 нити, 4 инструмента; ${Math.round(C.WORK_TIME / 3600000)} ч`)
            )
        );
    }

    if (t === 'bronze_weapons_workshop' && building.bronzeWeaponsmith) {
        const C = CONFIG.BRONZE_WEAPONS_WORKSHOP;
        const ws = building.bronzeWeaponsmith;
        const weaponCodes = C.WEAPON_CODES || [];
        parts.push(binfoRow('Оружейник (бронза)', escapeHtml(ws.state)));
        parts.push(binfoRow('Дерево', `${building.getResourceAmount('wood')} / ${C.WOOD_CAPACITY}`));
        parts.push(binfoRow('Кожа', `${building.getResourceAmount('leather')} / ${C.LEATHER_CAPACITY}`));
        parts.push(binfoRow('Льняная нить', `${building.getResourceAmount('linen_thread')} / ${C.LINEN_THREAD_CAPACITY}`));
        parts.push(
            binfoRow(
                'Бронзовые болванки',
                `${building.getResourceAmount('bronze_weapon_blank')} / ${C.BRONZE_WEAPON_BLANK_CAPACITY}`
            )
        );

        const orderCode = getCraftWorkshopOrderCode(building, ws);
        const materialsConsumed = !!building.activeOrder;
        const orderRecipe =
            orderCode && typeof building.getRecipe === 'function' ? building.getRecipe(orderCode) : null;
        const shortageText = orderRecipe
            ? formatWorkshopMaterialShortage(building, orderRecipe, materialsConsumed)
            : 'выберите заказ ниже';

        parts.push(
            binfoRow('Текущий заказ', escapeHtml(getCraftWorkshopOrderStatusText(building, ws, C.WORK_TIME_DEFAULT)))
        );
        parts.push(binfoRow('Не хватает материалов', escapeHtml(shortageText)));
        const bronzeWhKeys = getCraftWorkshopDeliveryMaterialKeys('bronze_weapons_workshop', orderRecipe);
        parts.push(
            binfoRow(
                'На складах поселения',
                escapeHtml(formatCraftWorkshopWarehouseSupply(building, bronzeWhKeys))
            )
        );
        if (!orderCode) {
            parts.push(
                binfoRow(
                    'Доставка',
                    'грузчики склада везут ресурсы только при активном заказе на оружие'
                )
            );
        }

        parts.push(
            binfoRow(
                'Склад оружия',
                escapeHtml(`${building.getWeaponCount()} / ${C.WEAPON_CAPACITY} (всего мест)`)
            )
        );
        for (const code of weaponCodes) {
            const n = building.getResourceAmount(code);
            const wLabel = getWarehouseResourceLabelRu(code);
            const onShelf = n > 0 ? `${n} шт.` : 'нет';
            let mark = '';
            if (orderCode === code) {
                if (building.activeOrder && ws.state === 'working') mark = ' · делается сейчас';
                else if (building.activeOrder || ws.state === 'preparing') mark = ' · в работе';
                else mark = ' · заказано';
            }
            parts.push(binfoRow(wLabel, escapeHtml(onShelf + mark)));
        }

        const bid = String(building.id).replace(/"/g, '&quot;');
        const canOrderSlot = typeof building.hasProductionSlot === 'function' && building.hasProductionSlot();
        const canOrderCapacity =
            typeof building.canEnqueueWeapon === 'function' && building.getWeaponCount() < C.WEAPON_CAPACITY;
        const orderBtns = [
            { code: 'bronze_spear', label: 'Заказать бронзовое копьё' },
            { code: 'bronze_knife', label: 'Заказать бронзовый нож' },
            { code: 'simple_wooden_bow', label: 'Заказать простой деревянный лук' },
            { code: 'bronze_arrow_quiver', label: 'Заказать колчан бронзовых стрел' }
        ];
        let btnHtml = '<div class="building-special-craft">';
        for (const ob of orderBtns) {
            const stock = building.getResourceAmount(ob.code);
            const isThisOrder = orderCode === ob.code;
            const ok = canOrderSlot && canOrderCapacity && !isThisOrder && building.canEnqueueWeapon(ob.code);
            let hint = stock > 0 ? ` (на складе: ${stock})` : ' (на складе: нет)';
            if (isThisOrder) hint += ' — уже в заказе';
            else if (!canOrderSlot) hint += ' — занят другой заказ';
            else if (!canOrderCapacity) hint += ' — склад оружия полон';
            btnHtml +=
                '<button type="button" class="bronze-weapons-workshop-order-btn"' +
                (ok ? '' : ' disabled') +
                ' data-building-id="' +
                bid +
                '" data-item-code="' +
                ob.code +
                '">' +
                escapeHtml(ob.label + hint) +
                '</button>';
        }
        btnHtml += '</div>';
        parts.push(btnHtml);
    }

    if (t === 'carpenter_shop' && building.carpenter) {
        parts.push(binfoRow('Столяр', escapeHtml(building.carpenter.state)));
    }

    if (t === 'carpenter_shop_v2' && building.carpenter) {
        parts.push(binfoRow('Столяр', escapeHtml(building.carpenter.state)));
        parts.push(binfoRow('Дерево', `${building.getResourceAmount('wood')} / ${building.getStorageCapacity('wood')}`));
        parts.push(binfoRow('Доски', `${building.getResourceAmount('planks')} / ${building.getStorageCapacity('planks')}`));
        parts.push(
            binfoRow(
                'Мебель',
                `${building.getResourceAmount('furniture')} / ${building.getStorageCapacity('furniture')}`
            )
        );
        parts.push(
            binfoRow(
                'Деревянные столовые приборы',
                `${building.getResourceAmount('wooden_tableware')} / ${building.getStorageCapacity('wooden_tableware')}`
            )
        );
    }

    if (t === 'pottery_shop' && building.potter) {
        parts.push(binfoRow('Гончар', escapeHtml(building.potter.state)));
        parts.push(
            binfoRow(
                'Глина',
                `${building.getResourceAmount('clay')} / ${building.getStorageCapacity('clay')}`
            )
        );
        parts.push(
            binfoRow(
                'Черепица',
                `${building.getResourceAmount('roof_tiles')} / ${building.getStorageCapacity('roof_tiles')}`
            )
        );
        parts.push(
            binfoRow(
                'Глиняная посуда',
                `${building.getResourceAmount('clay_wares')} / ${building.getStorageCapacity('clay_wares')}`
            )
        );
    }

    if (t === 'universal_workshop' && building.master) {
        const getQueueItemLabel = (itemCode) => (itemCode === 'fish_feed' ? 'Прикорм' : itemCode === 'beast_lure' ? 'Приманка' : itemCode);
        const st = String(building.master.state || 'idle');
        parts.push(binfoRow('Мастер-универсал', escapeHtml(st)));
        parts.push(binfoRow('Песок', `${building.getResourceAmount('sand')} / ${building.getStorageCapacity('sand')}`));
        parts.push(binfoRow('Глина', `${building.getResourceAmount('clay')} / ${building.getStorageCapacity('clay')}`));
        parts.push(binfoRow('Рыба', `${building.getResourceAmount('fish')} / ${building.getStorageCapacity('fish')}`));
        parts.push(binfoRow('Доски', `${building.getResourceAmount('planks')} / ${building.getStorageCapacity('planks')}`));
        parts.push(
            binfoRow(
                'Прикорм для рыб',
                `${building.getResourceAmount('fish_feed')} / ${building.getStorageCapacity('fish_feed')}`
            )
        );
        parts.push(
            binfoRow(
                'Приманка для зверей',
                `${building.getResourceAmount('beast_lure')} / ${building.getStorageCapacity('beast_lure')}`
            )
        );
        const bid = String(building.id).replace(/"/g, '&quot;');
        const queueRows = Array.isArray(building.craftQueue)
            ? building.craftQueue
                  .map((q) => ({ itemCode: q && q.itemCode, amount: q && q.amount }))
                  .filter((q) => q.itemCode && Number(q.amount) > 0)
                  .map((q, idx, arr) => {
                      const code = String(q.itemCode).replace(/"/g, '&quot;');
                      const canUp = idx > 0;
                      const canDown = idx < arr.length - 1;
                      return (
                          '<div class="building-special-craft">' +
                          `<span>${escapeHtml(getQueueItemLabel(q.itemCode))} ×${Math.floor(Number(q.amount) || 0)}</span> ` +
                          `<button type="button" class="universal-workshop-queue-btn" data-building-id="${bid}" data-item-code="${code}" data-queue-action="dec">-1</button> ` +
                          `<button type="button" class="universal-workshop-queue-btn" data-building-id="${bid}" data-item-code="${code}" data-queue-action="inc">+1</button> ` +
                          `<button type="button" class="universal-workshop-queue-btn"${canUp ? '' : ' disabled'} data-building-id="${bid}" data-item-code="${code}" data-queue-action="up">↑</button> ` +
                          `<button type="button" class="universal-workshop-queue-btn"${canDown ? '' : ' disabled'} data-building-id="${bid}" data-item-code="${code}" data-queue-action="down">↓</button>` +
                          '</div>'
                      );
                  })
            : [];
        parts.push(binfoRow('Очередь', queueRows.length > 0 ? queueRows.join('') : 'пусто'));
        parts.push(
            '<div class="building-special-craft"><button type="button" class="universal-workshop-order-btn" data-building-id="' +
                bid +
                '" data-item-code="fish_feed">Заказать «Прикорм для рыб»</button></div>'
        );
        parts.push(
            '<div class="building-special-craft"><button type="button" class="universal-workshop-order-btn" data-building-id="' +
                bid +
                '" data-item-code="beast_lure">Заказать «Приманка для зверей»</button></div>'
        );
        const fishFeed = building.getResourceAmount('fish_feed');
        const beastLure = building.getResourceAmount('beast_lure');
        parts.push(
            '<div class="building-special-craft"><button type="button" class="universal-workshop-apply-btn"' +
                (fishFeed > 0 ? '' : ' disabled') +
                ' data-building-id="' +
                bid +
                '" data-item-code="fish_feed">Применить прикорм</button></div>'
        );
        parts.push(
            '<div class="building-special-craft"><button type="button" class="universal-workshop-apply-btn"' +
                (beastLure > 0 ? '' : ' disabled') +
                ' data-building-id="' +
                bid +
                '" data-item-code="beast_lure">Применить приманку</button></div>'
        );
    }

    if (t === 'tavern' && building.cook) {
        const cookStates = { idle: 'ожидание', preparing: 'готовится', frying: 'жарит', resting: 'отдыхает' };
        parts.push(
            binfoRow('Харчевник (трактирщик)', escapeHtml(cookStates[building.cook.state] || building.cook.state))
        );
        parts.push(binfoRow('Рыба', `${building.getResourceAmount('fish')} / ${building.getStorageCapacity('fish')}`));
        parts.push(binfoRow('Мясо', `${building.getResourceAmount('meat')} / ${building.getStorageCapacity('meat')}`));
        parts.push(binfoRow('Вода', `${building.getResourceAmount('water')} / ${building.getStorageCapacity('water')}`));
        parts.push(binfoRow('Дерево (топливо)', `${building.getResourceAmount('wood')} / ${building.getStorageCapacity('wood')}`));
        parts.push(
            binfoRow(
                'Жареная рыба (гостям)',
                `${building.getResourceAmount('fried_fish')} / ${building.getStorageCapacity('fried_fish')}`
            )
        );
        parts.push(
            binfoRow(
                'Жареное мясо (гостям)',
                `${building.getResourceAmount('fried_meat')} / ${building.getStorageCapacity('fried_meat')}`
            )
        );
        parts.push(
            binfoRow(
                'Питьевая вода (гостям)',
                `${building.getResourceAmount('drinking_water')} / ${building.getStorageCapacity('drinking_water')}`
            )
        );
        parts.push(
            binfoRow(
                'Жареная рыба (персонал)',
                `${building.getResourceAmount('staff_fried_fish')} / ${building.getStorageCapacity('staff_fried_fish')}`
            )
        );
        parts.push(
            binfoRow(
                'Жареное мясо (персонал)',
                `${building.getResourceAmount('staff_fried_meat')} / ${building.getStorageCapacity('staff_fried_meat')}`
            )
        );
        parts.push(
            binfoRow(
                'Питьевая вода (персонал)',
                `${building.getResourceAmount('staff_drinking_water')} / ${building.getStorageCapacity('staff_drinking_water')}`
            )
        );
        parts.push(formatTavernVisitorReservationsHtml(building));
    }

    if (t === 'specialists_hall') {
        if (building.owner) {
            parts.push(binfoRow('Владелец зала', escapeHtml(String(building.owner.state || 'idle'))));
        }
        parts.push(
            binfoRow(
                'Рабочий цикл',
                escapeHtml('пока нет — только базовые потребности (голод, жажда) и провиант')
            )
        );
        parts.push(
            binfoRow(
                'Назначение',
                'Найм на месте (иконки ниже). Во вкладке «Специалисты» — список и миссии.'
            )
        );
        if (building.underConstruction) {
            parts.push(buildSpecialistsHallStripHtml({ phase: 'construction' }));
        } else {
            parts.push(buildSpecialistsHallStripHtml({ phase: 'loading', buildingId: building.id }));
        }
    }

    if (t === 'builder_hut') {
        if (building.builder) parts.push(binfoRow('Строитель', escapeHtml(building.builder.state)));
        if (building.hauler) parts.push(binfoRow('Возчик', escapeHtml(building.hauler.state)));
    }

    const stor = building.storage || {};
    Object.keys(stor).forEach((k) => {
        if ((stor[k] || 0) <= 0) return;
        if (t === 'warehouse') return;
        if (t === 'pottery_shop' && (k === 'clay' || k === 'roof_tiles' || k === 'clay_wares')) return;
        if (
            t === 'tavern' &&
            (k === 'fish' ||
                k === 'meat' ||
                k === 'water' ||
                k === 'wood' ||
                k === 'fried_fish' ||
                k === 'fried_meat' ||
                k === 'drinking_water' ||
                k === 'staff_fried_fish' ||
                k === 'staff_fried_meat' ||
                k === 'staff_drinking_water')
        ) {
            return;
        }
        if (
            t === 'universal_workshop' &&
            (k === 'sand' || k === 'clay' || k === 'fish' || k === 'planks' || k === 'fish_feed' || k === 'beast_lure')
        ) {
            return;
        }
        if (t === 'book_workshop' && (k === 'paper' || k === 'work_tools' || k === 'simple_book')) return;
        if (
            t === 'armor_workshop' &&
            (k === 'leather' || k === 'linen_thread' || k === 'work_tools' || k === 'leather_armor')
        ) {
            return;
        }
        if (t === 'bronze_weapons_workshop') {
            const wc = CONFIG.BRONZE_WEAPONS_WORKSHOP.WEAPON_CODES || [];
            if (
                k === 'wood' ||
                k === 'leather' ||
                k === 'linen_thread' ||
                k === 'bronze_weapon_blank' ||
                wc.includes(k)
            ) {
                return;
            }
        }
        if (t === 'copper_mine' && k === 'copper') return;
        if (t === 'tin_mine' && k === 'tin') return;
        if (t === 'specialists_hall' && (k === 'fried_fish' || k === 'fried_meat' || k === 'drinking_water')) return;
        parts.push(binfoRow(`Склад: ${k}`, escapeHtml(String(stor[k]))));
    });

    let html = parts.join('');
    html += formatStaffProvisionsAndStaffSectionHtml(building) || '';
    if (typeof formatBuildingUpgradeHtml === 'function') {
        html += formatBuildingUpgradeHtml(building);
    }
    return html;
}

function showBuildingInfoPopup(building) {
    const popup = document.getElementById('building-info-popup');
    if (!popup || !building) return;
    window.__buildingPopupBuildingId = building.id || null;
    const titleEl = popup.querySelector('.building-info-popup__title');
    const body = popup.querySelector('.building-info-popup__body');
    const titleBase = (building.underConstruction && building.plannedBuildCode)
        ? getBuildingTypeTitleRu(building.plannedBuildCode)
        : getBuildingTypeTitleRu(building.type);
    const typeCodeEn =
        (building.underConstruction && building.plannedBuildCode) || building.type || '';
    if (titleEl) {
        const suffix = typeCodeEn ? ` (${String(typeCodeEn)})` : '';
        titleEl.textContent = building.underConstruction ? `Стройка: ${titleBase}${suffix}` : `${titleBase}${suffix}`;
    }
    if (body) {
        const nextHtml = formatBuildingDetailsHtml(building);
        delete body.__economicLastBuildingInfoHtml;
        body.innerHTML = nextHtml;
        body.__economicLastBuildingInfoHtml = nextHtml;
    }
    popup.classList.add('is-visible');
    popup.setAttribute('aria-hidden', 'false');
    if (building.type === 'specialists_hall' && !building.underConstruction) {
        void refreshSpecialistsHallStripForBuilding(building);
    }
}

function hideBuildingInfoPopup() {
    const popup = document.getElementById('building-info-popup');
    if (!popup) return;
    window.__buildingPopupBuildingId = null;
    const body = popup.querySelector('.building-info-popup__body');
    if (body) delete body.__economicLastBuildingInfoHtml;
    popup.classList.remove('is-visible');
    popup.setAttribute('aria-hidden', 'true');
}

function settlementTileBoundsOverlap(tbA, tbB) {
    if (!tbA || !tbB) return false;
    return !(tbA.maxC < tbB.minC || tbA.minC > tbB.maxC || tbA.maxR < tbB.minR || tbA.minR > tbB.maxR);
}

/** При сносе карьера убрать залежи того же ресурса, пересекающиеся с его сеткой 2×2. */
function removeLinkedDepositsForQuarryDemolish(quarry) {
    if (!quarry) return;
    const map = {
        sand_quarry: { want: 'sand_deposit', list: typeof sandDeposits !== 'undefined' ? sandDeposits : null },
        clay_quarry: { want: 'clay_deposit', list: typeof clayDeposits !== 'undefined' ? clayDeposits : null },
        stone_quarry: { want: 'stone_deposit', list: typeof stoneDeposits !== 'undefined' ? stoneDeposits : null },
        copper_mine: { want: 'copper_deposit', list: typeof copperDeposits !== 'undefined' ? copperDeposits : null },
        tin_mine: { want: 'tin_deposit', list: typeof tinDeposits !== 'undefined' ? tinDeposits : null },
    };
    const entry = map[quarry.type];
    if (!entry || !Array.isArray(entry.list) || typeof getBuildingTileBounds !== 'function') return;
    const tbQ = getBuildingTileBounds(quarry);
    if (!tbQ) return;
    for (let i = entry.list.length - 1; i >= 0; i--) {
        const d = entry.list[i];
        if (!d || d.type !== entry.want) continue;
        const tbD = getBuildingTileBounds(d);
        if (settlementTileBoundsOverlap(tbQ, tbD)) {
            removeBuildingFromWorld(d);
        }
    }
}

function clearBuilderTargetsToBuildingId(buildingId) {
    if (!buildingId || !Array.isArray(buildings)) return;
    buildings.forEach((b) => {
        if (!b || b.type !== 'builder_hut' || !b.builder) return;
        if (b.builder.currentBuildingId === buildingId) {
            b.builder.currentBuildingId = null;
        }
    });
}

function clearFarmerTargetsToWheatFieldId(fieldId) {
    if (!fieldId || !Array.isArray(buildings)) return;
    buildings.forEach((b) => {
        if (!b || b.type !== 'farm' || !b.farmer) return;
        const wf = b.farmer.currentWheatField;
        if (!wf || wf.id !== fieldId) return;
        b.farmer.currentWheatField = null;
        b.farmer.currentCropSpot = null;
        b.farmer.state = 'idle';
        b.farmer.pathWaypoints = [];
        b.farmer.isCarrying = false;
        b.farmer.carryAmount = 0;
    });
}

function demolishSettlementBuilding(building) {
    if (!building || building.type === 'townhall') return;
    if (typeof globalQueue !== 'undefined' && globalQueue && typeof globalQueue.removeAllTasksReferencingBuilding === 'function') {
        globalQueue.removeAllTasksReferencingBuilding(building.id);
    }
    clearBuilderTargetsToBuildingId(building.id);
    if (building.type === 'wheat_field') {
        clearFarmerTargetsToWheatFieldId(building.id);
    }
    if (
        building.type === 'sand_quarry' ||
        building.type === 'clay_quarry' ||
        building.type === 'stone_quarry' ||
        building.type === 'copper_mine' ||
        building.type === 'tin_mine'
    ) {
        removeLinkedDepositsForQuarryDemolish(building);
    }
    removeBuildingFromWorld(building);
    if (typeof updateUI === 'function') {
        updateUI();
    }
}
window.demolishSettlementBuilding = demolishSettlementBuilding;

function hasWorldDepositAtAnchor(buildingType, x, y) {
    const tol = (typeof NAV_CELL !== 'undefined' ? NAV_CELL : 25) * 0.51;
    const list =
        buildingType === 'sand_deposit'
            ? sandDeposits
            : buildingType === 'clay_deposit'
              ? clayDeposits
              :         buildingType === 'stone_deposit'
                ? stoneDeposits
                : buildingType === 'copper_deposit'
                  ? copperDeposits
                  : buildingType === 'tin_deposit'
                    ? tinDeposits
                    : null;
    if (!Array.isArray(list)) return false;
    for (let i = 0; i < list.length; i++) {
        const d = list[i];
        if (!d || d.type !== buildingType) continue;
        if (Math.abs(d.position.x - x) < tol && Math.abs(d.position.y - y) < tol) {
            return true;
        }
    }
    return false;
}

/** Якорь скрытой залежи занят: видимая залежь, шахта или стройплощадка шахты (медь/олово). */
function isHiddenPoolAnchorOccupied(poolKind, anchorX, anchorY) {
    if (poolKind !== 'copper' && poolKind !== 'tin') return false;
    const depositType = poolKind === 'copper' ? 'copper_deposit' : 'tin_deposit';
    const mineType = poolKind === 'copper' ? 'copper_mine' : 'tin_mine';
    const depositTol = (typeof NAV_CELL !== 'undefined' ? NAV_CELL : 25) * 0.51;
    const mineTol = (typeof NAV_CELL !== 'undefined' ? NAV_CELL : 25) * 3;

    if (Array.isArray(copperDeposits) && poolKind === 'copper') {
        for (let i = 0; i < copperDeposits.length; i++) {
            const d = copperDeposits[i];
            if (!d || d.type !== depositType || !d.position) continue;
            if (Math.abs(d.position.x - anchorX) < depositTol && Math.abs(d.position.y - anchorY) < depositTol) {
                const cur = Number.isFinite(d.currentResource) ? d.currentResource : d.maxResource;
                if (cur > 0) return true;
            }
        }
    }
    if (Array.isArray(tinDeposits) && poolKind === 'tin') {
        for (let i = 0; i < tinDeposits.length; i++) {
            const d = tinDeposits[i];
            if (!d || d.type !== depositType || !d.position) continue;
            if (Math.abs(d.position.x - anchorX) < depositTol && Math.abs(d.position.y - anchorY) < depositTol) {
                const cur = Number.isFinite(d.currentResource) ? d.currentResource : d.maxResource;
                if (cur > 0) return true;
            }
        }
    }

    if (!Array.isArray(buildings)) return false;
    for (let i = 0; i < buildings.length; i++) {
        const b = buildings[i];
        if (!b || b.type !== mineType || !b.position) continue;
        if (Math.abs(b.position.x - anchorX) < mineTol && Math.abs(b.position.y - anchorY) < mineTol) {
            return true;
        }
    }
    return false;
}
window.isHiddenPoolAnchorOccupied = isHiddenPoolAnchorOccupied;

window.applyPendingSettlementBuildingsFromApi = function applyPendingSettlementBuildingsFromApi(list) {
    if (!Array.isArray(list) || list.length === 0) return;
    const C = typeof CONFIG !== 'undefined' ? CONFIG : {};
    const depositTypesSnap = new Set(['sand_deposit', 'clay_deposit', 'stone_deposit', 'copper_deposit', 'tin_deposit']);
    list.forEach((raw) => {
        if (!raw || typeof raw !== 'object') return;
        const bt = raw.building_type;
        const pos = raw.position;
        if (!bt || !pos || typeof pos.x !== 'number' || typeof pos.y !== 'number') return;
        let wx = pos.x;
        let wy = pos.y;
        if (depositTypesSnap.has(bt) && typeof snapBuildingPositionToGrid === 'function') {
            const snapped = snapBuildingPositionToGrid(wx, wy, bt);
            wx = snapped.x;
            wy = snapped.y;
        }
        if (hasWorldDepositAtAnchor(bt, wx, wy)) return;
        const opts = {};
        if (Number.isFinite(raw.maxResource)) opts.maxResource = raw.maxResource;
        if (Number.isFinite(raw.currentResource)) opts.currentResource = raw.currentResource;
        if (!opts.maxResource && bt === 'sand_deposit' && C.SAND_DEPOSIT) opts.maxResource = C.SAND_DEPOSIT.CAPACITY;
        if (!opts.maxResource && bt === 'clay_deposit' && C.CLAY_DEPOSIT) opts.maxResource = C.CLAY_DEPOSIT.CAPACITY;
        if (!opts.maxResource && bt === 'stone_deposit' && C.STONE_DEPOSIT) opts.maxResource = C.STONE_DEPOSIT.CAPACITY;
        if (!opts.maxResource && bt === 'copper_deposit' && C.COPPER_DEPOSIT) opts.maxResource = C.COPPER_DEPOSIT.CAPACITY;
        if (!opts.maxResource && bt === 'tin_deposit' && C.TIN_DEPOSIT) opts.maxResource = C.TIN_DEPOSIT.CAPACITY;
        if (!Number.isFinite(opts.currentResource) && Number.isFinite(opts.maxResource)) {
            opts.currentResource = opts.maxResource;
        }
        let created = null;
        if (bt === 'sand_deposit') {
            created = new SandDeposit(new Vector2(wx, wy), opts);
            sandDeposits.push(created);
        } else if (bt === 'clay_deposit') {
            created = new ClayDeposit(new Vector2(wx, wy), opts);
            clayDeposits.push(created);
        } else if (bt === 'stone_deposit') {
            created = new StoneDeposit(new Vector2(wx, wy), opts);
            stoneDeposits.push(created);
        } else if (bt === 'copper_deposit') {
            created = new CopperDeposit(new Vector2(wx, wy), opts);
            copperDeposits.push(created);
        } else if (bt === 'tin_deposit') {
            created = new TinDeposit(new Vector2(wx, wy), opts);
            tinDeposits.push(created);
        }
        if (created) {
            buildings.push(created);
        }
    });
    if (typeof updateNavGrid === 'function') updateNavGrid();
    if (typeof updateUI === 'function') updateUI();
};

window.pollPendingSettlementBuildingsOnce = async function pollPendingSettlementBuildingsOnce() {
    const tok = typeof localStorage !== 'undefined' ? localStorage.getItem('access_token') : '';
    if (!tok) return;
    try {
        const ff =
            typeof window.economicAuthorizedFetch === 'function'
                ? window.economicAuthorizedFetch
                : fetch;
        const res = await ff('/api/game/pending-settlement-buildings', {
            method: 'GET',
        });
        if (!res.ok) return;
        const data = await res.json().catch(() => ({}));
        window.applyPendingSettlementBuildingsFromApi(data.pending_settlement_buildings || []);
    } catch (_e) {
        /* ignore */
    }
};

window.startPendingSettlementPoll = function startPendingSettlementPoll() {
    if (window.__economicPendingSettlementPollStarted) return;
    window.__economicPendingSettlementPollStarted = true;
    void window.pollPendingSettlementBuildingsOnce();
    setInterval(() => {
        void window.pollPendingSettlementBuildingsOnce();
    }, 45000);
};

function setupBuildingInfoPopup() {
    if (window.__buildingInfoPopupSetupDone) return;
    window.__buildingInfoPopupSetupDone = true;
    const popup = document.getElementById('building-info-popup');
    if (!popup) return;
    const header = popup.querySelector('.building-info-popup__header');
    const closeBtn = popup.querySelector('.building-info-popup__close');

    if (closeBtn) {
        closeBtn.addEventListener('click', (e) => {
            e.stopPropagation();
            hideBuildingInfoPopup();
        });
    }

    let drag = false;
    let startX = 0;
    let startY = 0;
    let origLeft = 0;
    let origTop = 0;

    if (header) {
        header.addEventListener('mousedown', (e) => {
            if (e.button !== 0) return;
            if (e.target.closest('button')) return;
            drag = true;
            startX = e.clientX;
            startY = e.clientY;
            const r = popup.getBoundingClientRect();
            origLeft = r.left;
            origTop = r.top;
            popup.style.right = 'auto';
            popup.style.bottom = 'auto';
            popup.style.transform = 'none';
            popup.style.left = `${origLeft}px`;
            popup.style.top = `${origTop}px`;
            e.preventDefault();
        });
    }

    document.addEventListener('mousemove', (e) => {
        if (!drag) return;
        const dx = e.clientX - startX;
        const dy = e.clientY - startY;
        let nl = origLeft + dx;
        let nt = origTop + dy;
        const pw = popup.offsetWidth;
        const ph = popup.offsetHeight;
        nl = Math.max(0, Math.min(window.innerWidth - pw, nl));
        nt = Math.max(0, Math.min(window.innerHeight - ph, nt));
        popup.style.left = `${nl}px`;
        popup.style.top = `${nt}px`;
    });

    document.addEventListener('mouseup', () => {
        drag = false;
    });

    popup.addEventListener('click', (e) => {
        const staffBtn = e.target.closest('.staff-worker-info-btn');
        if (staffBtn) {
            e.stopPropagation();
            const cid = staffBtn.getAttribute('data-building-id');
            const role = staffBtn.getAttribute('data-worker-role');
            const idx = parseInt(staffBtn.getAttribute('data-worker-index') || '0', 10);
            const labelRu = staffBtn.getAttribute('data-worker-label') || staffBtn.textContent.trim();
            if (!cid || !role) {
                return;
            }
            const b =
                typeof findSettlementTargetById === 'function'
                    ? findSettlementTargetById(cid)
                    : Array.isArray(buildings)
                      ? buildings.find((x) => x && x.id === cid)
                      : null;
            if (b) {
                showWorkerInfoPopup(b, { role, index: idx, labelRu });
            }
            return;
        }

        const hireSpecBtn = e.target.closest('.tavern-spec-hire[data-specialist-hire]:not(:disabled)');
        if (hireSpecBtn) {
            e.stopPropagation();
            const typeId = hireSpecBtn.getAttribute('data-specialist-hire');
            const hallBid = hireSpecBtn.getAttribute('data-specialists-hall-id');
            if (!typeId || !hallBid || !Array.isArray(buildings)) {
                return;
            }
            const b =
                typeof findSettlementTargetById === 'function'
                    ? findSettlementTargetById(hallBid)
                    : buildings.find((x) => x && x.id === hallBid);
            if (!b || b.type !== 'specialists_hall' || b.underConstruction) {
                return;
            }
            if (window.__buildingPopupBuildingId != null && String(window.__buildingPopupBuildingId) !== String(hallBid)) {
                return;
            }
            void (async () => {
                hireSpecBtn.disabled = true;
                try {
                    const ff =
                        typeof window.economicAuthorizedFetch === 'function'
                            ? window.economicAuthorizedFetch
                            : fetch;
                    const res = await ff('/api/game/specialists/hire', {
                        method: 'POST',
                        headers: {
                            'Content-Type': 'application/json',
                        },
                        body: JSON.stringify({ specialist_type_id: typeId }),
                    });
                    const data = await res.json().catch(() => ({}));
                    if (!res.ok) {
                        alert(data.error || 'Не удалось нанять');
                    } else {
                        await refreshSpecialistsHallStripForBuilding(b);
                        if (typeof window.refreshSpecialistsPanelIfOpen === 'function') {
                            await window.refreshSpecialistsPanelIfOpen();
                        }
                    }
                } finally {
                    hireSpecBtn.disabled = false;
                }
            })();
            return;
        }

        const craftBtn = e.target.closest('.building-special-craft-btn');
        if (craftBtn) {
            if (craftBtn.disabled) {
                return;
            }
            e.stopPropagation();
            const cid = craftBtn.getAttribute('data-building-id');
            const itemCode = craftBtn.getAttribute('data-item-code');
            if (!cid || !itemCode || !Array.isArray(buildings)) {
                return;
            }
            const hut = buildings.find((x) => x && x.id === cid);
            if (!hut || typeof hut.startSpecialItemCraft !== 'function') {
                return;
            }
            const ok = hut.startSpecialItemCraft(itemCode);
            if (!ok) {
                alert('Сейчас нельзя начать производство (нет слота в каталоге, склад полон или уже идёт крафт).');
            } else {
                showBuildingInfoPopup(hut);
            }
            return;
        }

        const orderBtn = e.target.closest('.universal-workshop-order-btn');
        if (orderBtn) {
            if (orderBtn.disabled) return;
            e.stopPropagation();
            const cid = orderBtn.getAttribute('data-building-id');
            const itemCode = orderBtn.getAttribute('data-item-code');
            if (!cid || !itemCode || !Array.isArray(buildings)) return;
            const ws = buildings.find((x) => x && x.id === cid);
            if (!ws || typeof ws.enqueueOrder !== 'function') return;
            openUniversalWorkshopOrderModal(ws, itemCode);
            return;
        }

        const bookOrderBtn = e.target.closest('.book-workshop-order-btn');
        if (bookOrderBtn) {
            if (bookOrderBtn.disabled) return;
            e.stopPropagation();
            const cid = bookOrderBtn.getAttribute('data-building-id');
            if (!cid || !Array.isArray(buildings)) return;
            const ws = buildings.find((x) => x && x.id === cid);
            if (!ws || typeof ws.enqueueOrder !== 'function') return;
            if (!ws.enqueueOrder('simple_book', 1)) {
                alert('Нельзя добавить заказ: склад книг заполнен или очередь исчерпала лимит.');
            } else {
                showBuildingInfoPopup(ws);
            }
            return;
        }

        const copperWeaponOrderBtn = e.target.closest('.bronze-weapons-workshop-order-btn');
        if (copperWeaponOrderBtn) {
            if (copperWeaponOrderBtn.disabled) return;
            e.stopPropagation();
            const cid = copperWeaponOrderBtn.getAttribute('data-building-id');
            const itemCode = copperWeaponOrderBtn.getAttribute('data-item-code');
            if (!cid || !itemCode || !Array.isArray(buildings)) return;
            const ws = buildings.find((x) => x && x.id === cid);
            if (!ws || typeof ws.enqueueOrder !== 'function') return;
            if (!ws.enqueueOrder(itemCode, 1)) {
                alert(
                    'Нельзя добавить заказ: склад оружия заполнен, уже есть заказ в работе или недостаточно места.'
                );
            } else {
                showBuildingInfoPopup(ws);
            }
            return;
        }

        const armorOrderBtn = e.target.closest('.armor-workshop-order-btn');
        if (armorOrderBtn) {
            if (armorOrderBtn.disabled) return;
            e.stopPropagation();
            const cid = armorOrderBtn.getAttribute('data-building-id');
            if (!cid || !Array.isArray(buildings)) return;
            const ws = buildings.find((x) => x && x.id === cid);
            if (!ws || typeof ws.enqueueOrder !== 'function') return;
            if (!ws.enqueueOrder('leather_armor', 1)) {
                alert(
                    'Нельзя добавить заказ: склад брони полон, уже есть заказ в работе или недостаточно места.'
                );
            } else {
                showBuildingInfoPopup(ws);
            }
            return;
        }

        const queueBtn = e.target.closest('.universal-workshop-queue-btn');
        if (queueBtn) {
            if (queueBtn.disabled) return;
            e.stopPropagation();
            const cid = queueBtn.getAttribute('data-building-id');
            const itemCode = queueBtn.getAttribute('data-item-code');
            const action = queueBtn.getAttribute('data-queue-action');
            if (!cid || !itemCode || !action || !Array.isArray(buildings)) return;
            const ws = buildings.find((x) => x && x.id === cid);
            if (!ws) return;
            let ok = false;
            if ((action === 'inc' || action === 'dec') && typeof ws.changeQueuedAmount === 'function') {
                ok = ws.changeQueuedAmount(itemCode, action === 'inc' ? 1 : -1);
            } else if ((action === 'up' || action === 'down') && typeof ws.moveQueuedOrder === 'function') {
                ok = ws.moveQueuedOrder(itemCode, action);
            }
            if (!ok && action === 'inc') {
                alert('Нельзя увеличить очередь: проверьте лимит хранения (макс. 10).');
            }
            showBuildingInfoPopup(ws);
            return;
        }

        const applyBtn = e.target.closest('.universal-workshop-apply-btn');
        if (applyBtn) {
            if (applyBtn.disabled) return;
            e.stopPropagation();
            const cid = applyBtn.getAttribute('data-building-id');
            const itemCode = applyBtn.getAttribute('data-item-code');
            if (!cid || !itemCode || !Array.isArray(buildings)) return;
            const ws = buildings.find((x) => x && x.id === cid);
            if (!ws || typeof ws.getResourceAmount !== 'function') return;
            const have = Math.max(0, Math.floor(ws.getResourceAmount(itemCode) || 0));
            if (have <= 0) {
                alert('Нет доступных предметов для применения.');
                return;
            }
            window.__itemUseMode = { workshopId: ws.id, itemCode, amount: 1, targetId: null };
            renderItemUseBanner();
            return;
        }

        const hireRes = e.target.closest('.residential-hire-btn');
        if (hireRes) {
            e.stopPropagation();
            const cid = hireRes.getAttribute('data-building-id');
            const slot = parseInt(hireRes.getAttribute('data-slot') || '0', 10);
            const prof = hireRes.getAttribute('data-profession');
            const b =
                typeof findSettlementTargetById === 'function'
                    ? findSettlementTargetById(cid)
                    : Array.isArray(buildings)
                      ? buildings.find((x) => x && x.id === cid)
                      : null;
            if (!b || b.type !== 'residential_house' || typeof b.beginSlotProfession !== 'function') {
                return;
            }
            const ok = b.beginSlotProfession(slot, prof);
            if (!ok) {
                alert('Ячейка недоступна (уже занята или уже ожидается появление жильца).');
                return;
            }
            showBuildingInfoPopup(b);
            return;
        }

        const minerSpecBtn = e.target.closest('.residential-miner-spec-btn');
        if (minerSpecBtn) {
            e.stopPropagation();
            const cid = minerSpecBtn.getAttribute('data-building-id');
            const slot = parseInt(minerSpecBtn.getAttribute('data-slot') || '0', 10);
            const spec = minerSpecBtn.getAttribute('data-spec');
            const b =
                typeof findSettlementTargetById === 'function'
                    ? findSettlementTargetById(cid)
                    : Array.isArray(buildings)
                      ? buildings.find((x) => x && x.id === cid)
                      : null;
            if (!b || b.type !== 'residential_house' || typeof b.assignMinerSpecialization !== 'function') {
                return;
            }
            const ok = b.assignMinerSpecialization(slot, spec);
            if (!ok) {
                alert('Назначить специализацию сейчас нельзя (нет шахтёра в ячейке).');
                return;
            }
            showBuildingInfoPopup(b);
            return;
        }

        const prioBtn = e.target.closest('.building-construction-priority-btn');
        if (prioBtn) {
            e.stopPropagation();
            const id = prioBtn.getAttribute('data-building-id');
            if (!id) return;
            const b =
                typeof findSettlementTargetById === 'function'
                    ? findSettlementTargetById(id)
                    : buildings.find((x) => x && x.id === id);
            if (!b || typeof bumpConstructionSitePriority !== 'function') return;
            if (!bumpConstructionSitePriority(b)) return;
            showBuildingInfoPopup(b);
            return;
        }

        const dmb = e.target.closest('.building-demolish-btn');
        if (dmb) {
            if (dmb.disabled) {
                return;
            }
            e.stopPropagation();
            const id = dmb.getAttribute('data-building-id');
            if (!id) {
                return;
            }
            if (typeof confirm === 'function' && !confirm('Снести это здание? Связанные задачи будут отменены.')) {
                return;
            }
            const b =
                typeof findSettlementTargetById === 'function'
                    ? findSettlementTargetById(id)
                    : buildings.find((x) => x && x.id === id);
            if (!b || b.type === 'townhall') {
                return;
            }
            demolishSettlementBuilding(b);
            hideBuildingInfoPopup();
            return;
        }

        const btn = e.target.closest('.building-upgrade-btn');
        if (!btn || btn.disabled) {
            return;
        }
        e.stopPropagation();
        const id = btn.getAttribute('data-building-id');
        if (!id || !Array.isArray(buildings)) {
            return;
        }
        const b = typeof findSettlementTargetById === 'function'
            ? findSettlementTargetById(id)
            : buildings.find((x) => x && x.id === id);
        if (!b || b.underConstruction || typeof tryUpgradeBuilding !== 'function') {
            return;
        }
        const r = tryUpgradeBuilding(b);
        if (r && !r.ok && r.message) {
            alert(r.message);
        } else if (r && r.ok) {
            showBuildingInfoPopup(b);
        }
    });
}

// Инициализация игры
function initGame(initialSnapshot) {
    const canvas = document.getElementById('gameCanvas');
    const ctx = canvas.getContext('2d');

    globalQueue = new GlobalTaskQueue();

    // UI toggles (по умолчанию показываем всё)
    if (typeof window !== 'undefined') {
        if (typeof window.showWarehouseInfo === 'undefined') window.showWarehouseInfo = true;
        if (typeof window.showTaskQueueInfo === 'undefined') window.showTaskQueueInfo = true;
        if (typeof window.terrainEditorMode === 'undefined') window.terrainEditorMode = false;
        if (typeof window.terrainBrush === 'undefined') window.terrainBrush = 'land';
        if (typeof window.terrainPaintActive === 'undefined') window.terrainPaintActive = false;
        if (typeof window.__allowSystemPlacement === 'undefined') window.__allowSystemPlacement = false;
    }

    const hasSnapshot = !!initialSnapshot && typeof window.applyFullRuntimeSnapshot === 'function';
    let snapshotApplied = false;
    if (hasSnapshot) {
        snapshotApplied = window.applyFullRuntimeSnapshot(initialSnapshot) === true;
    }

    // Если снапшот не применился, запускаем обычную генерацию мира.
    if (!snapshotApplied) {
        window.__allowSystemPlacement = true;
        // Новый игрок: фиксированный старт (для удобной калибровки/дизайна карты).
        cameraX = 5855;
        cameraY = 900;
        clampCameraToContentBounds();

        // Ратуша обязательна и строго в заданной точке
        addTownHall(5900, 1370);

        // Стартовый склад: 1 малый склад в заданной точке и полностью заполненный
        addSmallWarehouse(6435, 1305);
        const startWarehouse = Array.isArray(warehouses) ? warehouses[warehouses.length - 1] : null;
        if (startWarehouse && startWarehouse.capacities) {
            for (const [res, cap] of Object.entries(startWarehouse.capacities)) {
                if (typeof cap === 'number' && cap > 0) {
                    startWarehouse.storage[res] = cap;
                }
            }
        }

        // Дом строителя обязателен (первый)
        addBuilderHut(6435, 1505);

        // Стартовый лес (обычный) в фиксированной позиции.
        addForest(5910, 545);
        addForest(7960, 2930);
        addForest(8305, 3355);
        // Дуб (дубовая древесина).
        addOakForest(8680, 3250);

        // Стартовые месторождения, косяк рыбы и дикие животные (фиксированные координаты).
        addSandDeposit(5060, 1350);
        addClayDeposit(5380, 2750);
        addStoneDeposit(4980, 1750);
        addFishSchool(5755, 2850);
        addWildAnimals(8285, 2505);

        // Случайная генерация зданий отключена:
        // используем только предопределённые стартовые здания.
        window.__allowSystemPlacement = false;
    }

    if (typeof enrichHiddenDepositPoolsWithRegionKeys === 'function') {
        enrichHiddenDepositPoolsWithRegionKeys();
    }

    // Игровой цикл
    function gameLoop(currentTime) {
        if (isOfflineSimulationRunning) {
            // Пропускаем обычный рендеринг во время оффлайн-симуляции
            requestAnimationFrame(gameLoop);
            return;
        }

        GameTime.update(currentTime);
        const simDt = GameTime.simDeltaTime;

        buildings.forEach(building => {
            if (building.update) building.update(simDt);
        });

        warehouses.forEach((warehouse) => {
            if (warehouse && typeof warehouse.update === 'function') warehouse.update(simDt);
        });

        // Держим в очереди нужное количество задач по стройматериалам,
        // пока все материалы для стройплощадок не будут доставлены.
        reconcileConstructionMaterialTasks();
        // Страховка: если стройка уже помечена как done — обязательно конвертируем в готовое здание.
        finalizeCompletedConstructionSites();

        // Синхронизируем задачи каждые 2 секунды игрового времени
        if (gameTime % 2000 < simDt) {
            globalQueue.distributeTasks();
        }

        ctx.clearRect(0, 0, canvas.width, canvas.height);

        clampCameraToContentBounds();

        applyViewTransform(ctx);

        const viewW = canvas.width, viewH = canvas.height;

        drawMapTiles(ctx, cameraX, cameraY, viewW, viewH);
        drawRegionBoundaries(ctx, cameraX, cameraY, viewW, viewH);

        const visibleForests = forests.filter(f => isBuildingInVisibleChunks(f, cameraX, cameraY, viewW, viewH));
        const visibleWheatFields = (Array.isArray(wheatFields) ? wheatFields : []).filter((wf) =>
            isBuildingInVisibleChunks(wf, cameraX, cameraY, viewW, viewH));
        const visibleFlaxFields = (Array.isArray(flaxFields) ? flaxFields : []).filter((ff) =>
            isBuildingInVisibleChunks(ff, cameraX, cameraY, viewW, viewH));
        const visibleWells = (Array.isArray(wells) ? wells : []).filter((w) =>
            isBuildingInVisibleChunks(w, cameraX, cameraY, viewW, viewH));
        const visibleFishSchools = (Array.isArray(fishSchools) ? fishSchools : []).filter(s =>
            isBuildingInVisibleChunks(s, cameraX, cameraY, viewW, viewH));
        const visibleWildAnimals = (Array.isArray(wildAnimalHerds) ? wildAnimalHerds : []).filter(s =>
            isBuildingInVisibleChunks(s, cameraX, cameraY, viewW, viewH));
        const visibleSandDeposits = (Array.isArray(sandDeposits) ? sandDeposits : []).filter(d =>
            isBuildingInVisibleChunks(d, cameraX, cameraY, viewW, viewH));
        const visibleClayDeposits = (Array.isArray(clayDeposits) ? clayDeposits : []).filter(d =>
            isBuildingInVisibleChunks(d, cameraX, cameraY, viewW, viewH));
        const visibleStoneDeposits = (Array.isArray(stoneDeposits) ? stoneDeposits : []).filter(d =>
            isBuildingInVisibleChunks(d, cameraX, cameraY, viewW, viewH));
        const visibleCopperDeposits = (Array.isArray(copperDeposits) ? copperDeposits : []).filter(d =>
            isBuildingInVisibleChunks(d, cameraX, cameraY, viewW, viewH));
        const visibleTinDeposits = (Array.isArray(tinDeposits) ? tinDeposits : []).filter(d =>
            isBuildingInVisibleChunks(d, cameraX, cameraY, viewW, viewH));
        const visibleBuildings = buildings.filter(b =>
            isBuildingInVisibleChunks(b, cameraX, cameraY, viewW, viewH) &&
            b.type !== 'forest' && b.type !== 'oak_forest' && b.type !== 'wheat_field' && b.type !== 'flax_field' && b.type !== 'well' && b.type !== 'fish_school' && b.type !== 'wild_animals' &&
            b.type !== 'sand_deposit' && b.type !== 'clay_deposit' && b.type !== 'stone_deposit' && b.type !== 'copper_deposit' && b.type !== 'tin_deposit');
        const visibleBuildingsSorted = typeof sortBuildingsIsometricDrawOrder === 'function'
            ? sortBuildingsIsometricDrawOrder(visibleBuildings)
            : visibleBuildings;

        visibleForests.forEach(forest => forest.draw(ctx));
        visibleWheatFields.forEach((wf) => wf.draw(ctx));
        visibleFlaxFields.forEach((ff) => ff.draw(ctx));
        visibleWells.forEach((w) => w.draw(ctx));
        visibleFishSchools.forEach(s => s.draw(ctx));
        visibleWildAnimals.forEach(s => s.draw(ctx));
        visibleSandDeposits.forEach(dep => dep.draw(ctx));
        visibleClayDeposits.forEach(dep => dep.draw(ctx));
        visibleStoneDeposits.forEach(dep => dep.draw(ctx));
        visibleCopperDeposits.forEach(dep => dep.draw(ctx));
        visibleTinDeposits.forEach(dep => dep.draw(ctx));
        visibleBuildingsSorted.forEach(building => building.draw(ctx));
        if (showNavGrid) drawNavGrid(ctx, cameraX, cameraY, viewW, viewH);
        // Персонажи двигаются по карте: отсекать по позиции юнита, а не только по зданию-«дому»
        buildings.forEach(building => {
            if (building.lumberjack) {
                const lj = building.lumberjack;
                if (typeof isInVisibleChunks === 'function' &&
                    !isInVisibleChunks(lj.position.x, lj.position.y, cameraX, cameraY, viewW, viewH)) return;
                lj.draw(ctx);
            }
            if (building.forester) {
                const fr = building.forester;
                if (typeof isInVisibleChunks === 'function' &&
                    !isInVisibleChunks(fr.position.x, fr.position.y, cameraX, cameraY, viewW, viewH)) return;
                fr.draw(ctx);
            }
            if (building.farmer) {
                const fr = building.farmer;
                if (typeof isInVisibleChunks === 'function' &&
                    !isInVisibleChunks(fr.position.x, fr.position.y, cameraX, cameraY, viewW, viewH)) return;
                fr.draw(ctx);
            }
            if (building.fisher) {
                const f = building.fisher;
                if (typeof isInVisibleChunks === 'function' &&
                    !isInVisibleChunks(f.position.x, f.position.y, cameraX, cameraY, viewW, viewH)) return;
                f.draw(ctx);
            }
            if (building.hunter) {
                const h = building.hunter;
                if (typeof isInVisibleChunks === 'function' &&
                    !isInVisibleChunks(h.position.x, h.position.y, cameraX, cameraY, viewW, viewH)) return;
                h.draw(ctx);
            }
            if (building.sandDigger) {
                const sd = building.sandDigger;
                if (typeof isInVisibleChunks === 'function' &&
                    !isInVisibleChunks(sd.position.x, sd.position.y, cameraX, cameraY, viewW, viewH)) return;
                sd.draw(ctx);
            }
            if (building.clayMiner) {
                const cm = building.clayMiner;
                if (typeof isInVisibleChunks === 'function' &&
                    !isInVisibleChunks(cm.position.x, cm.position.y, cameraX, cameraY, viewW, viewH)) return;
                cm.draw(ctx);
            }
            if (building.stoneMason) {
                const sm = building.stoneMason;
                if (typeof isInVisibleChunks === 'function' &&
                    !isInVisibleChunks(sm.position.x, sm.position.y, cameraX, cameraY, viewW, viewH)) return;
                sm.draw(ctx);
            }
            if (building.type === 'universal_workshop' && building.master) {
                const um = building.master;
                if (typeof isInVisibleChunks === 'function' &&
                    !isInVisibleChunks(um.position.x, um.position.y, cameraX, cameraY, viewW, viewH)) return;
                um.draw(ctx);
            }
            if (building.type === 'tavern' && building.cook) {
                const ck = building.cook;
                if (typeof isInVisibleChunks === 'function' &&
                    !isInVisibleChunks(ck.position.x, ck.position.y, cameraX, cameraY, viewW, viewH)) return;
                ck.draw(ctx);
            }
            if (
                building.type === 'specialists_hall' &&
                building.owner &&
                !building.underConstruction
            ) {
                const ow = building.owner;
                if (typeof isInVisibleChunks === 'function' &&
                    !isInVisibleChunks(ow.position.x, ow.position.y, cameraX, cameraY, viewW, viewH)) return;
                ow.draw(ctx);
            }
        });
        visibleBuildingsSorted.forEach(building => {
            if (building.carpenter) building.carpenter.draw(ctx);
            if (building.miller) building.miller.draw(ctx);
            if (building.baker) building.baker.draw(ctx);
            if (building.charcoalBurner) building.charcoalBurner.draw(ctx);
            if (building.smelter) building.smelter.draw(ctx);
            if (building.boilermaker) building.boilermaker.draw(ctx);
            if (building.pigFarmer) building.pigFarmer.draw(ctx);
            if (building.butcher) building.butcher.draw(ctx);
            if (building.sausageMaker) building.sausageMaker.draw(ctx);
            if (building.tanner) building.tanner.draw(ctx);
            if (building.flaxGatherer) building.flaxGatherer.draw(ctx);
            if (building.spinner) building.spinner.draw(ctx);
            if (building.paperMaster) building.paperMaster.draw(ctx);
            if (building.bookBinder) building.bookBinder.draw(ctx);
            if (building.armorer) building.armorer.draw(ctx);
            if (building.bronzeSmith) building.bronzeSmith.draw(ctx);
            if (building.bronzeWeaponsmith) building.bronzeWeaponsmith.draw(ctx);
            if (building.potter) building.potter.draw(ctx);
        });
        visibleBuildingsSorted.forEach(building => {
            if (building.type === 'builder_hut' && building.builder) building.builder.draw(ctx);
            if (building.type === 'builder_hut' && building.hauler) building.hauler.draw(ctx);
        });
        warehouses.forEach(warehouse => {
            warehouse.workers.forEach(worker => {
                if (typeof isInVisibleChunks === 'function' &&
                    !isInVisibleChunks(worker.position.x, worker.position.y, cameraX, cameraY, viewW, viewH)) return;
                worker.draw(ctx);
            });
        });

        resetViewTransform(ctx);

        if (typeof drawMinimap === 'function') drawMinimap(ctx);

        // overlay: preview placing buildings
        drawBuildPreviewOverlay(ctx);
        drawItemUseTargetsOverlay(ctx);

        updateUI();
        if (typeof window === 'undefined' || window.showTaskQueueInfo !== false) updateQueueInfo();
        if (typeof window === 'undefined' || window.showTaskQueueInfo !== false) updateConstructionInfo();
        if (typeof window === 'undefined' || window.showWarehouseInfo !== false) updateWarehouseInfo();

        refreshInfoPopupsLive();

        requestAnimationFrame(gameLoop);
    }

    function updateUI() {
        let totalWood = 0;
        let totalPlanks = 0;
        let totalTables = 0;
        let totalChairs = 0;
        let totalStools = 0;
        let totalLumberjacks = 0;
        let totalSandDiggers = 0;
        let totalClayMiners = 0;
        let totalStonemasons = 0;
        let totalSand = 0;
        let totalClay = 0;
        let totalStone = 0;
        let totalFish = 0;
        let totalFishers = 0;
        let totalMeat = 0;
        let totalHides = 0;
        let totalHunters = 0;
        let totalWheat = 0;
        let totalFarmers = 0;
        let totalWater = 0;
        let totalWorkers = 0;
        let totalCarpenters = 0;
        let totalCarpenterShops = 0;
        let totalPotteryShops = 0;
        let totalRoofTiles = 0;
        let totalClayWares = 0;

        buildings.forEach(building => {
            totalWood += building.getResourceAmount('wood') || 0;
            totalPlanks += building.getResourceAmount('planks') || 0;
            totalSand += building.getResourceAmount('sand') || 0;
            totalClay += building.getResourceAmount('clay') || 0;
            totalStone += building.getResourceAmount('stone') || 0;
            totalFish += building.getResourceAmount('fish') || 0;
            totalMeat += building.getResourceAmount('meat') || 0;
            totalHides += building.getResourceAmount('hides') || 0;
            totalWheat += building.getResourceAmount('wheat') || 0;
            totalTables += building.getResourceAmount('tables') || 0;
            totalChairs += building.getResourceAmount('chairs') || 0;
            totalStools += building.getResourceAmount('stools') || 0;
            totalRoofTiles += building.getResourceAmount('roof_tiles') || 0;
            totalClayWares += building.getResourceAmount('clay_wares') || 0;
            if (
                building.type === 'lumberjack_hut' ||
                building.type === 'oak_lumberjack_hut' ||
                building.type === 'drovosek_hut' ||
                building.type === 'lumberjack_hut_oak'
            ) {
                totalLumberjacks++;
            }
            if (building.type === 'sand_digger_hut') totalSandDiggers++;
            if (building.type === 'clay_miner_hut') totalClayMiners++;
            if (building.type === 'stone_mason_hut') totalStonemasons++;
            if (building.type === 'fisher_hut') totalFishers++;
            if (building.type === 'hunter_hut') totalHunters++;
            if (building.type === 'farm') totalFarmers++;
            if (building.type === 'wheat_field' && typeof building.currentResource === 'number') {
                totalWheat += building.currentResource;
            }
            if (building.type === 'well' && typeof building.currentResource === 'number') {
                totalWater += building.currentResource;
            }
            if (building.type === 'tavern') {
                totalWater += building.getResourceAmount('water') || 0;
            }
            if (building.type === 'sawmill') totalCarpenters++;
            if (building.type === 'carpenter_shop' || building.type === 'carpenter_shop_v2') totalCarpenterShops++;
            if (building.type === 'pottery_shop') totalPotteryShops++;
        });

        warehouses.forEach(warehouse => {
            totalFish += warehouse.getResourceAmount('fish') || 0;
            totalMeat += warehouse.getResourceAmount('meat') || 0;
            totalHides += warehouse.getResourceAmount('hides') || 0;
            totalSand += warehouse.getResourceAmount('sand') || 0;
            totalClay += warehouse.getResourceAmount('clay') || 0;
            totalStone += warehouse.getResourceAmount('stone') || 0;
            totalWheat += warehouse.getResourceAmount('wheat') || 0;
            totalWater += warehouse.getResourceAmount('water') || 0;
            totalWorkers += warehouse.workers.length;
            totalRoofTiles += warehouse.getResourceAmount('roof_tiles') || 0;
            totalClayWares += warehouse.getResourceAmount('clay_wares') || 0;
        });

        document.getElementById('wood-count').textContent = totalWood;
        document.getElementById('planks-count').textContent = totalPlanks;
        document.getElementById('tables-count').textContent = totalTables;
        document.getElementById('chairs-count').textContent = totalChairs;
        document.getElementById('stools-count').textContent = totalStools;
        document.getElementById('lumberjacks-count').textContent = totalLumberjacks;
        const sandEl = document.getElementById('sand-count');
        if (sandEl) sandEl.textContent = totalSand;
        const sdEl = document.getElementById('sand-diggers-count');
        if (sdEl) sdEl.textContent = totalSandDiggers;
        const clayEl = document.getElementById('clay-count');
        if (clayEl) clayEl.textContent = totalClay;
        const cmEl = document.getElementById('clay-miners-count');
        if (cmEl) cmEl.textContent = totalClayMiners;
        const stoneEl = document.getElementById('stone-count');
        if (stoneEl) stoneEl.textContent = totalStone;
        const smEl = document.getElementById('stonemasons-count');
        if (smEl) smEl.textContent = totalStonemasons;
        const fishEl = document.getElementById('fish-count');
        if (fishEl) fishEl.textContent = totalFish;
        const fishersEl = document.getElementById('fishers-count');
        if (fishersEl) fishersEl.textContent = totalFishers;
        const meatEl = document.getElementById('meat-count');
        if (meatEl) meatEl.textContent = totalMeat;
        const hidesEl = document.getElementById('hides-count');
        if (hidesEl) hidesEl.textContent = totalHides;
        const huntersEl = document.getElementById('hunters-count');
        if (huntersEl) huntersEl.textContent = totalHunters;
        const wheatEl = document.getElementById('wheat-count');
        if (wheatEl) wheatEl.textContent = totalWheat;
        const farmersEl = document.getElementById('farmers-count');
        if (farmersEl) farmersEl.textContent = totalFarmers;
        const waterEl = document.getElementById('water-count');
        if (waterEl) waterEl.textContent = totalWater;
        document.getElementById('workers-count').textContent = totalWorkers;
        document.getElementById('carpenters-count').textContent = totalCarpenters;
        document.getElementById('carpenter-shops-count').textContent = totalCarpenterShops;
        const potShEl = document.getElementById('pottery-shops-count');
        if (potShEl) potShEl.textContent = totalPotteryShops;
        const rtEl = document.getElementById('roof-tiles-count');
        if (rtEl) rtEl.textContent = totalRoofTiles;
        const cwEl = document.getElementById('clay-wares-count');
        if (cwEl) cwEl.textContent = totalClayWares;
        document.getElementById('global-tasks-count').textContent = globalQueue.getTaskCount();

        const camEl = document.getElementById('camera-pos');
        if (camEl) {
            const cx = Math.round(typeof cameraX !== 'undefined' ? cameraX : 0);
            const cy = Math.round(typeof cameraY !== 'undefined' ? cameraY : 0);
            if (typeof isometricView !== 'undefined' && isometricView) {
                const u = cx - cy;
                const v = cx + cy;
                camEl.textContent = `world(${cx},${cy}) iso(u=${Math.round(u)},v=${Math.round(v)})`;
            } else {
                camEl.textContent = `world(${cx},${cy})`;
            }
        }
    }

    window.updateUI = updateUI;

    requestAnimationFrame(gameLoop);

    let dragStartX = 0, dragStartY = 0;

    canvas.addEventListener('mousedown', (event) => {
        if (event.button !== 0) return;
        if (window.terrainEditorMode) {
            window.terrainPaintActive = true;
            const rect = canvas.getBoundingClientRect();
            const screenX = event.clientX - rect.left;
            const screenY = event.clientY - rect.top;
            const { x, y } = screenToWorld(screenX, screenY);
            paintTerrainAtWorld(x, y);
            return;
        }
        isDragging = true;
        lastMouseX = event.clientX;
        lastMouseY = event.clientY;
        dragStartX = event.clientX;
        dragStartY = event.clientY;
    });

    canvas.addEventListener('mousemove', (event) => {
        // Положение курсора (даже если не перетаскиваем)
        const rect = canvas.getBoundingClientRect();
        const screenX = event.clientX - rect.left;
        const screenY = event.clientY - rect.top;
        try {
            const w = screenToWorld(screenX, screenY);
            const el = document.getElementById('cursor-pos');
            if (el) {
                el.textContent = `screen(${Math.round(screenX)},${Math.round(screenY)}) world(${Math.round(w.x)},${Math.round(w.y)})`;
            }

            // build mode preview
            if (window.__buildMode && window.__buildMode.active && window.__buildMode.selected) {
                const code = window.__buildMode.selected;
                const type = getPlacementTypeFromBuildCode(code);
                let snapped = snapBuildingPositionToGrid(w.x, w.y, type);
                let placementOk = isPlacementFree(type, snapped.x, snapped.y);
                let regionOk = canBuildAtWorld(snapped.x, snapped.y);
                let ok = placementOk && regionOk;
                if (code === 'sand_quarry') {
                    const dep = findSandDepositForQuarryGridSnap(snapped.x, snapped.y);
                    const footOk = dep && canPlaceSandQuarryForDeposit(dep);
                    regionOk = footOk ? canBuildAtWorld(snapped.x, snapped.y) : false;
                    ok = !!footOk && regionOk;
                }
                if (code === 'clay_quarry') {
                    const dep = findClayDepositForQuarryGridSnap(snapped.x, snapped.y);
                    const footOk = dep && canPlaceClayQuarryForDeposit(dep);
                    regionOk = footOk ? canBuildAtWorld(snapped.x, snapped.y) : false;
                    ok = !!footOk && regionOk;
                }
                if (code === 'stone_quarry') {
                    const dep = findStoneDepositForQuarryGridSnap(snapped.x, snapped.y);
                    const footOk = dep && canPlaceStoneQuarryForDeposit(dep);
                    regionOk = footOk ? canBuildAtWorld(snapped.x, snapped.y) : false;
                    ok = !!footOk && regionOk;
                }
                if (code === 'copper_mine') {
                    const dep = findCopperDepositForQuarryGridSnap(snapped.x, snapped.y);
                    const footOk = dep && canPlaceCopperMineForDeposit(dep);
                    regionOk = footOk ? canBuildAtWorld(snapped.x, snapped.y) : false;
                    ok = !!footOk && regionOk;
                }
                if (code === 'tin_mine') {
                    const dep = findTinDepositForQuarryGridSnap(snapped.x, snapped.y);
                    const footOk = dep && canPlaceTinMineForDeposit(dep);
                    regionOk = footOk ? canBuildAtWorld(snapped.x, snapped.y) : false;
                    ok = !!footOk && regionOk;
                }
                if (code === 'builder_hut' && typeof countBuilderHutsOnMap === 'function' && countBuilderHutsOnMap() >= getMaxBuilderHutsLimit()) {
                    ok = false;
                }
                const size = getBuildingPixelSize(type);
                const sc = (typeof cameraScale !== 'undefined') ? cameraScale : 1;
                const s = worldToScreenWithCamera(snapped.x, snapped.y);
                const tb = getTileBoundsForPlacement(type, snapped.x, snapped.y);
                const x0 = tb.minC * NAV_CELL;
                const y0 = tb.minR * NAV_CELL;
                const x1 = (tb.maxC + 1) * NAV_CELL;
                const y1 = (tb.maxR + 1) * NAV_CELL;
                const isoCorners = [
                    worldToScreenWithCamera(x0, y0),
                    worldToScreenWithCamera(x1, y0),
                    worldToScreenWithCamera(x1, y1),
                    worldToScreenWithCamera(x0, y1)
                ];
                window.__buildMode.preview = {
                    ok,
                    regionOk,
                    wx: snapped.x,
                    wy: snapped.y,
                    sx: s.x,
                    sy: s.y,
                    sw: (size.w) * sc,
                    sh: (size.h) * sc,
                    isoCorners
                };
                window.__buildMode.previewOk = ok;
            }
            if (window.terrainEditorMode && window.terrainPaintActive) {
                paintTerrainAtWorld(w.x, w.y);
            }
        } catch (_) {
            // ignore
        }

        if (!isDragging) return;
        const dx = event.clientX - lastMouseX;
        const dy = event.clientY - lastMouseY;
        lastMouseX = event.clientX;
        lastMouseY = event.clientY;
        // Масштаб увеличивает сдвиг картинки на экране; без деления на scale перетаскивание «убегает» быстрее при zoom in (см. screenToWorld / worldToScreenWithCamera).
        const scPan = typeof cameraScale !== 'undefined' && Number.isFinite(cameraScale) && cameraScale > 0 ? cameraScale : 1;
        const panK = 1 / scPan;
        const sdx = dx * panK;
        const sdy = dy * panK;
        const viewW = canvas.width, viewH = canvas.height;
        const WATER_MARGIN = 10 * ((typeof window !== 'undefined' && window.NAV_CELL) || 25); // макс. 10 тайлов за пределами суши
        const { minX, maxX, minY, maxY } = getMapContentBoundsPxWithMargin ? getMapContentBoundsPxWithMargin(WATER_MARGIN) : (() => {
            const b = getMapContentBoundsPx ? getMapContentBoundsPx() : { minX: 0, minY: 0, maxX: 1200, maxY: 800 };
            return { minX: b.minX - WATER_MARGIN, maxX: b.maxX + WATER_MARGIN, minY: b.minY - WATER_MARGIN, maxY: b.maxY + WATER_MARGIN };
        })();
        let newCamX, newCamY;
        if (typeof isometricView !== 'undefined' && isometricView) {
            const dcamX = -sdx - 2 * sdy;
            const dcamY = sdx - 2 * sdy;
            newCamX = cameraX + dcamX;
            newCamY = cameraY + dcamY;
            if (getIsometricCameraBounds) {
                const { minU_cam, maxU_cam, minV_cam, maxV_cam } = getIsometricCameraBounds(minX, maxX, minY, maxY, viewW, viewH);
                let u = newCamX - newCamY, v = newCamX + newCamY;
                u = Math.max(minU_cam, Math.min(maxU_cam, u));
                v = Math.max(minV_cam, Math.min(maxV_cam, v));
                cameraX = (u + v) / 2;
                cameraY = (v - u) / 2;
            } else {
                cameraX = newCamX;
                cameraY = newCamY;
            }
        } else {
            const minCamX = minX, maxCamX = Math.max(minX, maxX - viewW);
            const minCamY = minY, maxCamY = Math.max(minY, maxY - viewH);
            newCamX = cameraX - sdx;
            newCamY = cameraY - sdy;
            cameraX = Math.max(minCamX, Math.min(maxCamX, newCamX));
            cameraY = Math.max(minCamY, Math.min(maxCamY, newCamY));
        }
    });

    canvas.addEventListener('mouseup', (event) => {
        if (event.button !== 0) return;
        if (window.terrainEditorMode) {
            window.terrainPaintActive = false;
            return;
        }
        isDragging = false;
    });

    canvas.addEventListener('mouseleave', () => {
        isDragging = false;
        window.terrainPaintActive = false;
    });

    canvas.addEventListener('wheel', (event) => {
        event.preventDefault();
        if (event.deltaY < 0) zoomIn();
        else if (event.deltaY > 0) zoomOut();
    }, { passive: false });

    canvas.addEventListener('click', (event) => {
        if (isOfflineSimulationRunning) return;
        if (window.terrainEditorMode) return;
        const moved = Math.abs(event.clientX - dragStartX) + Math.abs(event.clientY - dragStartY);
        if (moved > 5) return; // было перетаскивание, не клик

        const rect = canvas.getBoundingClientRect();
        const screenX = event.clientX - rect.left;
        const screenY = event.clientY - rect.top;
        const { x, y } = screenToWorld(screenX, screenY);

        // Режим строительства: размещаем выбранное здание
        if (window.__buildMode && window.__buildMode.active) {
            const placed = tryPlaceSelectedBuildingAt(x, y);
            if (placed) return;
        } else {
            if (window.__itemUseMode && window.__itemUseMode.workshopId) {
                const mode = window.__itemUseMode;
                const ws = Array.isArray(buildings) ? buildings.find((b) => b && b.id === mode.workshopId) : null;
                if (!ws) {
                    cancelItemUseMode();
                    return;
                }
                const pickedTarget = pickBuildingAtWorld(x, y);
                const meta = getItemUseMeta(mode.itemCode);
                const validType = meta.validType;
                if (!pickedTarget || pickedTarget.type !== validType) {
                    renderItemUseBanner();
                    return;
                }
                mode.targetId = pickedTarget.id;
                renderItemUseBanner();
                openItemUseAmountModal(mode, pickedTarget);
                return;
            }
            const staffPick = pickStaffWorkerAtWorld(x, y);
            if (staffPick) {
                showWorkerInfoPopup(staffPick.building, {
                    role: staffPick.role,
                    index: staffPick.index,
                    labelRu: staffPick.labelRu,
                });
            } else {
                const picked = pickBuildingAtWorld(x, y);
                if (picked) {
                    showBuildingInfoPopup(picked);
                    hideWorkerInfoPopup();
                } else {
                    hideBuildingInfoPopup();
                    hideWorkerInfoPopup();
                }
            }
        }

        // Debug hotkeys for direct building placement are disabled.
    });
}

// ---------- РЕГИОНЫ ДЛЯ ПОСТРОЙКИ (2x3) ПО РОМБУ (iso u/v) ----------
const REGION_ROWS = 2;
const REGION_COLS = 3;
/** @type {Set<string>} ключи открытых регионов "row,col" */
let unlockedRegionKeys = new Set();
let regionTileCacheVersion = 0;
let regionTileCache = null;
const REGION_INFOS = Array.from({ length: REGION_ROWS * REGION_COLS }, (_, id) => {
    const row = Math.floor(id / REGION_COLS);
    const col = id % REGION_COLS;
    return { row, col, key: `${row},${col}` };
});

function bumpRegionTileCacheVersion() {
    regionTileCacheVersion += 1;
}

function buildRegionTileCache() {
    const w = Number(mapWidth) || 0;
    const h = Number(mapHeight) || 0;
    const tileCount = Math.max(0, w * h);
    const regionIdByTile = new Int8Array(tileCount);
    const edgeMaskByTile = new Uint8Array(tileCount);
    regionIdByTile.fill(-1);
    const centroids = REGION_INFOS.map(() => ({ x: 0, y: 0, n: 0 }));

    for (let row = 0; row < mapHeight; row++) {
        for (let col = 0; col < mapWidth; col++) {
            if (typeof isMapTileValid === 'function' && !isMapTileValid(col, row)) continue;
            const wx = (col + 0.5) * NAV_CELL;
            const wy = (row + 0.5) * NAV_CELL;
            const r = getRegionForWorld(wx, wy);
            const id = r.row * REGION_COLS + r.col;
            const idx = row * w + col;
            regionIdByTile[idx] = id;
            const s = centroids[id];
            s.x += wx;
            s.y += wy;
            s.n += 1;
        }
    }

    // edgeMask bits: 1=right, 2=left, 4=bottom, 8=top
    for (let row = 0; row < h; row++) {
        for (let col = 0; col < w; col++) {
            const idx = row * w + col;
            const id = regionIdByTile[idx];
            if (id < 0) continue;
            let mask = 0;
            const right = col + 1 < w ? regionIdByTile[idx + 1] : -1;
            const left = col - 1 >= 0 ? regionIdByTile[idx - 1] : -1;
            const bottom = row + 1 < h ? regionIdByTile[idx + w] : -1;
            const top = row - 1 >= 0 ? regionIdByTile[idx - w] : -1;
            if (right !== id) mask |= 1;
            if (left !== id) mask |= 2;
            if (bottom !== id) mask |= 4;
            if (top !== id) mask |= 8;
            edgeMaskByTile[idx] = mask;
        }
    }

    regionTileCache = { version: regionTileCacheVersion, w, h, regionIdByTile, edgeMaskByTile, centroids };
}

function getRegionTileCache() {
    if (!regionTileCache || regionTileCache.version !== regionTileCacheVersion) {
        buildRegionTileCache();
    }
    return regionTileCache;
}

function getIsoRegionMetrics() {
    if (typeof getMapContentBoundsIsometric === 'function') {
        const b = getMapContentBoundsIsometric();
        return {
            minU: Number.isFinite(b.minU) ? b.minU : 0,
            maxU: Number.isFinite(b.maxU) ? b.maxU : 0,
            minV: Number.isFinite(b.minV) ? b.minV : 0,
            maxV: Number.isFinite(b.maxV) ? b.maxV : 0,
        };
    }
    const worldW = (typeof mapWidth !== 'undefined' ? mapWidth : 501) * NAV_CELL;
    const worldH = (typeof mapHeight !== 'undefined' ? mapHeight : 501) * NAV_CELL;
    return { minU: -worldH, maxU: worldW, minV: 0, maxV: worldW + worldH };
}

function getRegionForWorld(wx, wy) {
    const m = getIsoRegionMetrics();
    const u = wx - wy;
    const v = wx + wy;
    const relU = (u - m.minU) / Math.max(1, (m.maxU - m.minU));
    const relV = (v - m.minV) / Math.max(1, (m.maxV - m.minV));
    const nu = Math.max(0, Math.min(0.999999, relU));
    const nv = Math.max(0, Math.min(0.999999, relV));
    const col = Math.floor(nu * REGION_COLS);
    const row = Math.floor(nv * REGION_ROWS);
    return { row, col, key: `${row},${col}` };
}

function getRegionForTile(col, row) {
    const cache = getRegionTileCache();
    if (col < 0 || row < 0 || col >= cache.w || row >= cache.h) return null;
    const id = cache.regionIdByTile[row * cache.w + col];
    return id >= 0 ? REGION_INFOS[id] : null;
}

function ensureUnlockedStartRegion() {
    if (unlockedRegionKeys.size > 0) return;
    const startX = (5900 + 7050 + 7070) / 3;
    const startY = (1370 + 1670 + 1440) / 3;
    unlockedRegionKeys.add(getRegionForWorld(startX, startY).key);
    // Регион стартовых месторождений (песок/глина/камень) — доступен для поиска геолога.
    unlockedRegionKeys.add('0,1');
}

function getUnlockedRegionKeys() {
    if (unlockedRegionKeys.size === 0) ensureUnlockedStartRegion();
    return unlockedRegionKeys;
}
window.getUnlockedRegionKeys = getUnlockedRegionKeys;

function isRegionKeyUnlocked(regionKey) {
    if (!regionKey) return false;
    if (unlockedRegionKeys.size === 0) ensureUnlockedStartRegion();
    return unlockedRegionKeys.has(regionKey);
}
window.isRegionKeyUnlocked = isRegionKeyUnlocked;

function unlockRegionKey(regionKey) {
    if (!regionKey) return;
    unlockedRegionKeys.add(regionKey);
}
window.unlockRegionKey = unlockRegionKey;

function canBuildAtWorld(wx, wy) {
    if (window.__allowSystemPlacement) return true;
    if (unlockedRegionKeys.size === 0) ensureUnlockedStartRegion();
    const col = Math.floor(wx / NAV_CELL);
    const row = Math.floor(wy / NAV_CELL);
    if (typeof isMapTileValid === 'function' && !isMapTileValid(col, row)) return false;
    const r = getRegionForTile(col, row);
    if (!r) return false;
    return unlockedRegionKeys.has(r.key);
}
window.canBuildAtWorld = canBuildAtWorld;

function drawRegionBoundaries(ctx, camX, camY, viewW, viewH) {
    if (unlockedRegionKeys.size === 0) ensureUnlockedStartRegion();
    const cache = getRegionTileCache();
    const unlockedIdList = REGION_INFOS.map((r, i) => (unlockedRegionKeys.has(r.key) ? i : -1)).filter((i) => i >= 0);
    const { minCx, minCy, maxCx, maxCy } = getVisibleChunkRange(camX, camY, viewW, viewH);
    const minCol = Math.max(0, minCx * 50);
    const maxCol = Math.min(mapWidth, (maxCx + 1) * 50);
    const minRow = Math.max(0, minCy * 50);
    const maxRow = Math.min(mapHeight, (maxCy + 1) * 50);

    // Показываем только границы доступного региона: без заливки и подписей.
    ctx.save();
    ctx.lineWidth = 2;
    ctx.strokeStyle = 'rgba(120,235,160,0.9)';
    for (let row = minRow; row < maxRow; row++) {
        for (let col = minCol; col < maxCol; col++) {
            const idx = row * cache.w + col;
            const id = cache.regionIdByTile[idx];
            if (id < 0 || unlockedIdList.indexOf(id) < 0) continue;
            const x = col * NAV_CELL;
            const y = row * NAV_CELL;
            const mask = cache.edgeMaskByTile[idx];
            if (mask & 1) { ctx.beginPath(); ctx.moveTo(x + NAV_CELL, y); ctx.lineTo(x + NAV_CELL, y + NAV_CELL); ctx.stroke(); }
            if (mask & 2) { ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x, y + NAV_CELL); ctx.stroke(); }
            if (mask & 4) { ctx.beginPath(); ctx.moveTo(x, y + NAV_CELL); ctx.lineTo(x + NAV_CELL, y + NAV_CELL); ctx.stroke(); }
            if (mask & 8) { ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + NAV_CELL, y); ctx.stroke(); }
        }
    }
    ctx.restore();
}

function paintTerrainAtWorld(wx, wy) {
    const col = Math.floor(wx / NAV_CELL);
    const row = Math.floor(wy / NAV_CELL);
    if (!Number.isFinite(col) || !Number.isFinite(row)) return;
    if (col < 0 || row < 0) return;
    if (typeof mapWidth !== 'undefined' && col >= mapWidth) return;
    if (typeof mapHeight !== 'undefined' && row >= mapHeight) return;

    const brush = window.terrainBrush || 'land';
    if (brush === 'land') {
        setMapTile(col, row, 1);
        setBiomeAt(col, row, null);
    } else if (brush === 'water') {
        setMapTile(col, row, 0);
        setBiomeAt(col, row, 'water');
    } else if (brush === 'sand') {
        setMapTile(col, row, 1);
        setBiomeAt(col, row, 'beach');
    } else if (brush === 'clay') {
        setMapTile(col, row, 1);
        setBiomeAt(col, row, 'clay');
    } else if (brush === 'stone') {
        setMapTile(col, row, 1);
        setBiomeAt(col, row, 'stone');
    } else if (brush === 'mountain') {
        setMapTile(col, row, 1);
        setBiomeAt(col, row, 'mountain');
    } else if (brush === 'forest') {
        setMapTile(col, row, 1);
        setBiomeAt(col, row, 'forest');
    }
    bumpRegionTileCacheVersion();
}

window.toggleTerrainEditor = function () {
    window.terrainEditorMode = !window.terrainEditorMode;
    if (window.terrainEditorMode) {
        beginMapEditSession();
    } else {
        window.terrainPaintActive = false;
    }
};

window.setTerrainBrush = function (brush) {
    window.terrainBrush = brush;
};

window.saveTerrainEdits = async function () {
    try {
        const payload = {
            mapEdits: getMapEditPayload(),
        };
        const res = await fetch('/map-editor-save.php', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload),
        });
        const json = await res.json();
        if (!res.ok || !json.ok) {
            alert('Ошибка сохранения карты');
            return;
        }
        alert('Карта сохранена: ' + (json.file || 'ok'));
    } catch (e) {
        alert('Ошибка сохранения карты: ' + (e.message || String(e)));
    }
};

window.loadTerrainEditsList = async function () {
    try {
        const res = await fetch('/map-editor-list.php');
        const text = await res.text();
        let json = null;
        try { json = JSON.parse(text); } catch (_) {}
        if (!res.ok || !json || !json.ok) {
            alert('Ошибка получения списка сохранений');
            return;
        }
        const files = Array.isArray(json.files) ? json.files : [];
        if (files.length === 0) {
            alert('Сохранения не найдены');
            return;
        }
        const names = files.map((f, i) => `${i + 1}. ${f.name}`).join('\n');
        const pick = prompt(`Выбери номер сохранения:\\n${names}`);
        if (!pick) return;
        const idx = Number(pick) - 1;
        if (!Number.isInteger(idx) || idx < 0 || idx >= files.length) {
            alert('Неверный номер');
            return;
        }
        await loadTerrainEditsFile(files[idx].name);
    } catch (e) {
        alert('Ошибка загрузки списка: ' + (e.message || String(e)));
    }
};

/**
 * Автозагрузка сохранения редактора карты по индексу в списке (как в prompt: 1 → slotIndex 0).
 * @returns {Promise<boolean>}
 */
async function tryAutoLoadMapEditorSave(slotIndexZeroBased) {
    const idx = Number(slotIndexZeroBased);
    if (!Number.isInteger(idx) || idx < 0) {
        return false;
    }
    try {
        const res = await fetch('/map-editor-list.php');
        const text = await res.text();
        let json = null;
        try {
            json = JSON.parse(text);
        } catch (_) {}
        if (!res.ok || !json || !json.ok || !Array.isArray(json.files) || json.files.length <= idx) {
            return false;
        }
        const name = json.files[idx].name;
        if (!name || typeof name !== 'string') {
            return false;
        }
        await loadTerrainEditsFile(name, { silent: true });
        return true;
    } catch (e) {
        console.warn('tryAutoLoadMapEditorSave:', e);
        return false;
    }
}

/**
 * @param {string} filename
 * @param {{ silent?: boolean }} [options] — без alert при silent (автозагрузка при старте).
 */
async function loadTerrainEditsFile(filename, options) {
    const silent = options && options.silent === true;
    const res = await fetch('/map-editor-load.php?file=' + encodeURIComponent(filename));
    const text = await res.text();
    let json = null;
    try {
        json = JSON.parse(text);
    } catch (_) {}
    if (!res.ok || !json || !json.ok || !json.data || !json.data.mapEdits) {
        if (!silent) {
            alert('Ошибка чтения сохранения');
        }
        return;
    }
    applyTerrainEdits(json.data.mapEdits);
    if (!silent) {
        alert('Сохранение загружено: ' + filename);
    }
}

function findSandDepositAtWorld(wx, wy) {
    const c = Math.floor(wx / NAV_CELL);
    const r = Math.floor(wy / NAV_CELL);
    if (!Array.isArray(sandDeposits)) return null;
    for (const d of sandDeposits) {
        if (!d) continue;
        const t = getBuildingTileBounds(d);
        if (c >= t.minC && c <= t.maxC && r >= t.minR && r <= t.maxR) return d;
    }
    return null;
}

/** Песчаное месторождение под левым верхним углом 2×2 для уже снапнутого центра стройплощадки карьера (не по курсору). */
function findSandDepositForQuarryGridSnap(centerWx, centerWy) {
    const tb = getTileBoundsForPlacement('sand_quarry', centerWx, centerWy);
    return findSandDepositAtWorld((tb.minC + 0.5) * NAV_CELL, (tb.minR + 0.5) * NAV_CELL);
}

function canPlaceSandQuarryForDeposit(deposit) {
    if (!deposit || deposit.type !== 'sand_deposit') return false;
    const t = getBuildingTileBounds(deposit);
    if (t.maxC !== t.minC || t.maxR !== t.minR) return false;
    const minC = t.minC;
    const minR = t.minR;
    for (let dr = 0; dr <= 1; dr++) {
        for (let dc = 0; dc <= 1; dc++) {
            const cc = minC + dc;
            const rr = minR + dr;
            const occupants = buildings.filter((b) => {
                const bt = getBuildingTileBounds(b);
                return cc >= bt.minC && cc <= bt.maxC && rr >= bt.minR && rr <= bt.maxR;
            });
            if (dc === 0 && dr === 0) {
                if (occupants.length !== 1 || occupants[0] !== deposit) return false;
            } else if (occupants.length > 0) {
                return false;
            }
        }
    }
    return isAreaValidForBuilding(minC, minC + 1, minR, minR + 1);
}

function getSandQuarryCenterForDeposit(deposit) {
    const t = getBuildingTileBounds(deposit);
    return new Vector2((t.minC + 1) * NAV_CELL, (t.minR + 1) * NAV_CELL);
}

/**
 * Стройплощадка карьера: снимает тайл песка, переносит запас на сайт, материалы 10 дерева + 10 досок.
 */
function placeSandQuarryConstructionSite(wx, wy) {
    const snapped = snapBuildingPositionToGrid(wx, wy, 'sand_quarry');
    const deposit = findSandDepositForQuarryGridSnap(snapped.x, snapped.y);
    if (!deposit || !canPlaceSandQuarryForDeposit(deposit)) return null;
    const center = getSandQuarryCenterForDeposit(deposit);
    if (typeof canBuildAtWorld === 'function' && !canBuildAtWorld(center.x, center.y)) return null;

    const current = deposit.currentResource;
    const maxR = deposit.maxResource;
    removeBuildingFromWorld(deposit);

    const created = new ConstructionSite(new Vector2(center.x, center.y), 'sand_quarry', 'sand_quarry');
    created.sandQuarryReserve = {
        currentResource: current,
        maxResource: maxR
    };

    const construction = createConstructionForBuildCode('sand_quarry');
    if (construction) {
        created.construction = construction;
        created.underConstruction = true;
        enqueueConstructionMaterialTasks(created, construction);
    }

    buildings.push(created);
    if (typeof updateNavGrid === 'function') updateNavGrid();
    return created;
}

function findClayDepositAtWorld(wx, wy) {
    const c = Math.floor(wx / NAV_CELL);
    const r = Math.floor(wy / NAV_CELL);
    if (!Array.isArray(clayDeposits)) return null;
    for (const d of clayDeposits) {
        if (!d) continue;
        const t = getBuildingTileBounds(d);
        if (c >= t.minC && c <= t.maxC && r >= t.minR && r <= t.maxR) return d;
    }
    return null;
}

/** Глиняное месторождение под левым верхним углом 2×2 для уже снапнутого центра стройплощадки карьера (не по курсору). */
function findClayDepositForQuarryGridSnap(centerWx, centerWy) {
    const tb = getTileBoundsForPlacement('clay_quarry', centerWx, centerWy);
    return findClayDepositAtWorld((tb.minC + 0.5) * NAV_CELL, (tb.minR + 0.5) * NAV_CELL);
}

function canPlaceClayQuarryForDeposit(deposit) {
    if (!deposit || deposit.type !== 'clay_deposit') return false;
    const t = getBuildingTileBounds(deposit);
    if (t.maxC !== t.minC || t.maxR !== t.minR) return false;
    const minC = t.minC;
    const minR = t.minR;
    for (let dr = 0; dr <= 1; dr++) {
        for (let dc = 0; dc <= 1; dc++) {
            const cc = minC + dc;
            const rr = minR + dr;
            const occupants = buildings.filter((b) => {
                const bt = getBuildingTileBounds(b);
                return cc >= bt.minC && cc <= bt.maxC && rr >= bt.minR && rr <= bt.maxR;
            });
            if (dc === 0 && dr === 0) {
                if (occupants.length !== 1 || occupants[0] !== deposit) return false;
            } else if (occupants.length > 0) {
                return false;
            }
        }
    }
    return isAreaValidForBuilding(minC, minC + 1, minR, minR + 1);
}

function getClayQuarryCenterForDeposit(deposit) {
    const t = getBuildingTileBounds(deposit);
    return new Vector2((t.minC + 1) * NAV_CELL, (t.minR + 1) * NAV_CELL);
}

function placeClayQuarryConstructionSite(wx, wy) {
    const snapped = snapBuildingPositionToGrid(wx, wy, 'clay_quarry');
    const deposit = findClayDepositForQuarryGridSnap(snapped.x, snapped.y);
    if (!deposit || !canPlaceClayQuarryForDeposit(deposit)) return null;
    const center = getClayQuarryCenterForDeposit(deposit);
    if (typeof canBuildAtWorld === 'function' && !canBuildAtWorld(center.x, center.y)) return null;

    const current = deposit.currentResource;
    const maxR = deposit.maxResource;
    removeBuildingFromWorld(deposit);

    const created = new ConstructionSite(new Vector2(center.x, center.y), 'clay_quarry', 'clay_quarry');
    created.clayQuarryReserve = {
        currentResource: current,
        maxResource: maxR
    };

    const construction = createConstructionForBuildCode('clay_quarry');
    if (construction) {
        created.construction = construction;
        created.underConstruction = true;
        enqueueConstructionMaterialTasks(created, construction);
    }

    buildings.push(created);
    if (typeof updateNavGrid === 'function') updateNavGrid();
    return created;
}

function findStoneDepositAtWorld(wx, wy) {
    const c = Math.floor(wx / NAV_CELL);
    const r = Math.floor(wy / NAV_CELL);
    if (!Array.isArray(stoneDeposits)) return null;
    for (const d of stoneDeposits) {
        if (!d) continue;
        const t = getBuildingTileBounds(d);
        if (c >= t.minC && c <= t.maxC && r >= t.minR && r <= t.maxR) return d;
    }
    return null;
}

function findStoneDepositForQuarryGridSnap(centerWx, centerWy) {
    const tb = getTileBoundsForPlacement('stone_quarry', centerWx, centerWy);
    return findStoneDepositAtWorld((tb.minC + 0.5) * NAV_CELL, (tb.minR + 0.5) * NAV_CELL);
}

function canPlaceStoneQuarryForDeposit(deposit) {
    if (!deposit || deposit.type !== 'stone_deposit') return false;
    const t = getBuildingTileBounds(deposit);
    if (t.maxC !== t.minC || t.maxR !== t.minR) return false;
    const minC = t.minC;
    const minR = t.minR;
    for (let dr = 0; dr <= 1; dr++) {
        for (let dc = 0; dc <= 1; dc++) {
            const cc = minC + dc;
            const rr = minR + dr;
            const occupants = buildings.filter((b) => {
                const bt = getBuildingTileBounds(b);
                return cc >= bt.minC && cc <= bt.maxC && rr >= bt.minR && rr <= bt.maxR;
            });
            if (dc === 0 && dr === 0) {
                if (occupants.length !== 1 || occupants[0] !== deposit) return false;
            } else if (occupants.length > 0) {
                return false;
            }
        }
    }
    return isAreaValidForBuilding(minC, minC + 1, minR, minR + 1);
}

function getStoneQuarryCenterForDeposit(deposit) {
    const t = getBuildingTileBounds(deposit);
    return new Vector2((t.minC + 1) * NAV_CELL, (t.minR + 1) * NAV_CELL);
}

function placeStoneQuarryConstructionSite(wx, wy) {
    const snapped = snapBuildingPositionToGrid(wx, wy, 'stone_quarry');
    const deposit = findStoneDepositForQuarryGridSnap(snapped.x, snapped.y);
    if (!deposit || !canPlaceStoneQuarryForDeposit(deposit)) return null;
    const center = getStoneQuarryCenterForDeposit(deposit);
    if (typeof canBuildAtWorld === 'function' && !canBuildAtWorld(center.x, center.y)) return null;

    const current = deposit.currentResource;
    const maxR = deposit.maxResource;
    removeBuildingFromWorld(deposit);

    const created = new ConstructionSite(new Vector2(center.x, center.y), 'stone_quarry', 'stone_quarry');
    created.stoneQuarryReserve = {
        currentResource: current,
        maxResource: maxR
    };

    const construction = createConstructionForBuildCode('stone_quarry');
    if (construction) {
        created.construction = construction;
        created.underConstruction = true;
        enqueueConstructionMaterialTasks(created, construction);
    }

    buildings.push(created);
    if (typeof updateNavGrid === 'function') updateNavGrid();
    return created;
}

function findCopperDepositAtWorld(wx, wy) {
    const c = Math.floor(wx / NAV_CELL);
    const r = Math.floor(wy / NAV_CELL);
    if (!Array.isArray(copperDeposits)) return null;
    for (const d of copperDeposits) {
        if (!d) continue;
        const t = getBuildingTileBounds(d);
        if (c >= t.minC && c <= t.maxC && r >= t.minR && r <= t.maxR) return d;
    }
    return null;
}

function findCopperDepositForQuarryGridSnap(centerWx, centerWy) {
    const tb = getTileBoundsForPlacement('copper_mine', centerWx, centerWy);
    return findCopperDepositAtWorld((tb.minC + 0.5) * NAV_CELL, (tb.minR + 0.5) * NAV_CELL);
}

function canPlaceMineOverDeposit(deposit, depositType, mineType) {
    if (!deposit || deposit.type !== depositType) return false;
    const { w, h } = getBuildingTiles(mineType);
    const t = getBuildingTileBounds(deposit);
    if (t.maxC !== t.minC || t.maxR !== t.minR) return false;
    const minC = t.minC;
    const minR = t.minR;
    const maxC = minC + w - 1;
    const maxR = minR + h - 1;
    for (let dr = 0; dr < h; dr++) {
        for (let dc = 0; dc < w; dc++) {
            const cc = minC + dc;
            const rr = minR + dr;
            const occupants = buildings.filter((b) => {
                const bt = getBuildingTileBounds(b);
                return cc >= bt.minC && cc <= bt.maxC && rr >= bt.minR && rr <= bt.maxR;
            });
            if (dc === 0 && dr === 0) {
                if (occupants.length !== 1 || occupants[0] !== deposit) return false;
            } else if (occupants.length > 0) {
                return false;
            }
        }
    }
    return isAreaValidForBuilding(minC, maxC, minR, maxR);
}

function getMineCenterForDeposit(deposit, mineType) {
    const { w, h } = getBuildingTiles(mineType);
    const t = getBuildingTileBounds(deposit);
    return new Vector2(
        (t.minC + Math.floor(w / 2)) * NAV_CELL,
        (t.minR + Math.floor(h / 2)) * NAV_CELL
    );
}

function canPlaceCopperMineForDeposit(deposit) {
    return canPlaceMineOverDeposit(deposit, 'copper_deposit', 'copper_mine');
}

function getCopperMineCenterForDeposit(deposit) {
    return getMineCenterForDeposit(deposit, 'copper_mine');
}

function placeCopperMineConstructionSite(wx, wy) {
    const snapped = snapBuildingPositionToGrid(wx, wy, 'copper_mine');
    const deposit = findCopperDepositForQuarryGridSnap(snapped.x, snapped.y);
    if (!deposit || !canPlaceCopperMineForDeposit(deposit)) return null;
    const center = getCopperMineCenterForDeposit(deposit);
    if (typeof canBuildAtWorld === 'function' && !canBuildAtWorld(center.x, center.y)) return null;

    const capCfg = CONFIG.COPPER_DEPOSIT.CAPACITY;
    const copperMineReserve = {
        currentResource: Number.isFinite(deposit.currentResource) ? deposit.currentResource : capCfg,
        maxResource: Number.isFinite(deposit.maxResource) ? deposit.maxResource : capCfg,
    };

    removeBuildingFromWorld(deposit);

    const created = new ConstructionSite(new Vector2(center.x, center.y), 'copper_mine', 'copper_mine');
    created.copperMineReserve = copperMineReserve;

    const construction = createConstructionForBuildCode('copper_mine');
    if (construction) {
        created.construction = construction;
        created.underConstruction = true;
        enqueueConstructionMaterialTasks(created, construction);
    }

    buildings.push(created);
    if (typeof updateNavGrid === 'function') updateNavGrid();
    return created;
}

function findTinDepositAtWorld(wx, wy) {
    const c = Math.floor(wx / NAV_CELL);
    const r = Math.floor(wy / NAV_CELL);
    if (!Array.isArray(tinDeposits)) return null;
    for (const d of tinDeposits) {
        if (!d) continue;
        const t = getBuildingTileBounds(d);
        if (c >= t.minC && c <= t.maxC && r >= t.minR && r <= t.maxR) return d;
    }
    return null;
}

function findTinDepositForQuarryGridSnap(centerWx, centerWy) {
    const tb = getTileBoundsForPlacement('tin_mine', centerWx, centerWy);
    return findTinDepositAtWorld((tb.minC + 0.5) * NAV_CELL, (tb.minR + 0.5) * NAV_CELL);
}

function canPlaceTinMineForDeposit(deposit) {
    return canPlaceMineOverDeposit(deposit, 'tin_deposit', 'tin_mine');
}

function getTinMineCenterForDeposit(deposit) {
    return getMineCenterForDeposit(deposit, 'tin_mine');
}

function placeTinMineConstructionSite(wx, wy) {
    const snapped = snapBuildingPositionToGrid(wx, wy, 'tin_mine');
    const deposit = findTinDepositForQuarryGridSnap(snapped.x, snapped.y);
    if (!deposit || !canPlaceTinMineForDeposit(deposit)) return null;
    const center = getTinMineCenterForDeposit(deposit);
    if (typeof canBuildAtWorld === 'function' && !canBuildAtWorld(center.x, center.y)) return null;

    const capCfg = CONFIG.TIN_DEPOSIT.CAPACITY;
    const tinMineReserve = {
        currentResource: Number.isFinite(deposit.currentResource) ? deposit.currentResource : capCfg,
        maxResource: Number.isFinite(deposit.maxResource) ? deposit.maxResource : capCfg,
    };

    removeBuildingFromWorld(deposit);

    const created = new ConstructionSite(new Vector2(center.x, center.y), 'tin_mine', 'tin_mine');
    created.tinMineReserve = tinMineReserve;

    const construction = createConstructionForBuildCode('tin_mine');
    if (construction) {
        created.construction = construction;
        created.underConstruction = true;
        enqueueConstructionMaterialTasks(created, construction);
    }

    buildings.push(created);
    if (typeof updateNavGrid === 'function') updateNavGrid();
    return created;
}

function applyTerrainEdits(edits) {
    const tileChanges = Array.isArray(edits.tileChanges) ? edits.tileChanges : [];
    const biomeChanges = Array.isArray(edits.biomeChanges) ? edits.biomeChanges : [];
    beginMapEditSession();
    for (const t of tileChanges) {
        const c = Number(t.col);
        const r = Number(t.row);
        if (!Number.isInteger(c) || !Number.isInteger(r)) continue;
        setMapTile(c, r, Number(t.value) === 1 ? 1 : 0);
    }
    for (const b of biomeChanges) {
        const c = Number(b.col);
        const r = Number(b.row);
        if (!Number.isInteger(c) || !Number.isInteger(r)) continue;
        setBiomeAt(c, r, b.biome || null);
    }
    bumpRegionTileCacheVersion();
}

// ---------- СТРОИТЕЛЬСТВО (build mode) ----------
if (typeof window !== 'undefined') {
    window.__buildMode = { active: false, selected: null, preview: null, previewOk: false };
    window.__itemUseMode = null;
}

function getItemUseMeta(itemCode) {
    if (itemCode === 'fish_feed') {
        return {
            title: 'Прикорм для рыб',
            validType: 'fish_school',
            validTypeLabel: 'Косяк рыбы',
            effectLabel: '+10 рыбы за 1 предмет',
        };
    }
    return {
        title: 'Приманка для зверей',
        validType: 'wild_animals',
        validTypeLabel: 'Дикие животные',
        effectLabel: '+10 зверей за 1 предмет',
    };
}

function setItemUseCursorMode(enabled) {
    const canvas = document.getElementById('gameCanvas');
    if (!canvas) return;
    canvas.style.cursor = enabled ? 'copy' : '';
}

function renderItemUseBanner() {
    const banner = document.getElementById('item-use-banner');
    const title = document.getElementById('item-use-banner-title');
    const text = document.getElementById('item-use-banner-text');
    const mode = window.__itemUseMode;
    if (!banner || !title || !text || !mode || !mode.workshopId) {
        if (banner) {
            banner.classList.remove('is-visible');
            banner.setAttribute('aria-hidden', 'true');
        }
        setItemUseCursorMode(false);
        return;
    }
    const meta = getItemUseMeta(mode.itemCode);
    title.textContent = `Режим применения: ${meta.title}`;
    const ws = Array.isArray(buildings) ? buildings.find((b) => b && b.id === mode.workshopId) : null;
    const have = ws && typeof ws.getResourceAmount === 'function' ? Math.max(0, ws.getResourceAmount(mode.itemCode) || 0) : 0;
    if (!mode.targetId) {
        text.textContent = `Выберите на карте объект «${meta.validTypeLabel}». Доступно: ${have}. Нажмите Esc для отмены.`;
    } else {
        text.textContent = `Источник выбран. Укажите количество в окне подтверждения. Нажмите Esc для отмены.`;
    }
    banner.classList.add('is-visible');
    banner.setAttribute('aria-hidden', 'false');
    setItemUseCursorMode(true);
}

function closeItemUseAmountModal() {
    const ov = document.getElementById('item-use-modal-overlay');
    if (!ov) return;
    ov.classList.remove('is-visible');
    ov.setAttribute('aria-hidden', 'true');
}

function cancelItemUseMode() {
    window.__itemUseMode = null;
    closeItemUseAmountModal();
    renderItemUseBanner();
}
window.cancelItemUseMode = cancelItemUseMode;

const UNIVERSAL_WORKSHOP_ORDER_UI_MAX = 50;

function closeUniversalWorkshopOrderModal() {
    window.__workshopOrderContext = null;
    const ov = document.getElementById('workshop-order-modal-overlay');
    if (ov) {
        ov.classList.remove('is-visible');
        ov.setAttribute('aria-hidden', 'true');
    }
}
window.closeUniversalWorkshopOrderModal = closeUniversalWorkshopOrderModal;

function universalWorkshopMaxOrderableNow(ws, itemCode) {
    if (!ws || !itemCode || typeof ws.getRecipe !== 'function') return 0;
    if (!ws.getRecipe(itemCode)) return 0;
    const cap = typeof ws.getStorageCapacity === 'function' ? Math.max(0, ws.getStorageCapacity(itemCode) || 0) : 0;
    const cur = typeof ws.getResourceAmount === 'function' ? Math.max(0, Math.floor(ws.getResourceAmount(itemCode) || 0)) : 0;
    const queued = typeof ws.getQueuedCount === 'function' ? Math.max(0, Math.floor(ws.getQueuedCount(itemCode) || 0)) : 0;
    return Math.max(0, cap - cur - queued);
}

function openUniversalWorkshopOrderModal(ws, itemCode) {
    const ov = document.getElementById('workshop-order-modal-overlay');
    const desc = document.getElementById('workshop-order-modal-desc');
    const titleEl = document.getElementById('workshop-order-modal-title');
    const input = document.getElementById('workshop-order-modal-amount');
    const valueEl = document.getElementById('workshop-order-modal-amount-value');
    const maxEl = document.getElementById('workshop-order-modal-amount-max');
    const okBtn = document.getElementById('workshop-order-modal-ok');
    if (!ov || !desc || !input || !valueEl || !maxEl || !ws || !itemCode) return;
    const meta = getItemUseMeta(itemCode);
    if (titleEl) titleEl.textContent = `Заказ: ${meta.title}`;
    const maxOrderable = universalWorkshopMaxOrderableNow(ws, itemCode);
    const maxSlider = Math.min(UNIVERSAL_WORKSHOP_ORDER_UI_MAX, maxOrderable);
    window.__workshopOrderContext = { workshopId: ws.id, itemCode };
    const cur = Math.max(0, Math.floor(ws.getResourceAmount(itemCode) || 0));
    const queued = typeof ws.getQueuedCount === 'function' ? Math.max(0, Math.floor(ws.getQueuedCount(itemCode) || 0)) : 0;
    desc.textContent =
        maxSlider <= 0
            ? 'Сейчас нельзя добавить заказ: склад мастерской и очередь заняты до лимита (10 шт.).'
            : `На складе мастерской: ${cur} шт. В очереди: ${queued}. За один раз можно добавить в очередь не более ${maxSlider} шт.`;
    input.min = '0';
    input.max = String(Math.max(0, maxSlider));
    input.value = maxSlider > 0 ? '1' : '0';
    valueEl.textContent = input.value;
    maxEl.textContent = String(Math.max(0, maxSlider));
    input.disabled = maxSlider <= 0;
    if (okBtn) okBtn.disabled = maxSlider <= 0;
    ov.classList.add('is-visible');
    ov.setAttribute('aria-hidden', 'false');
    input.focus();
}

function initUniversalWorkshopOrderModalUi() {
    if (window.__workshopOrderModalUiInit) return;
    window.__workshopOrderModalUiInit = true;
    const ov = document.getElementById('workshop-order-modal-overlay');
    const cancelBtn = document.getElementById('workshop-order-modal-cancel');
    const okBtn = document.getElementById('workshop-order-modal-ok');
    const input = document.getElementById('workshop-order-modal-amount');
    const valueEl = document.getElementById('workshop-order-modal-amount-value');
    if (!ov || !cancelBtn || !okBtn || !input || !valueEl) return;
    cancelBtn.addEventListener('click', () => closeUniversalWorkshopOrderModal());
    ov.addEventListener('click', (e) => {
        if (e.target === ov) closeUniversalWorkshopOrderModal();
    });
    okBtn.addEventListener('click', () => {
        const ctx = window.__workshopOrderContext;
        if (!ctx || !ctx.workshopId || !ctx.itemCode) return;
        const ws = Array.isArray(buildings) ? buildings.find((b) => b && b.id === ctx.workshopId) : null;
        if (!ws || typeof ws.enqueueOrder !== 'function') {
            closeUniversalWorkshopOrderModal();
            return;
        }
        const n = Math.max(0, Math.floor(Number(input.value) || 0));
        if (n <= 0) {
            closeUniversalWorkshopOrderModal();
            return;
        }
        if (!ws.enqueueOrder(ctx.itemCode, n)) {
            alert('Нельзя добавить в очередь: проверьте лимит хранения (макс. 10) для этого предмета.');
        }
        closeUniversalWorkshopOrderModal();
        showBuildingInfoPopup(ws);
    });
    input.addEventListener('input', () => {
        const v = Math.max(0, Math.floor(Number(input.value) || 0));
        valueEl.textContent = String(v);
        const mx = Math.max(0, Math.floor(Number(input.max) || 0));
        if (mx > 0) okBtn.disabled = v <= 0;
    });
    input.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') {
            e.preventDefault();
            if (!okBtn.disabled) okBtn.click();
        }
    });
}

function openItemUseAmountModal(mode, targetBuilding) {
    const ov = document.getElementById('item-use-modal-overlay');
    const target = document.getElementById('item-use-modal-target');
    const stock = document.getElementById('item-use-modal-stock');
    const input = document.getElementById('item-use-modal-amount');
    const valueEl = document.getElementById('item-use-modal-amount-value');
    const maxEl = document.getElementById('item-use-modal-amount-max');
    if (!ov || !target || !stock || !input || !valueEl || !maxEl || !mode || !targetBuilding) return;
    const ws = Array.isArray(buildings) ? buildings.find((b) => b && b.id === mode.workshopId) : null;
    if (!ws) {
        cancelItemUseMode();
        return;
    }
    const meta = getItemUseMeta(mode.itemCode);
    const maxR = Math.max(0, Number(targetBuilding.maxResource) || 0);
    const curR = Math.max(0, Number(targetBuilding.currentResource) || 0);
    const room = Math.max(0, maxR - curR);
    const haveItems = Math.max(0, Math.floor(ws.getResourceAmount(mode.itemCode) || 0));
    const maxByRoom = Math.floor(room / 10);
    const maxItems = Math.max(0, Math.min(haveItems, maxByRoom));
    target.textContent = `Источник: ${getBuildingTypeTitleRu(targetBuilding.type)} (${Math.round(curR)} / ${Math.round(maxR)})`;
    stock.textContent = `Доступно предметов: ${haveItems}. По цели можно применить максимум: ${maxItems}.`;
    input.min = '0';
    input.max = String(Math.max(0, haveItems));
    input.value = String(Math.max(0, Math.min(haveItems, Number(mode.amount || 1) || 1)));
    valueEl.textContent = input.value;
    maxEl.textContent = String(Math.max(0, haveItems));
    input.disabled = haveItems <= 0;
    const applyBtn = document.getElementById('item-use-modal-apply');
    if (applyBtn) applyBtn.disabled = haveItems <= 0;
    ov.classList.add('is-visible');
    ov.setAttribute('aria-hidden', 'false');
    input.focus();
    input.select();
}

function initUniversalItemUseUi() {
    const ov = document.getElementById('item-use-modal-overlay');
    const cancelBtn = document.getElementById('item-use-modal-cancel');
    const applyBtn = document.getElementById('item-use-modal-apply');
    const input = document.getElementById('item-use-modal-amount');
    const valueEl = document.getElementById('item-use-modal-amount-value');
    if (!ov || !cancelBtn || !applyBtn || !input || !valueEl) return;
    cancelBtn.addEventListener('click', () => cancelItemUseMode());
    ov.addEventListener('click', (e) => {
        if (e.target === ov) cancelItemUseMode();
    });
    applyBtn.addEventListener('click', () => {
        const mode = window.__itemUseMode;
        if (!mode || !mode.targetId) return;
        const ws = Array.isArray(buildings) ? buildings.find((b) => b && b.id === mode.workshopId) : null;
        const targetBuilding = Array.isArray(buildings) ? buildings.find((b) => b && b.id === mode.targetId) : null;
        if (!ws || !targetBuilding) {
            cancelItemUseMode();
            return;
        }
        const requested = Math.max(0, Math.floor(Number(input.value) || 0));
        const maxR = Math.max(0, Number(targetBuilding.maxResource) || 0);
        const curR = Math.max(0, Number(targetBuilding.currentResource) || 0);
        const room = Math.max(0, maxR - curR);
        const haveItems = Math.max(0, Math.floor(ws.getResourceAmount(mode.itemCode) || 0));
        const maxByRoom = Math.floor(room / 10);
        const useItems = Math.max(0, Math.min(requested, haveItems, maxByRoom));
        if (useItems <= 0) {
            cancelItemUseMode();
            return;
        }
        if (ws.takeResource(mode.itemCode, useItems) <= 0) {
            cancelItemUseMode();
            return;
        }
        targetBuilding.currentResource = Math.min(maxR, curR + useItems * 10);
        cancelItemUseMode();
        showBuildingInfoPopup(targetBuilding);
    });
    input.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') {
            e.preventDefault();
            applyBtn.click();
        }
    });
    input.addEventListener('input', () => {
        valueEl.textContent = String(Math.max(0, Math.floor(Number(input.value) || 0)));
    });
}

function drawItemUseTargetsOverlay(ctx) {
    const mode = window.__itemUseMode;
    if (!mode || !mode.workshopId) return;
    const meta = getItemUseMeta(mode.itemCode);
    const validType = meta.validType;
    const arr = Array.isArray(buildings) ? buildings : [];
    const targets = arr.filter((b) => b && b.type === validType);
    if (targets.length === 0) return;
    const pulse = 0.5 + 0.5 * Math.sin((typeof gameTime === 'number' ? gameTime : Date.now()) / 180);
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.strokeStyle = validType === 'fish_school' ? '#29b6f6' : '#ffb300';
    ctx.lineWidth = 2 + pulse * 1.6;
    targets.forEach((b) => {
        const p = typeof worldToScreenWithCamera === 'function'
            ? worldToScreenWithCamera(b.position.x, b.position.y)
            : { x: b.position.x, y: b.position.y };
        const s = typeof getBuildingPixelSize === 'function' ? getBuildingPixelSize(b) : { w: 24, h: 24 };
        const r = Math.max(10, Math.round(Math.max(s.w, s.h) * 0.45));
        if (p.x < -r || p.x > ctx.canvas.width + r || p.y < -r || p.y > ctx.canvas.height + r) return;
        ctx.beginPath();
        ctx.arc(p.x, p.y, r + pulse * 2, 0, Math.PI * 2);
        ctx.stroke();
    });
    ctx.restore();
}

function startBuildMode(code) {
    if (window.__workshopOrderContext && window.__workshopOrderContext.workshopId) {
        closeUniversalWorkshopOrderModal();
    }
    if (window.__itemUseMode && window.__itemUseMode.workshopId) {
        cancelItemUseMode();
    }
    window.__buildMode.active = true;
    window.__buildMode.selected = code;
}
window.startBuildMode = startBuildMode;

function cancelBuildMode() {
    window.__buildMode.active = false;
    window.__buildMode.selected = null;
    window.__buildMode.preview = null;
    window.__buildMode.previewOk = false;
}
window.cancelBuildMode = cancelBuildMode;

function getPlacementTypeFromBuildCode(code) {
    if (code === 'warehouse_small' || code === 'warehouse_large' || code === 'warehouse_furniture') return 'warehouse';
    if (code === 'warehouse_grocery') return 'warehouse_grocery';
    if (code === 'lumberjack_hut_oak' || code === 'drovosek_hut') return 'oak_lumberjack_hut';
    if (code === 'forester_hut') return 'forester_hut';
    if (code === 'forester_hut_oak') return 'forester_hut_oak';
    if (code === 'sand_digger_hut') return 'sand_digger_hut';
    if (code === 'clay_miner_hut') return 'clay_miner_hut';
    if (code === 'stone_mason_hut') return 'stone_mason_hut';
    if (code === 'fisher_hut') return 'fisher_hut';
    if (code === 'hunter_hut') return 'hunter_hut';
    if (code === 'tavern') return 'tavern';
    if (code === 'specialists_hall') return 'specialists_hall';
    return code;
}

function getTileBoundsForPlacement(type, wx, wy) {
    const { w, h } = getBuildingTiles(type);
    const centerC = Math.floor(wx / NAV_CELL);
    const centerR = Math.floor(wy / NAV_CELL);
    const minC = Math.max(0, centerC - Math.floor(w / 2));
    const minR = Math.max(0, centerR - Math.floor(h / 2));
    const maxC = Math.min((typeof NAV_COLS !== 'undefined' ? NAV_COLS : 48) - 1, minC + w - 1);
    const maxR = Math.min((typeof NAV_ROWS !== 'undefined' ? NAV_ROWS : 48) - 1, minR + h - 1);
    return { minC, maxC, minR, maxR };
}

function isPlacementFree(type, wx, wy) {
    const tNew = getTileBoundsForPlacement(type, wx, wy);
    if (typeof isAreaValidForBuilding === 'function' && !isAreaValidForBuilding(tNew.minC, tNew.maxC, tNew.minR, tNew.maxR)) {
        return false;
    }
    for (const b of buildings) {
        const tOther = getBuildingTileBounds(b);
        if (tilesOverlapOrTooClose(tNew, tOther, getBuildingPlacementClearanceTiles())) return false;
    }
    return true;
}

function createConstructionForBuildCode(code) {
    const cfg = CONFIG.BUILDING_CONSTRUCTION?.[code] || null;
    if (!cfg) return null;
    const required = JSON.parse(JSON.stringify(cfg.materials || {}));
    const delivered = {};
    for (const k of Object.keys(required)) delivered[k] = 0;
    return {
        status: 'pending_materials',
        required,
        delivered,
        buildTimeMs: cfg.buildTimeMs || 0,
        progressMs: 0,
        startedAt: null,
        finishedAt: null
    };
}

function enqueueConstructionMaterialTasks(building, construction) {
    const req = construction.required || {};
    const sitePr = getConstructionPriorityForBuilding(building);
    for (const [mat, amount] of Object.entries(req)) {
        const n = Math.max(0, Math.floor(Number(amount || 0)));
        if (n <= 0) continue;
        const t = new Task('deliver_build_material', null, building.id, building.position, 0, mat);
        t.buildMaterialUnitsRemaining = n;
        if (sitePr > 0) {
            t.siteConstructionPriority = sitePr;
        }
        globalQueue.addTask(t);
    }
}

/** Сколько единиц материала ещё не довезено на стройку/улучшение (по факту на площадке). */
function getConstructionSiteMaterialStillNeeded(target, propName, mat) {
    const con = target && target[propName];
    if (!con || con.status === 'done') {
        return 0;
    }
    const req = con.required || {};
    const del = con.delivered || {};
    const needTotal = Math.max(0, Math.floor(Number(req[mat] || 0)));
    const delivered = Math.max(0, Math.floor(Number(del[mat] || 0)));
    return Math.max(0, needTotal - delivered);
}

/** Потребность стройплощадки в материале по id цели (стройка или улучшение). */
function getBuildMaterialStillNeededOnSite(targetId, mat) {
    const target =
        typeof findSettlementTargetById === 'function' ? findSettlementTargetById(targetId) : null;
    if (!target || !mat) {
        return null;
    }
    if (target.upgradeConstruction && target.upgradeConstruction.status !== 'done') {
        return getConstructionSiteMaterialStillNeeded(target, 'upgradeConstruction', mat);
    }
    if (target.construction && target.construction.status !== 'done') {
        return getConstructionSiteMaterialStillNeeded(target, 'construction', mat);
    }
    return 0;
}
window.getBuildMaterialStillNeededOnSite = getBuildMaterialStillNeededOnSite;

function _getBuildMaterialConstructionProp(target) {
    if (!target) {
        return null;
    }
    if (target.upgradeConstruction && target.upgradeConstruction.status !== 'done') {
        return 'upgradeConstruction';
    }
    if (target.construction && target.construction.status !== 'done') {
        return 'construction';
    }
    return null;
}

/** Сколько единиц материала требуется по плану стройки/улучшения (не «осталось», а всего). */
function getBuildMaterialTotalRequired(targetId, mat) {
    const target =
        typeof findSettlementTargetById === 'function' ? findSettlementTargetById(targetId) : null;
    const prop = _getBuildMaterialConstructionProp(target);
    if (!prop || !mat) {
        return 0;
    }
    const req = target[prop].required || {};
    return Math.max(0, Math.floor(Number(req[mat] || 0)));
}

/** Возчики, которые уже ведут доставку на эту стройку (не idle без груза). */
function countBuilderHaulersOnBuildMaterialTrip(targetId, mat) {
    let n = 0;
    if (!Array.isArray(buildings)) {
        return 0;
    }
    for (const b of buildings) {
        if (!b || b.type !== 'builder_hut' || !b.hauler) {
            continue;
        }
        const h = b.hauler;
        const t = h.currentTask;
        if (!t || t.type !== 'deliver_build_material') {
            continue;
        }
        if (t.targetId !== targetId || t.productType !== mat) {
            continue;
        }
        if (h.state === 'idle' && !h.isCarrying) {
            continue;
        }
        n++;
    }
    return n;
}

/** Активные рейсы: счётчик задачи и реальные возчики на маршруте. */
function getBuildMaterialActiveTripCount(targetId, mat) {
    const task = findDeliverBuildMaterialTask(targetId, mat);
    const inf = task ? Math.max(0, Math.floor(Number(task.buildMaterialInFlight || 0))) : 0;
    const haulers = countBuilderHaulersOnBuildMaterialTrip(targetId, mat);
    return Math.max(inf, haulers);
}

/** Сколько рейсов можно запустить параллельно (не больше дефицита на площадке). */
function getBuildMaterialMaxParallelTrips(targetId, mat) {
    const siteNeed = getBuildMaterialStillNeededOnSite(targetId, mat);
    if (siteNeed === null) {
        return null;
    }
    return siteNeed;
}

/** Свободные слоты под новый рейс (0 — брать задачу нельзя). */
function getBuildMaterialOpenTripSlots(targetId, mat) {
    const maxP = getBuildMaterialMaxParallelTrips(targetId, mat);
    if (maxP === null) {
        return null;
    }
    const active = getBuildMaterialActiveTripCount(targetId, mat);
    return Math.max(0, maxP - active);
}
window.getBuildMaterialOpenTripSlots = getBuildMaterialOpenTripSlots;
window.getBuildMaterialActiveTripCount = getBuildMaterialActiveTripCount;
window.getBuildMaterialMaxParallelTrips = getBuildMaterialMaxParallelTrips;

function findDeliverBuildMaterialTask(targetId, mat) {
    if (!globalQueue || !globalQueue.tasks) return null;
    for (const t of globalQueue.tasks.values()) {
        if (!t || t.type !== 'deliver_build_material') continue;
        if (t.targetId !== targetId || t.productType !== mat) continue;
        if (t.status === 'pending' || t.status === 'assigned' || t.status === 'in_progress') {
            return t;
        }
    }
    return null;
}

/** Сколько строителей уже ведут работу на этой стройке/улучшении. */
function countBuildersWorkingOnSite(targetId, taskType) {
    let n = 0;
    if (!Array.isArray(buildings) || !targetId || !taskType) {
        return 0;
    }
    for (const b of buildings) {
        if (!b || b.type !== 'builder_hut' || !b.builder) {
            continue;
        }
        const br = b.builder;
        if (br.currentBuildingId !== targetId || br.activeSiteTaskType !== taskType) {
            continue;
        }
        if (br.state === 'idle') {
            continue;
        }
        n++;
    }
    return n;
}
window.countBuildersWorkingOnSite = countBuildersWorkingOnSite;

function findBuildStructureTask(targetId, taskType) {
    if (!globalQueue || !globalQueue.tasks || !targetId || !taskType) {
        return null;
    }
    for (const t of globalQueue.tasks.values()) {
        if (!t || t.type !== taskType || t.targetId !== targetId) {
            continue;
        }
        if (t.status === 'pending' || t.status === 'assigned' || t.status === 'in_progress') {
            return t;
        }
    }
    return null;
}
window.findBuildStructureTask = findBuildStructureTask;

/** После загрузки сейва: один строитель на задачу build_structure / upgrade_structure. */
function syncBuildStructureTaskAssignments() {
    if (!globalQueue || !globalQueue.tasks || !Array.isArray(buildings)) {
        return;
    }
    for (const b of buildings) {
        if (!b || b.type !== 'builder_hut' || !b.builder) {
            continue;
        }
        const br = b.builder;
        const siteId = br.currentBuildingId;
        if (!siteId || br.state === 'idle') {
            br.currentBuildingId = null;
            br.activeSiteTaskType = null;
            continue;
        }
        const target = typeof findSettlementTargetById === 'function' ? findSettlementTargetById(siteId) : null;
        let taskType = br.activeSiteTaskType;
        if (!taskType && target) {
            if (target.upgradeConstruction && target.upgradeConstruction.status !== 'done') {
                taskType = 'upgrade_structure';
            } else if (target.construction && target.construction.status !== 'done') {
                taskType = 'build_structure';
            }
        }
        if (!taskType) {
            br.currentBuildingId = null;
            br.activeSiteTaskType = null;
            continue;
        }
        br.activeSiteTaskType = taskType;
        const task = findBuildStructureTask(siteId, taskType);
        if (!task) {
            br.currentBuildingId = null;
            br.activeSiteTaskType = null;
            continue;
        }
        if (task.assignedBuilderHutId && task.assignedBuilderHutId !== b.id) {
            br.currentBuildingId = null;
            br.activeSiteTaskType = null;
            continue;
        }
        task.assignedBuilderHutId = b.id;
        task.status = 'in_progress';
    }
    for (const task of globalQueue.tasks.values()) {
        if (!task || (task.type !== 'build_structure' && task.type !== 'upgrade_structure')) {
            continue;
        }
        if (task.status !== 'in_progress') {
            continue;
        }
        if (countBuildersWorkingOnSite(task.targetId, task.type) <= 0) {
            task.releaseBuildStructureTask();
        }
    }
}
window.syncBuildStructureTaskAssignments = syncBuildStructureTaskAssignments;

function hasOutstandingWorkerSiteTask(targetId, taskType) {
    if (!globalQueue || !globalQueue.tasks) {
        return false;
    }
    for (const t of globalQueue.tasks.values()) {
        if (!t || t.type !== taskType) {
            continue;
        }
        if (t.targetId !== targetId) {
            continue;
        }
        if (t.status === 'pending' || t.status === 'assigned' || t.status === 'in_progress') {
            return true;
        }
    }
    return false;
}

function reconcileConstructionLike(target, propName, workerTaskType) {
    const con = target[propName];
    if (!con || con.status === 'done') {
        return;
    }
    const req = con.required || {};
    const del = con.delivered || {};
    for (const [mat] of Object.entries(req)) {
        const stillNeededOnSite = getConstructionSiteMaterialStillNeeded(target, propName, mat);
        const existing = findDeliverBuildMaterialTask(target.id, mat);
        let inFlight = existing
            ? Math.max(0, Math.floor(Number(existing.buildMaterialInFlight || 0)))
            : 0;
        const haulersOnTrip = countBuilderHaulersOnBuildMaterialTrip(target.id, mat);
        if (haulersOnTrip > inFlight) {
            inFlight = haulersOnTrip;
            if (existing) {
                existing.buildMaterialInFlight = inFlight;
            }
        }

        if (stillNeededOnSite <= 0) {
            if (existing && inFlight <= 0) {
                globalQueue.completeTask(existing.id);
            } else if (existing && existing.buildMaterialUnitsRemaining !== undefined) {
                existing.buildMaterialUnitsRemaining = inFlight;
            }
            continue;
        }

        const targetRem = Math.max(inFlight, stillNeededOnSite);
        const sitePr = getConstructionPriorityForBuilding(target);
        if (existing) {
            existing.buildMaterialUnitsRemaining = targetRem;
            if (sitePr > 0) {
                existing.siteConstructionPriority = sitePr;
            }
        } else {
            const t = new Task('deliver_build_material', null, target.id, target.position, 0, mat);
            t.buildMaterialUnitsRemaining = targetRem;
            if (sitePr > 0) {
                t.siteConstructionPriority = sitePr;
            }
            globalQueue.addTask(t);
        }
    }

    const allDelivered = Object.keys(req).every((k) => Number(del[k] || 0) >= Number(req[k] || 0));
    if (allDelivered) {
        if (con.status !== 'building' && con.status !== 'done') {
            con.status = 'ready_to_build';
        }
        if (!hasOutstandingWorkerSiteTask(target.id, workerTaskType)) {
            const bt = new Task(workerTaskType, null, target.id, target.position, 0, null);
            globalQueue.addTask(bt);
        }
    }
}

function reconcileConstructionMaterialTasks() {
    const sites = (Array.isArray(buildings) ? buildings : []).filter(
        (b) => b && b.underConstruction && b.construction && b.construction.status !== 'done'
    );
    for (const site of sites) {
        reconcileConstructionLike(site, 'construction', 'build_structure');
    }

    const upgradeTargets = [];
    if (Array.isArray(buildings)) {
        buildings.forEach((b) => {
            if (b && b.upgradeConstruction && b.upgradeConstruction.status !== 'done') {
                upgradeTargets.push(b);
            }
        });
    }
    if (Array.isArray(warehouses)) {
        warehouses.forEach((w) => {
            if (w && w.upgradeConstruction && w.upgradeConstruction.status !== 'done') {
                upgradeTargets.push(w);
            }
        });
    }
    for (const t of upgradeTargets) {
        reconcileConstructionLike(t, 'upgradeConstruction', 'upgrade_structure');
    }

    if (Array.isArray(buildings)) {
        for (const site of buildings) {
            if (!site || !site.id) continue;
            if (
                (site.underConstruction && site.construction && site.construction.status !== 'done') ||
                (site.upgradeConstruction && site.upgradeConstruction.status !== 'done')
            ) {
                applyConstructionPriorityToBuildMaterialTasks(site.id);
            }
        }
    }
}

window.createUpgradeConstructionState = function createUpgradeConstructionState(building, costMap, targetLevel) {
    const required = JSON.parse(JSON.stringify(costMap || {}));
    const delivered = {};
    for (const k of Object.keys(required)) {
        delivered[k] = 0;
    }
    const tl = Math.max(1, parseInt(targetLevel, 10) || 1);
    const bt = building && building.type ? building.type : '';
    const workMs =
        typeof window.getBuildingUpgradeWorkMs === 'function'
            ? window.getBuildingUpgradeWorkMs(bt, tl)
            : CONFIG.BUILDING_UPGRADE_WORK_MS || 12 * 60 * 1000;
    return {
        status: 'pending_materials',
        required,
        delivered,
        buildTimeMs: workMs,
        progressMs: 0,
        targetLevel: tl,
        startedAt: null,
        finishedAt: null,
    };
};

window.enqueueUpgradeConstructionTasks = function enqueueUpgradeConstructionTasks(building) {
    if (!building || !building.upgradeConstruction || !globalQueue) {
        return;
    }
    const con = building.upgradeConstruction;
    const req = con.required || {};
    for (const [mat, amount] of Object.entries(req)) {
        const n = Math.max(0, Math.floor(Number(amount || 0)));
        if (n <= 0) {
            continue;
        }
        const t = new Task('deliver_build_material', null, building.id, building.position, 0, mat);
        t.buildMaterialUnitsRemaining = n;
        globalQueue.addTask(t);
    }
};

function finalizeCompletedConstructionSites() {
    const doneSites = (Array.isArray(buildings) ? buildings : [])
        .filter((b) => b && b.underConstruction && b.construction && b.construction.status === 'done');
    for (const site of doneSites) {
        finalizeConstructionBuilding(site);
    }
}

function placeBuildingUnderConstruction(code, wx, wy) {
    const type = getPlacementTypeFromBuildCode(code);

    // Ограничения на уникальные здания
    if (code === 'townhall' && Array.isArray(buildings) && buildings.some(b => b && b.type === 'townhall' && !b.underConstruction)) {
        return null;
    }
    if (code === 'builder_hut' && typeof countBuilderHutsOnMap === 'function' && countBuilderHutsOnMap() >= getMaxBuilderHutsLimit()) {
        return null;
    }

    const snapped = snapBuildingPositionToGrid(wx, wy, type);
    if (!canBuildAtWorld(snapped.x, snapped.y)) {
        return null;
    }
    const ok = isPlacementFree(type, snapped.x, snapped.y);
    if (!ok) return null;

    // ВАЖНО: это стройка, а не готовое здание.
    const created = new ConstructionSite(new Vector2(snapped.x, snapped.y), type, code);

    // применяем состояние строительства
    const construction = createConstructionForBuildCode(code);
    if (construction) {
        created.construction = construction;
        created.underConstruction = true;
        enqueueConstructionMaterialTasks(created, construction);
    }

    buildings.push(created);
    updateNavGrid();
    return created;
}

function finalizeConstructionBuilding(site) {
    if (!site || !site.underConstruction || !site.construction || site.construction.status !== 'done') {
        return null;
    }
    const code = site.plannedBuildCode || site.type;

    // создаём готовое здание соответствующего класса (с рабочими/логикой)
    let built = null;
    if (code === 'warehouse_small') {
        built = new Warehouse(new Vector2(site.position.x, site.position.y), CONFIG.WAREHOUSE_TYPES.SMALL);
        warehouses.push(built);
    } else if (code === 'warehouse_large') {
        built = new Warehouse(new Vector2(site.position.x, site.position.y), CONFIG.WAREHOUSE_TYPES.LARGE);
        warehouses.push(built);
    } else if (code === 'warehouse_furniture') {
        built = new Warehouse(new Vector2(site.position.x, site.position.y), CONFIG.WAREHOUSE_TYPES.FURNITURE);
        warehouses.push(built);
    } else if (code === 'lumberjack_hut') {
        built = new LumberjackHut(new Vector2(site.position.x, site.position.y));
    } else if (code === 'oak_lumberjack_hut' || code === 'drovosek_hut' || code === 'lumberjack_hut_oak') {
        built = new OakLumberjackHut(new Vector2(site.position.x, site.position.y));
    } else if (code === 'forester_hut') {
        built = new ForesterHut(new Vector2(site.position.x, site.position.y), {
            type: 'forester_hut',
            targetForestType: 'forest',
            targetForestResourceType: 'wood',
            title: 'Дом лесника',
        });
    } else if (code === 'forester_hut_oak') {
        built = new ForesterHut(new Vector2(site.position.x, site.position.y), {
            type: 'forester_hut_oak',
            targetForestType: 'oak_forest',
            targetForestResourceType: 'wood_oak',
            title: 'Дом лесника (дуб)',
        });
    } else if (code === 'fisher_hut') {
        built = new FisherHut(new Vector2(site.position.x, site.position.y));
    } else if (code === 'hunter_hut') {
        built = new HunterHut(new Vector2(site.position.x, site.position.y));
    } else if (code === 'warehouse_grocery') {
        built = new Warehouse(new Vector2(site.position.x, site.position.y), CONFIG.WAREHOUSE_TYPES.GROCERY);
        warehouses.push(built);
    } else if (code === 'sawmill') {
        built = new Sawmill(new Vector2(site.position.x, site.position.y));
        sawmills.push(built);
    } else if (code === 'mill') {
        built = new Mill(new Vector2(site.position.x, site.position.y));
    } else if (code === 'bakery') {
        built = new Bakery(new Vector2(site.position.x, site.position.y));
    } else if (code === 'charcoal_burner_hut') {
        built = new CharcoalBurnerHut(new Vector2(site.position.x, site.position.y));
    } else if (code === 'copper_smeltery') {
        built = new CopperSmeltery(new Vector2(site.position.x, site.position.y));
    } else if (code === 'tin_smeltery') {
        built = new TinSmeltery(new Vector2(site.position.x, site.position.y));
    } else if (code === 'bronze_smeltery') {
        built = new BronzeSmeltery(new Vector2(site.position.x, site.position.y));
    } else if (code === 'boilermaker_hut') {
        built = new BoilermakerHut(new Vector2(site.position.x, site.position.y));
    } else if (code === 'pig_farm') {
        built = new PigFarm(new Vector2(site.position.x, site.position.y));
    } else if (code === 'butcher_shop') {
        built = new ButcherShop(new Vector2(site.position.x, site.position.y));
    } else if (code === 'sausage_factory') {
        built = new SausageFactory(new Vector2(site.position.x, site.position.y));
    } else if (code === 'tannery') {
        built = new Tannery(new Vector2(site.position.x, site.position.y));
    } else if (code === 'flax_workshop') {
        built = new FlaxWorkshop(new Vector2(site.position.x, site.position.y));
    } else if (code === 'spinning_workshop') {
        built = new SpinningWorkshop(new Vector2(site.position.x, site.position.y));
    } else if (code === 'paper_factory') {
        built = new PaperFactory(new Vector2(site.position.x, site.position.y));
    } else if (code === 'book_workshop') {
        built = new BookWorkshop(new Vector2(site.position.x, site.position.y));
    } else if (code === 'armor_workshop') {
        built = new ArmorWorkshop(new Vector2(site.position.x, site.position.y));
    } else if (code === 'bronze_forge') {
        built = new BronzeForge(new Vector2(site.position.x, site.position.y));
    } else if (code === 'bronze_weapons_workshop') {
        built = new BronzeWeaponsWorkshop(new Vector2(site.position.x, site.position.y));
    } else if (code === 'flax_field') {
        built = new WheatField(new Vector2(site.position.x, site.position.y), {
            type: 'flax_field',
            resourceType: 'flax',
        });
        flaxFields.push(built);
    } else if (code === 'carpenter_shop') {
        built = new CarpenterShop(new Vector2(site.position.x, site.position.y));
        carpenterShops.push(built);
    } else if (code === 'carpenter_shop_v2') {
        built = new CarpenterShopV2(new Vector2(site.position.x, site.position.y));
        carpenterShops.push(built);
    } else if (code === 'pottery_shop') {
        built = new PotteryShop(new Vector2(site.position.x, site.position.y));
        potteryShops.push(built);
    } else if (code === 'universal_workshop') {
        built = new UniversalWorkshop(new Vector2(site.position.x, site.position.y));
    } else if (code === 'tavern') {
        built = new Tavern(new Vector2(site.position.x, site.position.y));
    } else if (code === 'specialists_hall') {
        built = new SpecialistsHall(new Vector2(site.position.x, site.position.y));
    } else if (code === 'builder_hut') {
        built = new BuilderHut(new Vector2(site.position.x, site.position.y));
    } else if (code === 'townhall') {
        built = new TownHall(new Vector2(site.position.x, site.position.y));
    } else if (code === 'sand_quarry') {
        const res = site.sandQuarryReserve || {};
        const cur = Number.isFinite(res.currentResource) ? res.currentResource : CONFIG.SAND_QUARRY.CAPACITY;
        const maxRes = Number.isFinite(res.maxResource) ? res.maxResource : CONFIG.SAND_QUARRY.CAPACITY;
        built = new SandQuarry(new Vector2(site.position.x, site.position.y), {
            currentResource: cur,
            maxResource: maxRes
        });
    } else if (code === 'sand_digger_hut') {
        built = new SandDiggerHut(new Vector2(site.position.x, site.position.y));
    } else if (code === 'clay_quarry') {
        const res = site.clayQuarryReserve || {};
        const cur = Number.isFinite(res.currentResource) ? res.currentResource : CONFIG.CLAY_QUARRY.CAPACITY;
        const maxRes = Number.isFinite(res.maxResource) ? res.maxResource : CONFIG.CLAY_QUARRY.CAPACITY;
        built = new ClayQuarry(new Vector2(site.position.x, site.position.y), {
            currentResource: cur,
            maxResource: maxRes
        });
    } else if (code === 'clay_miner_hut') {
        built = new ClayMinerHut(new Vector2(site.position.x, site.position.y));
    } else if (code === 'stone_quarry') {
        const res = site.stoneQuarryReserve || {};
        const cur = Number.isFinite(res.currentResource) ? res.currentResource : CONFIG.STONE_QUARRY.CAPACITY;
        const maxRes = Number.isFinite(res.maxResource) ? res.maxResource : CONFIG.STONE_QUARRY.CAPACITY;
        built = new StoneQuarry(new Vector2(site.position.x, site.position.y), {
            currentResource: cur,
            maxResource: maxRes
        });
    } else if (code === 'stone_mason_hut') {
        built = new StonemasonHut(new Vector2(site.position.x, site.position.y));
    } else if (code === 'copper_mine') {
        const res = site.copperMineReserve || {};
        const cap = CONFIG.COPPER_DEPOSIT.CAPACITY;
        const cur = Number.isFinite(res.currentResource) ? res.currentResource : cap;
        const maxRes = Number.isFinite(res.maxResource) ? res.maxResource : cap;
        built = new CopperMine(new Vector2(site.position.x, site.position.y), {
            copperDepositRemaining: cur,
            copperDepositMax: maxRes,
        });
    } else if (code === 'tin_mine') {
        const res = site.tinMineReserve || {};
        const cap = CONFIG.TIN_DEPOSIT.CAPACITY;
        const cur = Number.isFinite(res.currentResource) ? res.currentResource : cap;
        const maxRes = Number.isFinite(res.maxResource) ? res.maxResource : cap;
        built = new TinMine(new Vector2(site.position.x, site.position.y), {
            tinDepositRemaining: cur,
            tinDepositMax: maxRes,
        });
    } else if (code === 'residential_house') {
        built = new ResidentialHouse(new Vector2(site.position.x, site.position.y));
    } else if (code === 'wheat_field') {
        built = new WheatField(new Vector2(site.position.x, site.position.y));
        wheatFields.push(built);
    } else if (code === 'farm') {
        built = new Farm(new Vector2(site.position.x, site.position.y));
    } else if (code === 'well') {
        built = new Well(new Vector2(site.position.x, site.position.y));
        wells.push(built);
    } else {
        // неизвестно что строили
        return null;
    }

    // сохраняем id, чтобы ссылки (если появятся) не ломались
    built.id = site.id;

    // стройка завершена
    built.underConstruction = false;
    delete built.construction;
    delete built.plannedBuildCode;
    delete site.sandQuarryReserve;
    delete site.clayQuarryReserve;
    delete site.stoneQuarryReserve;
    delete site.copperMineReserve;
    delete site.tinMineReserve;

    // заменяем объект в buildings[]
    const idx = buildings.findIndex(b => b && b.id === site.id);
    if (idx !== -1) buildings[idx] = built;
    else buildings.push(built);

    updateNavGrid();
    return built;
}
window.finalizeConstructionBuilding = finalizeConstructionBuilding;

function tryPlaceSelectedBuildingAt(wx, wy) {
    const code = window.__buildMode.selected;
    if (!code) return false;
    const type = getPlacementTypeFromBuildCode(code);
    const snapped = snapBuildingPositionToGrid(wx, wy, type);
    if (!canBuildAtWorld(snapped.x, snapped.y)) {
        alert('Этот регион пока закрыт для строительства.');
        return false;
    }
    // Лес размещаем сразу как рабочий ресурс (без этапа стройки).
    if (code === 'forest') {
        if (!isPlacementFree(type, snapped.x, snapped.y)) return false;
        addForest(snapped.x, snapped.y);
        cancelBuildMode();
        return true;
    }
    if (code === 'oak_forest') {
        if (!isPlacementFree(type, snapped.x, snapped.y)) return false;
        addOakForest(snapped.x, snapped.y);
        cancelBuildMode();
        return true;
    }
    if (code === 'fish_school') {
        if (!isPlacementFree(type, snapped.x, snapped.y)) return false;
        addFishSchool(snapped.x, snapped.y);
        cancelBuildMode();
        return true;
    }
    if (code === 'wild_animals') {
        if (!isPlacementFree(type, snapped.x, snapped.y)) return false;
        addWildAnimals(snapped.x, snapped.y);
        cancelBuildMode();
        return true;
    }
    if (code === 'sand_deposit') {
        if (!isPlacementFree(type, snapped.x, snapped.y)) return false;
        addSandDeposit(snapped.x, snapped.y);
        cancelBuildMode();
        return true;
    }
    if (code === 'sand_quarry') {
        if (!placeSandQuarryConstructionSite(wx, wy)) {
            alert('Карьер: левый верхний угол снапнутой стройплощадки 2×2 должен совпасть с тайлом песка; три остальные клетки — свободны.');
            return false;
        }
        cancelBuildMode();
        return true;
    }
    if (code === 'clay_deposit') {
        if (!isPlacementFree(type, snapped.x, snapped.y)) return false;
        addClayDeposit(snapped.x, snapped.y);
        cancelBuildMode();
        return true;
    }
    if (code === 'clay_quarry') {
        if (!placeClayQuarryConstructionSite(wx, wy)) {
            alert('Глиняный карьер: левый верхний угол снапнутой стройплощадки 2×2 должен совпасть с тайлом глины; три остальные клетки — свободны.');
            return false;
        }
        cancelBuildMode();
        return true;
    }
    if (code === 'stone_deposit') {
        if (!isPlacementFree(type, snapped.x, snapped.y)) return false;
        addStoneDeposit(snapped.x, snapped.y);
        cancelBuildMode();
        return true;
    }
    if (code === 'stone_quarry') {
        if (!placeStoneQuarryConstructionSite(wx, wy)) {
            alert('Каменоломня: левый верхний угол снапнутой стройплощадки 2×2 должен совпасть с тайлом камня; три остальные клетки — свободны.');
            return false;
        }
        cancelBuildMode();
        return true;
    }
    if (code === 'copper_deposit') {
        if (!isPlacementFree(type, snapped.x, snapped.y)) return false;
        addCopperDeposit(snapped.x, snapped.y);
        cancelBuildMode();
        return true;
    }
    if (code === 'copper_mine') {
        if (!placeCopperMineConstructionSite(wx, wy)) {
            alert('Медная шахта: левый верхний угол снапнутой стройплощадки 2×2 должен совпасть с тайлом меди; три остальные клетки — свободны.');
            return false;
        }
        cancelBuildMode();
        return true;
    }
    if (code === 'tin_deposit') {
        if (!isPlacementFree(type, snapped.x, snapped.y)) return false;
        addTinDeposit(snapped.x, snapped.y);
        cancelBuildMode();
        return true;
    }
    if (code === 'tin_mine') {
        if (!placeTinMineConstructionSite(wx, wy)) {
            alert('Оловянная шахта: якорь размещения как у медной — на тайле залежи олова, соседние клетки свободны.');
            return false;
        }
        cancelBuildMode();
        return true;
    }
    if (code === 'builder_hut' && typeof countBuilderHutsOnMap === 'function' && countBuilderHutsOnMap() >= getMaxBuilderHutsLimit()) {
        alert(`Достигнут лимит домов строителя (максимум ${getMaxBuilderHutsLimit()}).`);
        return false;
    }

    const created = placeBuildingUnderConstruction(code, wx, wy);
    if (!created) return false;
    cancelBuildMode();
    return true;
}

// preview overlay is drawn in gameLoop after map/buildings (2D overlay)
function drawBuildPreviewOverlay(ctx) {
    if (!window.__buildMode || !window.__buildMode.active || !window.__buildMode.selected) return;
    const last = window.__buildMode.preview;
    if (!last) return;
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    const stroke = last.ok ? 'rgba(60, 220, 60, 0.95)' : 'rgba(220, 60, 60, 0.95)';
    ctx.strokeStyle = stroke;
    ctx.lineWidth = 2;

    if (typeof isometricView !== 'undefined' && isometricView && last.isoCorners && last.isoCorners.length === 4) {
        ctx.fillStyle = last.ok ? 'rgba(60, 220, 60, 0.12)' : 'rgba(220, 60, 60, 0.12)';
        ctx.beginPath();
        ctx.moveTo(last.isoCorners[0].x, last.isoCorners[0].y);
        ctx.lineTo(last.isoCorners[1].x, last.isoCorners[1].y);
        ctx.lineTo(last.isoCorners[2].x, last.isoCorners[2].y);
        ctx.lineTo(last.isoCorners[3].x, last.isoCorners[3].y);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
    } else {
        ctx.strokeRect(last.sx - last.sw / 2, last.sy - last.sh / 2, last.sw, last.sh);
    }

    ctx.restore();
}

// Кнопки управления интерфейсом
window.toggleWarehousePanel = function () {
    window.showWarehouseInfo = !(window.showWarehouseInfo === true);
    const panel = document.getElementById('warehouse-info');
    if (panel) panel.style.display = window.showWarehouseInfo ? 'block' : 'none';
    const label = document.getElementById('toggle-warehouses-label');
    if (label) label.textContent = window.showWarehouseInfo ? 'скрыть' : 'показать';
};

window.toggleQueuePanel = function () {
    window.showTaskQueueInfo = !(window.showTaskQueueInfo === true);
    const panel = document.getElementById('queue-info');
    if (panel) panel.style.display = window.showTaskQueueInfo ? 'block' : 'none';
    const label = document.getElementById('toggle-queues-label');
    if (label) label.textContent = window.showTaskQueueInfo ? 'скрыть' : 'показать';
};

window.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && window.__workshopOrderContext && window.__workshopOrderContext.workshopId) {
        event.preventDefault();
        closeUniversalWorkshopOrderModal();
        return;
    }
    if (event.key === 'Escape' && window.__itemUseMode && window.__itemUseMode.workshopId) {
        event.preventDefault();
        cancelItemUseMode();
        return;
    }
    if (event.key === '+' || event.key === '=') { event.preventDefault(); zoomIn(); }
    else if (event.key === '-') { event.preventDefault(); zoomOut(); }
});

window.addEventListener('load', async () => {
    setupBuildingInfoPopup();
    setupWorkerInfoPopup();
    initUniversalItemUseUi();
    initUniversalWorkshopOrderModalUi();
    window.__economicGameReadyForSync = false;
    await loadMap();
    await tryAutoLoadMapEditorSave(0);
    await (typeof loadBuildingLevelCatalog === 'function' ? loadBuildingLevelCatalog() : Promise.resolve());
    if (typeof loadBuildingSprites === 'function') await loadBuildingSprites();
    if (typeof loadCharacterSprites === 'function') await loadCharacterSprites();
    if (typeof initBuildingsPanel === 'function') {
        initBuildingsPanel();
    }
    if (typeof initSpecialistsPanel === 'function') {
        initSpecialistsPanel();
    }
    const latestState = await getOfflineStateFromSessionOrApi();
    initGame(latestState ? latestState.state : null);
    if (typeof window.reconcileHiddenDepositAnchorsWithServer === 'function') {
        void window.reconcileHiddenDepositAnchorsWithServer();
    }

    if (typeof initModeratorTimePanel === 'function') {
        await initModeratorTimePanel();
    }

    const offlineSeconds = latestState ? resolveOfflineCatchUpSeconds(latestState) : 0;
    if (offlineSeconds > 0 && typeof window.runOfflineCatchUpSeconds === 'function') {
        await window.runOfflineCatchUpSeconds(offlineSeconds);
        console.log('Applied offline catch-up seconds:', offlineSeconds);
    }

    window.__economicGameReadyForSync = true;
    if (typeof updateZoomButtons === 'function') updateZoomButtons();
    if (typeof window.startPendingSettlementPoll === 'function') {
        window.startPendingSettlementPoll();
    }

    function scheduleReloadEconomicRuntimeAfterAway(minAwayMs) {
        const token = localStorage.getItem('access_token') || '';
        if (!token || typeof reloadEconomicRuntimeAfterTabVisible !== 'function') {
            return;
        }
        const hiddenAt = window.__economicLastTabHiddenAt || 0;
        if (!hiddenAt) {
            return;
        }
        if (minAwayMs != null && Date.now() - hiddenAt < minAwayMs) {
            return;
        }
        clearTimeout(window.__economicReloadAfterAwayTimer);
        window.__economicReloadAfterAwayTimer = setTimeout(() => {
            window.__economicReloadAfterAwayTimer = null;
            reloadEconomicRuntimeAfterTabVisible();
        }, 120);
    }

    document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'hidden') {
            window.__economicLastTabHiddenAt = Date.now();
            return;
        }
        scheduleReloadEconomicRuntimeAfterAway(null);
    });

    window.addEventListener('blur', () => {
        if (document.visibilityState === 'visible') {
            window.__economicLastTabHiddenAt = Date.now();
        }
    });

    // Возврат после сворачивания окна (без смены visibility): догон с порогом, чтобы не сбрасывать
    // сессию при кратком уходе фокуса (адресная строка, DevTools).
    window.addEventListener('focus', () => {
        scheduleReloadEconomicRuntimeAfterAway(650);
    });
});

function parseSnapshotTimeMs(value) {
    if (typeof value !== 'string' || value.length === 0) {
        return 0;
    }
    const parsed = Date.parse(value);
    return Number.isFinite(parsed) ? parsed : 0;
}

/** Серверное поле catch_up_seconds из /offline-state/latest; иначе null (fallback). */
function parseServerCatchUpSeconds(value) {
    if (value === null || value === undefined || value === '') {
        return null;
    }
    const n = typeof value === 'number' ? value : parseInt(String(value), 10);
    if (!Number.isFinite(n) || n < 0) {
        return null;
    }
    return n;
}

function getOfflineCatchUpSeconds(snapshotTimeMs) {
    if (!Number.isFinite(snapshotTimeMs) || snapshotTimeMs <= 0) {
        return 0;
    }
    const diffMs = Date.now() - snapshotTimeMs;
    if (!Number.isFinite(diffMs) || diffMs <= 0) {
        return 0;
    }
    return Math.floor(diffMs / 1000);
}

/**
 * Догон: приоритет у catch_up_seconds с BE; иначе старый расчёт по клиентскому времени (совместимость).
 * @param {{ snapshotTimeMs: number, catchUpSeconds?: number|null }} latest
 */
function resolveOfflineCatchUpSeconds(latest) {
    if (!latest) {
        return 0;
    }
    const serverSec = parseServerCatchUpSeconds(latest.catchUpSeconds);
    if (serverSec !== null) {
        return serverSec;
    }
    return getOfflineCatchUpSeconds(latest.snapshotTimeMs);
}

async function fetchLatestOfflineStateFromApi() {
    const accessToken = localStorage.getItem('access_token') || '';
    if (!accessToken) {
        return null;
    }

    try {
        const ff =
            typeof window.economicAuthorizedFetch === 'function'
                ? window.economicAuthorizedFetch
                : fetch;
        const response = await ff('/api/offline-state/latest', {
            method: 'GET',
        });
        if (!response.ok) {
            return null;
        }

        const payload = await response.json();
        if (!payload || !payload.data || !payload.data.state) {
            return null;
        }
        const state = payload.data.state;
        const snapshotTimeMs =
            parseSnapshotTimeMs(payload.data.updated_at) || parseSnapshotTimeMs(state.savedAt);
        const catchUpSeconds = parseServerCatchUpSeconds(payload.data.catch_up_seconds);
        return { state, snapshotTimeMs, catchUpSeconds, clientSaved: false };
    } catch (error) {
        return null;
    }
}

async function getOfflineStateFromSessionOrApi() {
    const fromSession = getOfflineStateFromSession();
    const fromApi = await fetchLatestOfflineStateFromApi();
    if (fromSession && fromSession.clientSaved) {
        const sessionMs = fromSession.snapshotTimeMs || 0;
        const apiMs = fromApi && fromApi.snapshotTimeMs ? fromApi.snapshotTimeMs : 0;
        if (!fromApi || sessionMs >= apiMs - 3000) {
            return fromSession;
        }
    }
    if (fromApi) {
        return fromApi;
    }
    return fromSession;
}

/**
 * После возврата на вкладку: как при полной перезагрузке страницы для авторизованного пользователя —
 * тянем последний снапшот с BE (уже сохранённый при скрытии вкладки через WSS save_now) и догоняем симуляцию на FE.
 */
async function reloadEconomicRuntimeAfterTabVisible() {
    const token = localStorage.getItem('access_token') || '';
    if (!token) {
        return;
    }
    if (typeof window.applyFullRuntimeSnapshot !== 'function' || typeof window.runOfflineCatchUpSeconds !== 'function') {
        return;
    }

    if (window.__economicTabReturnReloadBusy) {
        return;
    }
    window.__economicTabReturnReloadBusy = true;
    window.__economicGameReadyForSync = false;

    try {
        GameTime.lastTime = 0;

        // Дать WSS серверу время записать save_now в БД после visibility hidden.
        await new Promise((r) => setTimeout(r, 150));

        let latest = await fetchLatestOfflineStateFromApi();
        const hiddenAt = window.__economicLastTabHiddenAt || 0;
        if (
            latest &&
            hiddenAt > 0 &&
            latest.snapshotTimeMs > 0 &&
            latest.snapshotTimeMs < hiddenAt - 750
        ) {
            await new Promise((r) => setTimeout(r, 300));
            const retry = await fetchLatestOfflineStateFromApi();
            if (retry) {
                latest = retry;
            }
        }

        if (!latest || !latest.state) {
            return;
        }

        if (window.applyFullRuntimeSnapshot(latest.state) !== true) {
            return;
        }

        hideBuildingInfoPopup();

        const offlineSeconds = resolveOfflineCatchUpSeconds(latest);
        if (offlineSeconds > 0) {
            await window.runOfflineCatchUpSeconds(offlineSeconds);
        }

        GameTime.lastTime = 0;
        if (typeof window.updateUI === 'function') {
            window.updateUI();
        }
    } finally {
        window.__economicTabReturnReloadBusy = false;
        window.__economicGameReadyForSync = true;
        window.__economicLastTabHiddenAt = 0;
    }
}

function getOfflineStateFromSession() {
    try {
        const raw = sessionStorage.getItem('offline_state_latest');
        if (!raw) {
            return null;
        }

        const payload = JSON.parse(raw);
        const state = payload && payload.state ? payload.state : null;
        if (!state || typeof state !== 'object') {
            sessionStorage.removeItem('offline_state_latest');
            return null;
        }
        const snapshotTimeMs = parseSnapshotTimeMs(payload.updated_at) || parseSnapshotTimeMs(state.savedAt);
        const catchUpSeconds = parseServerCatchUpSeconds(payload.catch_up_seconds);
        const clientSaved = !!payload.client_saved;
        return { state, snapshotTimeMs, catchUpSeconds, clientSaved };
    } catch (error) {
        return null;
    }
}
