# Рабочие циклы персонажей

Краткое описание того, как в игре устроен цикл каждого типа работника (по логике в `www/js/`). Времена этапов задаются в `config.js` (`LUMBERJACK`, `WORKER`, `CARPENTER`, `CARPENTER_SHOP`, `CARPENTER_SHOP_V2` и т.д.).

---

## 1. Лесоруб (`Lumberjack`, дом — `LumberjackHut`)

Ресурс в домике: `harvestResourceType` (обычно `wood` или `wood_oak` у варианта «дуб»).

**Состояния и переходы:**

1. **preparing** — пауза подготовки. По окончании: если в домике **нет места** под следующую порцию добычи (`дерево на складе + harvestAmount ≤ вместимость`) → **idle** (флаг «простой из‑за полного склада»). Иначе поиск ближайшего подходящего леса → **going_to_forest** или **idle** (леса нет).
2. **going_to_forest** — путь к лесу. Если склад снова переполнен по правилу выше → сброс пути, **returning** (домой без дров). Если лес пропал → **preparing**.
3. **searching_tree** — короткий поиск у леса. При отсутствии места на складе → **returning**. Иначе выбор дерева → **chopping** или **preparing** (лес пуст).
4. **chopping** — рубка. Перед снятием дров проверка места на складе; если нет → **returning** без рубки. Иначе `harvest` у леса → **returning** с грузом.
5. **returning** — путь к дому (скорость снижается с грузом).
6. **storing** — выгрузка в домик. Если дом полон и груз ещё в руках — ждёт у дома, таймер сбрасывается, груз не теряется. Если выгрузка без груза и склад полон → **idle** с флагом полного склада; если есть место → **preparing**.
7. **idle** — ожидание. Если есть груз (аномалия) → **storing**. Если склад **не** полон → **preparing**. Длительный простой при накопленном «рабочем времени» может перевести в **resting**.
8. **resting** — перерыв после длительной работы. Если раньше простаивал из‑за полного склада и место освободилось — перерыв **прерывается**, сразу **preparing**. Иначе по таймеру конца перерыва → **preparing**.

**Складские задачи:** домик периодически ставит в очередь `collect_wood` / `collect_wood_oak` — их забирают **работники склада**.

---

## 2. Добытчик песка (`SandDigger`, дом — `SandDiggerHut`)

Аналогично лесорубу, но источник — только `sand_quarry`, ресурс в домике — `sand`.

Цикл тех же состояний: **preparing** → **going_to_quarry** → **digging_ready** → **digging** → **returning** → **storing** → снова **preparing** / **idle** / **resting**.

Те же правила: не идёт в карьер и не копает, если в домике нет места под следующую порцию; при полной выгрузке ждёт у дома; **idle**/**resting** с учётом полного склада и прерывания отдыха при разгрузке дома носильщиком.

**Складские задачи:** домик ставит `collect_sand`.

---

## 3. Работник склада (`Worker`, привязан к `Warehouse`)

Работает **по задачам** из глобальной очереди (`GlobalTaskQueue`). Задачу назначает склад (`assignTask`) — состояние сразу **preparing**.

**Общая схема:** **preparing** → (ветка по типу задачи) → движение / сбор / доставка → **returning_home** → сдача груза на склад (если нёс) → `completeTask` → **idle**.

**Типы задач и ветки:**

| Тип задачи | Кратко |
|------------|--------|
| `deliver_wood` | После подготовки: **taking_from_storage** (1 дерево) → **going_to_target** (лесопилка) → **delivering** |
| `deliver_wood_carpenter` / `deliver_planks_carpenter` | Со своего склада → в столярную |
| `deliver_build_material` | Со своего склада (`productType` — материал) → на стройплощадку, увеличивает `construction.delivered` |
| `collect_wood` / `collect_wood_oak` | **going_to_source** (лесоруб) → **collecting** → если на складе есть место под этот тип дерева, забирает 1 ед. → **returning_home** с грузом |
| `collect_planks` | Аналогично с лесопилки |
| `collect_sand` | С домика добытчика песка |
| `collect_product` | Со столярной v1 (стол/стул/табурет) или v2 (`furniture` / `wooden_tableware`) — если на складе есть место под ключ хранения (`collectProductStorageKey`) |

Если на складе **нет** ресурса для выдачи или **нет места** под привоз — задача снимается (`release`), работник возвращается домой.

**idle:** при необходимости идёт к точке «дома» на территории склада.

---

## 4. Плотник лесопилки (`Carpenter`, здание `Sawmill`)

Физически «привязан» к позиции лесопилки, без путей по карте.

**Цикл:**

1. **idle** — начинает работу, если есть ≥1 дерева и под доски есть место (запас досок не выше вместимости минус 2 за один цикл переработки).
2. **preparing** — таймер; при необходимости отдыха может перейти в **resting**, иначе списывает 1 дерево → **working**.
3. **working** — таймер пиления → **storing**.
4. **storing** — короткая пауза → добавляет **2 доски** → **idle**.
5. **resting** — перерыв по таймеру → **idle**, сброс накопленного рабочего времени.

---

## 5. Столярные мастерские

### 5.1. Столяр v1 (`CarpenterWorker`, здание `CarpenterShop`)

Файл: `www/js/workers/CarpenterWorker.js`. Конфиг: `CONFIG.CARPENTER_SHOP`.

Тоже на месте мастерской, цикл из очереди изделий (`getHighestPriorityProduct`).

1. **idle** — при накопленной усталости может сразу уйти в **resting**; иначе при наличии заказа → **preparing** с `currentProduct`.
2. **preparing** — таймер; либо **resting**, либо списание `wood` и `planks` по рецепту; при успехе → **working**, при нехватке ресурсов → **idle**.
3. **working** — длительность `currentProduct.workTime` → **storing**.
4. **storing** — 5 с → добавление готового изделия на склад мастерской (ключи `tables` / `chairs` / `stools`) → **idle**.
5. **resting** — перерыв → **idle**.

Пополнение сырьём и вывоз готовой мебели — через задачи работников склада.

### 5.2. Столяр v2 (`CarpenterWorkerV2`, здание `CarpenterShopV2`)

Файл: `www/js/workers/CarpenterWorkerV2.js` (отдельный класс, не общий с v1). Конфиг: `CONFIG.CARPENTER_SHOP_V2`.

Состояния и фазы **те же**, что у v1 (**idle** → **preparing** → **working** → **storing** → **idle** / **resting**), но:

- в мастерской v2 две линейки: **мебель** (`furniture`) и **деревянные столовые приборы** (`wooden_tableware`), обе по **1 wood + 1 planks → 1** ед. продукции; баланс **~50/50** задаётся приоритетом в `CarpenterShopV2.calculateProductPriority` / `getHighestPriorityProduct`;
- время изготовления одной единицы — `CARPENTER_SHOP_V2.PRODUCT_WORK_TIME` (подготовка/смена/отдых — те же идеи, что у v1: `PREPARE_TIME`, `WORK_DURATION`, `BREAK_TIME`).

Готовая продукция кладётся в `storage` мастерской под ключами **без** суффикса `s` (`furniture`, `wooden_tableware`). Сбор на общий склад — `collect_product` с соответствующим `productType` (см. `collectProductStorageKey` в `www/js/tasks/Task.js`).

Спрайт персонажа в `www/js/ui/CharacterSprites.js`: kind **`carpenter_shop_v2`** (пока те же кадры, что у `carpenter_shop`).

---

## 6. Строитель (`Builder`, здание `BuilderHut`)

Ищет в очереди задачи **`build_structure`** по стройплощадкам, у которых уже довезены материалы (`construction.status` ведёт к этапу стройки).

1. **idle** — взять ближайшую подходящую задачу, выставить `in_progress`, у объекта `construction.status = 'building'`, проставить время старта → **going_to_site**.
2. **going_to_site** — путь к стройплощадке → **building**.
3. **building** — если строитель в радиусе площадки, копится `progressMs` до `buildTimeMs`; по завершении — `construction.status = 'done'`, задача стройки закрывается, вызывается `finalizeConstructionBuilding` → **resting**. Если ушёл с площадки — снова **going_to_site**.
4. **resting** — 5 минут игрового времени → **returning_home**.
5. **returning_home** — путь в дом строителей → **idle**.

---

## 7. Грузчик строителя (`BuilderHauler`, тот же `BuilderHut`)

Работает **только** с задачами **`deliver_build_material`**.

1. **idle** — взять ожидающую задачу доставки, назначить себе → **going_to_source**.
2. **going_to_source** — найти склад с нужным `productType`, дойти, забрать 1 ед. → **going_to_target**.
3. **going_to_target** — дойти до стройплощадки, увеличить `construction.delivered`, при полном комплекте материалов выставить `ready_to_build`, завершить задачу → **returning_home**.
4. **returning_home** — к дому строителей → **idle**.

Если материала на складах нет или задача некорректна — задача снимается, возврат домой.

---

## Сводная таблица

| Работник | Файл(ы) | Привязка | Триггер работы |
|----------|---------|----------|----------------|
| Лесоруб | `workers/Lumberjack.js` | Дом лесоруба | Лес + место в домике |
| Добытчик песка | `workers/SandDigger.js` | Дом пескокопателя | Карьер + место в домике |
| Работник склада | `workers/Worker.js` | Склад | Очередь задач склада |
| Плотник | `workers/Carpenter.js` | Лесопилка | Дерево + место под доски |
| Столяр (v1) | `workers/CarpenterWorker.js` | `CarpenterShop` | Очередь стул/стол/табурет + сырьё |
| Столяр (v2) | `workers/CarpenterWorkerV2.js` | `CarpenterShopV2` | Мебель + столовые приборы (1w+1p), баланс ~50/50 |
| Строитель | `workers/Builder.js` | Дом строителей | `build_structure` |
| Грузчик строителя | `workers/BuilderHauler.js` | Дом строителей | `deliver_build_material` |

---

## Поток стройки (связь ролей)

```mermaid
flowchart LR
  WH[Склады] -->|deliver_build_material| BH[Грузчик строителя]
  BH --> CS[Стройплощадка]
  CS -->|материалы готовы| B[Строитель]
  B -->|build_time| DONE[Готовое здание]
```

Детальнее про задачи и очередь см. `TASK-SYSTEM.md`.
