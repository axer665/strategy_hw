// Плавильщик бронзы: 1 оловянный + 1 медный слиток + 1 уголь → 1 бронзовый слиток
class BronzeSmelter {
    constructor(smeltery) {
        this.bronzeSmeltery = smeltery;
        this.state = 'idle';
        this.stateTimer = 0;
        this.facing = 's';
        const wp =
            typeof getBuildingWorkWorldPosition === 'function'
                ? getBuildingWorkWorldPosition(smeltery)
                : smeltery.position;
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

    _canSmelt() {
        const s = this.bronzeSmeltery;
        if (!s) return false;
        const C = CONFIG.BRONZE_SMELTERY;
        if (s.getResourceAmount('tin_ingot') < C.TIN_INGOT_PER_INGOT) return false;
        if (s.getResourceAmount('copper_ingot') < C.COPPER_INGOT_PER_INGOT) return false;
        if (s.getResourceAmount('coal') < C.COAL_PER_INGOT) return false;
        const cap = s.getStorageCapacity('bronze_ingot');
        if (cap <= 0) return false;
        return s.getResourceAmount('bronze_ingot') < cap;
    }

    update(deltaTime) {
        this._updateFacingFromPath();
        const s = this.bronzeSmeltery;
        if (typeof StaffNeeds !== 'undefined') {
            const canStart = ['idle', 'resting', 'preparing'].includes(this.state);
            if (StaffNeeds.tick(this, s, deltaTime, canStart)) return;
            if (StaffNeeds.shouldDeferWork(this) && canStart) return;
        }
        const m =
            typeof getBuildingLevelModifiers === 'function'
                ? getBuildingLevelModifiers(s)
                : { workDurationFactor: 1, productionFactor: 1 };
        const d = m.workDurationFactor;
        const pf = m.productionFactor;
        const C = CONFIG.BRONZE_SMELTERY;

        switch (this.state) {
            case 'returning_to_workplace': {
                if (!this.pathWaypoints || this.pathWaypoints.length === 0) {
                    this.pathWaypoints =
                        typeof pathWaypointsToBuildingInterior === 'function'
                            ? pathWaypointsToBuildingInterior(this.position, s)
                            : typeof pathWaypointsOrFallback === 'function'
                              ? pathWaypointsOrFallback(
                                    findPath(this.position, s.position, [s.id]),
                                    s.position
                                )
                              : findPath(this.position, s.position, [s.id]) || [
                                    new Vector2(s.position.x, s.position.y),
                                ];
                }
                const spH =
                    (typeof getBuildingLevelModifiers === 'function'
                        ? getBuildingLevelModifiers(s).workerMoveSpeed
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
                if (typeof StaffNeeds !== 'undefined' && !StaffNeeds.agentNearHome(this, s)) {
                    this.pathWaypoints = [];
                    this.state = 'returning_to_workplace';
                    this.stateTimer = 0;
                    break;
                }
                if (this._canSmelt()) {
                    this.state = 'preparing';
                    this.stateTimer = 0;
                }
                break;

            case 'preparing':
                this.stateTimer += deltaTime;
                if (this.stateTimer >= C.PREPARE_TIME * d) {
                    if (!this._canSmelt()) {
                        this.state = 'idle';
                        this.stateTimer = 0;
                    } else {
                        s.takeResource('tin_ingot', C.TIN_INGOT_PER_INGOT);
                        s.takeResource('copper_ingot', C.COPPER_INGOT_PER_INGOT);
                        s.takeResource('coal', C.COAL_PER_INGOT);
                        this.state = 'working';
                        this.stateTimer = 0;
                    }
                }
                break;

            case 'working':
                this.stateTimer += deltaTime;
                if (this.stateTimer >= C.WORK_TIME * d) {
                    s.addResource('bronze_ingot', Math.max(1, Math.round(1 * pf)));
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
