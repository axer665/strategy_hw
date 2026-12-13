# Здания и работники (economic)

Документ собран по текущей реализации клиента в `www/js/*`. Размеры и стоимости стройки — из `CONFIG.BUILDING_TILES` и `CONFIG.BUILDING_CONSTRUCTION` в `www/js/core/config.js`.

Полный перечень кодов ресурсов (склады, задачи, особые предметы): **[RESOURCES.md](./RESOURCES.md)**.

## Единицы измерения

- **Размер здания**: в **тайлах** сетки навигации `[ширина × высота]` (как в `BUILDING_TILES`: первое число — ширина, второе — высота).
- **Хранилища**: количество единиц ресурса в `storage` конкретного здания.
- **Время**: миллисекунды (как в `CONFIG.*`), если не указано иное.

## Грейд и UI «Постройки»

- В игре кнопка **«Постройки»** справа от канваса открывает окно с вкладками **Грейд I … VI** (значения 1…6).
- В какой вкладке показывается тип здания, задаётся полем **`grade`** в таблице БД **`building_level_row`** (допустимо 1…6). Для UI берётся грейд со **строки уровня 1** для соответствующего `building_type` (коды складов `warehouse_*` в каталоге сводятся к типу `warehouse`).
- Типы без строки в `building_level_row` отображаются во **вкладке I** (грейд по умолчанию 1). **`wheat_field`** и **`farm`** заданы во **вкладке II** (`011_farm_wheat_grade2.sql`).
- Миграция: `postgres-init/010_building_grade.sql`. На уже существующей БД без пересоздания volume выполните те же `ALTER`/`UPDATE` вручную.

## Сводная таблица зданий

| Код (type) | Название в UI (пример) | Размер | Назначение |
|---|---|---:|---|
| `forest` | Лес | 1×1 | Запас древесины **wood** для лесоруба. |
| `oak_forest` | Дубовый лес | 1×1 | Запас **wood_oak**. |
| `fish_school` | Косяк рыбы | 1×1 | Запас **fish** для рыбака. |
| `wild_animals` | Дикие животные | 1×1 | «Туши» для охотника (**meat** / **hides**). |
| `sand_deposit` | Месторождение песка | 1×1 | Тайл песка; основа для карьера. |
| `sand_quarry` | Песчаный карьер | 2×2 | Запас **sand** (строится на тайле песка). |
| `sand_digger_hut` | Дом пескокопателя | 4×4 | Добыча песка из карьера → склад дома → **collect_sand**. |
| `clay_deposit` | Месторождение глины | 1×1 | Тайл глины. |
| `clay_quarry` | Глиняный карьер | 2×2 | Запас **clay**. |
| `clay_miner_hut` | Дом глиномеса | 4×4 | Добыча **clay** → **collect_clay**. |
| `stone_deposit` | Месторождение камня | 1×1 | Тайл камня. |
| `stone_quarry` | Каменоломня | 2×2 | Запас сырого камня для каменотёса. |
| `stone_mason_hut` | Дом каменотёса | 4×4 | Переработка в **stone** (блоки) → **collect_stone**. |
| `lumberjack_hut` | Дом лесоруба | 4×4 | **wood** с леса → **collect_wood**. |
| `lumberjack_hut_oak` | Дом лесоруба (дуб) | 4×4 | **wood_oak** → **collect_wood_oak**. |
| `fisher_hut` | Дом рыбака | 4×4 | **fish** с косяка → **collect_fish**; опционально особые предметы по уровню (БД). |
| `hunter_hut` | Дом охотника | 4×4 | **meat** / **hides** → **collect_meat** / **collect_hides**. |
| `wheat_field` | Пшеничное поле | 2×2 | Запас **wheat** для фермера. |
| `farm` | Ферма | 2×3 | **wheat** с полей → **collect_wheat**. |
| `well` | Колодец | 1×1 | Вода (**water**), сбор задачей **collect_water**. |
| `sawmill` | Лесопилка | 4×4 | **wood → planks**; **deliver_wood**, **collect_planks**. |
| `carpenter_shop` | Столярная | 6×6 | Мебель из **wood/planks**; **deliver_wood_carpenter**, **deliver_planks_carpenter**, **collect_product** (table/chair/stool). |
| `carpenter_shop_v2` | Столярная мастерская v2 | 6×6 | **furniture** / **wooden_tableware** (по 1w+1p, ~50/50); те же доставки сырья, что и у v1; **collect_product** с типами `furniture` / `wooden_tableware`. Работник: **`CarpenterWorkerV2`**. |
| `pottery_shop` | Гончарная мастерская | 3×2 | **clay → roof_tiles / clay_wares** (~50/50); **deliver_clay_pottery**, **collect_product** (roof_tile/clay_ware). |
| `warehouse` | Склад | 4×6 | Логистика; варианты через `warehouseType` (SMALL / LARGE / FURNITURE / GROCERY). |
| `townhall` | Ратуша | 7×12 | Одна на карту; без производственной логики. |
| `builder_hut` | Дом строителя | 4×4 | Строительство после доставки материалов; отдельные задачи **deliver_build_material**, **build_structure** / **upgrade_structure**. |

Коды размещения в режиме стройки могут отличаться от `type` (например, `warehouse_small` → здание с `type === 'warehouse'`).

---

## Ресурсы на карте (тайлы / поля)

### `forest`, `oak_forest`

- **Размер**: 1×1 (`BUILDING_TILES`).
- **Запас**: до `CONFIG.FOREST.WOOD_CAPACITY` (обычный лес) или `OAK_WOOD_CAPACITY` (дуб).
- **Точки деревьев**: при размере тайла 1×1 генерируется **1** точка в `trees`; у более крупной площади было бы до 10 (см. `Forest.generateTrees`).
- **Работники**: нет.

### `fish_school`, `wild_animals`

- **Размер**: 1×1.
- **Запас**: `CONFIG.FISH_SCHOOL.CAPACITY` / `CONFIG.WILD_ANIMALS.CAPACITY`.
- **Работники**: нет (источник для `fisher_hut` / `hunter_hut`).

### `sand_deposit`, `clay_deposit`, `stone_deposit`

- **Размер**: 1×1.
- **Запас**: см. `CONFIG.*_DEPOSIT.CAPACITY` (обычно 80).
- Используются как опора для карьера 2×2 и для добычи.

### `sand_quarry`, `clay_quarry`, `stone_quarry`

- **Размер**: 2×2.
- **Стройка**: материалы в `BUILDING_CONSTRUCTION`; запас переносится с разобранного тайла месторождения.
- **Работники**: нет (поле ресурса для хижин добычи).

### `wheat_field`

- **Размер**: 2×2.
- **Запас**: `CONFIG.WHEAT_FIELD.WHEAT_CAPACITY`.
- **Работники**: нет (цель для фермера на `farm`).

### `well`

- **Размер**: 1×1.
- **Ресурс**: **water** (`currentResource` / `maxResource` из `CONFIG.WELL`).
- Задачи: **collect_water** при наличии запаса и логике колодца.

---

## Дома добычи и переработки

### `lumberjack_hut`, `lumberjack_hut_oak`

- **Размер**: 4×4.
- **Склад хижины**: `CONFIG.LUMBERJACK.STORAGE_CAPACITY` (4 ед.) для `wood` или `wood_oak`.
- **Задачи**: при `>= 1` ресурса — раз в ~15 с — `collect_wood` или `collect_wood_oak`.
- **Работник**: **Лесоруб** (`Lumberjack`).

### `fisher_hut`

- **Размер**: 4×4.
- **Склад**: `CONFIG.FISHER.STORAGE_CAPACITY` (4) для **fish**; доп. слоты из каталога уровней (особые предметы, крафт по UI).
- **Задачи**: **collect_fish** (~15 с при наличии рыбы).
- **Работник**: **Рыбак** (`Fisher`).

### `hunter_hut`

- **Размер**: 4×4.
- **Склад**: **meat** / **hides** — ёмкости `CONFIG.HUNTER_HUT`.
- **Задачи**: **collect_meat**, **collect_hides** (отдельные интервалы в хижине).
- **Работник**: **Охотник** (`Hunter`); после добычи — разделка (`BUTCHER_TIME_MS`), отдых.

### `sand_digger_hut`, `clay_miner_hut`, `stone_mason_hut`

- **Размер**: 4×4.
- **Склад дома**: по **10** ед. (`CONFIG.SAND_DIGGER_HUT` / `CLAY_MINER_HUT` / `STONEMASON_HUT`): в доме копится **sand**, **clay** или **stone** (у каменотёса в хижине — уже **каменные блоки** после фазы обработки добытого из карьера).
- **Задачи**: **collect_sand**, **collect_clay**, **collect_stone**.
- У глиномеса и каменотёса после приноса сырья в дом — фаза обработки (`CONFIG.CLAY_MINER` / `STONEMASON`), затем короткая пауза.
- **Работники**: **SandDigger**, **ClayMiner**, **Stonemason**.

### `farm`

- **Размер**: 2×3.
- **Склад пшеницы**: `CONFIG.FARM.STORAGE_CAPACITY` (10).
- **Задачи**: **collect_wheat** при наличии урожая.
- **Работник**: **Фермер** (`Farmer`), цикл в духе лесоруба (`CONFIG.FARM`).

---

## Цепочка дерева

### `sawmill` — Лесопилка

- **Размер**: 4×4.
- **Хранилище**: `wood` — `SAWMILL.WOOD_CAPACITY` (4); `planks` — `PLANK_CAPACITY` (8).
- **Задачи**: **deliver_wood** (если не полно дерево); **collect_planks** (если есть доски).
- **Производство**: 1 **wood** → 2 **planks** (плотник `Carpenter` на лесопилке).
- **Работник**: **Плотник** (`Carpenter`).

### `carpenter_shop` — Столярная

- **Размер**: 6×6.
- **Хранилище** (см. `CONFIG.CARPENTER_SHOP`): wood 3, planks 5, tables 2, chairs 3, stools 3.
- **Задачи**: **deliver_wood_carpenter**, **deliver_planks_carpenter**; **collect_product** (типы `table`, `chair`, `stool` → на складе ключи `tables` и т.д.).
- **Производство**: столяр (`CarpenterWorker`) по очереди приоритетов; рецепты: stool 1w+1p, chair 1w+2p, table 2w+2p; тайминги `*_WORK_TIME`, отдых `WORK_DURATION` / `BREAK_TIME`.

### `carpenter_shop_v2` — Столярная мастерская v2

- **Размер**: 6×6; **грейд и уровни** в БД — копия `carpenter_shop` (миграция `021_carpenter_shop_v2_building_levels.sql`).
- **Хранилище** (`CONFIG.CARPENTER_SHOP_V2`): wood 5, planks 5, **furniture** 5, **wooden_tableware** 5.
- **Задачи**: те же, что у v1, для сырья — **deliver_wood_carpenter**, **deliver_planks_carpenter**; на склад поселения — **collect_product** с `productType` **furniture** или **wooden_tableware** (ключи на складе без суффикса `s`, см. `collectProductStorageKey` в `Task.js`).
- **Производство**: отдельный работник **`CarpenterWorkerV2`** (`CarpenterWorkerV2.js`); у здания поле всё ещё **`carpenter`** (совместимость с UI/снапшотом). Две линейки: по 1 **wood** + 1 **planks** → 1 **furniture** или 1 **wooden_tableware**; целевой баланс **~50/50** в логике `CarpenterShopV2`.

---

## Гончарная

### `pottery_shop`

- **Размер**: 3×2.
- **Стройка** (пример): wood 5, planks 5, clay 10; время как у столярной в `BUILDING_CONSTRUCTION`.
- **Хранилище** (`CONFIG.POTTERY_SHOP`): **clay** 10, **roof_tiles** 10, **clay_wares** 10.
- **Задачи**: **deliver_clay_pottery**; **collect_product** с `productType` **roof_tile** и **clay_ware** (на складе — `roof_tiles`, `clay_wares`).
- **Производство**: **гончар** (`PotteryWorker`) — цикл как у столяра; 1 **clay** за цикл; выбор черепица/посуда по балансу запасов (~50/50); время работы `ROOF_TILE_WORK_TIME` / `CLAY_WARE_WORK_TIME`.

---

## Склады (`warehouse`)

**Размер**: 4×6. Тип задаётся `warehouseType` (`CONFIG.WAREHOUSE_TYPES`).

### Малый (`SMALL`)

- wood 10, wood_oak 10, fish 10, meat 10, hides 10, sand 20, clay 20, stone 20, planks 10, water 10  
- tables/chairs/stools: **0** (классическая мебель сюда не складывается)  
- **furniture** 5, **wooden_tableware** 5 (продукция `carpenter_shop_v2`)  
- roof_tiles 10, clay_wares 10  

### Мебельный (`FURNITURE`)

- water 10, tables 10, chairs 15, stools 20, **furniture** 10, **wooden_tableware** 10, roof_tiles 10, clay_wares 10  
- wood/planks/sand: 0  

### Большой (`LARGE`)

- wood/planks 30, wood_oak 30, fish/meat/hides 30, sand 40, clay 40, stone 40, wheat 40, water 50  
- tables 5, chairs 10, stools 10, **furniture** 5, **wooden_tableware** 5, roof_tiles 15, clay_wares 15  

### Продовольственный (`GROCERY`)

- Только **meat**, **fish**, **water** (шкуры на этот склад не принимаются — см. `Warehouse`).

**Роль**: хранение, очередь `taskQueue`, работники-грузчики.

---

## Инфраструктура

### `townhall`

- **Размер**: 7×12; **не более одного** экземпляра на карте.
- Без производственной логики в текущем клиенте.

### `builder_hut`

- **Размер**: 4×4.
- **Строитель** (`Builder`): строит объекты после этапа доставки материалов.
- **Грузчик** (`BuilderHauler`): в развитии; стройматериалы часто везут складские работники (**deliver_build_material**).

---

## Работники (поведение)

### Лесоруб (`Lumberjack`) — `lumberjack_hut` / `lumberjack_hut_oak`

- Цикл: подготовка → путь к лесу → добыча → склад в хижине.
- Паузы: `LUMBERJACK.WORK_DURATION` / `BREAK_TIME`.
- Результат: +1 **wood** или **wood_oak** в хижину.

### Плотник (`Carpenter`) — `sawmill`

- 1 **wood** → 2 **planks** за `CARPENTER.WORK_TIME` (при месте на доски).
- Паузы: `WORK_DURATION` / `BREAK_TIME`.

### Столяр v1 (`CarpenterWorker`) — `carpenter_shop`

- Очередь продуктов с приоритетами; списание материалов; вывод в склад мастерской.
- Паузы: `CARPENTER_SHOP.WORK_DURATION` / `BREAK_TIME`.

### Столяр v2 (`CarpenterWorkerV2`) — `carpenter_shop_v2`

- Отдельный класс (`CarpenterWorkerV2.js`); тот же каркас состояний, что у v1, но только `CONFIG.CARPENTER_SHOP_V2` и изделия **furniture** / **wooden_tableware**.
- Паузы: `CARPENTER_SHOP_V2.WORK_DURATION` / `BREAK_TIME` и `PRODUCT_WORK_TIME` на единицу.

### Гончар (`PotteryWorker`) — `pottery_shop`

- Как столяр по фазам; потребление 1 **clay**; выпуск **roof_tiles** / **clay_wares**.
- Паузы: `POTTERY_SHOP.WORK_DURATION` / `BREAK_TIME`.

### Рыбак (`Fisher`), охотник (`Hunter`), пескокопатель, глиномес, каменотёс, фермер

- Тайминги и перенос: см. `CONFIG.FISHER`, `HUNTER`, хижины и `FARM` / поля.

### Работник склада (`Worker`) — `warehouse`

Выполняет задачи глобальной очереди (фрагмент; полный список типов — в `Task.js`, `Warehouse.js`, `Worker.js`):

| Задача | Назначение |
|--------|------------|
| `deliver_wood` | Со склада на **sawmill** (1 wood). |
| `deliver_wood_carpenter` / `deliver_planks_carpenter` | На **carpenter_shop** и **carpenter_shop_v2**. |
| `deliver_clay_pottery` | На **pottery_shop** (1 clay). |
| `deliver_build_material` | На стройку / улучшение (материал из дома строителя или логики квеста). |
| `collect_wood`, `collect_wood_oak` | С **lumberjack_hut** (+oak). |
| `collect_planks` | С **sawmill**. |
| `collect_product` | С **carpenter_shop** (table/chair/stool), **carpenter_shop_v2** (`furniture` / `wooden_tableware`) или **pottery_shop** (roof_tile/clay_ware). |
| `collect_fish` | С **fisher_hut**. |
| `collect_meat`, `collect_hides` | С **hunter_hut**. |
| `collect_sand`, `collect_clay`, `collect_stone` | С соответствующих хижин. |
| `collect_wheat` | С **farm**. |
| `collect_water` | С **well**. |

Состояния грузчика (основные): `idle`, `preparing`, `taking_from_storage`, `going_to_source`, `collecting`, `going_to_target`, `delivering`, `returning_home`.

### Строитель (`Builder`), грузчик стройки (`BuilderHauler`)

- Задачи **build_structure**, **upgrade_structure** и сопутствующая логика в `BuilderHut` / очереди.

---

## Уровни зданий

Модификаторы скорости и производства могут подгружаться из API (`buildingLevels.js`, каталог в БД). При отсутствии данных используются множители по умолчанию (1.0).
