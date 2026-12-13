<?php
declare(strict_types=1);

header('Content-Type: application/json; charset=utf-8');

$name = $_GET['file'] ?? 'latest.json';
if (!is_string($name) || $name === '') {
    http_response_code(400);
    echo json_encode(['ok' => false, 'error' => 'file is required']);
    exit;
}

// allow only safe filename
if (!preg_match('/^[a-zA-Z0-9._-]+\\.json$/', $name)) {
    http_response_code(400);
    echo json_encode(['ok' => false, 'error' => 'invalid filename']);
    exit;
}

$baseDir = realpath(__DIR__ . '/data/map-editor');
if ($baseDir === false) {
    http_response_code(404);
    echo json_encode(['ok' => false, 'error' => 'map-editor dir not found']);
    exit;
}

$path = realpath($baseDir . '/' . $name);
if ($path === false || strncmp($path, $baseDir . DIRECTORY_SEPARATOR, strlen($baseDir) + 1) !== 0 || !is_file($path)) {
    http_response_code(404);
    echo json_encode(['ok' => false, 'error' => 'file not found']);
    exit;
}

$raw = file_get_contents($path);
if (!is_string($raw) || $raw === '') {
    http_response_code(500);
    echo json_encode(['ok' => false, 'error' => 'cannot read file']);
    exit;
}

$json = json_decode($raw, true);
if (!is_array($json)) {
    http_response_code(500);
    echo json_encode(['ok' => false, 'error' => 'invalid json']);
    exit;
}

echo json_encode([
    'ok' => true,
    'file' => $name,
    'data' => $json,
]);

