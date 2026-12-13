// Глобальная очередь задач
function storageKeyFromCollectTaskProductType(productType) {
    if (productType === 'furniture' || productType === 'wooden_tableware') {
        return productType;
    }
    return productType + 's';
}

class GlobalTaskQueue {
    constructor() {
        this.tasks = new Map();
        this.taskKeys = new Set();
        this.assignedTasks = new Map();
        this.lastPriorityUpdate = 0;
        this.lastSyncTime = 0;
    }

    /** Максимум свободных слотов под ресурс на складах (куда грузчик может сдать сбор). */
    getMaxWarehouseFreeForCollect(resourceType) {
        if (typeof warehouses === 'undefined' || !Array.isArray(warehouses) || warehouses.length === 0) return 0;
        let maxFree = 0;
        for (const w of warehouses) {
            const cap = w.getStorageCapacity(resourceType);
            if (cap <= 0) continue;
            const free = typeof w.getFreeCapacity === 'function' ? w.getFreeCapacity(resourceType) : 0;
            if (free > maxFree) maxFree = free;
        }
        return maxFree;
    }

    addTask(task) {
        const taskKey = task.getKey();

        if (this.taskKeys.has(taskKey)) {
            //console.log('Задача уже существует:', task.getDescription());
            return false;
        }

        task.priority = this.calculateDynamicTaskPriority(task);
        this.tasks.set(task.id, task);
        this.taskKeys.add(taskKey);
        //console.log('Добавлена задача:', task.getDescription(), 'приоритет:', Math.round(task.priority));
        return true;
    }

    syncAssignedTasks() {
        const now = gameTime;
        if (now - this.lastSyncTime < 5000) return;

        //console.log('🔄 Синхронизация назначенных задач...');
        this.lastSyncTime = now;

        let resyncedCount = 0;
        let orphanedCount = 0;

        this.assignedTasks.forEach((warehouseId, taskId) => {
            const task = this.tasks.get(taskId);
            if (!task) {
                this.assignedTasks.delete(taskId);
                return;
            }

            // Доставка стройматериалов идёт с дома строителя, id не из списка складов.
            if (task.type === 'deliver_build_material') {
                return;
            }

            const warehouse = warehouses.find(w => w.id === warehouseId);

            if (!warehouse) {
                //console.log(`⚠️ Склад ${warehouseId} не найден, возвращаем задачу: ${task.getDescription()}`);
                task.status = 'pending';
                task.assignedWarehouse = null;
                this.assignedTasks.delete(taskId);
                orphanedCount++;
                return;
            }

            // Проверяем, есть ли задача в очереди склада
            const taskInWarehouseQueue = warehouse.taskQueue.some(t => t.id === taskId);

            if (!taskInWarehouseQueue && task.status === 'assigned') {
                //console.log(`🔄 Задача ${task.getDescription()} назначена складу ${warehouseId}, но отсутствует в его очереди. Перераспределяем...`);
                task.status = 'pending';
                task.assignedWarehouse = null;
                this.assignedTasks.delete(taskId);
                const bestWarehouse = this.findBestWarehouseForTask(task);
                if (bestWarehouse) {
                    this.assignTaskToWarehouse(task, bestWarehouse);
                    resyncedCount++;
                }
            }
        });

        if (resyncedCount > 0 || orphanedCount > 0) {
            //console.log(`✅ Синхронизация завершена: ${resyncedCount} задач перераспределено, ${orphanedCount} задач восстановлено`);
        }
    }

    updateTaskPriorities() {
        //console.log('🔄 Обновление приоритетов задач...');
        let updatedCount = 0;

        this.tasks.forEach(task => {
            const upd = task.status === 'pending' || task.status === 'assigned' ||
                (task.type === 'deliver_build_material' && task.status === 'in_progress');
            if (upd) {
                const oldPriority = task.priority;
                const newPriority = this.calculateDynamicTaskPriority(task);

                if (Math.abs(oldPriority - newPriority) > 5) {
                    task.priority = newPriority;
                    updatedCount++;
                    //console.log(`📊 Задача ${task.getDescription()}: ${oldPriority.toFixed(1)} → ${newPriority.toFixed(1)}`);
                }
            }
        });

        if (updatedCount > 0) {
            //console.log(`🔄 Обновлено приоритетов: ${updatedCount}`);
        }
    }

    calculateDynamicTaskPriority(task) {
        let priority = 0;

        // БАЗОВЫЕ ФАКТОРЫ
        let minDistance = Infinity;
        warehouses.forEach(warehouse => {
            const distance = warehouse.position.distanceTo(task.position);
            if (distance < minDistance) minDistance = distance;
        });
        priority += 800 / (minDistance + 1);

        const waitTime = gameTime - task.createdAt;
        priority += Math.min(waitTime / 1000, 100);

        // КРИТИЧЕСКИ ВАЖНО: задачи СНАБЖЕНИЯ получают максимальный приоритет
        if (task.type === 'deliver_wood_carpenter' ||
            task.type === 'deliver_planks_carpenter' ||
            task.type === 'deliver_clay_pottery' ||
            task.type === 'deliver_food_tavern' ||
            task.type === 'deliver_universal_material' ||
            task.type === 'deliver_wood' ||
            task.type === 'deliver_wheat' ||
            task.type === 'deliver_flour_bakery' ||
            task.type === 'deliver_water_bakery' ||
            task.type === 'deliver_wood_charcoal_hut' ||
            task.type === 'deliver_copper_smeltery' ||
            task.type === 'deliver_coal_smeltery' ||
            task.type === 'deliver_tin_smeltery' ||
            task.type === 'deliver_coal_tin_smeltery' ||
            task.type === 'deliver_tin_ingot_bronze_smeltery' ||
            task.type === 'deliver_copper_ingot_bronze_smeltery' ||
            task.type === 'deliver_coal_bronze_smeltery' ||
            task.type === 'deliver_bronze_ingot_bronze_forge' ||
            task.type === 'deliver_coal_bronze_forge' ||
            task.type === 'deliver_tin_ingot_boilermaker_hut' ||
            task.type === 'deliver_copper_ingot_boilermaker_hut' ||
            task.type === 'deliver_coal_boilermaker_hut' ||
            task.type === 'deliver_wheat_pig_farm' ||
            task.type === 'deliver_water_pig_farm' ||
            task.type === 'deliver_pig_butcher_shop' ||
            task.type === 'deliver_meat_sausage_factory' ||
            task.type === 'deliver_hides_tannery' ||
            task.type === 'deliver_flax_spinning_workshop' ||
            task.type === 'deliver_wood_paper_factory' ||
            task.type === 'deliver_paper_book_workshop' ||
            task.type === 'deliver_work_tools_book_workshop' ||
            task.type === 'deliver_leather_armor_workshop' ||
            task.type === 'deliver_linen_thread_armor_workshop' ||
            task.type === 'deliver_work_tools_armor_workshop' ||
            task.type === 'deliver_wood_bronze_weapons_workshop' ||
            task.type === 'deliver_leather_bronze_weapons_workshop' ||
            task.type === 'deliver_linen_thread_bronze_weapons_workshop' ||
            task.type === 'deliver_bronze_weapon_blank_bronze_weapons_workshop' ||
            task.type === 'deliver_wood_tavern' ||
            task.type === 'deliver_build_material') {
            priority += this.calculateSupplyPriority(task);
        }
        // Задачи сбора продукции имеют НИЗКИЙ приоритет
        else if (task.type === 'collect_product') {
            priority += this.calculateCollectProductPriority(task);
        }
        else if (task.type === 'collect_planks') {
            priority += this.calculateCollectPlanksPriority(task);
        }
        else if (task.type === 'collect_flour') {
            priority += this.calculateCollectFlourPriority(task);
        }
        else if (task.type === 'collect_bread') {
            priority += this.calculateCollectBreadPriority(task);
        }
        else if (task.type === 'collect_sausage') {
            priority += this.calculateCollectSausagePriority(task);
        }
        else if (task.type === 'collect_leather') {
            priority += this.calculateCollectLeatherPriority(task);
        }
        else if (task.type === 'collect_flax') {
            priority += this.calculateCollectFlaxPriority(task);
        }
        else if (task.type === 'collect_linen_thread') {
            priority += this.calculateCollectLinenThreadPriority(task);
        }
        else if (task.type === 'collect_paper') {
            priority += this.calculateCollectPaperPriority(task);
        }
        else if (task.type === 'collect_coal') {
            priority += this.calculateCollectCoalPriority(task);
        }
        else if (task.type === 'collect_copper_ingot') {
            priority += this.calculateCollectCopperIngotPriority(task);
        }
        else if (task.type === 'collect_tin_ingot') {
            priority += this.calculateCollectTinIngotPriority(task);
        }
        else if (task.type === 'collect_bronze_ingot') {
            priority += this.calculateCollectBronzeIngotPriority(task);
        }
        else if (task.type === 'collect_bronze_weapon_blank') {
            priority += this.calculateCollectBronzeWeaponBlankPriority(task);
        }
        else if (task.type === 'collect_work_tools') {
            priority += this.calculateCollectWorkToolsPriority(task);
        }
        else if (task.type === 'collect_pig') {
            priority += this.calculateCollectPigPriority(task);
        }
        else if (task.type === 'collect_wood' || task.type === 'collect_wood_oak') {
            priority += this.calculateCollectWoodPriority(task);
        }
        else if (task.type === 'collect_fish') {
            priority += this.calculateCollectFishPriority(task);
        }
        else if (task.type === 'collect_meat') {
            priority += this.calculateCollectMeatFromHunterPriority(task);
        }
        else if (task.type === 'collect_hides') {
            priority += this.calculateCollectHidesFromHunterPriority(task);
        }
        else if (task.type === 'collect_sand') {
            priority += this.calculateCollectSandPriority(task);
        }
        else if (task.type === 'collect_clay') {
            priority += this.calculateCollectClayPriority(task);
        }
        else if (task.type === 'collect_copper') {
            priority += this.calculateCollectCopperPriority(task);
        }
        else if (task.type === 'collect_tin') {
            priority += this.calculateCollectTinPriority(task);
        }
        else if (task.type === 'collect_stone') {
            priority += this.calculateCollectStonePriority(task);
        }
        else if (task.type === 'collect_wheat') {
            priority += this.calculateCollectWheatPriority(task);
        }
        else if (task.type === 'collect_water') {
            priority += this.calculateCollectWaterPriority(task);
        }
        else if (task.type === 'collect_staff_provision') {
            priority += this.calculateCollectStaffProvisionPriority(task);
        }

        return Math.max(0, priority);
    }

    /**
     * Сколько единиц материала material нужно мастерской по текущей очереди заказов (без учёта склада мастерской).
     * @param {*} workshop
     * @param {string} material
     */
    universalWorkshopQueuedMaterialDemand(workshop, material) {
        if (!workshop || workshop.type !== 'universal_workshop' || !material) return 0;
        const queue = workshop.craftQueue;
        if (!Array.isArray(queue)) return 0;
        let total = 0;
        for (const q of queue) {
            if (!q || !q.itemCode) continue;
            const amount = Math.max(0, Math.floor(Number(q.amount) || 0));
            if (amount <= 0) continue;
            const recipe = typeof workshop.getRecipe === 'function' ? workshop.getRecipe(q.itemCode) : null;
            const mats = recipe && recipe.materials;
            if (!mats || typeof mats !== 'object') continue;
            const per = Math.max(0, Math.floor(Number(mats[material]) || 0));
            if (per > 0) total += per * amount;
        }
        return total;
    }

    /** Сумма ресурса на всех складах (для приоритета доставки в харчевню). */
    _sumResourceInAllWarehouses(resourceKey) {
        if (typeof warehouses === 'undefined' || !Array.isArray(warehouses) || !resourceKey) return 0;
        let s = 0;
        for (const w of warehouses) {
            if (w && typeof w.getResourceAmount === 'function') {
                s += w.getResourceAmount(resourceKey) || 0;
            }
        }
        return s;
    }

    _sumFishAtFisherHuts() {
        if (typeof buildings === 'undefined' || !Array.isArray(buildings)) return 0;
        let s = 0;
        for (const b of buildings) {
            if (b && b.type === 'fisher_hut' && typeof b.getResourceAmount === 'function') {
                s += b.getResourceAmount('fish') || 0;
            }
        }
        return s;
    }

    _sumMeatAtHunterHuts() {
        if (typeof buildings === 'undefined' || !Array.isArray(buildings)) return 0;
        let s = 0;
        for (const b of buildings) {
            if (b && b.type === 'hunter_hut' && typeof b.getResourceAmount === 'function') {
                s += b.getResourceAmount('meat') || 0;
            }
        }
        return s;
    }

// НОВЫЙ МЕТОД: приоритет задач СНАБЖЕНИЯ (максимальный)
    calculateSupplyPriority(task) {
        let priority = 0;

        // БАЗОВЫЙ БОНУС за тип задачи снабжения
        priority += 1500; // Очень высокий базовый приоритет

        if (task.type === 'deliver_wood_carpenter' || task.type === 'deliver_planks_carpenter') {
            const targetBuilding = buildings.find(b => b.id === task.targetId);

            if (targetBuilding && (targetBuilding.type === 'carpenter_shop' || targetBuilding.type === 'carpenter_shop_v2')) {
                // КРИТИЧЕСКАЯ СИТУАЦИЯ: столяр простаивает из-за нехватки ресурсов
                if (targetBuilding.carpenter.state === 'idle') {
                    const woodAmount = targetBuilding.getResourceAmount('wood');
                    const plankAmount = targetBuilding.getResourceAmount('planks');

                    // СРОЧНО: нет ресурсов для производства
                    if (woodAmount === 0 || plankAmount === 0) {
                        priority += 2000;
                        //console.log(`🚨 КРИТИЧЕСКИ СРОЧНО: Столярная ${targetBuilding.id.substr(0,6)} простаивает!`);
                    }
                    // Срочно: мало ресурсов
                    else if (woodAmount < 2 || plankAmount < 2) {
                        priority += 1000;
                    }
                }

                // Бонус за низкий уровень запасов
                const resourceType = task.type === 'deliver_wood_carpenter' ? 'wood' : 'planks';
                const currentAmount = targetBuilding.getResourceAmount(resourceType);
                const capacity = targetBuilding.getStorageCapacity(resourceType);
                const fillRatio = currentAmount / capacity;

                // Чем меньше ресурсов, тем выше приоритет
                priority += (1 - fillRatio) * 800;

                // Особенно высокий приоритет если ресурсов почти нет
                if (currentAmount === 0) {
                    priority += 500;
                }
            }
        }
        else if (task.type === 'deliver_food_tavern') {
            const targetBuilding = buildings.find(b => b.id === task.targetId);
            const pt = task.productType;
            if (targetBuilding && targetBuilding.type === 'tavern' && (pt === 'fish' || pt === 'meat' || pt === 'water')) {
                const currentAmount = targetBuilding.getResourceAmount(pt);
                const capacity = targetBuilding.getStorageCapacity(pt);
                const fillRatio = capacity > 0 ? currentAmount / capacity : 0;
                priority += (1 - fillRatio) * 800;
                if (currentAmount === 0) {
                    priority += 500;
                }
                // Есть сырая рыба/мясо в трактире и место под дрова — сначала довозим дерево. Воду из условия убрали:
                // иначе при 0 рыбы/0 мяса, но с водой доставка рыбы/мяса бессмысленно тонула (−2000), пока везли дрова.
                const hasRawFoodInTavernForWoodBias =
                    (targetBuilding.getResourceAmount('fish') || 0) > 0 ||
                    (targetBuilding.getResourceAmount('meat') || 0) > 0;
                const woodHasRoom = !targetBuilding.isStorageFull('wood');
                if (hasRawFoodInTavernForWoodBias && woodHasRoom && pt !== 'water') {
                    priority -= 2000;
                }
                // Склад забит сырьём, у домов — много, в трактире 0: поднимаем срочность доставки.
                if (pt === 'fish' && currentAmount === 0) {
                    const onWarehouses = this._sumResourceInAllWarehouses('fish');
                    const onHuts = this._sumFishAtFisherHuts();
                    if (onWarehouses >= 1) priority += 380;
                    if (onWarehouses >= 5) priority += 500;
                    if (onHuts >= 4) priority += 280;
                    if (onHuts >= 10) priority += 400;
                }
                if (pt === 'meat' && currentAmount === 0) {
                    const onWarehouses = this._sumResourceInAllWarehouses('meat');
                    const onHuts = this._sumMeatAtHunterHuts();
                    if (onWarehouses >= 1) priority += 380;
                    if (onWarehouses >= 5) priority += 500;
                    if (onHuts >= 3) priority += 280;
                    if (onHuts >= 8) priority += 400;
                }
                if (pt === 'water') {
                    priority += (1 - fillRatio) * 1400;
                    if (currentAmount === 0) {
                        priority += 2200;
                    }
                }
            }
        }
        else if (task.type === 'deliver_universal_material') {
            const targetBuilding = buildings.find(b => b.id === task.targetId);
            const pt = task.productType;
            if (targetBuilding && targetBuilding.type === 'universal_workshop' && pt) {
                const currentAmount = targetBuilding.getResourceAmount(pt);
                const capacity = targetBuilding.getStorageCapacity(pt);
                const fillRatio = capacity > 0 ? currentAmount / capacity : 1;
                priority += (1 - fillRatio) * 900;
                if (currentAmount === 0) {
                    priority += 400;
                }
                const queuedNeed = this.universalWorkshopQueuedMaterialDemand(targetBuilding, pt);
                if (queuedNeed > 0) {
                    // Очередь крафта ждёт этот ресурс — чуть выше прочих задач снабжения в глобальном списке.
                    priority += 380;
                    const have = Math.max(0, Math.floor(Number(currentAmount) || 0));
                    const deficit = Math.max(0, queuedNeed - have);
                    priority += Math.min(420, deficit * 16);
                }
            }
        }
        else if (task.type === 'deliver_wood_tavern') {
            const targetBuilding = buildings.find(b => b.id === task.targetId);
            if (targetBuilding && targetBuilding.type === 'tavern') {
                const woodAmount = targetBuilding.getResourceAmount('wood');
                const woodCapacity = targetBuilding.getStorageCapacity('wood');
                const fillRatio = woodCapacity > 0 ? woodAmount / woodCapacity : 0;
                priority += (1 - fillRatio) * 800;
                if (woodAmount === 0) {
                    priority += 500;
                }
                const hasCookStock =
                    targetBuilding.getResourceAmount('fish') > 0 ||
                    targetBuilding.getResourceAmount('meat') > 0 ||
                    targetBuilding.getResourceAmount('water') > 0;
                if (hasCookStock) {
                    priority += 2200;
                }
            }
        }
        else if (task.type === 'deliver_clay_pottery') {
            const targetBuilding = buildings.find(b => b.id === task.targetId);

            if (targetBuilding && targetBuilding.type === 'pottery_shop' && targetBuilding.potter) {
                if (targetBuilding.potter.state === 'idle') {
                    const clayAmount = targetBuilding.getResourceAmount('clay');
                    if (clayAmount === 0) {
                        priority += 2000;
                    } else if (clayAmount < 2) {
                        priority += 1000;
                    }
                }

                const currentAmount = targetBuilding.getResourceAmount('clay');
                const capacity = targetBuilding.getStorageCapacity('clay');
                const fillRatio = capacity > 0 ? currentAmount / capacity : 0;
                priority += (1 - fillRatio) * 800;
                if (currentAmount === 0) {
                    priority += 500;
                }
            }
        }
        else if (task.type === 'deliver_build_material') {
            const targetBuilding = typeof findSettlementTargetById === 'function'
                ? findSettlementTargetById(task.targetId)
                : buildings.find(b => b.id === task.targetId);
            let con = null;
            if (targetBuilding) {
                const sitePr =
                    typeof getConstructionPriorityForBuilding === 'function'
                        ? getConstructionPriorityForBuilding(targetBuilding)
                        : Math.max(0, Math.floor(Number(targetBuilding.constructionPriority) || 0));
                if (sitePr > 0) {
                    priority += sitePr * 50000;
                }
                if (targetBuilding.upgradeConstruction && targetBuilding.upgradeConstruction.status !== 'done') {
                    con = targetBuilding.upgradeConstruction;
                } else if (targetBuilding.construction && targetBuilding.construction.status !== 'done') {
                    con = targetBuilding.construction;
                }
            }
            if (con) {
                const req = con.required || {};
                const del = con.delivered || {};
                const mat = task.productType || null;
                if (mat && req[mat]) {
                    const need = Math.max(0, (req[mat] || 0) - (del[mat] || 0));
                    priority += 800 + need * 120;
                } else {
                    priority += 500;
                }
            } else {
                priority += 200;
            }
        }
        else if (task.type === 'build_structure' || task.type === 'upgrade_structure') {
            const targetBuilding = typeof findSettlementTargetById === 'function'
                ? findSettlementTargetById(task.targetId)
                : buildings.find((b) => b.id === task.targetId);
            if (targetBuilding) {
                const sitePr =
                    typeof getConstructionPriorityForBuilding === 'function'
                        ? getConstructionPriorityForBuilding(targetBuilding)
                        : Math.max(0, Math.floor(Number(targetBuilding.constructionPriority) || 0));
                if (sitePr > 0) {
                    priority += sitePr * 50000;
                }
            }
            priority += 600;
        }
        else if (task.type === 'deliver_copper_smeltery') {
            const targetBuilding = buildings.find((b) => b.id === task.targetId);
            if (targetBuilding && targetBuilding.type === 'copper_smeltery') {
                const need = CONFIG.COPPER_SMELTERY.COPPER_PER_INGOT;
                if (targetBuilding.smelter && targetBuilding.smelter.state === 'idle') {
                    if (targetBuilding.getResourceAmount('copper') < need) priority += 1500;
                }
                const amt = targetBuilding.getResourceAmount('copper');
                const cap = targetBuilding.getStorageCapacity('copper');
                if (cap > 0) priority += (1 - amt / cap) * 600;
                if (amt < need) priority += 300;
            }
        }
        else if (task.type === 'deliver_coal_smeltery') {
            const targetBuilding = buildings.find((b) => b.id === task.targetId);
            if (targetBuilding && targetBuilding.type === 'copper_smeltery') {
                if (targetBuilding.smelter && targetBuilding.smelter.state === 'idle') {
                    if (targetBuilding.getResourceAmount('coal') < CONFIG.COPPER_SMELTERY.COAL_PER_INGOT) priority += 1500;
                }
                const amt = targetBuilding.getResourceAmount('coal');
                const cap = targetBuilding.getStorageCapacity('coal');
                if (cap > 0) priority += (1 - amt / cap) * 600;
                if (amt === 0) priority += 300;
            }
        }
        else if (task.type === 'deliver_tin_smeltery') {
            const targetBuilding = buildings.find((b) => b.id === task.targetId);
            if (targetBuilding && targetBuilding.type === 'tin_smeltery') {
                const need = CONFIG.TIN_SMELTERY.TIN_PER_INGOT;
                if (targetBuilding.smelter && targetBuilding.smelter.state === 'idle') {
                    if (targetBuilding.getResourceAmount('tin') < need) priority += 1500;
                }
                const amt = targetBuilding.getResourceAmount('tin');
                const cap = targetBuilding.getStorageCapacity('tin');
                if (cap > 0) priority += (1 - amt / cap) * 600;
                if (amt < need) priority += 300;
            }
        }
        else if (task.type === 'deliver_coal_tin_smeltery') {
            const targetBuilding = buildings.find((b) => b.id === task.targetId);
            if (targetBuilding && targetBuilding.type === 'tin_smeltery') {
                if (targetBuilding.smelter && targetBuilding.smelter.state === 'idle') {
                    if (targetBuilding.getResourceAmount('coal') < CONFIG.TIN_SMELTERY.COAL_PER_INGOT) priority += 1500;
                }
                const amt = targetBuilding.getResourceAmount('coal');
                const cap = targetBuilding.getStorageCapacity('coal');
                if (cap > 0) priority += (1 - amt / cap) * 600;
                if (amt === 0) priority += 300;
            }
        }
        else if (task.type === 'deliver_tin_ingot_bronze_smeltery') {
            const targetBuilding = buildings.find((b) => b.id === task.targetId);
            if (targetBuilding && targetBuilding.type === 'bronze_smeltery') {
                const need = CONFIG.BRONZE_SMELTERY.TIN_INGOT_PER_INGOT;
                if (targetBuilding.smelter && targetBuilding.smelter.state === 'idle') {
                    if (targetBuilding.getResourceAmount('tin_ingot') < need) priority += 1500;
                }
                const amt = targetBuilding.getResourceAmount('tin_ingot');
                const cap = targetBuilding.getStorageCapacity('tin_ingot');
                if (cap > 0) priority += (1 - amt / cap) * 600;
                if (amt < need) priority += 300;
            }
        }
        else if (task.type === 'deliver_copper_ingot_bronze_smeltery') {
            const targetBuilding = buildings.find((b) => b.id === task.targetId);
            if (targetBuilding && targetBuilding.type === 'bronze_smeltery') {
                const need = CONFIG.BRONZE_SMELTERY.COPPER_INGOT_PER_INGOT;
                if (targetBuilding.smelter && targetBuilding.smelter.state === 'idle') {
                    if (targetBuilding.getResourceAmount('copper_ingot') < need) priority += 1500;
                }
                const amt = targetBuilding.getResourceAmount('copper_ingot');
                const cap = targetBuilding.getStorageCapacity('copper_ingot');
                if (cap > 0) priority += (1 - amt / cap) * 600;
                if (amt < need) priority += 300;
            }
        }
        else if (task.type === 'deliver_coal_bronze_smeltery') {
            const targetBuilding = buildings.find((b) => b.id === task.targetId);
            if (targetBuilding && targetBuilding.type === 'bronze_smeltery') {
                if (targetBuilding.smelter && targetBuilding.smelter.state === 'idle') {
                    if (targetBuilding.getResourceAmount('coal') < CONFIG.BRONZE_SMELTERY.COAL_PER_INGOT) priority += 1500;
                }
                const amt = targetBuilding.getResourceAmount('coal');
                const cap = targetBuilding.getStorageCapacity('coal');
                if (cap > 0) priority += (1 - amt / cap) * 600;
                if (amt === 0) priority += 300;
            }
        }
        else if (task.type === 'deliver_bronze_ingot_bronze_forge') {
            const targetBuilding = buildings.find((b) => b.id === task.targetId);
            if (targetBuilding && targetBuilding.type === 'bronze_forge') {
                const need = CONFIG.BRONZE_FORGE.BRONZE_INGOT_PER_BLANK;
                if (targetBuilding.bronzeSmith && targetBuilding.bronzeSmith.state === 'idle') {
                    if (targetBuilding.getResourceAmount('bronze_ingot') < need) priority += 1500;
                }
                const amt = targetBuilding.getResourceAmount('bronze_ingot');
                const cap = targetBuilding.getStorageCapacity('bronze_ingot');
                if (cap > 0) priority += (1 - amt / cap) * 600;
                if (amt < need) priority += 300;
            }
        }
        else if (task.type === 'deliver_coal_bronze_forge') {
            const targetBuilding = buildings.find((b) => b.id === task.targetId);
            if (targetBuilding && targetBuilding.type === 'bronze_forge') {
                if (targetBuilding.bronzeSmith && targetBuilding.bronzeSmith.state === 'idle') {
                    if (targetBuilding.getResourceAmount('coal') < CONFIG.BRONZE_FORGE.COAL_PER_BLANK) priority += 1500;
                }
                const amt = targetBuilding.getResourceAmount('coal');
                const cap = targetBuilding.getStorageCapacity('coal');
                if (cap > 0) priority += (1 - amt / cap) * 600;
                if (amt === 0) priority += 300;
            }
        }
        else if (task.type === 'deliver_tin_ingot_boilermaker_hut') {
            const targetBuilding = buildings.find((b) => b.id === task.targetId);
            if (targetBuilding && targetBuilding.type === 'boilermaker_hut') {
                const need = CONFIG.BOILERMAKER_HUT.TIN_INGOT_PER_TOOL;
                if (targetBuilding.boilermaker && targetBuilding.boilermaker.state === 'idle') {
                    if (targetBuilding.getResourceAmount('tin_ingot') < need) priority += 1500;
                }
                const amt = targetBuilding.getResourceAmount('tin_ingot');
                const cap = targetBuilding.getStorageCapacity('tin_ingot');
                if (cap > 0) priority += (1 - amt / cap) * 600;
                if (amt < need) priority += 300;
            }
        }
        else if (task.type === 'deliver_copper_ingot_boilermaker_hut') {
            const targetBuilding = buildings.find((b) => b.id === task.targetId);
            if (targetBuilding && targetBuilding.type === 'boilermaker_hut') {
                const need = CONFIG.BOILERMAKER_HUT.COPPER_INGOT_PER_TOOL;
                if (targetBuilding.boilermaker && targetBuilding.boilermaker.state === 'idle') {
                    if (targetBuilding.getResourceAmount('copper_ingot') < need) priority += 1500;
                }
                const amt = targetBuilding.getResourceAmount('copper_ingot');
                const cap = targetBuilding.getStorageCapacity('copper_ingot');
                if (cap > 0) priority += (1 - amt / cap) * 600;
                if (amt < need) priority += 300;
            }
        }
        else if (task.type === 'deliver_coal_boilermaker_hut') {
            const targetBuilding = buildings.find((b) => b.id === task.targetId);
            if (targetBuilding && targetBuilding.type === 'boilermaker_hut') {
                if (targetBuilding.boilermaker && targetBuilding.boilermaker.state === 'idle') {
                    if (targetBuilding.getResourceAmount('coal') < CONFIG.BOILERMAKER_HUT.COAL_PER_TOOL) priority += 1500;
                }
                const amt = targetBuilding.getResourceAmount('coal');
                const cap = targetBuilding.getStorageCapacity('coal');
                if (cap > 0) priority += (1 - amt / cap) * 600;
                if (amt === 0) priority += 300;
            }
        }
        else if (task.type === 'deliver_wheat_pig_farm') {
            const targetBuilding = buildings.find((b) => b.id === task.targetId);
            if (targetBuilding && targetBuilding.type === 'pig_farm') {
                if (targetBuilding.pigFarmer && targetBuilding.pigFarmer.state === 'idle') {
                    if (targetBuilding.getResourceAmount('wheat') === 0) priority += 1500;
                }
                const amt = targetBuilding.getResourceAmount('wheat');
                const cap = targetBuilding.getStorageCapacity('wheat');
                if (cap > 0) priority += (1 - amt / cap) * 600;
                if (amt === 0) priority += 300;
            }
        }
        else if (task.type === 'deliver_water_pig_farm') {
            const targetBuilding = buildings.find((b) => b.id === task.targetId);
            if (targetBuilding && targetBuilding.type === 'pig_farm') {
                if (targetBuilding.pigFarmer && targetBuilding.pigFarmer.state === 'idle') {
                    if (targetBuilding.getResourceAmount('water') === 0) priority += 1500;
                }
                const amt = targetBuilding.getResourceAmount('water');
                const cap = targetBuilding.getStorageCapacity('water');
                if (cap > 0) priority += (1 - amt / cap) * 600;
                if (amt === 0) priority += 300;
            }
        }
        else if (task.type === 'deliver_pig_butcher_shop') {
            const targetBuilding = buildings.find((b) => b.id === task.targetId);
            if (targetBuilding && targetBuilding.type === 'butcher_shop') {
                if (targetBuilding.butcher && targetBuilding.butcher.state === 'idle') {
                    if (targetBuilding.getResourceAmount('pig') === 0) priority += 1500;
                }
                const amt = targetBuilding.getResourceAmount('pig');
                const cap = targetBuilding.getStorageCapacity('pig');
                if (cap > 0) priority += (1 - amt / cap) * 600;
                if (amt === 0) priority += 300;
            }
        }
        else if (task.type === 'deliver_meat_sausage_factory') {
            const targetBuilding = buildings.find((b) => b.id === task.targetId);
            if (targetBuilding && targetBuilding.type === 'sausage_factory') {
                if (targetBuilding.sausageMaker && targetBuilding.sausageMaker.state === 'idle') {
                    if (targetBuilding.getResourceAmount('meat') === 0) priority += 1500;
                }
                const amt = targetBuilding.getResourceAmount('meat');
                const cap = targetBuilding.getStorageCapacity('meat');
                if (cap > 0) priority += (1 - amt / cap) * 600;
                if (amt === 0) priority += 300;
            }
        }
        else if (task.type === 'deliver_hides_tannery') {
            const targetBuilding = buildings.find((b) => b.id === task.targetId);
            if (targetBuilding && targetBuilding.type === 'tannery') {
                if (targetBuilding.tanner && targetBuilding.tanner.state === 'idle') {
                    if (targetBuilding.getResourceAmount('hides') === 0) priority += 1500;
                }
                const amt = targetBuilding.getResourceAmount('hides');
                const cap = targetBuilding.getStorageCapacity('hides');
                if (cap > 0) priority += (1 - amt / cap) * 600;
                if (amt === 0) priority += 300;
            }
        }
        else if (task.type === 'deliver_flax_spinning_workshop') {
            const targetBuilding = buildings.find((b) => b.id === task.targetId);
            if (targetBuilding && targetBuilding.type === 'spinning_workshop') {
                if (targetBuilding.spinner && targetBuilding.spinner.state === 'idle') {
                    if (targetBuilding.getResourceAmount('flax') === 0) priority += 1500;
                }
                const amt = targetBuilding.getResourceAmount('flax');
                const cap = targetBuilding.getStorageCapacity('flax');
                if (cap > 0) priority += (1 - amt / cap) * 600;
                if (amt === 0) priority += 300;
            }
        }
        else if (task.type === 'deliver_wood_paper_factory') {
            const targetBuilding = buildings.find((b) => b.id === task.targetId);
            if (targetBuilding && targetBuilding.type === 'paper_factory') {
                if (targetBuilding.paperMaster && targetBuilding.paperMaster.state === 'idle') {
                    if (targetBuilding.getResourceAmount('wood') === 0) priority += 1500;
                }
                const amt = targetBuilding.getResourceAmount('wood');
                const cap = targetBuilding.getStorageCapacity('wood');
                if (cap > 0) priority += (1 - amt / cap) * 600;
                if (amt === 0) priority += 300;
            }
        }
        else if (task.type === 'deliver_paper_book_workshop') {
            const targetBuilding = buildings.find((b) => b.id === task.targetId);
            if (targetBuilding && targetBuilding.type === 'book_workshop') {
                if (targetBuilding.bookBinder && targetBuilding.bookBinder.state === 'idle') {
                    if (targetBuilding.getResourceAmount('paper') === 0) priority += 1500;
                }
                const amt = targetBuilding.getResourceAmount('paper');
                const cap = targetBuilding.getStorageCapacity('paper');
                if (cap > 0) priority += (1 - amt / cap) * 600;
                if (amt === 0) priority += 300;
            }
        }
        else if (task.type === 'deliver_work_tools_book_workshop') {
            const targetBuilding = buildings.find((b) => b.id === task.targetId);
            if (targetBuilding && targetBuilding.type === 'book_workshop') {
                if (targetBuilding.bookBinder && targetBuilding.bookBinder.state === 'idle') {
                    if (targetBuilding.getResourceAmount('work_tools') === 0) priority += 1500;
                }
                const amt = targetBuilding.getResourceAmount('work_tools');
                const cap = targetBuilding.getStorageCapacity('work_tools');
                if (cap > 0) priority += (1 - amt / cap) * 600;
                if (amt === 0) priority += 300;
            }
        }
        else if (task.type === 'deliver_leather_armor_workshop') {
            const targetBuilding = buildings.find((b) => b.id === task.targetId);
            if (targetBuilding && targetBuilding.type === 'armor_workshop') {
                if (targetBuilding.armorer && targetBuilding.armorer.state === 'idle') {
                    if (targetBuilding.getResourceAmount('leather') === 0) priority += 1500;
                }
                const amt = targetBuilding.getResourceAmount('leather');
                const cap = targetBuilding.getStorageCapacity('leather');
                if (cap > 0) priority += (1 - amt / cap) * 600;
                if (amt === 0) priority += 300;
            }
        }
        else if (task.type === 'deliver_linen_thread_armor_workshop') {
            const targetBuilding = buildings.find((b) => b.id === task.targetId);
            if (targetBuilding && targetBuilding.type === 'armor_workshop') {
                if (targetBuilding.armorer && targetBuilding.armorer.state === 'idle') {
                    if (targetBuilding.getResourceAmount('linen_thread') === 0) priority += 1500;
                }
                const amt = targetBuilding.getResourceAmount('linen_thread');
                const cap = targetBuilding.getStorageCapacity('linen_thread');
                if (cap > 0) priority += (1 - amt / cap) * 600;
                if (amt === 0) priority += 300;
            }
        }
        else if (task.type === 'deliver_work_tools_armor_workshop') {
            const targetBuilding = buildings.find((b) => b.id === task.targetId);
            if (targetBuilding && targetBuilding.type === 'armor_workshop') {
                if (targetBuilding.armorer && targetBuilding.armorer.state === 'idle') {
                    if (targetBuilding.getResourceAmount('work_tools') === 0) priority += 1500;
                }
                const amt = targetBuilding.getResourceAmount('work_tools');
                const cap = targetBuilding.getStorageCapacity('work_tools');
                if (cap > 0) priority += (1 - amt / cap) * 600;
                if (amt === 0) priority += 300;
            }
        }
        else if (task.type === 'deliver_wood_bronze_weapons_workshop') {
            const targetBuilding = buildings.find((b) => b.id === task.targetId);
            if (targetBuilding && targetBuilding.type === 'bronze_weapons_workshop') {
                if (targetBuilding.bronzeWeaponsmith && targetBuilding.bronzeWeaponsmith.state === 'idle') {
                    if (targetBuilding.getResourceAmount('wood') === 0) priority += 1500;
                }
                const amt = targetBuilding.getResourceAmount('wood');
                const cap = targetBuilding.getStorageCapacity('wood');
                if (cap > 0) priority += (1 - amt / cap) * 600;
                if (amt === 0) priority += 300;
            }
        }
        else if (task.type === 'deliver_leather_bronze_weapons_workshop') {
            const targetBuilding = buildings.find((b) => b.id === task.targetId);
            if (targetBuilding && targetBuilding.type === 'bronze_weapons_workshop') {
                if (targetBuilding.bronzeWeaponsmith && targetBuilding.bronzeWeaponsmith.state === 'idle') {
                    if (targetBuilding.getResourceAmount('leather') === 0) priority += 1500;
                }
                const amt = targetBuilding.getResourceAmount('leather');
                const cap = targetBuilding.getStorageCapacity('leather');
                if (cap > 0) priority += (1 - amt / cap) * 600;
                if (amt === 0) priority += 300;
            }
        }
        else if (task.type === 'deliver_linen_thread_bronze_weapons_workshop') {
            const targetBuilding = buildings.find((b) => b.id === task.targetId);
            if (targetBuilding && targetBuilding.type === 'bronze_weapons_workshop') {
                if (targetBuilding.bronzeWeaponsmith && targetBuilding.bronzeWeaponsmith.state === 'idle') {
                    if (targetBuilding.getResourceAmount('linen_thread') === 0) priority += 1500;
                }
                const amt = targetBuilding.getResourceAmount('linen_thread');
                const cap = targetBuilding.getStorageCapacity('linen_thread');
                if (cap > 0) priority += (1 - amt / cap) * 600;
                if (amt === 0) priority += 300;
            }
        }
        else if (task.type === 'deliver_bronze_weapon_blank_bronze_weapons_workshop') {
            const targetBuilding = buildings.find((b) => b.id === task.targetId);
            if (targetBuilding && targetBuilding.type === 'bronze_weapons_workshop') {
                if (targetBuilding.bronzeWeaponsmith && targetBuilding.bronzeWeaponsmith.state === 'idle') {
                    if (targetBuilding.getResourceAmount('bronze_weapon_blank') === 0) priority += 1500;
                }
                const amt = targetBuilding.getResourceAmount('bronze_weapon_blank');
                const cap = targetBuilding.getStorageCapacity('bronze_weapon_blank');
                if (cap > 0) priority += (1 - amt / cap) * 600;
                if (amt === 0) priority += 300;
            }
        }
        else if (task.type === 'deliver_flour_bakery') {
            const targetBuilding = buildings.find((b) => b.id === task.targetId);
            if (targetBuilding && targetBuilding.type === 'bakery') {
                if (targetBuilding.baker && targetBuilding.baker.state === 'idle') {
                    if (targetBuilding.getResourceAmount('flour') === 0) priority += 1500;
                }
                const amt = targetBuilding.getResourceAmount('flour');
                const cap = targetBuilding.getStorageCapacity('flour');
                if (cap > 0) priority += (1 - amt / cap) * 600;
                if (amt === 0) priority += 300;
            }
        }
        else if (task.type === 'deliver_water_bakery') {
            const targetBuilding = buildings.find((b) => b.id === task.targetId);
            if (targetBuilding && targetBuilding.type === 'bakery') {
                if (targetBuilding.baker && targetBuilding.baker.state === 'idle') {
                    if (targetBuilding.getResourceAmount('water') === 0) priority += 1500;
                }
                const amt = targetBuilding.getResourceAmount('water');
                const cap = targetBuilding.getStorageCapacity('water');
                if (cap > 0) priority += (1 - amt / cap) * 600;
                if (amt === 0) priority += 300;
            }
        }
        else if (task.type === 'deliver_wheat') {
            const targetBuilding = buildings.find((b) => b.id === task.targetId);
            if (targetBuilding && targetBuilding.type === 'mill') {
                if (targetBuilding.miller && targetBuilding.miller.state === 'idle') {
                    const wheatAmount = targetBuilding.getResourceAmount('wheat');
                    if (wheatAmount === 0) priority += 1500;
                }
                const wheatAmount = targetBuilding.getResourceAmount('wheat');
                const wheatCapacity = targetBuilding.getStorageCapacity('wheat');
                if (wheatCapacity > 0) {
                    priority += (1 - wheatAmount / wheatCapacity) * 600;
                }
                if (wheatAmount === 0) priority += 300;
            }
        }
        else if (task.type === 'deliver_wood') {
            const targetBuilding = buildings.find(b => b.id === task.targetId);

            if (targetBuilding && targetBuilding.type === 'sawmill') {
                // КРИТИЧЕСКАЯ СИТУАЦИЯ: лесопилка простаивает
                if (targetBuilding.carpenter.state === 'idle') {
                    const woodAmount = targetBuilding.getResourceAmount('wood');

                    if (woodAmount === 0) {
                        priority += 1500;
                        //console.log(`🚨 СРОЧНО: Лесопилка ${targetBuilding.id.substr(0,6)} простаивает из-за нехватки дерева!`);
                    }
                }

                // Бонус за низкий уровень дерева
                const woodAmount = targetBuilding.getResourceAmount('wood');
                const woodCapacity = targetBuilding.getStorageCapacity('wood');
                const fillRatio = woodAmount / woodCapacity;

                priority += (1 - fillRatio) * 600;

                if (woodAmount === 0) {
                    priority += 400;
                }

                // ДОПОЛНИТЕЛЬНО: учитываем потребности столярных в досках
                let carpenterPlankUrgency = 0;
                carpenterShops.forEach(shop => {
                    const planks = shop.getResourceAmount('planks');
                    const capacity = shop.getStorageCapacity('planks');
                    const urgency = (capacity - planks) / capacity;
                    carpenterPlankUrgency += urgency;
                });

                if (carpenterShops.length > 0) {
                    const avgUrgency = carpenterPlankUrgency / carpenterShops.length;
                    priority += avgUrgency * 400;
                }
            }
        }

        return priority;
    }

    calculateCarpenterWoodPriority(task) {
        let priority = 0;
        const targetBuilding = buildings.find(b => b.id === task.targetId);

        if (targetBuilding && (targetBuilding.type === 'carpenter_shop' || targetBuilding.type === 'carpenter_shop_v2')) {
            const woodAmount = targetBuilding.getResourceAmount('wood');
            const woodCapacity = targetBuilding.getStorageCapacity('wood');
            const fillRatio = woodAmount / woodCapacity;
            priority += (1 - fillRatio) * 400;

            const highestProduct = targetBuilding.getHighestPriorityProduct();
            if (highestProduct) {
                const hasEnoughPlanks = targetBuilding.getResourceAmount('planks') >= highestProduct.plankCost;
                const needsWood = targetBuilding.getResourceAmount('wood') < highestProduct.woodCost;

                if (hasEnoughPlanks && needsWood) {
                    priority += 600;
                    //console.log(`🚨 СРОЧНО: Столярная ${targetBuilding.id.substr(0,6)} нуждается в дереве для производства ${highestProduct.type}`);
                }
            }

            if (targetBuilding.carpenter.state === 'idle' && woodAmount === 0) {
                priority += 300;
            }

            const totalProducts =
                targetBuilding.type === 'carpenter_shop_v2'
                    ? (targetBuilding.getResourceAmount('furniture') || 0) +
                      (targetBuilding.getResourceAmount('wooden_tableware') || 0)
                    : (targetBuilding.getResourceAmount('tables') || 0) +
                      (targetBuilding.getResourceAmount('chairs') || 0) +
                      (targetBuilding.getResourceAmount('stools') || 0);
            const totalCapacity =
                targetBuilding.type === 'carpenter_shop_v2'
                    ? targetBuilding.getStorageCapacity('furniture') + targetBuilding.getStorageCapacity('wooden_tableware')
                    : targetBuilding.getStorageCapacity('tables') +
                      targetBuilding.getStorageCapacity('chairs') +
                      targetBuilding.getStorageCapacity('stools');
            const workshopLoad = totalCapacity > 0 ? totalProducts / totalCapacity : 0;
            priority += (1 - workshopLoad) * 200;
        }

        return priority;
    }

    calculateCarpenterPlanksPriority(task) {
        let priority = 0;
        const targetBuilding = buildings.find(b => b.id === task.targetId);

        if (targetBuilding && (targetBuilding.type === 'carpenter_shop' || targetBuilding.type === 'carpenter_shop_v2')) {
            const plankAmount = targetBuilding.getResourceAmount('planks');
            const plankCapacity = targetBuilding.getStorageCapacity('planks');
            const fillRatio = plankAmount / plankCapacity;
            priority += (1 - fillRatio) * 400;

            const highestProduct = targetBuilding.getHighestPriorityProduct();
            if (highestProduct) {
                const hasEnoughWood = targetBuilding.getResourceAmount('wood') >= highestProduct.woodCost;
                const needsPlanks = targetBuilding.getResourceAmount('planks') < highestProduct.plankCost;

                if (hasEnoughWood && needsPlanks) {
                    priority += 600;
                    //console.log(`🚨 СРОЧНО: Столярная ${targetBuilding.id.substr(0,6)} нуждается в досках для производства ${highestProduct.type}`);
                }
            }
        }

        return priority;
    }

    calculateSawmillWoodPriority(task) {
        let priority = 0;
        const targetBuilding = buildings.find(b => b.id === task.targetId);

        if (targetBuilding && targetBuilding.type === 'sawmill') {
            const woodAmount = targetBuilding.getResourceAmount('wood');
            const woodCapacity = targetBuilding.getStorageCapacity('wood');
            const fillRatio = woodAmount / woodCapacity;
            priority += (1 - fillRatio) * 300;

            if (targetBuilding.carpenter.state === 'idle' && woodAmount === 0) {
                priority += 400;
            }

            let totalPlankUrgency = 0;
            let carpenterShopsCount = 0;

            carpenterShops.forEach(shop => {
                const planks = shop.getResourceAmount('planks');
                const capacity = shop.getStorageCapacity('planks');
                const urgency = (capacity - planks) / capacity;

                const highestProduct = shop.getHighestPriorityProduct();
                if (highestProduct) {
                    const hasWood = shop.getResourceAmount('wood') >= highestProduct.woodCost;
                    const needsPlanks = shop.getResourceAmount('planks') < highestProduct.plankCost;
                    if (hasWood && needsPlanks) {
                        totalPlankUrgency += 1.0;
                    } else {
                        totalPlankUrgency += urgency;
                    }
                } else {
                    totalPlankUrgency += urgency;
                }

                carpenterShopsCount++;
            });

            if (carpenterShopsCount > 0) {
                const averagePlankUrgency = totalPlankUrgency / carpenterShopsCount;
                priority += averagePlankUrgency * 500;

                if (averagePlankUrgency > 0.7) {
                    //console.log(`🔔 Высокая потребность в досках: ${averagePlankUrgency.toFixed(2)}`);
                }
            }
        }

        return priority;
    }

    calculateCollectCopperIngotPriority(task) {
        let priority = 0;
        const sourceBuilding = buildings.find((b) => b.id === task.sourceId);

        if (sourceBuilding && sourceBuilding.type === 'copper_smeltery') {
            const amt = sourceBuilding.getResourceAmount('copper_ingot');
            const cap = sourceBuilding.getStorageCapacity('copper_ingot');
            if (cap > 0) priority += (amt / cap) * 250;
            if (sourceBuilding.isStorageFull('copper_ingot')) priority += 200;
        }

        return priority;
    }

    calculateCollectTinIngotPriority(task) {
        let priority = 0;
        const sourceBuilding = buildings.find((b) => b.id === task.sourceId);

        if (sourceBuilding && sourceBuilding.type === 'tin_smeltery') {
            const amt = sourceBuilding.getResourceAmount('tin_ingot');
            const cap = sourceBuilding.getStorageCapacity('tin_ingot');
            if (cap > 0) priority += (amt / cap) * 250;
            if (sourceBuilding.isStorageFull('tin_ingot')) priority += 200;
        }

        return priority;
    }

    calculateCollectBronzeIngotPriority(task) {
        let priority = 0;
        const sourceBuilding = buildings.find((b) => b.id === task.sourceId);

        if (sourceBuilding && sourceBuilding.type === 'bronze_smeltery') {
            const amt = sourceBuilding.getResourceAmount('bronze_ingot');
            const cap = sourceBuilding.getStorageCapacity('bronze_ingot');
            if (cap > 0) priority += (amt / cap) * 250;
            if (sourceBuilding.isStorageFull('bronze_ingot')) priority += 200;
        }

        return priority;
    }

    calculateCollectBronzeWeaponBlankPriority(task) {
        let priority = 0;
        const sourceBuilding = buildings.find((b) => b.id === task.sourceId);

        if (sourceBuilding && sourceBuilding.type === 'bronze_forge') {
            const amt = sourceBuilding.getResourceAmount('bronze_weapon_blank');
            const cap = sourceBuilding.getStorageCapacity('bronze_weapon_blank');
            if (cap > 0) priority += (amt / cap) * 250;
            if (sourceBuilding.isStorageFull('bronze_weapon_blank')) priority += 200;
        }

        return priority;
    }

    calculateCollectWorkToolsPriority(task) {
        let priority = 0;
        const sourceBuilding = buildings.find((b) => b.id === task.sourceId);

        if (sourceBuilding && sourceBuilding.type === 'boilermaker_hut') {
            const amt = sourceBuilding.getResourceAmount('work_tools');
            const cap = sourceBuilding.getStorageCapacity('work_tools');
            if (cap > 0) priority += (amt / cap) * 250;
            if (sourceBuilding.isStorageFull('work_tools')) priority += 200;
        }

        return priority;
    }

    calculateCollectPigPriority(task) {
        let priority = 0;
        const sourceBuilding = buildings.find((b) => b.id === task.sourceId);

        if (sourceBuilding && sourceBuilding.type === 'pig_farm') {
            const amt = sourceBuilding.getResourceAmount('pig');
            const cap = sourceBuilding.getStorageCapacity('pig');
            if (cap > 0) priority += (amt / cap) * 250;
            if (sourceBuilding.isStorageFull('pig')) priority += 200;
        }

        return priority;
    }

    calculateCollectCoalPriority(task) {
        let priority = 0;
        const sourceBuilding = buildings.find((b) => b.id === task.sourceId);

        if (sourceBuilding && sourceBuilding.type === 'charcoal_burner_hut') {
            const coalAmount = sourceBuilding.getResourceAmount('coal');
            const coalCapacity = sourceBuilding.getStorageCapacity('coal');
            if (coalCapacity > 0) {
                priority += (coalAmount / coalCapacity) * 250;
            }
            if (sourceBuilding.isStorageFull('coal')) {
                priority += 200;
            }
        }

        return priority;
    }

    calculateCollectBreadPriority(task) {
        let priority = 0;
        const sourceBuilding = buildings.find((b) => b.id === task.sourceId);

        if (sourceBuilding && sourceBuilding.type === 'bakery') {
            const breadAmount = sourceBuilding.getResourceAmount('bread');
            const breadCapacity = sourceBuilding.getStorageCapacity('bread');
            if (breadCapacity > 0) {
                priority += (breadAmount / breadCapacity) * 250;
            }
            if (sourceBuilding.isStorageFull('bread')) {
                priority += 200;
            }
        }

        return priority;
    }

    calculateCollectSausagePriority(task) {
        let priority = 0;
        const sourceBuilding = buildings.find((b) => b.id === task.sourceId);

        if (sourceBuilding && sourceBuilding.type === 'sausage_factory') {
            const sausageAmount = sourceBuilding.getResourceAmount('sausage');
            const sausageCapacity = sourceBuilding.getStorageCapacity('sausage');
            if (sausageCapacity > 0) {
                priority += (sausageAmount / sausageCapacity) * 250;
            }
            if (sourceBuilding.isStorageFull('sausage')) {
                priority += 200;
            }
        }

        return priority;
    }

    calculateCollectLeatherPriority(task) {
        let priority = 0;
        const sourceBuilding = buildings.find((b) => b.id === task.sourceId);

        if (sourceBuilding && sourceBuilding.type === 'tannery') {
            const leatherAmount = sourceBuilding.getResourceAmount('leather');
            const leatherCapacity = sourceBuilding.getStorageCapacity('leather');
            if (leatherCapacity > 0) {
                priority += (leatherAmount / leatherCapacity) * 250;
            }
            if (sourceBuilding.isStorageFull('leather')) {
                priority += 200;
            }
        }

        return priority;
    }

    calculateCollectLinenThreadPriority(task) {
        let priority = 0;
        const sourceBuilding = buildings.find((b) => b.id === task.sourceId);

        if (sourceBuilding && sourceBuilding.type === 'spinning_workshop') {
            const linenAmount = sourceBuilding.getResourceAmount('linen_thread');
            const linenCapacity = sourceBuilding.getStorageCapacity('linen_thread');
            if (linenCapacity > 0) {
                priority += (linenAmount / linenCapacity) * 250;
            }
            if (sourceBuilding.isStorageFull('linen_thread')) {
                priority += 200;
            }
        }

        return priority;
    }

    calculateCollectPaperPriority(task) {
        let priority = 0;
        const sourceBuilding = buildings.find((b) => b.id === task.sourceId);

        if (sourceBuilding && sourceBuilding.type === 'paper_factory') {
            const paperAmount = sourceBuilding.getResourceAmount('paper');
            const paperCapacity = sourceBuilding.getStorageCapacity('paper');
            if (paperCapacity > 0) {
                priority += (paperAmount / paperCapacity) * 250;
            }
            if (sourceBuilding.isStorageFull('paper')) {
                priority += 200;
            }
        }

        return priority;
    }

    calculateCollectFlaxPriority(task) {
        let priority = 0;
        const sourceBuilding = buildings.find((b) => b.id === task.sourceId);

        if (sourceBuilding && sourceBuilding.type === 'flax_workshop') {
            const flaxAmount = sourceBuilding.getResourceAmount('flax');
            const flaxCapacity = sourceBuilding.getStorageCapacity('flax');
            if (flaxCapacity > 0) {
                priority += (flaxAmount / flaxCapacity) * 250;
            }
            if (sourceBuilding.isStorageFull('flax')) {
                priority += 200;
            }
        }

        return priority;
    }

    calculateCollectFlourPriority(task) {
        let priority = 0;
        const sourceBuilding = buildings.find((b) => b.id === task.sourceId);

        if (sourceBuilding && sourceBuilding.type === 'mill') {
            const flourAmount = sourceBuilding.getResourceAmount('flour');
            const flourCapacity = sourceBuilding.getStorageCapacity('flour');
            if (flourCapacity > 0) {
                priority += (flourAmount / flourCapacity) * 250;
            }
            if (sourceBuilding.isStorageFull('flour')) {
                priority += 200;
            }
        }

        return priority;
    }

    calculateCollectPlanksPriority(task) {
        let priority = 0;
        const sourceBuilding = buildings.find(b => b.id === task.sourceId);

        if (sourceBuilding && sourceBuilding.type === 'sawmill') {
            const plankAmount = sourceBuilding.getResourceAmount('planks');
            const plankCapacity = sourceBuilding.getStorageCapacity('planks');
            const fillRatio = plankAmount / plankCapacity;

            // Средний приоритет
            priority += fillRatio * 250; // было 400

            // Блокировка производства лесопилки
            if (sourceBuilding.isStorageFull('planks')) {
                priority += 200; // было 300
            }

            // Учитываем потребности столярных
            let carpenterPlankDemand = 0;
            carpenterShops.forEach(shop => {
                const planks = shop.getResourceAmount('planks');
                const capacity = shop.getStorageCapacity('planks');
                const demand = (capacity - planks) / capacity;
                carpenterPlankDemand += demand;
            });

            if (carpenterShops.length > 0) {
                const avgDemand = carpenterPlankDemand / carpenterShops.length;
                priority += avgDemand * 300;
            }
        }

        return priority;
    }

    calculateCollectSandPriority(task) {
        let priority = 0;
        const sourceBuilding = buildings.find(b => b.id === task.sourceId);

        if (sourceBuilding && sourceBuilding.type === 'sand_digger_hut') {
            const sandAmount = sourceBuilding.getResourceAmount('sand');
            const sandCapacity = sourceBuilding.getStorageCapacity('sand');
            const fillRatio = sandAmount / sandCapacity;

            priority += fillRatio * 200;

            if (sourceBuilding.isStorageFull('sand') && sourceBuilding.sandDigger && sourceBuilding.sandDigger.state === 'idle') {
                priority += 150;
            }
        }

        return priority;
    }

    calculateCollectCopperPriority(task) {
        let priority = 0;
        const sourceBuilding = buildings.find(b => b.id === task.sourceId);

        if (sourceBuilding && sourceBuilding.type === 'copper_mine') {
            const amt = sourceBuilding.getResourceAmount('copper');
            const cap = sourceBuilding.getStorageCapacity('copper');
            const fillRatio = cap > 0 ? amt / cap : 0;
            priority += fillRatio * 200;
        }

        return priority;
    }

    calculateCollectTinPriority(task) {
        let priority = 0;
        const sourceBuilding = buildings.find(b => b.id === task.sourceId);

        if (sourceBuilding && sourceBuilding.type === 'tin_mine') {
            const amt = sourceBuilding.getResourceAmount('tin');
            const cap = sourceBuilding.getStorageCapacity('tin');
            const fillRatio = cap > 0 ? amt / cap : 0;
            priority += fillRatio * 200;
        }

        return priority;
    }

    calculateCollectClayPriority(task) {
        let priority = 0;
        const sourceBuilding = buildings.find(b => b.id === task.sourceId);

        if (sourceBuilding && sourceBuilding.type === 'clay_miner_hut') {
            const clayAmount = sourceBuilding.getResourceAmount('clay');
            const clayCapacity = sourceBuilding.getStorageCapacity('clay');
            const fillRatio = clayAmount / clayCapacity;

            priority += fillRatio * 200;

            if (sourceBuilding.isStorageFull('clay') && sourceBuilding.clayMiner && sourceBuilding.clayMiner.state === 'idle') {
                priority += 150;
            }
        }

        return priority;
    }

    calculateCollectStonePriority(task) {
        let priority = 0;
        const sourceBuilding = buildings.find(b => b.id === task.sourceId);

        if (sourceBuilding && sourceBuilding.type === 'stone_mason_hut') {
            const stoneAmount = sourceBuilding.getResourceAmount('stone');
            const stoneCapacity = sourceBuilding.getStorageCapacity('stone');
            const fillRatio = stoneAmount / stoneCapacity;

            priority += fillRatio * 200;

            if (sourceBuilding.isStorageFull('stone') && sourceBuilding.stoneMason && sourceBuilding.stoneMason.state === 'idle') {
                priority += 150;
            }
        }

        return priority;
    }

    calculateCollectWoodPriority(task) {
        let priority = 0;
        const sourceBuilding = buildings.find(b => b.id === task.sourceId);

        if (sourceBuilding && (sourceBuilding.type === 'lumberjack_hut' || sourceBuilding.type === 'oak_lumberjack_hut' || sourceBuilding.type === 'drovosek_hut' || sourceBuilding.type === 'lumberjack_hut_oak')) {
            const woodType = task.type === 'collect_wood_oak' ? 'wood_oak' : 'wood';
            const woodAmount = sourceBuilding.getResourceAmount(woodType);
            const woodCapacity = sourceBuilding.getStorageCapacity(woodType);
            const fillRatio = woodAmount / woodCapacity;

            // Средний приоритет
            priority += fillRatio * 200; // было 300

            // Блокировка работы лесоруба
            if (sourceBuilding.isStorageFull(woodType) && sourceBuilding.lumberjack.state === 'idle') {
                priority += 150; // было 200
            }
        }

        return priority;
    }

    calculateCollectFishPriority(task) {
        let priority = 0;
        const sourceBuilding = buildings.find(b => b.id === task.sourceId);
        if (sourceBuilding && sourceBuilding.type === 'fisher_hut') {
            const fishAmount = sourceBuilding.getResourceAmount('fish');
            const fishCapacity = sourceBuilding.getStorageCapacity('fish');
            const fillRatio = fishCapacity > 0 ? fishAmount / fishCapacity : 0;
            priority += fillRatio * 200;
            if (sourceBuilding.isStorageFull('fish') && sourceBuilding.fisher && sourceBuilding.fisher.state === 'idle') {
                priority += 150;
            }
        }
        return priority;
    }

    calculateCollectWheatPriority(task) {
        let priority = 0;
        const sourceBuilding = buildings.find(b => b.id === task.sourceId);
        if (sourceBuilding && sourceBuilding.type === 'farm') {
            const amt = sourceBuilding.getResourceAmount('wheat');
            const cap = sourceBuilding.getStorageCapacity('wheat');
            const fillRatio = cap > 0 ? amt / cap : 0;
            priority += fillRatio * 200;
            if (sourceBuilding.isStorageFull('wheat') && sourceBuilding.farmer && sourceBuilding.farmer.state === 'idle') {
                priority += 150;
            }
        }
        return priority;
    }

    calculateCollectWaterPriority(task) {
        let priority = 1400;
        const sourceBuilding = buildings.find(b => b.id === task.sourceId);
        if (sourceBuilding && sourceBuilding.type === 'well' && typeof sourceBuilding.currentResource === 'number') {
            const cap = sourceBuilding.maxResource || 1;
            const amt = sourceBuilding.currentResource || 0;
            const fillRatio = cap > 0 ? amt / cap : 0;
            priority += fillRatio * 400;
            let worstTavernWaterFill = 1;
            if (Array.isArray(buildings)) {
                for (const b of buildings) {
                    if (!b || b.type !== 'tavern') continue;
                    const c = b.getStorageCapacity('water');
                    const cur = b.getResourceAmount('water') || 0;
                    const fr = c > 0 ? cur / c : 1;
                    if (fr < worstTavernWaterFill) worstTavernWaterFill = fr;
                }
            }
            priority += (1 - worstTavernWaterFill) * 1800;
        }
        return priority;
    }

    calculateCollectStaffProvisionPriority(task) {
        let priority = 900;
        const wh = typeof warehouses !== 'undefined' ? warehouses.find((w) => w.id === task.targetId) : null;
        if (!wh) return priority;
        const W = Array.isArray(wh.workers) ? wh.workers.length : 0;
        const food = (wh.getResourceAmount('fried_fish') || 0) + (wh.getResourceAmount('fried_meat') || 0);
        const water = wh.getResourceAmount('drinking_water') || 0;
        const pt = task.productType;
        if (food < W) {
            priority += 280 + Math.max(0, W - food) * 140;
        }
        if (water < W) {
            priority += 320 + Math.max(0, W - water) * 220;
        }
        if (pt === 'drinking_water' && water < W) {
            priority += 1100;
        }
        if ((pt === 'fried_fish' || pt === 'fried_meat') && food < W) {
            priority += 450;
        }
        return priority;
    }

    calculateCollectMeatFromHunterPriority(task) {
        let priority = 0;
        const sourceBuilding = buildings.find(b => b.id === task.sourceId);
        if (sourceBuilding && (sourceBuilding.type === 'hunter_hut' || sourceBuilding.type === 'butcher_shop')) {
            const cap = sourceBuilding.getStorageCapacity('meat');
            const amt = sourceBuilding.getResourceAmount('meat');
            const fillRatio = cap > 0 ? amt / cap : 0;
            priority += fillRatio * 200;
            const workerIdle =
                (sourceBuilding.type === 'hunter_hut' &&
                    sourceBuilding.hunter &&
                    (sourceBuilding.hunter.state === 'idle' || sourceBuilding.hunter.state === 'preparing')) ||
                (sourceBuilding.type === 'butcher_shop' &&
                    sourceBuilding.butcher &&
                    (sourceBuilding.butcher.state === 'idle' || sourceBuilding.butcher.state === 'preparing'));
            if (sourceBuilding.isStorageFull('meat') && workerIdle) {
                priority += 150;
            }
            const freeMeatDest = this.getMaxWarehouseFreeForCollect('meat');
            const freeHidesDest = this.getMaxWarehouseFreeForCollect('hides');
            if (freeMeatDest < 1) {
                priority -= 2200;
            } else {
                priority += Math.min(freeMeatDest, 12) * 18;
                if (freeHidesDest < 1 && amt >= 1) {
                    priority += 420;
                }
            }
        }
        return priority;
    }

    calculateCollectHidesFromHunterPriority(task) {
        let priority = 0;
        const sourceBuilding = buildings.find(b => b.id === task.sourceId);
        if (sourceBuilding && (sourceBuilding.type === 'hunter_hut' || sourceBuilding.type === 'butcher_shop')) {
            const cap = sourceBuilding.getStorageCapacity('hides');
            const amt = sourceBuilding.getResourceAmount('hides');
            const fillRatio = cap > 0 ? amt / cap : 0;
            priority += fillRatio * 200;
            const workerIdle =
                (sourceBuilding.type === 'hunter_hut' &&
                    sourceBuilding.hunter &&
                    (sourceBuilding.hunter.state === 'idle' || sourceBuilding.hunter.state === 'preparing')) ||
                (sourceBuilding.type === 'butcher_shop' &&
                    sourceBuilding.butcher &&
                    (sourceBuilding.butcher.state === 'idle' || sourceBuilding.butcher.state === 'preparing'));
            if (sourceBuilding.isStorageFull('hides') && workerIdle) {
                priority += 150;
            }
            const freeHidesDest = this.getMaxWarehouseFreeForCollect('hides');
            const freeMeatDest = this.getMaxWarehouseFreeForCollect('meat');
            if (freeHidesDest < 1) {
                priority -= 2200;
            } else {
                priority += Math.min(freeHidesDest, 12) * 18;
                if (freeMeatDest < 1 && amt >= 1) {
                    priority += 420;
                }
            }
        }
        return priority;
    }

    getTotalProductInRegion(productType) {
        const sk = storageKeyFromCollectTaskProductType(productType);
        let total = 0;

        warehouses.forEach((warehouse) => {
            total += warehouse.getResourceAmount(sk) || 0;
        });

        carpenterShops.forEach((shop) => {
            total += shop.getResourceAmount(sk) || 0;
        });

        return total;
    }

// НОВЫЙ МЕТОД: общее количество всей продукции
    getTotalAllProductsInRegion() {
        const productTypes = ['tables', 'chairs', 'stools'];
        let total = 0;

        productTypes.forEach(type => {
            warehouses.forEach(warehouse => {
                total += warehouse.getResourceAmount(type) || 0;
            });
            carpenterShops.forEach(shop => {
                total += shop.getResourceAmount(type) || 0;
            });
        });

        return total;
    }

// Целевые соотношения продукции (должны совпадать с CarpenterShop: 3 таб→1 стул, 2 стула→1 стол)
    getTargetProductRatio(productType) {
        const targetRatios = {
            table: 1 / 9,
            chair: 2 / 9,
            stool: 6 / 9,
            furniture: 0.5,
            wooden_tableware: 0.5,
        };
        return targetRatios[productType] || 0.33;
    }

    calculateCollectProductPriority(task) {
        let priority = 0;
        const sourceBuilding = buildings.find(b => b.id === task.sourceId);
        const isCarpenter = sourceBuilding && (sourceBuilding.type === 'carpenter_shop' || sourceBuilding.type === 'carpenter_shop_v2');

        if (isCarpenter) {
            const sk = storageKeyFromCollectTaskProductType(task.productType);
            const productAmount = sourceBuilding.getResourceAmount(sk);
            const productCapacity = sourceBuilding.getStorageCapacity(sk);
            const fillRatio = productCapacity > 0 ? productAmount / productCapacity : 0;

            // Базовый приоритет значительно ниже чем у снабжения
            priority += fillRatio * 200; // было 350

            // КРИТИЧЕСКАЯ СИТУАЦИЯ: блокировка производства из-за переполнения
            if (sourceBuilding.isStorageFull(sk)) {
                priority += 300; // было 400

                // Проверяем, действительно ли это блокирует производство
                const hasMaterials = sourceBuilding.getResourceAmount('wood') > 0 &&
                    sourceBuilding.getResourceAmount('planks') > 0;
                if (hasMaterials && sourceBuilding.carpenter.state === 'idle') {
                    priority += 200; // Дополнительный бонус за реальную блокировку
                    //console.log(`⚠️ Внимание: Столярная ${sourceBuilding.id.substr(0,6)} заблокирована из-за переполнения ${task.productType}`);
                }
            }

            // Учитываем общее количество этой продукции в экономике
            const totalProductInRegion = this.getTotalProductInRegion(task.productType);

            // Если продукции очень мало в целом - немного повышаем приоритет
            if (totalProductInRegion === 0) {
                priority += 150;
            } else if (totalProductInRegion < 3) {
                priority += 80;
            }

            // ШТРАФ за избыток продукции
            const totalAllProducts =
                sourceBuilding.type === 'carpenter_shop_v2'
                    ? this.getTotalProductInRegion('furniture') + this.getTotalProductInRegion('wooden_tableware')
                    : this.getTotalAllProductsInRegion();
            if (totalAllProducts > 0) {
                const productRatio = totalProductInRegion / totalAllProducts;
                const targetRatio = this.getTargetProductRatio(task.productType);

                // Если продукции больше чем нужно - снижаем приоритет
                if (productRatio > targetRatio * 1.5) {
                    priority -= 200;
                    //console.log(`📉 Понижен приоритет сбора ${task.productType}: избыток продукции`);
                }
            }
        } else if (sourceBuilding && sourceBuilding.type === 'pottery_shop') {
            const storageKey = task.productType + 's';
            const productAmount = sourceBuilding.getResourceAmount(storageKey);
            const productCapacity = sourceBuilding.getStorageCapacity(storageKey);
            const fillRatio = productCapacity > 0 ? productAmount / productCapacity : 0;
            priority += fillRatio * 200;

            if (sourceBuilding.isStorageFull(storageKey)) {
                priority += 300;
                const hasClay = sourceBuilding.getResourceAmount('clay') > 0;
                if (hasClay && sourceBuilding.potter && sourceBuilding.potter.state === 'idle') {
                    priority += 200;
                }
            }
        }

        return Math.max(0, priority);
    }

    distributeTasks() {
        if (this.tasks.size === 0 || warehouses.length === 0) return;

        this.syncAssignedTasks();

        if (gameTime - this.lastPriorityUpdate > 3000) {
            this.updateTaskPriorities();
            this.lastPriorityUpdate = gameTime;
        }

        const pendingTasks = Array.from(this.tasks.values())
            .filter(task => task.status === 'pending')
            .sort((a, b) => b.priority - a.priority);

        pendingTasks.forEach(task => {
            const bestWarehouse = this.findBestWarehouseForTask(task);
            if (bestWarehouse) {
                this.assignTaskToWarehouse(task, bestWarehouse);
            }
        });
    }

    assignTaskToWarehouse(task, warehouse) {
        // Проверяем статус задачи
        if (task.status !== 'pending') {
            //console.log(`⚠️ Пропускаем назначение задачи ${task.id} - статус: ${task.status}`);
            return;
        }

        if (task.assignedWarehouse && task.assignedWarehouse !== warehouse.id) {
            //console.log(`🔄 Задача ${task.id} уже назначена другому складу, переназначаем...`);
            this.assignedTasks.delete(task.id);
        }

        task.assignToWarehouse(warehouse.id);

        // Проверяем, нет ли уже такой задачи в очереди склада
        const existingTaskIndex = warehouse.taskQueue.findIndex(t => t.id === task.id);
        if (existingTaskIndex !== -1) {
            //console.log(`⚠️ Задача ${task.id} уже в очереди склада, заменяем...`);
            warehouse.taskQueue.splice(existingTaskIndex, 1);
        }

        warehouse.addTask(task);
        this.assignedTasks.set(task.id, warehouse.id);

        //console.log(`✅ Задача ${task.id} назначена складу ${warehouse.id}, приоритет: ${Math.round(task.priority)}`);
        warehouse.sortTaskQueue();
    }

    findBestWarehouseForTask(task) {
        let bestWarehouse = null;
        let bestScore = -Infinity;

        if (task.type === 'deliver_food_tavern') {
            const pt = task.productType;
            if (pt !== 'fish' && pt !== 'meat' && pt !== 'water') {
                return null;
            }
            const withStock = warehouses.filter(
                (w) => w.getStorageCapacity(pt) > 0 && w.getResourceAmount(pt) > 0
            );
            if (withStock.length === 0) {
                return null;
            }
            const groceryWithStock = withStock.filter((w) => w._isGroceryWarehouse && w._isGroceryWarehouse());
            const pool = groceryWithStock.length > 0 ? groceryWithStock : withStock;
            pool.forEach((warehouse) => {
                if (this.hasSimilarTask(warehouse, task)) {
                    return;
                }
                if (!warehouse.canStoreResourceForTask(task)) {
                    return;
                }
                const score = this.calculateWarehouseScore(warehouse, task);
                if (score > bestScore) {
                    bestScore = score;
                    bestWarehouse = warehouse;
                }
            });
            return bestWarehouse;
        }

        if (task.type === 'collect_staff_provision') {
            const pt = task.productType;
            if (pt !== 'fried_fish' && pt !== 'fried_meat' && pt !== 'drinking_water') {
                return null;
            }
            const targetWh = warehouses.find((w) => w.id === task.targetId);
            if (!targetWh || !targetWh.canStoreResourceForTask(task)) {
                return null;
            }
            const src = buildings.find((b) => b.id === task.sourceId);
            if (!src || src.type !== 'tavern' || (src.getResourceAmount(pt) || 0) < 1) {
                return null;
            }
            if (this.hasSimilarTask(targetWh, task)) {
                return null;
            }
            return targetWh;
        }

        warehouses.forEach(warehouse => {
            if (this.hasSimilarTask(warehouse, task)) {
                return;
            }

            // Проверяем, может ли склад хранить нужный ресурс
            if (!warehouse.canStoreResourceForTask(task)) {
                return;
            }

            if ((task.type === 'deliver_wood' || task.type === 'deliver_wood_carpenter' || task.type === 'deliver_wood_tavern') &&
                warehouse.getResourceAmount('wood') <= 0) {
                return;
            }

            if (task.type === 'deliver_wheat' && warehouse.getResourceAmount('wheat') <= 0) {
                return;
            }

            if (task.type === 'deliver_flour_bakery' && warehouse.getResourceAmount('flour') <= 0) {
                return;
            }

            if (task.type === 'deliver_water_bakery' && warehouse.getResourceAmount('water') <= 0) {
                return;
            }

            if (task.type === 'deliver_wood_charcoal_hut' && warehouse.getResourceAmount('wood') <= 0) {
                return;
            }

            if (task.type === 'deliver_copper_smeltery' && warehouse.getResourceAmount('copper') <= 0) {
                return;
            }

            if (task.type === 'deliver_coal_smeltery' && warehouse.getResourceAmount('coal') <= 0) {
                return;
            }

            if (task.type === 'deliver_tin_smeltery' && warehouse.getResourceAmount('tin') <= 0) {
                return;
            }

            if (task.type === 'deliver_coal_tin_smeltery' && warehouse.getResourceAmount('coal') <= 0) {
                return;
            }

            if (task.type === 'deliver_tin_ingot_bronze_smeltery' && warehouse.getResourceAmount('tin_ingot') <= 0) {
                return;
            }

            if (task.type === 'deliver_copper_ingot_bronze_smeltery' && warehouse.getResourceAmount('copper_ingot') <= 0) {
                return;
            }

            if (task.type === 'deliver_coal_bronze_smeltery' && warehouse.getResourceAmount('coal') <= 0) {
                return;
            }

            if (task.type === 'deliver_bronze_ingot_bronze_forge' && warehouse.getResourceAmount('bronze_ingot') <= 0) {
                return;
            }

            if (task.type === 'deliver_coal_bronze_forge' && warehouse.getResourceAmount('coal') <= 0) {
                return;
            }

            if (task.type === 'deliver_tin_ingot_boilermaker_hut' && warehouse.getResourceAmount('tin_ingot') <= 0) {
                return;
            }

            if (task.type === 'deliver_copper_ingot_boilermaker_hut' && warehouse.getResourceAmount('copper_ingot') <= 0) {
                return;
            }

            if (task.type === 'deliver_coal_boilermaker_hut' && warehouse.getResourceAmount('coal') <= 0) {
                return;
            }

            if (task.type === 'deliver_wheat_pig_farm' && warehouse.getResourceAmount('wheat') <= 0) {
                return;
            }

            if (task.type === 'deliver_water_pig_farm' && warehouse.getResourceAmount('water') <= 0) {
                return;
            }

            if (task.type === 'deliver_pig_butcher_shop' && warehouse.getResourceAmount('pig') <= 0) {
                return;
            }

            if (task.type === 'deliver_meat_sausage_factory' && warehouse.getResourceAmount('meat') <= 0) {
                return;
            }

            if (task.type === 'deliver_hides_tannery' && warehouse.getResourceAmount('hides') <= 0) {
                return;
            }

            if (task.type === 'deliver_flax_spinning_workshop' && warehouse.getResourceAmount('flax') <= 0) {
                return;
            }

            if (task.type === 'deliver_wood_paper_factory' && warehouse.getResourceAmount('wood') <= 0) {
                return;
            }

            if (task.type === 'deliver_paper_book_workshop' && warehouse.getResourceAmount('paper') <= 0) {
                return;
            }

            if (task.type === 'deliver_work_tools_book_workshop' && warehouse.getResourceAmount('work_tools') <= 0) {
                return;
            }

            if (task.type === 'deliver_leather_armor_workshop' && warehouse.getResourceAmount('leather') <= 0) {
                return;
            }

            if (task.type === 'deliver_linen_thread_armor_workshop' && warehouse.getResourceAmount('linen_thread') <= 0) {
                return;
            }

            if (task.type === 'deliver_work_tools_armor_workshop' && warehouse.getResourceAmount('work_tools') <= 0) {
                return;
            }

            if (task.type === 'deliver_wood_bronze_weapons_workshop' && warehouse.getResourceAmount('wood') <= 0) {
                return;
            }
            if (task.type === 'deliver_leather_bronze_weapons_workshop' && warehouse.getResourceAmount('leather') <= 0) {
                return;
            }
            if (task.type === 'deliver_linen_thread_bronze_weapons_workshop' && warehouse.getResourceAmount('linen_thread') <= 0) {
                return;
            }
            if (task.type === 'deliver_bronze_weapon_blank_bronze_weapons_workshop' &&
                warehouse.getResourceAmount('bronze_weapon_blank') <= 0) {
                return;
            }

            if (task.type === 'deliver_planks_carpenter' && warehouse.getResourceAmount('planks') <= 0) {
                return;
            }

            if (task.type === 'deliver_clay_pottery' && warehouse.getResourceAmount('clay') <= 0) {
                return;
            }

            if (task.type === 'deliver_universal_material') {
                const mat = task.productType || null;
                if (!mat) return;
                if (warehouse.getResourceAmount(mat) <= 0) return;
            }

            if (task.type === 'deliver_build_material') {
                const mat = task.productType || null;
                if (!mat) return;
                if (warehouse.getResourceAmount(mat) <= 0) return;
            }

            const score = this.calculateWarehouseScore(warehouse, task);
            if (score > bestScore) {
                bestScore = score;
                bestWarehouse = warehouse;
            }
        });

        return bestWarehouse;
    }

    hasSimilarTask(warehouse, task) {
        return warehouse.taskQueue.some((existingTask) => {
            if (existingTask.type !== task.type) return false;
            if (existingTask.targetId !== task.targetId) return false;
            if (existingTask.sourceId !== task.sourceId) return false;
            const ep = existingTask.productType != null ? existingTask.productType : '';
            const tp = task.productType != null ? task.productType : '';
            return ep === tp;
        });
    }

    calculateWarehouseScore(warehouse, task) {
        let score = task.priority; // Основной фактор - приоритет задачи

        const distance = warehouse.position.distanceTo(task.position);
        score += 600 / (distance + 1);

        const freeWorkers = warehouse.workers.filter(w => w.state === 'idle').length;
        score += freeWorkers * 40;

        const queueLength = warehouse.taskQueue.length;
        score -= queueLength * 8;

        // ОСОБАЯ ЛОГИКА для задач СНАБЖЕНИЯ: проверяем наличие ресурсов
        if ((task.type === 'deliver_wood' || task.type === 'deliver_wood_carpenter' || task.type === 'deliver_wood_tavern') &&
            warehouse.getResourceAmount('wood') <= 0) {
            // Для задач снабжения отсутствие ресурсов - КРИТИЧЕСКАЯ проблема
            score = 0;
            //console.log(`❌ Склад ${warehouse.id.substr(0,6)} не может выполнить задачу снабжения - нет дерева!`);
        } else if (task.type === 'deliver_wheat' && warehouse.getResourceAmount('wheat') <= 0) {
            score = 0;
        } else if (task.type === 'deliver_flour_bakery' && warehouse.getResourceAmount('flour') <= 0) {
            score = 0;
        } else if (task.type === 'deliver_water_bakery' && warehouse.getResourceAmount('water') <= 0) {
            score = 0;
        } else if (task.type === 'deliver_wood_charcoal_hut' && warehouse.getResourceAmount('wood') <= 0) {
            score = 0;
        } else if (task.type === 'deliver_copper_smeltery' && warehouse.getResourceAmount('copper') <= 0) {
            score = 0;
        } else if (task.type === 'deliver_coal_smeltery' && warehouse.getResourceAmount('coal') <= 0) {
            score = 0;
        } else if (task.type === 'deliver_tin_smeltery' && warehouse.getResourceAmount('tin') <= 0) {
            score = 0;
        } else if (task.type === 'deliver_coal_tin_smeltery' && warehouse.getResourceAmount('coal') <= 0) {
            score = 0;
        } else if (task.type === 'deliver_tin_ingot_bronze_smeltery' && warehouse.getResourceAmount('tin_ingot') <= 0) {
            score = 0;
        } else if (task.type === 'deliver_copper_ingot_bronze_smeltery' && warehouse.getResourceAmount('copper_ingot') <= 0) {
            score = 0;
        } else if (task.type === 'deliver_coal_bronze_smeltery' && warehouse.getResourceAmount('coal') <= 0) {
            score = 0;
        } else if (task.type === 'deliver_bronze_ingot_bronze_forge' && warehouse.getResourceAmount('bronze_ingot') <= 0) {
            score = 0;
        } else if (task.type === 'deliver_coal_bronze_forge' && warehouse.getResourceAmount('coal') <= 0) {
            score = 0;
        } else if (task.type === 'deliver_tin_ingot_boilermaker_hut' && warehouse.getResourceAmount('tin_ingot') <= 0) {
            score = 0;
        } else if (task.type === 'deliver_copper_ingot_boilermaker_hut' && warehouse.getResourceAmount('copper_ingot') <= 0) {
            score = 0;
        } else if (task.type === 'deliver_coal_boilermaker_hut' && warehouse.getResourceAmount('coal') <= 0) {
            score = 0;
        } else if (task.type === 'deliver_wheat_pig_farm' && warehouse.getResourceAmount('wheat') <= 0) {
            score = 0;
        } else if (task.type === 'deliver_water_pig_farm' && warehouse.getResourceAmount('water') <= 0) {
            score = 0;
        } else if (task.type === 'deliver_pig_butcher_shop' && warehouse.getResourceAmount('pig') <= 0) {
            score = 0;
        } else if (task.type === 'deliver_meat_sausage_factory' && warehouse.getResourceAmount('meat') <= 0) {
            score = 0;
        } else if (task.type === 'deliver_hides_tannery' && warehouse.getResourceAmount('hides') <= 0) {
            score = 0;
        } else if (task.type === 'deliver_flax_spinning_workshop' && warehouse.getResourceAmount('flax') <= 0) {
            score = 0;
        } else if (task.type === 'deliver_wood_paper_factory' && warehouse.getResourceAmount('wood') <= 0) {
            score = 0;
        } else if (task.type === 'deliver_paper_book_workshop' && warehouse.getResourceAmount('paper') <= 0) {
            score = 0;
        } else if (task.type === 'deliver_work_tools_book_workshop' && warehouse.getResourceAmount('work_tools') <= 0) {
            score = 0;
        } else if (task.type === 'deliver_leather_armor_workshop' && warehouse.getResourceAmount('leather') <= 0) {
            score = 0;
        } else if (task.type === 'deliver_linen_thread_armor_workshop' && warehouse.getResourceAmount('linen_thread') <= 0) {
            score = 0;
        } else if (task.type === 'deliver_work_tools_armor_workshop' && warehouse.getResourceAmount('work_tools') <= 0) {
            score = 0;
        } else if (task.type === 'deliver_wood_bronze_weapons_workshop' && warehouse.getResourceAmount('wood') <= 0) {
            score = 0;
        } else if (task.type === 'deliver_leather_bronze_weapons_workshop' && warehouse.getResourceAmount('leather') <= 0) {
            score = 0;
        } else if (task.type === 'deliver_linen_thread_bronze_weapons_workshop' && warehouse.getResourceAmount('linen_thread') <= 0) {
            score = 0;
        } else if (task.type === 'deliver_bronze_weapon_blank_bronze_weapons_workshop' &&
            warehouse.getResourceAmount('bronze_weapon_blank') <= 0) {
            score = 0;
        } else if (task.type === 'deliver_planks_carpenter' && warehouse.getResourceAmount('planks') <= 0) {
            score = 0;
            //console.log(`❌ Склад ${warehouse.id.substr(0,6)} не может выполнить задачу снабжения - нет досок!`);
        } else if (task.type === 'deliver_clay_pottery' && warehouse.getResourceAmount('clay') <= 0) {
            score = 0;
        } else if (task.type === 'deliver_universal_material') {
            const pt = task.productType;
            if (!pt || warehouse.getResourceAmount(pt) <= 0) {
                score = 0;
            } else {
                score += warehouse.getResourceAmount(pt) * 30;
            }
        } else if (task.type === 'deliver_food_tavern') {
            const pt = task.productType;
            if (!pt || warehouse.getResourceAmount(pt) <= 0) {
                score = 0;
            } else {
                score += warehouse.getResourceAmount(pt) * 30;
            }
        } else if (task.type === 'deliver_build_material') {
            const mat = task.productType || null;
            if (!mat || warehouse.getResourceAmount(mat) <= 0) {
                score = 0;
            }
        } else {
            // Бонус за наличие ресурсов для задач снабжения
            if (task.type === 'deliver_wood' || task.type === 'deliver_wood_carpenter' || task.type === 'deliver_wood_tavern') {
                const woodAmount = warehouse.getResourceAmount('wood');
                score += woodAmount * 30; // Увеличенный бонус
            } else if (task.type === 'deliver_wheat') {
                score += warehouse.getResourceAmount('wheat') * 30;
            } else if (task.type === 'deliver_flour_bakery') {
                score += warehouse.getResourceAmount('flour') * 30;
            } else if (task.type === 'deliver_water_bakery') {
                score += warehouse.getResourceAmount('water') * 30;
            } else if (task.type === 'deliver_wood_charcoal_hut') {
                score += warehouse.getResourceAmount('wood') * 30;
            } else if (task.type === 'deliver_copper_smeltery') {
                score += warehouse.getResourceAmount('copper') * 30;
            } else if (task.type === 'deliver_coal_smeltery' ||
                task.type === 'deliver_coal_tin_smeltery' ||
                task.type === 'deliver_coal_bronze_smeltery' ||
                task.type === 'deliver_coal_bronze_forge' ||
                task.type === 'deliver_coal_boilermaker_hut') {
                score += warehouse.getResourceAmount('coal') * 30;
            } else if (task.type === 'deliver_bronze_ingot_bronze_forge') {
                score += warehouse.getResourceAmount('bronze_ingot') * 30;
            } else if (task.type === 'deliver_tin_smeltery') {
                score += warehouse.getResourceAmount('tin') * 30;
            } else if (task.type === 'deliver_tin_ingot_bronze_smeltery') {
                score += warehouse.getResourceAmount('tin_ingot') * 30;
            } else if (task.type === 'deliver_copper_ingot_bronze_smeltery' ||
                task.type === 'deliver_copper_ingot_boilermaker_hut') {
                score += warehouse.getResourceAmount('copper_ingot') * 30;
            } else if (task.type === 'deliver_tin_ingot_boilermaker_hut') {
                score += warehouse.getResourceAmount('tin_ingot') * 30;
            } else if (task.type === 'deliver_wheat_pig_farm') {
                score += warehouse.getResourceAmount('wheat') * 30;
            } else if (task.type === 'deliver_water_pig_farm') {
                score += warehouse.getResourceAmount('water') * 30;
            } else if (task.type === 'deliver_pig_butcher_shop') {
                score += warehouse.getResourceAmount('pig') * 30;
            } else if (task.type === 'deliver_meat_sausage_factory') {
                score += warehouse.getResourceAmount('meat') * 30;
            } else if (task.type === 'deliver_hides_tannery') {
                score += warehouse.getResourceAmount('hides') * 30;
            } else if (task.type === 'deliver_flax_spinning_workshop') {
                score += warehouse.getResourceAmount('flax') * 30;
            } else if (task.type === 'deliver_wood_paper_factory') {
                score += warehouse.getResourceAmount('wood') * 30;
            } else if (task.type === 'deliver_paper_book_workshop') {
                score += warehouse.getResourceAmount('paper') * 30;
            } else if (task.type === 'deliver_work_tools_book_workshop') {
                score += warehouse.getResourceAmount('work_tools') * 30;
            } else if (task.type === 'deliver_leather_armor_workshop') {
                score += warehouse.getResourceAmount('leather') * 30;
            } else if (task.type === 'deliver_linen_thread_armor_workshop') {
                score += warehouse.getResourceAmount('linen_thread') * 30;
            } else if (task.type === 'deliver_work_tools_armor_workshop') {
                score += warehouse.getResourceAmount('work_tools') * 30;
            } else if (task.type === 'deliver_wood_bronze_weapons_workshop') {
                score += warehouse.getResourceAmount('wood') * 30;
            } else if (task.type === 'deliver_leather_bronze_weapons_workshop') {
                score += warehouse.getResourceAmount('leather') * 30;
            } else if (task.type === 'deliver_linen_thread_bronze_weapons_workshop') {
                score += warehouse.getResourceAmount('linen_thread') * 30;
            } else if (task.type === 'deliver_bronze_weapon_blank_bronze_weapons_workshop') {
                score += warehouse.getResourceAmount('bronze_weapon_blank') * 30;
            } else if (task.type === 'deliver_planks_carpenter') {
                const plankAmount = warehouse.getResourceAmount('planks');
                score += plankAmount * 30; // Увеличенный бонус
            } else if (task.type === 'deliver_clay_pottery') {
                score += warehouse.getResourceAmount('clay') * 30;
            } else if (task.type === 'deliver_build_material') {
                const mat = task.productType || null;
                if (mat) score += warehouse.getResourceAmount(mat) * 30;
            }
        }

        // Бонус за специализацию склада
        score += warehouse.getTaskSuitabilityBonus(task);

        return score;
    }

    removeTask(taskId) {
        const task = this.tasks.get(taskId);
        if (task) {
            this.taskKeys.delete(task.getKey());
            this.assignedTasks.delete(taskId);
            this.tasks.delete(taskId);
            //console.log('Задача удалена:', task.getDescription());
        }
    }

    completeTask(taskId) {
        const task = this.tasks.get(taskId);
        if (task) {
            this.assignedTasks.delete(taskId);
            task.complete();
            this.removeTask(taskId);
        }
    }

    getTaskCount() {
        return this.tasks.size;
    }

    getPendingTaskCount() {
        return Array.from(this.tasks.values()).filter(task => task.status === 'pending').length;
    }

    getAssignedTaskCount() {
        return Array.from(this.tasks.values()).filter(task => task.status === 'assigned').length;
    }

    getInProgressTaskCount() {
        return Array.from(this.tasks.values()).filter(task => task.status === 'in_progress').length;
    }

    /** Пересобрать taskKeys из tasks (после слияния задач доставки и т.п.). */
    rebuildTaskKeys() {
        this.taskKeys.clear();
        for (const t of this.tasks.values()) {
            if (!t) continue;
            this.taskKeys.add(t.getKey());
        }
    }

    getTasksInfo() {
        return Array.from(this.tasks.values()).map(task => ({
            id: task.id,
            description: task.getDescription(),
            priority: task.priority,
            status: task.status,
            assignedTo: task.assignedWarehouse ? task.assignedWarehouse.substr(0, 6) : 'none',
            worker: task.assignedWorkerId ? task.assignedWorkerId.substr(0, 6) : 'none'
        }));
    }

    getAssignmentInfo() {
        const info = {
            totalAssigned: this.assignedTasks.size,
            assignments: []
        };

        this.assignedTasks.forEach((warehouseId, taskId) => {
            const task = this.tasks.get(taskId);
            const warehouse = warehouses.find(w => w.id === warehouseId);
            const taskInQueue = warehouse ? warehouse.taskQueue.some(t => t.id === taskId) : false;

            info.assignments.push({
                taskId: taskId,
                taskDescription: task ? task.getDescription() : 'unknown',
                warehouseId: warehouseId,
                warehouseExists: !!warehouse,
                taskInQueue: taskInQueue,
                status: task ? task.status : 'unknown'
            });
        });

        return info;
    }

    validateTaskAssignment(taskId) {
        const task = this.tasks.get(taskId);
        if (!task || task.status !== 'assigned') return;

        const warehouseId = this.assignedTasks.get(taskId);
        const warehouse = warehouses.find(w => w.id === warehouseId);

        if (!warehouse) {
            //console.log(`❌ Склад для задачи ${taskId} не найден, возвращаем в ожидание`);
            task.status = 'pending';
            task.assignedWarehouse = null;
            this.assignedTasks.delete(taskId);
            return;
        }

        const taskInQueue = warehouse.taskQueue.some(t => t.id === taskId);
        if (!taskInQueue) {
            //console.log(`🔄 Задача ${taskId} не в очереди склада, перераспределяем`);
            task.status = 'pending';
            task.assignedWarehouse = null;
            this.assignedTasks.delete(taskId);

            const bestWarehouse = this.findBestWarehouseForTask(task);
            if (bestWarehouse) {
                this.assignTaskToWarehouse(task, bestWarehouse);
            }
        }
    }

    validateNoDuplicates() {
        const keys = new Set();
        let hasDuplicates = false;

        this.tasks.forEach(task => {
            const key = task.getKey();
            if (keys.has(key)) {
                //console.error('Найден дубликат задачи:', task.getDescription());
                hasDuplicates = true;
            }
            keys.add(key);
        });

        warehouses.forEach(warehouse => {
            const warehouseKeys = new Set();
            warehouse.taskQueue.forEach(task => {
                const key = task.getKey();
                if (warehouseKeys.has(key)) {
                    console.error('Дубликат в очереди склада:', task.getDescription());
                    hasDuplicates = true;
                }
                warehouseKeys.add(key);
            });
        });

        return !hasDuplicates;
    }

    /** Удалить из глобальной очереди и со складов задачи, связанные с этим зданием/стройплощадкой. */
    removeAllTasksReferencingBuilding(buildingId) {
        if (!buildingId) {
            return;
        }
        const toRemove = [];
        this.tasks.forEach((task, tid) => {
            if (!task) {
                return;
            }
            if (task.sourceId === buildingId || task.targetId === buildingId) {
                toRemove.push(tid);
            }
        });
        toRemove.forEach((tid) => this.removeTask(tid));

        if (Array.isArray(warehouses)) {
            warehouses.forEach((wh) => {
                if (!wh || !Array.isArray(wh.taskQueue)) {
                    return;
                }
                for (let i = wh.taskQueue.length - 1; i >= 0; i--) {
                    const t = wh.taskQueue[i];
                    if (!t) {
                        continue;
                    }
                    if (t.sourceId === buildingId || t.targetId === buildingId) {
                        if (typeof t.release === 'function') {
                            t.release();
                        }
                        wh.taskQueue.splice(i, 1);
                    }
                }
                if (Array.isArray(wh.workers)) {
                    wh.workers.forEach((wk) => {
                        if (!wk || !wk.currentTask) {
                            return;
                        }
                        const t = wk.currentTask;
                        if (t.sourceId === buildingId || t.targetId === buildingId) {
                            if (typeof t.release === 'function') {
                                t.release();
                            }
                            wk.currentTask = null;
                            wk.state = 'idle';
                        }
                    });
                }
            });
        }

        this.assignedTasks.forEach((_, tid) => {
            if (!this.tasks.has(tid)) {
                this.assignedTasks.delete(tid);
            }
        });
    }
}
