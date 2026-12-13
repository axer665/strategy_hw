/**
 * Столярная v2: две линейки (мебель и деревянные столовые приборы), 1 дер + 1 доск → 1 ед. продукции, цель 50/50.
 * Старая CarpenterShop (v1) оставлена ради логики выбора из нескольких изделий.
 */
class CarpenterShopV2 extends Building {
    constructor(position) {
        super(position, 'carpenter_shop_v2');
        this.carpenter = new CarpenterWorkerV2(this);
        this.lastWoodRequestTime = 0;
        this.lastPlankRequestTime = 0;
        this.lastProductRequestTime = 0;
        this.productionQueue = [];
        this.updateProductionQueue();
    }

    getStorageCapacity(type) {
        const sp = typeof getStaffProvisionCapacity === 'function' ? getStaffProvisionCapacity(this, type) : 0;
        if (sp > 0) return sp;
        const c = CONFIG.CARPENTER_SHOP_V2;
        const capacities = {
            wood: c.WOOD_CAPACITY,
            planks: c.PLANK_CAPACITY,
            furniture: c.FURNITURE_CAPACITY,
            wooden_tableware: c.WOODEN_TABLEWARE_CAPACITY,
        };
        return capacities[type] || 0;
    }

    updateProductionQueue() {
        const d =
            typeof getBuildingLevelModifiers === 'function'
                ? getBuildingLevelModifiers(this).workDurationFactor
                : 1;
        const wt = CONFIG.CARPENTER_SHOP_V2.PRODUCT_WORK_TIME * d;
        const products = [
            {
                type: 'furniture',
                outputType: 'furniture',
                woodCost: 1,
                plankCost: 1,
                workTime: wt,
            },
            {
                type: 'wooden_tableware',
                outputType: 'wooden_tableware',
                woodCost: 1,
                plankCost: 1,
                workTime: wt,
            },
        ];
        this.productionQueue = products
            .map((product) => ({ ...product, priority: this.calculateProductPriority(product) }))
            .sort((a, b) => b.priority - a.priority);
    }

    /** Только эта мастерская: доля в общем объёме двух продуктов. */
    getLocalProductShare(productType) {
        const a = this.getResourceAmount('furniture');
        const b = this.getResourceAmount('wooden_tableware');
        const t = a + b;
        if (t <= 0) return 0.5;
        return productType === 'furniture' ? a / t : b / t;
    }

    calculateProductPriority(product) {
        let priority = 0;
        const hasMaterials =
            this.getResourceAmount('wood') >= product.woodCost && this.getResourceAmount('planks') >= product.plankCost;
        const out = product.outputType;
        const hasSpace = this.getResourceAmount(out) < this.getStorageCapacity(out);
        if (!hasMaterials || !hasSpace) {
            priority -= 1000;
            if (!hasMaterials) {
                const wr = this.getResourceAmount('wood') / product.woodCost;
                const pr = this.getResourceAmount('planks') / product.plankCost;
                priority += Math.min(wr, pr) * 200;
            } else {
                priority += 50;
            }
            return priority;
        }
        // 50/50: приоритет тому, чья доля ниже 0.5
        const share = this.getLocalProductShare(product.type);
        const target = 0.5;
        if (share < target) {
            priority += (target - share) * 2000;
            if (this.getResourceAmount(out) === 0) priority += 800;
        } else if (share > target) {
            const excess = share - target;
            priority -= excess * 1800;
        }
        const fill = this.getResourceAmount(out) / Math.max(1, this.getStorageCapacity(out));
        priority += (1 - fill) * 80;
        return Math.max(priority, 1);
    }

    getHighestPriorityProduct() {
        this.updateProductionQueue();
        return this.productionQueue.find((product) => {
            const hasMaterials =
                this.getResourceAmount('wood') >= product.woodCost &&
                this.getResourceAmount('planks') >= product.plankCost;
            const out = product.outputType;
            const hasSpace = this.getResourceAmount(out) < this.getStorageCapacity(out);
            return hasMaterials && hasSpace;
        });
    }

    update(deltaTime) {
        const d =
            typeof getBuildingLevelModifiers === 'function'
                ? getBuildingLevelModifiers(this).workDurationFactor
                : 1;
        const C = CONFIG.CARPENTER_SHOP_V2;
        this.carpenter.update(deltaTime);
        this.updateProductionQueue();

        if (!this.isStorageFull('wood') && gameTime - this.lastWoodRequestTime > C.REQUEST_WOOD_INTERVAL * d) {
            if (
                globalQueue.addTask(
                    new Task('deliver_wood_carpenter', null, this.id, this.position)
                )
            ) {
                this.lastWoodRequestTime = gameTime;
            }
        }
        if (!this.isStorageFull('planks') && gameTime - this.lastPlankRequestTime > C.REQUEST_PLANK_INTERVAL * d) {
            if (
                globalQueue.addTask(
                    new Task('deliver_planks_carpenter', null, this.id, this.position)
                )
            ) {
                this.lastPlankRequestTime = gameTime;
            }
        }
        const outs = [
            { storageKey: 'furniture', productType: 'furniture' },
            { storageKey: 'wooden_tableware', productType: 'wooden_tableware' },
        ];
        outs.forEach((row) => {
            if (this.getResourceAmount(row.storageKey) >= 1 && gameTime - this.lastProductRequestTime > C.REQUEST_PRODUCT_INTERVAL * d) {
                if (
                    globalQueue.addTask(
                        new Task('collect_product', this.id, null, this.position, 0, row.productType)
                    )
                ) {
                    this.lastProductRequestTime = gameTime;
                }
            }
        });
    }

    draw(ctx) {
        if (typeof drawBuildingSprite === 'function' && drawBuildingSprite(ctx, this)) return;
        ctx.fillStyle = '#4E342E';
        const cps = getBuildingPixelSize('carpenter_shop_v2');
        ctx.fillRect(this.position.x - cps.w / 2, this.position.y - cps.h / 2, cps.w, cps.h);
        ctx.fillStyle = '#3E2723';
        ctx.fillRect(
            this.position.x - cps.w / 2 + 4,
            this.position.y - cps.h / 2 + 4,
            cps.w - 8,
            cps.h - 8
        );
        ctx.fillStyle = 'white';
        ctx.font = '9px Arial';
        let y = this.position.y - 38;
        const lines = [
            `v2 Д:${this.getResourceAmount('wood')}/${this.getStorageCapacity('wood')}`,
            `Дос:${this.getResourceAmount('planks')}/${this.getStorageCapacity('planks')}`,
            `Меб:${this.getResourceAmount('furniture')}/${this.getStorageCapacity('furniture')}`,
            `Прб:${this.getResourceAmount('wooden_tableware')}/${this.getStorageCapacity('wooden_tableware')}`,
        ];
        lines.forEach((text) => {
            ctx.fillText(text, this.position.x - 30, y);
            y += 10;
        });
        const top = this.productionQueue[0];
        if (top) {
            ctx.fillStyle = '#FFD700';
            ctx.font = '8px Arial';
            ctx.fillText(top.type, this.position.x - 24, this.position.y + 42);
        }
    }
}
