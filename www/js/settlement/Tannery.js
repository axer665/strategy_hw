// Дубильня: шкуры → кожа
class Tannery extends Building {
    constructor(position) {
        super(position, 'tannery');
        this.title = 'Дубильня';
        this.tanner = new Tanner(this);
        this.lastHidesRequestTime = 0;
        this.lastLeatherCollectTime = 0;
    }

    getStorageCapacity(type) {
        const sp = typeof getStaffProvisionCapacity === 'function' ? getStaffProvisionCapacity(this, type) : 0;
        if (sp > 0) return sp;
        const C = CONFIG.TANNERY;
        if (type === 'hides') return C.HIDES_CAPACITY;
        if (type === 'leather') return C.LEATHER_CAPACITY;
        return 0;
    }

    update(deltaTime) {
        const d =
            typeof getBuildingLevelModifiers === 'function'
                ? getBuildingLevelModifiers(this).workDurationFactor
                : 1;
        this.tanner.update(deltaTime);

        if (
            !this.isStorageFull('hides') &&
            gameTime - this.lastHidesRequestTime > CONFIG.TANNERY.REQUEST_HIDES_INTERVAL * d
        ) {
            if (globalQueue.addTask(new Task('deliver_hides_tannery', null, this.id, this.position))) {
                this.lastHidesRequestTime = gameTime;
            }
        }

        if (
            this.getResourceAmount('leather') >= 1 &&
            gameTime - this.lastLeatherCollectTime > CONFIG.TANNERY.REQUEST_LEATHER_COLLECT_INTERVAL * d
        ) {
            if (globalQueue.addTask(new Task('collect_leather', this.id, null, this.position))) {
                this.lastLeatherCollectTime = gameTime;
            }
        }
    }

    draw(ctx) {
        if (typeof drawBuildingSprite === 'function' && drawBuildingSprite(ctx, this)) return;
        const C = CONFIG.TANNERY;
        ctx.fillStyle = '#8d6e4a';
        const hs = getBuildingPixelSize(this.type);
        ctx.fillRect(this.position.x - hs.w / 2, this.position.y - hs.h / 2, hs.w, hs.h);
        ctx.fillStyle = '#5c4a32';
        ctx.fillRect(this.position.x - hs.w / 2 + 5, this.position.y - hs.h / 2 + 5, hs.w - 10, hs.h - 10);
        ctx.fillStyle = 'white';
        ctx.font = '10px Arial';
        ctx.fillText(
            `Шкуры: ${this.getResourceAmount('hides')}/${C.HIDES_CAPACITY}`,
            this.position.x - 28,
            this.position.y - 10
        );
        ctx.fillText(
            `Кожа: ${this.getResourceAmount('leather')}/${C.LEATHER_CAPACITY}`,
            this.position.x - 28,
            this.position.y + 10
        );
    }
}
