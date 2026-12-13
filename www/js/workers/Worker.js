    // Работник склада
    class Worker {
        constructor(warehouse) {
            this.warehouse = warehouse;
            this.id = Math.random().toString(36).substr(2, 9); // НОВОЕ: уникальный ID
            this.state = 'idle';
            this.stateTimer = 0;
            this.currentTask = null;
            const whPos =
                typeof getBuildingWorkWorldPosition === 'function'
                    ? getBuildingWorkWorldPosition(warehouse)
                    : warehouse.position;
            this.position = new Vector2(whPos.x, whPos.y);
            this.isCarrying = false;
            this.carryingType = null;
            this.homePosition = new Vector2(whPos.x, whPos.y);
            this.pathWaypoints = [];
            /** Одно из 8 мировых направлений: e, se, s, sw, w, nw, n, ne — под спрайты в images/workers/ */
            this.facing = 's';
            this.staffNeedsAllowSelfFetch = false;
        }

        _updateFacingFromPath() {
        if (typeof updateFacingFromWaypoints === 'function') {
            updateFacingFromWaypoints(this);
            return;
        }
            if (!this.pathWaypoints || this.pathWaypoints.length === 0) return;
            const wp = this.pathWaypoints[0];
            const dx = wp.x - this.position.x;
            const dy = wp.y - this.position.y;
            const key = typeof worldDeltaToFacingKey === 'function'
                ? worldDeltaToFacingKey(dx, dy)
                : typeof worldDeltaToWorkerDirKey === 'function'
                    ? worldDeltaToWorkerDirKey(dx, dy)
                    : null;
            if (key) this.facing = key;
        }

        /** Цель доставки по targetId: здание или склад (улучшение). */
        _resolveTaskTarget() {
            const task = this.currentTask;
            if (!task || !task.targetId) return null;
            if (typeof findSettlementTargetById === 'function') {
                return findSettlementTargetById(task.targetId);
            }
            return buildings.find((b) => b.id === task.targetId) || null;
        }

        _workWorldVec(b) {
            if (!b) return null;
            const p =
                typeof getBuildingWorkWorldPosition === 'function'
                    ? getBuildingWorkWorldPosition(b)
                    : b.position;
            return p ? new Vector2(p.x, p.y) : null;
        }

        /** Тайл «работа грузчика» из актуального каталога уровней; иначе homePosition устаревает и idle вечно плетёт путь. */
        _syncWarehouseHomeFromCatalog() {
            if (!this.warehouse) return;
            const v = this._workWorldVec(this.warehouse);
            if (!v) return;
            this.homePosition.x = v.x;
            this.homePosition.y = v.y;
        }

        /** Со склада наружу: сначала выход через тайл входа склада, затем путь к цели. */
        _pathFromWarehouseToBuilding(destBuilding) {
            if (!this.warehouse || !destBuilding) return [];
            const goal = this._workWorldVec(destBuilding);
            if (!goal) return [];
            const ex = destBuilding.id ? [destBuilding.id] : [];
            if (typeof pathWaypointsFromBuildingInterior === 'function') {
                return pathWaypointsFromBuildingInterior(this.position, this.warehouse, goal, ex, destBuilding);
            }
            return pathWaypointsToBuildingInterior(this.position, destBuilding);
        }

        /** После сбора/доставки — выход из здания-источника через его вход, затем к складу. */
        _pathReturnToWarehouse() {
            const wh = this.warehouse;
            if (!wh) {
                return pathWaypointsOrFallback(findPath(this.position, this.homePosition, []), this.homePosition);
            }
            const whGoal = this._workWorldVec(wh);
            if (!whGoal) {
                return pathWaypointsToBuildingInterior(this.position, wh);
            }
            const t = this.currentTask;
            if (typeof pathWaypointsFromBuildingInterior === 'function' && t) {
                const deliver =
                    t.type === 'deliver_build_material' ||
                    (typeof t.type === 'string' && t.type.startsWith('deliver_'));
                if (deliver && t.targetId) {
                    const tgt = this._resolveTaskTarget();
                    if (tgt) {
                        return pathWaypointsFromBuildingInterior(this.position, tgt, whGoal, wh.id ? [wh.id] : [], wh);
                    }
                }
                if (typeof t.type === 'string' && t.type.startsWith('collect_') && t.sourceId) {
                    const src = buildings.find((b) => b.id === t.sourceId);
                    if (src) {
                        return pathWaypointsFromBuildingInterior(this.position, src, whGoal, wh.id ? [wh.id] : [], wh);
                    }
                }
            }
            return pathWaypointsToBuildingInterior(this.position, wh);
        }

        assignTask(task) {
            if (task.type === 'deliver_build_material') {
                return false;
            }
            // ПРОВЕРЯЕМ: не выполняется ли задача другим работником
            if (task.status === 'in_progress') {
                console.log(`❌ Задача ${task.id} уже выполняется другим работником!`);
                return false;
            }

            // НАЗНАЧАЕМ задачу
            task.assignToWorker(this, this.warehouse);
            this.currentTask = task;
            this.state = 'preparing';
            this.stateTimer = 0;
            this.pathWaypoints = [];
            console.log(`✅ Работник ${this.id} получил задачу: ${task.getDescription()}`);
            return true;
        }

        update(deltaTime) {
            this._syncWarehouseHomeFromCatalog();
            // Голод/жажда копятся всегда; начать поесть/пойти за провиантом — только без активной задачи в простое.
            if (typeof StaffNeeds !== 'undefined') {
                const allowStartNeed = !this.currentTask && this.state === 'idle';
                if (StaffNeeds.tick(this, this.warehouse, deltaTime, allowStartNeed)) {
                    return;
                }
            }
            this._updateFacingFromPath();
            const wm =
                typeof getBuildingLevelModifiers === 'function'
                    ? getBuildingLevelModifiers(this.warehouse)
                    : { workDurationFactor: 1, workerMoveSpeed: CONFIG.WORKER.SPEED };
            const wD = wm.workDurationFactor;
            const wSp = wm.workerMoveSpeed;
            const W_PREP = CONFIG.WORKER.PREPARE_TIME * wD;
            const W_COL = CONFIG.WORKER.COLLECT_TIME * wD;
            const W_DEL = CONFIG.WORKER.DELIVER_TIME * wD;
            const wCarry = CONFIG.WORKER.CARRY_SPEED_REDUCTION;
            // Защита от рассинхрона: если задача сброшена, а state ещё "рабочий",
            // не падаем на this.currentTask.* и корректно возвращаемся домой.
            if (!this.currentTask &&
                this.state !== 'idle' &&
                this.state !== 'returning_home') {
                this.state = 'returning_home';
                this.stateTimer = 0;
                this.pathWaypoints = [];
            }
            // Защитная коррекция: задачи доставки не должны идти через going_to_source/collecting.
            if (
                this.currentTask &&
                typeof this.currentTask.type === 'string' &&
                this.currentTask.type.startsWith('deliver_') &&
                (this.state === 'going_to_source' || this.state === 'collecting')
            ) {
                this.state = 'taking_from_storage';
                this.stateTimer = 0;
                this.pathWaypoints = [];
            }
            switch (this.state) {
                case 'idle': {
                    const cell = typeof NAV_CELL === 'number' ? NAV_CELL : 25;
                    const homeEps = Math.max(4, cell * 0.2);
                    const dHome = this.position.distanceTo(this.homePosition);
                    if (dHome <= homeEps) {
                        this.position.x = this.homePosition.x;
                        this.position.y = this.homePosition.y;
                        this.pathWaypoints = [];
                        break;
                    }
                    if (!this.pathWaypoints || this.pathWaypoints.length === 0) {
                        this.pathWaypoints = this.warehouse
                            ? pathWaypointsToBuildingInterior(this.position, this.warehouse)
                            : pathWaypointsOrFallback(findPath(this.position, this.homePosition, []), this.homePosition);
                    }
                    if (this.pathWaypoints && this.pathWaypoints.length > 0) {
                        if (this.position.moveTowards(this.pathWaypoints[0], wSp, deltaTime)) {
                            this.pathWaypoints.shift();
                        }
                    }
                    break;
                }

                case 'preparing':
                    this.stateTimer += deltaTime;
                    if (this.stateTimer >= W_PREP) {
                        if (this.currentTask.type === 'deliver_wood' ||
                            this.currentTask.type === 'deliver_wood_carpenter' ||
                            this.currentTask.type === 'deliver_wood_tavern' ||
                            this.currentTask.type === 'deliver_wheat' ||
                            this.currentTask.type === 'deliver_flour_bakery' ||
                            this.currentTask.type === 'deliver_water_bakery' ||
                            this.currentTask.type === 'deliver_wheat_pig_farm' ||
                            this.currentTask.type === 'deliver_water_pig_farm' ||
                            this.currentTask.type === 'deliver_pig_butcher_shop' ||
                            this.currentTask.type === 'deliver_meat_sausage_factory' ||
                            this.currentTask.type === 'deliver_hides_tannery' ||
                            this.currentTask.type === 'deliver_flax_spinning_workshop' ||
                            this.currentTask.type === 'deliver_wood_paper_factory' ||
                            this.currentTask.type === 'deliver_paper_book_workshop' ||
                            this.currentTask.type === 'deliver_work_tools_book_workshop' ||
                            this.currentTask.type === 'deliver_leather_armor_workshop' ||
                            this.currentTask.type === 'deliver_linen_thread_armor_workshop' ||
                            this.currentTask.type === 'deliver_work_tools_armor_workshop' ||
                            this.currentTask.type === 'deliver_wood_bronze_weapons_workshop' ||
                            this.currentTask.type === 'deliver_leather_bronze_weapons_workshop' ||
                            this.currentTask.type === 'deliver_linen_thread_bronze_weapons_workshop' ||
                            this.currentTask.type === 'deliver_bronze_weapon_blank_bronze_weapons_workshop' ||
                            this.currentTask.type === 'deliver_wood_charcoal_hut' ||
                            this.currentTask.type === 'deliver_copper_smeltery' ||
                            this.currentTask.type === 'deliver_coal_smeltery' ||
                            this.currentTask.type === 'deliver_tin_smeltery' ||
                            this.currentTask.type === 'deliver_coal_tin_smeltery' ||
                            this.currentTask.type === 'deliver_tin_ingot_bronze_smeltery' ||
                            this.currentTask.type === 'deliver_copper_ingot_bronze_smeltery' ||
                            this.currentTask.type === 'deliver_coal_bronze_smeltery' ||
                            this.currentTask.type === 'deliver_bronze_ingot_bronze_forge' ||
                            this.currentTask.type === 'deliver_coal_bronze_forge' ||
                            this.currentTask.type === 'deliver_tin_ingot_boilermaker_hut' ||
                            this.currentTask.type === 'deliver_copper_ingot_boilermaker_hut' ||
                            this.currentTask.type === 'deliver_coal_boilermaker_hut' ||
                            this.currentTask.type === 'deliver_planks_carpenter' ||
                            this.currentTask.type === 'deliver_clay_pottery' ||
                            this.currentTask.type === 'deliver_universal_material' ||
                            this.currentTask.type === 'deliver_food_tavern' ||
                            this.currentTask.type === 'deliver_build_material') {
                            this.state = 'taking_from_storage';
                        } else {
                            this.state = 'going_to_source';
                            const src = buildings.find(b => b.id === this.currentTask.sourceId);
                            this.pathWaypoints = src ? this._pathFromWarehouseToBuilding(src) : [];
                        }
                        this.stateTimer = 0;
                    }
                    break;

                case 'taking_from_storage':
                    if (this.currentTask.type === 'deliver_build_material') {
                        const resourceType = this.currentTask.productType;
                        if (!resourceType) {
                            if (this.currentTask) this.currentTask.release();
                            this.state = 'returning_home';
                            this.currentTask = null;
                            break;
                        }
                        if (this.warehouse.takeResource(resourceType, 1) > 0) {
                            this.isCarrying = true;
                            this.carryingType = resourceType;
                            this.state = 'going_to_target';
                            const tgt = this._resolveTaskTarget();
                            this.pathWaypoints = tgt ? this._pathFromWarehouseToBuilding(tgt) : [];
                            this.stateTimer = 0;
                        } else {
                            if (this.currentTask) this.currentTask.release();
                            this.state = 'returning_home';
                            this.currentTask = null;
                        }
                    } else if (this.currentTask.type === 'deliver_wood_carpenter' ||
                        this.currentTask.type === 'deliver_planks_carpenter' ||
                        this.currentTask.type === 'deliver_clay_pottery' ||
                        this.currentTask.type === 'deliver_universal_material' ||
                        this.currentTask.type === 'deliver_food_tavern') {
                        const resourceType =
                            this.currentTask.type === 'deliver_wood_carpenter'
                                ? 'wood'
                                : this.currentTask.type === 'deliver_planks_carpenter'
                                    ? 'planks'
                                    : this.currentTask.type === 'deliver_clay_pottery'
                                        ? 'clay'
                                        : this.currentTask.type === 'deliver_universal_material'
                                            ? this.currentTask.productType
                                        : this.currentTask.productType;
                        if (!resourceType || (this.currentTask.type === 'deliver_food_tavern' && resourceType !== 'fish' && resourceType !== 'meat' && resourceType !== 'water')) {
                            if (this.currentTask) this.currentTask.release();
                            this.state = 'returning_home';
                            this.currentTask = null;
                            break;
                        }
                        if (this.warehouse.takeResource(resourceType, 1) > 0) {
                            this.isCarrying = true;
                            this.carryingType = resourceType;
                            this.state = 'going_to_target';
                            const tgt = this._resolveTaskTarget();
                            this.pathWaypoints = tgt ? this._pathFromWarehouseToBuilding(tgt) : [];
                            this.stateTimer = 0;
                            console.log(`Работник взял ${resourceType} со склада для доставки`);
                        } else {
                            console.log(`На складе нет ${resourceType} для доставки, отменяем задачу`);
                            // Освобождаем задачу
                            if (this.currentTask) {
                                this.currentTask.release();
                            }
                            this.state = 'returning_home';
                            this.currentTask = null;
                        }
                    } else if (this.currentTask.type === 'deliver_wheat') {
                        if (this.warehouse.takeResource('wheat', 1) > 0) {
                            this.isCarrying = true;
                            this.carryingType = 'wheat';
                            this.state = 'going_to_target';
                            const tgt = this._resolveTaskTarget();
                            this.pathWaypoints = tgt ? this._pathFromWarehouseToBuilding(tgt) : [];
                            this.stateTimer = 0;
                        } else {
                            if (this.currentTask) this.currentTask.release();
                            this.state = 'returning_home';
                            this.currentTask = null;
                        }
                    } else if (this.currentTask.type === 'deliver_flour_bakery') {
                        if (this.warehouse.takeResource('flour', 1) > 0) {
                            this.isCarrying = true;
                            this.carryingType = 'flour';
                            this.state = 'going_to_target';
                            const tgt = this._resolveTaskTarget();
                            this.pathWaypoints = tgt ? this._pathFromWarehouseToBuilding(tgt) : [];
                            this.stateTimer = 0;
                        } else {
                            if (this.currentTask) this.currentTask.release();
                            this.state = 'returning_home';
                            this.currentTask = null;
                        }
                    } else if (this.currentTask.type === 'deliver_water_bakery') {
                        if (this.warehouse.takeResource('water', 1) > 0) {
                            this.isCarrying = true;
                            this.carryingType = 'water';
                            this.state = 'going_to_target';
                            const tgt = this._resolveTaskTarget();
                            this.pathWaypoints = tgt ? this._pathFromWarehouseToBuilding(tgt) : [];
                            this.stateTimer = 0;
                        } else {
                            if (this.currentTask) this.currentTask.release();
                            this.state = 'returning_home';
                            this.currentTask = null;
                        }
                    } else if (this.currentTask.type === 'deliver_wood_charcoal_hut') {
                        if (this.warehouse.takeResource('wood', 1) > 0) {
                            this.isCarrying = true;
                            this.carryingType = 'wood';
                            this.state = 'going_to_target';
                            const tgt = this._resolveTaskTarget();
                            this.pathWaypoints = tgt ? this._pathFromWarehouseToBuilding(tgt) : [];
                            this.stateTimer = 0;
                        } else {
                            if (this.currentTask) this.currentTask.release();
                            this.state = 'returning_home';
                            this.currentTask = null;
                        }
                    } else if (this.currentTask.type === 'deliver_copper_smeltery') {
                        if (this.warehouse.takeResource('copper', 1) > 0) {
                            this.isCarrying = true;
                            this.carryingType = 'copper';
                            this.state = 'going_to_target';
                            const tgt = this._resolveTaskTarget();
                            this.pathWaypoints = tgt ? this._pathFromWarehouseToBuilding(tgt) : [];
                            this.stateTimer = 0;
                        } else {
                            if (this.currentTask) this.currentTask.release();
                            this.state = 'returning_home';
                            this.currentTask = null;
                        }
                    } else if (this.currentTask.type === 'deliver_coal_smeltery' ||
                        this.currentTask.type === 'deliver_coal_tin_smeltery') {
                        if (this.warehouse.takeResource('coal', 1) > 0) {
                            this.isCarrying = true;
                            this.carryingType = 'coal';
                            this.state = 'going_to_target';
                            const tgt = this._resolveTaskTarget();
                            this.pathWaypoints = tgt ? this._pathFromWarehouseToBuilding(tgt) : [];
                            this.stateTimer = 0;
                        } else {
                            if (this.currentTask) this.currentTask.release();
                            this.state = 'returning_home';
                            this.currentTask = null;
                        }
                    } else if (this.currentTask.type === 'deliver_tin_smeltery') {
                        if (this.warehouse.takeResource('tin', 1) > 0) {
                            this.isCarrying = true;
                            this.carryingType = 'tin';
                            this.state = 'going_to_target';
                            const tgt = this._resolveTaskTarget();
                            this.pathWaypoints = tgt ? this._pathFromWarehouseToBuilding(tgt) : [];
                            this.stateTimer = 0;
                        } else {
                            if (this.currentTask) this.currentTask.release();
                            this.state = 'returning_home';
                            this.currentTask = null;
                        }
                    } else if (this.currentTask.type === 'deliver_tin_ingot_bronze_smeltery') {
                        if (this.warehouse.takeResource('tin_ingot', 1) > 0) {
                            this.isCarrying = true;
                            this.carryingType = 'tin_ingot';
                            this.state = 'going_to_target';
                            const tgt = this._resolveTaskTarget();
                            this.pathWaypoints = tgt ? this._pathFromWarehouseToBuilding(tgt) : [];
                            this.stateTimer = 0;
                        } else {
                            if (this.currentTask) this.currentTask.release();
                            this.state = 'returning_home';
                            this.currentTask = null;
                        }
                    } else if (this.currentTask.type === 'deliver_copper_ingot_bronze_smeltery') {
                        if (this.warehouse.takeResource('copper_ingot', 1) > 0) {
                            this.isCarrying = true;
                            this.carryingType = 'copper_ingot';
                            this.state = 'going_to_target';
                            const tgt = this._resolveTaskTarget();
                            this.pathWaypoints = tgt ? this._pathFromWarehouseToBuilding(tgt) : [];
                            this.stateTimer = 0;
                        } else {
                            if (this.currentTask) this.currentTask.release();
                            this.state = 'returning_home';
                            this.currentTask = null;
                        }
                    } else if (this.currentTask.type === 'deliver_bronze_ingot_bronze_forge') {
                        if (this.warehouse.takeResource('bronze_ingot', 1) > 0) {
                            this.isCarrying = true;
                            this.carryingType = 'bronze_ingot';
                            this.state = 'going_to_target';
                            const tgt = this._resolveTaskTarget();
                            this.pathWaypoints = tgt ? this._pathFromWarehouseToBuilding(tgt) : [];
                            this.stateTimer = 0;
                        } else {
                            if (this.currentTask) this.currentTask.release();
                            this.state = 'returning_home';
                            this.currentTask = null;
                        }
                    } else if (this.currentTask.type === 'deliver_coal_bronze_smeltery' ||
                        this.currentTask.type === 'deliver_coal_bronze_forge' ||
                        this.currentTask.type === 'deliver_coal_boilermaker_hut') {
                        if (this.warehouse.takeResource('coal', 1) > 0) {
                            this.isCarrying = true;
                            this.carryingType = 'coal';
                            this.state = 'going_to_target';
                            const tgt = this._resolveTaskTarget();
                            this.pathWaypoints = tgt ? this._pathFromWarehouseToBuilding(tgt) : [];
                            this.stateTimer = 0;
                        } else {
                            if (this.currentTask) this.currentTask.release();
                            this.state = 'returning_home';
                            this.currentTask = null;
                        }
                    } else if (this.currentTask.type === 'deliver_tin_ingot_boilermaker_hut') {
                        if (this.warehouse.takeResource('tin_ingot', 1) > 0) {
                            this.isCarrying = true;
                            this.carryingType = 'tin_ingot';
                            this.state = 'going_to_target';
                            const tgt = this._resolveTaskTarget();
                            this.pathWaypoints = tgt ? this._pathFromWarehouseToBuilding(tgt) : [];
                            this.stateTimer = 0;
                        } else {
                            if (this.currentTask) this.currentTask.release();
                            this.state = 'returning_home';
                            this.currentTask = null;
                        }
                    } else if (this.currentTask.type === 'deliver_copper_ingot_boilermaker_hut') {
                        if (this.warehouse.takeResource('copper_ingot', 1) > 0) {
                            this.isCarrying = true;
                            this.carryingType = 'copper_ingot';
                            this.state = 'going_to_target';
                            const tgt = this._resolveTaskTarget();
                            this.pathWaypoints = tgt ? this._pathFromWarehouseToBuilding(tgt) : [];
                            this.stateTimer = 0;
                        } else {
                            if (this.currentTask) this.currentTask.release();
                            this.state = 'returning_home';
                            this.currentTask = null;
                        }
                    } else if (this.currentTask.type === 'deliver_wheat_pig_farm') {
                        if (this.warehouse.takeResource('wheat', 1) > 0) {
                            this.isCarrying = true;
                            this.carryingType = 'wheat';
                            this.state = 'going_to_target';
                            const tgt = this._resolveTaskTarget();
                            this.pathWaypoints = tgt ? this._pathFromWarehouseToBuilding(tgt) : [];
                            this.stateTimer = 0;
                        } else {
                            if (this.currentTask) this.currentTask.release();
                            this.state = 'returning_home';
                            this.currentTask = null;
                        }
                    } else if (this.currentTask.type === 'deliver_water_pig_farm') {
                        if (this.warehouse.takeResource('water', 1) > 0) {
                            this.isCarrying = true;
                            this.carryingType = 'water';
                            this.state = 'going_to_target';
                            const tgt = this._resolveTaskTarget();
                            this.pathWaypoints = tgt ? this._pathFromWarehouseToBuilding(tgt) : [];
                            this.stateTimer = 0;
                        } else {
                            if (this.currentTask) this.currentTask.release();
                            this.state = 'returning_home';
                            this.currentTask = null;
                        }
                    } else if (this.currentTask.type === 'deliver_pig_butcher_shop') {
                        if (this.warehouse.takeResource('pig', 1) > 0) {
                            this.isCarrying = true;
                            this.carryingType = 'pig';
                            this.state = 'going_to_target';
                            const tgt = this._resolveTaskTarget();
                            this.pathWaypoints = tgt ? this._pathFromWarehouseToBuilding(tgt) : [];
                            this.stateTimer = 0;
                        } else {
                            if (this.currentTask) this.currentTask.release();
                            this.state = 'returning_home';
                            this.currentTask = null;
                        }
                    } else if (this.currentTask.type === 'deliver_meat_sausage_factory') {
                        if (this.warehouse.takeResource('meat', 1) > 0) {
                            this.isCarrying = true;
                            this.carryingType = 'meat';
                            this.state = 'going_to_target';
                            const tgt = this._resolveTaskTarget();
                            this.pathWaypoints = tgt ? this._pathFromWarehouseToBuilding(tgt) : [];
                            this.stateTimer = 0;
                        } else {
                            if (this.currentTask) this.currentTask.release();
                            this.state = 'returning_home';
                            this.currentTask = null;
                        }
                    } else if (this.currentTask.type === 'deliver_hides_tannery') {
                        if (this.warehouse.takeResource('hides', 1) > 0) {
                            this.isCarrying = true;
                            this.carryingType = 'hides';
                            this.state = 'going_to_target';
                            const tgt = this._resolveTaskTarget();
                            this.pathWaypoints = tgt ? this._pathFromWarehouseToBuilding(tgt) : [];
                            this.stateTimer = 0;
                        } else {
                            if (this.currentTask) this.currentTask.release();
                            this.state = 'returning_home';
                            this.currentTask = null;
                        }
                    } else if (this.currentTask.type === 'deliver_flax_spinning_workshop') {
                        if (this.warehouse.takeResource('flax', 1) > 0) {
                            this.isCarrying = true;
                            this.carryingType = 'flax';
                            this.state = 'going_to_target';
                            const tgt = this._resolveTaskTarget();
                            this.pathWaypoints = tgt ? this._pathFromWarehouseToBuilding(tgt) : [];
                            this.stateTimer = 0;
                        } else {
                            if (this.currentTask) this.currentTask.release();
                            this.state = 'returning_home';
                            this.currentTask = null;
                        }
                    } else if (this.currentTask.type === 'deliver_wood_paper_factory') {
                        if (this.warehouse.takeResource('wood', 1) > 0) {
                            this.isCarrying = true;
                            this.carryingType = 'wood';
                            this.state = 'going_to_target';
                            const tgt = this._resolveTaskTarget();
                            this.pathWaypoints = tgt ? this._pathFromWarehouseToBuilding(tgt) : [];
                            this.stateTimer = 0;
                        } else {
                            if (this.currentTask) this.currentTask.release();
                            this.state = 'returning_home';
                            this.currentTask = null;
                        }
                    } else if (this.currentTask.type === 'deliver_paper_book_workshop') {
                        if (this.warehouse.takeResource('paper', 1) > 0) {
                            this.isCarrying = true;
                            this.carryingType = 'paper';
                            this.state = 'going_to_target';
                            const tgt = this._resolveTaskTarget();
                            this.pathWaypoints = tgt ? this._pathFromWarehouseToBuilding(tgt) : [];
                            this.stateTimer = 0;
                        } else {
                            if (this.currentTask) this.currentTask.release();
                            this.state = 'returning_home';
                            this.currentTask = null;
                        }
                    } else if (this.currentTask.type === 'deliver_work_tools_book_workshop') {
                        if (this.warehouse.takeResource('work_tools', 1) > 0) {
                            this.isCarrying = true;
                            this.carryingType = 'work_tools';
                            this.state = 'going_to_target';
                            const tgt = this._resolveTaskTarget();
                            this.pathWaypoints = tgt ? this._pathFromWarehouseToBuilding(tgt) : [];
                            this.stateTimer = 0;
                        } else {
                            if (this.currentTask) this.currentTask.release();
                            this.state = 'returning_home';
                            this.currentTask = null;
                        }
                    } else if (this.currentTask.type === 'deliver_leather_armor_workshop') {
                        if (this.warehouse.takeResource('leather', 1) > 0) {
                            this.isCarrying = true;
                            this.carryingType = 'leather';
                            this.state = 'going_to_target';
                            const tgt = this._resolveTaskTarget();
                            this.pathWaypoints = tgt ? this._pathFromWarehouseToBuilding(tgt) : [];
                            this.stateTimer = 0;
                        } else {
                            if (this.currentTask) this.currentTask.release();
                            this.state = 'returning_home';
                            this.currentTask = null;
                        }
                    } else if (this.currentTask.type === 'deliver_linen_thread_armor_workshop') {
                        if (this.warehouse.takeResource('linen_thread', 1) > 0) {
                            this.isCarrying = true;
                            this.carryingType = 'linen_thread';
                            this.state = 'going_to_target';
                            const tgt = this._resolveTaskTarget();
                            this.pathWaypoints = tgt ? this._pathFromWarehouseToBuilding(tgt) : [];
                            this.stateTimer = 0;
                        } else {
                            if (this.currentTask) this.currentTask.release();
                            this.state = 'returning_home';
                            this.currentTask = null;
                        }
                    } else if (this.currentTask.type === 'deliver_work_tools_armor_workshop') {
                        if (this.warehouse.takeResource('work_tools', 1) > 0) {
                            this.isCarrying = true;
                            this.carryingType = 'work_tools';
                            this.state = 'going_to_target';
                            const tgt = this._resolveTaskTarget();
                            this.pathWaypoints = tgt ? this._pathFromWarehouseToBuilding(tgt) : [];
                            this.stateTimer = 0;
                        } else {
                            if (this.currentTask) this.currentTask.release();
                            this.state = 'returning_home';
                            this.currentTask = null;
                        }
                    } else if (this.currentTask.type === 'deliver_wood_bronze_weapons_workshop') {
                        if (this.warehouse.takeResource('wood', 1) > 0) {
                            this.isCarrying = true;
                            this.carryingType = 'wood';
                            this.state = 'going_to_target';
                            const tgt = this._resolveTaskTarget();
                            this.pathWaypoints = tgt ? this._pathFromWarehouseToBuilding(tgt) : [];
                            this.stateTimer = 0;
                        } else {
                            if (this.currentTask) this.currentTask.release();
                            this.state = 'returning_home';
                            this.currentTask = null;
                        }
                    } else if (this.currentTask.type === 'deliver_leather_bronze_weapons_workshop') {
                        if (this.warehouse.takeResource('leather', 1) > 0) {
                            this.isCarrying = true;
                            this.carryingType = 'leather';
                            this.state = 'going_to_target';
                            const tgt = this._resolveTaskTarget();
                            this.pathWaypoints = tgt ? this._pathFromWarehouseToBuilding(tgt) : [];
                            this.stateTimer = 0;
                        } else {
                            if (this.currentTask) this.currentTask.release();
                            this.state = 'returning_home';
                            this.currentTask = null;
                        }
                    } else if (this.currentTask.type === 'deliver_linen_thread_bronze_weapons_workshop') {
                        if (this.warehouse.takeResource('linen_thread', 1) > 0) {
                            this.isCarrying = true;
                            this.carryingType = 'linen_thread';
                            this.state = 'going_to_target';
                            const tgt = this._resolveTaskTarget();
                            this.pathWaypoints = tgt ? this._pathFromWarehouseToBuilding(tgt) : [];
                            this.stateTimer = 0;
                        } else {
                            if (this.currentTask) this.currentTask.release();
                            this.state = 'returning_home';
                            this.currentTask = null;
                        }
                    } else if (this.currentTask.type === 'deliver_bronze_weapon_blank_bronze_weapons_workshop') {
                        if (this.warehouse.takeResource('bronze_weapon_blank', 1) > 0) {
                            this.isCarrying = true;
                            this.carryingType = 'bronze_weapon_blank';
                            this.state = 'going_to_target';
                            const tgt = this._resolveTaskTarget();
                            this.pathWaypoints = tgt ? this._pathFromWarehouseToBuilding(tgt) : [];
                            this.stateTimer = 0;
                        } else {
                            if (this.currentTask) this.currentTask.release();
                            this.state = 'returning_home';
                            this.currentTask = null;
                        }
                    } else if (this.currentTask.type === 'deliver_wood' || this.currentTask.type === 'deliver_wood_tavern') {
                        if (this.warehouse.takeResource('wood', 1) > 0) {
                            this.isCarrying = true;
                            this.carryingType = 'wood';
                            this.state = 'going_to_target';
                            const tgt = this._resolveTaskTarget();
                            this.pathWaypoints = tgt ? this._pathFromWarehouseToBuilding(tgt) : [];
                            this.stateTimer = 0;
                            console.log('Работник взял дерево со склада для доставки');
                        } else {
                            console.log('На складе нет дерева для доставки, отменяем задачу');
                            // Освобождаем задачу
                            if (this.currentTask) {
                                this.currentTask.release();
                            }
                            this.state = 'returning_home';
                            this.currentTask = null;
                        }
                    }
                    break;

                case 'going_to_source':
                    if (!this.pathWaypoints || this.pathWaypoints.length === 0) {
                        const src = buildings.find(b => b.id === this.currentTask.sourceId);
                        this.pathWaypoints = src ? this._pathFromWarehouseToBuilding(src) : [];
                    }
                    if (this.pathWaypoints && this.pathWaypoints.length > 0) {
                        if (this.position.moveTowards(this.pathWaypoints[0], wSp, deltaTime)) {
                            this.pathWaypoints.shift();
                            if (this.pathWaypoints.length === 0) {
                                this.state = 'collecting';
                                this.stateTimer = 0;
                            }
                        }
                    }
                    break;

                case 'collecting':
                    this.stateTimer += deltaTime;
                    if (this.stateTimer >= W_COL) {
                        const sourceBuilding = buildings.find(b => b.id === this.currentTask.sourceId);
                        const releaseAndReturn = () => {
                            if (this.currentTask) this.currentTask.release();
                            this.state = 'returning_home';
                            this.currentTask = null;
                        };

                        if (this.currentTask.type === 'collect_product') {
                            const targetType =
                                typeof collectProductStorageKey === 'function'
                                    ? collectProductStorageKey(this.currentTask)
                                    : this.currentTask.productType + 's';
                            if (!this.warehouse || !this.warehouse.hasFreeCapacity || !this.warehouse.hasFreeCapacity(targetType, 1)) {
                                releaseAndReturn();
                                break;
                            }
                            if (sourceBuilding && sourceBuilding.takeResource(targetType, 1) > 0) {
                                this.isCarrying = true;
                                this.carryingType = this.currentTask.productType;
                                this.state = 'returning_home';
                                this.stateTimer = 0;
                                console.log(`Работник собрал ${this.currentTask.productType} с производства`);
                            } else {
                                console.log(`Не удалось собрать ${this.currentTask.productType} с производства`);
                                releaseAndReturn();
                            }
                        } else if (this.currentTask.type === 'collect_wood' || this.currentTask.type === 'collect_wood_oak') {
                            const woodType = this.currentTask.type === 'collect_wood_oak'
                                ? 'wood_oak'
                                : (this.currentTask.productType || 'wood');
                            if (!this.warehouse || !this.warehouse.hasFreeCapacity || !this.warehouse.hasFreeCapacity(woodType, 1)) {
                                releaseAndReturn();
                                break;
                            }
                            if (sourceBuilding && sourceBuilding.takeResource(woodType, 1) > 0) {
                                this.isCarrying = true;
                                this.carryingType = woodType;
                                this.state = 'returning_home';
                                this.stateTimer = 0;
                                console.log('Работник собрал дерево с лесоруба');
                            } else {
                                console.log('Не удалось собрать дерево с лесоруба');
                                releaseAndReturn();
                            }
                        } else if (this.currentTask.type === 'collect_wheat') {
                            if (!this.warehouse || !this.warehouse.hasFreeCapacity || !this.warehouse.hasFreeCapacity('wheat', 1)) {
                                releaseAndReturn();
                                break;
                            }
                            if (sourceBuilding && sourceBuilding.takeResource('wheat', 1) > 0) {
                                this.isCarrying = true;
                                this.carryingType = 'wheat';
                                this.state = 'returning_home';
                                this.stateTimer = 0;
                            } else {
                                releaseAndReturn();
                            }
                        } else if (this.currentTask.type === 'collect_water') {
                            if (!this.warehouse || !this.warehouse.hasFreeCapacity || !this.warehouse.hasFreeCapacity('water', 1)) {
                                releaseAndReturn();
                                break;
                            }
                            const srcW = buildings.find((b) => b.id === this.currentTask.sourceId);
                            const got =
                                srcW && srcW.type === 'well' && typeof srcW.harvest === 'function' ? srcW.harvest(1) : 0;
                            if (got > 0) {
                                this.isCarrying = true;
                                this.carryingType = 'water';
                                this.state = 'returning_home';
                                this.stateTimer = 0;
                            } else {
                                releaseAndReturn();
                            }
                        } else if (this.currentTask.type === 'collect_staff_provision') {
                            const pt = this.currentTask.productType;
                            if (
                                !pt ||
                                (pt !== 'fried_fish' && pt !== 'fried_meat' && pt !== 'drinking_water') ||
                                !this.warehouse ||
                                !this.warehouse.hasFreeCapacity(pt, 1)
                            ) {
                                releaseAndReturn();
                                break;
                            }
                            if (
                                sourceBuilding &&
                                sourceBuilding.type === 'tavern' &&
                                sourceBuilding.takeResource(pt, 1) > 0
                            ) {
                                this.isCarrying = true;
                                this.carryingType = pt;
                                this.state = 'returning_home';
                                this.stateTimer = 0;
                            } else {
                                releaseAndReturn();
                            }
                        } else if (this.currentTask.type === 'collect_fish') {
                            if (!this.warehouse || !this.warehouse.hasFreeCapacity || !this.warehouse.hasFreeCapacity('fish', 1)) {
                                releaseAndReturn();
                                break;
                            }
                            if (sourceBuilding && sourceBuilding.takeResource('fish', 1) > 0) {
                                this.isCarrying = true;
                                this.carryingType = 'fish';
                                this.state = 'returning_home';
                                this.stateTimer = 0;
                                console.log('Работник собрал рыбу с дома рыбака');
                            } else {
                                console.log('Не удалось собрать рыбу');
                                releaseAndReturn();
                            }
                        } else if (this.currentTask.type === 'collect_meat') {
                            if (!this.warehouse || !this.warehouse.hasFreeCapacity || !this.warehouse.hasFreeCapacity('meat', 1)) {
                                releaseAndReturn();
                                break;
                            }
                            if (sourceBuilding && sourceBuilding.takeResource('meat', 1) > 0) {
                                this.isCarrying = true;
                                this.carryingType = 'meat';
                                this.state = 'returning_home';
                                this.stateTimer = 0;
                            } else {
                                releaseAndReturn();
                            }
                        } else if (this.currentTask.type === 'collect_hides') {
                            if (!this.warehouse || !this.warehouse.hasFreeCapacity || !this.warehouse.hasFreeCapacity('hides', 1)) {
                                releaseAndReturn();
                                break;
                            }
                            if (sourceBuilding && sourceBuilding.takeResource('hides', 1) > 0) {
                                this.isCarrying = true;
                                this.carryingType = 'hides';
                                this.state = 'returning_home';
                                this.stateTimer = 0;
                            } else {
                                releaseAndReturn();
                            }
                        } else if (this.currentTask.type === 'collect_sand') {
                            if (!this.warehouse || !this.warehouse.hasFreeCapacity || !this.warehouse.hasFreeCapacity('sand', 1)) {
                                releaseAndReturn();
                                break;
                            }
                            if (sourceBuilding && sourceBuilding.takeResource('sand', 1) > 0) {
                                this.isCarrying = true;
                                this.carryingType = 'sand';
                                this.state = 'returning_home';
                                this.stateTimer = 0;
                                console.log('Работник собрал песок с участка пескокопателя');
                            } else {
                                console.log('Не удалось собрать песок');
                                releaseAndReturn();
                            }
                        } else if (this.currentTask.type === 'collect_clay') {
                            if (!this.warehouse || !this.warehouse.hasFreeCapacity || !this.warehouse.hasFreeCapacity('clay', 1)) {
                                releaseAndReturn();
                                break;
                            }
                            if (sourceBuilding && sourceBuilding.takeResource('clay', 1) > 0) {
                                this.isCarrying = true;
                                this.carryingType = 'clay';
                                this.state = 'returning_home';
                                this.stateTimer = 0;
                                console.log('Работник собрал глину с дома глиномеса');
                            } else {
                                console.log('Не удалось собрать глину');
                                releaseAndReturn();
                            }
                        } else if (this.currentTask.type === 'collect_copper') {
                            if (!this.warehouse || !this.warehouse.hasFreeCapacity || !this.warehouse.hasFreeCapacity('copper', 1)) {
                                releaseAndReturn();
                                break;
                            }
                            if (sourceBuilding && sourceBuilding.takeResource('copper', 1) > 0) {
                                this.isCarrying = true;
                                this.carryingType = 'copper';
                                this.state = 'returning_home';
                                this.stateTimer = 0;
                            } else {
                                releaseAndReturn();
                            }
                        } else if (this.currentTask.type === 'collect_tin') {
                            if (!this.warehouse || !this.warehouse.hasFreeCapacity || !this.warehouse.hasFreeCapacity('tin', 1)) {
                                releaseAndReturn();
                                break;
                            }
                            if (sourceBuilding && sourceBuilding.takeResource('tin', 1) > 0) {
                                this.isCarrying = true;
                                this.carryingType = 'tin';
                                this.state = 'returning_home';
                                this.stateTimer = 0;
                            } else {
                                releaseAndReturn();
                            }
                        } else if (this.currentTask.type === 'collect_stone') {
                            if (!this.warehouse || !this.warehouse.hasFreeCapacity || !this.warehouse.hasFreeCapacity('stone', 1)) {
                                releaseAndReturn();
                                break;
                            }
                            if (sourceBuilding && sourceBuilding.takeResource('stone', 1) > 0) {
                                this.isCarrying = true;
                                this.carryingType = 'stone';
                                this.state = 'returning_home';
                                this.stateTimer = 0;
                                console.log('Работник собрал каменные блоки с дома каменотеса');
                            } else {
                                console.log('Не удалось собрать каменные блоки');
                                releaseAndReturn();
                            }
                        } else if (this.currentTask.type === 'collect_planks') {
                            if (!this.warehouse || !this.warehouse.hasFreeCapacity || !this.warehouse.hasFreeCapacity('planks', 1)) {
                                releaseAndReturn();
                                break;
                            }
                            if (sourceBuilding && sourceBuilding.takeResource('planks', 1) > 0) {
                                this.isCarrying = true;
                                this.carryingType = 'planks';
                                this.state = 'returning_home';
                                this.stateTimer = 0;
                                console.log('Работник собрал доски с лесопилки');
                            } else {
                                console.log('Не удалось собрать доски с лесопилки');
                                releaseAndReturn();
                            }
                        } else if (this.currentTask.type === 'collect_flour') {
                            if (!this.warehouse || !this.warehouse.hasFreeCapacity || !this.warehouse.hasFreeCapacity('flour', 1)) {
                                releaseAndReturn();
                                break;
                            }
                            if (sourceBuilding && sourceBuilding.takeResource('flour', 1) > 0) {
                                this.isCarrying = true;
                                this.carryingType = 'flour';
                                this.state = 'returning_home';
                                this.stateTimer = 0;
                            } else {
                                releaseAndReturn();
                            }
                        } else if (this.currentTask.type === 'collect_bread') {
                            if (!this.warehouse || !this.warehouse.hasFreeCapacity || !this.warehouse.hasFreeCapacity('bread', 1)) {
                                releaseAndReturn();
                                break;
                            }
                            if (sourceBuilding && sourceBuilding.takeResource('bread', 1) > 0) {
                                this.isCarrying = true;
                                this.carryingType = 'bread';
                                this.state = 'returning_home';
                                this.stateTimer = 0;
                            } else {
                                releaseAndReturn();
                            }
                        } else if (this.currentTask.type === 'collect_sausage') {
                            if (!this.warehouse || !this.warehouse.hasFreeCapacity || !this.warehouse.hasFreeCapacity('sausage', 1)) {
                                releaseAndReturn();
                                break;
                            }
                            if (sourceBuilding && sourceBuilding.takeResource('sausage', 1) > 0) {
                                this.isCarrying = true;
                                this.carryingType = 'sausage';
                                this.state = 'returning_home';
                                this.stateTimer = 0;
                            } else {
                                releaseAndReturn();
                            }
                        } else if (this.currentTask.type === 'collect_leather') {
                            if (!this.warehouse || !this.warehouse.hasFreeCapacity || !this.warehouse.hasFreeCapacity('leather', 1)) {
                                releaseAndReturn();
                                break;
                            }
                            if (sourceBuilding && sourceBuilding.takeResource('leather', 1) > 0) {
                                this.isCarrying = true;
                                this.carryingType = 'leather';
                                this.state = 'returning_home';
                                this.stateTimer = 0;
                            } else {
                                releaseAndReturn();
                            }
                        } else if (this.currentTask.type === 'collect_flax') {
                            if (!this.warehouse || !this.warehouse.hasFreeCapacity || !this.warehouse.hasFreeCapacity('flax', 1)) {
                                releaseAndReturn();
                                break;
                            }
                            if (sourceBuilding && sourceBuilding.takeResource('flax', 1) > 0) {
                                this.isCarrying = true;
                                this.carryingType = 'flax';
                                this.state = 'returning_home';
                                this.stateTimer = 0;
                            } else {
                                releaseAndReturn();
                            }
                        } else if (this.currentTask.type === 'collect_linen_thread') {
                            if (!this.warehouse || !this.warehouse.hasFreeCapacity || !this.warehouse.hasFreeCapacity('linen_thread', 1)) {
                                releaseAndReturn();
                                break;
                            }
                            if (sourceBuilding && sourceBuilding.takeResource('linen_thread', 1) > 0) {
                                this.isCarrying = true;
                                this.carryingType = 'linen_thread';
                                this.state = 'returning_home';
                                this.stateTimer = 0;
                            } else {
                                releaseAndReturn();
                            }
                        } else if (this.currentTask.type === 'collect_paper') {
                            if (!this.warehouse || !this.warehouse.hasFreeCapacity || !this.warehouse.hasFreeCapacity('paper', 1)) {
                                releaseAndReturn();
                                break;
                            }
                            if (sourceBuilding && sourceBuilding.takeResource('paper', 1) > 0) {
                                this.isCarrying = true;
                                this.carryingType = 'paper';
                                this.state = 'returning_home';
                                this.stateTimer = 0;
                            } else {
                                releaseAndReturn();
                            }
                        } else if (this.currentTask.type === 'collect_coal') {
                            if (!this.warehouse || !this.warehouse.hasFreeCapacity || !this.warehouse.hasFreeCapacity('coal', 1)) {
                                releaseAndReturn();
                                break;
                            }
                            if (sourceBuilding && sourceBuilding.takeResource('coal', 1) > 0) {
                                this.isCarrying = true;
                                this.carryingType = 'coal';
                                this.state = 'returning_home';
                                this.stateTimer = 0;
                            } else {
                                releaseAndReturn();
                            }
                        } else if (this.currentTask.type === 'collect_copper_ingot') {
                            if (!this.warehouse || !this.warehouse.hasFreeCapacity || !this.warehouse.hasFreeCapacity('copper_ingot', 1)) {
                                releaseAndReturn();
                                break;
                            }
                            if (sourceBuilding && sourceBuilding.takeResource('copper_ingot', 1) > 0) {
                                this.isCarrying = true;
                                this.carryingType = 'copper_ingot';
                                this.state = 'returning_home';
                                this.stateTimer = 0;
                            } else {
                                releaseAndReturn();
                            }
                        } else if (this.currentTask.type === 'collect_tin_ingot') {
                            if (!this.warehouse || !this.warehouse.hasFreeCapacity || !this.warehouse.hasFreeCapacity('tin_ingot', 1)) {
                                releaseAndReturn();
                                break;
                            }
                            if (sourceBuilding && sourceBuilding.takeResource('tin_ingot', 1) > 0) {
                                this.isCarrying = true;
                                this.carryingType = 'tin_ingot';
                                this.state = 'returning_home';
                                this.stateTimer = 0;
                            } else {
                                releaseAndReturn();
                            }
                        } else if (this.currentTask.type === 'collect_bronze_ingot') {
                            if (!this.warehouse || !this.warehouse.hasFreeCapacity || !this.warehouse.hasFreeCapacity('bronze_ingot', 1)) {
                                releaseAndReturn();
                                break;
                            }
                            if (sourceBuilding && sourceBuilding.takeResource('bronze_ingot', 1) > 0) {
                                this.isCarrying = true;
                                this.carryingType = 'bronze_ingot';
                                this.state = 'returning_home';
                                this.stateTimer = 0;
                            } else {
                                releaseAndReturn();
                            }
                        } else if (this.currentTask.type === 'collect_bronze_weapon_blank') {
                            if (!this.warehouse || !this.warehouse.hasFreeCapacity || !this.warehouse.hasFreeCapacity('bronze_weapon_blank', 1)) {
                                releaseAndReturn();
                                break;
                            }
                            if (sourceBuilding && sourceBuilding.takeResource('bronze_weapon_blank', 1) > 0) {
                                this.isCarrying = true;
                                this.carryingType = 'bronze_weapon_blank';
                                this.state = 'returning_home';
                                this.stateTimer = 0;
                            } else {
                                releaseAndReturn();
                            }
                        } else if (this.currentTask.type === 'collect_work_tools') {
                            if (!this.warehouse || !this.warehouse.hasFreeCapacity || !this.warehouse.hasFreeCapacity('work_tools', 1)) {
                                releaseAndReturn();
                                break;
                            }
                            if (sourceBuilding && sourceBuilding.takeResource('work_tools', 1) > 0) {
                                this.isCarrying = true;
                                this.carryingType = 'work_tools';
                                this.state = 'returning_home';
                                this.stateTimer = 0;
                            } else {
                                releaseAndReturn();
                            }
                        } else if (this.currentTask.type === 'collect_pig') {
                            if (!this.warehouse || !this.warehouse.hasFreeCapacity || !this.warehouse.hasFreeCapacity('pig', 1)) {
                                releaseAndReturn();
                                break;
                            }
                            if (sourceBuilding && sourceBuilding.takeResource('pig', 1) > 0) {
                                this.isCarrying = true;
                                this.carryingType = 'pig';
                                this.state = 'returning_home';
                                this.stateTimer = 0;
                            } else {
                                releaseAndReturn();
                            }
                        }
                    }
                    break;

                case 'going_to_target':
                    if (!this.pathWaypoints || this.pathWaypoints.length === 0) {
                        const tgt = this._resolveTaskTarget();
                        this.pathWaypoints = tgt ? this._pathFromWarehouseToBuilding(tgt) : [];
                    }
                    if (this.pathWaypoints && this.pathWaypoints.length > 0) {
                        if (this.position.moveTowards(this.pathWaypoints[0], wSp, deltaTime)) {
                            this.pathWaypoints.shift();
                            if (this.pathWaypoints.length === 0) {
                                this.state = 'delivering';
                                this.stateTimer = 0;
                            }
                        }
                    }
                    break;

                case 'delivering':
                    this.stateTimer += deltaTime;
                    if (this.stateTimer >= W_DEL) {
                        const targetBuilding = this._resolveTaskTarget();
                        if (targetBuilding && this.isCarrying) {
                            if (this.currentTask.type === 'deliver_build_material') {
                                const mat = this.carryingType;
                                let con = null;
                                if (targetBuilding.upgradeConstruction && targetBuilding.upgradeConstruction.status !== 'done') {
                                    con = targetBuilding.upgradeConstruction;
                                } else if (targetBuilding.construction && targetBuilding.construction.status !== 'done') {
                                    con = targetBuilding.construction;
                                }
                                if (con) {
                                    const req = con.required || {};
                                    const del = con.delivered || {};
                                    const needAmt = Math.max(0, Math.floor(Number(req[mat] || 0)));
                                    const haveAmt = Math.max(0, Math.floor(Number(del[mat] || 0)));
                                    if (haveAmt < needAmt) {
                                        del[mat] = haveAmt + 1;
                                        con.delivered = del;
                                        const ready = Object.keys(req).every((k) => (del[k] || 0) >= (req[k] || 0));
                                        if (ready && con.status === 'pending_materials') {
                                            con.status = 'ready_to_build';
                                        }
                                    } else if (this.warehouse && typeof this.warehouse.addResource === 'function') {
                                        this.warehouse.addResource(mat, 1);
                                    }
                                }
                            } else
                            if (this.carryingType === 'wood' && this.currentTask.type === 'deliver_wood_carpenter') {
                                targetBuilding.addResource('wood', 1);
                                console.log('Работник доставил дерево в столярную');
                            } else if (this.carryingType === 'planks' && this.currentTask.type === 'deliver_planks_carpenter') {
                                targetBuilding.addResource('planks', 1);
                                console.log('Работник доставил доски в столярную');
                            } else if (this.carryingType === 'clay' && this.currentTask.type === 'deliver_clay_pottery') {
                                targetBuilding.addResource('clay', 1);
                                console.log('Работник доставил глину в гончарную');
                            } else if (this.currentTask.type === 'deliver_universal_material') {
                                targetBuilding.addResource(this.carryingType, 1);
                            } else if (this.currentTask.type === 'deliver_food_tavern' &&
                                (this.carryingType === 'fish' || this.carryingType === 'meat' || this.carryingType === 'water')) {
                                targetBuilding.addResource(this.carryingType, 1);
                            } else if (this.carryingType === 'wood' && this.currentTask.type === 'deliver_wood') {
                                targetBuilding.addResource('wood', 1);
                                console.log('Работник доставил дерево на лесопилку');
                            } else if (this.carryingType === 'wheat' && this.currentTask.type === 'deliver_wheat') {
                                targetBuilding.addResource('wheat', 1);
                            } else if (this.carryingType === 'flour' && this.currentTask.type === 'deliver_flour_bakery') {
                                targetBuilding.addResource('flour', 1);
                            } else if (this.carryingType === 'wheat' && this.currentTask.type === 'deliver_wheat_pig_farm') {
                                targetBuilding.addResource('wheat', 1);
                            } else if (this.carryingType === 'water' &&
                                (this.currentTask.type === 'deliver_water_bakery' ||
                                    this.currentTask.type === 'deliver_water_pig_farm')) {
                                targetBuilding.addResource('water', 1);
                            } else if (this.carryingType === 'pig' &&
                                (this.currentTask.type === 'deliver_pig_butcher_shop')) {
                                targetBuilding.addResource('pig', 1);
                            } else if (this.carryingType === 'meat' &&
                                this.currentTask.type === 'deliver_meat_sausage_factory') {
                                targetBuilding.addResource('meat', 1);
                            } else if (this.carryingType === 'hides' &&
                                this.currentTask.type === 'deliver_hides_tannery') {
                                targetBuilding.addResource('hides', 1);
                            } else if (this.carryingType === 'flax' &&
                                this.currentTask.type === 'deliver_flax_spinning_workshop') {
                                targetBuilding.addResource('flax', 1);
                            } else if (this.carryingType === 'wood' &&
                                this.currentTask.type === 'deliver_wood_paper_factory') {
                                targetBuilding.addResource('wood', 1);
                            } else if (this.carryingType === 'paper' &&
                                this.currentTask.type === 'deliver_paper_book_workshop') {
                                targetBuilding.addResource('paper', 1);
                            } else if (this.carryingType === 'work_tools' &&
                                this.currentTask.type === 'deliver_work_tools_book_workshop') {
                                targetBuilding.addResource('work_tools', 1);
                            } else if (this.carryingType === 'leather' &&
                                this.currentTask.type === 'deliver_leather_armor_workshop') {
                                targetBuilding.addResource('leather', 1);
                            } else if (this.carryingType === 'linen_thread' &&
                                this.currentTask.type === 'deliver_linen_thread_armor_workshop') {
                                targetBuilding.addResource('linen_thread', 1);
                            } else if (this.carryingType === 'work_tools' &&
                                this.currentTask.type === 'deliver_work_tools_armor_workshop') {
                                targetBuilding.addResource('work_tools', 1);
                            } else if (this.carryingType === 'wood' &&
                                this.currentTask.type === 'deliver_wood_bronze_weapons_workshop') {
                                targetBuilding.addResource('wood', 1);
                            } else if (this.carryingType === 'leather' &&
                                this.currentTask.type === 'deliver_leather_bronze_weapons_workshop') {
                                targetBuilding.addResource('leather', 1);
                            } else if (this.carryingType === 'linen_thread' &&
                                this.currentTask.type === 'deliver_linen_thread_bronze_weapons_workshop') {
                                targetBuilding.addResource('linen_thread', 1);
                            } else if (this.carryingType === 'bronze_weapon_blank' &&
                                this.currentTask.type === 'deliver_bronze_weapon_blank_bronze_weapons_workshop') {
                                targetBuilding.addResource('bronze_weapon_blank', 1);
                            } else if (this.carryingType === 'wood' && this.currentTask.type === 'deliver_wood_charcoal_hut') {
                                targetBuilding.addResource('wood', 1);
                            } else if (this.carryingType === 'copper' && this.currentTask.type === 'deliver_copper_smeltery') {
                                targetBuilding.addResource('copper', 1);
                            } else if (this.carryingType === 'coal' &&
                                (this.currentTask.type === 'deliver_coal_smeltery' ||
                                    this.currentTask.type === 'deliver_coal_tin_smeltery' ||
                                    this.currentTask.type === 'deliver_coal_bronze_smeltery' ||
                                    this.currentTask.type === 'deliver_coal_bronze_forge' ||
                                    this.currentTask.type === 'deliver_coal_boilermaker_hut')) {
                                targetBuilding.addResource('coal', 1);
                            } else if (this.carryingType === 'bronze_ingot' &&
                                this.currentTask.type === 'deliver_bronze_ingot_bronze_forge') {
                                targetBuilding.addResource('bronze_ingot', 1);
                            } else if (this.carryingType === 'tin' && this.currentTask.type === 'deliver_tin_smeltery') {
                                targetBuilding.addResource('tin', 1);
                            } else if (this.carryingType === 'tin_ingot' &&
                                (this.currentTask.type === 'deliver_tin_ingot_bronze_smeltery' ||
                                    this.currentTask.type === 'deliver_tin_ingot_boilermaker_hut')) {
                                targetBuilding.addResource('tin_ingot', 1);
                            } else if (this.carryingType === 'copper_ingot' &&
                                (this.currentTask.type === 'deliver_copper_ingot_bronze_smeltery' ||
                                    this.currentTask.type === 'deliver_copper_ingot_boilermaker_hut')) {
                                targetBuilding.addResource('copper_ingot', 1);
                            } else if (this.carryingType === 'wood' && this.currentTask.type === 'deliver_wood_tavern') {
                                targetBuilding.addResource('wood', 1);
                            }
                            this.isCarrying = false;
                            this.carryingType = null;
                        }
                        this.state = 'returning_home';
                        this.stateTimer = 0;
                    }
                    break;

                case 'returning_home': {
                    const whGoal = this.warehouse ? this._workWorldVec(this.warehouse) : this.homePosition;
                    const cell = typeof NAV_CELL === 'number' ? NAV_CELL : 25;
                    const arriveEps = Math.max(10, cell * 0.45);
                    const atHome = !!(whGoal && this.position.distanceTo(whGoal) <= arriveEps);
                    if (atHome) {
                        this.position.x = whGoal.x;
                        this.position.y = whGoal.y;
                        this.pathWaypoints = [];
                    } else if (!this.pathWaypoints || this.pathWaypoints.length === 0) {
                        this.pathWaypoints = this.warehouse
                            ? this._pathReturnToWarehouse()
                            : pathWaypointsOrFallback(findPath(this.position, this.homePosition, []), this.homePosition);
                    }
                    const speed = wSp * (1 - (this.isCarrying ? wCarry : 0));
                    if (!atHome && this.pathWaypoints && this.pathWaypoints.length > 0) {
                        if (this.position.moveTowards(this.pathWaypoints[0], speed, deltaTime)) {
                            this.pathWaypoints.shift();
                        }
                    }
                    if (atHome || !this.pathWaypoints || this.pathWaypoints.length === 0) {
                        if (this.isCarrying && this.warehouse) {
                            if (this.carryingType === 'wood') {
                                this.warehouse.addResource('wood', 1);
                                console.log('Работник добавил дерево на склад');
                            } else if (this.carryingType === 'wood_oak') {
                                this.warehouse.addResource('wood_oak', 1);
                                console.log('Работник добавил дубовую древесину на склад');
                            } else if (this.carryingType === 'planks') {
                                this.warehouse.addResource('planks', 1);
                                console.log('Работник добавил доски на склад');
                            } else if (this.carryingType === 'sand') {
                                this.warehouse.addResource('sand', 1);
                                console.log('Работник добавил песок на склад');
                            } else if (this.carryingType === 'clay') {
                                this.warehouse.addResource('clay', 1);
                                console.log('Работник добавил глину на склад');
                            } else if (this.carryingType === 'copper') {
                                this.warehouse.addResource('copper', 1);
                            } else if (this.carryingType === 'tin') {
                                this.warehouse.addResource('tin', 1);
                            } else if (this.carryingType === 'stone') {
                                this.warehouse.addResource('stone', 1);
                                console.log('Работник добавил каменные блоки на склад');
                            } else if (this.carryingType === 'fish') {
                                this.warehouse.addResource('fish', 1);
                                console.log('Работник добавил рыбу на склад');
                            } else if (this.carryingType === 'meat') {
                                this.warehouse.addResource('meat', 1);
                            } else if (this.carryingType === 'hides') {
                                this.warehouse.addResource('hides', 1);
                            } else if (this.carryingType === 'wheat') {
                                this.warehouse.addResource('wheat', 1);
                            } else if (this.carryingType === 'flour') {
                                this.warehouse.addResource('flour', 1);
                            } else if (this.carryingType === 'bread') {
                                this.warehouse.addResource('bread', 1);
                            } else if (this.carryingType === 'sausage') {
                                this.warehouse.addResource('sausage', 1);
                            } else if (this.carryingType === 'leather') {
                                this.warehouse.addResource('leather', 1);
                            } else if (this.carryingType === 'flax') {
                                this.warehouse.addResource('flax', 1);
                            } else if (this.carryingType === 'linen_thread') {
                                this.warehouse.addResource('linen_thread', 1);
                            } else if (this.carryingType === 'paper') {
                                this.warehouse.addResource('paper', 1);
                            } else if (this.carryingType === 'coal') {
                                this.warehouse.addResource('coal', 1);
                            } else if (this.carryingType === 'copper_ingot') {
                                this.warehouse.addResource('copper_ingot', 1);
                            } else if (this.carryingType === 'tin_ingot') {
                                this.warehouse.addResource('tin_ingot', 1);
                            } else if (this.carryingType === 'bronze_ingot') {
                                this.warehouse.addResource('bronze_ingot', 1);
                            } else if (this.carryingType === 'bronze_weapon_blank') {
                                this.warehouse.addResource('bronze_weapon_blank', 1);
                            } else if (this.carryingType === 'work_tools') {
                                this.warehouse.addResource('work_tools', 1);
                            } else if (this.carryingType === 'pig') {
                                this.warehouse.addResource('pig', 1);
                            } else if (this.carryingType === 'water') {
                                this.warehouse.addResource('water', 1);
                            } else if (this.carryingType === 'fried_fish') {
                                this.warehouse.addResource('fried_fish', 1);
                            } else if (this.carryingType === 'fried_meat') {
                                this.warehouse.addResource('fried_meat', 1);
                            } else if (this.carryingType === 'drinking_water') {
                                this.warehouse.addResource('drinking_water', 1);
                            } else if (this.carryingType === 'furniture' || this.carryingType === 'wooden_tableware') {
                                this.warehouse.addResource(this.carryingType, 1);
                            } else if (['table', 'chair', 'stool', 'roof_tile', 'clay_ware'].includes(this.carryingType)) {
                                this.warehouse.addResource(this.carryingType + 's', 1);
                                console.log(`Работник добавил ${this.carryingType} на склад`);
                            }
                            this.isCarrying = false;
                            this.carryingType = null;
                        }

                        if (this.currentTask) {
                            globalQueue.completeTask(this.currentTask.id);
                            console.log('Задача завершена:', this.currentTask.getDescription());
                        }
                        this.state = 'idle';
                        this.currentTask = null;
                        this.stateTimer = 0;
                    }
                    break;
                }
            }
        }

        draw(ctx) {
            let color = '#00FF00';
            if (this.isCarrying) {
                if (this.carryingType === 'wood') color = '#8B4513';
                else if (this.carryingType === 'sand') color = '#e6c56c';
                else if (this.carryingType === 'clay') color = '#a0522d';
                else if (this.carryingType === 'copper') color = '#cd7f32';
                else if (this.carryingType === 'tin') color = '#90a4ae';
                else if (this.carryingType === 'stone') color = '#78909c';
                else if (this.carryingType === 'fish') color = '#29b6f6';
                else if (this.carryingType === 'meat') color = '#c62828';
                else if (this.carryingType === 'hides') color = '#d7ccc8';
                else if (this.carryingType === 'wheat') color = '#E6C34A';
                else if (this.carryingType === 'flour') color = '#F5F5DC';
                else if (this.carryingType === 'bread') color = '#D2691E';
                else if (this.carryingType === 'sausage') color = '#bc6c25';
                else if (this.carryingType === 'leather') color = '#6d4c41';
                else if (this.carryingType === 'flax') color = '#a8d4e6';
                else if (this.carryingType === 'linen_thread') color = '#c9b896';
                else if (this.carryingType === 'paper') color = '#f5f0e6';
                else if (this.carryingType === 'coal') color = '#212121';
                else if (this.carryingType === 'copper_ingot') color = '#cd7f32';
                else if (this.carryingType === 'tin_ingot') color = '#b0bec5';
                else if (this.carryingType === 'bronze_ingot') color = '#8d6e63';
                else if (this.carryingType === 'bronze_weapon_blank') color = '#a1887f';
                else if (this.carryingType === 'bronze_weapon_blank') color = '#a1887f';
                else if (this.carryingType === 'work_tools') color = '#455a64';
                else if (this.carryingType === 'pig') color = '#f48fb1';
                else if (this.carryingType === 'water') color = '#4fc3f7';
                else if (this.carryingType === 'planks') color = '#DEB887';
                else if (this.carryingType === 'table') color = '#8B0000';
                else if (this.carryingType === 'chair') color = '#00008B';
                else if (this.carryingType === 'stool') color = '#006400';
                else if (this.carryingType === 'roof_tile') color = '#b71c1c';
                else if (this.carryingType === 'clay_ware') color = '#d84315';
                else if (this.carryingType === 'furniture') color = '#6d4c41';
                else if (this.carryingType === 'wooden_tableware') color = '#8d6e63';
            }

            const toScreen = (wx, wy) => typeof worldToScreenWithCamera === 'function'
                ? worldToScreenWithCamera(wx, wy) : { x: wx, y: wy };
            const sc = (typeof cameraScale !== 'undefined') ? cameraScale : 1;
            let pos = toScreen(this.position.x, this.position.y);
            let r;
            if (typeof drawCharacterSpriteAtWorld === 'function') {
                r = drawCharacterSpriteAtWorld(ctx, 'warehouse', this.facing, this.position.x, this.position.y, {
                    fillStyle: color,
                    radius: 4
                });
                pos = r.pos;
            } else {
                ctx.save();
                if (typeof isometricView !== 'undefined' && isometricView) ctx.setTransform(1, 0, 0, 1, 0, 0);
                ctx.fillStyle = color;
                ctx.beginPath();
                ctx.arc(pos.x, pos.y, 4 * sc, 0, Math.PI * 2);
                ctx.fill();
                ctx.restore();
                r = { pos, sw: 40 * sc, sh: 40 * sc, scale: sc, sprite: false };
            }
            const scale = r.scale;
            const sw = r.sw;

            if (r.sprite && this.isCarrying) {
                ctx.save();
                if (typeof isometricView !== 'undefined' && isometricView) ctx.setTransform(1, 0, 0, 1, 0, 0);
                const off = Math.max(5, sw * 0.14);
                ctx.fillStyle = color;
                ctx.beginPath();
                ctx.arc(pos.x + off, pos.y - off, 4 * scale, 0, Math.PI * 2);
                ctx.fill();
                ctx.restore();
            }

            // Линии до цели у грузчиков убраны: оставляем только спрайт/маркер работника.
        }
    }
