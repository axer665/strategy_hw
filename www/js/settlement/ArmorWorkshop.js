// Мастерская брони: заказ → простая кожаная броня (только здесь, не на складах)
class ArmorWorkshop extends Building {
    constructor(position) {
        super(position, 'armor_workshop');
        this.title = 'Мастерская брони';
        this.armorer = new Armorer(this);
        this.craftQueue = [];
        this.activeOrder = null;
        this.lastLeatherRequestTime = 0;
        this.lastLinenThreadRequestTime = 0;
        this.lastWorkToolsRequestTime = 0;
    }

    getStorageCapacity(type) {
        const sp = typeof getStaffProvisionCapacity === 'function' ? getStaffProvisionCapacity(this, type) : 0;
        if (sp > 0) return sp;
        const C = CONFIG.ARMOR_WORKSHOP;
        if (type === 'leather') return C.LEATHER_CAPACITY;
        if (type === 'linen_thread') return C.LINEN_THREAD_CAPACITY;
        if (type === 'work_tools') return C.WORK_TOOLS_CAPACITY;
        if (type === 'leather_armor') return C.ARMOR_CAPACITY;
        return 0;
    }

    getRecipe(itemCode) {
        const C = CONFIG.ARMOR_WORKSHOP;
        if (itemCode === 'leather_armor') return C.LEATHER_ARMOR_RECIPE;
        return null;
    }

    getQueuedCount(itemCode) {
        let n = 0;
        for (const q of this.craftQueue) {
            if (q && q.itemCode === itemCode) n += Math.max(0, Number(q.amount) || 0);
        }
        if (this.activeOrder && this.activeOrder.itemCode === itemCode) n += 1;
        return n;
    }

    getArmorCount() {
        return this.getResourceAmount('leather_armor');
    }

    hasProductionSlot() {
        if (this.activeOrder) return false;
        return !(this.craftQueue || []).some((q) => q && q.amount > 0);
    }

    canEnqueueLeatherArmor() {
        if (!this.hasProductionSlot()) return false;
        return this.getArmorCount() < this.getStorageCapacity('leather_armor');
    }

    enqueueOrder(itemCode, amount) {
        if (itemCode !== 'leather_armor') return false;
        if (!this.canEnqueueLeatherArmor()) return false;
        const n = Math.max(1, Math.floor(Number(amount) || 0));
        if (n !== 1) return false;
        this.craftQueue = [{ itemCode, amount: 1 }];
        return true;
    }

    peekNextOrder() {
        const first = this.craftQueue.find((q) => q && q.amount > 0);
        if (!first) return null;
        const recipe = this.getRecipe(first.itemCode);
        if (!recipe) return null;
        return {
            itemCode: first.itemCode,
            materials: {
                leather: recipe.leather,
                linen_thread: recipe.linen_thread,
                work_tools: recipe.work_tools,
            },
            workMs: recipe.workMs,
        };
    }

    canStartOrder(order) {
        if (!order || this.activeOrder) return false;
        const recipe = this.getRecipe(order.itemCode);
        if (!recipe) return false;
        if (this.getResourceAmount('leather') < recipe.leather) return false;
        if (this.getResourceAmount('linen_thread') < recipe.linen_thread) return false;
        if (this.getResourceAmount('work_tools') < recipe.work_tools) return false;
        return this.getArmorCount() < this.getStorageCapacity('leather_armor');
    }

    beginOrder(order) {
        if (this.activeOrder) return false;
        const recipe = this.getRecipe(order.itemCode);
        if (!recipe) return false;
        if (this.getResourceAmount('leather') < recipe.leather) return false;
        if (this.getResourceAmount('linen_thread') < recipe.linen_thread) return false;
        if (this.getResourceAmount('work_tools') < recipe.work_tools) return false;
        if (this.getArmorCount() >= this.getStorageCapacity('leather_armor')) return false;
        if (this.takeResource('leather', recipe.leather) < recipe.leather) return false;
        if (this.takeResource('linen_thread', recipe.linen_thread) < recipe.linen_thread) {
            this.addResource('leather', recipe.leather);
            return false;
        }
        if (this.takeResource('work_tools', recipe.work_tools) < recipe.work_tools) {
            this.addResource('leather', recipe.leather);
            this.addResource('linen_thread', recipe.linen_thread);
            return false;
        }
        const first = this.craftQueue.find((q) => q && q.itemCode === order.itemCode && q.amount > 0);
        if (!first) {
            this.addResource('leather', recipe.leather);
            this.addResource('linen_thread', recipe.linen_thread);
            this.addResource('work_tools', recipe.work_tools);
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
        if (!order) return;
        this.addResource('leather_armor', 1);
        this.activeOrder = null;
    }

    _materialsDemandFromQueue() {
        const need = { leather: 0, linen_thread: 0, work_tools: 0 };
        for (const q of this.craftQueue || []) {
            if (!q || q.itemCode !== 'leather_armor') continue;
            const amount = Math.max(0, Math.floor(Number(q.amount) || 0));
            if (amount <= 0) continue;
            const recipe = this.getRecipe('leather_armor');
            if (!recipe) continue;
            need.leather += recipe.leather * amount;
            need.linen_thread += recipe.linen_thread * amount;
            need.work_tools += recipe.work_tools * amount;
        }
        return need;
    }

    _requestMaterial(taskType, resourceKey, lastTimeKey, intervalKey) {
        const d =
            typeof getBuildingLevelModifiers === 'function'
                ? getBuildingLevelModifiers(this).workDurationFactor
                : 1;
        const C = CONFIG.ARMOR_WORKSHOP;
        if (this.isStorageFull(resourceKey)) return;
        if (gameTime - this[lastTimeKey] <= C[intervalKey] * d) return;
        const demand = this._materialsDemandFromQueue();
        if (this.getResourceAmount(resourceKey) >= demand[resourceKey]) return;
        if (globalQueue.addTask(new Task(taskType, null, this.id, this.position))) {
            this[lastTimeKey] = gameTime;
        }
    }

    update(deltaTime) {
        this.armorer.update(deltaTime);

        const queued = this.getQueuedCount('leather_armor');
        if (queued <= 0 && !this.activeOrder) return;

        this._requestMaterial(
            'deliver_leather_armor_workshop',
            'leather',
            'lastLeatherRequestTime',
            'REQUEST_LEATHER_INTERVAL'
        );
        this._requestMaterial(
            'deliver_linen_thread_armor_workshop',
            'linen_thread',
            'lastLinenThreadRequestTime',
            'REQUEST_LINEN_THREAD_INTERVAL'
        );
        this._requestMaterial(
            'deliver_work_tools_armor_workshop',
            'work_tools',
            'lastWorkToolsRequestTime',
            'REQUEST_WORK_TOOLS_INTERVAL'
        );
    }

    draw(ctx) {
        if (typeof drawBuildingSprite === 'function' && drawBuildingSprite(ctx, this)) return;
        const C = CONFIG.ARMOR_WORKSHOP;
        ctx.fillStyle = '#6b5b4f';
        const hs = getBuildingPixelSize(this.type);
        ctx.fillRect(this.position.x - hs.w / 2, this.position.y - hs.h / 2, hs.w, hs.h);
        ctx.fillStyle = '#4a3f36';
        ctx.fillRect(this.position.x - hs.w / 2 + 5, this.position.y - hs.h / 2 + 5, hs.w - 10, hs.h - 10);
        ctx.fillStyle = 'white';
        ctx.font = '9px Arial';
        ctx.fillText(
            `Кож:${this.getResourceAmount('leather')}/${C.LEATHER_CAPACITY}`,
            this.position.x - 32,
            this.position.y - 22
        );
        ctx.fillText(
            `Нить:${this.getResourceAmount('linen_thread')}/${C.LINEN_THREAD_CAPACITY}`,
            this.position.x - 32,
            this.position.y - 10
        );
        ctx.fillText(
            `Инстр:${this.getResourceAmount('work_tools')}/${C.WORK_TOOLS_CAPACITY}`,
            this.position.x - 32,
            this.position.y + 2
        );
        ctx.fillText(
            `Броня:${this.getArmorCount()}/${C.ARMOR_CAPACITY}`,
            this.position.x - 32,
            this.position.y + 14
        );
        if (!this.hasProductionSlot()) {
            ctx.fillStyle = '#FFD700';
            const label =
                this.activeOrder && this.activeOrder.itemCode
                    ? this.activeOrder.itemCode
                    : (this.craftQueue[0] && this.craftQueue[0].itemCode) || '';
            ctx.fillText(`Заказ:${label}`, this.position.x - 32, this.position.y + 26);
        }
    }
}
