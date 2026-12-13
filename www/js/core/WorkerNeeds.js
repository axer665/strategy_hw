/**
 * Голод и жажда персонала. Накопление по реальному времени (см. CONFIG.WORKER_NEEDS: 10 ч / 8 ч настенных).
 * Провиант: при норме «на персонал» (getStaffWorkerCount) работник с allowSelfFetch сам возит воду/еду из харчевни,
 * даже без критического голода/жажды; критика — приоритетнее. Поесть/пить — только у дома при наличии на складе.
 * Если дом и харчевни без запаса, при критике — поход в лес (ягоды) или к косяку рыбы (вода), реальное время ожидания.
 */
const StaffNeeds = {
    init(agent, options = {}) {
        if (agent.staffNeedsInited) return;
        agent.staffNeedsInited = true;
        agent.hunger = typeof agent.hunger === 'number' ? agent.hunger : 0;
        agent.thirst = typeof agent.thirst === 'number' ? agent.thirst : 0;
        agent.staffNeedPhase = null;
        agent.staffNeedTimer = 0;
        agent.staffNeedCarryType = null;
        agent.staffNeedTavernId = null;
        agent.staffNeedVisitorReserved = false;
        agent.staffNeedTavernReserveTicket = null;
        agent.staffNeedEmergencyTargetId = null;
        if (typeof agent.staffNeedsAllowSelfFetch !== 'boolean') {
            agent.staffNeedsAllowSelfFetch = options.allowSelfFetch !== false;
        }
        if (!agent.pathWaypoints) agent.pathWaypoints = [];
    },

    _cfg() {
        return CONFIG.WORKER_NEEDS || {};
    },

    /** Работник достаточно близко к «дому» (хижина/ферма/цех), чтобы есть/пить со склада и считаться в простое дома. */
    agentNearHome(agent, home) {
        if (!agent || !home || !agent.position || !home.position) return true;
        const c = this._cfg();
        const r =
            typeof c.NEED_HOME_RADIUS_PX === 'number' && c.NEED_HOME_RADIUS_PX > 0 ? c.NEED_HOME_RADIUS_PX : 56;
        return agent.position.distanceTo(home.position) <= r;
    },

    _hungerRate(dtWallMs) {
        const c = this._cfg();
        const full = Math.max(1, c.HUNGER_MS_TO_FULL || 5 * 60 * 60 * 1000);
        return dtWallMs / full;
    },

    _thirstRate(dtWallMs) {
        const c = this._cfg();
        const full = Math.max(1, c.THIRST_MS_TO_FULL || 4 * 60 * 60 * 1000);
        return dtWallMs / full;
    },

    /**
     * Длительность шага для потребностей (мс «игрового» времени).
     * Онлайн: GameTime.simDeltaTime — как у остальной логики (вкл. moderatorGameTimeScale через GameTime.update).
     * Оффлайн-симуляция: шаг из building.update(step).
     */
    _realWallMsForThisTick(simDeltaPassedToTick) {
        const maxStep = 24 * 60 * 60 * 1000;
        if (typeof isOfflineSimulationRunning !== 'undefined' && isOfflineSimulationRunning) {
            const s = typeof simDeltaPassedToTick === 'number' ? simDeltaPassedToTick : 0;
            return Math.min(Math.max(0, s), maxStep);
        }
        if (typeof GameTime !== 'undefined') {
            const sd =
                typeof GameTime.simDeltaTime === 'number' && GameTime.simDeltaTime > 0
                    ? GameTime.simDeltaTime
                    : typeof simDeltaPassedToTick === 'number'
                      ? simDeltaPassedToTick
                      : 0;
            if (sd > 0) {
                return Math.min(sd, maxStep);
            }
        }
        const s = typeof simDeltaPassedToTick === 'number' ? simDeltaPassedToTick : 0;
        return Math.min(Math.max(0, s), maxStep);
    },

    _critical() {
        return (CONFIG.WORKER_NEEDS && CONFIG.WORKER_NEEDS.CRITICAL_LEVEL) || 0.95;
    },

    _emergencyForageMs() {
        const c = this._cfg();
        return Math.max(1, c.EMERGENCY_FORAGE_MS || 20 * 60 * 1000);
    },

    _emergencyReliefDelta() {
        const c = this._cfg();
        const v = c.EMERGENCY_RELIEF_DELTA;
        return typeof v === 'number' && v > 0 ? v : 0.1;
    },

    _eatMs() {
        return (CONFIG.WORKER_NEEDS && CONFIG.WORKER_NEEDS.EAT_MS) || 30000;
    },

    _drinkMs() {
        return (CONFIG.WORKER_NEEDS && CONFIG.WORKER_NEEDS.DRINK_MS) || 12000;
    },

    _speed(agent) {
        const b =
            agent.hut ||
            agent.farm ||
            agent.shop ||
            agent.sawmill ||
            agent.mill ||
            agent.bakery ||
            agent.charcoalBurnerHut ||
            agent.copperSmeltery ||
            agent.tinSmeltery ||
            agent.bronzeSmeltery ||
            agent.boilermakerHut ||
            agent.pigFarm ||
            agent.butcherShop ||
            agent.sausageFactory ||
            agent.tannery ||
            agent.flaxWorkshop ||
            agent.spinningWorkshop ||
            agent.paperFactory ||
            agent.bookWorkshop ||
            agent.armorWorkshop ||
            agent.bronzeForge ||
            agent.bronzeWeaponsWorkshop ||
            agent.tavern ||
            agent.warehouse ||
            agent.workshop ||
            agent.house ||
            agent.specialistsHall ||
            null;
        const wm =
            b && typeof getBuildingLevelModifiers === 'function' ? getBuildingLevelModifiers(b) : null;
        return (wm && wm.workerMoveSpeed) || CONFIG.LUMBERJACK.SPEED;
    },

    _updateFacingToCurrentWaypoint(agent) {
        if (!agent || !agent.position || !Array.isArray(agent.pathWaypoints) || agent.pathWaypoints.length === 0) {
            return;
        }
        const wp = agent.pathWaypoints[0];
        if (!wp || !Number.isFinite(wp.x) || !Number.isFinite(wp.y)) return;
        const dx = wp.x - agent.position.x;
        const dy = wp.y - agent.position.y;
        const key =
            typeof worldDeltaToFacingKey === 'function'
                ? worldDeltaToFacingKey(dx, dy)
                : typeof worldDeltaToWorkerDirKey === 'function'
                  ? worldDeltaToWorkerDirKey(dx, dy)
                  : null;
        if (key) agent.facing = key;
    },

    _homeBuilding(agent) {
        return (
            agent.hut ||
            agent.farm ||
            agent.shop ||
            agent.sawmill ||
            agent.mill ||
            agent.bakery ||
            agent.charcoalBurnerHut ||
            agent.copperSmeltery ||
            agent.tinSmeltery ||
            agent.bronzeSmeltery ||
            agent.boilermakerHut ||
            agent.pigFarm ||
            agent.butcherShop ||
            agent.sausageFactory ||
            agent.tannery ||
            agent.flaxWorkshop ||
            agent.spinningWorkshop ||
            agent.paperFactory ||
            agent.bookWorkshop ||
            agent.armorWorkshop ||
            agent.bronzeForge ||
            agent.bronzeWeaponsWorkshop ||
            agent.tavern ||
            agent.warehouse ||
            agent.workshop ||
            agent.house ||
            agent.specialistsHall ||
            null
        );
    },

    _workWorldVec(b) {
        if (!b || !b.position) return null;
        const p =
            typeof getBuildingWorkWorldPosition === 'function'
                ? getBuildingWorkWorldPosition(b)
                : b.position;
        return new Vector2(p.x, p.y);
    },

    /** Из дома к другому зданию: выход через вход дома, затем подход к цели. */
    _pathFromHomeToBuilding(agent, home, dest) {
        if (!dest) return [];
        const goal = this._workWorldVec(dest);
        if (!goal) return [];
        const ex = dest.id ? [dest.id] : [];
        if (home && typeof pathWaypointsFromBuildingInterior === 'function') {
            return pathWaypointsFromBuildingInterior(agent.position, home, goal, ex, dest);
        }
        return pathWaypointsOrFallback(
            findPath(agent.position, dest.position, ex),
            dest.position
        );
    },

    /**
     * Домой с провиантом / после таверны или аварийного леса/косяка:
     * сначала выход из здания, где стоит агент (таверна / лес / школа), затем вход в дом.
     */
    _pathStaffReturnHome(agent, home) {
        if (!home) return [];
        const goal = this._workWorldVec(home);
        if (!goal) {
            return pathWaypointsOrFallback(findPath(agent.position, home.position, [home.id]), home.position);
        }
        const ex = home.id ? [home.id] : [];
        const tid = agent.staffNeedTavernId;
        if (tid && typeof pathWaypointsFromBuildingInterior === 'function') {
            const t = buildings.find((b) => b.id === tid);
            if (t) {
                return pathWaypointsFromBuildingInterior(agent.position, t, goal, ex, home);
            }
        }
        const eid = agent.staffNeedEmergencyTargetId;
        if (eid && typeof pathWaypointsFromBuildingInterior === 'function') {
            const eb = buildings.find((b) => b.id === eid);
            if (eb) {
                return pathWaypointsFromBuildingInterior(agent.position, eb, goal, ex, home);
            }
        }
        if (typeof pathWaypointsToBuildingInterior === 'function') {
            return pathWaypointsToBuildingInterior(agent.position, home);
        }
        return pathWaypointsOrFallback(findPath(agent.position, home.position, [home.id]), home.position);
    },

    _foodAtHome(home) {
        if (!home) return 0;
        if (home.type === 'tavern') {
            return (
                (home.getResourceAmount('staff_fried_fish') || 0) + (home.getResourceAmount('staff_fried_meat') || 0)
            );
        }
        return (home.getResourceAmount('fried_fish') || 0) + (home.getResourceAmount('fried_meat') || 0);
    },

    _takeOneFoodFromHome(home) {
        if (!home) return null;
        if (home.type === 'tavern') {
            if ((home.getResourceAmount('staff_fried_fish') || 0) >= 1) {
                home.takeResource('staff_fried_fish', 1);
                return 'fried_fish';
            }
            if ((home.getResourceAmount('staff_fried_meat') || 0) >= 1) {
                home.takeResource('staff_fried_meat', 1);
                return 'fried_meat';
            }
            return null;
        }
        if ((home.getResourceAmount('fried_fish') || 0) >= 1) {
            home.takeResource('fried_fish', 1);
            return 'fried_fish';
        }
        if ((home.getResourceAmount('fried_meat') || 0) >= 1) {
            home.takeResource('fried_meat', 1);
            return 'fried_meat';
        }
        return null;
    },

    _waterAtHome(home) {
        if (!home) return 0;
        if (home.type === 'tavern') {
            return home.getResourceAmount('staff_drinking_water') || 0;
        }
        return home.getResourceAmount('drinking_water') || 0;
    },

    _nearestTavernWith(fromPos, predicate) {
        let best = null;
        let bestD = Infinity;
        if (typeof buildings === 'undefined' || !Array.isArray(buildings)) return null;
        for (const b of buildings) {
            if (!b || b.type !== 'tavern') continue;
            if (!predicate(b)) continue;
            const d = fromPos.distanceTo(b.position);
            if (d < bestD) {
                bestD = d;
                best = b;
            }
        }
        return best;
    },

    _findTavernForFoodGuest(fromPos) {
        return this._nearestTavernWith(fromPos, (t) => {
            if (typeof t.getVisitorFoodClaimable === 'function') return t.getVisitorFoodClaimable() >= 1;
            const f = t.getResourceAmount('fried_fish') || 0;
            const m = t.getResourceAmount('fried_meat') || 0;
            return f >= 1 || m >= 1;
        });
    },

    _findTavernForWaterGuest(fromPos) {
        return this._nearestTavernWith(fromPos, (t) => {
            if (typeof t.getVisitorWaterClaimable === 'function') return t.getVisitorWaterClaimable() >= 1;
            return (t.getResourceAmount('drinking_water') || 0) >= 1;
        });
    },

    _newTavernReserveTicket() {
        return (
            (typeof crypto !== 'undefined' && crypto.randomUUID && crypto.randomUUID()) ||
            Math.random().toString(36).slice(2, 11) + Date.now().toString(36)
        );
    },

    _findTavernForFoodReserve(agent, fromPos) {
        const list = [];
        if (!agent || typeof buildings === 'undefined' || !Array.isArray(buildings)) return null;
        for (const b of buildings) {
            if (!b || b.type !== 'tavern' || typeof b.tryReserveVisitorFood !== 'function') continue;
            if (b.getVisitorFoodClaimable() < 1) continue;
            list.push({ b, d: fromPos.distanceTo(b.position) });
        }
        list.sort((a, c) => a.d - c.d);
        for (const { b } of list) {
            agent.staffNeedTavernReserveTicket = this._newTavernReserveTicket();
            if (b.tryReserveVisitorFood(agent)) return b;
        }
        agent.staffNeedTavernReserveTicket = null;
        return null;
    },

    _findTavernForWaterReserve(agent, fromPos) {
        const list = [];
        if (!agent || typeof buildings === 'undefined' || !Array.isArray(buildings)) return null;
        for (const b of buildings) {
            if (!b || b.type !== 'tavern' || typeof b.tryReserveVisitorWater !== 'function') continue;
            if (b.getVisitorWaterClaimable() < 1) continue;
            list.push({ b, d: fromPos.distanceTo(b.position) });
        }
        list.sort((a, c) => a.d - c.d);
        for (const { b } of list) {
            agent.staffNeedTavernReserveTicket = this._newTavernReserveTicket();
            if (b.tryReserveVisitorWater(agent)) return b;
        }
        agent.staffNeedTavernReserveTicket = null;
        return null;
    },

    _releaseVisitorTavernReservation(agent) {
        if (!agent || agent.staffNeedVisitorReserved !== true) return;
        const tid = agent.staffNeedTavernId;
        const t =
            typeof buildings !== 'undefined' && Array.isArray(buildings) && tid
                ? buildings.find((b) => b.id === tid)
                : null;
        if (t && t.type === 'tavern' && typeof t.releaseVisitorReservationForAgent === 'function') {
            t.releaseVisitorReservationForAgent(agent);
        }
        agent.staffNeedVisitorReserved = false;
        agent.staffNeedTavernReserveTicket = null;
    },

    _staffProvisionTargetKey(home, carryType) {
        if (!home || home.type !== 'tavern' || !carryType) return carryType;
        if (carryType === 'drinking_water') return 'staff_drinking_water';
        if (carryType === 'fried_fish') return 'staff_fried_fish';
        if (carryType === 'fried_meat') return 'staff_fried_meat';
        return carryType;
    },

    _takeOneWaterFromHome(home) {
        if (!home) return false;
        const key = home.type === 'tavern' ? 'staff_drinking_water' : 'drinking_water';
        if ((home.getResourceAmount(key) || 0) < 1) return false;
        home.takeResource(key, 1);
        return true;
    },

    _resolveThirstFirst(agent, home) {
        const c = this._critical();
        const thirstCrit = agent.thirst >= c;
        const hungerCrit = agent.hunger >= c;
        if (thirstCrit && (!hungerCrit || agent.thirst >= agent.hunger)) return 'water';
        if (hungerCrit) return 'food';
        if (thirstCrit) return 'water';
        return null;
    },

    /** Ближайший лес (forest / oak_forest), без проверки запаса дерева. */
    _nearestForestAny(fromPos) {
        let best = null;
        let bestD = Infinity;
        if (typeof forests === 'undefined' || !Array.isArray(forests)) return null;
        for (const f of forests) {
            if (!f || !f.position) continue;
            const t = f.type;
            if (t !== 'forest' && t !== 'oak_forest') continue;
            const d = fromPos.distanceTo(f.position);
            if (d < bestD) {
                bestD = d;
                best = f;
            }
        }
        return best;
    },

    /** Ближайший участок косяка рыбы, без проверки запаса. */
    _nearestFishSchoolAny(fromPos) {
        let best = null;
        let bestD = Infinity;
        const list = typeof fishSchools !== 'undefined' && Array.isArray(fishSchools) ? fishSchools : [];
        for (const s of list) {
            if (!s || !s.position) continue;
            const d = fromPos.distanceTo(s.position);
            if (d < bestD) {
                bestD = d;
                best = s;
            }
        }
        return best;
    },

    _resolveForestById(id) {
        if (!id || typeof forests === 'undefined' || !Array.isArray(forests)) return null;
        return forests.find((f) => f && f.id === id) || null;
    },

    _resolveFishSchoolById(id) {
        if (!id || typeof fishSchools === 'undefined' || !Array.isArray(fishSchools)) return null;
        return fishSchools.find((s) => s && s.id === id) || null;
    },

    /**
     * @param allowStartNeed — можно ли начать поход за едой/водой (не прерывать текущий рейс грузчика / рубку).
     * @returns {boolean} true — кадр полностью обработан потребностями (основную логику не вызывать).
     */
    tick(agent, home, deltaTime, allowStartNeed = true) {
        this.init(agent, { allowSelfFetch: agent.staffNeedsAllowSelfFetch !== false });
        if (typeof agent.staffNeedVisitorReserved !== 'boolean') {
            agent.staffNeedVisitorReserved = false;
        }
        if (agent.staffNeedTavernReserveTicket === undefined) {
            agent.staffNeedTavernReserveTicket = null;
        }
        if (agent.staffNeedEmergencyTargetId === undefined) {
            agent.staffNeedEmergencyTargetId = null;
        }
        const h = home || this._homeBuilding(agent);
        if (!h) return false;

        if (!agent.staffNeedPhase) {
            const dtWall = this._realWallMsForThisTick(deltaTime);
            agent.hunger = Math.min(1, Math.max(0, agent.hunger + this._hungerRate(dtWall)));
            agent.thirst = Math.min(1, Math.max(0, agent.thirst + this._thirstRate(dtWall)));
        }

        const need = this._resolveThirstFirst(agent, h);

        if (!agent.staffNeedPhase && allowStartNeed) {
            const atHome = this.agentNearHome(agent, h);
            const wRaw = typeof getStaffWorkerCount === 'function' ? getStaffWorkerCount(h) : 0;
            const W = wRaw > 0 ? wRaw : 0;

            if (need === 'water' && atHome && this._waterAtHome(h) >= 1) {
                this._takeOneWaterFromHome(h);
                agent.staffNeedPhase = 'drinking';
                agent.staffNeedTimer = 0;
            } else if (need === 'food' && atHome && this._foodAtHome(h) >= 1) {
                this._takeOneFoodFromHome(h);
                agent.staffNeedPhase = 'eating';
                agent.staffNeedTimer = 0;
            } else if (agent.staffNeedsAllowSelfFetch) {
                const mustFetchWater = need === 'water' && (!atHome || this._waterAtHome(h) < 1);
                const mustFetchFood = need === 'food' && (!atHome || this._foodAtHome(h) < 1);
                const restockWater = !need && W > 0 && this._waterAtHome(h) < W;
                const restockFood = !need && W > 0 && this._foodAtHome(h) < W;

                let want = null;
                let tavern = null;

                if (mustFetchWater) {
                    tavern = this._findTavernForWaterReserve(agent, agent.position);
                    if (tavern) want = 'water';
                }
                if (!want && mustFetchFood) {
                    tavern = this._findTavernForFoodReserve(agent, agent.position);
                    if (tavern) want = 'food';
                }
                if (!want && restockWater) {
                    tavern = this._findTavernForWaterReserve(agent, agent.position);
                    if (tavern) want = 'water';
                }
                if (!want && restockFood) {
                    tavern = this._findTavernForFoodReserve(agent, agent.position);
                    if (tavern) want = 'food';
                }

                if (want && tavern) {
                    agent.staffNeedVisitorReserved = true;
                    agent.staffNeedPhase = 'walk_tavern';
                    agent.staffNeedTavernId = tavern.id;
                    agent.staffNeedWant = want;
                    agent.staffNeedCarryType = null;
                    agent.pathWaypoints = [];
                }
            }

            if (!agent.staffNeedPhase) {
                if (
                    need === 'food' &&
                    (!atHome || this._foodAtHome(h) < 1) &&
                    !this._findTavernForFoodGuest(agent.position)
                ) {
                    const fr = this._nearestForestAny(agent.position);
                    if (fr) {
                        agent.staffNeedPhase = 'walk_forest_emergency';
                        agent.staffNeedEmergencyTargetId = fr.id;
                        agent.staffNeedTimer = 0;
                        agent.pathWaypoints = [];
                    }
                }
            }
            if (!agent.staffNeedPhase) {
                if (
                    need === 'water' &&
                    (!atHome || this._waterAtHome(h) < 1) &&
                    !this._findTavernForWaterGuest(agent.position)
                ) {
                    const fsch = this._nearestFishSchoolAny(agent.position);
                    if (fsch) {
                        agent.staffNeedPhase = 'walk_fish_emergency';
                        agent.staffNeedEmergencyTargetId = fsch.id;
                        agent.staffNeedTimer = 0;
                        agent.pathWaypoints = [];
                    }
                }
            }
        }

        if (!need && !agent.staffNeedPhase) return false;

        if (!agent.staffNeedPhase) return false;

        const sp = this._speed(agent);

        switch (agent.staffNeedPhase) {
            case 'eating':
                agent.staffNeedTimer += deltaTime;
                if (agent.staffNeedTimer >= this._eatMs()) {
                    agent.hunger = 0;
                    agent.staffNeedPhase = null;
                    agent.staffNeedTimer = 0;
                    agent.staffNeedEmergencyTargetId = null;
                }
                return true;

            case 'drinking':
                agent.staffNeedTimer += deltaTime;
                if (agent.staffNeedTimer >= this._drinkMs()) {
                    agent.thirst = 0;
                    agent.staffNeedPhase = null;
                    agent.staffNeedTimer = 0;
                    agent.staffNeedEmergencyTargetId = null;
                }
                return true;

            case 'walk_tavern': {
                const tavern = buildings.find((b) => b.id === agent.staffNeedTavernId);
                if (!tavern || tavern.type !== 'tavern') {
                    this._releaseVisitorTavernReservation(agent);
                    agent.staffNeedPhase = 'walk_home_after_need_fail';
                    agent.pathWaypoints = [];
                    agent.staffNeedTavernId = null;
                    return true;
                }
                if (!agent.pathWaypoints || agent.pathWaypoints.length === 0) {
                    if (this.agentNearHome(agent, h)) {
                        agent.pathWaypoints = this._pathFromHomeToBuilding(agent, h, tavern);
                    } else {
                        agent.pathWaypoints =
                            typeof pathWaypointsToBuildingInterior === 'function'
                                ? pathWaypointsToBuildingInterior(agent.position, tavern)
                                : pathWaypointsOrFallback(
                                      findPath(agent.position, tavern.position, [tavern.id]),
                                      tavern.position
                                  );
                    }
                }
                if (agent.pathWaypoints && agent.pathWaypoints.length > 0) {
                    this._updateFacingToCurrentWaypoint(agent);
                    if (agent.position.moveTowards(agent.pathWaypoints[0], sp, deltaTime)) {
                        agent.pathWaypoints.shift();
                    }
                }
                if (!agent.pathWaypoints || agent.pathWaypoints.length === 0) {
                    const w = agent.staffNeedWant;
                    if (w === 'water') {
                        if (tavern.takeResource('drinking_water', 1) > 0) {
                            this._releaseVisitorTavernReservation(agent);
                            agent.staffNeedCarryType = 'drinking_water';
                        }
                    } else {
                        if ((tavern.getResourceAmount('fried_fish') || 0) >= 1) {
                            tavern.takeResource('fried_fish', 1);
                            this._releaseVisitorTavernReservation(agent);
                            agent.staffNeedCarryType = 'fried_fish';
                        } else if ((tavern.getResourceAmount('fried_meat') || 0) >= 1) {
                            tavern.takeResource('fried_meat', 1);
                            this._releaseVisitorTavernReservation(agent);
                            agent.staffNeedCarryType = 'fried_meat';
                        }
                    }
                    if (agent.staffNeedCarryType) {
                        agent.staffNeedPhase = 'walk_home_provision';
                        agent.pathWaypoints = [];
                    } else {
                        this._releaseVisitorTavernReservation(agent);
                        agent.staffNeedPhase = 'walk_home_after_need_fail';
                        agent.pathWaypoints = [];
                    }
                }
                return true;
            }

            case 'walk_home_after_need_fail': {
                if (!agent.pathWaypoints || agent.pathWaypoints.length === 0) {
                    agent.pathWaypoints = this._pathStaffReturnHome(agent, h);
                }
                if (agent.pathWaypoints && agent.pathWaypoints.length > 0) {
                    this._updateFacingToCurrentWaypoint(agent);
                    if (agent.position.moveTowards(agent.pathWaypoints[0], sp, deltaTime)) {
                        agent.pathWaypoints.shift();
                    }
                }
                if (!agent.pathWaypoints || agent.pathWaypoints.length === 0) {
                    agent.staffNeedPhase = null;
                    agent.staffNeedTavernId = null;
                    agent.staffNeedWant = null;
                    agent.staffNeedTavernReserveTicket = null;
                    agent.staffNeedEmergencyTargetId = null;
                }
                return true;
            }

            case 'walk_home_provision': {
                if (!agent.pathWaypoints || agent.pathWaypoints.length === 0) {
                    agent.pathWaypoints = this._pathStaffReturnHome(agent, h);
                }
                if (agent.pathWaypoints && agent.pathWaypoints.length > 0) {
                    this._updateFacingToCurrentWaypoint(agent);
                    if (agent.position.moveTowards(agent.pathWaypoints[0], sp, deltaTime)) {
                        agent.pathWaypoints.shift();
                    }
                }
                if (!agent.pathWaypoints || agent.pathWaypoints.length === 0) {
                    const ct = agent.staffNeedCarryType;
                    const destKey = this._staffProvisionTargetKey(h, ct);
                    if (ct && destKey && !h.isStorageFull(destKey)) {
                        h.addResource(destKey, 1);
                    }
                    agent.staffNeedCarryType = null;
                    agent.staffNeedPhase = null;
                    agent.staffNeedTavernId = null;
                    agent.staffNeedWant = null;
                    agent.staffNeedTavernReserveTicket = null;
                    agent.staffNeedEmergencyTargetId = null;
                }
                return true;
            }

            case 'walk_forest_emergency': {
                const fr = this._resolveForestById(agent.staffNeedEmergencyTargetId);
                if (!fr || (fr.type !== 'forest' && fr.type !== 'oak_forest')) {
                    agent.staffNeedPhase = 'walk_home_after_emergency';
                    agent.pathWaypoints = [];
                    agent.staffNeedTimer = 0;
                    return true;
                }
                if (!agent.pathWaypoints || agent.pathWaypoints.length === 0) {
                    if (this.agentNearHome(agent, h)) {
                        agent.pathWaypoints = this._pathFromHomeToBuilding(agent, h, fr);
                    } else {
                        agent.pathWaypoints =
                            typeof pathWaypointsToBuildingInterior === 'function'
                                ? pathWaypointsToBuildingInterior(agent.position, fr)
                                : pathWaypointsOrFallback(
                                      findPath(agent.position, fr.position, [fr.id]),
                                      fr.position
                                  );
                    }
                }
                if (agent.pathWaypoints && agent.pathWaypoints.length > 0) {
                    this._updateFacingToCurrentWaypoint(agent);
                    if (agent.position.moveTowards(agent.pathWaypoints[0], sp, deltaTime)) {
                        agent.pathWaypoints.shift();
                    }
                }
                if (!agent.pathWaypoints || agent.pathWaypoints.length === 0) {
                    agent.staffNeedPhase = 'forest_emergency_forage';
                    agent.staffNeedTimer = 0;
                }
                return true;
            }

            case 'forest_emergency_forage': {
                agent.staffNeedTimer += this._realWallMsForThisTick(deltaTime);
                if (agent.staffNeedTimer >= this._emergencyForageMs()) {
                    agent.hunger = Math.max(0, agent.hunger - this._emergencyReliefDelta());
                    agent.staffNeedPhase = 'walk_home_after_emergency';
                    agent.staffNeedTimer = 0;
                    agent.pathWaypoints = [];
                }
                return true;
            }

            case 'walk_fish_emergency': {
                const fsch = this._resolveFishSchoolById(agent.staffNeedEmergencyTargetId);
                if (!fsch) {
                    agent.staffNeedPhase = 'walk_home_after_emergency';
                    agent.pathWaypoints = [];
                    agent.staffNeedTimer = 0;
                    return true;
                }
                if (!agent.pathWaypoints || agent.pathWaypoints.length === 0) {
                    if (this.agentNearHome(agent, h)) {
                        agent.pathWaypoints = this._pathFromHomeToBuilding(agent, h, fsch);
                    } else {
                        agent.pathWaypoints =
                            typeof pathWaypointsToBuildingInterior === 'function'
                                ? pathWaypointsToBuildingInterior(agent.position, fsch)
                                : pathWaypointsOrFallback(
                                      findPath(agent.position, fsch.position, [fsch.id]),
                                      fsch.position
                                  );
                    }
                }
                if (agent.pathWaypoints && agent.pathWaypoints.length > 0) {
                    this._updateFacingToCurrentWaypoint(agent);
                    if (agent.position.moveTowards(agent.pathWaypoints[0], sp, deltaTime)) {
                        agent.pathWaypoints.shift();
                    }
                }
                if (!agent.pathWaypoints || agent.pathWaypoints.length === 0) {
                    agent.staffNeedPhase = 'fish_emergency_water';
                    agent.staffNeedTimer = 0;
                }
                return true;
            }

            case 'fish_emergency_water': {
                agent.staffNeedTimer += this._realWallMsForThisTick(deltaTime);
                if (agent.staffNeedTimer >= this._emergencyForageMs()) {
                    agent.thirst = Math.max(0, agent.thirst - this._emergencyReliefDelta());
                    agent.staffNeedPhase = 'walk_home_after_emergency';
                    agent.staffNeedTimer = 0;
                    agent.pathWaypoints = [];
                }
                return true;
            }

            case 'walk_home_after_emergency': {
                if (!agent.pathWaypoints || agent.pathWaypoints.length === 0) {
                    agent.pathWaypoints = this._pathStaffReturnHome(agent, h);
                }
                if (agent.pathWaypoints && agent.pathWaypoints.length > 0) {
                    this._updateFacingToCurrentWaypoint(agent);
                    if (agent.position.moveTowards(agent.pathWaypoints[0], sp, deltaTime)) {
                        agent.pathWaypoints.shift();
                    }
                }
                if (!agent.pathWaypoints || agent.pathWaypoints.length === 0) {
                    agent.staffNeedPhase = null;
                    agent.staffNeedEmergencyTargetId = null;
                    agent.staffNeedTimer = 0;
                }
                return true;
            }

            default:
                agent.staffNeedPhase = null;
                agent.staffNeedVisitorReserved = false;
                agent.staffNeedTavernReserveTicket = null;
                agent.staffNeedEmergencyTargetId = null;
                return false;
        }
    },

    /**
     * Блокировать начало нового рабочего шага: критика голода/жажды, активная фаза потребностей,
     * или неполный склад провианта при возможности привезти из харчевни (самовыезд).
     */
    shouldDeferWork(agent) {
        this.init(agent, {});
        const c = this._critical();
        if (agent.staffNeedPhase) return true;
        if (agent.hunger >= c || agent.thirst >= c) return true;
        if (agent.staffNeedsAllowSelfFetch === false) return false;
        const h = this._homeBuilding(agent);
        if (!h || !agent.position) return false;
        const W = typeof getStaffWorkerCount === 'function' ? getStaffWorkerCount(h) : 0;
        if (W <= 0) return false;
        if (this._waterAtHome(h) < W && this._findTavernForWaterGuest(agent.position)) return true;
        if (this._foodAtHome(h) < W && this._findTavernForFoodGuest(agent.position)) return true;
        return false;
    },
};

function getStaffWorkerCount(building) {
    if (!building) return 0;
    const t = building.type;
    if (t === 'warehouse' || t === 'warehouse_grocery') {
        return Array.isArray(building.workers) ? building.workers.length : 0;
    }
    if (t === 'builder_hut') return 2;
    if (t === 'tavern') return 1;
    if (t === 'specialists_hall') {
        if (building.underConstruction) return 0;
        return building.owner ? 1 : 0;
    }
    if (t === 'universal_workshop') {
        return building.master ? 1 : 0;
    }
    if (t === 'residential_house' && Array.isArray(building.slots)) {
        return building.slots.reduce((n, s) => n + (s && s.worker ? 1 : 0), 0);
    }
    if (
        t === 'lumberjack_hut' ||
        t === 'oak_lumberjack_hut' ||
        t === 'drovosek_hut' ||
        t === 'lumberjack_hut_oak' ||
        t === 'fisher_hut' ||
        t === 'hunter_hut' ||
        t === 'farm' ||
        t === 'forester_hut' ||
        t === 'forester_hut_oak' ||
        t === 'sand_digger_hut' ||
        t === 'clay_miner_hut' ||
        t === 'stone_mason_hut' ||
        t === 'sawmill' ||
        t === 'mill' ||
        t === 'bakery' ||
        t === 'charcoal_burner_hut' ||
        t === 'copper_smeltery' ||
        t === 'tin_smeltery' ||
        t === 'bronze_smeltery' ||
        t === 'boilermaker_hut' ||
        t === 'pig_farm' ||
        t === 'butcher_shop' ||
        t === 'sausage_factory' ||
        t === 'tannery' ||
        t === 'flax_workshop' ||
        t === 'spinning_workshop' ||
        t === 'paper_factory' ||
        t === 'book_workshop' ||
        t === 'armor_workshop' ||
        t === 'bronze_forge' ||
        t === 'bronze_weapons_workshop' ||
        t === 'carpenter_shop' ||
        t === 'carpenter_shop_v2' ||
        t === 'pottery_shop'
    ) {
        return 1;
    }
    return 0;
}

function getStaffProvisionCapacity(building, resourceType) {
    const w = getStaffWorkerCount(building);
    if (w <= 0) return 0;
    if (
        resourceType === 'fried_fish' ||
        resourceType === 'fried_meat' ||
        resourceType === 'drinking_water' ||
        resourceType === 'staff_fried_fish' ||
        resourceType === 'staff_fried_meat' ||
        resourceType === 'staff_drinking_water'
    ) {
        return w;
    }
    return 0;
}
