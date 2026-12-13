// Мельница: мельник перемалывает пшеницу в муку
class Mill extends Building {
    constructor(position) {
        super(position, 'mill');
        this.title = 'Мельница';
        this.miller = new Miller(this);
        this.lastWheatRequestTime = 0;
        this.lastFlourCollectTime = 0;
    }

    getStorageCapacity(type) {
        const sp = typeof getStaffProvisionCapacity === 'function' ? getStaffProvisionCapacity(this, type) : 0;
        if (sp > 0) return sp;
        if (type === 'wheat') return CONFIG.MILL.WHEAT_CAPACITY;
        if (type === 'flour') return CONFIG.MILL.FLOUR_CAPACITY;
        return 0;
    }

    update(deltaTime) {
        const d =
            typeof getBuildingLevelModifiers === 'function'
                ? getBuildingLevelModifiers(this).workDurationFactor
                : 1;
        this.miller.update(deltaTime);

        if (
            !this.isStorageFull('wheat') &&
            gameTime - this.lastWheatRequestTime > CONFIG.MILL.REQUEST_WHEAT_INTERVAL * d
        ) {
            if (globalQueue.addTask(new Task('deliver_wheat', null, this.id, this.position))) {
                this.lastWheatRequestTime = gameTime;
            }
        }

        if (
            this.getResourceAmount('flour') >= 1 &&
            gameTime - this.lastFlourCollectTime > CONFIG.MILL.REQUEST_FLOUR_COLLECT_INTERVAL * d
        ) {
            if (globalQueue.addTask(new Task('collect_flour', this.id, null, this.position))) {
                this.lastFlourCollectTime = gameTime;
            }
        }
    }

    draw(ctx) {
        if (typeof drawBuildingSprite === 'function' && drawBuildingSprite(ctx, this)) return;
        ctx.fillStyle = '#D4A574';
        const hs = getBuildingPixelSize(this.type);
        ctx.fillRect(this.position.x - hs.w / 2, this.position.y - hs.h / 2, hs.w, hs.h);
        ctx.fillStyle = '#8B7355';
        ctx.fillRect(this.position.x - hs.w / 2 + 5, this.position.y - hs.h / 2 + 5, hs.w - 10, hs.h - 10);
        ctx.fillStyle = 'white';
        ctx.font = '10px Arial';
        ctx.fillText(
            `Пш: ${this.getResourceAmount('wheat')}/${CONFIG.MILL.WHEAT_CAPACITY}`,
            this.position.x - 22,
            this.position.y - 25
        );
        ctx.fillText(
            `Мук: ${this.getResourceAmount('flour')}/${CONFIG.MILL.FLOUR_CAPACITY}`,
            this.position.x - 22,
            this.position.y + 35
        );
    }
}
