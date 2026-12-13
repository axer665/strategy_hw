// Дом лесоруба дуба: добывает дубовую древесину (wood_oak) в дубовом лесу. Отдельный класс от LumberjackHut.
class OakLumberjackHut extends Building {
    constructor(position) {
        super(position, 'oak_lumberjack_hut');
        this.targetForestResourceType = 'wood_oak';
        this.harvestResourceType = 'wood_oak';
        this.title = 'Дом лесоруба (дуб)';
        this.lumberjack = new Lumberjack(this);
        this.storageCapacity = CONFIG.LUMBERJACK.STORAGE_CAPACITY;
        this.lastTaskTime = 0;
    }

    getStorageCapacity(type) {
        const sp = typeof getStaffProvisionCapacity === 'function' ? getStaffProvisionCapacity(this, type) : 0;
        if (sp > 0) return sp;
        return type === 'wood_oak' ? this.storageCapacity : 0;
    }

    update(deltaTime) {
        this.lumberjack.update(deltaTime);

        if (this.getResourceAmount('wood_oak') >= 1 && gameTime - this.lastTaskTime > 15000) {
            if (globalQueue.addTask(new Task(
                'collect_wood_oak',
                this.id,
                null,
                this.position,
                0,
                'wood_oak'
            ))) {
                this.lastTaskTime = gameTime;
            }
        }
    }

    draw(ctx) {
        if (typeof drawBuildingSprite === 'function' && drawBuildingSprite(ctx, this)) return;
        ctx.fillStyle = '#6D4C41';
        const hs = getBuildingPixelSize('oak_lumberjack_hut');
        ctx.fillRect(this.position.x - hs.w / 2, this.position.y - hs.h / 2, hs.w, hs.h);
        ctx.fillStyle = '#4E342E';
        ctx.fillRect(this.position.x - hs.w / 2 + 5, this.position.y - hs.h / 2 + 5, hs.w - 10, hs.h - 10);
        ctx.fillStyle = 'white';
        ctx.font = '12px Arial';
        ctx.fillText('Дуб: ' + this.getResourceAmount('wood_oak'), this.position.x - 20, this.position.y + 30);
    }
}
