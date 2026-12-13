// Харчевня: рыба, мясо, вода, дерево (жарка), готовые блюда; доставки со складов.
class Tavern extends Building {
    constructor(position) {
        super(position, 'tavern');
        this.cook = new TavernCook(this);
        this.lastFishRequestTime = 0;
        this.lastMeatRequestTime = 0;
        this.lastWaterRequestTime = 0;
        this.lastWoodRequestTime = 0;
        /**
         * Резерв порций из публичного склада для гостей (антигонка).
         * @type {{ ticket: string, workerId: string|null, kind: 'water'|'food' }[]}
         */
        this._visitorProvisionReservations = [];
    }

    _staffProvisionCap() {
        return typeof getStaffWorkerCount === 'function' ? Math.max(0, getStaffWorkerCount(this)) : 0;
    }

    _visitorWaterReservedCount() {
        const a = this._visitorProvisionReservations;
        if (!a || !a.length) return 0;
        return a.reduce((n, r) => n + (r && r.kind === 'water' ? 1 : 0), 0);
    }

    _visitorFoodReservedCount() {
        const a = this._visitorProvisionReservations;
        if (!a || !a.length) return 0;
        return a.reduce((n, r) => n + (r && r.kind === 'food' ? 1 : 0), 0);
    }

    /** Питьевая вода, доступная гостям (без учёта склада харчевника и без зарезервированных порций). */
    getVisitorWaterClaimable() {
        const pub = this.getResourceAmount('drinking_water') || 0;
        return Math.max(0, pub - this._visitorWaterReservedCount());
    }

    /** Порции жареного (рыба+мясо), доступные гостям. */
    getVisitorFoodClaimable() {
        const pub =
            (this.getResourceAmount('fried_fish') || 0) + (this.getResourceAmount('fried_meat') || 0);
        return Math.max(0, pub - this._visitorFoodReservedCount());
    }

    /**
     * Список активных резервов для UI (без внутреннего ticket).
     * @returns {{ workerId: string|null, kind: 'water'|'food' }[]}
     */
    getVisitorProvisionReservationsForDisplay() {
        const a = this._visitorProvisionReservations;
        if (!a || !a.length) return [];
        return a.map((r) => ({ workerId: r.workerId != null ? String(r.workerId) : null, kind: r.kind }));
    }

    tryReserveVisitorWater(agent) {
        if (!agent || !agent.staffNeedTavernReserveTicket) return false;
        if (this.getVisitorWaterClaimable() < 1) return false;
        this._visitorProvisionReservations.push({
            ticket: agent.staffNeedTavernReserveTicket,
            workerId: agent.id != null && agent.id !== '' ? String(agent.id) : null,
            kind: 'water',
        });
        return true;
    }

    tryReserveVisitorFood(agent) {
        if (!agent || !agent.staffNeedTavernReserveTicket) return false;
        if (this.getVisitorFoodClaimable() < 1) return false;
        this._visitorProvisionReservations.push({
            ticket: agent.staffNeedTavernReserveTicket,
            workerId: agent.id != null && agent.id !== '' ? String(agent.id) : null,
            kind: 'food',
        });
        return true;
    }

    /** Снять резерв, оформленный при старте похода (по билету на агенте). */
    releaseVisitorReservationForAgent(agent) {
        if (!agent || !agent.staffNeedTavernReserveTicket) return false;
        const ticket = agent.staffNeedTavernReserveTicket;
        const a = this._visitorProvisionReservations;
        const i = a.findIndex((r) => r && r.ticket === ticket);
        if (i < 0) return false;
        a.splice(i, 1);
        return true;
    }

    /**
     * Ограничить staff_* нормой персонала; излишек вернуть в публичный запас (в пределах ёмкости), остаток снять.
     * Защита от бага/старых сейвов и от обхода addResource.
     */
    _reconcileStaffProvisionOverstock() {
        const W = this._staffProvisionCap();
        const pairs = [
            ['staff_fried_fish', 'fried_fish'],
            ['staff_fried_meat', 'fried_meat'],
            ['staff_drinking_water', 'drinking_water'],
        ];
        for (const [stKey, pubKey] of pairs) {
            const cur = this.getResourceAmount(stKey) || 0;
            const limit = W > 0 ? W : 0;
            if (cur <= limit) continue;
            const over = cur - limit;
            if (this.takeResource(stKey, over) < over) continue;
            const roomPub = Math.max(0, this.getStorageCapacity(pubKey) - (this.getResourceAmount(pubKey) || 0));
            const back = Math.min(over, roomPub);
            if (back > 0) {
                this.addResource(pubKey, back);
            }
        }
    }

    /** Пополнить склад персонала из публичного запаса, не забирая то, что зарезервировано под гостей. */
    _topUpStaffProvisionFromPublic() {
        const W = this._staffProvisionCap();
        if (W <= 0) return;
        const rw = this._visitorWaterReservedCount();
        const rf = this._visitorFoodReservedCount();

        while ((this.getResourceAmount('staff_drinking_water') || 0) < W) {
            const pub = this.getResourceAmount('drinking_water') || 0;
            if (pub <= rw) break;
            if (this.takeResource('drinking_water', 1) < 1) break;
            const moved = this.addResource('staff_drinking_water', 1);
            if (moved < 1) {
                this.addResource('drinking_water', 1);
                break;
            }
        }

        while ((this.getResourceAmount('staff_fried_fish') || 0) < W) {
            const pubTotal =
                (this.getResourceAmount('fried_fish') || 0) + (this.getResourceAmount('fried_meat') || 0);
            if (pubTotal <= rf) break;
            if ((this.getResourceAmount('fried_fish') || 0) >= 1) {
                if (this.takeResource('fried_fish', 1) < 1) break;
                const moved = this.addResource('staff_fried_fish', 1);
                if (moved < 1) {
                    this.addResource('fried_fish', 1);
                    break;
                }
            } else break;
        }

        while ((this.getResourceAmount('staff_fried_meat') || 0) < W) {
            const pubTotal =
                (this.getResourceAmount('fried_fish') || 0) + (this.getResourceAmount('fried_meat') || 0);
            if (pubTotal <= rf) break;
            if ((this.getResourceAmount('fried_meat') || 0) >= 1) {
                if (this.takeResource('fried_meat', 1) < 1) break;
                const moved = this.addResource('staff_fried_meat', 1);
                if (moved < 1) {
                    this.addResource('fried_meat', 1);
                    break;
                }
            } else break;
        }
    }

    getStorageCapacity(type) {
        const T = CONFIG.TAVERN;
        if (type === 'fish') return T.FISH_CAPACITY;
        if (type === 'meat') return T.MEAT_CAPACITY;
        if (type === 'water') return T.WATER_CAPACITY;
        if (type === 'wood') return T.WOOD_CAPACITY;
        if (type === 'fried_fish') return T.FRIED_FISH_CAPACITY;
        if (type === 'fried_meat') return T.FRIED_MEAT_CAPACITY;
        if (type === 'drinking_water') return T.DRINKING_WATER_CAPACITY;
        if (type === 'staff_fried_fish' || type === 'staff_fried_meat' || type === 'staff_drinking_water') {
            return this._staffProvisionCap();
        }
        return 0;
    }

    addResource(type, amount) {
        const cap = this.getStorageCapacity(type);
        if (cap <= 0) return 0;
        const cur = this.getResourceAmount(type);
        const room = Math.max(0, cap - cur);
        amount = Math.min(amount, room);
        if (amount <= 0) return 0;
        super.addResource(type, amount);
        return amount;
    }

    update(deltaTime) {
        this._reconcileStaffProvisionOverstock();
        this.cook.update(deltaTime);
        this._topUpStaffProvisionFromPublic();
        this._reconcileStaffProvisionOverstock();
        const T = CONFIG.TAVERN;
        const d =
            typeof getBuildingLevelModifiers === 'function'
                ? getBuildingLevelModifiers(this).workDurationFactor
                : 1;
        if (!this.isStorageFull('fish') && gameTime - this.lastFishRequestTime > T.REQUEST_FISH_INTERVAL * d) {
            if (globalQueue.addTask(new Task('deliver_food_tavern', null, this.id, this.position, 0, 'fish'))) {
                this.lastFishRequestTime = gameTime;
            }
        }
        if (!this.isStorageFull('meat') && gameTime - this.lastMeatRequestTime > T.REQUEST_MEAT_INTERVAL * d) {
            if (globalQueue.addTask(new Task('deliver_food_tavern', null, this.id, this.position, 0, 'meat'))) {
                this.lastMeatRequestTime = gameTime;
            }
        }
        if (!this.isStorageFull('water') && gameTime - this.lastWaterRequestTime > T.REQUEST_WATER_INTERVAL * d) {
            if (globalQueue.addTask(new Task('deliver_food_tavern', null, this.id, this.position, 0, 'water'))) {
                this.lastWaterRequestTime = gameTime;
            }
        }
        if (!this.isStorageFull('wood') && gameTime - this.lastWoodRequestTime > T.REQUEST_WOOD_INTERVAL * d) {
            if (globalQueue.addTask(new Task('deliver_wood_tavern', null, this.id, this.position))) {
                this.lastWoodRequestTime = gameTime;
            }
        }
    }

    draw(ctx) {
        if (typeof drawBuildingSprite === 'function' && drawBuildingSprite(ctx, this)) return;
        const ps = getBuildingPixelSize(this.type);
        ctx.fillStyle = '#6d4c41';
        ctx.fillRect(this.position.x - ps.w / 2, this.position.y - ps.h / 2, ps.w, ps.h);
        ctx.fillStyle = '#4e342e';
        ctx.fillRect(this.position.x - ps.w / 2 + 4, this.position.y - ps.h / 2 + 4, ps.w - 8, ps.h - 8);
        ctx.fillStyle = '#fff';
        ctx.font = '9px Arial';
        let y = this.position.y - ps.h / 2 + 14;
        ctx.fillText(`Рыба ${this.getResourceAmount('fish')}/${this.getStorageCapacity('fish')}`, this.position.x - 36, y);
        y += 11;
        ctx.fillText(`Мясо ${this.getResourceAmount('meat')}/${this.getStorageCapacity('meat')}`, this.position.x - 36, y);
        y += 11;
        ctx.fillText(`Вода ${this.getResourceAmount('water')}/${this.getStorageCapacity('water')}`, this.position.x - 36, y);
        y += 11;
        ctx.fillText(`Дерево ${this.getResourceAmount('wood')}/${this.getStorageCapacity('wood')}`, this.position.x - 40, y);
        y += 11;
        ctx.fillText(`Ж.рыба ${this.getResourceAmount('fried_fish')}/${this.getStorageCapacity('fried_fish')}`, this.position.x - 40, y);
        y += 11;
        ctx.fillText(`Ж.мясо ${this.getResourceAmount('fried_meat')}/${this.getStorageCapacity('fried_meat')}`, this.position.x - 40, y);
        y += 11;
        ctx.fillText(`Пит.вода ${this.getResourceAmount('drinking_water')}/${this.getStorageCapacity('drinking_water')}`, this.position.x - 44, y);
        y += 11;
        const wCap = this._staffProvisionCap();
        if (wCap > 0) {
            ctx.fillStyle = '#c8e6c9';
            ctx.fillText(
                `Перс.р ${this.getResourceAmount('staff_fried_fish')}/${wCap} м ${this.getResourceAmount('staff_fried_meat')}/${wCap}`,
                this.position.x - 48,
                y
            );
            y += 11;
            ctx.fillText(
                `Перс.в ${this.getResourceAmount('staff_drinking_water')}/${wCap}`,
                this.position.x - 44,
                y
            );
        }
    }
}
