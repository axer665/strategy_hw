/**
 * Уровни зданий: каталог из БД (GET /api/game/building-level-config), модификаторы скорости/производства, улучшение.
 */
(function () {
    /** Коды особых предметов (storage в здании) → подпись в UI */
    const SPECIAL_ITEM_LABELS = {
        fish_bladder: 'Рыбий пузырь',
        fish_feed: 'Прикорм для рыб',
        beast_lure: 'Приманка для зверей',
    };

    const RESOURCE_LABELS = {
        wood: 'Дерево',
        planks: 'Доски',
        stone: 'Камень',
        sand: 'Песок',
        clay: 'Глина',
        copper: 'Медь',
        fish: 'Рыба',
        meat: 'Мясо',
        pig: 'Свинья',
        hides: 'Шкуры',
        leather: 'Кожа',
        wheat: 'Пшеница',
        flax: 'Лён',
        linen_thread: 'Льняная нить',
        paper: 'Бумага',
        flour: 'Мука',
        bread: 'Хлеб',
        sausage: 'Колбаса',
        coal: 'Уголь',
        copper_ingot: 'Медный слиток',
        tin_ingot: 'Оловянный слиток',
        bronze_ingot: 'Бронзовый слиток',
        bronze_weapon_blank: 'Бронзовая оружейная болванка',
        bronze_spear: 'Бронзовое копьё',
        bronze_knife: 'Бронзовый нож',
        simple_wooden_bow: 'Простой деревянный лук',
        bronze_arrow_quiver: 'Колчан бронзовых стрел',
        work_tools: 'Рабочие инструменты',
        water: 'Вода',
        tables: 'Столы',
        chairs: 'Стулья',
        stools: 'Табуреты',
        furniture: 'Мебель',
        wooden_tableware: 'Деревянные столовые приборы',
        roof_tiles: 'Черепица',
        clay_wares: 'Глиняная посуда',
        fish_feed: 'Прикорм для рыб',
        beast_lure: 'Приманка для зверей',
        fried_fish: 'Жареная рыба',
        fried_meat: 'Жареное мясо',
        drinking_water: 'Питьевая вода',
    };

    window.__buildingLevelCatalog = {
        maxLevelByType: {},
        levels: {},
        loaded: false,
    };

    function defaultModifiers() {
        return {
            workDurationFactor: 1,
            workerMoveSpeed: 5,
            productionFactor: 1,
            tilesW: null,
            tilesH: null,
        };
    }

    window.isBuildingUpgradeInProgress = function isBuildingUpgradeInProgress(building) {
        return !!(building && building.upgradeConstruction && building.upgradeConstruction.status !== 'done');
    };

    window.getBuildingLevelModifiers = function getBuildingLevelModifiers(building) {
        const out = defaultModifiers();
        if (!building || !building.type) {
            return out;
        }
        const cat = window.__buildingLevelCatalog;
        const lv = Math.max(1, parseInt(building.level, 10) || 1);
        const row = cat.levels[building.type] && cat.levels[building.type][String(lv)];
        if (row) {
            out.workDurationFactor = Number.isFinite(row.workDurationFactor) ? row.workDurationFactor : 1;
            out.workerMoveSpeed = Number.isFinite(row.workerMoveSpeed) ? row.workerMoveSpeed : 5;
            out.productionFactor = Number.isFinite(row.productionFactor) ? row.productionFactor : 1;
            out.tilesW = row.tilesW;
            out.tilesH = row.tilesH;
        }
        if (window.isBuildingUpgradeInProgress(building)) {
            out.workDurationFactor *= 2;
        }
        return out;
    };

    /** Тайминги «как у лесоруба» (LUMBERJACK / FISHER и т.п.) */
    window.getLumberjackLikeTimers = function getLumberjackLikeTimers(hut, cfg) {
        const m = window.getBuildingLevelModifiers(hut);
        const d = m.workDurationFactor;
        return {
            prepare: cfg.PREPARE_TIME * d,
            search: cfg.SEARCH_TIME * d,
            chop: cfg.CHOP_TIME * d,
            store: cfg.STORE_TIME * d,
            breakT: cfg.BREAK_TIME * d,
            workDur: cfg.WORK_DURATION * d,
            speed: m.workerMoveSpeed,
            carryRed: cfg.CARRY_SPEED_REDUCTION,
        };
    };

    window.getHunterTimers = function getHunterTimers(hut) {
        const m = window.getBuildingLevelModifiers(hut);
        const d = m.workDurationFactor;
        const H = CONFIG.HUNTER;
        return {
            prepare: H.PREPARE_TIME * d,
            search: H.SEARCH_TIME * d,
            chop: H.CHOP_TIME * d,
            workDur: H.WORK_DURATION * d,
            breakT: H.BREAK_TIME * d,
            butcher: H.BUTCHER_TIME_MS * d,
            postButcher: H.POST_BUTCHER_REST_MS * d,
            speed: m.workerMoveSpeed,
            carryRed: H.CARRY_SPEED_REDUCTION,
        };
    };

    window.getMaxBuildingLevel = function getMaxBuildingLevel(buildingType) {
        const v = window.__buildingLevelCatalog.maxLevelByType[buildingType];
        return Number.isFinite(v) && v >= 1 ? v : 1;
    };

    /**
     * Грейд здания (1..6) из каталога БД: берётся со строки уровня 1 для building_type.
     * Типы без записи в каталоге — грейд 1.
     */
    window.getBuildingGradeForType = function getBuildingGradeForType(buildingType) {
        if (!buildingType) {
            return 1;
        }
        const row =
            window.__buildingLevelCatalog.levels[buildingType] &&
            window.__buildingLevelCatalog.levels[buildingType]['1'];
        const g = row && row.grade;
        const n = parseInt(g, 10);
        if (Number.isFinite(n) && n >= 1 && n <= 6) {
            return n;
        }
        return 1;
    };

    window.isBuildingTypeUpgradable = function isBuildingTypeUpgradable(buildingType) {
        return window.getMaxBuildingLevel(buildingType) > 1;
    };

    /** Стоимость перехода currentLevel → currentLevel+1 (из строки уровня next в БД). */
    window.getBuildingUpgradeCost = function getBuildingUpgradeCost(buildingType, currentLevel) {
        const next = Math.max(1, parseInt(currentLevel, 10) || 1) + 1;
        const row = window.__buildingLevelCatalog.levels[buildingType] && window.__buildingLevelCatalog.levels[buildingType][String(next)];
        if (!row || !row.upgradeCost) {
            return {};
        }
        return { ...row.upgradeCost };
    };

    /**
     * Время работы строителя на объекте после доставки материалов (мс), переход на targetLevel.
     * Берётся из строки каталога для targetLevel (как upgrade_cost).
     */
    window.getSpecialItemLabel = function getSpecialItemLabel(code) {
        return SPECIAL_ITEM_LABELS[code] || code || '';
    };

    /** Карта код → { capacity, craftMs } для здания на заданном уровне (из каталога БД). */
    window.getBuildingSpecialItemsAtLevel = function getBuildingSpecialItemsAtLevel(buildingType, level) {
        const lv = Math.max(1, parseInt(level, 10) || 1);
        const row =
            window.__buildingLevelCatalog.levels[buildingType] &&
            window.__buildingLevelCatalog.levels[buildingType][String(lv)];
        const si = row && row.specialItems;
        if (!si || typeof si !== 'object') {
            return {};
        }
        const out = {};
        Object.keys(si).forEach((code) => {
            const def = si[code];
            if (!def || typeof def !== 'object') {
                return;
            }
            const capacity = Math.max(0, Math.floor(Number(def.capacity) || 0));
            const craftMs = Math.max(0, Math.floor(Number(def.craftMs) || 0));
            if (capacity > 0 && craftMs > 0) {
                out[code] = { capacity, craftMs };
            }
        });
        return out;
    };

    window.getBuildingUpgradeWorkMs = function getBuildingUpgradeWorkMs(buildingType, targetLevel) {
        const lv = Math.max(1, parseInt(targetLevel, 10) || 1);
        const row =
            window.__buildingLevelCatalog.levels[buildingType] &&
            window.__buildingLevelCatalog.levels[buildingType][String(lv)];
        const v = row && row.upgradeWorkMs;
        if (Number.isFinite(v) && v > 0) {
            return Math.floor(Number(v));
        }
        if (typeof CONFIG !== 'undefined' && Number.isFinite(CONFIG.BUILDING_UPGRADE_WORK_MS) && CONFIG.BUILDING_UPGRADE_WORK_MS > 0) {
            return CONFIG.BUILDING_UPGRADE_WORK_MS;
        }
        return 12 * 60 * 1000;
    };

    window.loadBuildingLevelCatalog = async function loadBuildingLevelCatalog() {
        try {
            const res = await fetch('/api/game/building-level-config', { method: 'GET' });
            if (!res.ok) {
                return false;
            }
            const payload = await res.json();
            const data = payload && payload.data ? payload.data : null;
            if (!data) {
                return false;
            }
            window.__buildingLevelCatalog.maxLevelByType = data.maxLevelByType || {};
            window.__buildingLevelCatalog.levels = data.levels || {};
            window.__buildingLevelCatalog.loaded = true;
            return true;
        } catch (e) {
            return false;
        }
    };

    function settlementResourceTotals() {
        const totals = {};
        const add = (type, n) => {
            if (!type || !Number.isFinite(n) || n <= 0) {
                return;
            }
            totals[type] = (totals[type] || 0) + n;
        };
        if (Array.isArray(buildings)) {
            buildings.forEach((b) => {
                if (!b || !b.storage) {
                    return;
                }
                Object.keys(b.storage).forEach((k) => add(k, b.storage[k]));
            });
        }
        if (Array.isArray(warehouses)) {
            warehouses.forEach((w) => {
                if (!w || !w.storage) {
                    return;
                }
                Object.keys(w.storage).forEach((k) => add(k, w.storage[k]));
            });
        }
        return totals;
    }

    window.settlementCanAfford = function settlementCanAfford(costs) {
        if (!costs || typeof costs !== 'object') {
            return true;
        }
        const totals = settlementResourceTotals();
        for (const [type, need] of Object.entries(costs)) {
            const n = Math.max(0, Math.floor(Number(need) || 0));
            if (n <= 0) {
                continue;
            }
            if ((totals[type] || 0) < n) {
                return false;
            }
        }
        return true;
    }

    window.settlementTryDeduct = function settlementTryDeduct(costs) {
        if (!costs || typeof costs !== 'object') {
            return true;
        }
        if (!window.settlementCanAfford(costs)) {
            return false;
        }
        const needLeft = {};
        Object.keys(costs).forEach((k) => {
            const n = Math.max(0, Math.floor(Number(costs[k]) || 0));
            if (n > 0) {
                needLeft[k] = n;
            }
        });
        const sources = [];
        if (Array.isArray(buildings)) {
            buildings.forEach((b) => {
                if (b && typeof b.takeResource === 'function') {
                    sources.push(b);
                }
            });
        }
        if (Array.isArray(warehouses)) {
            warehouses.forEach((w) => {
                if (w && typeof w.takeResource === 'function') {
                    sources.push(w);
                }
            });
        }
        for (const type of Object.keys(needLeft)) {
            let left = needLeft[type];
            for (const s of sources) {
                if (left <= 0) {
                    break;
                }
                const have = s.getResourceAmount(type) || 0;
                if (have <= 0) {
                    continue;
                }
                const take = Math.min(left, have);
                if (s.takeResource(type, take) > 0) {
                    left -= take;
                }
            }
            if (left > 0) {
                return false;
            }
        }
        return true;
    };

    window.tryUpgradeBuilding = function tryUpgradeBuilding(building) {
        if (!building || !building.type) {
            return { ok: false, message: 'Нет здания' };
        }
        if (building.underConstruction) {
            return { ok: false, message: 'Стройплощадку нельзя улучшать' };
        }
        if (window.isBuildingUpgradeInProgress(building)) {
            return { ok: false, message: 'Улучшение уже выполняется' };
        }
        const maxLv = window.getMaxBuildingLevel(building.type);
        const cur = Math.max(1, parseInt(building.level, 10) || 1);
        if (cur >= maxLv) {
            return { ok: false, message: 'Максимальный уровень' };
        }
        const cost = window.getBuildingUpgradeCost(building.type, cur);
        if (!cost || Object.keys(cost).length === 0) {
            return { ok: false, message: 'Нет данных о стоимости' };
        }
        if (typeof window.createUpgradeConstructionState !== 'function' || typeof window.enqueueUpgradeConstructionTasks !== 'function') {
            return { ok: false, message: 'Внутренняя ошибка: нет обработчика улучшения' };
        }
        const nextLv = cur + 1;
        building.upgradeConstruction = window.createUpgradeConstructionState(building, cost, nextLv);
        window.enqueueUpgradeConstructionTasks(building);
        if (typeof window.updateUI === 'function') {
            window.updateUI();
        }
        return { ok: true, message: 'Запланировано улучшение: сначала доставят материалы, затем строитель' };
    };

    window.formatBuildingDemolishButtonHtml = function formatBuildingDemolishButtonHtml(building) {
        if (!building || building.type === 'townhall') {
            return '';
        }
        const bid = String(building.id).replace(/"/g, '&quot;');
        return (
            '<button type="button" class="building-demolish-btn" data-building-id="' +
            bid +
            '">Снести</button>'
        );
    };

    window.formatBuildingUpgradeHtml = function formatBuildingUpgradeHtml(building) {
        if (!building) {
            return '';
        }
        if (building.underConstruction) {
            const demolOnly = window.formatBuildingDemolishButtonHtml(building);
            const row = (inner) => '<div class="building-upgrade-actions">' + inner + '</div>';
            return demolOnly ? '<div class="building-upgrade-block">' + row(demolOnly) + '</div>' : '';
        }
        const demol = window.formatBuildingDemolishButtonHtml(building);
        const actionsRow = (inner) =>
            '<div class="building-upgrade-actions">' + inner + '</div>';

        if (!window.isBuildingTypeUpgradable(building.type)) {
            return demol ? '<div class="building-upgrade-block">' + actionsRow(demol) + '</div>' : '';
        }
        const cur = Math.max(1, parseInt(building.level, 10) || 1);
        const maxLv = window.getMaxBuildingLevel(building.type);
        const cost = window.getBuildingUpgradeCost(building.type, cur);
        const inProg = window.isBuildingUpgradeInProgress(building);
        const parts = [];
        parts.push('<div class="binfo-row"><span class="binfo-k">Уровень</span><span class="binfo-v">' + cur + ' / ' + maxLv + '</span></div>');
        if (cur >= maxLv) {
            parts.push('<p class="building-upgrade-note">Достигнут максимум.</p>');
            if (demol) {
                parts.push(actionsRow(demol));
            }
        } else if (inProg) {
            parts.push('<p class="building-upgrade-note">Идёт улучшение: доставка материалов и работа строителя. Производство замедлено (×2 по времени).</p>');
            if (demol) {
                parts.push(actionsRow(demol));
            }
        } else if (!cost || Object.keys(cost).length === 0) {
            parts.push('<p class="building-upgrade-note">Нет данных о стоимости (загрузите каталог уровней).</p>');
            if (demol) {
                parts.push(actionsRow(demol));
            }
        } else {
            const costParts = Object.entries(cost)
                .map(([k, v]) => (RESOURCE_LABELS[k] || k) + ': ' + v)
                .join(', ');
            parts.push(
                '<div class="binfo-row"><span class="binfo-k">След. уровень (доставят на объект)</span><span class="binfo-v">' +
                    costParts +
                    '</span></div>'
            );
            parts.push(
                actionsRow(
                    '<button type="button" class="building-upgrade-btn" data-building-id="' +
                        String(building.id).replace(/"/g, '&quot;') +
                        '">Улучшить</button>' +
                        (demol || '')
                )
            );
        }
        return '<div class="building-upgrade-block">' + parts.join('') + '</div>';
    };
})();
