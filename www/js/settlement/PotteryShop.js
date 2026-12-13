// Гончарная мастерская: черепица и глиняная посуда из глины (~50/50 по запасам)
class PotteryShop extends Building {
    constructor(position) {
        super(position, 'pottery_shop');
        this.potter = new PotteryWorker(this);
        this.lastClayRequestTime = 0;
        this.lastProductRequestTime = 0;
    }

    getStorageCapacity(type) {
        const sp = typeof getStaffProvisionCapacity === 'function' ? getStaffProvisionCapacity(this, type) : 0;
        if (sp > 0) return sp;
        const P = CONFIG.POTTERY_SHOP;
        const cap = {
            clay: P.CLAY_CAPACITY,
            roof_tiles: P.ROOF_TILE_CAPACITY,
            clay_wares: P.CLAY_WARE_CAPACITY,
        };
        return cap[type] || 0;
    }

    /** Следующий продукт: выравнивание roof_tiles / clay_wares при ~равных лимитах → ~50/50 */
    pickNextPotteryProduct() {
        const P = CONFIG.POTTERY_SHOP;
        const d =
            typeof getBuildingLevelModifiers === 'function'
                ? getBuildingLevelModifiers(this).workDurationFactor
                : 1;
        const workRoof = P.ROOF_TILE_WORK_TIME * d;
        const workWare = P.CLAY_WARE_WORK_TIME * d;

        const rt = this.getResourceAmount('roof_tiles');
        const cw = this.getResourceAmount('clay_wares');
        const capRt = this.getStorageCapacity('roof_tiles');
        const capCw = this.getStorageCapacity('clay_wares');

        if (this.getResourceAmount('clay') < 1) return null;

        const canRoof = rt < capRt;
        const canWare = cw < capCw;
        if (!canRoof && !canWare) return null;

        if (canRoof && !canWare) return { type: 'roof_tile', workTime: workRoof };
        if (!canRoof && canWare) return { type: 'clay_ware', workTime: workWare };

        if (rt < cw) return { type: 'roof_tile', workTime: workRoof };
        if (cw < rt) return { type: 'clay_ware', workTime: workWare };
        return Math.random() < 0.5
            ? { type: 'roof_tile', workTime: workRoof }
            : { type: 'clay_ware', workTime: workWare };
    }

    update(deltaTime) {
        const d =
            typeof getBuildingLevelModifiers === 'function'
                ? getBuildingLevelModifiers(this).workDurationFactor
                : 1;
        this.potter.update(deltaTime);

        const P = CONFIG.POTTERY_SHOP;
        if (
            !this.isStorageFull('clay') &&
            gameTime - this.lastClayRequestTime > P.REQUEST_CLAY_INTERVAL * d
        ) {
            if (globalQueue.addTask(new Task('deliver_clay_pottery', null, this.id, this.position))) {
                this.lastClayRequestTime = gameTime;
            }
        }

        const products = [
            { pt: 'roof_tile', key: 'roof_tiles' },
            { pt: 'clay_ware', key: 'clay_wares' },
        ];
        products.forEach(({ pt, key }) => {
            if (
                this.getResourceAmount(key) >= 1 &&
                gameTime - this.lastProductRequestTime > P.REQUEST_PRODUCT_INTERVAL * d
            ) {
                if (globalQueue.addTask(new Task('collect_product', this.id, null, this.position, 0, pt))) {
                    this.lastProductRequestTime = gameTime;
                }
            }
        });
    }

    draw(ctx) {
        if (typeof drawBuildingSprite === 'function' && drawBuildingSprite(ctx, this)) return;
        const ps = getBuildingPixelSize(this.type);
        ctx.fillStyle = '#6d4c41';
        ctx.fillRect(this.position.x - ps.w / 2, this.position.y - ps.h / 2, ps.w, ps.h);
        ctx.fillStyle = '#4e342e';
        ctx.fillRect(this.position.x - ps.w / 2 + 5, this.position.y - ps.h / 2 + 5, ps.w - 10, ps.h - 10);
        ctx.fillStyle = '#fff';
        ctx.font = '9px Arial';
        let y = this.position.y - ps.h / 2 + 14;
        ctx.fillText(`Глина: ${this.getResourceAmount('clay')}/${this.getStorageCapacity('clay')}`, this.position.x - 32, y);
        y += 11;
        ctx.fillText(`Череп.: ${this.getResourceAmount('roof_tiles')}/${this.getStorageCapacity('roof_tiles')}`, this.position.x - 32, y);
        y += 11;
        ctx.fillText(`Посуда: ${this.getResourceAmount('clay_wares')}/${this.getStorageCapacity('clay_wares')}`, this.position.x - 32, y);
    }
}
