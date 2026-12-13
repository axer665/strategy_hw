// Сборочная льна: сборщик с полей → склад льна
class FlaxWorkshop extends Building {
    constructor(position) {
        super(position, 'flax_workshop');
        this.title = 'Сборочная льна';
        this.flaxGatherer = new FlaxGatherer(this);
        this.lastFlaxCollectTime = 0;
    }

    getStorageCapacity(type) {
        const sp = typeof getStaffProvisionCapacity === 'function' ? getStaffProvisionCapacity(this, type) : 0;
        if (sp > 0) return sp;
        if (type === 'flax') return CONFIG.FLAX_WORKSHOP.FLAX_CAPACITY;
        return 0;
    }

    update(deltaTime) {
        const d =
            typeof getBuildingLevelModifiers === 'function'
                ? getBuildingLevelModifiers(this).workDurationFactor
                : 1;
        this.flaxGatherer.update(deltaTime);

        if (
            this.getResourceAmount('flax') >= 1 &&
            gameTime - this.lastFlaxCollectTime > CONFIG.FLAX_WORKSHOP.REQUEST_FLAX_COLLECT_INTERVAL * d
        ) {
            if (globalQueue.addTask(new Task('collect_flax', this.id, null, this.position))) {
                this.lastFlaxCollectTime = gameTime;
            }
        }
    }

    draw(ctx) {
        if (typeof drawBuildingSprite === 'function' && drawBuildingSprite(ctx, this)) return;
        const C = CONFIG.FLAX_WORKSHOP;
        ctx.fillStyle = '#6a8fa8';
        const hs = getBuildingPixelSize(this.type);
        ctx.fillRect(this.position.x - hs.w / 2, this.position.y - hs.h / 2, hs.w, hs.h);
        ctx.fillStyle = '#4a6578';
        ctx.fillRect(this.position.x - hs.w / 2 + 5, this.position.y - hs.h / 2 + 5, hs.w - 10, hs.h - 10);
        ctx.fillStyle = 'white';
        ctx.font = '10px Arial';
        ctx.fillText(
            `Лён: ${this.getResourceAmount('flax')}/${C.FLAX_CAPACITY}`,
            this.position.x - 28,
            this.position.y + 10
        );
    }
}
