// Плавильня — бронза: оловянный + медный слиток + уголь → бронзовый слиток
class BronzeSmeltery extends Building {
    constructor(position) {
        super(position, 'bronze_smeltery');
        this.title = 'Плавильня — бронза';
        this.smelter = new BronzeSmelter(this);
        this.lastTinIngotRequestTime = 0;
        this.lastCopperIngotRequestTime = 0;
        this.lastCoalRequestTime = 0;
        this.lastIngotCollectTime = 0;
    }

    getStorageCapacity(type) {
        const sp = typeof getStaffProvisionCapacity === 'function' ? getStaffProvisionCapacity(this, type) : 0;
        if (sp > 0) return sp;
        const C = CONFIG.BRONZE_SMELTERY;
        if (type === 'tin_ingot') return C.TIN_INGOT_CAPACITY;
        if (type === 'copper_ingot') return C.COPPER_INGOT_CAPACITY;
        if (type === 'coal') return C.COAL_CAPACITY;
        if (type === 'bronze_ingot') return C.BRONZE_INGOT_CAPACITY;
        return 0;
    }

    update(deltaTime) {
        const d =
            typeof getBuildingLevelModifiers === 'function'
                ? getBuildingLevelModifiers(this).workDurationFactor
                : 1;
        this.smelter.update(deltaTime);

        if (
            !this.isStorageFull('tin_ingot') &&
            gameTime - this.lastTinIngotRequestTime > CONFIG.BRONZE_SMELTERY.REQUEST_TIN_INGOT_INTERVAL * d
        ) {
            if (globalQueue.addTask(new Task('deliver_tin_ingot_bronze_smeltery', null, this.id, this.position))) {
                this.lastTinIngotRequestTime = gameTime;
            }
        }

        if (
            !this.isStorageFull('copper_ingot') &&
            gameTime - this.lastCopperIngotRequestTime > CONFIG.BRONZE_SMELTERY.REQUEST_COPPER_INGOT_INTERVAL * d
        ) {
            if (globalQueue.addTask(new Task('deliver_copper_ingot_bronze_smeltery', null, this.id, this.position))) {
                this.lastCopperIngotRequestTime = gameTime;
            }
        }

        if (
            !this.isStorageFull('coal') &&
            gameTime - this.lastCoalRequestTime > CONFIG.BRONZE_SMELTERY.REQUEST_COAL_INTERVAL * d
        ) {
            if (globalQueue.addTask(new Task('deliver_coal_bronze_smeltery', null, this.id, this.position))) {
                this.lastCoalRequestTime = gameTime;
            }
        }

        if (
            this.getResourceAmount('bronze_ingot') >= 1 &&
            gameTime - this.lastIngotCollectTime > CONFIG.BRONZE_SMELTERY.REQUEST_INGOT_COLLECT_INTERVAL * d
        ) {
            if (globalQueue.addTask(new Task('collect_bronze_ingot', this.id, null, this.position))) {
                this.lastIngotCollectTime = gameTime;
            }
        }
    }

    draw(ctx) {
        if (typeof drawBuildingSprite === 'function' && drawBuildingSprite(ctx, this)) return;
        const C = CONFIG.BRONZE_SMELTERY;
        ctx.fillStyle = '#8d6e63';
        const hs = getBuildingPixelSize(this.type);
        ctx.fillRect(this.position.x - hs.w / 2, this.position.y - hs.h / 2, hs.w, hs.h);
        ctx.fillStyle = '#5d4037';
        ctx.fillRect(this.position.x - hs.w / 2 + 5, this.position.y - hs.h / 2 + 5, hs.w - 10, hs.h - 10);
        ctx.fillStyle = 'white';
        ctx.font = '10px Arial';
        ctx.fillText(
            `ОлСл: ${this.getResourceAmount('tin_ingot')}/${C.TIN_INGOT_CAPACITY}`,
            this.position.x - 28,
            this.position.y - 28
        );
        ctx.fillText(
            `МедСл: ${this.getResourceAmount('copper_ingot')}/${C.COPPER_INGOT_CAPACITY}`,
            this.position.x - 28,
            this.position.y - 10
        );
        ctx.fillText(
            `Угл: ${this.getResourceAmount('coal')}/${C.COAL_CAPACITY}`,
            this.position.x - 28,
            this.position.y + 8
        );
        ctx.fillText(
            `БрСл: ${this.getResourceAmount('bronze_ingot')}/${C.BRONZE_INGOT_CAPACITY}`,
            this.position.x - 28,
            this.position.y + 26
        );
    }
}
