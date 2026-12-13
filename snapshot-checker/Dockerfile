FROM php:8.2-cli-alpine

RUN apk add --no-cache git unzip postgresql-dev linux-headers \
    && docker-php-ext-install pdo pdo_pgsql sockets

COPY --from=composer:2 /usr/bin/composer /usr/bin/composer

WORKDIR /app
COPY composer.json ./
RUN composer install --no-dev --prefer-dist --no-interaction --no-progress
COPY checker.php /app/checker.php
COPY worker-monitor.php /app/worker-monitor.php

CMD ["php", "/app/checker.php"]
