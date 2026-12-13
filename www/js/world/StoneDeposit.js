// Месторождение камня (1 тайл). При нулевом запасе удаляется с карты.
class StoneDeposit extends Building {
    constructor(position, options = {}) {
        super(position, 'stone_deposit');
        this.resourceType = 'stone';
        const cap = Number.isFinite(options.maxResource) ? options.maxResource : CONFIG.STONE_DEPOSIT.CAPACITY;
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
            removeStoneDepositIfDepleted(this);
        }
        return gathered;
    }

    update() {
        if (this.currentResource <= 0) {
            removeStoneDepositIfDepleted(this);
        }
    }

    draw(ctx) {
        const spriteDrawn = typeof drawBuildingSprite === 'function' && drawBuildingSprite(ctx, this);
        const fs = getBuildingPixelSize(this.type);
        if (!spriteDrawn) {
            ctx.fillStyle = 'rgba(120, 120, 125, 0.4)';
            ctx.fillRect(this.position.x - fs.w / 2, this.position.y - fs.h / 2, fs.w, fs.h);
            ctx.fillStyle = '#757575';
            ctx.beginPath();
            ctx.arc(this.position.x, this.position.y, Math.max(3, fs.w * 0.28), 0, Math.PI * 2);
            ctx.fill();
        }

        const resourceRatio = this.maxResource > 0 ? this.currentResource / this.maxResource : 0;
        const barWidth = Math.max(24, fs.w);
        const barHeight = 5;
        const barX = this.position.x - barWidth / 2;
        const barY = this.position.y - fs.h / 2 - 10;

        ctx.fillStyle = 'rgba(0, 0, 0, 0.55)';
        ctx.fillRect(barX, barY, barWidth, barHeight);
        ctx.fillStyle = '#9e9e9e';
        ctx.fillRect(barX, barY, barWidth * Math.max(0, Math.min(1, resourceRatio)), barHeight);
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.65)';
        ctx.strokeRect(barX, barY, barWidth, barHeight);

        ctx.fillStyle = '#FFFFFF';
        ctx.font = '10px Arial';
        ctx.textAlign = 'center';
        ctx.fillText(`Камень: ${this.currentResource}/${this.maxResource}`, this.position.x, barY - 2);
        ctx.textAlign = 'start';
    }
}

function removeStoneDepositIfDepleted(dep) {
    if (!dep || dep.type !== 'stone_deposit' || dep.currentResource > 0) return;
    if (typeof removeBuildingFromWorld === 'function') {
        removeBuildingFromWorld(dep);
    }
}
