// Дом лесоруба (обычная древесина). Дуб — отдельный класс OakLumberjackHut.
class LumberjackHut extends Building {
    constructor(position) {
        super(position, 'lumberjack_hut');
        this.targetForestResourceType = 'wood';
        this.harvestResourceType = 'wood';
        this.title = 'Лесоруб';
        this.lumberjack = new Lumberjack(this);
        this.storageCapacity = CONFIG.LUMBERJACK.STORAGE_CAPACITY;
        this.lastTaskTime = 0;
    }

    getStorageCapacity(type) {
        const sp = typeof getStaffProvisionCapacity === 'function' ? getStaffProvisionCapacity(this, type) : 0;
        if (sp > 0) return sp;
        return type === 'wood' ? this.storageCapacity : 0;
    }

    update(deltaTime) {
        this.lumberjack.update(deltaTime);

        if (this.getResourceAmount('wood') >= 1 && gameTime - this.lastTaskTime > 15000) {
            if (globalQueue.addTask(new Task(
                'collect_wood',
                this.id,
                null,
                this.position,
                0,
                'wood'
            ))) {
                this.lastTaskTime = gameTime;
            }
        }
    }

    draw(ctx) {
        if (typeof drawBuildingSprite === 'function' && drawBuildingSprite(ctx, this)) return;
        ctx.fillStyle = '#8B4513';
        const hs = getBuildingPixelSize('lumberjack_hut');
        ctx.fillRect(this.position.x - hs.w/2, this.position.y - hs.h/2, hs.w, hs.h);
        ctx.fillStyle = '#654321';
        ctx.fillRect(this.position.x - hs.w/2 + 5, this.position.y - hs.h/2 + 5, hs.w - 10, hs.h - 10);
        ctx.fillStyle = 'white';
        ctx.font = '12px Arial';
        ctx.fillText('Д: ' + this.getResourceAmount('wood'), this.position.x - 20, this.position.y + 30);
    }
}
