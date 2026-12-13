// Ратуша
class TownHall extends Building {
    constructor(position) {
        super(position, 'townhall');
        // Пока без распорядка/назначения — просто точка, где находится правитель.
        this.governor = {
            title: 'Правитель поселения'
        };
    }

    draw(ctx) {
        if (typeof drawBuildingSprite === 'function' && drawBuildingSprite(ctx, this)) return;
        ctx.fillStyle = '#37474F';
        const s = getBuildingPixelSize(this);
        ctx.fillRect(this.position.x - s.w / 2, this.position.y - s.h / 2, s.w, s.h);
        ctx.fillStyle = '#263238';
        ctx.fillRect(this.position.x - s.w / 2 + 6, this.position.y - s.h / 2 + 6, s.w - 12, s.h - 12);
        ctx.fillStyle = 'white';
        ctx.font = '10px Arial';
        ctx.fillText('Ратуша', this.position.x - 20, this.position.y);
    }
}

