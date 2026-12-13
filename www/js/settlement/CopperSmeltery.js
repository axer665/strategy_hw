// Плавильня — медь: медь + уголь → медный слиток
class CopperSmeltery extends Building {
    constructor(position) {
        super(position, 'copper_smeltery');
        this.title = 'Плавильня — медь';
        this.smelter = new CopperSmelter(this);
        this.lastCopperRequestTime = 0;
        this.lastCoalRequestTime = 0;
        this.lastIngotCollectTime = 0;
    }

    getStorageCapacity(type) {
        const sp = typeof getStaffProvisionCapacity === 'function' ? getStaffProvisionCapacity(this, type) : 0;
        if (sp > 0) return sp;
        const C = CONFIG.COPPER_SMELTERY;
        if (type === 'copper') return C.COPPER_CAPACITY;
        if (type === 'coal') return C.COAL_CAPACITY;
        if (type === 'copper_ingot') return C.COPPER_INGOT_CAPACITY;
        return 0;
    }

    update(deltaTime) {
        const d =
            typeof getBuildingLevelModifiers === 'function'
                ? getBuildingLevelModifiers(this).workDurationFactor
                : 1;
        this.smelter.update(deltaTime);

        if (
            !this.isStorageFull('copper') &&
            gameTime - this.lastCopperRequestTime > CONFIG.COPPER_SMELTERY.REQUEST_COPPER_INTERVAL * d
        ) {
            if (globalQueue.addTask(new Task('deliver_copper_smeltery', null, this.id, this.position))) {
                this.lastCopperRequestTime = gameTime;
            }
        }

        if (
            !this.isStorageFull('coal') &&
            gameTime - this.lastCoalRequestTime > CONFIG.COPPER_SMELTERY.REQUEST_COAL_INTERVAL * d
        ) {
            if (globalQueue.addTask(new Task('deliver_coal_smeltery', null, this.id, this.position))) {
                this.lastCoalRequestTime = gameTime;
            }
        }

        if (
            this.getResourceAmount('copper_ingot') >= 1 &&
            gameTime - this.lastIngotCollectTime > CONFIG.COPPER_SMELTERY.REQUEST_INGOT_COLLECT_INTERVAL * d
        ) {
            if (globalQueue.addTask(new Task('collect_copper_ingot', this.id, null, this.position))) {
                this.lastIngotCollectTime = gameTime;
            }
        }
    }

    draw(ctx) {
        if (typeof drawBuildingSprite === 'function' && drawBuildingSprite(ctx, this)) return;
        const C = CONFIG.COPPER_SMELTERY;
        ctx.fillStyle = '#b87333';
        const hs = getBuildingPixelSize(this.type);
        ctx.fillRect(this.position.x - hs.w / 2, this.position.y - hs.h / 2, hs.w, hs.h);
        ctx.fillStyle = '#8b5a2b';
        ctx.fillRect(this.position.x - hs.w / 2 + 5, this.position.y - hs.h / 2 + 5, hs.w - 10, hs.h - 10);
        ctx.fillStyle = 'white';
        ctx.font = '10px Arial';
        ctx.fillText(
            `Мед: ${this.getResourceAmount('copper')}/${C.COPPER_CAPACITY}`,
            this.position.x - 24,
            this.position.y - 28
        );
        ctx.fillText(
            `Угл: ${this.getResourceAmount('coal')}/${C.COAL_CAPACITY}`,
            this.position.x - 24,
            this.position.y - 10
        );
        ctx.fillText(
            `Слит: ${this.getResourceAmount('copper_ingot')}/${C.COPPER_INGOT_CAPACITY}`,
            this.position.x - 24,
            this.position.y + 35
        );
    }
}
