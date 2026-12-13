// Кузница — бронза: бронзовый слиток + уголь → бронзовая оружейная болванка
class BronzeForge extends Building {
    constructor(position) {
        super(position, 'bronze_forge');
        this.title = 'Кузница — бронза';
        this.bronzeSmith = new BronzeSmith(this);
        this.lastBronzeIngotRequestTime = 0;
        this.lastCoalRequestTime = 0;
        this.lastBlankCollectTime = 0;
    }

    getStorageCapacity(type) {
        const sp = typeof getStaffProvisionCapacity === 'function' ? getStaffProvisionCapacity(this, type) : 0;
        if (sp > 0) return sp;
        const C = CONFIG.BRONZE_FORGE;
        if (type === 'bronze_ingot') return C.BRONZE_INGOT_CAPACITY;
        if (type === 'coal') return C.COAL_CAPACITY;
        if (type === 'bronze_weapon_blank') return C.BLANK_CAPACITY;
        return 0;
    }

    update(deltaTime) {
        const d =
            typeof getBuildingLevelModifiers === 'function'
                ? getBuildingLevelModifiers(this).workDurationFactor
                : 1;
        this.bronzeSmith.update(deltaTime);

        if (
            !this.isStorageFull('bronze_ingot') &&
            gameTime - this.lastBronzeIngotRequestTime > CONFIG.BRONZE_FORGE.REQUEST_BRONZE_INGOT_INTERVAL * d
        ) {
            if (globalQueue.addTask(new Task('deliver_bronze_ingot_bronze_forge', null, this.id, this.position))) {
                this.lastBronzeIngotRequestTime = gameTime;
            }
        }

        if (
            !this.isStorageFull('coal') &&
            gameTime - this.lastCoalRequestTime > CONFIG.BRONZE_FORGE.REQUEST_COAL_INTERVAL * d
        ) {
            if (globalQueue.addTask(new Task('deliver_coal_bronze_forge', null, this.id, this.position))) {
                this.lastCoalRequestTime = gameTime;
            }
        }

        if (
            this.getResourceAmount('bronze_weapon_blank') >= 1 &&
            gameTime - this.lastBlankCollectTime > CONFIG.BRONZE_FORGE.REQUEST_BLANK_COLLECT_INTERVAL * d
        ) {
            if (globalQueue.addTask(new Task('collect_bronze_weapon_blank', this.id, null, this.position))) {
                this.lastBlankCollectTime = gameTime;
            }
        }
    }

    draw(ctx) {
        if (typeof drawBuildingSprite === 'function' && drawBuildingSprite(ctx, this)) return;
        const C = CONFIG.BRONZE_FORGE;
        ctx.fillStyle = '#7a5c42';
        const hs = getBuildingPixelSize(this.type);
        ctx.fillRect(this.position.x - hs.w / 2, this.position.y - hs.h / 2, hs.w, hs.h);
        ctx.fillStyle = '#4e342e';
        ctx.fillRect(this.position.x - hs.w / 2 + 5, this.position.y - hs.h / 2 + 5, hs.w - 10, hs.h - 10);
        ctx.fillStyle = 'white';
        ctx.font = '10px Arial';
        ctx.fillText(
            `БрСл: ${this.getResourceAmount('bronze_ingot')}/${C.BRONZE_INGOT_CAPACITY}`,
            this.position.x - 28,
            this.position.y - 18
        );
        ctx.fillText(
            `Угл: ${this.getResourceAmount('coal')}/${C.COAL_CAPACITY}`,
            this.position.x - 28,
            this.position.y - 2
        );
        ctx.fillText(
            `Болв: ${this.getResourceAmount('bronze_weapon_blank')}/${C.BLANK_CAPACITY}`,
            this.position.x - 28,
            this.position.y + 14
        );
    }
}
