// Оружейник (бронза): заказы на оружие в оружейной мастерской (бронза)
class BronzeWeaponsmith {
    constructor(workshop) {
        this.bronzeWeaponsWorkshop = workshop;
        this.state = 'idle';
        this.stateTimer = 0;
        this.craftWorkProgress = 0;
        this.currentOrder = null;
        this.facing = 's';
        const wp =
            typeof getBuildingWorkWorldPosition === 'function'
                ? getBuildingWorkWorldPosition(workshop)
                : workshop.position;
        this.position = new Vector2(wp.x, wp.y);
        this.pathWaypoints = [];
    }

    _updateFacingFromPath() {
        if (typeof updateFacingFromWaypoints === 'function') {
            updateFacingFromWaypoints(this);
            return;
        }
        if (!this.pathWaypoints || this.pathWaypoints.length === 0) return;
    }

    _workTimeMs() {
        const w = this.bronzeWeaponsWorkshop;
        const code =
            (this.currentOrder && this.currentOrder.itemCode) ||
            (w && w.activeOrder && w.activeOrder.itemCode) ||
            '';
        const recipe = w && typeof w.getRecipe === 'function' ? w.getRecipe(code) : null;
        const base = recipe && recipe.workMs ? recipe.workMs : CONFIG.BRONZE_WEAPONS_WORKSHOP.WORK_TIME_DEFAULT;
        const m =
            typeof getBuildingLevelModifiers === 'function'
                ? getBuildingLevelModifiers(w)
                : { workDurationFactor: 1 };
        return base * m.workDurationFactor;
    }

    update(deltaTime) {
        this._updateFacingFromPath();
        const w = this.bronzeWeaponsWorkshop;
        if (typeof StaffNeeds !== 'undefined') {
            const allowNeed = ['idle', 'preparing', 'resting', 'working'].includes(this.state);
            if (StaffNeeds.tick(this, w, deltaTime, allowNeed)) return;
            if (StaffNeeds.shouldDeferWork(this) && ['idle', 'preparing'].includes(this.state)) return;
        }
        const m =
            typeof getBuildingLevelModifiers === 'function'
                ? getBuildingLevelModifiers(w)
                : { workDurationFactor: 1 };
        const d = m.workDurationFactor;
        const C = CONFIG.BRONZE_WEAPONS_WORKSHOP;
        const workMs = this._workTimeMs();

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
                const spH =
                    (typeof getBuildingLevelModifiers === 'function'
                        ? getBuildingLevelModifiers(w).workerMoveSpeed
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
                if (typeof StaffNeeds !== 'undefined' && !StaffNeeds.agentNearHome(this, w)) {
                    this.pathWaypoints = [];
                    this.state = 'returning_to_workplace';
                    this.stateTimer = 0;
                    break;
                }
                if (w.activeOrder) {
                    this.currentOrder = w.activeOrder;
                    this.state = this.craftWorkProgress > 0 ? 'working' : 'preparing';
                    this.stateTimer = 0;
                    break;
                }
                const next = w.peekNextOrder();
                if (!next || !w.canStartOrder(next)) break;
                this.currentOrder = next;
                this.craftWorkProgress = 0;
                this.state = 'preparing';
                this.stateTimer = 0;
                break;

            case 'preparing':
                this.stateTimer += deltaTime;
                if (this.stateTimer >= C.PREPARE_TIME * d) {
                    if (!this.currentOrder || !w.beginOrder(this.currentOrder)) {
                        this.currentOrder = null;
                        this.state = 'idle';
                    } else {
                        this.state = 'working';
                    }
                    this.stateTimer = 0;
                }
                break;

            case 'working':
                this.craftWorkProgress += deltaTime;
                if (this.craftWorkProgress >= workMs) {
                    w.finishCurrentOrder(this.currentOrder);
                    this.currentOrder = null;
                    this.craftWorkProgress = 0;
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
            const r = drawCharacterSpriteAtWorld(ctx, 'sawmill', this.facing, this.position.x, this.position.y, {
                fillStyle: stateColor,
                radius: 8,
            });
            if (this.state === 'working' && this.currentOrder) {
                const wm = this._workTimeMs();
                const progress = wm > 0 ? this.craftWorkProgress / wm : 0;
                const pos = r && r.pos ? r.pos : { x: this.position.x, y: this.position.y };
                const sc = r && r.scale ? r.scale : 1;
                ctx.save();
                if (typeof isometricView !== 'undefined' && isometricView) ctx.setTransform(1, 0, 0, 1, 0, 0);
                ctx.strokeStyle = '#00FF00';
                ctx.lineWidth = 2 * sc;
                const arcR = Math.max(10, (r.sw || 40) * 0.24);
                ctx.beginPath();
                ctx.arc(pos.x, pos.y, arcR, -Math.PI / 2, -Math.PI / 2 + progress * Math.PI * 2);
                ctx.stroke();
                ctx.restore();
            }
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
