// Фермер (цикл как у лесоруба)
class Farmer {
    constructor(farm) {
        this.farm = farm;
        this.state = 'preparing';
        this.stateTimer = 0;
        this.workTimer = 0;
        this.currentWheatField = null;
        this.currentCropSpot = null;
        const fp =
            typeof getBuildingWorkWorldPosition === 'function' ? getBuildingWorkWorldPosition(farm) : farm.position;
        this.position = new Vector2(fp.x, fp.y);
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
                ? getBuildingLevelModifiers(this.farm).productionFactor
                : 1;
        return Math.max(1, Math.floor((this.harvestPower || 1) * p));
    }

    _farmCanAcceptHarvest() {
        if (!this.farm) return false;
        const res = this.farm.harvestResourceType || 'wheat';
        const cap = this.farm.getStorageCapacity(res);
        if (cap <= 0) return false;
        const cur = this.farm.getResourceAmount(res);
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
            if (StaffNeeds.tick(this, this.farm, deltaTime, canStart)) return;
            if (StaffNeeds.shouldDeferWork(this) && canStart) return;
        }
        const T =
            typeof getLumberjackLikeTimers === 'function'
                ? getLumberjackLikeTimers(this.farm, CONFIG.FARM)
                : {
                      prepare: CONFIG.FARM.PREPARE_TIME,
                      search: CONFIG.FARM.SEARCH_TIME,
                      chop: CONFIG.FARM.CHOP_TIME,
                      store: CONFIG.FARM.STORE_TIME,
                      breakT: CONFIG.FARM.BREAK_TIME,
                      workDur: CONFIG.FARM.WORK_DURATION,
                      speed: CONFIG.FARM.SPEED,
                      carryRed: CONFIG.FARM.CARRY_SPEED_REDUCTION,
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
                    if (!this._farmCanAcceptHarvest()) {
                        this.currentWheatField = null;
                        this.state = 'idle';
                        this._idleBecauseStorageFull = true;
                    } else {
                        this._idleBecauseStorageFull = false;
                        this.findNearestWheatField();
                        this.state = this.currentWheatField ? 'going_to_field' : 'idle';
                    }
                    this.stateTimer = 0;
                }
                break;

            case 'going_to_field':
                if (!this._farmCanAcceptHarvest()) {
                    this.currentWheatField = null;
                    this.pathWaypoints = [];
                    this.state = 'returning';
                    break;
                }
                if (this.currentWheatField) {
                    if (!this.pathWaypoints || this.pathWaypoints.length === 0) {
                        const dest = this.currentWheatField;
                        const gw =
                            typeof getBuildingWorkWorldPosition === 'function'
                                ? getBuildingWorkWorldPosition(dest)
                                : dest.position;
                        const goal = new Vector2(gw.x, gw.y);
                        this.pathWaypoints =
                            typeof pathWaypointsFromBuildingInterior === 'function'
                                ? pathWaypointsFromBuildingInterior(
                                      this.position,
                                      this.farm,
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
                                this.state = 'searching_crop';
                                this.stateTimer = 0;
                            }
                        }
                    }
                }
                break;

            case 'searching_crop':
                if (!this._farmCanAcceptHarvest()) {
                    this.currentWheatField = null;
                    this.currentCropSpot = null;
                    this.pathWaypoints = [];
                    this.state = 'returning';
                    this.stateTimer = 0;
                    break;
                }
                this.stateTimer += deltaTime;
                if (this.stateTimer >= T.search) {
                    if (
                        !this.currentWheatField ||
                        !this.currentWheatField.hasResources ||
                        !this.currentWheatField.hasResources() ||
                        !Array.isArray(this.currentWheatField.trees) ||
                        this.currentWheatField.trees.length === 0
                    ) {
                        this.currentCropSpot = null;
                        this.state = 'preparing';
                    } else {
                        this.currentCropSpot = this.currentWheatField.trees[0];
                        this.state = 'harvesting';
                    }
                    this.stateTimer = 0;
                }
                break;

            case 'harvesting':
                this.stateTimer += deltaTime;
                if (this.stateTimer >= T.chop) {
                    if (!this._farmCanAcceptHarvest()) {
                        this.currentWheatField = null;
                        this.currentCropSpot = null;
                        this.pathWaypoints = [];
                        this.state = 'returning';
                        this.stateTimer = 0;
                        break;
                    }
                    const harvestAmount = this.getHarvestAmount();
                    const gathered =
                        this.currentWheatField && this.currentWheatField.harvest
                            ? this.currentWheatField.harvest(harvestAmount)
                            : 0;
                    if (gathered > 0) {
                        this.isCarrying = true;
                        this.carryAmount = gathered;
                        this.state = 'returning';
                    } else {
                        this.isCarrying = false;
                        this.carryAmount = 0;
                        this.currentCropSpot = null;
                        this.state = 'preparing';
                    }
                    this.stateTimer = 0;
                }
                break;

            case 'returning':
                if (!this.pathWaypoints || this.pathWaypoints.length === 0) {
                    const fld = this.currentWheatField;
                    const fw =
                        typeof getBuildingWorkWorldPosition === 'function'
                            ? getBuildingWorkWorldPosition(this.farm)
                            : this.farm.position;
                    const goal = new Vector2(fw.x, fw.y);
                    this.pathWaypoints =
                        fld && typeof pathWaypointsFromBuildingInterior === 'function'
                            ? pathWaypointsFromBuildingInterior(
                                  this.position,
                                  fld,
                                  goal,
                                  this.farm.id ? [this.farm.id] : [],
                                  this.farm
                              )
                            : typeof pathWaypointsToBuildingInterior === 'function'
                              ? pathWaypointsToBuildingInterior(this.position, this.farm)
                              : findPath(this.position, this.farm.position, [this.farm.id]) ||
                                [new Vector2(this.farm.position.x, this.farm.position.y)];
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
                    const outResource =
                        this.farm && this.farm.harvestResourceType ? this.farm.harvestResourceType : 'wheat';
                    if (this.isCarrying) {
                        if (!this.farm.isStorageFull(outResource)) {
                            this.farm.addResource(outResource, this.carryAmount || 1);
                            this.isCarrying = false;
                            this.carryAmount = 0;
                            this._idleBecauseStorageFull = false;
                            this.state = 'preparing';
                        } else {
                            this.stateTimer = 0;
                            break;
                        }
                    } else {
                        if (this.farm.isStorageFull(outResource)) {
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
                if (typeof StaffNeeds !== 'undefined' && !StaffNeeds.agentNearHome(this, this.farm)) {
                    this.currentWheatField = null;
                    this.currentCropSpot = null;
                    this.pathWaypoints = [];
                    this.state = 'returning';
                    this.stateTimer = 0;
                    break;
                }
                if (!this.farm.isStorageFull(this.farm && this.farm.harvestResourceType ? this.farm.harvestResourceType : 'wheat')) {
                    this._idleBecauseStorageFull = false;
                    this.state = 'preparing';
                    this.stateTimer = 0;
                }
                break;

            case 'resting':
                if (this._idleBecauseStorageFull && this._farmCanAcceptHarvest()) {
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

    findNearestWheatField() {
        let nearest = null;
        let minDistance = Infinity;
        const fields = typeof wheatFields !== 'undefined' && Array.isArray(wheatFields) ? wheatFields : [];
        fields.forEach((field) => {
            if (!field || field.type !== 'wheat_field') return;
            if ((field.resourceType || 'wheat') !== 'wheat') return;
            if (typeof field.hasResources === 'function' && !field.hasResources()) return;
            const distance = this.position.distanceTo(field.position);
            if (distance < minDistance) {
                minDistance = distance;
                nearest = field;
            }
        });
        this.currentWheatField = nearest;
    }

    draw(ctx) {
        const colors = {
            preparing: '#FFA500',
            going_to_field: '#FFFF00',
            searching_crop: '#FFD700',
            harvesting: '#FF4500',
            returning: '#FF6347',
            storing: '#8B4513',
            idle: '#808080',
            resting: '#4169E1',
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
            ctx.fillStyle = '#E6C34A';
            const box = Math.max(3, 4 * r.scale);
            ctx.fillRect(pos.x - box / 2, pos.y - (r.sw || 40) * 0.35, box, box);
            ctx.restore();
        }
    }
}
