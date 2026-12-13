// Свиноферма: пшеница + вода → поросёнок → свинка → свинья
class PigFarm extends Building {
    constructor(position) {
        super(position, 'pig_farm');
        this.title = 'Свиноферма';
        this.pigFarmer = new PigFarmer(this);
        /** @type {{ stage: number }[]} stage 1 — поросёнок, 2 — свинка, 3 — перед выходом в склад */
        this.animals = [];
        this.lastWheatRequestTime = 0;
        this.lastWaterRequestTime = 0;
        this.lastPigCollectTime = 0;
    }

    getStorageCapacity(type) {
        const sp = typeof getStaffProvisionCapacity === 'function' ? getStaffProvisionCapacity(this, type) : 0;
        if (sp > 0) return sp;
        const C = CONFIG.PIG_FARM;
        if (type === 'wheat') return C.WHEAT_CAPACITY;
        if (type === 'water') return C.WATER_CAPACITY;
        if (type === 'pig') return C.PIG_CAPACITY;
        return 0;
    }

    getAnimalsSummary() {
        const animals = Array.isArray(this.animals) ? this.animals : [];
        const piglets = animals.filter((a) => a && a.stage === 1).length;
        const young = animals.filter((a) => a && a.stage === 2).length;
        return { piglets, young, total: animals.length };
    }

    update(deltaTime) {
        const d =
            typeof getBuildingLevelModifiers === 'function'
                ? getBuildingLevelModifiers(this).workDurationFactor
                : 1;
        this.pigFarmer.update(deltaTime);

        if (
            !this.isStorageFull('wheat') &&
            gameTime - this.lastWheatRequestTime > CONFIG.PIG_FARM.REQUEST_WHEAT_INTERVAL * d
        ) {
            if (globalQueue.addTask(new Task('deliver_wheat_pig_farm', null, this.id, this.position))) {
                this.lastWheatRequestTime = gameTime;
            }
        }

        if (
            !this.isStorageFull('water') &&
            gameTime - this.lastWaterRequestTime > CONFIG.PIG_FARM.REQUEST_WATER_INTERVAL * d
        ) {
            if (globalQueue.addTask(new Task('deliver_water_pig_farm', null, this.id, this.position))) {
                this.lastWaterRequestTime = gameTime;
            }
        }

        if (
            this.getResourceAmount('pig') >= 1 &&
            gameTime - this.lastPigCollectTime > CONFIG.PIG_FARM.REQUEST_PIG_COLLECT_INTERVAL * d
        ) {
            if (globalQueue.addTask(new Task('collect_pig', this.id, null, this.position))) {
                this.lastPigCollectTime = gameTime;
            }
        }
    }

    draw(ctx) {
        if (typeof drawBuildingSprite === 'function' && drawBuildingSprite(ctx, this)) return;
        const C = CONFIG.PIG_FARM;
        const sum = this.getAnimalsSummary();
        ctx.fillStyle = '#c48a6a';
        const hs = getBuildingPixelSize(this.type);
        ctx.fillRect(this.position.x - hs.w / 2, this.position.y - hs.h / 2, hs.w, hs.h);
        ctx.fillStyle = '#8d5524';
        ctx.fillRect(this.position.x - hs.w / 2 + 5, this.position.y - hs.h / 2 + 5, hs.w - 10, hs.h - 10);
        ctx.fillStyle = 'white';
        ctx.font = '10px Arial';
        ctx.fillText(
            `Пш: ${this.getResourceAmount('wheat')}/${C.WHEAT_CAPACITY}`,
            this.position.x - 28,
            this.position.y - 28
        );
        ctx.fillText(
            `Вода: ${this.getResourceAmount('water')}/${C.WATER_CAPACITY}`,
            this.position.x - 28,
            this.position.y - 10
        );
        ctx.fillText(
            `Св: ${this.getResourceAmount('pig')}/${C.PIG_CAPACITY}`,
            this.position.x - 28,
            this.position.y + 8
        );
        ctx.fillText(
            `Пор:${sum.piglets} Свн:${sum.young}`,
            this.position.x - 28,
            this.position.y + 26
        );
    }
}
