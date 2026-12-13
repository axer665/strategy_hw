/**
 * Скрытые залежи (медь, олово): на карте появляются только после миссии геолога.
 * Лимит открытых залежей растёт с числом открытых регионов карты.
 */
(function () {
    const POOL_KIND_TO_BUILDING = {
        copper: 'copper_deposit',
        tin: 'tin_deposit',
    };

    const MISSION_KIND_TO_POOL = {
        find_copper: 'copper',
        find_tin: 'tin',
    };

    function anchorKey(x, y) {
        return `${Math.round(x)}:${Math.round(y)}`;
    }

    function getPoolEntries(poolKind) {
        const pools = typeof CONFIG !== 'undefined' && CONFIG.HIDDEN_DEPOSIT_POOLS;
        const list = pools && pools[poolKind];
        return Array.isArray(list) ? list : [];
    }

    function getUnlockedRegionCount() {
        if (typeof getUnlockedRegionKeys === 'function') {
            const keys = getUnlockedRegionKeys();
            if (keys && typeof keys.size === 'number' && keys.size > 0) return keys.size;
        }
        return 1;
    }

    function getTotalRegionCount() {
        if (typeof REGION_ROWS !== 'undefined' && typeof REGION_COLS !== 'undefined') {
            return Math.max(1, REGION_ROWS * REGION_COLS);
        }
        return 6;
    }

    /** Сколько залежей данного типа геолог может открыть при текущем раскрытии карты. */
    function getMaxDiscoverableHiddenDepositCount(poolKind) {
        const pool = getPoolEntries(poolKind);
        const poolLen = pool.length;
        if (poolLen <= 0) return 0;

        const disc = typeof CONFIG !== 'undefined' && CONFIG.GEOLOGIST_DEPOSIT_DISCOVERY;
        const kindCfg = disc && disc[poolKind] ? disc[poolKind] : {};
        const minCap = Number.isFinite(kindCfg.minDiscoverable) ? Math.max(0, Math.floor(kindCfg.minDiscoverable)) : 1;

        const unlocked = getUnlockedRegionCount();
        const totalRegions = getTotalRegionCount();
        const ratio = Math.min(1, Math.max(0, unlocked / totalRegions));
        const scaled = Math.ceil(ratio * poolLen);
        return Math.min(poolLen, Math.max(minCap, scaled));
    }

    function isRegionUnlockedForDeposit(entry) {
        if (!entry) return false;
        if (typeof isRegionKeyUnlocked === 'function' && entry.regionKey) {
            return isRegionKeyUnlocked(entry.regionKey);
        }
        if (typeof getRegionForWorld === 'function') {
            const r = getRegionForWorld(entry.x, entry.y);
            if (typeof isRegionKeyUnlocked === 'function') return isRegionKeyUnlocked(r.key);
        }
        return true;
    }

    function isPoolAnchorOccupied(poolKind, x, y) {
        if (typeof window.isHiddenPoolAnchorOccupied === 'function') {
            return window.isHiddenPoolAnchorOccupied(poolKind, x, y);
        }
        const bt = POOL_KIND_TO_BUILDING[poolKind];
        return typeof hasWorldDepositAtAnchor === 'function' && bt
            ? hasWorldDepositAtAnchor(bt, x, y)
            : false;
    }

    function countDiscoveredHiddenDeposits(poolKind) {
        const pool = getPoolEntries(poolKind);
        let n = 0;
        for (let i = 0; i < pool.length; i++) {
            const e = pool[i];
            if (!e) continue;
            if (isPoolAnchorOccupied(poolKind, e.x, e.y)) {
                n += 1;
            }
        }
        return n;
    }

    function listEligibleHiddenDepositTargets(poolKind) {
        const maxDisc = getMaxDiscoverableHiddenDepositCount(poolKind);
        const already = countDiscoveredHiddenDeposits(poolKind);
        if (already >= maxDisc) return [];

        const out = [];
        const pool = getPoolEntries(poolKind);
        for (let i = 0; i < pool.length; i++) {
            const e = pool[i];
            if (!e || typeof e.x !== 'number' || typeof e.y !== 'number') continue;
            if (!isRegionUnlockedForDeposit(e)) continue;
            if (isPoolAnchorOccupied(poolKind, e.x, e.y)) {
                continue;
            }
            out.push(e);
        }
        return out;
    }

    function canStartGeologistHiddenMission(missionKind) {
        const poolKind = MISSION_KIND_TO_POOL[missionKind];
        if (!poolKind) return { ok: true };
        const eligible = listEligibleHiddenDepositTargets(poolKind);
        if (eligible.length > 0) return { ok: true };
        const maxDisc = getMaxDiscoverableHiddenDepositCount(poolKind);
        const occupied = countDiscoveredHiddenDeposits(poolKind);
        if (occupied >= maxDisc) {
            return {
                ok: false,
                reason:
                    'На карте уже есть залежь, шахта или стройплощадка этого типа (лимит для текущего раскрытия карты).',
            };
        }
        return {
            ok: false,
            reason: 'Нет доступных залежей в открытых регионах.',
        };
    }

    function pickRandomHiddenDepositTarget(poolKind) {
        const eligible = listEligibleHiddenDepositTargets(poolKind);
        if (!eligible.length) return null;
        return eligible[Math.floor(Math.random() * eligible.length)];
    }

    function enrichHiddenDepositPoolsWithRegionKeys() {
        if (typeof CONFIG === 'undefined' || !CONFIG.HIDDEN_DEPOSIT_POOLS || typeof getRegionForWorld !== 'function') {
            return;
        }
        const kinds = ['copper', 'tin'];
        for (let k = 0; k < kinds.length; k++) {
            const kind = kinds[k];
            const pool = CONFIG.HIDDEN_DEPOSIT_POOLS[kind];
            if (!Array.isArray(pool)) continue;
            for (let i = 0; i < pool.length; i++) {
                const e = pool[i];
                if (!e || e.regionKey) continue;
                const r = getRegionForWorld(e.x, e.y);
                e.regionKey = r.key;
            }
        }
    }

    function findPoolAnchorNear(poolKind, wx, wy) {
        const tol = (typeof NAV_CELL !== 'undefined' ? NAV_CELL : 25) * 0.51;
        const pool = getPoolEntries(poolKind);
        for (let i = 0; i < pool.length; i++) {
            const e = pool[i];
            if (!e || typeof e.x !== 'number' || typeof e.y !== 'number') continue;
            if (Math.abs(e.x - wx) < tol && Math.abs(e.y - wy) < tol) {
                return { x: e.x, y: e.y };
            }
        }
        return { x: Math.round(wx), y: Math.round(wy) };
    }

    /** Сверка БД с картой (для игроков со старыми «зависшими» якорями). */
    function reconcileHiddenDepositAnchorsWithServer() {
        const ff =
            typeof window.economicAuthorizedFetch === 'function' ? window.economicAuthorizedFetch : null;
        if (!ff) return Promise.resolve();
        return ff('/api/game/hidden-deposit/reconcile', { method: 'POST' }).catch(function () {});
    }

    /** Снять якорь с учёта «открытых» залежей (клиент + БД), когда залежь убрана с карты. */
    function releaseHiddenDepositAnchor(poolKind, wx, wy) {
        if (!poolKind || typeof wx !== 'number' || typeof wy !== 'number') return;
        const anchor = findPoolAnchorNear(poolKind, wx, wy);
        const ff =
            typeof window.economicAuthorizedFetch === 'function' ? window.economicAuthorizedFetch : null;
        if (ff) {
            ff('/api/game/hidden-deposit/release', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    pool_kind: poolKind,
                    anchor_x: anchor.x,
                    anchor_y: anchor.y,
                }),
            }).catch(function () {});
        }
    }

    window.getMaxDiscoverableHiddenDepositCount = getMaxDiscoverableHiddenDepositCount;
    window.countDiscoveredHiddenDeposits = countDiscoveredHiddenDeposits;
    window.canStartGeologistHiddenMission = canStartGeologistHiddenMission;
    window.pickRandomHiddenDepositTarget = pickRandomHiddenDepositTarget;
    window.releaseHiddenDepositAnchor = releaseHiddenDepositAnchor;
    window.reconcileHiddenDepositAnchorsWithServer = reconcileHiddenDepositAnchorsWithServer;
    window.enrichHiddenDepositPoolsWithRegionKeys = enrichHiddenDepositPoolsWithRegionKeys;
    window.__hiddenDepositAnchorKey = anchorKey;
})();
