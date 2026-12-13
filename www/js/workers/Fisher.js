// Рыбак: добывает рыбу на участках fish_school (логика как у лесоруба).
class Fisher {
    constructor(hut) {
        this.hut = hut;
        this.state = 'preparing';
        this.stateTimer = 0;
        this.workTimer = 0;
        this.currentFishSchool = null;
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
        const res = this.hut.harvestResourceType || 'fish';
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
                ? getLumberjackLikeTimers(this.hut, CONFIG.FISHER)
                : {
                      prepare: CONFIG.FISHER.PREPARE_TIME,
                      search: CONFIG.FISHER.SEARCH_TIME,
                      chop: CONFIG.FISHER.CHOP_TIME,
                      store: CONFIG.FISHER.STORE_TIME,
                      breakT: CONFIG.FISHER.BREAK_TIME,
                      workDur: CONFIG.FISHER.WORK_DURATION,
                      speed: CONFIG.FISHER.SPEED,
                      carryRed: CONFIG.FISHER.CARRY_SPEED_REDUCTION,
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
                        this.currentFishSchool = null;
                        this.state = 'idle';
                        this._idleBecauseStorageFull = true;
                    } else {
                        this._idleBecauseStorageFull = false;
                        this.findNearestFishSchool();
                        this.state = this.currentFishSchool ? 'going_to_fish_school' : 'idle';
                    }
                    this.stateTimer = 0;
                }
                break;

            case 'going_to_fish_school':
                if (!this._hutCanAcceptHarvest()) {
                    this.currentFishSchool = null;
                    this.pathWaypoints = [];
                    this.state = 'returning';
                    break;
                }
                if (this.currentFishSchool) {
                    if (!this.pathWaypoints || this.pathWaypoints.length === 0) {
                        const dest = this.currentFishSchool;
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
                if (!this._hutCanAcceptHarvest()) {
                    this.currentFishSchool = null;
                    this.pathWaypoints = [];
                    this.state = 'returning';
                    this.stateTimer = 0;
                    break;
                }
                this.stateTimer += deltaTime;
                if (this.stateTimer >= T.search) {
                    if (!this.currentFishSchool ||
                        !this.currentFishSchool.hasResources ||
                        !this.currentFishSchool.hasResources() ||
                        !Array.isArray(this.currentFishSchool.spots) ||
                        this.currentFishSchool.spots.length === 0) {
                        this.state = 'preparing';
                    } else {
                        this.state = 'fishing';
                    }
                    this.stateTimer = 0;
                }
                break;

            case 'fishing':
                this.stateTimer += deltaTime;
                if (this.stateTimer >= T.chop) {
                    if (!this._hutCanAcceptHarvest()) {
                        this.currentFishSchool = null;
                        this.pathWaypoints = [];
                        this.state = 'returning';
                        this.stateTimer = 0;
                        break;
                    }
                    const harvestAmount = this.getHarvestAmount();
                    const gathered = this.currentFishSchool && this.currentFishSchool.harvest
                        ? this.currentFishSchool.harvest(harvestAmount)
                        : 0;
                    if (gathered > 0) {
                        this.isCarrying = true;
                        this.carryAmount = gathered;
                        this.state = 'returning';
                    } else {
                        this.isCarrying = false;
                        this.carryAmount = 0;
                        this.state = 'preparing';
                    }
                    this.stateTimer = 0;
                }
                break;

            case 'returning':
                if (!this.pathWaypoints || this.pathWaypoints.length === 0) {
                    const sch = this.currentFishSchool;
                    const hw =
                        typeof getBuildingWorkWorldPosition === 'function'
                            ? getBuildingWorkWorldPosition(this.hut)
                            : this.hut.position;
                    const goal = new Vector2(hw.x, hw.y);
                    this.pathWaypoints =
                        sch && typeof pathWaypointsFromBuildingInterior === 'function'
                            ? pathWaypointsFromBuildingInterior(
                                  this.position,
                                  sch,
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
                    const outResource = this.hut && this.hut.harvestResourceType ? this.hut.harvestResourceType : 'fish';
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
                    this.currentFishSchool = null;
                    this.pathWaypoints = [];
                    this.state = 'returning';
                    this.stateTimer = 0;
                    break;
                }
                if (!this.hut.isStorageFull(this.hut && this.hut.harvestResourceType ? this.hut.harvestResourceType : 'fish')) {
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

    findNearestFishSchool() {
        let nearest = null;
        let minDistance = Infinity;
        const list = typeof fishSchools !== 'undefined' && Array.isArray(fishSchools) ? fishSchools : [];
        list.forEach((school) => {
            if (!school || (school.resourceType || 'fish') !== 'fish') return;
            if (typeof school.hasResources === 'function' && !school.hasResources()) return;
            const distance = this.position.distanceTo(school.position);
            if (distance < minDistance) {
                minDistance = distance;
                nearest = school;
            }
        });
        this.currentFishSchool = nearest;
    }

    draw(ctx) {
        const colors = {
            preparing: '#FFA500',
            going_to_fish_school: '#FFFF00',
            searching_spot: '#FFD700',
            fishing: '#0288d1',
            returning: '#FF6347',
            storing: '#01579b',
            idle: '#808080',
            resting: '#4169E1'
        };
        const stateColor = colors[this.state] || '#FFFFFF';

        let pos;
        let r;
        if (typeof drawCharacterSpriteAtWorld === 'function') {
            r = drawCharacterSpriteAtWorld(ctx, 'fisher', this.facing, this.position.x, this.position.y, {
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

        if (this.isCarrying) {
            ctx.save();
            if (typeof isometricView !== 'undefined' && isometricView) ctx.setTransform(1, 0, 0, 1, 0, 0);
            ctx.fillStyle = '#29b6f6';
            const box = Math.max(3, 4 * r.scale);
            ctx.fillRect(pos.x - box / 2, pos.y - (r.sw || 40) * 0.35, box, box);
            ctx.restore();
        }
    }
}
