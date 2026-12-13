// Класс задачи
class Task {
    constructor(type, sourceId, targetId, position, priority = 0, productType = null) {
        this.id = Math.random().toString(36).substr(2, 9);
        this.type = type;
        this.sourceId = sourceId;
        this.targetId = targetId;
        this.position = position;
        this.priority = priority;
        this.createdAt = gameTime;
        this.assignedWarehouse = null;
        this.status = 'pending';
        this.productType = productType;
        this.lastPriorityUpdate = gameTime;
        this.assignedWorker = null;
        this.assignedWorkerId = null;
    }

    assignToWorker(worker, warehouse) {
        this.assignedWorker = worker;
        this.assignedWorkerId = worker.id;
        this.assignedWarehouse = warehouse.id;
        this.status = 'in_progress';
    }

    release() {
        this.assignedWorker = null;
        this.assignedWorkerId = null;
        this.assignedWarehouse = null;
        this.status = 'pending';
    }

    /** Начать рейс доставки единицы стройматериала (несколько грузчиков могут параллельно). */
    claimBuildMaterialTrip(worker, hut) {
        if (this.type !== 'deliver_build_material') return false;
        const siteNeed =
            typeof getBuildMaterialStillNeededOnSite === 'function'
                ? getBuildMaterialStillNeededOnSite(this.targetId, this.productType)
                : null;
        if (siteNeed !== null && siteNeed <= 0) {
            return false;
        }
        const openSlots =
            typeof getBuildMaterialOpenTripSlots === 'function'
                ? getBuildMaterialOpenTripSlots(this.targetId, this.productType)
                : null;
        if (openSlots !== null && openSlots <= 0) {
            return false;
        }
        const remRaw = this.buildMaterialUnitsRemaining;
        if (remRaw === undefined) {
            const inf = Math.max(0, Math.floor(Number(this.buildMaterialInFlight || 0)));
            this.buildMaterialInFlight = inf + 1;
            this.assignedWarehouse = hut.id;
            this.assignedWorker = worker;
            this.assignedWorkerId = worker.id;
            this.status = 'in_progress';
            if (typeof globalQueue !== 'undefined' && globalQueue && globalQueue.assignedTasks) {
                globalQueue.assignedTasks.set(this.id, hut.id);
            }
            return true;
        }
        const rem = Math.max(0, Math.floor(Number(remRaw)));
        if (rem <= 0) return false;
        const inf = Math.max(0, Math.floor(Number(this.buildMaterialInFlight || 0)));
        this.buildMaterialInFlight = inf + 1;
        this.assignedWarehouse = hut.id;
        this.assignedWorker = worker;
        this.assignedWorkerId = worker.id;
        this.status = 'in_progress';
        if (typeof globalQueue !== 'undefined' && globalQueue && globalQueue.assignedTasks) {
            globalQueue.assignedTasks.set(this.id, hut.id);
        }
        return true;
    }

    /** Завершена доставка одной единицы; при продолжении тем же грузчиком — сразу новый рейс. */
    applyBuildMaterialDeliveredOneUnit(haulerContinuesAnotherTrip) {
        if (this.type !== 'deliver_build_material') return 0;
        let inf = Math.max(0, Math.floor(Number(this.buildMaterialInFlight || 0)) - 1);
        this.buildMaterialInFlight = inf;
        let rem = this.buildMaterialUnitsRemaining;
        if (rem !== undefined) {
            rem = Math.max(0, Math.floor(Number(rem)) - 1);
            this.buildMaterialUnitsRemaining = rem;
        } else {
            rem = 0;
        }
        if (haulerContinuesAnotherTrip && rem > 0) {
            const siteNeed =
                typeof getBuildMaterialStillNeededOnSite === 'function'
                    ? getBuildMaterialStillNeededOnSite(this.targetId, this.productType)
                    : null;
            if (siteNeed === null || siteNeed > 0) {
                inf = Math.max(0, Math.floor(Number(this.buildMaterialInFlight || 0)));
                this.buildMaterialInFlight = inf + 1;
            }
        }
        return rem;
    }

    /** Закрепить стройку/улучшение за одним домом строителя. */
    claimBuildStructureTask(builderHut) {
        if (this.type !== 'build_structure' && this.type !== 'upgrade_structure') {
            return false;
        }
        if (!builderHut || !builderHut.id) {
            return false;
        }
        if (this.assignedBuilderHutId && this.assignedBuilderHutId !== builderHut.id) {
            return false;
        }
        if (
            typeof countBuildersWorkingOnSite === 'function' &&
            countBuildersWorkingOnSite(this.targetId, this.type) > 0
        ) {
            const hutBuilder = builderHut.builder;
            const ours =
                hutBuilder &&
                hutBuilder.currentBuildingId === this.targetId &&
                hutBuilder.activeSiteTaskType === this.type &&
                hutBuilder.state !== 'idle';
            if (!ours) {
                return false;
            }
        }
        this.assignedBuilderHutId = builderHut.id;
        this.status = 'in_progress';
        return true;
    }

    /** Освободить задачу строительства (другой строитель сможет взять). */
    releaseBuildStructureTask() {
        if (this.type !== 'build_structure' && this.type !== 'upgrade_structure') {
            return;
        }
        this.assignedBuilderHutId = null;
        if (this.status === 'in_progress') {
            this.status = 'pending';
        }
    }

    /** Отмена рейса (не донесли груз). */
    releaseBuildMaterialTrip() {
        if (this.type !== 'deliver_build_material') return;
        const inf = Math.max(0, Math.floor(Number(this.buildMaterialInFlight || 0)) - 1);
        this.buildMaterialInFlight = inf;
        if (inf === 0) {
            const rem = this.buildMaterialUnitsRemaining;
            const r = rem === undefined ? 0 : Math.max(0, Math.floor(Number(rem)));
            if (r > 0 || rem === undefined) {
                this.status = 'pending';
                this.assignedWorker = null;
                this.assignedWorkerId = null;
                this.assignedWarehouse = null;
            }
        }
    }

    getKey() {
        // Одна запись в глобальной очереди на стройку + тип материала (единиц несколько в buildMaterialUnitsRemaining).
        if (this.type === 'deliver_build_material') {
            return `${this.type}_${this.targetId}_${this.productType || ''}`;
        }
        if (this.type === 'build_structure' || this.type === 'upgrade_structure') {
            return `${this.type}_${this.targetId || 'none'}`;
        }
        if (this.productType) {
            return `${this.type}_${this.productType}_${this.sourceId}_${this.targetId || 'none'}`;
        }
        return `${this.type}_${this.sourceId}_${this.targetId || 'none'}`;
    }

    getDescription() {
        if (this.type === 'deliver_wood_carpenter') {
            return `Доставить дерево в столярную ${this.targetId ? this.targetId.substr(0, 6) : 'unknown'}`;
        } else if (this.type === 'deliver_wood_tavern') {
            return `Доставить дерево в харчевню ${this.targetId ? this.targetId.substr(0, 6) : 'unknown'}`;
        } else if (this.type === 'deliver_planks_carpenter') {
            return `Доставить доски в столярную ${this.targetId ? this.targetId.substr(0, 6) : 'unknown'}`;
        } else if (this.type === 'deliver_clay_pottery') {
            return `Доставить глину в гончарную ${this.targetId ? this.targetId.substr(0, 6) : 'unknown'}`;
        } else if (this.type === 'deliver_food_tavern') {
            const label =
                this.productType === 'fish'
                    ? 'рыбу'
                    : this.productType === 'meat'
                        ? 'мясо'
                        : this.productType === 'water'
                            ? 'воду'
                            : (this.productType || 'еду');
            return `Доставить ${label} в харчевню ${this.targetId ? this.targetId.substr(0, 6) : 'unknown'}`;
        } else if (this.type === 'deliver_universal_material') {
            const mat =
                this.productType === 'sand'
                    ? 'песок'
                    : this.productType === 'clay'
                      ? 'глину'
                      : this.productType === 'fish'
                        ? 'рыбу'
                        : this.productType === 'planks'
                          ? 'доски'
                          : (this.productType || 'ресурс');
            return `Доставить ${mat} в универсальную мастерскую ${this.targetId ? this.targetId.substr(0, 6) : 'unknown'}`;
        } else if (this.type === 'deliver_build_material') {
            const mat = this.productType || 'материал';
            const n = this.buildMaterialUnitsRemaining;
            const qty = typeof n === 'number' && n > 1 ? ` ×${n}` : (typeof n === 'number' && n === 1 ? '' : '');
            return `Доставить ${mat}${qty} на стройку ${this.targetId ? this.targetId.substr(0, 6) : 'unknown'}`;
        } else if (this.type === 'build_structure') {
            return `Построить здание ${this.targetId ? this.targetId.substr(0, 6) : 'unknown'}`;
        } else if (this.type === 'upgrade_structure') {
            return `Улучшить здание ${this.targetId ? this.targetId.substr(0, 6) : 'unknown'}`;
        } else if (this.type === 'collect_product') {
            const src = typeof buildings !== 'undefined' && Array.isArray(buildings)
                ? buildings.find((b) => b.id === this.sourceId)
                : null;
            const place =
                src && src.type === 'carpenter_shop'
                    ? 'столярной'
                    : src && src.type === 'carpenter_shop_v2'
                        ? 'столярной (v2)'
                        : src && src.type === 'pottery_shop'
                            ? 'гончарной'
                            : 'мастерской';
            const pt = this.productType || '';
            const prodRu =
                pt === 'furniture'
                    ? 'мебель'
                    : pt === 'wooden_tableware'
                        ? 'деревянные столовые приборы'
                        : pt;
            return `Забрать ${prodRu} из ${place} ${this.sourceId ? this.sourceId.substr(0, 6) : 'unknown'}`;
        } else if (this.type === 'deliver_wood') {
            return `Доставить дерево на лесопилку ${this.targetId ? this.targetId.substr(0, 6) : 'unknown'}`;
        } else if (this.type === 'collect_planks') {
            return `Забрать доски с лесопилки ${this.sourceId ? this.sourceId.substr(0, 6) : 'unknown'}`;
        } else if (this.type === 'collect_wood') {
            return `Забрать дерево с лесоруба ${this.sourceId ? this.sourceId.substr(0, 6) : 'unknown'}`;
        } else if (this.type === 'collect_wood_oak') {
            return `Забрать дубовую древесину с лесоруба ${this.sourceId ? this.sourceId.substr(0, 6) : 'unknown'}`;
        } else if (this.type === 'collect_sand') {
            return `Забрать песок с дома пескокопателя ${this.sourceId ? this.sourceId.substr(0, 6) : 'unknown'}`;
        } else if (this.type === 'collect_clay') {
            return `Забрать глину с дома глиномеса ${this.sourceId ? this.sourceId.substr(0, 6) : 'unknown'}`;
        } else if (this.type === 'collect_copper') {
            return `Забрать медь с медной шахты ${this.sourceId ? this.sourceId.substr(0, 6) : 'unknown'}`;
        } else if (this.type === 'collect_tin') {
            return `Забрать олово с оловянной шахты ${this.sourceId ? this.sourceId.substr(0, 6) : 'unknown'}`;
        } else if (this.type === 'collect_stone') {
            return `Забрать каменные блоки с дома каменотеса ${this.sourceId ? this.sourceId.substr(0, 6) : 'unknown'}`;
        } else if (this.type === 'collect_fish') {
            return `Забрать рыбу с дома рыбака ${this.sourceId ? this.sourceId.substr(0, 6) : 'unknown'}`;
        } else if (this.type === 'collect_meat') {
            return `Забрать мясо с дома охотника ${this.sourceId ? this.sourceId.substr(0, 6) : 'unknown'}`;
        } else if (this.type === 'collect_hides') {
            return `Забрать шкуры с дома охотника ${this.sourceId ? this.sourceId.substr(0, 6) : 'unknown'}`;
        } else if (this.type === 'collect_wheat') {
            return `Забрать пшеницу с фермы ${this.sourceId ? this.sourceId.substr(0, 6) : 'unknown'}`;
        } else if (this.type === 'deliver_wheat') {
            return `Доставить пшеницу на мельницу ${this.targetId ? this.targetId.substr(0, 6) : 'unknown'}`;
        } else if (this.type === 'collect_flour') {
            return `Забрать муку с мельницы ${this.sourceId ? this.sourceId.substr(0, 6) : 'unknown'}`;
        } else if (this.type === 'deliver_flour_bakery') {
            return `Доставить муку в пекарню ${this.targetId ? this.targetId.substr(0, 6) : 'unknown'}`;
        } else if (this.type === 'deliver_water_bakery') {
            return `Доставить воду в пекарню ${this.targetId ? this.targetId.substr(0, 6) : 'unknown'}`;
        } else if (this.type === 'collect_bread') {
            return `Забрать хлеб с пекарни ${this.sourceId ? this.sourceId.substr(0, 6) : 'unknown'}`;
        } else if (this.type === 'collect_sausage') {
            return `Забрать колбасу с ливерной ${this.sourceId ? this.sourceId.substr(0, 6) : 'unknown'}`;
        } else if (this.type === 'collect_leather') {
            return `Забрать кожу с дубильни ${this.sourceId ? this.sourceId.substr(0, 6) : 'unknown'}`;
        } else if (this.type === 'collect_flax') {
            return `Забрать лён со сборочной ${this.sourceId ? this.sourceId.substr(0, 6) : 'unknown'}`;
        } else if (this.type === 'collect_linen_thread') {
            return `Забрать льняную нить с прядильной ${this.sourceId ? this.sourceId.substr(0, 6) : 'unknown'}`;
        } else if (this.type === 'collect_paper') {
            return `Забрать бумагу с фабрики ${this.sourceId ? this.sourceId.substr(0, 6) : 'unknown'}`;
        } else if (this.type === 'deliver_wood_charcoal_hut') {
            return `Доставить дерево в дом углежога ${this.targetId ? this.targetId.substr(0, 6) : 'unknown'}`;
        } else if (this.type === 'collect_coal') {
            return `Забрать уголь из дома углежога ${this.sourceId ? this.sourceId.substr(0, 6) : 'unknown'}`;
        } else if (this.type === 'deliver_copper_smeltery') {
            return `Доставить медь в плавильню ${this.targetId ? this.targetId.substr(0, 6) : 'unknown'}`;
        } else if (this.type === 'deliver_coal_smeltery') {
            return `Доставить уголь в плавильню ${this.targetId ? this.targetId.substr(0, 6) : 'unknown'}`;
        } else if (this.type === 'collect_copper_ingot') {
            return `Забрать медные слитки с плавильни ${this.sourceId ? this.sourceId.substr(0, 6) : 'unknown'}`;
        } else if (this.type === 'deliver_tin_smeltery') {
            return `Доставить олово в плавильню ${this.targetId ? this.targetId.substr(0, 6) : 'unknown'}`;
        } else if (this.type === 'deliver_coal_tin_smeltery') {
            return `Доставить уголь в плавильню (олово) ${this.targetId ? this.targetId.substr(0, 6) : 'unknown'}`;
        } else if (this.type === 'collect_tin_ingot') {
            return `Забрать оловянные слитки с плавильни ${this.sourceId ? this.sourceId.substr(0, 6) : 'unknown'}`;
        } else if (this.type === 'deliver_tin_ingot_bronze_smeltery') {
            return `Доставить оловянный слиток в плавильню (бронза) ${this.targetId ? this.targetId.substr(0, 6) : 'unknown'}`;
        } else if (this.type === 'deliver_copper_ingot_bronze_smeltery') {
            return `Доставить медный слиток в плавильню (бронза) ${this.targetId ? this.targetId.substr(0, 6) : 'unknown'}`;
        } else if (this.type === 'deliver_coal_bronze_smeltery') {
            return `Доставить уголь в плавильню (бронза) ${this.targetId ? this.targetId.substr(0, 6) : 'unknown'}`;
        } else if (this.type === 'collect_bronze_ingot') {
            return `Забрать бронзовые слитки с плавильни ${this.sourceId ? this.sourceId.substr(0, 6) : 'unknown'}`;
        } else if (this.type === 'deliver_bronze_ingot_bronze_forge') {
            return `Доставить бронзовый слиток в кузницу ${this.targetId ? this.targetId.substr(0, 6) : 'unknown'}`;
        } else if (this.type === 'deliver_coal_bronze_forge') {
            return `Доставить уголь в кузницу ${this.targetId ? this.targetId.substr(0, 6) : 'unknown'}`;
        } else if (this.type === 'collect_bronze_weapon_blank') {
            return `Забрать бронзовые болванки с кузницы ${this.sourceId ? this.sourceId.substr(0, 6) : 'unknown'}`;
        } else if (this.type === 'deliver_tin_ingot_boilermaker_hut') {
            return `Доставить оловянный слиток в хижину котельщика ${this.targetId ? this.targetId.substr(0, 6) : 'unknown'}`;
        } else if (this.type === 'deliver_copper_ingot_boilermaker_hut') {
            return `Доставить медный слиток в хижину котельщика ${this.targetId ? this.targetId.substr(0, 6) : 'unknown'}`;
        } else if (this.type === 'deliver_coal_boilermaker_hut') {
            return `Доставить уголь в хижину котельщика ${this.targetId ? this.targetId.substr(0, 6) : 'unknown'}`;
        } else if (this.type === 'collect_work_tools') {
            return `Забрать рабочие инструменты с хижины котельщика ${this.sourceId ? this.sourceId.substr(0, 6) : 'unknown'}`;
        } else if (this.type === 'deliver_wheat_pig_farm') {
            return `Доставить пшеницу на свиноферму ${this.targetId ? this.targetId.substr(0, 6) : 'unknown'}`;
        } else if (this.type === 'deliver_water_pig_farm') {
            return `Доставить воду на свиноферму ${this.targetId ? this.targetId.substr(0, 6) : 'unknown'}`;
        } else if (this.type === 'collect_pig') {
            return `Забрать свиней со свинофермы ${this.sourceId ? this.sourceId.substr(0, 6) : 'unknown'}`;
        } else if (this.type === 'deliver_pig_butcher_shop') {
            return `Доставить свинью в мясницкую ${this.targetId ? this.targetId.substr(0, 6) : 'unknown'}`;
        } else if (this.type === 'deliver_meat_sausage_factory') {
            return `Доставить мясо в ливерную ${this.targetId ? this.targetId.substr(0, 6) : 'unknown'}`;
        } else if (this.type === 'deliver_hides_tannery') {
            return `Доставить шкуры в дубильню ${this.targetId ? this.targetId.substr(0, 6) : 'unknown'}`;
        } else if (this.type === 'deliver_flax_spinning_workshop') {
            return `Доставить лён в прядильную ${this.targetId ? this.targetId.substr(0, 6) : 'unknown'}`;
        } else if (this.type === 'deliver_wood_paper_factory') {
            return `Доставить дерево на бумажную фабрику ${this.targetId ? this.targetId.substr(0, 6) : 'unknown'}`;
        } else if (this.type === 'deliver_paper_book_workshop') {
            return `Доставить бумагу в книжную мастерскую ${this.targetId ? this.targetId.substr(0, 6) : 'unknown'}`;
        } else if (this.type === 'deliver_work_tools_book_workshop') {
            return `Доставить инструменты в книжную мастерскую ${this.targetId ? this.targetId.substr(0, 6) : 'unknown'}`;
        } else if (this.type === 'deliver_leather_armor_workshop') {
            return `Доставить кожу в мастерскую брони ${this.targetId ? this.targetId.substr(0, 6) : 'unknown'}`;
        } else if (this.type === 'deliver_linen_thread_armor_workshop') {
            return `Доставить льняную нить в мастерскую брони ${this.targetId ? this.targetId.substr(0, 6) : 'unknown'}`;
        } else if (this.type === 'deliver_work_tools_armor_workshop') {
            return `Доставить инструменты в мастерскую брони ${this.targetId ? this.targetId.substr(0, 6) : 'unknown'}`;
        } else if (this.type === 'deliver_wood_bronze_weapons_workshop') {
            return `Доставить дерево в оружейную мастерскую ${this.targetId ? this.targetId.substr(0, 6) : 'unknown'}`;
        } else if (this.type === 'deliver_leather_bronze_weapons_workshop') {
            return `Доставить кожу в оружейную мастерскую ${this.targetId ? this.targetId.substr(0, 6) : 'unknown'}`;
        } else if (this.type === 'deliver_linen_thread_bronze_weapons_workshop') {
            return `Доставить льняную нить в оружейную мастерскую ${this.targetId ? this.targetId.substr(0, 6) : 'unknown'}`;
        } else if (this.type === 'deliver_bronze_weapon_blank_bronze_weapons_workshop') {
            return `Доставить бронзовые болванки в оружейную ${this.targetId ? this.targetId.substr(0, 6) : 'unknown'}`;
        } else if (this.type === 'collect_water') {
            return `Забрать воду с колодца ${this.sourceId ? this.sourceId.substr(0, 6) : 'unknown'}`;
        } else if (this.type === 'collect_staff_provision') {
            const lab =
                this.productType === 'fried_fish'
                    ? 'жареную рыбу'
                    : this.productType === 'fried_meat'
                        ? 'жареное мясо'
                        : this.productType === 'drinking_water'
                            ? 'питьевую воду'
                            : (this.productType || 'провиант');
            return `Провиант: ${lab} из харчевни → склад ${this.targetId ? this.targetId.substr(0, 6) : ''}`;
        }
        return `${this.type} from ${this.sourceId} to ${this.targetId}`;
    }

    assignToWarehouse(warehouseId) {
        this.assignedWarehouse = warehouseId;
        if (this.status === 'pending') {
            this.status = 'assigned';
        }
    }

    complete() {
        this.status = 'completed';
    }

    updatePriority(newPriority) {
        const oldPriority = this.priority;
        this.priority = newPriority;
        this.lastPriorityUpdate = gameTime;

        if (Math.abs(oldPriority - newPriority) > 50) {
            console.log(`🔄 Приоритет задачи обновлен: ${this.getDescription()} ${oldPriority.toFixed(0)} → ${newPriority.toFixed(0)}`);
        }

        return this.priority;
    }
}

/**
 * Ключ ячейки хранения для collect_product: table→tables; furniture / wooden_tableware без суффикса.
 */
function collectProductStorageKey(task) {
    if (!task || task.type !== 'collect_product' || !task.productType) {
        return 'tables';
    }
    const pt = task.productType;
    if (pt === 'furniture' || pt === 'wooden_tableware') {
        return pt;
    }
    return pt + 's';
}

if (typeof window !== 'undefined') {
    window.collectProductStorageKey = collectProductStorageKey;
}
