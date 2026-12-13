// Пекарня: пекарь выпекает хлеб из муки и воды
class Bakery extends Building {
    constructor(position) {
        super(position, 'bakery');
        this.title = 'Пекарня';
        this.baker = new Baker(this);
        this.lastFlourRequestTime = 0;
        this.lastWaterRequestTime = 0;
        this.lastBreadCollectTime = 0;
    }

    getStorageCapacity(type) {
        const sp = typeof getStaffProvisionCapacity === 'function' ? getStaffProvisionCapacity(this, type) : 0;
        if (sp > 0) return sp;
        if (type === 'flour') return CONFIG.BAKERY.FLOUR_CAPACITY;
        if (type === 'water') return CONFIG.BAKERY.WATER_CAPACITY;
        if (type === 'bread') return CONFIG.BAKERY.BREAD_CAPACITY;
        return 0;
    }

    update(deltaTime) {
        const d =
            typeof getBuildingLevelModifiers === 'function'
                ? getBuildingLevelModifiers(this).workDurationFactor
                : 1;
        this.baker.update(deltaTime);

        if (
            !this.isStorageFull('flour') &&
            gameTime - this.lastFlourRequestTime > CONFIG.BAKERY.REQUEST_FLOUR_INTERVAL * d
        ) {
            if (globalQueue.addTask(new Task('deliver_flour_bakery', null, this.id, this.position))) {
                this.lastFlourRequestTime = gameTime;
            }
        }

        if (
            !this.isStorageFull('water') &&
            gameTime - this.lastWaterRequestTime > CONFIG.BAKERY.REQUEST_WATER_INTERVAL * d
        ) {
            if (globalQueue.addTask(new Task('deliver_water_bakery', null, this.id, this.position))) {
                this.lastWaterRequestTime = gameTime;
            }
        }

        if (
            this.getResourceAmount('bread') >= 1 &&
            gameTime - this.lastBreadCollectTime > CONFIG.BAKERY.REQUEST_BREAD_COLLECT_INTERVAL * d
        ) {
            if (globalQueue.addTask(new Task('collect_bread', this.id, null, this.position))) {
                this.lastBreadCollectTime = gameTime;
            }
        }
    }

    draw(ctx) {
        if (typeof drawBuildingSprite === 'function' && drawBuildingSprite(ctx, this)) return;
        ctx.fillStyle = '#C4A574';
        const hs = getBuildingPixelSize(this.type);
        ctx.fillRect(this.position.x - hs.w / 2, this.position.y - hs.h / 2, hs.w, hs.h);
        ctx.fillStyle = '#8B6914';
        ctx.fillRect(this.position.x - hs.w / 2 + 5, this.position.y - hs.h / 2 + 5, hs.w - 10, hs.h - 10);
        ctx.fillStyle = 'white';
        ctx.font = '10px Arial';
        ctx.fillText(
            `Мук: ${this.getResourceAmount('flour')}/${CONFIG.BAKERY.FLOUR_CAPACITY}`,
            this.position.x - 24,
            this.position.y - 25
        );
        ctx.fillText(
            `Вода: ${this.getResourceAmount('water')}/${CONFIG.BAKERY.WATER_CAPACITY}`,
            this.position.x - 24,
            this.position.y - 8
        );
        ctx.fillText(
            `Хлеб: ${this.getResourceAmount('bread')}/${CONFIG.BAKERY.BREAD_CAPACITY}`,
            this.position.x - 24,
            this.position.y + 35
        );
    }
}
