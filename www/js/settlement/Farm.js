// Ферма: фермер собирает пшеница с полей, склад до 10 ед.
class Farm extends Building {
    constructor(position) {
        super(position, 'farm');
        this.title = 'Ферма';
        this.harvestResourceType = 'wheat';
        this.farmer = new Farmer(this);
        this.storageCapacity = CONFIG.FARM.STORAGE_CAPACITY;
        this.lastTaskTime = 0;
    }

    getStorageCapacity(type) {
        const sp = typeof getStaffProvisionCapacity === 'function' ? getStaffProvisionCapacity(this, type) : 0;
        if (sp > 0) return sp;
        return type === this.harvestResourceType ? this.storageCapacity : 0;
    }

    update(deltaTime) {
        this.farmer.update(deltaTime);

        if (
            this.getResourceAmount(this.harvestResourceType) >= 1 &&
            gameTime - this.lastTaskTime > 15000
        ) {
            if (
                globalQueue.addTask(
                    new Task('collect_wheat', this.id, null, this.position, 0, this.harvestResourceType)
                )
            ) {
                this.lastTaskTime = gameTime;
            }
        }
    }

    draw(ctx) {
        if (typeof drawBuildingSprite === 'function' && drawBuildingSprite(ctx, this)) return;
        ctx.fillStyle = '#6B8E23';
        const hs = getBuildingPixelSize(this.type);
        ctx.fillRect(this.position.x - hs.w / 2, this.position.y - hs.h / 2, hs.w, hs.h);
        ctx.fillStyle = '#556B2F';
        ctx.fillRect(this.position.x - hs.w / 2 + 5, this.position.y - hs.h / 2 + 5, hs.w - 10, hs.h - 10);
        ctx.fillStyle = 'white';
        ctx.font = '12px Arial';
        ctx.fillText(`П: ${this.getResourceAmount(this.harvestResourceType)}`, this.position.x - 18, this.position.y + 30);
    }
}
