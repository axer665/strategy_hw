# Offline Simulation Worker

Сервис `offline-sim-economic` — фоновый worker на Go для серверной оффлайн-симуляции.

## Что делает

- Периодически (по умолчанию раз в час) выбирает записи из `offline_states`.
- Берет только записи, где:
  - `updated_at` старше `ACTIVE_WINDOW` (игрок, вероятно, не онлайн),
  - `last_simulated_at` старше `SIMULATE_AFTER` (или `NULL`).
- Забирает записи батчами через `FOR UPDATE SKIP LOCKED`.
- Обрабатывает батч параллельно worker-пулом.
- Обновляет `state`, `updated_at`, `last_simulated_at`.
- Для симуляции использует тот же JS-движок логики (классы из `www/js`), загружая их в embedded runtime внутри Go.

## Конфигурация

- `SIM_RUN_EVERY` — как часто запускать тик (`1h`).
- `SIMULATE_AFTER` — минимальный интервал между серверными симуляциями записи (`1h`).
- `ACTIVE_WINDOW` — "свежесть" записи активного игрока (`2m`).
- `BATCH_SIZE` — размер одного батча (`200`).
- `WORKERS` — число параллельных воркеров (`8`).
- `LOCK_STALE_AFTER` — через сколько считать "зависший" lock устаревшим (`15m`).
- `MAX_CATCHUP_SECONDS` — лимит catch-up за один тик (`21600`, 6 часов).
- `SIM_JS_ROOT` — путь к JS-логике игры внутри контейнера (`/sim-www/js`).

## Запуск

```bash
docker-compose up -d offline-sim-economic
```

Логи:

```bash
docker-compose logs -f offline-sim-economic
```

## Миграция для существующей БД

Если БД уже создана ранее (volume уже существует), SQL в `postgres-init` автоматически не применится.  
Нужно выполнить вручную:

```bash
docker-compose exec -T postgres-economic psql -U api_user -d api_db -f /docker-entrypoint-initdb.d/004_offline_state_simulation_meta.sql
```
