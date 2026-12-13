// Дом углежога: обжиг дерева в уголь
class CharcoalBurnerHut extends Building {
    constructor(position) {
        super(position, 'charcoal_burner_hut');
        this.title = 'Дом углежога';
        this.charcoalBurner = new CharcoalBurner(this);
        this.lastWoodRequestTime = 0;
        this.lastCoalCollectTime = 0;
    }

    getStorageCapacity(type) {
        const sp = typeof getStaffProvisionCapacity === 'function' ? getStaffProvisionCapacity(this, type) : 0;
        if (sp > 0) return sp;
        const C = CONFIG.CHARCOAL_BURNER_HUT;
        if (type === 'wood') return C.WOOD_CAPACITY;
        if (type === 'coal') return C.COAL_CAPACITY;
        return 0;
    }

    update(deltaTime) {
        const d =
            typeof getBuildingLevelModifiers === 'function'
                ? getBuildingLevelModifiers(this).workDurationFactor
                : 1;
        this.charcoalBurner.update(deltaTime);

        if (
            !this.isStorageFull('wood') &&
            gameTime - this.lastWoodRequestTime > CONFIG.CHARCOAL_BURNER_HUT.REQUEST_WOOD_INTERVAL * d
        ) {
            if (globalQueue.addTask(new Task('deliver_wood_charcoal_hut', null, this.id, this.position))) {
                this.lastWoodRequestTime = gameTime;
            }
        }

        if (
            this.getResourceAmount('coal') >= 1 &&
            gameTime - this.lastCoalCollectTime > CONFIG.CHARCOAL_BURNER_HUT.REQUEST_COAL_COLLECT_INTERVAL * d
        ) {
            if (globalQueue.addTask(new Task('collect_coal', this.id, null, this.position))) {
                this.lastCoalCollectTime = gameTime;
            }
        }
    }

    draw(ctx) {
        if (typeof drawBuildingSprite === 'function' && drawBuildingSprite(ctx, this)) return;
        const C = CONFIG.CHARCOAL_BURNER_HUT;
        ctx.fillStyle = '#3d3d3d';
        const hs = getBuildingPixelSize(this.type);
        ctx.fillRect(this.position.x - hs.w / 2, this.position.y - hs.h / 2, hs.w, hs.h);
        ctx.fillStyle = '#2a2a2a';
        ctx.fillRect(this.position.x - hs.w / 2 + 5, this.position.y - hs.h / 2 + 5, hs.w - 10, hs.h - 10);
        ctx.fillStyle = 'white';
        ctx.font = '10px Arial';
        ctx.fillText(
            `Дер: ${this.getResourceAmount('wood')}/${C.WOOD_CAPACITY}`,
            this.position.x - 22,
            this.position.y - 25
        );
        ctx.fillText(
            `Угл: ${this.getResourceAmount('coal')}/${C.COAL_CAPACITY}`,
            this.position.x - 22,
            this.position.y + 35
        );
    }
}
