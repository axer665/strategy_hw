# Queue Snapshot Flow

Новая схема обработки offline snapshots:

1. Клиент/WS обновляет `offline_states` через API.
2. API ставит `check = 0` (обновлено пользователем).
3. `snapshot-checker-economic` (PHP) раз в час:
   - выбирает просроченные записи (`last_simulated_at`/`disconnected_at`/`updated_at` старше часа),
   - меняет `check = 1`,
   - публикует `offline_state_id` в очередь RabbitMQ.
4. `offline-sim-economic` (Go consumer):
   - читает очередь,
   - при ошибке сообщения уходят в retry-очередь, после лимита попыток — в DLQ,
   - забирает запись из БД по id и `check = 1`,
   - запускает симуляцию,
   - сохраняет state и ставит `check = 2` (обновлено сервером).

## Статусы поля `check`

- `0` — обновлена пользователем
- `1` — в очереди на обработку
- `2` — обновлена сервером

## Важно

- Старый Go poller сохранен как `legacyPollerMain` в `offline-sim-worker/main.go`.
- Новый активный entrypoint: `offline-sim-worker/main_rabbit.go`.
- У `offline-sim-economic` есть health endpoint `/health` (порт `8081`) и `healthcheck` в compose.
- `worker-monitor-economic` следит за health worker и глубиной очередей (`main/retry/dlq`).
