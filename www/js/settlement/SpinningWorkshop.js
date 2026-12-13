// Прядильная мастерская: лён → льняная нить
class SpinningWorkshop extends Building {
    constructor(position) {
        super(position, 'spinning_workshop');
        this.title = 'Прядильная мастерская';
        this.spinner = new Spinner(this);
        this.lastFlaxRequestTime = 0;
        this.lastLinenThreadCollectTime = 0;
    }

    getStorageCapacity(type) {
        const sp = typeof getStaffProvisionCapacity === 'function' ? getStaffProvisionCapacity(this, type) : 0;
        if (sp > 0) return sp;
        const C = CONFIG.SPINNING_WORKSHOP;
        if (type === 'flax') return C.FLAX_CAPACITY;
        if (type === 'linen_thread') return C.LINEN_THREAD_CAPACITY;
        return 0;
    }

    update(deltaTime) {
        const d =
            typeof getBuildingLevelModifiers === 'function'
                ? getBuildingLevelModifiers(this).workDurationFactor
                : 1;
        this.spinner.update(deltaTime);

        if (
            !this.isStorageFull('flax') &&
            gameTime - this.lastFlaxRequestTime > CONFIG.SPINNING_WORKSHOP.REQUEST_FLAX_INTERVAL * d
        ) {
            if (globalQueue.addTask(new Task('deliver_flax_spinning_workshop', null, this.id, this.position))) {
                this.lastFlaxRequestTime = gameTime;
            }
        }

        if (
            this.getResourceAmount('linen_thread') >= 1 &&
            gameTime - this.lastLinenThreadCollectTime >
                CONFIG.SPINNING_WORKSHOP.REQUEST_LINEN_THREAD_COLLECT_INTERVAL * d
        ) {
            if (globalQueue.addTask(new Task('collect_linen_thread', this.id, null, this.position))) {
                this.lastLinenThreadCollectTime = gameTime;
            }
        }
    }

    draw(ctx) {
        if (typeof drawBuildingSprite === 'function' && drawBuildingSprite(ctx, this)) return;
        const C = CONFIG.SPINNING_WORKSHOP;
        ctx.fillStyle = '#7a9eb5';
        const hs = getBuildingPixelSize(this.type);
        ctx.fillRect(this.position.x - hs.w / 2, this.position.y - hs.h / 2, hs.w, hs.h);
        ctx.fillStyle = '#4d6a7a';
        ctx.fillRect(this.position.x - hs.w / 2 + 5, this.position.y - hs.h / 2 + 5, hs.w - 10, hs.h - 10);
        ctx.fillStyle = 'white';
        ctx.font = '10px Arial';
        ctx.fillText(
            `Лён: ${this.getResourceAmount('flax')}/${C.FLAX_CAPACITY}`,
            this.position.x - 28,
            this.position.y - 10
        );
        ctx.fillText(
            `Нить: ${this.getResourceAmount('linen_thread')}/${C.LINEN_THREAD_CAPACITY}`,
            this.position.x - 28,
            this.position.y + 10
        );
    }
}
