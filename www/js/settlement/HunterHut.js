// Дом охотника: мясо + шкуры после разделки туш; отдельные задачи на склад.
class HunterHut extends Building {
    constructor(position) {
        super(position, 'hunter_hut');
        this.hunter = new Hunter(this);
        this.lastTaskTimeMeat = 0;
        this.lastTaskTimeHides = 0;
    }

    getStorageCapacity(type) {
        const sp = typeof getStaffProvisionCapacity === 'function' ? getStaffProvisionCapacity(this, type) : 0;
        if (sp > 0) return sp;
        if (type === 'meat') return CONFIG.HUNTER_HUT.MEAT_CAPACITY;
        if (type === 'hides') return CONFIG.HUNTER_HUT.HIDES_CAPACITY;
        return 0;
    }

    getFreeCapacity(type) {
        return Math.max(0, this.getStorageCapacity(type) - this.getResourceAmount(type));
    }

    addResource(type, amount) {
        const cap = this.getStorageCapacity(type);
        if (cap <= 0 || amount <= 0) return 0;
        const cur = this.getResourceAmount(type);
        const add = Math.max(0, Math.min(Math.floor(amount), cap - cur));
        if (add <= 0) return 0;
        super.addResource(type, add);
        return add;
    }

    /** Охота, если хотя бы под один из продуктов разделки есть место (второй может быть сброшен). */
    canAcceptMoreProduce() {
        return this.getFreeCapacity('meat') >= 1 || this.getFreeCapacity('hides') >= 1;
    }

    update(deltaTime) {
        this.hunter.update(deltaTime);

        if (this.getResourceAmount('meat') >= 1 && gameTime - this.lastTaskTimeMeat > 15000) {
            if (globalQueue.addTask(new Task('collect_meat', this.id, null, this.position, 0, 'meat'))) {
                this.lastTaskTimeMeat = gameTime;
            }
        }
        if (this.getResourceAmount('hides') >= 1 && gameTime - this.lastTaskTimeHides > 15000) {
            if (globalQueue.addTask(new Task('collect_hides', this.id, null, this.position, 0, 'hides'))) {
                this.lastTaskTimeHides = gameTime;
            }
        }
    }

    draw(ctx) {
        if (typeof drawBuildingSprite === 'function' && drawBuildingSprite(ctx, this)) return;
        ctx.fillStyle = '#4e342e';
        const hs = getBuildingPixelSize(this);
        ctx.fillRect(this.position.x - hs.w / 2, this.position.y - hs.h / 2, hs.w, hs.h);
        ctx.fillStyle = '#3e2723';
        ctx.fillRect(this.position.x - hs.w / 2 + 5, this.position.y - hs.h / 2 + 5, hs.w - 10, hs.h - 10);
        ctx.fillStyle = 'white';
        ctx.font = '11px Arial';
        const m = this.getResourceAmount('meat');
        const h = this.getResourceAmount('hides');
        ctx.fillText(`М:${m}/${CONFIG.HUNTER_HUT.MEAT_CAPACITY} Ш:${h}/${CONFIG.HUNTER_HUT.HIDES_CAPACITY}`, this.position.x - 52, this.position.y + 32);
    }
}
