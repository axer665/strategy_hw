// Сборщик льна: поле льна → сборочная (цикл без фазы «поиска» на поле)
class FlaxGatherer {
    constructor(workshop) {
        this.flaxWorkshop = workshop;
        this.state = 'idle';
        this.stateTimer = 0;
        this.currentFlaxField = null;
        const wp =
            typeof getBuildingWorkWorldPosition === 'function'
                ? getBuildingWorkWorldPosition(workshop)
                : workshop.position;
        this.position = new Vector2(wp.x, wp.y);
        this.isCarrying = false;
        this.carryAmount = 0;
        this.pathWaypoints = [];
        this.facing = 's';
    }

    getHarvestAmount() {
        const p =
            typeof getBuildingLevelModifiers === 'function'
                ? getBuildingLevelModifiers(this.flaxWorkshop).productionFactor
                : 1;
        return Math.max(1, Math.round(1 * p));
    }

    _workshopCanAcceptHarvest() {
        const w = this.flaxWorkshop;
        if (!w) return false;
        const cap = w.getStorageCapacity('flax');
        if (cap <= 0) return false;
        return w.getResourceAmount('flax') + this.getHarvestAmount() <= cap;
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

    _timers() {
        const m =
            typeof getBuildingLevelModifiers === 'function'
                ? getBuildingLevelModifiers(this.flaxWorkshop)
                : { workDurationFactor: 1, workerMoveSpeed: null };
        const d = m.workDurationFactor;
        const C = CONFIG.FLAX_WORKSHOP;
        return {
            prepare: C.PREPARE_TIME * d,
            harvest: C.HARVEST_TIME * d,
            store: C.STORE_TIME * d,
            breakT: C.BREAK_TIME * d,
            speed: m.workerMoveSpeed || C.SPEED,
            carryRed: C.CARRY_SPEED_REDUCTION,
        };
    }

    findNearestFlaxField() {
        let nearest = null;
        let minDistance = Infinity;
        const fields =
            typeof flaxFields !== 'undefined' && Array.isArray(flaxFields) ? flaxFields : [];
        fields.forEach((field) => {
            if (!field || field.type !== 'flax_field') return;
            if ((field.resourceType || 'flax') !== 'flax') return;
            if (typeof field.hasResources === 'function' && !field.hasResources()) return;
            const distance = this.position.distanceTo(field.position);
            if (distance < minDistance) {
                minDistance = distance;
                nearest = field;
            }
        });
        this.currentFlaxField = nearest;
    }

    update(deltaTime) {
        this._updateFacingFromPath();
        const w = this.flaxWorkshop;
        if (typeof StaffNeeds !== 'undefined') {
            const canStart = ['idle', 'resting', 'preparing'].includes(this.state);
            if (StaffNeeds.tick(this, w, deltaTime, canStart)) return;
            if (StaffNeeds.shouldDeferWork(this) && canStart) return;
        }
        const T = this._timers();

        switch (this.state) {
            case 'returning_to_workplace': {
                if (!this.pathWaypoints || this.pathWaypoints.length === 0) {
                    this.pathWaypoints =
                        typeof pathWaypointsToBuildingInterior === 'function'
                            ? pathWaypointsToBuildingInterior(this.position, w)
                            : typeof pathWaypointsOrFallback === 'function'
                              ? pathWaypointsOrFallback(
                                    findPath(this.position, w.position, [w.id]),
                                    w.position
                                )
                              : findPath(this.position, w.position, [w.id]) || [
                                    new Vector2(w.position.x, w.position.y),
                                ];
                }
                if (this.pathWaypoints && this.pathWaypoints.length > 0) {
                    if (this.position.moveTowards(this.pathWaypoints[0], T.speed, deltaTime)) {
                        this.pathWaypoints.shift();
                        if (this.pathWaypoints.length === 0) {
                            this.state = 'idle';
                            this.stateTimer = 0;
                        }
                    }
                }
                break;
            }

            case 'idle':
                if (typeof StaffNeeds !== 'undefined' && !StaffNeeds.agentNearHome(this, w)) {
                    this.pathWaypoints = [];
                    this.state = 'returning_to_workplace';
                    this.stateTimer = 0;
                    break;
                }
                if (this._workshopCanAcceptHarvest()) {
                    this.state = 'preparing';
                    this.stateTimer = 0;
                }
                break;

            case 'preparing':
                this.stateTimer += deltaTime;
                if (this.stateTimer >= T.prepare) {
                    if (!this._workshopCanAcceptHarvest()) {
                        this.currentFlaxField = null;
                        this.state = 'idle';
                    } else {
                        this.findNearestFlaxField();
                        this.pathWaypoints = [];
                        this.state = this.currentFlaxField ? 'going_to_field' : 'idle';
                    }
                    this.stateTimer = 0;
                }
                break;

            case 'going_to_field':
                if (!this._workshopCanAcceptHarvest()) {
                    this.currentFlaxField = null;
                    this.pathWaypoints = [];
                    this.state = 'returning';
                    break;
                }
                if (this.currentFlaxField) {
                    if (!this.pathWaypoints || this.pathWaypoints.length === 0) {
                        const dest = this.currentFlaxField;
                        const gw =
                            typeof getBuildingWorkWorldPosition === 'function'
                                ? getBuildingWorkWorldPosition(dest)
                                : dest.position;
                        const goal = new Vector2(gw.x, gw.y);
                        this.pathWaypoints =
                            typeof pathWaypointsFromBuildingInterior === 'function'
                                ? pathWaypointsFromBuildingInterior(
                                      this.position,
                                      w,
                                      goal,
                                      dest.id ? [dest.id] : [],
                                      dest
                                  )
                                : typeof pathWaypointsToBuildingInterior === 'function'
                                  ? pathWaypointsToBuildingInterior(this.position, dest)
                                  : findPath(this.position, dest.position, [dest.id]) || [
                                        new Vector2(dest.position.x, dest.position.y),
                                    ];
                    }
                    if (this.pathWaypoints && this.pathWaypoints.length > 0) {
                        if (this.position.moveTowards(this.pathWaypoints[0], T.speed, deltaTime)) {
                            this.pathWaypoints.shift();
                            if (this.pathWaypoints.length === 0) {
                                this.state = 'harvesting';
                                this.stateTimer = 0;
                            }
                        }
                    }
                } else {
                    this.state = 'idle';
                }
                break;

            case 'harvesting':
                this.stateTimer += deltaTime;
                if (this.stateTimer >= T.harvest) {
                    if (!this._workshopCanAcceptHarvest()) {
                        this.currentFlaxField = null;
                        this.pathWaypoints = [];
                        this.state = 'returning';
                        this.stateTimer = 0;
                        break;
                    }
                    const harvestAmount = this.getHarvestAmount();
                    const gathered =
                        this.currentFlaxField && this.currentFlaxField.harvest
                            ? this.currentFlaxField.harvest(harvestAmount)
                            : 0;
                    if (gathered > 0) {
                        this.isCarrying = true;
                        this.carryAmount = gathered;
                        this.pathWaypoints = [];
                        this.state = 'returning';
                    } else {
                        this.isCarrying = false;
                        this.carryAmount = 0;
                        this.currentFlaxField = null;
                        this.pathWaypoints = [];
                        this.state = 'preparing';
                    }
                    this.stateTimer = 0;
                }
                break;

            case 'returning': {
                if (!this.pathWaypoints || this.pathWaypoints.length === 0) {
                    const fld = this.currentFlaxField;
                    const fw =
                        typeof getBuildingWorkWorldPosition === 'function'
                            ? getBuildingWorkWorldPosition(w)
                            : w.position;
                    const goal = new Vector2(fw.x, fw.y);
                    this.pathWaypoints =
                        fld && typeof pathWaypointsFromBuildingInterior === 'function'
                            ? pathWaypointsFromBuildingInterior(
                                  this.position,
                                  fld,
                                  goal,
                                  w.id ? [w.id] : [],
                                  w
                              )
                            : typeof pathWaypointsToBuildingInterior === 'function'
                              ? pathWaypointsToBuildingInterior(this.position, w)
                              : findPath(this.position, w.position, [w.id]) || [
                                    new Vector2(w.position.x, w.position.y),
                                ];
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
            }

            case 'storing':
                this.stateTimer += deltaTime;
                if (this.stateTimer >= T.store) {
                    if (this.isCarrying) {
                        if (!w.isStorageFull('flax')) {
                            w.addResource('flax', this.carryAmount || 1);
                            this.isCarrying = false;
                            this.carryAmount = 0;
                            this.currentFlaxField = null;
                            this.state = 'resting';
                        }
                    } else if (!w.isStorageFull('flax')) {
                        this.state = 'preparing';
                    } else {
                        this.state = 'idle';
                    }
                    this.stateTimer = 0;
                }
                break;

            case 'resting':
                this.stateTimer += deltaTime;
                if (this.stateTimer >= T.breakT) {
                    this.state = 'idle';
                    this.stateTimer = 0;
                }
                break;
        }
    }

    draw(ctx) {
        const colors = {
            idle: '#808080',
            returning_to_workplace: '#78909c',
            preparing: '#FFA500',
            going_to_field: '#FFFF00',
            harvesting: '#FF4500',
            returning: '#FF6347',
            storing: '#8B4513',
            resting: '#4169E1',
        };
        const stateColor = colors[this.state] || '#FFFFFF';
        let pos;
        let r;
        if (typeof drawCharacterSpriteAtWorld === 'function') {
            r = drawCharacterSpriteAtWorld(ctx, 'lumberjack', this.facing, this.position.x, this.position.y, {
                fillStyle: stateColor,
                radius: 5,
                walkPlaying: !!(this.pathWaypoints && this.pathWaypoints.length > 0),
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
            ctx.fillStyle = '#a8d4e6';
            const box = Math.max(3, 4 * r.scale);
            ctx.fillRect(pos.x - box / 2, pos.y - (r.sw || 40) * 0.35, box, box);
            ctx.restore();
        }
    }
}
