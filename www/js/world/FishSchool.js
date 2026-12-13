// Участок с рыбой (1 тайл): запас исчерпывается, точка остаётся с 0 — как лес.
class FishSchool extends Building {
    constructor(position, options = {}) {
        super(position, options.type || 'fish_school');
        this.resourceType = options.resourceType || 'fish';
        const fallbackMax = CONFIG.FISH_SCHOOL.CAPACITY;
        this.maxResource = Number.isFinite(options.maxResource) ? Math.max(0, options.maxResource) : fallbackMax;
        const startResource = Number.isFinite(options.currentResource) ? options.currentResource : this.maxResource;
        this.currentResource = Math.max(0, Math.min(this.maxResource, startResource));
        this.spots = [];
        this.generateSpots();
    }

    hasResources() {
        return this.currentResource > 0;
    }

    harvest(amount) {
        const requested = Math.max(0, Math.floor(amount || 0));
        if (requested <= 0 || this.currentResource <= 0) return 0;
        const gathered = Math.min(requested, this.currentResource);
        this.currentResource -= gathered;
        return gathered;
    }

    generateSpots() {
        const fs = getBuildingPixelSize(this.type);
        const n = (fs.w <= NAV_CELL && fs.h <= NAV_CELL) ? 4 : 12;
        for (let i = 0; i < n; i++) {
            this.spots.push(new Vector2(
                this.position.x + Math.random() * fs.w - fs.w / 2,
                this.position.y + Math.random() * fs.h - fs.h / 2
            ));
        }
    }

    draw(ctx) {
        const spriteDrawn = typeof drawBuildingSprite === 'function' && drawBuildingSprite(ctx, this);
        const fs = getBuildingPixelSize(this.type);
        if (!spriteDrawn) {
            ctx.fillStyle = 'rgba(30, 90, 140, 0.28)';
            ctx.fillRect(this.position.x - fs.w / 2, this.position.y - fs.h / 2, fs.w, fs.h);
            ctx.fillStyle = '#4fc3f7';
            this.spots.forEach((p) => {
                ctx.beginPath();
                const r = Math.max(2, Math.min(fs.w, fs.h) * 0.12);
                ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
                ctx.fill();
            });
        }

        const resourceRatio = this.maxResource > 0 ? this.currentResource / this.maxResource : 0;
        const barWidth = Math.max(24, fs.w);
        const barHeight = 5;
        const barX = this.position.x - barWidth / 2;
        const barY = this.position.y - fs.h / 2 - 10;

        ctx.fillStyle = 'rgba(0, 0, 0, 0.55)';
        ctx.fillRect(barX, barY, barWidth, barHeight);
        ctx.fillStyle = '#29b6f6';
        ctx.fillRect(barX, barY, barWidth * Math.max(0, Math.min(1, resourceRatio)), barHeight);
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.65)';
        ctx.strokeRect(barX, barY, barWidth, barHeight);

        const valueText = `Рыба: ${this.currentResource}/${this.maxResource}`;
        ctx.fillStyle = '#FFFFFF';
        ctx.font = '10px Arial';
        ctx.textAlign = 'center';
        ctx.fillText(valueText, this.position.x, barY - 2);
        ctx.textAlign = 'start';
    }
}
