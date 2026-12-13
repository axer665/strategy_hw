// Универсальная мастерская: очередь уникальных предметов и их хранение.
class UniversalWorkshop extends Building {
    constructor(position) {
        super(position, 'universal_workshop');
        this.master = new UniversalWorker(this);
        this.craftQueue = [];
        this.activeOrder = null;
        this.lastMaterialRequestAt = {};
    }

    getStorageCapacity(type) {
        const sp = typeof getStaffProvisionCapacity === 'function' ? getStaffProvisionCapacity(this, type) : 0;
        if (sp > 0) return sp;
        const U = CONFIG.UNIVERSAL_WORKSHOP;
        const cap = {
            sand: U.SAND_CAPACITY,
            clay: U.CLAY_CAPACITY,
            fish: U.FISH_CAPACITY,
            planks: U.PLANKS_CAPACITY,
            fish_feed: U.ITEM_CAPACITY,
            beast_lure: U.ITEM_CAPACITY,
        };
        return cap[type] || 0;
    }

    getRecipe(itemCode) {
        return (CONFIG.UNIVERSAL_WORKSHOP && CONFIG.UNIVERSAL_WORKSHOP.RECIPES && CONFIG.UNIVERSAL_WORKSHOP.RECIPES[itemCode]) || null;
    }

    getQueuedCount(itemCode) {
        let n = 0;
        for (const q of this.craftQueue) {
            if (q && q.itemCode === itemCode) n += Math.max(0, Number(q.amount) || 0);
        }
        if (this.activeOrder && this.activeOrder.itemCode === itemCode) n += 1;
        return n;
    }

    enqueueOrder(itemCode, amount) {
        const recipe = this.getRecipe(itemCode);
        const n = Math.max(1, Math.floor(Number(amount) || 0));
        if (!recipe || n <= 0) return false;
        const cap = this.getStorageCapacity(itemCode);
        if (cap <= 0) return false;
        const cur = this.getResourceAmount(itemCode);
        const queued = this.getQueuedCount(itemCode);
        if (cur + queued + n > cap) return false;
        const ex = this.craftQueue.find((q) => q && q.itemCode === itemCode);
        if (ex) ex.amount += n;
        else this.craftQueue.push({ itemCode, amount: n });
        return true;
    }

    changeQueuedAmount(itemCode, delta) {
        const d = Math.trunc(Number(delta) || 0);
        if (!itemCode || d === 0) return false;
        const recipe = this.getRecipe(itemCode);
        if (!recipe) return false;
        const idx = this.craftQueue.findIndex((q) => q && q.itemCode === itemCode);
        if (idx < 0) return false;
        const q = this.craftQueue[idx];
        const cur = Math.max(0, Math.floor(Number(q.amount) || 0));
        const next = cur + d;
        if (next <= 0) {
            this.craftQueue.splice(idx, 1);
            return true;
        }
        if (d > 0) {
            const cap = this.getStorageCapacity(itemCode);
            const stock = Math.max(0, Math.floor(Number(this.getResourceAmount(itemCode)) || 0));
            const queuedOthers = Math.max(0, this.getQueuedCount(itemCode) - cur);
            if (stock + queuedOthers + next > cap) return false;
        }
        q.amount = next;
        return true;
    }

    moveQueuedOrder(itemCode, direction) {
        if (!itemCode || !Array.isArray(this.craftQueue) || this.craftQueue.length <= 1) return false;
        const idx = this.craftQueue.findIndex((q) => q && q.itemCode === itemCode && q.amount > 0);
        if (idx < 0) return false;
        const dir = direction === 'up' ? -1 : direction === 'down' ? 1 : 0;
        if (dir === 0) return false;
        const nextIdx = idx + dir;
        if (nextIdx < 0 || nextIdx >= this.craftQueue.length) return false;
        const cur = this.craftQueue[idx];
        this.craftQueue[idx] = this.craftQueue[nextIdx];
        this.craftQueue[nextIdx] = cur;
        return true;
    }

    peekNextOrder() {
        const first = this.craftQueue.find((q) => q && q.amount > 0);
        if (!first) return null;
        const recipe = this.getRecipe(first.itemCode);
        if (!recipe) return null;
        return { itemCode: first.itemCode, materials: { ...(recipe.materials || {}) }, workMs: recipe.workMs || 0 };
    }

    canStartOrder(order) {
        if (!order || !order.materials) return false;
        for (const [mat, needRaw] of Object.entries(order.materials)) {
            const need = Math.max(0, Math.floor(Number(needRaw) || 0));
            if (need <= 0) continue;
            if (this.getResourceAmount(mat) < need) return false;
        }
        return this.getResourceAmount(order.itemCode) < this.getStorageCapacity(order.itemCode);
    }

    beginOrder(order) {
        if (!this.canStartOrder(order)) return false;
        for (const [mat, needRaw] of Object.entries(order.materials || {})) {
            const need = Math.max(0, Math.floor(Number(needRaw) || 0));
            if (need > 0 && this.takeResource(mat, need) < need) return false;
        }
        const first = this.craftQueue.find((q) => q && q.itemCode === order.itemCode && q.amount > 0);
        if (!first) return false;
        first.amount -= 1;
        if (first.amount <= 0) {
            this.craftQueue = this.craftQueue.filter((q) => q && q.amount > 0);
        }
        this.activeOrder = { ...order };
        return true;
    }

    finishCurrentOrder(order) {
        if (!order) return;
        this.addResource(order.itemCode, 1);
        this.activeOrder = null;
    }

    _materialsDemandFromQueue() {
        const need = { sand: 0, clay: 0, fish: 0, planks: 0 };
        for (const q of this.craftQueue || []) {
            if (!q || !q.itemCode) continue;
            const amount = Math.max(0, Math.floor(Number(q.amount) || 0));
            if (amount <= 0) continue;
            const recipe = this.getRecipe(q.itemCode);
            if (!recipe || !recipe.materials) continue;
            for (const [mat, nRaw] of Object.entries(recipe.materials)) {
                if (!Object.prototype.hasOwnProperty.call(need, mat)) continue;
                const n = Math.max(0, Math.floor(Number(nRaw) || 0));
                need[mat] += n * amount;
            }
        }
        return need;
    }

    _countOutstandingDeliveries(material) {
        if (!globalQueue || !globalQueue.tasks) return 0;
        let n = 0;
        for (const t of globalQueue.tasks.values()) {
            if (!t) continue;
            if (t.type !== 'deliver_universal_material') continue;
            if (t.targetId !== this.id) continue;
            if ((t.productType || '') !== material) continue;
            if (t.status === 'pending' || t.status === 'assigned' || t.status === 'in_progress') n += 1;
        }
        return n;
    }

    update(deltaTime) {
        this.master.update(deltaTime);
        if (!globalQueue) return;
        // Ранее использовали deliver_build_material и это выглядело как задачи стройки.
        // Чистим только "ошибочные" задачи по рабочим материалам мастерской.
        if (globalQueue.tasks && typeof globalQueue.removeTask === 'function') {
            const mats = { sand: 1, clay: 1, fish: 1, planks: 1 };
            for (const t of globalQueue.tasks.values()) {
                if (!t) continue;
                if (t.targetId !== this.id) continue;
                if (t.type !== 'deliver_build_material') continue;
                if (!mats[t.productType || '']) continue;
                globalQueue.removeTask(t.id);
            }
        }
        const mats = ['sand', 'clay', 'fish', 'planks'];
        const demand = this._materialsDemandFromQueue();
        const now = Number(gameTime || 0);
        const reqEvery = 8000;
        mats.forEach((mat) => {
            const need = Math.max(0, Math.floor(Number(demand[mat] || 0)));
            const have = Math.max(0, this.getResourceAmount(mat) || 0);
            const inFlight = this._countOutstandingDeliveries(mat);
            // Не заказываем лишнего: только под очередь крафта.
            if (need <= 0 || have + inFlight >= need) {
                // Если задачи ещё висят, но спроса уже нет — убираем их.
                if (globalQueue.tasks && typeof globalQueue.removeTask === 'function') {
                    for (const t of globalQueue.tasks.values()) {
                        if (!t) continue;
                        if (t.type !== 'deliver_universal_material') continue;
                        if (t.targetId !== this.id) continue;
                        if ((t.productType || '') !== mat) continue;
                        globalQueue.removeTask(t.id);
                    }
                }
                return;
            }
            const prev = Number(this.lastMaterialRequestAt[mat] || 0);
            if (now - prev < reqEvery) return;
            const t = new Task('deliver_universal_material', null, this.id, this.position, 0, mat);
            if (globalQueue.addTask(t)) {
                this.lastMaterialRequestAt[mat] = now;
            }
        });
    }

    draw(ctx) {
        if (typeof drawBuildingSprite === 'function' && drawBuildingSprite(ctx, this)) return;
        const ps = getBuildingPixelSize(this.type);
        ctx.fillStyle = '#6a4f2b';
        ctx.fillRect(this.position.x - ps.w / 2, this.position.y - ps.h / 2, ps.w, ps.h);
        ctx.fillStyle = '#4e3920';
        ctx.fillRect(this.position.x - ps.w / 2 + 6, this.position.y - ps.h / 2 + 6, ps.w - 12, ps.h - 12);
    }
}
