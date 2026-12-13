// Стройка (плейсхолдер). Это НЕ готовое здание: без рабочих и без логики.
class ConstructionSite extends Building {
    constructor(position, footprintType, buildCode) {
        super(position, footprintType);
        this.plannedBuildCode = buildCode;
        this.underConstruction = true;
        this.construction = null;
    }

    draw(ctx) {
        // Рисуем стройку поверх участка; для компактного следа (например колодец 2×2)
        // используем ghost planned-спрайта + компактный прогресс-виджет.
        const s = getBuildingPixelSize(this.type);
        const req = (this.construction && this.construction.required) || {};
        const del = (this.construction && this.construction.delivered) || {};
        const needWood = req.wood || 0;
        const gotWood = del.wood || 0;
        const needPlanks = req.planks || 0;
        const gotPlanks = del.planks || 0;
        const needStone = req.stone || 0;
        const gotStone = del.stone || 0;
        const needFurniture = req.furniture || 0;
        const gotFurniture = del.furniture || 0;
        const status = this.construction ? this.construction.status : 'pending_materials';

        const plannedType =
            typeof this.plannedBuildCode === 'string' && this.plannedBuildCode
                ? this.plannedBuildCode
                : this.type;
        const ghostBuilding = {
            type: plannedType,
            position: this.position
        };
        const hasGhostSprite = typeof drawBuildingSprite === 'function';

        ctx.save();
        if (hasGhostSprite) {
            ctx.globalAlpha = 0.45;
            drawBuildingSprite(ctx, ghostBuilding);
            ctx.globalAlpha = 1;
        }

        ctx.fillStyle = 'rgba(255, 193, 7, 0.25)';
        ctx.fillRect(this.position.x - s.w / 2, this.position.y - s.h / 2, s.w, s.h);
        ctx.strokeStyle = 'rgba(255, 193, 7, 0.8)';
        ctx.lineWidth = 2;
        ctx.strokeRect(this.position.x - s.w / 2, this.position.y - s.h / 2, s.w, s.h);

        // Текст и прогресс рисуем в screen-space, чтобы не ломалось в изометрии и на 1x1.
        const p =
            typeof worldToScreenWithCamera === 'function'
                ? worldToScreenWithCamera(this.position.x, this.position.y)
                : this.position;
        ctx.restore();
        ctx.save();
        if (typeof isometricView !== 'undefined' && isometricView) ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.fillStyle = '#FFC107';
        ctx.font = '10px Arial';
        ctx.textAlign = 'center';
        ctx.fillText('Стройка', p.x, p.y - 18);

        const lines = [`др: ${gotWood}/${needWood}`];
        if (needPlanks > 0) lines.push(`дос: ${gotPlanks}/${needPlanks}`);
        if (needStone > 0) lines.push(`кам: ${gotStone}/${needStone}`);
        if (needFurniture > 0) lines.push(`меб: ${gotFurniture}/${needFurniture}`);
        lines.push(String(status));

        for (let i = 0; i < lines.length; i++) {
            ctx.fillText(lines[i], p.x, p.y - 6 + i * 12);
        }

        const totalNeed = Math.max(1, needWood + needPlanks + needStone + needFurniture);
        const totalGot = Math.max(0, gotWood + gotPlanks + gotStone + gotFurniture);
        const ratio = Math.max(0, Math.min(1, totalGot / totalNeed));
        const barW = Math.max(30, Math.min(72, s.w + 10));
        const barH = 5;
        const bx = p.x - barW / 2;
        const by = p.y + 12 + lines.length * 12;
        ctx.fillStyle = 'rgba(0,0,0,0.55)';
        ctx.fillRect(bx, by, barW, barH);
        ctx.fillStyle = '#FFC107';
        ctx.fillRect(bx, by, barW * ratio, barH);
        ctx.strokeStyle = 'rgba(255,255,255,0.65)';
        ctx.strokeRect(bx, by, barW, barH);
        ctx.restore();
    }
}

