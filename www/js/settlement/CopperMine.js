// Медная шахта 3×3: склад до 10 ед. меди, слоты шахтёров = уровень здания.
class CopperMine extends Building {
    constructor(position, options = {}) {
        super(position, 'copper_mine');
        this.lastTaskTime = 0;
        /** @type {(string|null)[]} id ResidentWorker, занявших слот */
        this.workerSlots = [];
        const cap = CONFIG.COPPER_DEPOSIT.CAPACITY;
        let rem = Number.isFinite(options.copperDepositRemaining) ? options.copperDepositRemaining : cap;
        let max = Number.isFinite(options.copperDepositMax) ? options.copperDepositMax : cap;
        max = Math.max(0, max);
        rem = Math.max(0, Math.min(max, rem));
        this.copperDepositRemaining = rem;
        this.copperDepositMax = max;
    }

    addResource(type, amount) {
        if (type === 'copper' && amount > 0) {
            const fromDeposit = Math.max(0, Math.floor(this.copperDepositRemaining));
            if (fromDeposit <= 0) return 0;
            const capped = Math.min(Math.floor(amount), fromDeposit);
            const added = super.addResource(type, capped);
            if (added > 0) {
                this.copperDepositRemaining = Math.max(0, this.copperDepositRemaining - added);
            }
            return added;
        }
        return super.addResource(type, amount);
    }

    getMaxWorkers() {
        return Math.max(1, parseInt(this.level, 10) || 1);
    }

    _ensureSlotArray() {
        const cap = this.getMaxWorkers();
        while (this.workerSlots.length < cap) this.workerSlots.push(null);
        while (this.workerSlots.length > cap) {
            this.workerSlots.pop();
        }
    }

    hasFreeWorkerSlot() {
        if (this.underConstruction) return false;
        this._ensureSlotArray();
        return this.workerSlots.some((id) => !id);
    }

    claimWorkerSlot(workerId) {
        if (!workerId || this.underConstruction) return false;
        this._ensureSlotArray();
        for (let i = 0; i < this.workerSlots.length; i++) {
            if (!this.workerSlots[i]) {
                this.workerSlots[i] = workerId;
                return true;
            }
        }
        return false;
    }

    releaseWorkerSlot(workerId) {
        if (!workerId) return;
        const i = this.workerSlots.indexOf(workerId);
        if (i >= 0) this.workerSlots[i] = null;
    }

    isWorkerAssigned(workerId) {
        return workerId && this.workerSlots.includes(workerId);
    }

    getStorageCapacity(type) {
        const sp = typeof getStaffProvisionCapacity === 'function' ? getStaffProvisionCapacity(this, type) : 0;
        if (sp > 0) return sp;
        return type === 'copper' ? CONFIG.COPPER_MINE.STORAGE_CAPACITY : 0;
    }

    update(deltaTime) {
        this._ensureSlotArray();
        if (this.underConstruction || !globalQueue) return;
        if (this.getResourceAmount('copper') >= 1 && gameTime - this.lastTaskTime > 15000) {
            if (globalQueue.addTask(new Task('collect_copper', this.id, null, this.position, 0, 'copper'))) {
                this.lastTaskTime = gameTime;
            }
        }
    }

    draw(ctx) {
        const spriteDrawn = typeof drawBuildingSprite === 'function' && drawBuildingSprite(ctx, this);
        const fs = getBuildingPixelSize(this.type);
        if (!spriteDrawn) {
            ctx.fillStyle = 'rgba(120, 80, 50, 0.45)';
            ctx.fillRect(this.position.x - fs.w / 2, this.position.y - fs.h / 2, fs.w, fs.h);
            ctx.strokeStyle = '#8d5520';
            ctx.lineWidth = 2;
            ctx.strokeRect(this.position.x - fs.w / 2, this.position.y - fs.h / 2, fs.w, fs.h);
        }
        const cur = this.getResourceAmount('copper');
        const cap = this.getStorageCapacity('copper');
        const barW = Math.max(50, fs.w * 0.85);
        const barH = 5;
        const bx = this.position.x - barW / 2;
        const by = this.position.y - fs.h / 2 - 12;
        ctx.fillStyle = 'rgba(0,0,0,0.55)';
        ctx.fillRect(bx, by, barW, barH);
        ctx.fillStyle = '#cd7f32';
        ctx.fillRect(bx, by, barW * (cap > 0 ? Math.min(1, cur / cap) : 0), barH);
        ctx.strokeStyle = 'rgba(255,255,255,0.6)';
        ctx.strokeRect(bx, by, barW, barH);
        ctx.fillStyle = '#fff';
        ctx.font = '10px Arial';
        ctx.textAlign = 'center';
        ctx.fillText(
            `Медь: ${cur}/${cap} | залежи: ${Math.floor(this.copperDepositRemaining)}/${Math.floor(this.copperDepositMax)} | шахтёров: ${this.workerSlots.filter(Boolean).length}/${this.getMaxWorkers()}`,
            this.position.x,
            by - 2
        );
        ctx.textAlign = 'start';
    }
}
