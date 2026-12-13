class CarpenterShop extends Building {
    constructor(position) {
        super(position, 'carpenter_shop');
        this.carpenter = new CarpenterWorker(this);
        this.lastWoodRequestTime = 0;
        this.lastPlankRequestTime = 0;
        this.lastProductRequestTime = 0;
        this.productionQueue = [];
        this.updateProductionQueue();
    }

    getStorageCapacity(type) {
        const sp = typeof getStaffProvisionCapacity === 'function' ? getStaffProvisionCapacity(this, type) : 0;
        if (sp > 0) return sp;
        const capacities = {
            'wood': CONFIG.CARPENTER_SHOP.WOOD_CAPACITY,
            'planks': CONFIG.CARPENTER_SHOP.PLANK_CAPACITY,
            'tables': CONFIG.CARPENTER_SHOP.TABLE_CAPACITY,
            'chairs': CONFIG.CARPENTER_SHOP.CHAIR_CAPACITY,
            'stools': CONFIG.CARPENTER_SHOP.STOOL_CAPACITY
        };
        return capacities[type] || 0;
    }

    updateProductionQueue() {
        const d =
            typeof getBuildingLevelModifiers === 'function'
                ? getBuildingLevelModifiers(this).workDurationFactor
                : 1;
        const products = [
            { type: 'table', woodCost: 2, plankCost: 2, workTime: CONFIG.CARPENTER_SHOP.TABLE_WORK_TIME * d },
            { type: 'chair', woodCost: 1, plankCost: 2, workTime: CONFIG.CARPENTER_SHOP.CHAIR_WORK_TIME * d },
            { type: 'stool', woodCost: 1, plankCost: 1, workTime: CONFIG.CARPENTER_SHOP.STOOL_WORK_TIME * d }
        ];

        this.productionQueue = products.map(product => {
            const priority = this.calculateProductPriority(product);
            return { ...product, priority };
        }).sort((a, b) => b.priority - a.priority);
    }

    calculateProductPriority(product) {
        let priority = 0;

        // 1. БАЗОВЫЕ ТРЕБОВАНИЯ (самые важные)
        const hasMaterials = this.getResourceAmount('wood') >= product.woodCost &&
            this.getResourceAmount('planks') >= product.plankCost;
        const hasSpace = this.getResourceAmount(product.type + 's') < this.getStorageCapacity(product.type + 's');

        if (!hasMaterials || !hasSpace) {
            priority -= 1000;

            if (!hasMaterials) {
                const woodRatio = this.getResourceAmount('wood') / product.woodCost;
                const plankRatio = this.getResourceAmount('planks') / product.plankCost;
                const materialReadiness = Math.min(woodRatio, plankRatio);
                priority += materialReadiness * 200;
            }

            if (!hasSpace) {
                priority += 50;
            }

            return priority;
        }

        // 2. ФАКТОР ДЕФИЦИТА (главный фактор - учитывает общее количество продукции)
        priority += this.calculateDeficitFactor(product);

        // 3. ФАКТОР СПРОСА (задания на сбор)
        priority += this.calculateDemandFactor(product);

        // 4. ФАКТОР ЭФФЕКТИВНОСТИ
        priority += this.calculateEfficiencyFactor(product);

        // 5. ФАКТОР БАЛАНСА
        priority += this.calculateBalanceFactor(product);

        // 6. ШТРАФ ЗА НАРУШЕНИЕ МИНИМАЛЬНЫХ СООТНОШЕНИЙ (3 табурета→1 стул, 2 стула→1 стол)
        priority += this.getRatioViolationPenalty(product);

        return Math.max(priority, 1);
    }

    calculateDeficitFactor(product) {
        let deficit = 0;

        const totalProductInRegion = this.getTotalProductInRegion(product.type);
        const totalAllProducts = this.getTotalAllProductsInRegion();
        const currentRatio = totalAllProducts > 0 ? totalProductInRegion / totalAllProducts : 0;
        const targetRatio = this.getTargetProductRatio(product.type);

        if (currentRatio < targetRatio) {
            // Дефицит: бонус за недопроизводство
            const deficitAmount = targetRatio - currentRatio;
            deficit += deficitAmount * 1000;
            if (totalProductInRegion === 0) deficit += 800;
        } else if (currentRatio > targetRatio) {
            // Перепроизводство: штраф — останавливает бесконечный выпуск табуретов
            const excessAmount = currentRatio - targetRatio;
            deficit -= excessAmount * 1200;
        }

        return deficit;
    }

    // Новый метод: общее количество конкретного типа продукции в регионе
    getTotalProductInRegion(productType) {
        let total = 0;

        // Учитываем продукцию на всех складах
        warehouses.forEach(warehouse => {
            total += warehouse.getResourceAmount(productType + 's') || 0;
        });

        // Учитываем продукцию во всех столярных мастерских
        carpenterShops.forEach(shop => {
            total += shop.getResourceAmount(productType + 's') || 0;
        });

        return total;
    }

    // Новый метод: общее количество ВСЕЙ продукции в регионе
    getTotalAllProductsInRegion() {
        const productTypes = ['tables', 'chairs', 'stools'];
        let total = 0;

        productTypes.forEach(type => {
            // На складах
            warehouses.forEach(warehouse => {
                total += warehouse.getResourceAmount(type) || 0;
            });

            // В мастерских
            carpenterShops.forEach(shop => {
                total += shop.getResourceAmount(type) || 0;
            });
        });

        return total;
    }

    // Обновляем calculateDemandFactor чтобы он тоже учитывал общее количество
    calculateDemandFactor(product) {
        let demand = 0;

        // А) Спрос со стороны глобальной очереди
        const pendingCollectionTasks = Array.from(globalQueue.tasks.values()).filter(task =>
            task.type === 'collect_product' &&
            task.productType === product.type &&
            task.status === 'pending'
        ).length;

        demand += pendingCollectionTasks * 60; // Немного уменьшаем вес

        // Б) Учитываем общее количество продукции при расчете спроса
        const totalProduct = this.getTotalProductInRegion(product.type);

        // Если продукции мало, увеличиваем "виртуальный спрос"
        if (totalProduct === 0) {
            demand += 200; // Максимальный спрос если продукции нет вообще
        } else if (totalProduct < 3) {
            demand += 100; // Высокий спрос если продукции мало
        } else if (totalProduct < 6) {
            demand += 50;  // Средний спрос
        }

        return demand;
    }

    // Обновляем calculateBalanceFactor чтобы не дублировать логику с дефицитом
    calculateBalanceFactor(product) {
        let balance = 0;

        // А) Локальный баланс в этой мастерской
        const currentAmount = this.getResourceAmount(product.type + 's');
        const capacity = this.getStorageCapacity(product.type + 's');
        const fillRatio = currentAmount / capacity;

        // Поощряем производство если в этой мастерской мало этой продукции
        balance += (1 - fillRatio) * 50;

        return balance;
    }

    calculateEfficiencyFactor(product) {
        let efficiency = 0;

        // Фактор эффективности производства
        // Более сложные продукты получают бонус к приоритету
        if (product.type === 'table') {
            efficiency += 80; // Столы самые сложные
        } else if (product.type === 'chair') {
            efficiency += 50; // Стулья средней сложности
        } else if (product.type === 'stool') {
            efficiency += 30; // Табуреты самые простые
        }

        // Учитываем скорость производства (обратная зависимость)
        // Более быстрые продукты получают небольшой бонус
        const productionSpeed = 1 / (product.workTime / 1000); // производство в секунду
        efficiency += productionSpeed * 10;

        return efficiency;
    }

    // Целевые соотношения: на 3 табурета — 1 стул, на 2 стула — 1 стол (6:2:1)
    getTargetProductRatio(productType) {
        const targetRatios = {
            'table': 1 / 9,   // ~11% — на каждые 2 стула минимум 1 стол
            'chair': 2 / 9,   // ~22% — на каждые 3 табурета минимум 1 стул
            'stool': 6 / 9    // ~67% — базовая продукция
        };
        return targetRatios[productType] || 0.33;
    }

    // Бонус когда нарушены минимальные соотношения (на 3 табурета → 1 стул, на 2 стула → 1 стол)
    getRatioViolationPenalty(product) {
        const stools = this.getTotalProductInRegion('stool');
        const chairs = this.getTotalProductInRegion('chair');
        const tables = this.getTotalProductInRegion('table');
        let bonus = 0;
        if (product.type === 'chair' && stools > 0 && chairs < stools / 3) {
            bonus += 1500; // Срочно нужны стулья — табуретов слишком много
        }
        if (product.type === 'table' && chairs > 0 && tables < chairs / 2) {
            bonus += 1500; // Срочно нужны столы — стульев слишком много
        }
        return bonus;
    }

    getHighestPriorityProduct() {
        const stools = this.getTotalProductInRegion('stool');
        const chairs = this.getTotalProductInRegion('chair');
        const tables = this.getTotalProductInRegion('table');
        // Жёсткий запрет: не делать табуреты если chairs < stools/3; не делать стулья если tables < chairs/2
        const blockStools = stools > 0 && chairs < stools / 3;
        const blockChairs = chairs > 0 && tables < chairs / 2;

        const candidate = this.productionQueue.find(product => {
            if (product.type === 'stool' && blockStools) return false;
            if (product.type === 'chair' && blockChairs) return false;
            const hasMaterials = this.getResourceAmount('wood') >= product.woodCost &&
                this.getResourceAmount('planks') >= product.plankCost;
            const hasSpace = this.getResourceAmount(product.type + 's') <
                this.getStorageCapacity(product.type + 's');
            return hasMaterials && hasSpace;
        });
        if (candidate && candidate.priority < 0) return null;
        return candidate;
    }

    update(deltaTime) {
        const d =
            typeof getBuildingLevelModifiers === 'function'
                ? getBuildingLevelModifiers(this).workDurationFactor
                : 1;
        this.carpenter.update(deltaTime);
        this.updateProductionQueue();

        if (!this.isStorageFull('wood') &&
            gameTime - this.lastWoodRequestTime > CONFIG.CARPENTER_SHOP.REQUEST_WOOD_INTERVAL * d) {
            if (globalQueue.addTask(new Task(
                'deliver_wood_carpenter',
                null,
                this.id,
                this.position
            ))) {
                this.lastWoodRequestTime = gameTime;
                console.log('Столярная мастерская создала задачу на доставку дерева');
            }
        }

        if (!this.isStorageFull('planks') &&
            gameTime - this.lastPlankRequestTime > CONFIG.CARPENTER_SHOP.REQUEST_PLANK_INTERVAL * d) {
            if (globalQueue.addTask(new Task(
                'deliver_planks_carpenter',
                null,
                this.id,
                this.position
            ))) {
                this.lastPlankRequestTime = gameTime;
                console.log('Столярная мастерская создала задачу на доставку досок');
            }
        }

        const products = ['tables', 'chairs', 'stools'];
        products.forEach(productType => {
            if (this.getResourceAmount(productType) >= 1 &&
                gameTime - this.lastProductRequestTime > CONFIG.CARPENTER_SHOP.REQUEST_PRODUCT_INTERVAL * d) {
                if (globalQueue.addTask(new Task(
                    'collect_product',
                    this.id,
                    null,
                    this.position,
                    0,
                    productType.slice(0, -1)
                ))) {
                    this.lastProductRequestTime = gameTime;
                    console.log(`Столярная мастерская создала задачу на сбор ${productType}`);
                }
            }
        });
    }

    draw(ctx) {
        if (typeof drawBuildingSprite === 'function' && drawBuildingSprite(ctx, this)) return;
        ctx.fillStyle = '#5D4037';
        const cps = getBuildingPixelSize("carpenter_shop"); ctx.fillRect(this.position.x - cps.w/2, this.position.y - cps.h/2, cps.w, cps.h);
        ctx.fillStyle = '#4E342E';
        ctx.fillRect(this.position.x - cps.w/2 + 5, this.position.y - cps.h/2 + 5, cps.w - 10, cps.h - 10);
        ctx.fillStyle = 'white';
        ctx.font = '9px Arial';

        let yOffset = this.position.y - 35;
        const resources = [
            `Дер: ${this.getResourceAmount('wood')}/${this.getStorageCapacity('wood')}`,
            `Дос: ${this.getResourceAmount('planks')}/${this.getStorageCapacity('planks')}`,
            `Стол: ${this.getResourceAmount('tables')}/${this.getStorageCapacity('tables')}`,
            `Стул: ${this.getResourceAmount('chairs')}/${this.getStorageCapacity('chairs')}`,
            `Таб: ${this.getResourceAmount('stools')}/${this.getStorageCapacity('stools')}`
        ];

        resources.forEach(text => {
            ctx.fillText(text, this.position.x - 28, yOffset);
            yOffset += 10;
        });

        const topProduct = this.productionQueue[0];
        if (topProduct) {
            ctx.fillStyle = '#FFD700';
            ctx.font = '8px Arial';
            ctx.fillText(topProduct.type, this.position.x - 10, this.position.y + 40);
        }
    }
}
