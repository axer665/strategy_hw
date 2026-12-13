// Бумажная фабрика: дерево → бумага
class PaperFactory extends Building {
    constructor(position) {
        super(position, 'paper_factory');
        this.title = 'Бумажная фабрика';
        this.paperMaster = new PaperMaster(this);
        this.lastWoodRequestTime = 0;
        this.lastPaperCollectTime = 0;
    }

    getStorageCapacity(type) {
        const sp = typeof getStaffProvisionCapacity === 'function' ? getStaffProvisionCapacity(this, type) : 0;
        if (sp > 0) return sp;
        const C = CONFIG.PAPER_FACTORY;
        if (type === 'wood') return C.WOOD_CAPACITY;
        if (type === 'paper') return C.PAPER_CAPACITY;
        return 0;
    }

    update(deltaTime) {
        const d =
            typeof getBuildingLevelModifiers === 'function'
                ? getBuildingLevelModifiers(this).workDurationFactor
                : 1;
        this.paperMaster.update(deltaTime);

        if (
            !this.isStorageFull('wood') &&
            gameTime - this.lastWoodRequestTime > CONFIG.PAPER_FACTORY.REQUEST_WOOD_INTERVAL * d
        ) {
            if (globalQueue.addTask(new Task('deliver_wood_paper_factory', null, this.id, this.position))) {
                this.lastWoodRequestTime = gameTime;
            }
        }

        if (
            this.getResourceAmount('paper') >= 1 &&
            gameTime - this.lastPaperCollectTime > CONFIG.PAPER_FACTORY.REQUEST_PAPER_COLLECT_INTERVAL * d
        ) {
            if (globalQueue.addTask(new Task('collect_paper', this.id, null, this.position))) {
                this.lastPaperCollectTime = gameTime;
            }
        }
    }

    draw(ctx) {
        if (typeof drawBuildingSprite === 'function' && drawBuildingSprite(ctx, this)) return;
        const C = CONFIG.PAPER_FACTORY;
        ctx.fillStyle = '#e8dcc8';
        const hs = getBuildingPixelSize(this.type);
        ctx.fillRect(this.position.x - hs.w / 2, this.position.y - hs.h / 2, hs.w, hs.h);
        ctx.fillStyle = '#c4b59a';
        ctx.fillRect(this.position.x - hs.w / 2 + 5, this.position.y - hs.h / 2 + 5, hs.w - 10, hs.h - 10);
        ctx.fillStyle = '#4a4035';
        ctx.font = '10px Arial';
        ctx.fillText(
            `Дер: ${this.getResourceAmount('wood')}/${C.WOOD_CAPACITY}`,
            this.position.x - 28,
            this.position.y - 10
        );
        ctx.fillText(
            `Бум: ${this.getResourceAmount('paper')}/${C.PAPER_CAPACITY}`,
            this.position.x - 28,
            this.position.y + 10
        );
    }
}
