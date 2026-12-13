# API CLI Service

Этот файл описывает, как использовать отдельный сервис `api-cli` из `docker-compose.yml`.

## Зачем нужен `api-cli`

- запускать `composer` и другие CLI-команды отдельно от `php-api` (FPM)
- иметь одинаковое окружение для локальной работы и CI
- не менять команду запуска основного API-контейнера

## Подготовка

Из корня проекта:

```bash
docker-compose up -d --build nginx-proxy nginx-economic php-economic nginx-api php-api
```

`api-cli` обычно запускается по требованию через `run --rm`.

Проверка доступности после запуска:

```bash
curl http://localhost:81/
curl http://localhost:81/api/health
```

## Основные команды

Установка зависимостей:

```bash
docker-compose run --rm api-cli composer install
```

Перегенерация автозагрузки:

```bash
docker-compose run --rm api-cli composer dump-autoload
```

Запуск скрипта lint из `composer.json`:

```bash
docker-compose run --rm api-cli composer lint
```

Запуск произвольной команды внутри API-проекта:

```bash
docker-compose run --rm api-cli php -v
docker-compose run --rm api-cli ls -la
```

## Альтернатива через `exec`

Если контейнер `api-cli` уже запущен (редкий кейс), можно так:

```bash
docker-compose exec api-cli composer install
```

Но рекомендуемый вариант для служебных задач — `run --rm`.

## Важно

- `api-cli` монтирует `./www-api` в `/var/www`
- все команды выполняются в `working_dir: /var/www`
- если меняется `composer.json`/`composer.lock`, повторно запускай `composer install`
