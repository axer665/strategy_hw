// Жилой дом 4×4: две жилые ячейки; шахтёр / солдат появляются с задержкой после выбора профессии.
class ResidentialHouse extends Building {
    constructor(position, options = {}) {
        super(position, 'residential_house');
        this.slots = [
            { profession: null, pendingUntil: null, worker: null },
            { profession: null, pendingUntil: null, worker: null },
        ];
    }

    getStorageCapacity(type) {
        const sp = typeof getStaffProvisionCapacity === 'function' ? getStaffProvisionCapacity(this, type) : 0;
        if (sp > 0) return sp;
        return 0;
    }

    beginSlotProfession(slotIndex, profession) {
        const s = this.slots[slotIndex];
        if (!s || s.worker != null || s.pendingUntil != null) return false;
        if (profession !== 'miner' && profession !== 'soldier') return false;
        const delay =
            profession === 'miner'
                ? CONFIG.RESIDENTIAL.SPAWN_MINER_MS
                : CONFIG.RESIDENTIAL.SPAWN_SOLDIER_MS;
        s.profession = profession;
        s.pendingUntil = gameTime + delay;
        return true;
    }

    assignMinerSpecialization(slotIndex, spec) {
        const s = this.slots[slotIndex];
        if (!s || !s.worker || s.worker.profession !== 'miner') return false;
        return s.worker.setSpecialization(spec);
    }

    update(deltaTime) {
        for (let i = 0; i < this.slots.length; i++) {
            const s = this.slots[i];
            if (!s) continue;
            if (s.pendingUntil != null && !s.worker && s.profession && gameTime >= s.pendingUntil) {
                s.worker = new ResidentWorker(this, i, s.profession);
                s.pendingUntil = null;
            }
            if (s.worker && typeof s.worker.update === 'function') {
                s.worker.update(deltaTime);
            }
        }
    }

    draw(ctx) {
        const spriteDrawn = typeof drawBuildingSprite === 'function' && drawBuildingSprite(ctx, this);
        const fs = getBuildingPixelSize(this.type);
        if (!spriteDrawn) {
            ctx.fillStyle = 'rgba(100, 120, 140, 0.5)';
            ctx.fillRect(this.position.x - fs.w / 2, this.position.y - fs.h / 2, fs.w, fs.h);
            ctx.strokeStyle = '#455a64';
            ctx.lineWidth = 2;
            ctx.strokeRect(this.position.x - fs.w / 2, this.position.y - fs.h / 2, fs.w, fs.h);
        }
        for (const s of this.slots) {
            if (s && s.worker && typeof s.worker.draw === 'function') {
                s.worker.draw(ctx, this);
            }
        }
    }
}
