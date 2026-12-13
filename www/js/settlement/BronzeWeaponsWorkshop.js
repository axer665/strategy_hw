// Оружейная мастерская (бронза): заказ → оружие (только здесь, не на складах)
class BronzeWeaponsWorkshop extends Building {
    constructor(position) {
        super(position, 'bronze_weapons_workshop');
        this.title = 'Оружейная мастерская (бронза)';
        this.bronzeWeaponsmith = new BronzeWeaponsmith(this);
        this.craftQueue = [];
        this.activeOrder = null;
        this.lastWoodRequestTime = 0;
        this.lastLeatherRequestTime = 0;
        this.lastLinenThreadRequestTime = 0;
        this.lastBronzeBlankRequestTime = 0;
    }

    static get WEAPON_CODES() {
        return CONFIG.BRONZE_WEAPONS_WORKSHOP.WEAPON_CODES;
    }

    isWeaponCode(itemCode) {
        return BronzeWeaponsWorkshop.WEAPON_CODES.includes(itemCode);
    }

    getStorageCapacity(type) {
        const sp = typeof getStaffProvisionCapacity === 'function' ? getStaffProvisionCapacity(this, type) : 0;
        if (sp > 0) return sp;
        const C = CONFIG.BRONZE_WEAPONS_WORKSHOP;
        if (type === 'leather') return C.LEATHER_CAPACITY;
        if (type === 'linen_thread') return C.LINEN_THREAD_CAPACITY;
        if (type === 'bronze_weapon_blank') return C.BRONZE_WEAPON_BLANK_CAPACITY;
        if (type === 'wood') return C.WOOD_CAPACITY;
        if (this.isWeaponCode(type)) return C.WEAPON_CAPACITY;
        return 0;
    }

    getRecipe(itemCode) {
        const C = CONFIG.BRONZE_WEAPONS_WORKSHOP;
        return C.RECIPES[itemCode] || null;
    }

    getWeaponCount() {
        let n = 0;
        for (const code of BronzeWeaponsWorkshop.WEAPON_CODES) {
            n += this.getResourceAmount(code);
        }
        return n;
    }

    hasProductionSlot() {
        if (this.activeOrder) return false;
        return !(this.craftQueue || []).some((q) => q && q.amount > 0);
    }

    canEnqueueWeapon(itemCode) {
        if (!this.isWeaponCode(itemCode)) return false;
        if (!this.hasProductionSlot()) return false;
        const cap = CONFIG.BRONZE_WEAPONS_WORKSHOP.WEAPON_CAPACITY;
        return this.getWeaponCount() < cap;
    }

    enqueueOrder(itemCode, amount) {
        if (!this.canEnqueueWeapon(itemCode)) return false;
        const n = Math.max(1, Math.floor(Number(amount) || 0));
        if (n !== 1) return false;
        this.craftQueue = [{ itemCode, amount: 1 }];
        return true;
    }

    peekNextOrder() {
        const first = (this.craftQueue || []).find((q) => q && q.amount > 0);
        if (!first) return null;
        const recipe = this.getRecipe(first.itemCode);
        if (!recipe) return null;
        const materials = {};
        for (const [k, v] of Object.entries(recipe)) {
            if (k === 'workMs') continue;
            materials[k] = v;
        }
        return { itemCode: first.itemCode, materials, workMs: recipe.workMs };
    }

    _recipeMaterialKeys(recipe) {
        return Object.keys(recipe).filter((k) => k !== 'workMs');
    }

    _hasMaterialsForRecipe(recipe) {
        for (const k of this._recipeMaterialKeys(recipe)) {
            if (this.getResourceAmount(k) < recipe[k]) return false;
        }
        return true;
    }

    canStartOrder(order) {
        if (!order || this.activeOrder) return false;
        const recipe = this.getRecipe(order.itemCode);
        if (!recipe) return false;
        if (!this._hasMaterialsForRecipe(recipe)) return false;
        if (!this.isWeaponCode(order.itemCode)) return false;
        return this.getResourceAmount(order.itemCode) < this.getStorageCapacity(order.itemCode);
    }

    _returnRecipeMaterials(taken) {
        for (const [k, v] of Object.entries(taken)) this.addResource(k, v);
    }

    beginOrder(order) {
        if (this.activeOrder) return false;
        const recipe = this.getRecipe(order.itemCode);
        if (!recipe) return false;
        if (!this._hasMaterialsForRecipe(recipe)) return false;
        if (this.getResourceAmount(order.itemCode) >= this.getStorageCapacity(order.itemCode)) return false;
        const taken = {};
        for (const k of this._recipeMaterialKeys(recipe)) {
            const need = recipe[k];
            if (this.takeResource(k, need) < need) {
                this._returnRecipeMaterials(taken);
                return false;
            }
            taken[k] = need;
        }
        const first = (this.craftQueue || []).find((q) => q && q.itemCode === order.itemCode && q.amount > 0);
        if (!first) {
            this._returnRecipeMaterials(taken);
            return false;
        }
        first.amount -= 1;
        if (first.amount <= 0) {
            this.craftQueue = this.craftQueue.filter((q) => q && q.amount > 0);
        }
        this.activeOrder = { itemCode: order.itemCode };
        return true;
    }

    finishCurrentOrder(order) {
        if (!order || !order.itemCode) return;
        this.addResource(order.itemCode, 1);
        this.activeOrder = null;
    }

    _materialsDemandFromQueue() {
        const need = { wood: 0, leather: 0, linen_thread: 0, bronze_weapon_blank: 0 };
        const addRecipe = (itemCode, mult) => {
            const recipe = this.getRecipe(itemCode);
            if (!recipe) return;
            for (const k of this._recipeMaterialKeys(recipe)) {
                need[k] = (need[k] || 0) + recipe[k] * mult;
            }
        };
        for (const q of this.craftQueue || []) {
            if (!q || !q.amount) continue;
            addRecipe(q.itemCode, Math.max(0, Number(q.amount) || 0));
        }
        return need;
    }

    _requestMaterial(taskType, resourceKey, lastTimeKey, intervalKey) {
        const d =
            typeof getBuildingLevelModifiers === 'function'
                ? getBuildingLevelModifiers(this).workDurationFactor
                : 1;
        const C = CONFIG.BRONZE_WEAPONS_WORKSHOP;
        if (this.isStorageFull(resourceKey)) return;
        if (gameTime - this[lastTimeKey] <= C[intervalKey] * d) return;
        const demand = this._materialsDemandFromQueue();
        if ((demand[resourceKey] || 0) <= 0) return;
        if (this.getResourceAmount(resourceKey) >= demand[resourceKey]) return;
        if (globalQueue.addTask(new Task(taskType, null, this.id, this.position))) {
            this[lastTimeKey] = gameTime;
        }
    }

    update(deltaTime) {
        this.bronzeWeaponsmith.update(deltaTime);

        const hasOrder = this.activeOrder || (this.craftQueue || []).some((q) => q && q.amount > 0);
        if (!hasOrder) return;

        this._requestMaterial(
            'deliver_wood_bronze_weapons_workshop',
            'wood',
            'lastWoodRequestTime',
            'REQUEST_WOOD_INTERVAL'
        );
        this._requestMaterial(
            'deliver_leather_bronze_weapons_workshop',
            'leather',
            'lastLeatherRequestTime',
            'REQUEST_LEATHER_INTERVAL'
        );
        this._requestMaterial(
            'deliver_linen_thread_bronze_weapons_workshop',
            'linen_thread',
            'lastLinenThreadRequestTime',
            'REQUEST_LINEN_THREAD_INTERVAL'
        );
        this._requestMaterial(
            'deliver_bronze_weapon_blank_bronze_weapons_workshop',
            'bronze_weapon_blank',
            'lastBronzeBlankRequestTime',
            'REQUEST_BRONZE_BLANK_INTERVAL'
        );
    }

    draw(ctx) {
        if (typeof drawBuildingSprite === 'function' && drawBuildingSprite(ctx, this)) return;
        const C = CONFIG.BRONZE_WEAPONS_WORKSHOP;
        ctx.fillStyle = '#8d6e63';
        const hs = getBuildingPixelSize(this.type);
        ctx.fillRect(this.position.x - hs.w / 2, this.position.y - hs.h / 2, hs.w, hs.h);
        ctx.fillStyle = '#5d4037';
        ctx.fillRect(this.position.x - hs.w / 2 + 5, this.position.y - hs.h / 2 + 5, hs.w - 10, hs.h - 10);
        ctx.fillStyle = 'white';
        ctx.font = '9px Arial';
        ctx.fillText(
            `Дер:${this.getResourceAmount('wood')}/${C.WOOD_CAPACITY}`,
            this.position.x - 34,
            this.position.y - 26
        );
        ctx.fillText(
            `Кож:${this.getResourceAmount('leather')}/${C.LEATHER_CAPACITY}`,
            this.position.x - 34,
            this.position.y - 14
        );
        ctx.fillText(
            `Нить:${this.getResourceAmount('linen_thread')}/${C.LINEN_THREAD_CAPACITY}`,
            this.position.x - 34,
            this.position.y - 2
        );
        ctx.fillText(
            `Болв:${this.getResourceAmount('bronze_weapon_blank')}/${C.BRONZE_WEAPON_BLANK_CAPACITY}`,
            this.position.x - 34,
            this.position.y + 10
        );
        ctx.fillText(
            `Оруж:${this.getWeaponCount()}/${C.WEAPON_CAPACITY}`,
            this.position.x - 34,
            this.position.y + 22
        );
        if (!this.hasProductionSlot()) {
            ctx.fillStyle = '#FFD700';
            const label =
                this.activeOrder && this.activeOrder.itemCode
                    ? this.activeOrder.itemCode
                    : (this.craftQueue[0] && this.craftQueue[0].itemCode) || '';
            ctx.fillText(`Заказ:${label}`, this.position.x - 34, this.position.y + 34);
        }
    }
}
