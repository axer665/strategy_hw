<?php
declare(strict_types=1);

header('Content-Type: application/json; charset=utf-8');

$dir = __DIR__ . '/data/map-editor';
if (!is_dir($dir)) {
    echo json_encode(['ok' => true, 'files' => []]);
    exit;
}

$files = glob($dir . '/edits-*.json') ?: [];
usort($files, static fn(string $a, string $b): int => strcmp(basename($b), basename($a)));

$result = [];
foreach ($files as $p) {
    $name = basename($p);
    $result[] = [
        'name' => $name,
        'size' => filesize($p) ?: 0,
        'mtime' => filemtime($p) ?: 0,
    ];
}

echo json_encode(['ok' => true, 'files' => $result]);

