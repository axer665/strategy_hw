/**
 * Панель «Специалисты»: вкладки по типам, список из БД, миссии (найм — в таверне на карте).
 */
(function () {
    const TAB_ORDER = [
        { id: 'geologist', label: 'Геологи' },
        { id: 'scout', label: 'Разведчики' },
        { id: 'general', label: 'Генералы' },
        { id: 'lieutenant', label: 'Лейтенанты' },
    ];

    const MAX_GEOLOGISTS = 3;

    let activeTab = 'geologist';
    let specialists = [];
    /** На сколько миллисекунд серверное время опережает Date.now() в момент последнего ответа my-specialists (для обратного отсчёта). */
    let specialistsServerAheadMs = 0;
    let specialistsCountdownTimerId = null;
    let specialistsMissionRefreshInFlight = false;
    let specialistsLastMissionOverRefresh = 0;

    function apiFetch(input, init) {
        const ff =
            typeof window.economicAuthorizedFetch === 'function'
                ? window.economicAuthorizedFetch
                : fetch;
        return ff(input, init);
    }

    /** Лимит найма по типу (0 — тип закрыт / «скоро»). Для карточки таверны на карте. */
    function getSpecialistHireLimit(typeId) {
        if (typeId === 'geologist') return MAX_GEOLOGISTS;
        return 0;
    }
    window.getSpecialistHireLimit = getSpecialistHireLimit;

    async function fetchGameMySpecialists() {
        const res = await apiFetch('/api/game/my-specialists', {
            method: 'GET',
        });
        if (res.status === 401) {
            specialists = [];
            return { ok: false, specialists: [], error: 'Нужна авторизация', unauthorized: true };
        }
        if (!res.ok) {
            specialists = [];
            return { ok: false, specialists: [], error: 'Не удалось загрузить специалистов' };
        }
        const data = await res.json();
        specialists = Array.isArray(data.specialists) ? data.specialists : [];
        const stm = data.server_time_ms;
        if (typeof stm === 'number' && Number.isFinite(stm)) {
            specialistsServerAheadMs = stm - Date.now();
        } else if (typeof stm === 'string' && stm !== '' && Number.isFinite(Number(stm))) {
            specialistsServerAheadMs = Number(stm) - Date.now();
        }
        if (
            Array.isArray(data.pending_settlement_buildings) &&
            typeof window.applyPendingSettlementBuildingsFromApi === 'function'
        ) {
            window.applyPendingSettlementBuildingsFromApi(data.pending_settlement_buildings);
        }
        return { ok: true, specialists: specialists.slice() };
    }
    window.fetchGameMySpecialists = fetchGameMySpecialists;

    function escapeHtml(s) {
        return String(s)
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;');
    }

    function missionEndMsFromRow(r) {
        if (!r) return NaN;
        const raw = r.mission_ends_ms;
        if (raw != null && raw !== '') {
            const n = Number(raw);
            if (Number.isFinite(n)) return n;
        }
        const iso = r.mission_ends_at;
        if (!iso) return NaN;
        const t = Date.parse(String(iso));
        return Number.isNaN(t) ? NaN : t;
    }

    function missionRemainingMs(endMs) {
        if (!Number.isFinite(endMs)) return NaN;
        return endMs - Date.now() - specialistsServerAheadMs;
    }

    const MISSION_LABELS = {
        find_sand: 'песок',
        find_clay: 'глина',
        find_stone: 'камень',
        find_copper: 'медь',
        find_tin: 'олово',
    };

    function missionKindLabel(kind) {
        const k = String(kind || '');
        return MISSION_LABELS[k] || k.replace(/^find_/, '');
    }

    function formatMissionCountdown(remainingMs) {
        if (!Number.isFinite(remainingMs)) return '—';
        if (remainingMs <= 0) return 'завершение…';
        const sTotal = Math.floor(remainingMs / 1000);
        const h = Math.floor(sTotal / 3600);
        const m = Math.floor((sTotal % 3600) / 60);
        const s = sTotal % 60;
        if (h > 0) return `${h} ч ${m} мин`;
        if (m > 0) return `${m} мин ${String(s).padStart(2, '0')} с`;
        return `${s} с`;
    }

    function stopSpecialistsCountdownTicker() {
        if (specialistsCountdownTimerId != null) {
            clearInterval(specialistsCountdownTimerId);
            specialistsCountdownTimerId = null;
        }
    }

    function updateSpecialistsMissionCountdowns(container) {
        if (!container) return;
        let minRem = Infinity;
        container.querySelectorAll('.specialists-panel__countdown').forEach((el) => {
            const end = Number(el.getAttribute('data-end-ms'));
            const rem = missionRemainingMs(end);
            if (Number.isFinite(rem) && rem < minRem) minRem = rem;
            el.textContent = formatMissionCountdown(rem);
        });
        if (minRem !== Infinity && minRem <= 0) {
            const now = Date.now();
            if (
                specialistsMissionRefreshInFlight ||
                now - specialistsLastMissionOverRefresh < 4000
            ) {
                return;
            }
            specialistsLastMissionOverRefresh = now;
            specialistsMissionRefreshInFlight = true;
            stopSpecialistsCountdownTicker();
            void fetchGameMySpecialists()
                .then(() => {
                    const overlay = document.getElementById('specialists-panel-overlay');
                    const body = overlay && overlay.querySelector('#specialists-panel-list');
                    if (overlay && overlay.classList.contains('is-visible') && body) {
                        renderList(body);
                    }
                })
                .finally(() => {
                    specialistsMissionRefreshInFlight = false;
                });
        }
    }

    function startSpecialistsCountdownTicker(container) {
        stopSpecialistsCountdownTicker();
        if (!container || !container.querySelector('.specialists-panel__countdown')) return;
        updateSpecialistsMissionCountdowns(container);
        specialistsCountdownTimerId = setInterval(() => updateSpecialistsMissionCountdowns(container), 1000);
    }

    async function fetchMySpecialists() {
        const r = await fetchGameMySpecialists();
        return { ok: r.ok, error: r.error };
    }

    function renderList(container) {
        if (!container) return;
        stopSpecialistsCountdownTicker();

        const token = localStorage.getItem('access_token') || '';
        if (!token) {
            container.innerHTML = '<p class="specialists-panel__hint">Войдите в аккаунт, чтобы видеть специалистов.</p>';
            return;
        }

        const onMission = { idle: 'Свободен', on_mission: 'В миссии' };
        const rows = specialists.filter((r) => String(r.specialist_type_id) === activeTab);

        let html =
            '<p class="specialists-panel__route-hint">Нанять специалистов можно в <strong>таверне</strong> на карте (иконки ролей). Здесь — список и миссии.</p>';

        if (!rows.length && activeTab !== 'geologist') {
            html += '<p class="specialists-panel__empty">Пока нет специалистов этого типа.</p>';
        } else if (!rows.length) {
            html +=
                '<p class="specialists-panel__empty">Пока нет геологов. Откройте построенную таверну на карте и нажмите иконку геолога (до ' +
                MAX_GEOLOGISTS +
                ').</p>';
        } else {
            html += '<ul class="specialists-panel__list">';
            rows.forEach((r) => {
                const st = String(r.status || '');
                const stLabel = onMission[st] || st;
                const mid = String(r.id || '').replace(/"/g, '');
                const typeName = String(r.type_name || TAB_ORDER.find((x) => x.id === activeTab)?.label || activeTab);
                const endMs = missionEndMsFromRow(r);
                const countdownHtml =
                    st === 'on_mission' && Number.isFinite(endMs)
                        ? `<span class="specialists-panel__countdown" data-end-ms="${String(Math.round(endMs))}">${escapeHtml(
                              formatMissionCountdown(missionRemainingMs(endMs))
                          )}</span>`
                        : '';
                const canMission = activeTab === 'geologist' && st === 'idle';
                const copperCheck =
                    typeof canStartGeologistHiddenMission === 'function'
                        ? canStartGeologistHiddenMission('find_copper')
                        : { ok: true };
                const tinCheck =
                    typeof canStartGeologistHiddenMission === 'function'
                        ? canStartGeologistHiddenMission('find_tin')
                        : { ok: true };
                const missionBtn = canMission
                    ? '<div class="specialists-panel__mission-row">' +
                      `<button type="button" class="specialists-panel__mission-btn" data-mission-start="${escapeHtml(mid)}" data-mission-kind="find_sand">Песок (10 мин)</button>` +
                      `<button type="button" class="specialists-panel__mission-btn" data-mission-start="${escapeHtml(mid)}" data-mission-kind="find_clay">Глина (12 мин)</button>` +
                      `<button type="button" class="specialists-panel__mission-btn" data-mission-start="${escapeHtml(mid)}" data-mission-kind="find_stone">Камень (15 мин)</button>` +
                      `<button type="button" class="specialists-panel__mission-btn" data-mission-start="${escapeHtml(mid)}" data-mission-kind="find_copper" title="${escapeHtml(
                          copperCheck.ok ? '' : copperCheck.reason || ''
                      )}"${copperCheck.ok ? '' : ' disabled'}>Медь (20 мин)</button>` +
                      `<button type="button" class="specialists-panel__mission-btn" data-mission-start="${escapeHtml(mid)}" data-mission-kind="find_tin" title="${escapeHtml(
                          tinCheck.ok ? '' : tinCheck.reason || ''
                      )}"${tinCheck.ok ? '' : ' disabled'}>Олово (25 мин)</button>` +
                      '</div>'
                    : '';
                html +=
                    '<li class="specialists-panel__item">' +
                    `<div class="specialists-panel__item-title">${escapeHtml(typeName)} <code>${escapeHtml(mid.slice(0, 8))}…</code></div>` +
                    `<div class="specialists-panel__item-meta">Статус: ${escapeHtml(stLabel)}</div>` +
                    (activeTab === 'geologist' && st === 'on_mission'
                        ? `<div class="specialists-panel__item-meta">Осталось: ${countdownHtml}` +
                          (r.active_mission_kind
                              ? ` · ${escapeHtml(missionKindLabel(r.active_mission_kind))}`
                              : '') +
                          '</div>'
                        : '') +
                    missionBtn +
                    '</li>';
            });
            html += '</ul>';
        }

        container.innerHTML = html;

        container.querySelectorAll('[data-mission-start]').forEach((btn) => {
            btn.addEventListener('click', async () => {
                const id = btn.getAttribute('data-mission-start');
                const missionKind = btn.getAttribute('data-mission-kind') || '';
                if (!id || !missionKind) return;
                if (
                    (missionKind === 'find_copper' || missionKind === 'find_tin') &&
                    typeof canStartGeologistHiddenMission === 'function'
                ) {
                    const chk = canStartGeologistHiddenMission(missionKind);
                    if (!chk.ok) {
                        alert(chk.reason || 'Миссия недоступна');
                        return;
                    }
                }
                const row = btn.closest('.specialists-panel__mission-row');
                const group = row ? Array.from(row.querySelectorAll('.specialists-panel__mission-btn')) : [btn];
                group.forEach((b) => {
                    b.disabled = true;
                });
                try {
                    const res = await apiFetch('/api/game/specialists/mission-start', {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify({ specialist_id: id, mission_kind: missionKind }),
                    });
                    const data = await res.json().catch(() => ({}));
                    if (!res.ok) {
                        alert(data.error || 'Не удалось начать миссию');
                    }
                    await fetchMySpecialists();
                    renderList(container);
                } finally {
                    group.forEach((b) => {
                        b.disabled = false;
                    });
                }
            });
        });

        startSpecialistsCountdownTicker(container);
    }

    function setActiveTab(tabId, overlay) {
        activeTab = TAB_ORDER.some((t) => t.id === tabId) ? tabId : 'geologist';
        if (!overlay) return;
        overlay.querySelectorAll('[data-spec-tab]').forEach((el) => {
            const id = el.getAttribute('data-spec-tab');
            const on = id === activeTab;
            el.classList.toggle('is-active', on);
            el.setAttribute('aria-selected', on ? 'true' : 'false');
        });
        const body = overlay.querySelector('#specialists-panel-list');
        renderList(body);
    }

    function openSpecialistsPanel(tabId) {
        const overlay = document.getElementById('specialists-panel-overlay');
        if (!overlay) return;
        const tid = tabId && String(tabId);
        setActiveTab(tid || activeTab, overlay);
        overlay.classList.add('is-visible');
        overlay.setAttribute('aria-hidden', 'false');
        document.body.style.overflow = 'hidden';

        fetchMySpecialists().then(() => {
            const body = overlay.querySelector('#specialists-panel-list');
            renderList(body);
        });
    }

    function closeSpecialistsPanel() {
        const overlay = document.getElementById('specialists-panel-overlay');
        if (!overlay) return;
        stopSpecialistsCountdownTicker();
        overlay.classList.remove('is-visible');
        overlay.setAttribute('aria-hidden', 'true');
        document.body.style.overflow = '';
    }

    window.openSpecialistsPanel = openSpecialistsPanel;
    window.closeSpecialistsPanel = closeSpecialistsPanel;

    window.refreshSpecialistsPanelIfOpen = async function refreshSpecialistsPanelIfOpen() {
        const overlay = document.getElementById('specialists-panel-overlay');
        if (!overlay || !overlay.classList.contains('is-visible')) return;
        await fetchMySpecialists();
        const body = overlay.querySelector('#specialists-panel-list');
        if (body) renderList(body);
    };

    window.initSpecialistsPanel = function initSpecialistsPanel() {
        const openBtn = document.getElementById('specialists-panel-open');
        const overlay = document.getElementById('specialists-panel-overlay');
        if (!openBtn || !overlay) {
            return;
        }

        openBtn.addEventListener('click', () => openSpecialistsPanel(activeTab));

        overlay.querySelectorAll('[data-specialists-panel-close]').forEach((el) => {
            el.addEventListener('click', () => closeSpecialistsPanel());
        });

        overlay.addEventListener('click', (e) => {
            if (e.target === overlay) {
                closeSpecialistsPanel();
            }
        });

        TAB_ORDER.forEach((t) => {
            const tab = overlay.querySelector(`[data-spec-tab="${t.id}"]`);
            if (tab) {
                tab.addEventListener('click', () => setActiveTab(t.id, overlay));
            }
        });

        document.addEventListener('keydown', (e) => {
            if (e.key === 'Escape' && overlay.classList.contains('is-visible')) {
                closeSpecialistsPanel();
            }
        });
    };
})();
