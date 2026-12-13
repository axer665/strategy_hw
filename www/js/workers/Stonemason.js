// Каменотес: карьер → дом; после выгрузки — обработка (каменные блоки), затем пауза (как у глиномеса).
class Stonemason {
    constructor(hut) {
        this.hut = hut;
        this.state = 'preparing';
        this.stateTimer = 0;
        this.currentQuarry = null;
        const hp =
            typeof getBuildingWorkWorldPosition === 'function' ? getBuildingWorkWorldPosition(hut) : hut.position;
        this.position = new Vector2(hp.x, hp.y);
        this.isCarrying = false;
        this.carryAmount = 0;
        this.harvestPower = 1;
        this.pathWaypoints = [];
        this.facing = 's';
        this._idleBecauseStorageFull = false;
    }

    getHarvestAmount() {
        const p =
            typeof getBuildingLevelModifiers === 'function'
                ? getBuildingLevelModifiers(this.hut).productionFactor
                : 1;
        return Math.max(1, Math.floor((this.harvestPower || 1) * p));
    }

    _hutCanAcceptHarvest() {
        if (!this.hut) return false;
        const res = this.hut.harvestResourceType || 'stone';
        const cap = this.hut.getStorageCapacity(res);
        if (cap <= 0) return false;
        const cur = this.hut.getResourceAmount(res);
        return cur + this.getHarvestAmount() <= cap;
    }

    _updateFacingFromPath() {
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

    _isValidQuarryTarget(q) {
        if (!q || q.type !== 'stone_quarry') return false;
        if (q.underConstruction) return false;
        if (typeof q.hasResources === 'function' && !q.hasResources()) return false;
        return true;
    }

    update(deltaTime) {
        this._updateFacingFromPath();
        if (typeof StaffNeeds !== 'undefined') {
            const canStart = ['idle', 'resting', 'preparing'].includes(this.state);
            if (StaffNeeds.tick(this, this.hut, deltaTime, canStart)) return;
            if (StaffNeeds.shouldDeferWork(this) && canStart) return;
        }
        const T =
            typeof getLumberjackLikeTimers === 'function'
                ? getLumberjackLikeTimers(this.hut, CONFIG.LUMBERJACK)
                : {
                      prepare: CONFIG.LUMBERJACK.PREPARE_TIME,
                      search: CONFIG.LUMBERJACK.SEARCH_TIME,
                      chop: CONFIG.LUMBERJACK.CHOP_TIME,
                      store: CONFIG.LUMBERJACK.STORE_TIME,
                      breakT: CONFIG.LUMBERJACK.BREAK_TIME,
                      workDur: CONFIG.LUMBERJACK.WORK_DURATION,
                      speed: CONFIG.LUMBERJACK.SPEED,
                      carryRed: CONFIG.LUMBERJACK.CARRY_SPEED_REDUCTION,
                  };
        const d =
            typeof getBuildingLevelModifiers === 'function'
                ? getBuildingLevelModifiers(this.hut).workDurationFactor
                : 1;
        const proc = CONFIG.STONEMASON.PROCESSING_TIME_MS * d;
        const sbreak = CONFIG.STONEMASON.SHORT_BREAK_MS * d;

        switch (this.state) {
            case 'preparing':
                this.stateTimer += deltaTime;
                if (this.stateTimer >= T.prepare) {
                    if (!this._hutCanAcceptHarvest()) {
                        this.currentQuarry = null;
                        this.state = 'idle';
                        this._idleBecauseStorageFull = true;
                    } else {
                        this._idleBecauseStorageFull = false;
                        this.findNearestQuarry();
                        this.state = this.currentQuarry ? 'going_to_quarry' : 'idle';
                    }
                    this.stateTimer = 0;
                }
                break;

            case 'going_to_quarry':
                if (!this._hutCanAcceptHarvest()) {
                    this.currentQuarry = null;
                    this.pathWaypoints = [];
                    this.state = 'returning';
                    break;
                }
                if (!this._isValidQuarryTarget(this.currentQuarry) || buildings.indexOf(this.currentQuarry) < 0) {
                    this.currentQuarry = null;
                    this.pathWaypoints = [];
                    this.state = 'preparing';
                    break;
                }
                if (this.currentQuarry) {
                    if (!this.pathWaypoints || this.pathWaypoints.length === 0) {
                        const dest = this.currentQuarry;
                        const gw =
                            typeof getBuildingWorkWorldPosition === 'function'
                                ? getBuildingWorkWorldPosition(dest)
                                : dest.position;
                        const goal = new Vector2(gw.x, gw.y);
                        this.pathWaypoints =
                            typeof pathWaypointsFromBuildingInterior === 'function'
                                ? pathWaypointsFromBuildingInterior(
                                      this.position,
                                      this.hut,
                                      goal,
                                      dest.id ? [dest.id] : [],
                                      dest
                                  )
                                : typeof pathWaypointsToBuildingInterior === 'function'
                                  ? pathWaypointsToBuildingInterior(this.position, dest)
                                  : findPath(this.position, dest.position, [dest.id]) ||
                                    [new Vector2(dest.position.x, dest.position.y)];
                    }
                    if (this.pathWaypoints && this.pathWaypoints.length > 0) {
                        if (this.position.moveTowards(this.pathWaypoints[0], T.speed, deltaTime)) {
                            this.pathWaypoints.shift();
                            if (this.pathWaypoints.length === 0) {
                                this.state = 'digging_ready';
                                this.stateTimer = 0;
                            }
                        }
                    }
                }
                break;

            case 'digging_ready':
                if (!this._hutCanAcceptHarvest()) {
                    this.currentQuarry = null;
                    this.pathWaypoints = [];
                    this.state = 'returning';
                    this.stateTimer = 0;
                    break;
                }
                if (!this._isValidQuarryTarget(this.currentQuarry) || buildings.indexOf(this.currentQuarry) < 0) {
                    this.currentQuarry = null;
                    this.state = 'preparing';
                    this.stateTimer = 0;
                    break;
                }
                this.stateTimer += deltaTime;
                if (this.stateTimer >= T.search) {
                    if (!this.currentQuarry ||
                        !this.currentQuarry.hasResources ||
                        !this.currentQuarry.hasResources()) {
                        this.currentQuarry = null;
                        this.state = 'preparing';
                    } else {
                        this.state = 'digging';
                    }
                    this.stateTimer = 0;
                }
                break;

            case 'digging':
                if (!this._isValidQuarryTarget(this.currentQuarry) || buildings.indexOf(this.currentQuarry) < 0) {
                    this.currentQuarry = null;
                    this.state = 'preparing';
                    this.stateTimer = 0;
                    break;
                }
                this.stateTimer += deltaTime;
                if (this.stateTimer >= T.chop) {
                    if (!this._hutCanAcceptHarvest()) {
                        this.currentQuarry = null;
                        this.pathWaypoints = [];
                        this.state = 'returning';
                        this.stateTimer = 0;
                        break;
                    }
                    const harvestAmount = this.getHarvestAmount();
                    const gathered = this.currentQuarry && this.currentQuarry.harvest
                        ? this.currentQuarry.harvest(harvestAmount)
                        : 0;
                    if (gathered > 0) {
                        this.isCarrying = true;
                        this.carryAmount = gathered;
                        this.state = 'returning';
                    } else {
                        this.isCarrying = false;
                        this.carryAmount = 0;
                        this.currentQuarry = null;
                        this.state = 'preparing';
                    }
                    this.stateTimer = 0;
                }
                break;

            case 'returning':
                if (!this.pathWaypoints || this.pathWaypoints.length === 0) {
                    const q = this.currentQuarry;
                    const hw =
                        typeof getBuildingWorkWorldPosition === 'function'
                            ? getBuildingWorkWorldPosition(this.hut)
                            : this.hut.position;
                    const goal = new Vector2(hw.x, hw.y);
                    this.pathWaypoints =
                        q && typeof pathWaypointsFromBuildingInterior === 'function'
                            ? pathWaypointsFromBuildingInterior(
                                  this.position,
                                  q,
                                  goal,
                                  this.hut.id ? [this.hut.id] : [],
                                  this.hut
                              )
                            : typeof pathWaypointsToBuildingInterior === 'function'
                              ? pathWaypointsToBuildingInterior(this.position, this.hut)
                              : findPath(this.position, this.hut.position, [this.hut.id]) ||
                                [new Vector2(this.hut.position.x, this.hut.position.y)];
                }
                const speed = T.speed * (1 - (this.isCarrying ? T.carryRed : 0));
                if (this.pathWaypoints && this.pathWaypoints.length > 0) {
                    if (this.position.moveTowards(this.pathWaypoints[0], speed, deltaTime)) {
                        this.pathWaypoints.shift();
                        if (this.pathWaypoints.length === 0) {
                            this.state = 'storing';
                            this.stateTimer = 0;
                        }
                    }
                }
                break;

            case 'storing':
                this.stateTimer += deltaTime;
                if (this.stateTimer >= T.store) {
                    const outResource = this.hut && this.hut.harvestResourceType ? this.hut.harvestResourceType : 'stone';
                    if (this.isCarrying) {
                        if (!this.hut.isStorageFull(outResource)) {
                            this.hut.addResource(outResource, this.carryAmount || 1);
                            this.isCarrying = false;
                            this.carryAmount = 0;
                            this._idleBecauseStorageFull = false;
                            this.state = 'processing';
                            this.stateTimer = 0;
                        } else {
                            this.stateTimer = 0;
                            break;
                        }
                    } else {
                        if (this.hut.isStorageFull(outResource)) {
                            this._idleBecauseStorageFull = true;
                            this.state = 'idle';
                        } else {
                            this._idleBecauseStorageFull = false;
                            this.state = 'preparing';
                        }
                    }
                    this.stateTimer = 0;
                }
                break;

            case 'processing':
                this.stateTimer += deltaTime;
                if (this.stateTimer >= proc) {
                    this.state = 'short_break';
                    this.stateTimer = 0;
                }
                break;

            case 'short_break':
                if (this._idleBecauseStorageFull && this._hutCanAcceptHarvest()) {
                    this.state = 'preparing';
                    this.stateTimer = 0;
                    this._idleBecauseStorageFull = false;
                    break;
                }
                this.stateTimer += deltaTime;
                if (this.stateTimer >= sbreak) {
                    this.state = 'preparing';
                    this.stateTimer = 0;
                    this._idleBecauseStorageFull = false;
                }
                break;

            case 'idle':
                if (this.isCarrying) {
                    this.state = 'storing';
                    this.stateTimer = 0;
                    break;
                }
                if (typeof StaffNeeds !== 'undefined' && !StaffNeeds.agentNearHome(this, this.hut)) {
                    this.currentQuarry = null;
                    this.pathWaypoints = [];
                    this.state = 'returning';
                    this.stateTimer = 0;
                    break;
                }
                if (!this.hut.isStorageFull(this.hut && this.hut.harvestResourceType ? this.hut.harvestResourceType : 'stone')) {
                    this._idleBecauseStorageFull = false;
                    this.state = 'preparing';
                    this.stateTimer = 0;
                }
                break;
        }
    }

    findNearestQuarry() {
        let nearest = null;
        let minDistance = Infinity;
        if (!Array.isArray(buildings)) {
            this.currentQuarry = null;
            return;
        }
        buildings.forEach((b) => {
            if (!this._isValidQuarryTarget(b)) return;
            const distance = this.position.distanceTo(b.position);
            if (distance < minDistance) {
                minDistance = distance;
                nearest = b;
            }
        });
        this.currentQuarry = nearest;
    }

    draw(ctx) {
        const colors = {
            preparing: '#FFA500',
            going_to_quarry: '#FFFF00',
            digging_ready: '#FFD700',
            digging: '#FF4500',
            returning: '#FF6347',
            storing: '#546E7A',
            processing: '#9338a8',
            short_break: '#4169E1',
            idle: '#808080'
        };
        const stateColor = colors[this.state] || '#FFFFFF';

        let pos;
        let r;
        if (typeof drawCharacterSpriteAtWorld === 'function') {
            r = drawCharacterSpriteAtWorld(ctx, 'lumberjack', this.facing, this.position.x, this.position.y, {
                fillStyle: stateColor,
                radius: 5,
                walkPlaying: !!(this.pathWaypoints && this.pathWaypoints.length > 0)
            });
            pos = r.pos;
        } else {
            const toScreen = (wx, wy) =>
                typeof worldToScreenWithCamera === 'function' ? worldToScreenWithCamera(wx, wy) : { x: wx, y: wy };
            pos = toScreen(this.position.x, this.position.y);
            const sc = typeof cameraScale !== 'undefined' ? cameraScale : 1;
            ctx.save();
            if (typeof isometricView !== 'undefined' && isometricView) ctx.setTransform(1, 0, 0, 1, 0, 0);
            ctx.fillStyle = stateColor;
            ctx.beginPath();
            ctx.arc(pos.x, pos.y, 5 * sc, 0, Math.PI * 2);
            ctx.fill();
            ctx.restore();
            r = { pos, sw: 40 * sc, scale: sc, sprite: false };
        }

        if (this.isCarrying) {
            ctx.save();
            if (typeof isometricView !== 'undefined' && isometricView) ctx.setTransform(1, 0, 0, 1, 0, 0);
            ctx.fillStyle = '#78909c';
            const box = Math.max(3, 4 * r.scale);
            ctx.fillRect(pos.x - box / 2, pos.y - (r.sw || 40) * 0.35, box, box);
            ctx.restore();
        }
    }
}
