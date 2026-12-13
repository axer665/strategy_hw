// Дом каменотеса: на складе — каменные блоки (ресурс stone).
class StonemasonHut extends Building {
    constructor(position, options = {}) {
        super(position, options.type || 'stone_mason_hut');
        this.targetQuarryResourceType = 'stone';
        this.harvestResourceType = 'stone';
        this.title = options.title || 'Каменотес';
        this.stoneMason = new Stonemason(this);
        this.storageCapacity = CONFIG.STONEMASON_HUT.STORAGE_CAPACITY;
        this.lastTaskTime = 0;
    }

    getStorageCapacity(type) {
        const sp = typeof getStaffProvisionCapacity === 'function' ? getStaffProvisionCapacity(this, type) : 0;
        if (sp > 0) return sp;
        return type === this.harvestResourceType ? this.storageCapacity : 0;
    }

    update(deltaTime) {
        this.stoneMason.update(deltaTime);

        if (this.getResourceAmount(this.harvestResourceType) >= 1 &&
            gameTime - this.lastTaskTime > 15000) {
            if (globalQueue.addTask(new Task(
                'collect_stone',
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
        ctx.fillStyle = '#5d6d7e';
        const hs = getBuildingPixelSize('stone_mason_hut');
        ctx.fillRect(this.position.x - hs.w / 2, this.position.y - hs.h / 2, hs.w, hs.h);
        ctx.fillStyle = '#455a64';
        ctx.fillRect(this.position.x - hs.w / 2 + 5, this.position.y - hs.h / 2 + 5, hs.w - 10, hs.h - 10);
        ctx.fillStyle = 'white';
        ctx.font = '12px Arial';
        ctx.fillText(`Блоки: ${this.getResourceAmount(this.harvestResourceType)}`, this.position.x - 36, this.position.y + 30);
    }
}
