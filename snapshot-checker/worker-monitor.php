<?php

declare(strict_types=1);

require __DIR__ . '/vendor/autoload.php';

use PhpAmqpLib\Connection\AMQPStreamConnection;

function envValue(string $key, string $default): string
{
    $value = getenv($key);
    if ($value === false || $value === '') {
        return $default;
    }
    return $value;
}

function queueDepths($channel, array $queues): array
{
    $depths = [];
    foreach ($queues as $q) {
        [$name, $count] = $channel->queue_declare($q, true, true, false, false, true);
        $depths[$name] = $count;
    }
    return $depths;
}

function checkWorkerHealth(string $url): array
{
    $raw = @file_get_contents($url);
    if ($raw === false) {
        return ['ok' => false, 'raw' => 'unreachable'];
    }
    $data = json_decode($raw, true);
    if (!is_array($data)) {
        return ['ok' => false, 'raw' => $raw];
    }
    return ['ok' => (bool) ($data['ok'] ?? false), 'raw' => $data];
}

$host = envValue('RABBITMQ_HOST', 'rabbitmq-economic');
$port = (int) envValue('RABBITMQ_PORT', '5672');
$user = envValue('RABBITMQ_USER', 'guest');
$pass = envValue('RABBITMQ_PASSWORD', 'guest');
$vhost = envValue('RABBITMQ_VHOST', '/');
$mainQueue = envValue('RABBITMQ_QUEUE', 'offline_state_simulation');
$retryQueue = envValue('RABBITMQ_RETRY_QUEUE', 'offline_state_simulation_retry');
$dlq = envValue('RABBITMQ_DLQ', 'offline_state_simulation_dlq');
$healthUrl = envValue('WORKER_HEALTH_URL', 'http://offline-sim-economic:8081/health');
$sleepSec = max(10, (int) envValue('MONITOR_INTERVAL_SECONDS', '60'));
$warnMain = (int) envValue('WARN_MAIN_QUEUE_GT', '100');
$warnRetry = (int) envValue('WARN_RETRY_QUEUE_GT', '100');
$warnDlq = (int) envValue('WARN_DLQ_GT', '0');

while (true) {
    try {
        $conn = new AMQPStreamConnection($host, $port, $user, $pass, $vhost);
        $ch = $conn->channel();

        $depths = queueDepths($ch, [$mainQueue, $retryQueue, $dlq]);
        $health = checkWorkerHealth($healthUrl);

        $line = sprintf(
            '[%s] worker_ok=%s main=%d retry=%d dlq=%d',
            date(DATE_ATOM),
            $health['ok'] ? 'true' : 'false',
            $depths[$mainQueue] ?? 0,
            $depths[$retryQueue] ?? 0,
            $depths[$dlq] ?? 0
        );
        fwrite(STDOUT, $line . PHP_EOL);

        if (!$health['ok']) {
            fwrite(STDERR, sprintf("[%s] WARN worker unhealthy: %s\n", date(DATE_ATOM), json_encode($health['raw'])));
        }
        if (($depths[$mainQueue] ?? 0) > $warnMain) {
            fwrite(STDERR, sprintf("[%s] WARN main queue backlog: %d\n", date(DATE_ATOM), $depths[$mainQueue]));
        }
        if (($depths[$retryQueue] ?? 0) > $warnRetry) {
            fwrite(STDERR, sprintf("[%s] WARN retry queue backlog: %d\n", date(DATE_ATOM), $depths[$retryQueue]));
        }
        if (($depths[$dlq] ?? 0) > $warnDlq) {
            fwrite(STDERR, sprintf("[%s] WARN DLQ has messages: %d\n", date(DATE_ATOM), $depths[$dlq]));
        }

        $ch->close();
        $conn->close();
    } catch (Throwable $e) {
        fwrite(STDERR, sprintf("[%s] monitor error: %s\n", date(DATE_ATOM), $e->getMessage()));
    }

    sleep($sleepSec);
}
