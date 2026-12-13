// Колодец 2×2: источник воды, сам ставит задачи на вывоз на склады.
class Well extends Building {
    constructor(position, options = {}) {
        super(position, options.type || 'well');
        this.resourceType = options.resourceType || 'water';
        const fallbackMax = CONFIG.WELL.WATER_CAPACITY;
        this.maxResource = Number.isFinite(options.maxResource) ? Math.max(0, options.maxResource) : fallbackMax;
        const startResource = Number.isFinite(options.currentResource) ? options.currentResource : this.maxResource;
        this.currentResource = Math.max(0, Math.min(this.maxResource, startResource));
        this.lastTaskTime = 0;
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

    update(deltaTime) {
        if (
            this.currentResource >= 1 &&
            gameTime - this.lastTaskTime > 15000 &&
            typeof globalQueue !== 'undefined' &&
            globalQueue
        ) {
            if (
                globalQueue.addTask(
                    new Task('collect_water', this.id, null, this.position, 0, this.resourceType)
                )
            ) {
                this.lastTaskTime = gameTime;
            }
        }
    }

    draw(ctx) {
        const spriteDrawn = typeof drawBuildingSprite === 'function' && drawBuildingSprite(ctx, this);
        const fs = getBuildingPixelSize(this.type);
        if (!spriteDrawn) {
            ctx.fillStyle = 'rgba(30, 100, 160, 0.35)';
            ctx.fillRect(this.position.x - fs.w / 2, this.position.y - fs.h / 2, fs.w, fs.h);
            ctx.fillStyle = '#42a5f5';
            ctx.beginPath();
            ctx.arc(this.position.x, this.position.y, Math.max(4, Math.min(fs.w, fs.h) * 0.28), 0, Math.PI * 2);
            ctx.fill();
            ctx.strokeStyle = '#1565c0';
            ctx.lineWidth = 2;
            ctx.strokeRect(this.position.x - fs.w / 2, this.position.y - fs.h / 2, fs.w, fs.h);
        }

        const ratio = this.maxResource > 0 ? this.currentResource / this.maxResource : 0;
        const barW = Math.max(20, fs.w);
        const barH = 4;
        const bx = this.position.x - barW / 2;
        const by = this.position.y - fs.h / 2 - 8;
        ctx.fillStyle = 'rgba(0,0,0,0.55)';
        ctx.fillRect(bx, by, barW, barH);
        ctx.fillStyle = '#29b6f6';
        ctx.fillRect(bx, by, barW * Math.max(0, Math.min(1, ratio)), barH);
        ctx.strokeStyle = 'rgba(255,255,255,0.6)';
        ctx.strokeRect(bx, by, barW, barH);
        ctx.fillStyle = '#fff';
        ctx.font = '9px Arial';
        ctx.textAlign = 'center';
        ctx.fillText(`Вода: ${this.currentResource}/${this.maxResource}`, this.position.x, by - 2);
        ctx.textAlign = 'start';
    }
}
