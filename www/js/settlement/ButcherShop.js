// Мясницкая: свинья → мясо + шкуры
class ButcherShop extends Building {
    constructor(position) {
        super(position, 'butcher_shop');
        this.title = 'Мясницкая';
        this.butcher = new Butcher(this);
        this.lastPigRequestTime = 0;
        this.lastMeatCollectTime = 0;
        this.lastHidesCollectTime = 0;
    }

    getStorageCapacity(type) {
        const sp = typeof getStaffProvisionCapacity === 'function' ? getStaffProvisionCapacity(this, type) : 0;
        if (sp > 0) return sp;
        const C = CONFIG.BUTCHER_SHOP;
        if (type === 'pig') return C.PIG_CAPACITY;
        if (type === 'meat') return C.MEAT_CAPACITY;
        if (type === 'hides') return C.HIDES_CAPACITY;
        return 0;
    }

    update(deltaTime) {
        const d =
            typeof getBuildingLevelModifiers === 'function'
                ? getBuildingLevelModifiers(this).workDurationFactor
                : 1;
        this.butcher.update(deltaTime);

        if (
            !this.isStorageFull('pig') &&
            gameTime - this.lastPigRequestTime > CONFIG.BUTCHER_SHOP.REQUEST_PIG_INTERVAL * d
        ) {
            if (globalQueue.addTask(new Task('deliver_pig_butcher_shop', null, this.id, this.position))) {
                this.lastPigRequestTime = gameTime;
            }
        }

        if (
            this.getResourceAmount('meat') >= 1 &&
            gameTime - this.lastMeatCollectTime > CONFIG.BUTCHER_SHOP.REQUEST_MEAT_COLLECT_INTERVAL * d
        ) {
            if (globalQueue.addTask(new Task('collect_meat', this.id, null, this.position, 0, 'meat'))) {
                this.lastMeatCollectTime = gameTime;
            }
        }

        if (
            this.getResourceAmount('hides') >= 1 &&
            gameTime - this.lastHidesCollectTime > CONFIG.BUTCHER_SHOP.REQUEST_HIDES_COLLECT_INTERVAL * d
        ) {
            if (globalQueue.addTask(new Task('collect_hides', this.id, null, this.position, 0, 'hides'))) {
                this.lastHidesCollectTime = gameTime;
            }
        }
    }

    draw(ctx) {
        if (typeof drawBuildingSprite === 'function' && drawBuildingSprite(ctx, this)) return;
        const C = CONFIG.BUTCHER_SHOP;
        ctx.fillStyle = '#8d4a4a';
        const hs = getBuildingPixelSize(this.type);
        ctx.fillRect(this.position.x - hs.w / 2, this.position.y - hs.h / 2, hs.w, hs.h);
        ctx.fillStyle = '#5c2e2e';
        ctx.fillRect(this.position.x - hs.w / 2 + 5, this.position.y - hs.h / 2 + 5, hs.w - 10, hs.h - 10);
        ctx.fillStyle = 'white';
        ctx.font = '10px Arial';
        ctx.fillText(
            `Св: ${this.getResourceAmount('pig')}/${C.PIG_CAPACITY}`,
            this.position.x - 28,
            this.position.y - 28
        );
        ctx.fillText(
            `Мясо: ${this.getResourceAmount('meat')}/${C.MEAT_CAPACITY}`,
            this.position.x - 28,
            this.position.y - 10
        );
        ctx.fillText(
            `Шкуры: ${this.getResourceAmount('hides')}/${C.HIDES_CAPACITY}`,
            this.position.x - 28,
            this.position.y + 8
        );
    }
}
