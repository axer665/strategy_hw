/**
 * Обновление access_token по refresh_token и повтор fetch при 401.
 * Логика согласована с www/index.php (saveTokens: payload.data).
 */
(function () {
    function persistTokensFromPayload(payload) {
        const data = (payload && payload.data) || {};
        if (data.access_token) {
            localStorage.setItem('access_token', data.access_token);
        }
        if (data.refresh_token) {
            localStorage.setItem('refresh_token', data.refresh_token);
        }
    }

    let refreshInFlight = null;

    window.economicRefreshAccessToken = async function economicRefreshAccessToken() {
        if (refreshInFlight) {
            return refreshInFlight;
        }
        refreshInFlight = (async () => {
            try {
                const rt = localStorage.getItem('refresh_token') || '';
                if (!rt) {
                    return false;
                }
                const res = await fetch('/api/auth/refresh', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ refresh_token: rt }),
                });
                const payload = await res.json().catch(() => ({}));
                if (!res.ok) {
                    if (res.status === 401 || res.status === 403) {
                        localStorage.removeItem('access_token');
                        localStorage.removeItem('refresh_token');
                    }
                    return false;
                }
                persistTokensFromPayload(payload);
                return true;
            } catch (_e) {
                return false;
            } finally {
                refreshInFlight = null;
            }
        })();
        return refreshInFlight;
    };

    function withAuth(init) {
        const opt = { ...(init || {}) };
        const headers = new Headers(opt.headers || {});
        const t = localStorage.getItem('access_token') || '';
        if (t) {
            headers.set('Authorization', 'Bearer ' + t);
        }
        opt.headers = headers;
        return opt;
    }

    /**
     * fetch с Bearer; при 401 один раз обновляет пару токенов и повторяет тот же запрос.
     * @param {RequestInfo} input
     * @param {RequestInit} [init]
     */
    window.economicAuthorizedFetch = async function economicAuthorizedFetch(input, init) {
        const first = await fetch(input, withAuth(init));
        if (first.status !== 401) {
            return first;
        }
        const refreshed = await window.economicRefreshAccessToken();
        if (!refreshed) {
            localStorage.removeItem('access_token');
            localStorage.removeItem('refresh_token');
            return first;
        }
        const second = await fetch(input, withAuth(init));
        if (second.status === 401) {
            localStorage.removeItem('access_token');
            localStorage.removeItem('refresh_token');
        }
        return second;
    };
})();
