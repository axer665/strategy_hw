(function () {
    if (!localStorage.getItem('access_token')) {
        return;
    }

    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const wsUrl = `${protocol}//${window.location.host}/wss/`;
    let socket = null;
    let sessionId = null;
    let connected = false;
    let userId = null;

    function decodeBase64Url(input) {
        const normalized = input.replace(/-/g, '+').replace(/_/g, '/');
        const padLength = (4 - (normalized.length % 4)) % 4;
        const padded = normalized + '='.repeat(padLength);
        return atob(padded);
    }

    function parseJwtPayload(token) {
        try {
            const payloadPart = token.split('.')[1];
            const decoded = decodeBase64Url(payloadPart);
            return JSON.parse(decoded);
        } catch (error) {
            return {};
        }
    }

    async function resolveUserId() {
        const tokenNow = localStorage.getItem('access_token') || '';
        const payload = parseJwtPayload(tokenNow);
        if (typeof payload.sub === 'string' && payload.sub.length > 0) {
            return payload.sub;
        }

        try {
            const ff =
                typeof window.economicAuthorizedFetch === 'function'
                    ? window.economicAuthorizedFetch
                    : fetch;
            const response = await ff('/api/auth/me', {
                method: 'GET',
            });
            if (!response.ok) {
                return null;
            }
            const data = await response.json();
            return data && data.data && typeof data.data.id === 'string' ? data.data.id : null;
        } catch (error) {
            return null;
        }
    }

    function buildSnapshot() {
        if (typeof window.serializeRuntimeState === 'function') {
            return window.serializeRuntimeState();
        }

        return {
            ts: Date.now(),
            gameTime: typeof gameTime !== 'undefined' ? gameTime : 0,
            camera: {
                x: typeof cameraX !== 'undefined' ? cameraX : 0,
                y: typeof cameraY !== 'undefined' ? cameraY : 0
            },
            counts: {
                buildings: Array.isArray(buildings) ? buildings.length : 0,
                warehouses: Array.isArray(warehouses) ? warehouses.length : 0,
                forests: Array.isArray(forests) ? forests.length : 0,
                sawmills: Array.isArray(sawmills) ? sawmills.length : 0,
                carpenterShops: Array.isArray(carpenterShops) ? carpenterShops.length : 0,
                potteryShops: Array.isArray(potteryShops) ? potteryShops.length : 0
            },
            resources: (typeof calculateTotalResources === 'function') ? calculateTotalResources() : null
        };
    }

    function sendMessage(message) {
        if (!socket || socket.readyState !== WebSocket.OPEN) {
            return;
        }
        socket.send(JSON.stringify(message));
    }

    function isGameReadyForSync() {
        return window.__economicGameReadyForSync === true;
    }

    function connect() {
        socket = new WebSocket(wsUrl);
        socket.addEventListener('open', function () {
            connected = true;
            sendMessage({ type: 'hello', user_id: userId });
            if (!isGameReadyForSync()) {
                return;
            }
            sendMessage({
                type: 'state',
                session_id: sessionId,
                payload: buildSnapshot()
            });
        });

        socket.addEventListener('message', function (event) {
            try {
                const message = JSON.parse(event.data);
                if (message.type === 'connected' && message.session_id) {
                    sessionId = message.session_id;
                }
            } catch (error) {
                // ignore malformed messages
            }
        });

        socket.addEventListener('close', function () {
            connected = false;
        });

        socket.addEventListener('error', function () {
            connected = false;
        });
    }

    (async function start() {
        userId = await resolveUserId();
        connect();
    })();

    setInterval(function () {
        if (!connected || !isGameReadyForSync()) {
            return;
        }

        sendMessage({
            type: 'state',
            session_id: sessionId,
            payload: buildSnapshot()
        });
    }, 3000);

    function saveNowIfReady() {
        if (!connected || !isGameReadyForSync()) {
            return;
        }
        sendMessage({
            type: 'save_now',
            session_id: sessionId,
            payload: buildSnapshot()
        });
    }

    // Уход со вкладки / свёрнутое окно: save_now на WSS.
    document.addEventListener('visibilitychange', function () {
        if (document.hidden) {
            saveNowIfReady();
        }
    });

    // Часть окружений (Linux WM и др.) при сворачивании окна не ставит document.hidden,
    // но снимает фокус с окна — сохраняем, пока страница формально «visible».
    window.addEventListener('blur', function () {
        if (document.visibilityState === 'visible') {
            saveNowIfReady();
        }
    });

    window.addEventListener('beforeunload', function () {
        if (!connected || !isGameReadyForSync()) {
            return;
        }

        sendMessage({
            type: 'save_now',
            session_id: sessionId,
            payload: buildSnapshot()
        });
    });

    window.economicRequestSaveNow = saveNowIfReady;
})();
