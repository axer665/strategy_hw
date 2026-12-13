// Лесоруб
class Lumberjack {
    constructor(hut) {
        this.hut = hut;
        this.state = 'preparing';
        this.stateTimer = 0;
        this.workTimer = 0;
        this.currentForest = null;
        this.currentTree = null;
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
        const res = this.hut.harvestResourceType || 'wood';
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
        this.workTimer += deltaTime;

        if (this.workTimer >= T.workDur && (this.state === 'preparing' || this.state === 'idle')) {
            this.state = 'resting';
            this.stateTimer = 0;
        }

        switch (this.state) {
            case 'preparing':
                this.stateTimer += deltaTime;
                if (this.stateTimer >= T.prepare) {
                    if (!this._hutCanAcceptHarvest()) {
                        this.currentForest = null;
                        this.state = 'idle';
                        this._idleBecauseStorageFull = true;
                    } else {
                        this._idleBecauseStorageFull = false;
                        this.findNearestForest();
                        this.state = this.currentForest ? 'going_to_forest' : 'idle';
                    }
                    this.stateTimer = 0;
                }
                break;

            case 'going_to_forest':
                if (!this._hutCanAcceptHarvest()) {
                    this.currentForest = null;
                    this.pathWaypoints = [];
                    this.state = 'returning';
                    break;
                }
                if (this.currentForest) {
                    if (!this.pathWaypoints || this.pathWaypoints.length === 0) {
                        const dest = this.currentForest;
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
                                this.state = 'searching_tree';
                                this.stateTimer = 0;
                            }
                        }
                    }
                }
                break;

            case 'searching_tree':
                if (!this._hutCanAcceptHarvest()) {
                    this.currentForest = null;
                    this.currentTree = null;
                    this.pathWaypoints = [];
                    this.state = 'returning';
                    this.stateTimer = 0;
                    break;
                }
                this.stateTimer += deltaTime;
                if (this.stateTimer >= T.search) {
                    if (!this.currentForest ||
                        !this.currentForest.hasResources ||
                        !this.currentForest.hasResources() ||
                        !Array.isArray(this.currentForest.trees) ||
                        this.currentForest.trees.length === 0) {
                        // Лес временно недоступен/пуст — безопасно возвращаемся в подготовку.
                        this.currentTree = null;
                        this.state = 'preparing';
                    } else {
                        this.currentTree = this.currentForest.trees[0];
                        this.state = 'chopping';
                    }
                    this.stateTimer = 0;
                }
                break;

            case 'chopping':
                this.stateTimer += deltaTime;
                if (this.stateTimer >= T.chop) {
                    if (!this._hutCanAcceptHarvest()) {
                        this.currentForest = null;
                        this.currentTree = null;
                        this.pathWaypoints = [];
                        this.state = 'returning';
                        this.stateTimer = 0;
                        break;
                    }
                    const harvestAmount = this.getHarvestAmount();
                    const gathered = this.currentForest && this.currentForest.harvest
                        ? this.currentForest.harvest(harvestAmount)
                        : 0;
                    if (gathered > 0) {
                        this.isCarrying = true;
                        this.carryAmount = gathered;
                        this.state = 'returning';
                    } else {
                        this.isCarrying = false;
                        this.carryAmount = 0;
                        this.currentTree = null;
                        this.state = 'preparing';
                    }
                    this.stateTimer = 0;
                }
                break;

            case 'returning':
                if (!this.pathWaypoints || this.pathWaypoints.length === 0) {
                    const fr = this.currentForest;
                    const hw =
                        typeof getBuildingWorkWorldPosition === 'function'
                            ? getBuildingWorkWorldPosition(this.hut)
                            : this.hut.position;
                    const goal = new Vector2(hw.x, hw.y);
                    this.pathWaypoints =
                        fr && typeof pathWaypointsFromBuildingInterior === 'function'
                            ? pathWaypointsFromBuildingInterior(
                                  this.position,
                                  fr,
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
                    const outResource = this.hut && this.hut.harvestResourceType ? this.hut.harvestResourceType : 'wood';
                    if (this.isCarrying) {
                        if (!this.hut.isStorageFull(outResource)) {
                            this.hut.addResource(outResource, this.carryAmount || 1);
                            this.isCarrying = false;
                            this.carryAmount = 0;
                            this._idleBecauseStorageFull = false;
                            this.state = 'preparing';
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

            case 'idle':
                if (this.isCarrying) {
                    this.state = 'storing';
                    this.stateTimer = 0;
                    break;
                }
                if (typeof StaffNeeds !== 'undefined' && !StaffNeeds.agentNearHome(this, this.hut)) {
                    this.currentForest = null;
                    this.currentTree = null;
                    this.pathWaypoints = [];
                    this.state = 'returning';
                    this.stateTimer = 0;
                    break;
                }
                if (!this.hut.isStorageFull(this.hut && this.hut.harvestResourceType ? this.hut.harvestResourceType : 'wood')) {
                    this._idleBecauseStorageFull = false;
                    this.state = 'preparing';
                    this.stateTimer = 0;
                }
                break;

            case 'resting':
                if (this._idleBecauseStorageFull && this._hutCanAcceptHarvest()) {
                    this.workTimer = 0;
                    this.state = 'preparing';
                    this.stateTimer = 0;
                    this._idleBecauseStorageFull = false;
                    break;
                }
                this.stateTimer += deltaTime;
                if (this.stateTimer >= T.breakT) {
                    this.workTimer = 0;
                    this.state = 'preparing';
                    this.stateTimer = 0;
                    this._idleBecauseStorageFull = false;
                }
                break;
        }
    }

    findNearestForest() {
        let nearest = null;
        let minDistance = Infinity;
        const targetForestResource = this.hut && this.hut.targetForestResourceType ? this.hut.targetForestResourceType : 'wood';

        forests.forEach(forest => {
            if (!forest || (forest.resourceType || 'wood') !== targetForestResource) return;
            if (typeof forest.hasResources === 'function' && !forest.hasResources()) return;
            const distance = this.position.distanceTo(forest.position);
            if (distance < minDistance) {
                minDistance = distance;
                nearest = forest;
            }
        });

        this.currentForest = nearest;
    }

    draw(ctx) {
        const colors = {
            'preparing': '#FFA500',
            'going_to_forest': '#FFFF00',
            'searching_tree': '#FFD700',
            'chopping': '#FF4500',
            'returning': '#FF6347',
            'storing': '#8B4513',
            'idle': '#808080',
            'resting': '#4169E1'
        };
        const stateColor = colors[this.state] || '#FFFFFF';

        let pos;
        let r;
        if (typeof drawCharacterSpriteAtWorld === 'function') {
            const walkingPath = this.pathWaypoints && this.pathWaypoints.length > 0;
            // Не передаём walkAnimTime: фаза шага считается от performance.now() в CharacterSprites,
            // как у остальных с видом lumberjack — иначе при simDt > реального кадра анимация ускоряется.
            r = drawCharacterSpriteAtWorld(ctx, 'lumberjack', this.facing, this.position.x, this.position.y, {
                fillStyle: stateColor,
                radius: 5,
                walkPlaying: walkingPath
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
            ctx.fillStyle = '#8B4513';
            const box = Math.max(3, 4 * r.scale);
            ctx.fillRect(pos.x - box / 2, pos.y - (r.sw || 40) * 0.35, box, box);
            ctx.restore();
        }
    }
}
