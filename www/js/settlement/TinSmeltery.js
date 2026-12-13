// Плавильня — олово: олово + уголь → оловянный слиток
class TinSmeltery extends Building {
    constructor(position) {
        super(position, 'tin_smeltery');
        this.title = 'Плавильня — олово';
        this.smelter = new TinSmelter(this);
        this.lastTinRequestTime = 0;
        this.lastCoalRequestTime = 0;
        this.lastIngotCollectTime = 0;
    }

    getStorageCapacity(type) {
        const sp = typeof getStaffProvisionCapacity === 'function' ? getStaffProvisionCapacity(this, type) : 0;
        if (sp > 0) return sp;
        const C = CONFIG.TIN_SMELTERY;
        if (type === 'tin') return C.TIN_CAPACITY;
        if (type === 'coal') return C.COAL_CAPACITY;
        if (type === 'tin_ingot') return C.TIN_INGOT_CAPACITY;
        return 0;
    }

    update(deltaTime) {
        const d =
            typeof getBuildingLevelModifiers === 'function'
                ? getBuildingLevelModifiers(this).workDurationFactor
                : 1;
        this.smelter.update(deltaTime);

        if (
            !this.isStorageFull('tin') &&
            gameTime - this.lastTinRequestTime > CONFIG.TIN_SMELTERY.REQUEST_TIN_INTERVAL * d
        ) {
            if (globalQueue.addTask(new Task('deliver_tin_smeltery', null, this.id, this.position))) {
                this.lastTinRequestTime = gameTime;
            }
        }

        if (
            !this.isStorageFull('coal') &&
            gameTime - this.lastCoalRequestTime > CONFIG.TIN_SMELTERY.REQUEST_COAL_INTERVAL * d
        ) {
            if (globalQueue.addTask(new Task('deliver_coal_tin_smeltery', null, this.id, this.position))) {
                this.lastCoalRequestTime = gameTime;
            }
        }

        if (
            this.getResourceAmount('tin_ingot') >= 1 &&
            gameTime - this.lastIngotCollectTime > CONFIG.TIN_SMELTERY.REQUEST_INGOT_COLLECT_INTERVAL * d
        ) {
            if (globalQueue.addTask(new Task('collect_tin_ingot', this.id, null, this.position))) {
                this.lastIngotCollectTime = gameTime;
            }
        }
    }

    draw(ctx) {
        if (typeof drawBuildingSprite === 'function' && drawBuildingSprite(ctx, this)) return;
        const C = CONFIG.TIN_SMELTERY;
        ctx.fillStyle = '#90a4ae';
        const hs = getBuildingPixelSize(this.type);
        ctx.fillRect(this.position.x - hs.w / 2, this.position.y - hs.h / 2, hs.w, hs.h);
        ctx.fillStyle = '#607d8b';
        ctx.fillRect(this.position.x - hs.w / 2 + 5, this.position.y - hs.h / 2 + 5, hs.w - 10, hs.h - 10);
        ctx.fillStyle = 'white';
        ctx.font = '10px Arial';
        ctx.fillText(
            `Олов: ${this.getResourceAmount('tin')}/${C.TIN_CAPACITY}`,
            this.position.x - 24,
            this.position.y - 28
        );
        ctx.fillText(
            `Угл: ${this.getResourceAmount('coal')}/${C.COAL_CAPACITY}`,
            this.position.x - 24,
            this.position.y - 10
        );
        ctx.fillText(
            `Слит: ${this.getResourceAmount('tin_ingot')}/${C.TIN_INGOT_CAPACITY}`,
            this.position.x - 24,
            this.position.y + 35
        );
    }
}
