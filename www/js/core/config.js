// Основные константы и настройки
const CONFIG = {
    PIXELS_PER_METER: 1,
    FOREST: {
        WOOD_CAPACITY: 100,
        OAK_WOOD_CAPACITY: 80
    },
    WHEAT_FIELD: {
        WHEAT_CAPACITY: 50
    },
    FLAX_FIELD: {
        FLAX_CAPACITY: 50
    },
    WELL: {
        WATER_CAPACITY: 50
    },
    FISH_SCHOOL: {
        CAPACITY: 100
    },
    WILD_ANIMALS: {
        CAPACITY: 100
    },
    HUNTER_HUT: {
        MEAT_CAPACITY: 10,
        HIDES_CAPACITY: 5
    },
    SAND_DEPOSIT: {
        CAPACITY: 80
    },
    SAND_QUARRY: {
        /** Запас задаётся при создании с месторождения; это запасной максимум. */
        CAPACITY: 80
    },
    SAND_DIGGER_HUT: {
        STORAGE_CAPACITY: 10
    },
    COPPER_DEPOSIT: {
        CAPACITY: 80
    },
    COPPER_MINE: {
        STORAGE_CAPACITY: 10
    },
    TIN_DEPOSIT: {
        CAPACITY: 80
    },
    TIN_MINE: {
        STORAGE_CAPACITY: 10
    },
    /** Жилой дом: задержка появления жильца после выбора профессии (мс). */
    RESIDENTIAL: {
        SPAWN_MINER_MS: 5 * 60 * 1000,
        SPAWN_SOLDIER_MS: 10 * 60 * 1000
    },
    /** Шахтёр-жилец: подготовка, смена на шахте, поиск шахты. */
    RESIDENT_WORKER: {
        PREPARE_BEFORE_MINE_MS: 10 * 1000,
        WORK_SEGMENT_MS: 10 * 60 * 1000,
        REST_SEGMENT_MS: 60 * 1000,
        SHIFT_WORK_CYCLES: 3,
        SPEED: 5,
        MINE_SEARCH_INTERVAL_MS: 3000
    },
    CLAY_DEPOSIT: {
        CAPACITY: 80
    },
    CLAY_QUARRY: {
        CAPACITY: 80
    },
    CLAY_MINER_HUT: {
        STORAGE_CAPACITY: 10
    },
    CLAY_MINER: {
        /** После выгрузки глины в дом — обработка, затем короткая пауза (мс). */
        PROCESSING_TIME_MS: 20000,
        SHORT_BREAK_MS: 5000
    },
    STONE_DEPOSIT: {
        CAPACITY: 80
    },
    STONE_QUARRY: {
        CAPACITY: 80
    },
    STONEMASON_HUT: {
        STORAGE_CAPACITY: 10
    },
    STONEMASON: {
        /** После выгрузки сырья в дом — обработка в каменные блоки, затем пауза (мс). */
        PROCESSING_TIME_MS: 20000,
        SHORT_BREAK_MS: 5000
    },
    LUMBERJACK: {
        PREPARE_TIME: 5000,
        SEARCH_TIME: 3000,
        CHOP_TIME: 10000,
        STORE_TIME: 4000,
        WORK_DURATION: 300000,
        BREAK_TIME: 20000,
        SPEED: 5,
        CARRY_SPEED_REDUCTION: 0.04,
        STORAGE_CAPACITY: 4
    },
    /** Лесник: выращивание саженцев, посадка в лесу, отдых (мс). Скорость ходьбы — из уровня здания. */
    FORESTER: {
        SAPLING_GROW_TIME_MS: 50000,
        PREPARE_CARRY_MS: 5000,
        PLANT_TIME_MS: 20000,
        REST_MS: 10000,
        SPEED: 5,
        CARRY_SPEED_REDUCTION: 0.04
    },
    /** Фермер: те же тайминги, что у лесоруба; склад пшеницы на ферме — 10 ед. */
    FARM: {
        PREPARE_TIME: 5000,
        SEARCH_TIME: 3000,
        CHOP_TIME: 10000,
        STORE_TIME: 4000,
        WORK_DURATION: 300000,
        BREAK_TIME: 20000,
        SPEED: 5,
        CARRY_SPEED_REDUCTION: 0.04,
        STORAGE_CAPACITY: 10
    },
    /** Рыбак: те же тайминги, что у лесоруба. */
    FISHER: {
        PREPARE_TIME: 5000,
        SEARCH_TIME: 3000,
        CHOP_TIME: 10000,
        STORE_TIME: 4000,
        WORK_DURATION: 300000,
        BREAK_TIME: 20000,
        SPEED: 5,
        CARRY_SPEED_REDUCTION: 0.04,
        STORAGE_CAPACITY: 4
    },
    /** Охотник: после добычи — разделка 60 с, затем отдых 5 с. */
    HUNTER: {
        PREPARE_TIME: 5000,
        SEARCH_TIME: 3000,
        CHOP_TIME: 10000,
        WORK_DURATION: 300000,
        BREAK_TIME: 20000,
        SPEED: 5,
        CARRY_SPEED_REDUCTION: 0.04,
        BUTCHER_TIME_MS: 60000,
        POST_BUTCHER_REST_MS: 5000
    },
    WORKER: {
        PREPARE_TIME: 4000,
        SPEED: 5,
        CARRY_SPEED_REDUCTION: 0.04,
        COLLECT_TIME: 5000,
        STORE_TIME: 7000,
        DELIVER_TIME: 5000
    },
    /**
     * Голод/жажда персонала: 0→100% за указанное реальное (настенное) время игрока.
     * Ускорение времени игры (модератор) на это не влияет. См. StaffNeeds — дельта wall-clock или шаг оффлайна.
     */
    WORKER_NEEDS: {
        HUNGER_MS_TO_FULL: 10 * 60 * 60 * 1000,
        THIRST_MS_TO_FULL: 8 * 60 * 60 * 1000,
        /** Порог критического голода/жажды (0–1). */
        CRITICAL_LEVEL: 0.95,
        EAT_MS: 30000,
        DRINK_MS: 12000,
        REQUEST_PROVISION_INTERVAL: 14000,
        /** Порог «у своего здания»: приём пищи/воды со склада дома и семантика idle только здесь. */
        NEED_HOME_RADIUS_PX: 56,
        /**
         * Нет провианта дома и в харчевнях: поход в лес / к косяку, реальное время ожидания,
         * затем снижение голода/жажды на EMERGENCY_RELIEF_DELTA (доли 1 = 100%).
         */
        EMERGENCY_FORAGE_MS: 20 * 60 * 1000,
        EMERGENCY_RELIEF_DELTA: 0.1,
    },
    CARPENTER: {
        PREPARE_TIME: 6000,
        WORK_TIME: 40000,
        STORE_TIME: 5000,
        WORK_DURATION: 300000,
        BREAK_TIME: 20000
    },
    SAWMILL: {
        WOOD_CAPACITY: 4,
        PLANK_CAPACITY: 8,
        REQUEST_WOOD_INTERVAL: 10000,
        REQUEST_PLANK_COLLECT_INTERVAL: 15000
    },
    /** Мельница: пшеница → мука; склад 6+6; цикл мельника — см. Miller.js */
    MILL: {
        WHEAT_CAPACITY: 6,
        FLOUR_CAPACITY: 6,
        PREPARE_TIME: 10000,
        WORK_TIME: 60000,
        BREAK_TIME: 20000,
        REQUEST_WHEAT_INTERVAL: 10000,
        REQUEST_FLOUR_COLLECT_INTERVAL: 15000
    },
    /** Пекарня: мука + вода → хлеб; склад 5+5+6; цикл пекаря — см. Baker.js */
    BAKERY: {
        FLOUR_CAPACITY: 5,
        WATER_CAPACITY: 5,
        BREAD_CAPACITY: 6,
        PREPARE_TIME: 15000,
        KNEAD_TIME: 40000,
        BAKE_TIME: 70000,
        BREAK_TIME: 20000,
        REQUEST_FLOUR_INTERVAL: 10000,
        REQUEST_WATER_INTERVAL: 10000,
        REQUEST_BREAD_COLLECT_INTERVAL: 15000
    },
    /** Дом углежога: 2 дерева → 1 уголь; склад 6+4; цикл — см. CharcoalBurner.js */
    CHARCOAL_BURNER_HUT: {
        WOOD_CAPACITY: 6,
        COAL_CAPACITY: 4,
        WOOD_PER_COAL: 2,
        PREPARE_TIME: 20000,
        WORK_TIME: 110000,
        BREAK_TIME: 22000,
        REQUEST_WOOD_INTERVAL: 10000,
        REQUEST_COAL_COLLECT_INTERVAL: 15000
    },
    /** Плавильня — медь: 2 меди + 1 уголь → слиток; склад 8+4+4; цикл — см. CopperSmelter.js */
    COPPER_SMELTERY: {
        COPPER_CAPACITY: 8,
        COAL_CAPACITY: 4,
        COPPER_INGOT_CAPACITY: 4,
        COPPER_PER_INGOT: 2,
        COAL_PER_INGOT: 1,
        PREPARE_TIME: 25000,
        WORK_TIME: 90000,
        BREAK_TIME: 20000,
        REQUEST_COPPER_INTERVAL: 10000,
        REQUEST_COAL_INTERVAL: 10000,
        REQUEST_INGOT_COLLECT_INTERVAL: 15000
    },
    /** Плавильня — олово: 2 олова + 1 уголь → слиток; склад 8+4+4; цикл — см. TinSmelter.js */
    TIN_SMELTERY: {
        TIN_CAPACITY: 8,
        COAL_CAPACITY: 4,
        TIN_INGOT_CAPACITY: 4,
        TIN_PER_INGOT: 2,
        COAL_PER_INGOT: 1,
        PREPARE_TIME: 25000,
        WORK_TIME: 90000,
        BREAK_TIME: 20000,
        REQUEST_TIN_INTERVAL: 10000,
        REQUEST_COAL_INTERVAL: 10000,
        REQUEST_INGOT_COLLECT_INTERVAL: 15000
    },
    /** Хижина котельщика: слитки + уголь → рабочие инструменты; цикл — см. Boilermaker.js */
    BOILERMAKER_HUT: {
        TIN_INGOT_CAPACITY: 6,
        COPPER_INGOT_CAPACITY: 6,
        COAL_CAPACITY: 6,
        WORK_TOOLS_CAPACITY: 6,
        TIN_INGOT_PER_TOOL: 1,
        COPPER_INGOT_PER_TOOL: 1,
        COAL_PER_TOOL: 1,
        PREPARE_TIME: 30000,
        WORK_TIME: 75000,
        BREAK_TIME: 25000,
        REQUEST_TIN_INGOT_INTERVAL: 10000,
        REQUEST_COPPER_INGOT_INTERVAL: 10000,
        REQUEST_COAL_INTERVAL: 10000,
        REQUEST_TOOLS_COLLECT_INTERVAL: 15000
    },
    /** Свиноферма: пшеница + вода → поросёнок → свинка → свинья; цикл — см. PigFarmer.js */
    PIG_FARM: {
        WHEAT_CAPACITY: 5,
        WATER_CAPACITY: 5,
        PIG_CAPACITY: 3,
        MAX_ANIMALS_IN_PROGRESS: 3,
        PREPARE_TIME: 30000,
        WORK_TIME: 70000,
        BREAK_TIME: 30000,
        REQUEST_WHEAT_INTERVAL: 10000,
        REQUEST_WATER_INTERVAL: 10000,
        REQUEST_PIG_COLLECT_INTERVAL: 15000
    },
    /** Прядильная мастерская: 2 льна → льняная нить; провиант — StaffNeeds; цикл — см. Spinner.js */
    SPINNING_WORKSHOP: {
        FLAX_CAPACITY: 8,
        LINEN_THREAD_CAPACITY: 4,
        FLAX_PER_THREAD: 2,
        PREPARE_TIME: 20000,
        WORK_TIME: 70000,
        BREAK_TIME: 20000,
        REQUEST_FLAX_INTERVAL: 10000,
        REQUEST_LINEN_THREAD_COLLECT_INTERVAL: 15000
    },
    /** Бумажная фабрика: 1 дерево → бумага; провиант — StaffNeeds; цикл — см. PaperMaster.js */
    PAPER_FACTORY: {
        WOOD_CAPACITY: 3,
        PAPER_CAPACITY: 8,
        WOOD_PER_PAPER: 1,
        PREPARE_TIME: 25000,
        WORK_TIME: 130000,
        BREAK_TIME: 30000,
        REQUEST_WOOD_INTERVAL: 10000,
        REQUEST_PAPER_COLLECT_INTERVAL: 15000
    },
    /** Книжная мастерская: заказ → простая книга; книги только здесь; цикл — см. BookBinder.js */
    BOOK_WORKSHOP: {
        PAPER_CAPACITY: 20,
        WORK_TOOLS_CAPACITY: 10,
        BOOK_CAPACITY: 5,
        SIMPLE_BOOK_RECIPE: {
            paper: 10,
            work_tools: 5,
            workMs: 3 * 60 * 60 * 1000
        },
        PREPARE_TIME: 25000,
        WORK_TIME: 3 * 60 * 60 * 1000,
        BREAK_TIME: 30000,
        REQUEST_PAPER_INTERVAL: 10000,
        REQUEST_WORK_TOOLS_INTERVAL: 10000
    },
    /** Мастерская брони: заказ → кожаная броня; броня только здесь; цикл — см. Armorer.js */
    ARMOR_WORKSHOP: {
        LEATHER_CAPACITY: 10,
        LINEN_THREAD_CAPACITY: 10,
        WORK_TOOLS_CAPACITY: 6,
        ARMOR_CAPACITY: 5,
        LEATHER_ARMOR_RECIPE: {
            leather: 5,
            linen_thread: 4,
            work_tools: 4,
            workMs: 2 * 60 * 60 * 1000
        },
        PREPARE_TIME: 25000,
        WORK_TIME: 2 * 60 * 60 * 1000,
        BREAK_TIME: 30000,
        REQUEST_LEATHER_INTERVAL: 10000,
        REQUEST_LINEN_THREAD_INTERVAL: 10000,
        REQUEST_WORK_TOOLS_INTERVAL: 10000
    },
    /** Оружейная мастерская (бронза): заказ → оружие; оружие только здесь; 1 заказ за раз — см. BronzeWeaponsmith.js */
    BRONZE_WEAPONS_WORKSHOP: {
        LEATHER_CAPACITY: 10,
        LINEN_THREAD_CAPACITY: 10,
        BRONZE_WEAPON_BLANK_CAPACITY: 10,
        WOOD_CAPACITY: 6,
        WEAPON_CAPACITY: 5,
        WEAPON_CODES: ['bronze_spear', 'bronze_knife', 'simple_wooden_bow', 'bronze_arrow_quiver'],
        RECIPES: {
            bronze_spear: { wood: 2, bronze_weapon_blank: 5, workMs: 60 * 60 * 1000 },
            bronze_knife: { wood: 1, bronze_weapon_blank: 3, leather: 4, workMs: 40 * 60 * 1000 },
            simple_wooden_bow: { wood: 3, leather: 2, linen_thread: 4, workMs: 60 * 60 * 1000 },
            bronze_arrow_quiver: {
                wood: 10,
                bronze_weapon_blank: 10,
                linen_thread: 5,
                leather: 5,
                workMs: 60 * 60 * 1000
            }
        },
        PREPARE_TIME: 25000,
        WORK_TIME_DEFAULT: 60 * 60 * 1000,
        REQUEST_WOOD_INTERVAL: 10000,
        REQUEST_LEATHER_INTERVAL: 10000,
        REQUEST_LINEN_THREAD_INTERVAL: 10000,
        REQUEST_BRONZE_BLANK_INTERVAL: 10000
    },
    /** Сборочная льна: сборщик с полей; склад 6 льна; цикл — см. FlaxGatherer.js */
    FLAX_WORKSHOP: {
        FLAX_CAPACITY: 6,
        PREPARE_TIME: 25000,
        HARVEST_TIME: 50000,
        STORE_TIME: 10000,
        BREAK_TIME: 30000,
        SPEED: 5,
        CARRY_SPEED_REDUCTION: 0.04,
        REQUEST_FLAX_COLLECT_INTERVAL: 15000
    },
    /** Дубильня: 2 шкуры → кожа; провиант — StaffNeeds; цикл — см. Tanner.js */
    TANNERY: {
        HIDES_CAPACITY: 8,
        LEATHER_CAPACITY: 4,
        HIDES_PER_LEATHER: 2,
        PREPARE_TIME: 40000,
        WORK_TIME: 100000,
        BREAK_TIME: 25000,
        REQUEST_HIDES_INTERVAL: 10000,
        REQUEST_LEATHER_COLLECT_INTERVAL: 15000
    },
    /** Ливерная: мясо → колбаса; цикл — см. SausageMaker.js */
    SAUSAGE_FACTORY: {
        MEAT_CAPACITY: 6,
        SAUSAGE_CAPACITY: 6,
        MEAT_PER_SAUSAGE: 1,
        PREPARE_TIME: 25000,
        WORK_TIME: 100000,
        BREAK_TIME: 20000,
        REQUEST_MEAT_INTERVAL: 10000,
        REQUEST_SAUSAGE_COLLECT_INTERVAL: 15000
    },
    /** Мясницкая: свинья → мясо + шкуры; цикл — см. Butcher.js */
    BUTCHER_SHOP: {
        PIG_CAPACITY: 2,
        MEAT_CAPACITY: 8,
        HIDES_CAPACITY: 4,
        MEAT_PER_PIG: 4,
        HIDES_PER_PIG: 1,
        PREPARE_TIME: 35000,
        WORK_TIME: 110000,
        BREAK_TIME: 30000,
        REQUEST_PIG_INTERVAL: 10000,
        REQUEST_MEAT_COLLECT_INTERVAL: 15000,
        REQUEST_HIDES_COLLECT_INTERVAL: 15000
    },
    /** Плавильня — бронза: 1 олов. + 1 мед. слиток + уголь → бронза; склад 5+5+5+5; цикл — см. BronzeSmelter.js */
    BRONZE_SMELTERY: {
        TIN_INGOT_CAPACITY: 5,
        COPPER_INGOT_CAPACITY: 5,
        COAL_CAPACITY: 5,
        BRONZE_INGOT_CAPACITY: 5,
        TIN_INGOT_PER_INGOT: 1,
        COPPER_INGOT_PER_INGOT: 1,
        COAL_PER_INGOT: 1,
        PREPARE_TIME: 30000,
        WORK_TIME: 100000,
        BREAK_TIME: 25000,
        REQUEST_TIN_INGOT_INTERVAL: 10000,
        REQUEST_COPPER_INGOT_INTERVAL: 10000,
        REQUEST_COAL_INTERVAL: 10000,
        REQUEST_INGOT_COLLECT_INTERVAL: 15000
    },
    /** Кузница — бронза: слиток + уголь → оружейная болванка; цикл — см. BronzeSmith.js */
    BRONZE_FORGE: {
        BRONZE_INGOT_CAPACITY: 5,
        COAL_CAPACITY: 5,
        BLANK_CAPACITY: 5,
        BRONZE_INGOT_PER_BLANK: 1,
        COAL_PER_BLANK: 1,
        PREPARE_TIME: 30000,
        WORK_TIME: 120000,
        BREAK_TIME: 30000,
        REQUEST_BRONZE_INGOT_INTERVAL: 10000,
        REQUEST_COAL_INTERVAL: 10000,
        REQUEST_BLANK_COLLECT_INTERVAL: 15000
    },
    CARPENTER_SHOP: {
        WOOD_CAPACITY: 3,
        PLANK_CAPACITY: 5,
        TABLE_CAPACITY: 2,
        CHAIR_CAPACITY: 3,
        STOOL_CAPACITY: 3,
        REQUEST_WOOD_INTERVAL: 10000,
        REQUEST_PLANK_INTERVAL: 10000,
        REQUEST_PRODUCT_INTERVAL: 10000,
        WORK_DURATION: 400000,
        BREAK_TIME: 20000,
        PREPARE_TIME: 5000,
        TABLE_WORK_TIME: 60000,
        CHAIR_WORK_TIME: 40000,
        STOOL_WORK_TIME: 30000
    },
    /**
     * Столярная v2: мебель и деревянные столовые приборы (1 дер + 1 доска → 1), цель 50/50 в приоритете;
     * тайминги как у обычной столярной (стул/подготовка/смена).
     */
    CARPENTER_SHOP_V2: {
        WOOD_CAPACITY: 5,
        PLANK_CAPACITY: 5,
        FURNITURE_CAPACITY: 5,
        WOODEN_TABLEWARE_CAPACITY: 5,
        REQUEST_WOOD_INTERVAL: 10000,
        REQUEST_PLANK_INTERVAL: 10000,
        REQUEST_PRODUCT_INTERVAL: 10000,
        WORK_DURATION: 400000,
        BREAK_TIME: 20000,
        PREPARE_TIME: 5000,
        PRODUCT_WORK_TIME: 40000
    },
    /** Харчевня (type tavern): сырьё, вода, дерево (топливо для жарки), жареные блюда. */
    TAVERN: {
        FISH_CAPACITY: 20,
        MEAT_CAPACITY: 20,
        WATER_CAPACITY: 20,
        WOOD_CAPACITY: 10,
        FRIED_FISH_CAPACITY: 20,
        FRIED_MEAT_CAPACITY: 20,
        DRINKING_WATER_CAPACITY: 20,
        /** Веса выбора следующего рецепта (среди доступных; сумма нормализуется). */
        COOK_PRIORITY_DRINKING_WATER: 0.5,
        COOK_PRIORITY_MEAT: 0.25,
        COOK_PRIORITY_FISH: 0.25,
        REQUEST_FISH_INTERVAL: 10000,
        REQUEST_MEAT_INTERVAL: 10000,
        REQUEST_WATER_INTERVAL: 10000,
        REQUEST_WOOD_INTERVAL: 10000,
        COOK_PREPARE_MS: 5000,
        COOK_FRY_MS: 40000,
        COOK_REST_MS: 10000
    },
    /** Гончарная: глина → черепица / глиняная посуда (~50/50), цикл как у столярной */
    POTTERY_SHOP: {
        CLAY_CAPACITY: 10,
        ROOF_TILE_CAPACITY: 10,
        CLAY_WARE_CAPACITY: 10,
        REQUEST_CLAY_INTERVAL: 10000,
        REQUEST_PRODUCT_INTERVAL: 10000,
        WORK_DURATION: 400000,
        BREAK_TIME: 20000,
        PREPARE_TIME: 5000,
        STORE_TIME: 5000,
        ROOF_TILE_WORK_TIME: 40000,
        CLAY_WARE_WORK_TIME: 40000
    },
    UNIVERSAL_WORKSHOP: {
        SAND_CAPACITY: 40,
        CLAY_CAPACITY: 40,
        FISH_CAPACITY: 20,
        PLANKS_CAPACITY: 20,
        ITEM_CAPACITY: 10,
        PREPARE_TIME_MS: 5000,
        STORE_TIME_MS: 4000,
        BREAK_TIME_MS: 10000,
        RECIPES: {
            fish_feed: { materials: { sand: 2, clay: 1 }, workMs: 30000 },
            beast_lure: { materials: { fish: 1, sand: 2, clay: 2, planks: 1 }, workMs: 45000 },
        },
    },
    WAREHOUSE_TYPES: {
        SMALL: {
            kind: 'small',
            name: 'Малый склад',
            color: '#2196F3',
            capacities: {
                'wood': 10,
                'wood_oak': 10,
                'fish': 10,
                'meat': 10,
                'pig': 10,
                'hides': 10,
                'leather': 10,
                'sand': 20,
                'clay': 20,
                'stone': 20,
                'planks': 10,
                'wheat': 10,
                'flax': 10,
                'linen_thread': 10,
                'paper': 10,
                'flour': 10,
                'bread': 10,
                'coal': 10,
                'copper_ingot': 10,
                'tin_ingot': 10,
                'bronze_ingot': 10,
                'bronze_weapon_blank': 10,
                'work_tools': 10,
                'water': 10,
                'fried_fish': 5,
                'fried_meat': 5,
                'drinking_water': 8,
                'tables': 0,
                'chairs': 0,
                'stools': 0,
                'roof_tiles': 10,
                'clay_wares': 10,
                'fish_feed': 10,
                'beast_lure': 10,
                furniture: 5,
                wooden_tableware: 5,
                copper: 15,
                tin: 15
            }
        },
        FURNITURE: {
            kind: 'furniture',
            name: 'Мебельный склад',
            color: '#FF9800',
            capacities: {
                'wood': 0,
                'planks': 0,
                'sand': 0,
                copper: 15,
                tin: 15,
                'water': 10,
                'fried_fish': 5,
                'fried_meat': 5,
                'drinking_water': 8,
                'tables': 10,
                'chairs': 15,
                'stools': 20,
                'roof_tiles': 10,
                'clay_wares': 10,
                'fish_feed': 10,
                'beast_lure': 10,
                furniture: 10,
                wooden_tableware: 10,
                copper: 20,
                tin: 20
            }
        },
        LARGE: {
            kind: 'large',
            name: 'Большой склад',
            color: '#4CAF50',
            /** Норма штата грузчиков; если в игре их меньше — склад доукомплектовывается. */
            initialWorkers: 2,
            capacities: {
                'wood': 30,
                'wood_oak': 30,
                'fish': 30,
                'meat': 30,
                'pig': 30,
                'hides': 30,
                'leather': 20,
                'sand': 40,
                'clay': 40,
                'stone': 40,
                'planks': 30,
                'wheat': 40,
                'flax': 30,
                'linen_thread': 20,
                'paper': 20,
                'flour': 40,
                'bread': 40,
                'coal': 30,
                'copper_ingot': 20,
                'tin_ingot': 20,
                'bronze_ingot': 20,
                'bronze_weapon_blank': 20,
                'work_tools': 20,
                'water': 50,
                'tables': 5,
                'chairs': 10,
                'stools': 10,
                'roof_tiles': 15,
                'clay_wares': 15,
                'fried_fish': 0,
                'fried_meat': 0,
                'drinking_water': 0,
                'fish_feed': 15,
                'beast_lure': 15,
                furniture: 5,
                wooden_tableware: 5,
                copper: 40,
                tin: 40
            }
        },
        /** Только мясо и рыба; шкуры — отдельный ресурс, сюда не кладутся. */
        GROCERY: {
            kind: 'grocery',
            name: 'Продовольственный склад',
            color: '#E91E63',
            capacities: {
                meat: 20,
                pig: 20,
                fish: 20,
                wheat: 15,
                flax: 15,
                linen_thread: 15,
                paper: 15,
                flour: 15,
                bread: 15,
                water: 10,
                fried_fish: 10,
                fried_meat: 10,
                drinking_water: 12,
                fish_feed: 10,
                beast_lure: 10,
                sausage: 15
            }
        }
    },
    /**
     * Вход и рабочий тайл здания: смещения [col, row] от верхнего левого тайла следа (как в getBuildingTileBounds).
     * Вход — куда идут все посетители; work — тайл «внутри», там же стоит штатный работник. Без записи для типа — автоматически: низ по центру и на один тайл вверх.
     */
    BUILDING_ACCESS: {},
    /**
     * След здания в тайлах навигации [ширина, высота]. Ресурсы 1×1 (залежи, лес, косяк, звери) не трогаем.
     * Колодец и поле — 2×2; карьеры и медная/оловянная шахта — 3×3; ратуша — 6×9; прочие постройки — 5×5.
     */
    BUILDING_TILES: {
        forest: [1, 1],
        oak_forest: [1, 1],
        fish_school: [1, 1],
        wild_animals: [1, 1],
        sand_deposit: [1, 1],
        clay_deposit: [1, 1],
        stone_deposit: [1, 1],
        copper_deposit: [1, 1],
        tin_deposit: [1, 1],
        sand_quarry: [3, 3],
        clay_quarry: [3, 3],
        stone_quarry: [3, 3],
        sand_digger_hut: [5, 5],
        copper_mine: [3, 3],
        tin_mine: [3, 3],
        residential_house: [5, 5],
        clay_miner_hut: [5, 5],
        stone_mason_hut: [5, 5],
        lumberjack_hut: [5, 5],
        /** Дом лесоруба дуба; устар. `drovosek_hut` / `lumberjack_hut_oak` — тот же слепок. */
        oak_lumberjack_hut: [5, 5],
        drovosek_hut: [5, 5],
        lumberjack_hut_oak: [5, 5],
        forester_hut: [5, 5],
        forester_hut_oak: [5, 5],
        fisher_hut: [5, 5],
        hunter_hut: [5, 5],
        tavern: [5, 5],
        specialists_hall: [5, 5],
        warehouse: [5, 5],
        warehouse_grocery: [5, 5],
        sawmill: [5, 5],
        mill: [5, 5],
        bakery: [5, 5],
        charcoal_burner_hut: [5, 5],
        copper_smeltery: [5, 5],
        tin_smeltery: [5, 5],
        bronze_smeltery: [5, 5],
        bronze_forge: [5, 5],
        boilermaker_hut: [5, 5],
        pig_farm: [5, 5],
        butcher_shop: [5, 5],
        sausage_factory: [5, 5],
        tannery: [5, 5],
        flax_workshop: [5, 5],
        spinning_workshop: [5, 5],
        paper_factory: [5, 5],
        book_workshop: [5, 5],
        armor_workshop: [5, 5],
        bronze_weapons_workshop: [5, 5],
        carpenter_shop: [5, 5],
        carpenter_shop_v2: [5, 5],
        pottery_shop: [5, 5],
        universal_workshop: [5, 5],
        townhall: [6, 9],
        builder_hut: [5, 5],
        wheat_field: [2, 2],
        flax_field: [2, 2],
        farm: [5, 5],
        well: [2, 2]
    },
    /** Время работы строителя на улучшение существующего здания (после доставки материалов), мс */
    /** Запасной вариант, если в каталоге уровней (БД) нет upgrade_work_ms для целевого уровня. */
    BUILDING_UPGRADE_WORK_MS: 12 * 60 * 1000,

    // Строительство: требования и время постройки (мс)
    BUILDING_CONSTRUCTION: {
        lumberjack_hut: { materials: { wood: 5 }, buildTimeMs: 20 * 60 * 1000 },
        oak_lumberjack_hut: { materials: { wood: 10, planks: 10 }, buildTimeMs: 20 * 60 * 1000 },
        drovosek_hut: { materials: { wood: 10, planks: 10 }, buildTimeMs: 20 * 60 * 1000 },
        lumberjack_hut_oak: { materials: { wood: 10, planks: 10 }, buildTimeMs: 20 * 60 * 1000 },
        forester_hut: { materials: { wood: 5 }, buildTimeMs: 25 * 60 * 1000 },
        forester_hut_oak: { materials: { wood: 10, planks: 8 }, buildTimeMs: 25 * 60 * 1000 },
        fisher_hut: { materials: { wood: 6, planks: 6, stone: 5, furniture: 5 }, buildTimeMs: 20 * 60 * 1000 },
        hunter_hut: { materials: { wood: 6, planks: 6, stone: 5, furniture: 5 }, buildTimeMs: 20 * 60 * 1000 },
        tavern: { materials: { wood: 7, planks: 7, stone: 6, furniture: 6 }, buildTimeMs: 30 * 60 * 1000 },
        specialists_hall: { materials: { wood: 6, planks: 6, furniture: 6 }, buildTimeMs: 35 * 60 * 1000 },
        warehouse_grocery: { materials: { wood: 5 }, buildTimeMs: 20 * 60 * 1000 },
        sawmill: { materials: { wood: 5 }, buildTimeMs: 60 * 60 * 1000 },
        mill: {
            materials: {
                wood: 10,
                sand: 10,
                clay: 10,
                stone: 10,
                planks: 20,
                furniture: 10,
                roof_tiles: 10
            },
            buildTimeMs: 30 * 60 * 1000
        },
        bakery: {
            materials: {
                wood: 10,
                sand: 10,
                clay: 10,
                stone: 10,
                planks: 15,
                furniture: 10,
                roof_tiles: 10
            },
            buildTimeMs: 30 * 60 * 1000
        },
        charcoal_burner_hut: {
            materials: {
                wood: 10,
                planks: 10,
                stone: 10,
                sand: 10,
                clay: 10,
                roof_tiles: 10,
                furniture: 5
            },
            buildTimeMs: 30 * 60 * 1000
        },
        copper_smeltery: {
            materials: {
                wood: 5,
                planks: 8,
                stone: 8,
                sand: 6,
                clay: 6,
                roof_tiles: 7,
                furniture: 7
            },
            buildTimeMs: 30 * 60 * 1000
        },
        tin_smeltery: {
            materials: {
                wood: 5,
                planks: 8,
                stone: 8,
                sand: 6,
                clay: 6,
                roof_tiles: 7,
                furniture: 7
            },
            buildTimeMs: 30 * 60 * 1000
        },
        bronze_smeltery: {
            materials: {
                wood: 5,
                planks: 8,
                stone: 8,
                sand: 6,
                clay: 6,
                roof_tiles: 7,
                furniture: 7
            },
            buildTimeMs: 30 * 60 * 1000
        },
        boilermaker_hut: {
            materials: {
                wood: 10,
                planks: 10,
                stone: 10,
                sand: 10,
                clay: 10,
                roof_tiles: 10,
                furniture: 10
            },
            buildTimeMs: 30 * 60 * 1000
        },
        pig_farm: {
            materials: {
                wood: 10,
                sand: 10,
                clay: 10,
                stone: 10,
                planks: 15,
                furniture: 20,
                roof_tiles: 15
            },
            buildTimeMs: 30 * 60 * 1000
        },
        butcher_shop: {
            materials: {
                wood: 10,
                sand: 10,
                clay: 10,
                stone: 10,
                planks: 15,
                furniture: 10,
                roof_tiles: 10
            },
            buildTimeMs: 30 * 60 * 1000
        },
        sausage_factory: {
            materials: {
                wood: 10,
                sand: 10,
                clay: 10,
                stone: 10,
                planks: 15,
                furniture: 10,
                roof_tiles: 10
            },
            buildTimeMs: 30 * 60 * 1000
        },
        tannery: {
            materials: {
                wood: 10,
                sand: 10,
                clay: 10,
                stone: 10,
                planks: 15,
                furniture: 20,
                roof_tiles: 10
            },
            buildTimeMs: 30 * 60 * 1000
        },
        flax_workshop: {
            materials: {
                wood: 10,
                sand: 10,
                clay: 10,
                stone: 10,
                planks: 15,
                furniture: 10,
                roof_tiles: 10
            },
            buildTimeMs: 30 * 60 * 1000
        },
        spinning_workshop: {
            materials: {
                wood: 10,
                sand: 10,
                clay: 10,
                stone: 10,
                planks: 15,
                furniture: 10,
                roof_tiles: 10
            },
            buildTimeMs: 30 * 60 * 1000
        },
        paper_factory: {
            materials: {
                wood: 5,
                planks: 8,
                stone: 8,
                sand: 6,
                clay: 6,
                roof_tiles: 7,
                furniture: 8
            },
            buildTimeMs: 30 * 60 * 1000
        },
        book_workshop: {
            materials: {
                wood: 10,
                planks: 10,
                stone: 10,
                sand: 10,
                clay: 10,
                roof_tiles: 10,
                furniture: 10
            },
            buildTimeMs: 30 * 60 * 1000
        },
        armor_workshop: {
            materials: {
                wood: 10,
                sand: 10,
                clay: 10,
                stone: 10,
                planks: 15,
                furniture: 20,
                roof_tiles: 10
            },
            buildTimeMs: 30 * 60 * 1000
        },
        bronze_forge: {
            materials: {
                wood: 10,
                sand: 10,
                clay: 10,
                stone: 10,
                planks: 15,
                furniture: 20,
                roof_tiles: 10,
                work_tools: 5
            },
            buildTimeMs: 30 * 60 * 1000
        },
        bronze_weapons_workshop: {
            materials: {
                wood: 10,
                sand: 10,
                clay: 10,
                stone: 10,
                planks: 15,
                furniture: 20,
                roof_tiles: 10,
                work_tools: 10
            },
            buildTimeMs: 30 * 60 * 1000
        },
        carpenter_shop: { materials: { wood: 5, planks: 5 }, buildTimeMs: 60 * 60 * 1000 },
        carpenter_shop_v2: { materials: { wood: 5 }, buildTimeMs: 60 * 60 * 1000 },
        pottery_shop: { materials: { wood: 7, planks: 7, stone: 7, furniture: 6 }, buildTimeMs: 60 * 60 * 1000 },
        universal_workshop: {
            materials: { sand: 5, clay: 5, stone: 5, wood: 6, planks: 6, roof_tiles: 5 },
            buildTimeMs: 35 * 60 * 1000
        },
        warehouse_small: { materials: { wood: 6, planks: 6, furniture: 6 }, buildTimeMs: 20 * 60 * 1000 },
        warehouse_furniture: { materials: { wood: 5 }, buildTimeMs: 20 * 60 * 1000 },
        warehouse_large: { materials: { wood: 5 }, buildTimeMs: 60 * 60 * 1000 },
        builder_hut: { materials: { wood: 8, planks: 8, furniture: 6 }, buildTimeMs: 25 * 60 * 1000 },
        townhall: { materials: { wood: 5 }, buildTimeMs: 60 * 60 * 1000 },
        sand_quarry: { materials: { wood: 5, planks: 5, furniture: 5 }, buildTimeMs: 20 * 60 * 1000 },
        sand_digger_hut: { materials: { wood: 7, planks: 7, stone: 6, furniture: 6 }, buildTimeMs: 20 * 60 * 1000 },
        clay_quarry: { materials: { wood: 5, planks: 5, furniture: 5 }, buildTimeMs: 20 * 60 * 1000 },
        clay_miner_hut: { materials: { wood: 7, planks: 7, stone: 6, furniture: 7 }, buildTimeMs: 20 * 60 * 1000 },
        stone_quarry: { materials: { wood: 5, planks: 5, furniture: 5 }, buildTimeMs: 20 * 60 * 1000 },
        stone_mason_hut: { materials: { wood: 6, planks: 6, furniture: 6 }, buildTimeMs: 20 * 60 * 1000 },
        wheat_field: {
            materials: { planks: 8, sand: 6, clay: 6, stone: 5 },
            buildTimeMs: 5 * 60 * 1000
        },
        flax_field: {
            materials: { planks: 10, sand: 10, clay: 10, stone: 5 },
            buildTimeMs: 5 * 60 * 1000
        },
        farm: {
            materials: { wood: 6, sand: 6, clay: 6, stone: 6, planks: 8, furniture: 7, roof_tiles: 6 },
            buildTimeMs: 25 * 60 * 1000
        },
        well: { materials: { stone: 5 }, buildTimeMs: 5 * 60 * 1000 },
        copper_mine: {
            materials: { wood: 6, planks: 6, stone: 5, sand: 5, clay: 5, roof_tiles: 6, furniture: 5 },
            buildTimeMs: 25 * 60 * 1000
        },
        tin_mine: {
            materials: { wood: 6, planks: 6, stone: 5, sand: 5, clay: 5, roof_tiles: 6, furniture: 5 },
            buildTimeMs: 25 * 60 * 1000
        },
        residential_house: {
            materials: { wood: 7, sand: 7, clay: 5, stone: 5, planks: 7, furniture: 6, roof_tiles: 6 },
            buildTimeMs: 30 * 60 * 1000
        }
    },
    /** Дом строителя: максимум на карте (готовые + стройки). Меняется по ходу игры — правьте MAX_COUNT. */
    BUILDER_HUT: {
        MAX_COUNT: 2,
    },
    /** Минимальный зазор между следами зданий при постановке (тайлов с каждой стороны AABB; 2 = между следами ≥2 свободных тайла). */
    BUILDING_PLACEMENT_CLEARANCE_TILES: 2,
    /**
     * Навигация по слою biomes.json (вода, лес, горы, песок/пляж).
     * Стоимость клетки в A* и множитель скорости moveTowards для песка.
     */
    NAV_TERRAIN: {
        BLOCKED_BIOMES: ['water', 'forest', 'mountain'],
        SAND_BIOMES: ['beach', 'sand'],
        SAND_MOVE_COST: 2,
        NORMAL_MOVE_COST: 1,
    },
    /**
     * Миссии геолога: координаты залежей после миссии (как стартовые addSandDeposit / addClayDeposit / addStoneDeposit в game.js).
     * Длительности синхронизированы с API (www-api/config/routes.php).
     */
    GEOLOGIST_MISSIONS: {
        find_sand: { durationMs: 10 * 60 * 1000, deposit: { type: 'sand_deposit', x: 5060, y: 1350 } },
        find_clay: { durationMs: 12 * 60 * 1000, deposit: { type: 'clay_deposit', x: 5380, y: 2750 } },
        find_stone: { durationMs: 15 * 60 * 1000, deposit: { type: 'stone_deposit', x: 4980, y: 1750 } },
        find_copper: { durationMs: 20 * 60 * 1000 },
        find_tin: { durationMs: 25 * 60 * 1000 },
    },
    /**
     * Скрытые залежи: не на карте до миссии геолога. regionKey — для фильтра по открытым регионам (см. enrichHiddenDepositPoolsWithRegionKeys).
     */
    HIDDEN_DEPOSIT_POOLS: {
        copper: [
            { x: 4985, y: 2055, regionKey: '0,1' },
            { x: 5590, y: 3143, regionKey: '0,1' },
        ],
        tin: [{ x: 5165, y: 2765, regionKey: '0,1' }],
    },
    /**
     * Лимит открываемых геологом залежей: ceil(открытые_регионы / всего_регионов × размер_пула), не ниже minDiscoverable.
     */
    GEOLOGIST_DEPOSIT_DISCOVERY: {
        copper: { minDiscoverable: 1 },
        tin: { minDiscoverable: 1 },
    },
};

function getMaxBuilderHutsLimit() {
    const m = typeof CONFIG !== 'undefined' && CONFIG.BUILDER_HUT && CONFIG.BUILDER_HUT.MAX_COUNT;
    return Number.isFinite(m) && m >= 0 ? Math.floor(m) : 2;
}

function countBuilderHutsOnMap() {
    if (typeof buildings === 'undefined' || !Array.isArray(buildings)) return 0;
    let n = 0;
    for (let i = 0; i < buildings.length; i++) {
        if (buildings[i] && buildings[i].type === 'builder_hut') n++;
    }
    return n;
}

function getBuildingPlacementClearanceTiles() {
    const g = typeof CONFIG !== 'undefined' && CONFIG.BUILDING_PLACEMENT_CLEARANCE_TILES;
    return Number.isFinite(g) && g >= 0 ? Math.floor(g) : 2;
}
