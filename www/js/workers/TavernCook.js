// Харчевник: подготовка → готовка (вода/рыба/мясо + дерево → продукт) → отдых.
class TavernCook {
    constructor(tavern) {
        this.id = Math.random().toString(36).substr(2, 10);
        this.tavern = tavern;
        this.state = 'idle';
        this.stateTimer = 0;
        this.facing = 's';
        /** @type {null | 'fish' | 'meat' | 'drinking_water'} */
        this.pendingDish = null;
        const wp =
            typeof getBuildingWorkWorldPosition === 'function'
                ? getBuildingWorkWorldPosition(tavern)
                : tavern.position;
        this.position = new Vector2(wp.x, wp.y);
        this.pathWaypoints = [];
        /** Не ходит в чужие харчевни: голод/жажда — только запас своей харчевни. */
        this.staffNeedsAllowSelfFetch = false;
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

    /**
     * Случайный выбор рецепта среди доступных с весами:
     * питьевая вода 50%, мясо 25%, рыба 25% (см. CONFIG.TAVERN.COOK_PRIORITY_*).
     */
    static pickDish(tavern) {
        if (tavern.getResourceAmount('wood') < 1) return null;
        const T = CONFIG.TAVERN;
        const capF = tavern.getStorageCapacity('fried_fish');
        const capM = tavern.getStorageCapacity('fried_meat');
        const capD = tavern.getStorageCapacity('drinking_water');
        const ff = tavern.getResourceAmount('fried_fish');
        const fm = tavern.getResourceAmount('fried_meat');
        const dw = tavern.getResourceAmount('drinking_water');
        const canFish = tavern.getResourceAmount('fish') >= 1 && ff < capF;
        const canMeat = tavern.getResourceAmount('meat') >= 1 && fm < capM;
        const canDrink = tavern.getResourceAmount('water') >= 1 && dw < capD;
        const candidates = [];
        if (canDrink) {
            candidates.push({ kind: 'drinking_water', w: T.COOK_PRIORITY_DRINKING_WATER });
        }
        if (canMeat) {
            candidates.push({ kind: 'meat', w: T.COOK_PRIORITY_MEAT });
        }
        if (canFish) {
            candidates.push({ kind: 'fish', w: T.COOK_PRIORITY_FISH });
        }
        if (candidates.length === 0) return null;
        const tw = candidates.reduce((s, c) => s + c.w, 0);
        let r = Math.random() * tw;
        for (const c of candidates) {
            r -= c.w;
            if (r <= 0) return c.kind;
        }
        return candidates[candidates.length - 1].kind;
    }

    static outputKey(kind) {
        if (kind === 'fish') return 'fried_fish';
        if (kind === 'meat') return 'fried_meat';
        if (kind === 'drinking_water') return 'drinking_water';
        return null;
    }

    static rawKey(kind) {
        if (kind === 'fish') return 'fish';
        if (kind === 'meat') return 'meat';
        if (kind === 'drinking_water') return 'water';
        return null;
    }

    update(deltaTime) {
        const t = this.tavern;
        if (!t) return;

        this._updateFacingFromPath();
        if (typeof StaffNeeds !== 'undefined') {
            const canStart = ['idle', 'resting', 'preparing'].includes(this.state);
            if (StaffNeeds.tick(this, t, deltaTime, canStart)) {
                return;
            }
            if (StaffNeeds.shouldDeferWork(this) && canStart) {
                return;
            }
        }
        if (!this.staffNeedPhase) {
            const w =
                typeof getBuildingWorkWorldPosition === 'function'
                    ? getBuildingWorkWorldPosition(t)
                    : t.position;
            this.position.x = w.x;
            this.position.y = w.y;
            this.pathWaypoints = [];
        }

        const m =
            typeof getBuildingLevelModifiers === 'function'
                ? getBuildingLevelModifiers(t)
                : { workDurationFactor: 1 };
        const d = m.workDurationFactor;
        const C = CONFIG.TAVERN;
        const prep = C.COOK_PREPARE_MS * d;
        const fry = C.COOK_FRY_MS * d;
        const rest = C.COOK_REST_MS * d;

        switch (this.state) {
            case 'idle': {
                const dish = TavernCook.pickDish(t);
                if (dish) {
                    this.pendingDish = dish;
                    this.state = 'preparing';
                    this.stateTimer = 0;
                }
                break;
            }
            case 'preparing':
                this.stateTimer += deltaTime;
                if (this.stateTimer >= prep) {
                    const dish = this.pendingDish;
                    const raw = dish ? TavernCook.rawKey(dish) : null;
                    const out = dish ? TavernCook.outputKey(dish) : null;
                    if (
                        !dish ||
                        !raw ||
                        !out ||
                        t.getResourceAmount('wood') < 1 ||
                        t.getResourceAmount(raw) < 1 ||
                        t.getResourceAmount(out) >= t.getStorageCapacity(out)
                    ) {
                        this.pendingDish = null;
                        this.state = 'idle';
                        this.stateTimer = 0;
                        break;
                    }
                    if (t.takeResource('wood', 1) < 1) {
                        this.pendingDish = null;
                        this.state = 'idle';
                        this.stateTimer = 0;
                        break;
                    }
                    if (t.takeResource(raw, 1) < 1) {
                        t.addResource('wood', 1);
                        this.pendingDish = null;
                        this.state = 'idle';
                        this.stateTimer = 0;
                        break;
                    }
                    this.state = 'frying';
                    this.stateTimer = 0;
                }
                break;
            case 'frying':
                this.stateTimer += deltaTime;
                if (this.stateTimer >= fry) {
                    const dish = this.pendingDish;
                    const out = dish ? TavernCook.outputKey(dish) : null;
                    if (out) {
                        t.addResource(out, 1);
                    }
                    this.pendingDish = null;
                    this.state = 'resting';
                    this.stateTimer = 0;
                }
                break;
            case 'resting':
                this.stateTimer += deltaTime;
                if (this.stateTimer >= rest) {
                    this.state = 'idle';
                    this.stateTimer = 0;
                }
                break;
            default:
                this.state = 'idle';
                this.stateTimer = 0;
                this.pendingDish = null;
        }
    }

    draw(ctx) {
        const colors = {
            idle: '#8d6e63',
            preparing: '#ffa726',
            frying: '#e65100',
            resting: '#5d4037',
        };
        const stateColor = colors[this.state] || '#8d6e63';
        if (typeof drawCharacterSpriteAtWorld === 'function') {
            drawCharacterSpriteAtWorld(ctx, 'lumberjack', this.facing, this.position.x, this.position.y, {
                fillStyle: stateColor,
                radius: 5,
                walkPlaying: !!(this.pathWaypoints && this.pathWaypoints.length > 0)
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
            ctx.arc(pos.x, pos.y, 6 * sc, 0, Math.PI * 2);
            ctx.fill();
            ctx.restore();
        }

        if (this.state === 'frying' && this.pendingDish) {
            const C = CONFIG.TAVERN;
            const m =
                typeof getBuildingLevelModifiers === 'function'
                    ? getBuildingLevelModifiers(this.tavern)
                    : { workDurationFactor: 1 };
            const fry = C.COOK_FRY_MS * m.workDurationFactor;
            const progress = fry > 0 ? Math.min(1, this.stateTimer / fry) : 0;
            const toScreen = (wx, wy) =>
                typeof worldToScreenWithCamera === 'function' ? worldToScreenWithCamera(wx, wy) : { x: wx, y: wy };
            const pos = toScreen(this.position.x, this.position.y);
            const sc = typeof cameraScale !== 'undefined' ? cameraScale : 1;
            ctx.save();
            if (typeof isometricView !== 'undefined' && isometricView) ctx.setTransform(1, 0, 0, 1, 0, 0);
            ctx.strokeStyle = 'rgba(255,255,255,0.5)';
            ctx.lineWidth = 2 * sc;
            const w = 28 * sc;
            ctx.strokeRect(pos.x - w / 2, pos.y - 14 * sc, w, 4 * sc);
            const bar =
                this.pendingDish === 'drinking_water'
                    ? '#4fc3f7'
                    : '#ffcc80';
            ctx.fillStyle = bar;
            ctx.fillRect(pos.x - w / 2, pos.y - 14 * sc, w * progress, 4 * sc);
            ctx.restore();
        }
    }
}
