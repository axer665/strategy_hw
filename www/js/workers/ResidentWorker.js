/**
 * Жилец жилого дома: шахтёр (добыча меди или олова по сменам) или солдат (пока без боевой логики).
 * Специализация шахтёра: «медь» — медная шахта; «олово» (tin) — оловянная шахта.
 */
class ResidentWorker {
    constructor(house, slotIndex, profession) {
        this.id = Math.random().toString(36).substr(2, 10);
        this.house = house;
        this.slotIndex = slotIndex;
        this.profession = profession;
        /** @type {null|'copper'|'tin'} */
        this.specialization = null;
        this.state = 'idle_home';
        this.stateTimer = 0;
        this.searchTimer = 0;
        /** @type {CopperMine|TinMine|null} */
        this.currentMine = null;
        this.shiftWorkCyclesDone = 0;
        const hp =
            typeof getBuildingWorkWorldPosition === 'function' ? getBuildingWorkWorldPosition(house) : house.position;
        this.position = new Vector2(hp.x, hp.y);
        this.pathWaypoints = [];
        this.facing = 's';
        const C = CONFIG.RESIDENT_WORKER;
        this._workMs = C.WORK_SEGMENT_MS;
        this._restMs = C.REST_SEGMENT_MS;
        this._prepareMs = C.PREPARE_BEFORE_MINE_MS;
        this._shiftCycles = C.SHIFT_WORK_CYCLES;
        this._speed = C.SPEED;
    }

    _homePos() {
        const h = this.house;
        if (!h) return this.position;
        return typeof getBuildingWorkWorldPosition === 'function'
            ? getBuildingWorkWorldPosition(h)
            : h.position;
    }

    _mineGoalVec(mine) {
        if (!mine) return null;
        return typeof getBuildingWorkWorldPosition === 'function'
            ? getBuildingWorkWorldPosition(mine)
            : mine.position;
    }

    _updateFacing() {
        if (typeof updateFacingFromWaypoints === 'function') {
            updateFacingFromWaypoints(this);
            return;
        }
        if (!this.pathWaypoints || this.pathWaypoints.length === 0) return;
        const wp = this.pathWaypoints[0];
        const dx = wp.x - this.position.x;
        const dy = wp.y - this.position.y;
        const key =
            typeof worldDeltaToFacingKey === 'function'
                ? worldDeltaToFacingKey(dx, dy)
                : typeof worldDeltaToWorkerDirKey === 'function'
                    ? worldDeltaToWorkerDirKey(dx, dy)
                    : null;
        if (key) this.facing = key;
    }

    _mineBuildingTypeForSpec() {
        if (this.specialization === 'tin') return 'tin_mine';
        if (this.specialization === 'copper') return 'copper_mine';
        return null;
    }

    _mineResourceKey() {
        if (this.specialization === 'tin') return 'tin';
        if (this.specialization === 'copper') return 'copper';
        return null;
    }

    _findMineWithSlot() {
        const want = this._mineBuildingTypeForSpec();
        if (!want) return null;
        const arr = Array.isArray(buildings) ? buildings : [];
        let best = null;
        let bestD = Infinity;
        const from = this._homePos();
        for (const b of arr) {
            if (!b || b.type !== want || b.underConstruction) continue;
            if (typeof b.hasFreeWorkerSlot === 'function' && !b.hasFreeWorkerSlot()) continue;
            const d = from.distanceTo(b.position);
            if (d < bestD) {
                bestD = d;
                best = b;
            }
        }
        return best;
    }

    _releaseMineSlot() {
        if (this.currentMine && typeof this.currentMine.releaseWorkerSlot === 'function') {
            this.currentMine.releaseWorkerSlot(this.id);
        }
        this.currentMine = null;
    }

    setSpecialization(spec) {
        if (this.profession !== 'miner') return false;
        if (spec !== 'copper' && spec !== 'tin') return false;
        this.specialization = spec;
        this.state = 'idle_home';
        this.stateTimer = 0;
        this.pathWaypoints = [];
        this.shiftWorkCyclesDone = 0;
        this.searchTimer = CONFIG.RESIDENT_WORKER.MINE_SEARCH_INTERVAL_MS;
        return true;
    }

    _mineValidForWork(m) {
        return m && buildings.indexOf(m) >= 0 && !m.underConstruction;
    }

    update(deltaTime) {
        this._updateFacing();
        if (this.profession === 'soldier') {
            if (typeof StaffNeeds !== 'undefined') {
                if (StaffNeeds.tick(this, this.house, deltaTime, true)) return;
                if (StaffNeeds.shouldDeferWork(this)) return;
            }
            const hp = this._homePos();
            this.position.x = hp.x;
            this.position.y = hp.y;
            return;
        }
        if (this.profession !== 'miner' || (this.specialization !== 'copper' && this.specialization !== 'tin')) {
            if (typeof StaffNeeds !== 'undefined') {
                if (StaffNeeds.tick(this, this.house, deltaTime, true)) return;
                if (StaffNeeds.shouldDeferWork(this)) return;
            }
            const hp = this._homePos();
            this.position.x = hp.x;
            this.position.y = hp.y;
            return;
        }

        const canStartNeeds = ['idle_home', 'preparing_for_mine'].includes(this.state);
        if (typeof StaffNeeds !== 'undefined') {
            if (StaffNeeds.tick(this, this.house, deltaTime, canStartNeeds)) return;
            if (StaffNeeds.shouldDeferWork(this) && canStartNeeds) return;
        }

        const T = this._speed;
        const assignedHere = (m) =>
            m && typeof m.isWorkerAssigned === 'function' && m.isWorkerAssigned(this.id);

        const resKey = this._mineResourceKey();

        switch (this.state) {
            case 'idle_home': {
                const hp = this._homePos();
                this.position.x = hp.x;
                this.position.y = hp.y;
                this.searchTimer += deltaTime;
                if (this.searchTimer < CONFIG.RESIDENT_WORKER.MINE_SEARCH_INTERVAL_MS) return;
                this.searchTimer = 0;
                const mine = this._findMineWithSlot();
                if (mine && mine.claimWorkerSlot(this.id)) {
                    this.currentMine = mine;
                    this.state = 'preparing_for_mine';
                    this.stateTimer = 0;
                    this.pathWaypoints = [];
                }
                break;
            }
            case 'preparing_for_mine': {
                const hp = this._homePos();
                this.position.x = hp.x;
                this.position.y = hp.y;
                if (!this._mineValidForWork(this.currentMine) || !assignedHere(this.currentMine)) {
                    this._releaseMineSlot();
                    this.state = 'idle_home';
                    this.stateTimer = 0;
                    break;
                }
                this.stateTimer += deltaTime;
                if (this.stateTimer >= this._prepareMs) {
                    const goal = this._mineGoalVec(this.currentMine);
                    if (!goal) {
                        this._releaseMineSlot();
                        this.state = 'idle_home';
                        break;
                    }
                    if (typeof pathWaypointsFromBuildingInterior === 'function' && this.house) {
                        this.pathWaypoints = pathWaypointsFromBuildingInterior(
                            this.position,
                            this.house,
                            goal,
                            this.currentMine.id ? [this.currentMine.id] : [],
                            this.currentMine
                        );
                    } else if (typeof pathWaypointsToBuildingInterior === 'function') {
                        this.pathWaypoints = pathWaypointsToBuildingInterior(this.position, this.currentMine);
                    } else {
                        this.pathWaypoints = [new Vector2(goal.x, goal.y)];
                    }
                    this.state = 'going_to_mine';
                    this.stateTimer = 0;
                }
                break;
            }
            case 'going_to_mine': {
                if (!this._mineValidForWork(this.currentMine) || !assignedHere(this.currentMine)) {
                    this.pathWaypoints = [];
                    this._releaseMineSlot();
                    this.state = 'idle_home';
                    this.stateTimer = 0;
                    break;
                }
                if (!this.pathWaypoints || this.pathWaypoints.length === 0) {
                    this.shiftWorkCyclesDone = 0;
                    this.state = 'at_mine_work';
                    this.stateTimer = 0;
                    const g = this._mineGoalVec(this.currentMine);
                    if (g) {
                        this.position.x = g.x;
                        this.position.y = g.y;
                    }
                    break;
                }
                if (this.pathWaypoints.length > 0) {
                    if (this.position.moveTowards(this.pathWaypoints[0], T, deltaTime)) {
                        this.pathWaypoints.shift();
                    }
                }
                break;
            }
            case 'at_mine_work': {
                if (!this._mineValidForWork(this.currentMine) || !assignedHere(this.currentMine)) {
                    this._releaseMineSlot();
                    this.state = 'returning_home';
                    this.stateTimer = 0;
                    this.pathWaypoints = [];
                    break;
                }
                const g = this._mineGoalVec(this.currentMine);
                if (g) {
                    this.position.x = g.x;
                    this.position.y = g.y;
                }
                this.stateTimer += deltaTime;
                if (this.stateTimer >= this._workMs) {
                    if (this.currentMine && typeof this.currentMine.addResource === 'function' && resKey) {
                        this.currentMine.addResource(resKey, 1);
                    }
                    this.shiftWorkCyclesDone += 1;
                    if (this.shiftWorkCyclesDone >= this._shiftCycles) {
                        this.state = 'returning_home';
                        this.stateTimer = 0;
                        this.pathWaypoints = [];
                    } else {
                        this.state = 'at_mine_rest';
                        this.stateTimer = 0;
                    }
                }
                break;
            }
            case 'at_mine_rest': {
                if (!this._mineValidForWork(this.currentMine) || !assignedHere(this.currentMine)) {
                    this._releaseMineSlot();
                    this.state = 'returning_home';
                    this.stateTimer = 0;
                    this.pathWaypoints = [];
                    break;
                }
                const g = this._mineGoalVec(this.currentMine);
                if (g) {
                    this.position.x = g.x;
                    this.position.y = g.y;
                }
                this.stateTimer += deltaTime;
                if (this.stateTimer >= this._restMs) {
                    this.state = 'at_mine_work';
                    this.stateTimer = 0;
                }
                break;
            }
            case 'returning_home': {
                const hp = this._homePos();
                const exitMine = this.currentMine;
                if (!this.pathWaypoints || this.pathWaypoints.length === 0) {
                    if (exitMine && this.house && typeof pathWaypointsFromBuildingInterior === 'function') {
                        this.pathWaypoints = pathWaypointsFromBuildingInterior(
                            this.position,
                            exitMine,
                            hp,
                            this.house.id ? [this.house.id] : [],
                            this.house
                        );
                    } else if (typeof pathWaypointsToBuildingInterior === 'function' && this.house) {
                        this.pathWaypoints = pathWaypointsToBuildingInterior(this.position, this.house);
                    } else {
                        this.pathWaypoints = [new Vector2(hp.x, hp.y)];
                    }
                }
                if (this.pathWaypoints && this.pathWaypoints.length > 0) {
                    if (this.position.moveTowards(this.pathWaypoints[0], T, deltaTime)) {
                        this.pathWaypoints.shift();
                    }
                }
                if (!this.pathWaypoints || this.pathWaypoints.length === 0) {
                    this.position.x = hp.x;
                    this.position.y = hp.y;
                    this._releaseMineSlot();
                    this.state = 'idle_home';
                    this.stateTimer = 0;
                    this.shiftWorkCyclesDone = 0;
                }
                break;
            }
            default:
                this.state = 'idle_home';
        }
    }

    draw(ctx, house) {
        if (!house) return;
        const color =
            this.profession === 'soldier'
                ? '#5c6bc0'
                : this.specialization === 'copper'
                    ? '#b87333'
                    : this.specialization === 'tin'
                        ? '#90a4ae'
                        : '#78909c';
        if (typeof drawCharacterSpriteAtWorld === 'function') {
            drawCharacterSpriteAtWorld(ctx, 'lumberjack', this.facing, this.position.x, this.position.y, {
                fillStyle: color,
                radius: 5,
                walkPlaying: !!(this.pathWaypoints && this.pathWaypoints.length > 0)
            });
            return;
        }
        const toScreen = (wx, wy) =>
            typeof worldToScreenWithCamera === 'function' ? worldToScreenWithCamera(wx, wy) : { x: wx, y: wy };
        const sc = typeof cameraScale !== 'undefined' ? cameraScale : 1;
        const pos = toScreen(this.position.x, this.position.y);
        ctx.save();
        if (typeof isometricView !== 'undefined' && isometricView) ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.fillStyle = color;
        ctx.beginPath();
        ctx.arc(pos.x, pos.y, 4 * sc, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#fff';
        ctx.lineWidth = 1;
        ctx.stroke();
        ctx.restore();
    }
}
