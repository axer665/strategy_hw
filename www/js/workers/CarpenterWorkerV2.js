// Столяр мастерской v2: мебель / деревянные столовые приборы (отдельно от CarpenterWorker v1)
class CarpenterWorkerV2 {
    constructor(shop) {
        this.shop = shop;
        this.state = 'idle';
        this.stateTimer = 0;
        this.workTimer = 0;
        this.needsRest = false;
        this.currentProduct = null;
        this.facing = 's';
        const wp =
            typeof getBuildingWorkWorldPosition === 'function' ? getBuildingWorkWorldPosition(shop) : shop.position;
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
            const canStart = ['idle', 'resting', 'preparing'].includes(this.state);
            if (StaffNeeds.tick(this, this.shop, deltaTime, canStart)) return;
            if (StaffNeeds.shouldDeferWork(this) && canStart) return;
        }
        const m =
            typeof getBuildingLevelModifiers === 'function'
                ? getBuildingLevelModifiers(this.shop)
                : { workDurationFactor: 1, productionFactor: 1 };
        const d = m.workDurationFactor;
        const Cfg = CONFIG.CARPENTER_SHOP_V2;
        this.workTimer += deltaTime;

        if (this.workTimer >= Cfg.WORK_DURATION * d && (this.state === 'idle' || this.state === 'preparing')) {
            this.needsRest = true;
        }

        switch (this.state) {
            case 'returning_to_workplace': {
                if (!this.pathWaypoints || this.pathWaypoints.length === 0) {
                    this.pathWaypoints =
                        typeof pathWaypointsToBuildingInterior === 'function'
                            ? pathWaypointsToBuildingInterior(this.position, this.shop)
                            : typeof pathWaypointsOrFallback === 'function'
                              ? pathWaypointsOrFallback(
                                    findPath(this.position, this.shop.position, [this.shop.id]),
                                    this.shop.position
                                )
                              : findPath(this.position, this.shop.position, [this.shop.id]) || [
                                    new Vector2(this.shop.position.x, this.shop.position.y),
                                ];
                }
                const spH =
                    (typeof getBuildingLevelModifiers === 'function'
                        ? getBuildingLevelModifiers(this.shop).workerMoveSpeed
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
                if (typeof StaffNeeds !== 'undefined' && !StaffNeeds.agentNearHome(this, this.shop)) {
                    this.pathWaypoints = [];
                    this.state = 'returning_to_workplace';
                    this.stateTimer = 0;
                    break;
                }
                if (this.needsRest) {
                    this.state = 'resting';
                    this.stateTimer = 0;
                    this.needsRest = false;
                } else {
                    const product = this.shop.getHighestPriorityProduct();
                    if (product) {
                        this.currentProduct = product;
                        this.state = 'preparing';
                        this.stateTimer = 0;
                        console.log(`Столяр (v2) — подготовка: ${product.type}`);
                    }
                }
                break;

            case 'preparing':
                this.stateTimer += deltaTime;
                if (this.stateTimer >= Cfg.PREPARE_TIME * d) {
                    if (this.needsRest) {
                        this.state = 'resting';
                        this.stateTimer = 0;
                        this.needsRest = false;
                    } else {
                        if (
                            this.shop.takeResource('wood', this.currentProduct.woodCost) > 0 &&
                            this.shop.takeResource('planks', this.currentProduct.plankCost) > 0
                        ) {
                            this.state = 'working';
                            this.stateTimer = 0;
                            console.log(`Столяр (v2) — изготовление: ${this.currentProduct.type}`);
                        } else {
                            this.state = 'idle';
                            this.currentProduct = null;
                        }
                    }
                }
                break;

            case 'working':
                this.stateTimer += deltaTime;
                if (this.stateTimer >= this.currentProduct.workTime) {
                    this.state = 'storing';
                    this.stateTimer = 0;
                }
                break;

            case 'storing':
                this.stateTimer += deltaTime;
                if (this.stateTimer >= 5000) {
                    const outType =
                        this.currentProduct && this.currentProduct.outputType != null
                            ? this.currentProduct.outputType
                            : this.currentProduct.type + 's';
                    this.shop.addResource(outType, 1);
                    console.log(`Столяр (v2) готово: ${this.currentProduct.type}`);

                    this.state = 'idle';
                    this.currentProduct = null;
                    this.stateTimer = 0;
                }
                break;

            case 'resting':
                this.stateTimer += deltaTime;
                if (this.stateTimer >= Cfg.BREAK_TIME * d) {
                    this.workTimer = 0;
                    this.state = 'idle';
                    this.stateTimer = 0;
                    console.log('Столяр (v2) — перерыв окончен');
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
            storing: '#8B4513',
            resting: '#4169E1',
        };
        const stateColor = colors[this.state] || '#FFFFFF';

        let pos;
        let r;
        if (typeof drawCharacterSpriteAtWorld === 'function') {
            r = drawCharacterSpriteAtWorld(ctx, 'carpenter_shop_v2', this.facing, this.position.x, this.position.y, {
                fillStyle: stateColor,
                radius: 6,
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
            ctx.arc(pos.x, pos.y, 6 * sc, 0, Math.PI * 2);
            ctx.fill();
            ctx.restore();
            r = { pos, sw: 40 * sc, scale: sc, sprite: false };
        }

        if (this.state === 'working' && this.currentProduct) {
            const progress = this.stateTimer / this.currentProduct.workTime;
            ctx.save();
            if (typeof isometricView !== 'undefined' && isometricView) ctx.setTransform(1, 0, 0, 1, 0, 0);
            ctx.strokeStyle = '#00FF00';
            ctx.lineWidth = 2 * r.scale;
            const arcR = Math.max(10, (r.sw || 40) * 0.24);
            ctx.beginPath();
            ctx.arc(pos.x, pos.y, arcR, -Math.PI / 2, -Math.PI / 2 + progress * Math.PI * 2);
            ctx.stroke();
            ctx.restore();
        }
    }
}
