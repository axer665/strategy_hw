// Книжная мастерская: заказ → простая книга (только здесь, не на складах)
class BookWorkshop extends Building {
    constructor(position) {
        super(position, 'book_workshop');
        this.title = 'Книжная мастерская';
        this.bookBinder = new BookBinder(this);
        this.craftQueue = [];
        this.activeOrder = null;
        this.lastPaperRequestTime = 0;
        this.lastWorkToolsRequestTime = 0;
    }

    getStorageCapacity(type) {
        const sp = typeof getStaffProvisionCapacity === 'function' ? getStaffProvisionCapacity(this, type) : 0;
        if (sp > 0) return sp;
        const C = CONFIG.BOOK_WORKSHOP;
        if (type === 'paper') return C.PAPER_CAPACITY;
        if (type === 'work_tools') return C.WORK_TOOLS_CAPACITY;
        if (type === 'simple_book') return C.BOOK_CAPACITY;
        return 0;
    }

    getRecipe(itemCode) {
        const C = CONFIG.BOOK_WORKSHOP;
        if (itemCode === 'simple_book') return C.SIMPLE_BOOK_RECIPE;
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

    getBookCount() {
        return this.getResourceAmount('simple_book');
    }

    canEnqueueSimpleBook() {
        const cap = this.getStorageCapacity('simple_book');
        const cur = this.getBookCount();
        const queued = this.getQueuedCount('simple_book');
        return cur + queued < cap;
    }

    enqueueOrder(itemCode, amount) {
        if (itemCode !== 'simple_book') return false;
        const n = Math.max(1, Math.floor(Number(amount) || 0));
        if (n <= 0 || !this.canEnqueueSimpleBook()) return false;
        const cap = this.getStorageCapacity('simple_book');
        const cur = this.getBookCount();
        const queued = this.getQueuedCount('simple_book');
        if (cur + queued + n > cap) return false;
        const ex = this.craftQueue.find((q) => q && q.itemCode === itemCode);
        if (ex) ex.amount += n;
        else this.craftQueue.push({ itemCode, amount: n });
        return true;
    }

    peekNextOrder() {
        const first = this.craftQueue.find((q) => q && q.amount > 0);
        if (!first) return null;
        const recipe = this.getRecipe(first.itemCode);
        if (!recipe) return null;
        return {
            itemCode: first.itemCode,
            materials: { paper: recipe.paper, work_tools: recipe.work_tools },
            workMs: recipe.workMs,
        };
    }

    canStartOrder(order) {
        if (!order || this.activeOrder) return false;
        const recipe = this.getRecipe(order.itemCode);
        if (!recipe) return false;
        if (this.getResourceAmount('paper') < recipe.paper) return false;
        if (this.getResourceAmount('work_tools') < recipe.work_tools) return false;
        return this.getBookCount() < this.getStorageCapacity('simple_book');
    }

    beginOrder(order) {
        if (this.activeOrder) return false;
        const recipe = this.getRecipe(order.itemCode);
        if (!recipe) return false;
        if (this.getResourceAmount('paper') < recipe.paper) return false;
        if (this.getResourceAmount('work_tools') < recipe.work_tools) return false;
        if (this.getBookCount() >= this.getStorageCapacity('simple_book')) return false;
        if (this.takeResource('paper', recipe.paper) < recipe.paper) return false;
        if (this.takeResource('work_tools', recipe.work_tools) < recipe.work_tools) {
            this.addResource('paper', recipe.paper);
            return false;
        }
        const first = this.craftQueue.find((q) => q && q.itemCode === order.itemCode && q.amount > 0);
        if (!first) {
            this.addResource('paper', recipe.paper);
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
        this.addResource('simple_book', 1);
        this.activeOrder = null;
    }

    _materialsDemandFromQueue() {
        const need = { paper: 0, work_tools: 0 };
        for (const q of this.craftQueue || []) {
            if (!q || q.itemCode !== 'simple_book') continue;
            const amount = Math.max(0, Math.floor(Number(q.amount) || 0));
            if (amount <= 0) continue;
            const recipe = this.getRecipe('simple_book');
            if (!recipe) continue;
            need.paper += recipe.paper * amount;
            need.work_tools += recipe.work_tools * amount;
        }
        if (this.activeOrder && this.activeOrder.itemCode === 'simple_book') {
            // материалы уже списаны при beginOrder
        } else {
            const next = this.peekNextOrder();
            if (next && this.canStartOrder(next)) {
                // следующий заказ скоро стартует — материалы уже учтены в craftQueue
            }
        }
        return need;
    }

    update(deltaTime) {
        const d =
            typeof getBuildingLevelModifiers === 'function'
                ? getBuildingLevelModifiers(this).workDurationFactor
                : 1;
        this.bookBinder.update(deltaTime);

        const queuedBooks = this.getQueuedCount('simple_book');
        if (queuedBooks <= 0 && !this.activeOrder) return;

        const C = CONFIG.BOOK_WORKSHOP;
        const recipe = C.SIMPLE_BOOK_RECIPE;

        if (
            !this.isStorageFull('paper') &&
            gameTime - this.lastPaperRequestTime > C.REQUEST_PAPER_INTERVAL * d
        ) {
            const demand = this._materialsDemandFromQueue();
            const have = this.getResourceAmount('paper');
            if (have < demand.paper) {
                if (globalQueue.addTask(new Task('deliver_paper_book_workshop', null, this.id, this.position))) {
                    this.lastPaperRequestTime = gameTime;
                }
            }
        }

        if (
            !this.isStorageFull('work_tools') &&
            gameTime - this.lastWorkToolsRequestTime > C.REQUEST_WORK_TOOLS_INTERVAL * d
        ) {
            const demand = this._materialsDemandFromQueue();
            const have = this.getResourceAmount('work_tools');
            if (have < demand.work_tools) {
                if (
                    globalQueue.addTask(new Task('deliver_work_tools_book_workshop', null, this.id, this.position))
                ) {
                    this.lastWorkToolsRequestTime = gameTime;
                }
            }
        }
    }

    draw(ctx) {
        if (typeof drawBuildingSprite === 'function' && drawBuildingSprite(ctx, this)) return;
        const C = CONFIG.BOOK_WORKSHOP;
        ctx.fillStyle = '#8b7355';
        const hs = getBuildingPixelSize(this.type);
        ctx.fillRect(this.position.x - hs.w / 2, this.position.y - hs.h / 2, hs.w, hs.h);
        ctx.fillStyle = '#5c4a32';
        ctx.fillRect(this.position.x - hs.w / 2 + 5, this.position.y - hs.h / 2 + 5, hs.w - 10, hs.h - 10);
        ctx.fillStyle = 'white';
        ctx.font = '9px Arial';
        ctx.fillText(
            `Бум:${this.getResourceAmount('paper')}/${C.PAPER_CAPACITY}`,
            this.position.x - 30,
            this.position.y - 18
        );
        ctx.fillText(
            `Инстр:${this.getResourceAmount('work_tools')}/${C.WORK_TOOLS_CAPACITY}`,
            this.position.x - 30,
            this.position.y - 6
        );
        ctx.fillText(
            `Книги:${this.getBookCount()}/${C.BOOK_CAPACITY}`,
            this.position.x - 30,
            this.position.y + 6
        );
        const q = this.getQueuedCount('simple_book');
        if (q > 0) {
            ctx.fillStyle = '#FFD700';
            ctx.fillText(`Заказ:${q}`, this.position.x - 30, this.position.y + 18);
        }
    }
}
