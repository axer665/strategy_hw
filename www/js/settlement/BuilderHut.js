// Дом строителя
class BuilderHut extends Building {
    constructor(position) {
        super(position, 'builder_hut');
        this.builder = new Builder(this);
        this.hauler = new BuilderHauler(this);
    }

    getStorageCapacity(type) {
        const sp = typeof getStaffProvisionCapacity === 'function' ? getStaffProvisionCapacity(this, type) : 0;
        if (sp > 0) return sp;
        return 0;
    }

    getFreeCapacity(type) {
        return Math.max(0, this.getStorageCapacity(type) - this.getResourceAmount(type));
    }

    hasFreeCapacity(type, amount = 1) {
        return this.getFreeCapacity(type) >= amount;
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

    update(deltaTime) {
        if (this.builder) this.builder.update(deltaTime);
        if (this.hauler) this.hauler.update(deltaTime);
    }

    draw(ctx) {
        if (typeof drawBuildingSprite === 'function' && drawBuildingSprite(ctx, this)) return;
        ctx.fillStyle = '#6A1B9A';
        const s = getBuildingPixelSize('builder_hut');
        ctx.fillRect(this.position.x - s.w / 2, this.position.y - s.h / 2, s.w, s.h);
        ctx.fillStyle = '#4A148C';
        ctx.fillRect(this.position.x - s.w / 2 + 5, this.position.y - s.h / 2 + 5, s.w - 10, s.h - 10);
        ctx.fillStyle = 'white';
        ctx.font = '10px Arial';
        ctx.fillText('Строитель', this.position.x - 22, this.position.y);
    }
}

