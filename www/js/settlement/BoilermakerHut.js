// Хижина котельщика: слитки + уголь → рабочие инструменты
class BoilermakerHut extends Building {
    constructor(position) {
        super(position, 'boilermaker_hut');
        this.title = 'Хижина котельщика';
        this.boilermaker = new Boilermaker(this);
        this.lastTinIngotRequestTime = 0;
        this.lastCopperIngotRequestTime = 0;
        this.lastCoalRequestTime = 0;
        this.lastToolsCollectTime = 0;
    }

    getStorageCapacity(type) {
        const sp = typeof getStaffProvisionCapacity === 'function' ? getStaffProvisionCapacity(this, type) : 0;
        if (sp > 0) return sp;
        const C = CONFIG.BOILERMAKER_HUT;
        if (type === 'tin_ingot') return C.TIN_INGOT_CAPACITY;
        if (type === 'copper_ingot') return C.COPPER_INGOT_CAPACITY;
        if (type === 'coal') return C.COAL_CAPACITY;
        if (type === 'work_tools') return C.WORK_TOOLS_CAPACITY;
        return 0;
    }

    update(deltaTime) {
        const d =
            typeof getBuildingLevelModifiers === 'function'
                ? getBuildingLevelModifiers(this).workDurationFactor
                : 1;
        this.boilermaker.update(deltaTime);

        if (
            !this.isStorageFull('tin_ingot') &&
            gameTime - this.lastTinIngotRequestTime > CONFIG.BOILERMAKER_HUT.REQUEST_TIN_INGOT_INTERVAL * d
        ) {
            if (globalQueue.addTask(new Task('deliver_tin_ingot_boilermaker_hut', null, this.id, this.position))) {
                this.lastTinIngotRequestTime = gameTime;
            }
        }

        if (
            !this.isStorageFull('copper_ingot') &&
            gameTime - this.lastCopperIngotRequestTime > CONFIG.BOILERMAKER_HUT.REQUEST_COPPER_INGOT_INTERVAL * d
        ) {
            if (globalQueue.addTask(new Task('deliver_copper_ingot_boilermaker_hut', null, this.id, this.position))) {
                this.lastCopperIngotRequestTime = gameTime;
            }
        }

        if (
            !this.isStorageFull('coal') &&
            gameTime - this.lastCoalRequestTime > CONFIG.BOILERMAKER_HUT.REQUEST_COAL_INTERVAL * d
        ) {
            if (globalQueue.addTask(new Task('deliver_coal_boilermaker_hut', null, this.id, this.position))) {
                this.lastCoalRequestTime = gameTime;
            }
        }

        if (
            this.getResourceAmount('work_tools') >= 1 &&
            gameTime - this.lastToolsCollectTime > CONFIG.BOILERMAKER_HUT.REQUEST_TOOLS_COLLECT_INTERVAL * d
        ) {
            if (globalQueue.addTask(new Task('collect_work_tools', this.id, null, this.position))) {
                this.lastToolsCollectTime = gameTime;
            }
        }
    }

    draw(ctx) {
        if (typeof drawBuildingSprite === 'function' && drawBuildingSprite(ctx, this)) return;
        const C = CONFIG.BOILERMAKER_HUT;
        ctx.fillStyle = '#546e7a';
        const hs = getBuildingPixelSize(this.type);
        ctx.fillRect(this.position.x - hs.w / 2, this.position.y - hs.h / 2, hs.w, hs.h);
        ctx.fillStyle = '#37474f';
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
            `Инстр: ${this.getResourceAmount('work_tools')}/${C.WORK_TOOLS_CAPACITY}`,
            this.position.x - 28,
            this.position.y + 26
        );
    }
}
