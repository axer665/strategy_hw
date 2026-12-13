// Мясник: 1 свинья → 4 мяса + 1 шкура (если есть место на складе)
class Butcher {
    constructor(shop) {
        this.butcherShop = shop;
        this.state = 'idle';
        this.stateTimer = 0;
        this.facing = 's';
        const wp =
            typeof getBuildingWorkWorldPosition === 'function'
                ? getBuildingWorkWorldPosition(shop)
                : shop.position;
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

    _freeMeatSlots() {
        const h = this.butcherShop;
        if (!h) return 0;
        return Math.max(0, h.getStorageCapacity('meat') - h.getResourceAmount('meat'));
    }

    _freeHidesSlots() {
        const h = this.butcherShop;
        if (!h) return 0;
        return Math.max(0, h.getStorageCapacity('hides') - h.getResourceAmount('hides'));
    }

    _canButcher() {
        const h = this.butcherShop;
        if (!h) return false;
        const C = CONFIG.BUTCHER_SHOP;
        if (h.getResourceAmount('pig') < 1) return false;
        if (this._freeMeatSlots() < C.MEAT_PER_PIG) return false;
        if (this._freeHidesSlots() < C.HIDES_PER_PIG) return false;
        return true;
    }

    _applyButchering() {
        const h = this.butcherShop;
        const C = CONFIG.BUTCHER_SHOP;
        const pf =
            typeof getBuildingLevelModifiers === 'function'
                ? getBuildingLevelModifiers(h).productionFactor
                : 1;
        h.takeResource('pig', 1);
        h.addResource('meat', Math.max(C.MEAT_PER_PIG, Math.round(C.MEAT_PER_PIG * pf)));
        h.addResource('hides', Math.max(C.HIDES_PER_PIG, Math.round(C.HIDES_PER_PIG * pf)));
    }

    update(deltaTime) {
        this._updateFacingFromPath();
        const h = this.butcherShop;
        if (typeof StaffNeeds !== 'undefined') {
            const canStart = ['idle', 'resting', 'preparing'].includes(this.state);
            if (StaffNeeds.tick(this, h, deltaTime, canStart)) return;
            if (StaffNeeds.shouldDeferWork(this) && canStart) return;
        }
        const m =
            typeof getBuildingLevelModifiers === 'function'
                ? getBuildingLevelModifiers(h)
                : { workDurationFactor: 1, productionFactor: 1 };
        const d = m.workDurationFactor;
        const C = CONFIG.BUTCHER_SHOP;

        switch (this.state) {
            case 'returning_to_workplace': {
                if (!this.pathWaypoints || this.pathWaypoints.length === 0) {
                    this.pathWaypoints =
                        typeof pathWaypointsToBuildingInterior === 'function'
                            ? pathWaypointsToBuildingInterior(this.position, h)
                            : typeof pathWaypointsOrFallback === 'function'
                              ? pathWaypointsOrFallback(
                                    findPath(this.position, h.position, [h.id]),
                                    h.position
                                )
                              : findPath(this.position, h.position, [h.id]) || [
                                    new Vector2(h.position.x, h.position.y),
                                ];
                }
                const spH =
                    (typeof getBuildingLevelModifiers === 'function'
                        ? getBuildingLevelModifiers(h).workerMoveSpeed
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
                if (typeof StaffNeeds !== 'undefined' && !StaffNeeds.agentNearHome(this, h)) {
                    this.pathWaypoints = [];
                    this.state = 'returning_to_workplace';
                    this.stateTimer = 0;
                    break;
                }
                if (this._canButcher()) {
                    this.state = 'preparing';
                    this.stateTimer = 0;
                }
                break;

            case 'preparing':
                this.stateTimer += deltaTime;
                if (this.stateTimer >= C.PREPARE_TIME * d) {
                    if (!this._canButcher()) {
                        this.state = 'idle';
                        this.stateTimer = 0;
                    } else {
                        this.state = 'working';
                        this.stateTimer = 0;
                    }
                }
                break;

            case 'working':
                this.stateTimer += deltaTime;
                if (this.stateTimer >= C.WORK_TIME * d) {
                    if (this._canButcher()) {
                        this._applyButchering();
                    }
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
