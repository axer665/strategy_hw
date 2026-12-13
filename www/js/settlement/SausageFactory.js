// Ливерная: мясо → колбаса
class SausageFactory extends Building {
    constructor(position) {
        super(position, 'sausage_factory');
        this.title = 'Ливерная';
        this.sausageMaker = new SausageMaker(this);
        this.lastMeatRequestTime = 0;
        this.lastSausageCollectTime = 0;
    }

    getStorageCapacity(type) {
        const sp = typeof getStaffProvisionCapacity === 'function' ? getStaffProvisionCapacity(this, type) : 0;
        if (sp > 0) return sp;
        const C = CONFIG.SAUSAGE_FACTORY;
        if (type === 'meat') return C.MEAT_CAPACITY;
        if (type === 'sausage') return C.SAUSAGE_CAPACITY;
        return 0;
    }

    update(deltaTime) {
        const d =
            typeof getBuildingLevelModifiers === 'function'
                ? getBuildingLevelModifiers(this).workDurationFactor
                : 1;
        this.sausageMaker.update(deltaTime);

        if (
            !this.isStorageFull('meat') &&
            gameTime - this.lastMeatRequestTime > CONFIG.SAUSAGE_FACTORY.REQUEST_MEAT_INTERVAL * d
        ) {
            if (globalQueue.addTask(new Task('deliver_meat_sausage_factory', null, this.id, this.position))) {
                this.lastMeatRequestTime = gameTime;
            }
        }

        if (
            this.getResourceAmount('sausage') >= 1 &&
            gameTime - this.lastSausageCollectTime > CONFIG.SAUSAGE_FACTORY.REQUEST_SAUSAGE_COLLECT_INTERVAL * d
        ) {
            if (globalQueue.addTask(new Task('collect_sausage', this.id, null, this.position))) {
                this.lastSausageCollectTime = gameTime;
            }
        }
    }

    draw(ctx) {
        if (typeof drawBuildingSprite === 'function' && drawBuildingSprite(ctx, this)) return;
        const C = CONFIG.SAUSAGE_FACTORY;
        ctx.fillStyle = '#a05252';
        const hs = getBuildingPixelSize(this.type);
        ctx.fillRect(this.position.x - hs.w / 2, this.position.y - hs.h / 2, hs.w, hs.h);
        ctx.fillStyle = '#6d3838';
        ctx.fillRect(this.position.x - hs.w / 2 + 5, this.position.y - hs.h / 2 + 5, hs.w - 10, hs.h - 10);
        ctx.fillStyle = 'white';
        ctx.font = '10px Arial';
        ctx.fillText(
            `Мясо: ${this.getResourceAmount('meat')}/${C.MEAT_CAPACITY}`,
            this.position.x - 28,
            this.position.y - 10
        );
        ctx.fillText(
            `Колб: ${this.getResourceAmount('sausage')}/${C.SAUSAGE_CAPACITY}`,
            this.position.x - 28,
            this.position.y + 10
        );
    }
}
