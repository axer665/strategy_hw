<?php

declare(strict_types=1);

require __DIR__ . '/vendor/autoload.php';

use PhpAmqpLib\Connection\AMQPStreamConnection;
use PhpAmqpLib\Message\AMQPMessage;

function envValue(string $key, string $default): string
{
    $value = getenv($key);
    if ($value === false || $value === '') {
        return $default;
    }
    return $value;
}

function connectPdo(): PDO
{
    $host = envValue('DB_HOST', 'postgres-economic');
    $port = envValue('DB_PORT', '5432');
    $db = envValue('DB_DATABASE', 'api_db');
    $user = envValue('DB_USERNAME', 'api_user');
    $pass = envValue('DB_PASSWORD', 'api_password');

    $dsn = sprintf('pgsql:host=%s;port=%s;dbname=%s', $host, $port, $db);
    $pdo = new PDO($dsn, $user, $pass, [
        PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
        PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
    ]);

    return $pdo;
}

function connectRabbit(): array
{
    $host = envValue('RABBITMQ_HOST', 'rabbitmq-economic');
    $port = (int) envValue('RABBITMQ_PORT', '5672');
    $user = envValue('RABBITMQ_USER', 'guest');
    $pass = envValue('RABBITMQ_PASSWORD', 'guest');
    $vhost = envValue('RABBITMQ_VHOST', '/');
    $queue = envValue('RABBITMQ_QUEUE', 'offline_state_simulation');

    $connection = new AMQPStreamConnection($host, $port, $user, $pass, $vhost);
    $channel = $connection->channel();
    $channel->queue_declare($queue, false, true, false, false);

    return [$connection, $channel, $queue];
}

function enqueueDueSnapshots(PDO $pdo, $channel, string $queueName, int $thresholdSeconds, int $batchSize): int
{
    $pdo->beginTransaction();

    $sql = <<<SQL
WITH candidate AS (
    SELECT id
    FROM offline_states
    WHERE "check" <> 1
      AND COALESCE(last_simulated_at, disconnected_at, updated_at) <= NOW() - (:threshold || ' seconds')::interval
    ORDER BY updated_at ASC
    LIMIT :batch_size
    FOR UPDATE SKIP LOCKED
),
queued AS (
    UPDATE offline_states s
    SET "check" = 1
    WHERE s.id IN (SELECT id FROM candidate)
    RETURNING s.id::text AS id
)
SELECT id FROM queued;
SQL;

    $stmt = $pdo->prepare($sql);
    $stmt->bindValue(':threshold', (string) $thresholdSeconds, PDO::PARAM_STR);
    $stmt->bindValue(':batch_size', $batchSize, PDO::PARAM_INT);
    $stmt->execute();

    $ids = $stmt->fetchAll(PDO::FETCH_COLUMN);
    $pdo->commit();

    $count = 0;
    foreach ($ids as $id) {
        try {
            $payload = json_encode(['offline_state_id' => $id], JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE);
            $message = new AMQPMessage($payload, [
                'content_type' => 'application/json',
                'delivery_mode' => AMQPMessage::DELIVERY_MODE_PERSISTENT,
            ]);
            $channel->basic_publish($message, '', $queueName);
            $count++;
        } catch (Throwable $e) {
            $rollbackStmt = $pdo->prepare('UPDATE offline_states SET "check" = 0 WHERE id = :id');
            $rollbackStmt->execute(['id' => $id]);
        }
    }

    return $count;
}

$sleepSeconds = (int) envValue('CHECKER_INTERVAL_SECONDS', '3600');
$thresholdSeconds = (int) envValue('SNAPSHOT_THRESHOLD_SECONDS', '3600');
$batchSize = (int) envValue('SNAPSHOT_BATCH_SIZE', '500');

while (true) {
    try {
        $pdo = connectPdo();
        [$rabbitConn, $channel, $queue] = connectRabbit();
        $count = enqueueDueSnapshots($pdo, $channel, $queue, $thresholdSeconds, $batchSize);
        fwrite(STDOUT, sprintf("[%s] queued snapshots: %d\n", date(DATE_ATOM), $count));
        $channel->close();
        $rabbitConn->close();
    } catch (Throwable $e) {
        fwrite(STDERR, sprintf("[%s] checker error: %s\n", date(DATE_ATOM), $e->getMessage()));
    }

    sleep(max(10, $sleepSeconds));
}
