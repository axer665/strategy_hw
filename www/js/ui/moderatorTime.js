/**
 * Панель ускорения времени для роли moderator (только онлайн; оффлайн-сим игнорирует множитель).
 */
(function () {
    function decodeBase64Url(input) {
        const normalized = input.replace(/-/g, '+').replace(/_/g, '/');
        const padLength = (4 - (normalized.length % 4)) % 4;
        const padded = normalized + '='.repeat(padLength);
        try {
            return atob(padded);
        } catch (e) {
            return '';
        }
    }

    function parseJwtPayload(accessToken) {
        if (!accessToken || typeof accessToken !== 'string') {
            return {};
        }
        const parts = accessToken.split('.');
        if (parts.length < 2) {
            return {};
        }
        try {
            return JSON.parse(decodeBase64Url(parts[1]));
        } catch (e) {
            return {};
        }
    }

    function updateModeratorTimeUi() {
        const cur = document.getElementById('moderator-time-current');
        const scale = typeof window.moderatorGameTimeScale === 'number' ? window.moderatorGameTimeScale : 1;
        if (cur) {
            cur.textContent = '×' + scale;
        }
        document.querySelectorAll('#moderator-time-panel [data-time-scale]').forEach((b) => {
            const s = Number(b.getAttribute('data-time-scale'));
            b.classList.toggle('is-active', s === scale);
        });
    }

    window.initModeratorTimePanel = async function initModeratorTimePanel() {
        const panel = document.getElementById('moderator-time-panel');
        if (!panel) {
            return;
        }

        const token = localStorage.getItem('access_token') || '';
        let roles = [];

        if (token) {
            const payload = parseJwtPayload(token);
            if (Array.isArray(payload.roles)) {
                roles = payload.roles.filter((r) => typeof r === 'string');
            }
            try {
                const ff =
                    typeof window.economicAuthorizedFetch === 'function'
                        ? window.economicAuthorizedFetch
                        : fetch;
                const res = await ff('/api/auth/me', {
                    method: 'GET',
                });
                if (res.ok) {
                    const body = await res.json();
                    const data = body && body.data;
                    if (data && Array.isArray(data.roles)) {
                        roles = data.roles.filter((r) => typeof r === 'string');
                    }
                }
            } catch (e) {
                /* оставляем роли из JWT */
            }
        }

        window.__sessionRoleCodes = roles;
        if (typeof window.syncBuildingsPanelResourcesTabVisibility === 'function') {
            window.syncBuildingsPanelResourcesTabVisibility();
        }
        const isModerator = roles.indexOf('moderator') >= 0;
        panel.style.display = isModerator ? 'flex' : 'none';

        if (!isModerator) {
            if (typeof window.setModeratorGameTimeScale === 'function') {
                window.setModeratorGameTimeScale(1);
            } else {
                window.moderatorGameTimeScale = 1;
            }
            return;
        }

        panel.querySelectorAll('[data-time-scale]').forEach((btn) => {
            btn.addEventListener('click', () => {
                const s = Number(btn.getAttribute('data-time-scale'));
                if (typeof window.setModeratorGameTimeScale === 'function') {
                    window.setModeratorGameTimeScale(s);
                }
                updateModeratorTimeUi();
            });
        });

        updateModeratorTimeUi();
    };
})();
