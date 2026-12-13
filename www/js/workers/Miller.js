// Мельник: пшеница → мука (подготовка → помол → отдых)
class Miller {
    constructor(mill) {
        this.mill = mill;
        this.state = 'idle';
        this.stateTimer = 0;
        this.facing = 's';
        const wp =
            typeof getBuildingWorkWorldPosition === 'function' ? getBuildingWorkWorldPosition(mill) : mill.position;
        this.position = new Vector2(wp.x, wp.y);
        this.pathWaypoints = [];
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

    _canGrind() {
        if (!this.mill) return false;
        if (this.mill.getResourceAmount('wheat') < 1) return false;
        const flourCap = this.mill.getStorageCapacity('flour');
        if (flourCap <= 0) return false;
        return this.mill.getResourceAmount('flour') < flourCap;
    }

    update(deltaTime) {
        this._updateFacingFromPath();
        if (typeof StaffNeeds !== 'undefined') {
            const canStart = ['idle', 'resting', 'preparing'].includes(this.state);
            if (StaffNeeds.tick(this, this.mill, deltaTime, canStart)) return;
            if (StaffNeeds.shouldDeferWork(this) && canStart) return;
        }
        const m =
            typeof getBuildingLevelModifiers === 'function'
                ? getBuildingLevelModifiers(this.mill)
                : { workDurationFactor: 1, productionFactor: 1 };
        const d = m.workDurationFactor;
        const pf = m.productionFactor;
        const C = CONFIG.MILL;

        switch (this.state) {
            case 'returning_to_workplace': {
                if (!this.pathWaypoints || this.pathWaypoints.length === 0) {
                    this.pathWaypoints =
                        typeof pathWaypointsToBuildingInterior === 'function'
                            ? pathWaypointsToBuildingInterior(this.position, this.mill)
                            : typeof pathWaypointsOrFallback === 'function'
                              ? pathWaypointsOrFallback(
                                    findPath(this.position, this.mill.position, [this.mill.id]),
                                    this.mill.position
                                )
                              : findPath(this.position, this.mill.position, [this.mill.id]) || [
                                    new Vector2(this.mill.position.x, this.mill.position.y),
                                ];
                }
                const spH =
                    (typeof getBuildingLevelModifiers === 'function'
                        ? getBuildingLevelModifiers(this.mill).workerMoveSpeed
                        : null) || CONFIG.LUMBERJACK.SPEED;
                if (this.pathWaypoints && this.pathWaypoints.length > 0) {
                    if (this.position.moveTowards(this.pathWaypoints[0], spH, deltaTime)) {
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
                if (typeof StaffNeeds !== 'undefined' && !StaffNeeds.agentNearHome(this, this.mill)) {
                    this.pathWaypoints = [];
                    this.state = 'returning_to_workplace';
                    this.stateTimer = 0;
                    break;
                }
                if (this._canGrind()) {
                    this.state = 'preparing';
                    this.stateTimer = 0;
                }
                break;

            case 'preparing':
                this.stateTimer += deltaTime;
                if (this.stateTimer >= C.PREPARE_TIME * d) {
                    if (!this._canGrind()) {
                        this.state = 'idle';
                        this.stateTimer = 0;
                    } else {
                        this.mill.takeResource('wheat', 1);
                        this.state = 'working';
                        this.stateTimer = 0;
                    }
                }
                break;

            case 'working':
                this.stateTimer += deltaTime;
                if (this.stateTimer >= C.WORK_TIME * d) {
                    this.mill.addResource('flour', Math.max(1, Math.round(1 * pf)));
                    this.state = 'resting';
                    this.stateTimer = 0;
                }
                break;

            case 'resting':
                this.stateTimer += deltaTime;
                if (this.stateTimer >= C.BREAK_TIME * d) {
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
            working: '#FF4500',
            resting: '#4169E1',
        };
        const stateColor = colors[this.state] || '#FFFFFF';
        if (typeof drawCharacterSpriteAtWorld === 'function') {
            drawCharacterSpriteAtWorld(ctx, 'sawmill', this.facing, this.position.x, this.position.y, {
                fillStyle: stateColor,
                radius: 8,
            });
        } else {
            const toScreen = (wx, wy) =>
                typeof worldToScreenWithCamera === 'function' ? worldToScreenWithCamera(wx, wy) : { x: wx, y: wy };
            const pos = toScreen(this.position.x, this.position.y);
            const sc = typeof cameraScale !== 'undefined' ? cameraScale : 1;
            ctx.save();
            if (typeof isometricView !== 'undefined' && isometricView) ctx.setTransform(1, 0, 0, 1, 0, 0);
            ctx.fillStyle = stateColor;
            ctx.beginPath();
            ctx.arc(pos.x, pos.y, 8 * sc, 0, Math.PI * 2);
            ctx.fill();
            ctx.restore();
        }
    }
}
