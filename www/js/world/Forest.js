// Лес
class Forest extends Building {
    constructor(position, options = {}) {
        super(position, options.type || 'forest');
        this.resourceType = options.resourceType || 'wood';
        const fallbackMax = this.resourceType === 'wood_oak'
            ? CONFIG.FOREST.OAK_WOOD_CAPACITY
            : CONFIG.FOREST.WOOD_CAPACITY;
        this.maxResource = Number.isFinite(options.maxResource) ? Math.max(0, options.maxResource) : fallbackMax;
        const startResource = Number.isFinite(options.currentResource) ? options.currentResource : this.maxResource;
        this.currentResource = Math.max(0, Math.min(this.maxResource, startResource));
        this.trees = [];
        this.generateTrees();
    }

    hasResources() {
        return this.currentResource > 0;
    }

    harvest(amount) {
        const requested = Math.max(0, Math.floor(amount || 0));
        if (requested <= 0 || this.currentResource <= 0) return 0;
        const gathered = Math.min(requested, this.currentResource);
        this.currentResource -= gathered;
        // Лес / дуб не исчезают с карты при нулевом запасе (остаётся здание с 0).
        return gathered;
    }

    /** Восстановление запаса (лесник); не превышает maxResource. */
    regrow(amount) {
        const n = Math.max(0, Math.floor(amount || 0));
        if (n <= 0) return 0;
        const room = this.maxResource - this.currentResource;
        const add = Math.min(n, room);
        if (add <= 0) return 0;
        this.currentResource += add;
        return add;
    }

    generateTrees() {
        const fs = getBuildingPixelSize(this.type);
        const treesCount = (fs.w <= NAV_CELL && fs.h <= NAV_CELL) ? 1 : 10;
        for (let i = 0; i < treesCount; i++) {
            this.trees.push(new Vector2(
                this.position.x + Math.random() * fs.w - fs.w / 2,
                this.position.y + Math.random() * fs.h - fs.h / 2
            ));
        }
    }

    draw(ctx) {
        const spriteDrawn = typeof drawBuildingSprite === 'function' && drawBuildingSprite(ctx, this);
        // Компактный fallback: лес всегда выглядит как 1 тайл.
        const fs = getBuildingPixelSize(this.type);
        if (!spriteDrawn) {
            ctx.fillStyle = this.type === 'oak_forest' ? 'rgba(120, 85, 40, 0.25)' : 'rgba(34, 139, 34, 0.22)';
            ctx.fillRect(this.position.x - fs.w/2, this.position.y - fs.h/2, fs.w, fs.h);
            ctx.fillStyle = this.type === 'oak_forest' ? '#8B5A2B' : '#228B22';
            this.trees.forEach(tree => {
                ctx.beginPath();
                const r = Math.max(2, Math.min(fs.w, fs.h) * 0.22);
                ctx.arc(tree.x, tree.y, r, 0, Math.PI * 2);
                ctx.fill();
            });
        }

        const resourceRatio = this.maxResource > 0 ? this.currentResource / this.maxResource : 0;
        const barWidth = Math.max(24, fs.w);
        const barHeight = 5;
        const barX = this.position.x - barWidth / 2;
        const barY = this.position.y - fs.h / 2 - 10;

        // Фон и заполнение шкалы запаса леса.
        ctx.fillStyle = 'rgba(0, 0, 0, 0.55)';
        ctx.fillRect(barX, barY, barWidth, barHeight);
        ctx.fillStyle = this.resourceType === 'wood_oak' ? '#C58A45' : '#64C864';
        ctx.fillRect(barX, barY, barWidth * Math.max(0, Math.min(1, resourceRatio)), barHeight);
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.65)';
        ctx.strokeRect(barX, barY, barWidth, barHeight);

        const resourceLabel = this.resourceType === 'wood_oak' ? 'Дуб' : 'Лес';
        const valueText = `${resourceLabel}: ${this.currentResource}/${this.maxResource}`;
        ctx.fillStyle = '#FFFFFF';
        ctx.font = '10px Arial';
        ctx.textAlign = 'center';
        ctx.fillText(valueText, this.position.x, barY - 2);
        ctx.textAlign = 'start';
    }
}
