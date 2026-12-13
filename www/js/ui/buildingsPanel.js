/**
 * Панель «Постройки»: вкладки по грейдам (1..6) и «Ресурсы» (только moderator / admin).
 * Размеры в подписях — из CONFIG.BUILDING_TILES (тип следа как у getPlacementTypeFromBuildCode для складов).
 */
(function () {
    const GRADE_COUNT = 6;

    /** Ресурсы 1×1 — только вкладка «Ресурсы» */
    const RESOURCE_ENTRIES = [
        { code: 'forest', name: 'Лес', color: '#2f8f3f' },
        { code: 'oak_forest', name: 'Дубовый лес', color: '#8B5A2B' },
        { code: 'fish_school', name: 'Косяк рыбы', color: '#0288d1' },
        { code: 'wild_animals', name: 'Дикие животные', color: '#5d4037' },
        { code: 'sand_deposit', name: 'Залежь песка', color: '#c9a86c' },
        { code: 'clay_deposit', name: 'Залежь глины', color: '#a0522d' },
        { code: 'stone_deposit', name: 'Залежь камня', color: '#757575' },
        { code: 'copper_deposit', name: 'Залежь меди', color: '#cd7f32' },
        { code: 'tin_deposit', name: 'Залежь олова', color: '#90a4ae' },
    ];

    /** Постройки по грейдам (без ресурсных 1×1) */
    const BUILDING_ENTRIES = [
        {
            code: 'builder_hut',
            name: 'Дом строителя',
            color: '#795548',
            title: '8 дерева, 8 досок, 6 мебели; грейд I; макс. 2 (CONFIG.BUILDER_HUT.MAX_COUNT)',
        },
        { code: 'fisher_hut', name: 'Дом рыбака', color: '#01579b' },
        { code: 'hunter_hut', name: 'Дом охотника', color: '#4e342e' },
        {
            code: 'sand_quarry',
            name: 'Песчаный карьер',
            color: '#a67c2d',
            title: 'Левый верхний угол следа = тайл залежи песка',
        },
        { code: 'sand_digger_hut', name: 'Дом пескокопателя', color: '#7a6438' },
        {
            code: 'clay_quarry',
            name: 'Глиняный карьер',
            color: '#8b4513',
            title: 'Левый верхний угол следа = тайл залежи глины',
        },
        { code: 'clay_miner_hut', name: 'Дом глиномеса', color: '#654321' },
        {
            code: 'stone_quarry',
            name: 'Каменоломня',
            color: '#546e7a',
            title: 'Левый верхний угол следа = тайл залежи камня',
        },
        { code: 'stone_mason_hut', name: 'Дом каменотёса', color: '#455a64' },
        {
            code: 'copper_mine',
            name: 'Медная шахта',
            color: '#8d5520',
            title: 'Левый верхний угол следа = тайл меди; грейд II',
        },
        {
            code: 'tin_mine',
            name: 'Оловянная шахта',
            color: '#607d8b',
            title: 'Как медная шахта, но на залежи олова; грейд II',
        },
        { code: 'residential_house', name: 'Жилой дом', color: '#546e7a', title: 'Две жилые ячейки; грейд II' },
        { code: 'well', name: 'Колодец', color: '#0277bd', title: '5 камня, 5 мин' },
        { code: 'wheat_field', name: 'Пшеничное поле', color: '#c9a227', title: '8 досок, 6 песка, 6 глины, 5 камня; 5 мин' },
        {
            code: 'flax_field',
            name: 'Поле льна',
            color: '#7eb8c9',
            title: '10 досок, 10 песка, 10 глины, 5 камня; 5 мин',
        },
        {
            code: 'farm',
            name: 'Ферма',
            color: '#6B8E23',
            title: '6 дерева, 6 песка, 6 глины, 6 камня, 8 досок, 7 мебели, 6 черепицы; 25 мин',
        },
        {
            code: 'mill',
            name: 'Мельница',
            color: '#D4A574',
            title: '10 дерева, 10 песка, 10 глины, 10 камня, 20 досок, 10 мебели, 10 черепицы; 30 мин; пшеница → мука; грейд II',
        },
        {
            code: 'bakery',
            name: 'Пекарня',
            color: '#C4A574',
            title: '10 дерева, 10 песка, 10 глины, 10 камня, 15 досок, 10 мебели, 10 черепицы; 30 мин; мука + вода → хлеб; грейд II',
        },
        {
            code: 'charcoal_burner_hut',
            name: 'Дом углежога',
            color: '#424242',
            title: '10 дерева, 10 досок, 10 камня, 10 песка, 10 глины, 10 черепицы, 5 мебели; 30 мин; 2 дерева → уголь; грейд II',
        },
        {
            code: 'copper_smeltery',
            name: 'Плавильня — медь',
            color: '#b87333',
            title: '5 дерева, 8 досок, 8 камня, 6 песка, 6 глины, 7 черепицы, 7 мебели; 30 мин; 2 меди + уголь → слиток; грейд II',
        },
        {
            code: 'tin_smeltery',
            name: 'Плавильня — олово',
            color: '#90a4ae',
            title: '5 дерева, 8 досок, 8 камня, 6 песка, 6 глины, 7 черепицы, 7 мебели; 30 мин; 2 олова + уголь → слиток; грейд II',
        },
        {
            code: 'bronze_smeltery',
            name: 'Плавильня — бронза',
            color: '#8d6e63',
            title: '5 дерева, 8 досок, 8 камня, 6 песка, 6 глины, 7 черепицы, 7 мебели; 30 мин; олов. + мед. слиток + уголь → бронза; грейд II',
        },
        {
            code: 'boilermaker_hut',
            name: 'Хижина котельщика',
            color: '#546e7a',
            title: '10 дерева, 10 досок, 10 камня, 10 песка, 10 глины, 10 черепицы, 10 мебели; 30 мин; слитки + уголь → инструменты; грейд II',
        },
        {
            code: 'pig_farm',
            name: 'Свиноферма',
            color: '#c48a6a',
            title: '10 дерева, 10 песка, 10 глины, 10 камня, 15 досок, 20 мебели, 15 черепицы; 30 мин; пшеница + вода → свинья; грейд II',
        },
        {
            code: 'butcher_shop',
            name: 'Мясницкая',
            color: '#8d4a4a',
            title: '10 дерева, 10 песка, 10 глины, 10 камня, 15 досок, 10 мебели, 10 черепицы; 30 мин; свинья → мясо + шкуры; грейд II',
        },
        {
            code: 'sausage_factory',
            name: 'Ливерная',
            color: '#a05252',
            title: '10 дерева, 10 песка, 10 глины, 10 камня, 15 досок, 10 мебели, 10 черепицы; 30 мин; мясо → колбаса; грейд II',
        },
        {
            code: 'tannery',
            name: 'Дубильня',
            color: '#8d6e4a',
            title: '10 дерева, 10 песка, 10 глины, 10 камня, 15 досок, 20 мебели, 10 черепицы; 30 мин; 2 шкуры → кожа; грейд II',
        },
        {
            code: 'flax_workshop',
            name: 'Сборочная льна',
            color: '#6a8fa8',
            title: '10 дерева, 10 песка, 10 глины, 10 камня, 15 досок, 10 мебели, 10 черепицы; 30 мин; поля льна → лён; грейд II',
        },
        {
            code: 'spinning_workshop',
            name: 'Прядильная мастерская',
            color: '#7a9eb5',
            title: '10 дерева, 10 песка, 10 глины, 10 камня, 15 досок, 10 мебели, 10 черепицы; 30 мин; 2 льна → льняная нить; грейд II',
        },
        {
            code: 'paper_factory',
            name: 'Бумажная фабрика',
            color: '#e8dcc8',
            title: '5 дерева, 8 досок, 8 камня, 6 песка, 6 глины, 7 черепицы, 8 мебели; 30 мин; 1 дерево → бумага; грейд II',
        },
        {
            code: 'book_workshop',
            name: 'Книжная мастерская',
            color: '#8b7355',
            title: '10 дер., 10 досок, 10 камня, 10 песка, 10 глины, 10 черепицы, 10 мебели; 30 мин; заказ → простая книга; грейд II',
        },
        {
            code: 'armor_workshop',
            name: 'Мастерская брони',
            color: '#6b5b4f',
            title: '10 дер., 10 песка, 10 глины, 10 камня, 15 досок, 20 мебели, 10 черепицы; 30 мин; заказ → кожаная броня; грейд II',
        },
        {
            code: 'bronze_forge',
            name: 'Кузница — бронза',
            color: '#7a5c42',
            title: '10 дер., 10 песка, 10 глины, 10 камня, 15 досок, 20 мебели, 10 черепицы, 5 инструментов; 30 мин; слиток + уголь → болванка; грейд II',
        },
        {
            code: 'bronze_weapons_workshop',
            name: 'Оружейная мастерская (бронза)',
            color: '#b87333',
            title: '10 дер., 10 песка, 10 глины, 10 камня, 15 досок, 20 мебели, 10 черепицы, 10 инструментов; 30 мин; заказ → оружие; грейд II',
        },
        { code: 'lumberjack_hut', name: 'Дом лесоруба', color: '#8B4513' },
        { code: 'oak_lumberjack_hut', name: 'Дом лесоруба (дуб)', color: '#6D4C41', title: 'Дубовая древесина; грейд II' },
        { code: 'forester_hut', name: 'Дом лесника', color: '#2E7D32' },
        { code: 'forester_hut_oak', name: 'Дом лесника (дуб)', color: '#33691E' },
        { code: 'sawmill', name: 'Лесопилка', color: '#A0522D' },
        { code: 'carpenter_shop', name: 'Столярная', color: '#5D4037' },
        {
            code: 'carpenter_shop_v2',
            name: 'Столярная v2',
            color: '#4a3728',
            title: 'Мебель и столовые приборы: 1 дер + 1 доска; как обычная по грейду',
        },
        { code: 'pottery_shop', name: 'Гончарная', color: '#8d4e37', title: 'Дерево, доски, глина' },
        {
            code: 'universal_workshop',
            name: 'Универсальная мастерская',
            color: '#6a4f2b',
            title: 'Уникальные предметы: прикорм и приманка',
        },
        { code: 'warehouse_small', name: 'Склад малый', color: '#2196F3' },
        { code: 'warehouse_large', name: 'Склад большой', color: '#4CAF50' },
        { code: 'warehouse_furniture', name: 'Склад мебельный', color: '#FF9800' },
        { code: 'warehouse_grocery', name: 'Склад продовольств.', color: '#c62828', title: 'Мясо и рыба' },
        { code: 'tavern', name: 'Харчевня', color: '#795548', title: 'Пища: харчевник, доставки, готовка для гостей и персонала' },
        { code: 'specialists_hall', name: 'Зал специалистов', color: '#6d4c41', title: 'Найм специалистов (грейд I): геолог и др.' },
    ];

    function decodeBase64Url(input) {
        const normalized = String(input || '').replace(/-/g, '+').replace(/_/g, '/');
        const padLength = (4 - (normalized.length % 4)) % 4;
        const padded = normalized + '='.repeat(padLength);
        try {
            return atob(padded);
        } catch (_e) {
            return '';
        }
    }

    function rolesFromAccessToken() {
        const token = localStorage.getItem('access_token') || '';
        if (!token) {
            return [];
        }
        const parts = token.split('.');
        if (parts.length < 2) {
            return [];
        }
        try {
            const payload = JSON.parse(decodeBase64Url(parts[1]));
            if (Array.isArray(payload.roles)) {
                return payload.roles.filter((r) => typeof r === 'string');
            }
        } catch (_e) {
            /* ignore */
        }
        return [];
    }

    function getSessionRoleCodes() {
        if (Array.isArray(window.__sessionRoleCodes) && window.__sessionRoleCodes.length) {
            return window.__sessionRoleCodes.filter((r) => typeof r === 'string');
        }
        return rolesFromAccessToken();
    }

    function canOpenResourcesTab() {
        const roles = getSessionRoleCodes();
        return roles.indexOf('moderator') >= 0 || roles.indexOf('admin') >= 0;
    }

    function footprintTypeForBuildCode(code) {
        if (typeof getPlacementTypeFromBuildCode === 'function') {
            return getPlacementTypeFromBuildCode(code);
        }
        return code;
    }

    function tileDimsForBuildCode(code) {
        const type = footprintTypeForBuildCode(code);
        const t = typeof CONFIG !== 'undefined' && CONFIG.BUILDING_TILES && CONFIG.BUILDING_TILES[type];
        if (t && t.length >= 2) {
            return { w: t[0], h: t[1] };
        }
        return { w: 2, h: 2 };
    }

    function labelWithTiles(name, code) {
        const { w, h } = tileDimsForBuildCode(code);
        return `${name} ${w}×${h}`;
    }

    function catalogTypeForBuildCode(code) {
        if (code === 'warehouse_small' || code === 'warehouse_large' || code === 'warehouse_furniture' || code === 'warehouse_grocery') {
            return 'warehouse';
        }
        if (typeof getPlacementTypeFromBuildCode === 'function') {
            const t = getPlacementTypeFromBuildCode(code);
            return t === 'warehouse_grocery' ? 'warehouse' : t;
        }
        return code;
    }

    function gradeForBuildEntry(entry) {
        const bt = catalogTypeForBuildCode(entry.code);
        if (typeof getBuildingGradeForType === 'function') {
            return getBuildingGradeForType(bt);
        }
        return 1;
    }

    function clearGradePanels(container) {
        for (let g = 1; g <= GRADE_COUNT; g++) {
            const panel = container.querySelector(`[data-build-grade-panel="${g}"]`);
            if (panel) {
                panel.innerHTML = '';
            }
        }
    }

    function appendEntryButton(panel, entry, code) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'buildings-panel-item-btn';
        btn.textContent = labelWithTiles(entry.name, code);
        btn.style.backgroundColor = entry.color;
        if (entry.title) {
            btn.title = entry.title;
        }
        btn.addEventListener('click', () => {
            if (typeof startBuildMode === 'function') {
                startBuildMode(code);
            }
            closeBuildingsPanel();
        });
        panel.appendChild(btn);
    }

    function populateBuildButtons(container) {
        clearGradePanels(container);
        BUILDING_ENTRIES.forEach((entry) => {
            const g = gradeForBuildEntry(entry);
            const panel = container.querySelector(`[data-build-grade-panel="${g}"]`);
            if (!panel) {
                return;
            }
            appendEntryButton(panel, entry, entry.code);
        });

        for (let g = 1; g <= GRADE_COUNT; g++) {
            const panel = container.querySelector(`[data-build-grade-panel="${g}"]`);
            if (!panel || panel.querySelector('.buildings-panel-item-btn')) {
                continue;
            }
            const hint = document.createElement('p');
            hint.className = 'buildings-panel-empty-hint';
            hint.style.cssText = 'color:#78909c;font-size:13px;margin:0;padding:8px 0;';
            hint.textContent = 'В этом грейде нет доступных построек (задайте grade в building_level_row для уровня 1).';
            panel.appendChild(hint);
        }
    }

    function populateResourcesPanel() {
        const panel = document.querySelector('[data-build-resources-panel]');
        if (!panel) {
            return;
        }
        panel.innerHTML = '';
        RESOURCE_ENTRIES.forEach((entry) => {
            appendEntryButton(panel, entry, entry.code);
        });
    }

    function syncResourcesTabVisibility() {
        const tab = document.getElementById('buildings-panel-tab-resources');
        const show = canOpenResourcesTab();
        if (tab) {
            tab.hidden = !show;
            if (!show) {
                tab.classList.remove('is-active');
                tab.setAttribute('aria-selected', 'false');
            }
        }
        const resPanel = document.querySelector('[data-build-resources-panel]');
        if (resPanel && !show) {
            resPanel.hidden = true;
            resPanel.classList.remove('is-active');
        }
    }

    /** Текущее представление: 'grade' + grade 1..6 или 'resources' */
    let activeView = { kind: 'grade', grade: 1 };

    function setActiveView(next) {
        const root = document.getElementById('buildings-panel');
        if (!root) {
            return;
        }
        activeView = next;

        const resTab = document.getElementById('buildings-panel-tab-resources');
        const resPanel = root.querySelector('[data-build-resources-panel]');

        root.querySelectorAll('[data-build-grade-tab]').forEach((tab) => {
            const g = parseInt(tab.getAttribute('data-build-grade-tab'), 10);
            const on = next.kind === 'grade' && g === next.grade;
            tab.classList.toggle('is-active', on);
            tab.setAttribute('aria-selected', on ? 'true' : 'false');
        });
        if (resTab && !resTab.hidden) {
            const onR = next.kind === 'resources';
            resTab.classList.toggle('is-active', onR);
            resTab.setAttribute('aria-selected', onR ? 'true' : 'false');
        }

        root.querySelectorAll('[data-build-grade-panel]').forEach((panel) => {
            const g = parseInt(panel.getAttribute('data-build-grade-panel'), 10);
            const show = next.kind === 'grade' && g === next.grade;
            panel.classList.toggle('is-active', show);
            panel.hidden = !show;
        });
        if (resPanel) {
            const showR = next.kind === 'resources';
            resPanel.classList.toggle('is-active', showR);
            resPanel.hidden = !showR;
        }
    }

    function setActiveTab(grade) {
        setActiveView({ kind: 'grade', grade });
    }

    function setResourcesTab() {
        if (!canOpenResourcesTab()) {
            setActiveTab(1);
            return;
        }
        populateResourcesPanel();
        setActiveView({ kind: 'resources' });
    }

    function openBuildingsPanel() {
        const overlay = document.getElementById('buildings-panel-overlay');
        if (!overlay) {
            return;
        }
        syncResourcesTabVisibility();
        const body = overlay.querySelector('.buildings-panel__body');
        if (body) {
            populateBuildButtons(body);
            if (canOpenResourcesTab()) {
                populateResourcesPanel();
            }
        }
        overlay.classList.add('is-visible');
        overlay.setAttribute('aria-hidden', 'false');
        document.body.style.overflow = 'hidden';

        if (activeView.kind === 'resources' && !canOpenResourcesTab()) {
            activeView = { kind: 'grade', grade: 1 };
        }
        if (activeView.kind === 'resources' && canOpenResourcesTab()) {
            setActiveView({ kind: 'resources' });
        } else {
            const g = activeView.kind === 'grade' && activeView.grade >= 1 && activeView.grade <= GRADE_COUNT ? activeView.grade : 1;
            setActiveTab(g);
        }
    }

    function closeBuildingsPanel() {
        const overlay = document.getElementById('buildings-panel-overlay');
        if (!overlay) {
            return;
        }
        overlay.classList.remove('is-visible');
        overlay.setAttribute('aria-hidden', 'true');
        document.body.style.overflow = '';
    }

    window.syncBuildingsPanelResourcesTabVisibility = syncResourcesTabVisibility;

    window.initBuildingsPanel = function initBuildingsPanel() {
        const openBtn = document.getElementById('buildings-panel-open');
        const overlay = document.getElementById('buildings-panel-overlay');
        if (!openBtn || !overlay) {
            return;
        }

        syncResourcesTabVisibility();

        openBtn.addEventListener('click', () => openBuildingsPanel());

        overlay.querySelectorAll('[data-buildings-panel-close]').forEach((el) => {
            el.addEventListener('click', () => closeBuildingsPanel());
        });

        overlay.addEventListener('click', (e) => {
            if (e.target === overlay) {
                closeBuildingsPanel();
            }
        });

        for (let g = 1; g <= GRADE_COUNT; g++) {
            const tab = overlay.querySelector(`[data-build-grade-tab="${g}"]`);
            if (tab) {
                tab.addEventListener('click', () => setActiveTab(g));
            }
        }

        const resTab = document.getElementById('buildings-panel-tab-resources');
        if (resTab) {
            resTab.addEventListener('click', () => setResourcesTab());
        }

        document.addEventListener('keydown', (e) => {
            if (e.key === 'Escape' && overlay.classList.contains('is-visible')) {
                closeBuildingsPanel();
            }
        });

        const cancelBuild = document.getElementById('buildings-panel-cancel-build');
        if (cancelBuild) {
            cancelBuild.addEventListener('click', () => {
                if (typeof cancelBuildMode === 'function') {
                    cancelBuildMode();
                }
                closeBuildingsPanel();
            });
        }
    };

    window.refreshBuildingsPanelGrades = function refreshBuildingsPanelGrades() {
        const overlay = document.getElementById('buildings-panel-overlay');
        if (!overlay || !overlay.classList.contains('is-visible')) {
            return;
        }
        syncResourcesTabVisibility();
        const body = overlay.querySelector('.buildings-panel__body');
        if (body) {
            populateBuildButtons(body);
            if (canOpenResourcesTab()) {
                populateResourcesPanel();
            }
        }
        if (activeView.kind === 'resources' && !canOpenResourcesTab()) {
            activeView = { kind: 'grade', grade: 1 };
        }
        if (activeView.kind === 'resources' && canOpenResourcesTab()) {
            setActiveView({ kind: 'resources' });
        } else if (activeView.kind === 'grade') {
            setActiveTab(activeView.grade);
        } else {
            setActiveTab(1);
        }
    };
})();
