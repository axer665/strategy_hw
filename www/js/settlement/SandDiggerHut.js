// Дом пескокопателя
class SandDiggerHut extends Building {
    constructor(position, options = {}) {
        super(position, options.type || 'sand_digger_hut');
        this.targetQuarryResourceType = 'sand';
        this.harvestResourceType = 'sand';
        this.title = options.title || 'Пескокопатель';
        this.sandDigger = new SandDigger(this);
        this.storageCapacity = CONFIG.SAND_DIGGER_HUT.STORAGE_CAPACITY;
        this.lastTaskTime = 0;
    }

    getStorageCapacity(type) {
        const sp = typeof getStaffProvisionCapacity === 'function' ? getStaffProvisionCapacity(this, type) : 0;
        if (sp > 0) return sp;
        return type === this.harvestResourceType ? this.storageCapacity : 0;
    }

    update(deltaTime) {
        this.sandDigger.update(deltaTime);

        if (this.getResourceAmount(this.harvestResourceType) >= 1 &&
            gameTime - this.lastTaskTime > 15000) {
            if (globalQueue.addTask(new Task(
                'collect_sand',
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
        ctx.fillStyle = '#a08050';
        const hs = getBuildingPixelSize('sand_digger_hut');
        ctx.fillRect(this.position.x - hs.w / 2, this.position.y - hs.h / 2, hs.w, hs.h);
        ctx.fillStyle = '#7a5c32';
        ctx.fillRect(this.position.x - hs.w / 2 + 5, this.position.y - hs.h / 2 + 5, hs.w - 10, hs.h - 10);
        ctx.fillStyle = 'white';
        ctx.font = '12px Arial';
        ctx.fillText(`Песок: ${this.getResourceAmount(this.harvestResourceType)}`, this.position.x - 28, this.position.y + 30);
    }
}
