<?php
declare(strict_types=1);

header('Content-Type: application/json; charset=utf-8');

if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
    http_response_code(405);
    echo json_encode(['ok' => false, 'error' => 'Method not allowed']);
    exit;
}

$raw = file_get_contents('php://input');
if (!is_string($raw) || $raw === '') {
    http_response_code(400);
    echo json_encode(['ok' => false, 'error' => 'Empty body']);
    exit;
}

$payload = json_decode($raw, true);
if (!is_array($payload)) {
    http_response_code(400);
    echo json_encode(['ok' => false, 'error' => 'Invalid JSON']);
    exit;
}

$mapEdits = $payload['mapEdits'] ?? null;
if (!is_array($mapEdits)) {
    http_response_code(400);
    echo json_encode(['ok' => false, 'error' => 'mapEdits is required']);
    exit;
}

$targetDir = __DIR__ . '/data/map-editor';
if (!is_dir($targetDir) && !mkdir($targetDir, 0775, true) && !is_dir($targetDir)) {
    http_response_code(500);
    echo json_encode(['ok' => false, 'error' => 'Cannot create map-editor dir']);
    exit;
}

$timestamp = date('Ymd-His');
$filename = 'edits-' . $timestamp . '.json';
$fullPath = $targetDir . '/' . $filename;
$latestPath = $targetDir . '/latest.json';

$envelope = [
    'saved_at' => date('c'),
    'source' => 'terrain-editor',
    'mapEdits' => $mapEdits,
];

$json = json_encode($envelope, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_PRETTY_PRINT);
if ($json === false) {
    http_response_code(500);
    echo json_encode(['ok' => false, 'error' => 'Cannot encode JSON']);
    exit;
}

if (file_put_contents($fullPath, $json) === false || file_put_contents($latestPath, $json) === false) {
    http_response_code(500);
    echo json_encode(['ok' => false, 'error' => 'Cannot write file']);
    exit;
}

echo json_encode([
    'ok' => true,
    'file' => 'data/map-editor/' . $filename,
    'latest' => 'data/map-editor/latest.json',
]);

