    // Базовый класс склада
    class Warehouse extends Building {
        constructor(position, warehouseType) {
            super(position, 'warehouse');
            this.warehouseType = warehouseType;
            this.workers = [];
            this.taskQueue = [];
            this.capacities = {...warehouseType.capacities};
            this.name = warehouseType.name;
            this.color = warehouseType.color;
            this.lastQueueSort = 0;
            this.lastStaffProvisionRequestTime = 0;
            this._ensureWarehouseWorkers();
        }

        /** Большой склад (по kind или по сигнатуре ёмкостей из сейва). */
        _isLargeWarehouseProfile() {
            const wt = this.warehouseType;
            if (!wt) return false;
            if (wt.kind === 'large') return true;
            const types = typeof CONFIG !== 'undefined' && CONFIG.WAREHOUSE_TYPES ? CONFIG.WAREHOUSE_TYPES : null;
            const L = types && types.LARGE;
            if (!L) return false;
            const c = wt.capacities || this.capacities || {};
            const Lc = L.capacities || {};
            return wt.name === L.name && c.wood === Lc.wood && c.planks === Lc.planks;
        }

        isLargeWarehouse() {
            return this._isLargeWarehouseProfile();
        }

        /** Сколько грузчиков должно быть по типу склада (из CONFIG; по умолчанию 1). */
        getExpectedWorkerCount() {
            const wt = this.warehouseType;
            if (!wt) return 1;
            const types = typeof CONFIG !== 'undefined' && CONFIG.WAREHOUSE_TYPES ? CONFIG.WAREHOUSE_TYPES : null;
            const L = types && types.LARGE;
            if (L && this._isLargeWarehouseProfile()) {
                const n = L.initialWorkers;
                if (typeof n === 'number' && Number.isFinite(n) && n >= 1) return Math.floor(n);
            }
            const iw = wt.initialWorkers;
            if (typeof iw === 'number' && Number.isFinite(iw) && iw >= 1) {
                return Math.floor(iw);
            }
            return 1;
        }

        /** У большого склада нет ячеек под жареную еду/питьевую воду (в т.ч. после загрузки старого сейва). */
        _syncLargeWarehouseProvisionCaps() {
            if (!this._isLargeWarehouseProfile() || !this.capacities) return;
            this.capacities.fried_fish = 0;
            this.capacities.fried_meat = 0;
            this.capacities.drinking_water = 0;
        }

        /** Добавляет грузчиков, если фактически их меньше нормы. */
        _ensureWarehouseWorkers() {
            this._syncLargeWarehouseProvisionCaps();
            if (!Array.isArray(this.workers)) this.workers = [];
            const want = this.getExpectedWorkerCount();
            while (this.workers.length < want) {
                this.addWorker();
            }
        }

        getStorageCapacity(type) {
            const w = Array.isArray(this.workers) ? this.workers.length : 0;
            if (type === 'fried_fish' || type === 'fried_meat' || type === 'drinking_water') {
                const base = this.capacities[type] || 0;
                if (this._isLargeWarehouseProfile()) {
                    return Math.max(0, base);
                }
                return Math.max(base, w);
            }
            return this.capacities[type] || 0;
        }

        /** Продовольственный склад: только мясо и рыба (без шкур). */
        _isGroceryWarehouse() {
            return !!(this.warehouseType && this.warehouseType.kind === 'grocery');
        }
        getFreeCapacity(type) {
            return this.getStorageCapacity(type) - this.getResourceAmount(type);
        }
        hasFreeCapacity(type, amount = 1) {
            return this.getFreeCapacity(type) >= amount;
        }
        addResource(type, amount) {
            if (this._isGroceryWarehouse() && type === 'hides') return 0;
            const cap = this.getStorageCapacity(type);
            if (cap <= 0 || amount <= 0) return 0;
            const current = this.getResourceAmount(type);
            const add = Math.max(0, Math.min(amount, cap - current));
            if (add <= 0) return 0;
            super.addResource(type, add);
            return add;
        }

        // Проверяет, может ли склад хранить ресурс для данной задачи
        canStoreResourceForTask(task) {
            // Доставка со склада: нужен тип ячейки и запас (см. GlobalTaskQueue), а не свободное место —
            // иначе полный склад глины/дерева/досок никогда не получал бы задачу отгрузки.
            if (task.type === 'deliver_wood' || task.type === 'deliver_wood_carpenter' || task.type === 'deliver_wood_tavern') {
                return this.getStorageCapacity('wood') > 0;
            } else if (task.type === 'deliver_wheat') {
                return this.getStorageCapacity('wheat') > 0;
            } else if (task.type === 'deliver_flour_bakery') {
                return this.getStorageCapacity('flour') > 0;
            } else if (task.type === 'deliver_water_bakery') {
                return this.getStorageCapacity('water') > 0;
            } else if (task.type === 'deliver_wheat_pig_farm') {
                return this.getStorageCapacity('wheat') > 0;
            } else if (task.type === 'deliver_water_pig_farm') {
                return this.getStorageCapacity('water') > 0;
            } else if (task.type === 'deliver_pig_butcher_shop') {
                return this.getStorageCapacity('pig') > 0;
            } else if (task.type === 'deliver_meat_sausage_factory') {
                return this.getStorageCapacity('meat') > 0;
            } else if (task.type === 'deliver_hides_tannery') {
                return this.getStorageCapacity('hides') > 0;
            } else if (task.type === 'deliver_flax_spinning_workshop') {
                return this.getStorageCapacity('flax') > 0;
            } else if (task.type === 'deliver_wood_paper_factory') {
                return this.getStorageCapacity('wood') > 0;
            } else if (task.type === 'deliver_paper_book_workshop') {
                return this.getStorageCapacity('paper') > 0;
            } else if (task.type === 'deliver_work_tools_book_workshop') {
                return this.getStorageCapacity('work_tools') > 0;
            } else if (task.type === 'deliver_leather_armor_workshop') {
                return this.getStorageCapacity('leather') > 0;
            } else if (task.type === 'deliver_linen_thread_armor_workshop') {
                return this.getStorageCapacity('linen_thread') > 0;
            } else if (task.type === 'deliver_work_tools_armor_workshop') {
                return this.getStorageCapacity('work_tools') > 0;
            } else if (task.type === 'deliver_wood_bronze_weapons_workshop') {
                return this.getStorageCapacity('wood') > 0;
            } else if (task.type === 'deliver_leather_bronze_weapons_workshop') {
                return this.getStorageCapacity('leather') > 0;
            } else if (task.type === 'deliver_linen_thread_bronze_weapons_workshop') {
                return this.getStorageCapacity('linen_thread') > 0;
            } else if (task.type === 'deliver_bronze_weapon_blank_bronze_weapons_workshop') {
                return this.getStorageCapacity('bronze_weapon_blank') > 0;
            } else if (task.type === 'deliver_wood_charcoal_hut') {
                return this.getStorageCapacity('wood') > 0;
            } else if (task.type === 'deliver_copper_smeltery') {
                return this.getStorageCapacity('copper') > 0;
            } else if (task.type === 'deliver_coal_smeltery' || task.type === 'deliver_coal_tin_smeltery') {
                return this.getStorageCapacity('coal') > 0;
            } else if (task.type === 'deliver_tin_smeltery') {
                return this.getStorageCapacity('tin') > 0;
            } else if (task.type === 'deliver_tin_ingot_bronze_smeltery') {
                return this.getStorageCapacity('tin_ingot') > 0;
            } else if (task.type === 'deliver_copper_ingot_bronze_smeltery') {
                return this.getStorageCapacity('copper_ingot') > 0;
            } else if (task.type === 'deliver_coal_bronze_smeltery' || task.type === 'deliver_coal_bronze_forge' || task.type === 'deliver_coal_boilermaker_hut') {
                return this.getStorageCapacity('coal') > 0;
            } else if (task.type === 'deliver_bronze_ingot_bronze_forge') {
                return this.getStorageCapacity('bronze_ingot') > 0;
            } else if (task.type === 'collect_bronze_weapon_blank') {
                return this.hasFreeCapacity('bronze_weapon_blank', 1);
            } else if (task.type === 'deliver_tin_ingot_boilermaker_hut') {
                return this.getStorageCapacity('tin_ingot') > 0;
            } else if (task.type === 'deliver_copper_ingot_boilermaker_hut') {
                return this.getStorageCapacity('copper_ingot') > 0;
            } else if (task.type === 'deliver_planks_carpenter') {
                return this.getStorageCapacity('planks') > 0;
            } else if (task.type === 'deliver_clay_pottery') {
                return this.getStorageCapacity('clay') > 0;
            } else if (task.type === 'deliver_food_tavern') {
                const pt = task.productType;
                if (pt !== 'fish' && pt !== 'meat' && pt !== 'water') return false;
                return this.getStorageCapacity(pt) > 0;
            } else if (task.type === 'deliver_universal_material') {
                const pt = task.productType;
                if (!pt) return false;
                return this.getStorageCapacity(pt) > 0;
            } else if (task.type === 'deliver_build_material') {
                // Стройматериалы возит грузчик дома строителя, не складской грузчик.
                return false;
            } else if (task.type === 'build_structure' || task.type === 'upgrade_structure') {
                // Строительство выполняет строитель, не склад.
                return false;
            } else if (task.type === 'collect_product') {
                const sk =
                    typeof collectProductStorageKey === 'function'
                        ? collectProductStorageKey(task)
                        : task.productType + 's';
                return this.hasFreeCapacity(sk, 1);
            } else if (task.type === 'collect_planks') {
                return this.hasFreeCapacity('planks', 1);
            } else if (task.type === 'collect_flour') {
                return this.hasFreeCapacity('flour', 1);
            } else if (task.type === 'collect_bread') {
                return this.hasFreeCapacity('bread', 1);
            } else if (task.type === 'collect_sausage') {
                return this.hasFreeCapacity('sausage', 1);
            } else if (task.type === 'collect_leather') {
                return this.hasFreeCapacity('leather', 1);
            } else if (task.type === 'collect_flax') {
                return this.hasFreeCapacity('flax', 1);
            } else if (task.type === 'collect_linen_thread') {
                return this.hasFreeCapacity('linen_thread', 1);
            } else if (task.type === 'collect_paper') {
                return this.hasFreeCapacity('paper', 1);
            } else if (task.type === 'collect_coal') {
                return this.hasFreeCapacity('coal', 1);
            } else if (task.type === 'collect_copper_ingot') {
                return this.hasFreeCapacity('copper_ingot', 1);
            } else if (task.type === 'collect_tin_ingot') {
                return this.hasFreeCapacity('tin_ingot', 1);
            } else if (task.type === 'collect_bronze_ingot') {
                return this.hasFreeCapacity('bronze_ingot', 1);
            } else if (task.type === 'collect_bronze_weapon_blank') {
                return this.hasFreeCapacity('bronze_weapon_blank', 1);
            } else if (task.type === 'collect_work_tools') {
                return this.hasFreeCapacity('work_tools', 1);
            } else if (task.type === 'collect_pig') {
                return this.hasFreeCapacity('pig', 1);
            } else if (task.type === 'collect_wood') {
                return this.hasFreeCapacity('wood', 1);
            } else if (task.type === 'collect_wood_oak') {
                return this.hasFreeCapacity('wood_oak', 1);
            } else if (task.type === 'collect_sand') {
                return this.hasFreeCapacity('sand', 1);
            } else if (task.type === 'collect_clay') {
                return this.hasFreeCapacity('clay', 1);
            } else if (task.type === 'collect_copper') {
                return this.hasFreeCapacity('copper', 1);
            } else if (task.type === 'collect_tin') {
                return this.hasFreeCapacity('tin', 1);
            } else if (task.type === 'collect_stone') {
                return this.hasFreeCapacity('stone', 1);
            } else if (task.type === 'collect_fish') {
                return this.hasFreeCapacity('fish', 1);
            } else if (task.type === 'collect_meat') {
                return this.hasFreeCapacity('meat', 1);
            } else if (task.type === 'collect_hides') {
                return this.hasFreeCapacity('hides', 1);
            } else if (task.type === 'collect_wheat') {
                return this.hasFreeCapacity('wheat', 1);
            } else if (task.type === 'collect_water') {
                return this.hasFreeCapacity('water', 1);
            } else if (task.type === 'collect_staff_provision') {
                if (task.targetId !== this.id) return false;
                const pt = task.productType;
                if (pt !== 'fried_fish' && pt !== 'fried_meat' && pt !== 'drinking_water') return false;
                return this.hasFreeCapacity(pt, 1);
            }
            return true;
        }

        // Бонус за специализацию склада
        getTaskSuitabilityBonus(task) {
            let bonus = 0;

            if (task.type === 'deliver_wood' || task.type === 'deliver_wood_carpenter' || task.type === 'deliver_wood_tavern') {
                if (this.getStorageCapacity('wood') > 0) {
                    // Бонус за свободное место для дерева
                    const freeWood = this.getStorageCapacity('wood') - this.getResourceAmount('wood');
                    bonus += freeWood * 5;
                }
            } else if (task.type === 'deliver_wheat') {
                if (this.getStorageCapacity('wheat') > 0) {
                    const freeWheat = this.getStorageCapacity('wheat') - this.getResourceAmount('wheat');
                    bonus += freeWheat * 5;
                }
            } else if (task.type === 'deliver_flour_bakery') {
                if (this.getStorageCapacity('flour') > 0) {
                    const freeFlour = this.getStorageCapacity('flour') - this.getResourceAmount('flour');
                    bonus += freeFlour * 5;
                }
            } else if (task.type === 'deliver_water_bakery') {
                if (this.getStorageCapacity('water') > 0) {
                    const freeWater = this.getStorageCapacity('water') - this.getResourceAmount('water');
                    bonus += freeWater * 5;
                }
            } else if (task.type === 'deliver_wheat_pig_farm') {
                if (this.getStorageCapacity('wheat') > 0) {
                    const freeWheat = this.getStorageCapacity('wheat') - this.getResourceAmount('wheat');
                    bonus += freeWheat * 5;
                }
            } else if (task.type === 'deliver_water_pig_farm') {
                if (this.getStorageCapacity('water') > 0) {
                    const freeWater = this.getStorageCapacity('water') - this.getResourceAmount('water');
                    bonus += freeWater * 5;
                }
            } else if (task.type === 'deliver_pig_butcher_shop') {
                if (this.getStorageCapacity('pig') > 0) {
                    const free = this.getStorageCapacity('pig') - this.getResourceAmount('pig');
                    bonus += free * 5;
                }
            } else if (task.type === 'deliver_meat_sausage_factory') {
                if (this.getStorageCapacity('meat') > 0) {
                    const free = this.getStorageCapacity('meat') - this.getResourceAmount('meat');
                    bonus += free * 5;
                }
            } else if (task.type === 'deliver_hides_tannery') {
                if (this.getStorageCapacity('hides') > 0) {
                    const free = this.getStorageCapacity('hides') - this.getResourceAmount('hides');
                    bonus += free * 5;
                }
            } else if (task.type === 'deliver_flax_spinning_workshop') {
                if (this.getStorageCapacity('flax') > 0) {
                    const free = this.getStorageCapacity('flax') - this.getResourceAmount('flax');
                    bonus += free * 5;
                }
            } else if (task.type === 'deliver_wood_paper_factory') {
                if (this.getStorageCapacity('wood') > 0) {
                    const free = this.getStorageCapacity('wood') - this.getResourceAmount('wood');
                    bonus += free * 5;
                }
            } else if (task.type === 'deliver_paper_book_workshop') {
                if (this.getStorageCapacity('paper') > 0) {
                    const free = this.getStorageCapacity('paper') - this.getResourceAmount('paper');
                    bonus += free * 5;
                }
            } else if (task.type === 'deliver_work_tools_book_workshop') {
                if (this.getStorageCapacity('work_tools') > 0) {
                    const free = this.getStorageCapacity('work_tools') - this.getResourceAmount('work_tools');
                    bonus += free * 5;
                }
            } else if (task.type === 'deliver_leather_armor_workshop') {
                if (this.getStorageCapacity('leather') > 0) {
                    const free = this.getStorageCapacity('leather') - this.getResourceAmount('leather');
                    bonus += free * 5;
                }
            } else if (task.type === 'deliver_linen_thread_armor_workshop') {
                if (this.getStorageCapacity('linen_thread') > 0) {
                    const free = this.getStorageCapacity('linen_thread') - this.getResourceAmount('linen_thread');
                    bonus += free * 5;
                }
            } else if (task.type === 'deliver_work_tools_armor_workshop') {
                if (this.getStorageCapacity('work_tools') > 0) {
                    const free = this.getStorageCapacity('work_tools') - this.getResourceAmount('work_tools');
                    bonus += free * 5;
                }
            } else if (task.type === 'deliver_wood_bronze_weapons_workshop') {
                if (this.getStorageCapacity('wood') > 0) {
                    const free = this.getStorageCapacity('wood') - this.getResourceAmount('wood');
                    bonus += free * 5;
                }
            } else if (task.type === 'deliver_leather_bronze_weapons_workshop') {
                if (this.getStorageCapacity('leather') > 0) {
                    const free = this.getStorageCapacity('leather') - this.getResourceAmount('leather');
                    bonus += free * 5;
                }
            } else if (task.type === 'deliver_linen_thread_bronze_weapons_workshop') {
                if (this.getStorageCapacity('linen_thread') > 0) {
                    const free = this.getStorageCapacity('linen_thread') - this.getResourceAmount('linen_thread');
                    bonus += free * 5;
                }
            } else if (task.type === 'deliver_bronze_weapon_blank_bronze_weapons_workshop') {
                if (this.getStorageCapacity('bronze_weapon_blank') > 0) {
                    const free =
                        this.getStorageCapacity('bronze_weapon_blank') - this.getResourceAmount('bronze_weapon_blank');
                    bonus += free * 5;
                }
            } else if (task.type === 'deliver_wood_charcoal_hut') {
                if (this.getStorageCapacity('wood') > 0) {
                    const freeWood = this.getStorageCapacity('wood') - this.getResourceAmount('wood');
                    bonus += freeWood * 5;
                }
            } else if (task.type === 'deliver_copper_smeltery') {
                if (this.getStorageCapacity('copper') > 0) {
                    const freeCu = this.getStorageCapacity('copper') - this.getResourceAmount('copper');
                    bonus += freeCu * 5;
                }
            } else if (task.type === 'deliver_coal_smeltery' || task.type === 'deliver_coal_tin_smeltery') {
                if (this.getStorageCapacity('coal') > 0) {
                    const freeCoal = this.getStorageCapacity('coal') - this.getResourceAmount('coal');
                    bonus += freeCoal * 5;
                }
            } else if (task.type === 'deliver_tin_smeltery') {
                if (this.getStorageCapacity('tin') > 0) {
                    const freeTin = this.getStorageCapacity('tin') - this.getResourceAmount('tin');
                    bonus += freeTin * 5;
                }
            } else if (task.type === 'deliver_tin_ingot_bronze_smeltery') {
                if (this.getStorageCapacity('tin_ingot') > 0) {
                    const free = this.getStorageCapacity('tin_ingot') - this.getResourceAmount('tin_ingot');
                    bonus += free * 5;
                }
            } else if (task.type === 'deliver_copper_ingot_bronze_smeltery') {
                if (this.getStorageCapacity('copper_ingot') > 0) {
                    const free = this.getStorageCapacity('copper_ingot') - this.getResourceAmount('copper_ingot');
                    bonus += free * 5;
                }
            } else if (task.type === 'deliver_coal_bronze_smeltery' || task.type === 'deliver_coal_bronze_forge' || task.type === 'deliver_coal_boilermaker_hut') {
                if (this.getStorageCapacity('coal') > 0) {
                    const freeCoal = this.getStorageCapacity('coal') - this.getResourceAmount('coal');
                    bonus += freeCoal * 5;
                }
            } else if (task.type === 'deliver_bronze_ingot_bronze_forge') {
                if (this.getStorageCapacity('bronze_ingot') > 0) {
                    const freeIng = this.getStorageCapacity('bronze_ingot') - this.getResourceAmount('bronze_ingot');
                    bonus += freeIng * 5;
                }
            } else if (task.type === 'deliver_tin_ingot_boilermaker_hut') {
                if (this.getStorageCapacity('tin_ingot') > 0) {
                    const free = this.getStorageCapacity('tin_ingot') - this.getResourceAmount('tin_ingot');
                    bonus += free * 5;
                }
            } else if (task.type === 'deliver_copper_ingot_boilermaker_hut') {
                if (this.getStorageCapacity('copper_ingot') > 0) {
                    const free = this.getStorageCapacity('copper_ingot') - this.getResourceAmount('copper_ingot');
                    bonus += free * 5;
                }
            } else if (task.type === 'deliver_planks_carpenter') {
                if (this.getStorageCapacity('planks') > 0) {
                    const freePlanks = this.getStorageCapacity('planks') - this.getResourceAmount('planks');
                    bonus += freePlanks * 5;
                }
            } else if (task.type === 'deliver_clay_pottery') {
                if (this.getStorageCapacity('clay') > 0) {
                    const freeClay = this.getStorageCapacity('clay') - this.getResourceAmount('clay');
                    bonus += freeClay * 5;
                }
            } else if (task.type === 'deliver_food_tavern') {
                const pt = task.productType;
                if ((pt === 'fish' || pt === 'meat' || pt === 'water') && this.getStorageCapacity(pt) > 0) {
                    bonus += this.getResourceAmount(pt) * 20;
                }
            } else if (task.type === 'deliver_universal_material') {
                const pt = task.productType;
                if (pt && this.getStorageCapacity(pt) > 0) {
                    bonus += this.getResourceAmount(pt) * 20;
                }
            } else if (task.type === 'collect_product') {
                const sk =
                    typeof collectProductStorageKey === 'function'
                        ? collectProductStorageKey(task)
                        : task.productType + 's';
                if (this.getStorageCapacity(sk) > 0) {
                    const freeSpace = this.getStorageCapacity(sk) - this.getResourceAmount(sk);
                    bonus += freeSpace * 3;
                }
            } else if (task.type === 'collect_wood') {
                const freeWood = this.getStorageCapacity('wood') - this.getResourceAmount('wood');
                bonus += Math.max(0, freeWood) * 4;
            } else if (task.type === 'collect_wood_oak') {
                const freeWoodOak = this.getStorageCapacity('wood_oak') - this.getResourceAmount('wood_oak');
                bonus += Math.max(0, freeWoodOak) * 4;
            } else if (task.type === 'collect_fish') {
                const freeFish = this.getStorageCapacity('fish') - this.getResourceAmount('fish');
                bonus += Math.max(0, freeFish) * 4;
            } else if (task.type === 'collect_meat') {
                const free = this.getStorageCapacity('meat') - this.getResourceAmount('meat');
                bonus += Math.max(0, free) * 4;
            } else if (task.type === 'collect_hides') {
                if (this._isGroceryWarehouse()) return bonus;
                const free = this.getStorageCapacity('hides') - this.getResourceAmount('hides');
                bonus += Math.max(0, free) * 4;
            } else if (task.type === 'collect_sand') {
                const freeSand = this.getStorageCapacity('sand') - this.getResourceAmount('sand');
                bonus += Math.max(0, freeSand) * 4;
            } else if (task.type === 'collect_clay') {
                const freeClay = this.getStorageCapacity('clay') - this.getResourceAmount('clay');
                bonus += Math.max(0, freeClay) * 4;
            } else if (task.type === 'collect_copper') {
                const freeC = this.getStorageCapacity('copper') - this.getResourceAmount('copper');
                bonus += Math.max(0, freeC) * 4;
            } else if (task.type === 'collect_tin') {
                const freeT = this.getStorageCapacity('tin') - this.getResourceAmount('tin');
                bonus += Math.max(0, freeT) * 4;
            } else if (task.type === 'collect_stone') {
                const freeStone = this.getStorageCapacity('stone') - this.getResourceAmount('stone');
                bonus += Math.max(0, freeStone) * 4;
            } else if (task.type === 'collect_wheat') {
                const freeWheat = this.getStorageCapacity('wheat') - this.getResourceAmount('wheat');
                bonus += Math.max(0, freeWheat) * 4;
            } else if (task.type === 'collect_flour') {
                const freeFlour = this.getStorageCapacity('flour') - this.getResourceAmount('flour');
                bonus += Math.max(0, freeFlour) * 4;
            } else if (task.type === 'collect_bread') {
                const freeBread = this.getStorageCapacity('bread') - this.getResourceAmount('bread');
                bonus += Math.max(0, freeBread) * 4;
            } else if (task.type === 'collect_sausage') {
                const freeSausage = this.getStorageCapacity('sausage') - this.getResourceAmount('sausage');
                bonus += Math.max(0, freeSausage) * 4;
            } else if (task.type === 'collect_leather') {
                const freeLeather = this.getStorageCapacity('leather') - this.getResourceAmount('leather');
                bonus += Math.max(0, freeLeather) * 4;
            } else if (task.type === 'collect_flax') {
                const freeFlax = this.getStorageCapacity('flax') - this.getResourceAmount('flax');
                bonus += Math.max(0, freeFlax) * 4;
            } else if (task.type === 'collect_linen_thread') {
                const freeLinen = this.getStorageCapacity('linen_thread') - this.getResourceAmount('linen_thread');
                bonus += Math.max(0, freeLinen) * 4;
            } else if (task.type === 'collect_paper') {
                const freePaper = this.getStorageCapacity('paper') - this.getResourceAmount('paper');
                bonus += Math.max(0, freePaper) * 4;
            } else if (task.type === 'collect_coal') {
                const freeCoal = this.getStorageCapacity('coal') - this.getResourceAmount('coal');
                bonus += Math.max(0, freeCoal) * 4;
            } else if (task.type === 'collect_copper_ingot') {
                const freeIng = this.getStorageCapacity('copper_ingot') - this.getResourceAmount('copper_ingot');
                bonus += Math.max(0, freeIng) * 4;
            } else if (task.type === 'collect_tin_ingot') {
                const freeIng = this.getStorageCapacity('tin_ingot') - this.getResourceAmount('tin_ingot');
                bonus += Math.max(0, freeIng) * 4;
            } else if (task.type === 'collect_bronze_ingot') {
                const freeIng = this.getStorageCapacity('bronze_ingot') - this.getResourceAmount('bronze_ingot');
                bonus += Math.max(0, freeIng) * 4;
            } else if (task.type === 'collect_bronze_weapon_blank') {
                const freeBlank = this.getStorageCapacity('bronze_weapon_blank') - this.getResourceAmount('bronze_weapon_blank');
                bonus += Math.max(0, freeBlank) * 4;
            } else if (task.type === 'collect_work_tools') {
                const free = this.getStorageCapacity('work_tools') - this.getResourceAmount('work_tools');
                bonus += Math.max(0, free) * 4;
            } else if (task.type === 'collect_pig') {
                const free = this.getStorageCapacity('pig') - this.getResourceAmount('pig');
                bonus += Math.max(0, free) * 4;
            } else if (task.type === 'collect_water') {
                const freeWater = this.getStorageCapacity('water') - this.getResourceAmount('water');
                bonus += Math.max(0, freeWater) * 4;
            }

            return bonus;
        }

        addTask(task) {
            // Проверяем, не выполняется ли задача уже
            if (task.status === 'in_progress') {
                console.log(`⚠️ Пропускаем добавление задачи ${task.id} - она уже выполняется`);
                return;
            }

            const existingTask = this.taskQueue.find(t => t.getKey() === task.getKey());
            if (existingTask) {
                console.warn('Попытка добавить дублирующую задачу в склад:', task.getDescription());
                return;
            }

            // Убедимся, что задача в правильном статусе
            if (task.status === 'pending' || task.status === 'assigned') {
                this.taskQueue.push(task);
                this.sortTaskQueue();
            }
        }

        addWorker() {
            this.workers.push(new Worker(this));
        }

        // Метод для сортировки очереди по приоритету
        sortTaskQueue() {
            this.taskQueue.sort((a, b) => b.priority - a.priority);
        }

        _findTavernWithStaffProvision(productType) {
            let best = null;
            let bestD = Infinity;
            if (typeof buildings === 'undefined' || !Array.isArray(buildings)) return null;
            for (const b of buildings) {
                if (!b || b.type !== 'tavern') continue;
                if ((b.getResourceAmount(productType) || 0) < 1) continue;
                const d = this.position.distanceTo(b.position);
                if (d < bestD) {
                    bestD = d;
                    best = b;
                }
            }
            return best;
        }

        _requestStaffProvisionsFromTavern() {
            const W = Array.isArray(this.workers) ? this.workers.length : 0;
            if (W < 1) return;
            const C = CONFIG.WORKER_NEEDS || {};
            const iv = C.REQUEST_PROVISION_INTERVAL || 14000;
            if (gameTime - this.lastStaffProvisionRequestTime < iv) return;
            const food =
                (this.getResourceAmount('fried_fish') || 0) + (this.getResourceAmount('fried_meat') || 0);
            const water = this.getResourceAmount('drinking_water') || 0;
            const needFood = food < W;
            const needWater = water < W;
            if (!needFood && !needWater) return;
            if (needWater && this.hasFreeCapacity('drinking_water', 1)) {
                const t = this._findTavernWithStaffProvision('drinking_water');
                if (
                    t &&
                    globalQueue.addTask(
                        new Task('collect_staff_provision', t.id, this.id, this.position, 0, 'drinking_water')
                    )
                ) {
                    this.lastStaffProvisionRequestTime = gameTime;
                    return;
                }
            }
            if (needFood && (this.hasFreeCapacity('fried_fish', 1) || this.hasFreeCapacity('fried_meat', 1))) {
                let t = this._findTavernWithStaffProvision('fried_fish');
                let pt = 'fried_fish';
                if (!t) {
                    t = this._findTavernWithStaffProvision('fried_meat');
                    pt = 'fried_meat';
                }
                if (t && this.hasFreeCapacity(pt, 1)) {
                    if (globalQueue.addTask(new Task('collect_staff_provision', t.id, this.id, this.position, 0, pt))) {
                        this.lastStaffProvisionRequestTime = gameTime;
                    }
                }
            }
        }

        update(deltaTime) {
            this._ensureWarehouseWorkers();
            this.workers.forEach(worker => worker.update(deltaTime));
            this._requestStaffProvisionsFromTavern();

            // Пересортировываем очередь каждые 2 секунды
            if (gameTime - this.lastQueueSort > 2000) {
                this.sortTaskQueue();
                this.lastQueueSort = gameTime;
            }

            // НОВАЯ ЛОГИКА: назначаем задачи только свободным работникам
            this.workers.forEach(worker => {
                if (worker.state === 'idle' && this.taskQueue.length > 0) {
                    // Ищем задачу, которая не выполняется другими работниками
                    for (let i = 0; i < this.taskQueue.length; i++) {
                        const task = this.taskQueue[i];

                        // ПРОВЕРКА: не выполняется ли задача уже кем-то
                        if (task.status === 'pending' || task.status === 'assigned') {
                            // Пытаемся назначить задачу
                            const assigned = worker.assignTask(task);
                            if (assigned) {
                                // Удаляем задачу из очереди склада
                                this.taskQueue.splice(i, 1);
                                break; // выходим после успешного назначения
                            }
                        } else if (task.status === 'in_progress') {
                            // Задача уже выполняется - удаляем из очереди склада
                            console.log(`🗑️ Удаляем задачу ${task.id} из очереди склада - она уже выполняется`);
                            this.taskQueue.splice(i, 1);
                            i--; // корректируем индекс после удаления
                        }
                    }
                }
            });
        }

        getQueueInfo() {
            return {
                id: this.id,
                tasksCount: this.taskQueue.length,
                freeWorkers: this.workers.filter(w => w.state === 'idle').length,
                totalWorkers: this.workers.length,
                tasks: this.taskQueue.map(task => ({
                    description: task.getDescription(),
                    priority: Math.round(task.priority),
                    status: task.status
                }))
            };
        }

        getWarehouseInfo() {
            const woodAmount = this.getResourceAmount('wood');
            const fishAmount = this.getResourceAmount('fish');
            const meatAmount = this.getResourceAmount('meat');
            const hidesAmount = this.getResourceAmount('hides');
            const sandAmount = this.getResourceAmount('sand');
            const clayAmount = this.getResourceAmount('clay');
            const copperAmount = this.getResourceAmount('copper');
            const stoneAmount = this.getResourceAmount('stone');
            const planksAmount = this.getResourceAmount('planks');
            const tablesAmount = this.getResourceAmount('tables');
            const chairsAmount = this.getResourceAmount('chairs');
            const stoolsAmount = this.getResourceAmount('stools');

            const totalCapacity = Object.values(this.capacities).reduce((sum, val) => sum + val, 0);
            const usedStorage = this.getUsedStorage();
            const freeStorage = totalCapacity - usedStorage;
            const storagePercentage = totalCapacity > 0 ? (usedStorage / totalCapacity) * 100 : 0;

            return {
                id: this.id,
                name: this.name,
                position: this.position,
                wood: woodAmount,
                fish: fishAmount,
                meat: meatAmount,
                hides: hidesAmount,
                sand: sandAmount,
                clay: clayAmount,
                copper: copperAmount,
                stone: stoneAmount,
                planks: planksAmount,
                tables: tablesAmount,
                chairs: chairsAmount,
                stools: stoolsAmount,
                usedStorage: usedStorage,
                freeStorage: freeStorage,
                totalStorage: totalCapacity,
                storagePercentage: storagePercentage,
                capacities: {...this.capacities},
                workers: {
                    total: this.workers.length,
                    free: this.workers.filter(w => w.state === 'idle').length
                },
                tasksInQueue: this.taskQueue.length
            };
        }

        draw(ctx) {
            if (typeof drawBuildingSprite === 'function' && drawBuildingSprite(ctx, this)) return;
            ctx.fillStyle = this.color;
            const ws = getBuildingPixelSize("warehouse"); ctx.fillRect(this.position.x - ws.w/2, this.position.y - ws.h/2, ws.w, ws.h);
            ctx.fillStyle = this.color + 'AA'; // Полупрозрачный
            ctx.fillRect(this.position.x - ws.w/2 + 5, this.position.y - ws.h/2 + 5, ws.w - 10, ws.h - 10);

            // Рисуем иконку склада
            ctx.fillStyle = 'white';
            ctx.font = '8px Arial';
            ctx.fillText(this.name.substr(0, 3), this.position.x - 8, this.position.y + 5);

            // Отображаем основные ресурсы
            ctx.fillStyle = 'white';
            ctx.font = '8px Arial';

            let yOffset = this.position.y - 35;
            const resources = [
                `Д: ${this.getResourceAmount('wood')}/${this.getStorageCapacity('wood')}`,
                `Дуб: ${this.getResourceAmount('wood_oak')}/${this.getStorageCapacity('wood_oak')}`,
                `Рыб: ${this.getResourceAmount('fish')}/${this.getStorageCapacity('fish')}`,
                `П: ${this.getResourceAmount('sand')}/${this.getStorageCapacity('sand')}`,
                `Гл: ${this.getResourceAmount('clay')}/${this.getStorageCapacity('clay')}`,
                `Км: ${this.getResourceAmount('stone')}/${this.getStorageCapacity('stone')}`,
                `До: ${this.getResourceAmount('planks')}/${this.getStorageCapacity('planks')}`
            ];

            resources.forEach(text => {
                ctx.fillText(text, this.position.x - 25, yOffset);
                yOffset += 10;
            });

            // Если есть мебель, показываем её
            if (this.getStorageCapacity('tables') > 0 || this.getStorageCapacity('chairs') > 0 || this.getStorageCapacity('stools') > 0) {
                yOffset += 5;
                const furniture = [
                    `Ст: ${this.getResourceAmount('tables')}/${this.getStorageCapacity('tables')}`,
                    `Ст: ${this.getResourceAmount('chairs')}/${this.getStorageCapacity('chairs')}`,
                    `Тб: ${this.getResourceAmount('stools')}/${this.getStorageCapacity('stools')}`
                ];

                furniture.forEach(text => {
                    ctx.fillText(text, this.position.x - 25, yOffset);
                    yOffset += 8;
                });
            }

            // Индикатор очереди задач
            ctx.fillStyle = this.taskQueue.length > 0 ? '#FF4444' : '#44FF44';
            ctx.beginPath();
            ctx.arc(this.position.x + 25, this.position.y - 25, 6, 0, Math.PI * 2);
            ctx.fill();
            ctx.fillStyle = 'white';
            ctx.font = '7px Arial';
            ctx.fillText(this.taskQueue.length, this.position.x + 23, this.position.y - 22);
        }
    }
