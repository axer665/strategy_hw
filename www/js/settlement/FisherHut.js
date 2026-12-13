// Дом рыбака
class FisherHut extends Building {
    constructor(position) {
        super(position, 'fisher_hut');
        this.harvestResourceType = 'fish';
        this.fisher = new Fisher(this);
        this.storageCapacity = CONFIG.FISHER.STORAGE_CAPACITY;
        this.lastTaskTime = 0;
        /** @type {null | { itemCode: string, progressMs: number, durationMs: number }} */
        this.specialCraft = null;
    }

    _specialItemsConfig() {
        if (typeof window.getBuildingSpecialItemsAtLevel !== 'function') {
            return {};
        }
        const lv = Math.max(1, parseInt(this.level, 10) || 1);
        return window.getBuildingSpecialItemsAtLevel(this.type, lv);
    }

    getStorageCapacity(type) {
        const sp = typeof getStaffProvisionCapacity === 'function' ? getStaffProvisionCapacity(this, type) : 0;
        if (sp > 0) return sp;
        if (type === this.harvestResourceType) {
            return this.storageCapacity;
        }
        const cfg = this._specialItemsConfig()[type];
        if (cfg && Number.isFinite(cfg.capacity)) {
            return Math.max(0, Math.floor(cfg.capacity));
        }
        return 0;
    }

    addResource(type, amount) {
        const cap = this.getStorageCapacity(type);
        if (cap > 0) {
            const cur = this.getResourceAmount(type);
            const room = Math.max(0, cap - cur);
            amount = Math.min(amount, room);
        }
        if (amount <= 0) {
            return;
        }
        super.addResource(type, amount);
    }

    /**
     * Запуск крафта особого предмета (кнопка в pop-up). Один активный крафт.
     */
    startSpecialItemCraft(itemCode) {
        if (!itemCode || this.specialCraft) {
            return false;
        }
        const cfg = this._specialItemsConfig()[itemCode];
        if (!cfg || cfg.capacity <= 0 || cfg.craftMs <= 0) {
            return false;
        }
        if (this.getResourceAmount(itemCode) >= cfg.capacity) {
            return false;
        }
        this.specialCraft = {
            itemCode,
            progressMs: 0,
            durationMs: cfg.craftMs,
        };
        return true;
    }

    update(deltaTime) {
        this.fisher.update(deltaTime);

        if (this.specialCraft) {
            this.specialCraft.progressMs += deltaTime;
            if (this.specialCraft.progressMs >= this.specialCraft.durationMs) {
                const code = this.specialCraft.itemCode;
                this.specialCraft = null;
                this.addResource(code, 1);
            }
        }

        if (this.getResourceAmount(this.harvestResourceType) >= 1 &&
            gameTime - this.lastTaskTime > 15000) {
            if (globalQueue.addTask(new Task(
                'collect_fish',
                this.id,
                null,
                this.position,
                0,
                this.harvestResourceType
            ))) {
                this.lastTaskTime = gameTime;
            }
        }
    }

    draw(ctx) {
        if (typeof drawBuildingSprite === 'function' && drawBuildingSprite(ctx, this)) return;
        ctx.fillStyle = '#1565c0';
        const hs = getBuildingPixelSize('fisher_hut');
        ctx.fillRect(this.position.x - hs.w / 2, this.position.y - hs.h / 2, hs.w, hs.h);
        ctx.fillStyle = '#0d47a1';
        ctx.fillRect(this.position.x - hs.w / 2 + 5, this.position.y - hs.h / 2 + 5, hs.w - 10, hs.h - 10);
        ctx.fillStyle = 'white';
        ctx.font = '12px Arial';
        ctx.fillText(`Р: ${this.getResourceAmount(this.harvestResourceType)}`, this.position.x - 18, this.position.y + 30);
        const capBladder = this.getStorageCapacity('fish_bladder');
        if (capBladder > 0) {
            ctx.fillText(`П: ${this.getResourceAmount('fish_bladder')}`, this.position.x - 18, this.position.y + 44);
        }
    }
}
