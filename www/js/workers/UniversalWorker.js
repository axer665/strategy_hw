// Мастер-универсал: выполняет очередь крафта в универсальной мастерской.
class UniversalWorker {
    constructor(workshop) {
        this.workshop = workshop;
        this.state = 'idle';
        this.stateTimer = 0;
        this.currentOrder = null;
        this.facing = 's';
        const wp =
            typeof getBuildingWorkWorldPosition === 'function' ? getBuildingWorkWorldPosition(workshop) : workshop.position;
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

    update(deltaTime) {
        this._updateFacingFromPath();
        if (typeof StaffNeeds !== 'undefined') {
            const canStart = ['idle', 'preparing', 'resting'].includes(this.state);
            if (StaffNeeds.tick(this, this.workshop, deltaTime, canStart)) return;
            if (StaffNeeds.shouldDeferWork(this) && canStart) return;
        }

        const U = CONFIG.UNIVERSAL_WORKSHOP;
        const m =
            typeof getBuildingLevelModifiers === 'function'
                ? getBuildingLevelModifiers(this.workshop)
                : { workDurationFactor: 1, productionFactor: 1 };
        const d = m.workDurationFactor;

        switch (this.state) {
            case 'idle': {
                if (typeof StaffNeeds !== 'undefined' && !StaffNeeds.agentNearHome(this, this.workshop)) {
                    this.state = 'returning_to_workplace';
                    this.stateTimer = 0;
                    break;
                }
                const next = this.workshop.peekNextOrder();
                if (!next) break;
                if (!this.workshop.canStartOrder(next)) break;
                this.currentOrder = next;
                this.state = 'preparing';
                this.stateTimer = 0;
                break;
            }
            case 'returning_to_workplace': {
                if (!this.pathWaypoints || this.pathWaypoints.length === 0) {
                    this.pathWaypoints =
                        typeof pathWaypointsToBuildingInterior === 'function'
                            ? pathWaypointsToBuildingInterior(this.position, this.workshop)
                            : findPath(this.position, this.workshop.position, [this.workshop.id]) || [
                                  new Vector2(this.workshop.position.x, this.workshop.position.y),
                              ];
                }
                const speed =
                    (typeof getBuildingLevelModifiers === 'function'
                        ? getBuildingLevelModifiers(this.workshop).workerMoveSpeed
                        : null) || CONFIG.LUMBERJACK.SPEED;
                if (this.pathWaypoints && this.pathWaypoints.length > 0) {
                    if (this.position.moveTowards(this.pathWaypoints[0], speed, deltaTime)) {
                        this.pathWaypoints.shift();
                        if (this.pathWaypoints.length === 0) {
                            this.state = 'idle';
                            this.stateTimer = 0;
                        }
                    }
                }
                break;
            }
            case 'preparing':
                this.stateTimer += deltaTime;
                if (this.stateTimer >= U.PREPARE_TIME_MS * d) {
                    if (!this.currentOrder || !this.workshop.beginOrder(this.currentOrder)) {
                        this.currentOrder = null;
                        this.state = 'idle';
                    } else {
                        this.state = 'working';
                    }
                    this.stateTimer = 0;
                }
                break;
            case 'working':
                this.stateTimer += deltaTime;
                if (this.currentOrder && this.stateTimer >= Number(this.currentOrder.workMs || 0) * d) {
                    this.workshop.finishCurrentOrder(this.currentOrder);
                    this.currentOrder = null;
                    this.state = 'storing';
                    this.stateTimer = 0;
                }
                break;
            case 'storing':
                this.stateTimer += deltaTime;
                if (this.stateTimer >= U.STORE_TIME_MS * d) {
                    this.state = 'idle';
                    this.stateTimer = 0;
                }
                break;
            case 'resting':
                this.stateTimer += deltaTime;
                if (this.stateTimer >= U.BREAK_TIME_MS * d) {
                    this.state = 'idle';
                    this.stateTimer = 0;
                }
                break;
        }
    }

    draw(ctx) {
        const colors = {
            idle: '#808080',
            preparing: '#FFA500',
            working: '#FF8C00',
            storing: '#8B4513',
            resting: '#4169E1',
            returning_to_workplace: '#FFFF00'
        };
        const stateColor = colors[this.state] || '#FFFFFF';
        if (typeof drawCharacterSpriteAtWorld === 'function') {
            drawCharacterSpriteAtWorld(ctx, 'lumberjack', this.facing, this.position.x, this.position.y, {
                fillStyle: stateColor,
                radius: 5,
                walkPlaying: !!(this.pathWaypoints && this.pathWaypoints.length > 0)
            });
            return;
        }
        const toScreen = (wx, wy) =>
            typeof worldToScreenWithCamera === 'function' ? worldToScreenWithCamera(wx, wy) : { x: wx, y: wy };
        const sc = typeof cameraScale !== 'undefined' ? cameraScale : 1;
        const pos = toScreen(this.position.x, this.position.y);
        ctx.save();
        if (typeof isometricView !== 'undefined' && isometricView) ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.fillStyle = stateColor;
        ctx.beginPath();
        ctx.arc(pos.x, pos.y, 5 * sc, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
    }
}
