// Дом лесника: восстановление запаса леса (саженцы).
class ForesterHut extends Building {
    constructor(position, options = {}) {
        super(position, options.type || 'forester_hut');
        this.targetForestType = options.targetForestType || 'forest';
        this.targetForestResourceType = options.targetForestResourceType || 'wood';
        this.title = options.title || 'Дом лесника';
        this.forester = new Forester(this);
    }

    getStorageCapacity(type) {
        const sp = typeof getStaffProvisionCapacity === 'function' ? getStaffProvisionCapacity(this, type) : 0;
        if (sp > 0) return sp;
        return 0;
    }

    update(deltaTime) {
        this.forester.update(deltaTime);
    }

    draw(ctx) {
        if (typeof drawBuildingSprite === 'function' && drawBuildingSprite(ctx, this)) return;
        const hs = getBuildingPixelSize('forester_hut');
        ctx.fillStyle = '#1B5E20';
        ctx.fillRect(this.position.x - hs.w / 2, this.position.y - hs.h / 2, hs.w, hs.h);
        ctx.fillStyle = '#2E7D32';
        ctx.fillRect(this.position.x - hs.w / 2 + 4, this.position.y - hs.h / 2 + 4, hs.w - 8, hs.h - 8);
        ctx.fillStyle = 'white';
        ctx.font = '11px Arial';
        ctx.textAlign = 'center';
        ctx.fillText('Лесник', this.position.x, this.position.y + 4);
        ctx.textAlign = 'start';
    }
}
