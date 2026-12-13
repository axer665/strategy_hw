// Грузчик дома строителя: возит стройматериалы к стройплощадкам.
class BuilderHauler {
    constructor(hut) {
        this.hut = hut;
        this.id = Math.random().toString(36).substr(2, 9);
        this.state = 'idle';
        this.stateTimer = 0;
        this.currentTask = null;
        const hp =
            typeof getBuildingWorkWorldPosition === 'function' ? getBuildingWorkWorldPosition(hut) : hut.position;
        this.position = new Vector2(hp.x, hp.y);
        this.homePosition = new Vector2(hp.x, hp.y);
        this.pathWaypoints = [];
        this.facing = 's';
        this.isCarrying = false;
        this.carryingType = null;
        this.sourceWarehouseId = null;
        this.lastProvisionFetchTime = 0;
        this._provTavern = null;
        this._provPt = null;
        this._provCarry = null;
        /** Здание, из которого идём на склад за материалом (после доставки на стройку). */
        this._haulPathExitBuildingId = null;
        /** true — уже шли по waypoints к складу; без этого takeResource срабатывает в том же кадре, что и построение пути. */
        this._haulWalkedToSourceLeg = false;
    }

    _nearestTavernWithResource(productType) {
        let best = null;
        let bestD = Infinity;
        if (typeof buildings === 'undefined' || !Array.isArray(buildings)) return null;
        for (const b of buildings) {
            if (!b || b.type !== 'tavern') continue;
            if ((b.getResourceAmount(productType) || 0) < 1) continue;
            if (
                productType === 'drinking_water' &&
                typeof b.getVisitorWaterClaimable === 'function' &&
                b.getVisitorWaterClaimable() < 1
            ) {
                continue;
            }
            if (
                (productType === 'fried_fish' || productType === 'fried_meat') &&
                typeof b.getVisitorFoodClaimable === 'function' &&
                b.getVisitorFoodClaimable() < 1
            ) {
                continue;
            }
            const d = this.position.distanceTo(b.position);
            if (d < bestD) {
                bestD = d;
                best = b;
            }
        }
        return best;
    }

    _hutProvisionWant() {
        const h = this.hut;
        if (!h || typeof getStaffWorkerCount !== 'function') return null;
        const W = getStaffWorkerCount(h);
        const food = (h.getResourceAmount('fried_fish') || 0) + (h.getResourceAmount('fried_meat') || 0);
        const water = h.getResourceAmount('drinking_water') || 0;
        if (water < W && h.hasFreeCapacity && h.hasFreeCapacity('drinking_water', 1)) {
            const t = this._nearestTavernWithResource('drinking_water');
            if (t) return { pt: 'drinking_water', tavern: t };
        }
        if (food < W) {
            let t = this._nearestTavernWithResource('fried_fish');
            let pt = 'fried_fish';
            if (!t) {
                t = this._nearestTavernWithResource('fried_meat');
                pt = 'fried_meat';
            }
            if (t && h.hasFreeCapacity(pt, 1)) return { pt, tavern: t };
        }
        return null;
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

    _findPendingBuildTask() {
        if (!globalQueue || !globalQueue.tasks) return null;
        let best = null;
        for (const task of globalQueue.tasks.values()) {
            if (!task || task.type !== 'deliver_build_material') continue;
            const siteNeed =
                typeof getBuildMaterialStillNeededOnSite === 'function'
                    ? getBuildMaterialStillNeededOnSite(task.targetId, task.productType)
                    : null;
            if (siteNeed !== null && siteNeed <= 0) continue;
            const openSlots =
                typeof getBuildMaterialOpenTripSlots === 'function'
                    ? getBuildMaterialOpenTripSlots(task.targetId, task.productType)
                    : null;
            if (openSlots !== null && openSlots <= 0) continue;
            const remRaw = task.buildMaterialUnitsRemaining;
            if (remRaw === undefined) {
                if (task.status !== 'pending' && task.status !== 'assigned') continue;
            } else {
                const rem = Math.max(0, Math.floor(Number(remRaw)));
                if (rem <= 0) continue;
                if (task.status !== 'pending' && task.status !== 'assigned' && task.status !== 'in_progress') continue;
            }
            const pr =
                typeof getConstructionPriorityForTargetId === 'function'
                    ? getConstructionPriorityForTargetId(task.targetId)
                    : 0;
            const bestPr =
                best && typeof getConstructionPriorityForTargetId === 'function'
                    ? getConstructionPriorityForTargetId(best.targetId)
                    : 0;
            if (!best || pr > bestPr || (pr === bestPr && task.createdAt < best.createdAt)) {
                best = task;
            }
        }
        return best;
    }

    /** Сбросить рейс, если потребность закрыта или слотов под параллельную доставку нет. */
    _abortRedundantBuildMaterialTrip() {
        const task = this.currentTask;
        if (!task || task.type !== 'deliver_build_material') {
            return false;
        }
        const tid = task.targetId;
        const mat = task.productType;
        const siteNeed =
            typeof getBuildMaterialStillNeededOnSite === 'function'
                ? getBuildMaterialStillNeededOnSite(tid, mat)
                : null;
        if (siteNeed !== null && siteNeed <= 0) {
            this._releaseTask();
            this._beginReturningHome();
            return true;
        }
        if (!this.isCarrying) {
            const openSlots =
                typeof getBuildMaterialOpenTripSlots === 'function'
                    ? getBuildMaterialOpenTripSlots(tid, mat)
                    : null;
            const active =
                typeof getBuildMaterialActiveTripCount === 'function'
                    ? getBuildMaterialActiveTripCount(tid, mat)
                    : 0;
            const maxP =
                typeof getBuildMaterialMaxParallelTrips === 'function'
                    ? getBuildMaterialMaxParallelTrips(tid, mat)
                    : null;
            if (openSlots !== null && openSlots <= 0 && maxP !== null && active > maxP) {
                this._releaseTask();
                this._beginReturningHome();
                return true;
            }
        }
        return false;
    }

    _findTargetById(id) {
        if (!id) return null;
        if (typeof findSettlementTargetById === 'function') {
            return findSettlementTargetById(id);
        }
        return buildings.find((b) => b.id === id) || null;
    }

    _agentNearBuildingWork(building) {
        if (!building || !this.position) return false;
        const wp =
            typeof getBuildingWorkWorldPosition === 'function'
                ? getBuildingWorkWorldPosition(building)
                : building.position;
        if (!wp) return false;
        const cell = typeof NAV_CELL === 'number' ? NAV_CELL : 25;
        const needR =
            CONFIG.WORKER_NEEDS && typeof CONFIG.WORKER_NEEDS.NEED_HOME_RADIUS_PX === 'number'
                ? CONFIG.WORKER_NEEDS.NEED_HOME_RADIUS_PX
                : 56;
        const r = Math.max(needR, cell * 1.2);
        return this.position.distanceTo(wp) <= r;
    }

    /** Здание-«якорь» для выхода домой: только если возчик ещё у его рабочего тайла. */
    _haulPathExitBuildingForReturn() {
        const bid = this._haulPathExitBuildingId;
        if (!bid) return null;
        const b =
            (typeof warehouses !== 'undefined' && warehouses.find((w) => w && w.id === bid)) ||
            (typeof buildings !== 'undefined' && buildings.find((bld) => bld && bld.id === bid)) ||
            this._findTargetById(bid);
        return b && this._agentNearBuildingWork(b) ? b : null;
    }

    /**
     * @param {{ keepHaulExitAnchor?: boolean }} [options]
     * keepHaulExitAnchor — после доставки у стройки: путь «выход со стройки → дом».
     */
    _beginReturningHome(options = {}) {
        if (!options.keepHaulExitAnchor) {
            this._haulPathExitBuildingId = null;
        }
        this.state = 'returning_home';
        this.stateTimer = 0;
        this.pathWaypoints = [];
        this._haulWalkedToSourceLeg = false;
    }

    _buildReturnHomePathWaypoints() {
        const h = this.hut;
        const hg =
            h && typeof getBuildingWorkWorldPosition === 'function'
                ? getBuildingWorkWorldPosition(h)
                : h && h.position;
        const goal = hg ? new Vector2(hg.x, hg.y) : null;
        let fromB = this._haulPathExitBuildingForReturn();
        if (!fromB && this.sourceWarehouseId && typeof warehouses !== 'undefined') {
            const wh = warehouses.find((w) => w && w.id === this.sourceWarehouseId) || null;
            if (wh && this._agentNearBuildingWork(wh)) fromB = wh;
        }
        if (!fromB && this.currentTask && this.currentTask.targetId) {
            const t = this._findTargetById(this.currentTask.targetId);
            if (t && this._agentNearBuildingWork(t)) fromB = t;
        }
        if (h && goal && fromB && typeof pathWaypointsFromBuildingInterior === 'function') {
            return pathWaypointsFromBuildingInterior(this.position, fromB, goal, h.id ? [h.id] : [], h);
        }
        if (h && typeof pathWaypointsToBuildingInterior === 'function') {
            return pathWaypointsToBuildingInterior(this.position, h);
        }
        return pathWaypointsOrFallback(
            findPath(this.position, this.homePosition, h ? [h.id] : []),
            this.homePosition
        );
    }

    _findWarehouseWithMaterial(resourceType) {
        let best = null;
        let bestDist = Infinity;
        for (const wh of warehouses) {
            if ((wh.getResourceAmount(resourceType) || 0) <= 0) continue;
            const d = this.position.distanceTo(wh.position);
            if (d < bestDist) {
                bestDist = d;
                best = wh;
            }
        }
        return best;
    }

    _releaseTask() {
        if (!this.currentTask) return;
        const task = this.currentTask;
        const tid = task.id;
        if (task.type === 'deliver_build_material') {
            task.releaseBuildMaterialTrip();
            if (globalQueue && globalQueue.assignedTasks && (task.buildMaterialInFlight || 0) === 0) {
                globalQueue.assignedTasks.delete(tid);
            }
        } else {
            task.release();
            if (globalQueue && globalQueue.assignedTasks) {
                globalQueue.assignedTasks.delete(tid);
            }
        }
        this.currentTask = null;
    }

    update(deltaTime) {
        this._updateFacingFromPath();

        if (typeof StaffNeeds !== 'undefined') {
            const allowStartNeed = this.state === 'idle' && !this.currentTask;
            if (StaffNeeds.tick(this, this.hut, deltaTime, allowStartNeed)) {
                return;
            }
        }

        // Жёсткое правило: грузчик дома строителя работает ТОЛЬКО с доставкой стройматериалов.
        if (this.currentTask && this.currentTask.type !== 'deliver_build_material') {
            this._releaseTask();
            this._beginReturningHome();
        }

        switch (this.state) {
            case 'idle': {
                if (typeof StaffNeeds !== 'undefined' && !StaffNeeds.agentNearHome(this, this.hut)) {
                    this._beginReturningHome();
                    break;
                }
                const C = CONFIG.WORKER_NEEDS || {};
                const iv = C.REQUEST_PROVISION_INTERVAL || 14000;
                if (gameTime - this.lastProvisionFetchTime >= iv) {
                    const w = this._hutProvisionWant();
                    if (w) {
                        this._provTavern = w.tavern;
                        this._provPt = w.pt;
                        this.lastProvisionFetchTime = gameTime;
                        this.state = 'provision_to_tavern';
                        this.pathWaypoints = [];
                        break;
                    }
                }
                const task = this._findPendingBuildTask();
                if (!task) break;
                const mat = task.productType;
                if (!mat) break;
                // Не захватываем рейс, пока ни на одном складе нет груза — иначе «ходьба вхолостую» дом↔стройка.
                if (!this._findWarehouseWithMaterial(mat)) break;
                if (task.status === 'assigned' && globalQueue && globalQueue.assignedTasks) {
                    globalQueue.assignedTasks.delete(task.id);
                }
                if (!task.claimBuildMaterialTrip(this, this.hut)) break;
                this.currentTask = task;
                this.state = 'going_to_source';
                this.stateTimer = 0;
                this.sourceWarehouseId = null;
                this._haulPathExitBuildingId = null;
                this._haulWalkedToSourceLeg = false;
                this.isCarrying = false;
                this.carryingType = null;
                break;
            }

            case 'going_to_source': {
                if (this._abortRedundantBuildMaterialTrip()) {
                    break;
                }
                const mat = this.currentTask ? this.currentTask.productType : null;
                if (!mat) {
                    this._releaseTask();
                    this._beginReturningHome();
                    break;
                }
                const prevWhId = this.sourceWarehouseId;
                let source = this.sourceWarehouseId ? warehouses.find(w => w.id === this.sourceWarehouseId) : null;
                if (!source || source.getResourceAmount(mat) <= 0) {
                    source = this._findWarehouseWithMaterial(mat);
                    this.sourceWarehouseId = source ? source.id : null;
                }
                if (!source) {
                    this._releaseTask();
                    this._beginReturningHome();
                    break;
                }
                if (prevWhId && this.sourceWarehouseId && prevWhId !== this.sourceWarehouseId) {
                    this._haulWalkedToSourceLeg = false;
                }
                const whGoal =
                    typeof getBuildingWorkWorldPosition === 'function'
                        ? getBuildingWorkWorldPosition(source)
                        : source.position;
                const goal = new Vector2(whGoal.x, whGoal.y);
                const cell = typeof NAV_CELL === 'number' ? NAV_CELL : 25;
                const nearPickup = this.position.distanceTo(goal) <= Math.max(10, cell * 0.4);

                if (!this.pathWaypoints || this.pathWaypoints.length === 0) {
                    const ex = source.id ? [source.id] : [];
                    const fromB = this._haulPathExitBuildingForReturn() || this.hut;
                    this.pathWaypoints =
                        fromB && typeof pathWaypointsFromBuildingInterior === 'function'
                            ? pathWaypointsFromBuildingInterior(this.position, fromB, goal, ex, source)
                            : typeof pathWaypointsToBuildingInterior === 'function'
                              ? pathWaypointsToBuildingInterior(this.position, source)
                              : pathWaypointsOrFallback(
                                    findPath(this.position, source.position, [source.id]),
                                    source.position
                                );
                    if ((!this.pathWaypoints || this.pathWaypoints.length === 0) && !nearPickup) {
                        this.pathWaypoints = pathWaypointsOrFallback([], goal);
                    }
                }
                if (this.pathWaypoints && this.pathWaypoints.length > 0) {
                    this._haulWalkedToSourceLeg = true;
                    if (this.position.moveTowards(this.pathWaypoints[0], CONFIG.WORKER.SPEED, deltaTime)) {
                        this.pathWaypoints.shift();
                    }
                }
                if (!this.pathWaypoints || this.pathWaypoints.length === 0) {
                    if (this._haulWalkedToSourceLeg || nearPickup) {
                        if (source.takeResource(mat, 1) > 0) {
                            this.isCarrying = true;
                            this.carryingType = mat;
                            this.state = 'going_to_target';
                            this._haulWalkedToSourceLeg = false;
                        } else {
                            this._releaseTask();
                            this._beginReturningHome();
                        }
                    }
                }
                break;
            }

            case 'going_to_target': {
                if (this._abortRedundantBuildMaterialTrip()) {
                    break;
                }
                const target = this.currentTask ? this._findTargetById(this.currentTask.targetId) : null;
                if (!target) {
                    this._releaseTask();
                    this._beginReturningHome();
                    break;
                }
                if (!this.pathWaypoints || this.pathWaypoints.length === 0) {
                    const tg =
                        typeof getBuildingWorkWorldPosition === 'function'
                            ? getBuildingWorkWorldPosition(target)
                            : target.position;
                    const goal = new Vector2(tg.x, tg.y);
                    const ex = target.id ? [target.id] : [];
                    const wh =
                        this.sourceWarehouseId && typeof warehouses !== 'undefined'
                            ? warehouses.find((w) => w && w.id === this.sourceWarehouseId)
                            : null;
                    this.pathWaypoints =
                        wh && typeof pathWaypointsFromBuildingInterior === 'function'
                            ? pathWaypointsFromBuildingInterior(this.position, wh, goal, ex, target)
                            : typeof pathWaypointsToBuildingInterior === 'function'
                              ? pathWaypointsToBuildingInterior(this.position, target)
                              : pathWaypointsOrFallback(
                                    findPath(this.position, target.position, [target.id]),
                                    target.position
                                );
                }
                if (this.pathWaypoints && this.pathWaypoints.length > 0) {
                    if (this.position.moveTowards(this.pathWaypoints[0], CONFIG.WORKER.SPEED, deltaTime)) {
                        this.pathWaypoints.shift();
                    }
                }
                if (!this.pathWaypoints || this.pathWaypoints.length === 0) {
                    const mat = this.carryingType;
                    let con = null;
                    if (target.upgradeConstruction && target.upgradeConstruction.status !== 'done') {
                        con = target.upgradeConstruction;
                    } else if (target.construction && target.construction.status !== 'done') {
                        con = target.construction;
                    }
                    if (con && mat) {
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
                        } else if (this.sourceWarehouseId && typeof warehouses !== 'undefined') {
                            const wh = warehouses.find((w) => w && w.id === this.sourceWarehouseId);
                            if (wh && typeof wh.addResource === 'function') {
                                wh.addResource(mat, 1);
                            }
                        }
                    }
                    this.isCarrying = false;
                    this.carryingType = null;
                    const task = this.currentTask;
                    if (task && task.type === 'deliver_build_material') {
                        let rem = task.buildMaterialUnitsRemaining;
                        if (rem === undefined) {
                            this._haulPathExitBuildingId = target.id;
                            this.sourceWarehouseId = null;
                            globalQueue.completeTask(task.id);
                            this.currentTask = null;
                            this._beginReturningHome({ keepHaulExitAnchor: true });
                        } else {
                            rem = task.applyBuildMaterialDeliveredOneUnit(rem > 1);
                            if (rem <= 0) {
                                this._haulPathExitBuildingId = target.id;
                                this.sourceWarehouseId = null;
                                globalQueue.completeTask(task.id);
                                this.currentTask = null;
                                this._beginReturningHome({ keepHaulExitAnchor: true });
                            } else {
                                this._haulPathExitBuildingId = target.id;
                                this.state = 'going_to_source';
                                this.sourceWarehouseId = null;
                                this.pathWaypoints = [];
                                this._haulWalkedToSourceLeg = false;
                                task.priority = globalQueue.calculateDynamicTaskPriority(task);
                            }
                        }
                    } else {
                        this._haulPathExitBuildingId = target.id;
                        this.sourceWarehouseId = null;
                        if (this.currentTask) globalQueue.completeTask(this.currentTask.id);
                        this.currentTask = null;
                        this._beginReturningHome({ keepHaulExitAnchor: true });
                    }
                }
                break;
            }

            case 'returning_home': {
                if (!this.pathWaypoints || this.pathWaypoints.length === 0) {
                    this.pathWaypoints = this._buildReturnHomePathWaypoints();
                }
                if (this.pathWaypoints && this.pathWaypoints.length > 0) {
                    if (this.position.moveTowards(this.pathWaypoints[0], CONFIG.WORKER.SPEED, deltaTime)) {
                        this.pathWaypoints.shift();
                    }
                }
                if (!this.pathWaypoints || this.pathWaypoints.length === 0) {
                    this._haulPathExitBuildingId = null;
                    this.state = 'idle';
                }
                break;
            }

            case 'provision_to_tavern': {
                const t = this._provTavern;
                const pt = this._provPt;
                if (!t || !pt) {
                    this.state = 'idle';
                    break;
                }
                if (!this.pathWaypoints || this.pathWaypoints.length === 0) {
                    const tw =
                        typeof getBuildingWorkWorldPosition === 'function'
                            ? getBuildingWorkWorldPosition(t)
                            : t.position;
                    const goal = new Vector2(tw.x, tw.y);
                    this.pathWaypoints =
                        this.hut && typeof pathWaypointsFromBuildingInterior === 'function'
                            ? pathWaypointsFromBuildingInterior(
                                  this.position,
                                  this.hut,
                                  goal,
                                  t.id ? [t.id] : [],
                                  t
                              )
                            : typeof pathWaypointsToBuildingInterior === 'function'
                              ? pathWaypointsToBuildingInterior(this.position, t)
                              : pathWaypointsOrFallback(findPath(this.position, t.position, [t.id]), t.position);
                }
                if (this.pathWaypoints && this.pathWaypoints.length > 0) {
                    if (this.position.moveTowards(this.pathWaypoints[0], CONFIG.WORKER.SPEED, deltaTime)) {
                        this.pathWaypoints.shift();
                    }
                }
                if (!this.pathWaypoints || this.pathWaypoints.length === 0) {
                    if (t.takeResource(pt, 1) > 0) {
                        this._provCarry = pt;
                        this.state = 'provision_to_hut';
                        this.pathWaypoints = [];
                    } else {
                        this._provTavern = null;
                        this._provPt = null;
                        this.state = 'idle';
                    }
                }
                break;
            }

            case 'provision_to_hut': {
                const h = this.hut;
                const ct = this._provCarry;
                if (!h || !ct) {
                    this.state = 'idle';
                    break;
                }
                if (!this.pathWaypoints || this.pathWaypoints.length === 0) {
                    const tavern = this._provTavern;
                    const hw =
                        typeof getBuildingWorkWorldPosition === 'function'
                            ? getBuildingWorkWorldPosition(h)
                            : h.position;
                    const goal = new Vector2(hw.x, hw.y);
                    this.pathWaypoints =
                        tavern && typeof pathWaypointsFromBuildingInterior === 'function'
                            ? pathWaypointsFromBuildingInterior(
                                  this.position,
                                  tavern,
                                  goal,
                                  h.id ? [h.id] : [],
                                  h
                              )
                            : typeof pathWaypointsToBuildingInterior === 'function'
                              ? pathWaypointsToBuildingInterior(this.position, h)
                              : pathWaypointsOrFallback(findPath(this.position, h.position, [h.id]), h.position);
                }
                if (this.pathWaypoints && this.pathWaypoints.length > 0) {
                    if (this.position.moveTowards(this.pathWaypoints[0], CONFIG.WORKER.SPEED, deltaTime)) {
                        this.pathWaypoints.shift();
                    }
                }
                if (!this.pathWaypoints || this.pathWaypoints.length === 0) {
                    if (!h.isStorageFull(ct)) {
                        h.addResource(ct, 1);
                    }
                    this._provCarry = null;
                    this._provTavern = null;
                    this._provPt = null;
                    this.state = 'idle';
                }
                break;
            }
        }
    }

    draw(ctx) {
        const color = this.isCarrying ? '#8B4513' : '#00BCD4';
        if (typeof drawCharacterSpriteAtWorld === 'function') {
            drawCharacterSpriteAtWorld(ctx, 'warehouse', this.facing, this.position.x, this.position.y, {
                fillStyle: color,
                radius: 5
            });
            return;
        }
        const toScreen = (wx, wy) => typeof worldToScreenWithCamera === 'function'
            ? worldToScreenWithCamera(wx, wy)
            : { x: wx, y: wy };
        const pos = toScreen(this.position.x, this.position.y);
        const sc = (typeof cameraScale !== 'undefined') ? cameraScale : 1;
        ctx.save();
        if (typeof isometricView !== 'undefined' && isometricView) ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.fillStyle = color;
        ctx.beginPath();
        ctx.arc(pos.x, pos.y, 5 * sc, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
    }
}

