// Лесник: выращивает саженцы в доме и восстанавливает запас леса (forest / oak_forest).
class Forester {
    constructor(hut) {
        this.hut = hut;
        this.state = 'idle';
        this.stateTimer = 0;
        this.currentForest = null;
        /** Лес, из которого идём домой после посадки (currentForest к этому моменту уже сброшен). */
        this._pathExitForest = null;
        const hp =
            typeof getBuildingWorkWorldPosition === 'function' ? getBuildingWorkWorldPosition(hut) : hut.position;
        this.position = new Vector2(hp.x, hp.y);
        this.isCarrying = false;
        this.pathWaypoints = [];
        this.facing = 's';
    }

    getReplantAmount() {
        const p =
            typeof getBuildingLevelModifiers === 'function'
                ? getBuildingLevelModifiers(this.hut).productionFactor
                : 1;
        return Math.max(1, Math.floor(p));
    }

    _timers() {
        const m = typeof getBuildingLevelModifiers === 'function' ? getBuildingLevelModifiers(this.hut) : null;
        const d = m && Number.isFinite(m.workDurationFactor) ? m.workDurationFactor : 1;
        const F = CONFIG.FORESTER;
        return {
            grow: F.SAPLING_GROW_TIME_MS * d,
            prepCarry: F.PREPARE_CARRY_MS * d,
            plant: F.PLANT_TIME_MS * d,
            rest: F.REST_MS * d,
            speed: m && Number.isFinite(m.workerMoveSpeed) ? m.workerMoveSpeed : F.SPEED,
            carryRed: F.CARRY_SPEED_REDUCTION,
        };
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

    findForestNeedingReplant() {
        let nearest = null;
        let minDistance = Infinity;
        const targetRes = this.hut && this.hut.targetForestResourceType ? this.hut.targetForestResourceType : 'wood';
        const targetType = this.hut && this.hut.targetForestType ? this.hut.targetForestType : 'forest';

        forests.forEach((f) => {
            if (!f || f.type !== targetType) return;
            if ((f.resourceType || 'wood') !== targetRes) return;
            if (typeof f.currentResource !== 'number' || typeof f.maxResource !== 'number') return;
            if (f.currentResource >= f.maxResource) return;
            const distance = this.position.distanceTo(f.position);
            if (distance < minDistance) {
                minDistance = distance;
                nearest = f;
            }
        });
        this.currentForest = nearest;
    }

    update(deltaTime) {
        this._updateFacingFromPath();
        if (typeof StaffNeeds !== 'undefined') {
            const canStart = ['idle', 'resting'].includes(this.state);
            if (StaffNeeds.tick(this, this.hut, deltaTime, canStart)) return;
            if (StaffNeeds.shouldDeferWork(this) && canStart) return;
        }
        const T = this._timers();

        switch (this.state) {
            case 'idle': {
                {
                    const w =
                        typeof getBuildingWorkWorldPosition === 'function'
                            ? getBuildingWorkWorldPosition(this.hut)
                            : this.hut.position;
                    this.position.x = w.x;
                    this.position.y = w.y;
                }
                this.isCarrying = false;
                this.pathWaypoints = [];
                this.findForestNeedingReplant();
                if (this.currentForest) {
                    this.state = 'growing_saplings';
                    this.stateTimer = 0;
                }
                break;
            }

            case 'growing_saplings':
                {
                    const w =
                        typeof getBuildingWorkWorldPosition === 'function'
                            ? getBuildingWorkWorldPosition(this.hut)
                            : this.hut.position;
                    this.position.x = w.x;
                    this.position.y = w.y;
                }
                this.stateTimer += deltaTime;
                if (this.stateTimer >= T.grow) {
                    this.state = 'preparing_carry';
                    this.stateTimer = 0;
                }
                break;

            case 'preparing_carry':
                {
                    const w =
                        typeof getBuildingWorkWorldPosition === 'function'
                            ? getBuildingWorkWorldPosition(this.hut)
                            : this.hut.position;
                    this.position.x = w.x;
                    this.position.y = w.y;
                }
                this.stateTimer += deltaTime;
                if (this.stateTimer >= T.prepCarry) {
                    if (!this.currentForest || this.currentForest.currentResource >= this.currentForest.maxResource) {
                        this.currentForest = null;
                        this.state = 'idle';
                        this.stateTimer = 0;
                        break;
                    }
                    this.isCarrying = true;
                    this.pathWaypoints = [];
                    this.state = 'going_to_forest';
                    this.stateTimer = 0;
                }
                break;

            case 'going_to_forest':
                if (!this.currentForest || this.currentForest.currentResource >= this.currentForest.maxResource) {
                    this.currentForest = null;
                    this._pathExitForest = null;
                    this.pathWaypoints = [];
                    this.isCarrying = false;
                    this.state = 'returning';
                    break;
                }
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
                    const speed = T.speed * (1 - T.carryRed);
                    if (this.position.moveTowards(this.pathWaypoints[0], speed, deltaTime)) {
                        this.pathWaypoints.shift();
                        if (this.pathWaypoints.length === 0) {
                            this.state = 'planting';
                            this.stateTimer = 0;
                        }
                    }
                }
                break;

            case 'planting':
                this.stateTimer += deltaTime;
                if (this.stateTimer >= T.plant) {
                    if (this.currentForest && typeof this.currentForest.regrow === 'function') {
                        const amt = this.getReplantAmount();
                        this.currentForest.regrow(amt);
                    }
                    this.isCarrying = false;
                    this._pathExitForest = this.currentForest;
                    this.currentForest = null;
                    this.pathWaypoints = [];
                    this.state = 'returning';
                    this.stateTimer = 0;
                }
                break;

            case 'returning':
                if (!this.pathWaypoints || this.pathWaypoints.length === 0) {
                    const fr = this._pathExitForest;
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
                if (this.pathWaypoints && this.pathWaypoints.length > 0) {
                    if (this.position.moveTowards(this.pathWaypoints[0], T.speed, deltaTime)) {
                        this.pathWaypoints.shift();
                        if (this.pathWaypoints.length === 0) {
                            this._pathExitForest = null;
                            const w =
                                typeof getBuildingWorkWorldPosition === 'function'
                                    ? getBuildingWorkWorldPosition(this.hut)
                                    : this.hut.position;
                            this.position.x = w.x;
                            this.position.y = w.y;
                            this.state = 'resting';
                            this.stateTimer = 0;
                        }
                    }
                }
                break;

            case 'resting':
                {
                    const w =
                        typeof getBuildingWorkWorldPosition === 'function'
                            ? getBuildingWorkWorldPosition(this.hut)
                            : this.hut.position;
                    this.position.x = w.x;
                    this.position.y = w.y;
                }
                this.stateTimer += deltaTime;
                if (this.stateTimer >= T.rest) {
                    this.state = 'idle';
                    this.stateTimer = 0;
                }
                break;

            default:
                this.state = 'idle';
                this.stateTimer = 0;
        }
    }

    draw(ctx) {
        const colors = {
            idle: '#808080',
            growing_saplings: '#66BB6A',
            preparing_carry: '#81C784',
            going_to_forest: '#AED581',
            planting: '#43A047',
            returning: '#558B2F',
            resting: '#33691E',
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
            ctx.fillStyle = '#2E7D32';
            const box = Math.max(3, 4 * r.scale);
            ctx.fillRect(pos.x - box / 2, pos.y - (r.sw || 40) * 0.35, box, box);
            ctx.restore();
        }
    }
}
