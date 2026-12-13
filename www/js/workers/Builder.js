// Строитель: строит здания, когда все материалы доставлены
class Builder {
    constructor(hut) {
        this.hut = hut;
        this.state = 'idle';
        this.stateTimer = 0;
        this.currentBuildingId = null;
        /** Стройплощадка, с которой идём домой после отдыха (currentBuildingId уже сброшен). */
        this._lastSiteBuildingId = null;
        /** @type {'build_structure'|'upgrade_structure'|null} */
        this.activeSiteTaskType = null;
        const hp =
            typeof getBuildingWorkWorldPosition === 'function' ? getBuildingWorkWorldPosition(hut) : hut.position;
        this.position = new Vector2(hp.x, hp.y);
        this.homePosition = new Vector2(hp.x, hp.y);
        this.pathWaypoints = [];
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

    _findSettlementTarget(id) {
        if (typeof findSettlementTargetById === 'function') {
            return findSettlementTargetById(id);
        }
        return buildings.find((b) => b.id === id) || null;
    }

    _findNextBuildTask() {
        if (!globalQueue || !globalQueue.tasks) return null;
        let bestTask = null;
        let bestDist = Infinity;
        const hutId = this.hut && this.hut.id;
        for (const task of globalQueue.tasks.values()) {
            if (!task || (task.type !== 'build_structure' && task.type !== 'upgrade_structure')) continue;
            if (task.status !== 'pending') {
                continue;
            }
            if (task.assignedBuilderHutId && task.assignedBuilderHutId !== hutId) {
                continue;
            }
            if (typeof countBuildersWorkingOnSite === 'function' && countBuildersWorkingOnSite(task.targetId, task.type) > 0) {
                continue;
            }
            const target = this._findSettlementTarget(task.targetId);
            if (!target) continue;
            if (task.type === 'build_structure') {
                if (!target.construction || target.construction.status === 'done') continue;
                if (target.construction.status !== 'ready_to_build' && target.construction.status !== 'building') {
                    continue;
                }
            } else {
                if (!target.upgradeConstruction || target.upgradeConstruction.status === 'done') continue;
                if (
                    target.upgradeConstruction.status !== 'ready_to_build' &&
                    target.upgradeConstruction.status !== 'building'
                ) {
                    continue;
                }
            }
            const pr =
                typeof getConstructionPriorityForTargetId === 'function'
                    ? getConstructionPriorityForTargetId(task.targetId)
                    : 0;
            const bestPr =
                bestTask && typeof getConstructionPriorityForTargetId === 'function'
                    ? getConstructionPriorityForTargetId(bestTask.targetId)
                    : 0;
            const d = this.position.distanceTo(target.position);
            if (!bestTask || pr > bestPr || (pr === bestPr && d < bestDist)) {
                bestDist = d;
                bestTask = task;
            }
        }
        return bestTask;
    }

    _releaseBuildSiteAssignment(resetConstructionStatus) {
        const siteId = this.currentBuildingId;
        const taskType = this.activeSiteTaskType;
        this.currentBuildingId = null;
        this.activeSiteTaskType = null;
        if (siteId && taskType && globalQueue && globalQueue.tasks) {
            for (const task of globalQueue.tasks.values()) {
                if (task.type === taskType && task.targetId === siteId) {
                    task.releaseBuildStructureTask();
                    break;
                }
            }
        }
        if (resetConstructionStatus && siteId && taskType) {
            const target = this._findSettlementTarget(siteId);
            if (target) {
                const con = taskType === 'upgrade_structure' ? target.upgradeConstruction : target.construction;
                if (con && con.status === 'building') {
                    const others =
                        typeof countBuildersWorkingOnSite === 'function'
                            ? countBuildersWorkingOnSite(siteId, taskType)
                            : 0;
                    if (others <= 0) {
                        con.status = 'ready_to_build';
                    }
                }
            }
        }
    }

    _hutWorkVec() {
        if (!this.hut) return null;
        const p =
            typeof getBuildingWorkWorldPosition === 'function'
                ? getBuildingWorkWorldPosition(this.hut)
                : this.hut.position;
        return p ? new Vector2(p.x, p.y) : null;
    }

    _pathFromHutToSiteTarget(target) {
        if (!target) return [];
        const tw =
            typeof getBuildingWorkWorldPosition === 'function'
                ? getBuildingWorkWorldPosition(target)
                : target.position;
        const goal = new Vector2(tw.x, tw.y);
        const ex = target.id ? [target.id] : [];
        if (this.hut && typeof pathWaypointsFromBuildingInterior === 'function') {
            return pathWaypointsFromBuildingInterior(this.position, this.hut, goal, ex, target);
        }
        if (typeof pathWaypointsToBuildingInterior === 'function') {
            return pathWaypointsToBuildingInterior(this.position, target, this.hut ? [this.hut.id] : []);
        }
        const excludeIds = [target.id, this.hut && this.hut.id].filter(Boolean);
        return (
            findPath(this.position, target.position, excludeIds) ||
            [new Vector2(target.position.x, target.position.y)]
        );
    }

    _pathReturnToHut() {
        if (!this.hut) {
            return findPath(this.position, this.homePosition, []) || [new Vector2(this.homePosition.x, this.homePosition.y)];
        }
        const hutGoal = this._hutWorkVec();
        if (!hutGoal) {
            return typeof pathWaypointsToBuildingInterior === 'function'
                ? pathWaypointsToBuildingInterior(this.position, this.hut)
                : findPath(this.position, this.homePosition, [this.hut.id]) ||
                      [new Vector2(this.homePosition.x, this.homePosition.y)];
        }
        const site = this._lastSiteBuildingId ? this._findSettlementTarget(this._lastSiteBuildingId) : null;
        if (site && typeof pathWaypointsFromBuildingInterior === 'function') {
            return pathWaypointsFromBuildingInterior(
                this.position,
                site,
                hutGoal,
                this.hut.id ? [this.hut.id] : [],
                this.hut
            );
        }
        return typeof pathWaypointsToBuildingInterior === 'function'
            ? pathWaypointsToBuildingInterior(this.position, this.hut)
            : (() => {
                  const excludeIds = this.hut ? [this.hut.id] : [];
                  return (
                      findPath(this.position, this.homePosition, excludeIds) ||
                      [new Vector2(this.homePosition.x, this.homePosition.y)]
                  );
              })();
    }

    update(deltaTime) {
        this._updateFacingFromPath();
        if (typeof StaffNeeds !== 'undefined') {
            const canStart = this.state === 'idle';
            if (StaffNeeds.tick(this, this.hut, deltaTime, canStart)) return;
            if (StaffNeeds.shouldDeferWork(this) && canStart) return;
        }

        switch (this.state) {
            case 'idle': {
                if (typeof StaffNeeds !== 'undefined' && !StaffNeeds.agentNearHome(this, this.hut)) {
                    if (this.currentBuildingId) {
                        this._releaseBuildSiteAssignment(true);
                    }
                    this._lastSiteBuildingId = null;
                    this.pathWaypoints = [];
                    this.state = 'returning_home';
                    this.stateTimer = 0;
                    break;
                }
                const buildTask = this._findNextBuildTask();
                if (buildTask && this.hut && buildTask.claimBuildStructureTask(this.hut)) {
                    this.currentBuildingId = buildTask.targetId;
                    this.activeSiteTaskType = buildTask.type;
                    const target = this._findSettlementTarget(this.currentBuildingId);
                    const con =
                        buildTask.type === 'upgrade_structure' ? target && target.upgradeConstruction : target && target.construction;
                    if (!target || !con) {
                        buildTask.releaseBuildStructureTask();
                        this.currentBuildingId = null;
                        this.activeSiteTaskType = null;
                        break;
                    }
                    con.status = 'building';
                    if (!Number.isFinite(con.startedAt)) {
                        con.startedAt = gameTime;
                    }
                    if (!Number.isFinite(con.progressMs)) {
                        con.progressMs = 0;
                    }
                    this.state = 'going_to_site';
                    this.stateTimer = 0;
                    this.pathWaypoints = this._pathFromHutToSiteTarget(target);
                }
                break;
            }

            case 'going_to_site': {
                const target = this._findSettlementTarget(this.currentBuildingId);
                if (!target) {
                    this._releaseBuildSiteAssignment(true);
                    this._lastSiteBuildingId = null;
                    this.state = 'returning_home';
                    break;
                }
                if (!this.pathWaypoints || this.pathWaypoints.length === 0) {
                    this.pathWaypoints = this._pathFromHutToSiteTarget(target);
                }
                if (this.pathWaypoints && this.pathWaypoints.length > 0) {
                    if (this.position.moveTowards(this.pathWaypoints[0], CONFIG.WORKER.SPEED, deltaTime)) {
                        this.pathWaypoints.shift();
                    }
                }
                if (!this.pathWaypoints || this.pathWaypoints.length === 0) {
                    this.state = 'building';
                    this.stateTimer = 0;
                }
                break;
            }

            case 'building': {
                const target = this._findSettlementTarget(this.currentBuildingId);
                const isUpgrade = this.activeSiteTaskType === 'upgrade_structure';
                const con = target && (isUpgrade ? target.upgradeConstruction : target.construction);
                if (!target || !con) {
                    this._releaseBuildSiteAssignment(true);
                    this._lastSiteBuildingId = null;
                    this.state = 'returning_home';
                    break;
                }
                // Прогресс идёт только когда строитель на тайле рабочего места стройплощадки.
                const workPos =
                    typeof getBuildingWorkWorldPosition === 'function'
                        ? getBuildingWorkWorldPosition(target)
                        : target.position;
                const onSite = this.position.distanceTo(workPos) <= (typeof NAV_CELL !== 'undefined' ? NAV_CELL : 25);
                if (!onSite) {
                    this.state = 'going_to_site';
                    this.pathWaypoints =
                        typeof pathWaypointsToBuildingInterior === 'function'
                            ? pathWaypointsToBuildingInterior(this.position, target, this.hut ? [this.hut.id] : [])
                            : (() => {
                                  const excludeIds = [target.id, this.hut.id];
                                  return (
                                      findPath(this.position, target.position, excludeIds) ||
                                      [new Vector2(target.position.x, target.position.y)]
                                  );
                              })();
                    break;
                }
                con.progressMs = Number(con.progressMs || 0) + deltaTime;
                this.stateTimer += deltaTime;
                const t = Number(con.buildTimeMs || 0);
                if (con.progressMs >= t) {
                    con.status = 'done';
                    con.finishedAt = gameTime;
                    const taskType = isUpgrade ? 'upgrade_structure' : 'build_structure';
                    if (globalQueue && globalQueue.tasks) {
                        for (const task of globalQueue.tasks.values()) {
                            if (task.type === taskType && task.targetId === target.id) {
                                globalQueue.completeTask(task.id);
                            }
                        }
                    }
                    if (isUpgrade) {
                        const nextLv = Math.max(1, parseInt(con.targetLevel, 10) || 1);
                        target.level = nextLv;
                        delete target.upgradeConstruction;
                    } else if (typeof window !== 'undefined' && typeof window.finalizeConstructionBuilding === 'function') {
                        window.finalizeConstructionBuilding(target);
                    } else {
                        target.underConstruction = false;
                    }
                    this.state = 'resting';
                    this.stateTimer = 0;
                    this.activeSiteTaskType = null;
                }
                break;
            }

            case 'resting': {
                // 5 минут перерыв после завершения строительства
                this.stateTimer += deltaTime;
                if (this.stateTimer >= 5 * 60 * 1000) {
                    this._lastSiteBuildingId = this.currentBuildingId;
                    this.currentBuildingId = null;
                    this.activeSiteTaskType = null;
                    this.state = 'returning_home';
                    this.stateTimer = 0;
                }
                break;
            }

            case 'returning_home': {
                if (!this.pathWaypoints || this.pathWaypoints.length === 0) {
                    this.pathWaypoints = this._pathReturnToHut();
                }
                if (this.pathWaypoints && this.pathWaypoints.length > 0) {
                    if (this.position.moveTowards(this.pathWaypoints[0], CONFIG.WORKER.SPEED, deltaTime)) {
                        this.pathWaypoints.shift();
                    }
                }
                if (!this.pathWaypoints || this.pathWaypoints.length === 0) {
                    this._lastSiteBuildingId = null;
                    this.state = 'idle';
                    this.stateTimer = 0;
                }
                break;
            }
        }
    }

    draw(ctx) {
        const colors = {
            idle: '#808080',
            going_to_site: '#FFFF00',
            building: '#FF4500',
            resting: '#4169E1',
            returning_home: '#00FFFF'
        };
        const stateColor = colors[this.state] || '#FFFFFF';
        if (typeof drawCharacterSpriteAtWorld === 'function') {
            drawCharacterSpriteAtWorld(ctx, 'warehouse', this.facing, this.position.x, this.position.y, {
                fillStyle: stateColor,
                radius: 6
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
        ctx.fillStyle = stateColor;
        ctx.beginPath();
        ctx.arc(pos.x, pos.y, 6 * sc, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
    }
}

