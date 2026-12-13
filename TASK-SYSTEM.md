# Система задач: формирование, распределение и выполнение

Этот документ описывает полный жизненный цикл задач в проекте `economic`:
- кто создает задачи;
- как они попадают в глобальную очередь;
- как вычисляется приоритет;
- как задачи назначаются складам и работникам;
- как выполняются и завершаются.

---

## 1) Основные сущности

- `Task` (`www/js/tasks/Task.js`) — единица работы.
- `GlobalTaskQueue` (`www/js/tasks/GlobalTaskQueue.js`) — общая очередь всех задач.
- `Warehouse` (`www/js/tasks/Warehouse.js`) — локальные очереди задач складов + складские работники.
- `Worker` (`www/js/workers/Worker.js`) — складской грузчик, выполняет логистические задачи.
- `BuilderHauler` (`www/js/workers/BuilderHauler.js`) — отдельный грузчик дома строителя, обслуживает только стройматериалы.
- `Builder` (`www/js/workers/Builder.js`) — выполняет задачи строительства (`build_structure`).

---

## 2) Структура и статусы задачи

`Task` содержит:
- `id`, `type`;
- `sourceId`, `targetId`;
- `position`;
- `priority`, `createdAt`, `lastPriorityUpdate`;
- `productType` (для типизированных ресурсов/продукции);
- привязки: `assignedWarehouse`, `assignedWorker`, `assignedWorkerId`;
- `status`.

Статусы:
- `pending` — ожидает назначения;
- `assigned` — назначена складу;
- `in_progress` — выполняется конкретным работником;
- `completed` — завершена (после чего удаляется из очереди).

**Правило «одна задача — один работник»** соблюдается для складской логистики (`Worker` + очередь склада): задача в `in_progress` закреплена за одним исполнителем. **Исключение** — `deliver_build_material`: одна запись в глобальной очереди может обслуживать **несколько** `BuilderHauler` параллельно (см. §8.1).

---

## 3) Где формируются задачи

### 3.1 Производственные здания

- `LumberjackHut`:
  - создает `collect_wood` или `collect_wood_oak`, когда в доме лесоруба накопился ресурс.
- `Sawmill`:
  - создает `deliver_wood`, когда есть место под дерево;
  - создает `collect_planks`, когда накопились доски.
- `CarpenterShop`:
  - создает `deliver_wood_carpenter`, когда не заполнено дерево;
  - создает `deliver_planks_carpenter`, когда не заполнены доски;
  - создает `collect_product` для `table/chair/stool`, когда есть готовая продукция.
- `CarpenterShopV2` — то же по сырью (`deliver_wood_carpenter`, `deliver_planks_carpenter`); `collect_product` с `productType` **furniture** и **wooden_tableware** (по готовности на складе мастерской). Работник здания — `CarpenterWorkerV2`, не `CarpenterWorker`.

### 3.2 Строительство

Логика в `www/js/app/game.js`:
- при постановке стройки создаются задачи `deliver_build_material` **по одному типу материала на стройку**; потребность в единицах хранится в `buildMaterialUnitsRemaining` (не плодятся сотни одинаковых строк в очереди);
- в игровом цикле `reconcileConstructionMaterialTasks()` следит, чтобы суммарно в очереди хватало единиц до полного закрытия потребности;
- когда материалы закрыты, создается `build_structure`.

---

## 4) Дедупликация задач

Ключ задачи формируется в `Task.getKey()`:
- обычные задачи: по сочетанию `type + source + target (+ productType)`;
- **`deliver_build_material`:** ключ `deliver_build_material_${targetId}_${productType}` — **одна** активная задача на пару «стройплощадка + материал»; недостающий объём наращивается полем `buildMaterialUnitsRemaining` (и при необходимости `reconcileConstructionMaterialTasks()`).

`GlobalTaskQueue.addTask()`:
- проверяет наличие ключа в `taskKeys`;
- если ключ уже есть — задача не добавляется;
- иначе задача получает стартовый динамический приоритет и попадает в `tasks`.

---

## 5) Распределение задач (глобальный уровень)

`globalQueue.distributeTasks()` вызывается в `gameLoop` примерно раз в 2 секунды.

Пайплайн:
1. `syncAssignedTasks()` — чинит рассинхрон назначений (пропавший склад, задача не в очереди склада и т.д.).
2. Раз в ~3 секунды `updateTaskPriorities()` пересчитывает приоритеты для `pending/assigned`, а также для `deliver_build_material` в статусе `in_progress` (параллельная доставка).
3. Берутся только `pending`, сортируются по приоритету.
4. Для каждой ищется лучший склад (`findBestWarehouseForTask`).
5. Задача назначается складу (`assignTaskToWarehouse`) и попадает в его `taskQueue`.

Критерии выбора склада:
- склад может хранить нужный ресурс (`canStoreResourceForTask`);
- для задач снабжения у склада реально есть соответствующий ресурс;
- нет похожей задачи в очереди этого склада;
- итоговый `score` = приоритет задачи + расстояние + свободные работники - длина очереди + бонусы специализации/запасов.

---

## 6) Приоритизация (динамическая)

Базовые факторы приоритета:
- близость к складам;
- время ожидания задачи.

Дальше добавляются типоспецифичные коэффициенты:
- `calculateSupplyPriority()` — самый высокий вес для задач снабжения:
  - простои производств;
  - дефицит ресурсов;
  - потребности downstream-цепочки.
- `calculateCollectWoodPriority()`, `calculateCollectPlanksPriority()`, `calculateCollectProductPriority()`:
  - заполняемость источника;
  - риск блокировки производства;
  - баланс продукции по региону (для мебели).

Итог: снабжение производств целенаправленно приоритетнее простого сбора.

---

## 7) Выполнение задач складским работником (`Worker`)

Состояния ключевого цикла:
- `idle` -> `preparing` -> `taking_from_storage` / `going_to_source` ->
- `collecting` / `going_to_target` -> `delivering` -> `returning_home` -> `idle`.

### 7.1 Типы задач, которые выполняет складской `Worker`

- Доставка:
  - `deliver_wood`
  - `deliver_wood_carpenter`
  - `deliver_planks_carpenter`
  - `deliver_build_material` — **не назначается складу**: `Warehouse.canStoreResourceForTask()` для этого типа возвращает `false`, задачу выполняет только `BuilderHauler`.
- Сбор:
  - `collect_wood`
  - `collect_wood_oak`
  - `collect_sand`
  - `collect_planks`
  - `collect_product`

### 7.2 Защитные механизмы

- Нельзя назначить задачу в `in_progress` повторно.
- Если ресурс недоступен при заборе/сборе:
  - `task.release()`;
  - задача возвращается в `pending`;
  - работник возвращается домой.
- При возврате домой:
  - выгружает переносимый ресурс на склад (если нужно);
  - вызывает `globalQueue.completeTask(task.id)`.

---

## 8) Спец-контур стройки

### 8.1 `deliver_build_material`

Главный исполнитель: `BuilderHauler`.

Особенности:
- берет только задачи типа `deliver_build_material`;
- сам выбирает ближайший склад с нужным материалом;
- доставляет на стройплощадку по одной единице за рейс, увеличивая `construction.delivered[mat]`;
- если материалы полностью закрыты, статус стройки становится `ready_to_build`;
- когда `buildMaterialUnitsRemaining` падает до нуля, задача снимается через `globalQueue.completeTask`.

#### Параллельная доставка и нарушение модели «1 задача = 1 работник»

Здесь **намеренно** допускается несколько грузчиков на **одну** запись задачи:

- `buildMaterialUnitsRemaining` — сколько единиц материала ещё нужно довезти (учёт в очереди и в `reconcileConstructionMaterialTasks()`).
- `buildMaterialInFlight` — сколько рейсов сейчас «занято» (грузчик уже взял слот: идёт к складу, несёт груз или возвращается за следующей единицей по той же задаче).

Новый рейс разрешён, если `buildMaterialInFlight < buildMaterialUnitsRemaining`: так несколько `BuilderHauler` могут одновременно нести материал на одну стройку, не дублируя строки в UI.

Методы на `Task` (`www/js/tasks/Task.js`):

- `claimBuildMaterialTrip(worker, hut)` — взять слот рейса, выставить `in_progress`, зарегистрировать `assignedTasks` (id дома строителя, не склада).
- `applyBuildMaterialDeliveredOneUnit(haulerContinuesAnotherTrip)` — после успешной доставки: уменьшить оба счётчика; если тот же грузчик сразу едет за следующей единицей — снова увеличить `buildMaterialInFlight`.
- `releaseBuildMaterialTrip()` — срыв рейса (нет ресурса, нет цели и т.д.): уменьшить `buildMaterialInFlight`; если активных рейсов не осталось, а материал ещё нужен — вернуть задачу в `pending`.

**Важно для диагностики и сейвов:**

- Источник истины по параллелизму — **`buildMaterialInFlight`**, а не `assignedWorker` / `assignedWorkerId`: в объекте задачи может остаться только *последний* назначенный грузчик.
- `GlobalTaskQueue.syncAssignedTasks()` **пропускает** `deliver_build_material`, потому что в `assignedTasks` лежит id **дома строителя** (`BuilderHut`), которого нет в массиве `warehouses` — иначе задача ошибочно сбрасывалась бы как «осиротевшая».
- В снапшоте и offline-симуляторе сохраняется и восстанавливается `buildMaterialInFlight`; при слиянии дублей старых сохранений счётчик сбрасывается в `0` (возможен краткий пересчёт параллелизма до следующих доставок).

### 8.2 `build_structure`

Главный исполнитель: `Builder`.

Логика:
- ищет ближайшую задачу `build_structure`;
- переводит ее в `in_progress`;
- идет к стройке и копит `progressMs`;
- при достижении `buildTimeMs`:
  - отмечает стройку как `done`;
  - завершает соответствующие `build_structure` задачи;
  - вызывает финализацию стройки в готовое здание.

---

## 9) Очередь склада и назначение работникам

`Warehouse.update()`:
- обновляет всех работников;
- периодически сортирует `taskQueue` по приоритету;
- для свободного работника выбирает первую подходящую задачу в статусе `pending/assigned`;
- после успешного `worker.assignTask(task)` удаляет задачу из локальной очереди склада.

Это дает двухуровневую схему:
- глобальная очередь решает **какому складу**;
- склад решает **какому работнику**.

---

## 10) Завершение и удаление задач

`globalQueue.completeTask(taskId)`:
1. снимает связь в `assignedTasks`;
2. ставит `task.complete()`;
3. удаляет задачу из `tasks` и ее ключ из `taskKeys`.

Если выполнение сорвалось (нет ресурса, цель недоступна и т.п.), задача обычно `release()` и возвращается в `pending`, после чего может быть перераспределена.

---

## 11) Наблюдаемость и диагностика

В `game.js` есть UI-диагностика:
- блок глобальной очереди;
- статусы `pending/assigned/in_progress`;
- назначение задач складам/работникам;
- кнопка принудительной синхронизации `forceSync()`;
- проверка дубликатов `globalQueue.validateNoDuplicates()`.

---

## 12) Краткая схема потока

1. Здание/система создает `Task`.
2. `GlobalTaskQueue.addTask()` проверяет дубликат и считает стартовый приоритет.
3. `distributeTasks()` выбирает лучший склад и назначает задачу.
4. Склад кладет задачу в локальную очередь.
5. Свободный работник берет задачу (`in_progress`) и выполняет state-machine.
6. По завершению: `globalQueue.completeTask()`.
7. Если сбой/нехватка ресурса: `release()` -> снова `pending`.

---

## 13) Практическая памятка при добавлении нового task-type

Чтобы новый тип задачи корректно работал, обычно нужно обновить:
- `Task.getDescription()` и при необходимости `Task.getKey()`;
- `GlobalTaskQueue.calculateDynamicTaskPriority()` и/или отдельный метод приоритета;
- `Warehouse.canStoreResourceForTask()` и `getTaskSuitabilityBonus()`;
- `Worker`/`BuilderHauler`/`Builder` (кто реально выполняет этот тип);
- генерацию задач в соответствующем здании;
- snapshot/offline-симулятор (если тип влияет на сохранение/восстановление).

Для **`deliver_build_material`** дополнительно учитывать: `buildMaterialUnitsRemaining`, `buildMaterialInFlight`, методы `claimBuildMaterialTrip` / `applyBuildMaterialDeliveredOneUnit` / `releaseBuildMaterialTrip`, особый случай в `syncAssignedTasks` и сериализацию полей в snapshot/go.

---

## 14) Диаграмма потока (Mermaid)

Ниже — обобщённая схема: от появления задачи до выполнения складским работником. Стройматериалы и `build_structure` идут отдельным контуром (`BuilderHauler` / `Builder`).

```mermaid
flowchart TD
  subgraph Produce["Генерация"]
    B1[Здания: лесопилка / столярная / лесоруб / пескокопатель / стройка]
    B1 --> T[new Task]
  end

  subgraph Global["Глобальная очередь"]
    T --> Add{addTask: ключ уникален?}
    Add -->|нет| Drop[Отбросить]
    Add -->|да| Prio[Рассчитать priority]
    Prio --> Pend[pending]
    Dist[distributeTasks ~каждые 2с]
    Pend --> Dist
    Dist --> Pick[findBestWarehouseForTask]
    Pick --> Assign[assignTaskToWarehouse: pending → assigned]
    Assign --> WQ[Очередь склада taskQueue]
  end

  subgraph WarehouseLocal["Склад"]
    WQ --> Sort[sortTaskQueue по priority]
    Sort --> Idle{Есть idle Worker?}
    Idle -->|да| Take[assignTask → in_progress]
    Take --> Run[Worker: путь → действие → склад / цель]
    Run --> Home[returning_home: сдать ресурс / completeTask]
    Home --> Done[completeTask: задача удалена]
    Idle -->|нет| Wait[Ждать]
  end

  subgraph BuildOnly["Стройка (отдельно)"]
    BH[BuilderHauler: deliver_build_material]
    BR[Builder: build_structure]
  end
```
