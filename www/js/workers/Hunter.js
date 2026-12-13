// Охотник: добыча туш на wild_animals → дом → разделка 60 с → отдых 5 с → мясо + шкуры.
class Hunter {
    constructor(hut) {
        this.hut = hut;
        this.state = 'preparing';
        this.stateTimer = 0;
        this.workTimer = 0;
        this.currentWild = null;
        const hp =
            typeof getBuildingWorkWorldPosition === 'function' ? getBuildingWorkWorldPosition(hut) : hut.position;
        this.position = new Vector2(hp.x, hp.y);
        this.isCarrying = false;
        this.carryAmount = 0;
        this.carryingType = null;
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

    _canStartHunt() {
        return this.hut && typeof this.hut.canAcceptMoreProduce === 'function' && this.hut.canAcceptMoreProduce();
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
            typeof getHunterTimers === 'function'
                ? getHunterTimers(this.hut)
                : {
                      prepare: CONFIG.HUNTER.PREPARE_TIME,
                      search: CONFIG.HUNTER.SEARCH_TIME,
                      chop: CONFIG.HUNTER.CHOP_TIME,
                      workDur: CONFIG.HUNTER.WORK_DURATION,
                      breakT: CONFIG.HUNTER.BREAK_TIME,
                      butcher: CONFIG.HUNTER.BUTCHER_TIME_MS,
                      postButcher: CONFIG.HUNTER.POST_BUTCHER_REST_MS,
                      speed: CONFIG.HUNTER.SPEED,
                      carryRed: CONFIG.HUNTER.CARRY_SPEED_REDUCTION,
                  };
        this.workTimer += deltaTime;

        if (this.workTimer >= T.workDur &&
            (this.state === 'preparing' || this.state === 'idle' || this.state === 'short_break')) {
            this.state = 'resting';
            this.stateTimer = 0;
        }

        switch (this.state) {
            case 'preparing':
                this.stateTimer += deltaTime;
                if (this.stateTimer >= T.prepare) {
                    if (!this._canStartHunt()) {
                        this.currentWild = null;
                        this.state = 'idle';
                        this._idleBecauseStorageFull = true;
                    } else {
                        this._idleBecauseStorageFull = false;
                        this.findNearestWild();
                        this.state = this.currentWild ? 'going_to_herd' : 'idle';
                    }
                    this.stateTimer = 0;
                }
                break;

            case 'going_to_herd':
                if (!this._canStartHunt()) {
                    this.currentWild = null;
                    this.pathWaypoints = [];
                    this.state = 'preparing';
                    this.stateTimer = 0;
                    break;
                }
                if (this.currentWild) {
                    if (!this.pathWaypoints || this.pathWaypoints.length === 0) {
                        const dest = this.currentWild;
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
                                this.state = 'searching_spot';
                                this.stateTimer = 0;
                            }
                        }
                    }
                }
                break;

            case 'searching_spot':
                if (!this._canStartHunt()) {
                    this.currentWild = null;
                    this.pathWaypoints = [];
                    this.state = 'preparing';
                    this.stateTimer = 0;
                    break;
                }
                this.stateTimer += deltaTime;
                if (this.stateTimer >= T.search) {
                    if (!this.currentWild ||
                        !this.currentWild.hasResources ||
                        !this.currentWild.hasResources() ||
                        !Array.isArray(this.currentWild.spots) ||
                        this.currentWild.spots.length === 0) {
                        this.state = 'preparing';
                    } else {
                        this.state = 'hunting';
                    }
                    this.stateTimer = 0;
                }
                break;

            case 'hunting':
                this.stateTimer += deltaTime;
                if (this.stateTimer >= T.chop) {
                    if (!this._canStartHunt()) {
                        this.currentWild = null;
                        this.pathWaypoints = [];
                        this.state = 'preparing';
                        this.stateTimer = 0;
                        break;
                    }
                    const harvestAmount = this.getHarvestAmount();
                    const gathered = this.currentWild && this.currentWild.harvest
                        ? this.currentWild.harvest(harvestAmount)
                        : 0;
                    if (gathered > 0) {
                        this.isCarrying = true;
                        this.carryingType = 'carcass';
                        this.carryAmount = gathered;
                        this.state = 'returning';
                    } else {
                        this.isCarrying = false;
                        this.carryingType = null;
                        this.carryAmount = 0;
                        this.state = 'preparing';
                    }
                    this.stateTimer = 0;
                }
                break;

            case 'returning':
                if (!this.pathWaypoints || this.pathWaypoints.length === 0) {
                    const wld = this.currentWild;
                    const hw =
                        typeof getBuildingWorkWorldPosition === 'function'
                            ? getBuildingWorkWorldPosition(this.hut)
                            : this.hut.position;
                    const goal = new Vector2(hw.x, hw.y);
                    this.pathWaypoints =
                        wld && typeof pathWaypointsFromBuildingInterior === 'function'
                            ? pathWaypointsFromBuildingInterior(
                                  this.position,
                                  wld,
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
                            if (this.isCarrying && this.carryAmount > 0 && this.carryingType === 'carcass') {
                                this.state = 'butchering';
                            } else {
                                this.state = 'preparing';
                            }
                            this.stateTimer = 0;
                        }
                    }
                }
                break;

            case 'butchering':
                this.stateTimer += deltaTime;
                if (this.stateTimer >= T.butcher) {
                    let remaining = Math.max(0, Math.floor(this.carryAmount || 0));
                    while (remaining > 0) {
                        const fm = this.hut.getFreeCapacity('meat');
                        const fh = this.hut.getFreeCapacity('hides');
                        if (fm < 1 && fh < 1) {
                            break;
                        }
                        if (fm >= 1) {
                            this.hut.addResource('meat', 1);
                        }
                        if (fh >= 1) {
                            this.hut.addResource('hides', 1);
                        }
                        remaining -= 1;
                    }
                    this.isCarrying = false;
                    this.carryingType = null;
                    this.carryAmount = 0;
                    this.state = 'short_break';
                    this.stateTimer = 0;
                }
                break;

            case 'short_break':
                this.stateTimer += deltaTime;
                if (this.stateTimer >= T.postButcher) {
                    this.state = 'preparing';
                    this.stateTimer = 0;
                }
                break;

            case 'idle':
                if (this.isCarrying && this.carryingType === 'carcass') {
                    this.state = 'returning';
                    this.stateTimer = 0;
                    break;
                }
                if (typeof StaffNeeds !== 'undefined' && !StaffNeeds.agentNearHome(this, this.hut)) {
                    this.currentWild = null;
                    this.pathWaypoints = [];
                    this.state = 'returning';
                    this.stateTimer = 0;
                    break;
                }
                if (this._canStartHunt()) {
                    this._idleBecauseStorageFull = false;
                    this.state = 'preparing';
                    this.stateTimer = 0;
                }
                break;

            case 'resting':
                if (this._idleBecauseStorageFull && this._canStartHunt()) {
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

    findNearestWild() {
        let nearest = null;
        let minDistance = Infinity;
        const list = typeof wildAnimalHerds !== 'undefined' && Array.isArray(wildAnimalHerds) ? wildAnimalHerds : [];
        list.forEach((w) => {
            if (!w || w.type !== 'wild_animals') return;
            if (typeof w.hasResources === 'function' && !w.hasResources()) return;
            const distance = this.position.distanceTo(w.position);
            if (distance < minDistance) {
                minDistance = distance;
                nearest = w;
            }
        });
        this.currentWild = nearest;
    }

    draw(ctx) {
        const colors = {
            preparing: '#FFA500',
            going_to_herd: '#FFFF00',
            searching_spot: '#FFD700',
            hunting: '#5d4037',
            returning: '#FF6347',
            butchering: '#795548',
            short_break: '#a1887f',
            idle: '#808080',
            resting: '#4169E1'
        };
        const stateColor = colors[this.state] || '#FFFFFF';
        let pos;
        let r;
        if (typeof drawCharacterSpriteAtWorld === 'function') {
            r = drawCharacterSpriteAtWorld(ctx, 'hunter', this.facing, this.position.x, this.position.y, {
                fillStyle: stateColor,
                radius: 5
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

        if (this.isCarrying && this.carryingType === 'carcass') {
            ctx.save();
            if (typeof isometricView !== 'undefined' && isometricView) ctx.setTransform(1, 0, 0, 1, 0, 0);
            ctx.fillStyle = '#5d4037';
            const box = Math.max(4, 5 * r.scale);
            ctx.fillRect(pos.x - box / 2, pos.y - (r.sw || 40) * 0.35, box, box);
            ctx.restore();
        }
    }
}
