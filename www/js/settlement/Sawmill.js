    // Лесопилка
    class Sawmill extends Building {
        constructor(position) {
            super(position, 'sawmill');
            this.carpenter = new Carpenter(this);
            this.lastWoodRequestTime = 0;
            this.lastPlankCollectTime = 0;
        }

        getStorageCapacity(type) {
            const sp = typeof getStaffProvisionCapacity === 'function' ? getStaffProvisionCapacity(this, type) : 0;
            if (sp > 0) return sp;
            if (type === 'wood') return CONFIG.SAWMILL.WOOD_CAPACITY;
            if (type === 'planks') return CONFIG.SAWMILL.PLANK_CAPACITY;
            return 0;
        }

        update(deltaTime) {
            const d =
                typeof getBuildingLevelModifiers === 'function'
                    ? getBuildingLevelModifiers(this).workDurationFactor
                    : 1;
            this.carpenter.update(deltaTime);

            if (!this.isStorageFull('wood') &&
                gameTime - this.lastWoodRequestTime > CONFIG.SAWMILL.REQUEST_WOOD_INTERVAL * d) {
                if (globalQueue.addTask(new Task(
                    'deliver_wood',
                    null,
                    this.id,
                    this.position
                ))) {
                    this.lastWoodRequestTime = gameTime;
                    console.log('Лесопилка создала задачу на доставку дерева');
                }
            }

            if (this.getResourceAmount('planks') >= 1 &&
                gameTime - this.lastPlankCollectTime > CONFIG.SAWMILL.REQUEST_PLANK_COLLECT_INTERVAL * d) {
                if (globalQueue.addTask(new Task(
                    'collect_planks',
                    this.id,
                    null,
                    this.position
                ))) {
                    this.lastPlankCollectTime = gameTime;
                    console.log('Лесопилка создала задачу на сбор досок');
                }
            }
        }

        draw(ctx) {
            if (typeof drawBuildingSprite === 'function' && drawBuildingSprite(ctx, this)) return;
            ctx.fillStyle = '#A0522D';
            const sms = getBuildingPixelSize("sawmill"); ctx.fillRect(this.position.x - sms.w/2, this.position.y - sms.h/2, sms.w, sms.h);
            ctx.fillStyle = '#8B4513';
            ctx.fillRect(this.position.x - sms.w/2 + 5, this.position.y - sms.h/2 + 5, sms.w - 10, sms.h - 10);
            ctx.fillStyle = 'white';
            ctx.font = '10px Arial';
            ctx.fillText(`Дер: ${this.getResourceAmount('wood')}/${CONFIG.SAWMILL.WOOD_CAPACITY}`, this.position.x - 20, this.position.y - 25);
            ctx.fillText(`Дос: ${this.getResourceAmount('planks')}/${CONFIG.SAWMILL.PLANK_CAPACITY}`, this.position.x - 20, this.position.y + 35);
        }
    }
