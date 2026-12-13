// Глиняный карьер 2×2. Запас переносится с тайла глины при постройке.
class ClayQuarry extends Building {
    constructor(position, options = {}) {
        super(position, 'clay_quarry');
        this.resourceType = 'clay';
        const cap = Number.isFinite(options.maxResource) ? options.maxResource : CONFIG.CLAY_QUARRY.CAPACITY;
        this.maxResource = Math.max(0, cap);
        const start = Number.isFinite(options.currentResource) ? options.currentResource : this.maxResource;
        this.currentResource = Math.max(0, Math.min(this.maxResource, start));
    }

    hasResources() {
        return this.currentResource > 0;
    }

    harvest(amount) {
        const requested = Math.max(0, Math.floor(amount || 0));
        if (requested <= 0 || this.currentResource <= 0) return 0;
        const gathered = Math.min(requested, this.currentResource);
        this.currentResource -= gathered;
        if (this.currentResource <= 0) {
            removeClayQuarryIfDepleted(this);
        }
        return gathered;
    }

    draw(ctx) {
        const spriteDrawn = typeof drawBuildingSprite === 'function' && drawBuildingSprite(ctx, this);
        const fs = getBuildingPixelSize(this.type);
        if (!spriteDrawn) {
            ctx.fillStyle = 'rgba(139, 90, 60, 0.35)';
            ctx.fillRect(this.position.x - fs.w / 2, this.position.y - fs.h / 2, fs.w, fs.h);
            ctx.strokeStyle = '#6d3f2a';
            ctx.lineWidth = 2;
            ctx.strokeRect(this.position.x - fs.w / 2, this.position.y - fs.h / 2, fs.w, fs.h);
        }

        const resourceRatio = this.maxResource > 0 ? this.currentResource / this.maxResource : 0;
        const barWidth = Math.max(40, fs.w * 0.9);
        const barHeight = 5;
        const barX = this.position.x - barWidth / 2;
        const barY = this.position.y - fs.h / 2 - 12;

        ctx.fillStyle = 'rgba(0, 0, 0, 0.55)';
        ctx.fillRect(barX, barY, barWidth, barHeight);
        ctx.fillStyle = '#cd853f';
        ctx.fillRect(barX, barY, barWidth * Math.max(0, Math.min(1, resourceRatio)), barHeight);
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.65)';
        ctx.strokeRect(barX, barY, barWidth, barHeight);

        ctx.fillStyle = '#FFFFFF';
        ctx.font = '10px Arial';
        ctx.textAlign = 'center';
        ctx.fillText(`Глин. карьер: ${this.currentResource}/${this.maxResource}`, this.position.x, barY - 2);
        ctx.textAlign = 'start';
    }
}

function removeClayQuarryIfDepleted(quarry) {
    if (!quarry || quarry.type !== 'clay_quarry' || quarry.currentResource > 0) return;
    if (typeof removeBuildingFromWorld === 'function') {
        removeBuildingFromWorld(quarry);
    }
}
