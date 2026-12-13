// Дом глиномеса
class ClayMinerHut extends Building {
    constructor(position, options = {}) {
        super(position, options.type || 'clay_miner_hut');
        this.targetQuarryResourceType = 'clay';
        this.harvestResourceType = 'clay';
        this.title = options.title || 'Глиномес';
        this.clayMiner = new ClayMiner(this);
        this.storageCapacity = CONFIG.CLAY_MINER_HUT.STORAGE_CAPACITY;
        this.lastTaskTime = 0;
    }

    getStorageCapacity(type) {
        const sp = typeof getStaffProvisionCapacity === 'function' ? getStaffProvisionCapacity(this, type) : 0;
        if (sp > 0) return sp;
        return type === this.harvestResourceType ? this.storageCapacity : 0;
    }

    update(deltaTime) {
        this.clayMiner.update(deltaTime);

        if (this.getResourceAmount(this.harvestResourceType) >= 1 &&
            gameTime - this.lastTaskTime > 15000) {
            if (globalQueue.addTask(new Task(
                'collect_clay',
                this.id,
                null,
                this.position,
                0,
                this.harvestResourceType
            ))) {
                this.lastTaskTime = gameTime;
            }
        }
    }

    draw(ctx) {
        if (typeof drawBuildingSprite === 'function' && drawBuildingSprite(ctx, this)) return;
        ctx.fillStyle = '#8b5a3a';
        const hs = getBuildingPixelSize('clay_miner_hut');
        ctx.fillRect(this.position.x - hs.w / 2, this.position.y - hs.h / 2, hs.w, hs.h);
        ctx.fillStyle = '#6d4320';
        ctx.fillRect(this.position.x - hs.w / 2 + 5, this.position.y - hs.h / 2 + 5, hs.w - 10, hs.h - 10);
        ctx.fillStyle = 'white';
        ctx.font = '12px Arial';
        ctx.fillText(`Заготовки: ${this.getResourceAmount(this.harvestResourceType)}`, this.position.x - 40, this.position.y + 30);
    }
}
