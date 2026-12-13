# Уход со вкладки / сворачивание окна и догон симуляции

Документ описывает, как клиент экономической игры сохраняет состояние при потере видимости или фокуса и как после возврата подтягивает актуальное состояние с сервера и **догоняет** игровое время на фронтенде. Реализация разнесена по `www/js/app/game.js`, `www/js/app/wss-sync.js` и связанным модулям (`www/js/app/offline.js`, `www/js/app/snapshot.js`).

---

## 1. Зачем это нужно

Игровой цикл строится на **`requestAnimationFrame`**. Когда вкладка неактивна или окно браузера свёрнуто, браузер обычно **сильно снижает частоту кадров** или **останавливает** `rAF`. Пассивное время в таком режиме **не эквивалентно** тому же интервалу в «живой» симуляции.

Поэтому при возврате нельзя полагаться только на то, что клиент «просто продолжит крутить цикл». Нужно:

1. **Зафиксировать снимок мира** как можно ближе к моменту ухода (чтобы сервер знал последнее согласованное состояние).
2. **После возврата** загрузить с сервера последнее сохранённое состояние и **прогнать симуляцию** на клиенте за время между меткой снапшота и «сейчас» (`runOfflineCatchUpSeconds`).

Это отдельный сценарий от **ручной офлайн-панели** (`offline.js`: выбор интервала и полная симуляция по кнопке), но **механизм догона по секундам** тот же.

---

## 2. Участники и флаги

| Символ / переменная | Где задаётся | Назначение |
|---------------------|--------------|------------|
| `window.__economicGameReadyForSync` | `game.js` после `initGame` и в `finally` у догона | Разрешает WSS отправлять `state` / `save_now` (см. `wss-sync.js` → `isGameReadyForSync()`). На время `reloadEconomicRuntimeAfterTabVisible` сбрасывается в `false`. |
| `window.__economicLastTabHiddenAt` | `visibilitychange` (hidden) и `blur` при `visible` | Метка времени (мс) «ухода» для логики повторного запроса снапшота и порога на `focus`. После завершения `reloadEconomicRuntimeAfterTabVisible` обнуляется в `finally`. |
| `window.__economicTabReturnReloadBusy` | `reloadEconomicRuntimeAfterTabVisible` | Защита от параллельных полных перезагрузок рантайма. |
| `window.__economicReloadAfterAwayTimer` | `scheduleReloadEconomicRuntimeAfterAway` | Debounce ~120 ms на вызов `reloadEconomicRuntimeAfterTabVisible`. |

**Гость без JWT:** если нет `access_token` в `localStorage`, ветка догона через API **не выполняется** (`reloadEconomicRuntimeAfterTabVisible` выходит в начале).

---

## 3. Сохранение на уходе (клиент → сервер)

### 3.1. WebSocket (`www/js/app/wss-sync.js`)

При наличии токена поднимается WSS. Периодически (каждые 3 с) уходит сообщение `state` с снапшотом — это фоновая синхронизация, не тема этого документа.

**Срочное сохранение** — сообщение **`save_now`** с полным `payload` от `buildSnapshot()` (или урезанный fallback, если нет `serializeRuntimeState`).

Условия вызова `saveNowIfReady()`:

- сокет подключён (`connected`);
- `isGameReadyForSync()` === true.

Триггеры:

1. **`document.visibilitychange`**, если **`document.hidden`** (вкладка в фоне, во многих браузерах — и свёрнутое окно, если движок переводит документ в hidden).
2. **`window.blur`**, если **`document.visibilityState === 'visible'`** — запасной путь для окружений (часто **Linux + оконный менеджер**), где при **сворачивании окна** документ **остаётся формально visible**, но фокус с окна уходит. Тогда без этого обработчика **`save_now` не уходил бы**.
3. **`beforeunload`** — при закрытии вкладки/страницы.

### 3.2. Метка времени ухода (`www/js/app/game.js`)

- При **`visibilityState === 'hidden'`** выставляется **`__economicLastTabHiddenAt = Date.now()`**.
- При **`blur`** и одновременно **`visibilityState === 'visible'`** — та же метка (сценарий «свернули окно без смены visibility»).

Эта метка **не заменяет** время на сервере: она нужна клиенту для повторного запроса API и для порога на `focus` (см. ниже).

---

## 4. Почему добавлены `blur` / `focus`

| Ситуация | `document.hidden` / `visibilitychange` | `blur` / `focus` |
|----------|----------------------------------------|------------------|
| Переключение на другую вкладку | Обычно `hidden` → save + метка | `blur` часто следует уже после `hidden`; при `visible` на blur доп. save не мешает |
| Сворачивание окна (зависит от ОС/WM) | Иногда **не** переходит в `hidden` | **`blur` при `visible`** даёт save и метку |
| Возврат после вкладки | `visible` → планируется догон | `focus` может продублировать событие — debounce + busy |
| Возврат после сворачивания без `visible` | События может не быть | **`focus`** с порогом времени запускает догон |

---

## 5. Возврат: догон рантайма

### 5.1. Планировщик `scheduleReloadEconomicRuntimeAfterAway(minAwayMs)`

Вызывается из:

- **`visibilitychange`** при переходе в **`visible`** — с аргументом **`null`** (порог по времени **не** применяется: как только вкладка снова видна, можно догонять).
- **`window.focus`** — с аргументом **`650`** (мс): догон выполняется только если с **`__economicLastTabHiddenAt`** прошло **не меньше ~650 ms**.

**Зачем 650 ms на `focus`:** при кратком снятии фокуса (клик по адресной строке, переключение в DevTools) не нужно каждый раз перезагружать снапшот и гонять догон. Долгое сворачивание окна обычно превышает этот порог.

Внутри планировщика:

- нет токена → выход;
- нет **`__economicLastTabHiddenAt`** → выход (например, первый `focus` при загрузке страницы);
- если передан **`minAwayMs`** и интервал с метки меньше порога → выход;
- иначе **debounce 120 ms** и вызов **`reloadEconomicRuntimeAfterTabVisible()`**.

### 5.2. `reloadEconomicRuntimeAfterTabVisible()` (пошагово)

1. Проверки: JWT, наличие `applyFullRuntimeSnapshot` и `runOfflineCatchUpSeconds`, mutex `__economicTabReturnReloadBusy`.
2. **`__economicGameReadyForSync = false`** — на время операции WSS не должен слать обычные апдейты как «готовую» игру.
3. Сброс **`GameTime.lastTime`** (чтобы не получить огромный `deltaTime` после паузы).
4. **Пауза 150 ms** — дать серверу обработать недавний **`save_now`** и записать строку в БД.
5. **`GET /api/offline-state/latest`** с `Authorization: Bearer …` → `{ state, snapshotTimeMs, catch_up_seconds }`.  
   **`catch_up_seconds`** считается **на сервере** в SQL как `LEAST(30 суток, GREATEST(0, floor(extract(epoch from (now() - updated_at)))))` — догон **не зависит** от `Date.now()` на устройстве.  
   `snapshotTimeMs` по-прежнему из `data.updated_at` / `state.savedAt` (для retry и совместимости). Если поле отсутствует (старый API), клиент падает обратно на `getOfflineCatchUpSeconds(snapshotTimeMs)`.
6. **Повторный запрос:** если есть `latest`, **`__economicLastTabHiddenAt > 0`**, и **`latest.snapshotTimeMs < hiddenAt - 750`**, считается, что в БД ещё **старая** запись относительно момента ухода — ждём **300 ms** и **повторяем** `fetch`.
7. Без валидного `state` — выход из `try` (в `finally` флаги восстанавливаются).
8. **`applyFullRuntimeSnapshot(latest.state)`** — полная пересборка мира на клиенте.
9. Закрытие попапа информации о здании.
10. **`offlineSeconds = resolveOfflineCatchUpSeconds(latest)`** (серверное **`catch_up_seconds`**, иначе fallback на клиентский `Date.now()`); если > 0 — **`await runOfflineCatchUpSeconds(offlineSeconds)`** (тики по 1 с игрового времени, здания, склады, `distributeTasks` и т.д.).
11. Снова сброс **`GameTime.lastTime`**, **`updateUI()`**.
12. **`finally`:** mutex снят, **`__economicGameReadyForSync = true`**, **`__economicLastTabHiddenAt = 0`**.

---

## 6. Первая загрузка страницы (связанный сценарий)

При `load` в `game.js`:

1. **`getOfflineStateFromSessionOrApi()`** — сначала `sessionStorage` (`offline_state_latest`), иначе тот же **`/api/offline-state/latest`**.
2. **`initGame(state)`** — если есть сохранение.
3. Если **`offlineSeconds > 0`** (**`resolveOfflineCatchUpSeconds`**, в т.ч. с BE) — **`runOfflineCatchUpSeconds`** до входа в «живой» цикл.

Это **не** триггерится `visibilitychange`, но логика догона **та же**, что и после возврата на вкладку.

---

## 7. Ограничения и краевые случаи

- **Нет сети / API ошибка:** догон не выполнится; локальное состояние останется прежним до следующего успешного цикла.
- **WSS не успел / не подключён:** `save_now` не уйдёт; повторный fetch и порог `hiddenAt - 750` частично компенсируют гонку, но не гарантируют идеал.
- **Двойной вызов:** `visibility` + `focus` могут оба запланировать догон — **debounce 120 ms** и **mutex** сводят это к одному проходу в типичном случае.
- **Очень короткое сворачивание:** если вернуть фокус быстрее **650 ms**, ветка только через **`focus`** догон **не** запустится; если при этом не было **`visibility` hidden/visible**, время «вне игры» мало.
- **Ручная офлайн-симуляция** из панели (`offline.js`) использует **`isOfflineSimulationRunning`** и **не** смешивается с этим документом, но **`runOfflineCatchUpSeconds`** может вызываться и оттуда, и отсюда.

---

## 8. Файлы для правок

| Файл | Роль |
|------|------|
| `www/js/app/game.js` | `visibilitychange`, `blur`/`focus`, `scheduleReloadEconomicRuntimeAfterAway`, `reloadEconomicRuntimeAfterTabVisible`, `fetchLatestOfflineStateFromApi`, `resolveOfflineCatchUpSeconds`, `getOfflineCatchUpSeconds` (fallback) |
| `www/js/app/wss-sync.js` | `save_now` на `hidden`, `blur` (visible), `beforeunload`; периодический `state` |
| `www/js/app/offline.js` | `runOfflineCatchUpSeconds` — пошаговый догон |
| `www/js/app/snapshot.js` | `applyFullRuntimeSnapshot`, сериализация при необходимости |

---

## 9. Краткая последовательность (схема)

```mermaid
sequenceDiagram
    participant User
    participant Browser
    participant Game as game.js
    participant WSS as wss-sync.js
    participant API as REST offline-state

    User->>Browser: ушёл со вкладки / свернул окно
    Browser->>Game: visibility hidden ИЛИ blur+visible
    Game->>Game: __economicLastTabHiddenAt = now
    Browser->>WSS: hidden ИЛИ blur+visible
    WSS->>WSS: save_now(snapshot)

    User->>Browser: вернулся
    Browser->>Game: visibility visible ИЛИ focus
    Game->>Game: scheduleReload (debounce; focus: min 650ms)
    Game->>API: GET latest
    alt снапшот старее ухода
        Game->>API: повторный GET через 300ms
    end
    Game->>Game: applyFullRuntimeSnapshot
    Game->>Game: runOfflineCatchUpSeconds
    Game->>Game: __economicLastTabHiddenAt = 0
```

---

Документ отражает поведение кода на момент добавления; при изменении констант (**150**, **300**, **650**, **750**, **120** ms) имеет смысл обновить и этот файл.
