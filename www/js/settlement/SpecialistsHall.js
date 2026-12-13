// Таверна (найм специалистов): отдельное здание от харчевни (tavern); владелец зала — потребности и провиант.
class SpecialistsHall extends Building {
    constructor(position) {
        super(position, 'specialists_hall');
        this.owner = new SpecialistsHallOwner(this);
    }

    getStorageCapacity(type) {
        const sp = typeof getStaffProvisionCapacity === 'function' ? getStaffProvisionCapacity(this, type) : 0;
        if (sp > 0) return sp;
        return 0;
    }

    addResource(type, amount) {
        const cap = this.getStorageCapacity(type);
        if (cap <= 0) return 0;
        return super.addResource(type, amount);
    }

    update(deltaTime) {
        if (this.underConstruction) return;
        if (this.owner && typeof this.owner.update === 'function') {
            this.owner.update(deltaTime);
        }
    }

    draw(ctx) {
        if (typeof drawBuildingSprite === 'function' && drawBuildingSprite(ctx, this)) return;
        const ps = getBuildingPixelSize(this.type);
        ctx.fillStyle = '#5d4037';
        ctx.fillRect(this.position.x - ps.w / 2, this.position.y - ps.h / 2, ps.w, ps.h);
        ctx.fillStyle = '#3e2723';
        ctx.fillRect(this.position.x - ps.w / 2 + 4, this.position.y - ps.h / 2 + 4, ps.w - 8, ps.h - 8);
        ctx.fillStyle = '#d7ccc8';
        ctx.font = '10px Arial';
        ctx.fillText('Таверна', this.position.x - 22, this.position.y + 4);
    }
}
