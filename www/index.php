<?php
declare(strict_types=1);

session_start();

$partialNonce = $_SESSION['partial_nonce'] ?? null;
if (!is_string($partialNonce) || $partialNonce === '') {
    $partialNonce = bin2hex(random_bytes(16));
    $_SESSION['partial_nonce'] = $partialNonce;
}

$page = $_GET['page'] ?? 'game';
if (!in_array($page, ['auth', 'game'], true)) {
    $page = 'game';
}

$partial = $_GET['partial'] ?? null;
if (is_string($partial) && in_array($partial, ['auth', 'game'], true)) {
    $isInternalFetch = ($_SERVER['HTTP_X_ECONOMIC_PARTIAL'] ?? '') === '1';
    $requestNonce = $_GET['nonce'] ?? '';
    $hasValidNonce = is_string($requestNonce) && hash_equals($partialNonce, $requestNonce);

    if (!$isInternalFetch || !$hasValidNonce) {
        http_response_code(404);
        echo 'Not found';
        exit;
    }

    $viewPath = __DIR__ . '/views/' . $partial . '.html';
    if (is_file($viewPath)) {
        header('Content-Type: text/html; charset=utf-8');
        readfile($viewPath);
        exit;
    }

    http_response_code(404);
    echo 'View not found';
    exit;
}
?>
<!DOCTYPE html>
<html lang="ru">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>Economic Router</title>
    <style>
        body {
            margin: 0;
            font-family: Arial, sans-serif;
            background: #121212;
            color: #fff;
            display: flex;
            align-items: center;
            justify-content: center;
            min-height: 100vh;
        }
        .box {
            width: 420px;
            background: #1e1e1e;
            border: 1px solid #333;
            border-radius: 10px;
            padding: 20px;
            text-align: center;
        }
        .hint {
            margin-top: 8px;
            color: #aaa;
            font-size: 13px;
        }
    </style>
</head>
<body>
<div class="box">
    <h1>Economic</h1>
    <div id="status">Загрузка...</div>
    <div class="hint">Единая точка входа: `index.php?page=auth|game`.</div>
</div>

<script>
(() => {
    const API_BASE = '/api';
    const ROUTE_PAGE = <?= json_encode($page, JSON_UNESCAPED_SLASHES) ?>;
    const PARTIAL_NONCE = <?= json_encode($partialNonce, JSON_UNESCAPED_SLASHES) ?>;
    const statusEl = document.getElementById('status');

    function setStatus(text) {
        statusEl.textContent = text;
    }

    function getAccessToken() {
        return localStorage.getItem('access_token') || '';
    }

    function getRefreshToken() {
        return localStorage.getItem('refresh_token') || '';
    }

    function saveTokens(payload) {
        const data = payload.data || {};
        if (data.access_token) {
            localStorage.setItem('access_token', data.access_token);
        }
        if (data.refresh_token) {
            localStorage.setItem('refresh_token', data.refresh_token);
        }
    }

    function clearTokens() {
        localStorage.removeItem('access_token');
        localStorage.removeItem('refresh_token');
    }

    async function api(path, options = {}) {
        const response = await fetch(API_BASE + path, options);
        const payload = await response.json().catch(() => ({}));
        return {ok: response.ok, status: response.status, payload};
    }

    async function checkMe() {
        const accessToken = getAccessToken();
        if (!accessToken) {
            return false;
        }

        const result = await api('/auth/me', {
            method: 'GET',
            headers: {
                'Authorization': 'Bearer ' + accessToken
            }
        });

        return result.ok;
    }

    async function tryRefresh() {
        const refreshToken = getRefreshToken();
        if (!refreshToken) {
            return false;
        }

        const result = await api('/auth/refresh', {
            method: 'POST',
            headers: {'Content-Type': 'application/json'},
            body: JSON.stringify({refresh_token: refreshToken})
        });

        if (!result.ok) {
            return false;
        }

        saveTokens(result.payload);
        return true;
    }

    async function fetchLatestOfflineState() {
        const accessToken = getAccessToken();
        if (!accessToken) {
            return;
        }

        const result = await api('/offline-state/latest', {
            method: 'GET',
            headers: {
                'Authorization': 'Bearer ' + accessToken
            }
        });

        if (!result.ok || !result.payload || !result.payload.data) {
            sessionStorage.removeItem('offline_state_latest');
            return;
        }

        sessionStorage.setItem('offline_state_latest', JSON.stringify(result.payload.data));
    }

    async function loadHtml(path) {
        const url = new URL(path, window.location.origin);
        url.searchParams.set('nonce', PARTIAL_NONCE);

        const response = await fetch(url.toString(), {
            cache: 'no-store',
            headers: {
                'X-Economic-Partial': '1'
            }
        });
        if (!response.ok) {
            throw new Error('Cannot load ' + path);
        }

        const html = await response.text();
        document.open();
        document.write(html);
        document.close();
    }

    async function bootstrap() {
        try {
            if (ROUTE_PAGE === 'auth') {
                setStatus('Открываем страницу авторизации...');
                await loadHtml('/index.php?partial=auth');
                return;
            }

            setStatus('Проверяем access token...');
            if (await checkMe()) {
                await fetchLatestOfflineState();
                await loadHtml('/index.php?partial=game');
                return;
            }

            setStatus('Access token недействителен. Пытаемся обновить...');
            if (await tryRefresh()) {
                await fetchLatestOfflineState();
                await loadHtml('/index.php?partial=game');
                return;
            }

            setStatus('Не авторизован. Открываем страницу входа...');
            clearTokens();
            await loadHtml('/index.php?partial=auth');
        } catch (error) {
            setStatus('Ошибка загрузки. Открываем авторизацию...');
            clearTokens();
            await loadHtml('/index.php?partial=auth');
        }
    }

    bootstrap();
})();
</script>
</body>
</html>
