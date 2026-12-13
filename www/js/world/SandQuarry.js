// Песчаный карьер 2×2. Запас песка переносится с тайла месторождения при постройке.
// Когда запас обнуляется — карьер удаляется с карты.
class SandQuarry extends Building {
    constructor(position, options = {}) {
        super(position, 'sand_quarry');
        this.resourceType = 'sand';
        const cap = Number.isFinite(options.maxResource) ? options.maxResource : CONFIG.SAND_QUARRY.CAPACITY;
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
            removeSandQuarryIfDepleted(this);
        }
        return gathered;
    }

    draw(ctx) {
        const spriteDrawn = typeof drawBuildingSprite === 'function' && drawBuildingSprite(ctx, this);
        const fs = getBuildingPixelSize(this.type);
        if (!spriteDrawn) {
            ctx.fillStyle = 'rgba(122, 92, 50, 0.3)';
            ctx.fillRect(this.position.x - fs.w / 2, this.position.y - fs.h / 2, fs.w, fs.h);
            ctx.strokeStyle = '#5c4428';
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
        ctx.fillStyle = '#deb863';
        ctx.fillRect(barX, barY, barWidth * Math.max(0, Math.min(1, resourceRatio)), barHeight);
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.65)';
        ctx.strokeRect(barX, barY, barWidth, barHeight);

        ctx.fillStyle = '#FFFFFF';
        ctx.font = '10px Arial';
        ctx.textAlign = 'center';
        ctx.fillText(`Карьер: ${this.currentResource}/${this.maxResource}`, this.position.x, barY - 2);
        ctx.textAlign = 'start';
    }
}

function removeSandQuarryIfDepleted(quarry) {
    if (!quarry || quarry.type !== 'sand_quarry' || quarry.currentResource > 0) return;
    if (typeof removeBuildingFromWorld === 'function') {
        removeBuildingFromWorld(quarry);
    }
}
