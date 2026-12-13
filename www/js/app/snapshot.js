(function () {
    const CURRENT_SNAPSHOT_VERSION = 2;

    function safeNumber(value, fallback = 0) {
        return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
    }

    /**
     * Снятие currentResource из снапшота: учитываем 0, строковые числа (после round-trip), null.
     * Если ключа нет — whenMissing (обычно запас свежесозданного здания: для старых сейвов без поля).
     * Раньше safeNumber отбрасывал не-number и подставлял «полный» fallback — иссякший колодец снова становился полным.
     */
    function resourceAmountFromSnapshotPlain(plain, maxR, whenMissing) {
        if (!plain || typeof plain !== 'object') {
            return Math.max(0, Math.min(maxR, whenMissing));
        }
        if (!Object.prototype.hasOwnProperty.call(plain, 'currentResource')) {
            return Math.max(0, Math.min(maxR, whenMissing));
        }
        const v = plain.currentResource;
        if (v === null) {
            return 0;
        }
        const n = typeof v === 'number' && Number.isFinite(v) ? v : Number(v);
        if (!Number.isFinite(n)) {
            return 0;
        }
        return Math.max(0, Math.min(maxR, n));
    }

    function vecToPlain(vec) {
        if (!vec || typeof vec.x !== 'number' || typeof vec.y !== 'number') {
            return null;
        }
        return { x: vec.x, y: vec.y };
    }

    function plainToVec(plain) {
        if (!plain || typeof plain.x !== 'number' || typeof plain.y !== 'number') {
            return new Vector2(0, 0);
        }
        return new Vector2(plain.x, plain.y);
    }

    /** Голод/жажда и фазы StaffNeeds (резервы таверны в JSON не входят — см. sanitizeStaffNeedsAfterLoad). */
    function serializeStaffNeeds(agent) {
        if (!agent) return null;
        return {
            hunger: safeNumber(agent.hunger),
            thirst: safeNumber(agent.thirst),
            staffNeedPhase: agent.staffNeedPhase || null,
            staffNeedTimer: safeNumber(agent.staffNeedTimer),
            staffNeedCarryType: agent.staffNeedCarryType || null,
            staffNeedTavernId: agent.staffNeedTavernId || null,
            staffNeedWant: agent.staffNeedWant === 'water' || agent.staffNeedWant === 'food' ? agent.staffNeedWant : null,
            staffNeedVisitorReserved: !!agent.staffNeedVisitorReserved,
            staffNeedTavernReserveTicket:
                agent.staffNeedTavernReserveTicket != null ? String(agent.staffNeedTavernReserveTicket) : null,
            staffNeedEmergencyTargetId: agent.staffNeedEmergencyTargetId || null,
            staffNeedsAllowSelfFetch: agent.staffNeedsAllowSelfFetch !== false
        };
    }

    function sanitizeStaffNeedsAfterLoad(agent) {
        if (!agent) return;
        if (agent.staffNeedPhase === 'walk_tavern') {
            agent.staffNeedPhase = null;
            agent.staffNeedTimer = 0;
            agent.staffNeedTavernId = null;
            agent.staffNeedWant = null;
            agent.staffNeedCarryType = null;
            agent.staffNeedVisitorReserved = false;
            agent.staffNeedTavernReserveTicket = null;
            if (Array.isArray(agent.pathWaypoints)) agent.pathWaypoints.length = 0;
        }
    }

    function applyStaffNeeds(agent, sn) {
        if (!agent || !sn || typeof sn !== 'object') return;
        agent.staffNeedsInited = true;
        agent.hunger = Math.min(1, Math.max(0, safeNumber(sn.hunger)));
        agent.thirst = Math.min(1, Math.max(0, safeNumber(sn.thirst)));
        agent.staffNeedPhase =
            sn.staffNeedPhase && typeof sn.staffNeedPhase === 'string' ? sn.staffNeedPhase : null;
        agent.staffNeedTimer = safeNumber(sn.staffNeedTimer);
        agent.staffNeedCarryType =
            sn.staffNeedCarryType && typeof sn.staffNeedCarryType === 'string' ? sn.staffNeedCarryType : null;
        agent.staffNeedTavernId =
            sn.staffNeedTavernId && typeof sn.staffNeedTavernId === 'string' ? sn.staffNeedTavernId : null;
        agent.staffNeedWant =
            sn.staffNeedWant === 'water' || sn.staffNeedWant === 'food' ? sn.staffNeedWant : null;
        agent.staffNeedVisitorReserved = !!sn.staffNeedVisitorReserved;
        agent.staffNeedTavernReserveTicket =
            sn.staffNeedTavernReserveTicket != null && String(sn.staffNeedTavernReserveTicket) !== ''
                ? String(sn.staffNeedTavernReserveTicket)
                : null;
        agent.staffNeedEmergencyTargetId =
            sn.staffNeedEmergencyTargetId && typeof sn.staffNeedEmergencyTargetId === 'string'
                ? sn.staffNeedEmergencyTargetId
                : null;
        if (typeof sn.staffNeedsAllowSelfFetch === 'boolean') {
            agent.staffNeedsAllowSelfFetch = sn.staffNeedsAllowSelfFetch;
        }
        sanitizeStaffNeedsAfterLoad(agent);
    }

    function serializeWorker(worker) {
        return {
            id: worker.id || null,
            state: worker.state || 'idle',
            stateTimer: safeNumber(worker.stateTimer),
            position: vecToPlain(worker.position),
            homePosition: vecToPlain(worker.homePosition),
            isCarrying: !!worker.isCarrying,
            carryingType: worker.carryingType || null,
            facing: worker.facing || 's',
            currentTaskId: worker.currentTask ? worker.currentTask.id : null,
            pathWaypoints: Array.isArray(worker.pathWaypoints) ? worker.pathWaypoints.map(vecToPlain).filter(Boolean) : [],
            staffNeeds: serializeStaffNeeds(worker)
        };
    }

    function serializeTask(task) {
        const base = {
            id: task.id,
            type: task.type,
            sourceId: task.sourceId,
            targetId: task.targetId,
            position: vecToPlain(task.position),
            priority: safeNumber(task.priority),
            createdAt: safeNumber(task.createdAt),
            assignedWarehouse: task.assignedWarehouse || null,
            status: task.status || 'pending',
            productType: task.productType || null,
            lastPriorityUpdate: safeNumber(task.lastPriorityUpdate),
            assignedWorkerId: task.assignedWorkerId || null
        };
        if (task.type === 'deliver_build_material' && task.buildMaterialUnitsRemaining !== undefined) {
            base.buildMaterialUnitsRemaining = safeNumber(task.buildMaterialUnitsRemaining, 1);
        }
        if (task.type === 'deliver_build_material' && task.buildMaterialInFlight !== undefined) {
            base.buildMaterialInFlight = safeNumber(task.buildMaterialInFlight, 0);
        }
        if (
            (task.type === 'build_structure' || task.type === 'upgrade_structure') &&
            task.assignedBuilderHutId
        ) {
            base.assignedBuilderHutId = task.assignedBuilderHutId;
        }
        if (task.type === 'deliver_build_material' && task.siteConstructionPriority > 0) {
            base.siteConstructionPriority = Math.floor(task.siteConstructionPriority);
        }
        return base;
    }

    function serializeBuilding(building) {
        const base = {
            id: building.id,
            type: building.type,
            position: vecToPlain(building.position),
            storage: { ...(building.storage || {}) },
            level: typeof building.level === 'number' && building.level >= 1 ? building.level : 1
        };

        if (building.construction && typeof building.construction === 'object') {
            base.construction = JSON.parse(JSON.stringify(building.construction));
            base.underConstruction = !!building.underConstruction;
            if (building.plannedBuildCode) base.plannedBuildCode = building.plannedBuildCode;
        }

        let buildPr = 0;
        if (typeof getConstructionPriorityForBuilding === 'function') {
            buildPr = getConstructionPriorityForBuilding(building);
        } else {
            buildPr = Math.max(0, Math.floor(Number(building.constructionPriority) || 0));
            if (building.construction && building.construction.priorityRank) {
                buildPr = Math.max(buildPr, Math.floor(Number(building.construction.priorityRank) || 0));
            }
        }
        if (buildPr > 0) {
            base.constructionPriority = buildPr;
        }

        if (building.upgradeConstruction && typeof building.upgradeConstruction === 'object') {
            base.upgradeConstruction = JSON.parse(JSON.stringify(building.upgradeConstruction));
        }

        if (building.sandQuarryReserve && typeof building.sandQuarryReserve === 'object') {
            base.sandQuarryReserve = {
                currentResource: safeNumber(building.sandQuarryReserve.currentResource),
                maxResource: safeNumber(building.sandQuarryReserve.maxResource)
            };
        }

        if (building.clayQuarryReserve && typeof building.clayQuarryReserve === 'object') {
            base.clayQuarryReserve = {
                currentResource: safeNumber(building.clayQuarryReserve.currentResource),
                maxResource: safeNumber(building.clayQuarryReserve.maxResource)
            };
        }

        if (building.stoneQuarryReserve && typeof building.stoneQuarryReserve === 'object') {
            base.stoneQuarryReserve = {
                currentResource: safeNumber(building.stoneQuarryReserve.currentResource),
                maxResource: safeNumber(building.stoneQuarryReserve.maxResource)
            };
        }

        if (building.copperMineReserve && typeof building.copperMineReserve === 'object') {
            base.copperMineReserve = {
                currentResource: safeNumber(building.copperMineReserve.currentResource),
                maxResource: safeNumber(building.copperMineReserve.maxResource)
            };
        }

        if (building.tinMineReserve && typeof building.tinMineReserve === 'object') {
            base.tinMineReserve = {
                currentResource: safeNumber(building.tinMineReserve.currentResource),
                maxResource: safeNumber(building.tinMineReserve.maxResource)
            };
        }

        if (building.type === 'warehouse') {
            base.warehouseType = building.warehouseType ? { ...building.warehouseType } : null;
            base.capacities = building.capacities ? { ...building.capacities } : {};
            base.name = building.name || '';
            base.color = building.color || '';
            base.lastQueueSort = safeNumber(building.lastQueueSort);
            base.taskQueueIds = Array.isArray(building.taskQueue) ? building.taskQueue.map((t) => t.id) : [];
            base.workers = Array.isArray(building.workers) ? building.workers.map(serializeWorker) : [];
        }

        if ((building.type === 'forester_hut' || building.type === 'forester_hut_oak') && building.forester) {
            base.targetForestType = building.targetForestType || 'forest';
            base.targetForestResourceType = building.targetForestResourceType || 'wood';
            base.forester = {
                state: building.forester.state || 'idle',
                stateTimer: safeNumber(building.forester.stateTimer),
                isCarrying: !!building.forester.isCarrying,
                facing: building.forester.facing || 's',
                position: vecToPlain(building.forester.position),
                currentForestId: building.forester.currentForest ? building.forester.currentForest.id : null,
                pathWaypoints: Array.isArray(building.forester.pathWaypoints)
                    ? building.forester.pathWaypoints.map(vecToPlain).filter(Boolean)
                    : [],
            };
        }

        if ((building.type === 'lumberjack_hut' || building.type === 'oak_lumberjack_hut' || building.type === 'drovosek_hut' || building.type === 'lumberjack_hut_oak') && building.lumberjack) {
            base.storageCapacity = safeNumber(building.storageCapacity);
            base.lastTaskTime = safeNumber(building.lastTaskTime);
            base.targetForestResourceType = building.targetForestResourceType || 'wood';
            base.harvestResourceType = building.harvestResourceType || 'wood';
            base.lumberjack = {
                state: building.lumberjack.state || 'idle',
                stateTimer: safeNumber(building.lumberjack.stateTimer),
                workTimer: safeNumber(building.lumberjack.workTimer),
                isCarrying: !!building.lumberjack.isCarrying,
                carryAmount: safeNumber(building.lumberjack.carryAmount),
                harvestPower: safeNumber(building.lumberjack.harvestPower, 1),
                facing: building.lumberjack.facing || 's',
                position: vecToPlain(building.lumberjack.position),
                currentForestId: building.lumberjack.currentForest ? building.lumberjack.currentForest.id : null,
                pathWaypoints: Array.isArray(building.lumberjack.pathWaypoints)
                    ? building.lumberjack.pathWaypoints.map(vecToPlain).filter(Boolean)
                    : []
            };
        }

        if (building.type === 'farm' && building.farmer) {
            base.storageCapacity = safeNumber(building.storageCapacity);
            base.lastTaskTime = safeNumber(building.lastTaskTime);
            base.harvestResourceType = building.harvestResourceType || 'wheat';
            base.farmer = {
                state: building.farmer.state || 'idle',
                stateTimer: safeNumber(building.farmer.stateTimer),
                workTimer: safeNumber(building.farmer.workTimer),
                isCarrying: !!building.farmer.isCarrying,
                carryAmount: safeNumber(building.farmer.carryAmount),
                harvestPower: safeNumber(building.farmer.harvestPower, 1),
                facing: building.farmer.facing || 's',
                position: vecToPlain(building.farmer.position),
                currentWheatFieldId: building.farmer.currentWheatField ? building.farmer.currentWheatField.id : null,
                pathWaypoints: Array.isArray(building.farmer.pathWaypoints)
                    ? building.farmer.pathWaypoints.map(vecToPlain).filter(Boolean)
                    : []
            };
        }

        if (building.type === 'sawmill' && building.carpenter) {
            base.lastWoodRequestTime = safeNumber(building.lastWoodRequestTime);
            base.lastPlankCollectTime = safeNumber(building.lastPlankCollectTime);
            base.carpenter = {
                state: building.carpenter.state || 'idle',
                stateTimer: safeNumber(building.carpenter.stateTimer),
                workTimer: safeNumber(building.carpenter.workTimer),
                needsRest: !!building.carpenter.needsRest,
                facing: building.carpenter.facing || 's'
            };
        }

        if (building.type === 'mill' && building.miller) {
            base.lastWheatRequestTime = safeNumber(building.lastWheatRequestTime);
            base.lastFlourCollectTime = safeNumber(building.lastFlourCollectTime);
            base.miller = {
                state: building.miller.state || 'idle',
                stateTimer: safeNumber(building.miller.stateTimer),
                facing: building.miller.facing || 's',
                position: vecToPlain(building.miller.position),
                pathWaypoints: Array.isArray(building.miller.pathWaypoints)
                    ? building.miller.pathWaypoints.map(vecToPlain).filter(Boolean)
                    : []
            };
        }

        if (building.type === 'bakery' && building.baker) {
            base.lastFlourRequestTime = safeNumber(building.lastFlourRequestTime);
            base.lastWaterRequestTime = safeNumber(building.lastWaterRequestTime);
            base.lastBreadCollectTime = safeNumber(building.lastBreadCollectTime);
            base.baker = {
                state: building.baker.state || 'idle',
                stateTimer: safeNumber(building.baker.stateTimer),
                facing: building.baker.facing || 's',
                position: vecToPlain(building.baker.position),
                pathWaypoints: Array.isArray(building.baker.pathWaypoints)
                    ? building.baker.pathWaypoints.map(vecToPlain).filter(Boolean)
                    : []
            };
        }

        if (building.type === 'charcoal_burner_hut' && building.charcoalBurner) {
            base.lastWoodRequestTime = safeNumber(building.lastWoodRequestTime);
            base.lastCoalCollectTime = safeNumber(building.lastCoalCollectTime);
            base.charcoalBurner = {
                state: building.charcoalBurner.state || 'idle',
                stateTimer: safeNumber(building.charcoalBurner.stateTimer),
                facing: building.charcoalBurner.facing || 's',
                position: vecToPlain(building.charcoalBurner.position),
                pathWaypoints: Array.isArray(building.charcoalBurner.pathWaypoints)
                    ? building.charcoalBurner.pathWaypoints.map(vecToPlain).filter(Boolean)
                    : []
            };
        }

        if (building.type === 'copper_smeltery' && building.smelter) {
            base.lastCopperRequestTime = safeNumber(building.lastCopperRequestTime);
            base.lastCoalRequestTime = safeNumber(building.lastCoalRequestTime);
            base.lastIngotCollectTime = safeNumber(building.lastIngotCollectTime);
            base.smelter = {
                state: building.smelter.state || 'idle',
                stateTimer: safeNumber(building.smelter.stateTimer),
                facing: building.smelter.facing || 's',
                position: vecToPlain(building.smelter.position),
                pathWaypoints: Array.isArray(building.smelter.pathWaypoints)
                    ? building.smelter.pathWaypoints.map(vecToPlain).filter(Boolean)
                    : []
            };
        }

        if (building.type === 'tin_smeltery' && building.smelter) {
            base.lastTinRequestTime = safeNumber(building.lastTinRequestTime);
            base.lastCoalRequestTime = safeNumber(building.lastCoalRequestTime);
            base.lastIngotCollectTime = safeNumber(building.lastIngotCollectTime);
            base.smelter = {
                state: building.smelter.state || 'idle',
                stateTimer: safeNumber(building.smelter.stateTimer),
                facing: building.smelter.facing || 's',
                position: vecToPlain(building.smelter.position),
                pathWaypoints: Array.isArray(building.smelter.pathWaypoints)
                    ? building.smelter.pathWaypoints.map(vecToPlain).filter(Boolean)
                    : []
            };
        }

        if (building.type === 'bronze_smeltery' && building.smelter) {
            base.lastTinIngotRequestTime = safeNumber(building.lastTinIngotRequestTime);
            base.lastCopperIngotRequestTime = safeNumber(building.lastCopperIngotRequestTime);
            base.lastCoalRequestTime = safeNumber(building.lastCoalRequestTime);
            base.lastIngotCollectTime = safeNumber(building.lastIngotCollectTime);
            base.smelter = {
                state: building.smelter.state || 'idle',
                stateTimer: safeNumber(building.smelter.stateTimer),
                facing: building.smelter.facing || 's',
                position: vecToPlain(building.smelter.position),
                pathWaypoints: Array.isArray(building.smelter.pathWaypoints)
                    ? building.smelter.pathWaypoints.map(vecToPlain).filter(Boolean)
                    : []
            };
        }

        if (building.type === 'bronze_forge' && building.bronzeSmith) {
            base.lastBronzeIngotRequestTime = safeNumber(building.lastBronzeIngotRequestTime);
            base.lastCoalRequestTime = safeNumber(building.lastCoalRequestTime);
            base.lastBlankCollectTime = safeNumber(building.lastBlankCollectTime);
            base.bronzeSmith = {
                state: building.bronzeSmith.state || 'idle',
                stateTimer: safeNumber(building.bronzeSmith.stateTimer),
                facing: building.bronzeSmith.facing || 's',
                position: vecToPlain(building.bronzeSmith.position),
                pathWaypoints: Array.isArray(building.bronzeSmith.pathWaypoints)
                    ? building.bronzeSmith.pathWaypoints.map(vecToPlain).filter(Boolean)
                    : [],
                staffNeeds: serializeStaffNeeds(building.bronzeSmith)
            };
        }

        if (building.type === 'boilermaker_hut' && building.boilermaker) {
            base.lastTinIngotRequestTime = safeNumber(building.lastTinIngotRequestTime);
            base.lastCopperIngotRequestTime = safeNumber(building.lastCopperIngotRequestTime);
            base.lastCoalRequestTime = safeNumber(building.lastCoalRequestTime);
            base.lastToolsCollectTime = safeNumber(building.lastToolsCollectTime);
            base.boilermaker = {
                state: building.boilermaker.state || 'idle',
                stateTimer: safeNumber(building.boilermaker.stateTimer),
                facing: building.boilermaker.facing || 's',
                position: vecToPlain(building.boilermaker.position),
                pathWaypoints: Array.isArray(building.boilermaker.pathWaypoints)
                    ? building.boilermaker.pathWaypoints.map(vecToPlain).filter(Boolean)
                    : []
            };
        }

        if (building.type === 'pig_farm' && building.pigFarmer) {
            base.lastWheatRequestTime = safeNumber(building.lastWheatRequestTime);
            base.lastWaterRequestTime = safeNumber(building.lastWaterRequestTime);
            base.lastPigCollectTime = safeNumber(building.lastPigCollectTime);
            base.animals = Array.isArray(building.animals)
                ? building.animals.map((a) => ({ stage: safeNumber(a && a.stage) || 1 }))
                : [];
            base.pigFarmer = {
                state: building.pigFarmer.state || 'idle',
                stateTimer: safeNumber(building.pigFarmer.stateTimer),
                facing: building.pigFarmer.facing || 's',
                position: vecToPlain(building.pigFarmer.position),
                pathWaypoints: Array.isArray(building.pigFarmer.pathWaypoints)
                    ? building.pigFarmer.pathWaypoints.map(vecToPlain).filter(Boolean)
                    : []
            };
        }

        if (building.type === 'butcher_shop' && building.butcher) {
            base.lastPigRequestTime = safeNumber(building.lastPigRequestTime);
            base.lastMeatCollectTime = safeNumber(building.lastMeatCollectTime);
            base.lastHidesCollectTime = safeNumber(building.lastHidesCollectTime);
            base.butcher = {
                state: building.butcher.state || 'idle',
                stateTimer: safeNumber(building.butcher.stateTimer),
                facing: building.butcher.facing || 's',
                position: vecToPlain(building.butcher.position),
                pathWaypoints: Array.isArray(building.butcher.pathWaypoints)
                    ? building.butcher.pathWaypoints.map(vecToPlain).filter(Boolean)
                    : []
            };
        }

        if (building.type === 'sausage_factory' && building.sausageMaker) {
            base.lastMeatRequestTime = safeNumber(building.lastMeatRequestTime);
            base.lastSausageCollectTime = safeNumber(building.lastSausageCollectTime);
            base.sausageMaker = {
                state: building.sausageMaker.state || 'idle',
                stateTimer: safeNumber(building.sausageMaker.stateTimer),
                facing: building.sausageMaker.facing || 's',
                position: vecToPlain(building.sausageMaker.position),
                pathWaypoints: Array.isArray(building.sausageMaker.pathWaypoints)
                    ? building.sausageMaker.pathWaypoints.map(vecToPlain).filter(Boolean)
                    : []
            };
        }

        if (building.type === 'tannery' && building.tanner) {
            base.lastHidesRequestTime = safeNumber(building.lastHidesRequestTime);
            base.lastLeatherCollectTime = safeNumber(building.lastLeatherCollectTime);
            base.tanner = {
                state: building.tanner.state || 'idle',
                stateTimer: safeNumber(building.tanner.stateTimer),
                facing: building.tanner.facing || 's',
                position: vecToPlain(building.tanner.position),
                pathWaypoints: Array.isArray(building.tanner.pathWaypoints)
                    ? building.tanner.pathWaypoints.map(vecToPlain).filter(Boolean)
                    : []
            };
        }

        if (building.type === 'flax_workshop' && building.flaxGatherer) {
            base.lastFlaxCollectTime = safeNumber(building.lastFlaxCollectTime);
            base.flaxGatherer = {
                state: building.flaxGatherer.state || 'idle',
                stateTimer: safeNumber(building.flaxGatherer.stateTimer),
                facing: building.flaxGatherer.facing || 's',
                position: vecToPlain(building.flaxGatherer.position),
                pathWaypoints: Array.isArray(building.flaxGatherer.pathWaypoints)
                    ? building.flaxGatherer.pathWaypoints.map(vecToPlain).filter(Boolean)
                    : []
            };
        }

        if (building.type === 'spinning_workshop' && building.spinner) {
            base.lastFlaxRequestTime = safeNumber(building.lastFlaxRequestTime);
            base.lastLinenThreadCollectTime = safeNumber(building.lastLinenThreadCollectTime);
            base.spinner = {
                state: building.spinner.state || 'idle',
                stateTimer: safeNumber(building.spinner.stateTimer),
                facing: building.spinner.facing || 's',
                position: vecToPlain(building.spinner.position),
                pathWaypoints: Array.isArray(building.spinner.pathWaypoints)
                    ? building.spinner.pathWaypoints.map(vecToPlain).filter(Boolean)
                    : []
            };
        }

        if (building.type === 'paper_factory' && building.paperMaster) {
            base.lastWoodRequestTime = safeNumber(building.lastWoodRequestTime);
            base.lastPaperCollectTime = safeNumber(building.lastPaperCollectTime);
            base.paperMaster = {
                state: building.paperMaster.state || 'idle',
                stateTimer: safeNumber(building.paperMaster.stateTimer),
                facing: building.paperMaster.facing || 's',
                position: vecToPlain(building.paperMaster.position),
                pathWaypoints: Array.isArray(building.paperMaster.pathWaypoints)
                    ? building.paperMaster.pathWaypoints.map(vecToPlain).filter(Boolean)
                    : []
            };
        }

        if (building.type === 'book_workshop' && building.bookBinder) {
            base.lastPaperRequestTime = safeNumber(building.lastPaperRequestTime);
            base.lastWorkToolsRequestTime = safeNumber(building.lastWorkToolsRequestTime);
            base.craftQueue = Array.isArray(building.craftQueue)
                ? building.craftQueue.map((x) => ({ itemCode: String(x.itemCode || ''), amount: safeNumber(x.amount) }))
                : [];
            base.activeOrder = building.activeOrder ? { ...building.activeOrder } : null;
            base.bookBinder = {
                state: building.bookBinder.state || 'idle',
                stateTimer: safeNumber(building.bookBinder.stateTimer),
                bookWorkProgress: safeNumber(building.bookBinder.bookWorkProgress),
                lunchBreakTaken: !!building.bookBinder.lunchBreakTaken,
                facing: building.bookBinder.facing || 's',
                position: vecToPlain(building.bookBinder.position),
                pathWaypoints: Array.isArray(building.bookBinder.pathWaypoints)
                    ? building.bookBinder.pathWaypoints.map(vecToPlain).filter(Boolean)
                    : [],
                staffNeeds: serializeStaffNeeds(building.bookBinder)
            };
        }

        if (building.type === 'armor_workshop' && building.armorer) {
            base.lastLeatherRequestTime = safeNumber(building.lastLeatherRequestTime);
            base.lastLinenThreadRequestTime = safeNumber(building.lastLinenThreadRequestTime);
            base.lastWorkToolsRequestTime = safeNumber(building.lastWorkToolsRequestTime);
            base.craftQueue = Array.isArray(building.craftQueue)
                ? building.craftQueue.map((x) => ({ itemCode: String(x.itemCode || ''), amount: safeNumber(x.amount) }))
                : [];
            base.activeOrder = building.activeOrder ? { ...building.activeOrder } : null;
            base.armorer = {
                state: building.armorer.state || 'idle',
                stateTimer: safeNumber(building.armorer.stateTimer),
                craftWorkProgress: safeNumber(building.armorer.craftWorkProgress),
                lunchBreakTaken: !!building.armorer.lunchBreakTaken,
                facing: building.armorer.facing || 's',
                position: vecToPlain(building.armorer.position),
                pathWaypoints: Array.isArray(building.armorer.pathWaypoints)
                    ? building.armorer.pathWaypoints.map(vecToPlain).filter(Boolean)
                    : [],
                staffNeeds: serializeStaffNeeds(building.armorer)
            };
        }

        if (building.type === 'bronze_weapons_workshop' && building.bronzeWeaponsmith) {
            base.lastWoodRequestTime = safeNumber(building.lastWoodRequestTime);
            base.lastLeatherRequestTime = safeNumber(building.lastLeatherRequestTime);
            base.lastLinenThreadRequestTime = safeNumber(building.lastLinenThreadRequestTime);
            base.lastBronzeBlankRequestTime = safeNumber(building.lastBronzeBlankRequestTime);
            base.craftQueue = Array.isArray(building.craftQueue)
                ? building.craftQueue.map((x) => ({ itemCode: String(x.itemCode || ''), amount: safeNumber(x.amount) }))
                : [];
            base.activeOrder = building.activeOrder ? { ...building.activeOrder } : null;
            base.bronzeWeaponsmith = {
                state: building.bronzeWeaponsmith.state || 'idle',
                stateTimer: safeNumber(building.bronzeWeaponsmith.stateTimer),
                craftWorkProgress: safeNumber(building.bronzeWeaponsmith.craftWorkProgress),
                facing: building.bronzeWeaponsmith.facing || 's',
                position: vecToPlain(building.bronzeWeaponsmith.position),
                pathWaypoints: Array.isArray(building.bronzeWeaponsmith.pathWaypoints)
                    ? building.bronzeWeaponsmith.pathWaypoints.map(vecToPlain).filter(Boolean)
                    : [],
                staffNeeds: serializeStaffNeeds(building.bronzeWeaponsmith)
            };
        }

        if (building.type === 'carpenter_shop' && building.carpenter) {
            base.lastWoodRequestTime = safeNumber(building.lastWoodRequestTime);
            base.lastPlankRequestTime = safeNumber(building.lastPlankRequestTime);
            base.lastProductRequestTime = safeNumber(building.lastProductRequestTime);
            base.productionQueue = Array.isArray(building.productionQueue)
                ? building.productionQueue.map((p) => ({ ...p }))
                : [];
            base.carpenter = {
                state: building.carpenter.state || 'idle',
                stateTimer: safeNumber(building.carpenter.stateTimer),
                workTimer: safeNumber(building.carpenter.workTimer),
                needsRest: !!building.carpenter.needsRest,
                currentProduct: building.carpenter.currentProduct ? { ...building.carpenter.currentProduct } : null,
                facing: building.carpenter.facing || 's'
            };
        }

        if (building.type === 'carpenter_shop_v2' && building.carpenter) {
            base.lastWoodRequestTime = safeNumber(building.lastWoodRequestTime);
            base.lastPlankRequestTime = safeNumber(building.lastPlankRequestTime);
            base.lastProductRequestTime = safeNumber(building.lastProductRequestTime);
            base.productionQueue = Array.isArray(building.productionQueue)
                ? building.productionQueue.map((p) => ({ ...p }))
                : [];
            base.carpenter = {
                state: building.carpenter.state || 'idle',
                stateTimer: safeNumber(building.carpenter.stateTimer),
                workTimer: safeNumber(building.carpenter.workTimer),
                needsRest: !!building.carpenter.needsRest,
                currentProduct: building.carpenter.currentProduct ? { ...building.carpenter.currentProduct } : null,
                facing: building.carpenter.facing || 's'
            };
        }

        if (building.type === 'pottery_shop' && building.potter) {
            base.lastClayRequestTime = safeNumber(building.lastClayRequestTime);
            base.lastProductRequestTime = safeNumber(building.lastProductRequestTime);
            base.potter = {
                state: building.potter.state || 'idle',
                stateTimer: safeNumber(building.potter.stateTimer),
                workTimer: safeNumber(building.potter.workTimer),
                needsRest: !!building.potter.needsRest,
                currentProduct: building.potter.currentProduct ? { ...building.potter.currentProduct } : null,
                facing: building.potter.facing || 's'
            };
        }

        if (building.type === 'universal_workshop' && building.master) {
            base.craftQueue = Array.isArray(building.craftQueue)
                ? building.craftQueue.map((x) => ({ itemCode: String(x.itemCode || ''), amount: safeNumber(x.amount) }))
                : [];
            base.activeOrder = building.activeOrder ? { ...building.activeOrder } : null;
            base.master = {
                state: building.master.state || 'idle',
                stateTimer: safeNumber(building.master.stateTimer),
                facing: building.master.facing || 's',
                position: vecToPlain(building.master.position),
                pathWaypoints: Array.isArray(building.master.pathWaypoints)
                    ? building.master.pathWaypoints.map(vecToPlain).filter(Boolean)
                    : [],
                staffNeeds: serializeStaffNeeds(building.master)
            };
        }

        if (building.type === 'tavern' && building.cook) {
            base.lastFishRequestTime = safeNumber(building.lastFishRequestTime);
            base.lastMeatRequestTime = safeNumber(building.lastMeatRequestTime);
            base.lastWaterRequestTime = safeNumber(building.lastWaterRequestTime);
            base.lastWoodRequestTime = safeNumber(building.lastWoodRequestTime);
            base.cook = {
                id: building.cook.id || null,
                state: building.cook.state || 'idle',
                stateTimer: safeNumber(building.cook.stateTimer),
                facing: building.cook.facing || 's',
                position: vecToPlain(building.cook.position),
                pathWaypoints: Array.isArray(building.cook.pathWaypoints)
                    ? building.cook.pathWaypoints.map(vecToPlain).filter(Boolean)
                    : [],
                pendingDish:
                    building.cook.pendingDish === 'fish' ||
                    building.cook.pendingDish === 'meat' ||
                    building.cook.pendingDish === 'drinking_water'
                        ? building.cook.pendingDish
                        : null,
                staffNeeds: serializeStaffNeeds(building.cook),
            };
        }

        if (building.type === 'specialists_hall' && building.owner) {
            base.owner = {
                id: building.owner.id || null,
                state: building.owner.state || 'idle',
                stateTimer: safeNumber(building.owner.stateTimer),
                facing: building.owner.facing || 's',
                position: vecToPlain(building.owner.position),
                pathWaypoints: Array.isArray(building.owner.pathWaypoints)
                    ? building.owner.pathWaypoints.map(vecToPlain).filter(Boolean)
                    : [],
                staffNeeds: serializeStaffNeeds(building.owner),
            };
        }

        if (building.type === 'builder_hut') {
            if (building.builder) {
                base.builder = {
                    state: building.builder.state || 'idle',
                    stateTimer: safeNumber(building.builder.stateTimer),
                    currentBuildingId: building.builder.currentBuildingId || null,
                    activeSiteTaskType: building.builder.activeSiteTaskType || null,
                    position: vecToPlain(building.builder.position),
                    homePosition: vecToPlain(building.builder.homePosition),
                    pathWaypoints: Array.isArray(building.builder.pathWaypoints)
                        ? building.builder.pathWaypoints.map(vecToPlain).filter(Boolean)
                        : [],
                    facing: building.builder.facing || 's'
                };
            }
            if (building.hauler) {
                base.hauler = {
                    id: building.hauler.id || null,
                    state: building.hauler.state || 'idle',
                    stateTimer: safeNumber(building.hauler.stateTimer),
                    currentTaskId: building.hauler.currentTask ? building.hauler.currentTask.id : null,
                    position: vecToPlain(building.hauler.position),
                    homePosition: vecToPlain(building.hauler.homePosition),
                    pathWaypoints: Array.isArray(building.hauler.pathWaypoints)
                        ? building.hauler.pathWaypoints.map(vecToPlain).filter(Boolean)
                        : [],
                    facing: building.hauler.facing || 's',
                    isCarrying: !!building.hauler.isCarrying,
                    carryingType: building.hauler.carryingType || null,
                    sourceWarehouseId: building.hauler.sourceWarehouseId || null
                };
            }
        }

        if (building.type === 'forest' || building.type === 'oak_forest') {
            base.resourceType = building.resourceType || (building.type === 'oak_forest' ? 'wood_oak' : 'wood');
            base.maxResource = safeNumber(building.maxResource);
            base.currentResource = safeNumber(building.currentResource);
        }

        if (building.type === 'wheat_field' || building.type === 'flax_field') {
            base.resourceType = building.resourceType || (building.type === 'flax_field' ? 'flax' : 'wheat');
            base.maxResource = safeNumber(building.maxResource);
            base.currentResource = safeNumber(building.currentResource);
        }

        if (building.type === 'fish_school') {
            base.resourceType = building.resourceType || 'fish';
            base.maxResource = safeNumber(building.maxResource);
            base.currentResource = safeNumber(building.currentResource);
        }

        if (building.type === 'well') {
            base.resourceType = building.resourceType || 'water';
            base.maxResource = safeNumber(building.maxResource);
            base.currentResource = safeNumber(building.currentResource);
            base.lastTaskTime = safeNumber(building.lastTaskTime);
        }

        if (building.type === 'wild_animals') {
            base.resourceType = building.resourceType || 'carcass';
            base.maxResource = safeNumber(building.maxResource);
            base.currentResource = safeNumber(building.currentResource);
        }

        if (building.type === 'fisher_hut' && building.fisher) {
            base.storageCapacity = safeNumber(building.storageCapacity);
            base.lastTaskTime = safeNumber(building.lastTaskTime);
            base.harvestResourceType = building.harvestResourceType || 'fish';
            if (building.specialCraft && building.specialCraft.itemCode) {
                base.specialCraft = {
                    itemCode: String(building.specialCraft.itemCode),
                    progressMs: safeNumber(building.specialCraft.progressMs),
                    durationMs: safeNumber(building.specialCraft.durationMs),
                };
            }
            base.fisher = {
                state: building.fisher.state || 'idle',
                stateTimer: safeNumber(building.fisher.stateTimer),
                workTimer: safeNumber(building.fisher.workTimer),
                isCarrying: !!building.fisher.isCarrying,
                carryAmount: safeNumber(building.fisher.carryAmount),
                harvestPower: safeNumber(building.fisher.harvestPower, 1),
                facing: building.fisher.facing || 's',
                position: vecToPlain(building.fisher.position),
                currentFishSchoolId: building.fisher.currentFishSchool ? building.fisher.currentFishSchool.id : null,
                pathWaypoints: Array.isArray(building.fisher.pathWaypoints)
                    ? building.fisher.pathWaypoints.map(vecToPlain).filter(Boolean)
                    : []
            };
        }

        if (building.type === 'hunter_hut' && building.hunter) {
            base.lastTaskTimeMeat = safeNumber(building.lastTaskTimeMeat);
            base.lastTaskTimeHides = safeNumber(building.lastTaskTimeHides);
            base.hunter = {
                state: building.hunter.state || 'idle',
                stateTimer: safeNumber(building.hunter.stateTimer),
                workTimer: safeNumber(building.hunter.workTimer),
                isCarrying: !!building.hunter.isCarrying,
                carryAmount: safeNumber(building.hunter.carryAmount),
                carryingType: building.hunter.carryingType || null,
                harvestPower: safeNumber(building.hunter.harvestPower, 1),
                facing: building.hunter.facing || 's',
                position: vecToPlain(building.hunter.position),
                currentWildAnimalsId: building.hunter.currentWild ? building.hunter.currentWild.id : null,
                pathWaypoints: Array.isArray(building.hunter.pathWaypoints)
                    ? building.hunter.pathWaypoints.map(vecToPlain).filter(Boolean)
                    : [],
                idleBecauseStorageFull: !!building.hunter._idleBecauseStorageFull
            };
        }

        if (building.type === 'sand_deposit') {
            base.resourceType = building.resourceType || 'sand';
            base.maxResource = safeNumber(building.maxResource);
            base.currentResource = safeNumber(building.currentResource);
        }

        if (building.type === 'sand_quarry') {
            base.resourceType = building.resourceType || 'sand';
            if (!(building.underConstruction && building.sandQuarryReserve)) {
                base.maxResource = safeNumber(building.maxResource);
                base.currentResource = safeNumber(building.currentResource);
            }
        }

        if (building.type === 'sand_digger_hut' && building.sandDigger) {
            base.storageCapacity = safeNumber(building.storageCapacity);
            base.lastTaskTime = safeNumber(building.lastTaskTime);
            base.harvestResourceType = building.harvestResourceType || 'sand';
            base.sandDigger = {
                state: building.sandDigger.state || 'idle',
                stateTimer: safeNumber(building.sandDigger.stateTimer),
                workTimer: safeNumber(building.sandDigger.workTimer),
                isCarrying: !!building.sandDigger.isCarrying,
                carryAmount: safeNumber(building.sandDigger.carryAmount),
                harvestPower: safeNumber(building.sandDigger.harvestPower, 1),
                facing: building.sandDigger.facing || 's',
                position: vecToPlain(building.sandDigger.position),
                currentQuarryId: building.sandDigger.currentQuarry ? building.sandDigger.currentQuarry.id : null,
                pathWaypoints: Array.isArray(building.sandDigger.pathWaypoints)
                    ? building.sandDigger.pathWaypoints.map(vecToPlain).filter(Boolean)
                    : []
            };
        }

        if (building.type === 'clay_deposit') {
            base.resourceType = building.resourceType || 'clay';
            base.maxResource = safeNumber(building.maxResource);
            base.currentResource = safeNumber(building.currentResource);
        }

        if (building.type === 'clay_quarry') {
            base.resourceType = building.resourceType || 'clay';
            if (!(building.underConstruction && building.clayQuarryReserve)) {
                base.maxResource = safeNumber(building.maxResource);
                base.currentResource = safeNumber(building.currentResource);
            }
        }

        if (building.type === 'clay_miner_hut' && building.clayMiner) {
            base.storageCapacity = safeNumber(building.storageCapacity);
            base.lastTaskTime = safeNumber(building.lastTaskTime);
            base.harvestResourceType = building.harvestResourceType || 'clay';
            base.clayMiner = {
                state: building.clayMiner.state || 'idle',
                stateTimer: safeNumber(building.clayMiner.stateTimer),
                isCarrying: !!building.clayMiner.isCarrying,
                carryAmount: safeNumber(building.clayMiner.carryAmount),
                harvestPower: safeNumber(building.clayMiner.harvestPower, 1),
                facing: building.clayMiner.facing || 's',
                position: vecToPlain(building.clayMiner.position),
                currentQuarryId: building.clayMiner.currentQuarry ? building.clayMiner.currentQuarry.id : null,
                pathWaypoints: Array.isArray(building.clayMiner.pathWaypoints)
                    ? building.clayMiner.pathWaypoints.map(vecToPlain).filter(Boolean)
                    : []
            };
        }

        if (building.type === 'stone_deposit') {
            base.resourceType = building.resourceType || 'stone';
            base.maxResource = safeNumber(building.maxResource);
            base.currentResource = safeNumber(building.currentResource);
        }

        if (building.type === 'copper_deposit') {
            base.resourceType = building.resourceType || 'copper';
            base.maxResource = safeNumber(building.maxResource);
            base.currentResource = safeNumber(building.currentResource);
        }

        if (building.type === 'tin_deposit') {
            base.resourceType = building.resourceType || 'tin';
            base.maxResource = safeNumber(building.maxResource);
            base.currentResource = safeNumber(building.currentResource);
        }

        if (building.type === 'copper_mine') {
            base.lastTaskTime = safeNumber(building.lastTaskTime);
            base.workerSlots = Array.isArray(building.workerSlots) ? [...building.workerSlots] : [];
            base.copperDepositRemaining = safeNumber(building.copperDepositRemaining);
            base.copperDepositMax = safeNumber(building.copperDepositMax);
        }

        if (building.type === 'tin_mine') {
            base.lastTaskTime = safeNumber(building.lastTaskTime);
            base.workerSlots = Array.isArray(building.workerSlots) ? [...building.workerSlots] : [];
            base.tinDepositRemaining = safeNumber(building.tinDepositRemaining);
            base.tinDepositMax = safeNumber(building.tinDepositMax);
        }

        if (building.type === 'residential_house' && Array.isArray(building.slots)) {
            base.residentialSlots = building.slots.map((s) => {
                const slot = { profession: s.profession || null, pendingUntil: s.pendingUntil != null ? safeNumber(s.pendingUntil) : null, worker: null };
                if (s.worker) {
                    const w = s.worker;
                    slot.worker = {
                        id: w.id,
                        profession: w.profession,
                        specialization: w.specialization || null,
                        state: w.state || 'idle_home',
                        stateTimer: safeNumber(w.stateTimer),
                        searchTimer: safeNumber(w.searchTimer),
                        shiftWorkCyclesDone: safeNumber(w.shiftWorkCyclesDone),
                        facing: w.facing || 's',
                        position: vecToPlain(w.position),
                        pathWaypoints: Array.isArray(w.pathWaypoints) ? w.pathWaypoints.map(vecToPlain).filter(Boolean) : [],
                        currentMineId: w.currentMine ? w.currentMine.id : null,
                        staffNeeds: serializeStaffNeeds(w)
                    };
                }
                return slot;
            });
        }

        if (building.type === 'stone_quarry') {
            base.resourceType = building.resourceType || 'stone';
            if (!(building.underConstruction && building.stoneQuarryReserve)) {
                base.maxResource = safeNumber(building.maxResource);
                base.currentResource = safeNumber(building.currentResource);
            }
        }

        if (building.type === 'stone_mason_hut' && building.stoneMason) {
            base.storageCapacity = safeNumber(building.storageCapacity);
            base.lastTaskTime = safeNumber(building.lastTaskTime);
            base.harvestResourceType = building.harvestResourceType || 'stone';
            base.stoneMason = {
                state: building.stoneMason.state || 'idle',
                stateTimer: safeNumber(building.stoneMason.stateTimer),
                isCarrying: !!building.stoneMason.isCarrying,
                carryAmount: safeNumber(building.stoneMason.carryAmount),
                harvestPower: safeNumber(building.stoneMason.harvestPower, 1),
                facing: building.stoneMason.facing || 's',
                position: vecToPlain(building.stoneMason.position),
                currentQuarryId: building.stoneMason.currentQuarry ? building.stoneMason.currentQuarry.id : null,
                pathWaypoints: Array.isArray(building.stoneMason.pathWaypoints)
                    ? building.stoneMason.pathWaypoints.map(vecToPlain).filter(Boolean)
                    : []
            };
        }

        return base;
    }

    window.serializeRuntimeState = function () {
        const allBuildings = Array.isArray(buildings) ? buildings : [];
        const tasks = globalQueue ? Array.from(globalQueue.tasks.values()).map(serializeTask) : [];
        const assignedTasks = globalQueue ? Array.from(globalQueue.assignedTasks.entries()) : [];

        return {
            version: CURRENT_SNAPSHOT_VERSION,
            savedAt: new Date().toISOString(),
            schema: 'economic.runtime.snapshot',
            gameTime: safeNumber(typeof gameTime !== 'undefined' ? gameTime : 0),
            camera: {
                x: safeNumber(typeof cameraX !== 'undefined' ? cameraX : 0),
                y: safeNumber(typeof cameraY !== 'undefined' ? cameraY : 0)
            },
            ui: {
                showNavGrid: typeof showNavGrid !== 'undefined' ? !!showNavGrid : false,
                isometricView: typeof isometricView !== 'undefined' ? !!isometricView : true,
                cameraScale: safeNumber(typeof cameraScale !== 'undefined' ? cameraScale : 1),
                cameraScaleIndex: safeNumber(typeof cameraScaleIndex !== 'undefined' ? cameraScaleIndex : 0)
            },
            world: {
                unlockedRegionKeys:
                    typeof getUnlockedRegionKeys === 'function'
                        ? Array.from(getUnlockedRegionKeys())
                        : [],
            },
            buildings: allBuildings.map(serializeBuilding),
            tasks: tasks,
            assignedTasks: assignedTasks
        };
    };

    function migrateV0ToV1(payload) {
        // Legacy fallback for the earliest minimal snapshots.
        if (!Array.isArray(payload.buildings)) {
            payload.buildings = [];
        }
        if (!Array.isArray(payload.tasks)) {
            payload.tasks = [];
        }
        if (!Array.isArray(payload.assignedTasks)) {
            payload.assignedTasks = [];
        }
        if (!payload.ui || typeof payload.ui !== 'object') {
            payload.ui = {};
        }
        if (!payload.camera || typeof payload.camera !== 'object') {
            payload.camera = { x: 0, y: 0 };
        }

        payload.version = 1;
        return payload;
    }

    function migrateV1ToV2(payload) {
        // v2 introduces explicit schema id for safer compatibility checks.
        if (typeof payload.schema !== 'string' || payload.schema === '') {
            payload.schema = 'economic.runtime.snapshot';
        }
        payload.version = 2;
        return payload;
    }

    function normalizeSnapshotPayload(payload) {
        if (!payload || typeof payload !== 'object') {
            return null;
        }

        const normalized = JSON.parse(JSON.stringify(payload));
        let version = safeNumber(normalized.version, 0);

        if (version < 1) {
            migrateV0ToV1(normalized);
            version = 1;
        }

        if (version === 1) {
            migrateV1ToV2(normalized);
            version = 2;
        }

        if (version > CURRENT_SNAPSHOT_VERSION) {
            return null;
        }

        if (normalized.schema !== 'economic.runtime.snapshot') {
            return null;
        }

        if (!Array.isArray(normalized.buildings)) normalized.buildings = [];
        if (!Array.isArray(normalized.tasks)) normalized.tasks = [];
        if (!Array.isArray(normalized.assignedTasks)) normalized.assignedTasks = [];

        return normalized;
    }

    function createBuildingByType(type, x, y) {
        if (type === 'forest') {
            addForest(x, y);
            return buildings[buildings.length - 1];
        }
        if (type === 'oak_forest') {
            addOakForest(x, y);
            return buildings[buildings.length - 1];
        }
        if (type === 'lumberjack_hut') {
            addLumberjackHut(x, y);
            return buildings[buildings.length - 1];
        }
        if (type === 'oak_lumberjack_hut' || type === 'drovosek_hut' || type === 'lumberjack_hut_oak') {
            addOakLumberjackHut(x, y);
            return buildings[buildings.length - 1];
        }
        if (type === 'forester_hut') {
            addForesterHut(x, y);
            return buildings[buildings.length - 1];
        }
        if (type === 'forester_hut_oak') {
            addForesterHutOak(x, y);
            return buildings[buildings.length - 1];
        }
        if (type === 'fish_school') {
            addFishSchool(x, y);
            return buildings[buildings.length - 1];
        }
        if (type === 'fisher_hut') {
            addFisherHut(x, y);
            return buildings[buildings.length - 1];
        }
        if (type === 'wild_animals') {
            addWildAnimals(x, y);
            return buildings[buildings.length - 1];
        }
        if (type === 'hunter_hut') {
            addHunterHut(x, y);
            return buildings[buildings.length - 1];
        }
        if (type === 'warehouse') {
            addLargeWarehouse(x, y);
            return buildings[buildings.length - 1];
        }
        if (type === 'sawmill') {
            addSawmill(x, y);
            return buildings[buildings.length - 1];
        }
        if (type === 'mill') {
            addMill(x, y);
            return buildings[buildings.length - 1];
        }
        if (type === 'bakery') {
            addBakery(x, y);
            return buildings[buildings.length - 1];
        }
        if (type === 'charcoal_burner_hut') {
            addCharcoalBurnerHut(x, y);
            return buildings[buildings.length - 1];
        }
        if (type === 'copper_smeltery') {
            addCopperSmeltery(x, y);
            return buildings[buildings.length - 1];
        }
        if (type === 'tin_smeltery') {
            addTinSmeltery(x, y);
            return buildings[buildings.length - 1];
        }
        if (type === 'bronze_smeltery') {
            addBronzeSmeltery(x, y);
            return buildings[buildings.length - 1];
        }
        if (type === 'boilermaker_hut') {
            addBoilermakerHut(x, y);
            return buildings[buildings.length - 1];
        }
        if (type === 'pig_farm') {
            addPigFarm(x, y);
            return buildings[buildings.length - 1];
        }
        if (type === 'butcher_shop') {
            addButcherShop(x, y);
            return buildings[buildings.length - 1];
        }
        if (type === 'sausage_factory') {
            addSausageFactory(x, y);
            return buildings[buildings.length - 1];
        }
        if (type === 'tannery') {
            addTannery(x, y);
            return buildings[buildings.length - 1];
        }
        if (type === 'flax_workshop') {
            addFlaxWorkshop(x, y);
            return buildings[buildings.length - 1];
        }
        if (type === 'spinning_workshop') {
            addSpinningWorkshop(x, y);
            return buildings[buildings.length - 1];
        }
        if (type === 'paper_factory') {
            addPaperFactory(x, y);
            return buildings[buildings.length - 1];
        }
        if (type === 'book_workshop') {
            addBookWorkshop(x, y);
            return buildings[buildings.length - 1];
        }
        if (type === 'armor_workshop') {
            addArmorWorkshop(x, y);
            return buildings[buildings.length - 1];
        }
        if (type === 'bronze_forge') {
            addBronzeForge(x, y);
            return buildings[buildings.length - 1];
        }
        if (type === 'bronze_weapons_workshop') {
            addBronzeWeaponsWorkshop(x, y);
            return buildings[buildings.length - 1];
        }
        if (type === 'flax_field') {
            addFlaxField(x, y);
            return buildings[buildings.length - 1];
        }
        if (type === 'carpenter_shop') {
            addCarpenterShop(x, y);
            return buildings[buildings.length - 1];
        }
        if (type === 'carpenter_shop_v2') {
            addCarpenterShopV2(x, y);
            return buildings[buildings.length - 1];
        }
        if (type === 'pottery_shop') {
            addPotteryShop(x, y);
            return buildings[buildings.length - 1];
        }
        if (type === 'universal_workshop') {
            addUniversalWorkshop(x, y);
            return buildings[buildings.length - 1];
        }
        if (type === 'tavern') {
            addTavern(x, y);
            return buildings[buildings.length - 1];
        }
        if (type === 'specialists_hall') {
            addSpecialistsHall(x, y);
            return buildings[buildings.length - 1];
        }
        if (type === 'townhall') {
            addTownHall(x, y);
            return buildings[buildings.length - 1];
        }
        if (type === 'builder_hut') {
            addBuilderHut(x, y);
            return buildings[buildings.length - 1];
        }
        if (type === 'sand_deposit') {
            const d = new SandDeposit(new Vector2(x, y));
            sandDeposits.push(d);
            buildings.push(d);
            return d;
        }
        if (type === 'sand_quarry') {
            const q = new SandQuarry(new Vector2(x, y));
            buildings.push(q);
            return q;
        }
        if (type === 'sand_digger_hut') {
            const h = new SandDiggerHut(new Vector2(x, y));
            buildings.push(h);
            return h;
        }
        if (type === 'clay_deposit') {
            const d = new ClayDeposit(new Vector2(x, y));
            clayDeposits.push(d);
            buildings.push(d);
            return d;
        }
        if (type === 'clay_quarry') {
            const q = new ClayQuarry(new Vector2(x, y));
            buildings.push(q);
            return q;
        }
        if (type === 'clay_miner_hut') {
            const h = new ClayMinerHut(new Vector2(x, y));
            buildings.push(h);
            return h;
        }
        if (type === 'stone_deposit') {
            const d = new StoneDeposit(new Vector2(x, y));
            stoneDeposits.push(d);
            buildings.push(d);
            return d;
        }
        if (type === 'copper_deposit') {
            const d = new CopperDeposit(new Vector2(x, y));
            copperDeposits.push(d);
            buildings.push(d);
            return d;
        }
        if (type === 'tin_deposit') {
            const d = new TinDeposit(new Vector2(x, y));
            tinDeposits.push(d);
            buildings.push(d);
            return d;
        }
        if (type === 'copper_mine') {
            const m = new CopperMine(new Vector2(x, y));
            buildings.push(m);
            return m;
        }
        if (type === 'tin_mine') {
            const m = new TinMine(new Vector2(x, y));
            buildings.push(m);
            return m;
        }
        if (type === 'residential_house') {
            const h = new ResidentialHouse(new Vector2(x, y));
            buildings.push(h);
            return h;
        }
        if (type === 'stone_quarry') {
            const q = new StoneQuarry(new Vector2(x, y));
            buildings.push(q);
            return q;
        }
        if (type === 'stone_mason_hut') {
            const h = new StonemasonHut(new Vector2(x, y));
            buildings.push(h);
            return h;
        }
        if (type === 'wheat_field') {
            const wf = new WheatField(new Vector2(x, y));
            wheatFields.push(wf);
            buildings.push(wf);
            return wf;
        }
        if (type === 'farm') {
            const f = new Farm(new Vector2(x, y));
            buildings.push(f);
            return f;
        }
        if (type === 'well') {
            const w = new Well(new Vector2(x, y));
            wells.push(w);
            buildings.push(w);
            return w;
        }
        return null;
    }

    function clearWorld() {
        buildings.length = 0;
        warehouses.length = 0;
        forests.length = 0;
        wheatFields.length = 0;
        flaxFields.length = 0;
        wells.length = 0;
        fishSchools.length = 0;
        wildAnimalHerds.length = 0;
        sandDeposits.length = 0;
        clayDeposits.length = 0;
        stoneDeposits.length = 0;
        copperDeposits.length = 0;
        tinDeposits.length = 0;
        sawmills.length = 0;
        carpenterShops.length = 0;
        potteryShops.length = 0;
        globalQueue = new GlobalTaskQueue();
    }

    window.applyFullRuntimeSnapshot = function (payload) {
        const normalizedPayload = normalizeSnapshotPayload(payload);
        if (!normalizedPayload) {
            return false;
        }

        clearWorld();
        const buildingMap = new Map();

        for (const plain of normalizedPayload.buildings) {
            if (!plain || !plain.type || !plain.position) {
                continue;
            }
            if (plain.type === 'copper_weapons_workshop') {
                plain.type = 'bronze_weapons_workshop';
                if (plain.copperWeaponsmith && !plain.bronzeWeaponsmith) {
                    plain.bronzeWeaponsmith = plain.copperWeaponsmith;
                }
                if (plain.lastCopperBlankRequestTime != null && plain.lastBronzeBlankRequestTime == null) {
                    plain.lastBronzeBlankRequestTime = plain.lastCopperBlankRequestTime;
                }
                const remapWeaponCode = (code) => {
                    if (code === 'copper_spear') return 'bronze_spear';
                    if (code === 'copper_knife') return 'bronze_knife';
                    if (code === 'copper_arrow_quiver') return 'bronze_arrow_quiver';
                    return code;
                };
                if (plain.storage && typeof plain.storage === 'object') {
                    if (plain.storage.copper_weapon_blank != null) {
                        plain.storage.bronze_weapon_blank = plain.storage.copper_weapon_blank;
                        delete plain.storage.copper_weapon_blank;
                    }
                    for (const old of ['copper_spear', 'copper_knife', 'copper_arrow_quiver']) {
                        if (plain.storage[old] != null) {
                            plain.storage[remapWeaponCode(old)] = plain.storage[old];
                            delete plain.storage[old];
                        }
                    }
                }
                if (Array.isArray(plain.craftQueue)) {
                    plain.craftQueue = plain.craftQueue.map((q) => ({
                        ...q,
                        itemCode: remapWeaponCode(q && q.itemCode)
                    }));
                }
                if (plain.activeOrder && plain.activeOrder.itemCode) {
                    plain.activeOrder = {
                        ...plain.activeOrder,
                        itemCode: remapWeaponCode(plain.activeOrder.itemCode)
                    };
                }
            }
            let created = null;
            // Если это недостроенный объект — поднимаем стройплощадку, а не готовое здание.
            if (plain.underConstruction && plain.construction) {
                const planned = (typeof plain.plannedBuildCode === 'string' && plain.plannedBuildCode)
                    ? plain.plannedBuildCode
                    : plain.type;
                created = new ConstructionSite(
                    new Vector2(plain.position.x, plain.position.y),
                    plain.type,
                    planned
                );
                buildings.push(created);
            } else {
                created = createBuildingByType(plain.type, plain.position.x, plain.position.y);
            }
            if (!created) {
                continue;
            }

            const oldId = plain.id;
            created.id = plain.id || created.id;
            created.storage = { ...(plain.storage || {}) };
            created.level = typeof plain.level === 'number' && plain.level >= 1 ? plain.level : 1;
            if (created.position) {
                created.position.x = plain.position.x;
                created.position.y = plain.position.y;
            }
            buildingMap.set(oldId, created);

            if (plain.construction && typeof plain.construction === 'object') {
                created.construction = JSON.parse(JSON.stringify(plain.construction));
                created.underConstruction = !!plain.underConstruction;
                if (typeof plain.plannedBuildCode === 'string' && plain.plannedBuildCode) {
                    created.plannedBuildCode = plain.plannedBuildCode;
                }
            }

            if (plain.upgradeConstruction && typeof plain.upgradeConstruction === 'object') {
                created.upgradeConstruction = JSON.parse(JSON.stringify(plain.upgradeConstruction));
            }

            if (typeof syncConstructionPriorityFromConstruction === 'function') {
                syncConstructionPriorityFromConstruction(created);
            } else if (Number.isFinite(plain.constructionPriority) && plain.constructionPriority > 0) {
                created.constructionPriority = Math.floor(plain.constructionPriority);
            }

            if (plain.sandQuarryReserve && typeof plain.sandQuarryReserve === 'object') {
                created.sandQuarryReserve = {
                    currentResource: safeNumber(plain.sandQuarryReserve.currentResource),
                    maxResource: safeNumber(plain.sandQuarryReserve.maxResource)
                };
            }

            if (plain.clayQuarryReserve && typeof plain.clayQuarryReserve === 'object') {
                created.clayQuarryReserve = {
                    currentResource: safeNumber(plain.clayQuarryReserve.currentResource),
                    maxResource: safeNumber(plain.clayQuarryReserve.maxResource)
                };
            }

            if (plain.stoneQuarryReserve && typeof plain.stoneQuarryReserve === 'object') {
                created.stoneQuarryReserve = {
                    currentResource: safeNumber(plain.stoneQuarryReserve.currentResource),
                    maxResource: safeNumber(plain.stoneQuarryReserve.maxResource)
                };
            }

            if (plain.copperMineReserve && typeof plain.copperMineReserve === 'object') {
                created.copperMineReserve = {
                    currentResource: safeNumber(plain.copperMineReserve.currentResource),
                    maxResource: safeNumber(plain.copperMineReserve.maxResource)
                };
            }

            if (plain.tinMineReserve && typeof plain.tinMineReserve === 'object') {
                created.tinMineReserve = {
                    currentResource: safeNumber(plain.tinMineReserve.currentResource),
                    maxResource: safeNumber(plain.tinMineReserve.maxResource)
                };
            }

            if (plain.type === 'warehouse') {
                created.warehouseType = plain.warehouseType ? { ...plain.warehouseType } : created.warehouseType;
                created.capacities = plain.capacities ? { ...plain.capacities } : created.capacities;
                created.name = plain.name || created.name;
                created.color = plain.color || created.color;
                created.lastQueueSort = safeNumber(plain.lastQueueSort);
                created.workers = [];

                if (Array.isArray(plain.workers)) {
                    for (const workerPlain of plain.workers) {
                        const worker = new Worker(created);
                        worker.id = workerPlain.id || worker.id;
                        worker.state = workerPlain.state || 'idle';
                        worker.stateTimer = safeNumber(workerPlain.stateTimer);
                        worker.position = plainToVec(workerPlain.position);
                        worker.homePosition = plainToVec(workerPlain.homePosition || plain.position);
                        worker.isCarrying = !!workerPlain.isCarrying;
                        worker.carryingType = workerPlain.carryingType || null;
                        worker.facing = workerPlain.facing || 's';
                        worker.pathWaypoints = Array.isArray(workerPlain.pathWaypoints)
                            ? workerPlain.pathWaypoints.map(plainToVec)
                            : [];
                        worker.currentTask = null;
                        worker._restoreTaskId = workerPlain.currentTaskId || null;
                        if (workerPlain.staffNeeds && typeof workerPlain.staffNeeds === 'object') {
                            applyStaffNeeds(worker, workerPlain.staffNeeds);
                        }
                        created.workers.push(worker);
                    }
                }
                if (created.workers.length === 0) {
                    created.workers.push(new Worker(created));
                }
                if (typeof created._ensureWarehouseWorkers === 'function') {
                    created._ensureWarehouseWorkers();
                }
                created.taskQueue = [];
                created._restoreTaskQueueIds = Array.isArray(plain.taskQueueIds) ? [...plain.taskQueueIds] : [];
            }

            if ((plain.type === 'forester_hut' || plain.type === 'forester_hut_oak') && created.forester) {
                created.targetForestType = plain.targetForestType || created.targetForestType || 'forest';
                created.targetForestResourceType =
                    plain.targetForestResourceType || created.targetForestResourceType || 'wood';
                if (plain.forester) {
                    created.forester.state = plain.forester.state || created.forester.state;
                    created.forester.stateTimer = safeNumber(plain.forester.stateTimer);
                    created.forester.isCarrying = !!plain.forester.isCarrying;
                    created.forester.facing = plain.forester.facing || created.forester.facing;
                    created.forester.position = plainToVec(plain.forester.position || plain.position);
                    created.forester.pathWaypoints = Array.isArray(plain.forester.pathWaypoints)
                        ? plain.forester.pathWaypoints.map(plainToVec)
                        : [];
                    created.forester._restoreForestId = plain.forester.currentForestId || null;
                }
            }

            if ((plain.type === 'lumberjack_hut' || plain.type === 'oak_lumberjack_hut' || plain.type === 'drovosek_hut' || plain.type === 'lumberjack_hut_oak') && created.lumberjack) {
                created.storageCapacity = safeNumber(plain.storageCapacity, created.storageCapacity);
                created.lastTaskTime = safeNumber(plain.lastTaskTime);
                created.targetForestResourceType = plain.targetForestResourceType || created.targetForestResourceType || 'wood';
                created.harvestResourceType = plain.harvestResourceType || created.harvestResourceType || 'wood';
                if (plain.lumberjack) {
                    created.lumberjack.state = plain.lumberjack.state || created.lumberjack.state;
                    created.lumberjack.stateTimer = safeNumber(plain.lumberjack.stateTimer);
                    created.lumberjack.workTimer = safeNumber(plain.lumberjack.workTimer);
                    created.lumberjack.isCarrying = !!plain.lumberjack.isCarrying;
                    created.lumberjack.carryAmount = safeNumber(plain.lumberjack.carryAmount);
                    created.lumberjack.harvestPower = safeNumber(plain.lumberjack.harvestPower, 1);
                    created.lumberjack.facing = plain.lumberjack.facing || created.lumberjack.facing;
                    created.lumberjack.position = plainToVec(plain.lumberjack.position || plain.position);
                    created.lumberjack.pathWaypoints = Array.isArray(plain.lumberjack.pathWaypoints)
                        ? plain.lumberjack.pathWaypoints.map(plainToVec)
                        : [];
                    created.lumberjack._restoreForestId = plain.lumberjack.currentForestId || null;
                }
            }

            if (plain.type === 'farm' && created.farmer) {
                created.storageCapacity = safeNumber(plain.storageCapacity, created.storageCapacity);
                created.lastTaskTime = safeNumber(plain.lastTaskTime);
                created.harvestResourceType = plain.harvestResourceType || created.harvestResourceType || 'wheat';
                if (plain.farmer) {
                    created.farmer.state = plain.farmer.state || created.farmer.state;
                    created.farmer.stateTimer = safeNumber(plain.farmer.stateTimer);
                    created.farmer.workTimer = safeNumber(plain.farmer.workTimer);
                    created.farmer.isCarrying = !!plain.farmer.isCarrying;
                    created.farmer.carryAmount = safeNumber(plain.farmer.carryAmount);
                    created.farmer.harvestPower = safeNumber(plain.farmer.harvestPower, 1);
                    created.farmer.facing = plain.farmer.facing || created.farmer.facing;
                    created.farmer.position = plainToVec(plain.farmer.position || plain.position);
                    created.farmer.pathWaypoints = Array.isArray(plain.farmer.pathWaypoints)
                        ? plain.farmer.pathWaypoints.map(plainToVec)
                        : [];
                    created.farmer._restoreWheatFieldId = plain.farmer.currentWheatFieldId || null;
                }
            }

            if (plain.type === 'fisher_hut' && created.fisher) {
                created.storageCapacity = safeNumber(plain.storageCapacity, created.storageCapacity);
                created.lastTaskTime = safeNumber(plain.lastTaskTime);
                created.harvestResourceType = plain.harvestResourceType || created.harvestResourceType || 'fish';
                if (plain.specialCraft && plain.specialCraft.itemCode) {
                    created.specialCraft = {
                        itemCode: String(plain.specialCraft.itemCode),
                        progressMs: safeNumber(plain.specialCraft.progressMs),
                        durationMs: safeNumber(plain.specialCraft.durationMs),
                    };
                } else {
                    created.specialCraft = null;
                }
                if (plain.fisher) {
                    created.fisher.state = plain.fisher.state || created.fisher.state;
                    created.fisher.stateTimer = safeNumber(plain.fisher.stateTimer);
                    created.fisher.workTimer = safeNumber(plain.fisher.workTimer);
                    created.fisher.isCarrying = !!plain.fisher.isCarrying;
                    created.fisher.carryAmount = safeNumber(plain.fisher.carryAmount);
                    created.fisher.harvestPower = safeNumber(plain.fisher.harvestPower, 1);
                    created.fisher.facing = plain.fisher.facing || created.fisher.facing;
                    created.fisher.position = plainToVec(plain.fisher.position || plain.position);
                    created.fisher.pathWaypoints = Array.isArray(plain.fisher.pathWaypoints)
                        ? plain.fisher.pathWaypoints.map(plainToVec)
                        : [];
                    created.fisher._restoreFishSchoolId = plain.fisher.currentFishSchoolId || null;
                }
            }

            if (plain.type === 'universal_workshop' && created.master) {
                created.craftQueue = Array.isArray(plain.craftQueue)
                    ? plain.craftQueue
                          .map((x) => ({ itemCode: String((x && x.itemCode) || ''), amount: safeNumber(x && x.amount) }))
                          .filter((x) => x.itemCode && x.amount > 0)
                    : [];
                created.activeOrder = plain.activeOrder && typeof plain.activeOrder === 'object' ? { ...plain.activeOrder } : null;
                if (plain.master) {
                    created.master.state = plain.master.state || created.master.state;
                    created.master.stateTimer = safeNumber(plain.master.stateTimer);
                    created.master.facing = plain.master.facing || created.master.facing;
                    created.master.position = plainToVec(plain.master.position || plain.position);
                    created.master.pathWaypoints = Array.isArray(plain.master.pathWaypoints)
                        ? plain.master.pathWaypoints.map(plainToVec)
                        : [];
                    if (plain.master.staffNeeds && typeof plain.master.staffNeeds === 'object') {
                        applyStaffNeeds(created.master, plain.master.staffNeeds);
                    }
                    if (
                        created.master.currentOrder == null &&
                        created.activeOrder &&
                        ['preparing', 'working', 'storing'].includes(String(created.master.state || ''))
                    ) {
                        created.master.currentOrder = {
                            itemCode: String(created.activeOrder.itemCode || ''),
                            materials: { ...(created.activeOrder.materials || {}) },
                            workMs: safeNumber(created.activeOrder.workMs)
                        };
                    }
                }
            }

            if (plain.type === 'hunter_hut' && created.hunter) {
                created.lastTaskTimeMeat = safeNumber(plain.lastTaskTimeMeat, created.lastTaskTimeMeat);
                created.lastTaskTimeHides = safeNumber(plain.lastTaskTimeHides, created.lastTaskTimeHides);
                if (plain.hunter) {
                    created.hunter.state = plain.hunter.state || created.hunter.state;
                    created.hunter.stateTimer = safeNumber(plain.hunter.stateTimer);
                    created.hunter.workTimer = safeNumber(plain.hunter.workTimer);
                    created.hunter.isCarrying = !!plain.hunter.isCarrying;
                    created.hunter.carryAmount = safeNumber(plain.hunter.carryAmount);
                    created.hunter.carryingType = plain.hunter.carryingType || null;
                    created.hunter.harvestPower = safeNumber(plain.hunter.harvestPower, 1);
                    created.hunter.facing = plain.hunter.facing || created.hunter.facing;
                    created.hunter.position = plainToVec(plain.hunter.position || plain.position);
                    created.hunter.pathWaypoints = Array.isArray(plain.hunter.pathWaypoints)
                        ? plain.hunter.pathWaypoints.map(plainToVec)
                        : [];
                    created.hunter._idleBecauseStorageFull = !!plain.hunter.idleBecauseStorageFull;
                    created.hunter._restoreWildAnimalsId = plain.hunter.currentWildAnimalsId || null;
                }
            }

            if (plain.type === 'forest' || plain.type === 'oak_forest') {
                created.resourceType = plain.resourceType || created.resourceType || (plain.type === 'oak_forest' ? 'wood_oak' : 'wood');
                created.maxResource = safeNumber(plain.maxResource, created.maxResource);
                created.currentResource = resourceAmountFromSnapshotPlain(plain, created.maxResource, created.currentResource);
            }

            if (plain.type === 'wheat_field' || plain.type === 'flax_field') {
                created.resourceType = plain.resourceType || created.resourceType || (plain.type === 'flax_field' ? 'flax' : 'wheat');
                created.maxResource = safeNumber(plain.maxResource, created.maxResource);
                created.currentResource = resourceAmountFromSnapshotPlain(plain, created.maxResource, created.currentResource);
            }

            if (plain.type === 'fish_school') {
                created.resourceType = plain.resourceType || created.resourceType || 'fish';
                created.maxResource = safeNumber(plain.maxResource, created.maxResource);
                created.currentResource = resourceAmountFromSnapshotPlain(plain, created.maxResource, created.currentResource);
            }

            if (plain.type === 'well') {
                created.resourceType = plain.resourceType || created.resourceType || 'water';
                created.maxResource = safeNumber(plain.maxResource, created.maxResource);
                created.currentResource = resourceAmountFromSnapshotPlain(plain, created.maxResource, created.currentResource);
                created.lastTaskTime = safeNumber(plain.lastTaskTime, created.lastTaskTime);
            }

            if (plain.type === 'wild_animals') {
                created.resourceType = plain.resourceType || created.resourceType || 'carcass';
                created.maxResource = safeNumber(plain.maxResource, created.maxResource);
                created.currentResource = resourceAmountFromSnapshotPlain(plain, created.maxResource, created.currentResource);
            }

            if (plain.type === 'sand_deposit') {
                created.resourceType = plain.resourceType || 'sand';
                created.maxResource = safeNumber(plain.maxResource, created.maxResource);
                created.currentResource = resourceAmountFromSnapshotPlain(plain, created.maxResource, created.currentResource);
            }

            if (plain.type === 'sand_quarry' && !plain.underConstruction) {
                created.resourceType = plain.resourceType || 'sand';
                created.maxResource = safeNumber(plain.maxResource, created.maxResource);
                created.currentResource = resourceAmountFromSnapshotPlain(plain, created.maxResource, created.currentResource);
            }

            if (plain.type === 'sand_digger_hut' && created.sandDigger) {
                created.storageCapacity = safeNumber(plain.storageCapacity, created.storageCapacity);
                created.lastTaskTime = safeNumber(plain.lastTaskTime);
                created.harvestResourceType = plain.harvestResourceType || created.harvestResourceType || 'sand';
                if (plain.sandDigger) {
                    created.sandDigger.state = plain.sandDigger.state || created.sandDigger.state;
                    created.sandDigger.stateTimer = safeNumber(plain.sandDigger.stateTimer);
                    created.sandDigger.workTimer = safeNumber(plain.sandDigger.workTimer);
                    created.sandDigger.isCarrying = !!plain.sandDigger.isCarrying;
                    created.sandDigger.carryAmount = safeNumber(plain.sandDigger.carryAmount);
                    created.sandDigger.harvestPower = safeNumber(plain.sandDigger.harvestPower, 1);
                    created.sandDigger.facing = plain.sandDigger.facing || created.sandDigger.facing;
                    created.sandDigger.position = plainToVec(plain.sandDigger.position || plain.position);
                    created.sandDigger.pathWaypoints = Array.isArray(plain.sandDigger.pathWaypoints)
                        ? plain.sandDigger.pathWaypoints.map(plainToVec)
                        : [];
                    created.sandDigger._restoreQuarryId = plain.sandDigger.currentQuarryId || null;
                }
            }

            if (plain.type === 'clay_deposit') {
                created.resourceType = plain.resourceType || 'clay';
                created.maxResource = safeNumber(plain.maxResource, created.maxResource);
                created.currentResource = resourceAmountFromSnapshotPlain(plain, created.maxResource, created.currentResource);
            }

            if (plain.type === 'clay_quarry' && !plain.underConstruction) {
                created.resourceType = plain.resourceType || 'clay';
                created.maxResource = safeNumber(plain.maxResource, created.maxResource);
                created.currentResource = resourceAmountFromSnapshotPlain(plain, created.maxResource, created.currentResource);
            }

            if (plain.type === 'clay_miner_hut' && created.clayMiner) {
                created.storageCapacity = safeNumber(plain.storageCapacity, created.storageCapacity);
                created.lastTaskTime = safeNumber(plain.lastTaskTime);
                created.harvestResourceType = plain.harvestResourceType || created.harvestResourceType || 'clay';
                if (plain.clayMiner) {
                    created.clayMiner.state = plain.clayMiner.state || created.clayMiner.state;
                    created.clayMiner.stateTimer = safeNumber(plain.clayMiner.stateTimer);
                    created.clayMiner.isCarrying = !!plain.clayMiner.isCarrying;
                    created.clayMiner.carryAmount = safeNumber(plain.clayMiner.carryAmount);
                    created.clayMiner.harvestPower = safeNumber(plain.clayMiner.harvestPower, 1);
                    created.clayMiner.facing = plain.clayMiner.facing || created.clayMiner.facing;
                    created.clayMiner.position = plainToVec(plain.clayMiner.position || plain.position);
                    created.clayMiner.pathWaypoints = Array.isArray(plain.clayMiner.pathWaypoints)
                        ? plain.clayMiner.pathWaypoints.map(plainToVec)
                        : [];
                    created.clayMiner._restoreQuarryId = plain.clayMiner.currentQuarryId || null;
                }
            }

            if (plain.type === 'stone_deposit') {
                created.resourceType = plain.resourceType || 'stone';
                created.maxResource = safeNumber(plain.maxResource, created.maxResource);
                created.currentResource = resourceAmountFromSnapshotPlain(plain, created.maxResource, created.currentResource);
            }

            if (plain.type === 'copper_deposit') {
                created.resourceType = plain.resourceType || 'copper';
                created.maxResource = safeNumber(plain.maxResource, created.maxResource);
                created.currentResource = resourceAmountFromSnapshotPlain(plain, created.maxResource, created.currentResource);
            }

            if (plain.type === 'tin_deposit') {
                created.resourceType = plain.resourceType || 'tin';
                created.maxResource = safeNumber(plain.maxResource, created.maxResource);
                created.currentResource = resourceAmountFromSnapshotPlain(plain, created.maxResource, created.currentResource);
            }

            if (plain.type === 'stone_quarry' && !plain.underConstruction) {
                created.resourceType = plain.resourceType || 'stone';
                created.maxResource = safeNumber(plain.maxResource, created.maxResource);
                created.currentResource = resourceAmountFromSnapshotPlain(plain, created.maxResource, created.currentResource);
            }

            if (plain.type === 'stone_mason_hut' && created.stoneMason) {
                created.storageCapacity = safeNumber(plain.storageCapacity, created.storageCapacity);
                created.lastTaskTime = safeNumber(plain.lastTaskTime);
                created.harvestResourceType = plain.harvestResourceType || created.harvestResourceType || 'stone';
                if (plain.stoneMason) {
                    created.stoneMason.state = plain.stoneMason.state || created.stoneMason.state;
                    created.stoneMason.stateTimer = safeNumber(plain.stoneMason.stateTimer);
                    created.stoneMason.isCarrying = !!plain.stoneMason.isCarrying;
                    created.stoneMason.carryAmount = safeNumber(plain.stoneMason.carryAmount);
                    created.stoneMason.harvestPower = safeNumber(plain.stoneMason.harvestPower, 1);
                    created.stoneMason.facing = plain.stoneMason.facing || created.stoneMason.facing;
                    created.stoneMason.position = plainToVec(plain.stoneMason.position || plain.position);
                    created.stoneMason.pathWaypoints = Array.isArray(plain.stoneMason.pathWaypoints)
                        ? plain.stoneMason.pathWaypoints.map(plainToVec)
                        : [];
                    created.stoneMason._restoreQuarryId = plain.stoneMason.currentQuarryId || null;
                }
            }

            if (plain.type === 'copper_mine' && !plain.underConstruction) {
                created.lastTaskTime = safeNumber(plain.lastTaskTime);
                if (Array.isArray(plain.workerSlots)) {
                    created.workerSlots = plain.workerSlots.map((id) => (id == null ? null : String(id)));
                }
                const cap = CONFIG.COPPER_DEPOSIT.CAPACITY;
                let maxD = safeNumber(plain.copperDepositMax, cap);
                let rem = safeNumber(plain.copperDepositRemaining, cap);
                maxD = Math.max(0, maxD);
                rem = Math.max(0, Math.min(maxD, rem));
                created.copperDepositMax = maxD;
                created.copperDepositRemaining = rem;
            }

            if (plain.type === 'tin_mine' && !plain.underConstruction) {
                created.lastTaskTime = safeNumber(plain.lastTaskTime);
                if (Array.isArray(plain.workerSlots)) {
                    created.workerSlots = plain.workerSlots.map((id) => (id == null ? null : String(id)));
                }
                const cap = CONFIG.TIN_DEPOSIT.CAPACITY;
                let maxD = safeNumber(plain.tinDepositMax, cap);
                let rem = safeNumber(plain.tinDepositRemaining, cap);
                maxD = Math.max(0, maxD);
                rem = Math.max(0, Math.min(maxD, rem));
                created.tinDepositMax = maxD;
                created.tinDepositRemaining = rem;
            }

            if (plain.type === 'residential_house' && created.slots && Array.isArray(plain.residentialSlots)) {
                for (let si = 0; si < created.slots.length && si < plain.residentialSlots.length; si++) {
                    const sp = plain.residentialSlots[si];
                    const slot = created.slots[si];
                    if (!sp || !slot) continue;
                    const hasProfession =
                        Object.prototype.hasOwnProperty.call(sp, 'profession');
                    const restoredProfession =
                        sp.profession === 'miner' || sp.profession === 'soldier'
                            ? sp.profession
                            : null;
                    if (hasProfession) {
                        slot.profession = restoredProfession;
                    }
                    const hasPendingUntil =
                        Object.prototype.hasOwnProperty.call(sp, 'pendingUntil');
                    if (hasPendingUntil) {
                        slot.pendingUntil =
                            sp.pendingUntil != null ? safeNumber(sp.pendingUntil) : null;
                    }
                    slot.worker = null;
                    if (sp.worker && sp.worker.profession) {
                        const w = new ResidentWorker(created, si, sp.worker.profession);
                        w.id = sp.worker.id || w.id;
                        w.specialization = sp.worker.specialization || null;
                        w.state = sp.worker.state || w.state;
                        w.stateTimer = safeNumber(sp.worker.stateTimer);
                        w.searchTimer = safeNumber(sp.worker.searchTimer);
                        w.shiftWorkCyclesDone = safeNumber(sp.worker.shiftWorkCyclesDone);
                        w.facing = sp.worker.facing || w.facing;
                        w.position = plainToVec(sp.worker.position || plain.position);
                        w.pathWaypoints = Array.isArray(sp.worker.pathWaypoints)
                            ? sp.worker.pathWaypoints.map(plainToVec)
                            : [];
                        w.currentMine = null;
                        w._restoreMineId = sp.worker.currentMineId || null;
                        if (sp.worker.staffNeeds && typeof sp.worker.staffNeeds === 'object') {
                            applyStaffNeeds(w, sp.worker.staffNeeds);
                        }
                        slot.worker = w;
                        // Защита от частичных/старых снапшотов: если профессия слота потерялась,
                        // восстанавливаем её из рабочего.
                        if (slot.profession !== 'miner' && slot.profession !== 'soldier') {
                            slot.profession = w.profession === 'miner' || w.profession === 'soldier'
                                ? w.profession
                                : slot.profession;
                        }
                    }
                }
            }

            if (plain.type === 'sawmill' && created.carpenter) {
                created.lastWoodRequestTime = safeNumber(plain.lastWoodRequestTime);
                created.lastPlankCollectTime = safeNumber(plain.lastPlankCollectTime);
                if (plain.carpenter) {
                    created.carpenter.state = plain.carpenter.state || created.carpenter.state;
                    created.carpenter.stateTimer = safeNumber(plain.carpenter.stateTimer);
                    created.carpenter.workTimer = safeNumber(plain.carpenter.workTimer);
                    created.carpenter.needsRest = !!plain.carpenter.needsRest;
                    created.carpenter.facing = plain.carpenter.facing || created.carpenter.facing;
                }
            }

            if (plain.type === 'mill' && created.miller) {
                created.lastWheatRequestTime = safeNumber(plain.lastWheatRequestTime);
                created.lastFlourCollectTime = safeNumber(plain.lastFlourCollectTime);
                if (plain.miller) {
                    created.miller.state = plain.miller.state || created.miller.state;
                    created.miller.stateTimer = safeNumber(plain.miller.stateTimer);
                    created.miller.facing = plain.miller.facing || created.miller.facing;
                    created.miller.position = plainToVec(plain.miller.position || plain.position);
                    created.miller.pathWaypoints = Array.isArray(plain.miller.pathWaypoints)
                        ? plain.miller.pathWaypoints.map(plainToVec)
                        : [];
                }
            }

            if (plain.type === 'bakery' && created.baker) {
                created.lastFlourRequestTime = safeNumber(plain.lastFlourRequestTime);
                created.lastWaterRequestTime = safeNumber(plain.lastWaterRequestTime);
                created.lastBreadCollectTime = safeNumber(plain.lastBreadCollectTime);
                if (plain.baker) {
                    created.baker.state = plain.baker.state || created.baker.state;
                    created.baker.stateTimer = safeNumber(plain.baker.stateTimer);
                    created.baker.facing = plain.baker.facing || created.baker.facing;
                    created.baker.position = plainToVec(plain.baker.position || plain.position);
                    created.baker.pathWaypoints = Array.isArray(plain.baker.pathWaypoints)
                        ? plain.baker.pathWaypoints.map(plainToVec)
                        : [];
                }
            }

            if (plain.type === 'charcoal_burner_hut' && created.charcoalBurner) {
                created.lastWoodRequestTime = safeNumber(plain.lastWoodRequestTime);
                created.lastCoalCollectTime = safeNumber(plain.lastCoalCollectTime);
                if (plain.charcoalBurner) {
                    created.charcoalBurner.state = plain.charcoalBurner.state || created.charcoalBurner.state;
                    created.charcoalBurner.stateTimer = safeNumber(plain.charcoalBurner.stateTimer);
                    created.charcoalBurner.facing = plain.charcoalBurner.facing || created.charcoalBurner.facing;
                    created.charcoalBurner.position = plainToVec(plain.charcoalBurner.position || plain.position);
                    created.charcoalBurner.pathWaypoints = Array.isArray(plain.charcoalBurner.pathWaypoints)
                        ? plain.charcoalBurner.pathWaypoints.map(plainToVec)
                        : [];
                }
            }

            if (plain.type === 'copper_smeltery' && created.smelter) {
                created.lastCopperRequestTime = safeNumber(plain.lastCopperRequestTime);
                created.lastCoalRequestTime = safeNumber(plain.lastCoalRequestTime);
                created.lastIngotCollectTime = safeNumber(plain.lastIngotCollectTime);
                if (plain.smelter) {
                    created.smelter.state = plain.smelter.state || created.smelter.state;
                    created.smelter.stateTimer = safeNumber(plain.smelter.stateTimer);
                    created.smelter.facing = plain.smelter.facing || created.smelter.facing;
                    created.smelter.position = plainToVec(plain.smelter.position || plain.position);
                    created.smelter.pathWaypoints = Array.isArray(plain.smelter.pathWaypoints)
                        ? plain.smelter.pathWaypoints.map(plainToVec)
                        : [];
                }
            }

            if (plain.type === 'tin_smeltery' && created.smelter) {
                created.lastTinRequestTime = safeNumber(plain.lastTinRequestTime);
                created.lastCoalRequestTime = safeNumber(plain.lastCoalRequestTime);
                created.lastIngotCollectTime = safeNumber(plain.lastIngotCollectTime);
                if (plain.smelter) {
                    created.smelter.state = plain.smelter.state || created.smelter.state;
                    created.smelter.stateTimer = safeNumber(plain.smelter.stateTimer);
                    created.smelter.facing = plain.smelter.facing || created.smelter.facing;
                    created.smelter.position = plainToVec(plain.smelter.position || plain.position);
                    created.smelter.pathWaypoints = Array.isArray(plain.smelter.pathWaypoints)
                        ? plain.smelter.pathWaypoints.map(plainToVec)
                        : [];
                }
            }

            if (plain.type === 'bronze_smeltery' && created.smelter) {
                created.lastTinIngotRequestTime = safeNumber(plain.lastTinIngotRequestTime);
                created.lastCopperIngotRequestTime = safeNumber(plain.lastCopperIngotRequestTime);
                created.lastCoalRequestTime = safeNumber(plain.lastCoalRequestTime);
                created.lastIngotCollectTime = safeNumber(plain.lastIngotCollectTime);
                if (plain.smelter) {
                    created.smelter.state = plain.smelter.state || created.smelter.state;
                    created.smelter.stateTimer = safeNumber(plain.smelter.stateTimer);
                    created.smelter.facing = plain.smelter.facing || created.smelter.facing;
                    created.smelter.position = plainToVec(plain.smelter.position || plain.position);
                    created.smelter.pathWaypoints = Array.isArray(plain.smelter.pathWaypoints)
                        ? plain.smelter.pathWaypoints.map(plainToVec)
                        : [];
                }
            }

            if (plain.type === 'boilermaker_hut' && created.boilermaker) {
                created.lastTinIngotRequestTime = safeNumber(plain.lastTinIngotRequestTime);
                created.lastCopperIngotRequestTime = safeNumber(plain.lastCopperIngotRequestTime);
                created.lastCoalRequestTime = safeNumber(plain.lastCoalRequestTime);
                created.lastToolsCollectTime = safeNumber(plain.lastToolsCollectTime);
                if (plain.boilermaker) {
                    created.boilermaker.state = plain.boilermaker.state || created.boilermaker.state;
                    created.boilermaker.stateTimer = safeNumber(plain.boilermaker.stateTimer);
                    created.boilermaker.facing = plain.boilermaker.facing || created.boilermaker.facing;
                    created.boilermaker.position = plainToVec(plain.boilermaker.position || plain.position);
                    created.boilermaker.pathWaypoints = Array.isArray(plain.boilermaker.pathWaypoints)
                        ? plain.boilermaker.pathWaypoints.map(plainToVec)
                        : [];
                }
            }

            if (plain.type === 'pig_farm' && created.pigFarmer) {
                created.lastWheatRequestTime = safeNumber(plain.lastWheatRequestTime);
                created.lastWaterRequestTime = safeNumber(plain.lastWaterRequestTime);
                created.lastPigCollectTime = safeNumber(plain.lastPigCollectTime);
                created.animals = Array.isArray(plain.animals)
                    ? plain.animals.map((a) => ({ stage: safeNumber(a && a.stage) || 1 }))
                    : [];
                if (plain.pigFarmer) {
                    created.pigFarmer.state = plain.pigFarmer.state || created.pigFarmer.state;
                    created.pigFarmer.stateTimer = safeNumber(plain.pigFarmer.stateTimer);
                    created.pigFarmer.facing = plain.pigFarmer.facing || created.pigFarmer.facing;
                    created.pigFarmer.position = plainToVec(plain.pigFarmer.position || plain.position);
                    created.pigFarmer.pathWaypoints = Array.isArray(plain.pigFarmer.pathWaypoints)
                        ? plain.pigFarmer.pathWaypoints.map(plainToVec)
                        : [];
                }
            }

            if (plain.type === 'butcher_shop' && created.butcher) {
                created.lastPigRequestTime = safeNumber(plain.lastPigRequestTime);
                created.lastMeatCollectTime = safeNumber(plain.lastMeatCollectTime);
                created.lastHidesCollectTime = safeNumber(plain.lastHidesCollectTime);
                if (plain.butcher) {
                    created.butcher.state = plain.butcher.state || created.butcher.state;
                    created.butcher.stateTimer = safeNumber(plain.butcher.stateTimer);
                    created.butcher.facing = plain.butcher.facing || created.butcher.facing;
                    created.butcher.position = plainToVec(plain.butcher.position || plain.position);
                    created.butcher.pathWaypoints = Array.isArray(plain.butcher.pathWaypoints)
                        ? plain.butcher.pathWaypoints.map(plainToVec)
                        : [];
                }
            }

            if (plain.type === 'sausage_factory' && created.sausageMaker) {
                created.lastMeatRequestTime = safeNumber(plain.lastMeatRequestTime);
                created.lastSausageCollectTime = safeNumber(plain.lastSausageCollectTime);
                if (plain.sausageMaker) {
                    created.sausageMaker.state = plain.sausageMaker.state || created.sausageMaker.state;
                    created.sausageMaker.stateTimer = safeNumber(plain.sausageMaker.stateTimer);
                    created.sausageMaker.facing = plain.sausageMaker.facing || created.sausageMaker.facing;
                    created.sausageMaker.position = plainToVec(plain.sausageMaker.position || plain.position);
                    created.sausageMaker.pathWaypoints = Array.isArray(plain.sausageMaker.pathWaypoints)
                        ? plain.sausageMaker.pathWaypoints.map(plainToVec)
                        : [];
                }
            }

            if (plain.type === 'tannery' && created.tanner) {
                created.lastHidesRequestTime = safeNumber(plain.lastHidesRequestTime);
                created.lastLeatherCollectTime = safeNumber(plain.lastLeatherCollectTime);
                if (plain.tanner) {
                    created.tanner.state = plain.tanner.state || created.tanner.state;
                    created.tanner.stateTimer = safeNumber(plain.tanner.stateTimer);
                    created.tanner.facing = plain.tanner.facing || created.tanner.facing;
                    created.tanner.position = plainToVec(plain.tanner.position || plain.position);
                    created.tanner.pathWaypoints = Array.isArray(plain.tanner.pathWaypoints)
                        ? plain.tanner.pathWaypoints.map(plainToVec)
                        : [];
                }
            }

            if (plain.type === 'flax_workshop' && created.flaxGatherer) {
                created.lastFlaxCollectTime = safeNumber(plain.lastFlaxCollectTime);
                if (plain.flaxGatherer) {
                    created.flaxGatherer.state = plain.flaxGatherer.state || created.flaxGatherer.state;
                    created.flaxGatherer.stateTimer = safeNumber(plain.flaxGatherer.stateTimer);
                    created.flaxGatherer.facing = plain.flaxGatherer.facing || created.flaxGatherer.facing;
                    created.flaxGatherer.position = plainToVec(plain.flaxGatherer.position || plain.position);
                    created.flaxGatherer.pathWaypoints = Array.isArray(plain.flaxGatherer.pathWaypoints)
                        ? plain.flaxGatherer.pathWaypoints.map(plainToVec)
                        : [];
                }
            }

            if (plain.type === 'spinning_workshop' && created.spinner) {
                created.lastFlaxRequestTime = safeNumber(plain.lastFlaxRequestTime);
                created.lastLinenThreadCollectTime = safeNumber(plain.lastLinenThreadCollectTime);
                if (plain.spinner) {
                    created.spinner.state = plain.spinner.state || created.spinner.state;
                    created.spinner.stateTimer = safeNumber(plain.spinner.stateTimer);
                    created.spinner.facing = plain.spinner.facing || created.spinner.facing;
                    created.spinner.position = plainToVec(plain.spinner.position || plain.position);
                    created.spinner.pathWaypoints = Array.isArray(plain.spinner.pathWaypoints)
                        ? plain.spinner.pathWaypoints.map(plainToVec)
                        : [];
                }
            }

            if (plain.type === 'paper_factory' && created.paperMaster) {
                created.lastWoodRequestTime = safeNumber(plain.lastWoodRequestTime);
                created.lastPaperCollectTime = safeNumber(plain.lastPaperCollectTime);
                if (plain.paperMaster) {
                    created.paperMaster.state = plain.paperMaster.state || created.paperMaster.state;
                    created.paperMaster.stateTimer = safeNumber(plain.paperMaster.stateTimer);
                    created.paperMaster.facing = plain.paperMaster.facing || created.paperMaster.facing;
                    created.paperMaster.position = plainToVec(plain.paperMaster.position || plain.position);
                    created.paperMaster.pathWaypoints = Array.isArray(plain.paperMaster.pathWaypoints)
                        ? plain.paperMaster.pathWaypoints.map(plainToVec)
                        : [];
                }
            }

            if (plain.type === 'book_workshop' && created.bookBinder) {
                created.lastPaperRequestTime = safeNumber(plain.lastPaperRequestTime);
                created.lastWorkToolsRequestTime = safeNumber(plain.lastWorkToolsRequestTime);
                created.craftQueue = Array.isArray(plain.craftQueue)
                    ? plain.craftQueue
                          .map((x) => ({ itemCode: String((x && x.itemCode) || ''), amount: safeNumber(x && x.amount) }))
                          .filter((x) => x.itemCode && x.amount > 0)
                    : [];
                created.activeOrder =
                    plain.activeOrder && typeof plain.activeOrder === 'object' ? { ...plain.activeOrder } : null;
                if (plain.bookBinder) {
                    created.bookBinder.state = plain.bookBinder.state || created.bookBinder.state;
                    created.bookBinder.stateTimer = safeNumber(plain.bookBinder.stateTimer);
                    created.bookBinder.bookWorkProgress = safeNumber(plain.bookBinder.bookWorkProgress);
                    created.bookBinder.lunchBreakTaken = !!plain.bookBinder.lunchBreakTaken;
                    created.bookBinder.facing = plain.bookBinder.facing || created.bookBinder.facing;
                    created.bookBinder.position = plainToVec(plain.bookBinder.position || plain.position);
                    created.bookBinder.pathWaypoints = Array.isArray(plain.bookBinder.pathWaypoints)
                        ? plain.bookBinder.pathWaypoints.map(plainToVec)
                        : [];
                    if (plain.bookBinder.staffNeeds && typeof plain.bookBinder.staffNeeds === 'object') {
                        applyStaffNeeds(created.bookBinder, plain.bookBinder.staffNeeds);
                    }
                    if (created.activeOrder) {
                        created.bookBinder.currentOrder = { itemCode: String(created.activeOrder.itemCode || '') };
                    }
                }
            }

            if (plain.type === 'bronze_forge' && created.bronzeSmith) {
                created.lastBronzeIngotRequestTime = safeNumber(plain.lastBronzeIngotRequestTime);
                created.lastCoalRequestTime = safeNumber(plain.lastCoalRequestTime);
                created.lastBlankCollectTime = safeNumber(plain.lastBlankCollectTime);
                if (plain.bronzeSmith) {
                    created.bronzeSmith.state = plain.bronzeSmith.state || created.bronzeSmith.state;
                    created.bronzeSmith.stateTimer = safeNumber(plain.bronzeSmith.stateTimer);
                    created.bronzeSmith.facing = plain.bronzeSmith.facing || created.bronzeSmith.facing;
                    created.bronzeSmith.position = plainToVec(plain.bronzeSmith.position || plain.position);
                    created.bronzeSmith.pathWaypoints = Array.isArray(plain.bronzeSmith.pathWaypoints)
                        ? plain.bronzeSmith.pathWaypoints.map(plainToVec)
                        : [];
                    if (plain.bronzeSmith.staffNeeds && typeof plain.bronzeSmith.staffNeeds === 'object') {
                        applyStaffNeeds(created.bronzeSmith, plain.bronzeSmith.staffNeeds);
                    }
                }
            }

            if (plain.type === 'bronze_weapons_workshop' && created.bronzeWeaponsmith) {
                created.lastWoodRequestTime = safeNumber(plain.lastWoodRequestTime);
                created.lastLeatherRequestTime = safeNumber(plain.lastLeatherRequestTime);
                created.lastLinenThreadRequestTime = safeNumber(plain.lastLinenThreadRequestTime);
                created.lastBronzeBlankRequestTime = safeNumber(plain.lastBronzeBlankRequestTime);
                created.craftQueue = Array.isArray(plain.craftQueue)
                    ? plain.craftQueue
                          .map((x) => ({ itemCode: String((x && x.itemCode) || ''), amount: safeNumber(x && x.amount) }))
                          .filter((x) => x.itemCode && x.amount > 0)
                    : [];
                created.activeOrder =
                    plain.activeOrder && typeof plain.activeOrder === 'object' ? { ...plain.activeOrder } : null;
                if (plain.bronzeWeaponsmith) {
                    created.bronzeWeaponsmith.state = plain.bronzeWeaponsmith.state || created.bronzeWeaponsmith.state;
                    created.bronzeWeaponsmith.stateTimer = safeNumber(plain.bronzeWeaponsmith.stateTimer);
                    created.bronzeWeaponsmith.craftWorkProgress = safeNumber(plain.bronzeWeaponsmith.craftWorkProgress);
                    created.bronzeWeaponsmith.facing = plain.bronzeWeaponsmith.facing || created.bronzeWeaponsmith.facing;
                    created.bronzeWeaponsmith.position = plainToVec(plain.bronzeWeaponsmith.position || plain.position);
                    created.bronzeWeaponsmith.pathWaypoints = Array.isArray(plain.bronzeWeaponsmith.pathWaypoints)
                        ? plain.bronzeWeaponsmith.pathWaypoints.map(plainToVec)
                        : [];
                    if (plain.bronzeWeaponsmith.staffNeeds && typeof plain.bronzeWeaponsmith.staffNeeds === 'object') {
                        applyStaffNeeds(created.bronzeWeaponsmith, plain.bronzeWeaponsmith.staffNeeds);
                    }
                    if (created.activeOrder) {
                        created.bronzeWeaponsmith.currentOrder = {
                            itemCode: String(created.activeOrder.itemCode || ''),
                        };
                    }
                }
            }

            if (plain.type === 'armor_workshop' && created.armorer) {
                created.lastLeatherRequestTime = safeNumber(plain.lastLeatherRequestTime);
                created.lastLinenThreadRequestTime = safeNumber(plain.lastLinenThreadRequestTime);
                created.lastWorkToolsRequestTime = safeNumber(plain.lastWorkToolsRequestTime);
                created.craftQueue = Array.isArray(plain.craftQueue)
                    ? plain.craftQueue
                          .map((x) => ({ itemCode: String((x && x.itemCode) || ''), amount: safeNumber(x && x.amount) }))
                          .filter((x) => x.itemCode && x.amount > 0)
                    : [];
                created.activeOrder =
                    plain.activeOrder && typeof plain.activeOrder === 'object' ? { ...plain.activeOrder } : null;
                if (plain.armorer) {
                    created.armorer.state = plain.armorer.state || created.armorer.state;
                    created.armorer.stateTimer = safeNumber(plain.armorer.stateTimer);
                    created.armorer.craftWorkProgress = safeNumber(plain.armorer.craftWorkProgress);
                    created.armorer.lunchBreakTaken = !!plain.armorer.lunchBreakTaken;
                    created.armorer.facing = plain.armorer.facing || created.armorer.facing;
                    created.armorer.position = plainToVec(plain.armorer.position || plain.position);
                    created.armorer.pathWaypoints = Array.isArray(plain.armorer.pathWaypoints)
                        ? plain.armorer.pathWaypoints.map(plainToVec)
                        : [];
                    if (plain.armorer.staffNeeds && typeof plain.armorer.staffNeeds === 'object') {
                        applyStaffNeeds(created.armorer, plain.armorer.staffNeeds);
                    }
                    if (created.activeOrder) {
                        created.armorer.currentOrder = { itemCode: String(created.activeOrder.itemCode || '') };
                    }
                }
            }

            if (plain.type === 'carpenter_shop' && created.carpenter) {
                created.lastWoodRequestTime = safeNumber(plain.lastWoodRequestTime);
                created.lastPlankRequestTime = safeNumber(plain.lastPlankRequestTime);
                created.lastProductRequestTime = safeNumber(plain.lastProductRequestTime);
                created.productionQueue = Array.isArray(plain.productionQueue) ? plain.productionQueue.map((p) => ({ ...p })) : created.productionQueue;
                if (plain.carpenter) {
                    created.carpenter.state = plain.carpenter.state || created.carpenter.state;
                    created.carpenter.stateTimer = safeNumber(plain.carpenter.stateTimer);
                    created.carpenter.workTimer = safeNumber(plain.carpenter.workTimer);
                    created.carpenter.needsRest = !!plain.carpenter.needsRest;
                    created.carpenter.currentProduct = plain.carpenter.currentProduct ? { ...plain.carpenter.currentProduct } : null;
                    created.carpenter.facing = plain.carpenter.facing || created.carpenter.facing;
                }
            }

            if (plain.type === 'carpenter_shop_v2' && created.carpenter) {
                created.lastWoodRequestTime = safeNumber(plain.lastWoodRequestTime);
                created.lastPlankRequestTime = safeNumber(plain.lastPlankRequestTime);
                created.lastProductRequestTime = safeNumber(plain.lastProductRequestTime);
                created.productionQueue = Array.isArray(plain.productionQueue) ? plain.productionQueue.map((p) => ({ ...p })) : created.productionQueue;
                if (plain.carpenter) {
                    created.carpenter.state = plain.carpenter.state || created.carpenter.state;
                    created.carpenter.stateTimer = safeNumber(plain.carpenter.stateTimer);
                    created.carpenter.workTimer = safeNumber(plain.carpenter.workTimer);
                    created.carpenter.needsRest = !!plain.carpenter.needsRest;
                    created.carpenter.currentProduct = plain.carpenter.currentProduct ? { ...plain.carpenter.currentProduct } : null;
                    created.carpenter.facing = plain.carpenter.facing || created.carpenter.facing;
                }
            }

            if (plain.type === 'pottery_shop' && created.potter) {
                created.lastClayRequestTime = safeNumber(plain.lastClayRequestTime);
                created.lastProductRequestTime = safeNumber(plain.lastProductRequestTime);
                if (plain.potter) {
                    created.potter.state = plain.potter.state || created.potter.state;
                    created.potter.stateTimer = safeNumber(plain.potter.stateTimer);
                    created.potter.workTimer = safeNumber(plain.potter.workTimer);
                    created.potter.needsRest = !!plain.potter.needsRest;
                    created.potter.currentProduct = plain.potter.currentProduct ? { ...plain.potter.currentProduct } : null;
                    created.potter.facing = plain.potter.facing || created.potter.facing;
                }
            }

            if (plain.type === 'tavern' && created.cook) {
                created.lastFishRequestTime = safeNumber(plain.lastFishRequestTime);
                created.lastMeatRequestTime = safeNumber(plain.lastMeatRequestTime);
                created.lastWaterRequestTime = safeNumber(plain.lastWaterRequestTime);
                created.lastWoodRequestTime = safeNumber(plain.lastWoodRequestTime);
                if (plain.cook) {
                    if (plain.cook.id) created.cook.id = String(plain.cook.id);
                    created.cook.state = plain.cook.state || created.cook.state;
                    created.cook.stateTimer = safeNumber(plain.cook.stateTimer);
                    created.cook.facing = plain.cook.facing || created.cook.facing;
                    created.cook.position = plainToVec(plain.cook.position || plain.position);
                    created.cook.pathWaypoints = Array.isArray(plain.cook.pathWaypoints)
                        ? plain.cook.pathWaypoints.map(plainToVec)
                        : [];
                    const pd = plain.cook.pendingDish;
                    created.cook.pendingDish =
                        pd === 'fish' || pd === 'meat' || pd === 'drinking_water' ? pd : null;
                    if (plain.cook.staffNeeds && typeof plain.cook.staffNeeds === 'object') {
                        applyStaffNeeds(created.cook, plain.cook.staffNeeds);
                    }
                }
                if (typeof created._reconcileStaffProvisionOverstock === 'function') {
                    created._reconcileStaffProvisionOverstock();
                }
            }

            if (plain.type === 'specialists_hall' && created.owner) {
                if (plain.owner) {
                    if (plain.owner.id) created.owner.id = String(plain.owner.id);
                    created.owner.state = plain.owner.state || created.owner.state;
                    created.owner.stateTimer = safeNumber(plain.owner.stateTimer);
                    created.owner.facing = plain.owner.facing || created.owner.facing;
                    created.owner.position = plainToVec(plain.owner.position || plain.position);
                    created.owner.pathWaypoints = Array.isArray(plain.owner.pathWaypoints)
                        ? plain.owner.pathWaypoints.map(plainToVec)
                        : [];
                    if (plain.owner.staffNeeds && typeof plain.owner.staffNeeds === 'object') {
                        applyStaffNeeds(created.owner, plain.owner.staffNeeds);
                    }
                }
            }

            if (plain.type === 'builder_hut') {
                if (plain.builder && created.builder) {
                    created.builder.state = plain.builder.state || created.builder.state;
                    created.builder.stateTimer = safeNumber(plain.builder.stateTimer);
                    created.builder.currentBuildingId = plain.builder.currentBuildingId || null;
                    created.builder.activeSiteTaskType = plain.builder.activeSiteTaskType || null;
                    created.builder.position = plainToVec(plain.builder.position || plain.position);
                    created.builder.homePosition = plainToVec(plain.builder.homePosition || plain.position);
                    created.builder.pathWaypoints = Array.isArray(plain.builder.pathWaypoints)
                        ? plain.builder.pathWaypoints.map(plainToVec)
                        : [];
                    created.builder.facing = plain.builder.facing || created.builder.facing;
                }
                if (plain.hauler && created.hauler) {
                    created.hauler.id = plain.hauler.id || created.hauler.id;
                    created.hauler.state = plain.hauler.state || created.hauler.state;
                    created.hauler.stateTimer = safeNumber(plain.hauler.stateTimer);
                    created.hauler.position = plainToVec(plain.hauler.position || plain.position);
                    created.hauler.homePosition = plainToVec(plain.hauler.homePosition || plain.position);
                    created.hauler.pathWaypoints = Array.isArray(plain.hauler.pathWaypoints)
                        ? plain.hauler.pathWaypoints.map(plainToVec)
                        : [];
                    created.hauler.facing = plain.hauler.facing || created.hauler.facing;
                    created.hauler.isCarrying = !!plain.hauler.isCarrying;
                    created.hauler.carryingType = plain.hauler.carryingType || null;
                    created.hauler.sourceWarehouseId = plain.hauler.sourceWarehouseId || null;
                    created.hauler.currentTask = null;
                    created.hauler._restoreTaskId = plain.hauler.currentTaskId || null;
                }
            }
        }

        forests.length = 0;
        wheatFields.length = 0;
        flaxFields.length = 0;
        wells.length = 0;
        fishSchools.length = 0;
        wildAnimalHerds.length = 0;
        sandDeposits.length = 0;
        clayDeposits.length = 0;
        stoneDeposits.length = 0;
        copperDeposits.length = 0;
        tinDeposits.length = 0;
        warehouses.length = 0;
        sawmills.length = 0;
        carpenterShops.length = 0;
        potteryShops.length = 0;
        for (const b of buildings) {
            if (b.type === 'forest' || b.type === 'oak_forest') forests.push(b);
            if (b.type === 'wheat_field') wheatFields.push(b);
            if (b.type === 'flax_field') flaxFields.push(b);
            if (b.type === 'well') wells.push(b);
            if (b.type === 'fish_school') fishSchools.push(b);
            if (b.type === 'wild_animals') wildAnimalHerds.push(b);
            if (b.type === 'sand_deposit') sandDeposits.push(b);
            if (b.type === 'clay_deposit') clayDeposits.push(b);
            if (b.type === 'stone_deposit') stoneDeposits.push(b);
            if (b.type === 'copper_deposit') copperDeposits.push(b);
            if (b.type === 'tin_deposit') tinDeposits.push(b);
            // Стройплощадка склада тоже имеет type === 'warehouse', но это не Warehouse (нет update).
            if (b.type === 'warehouse' && !b.underConstruction && typeof b.update === 'function') {
                warehouses.push(b);
            }
            if (b.type === 'sawmill') sawmills.push(b);
            if (b.type === 'carpenter_shop' || b.type === 'carpenter_shop_v2') carpenterShops.push(b);
            if (b.type === 'pottery_shop') potteryShops.push(b);
        }

        globalQueue = new GlobalTaskQueue();
        const taskMap = new Map();
        const deliverMaterialMerge = new Map();
        if (Array.isArray(normalizedPayload.tasks)) {
            for (const taskPlain of normalizedPayload.tasks) {
                if (taskPlain.type === 'deliver_build_material') {
                    const mkey = `${taskPlain.targetId || ''}_${taskPlain.productType || ''}`;
                    const chunk = taskPlain.buildMaterialUnitsRemaining !== undefined
                        ? Math.max(1, Math.floor(safeNumber(taskPlain.buildMaterialUnitsRemaining, 1)))
                        : 1;
                    if (deliverMaterialMerge.has(mkey)) {
                        const main = deliverMaterialMerge.get(mkey);
                        const cur = main.buildMaterialUnitsRemaining;
                        const base = typeof cur === 'number' ? Math.max(0, Math.floor(cur)) : 1;
                        main.buildMaterialUnitsRemaining = base + chunk;
                        main.buildMaterialInFlight = 0;
                        continue;
                    }
                }
                const task = new Task(
                    taskPlain.type,
                    taskPlain.sourceId,
                    taskPlain.targetId,
                    plainToVec(taskPlain.position),
                    safeNumber(taskPlain.priority),
                    taskPlain.productType || null
                );
                task.id = taskPlain.id || task.id;
                task.createdAt = safeNumber(taskPlain.createdAt);
                task.assignedWarehouse = taskPlain.assignedWarehouse || null;
                task.status = taskPlain.status || 'pending';
                task.lastPriorityUpdate = safeNumber(taskPlain.lastPriorityUpdate);
                task.assignedWorkerId = taskPlain.assignedWorkerId || null;
                task.assignedWorker = null;
                if (taskPlain.type === 'deliver_build_material') {
                    const chunk = taskPlain.buildMaterialUnitsRemaining !== undefined
                        ? Math.max(1, Math.floor(safeNumber(taskPlain.buildMaterialUnitsRemaining, 1)))
                        : 1;
                    task.buildMaterialUnitsRemaining = chunk;
                    task.buildMaterialInFlight = Math.max(0, Math.floor(safeNumber(taskPlain.buildMaterialInFlight, 0)));
                    if (Number.isFinite(taskPlain.siteConstructionPriority) && taskPlain.siteConstructionPriority > 0) {
                        task.siteConstructionPriority = Math.floor(taskPlain.siteConstructionPriority);
                    }
                    deliverMaterialMerge.set(`${taskPlain.targetId || ''}_${taskPlain.productType || ''}`, task);
                }
                if (taskPlain.type === 'build_structure' || taskPlain.type === 'upgrade_structure') {
                    task.assignedBuilderHutId = taskPlain.assignedBuilderHutId || null;
                }
                globalQueue.tasks.set(task.id, task);
                globalQueue.taskKeys.add(task.getKey());
                taskMap.set(task.id, task);
            }
        }

        globalQueue.assignedTasks.clear();
        if (Array.isArray(normalizedPayload.assignedTasks)) {
            for (const entry of normalizedPayload.assignedTasks) {
                if (!Array.isArray(entry) || entry.length < 2) continue;
                globalQueue.assignedTasks.set(entry[0], entry[1]);
            }
        }

        for (const warehouse of warehouses) {
            const queueIds = Array.isArray(warehouse._restoreTaskQueueIds) ? warehouse._restoreTaskQueueIds : [];
            warehouse.taskQueue = queueIds
                .map((id) => taskMap.get(id))
                .filter(Boolean);
            delete warehouse._restoreTaskQueueIds;

            for (const worker of warehouse.workers) {
                if (worker._restoreTaskId) {
                    const task = taskMap.get(worker._restoreTaskId);
                    if (task) {
                        worker.currentTask = task;
                        task.assignedWorker = worker;
                        task.assignedWorkerId = worker.id;
                    }
                }
                delete worker._restoreTaskId;
            }
        }

        // Восстановление задач у грузчиков дома строителя
        for (const b of buildings) {
            if (b.type === 'builder_hut' && b.hauler && b.hauler._restoreTaskId) {
                const task = taskMap.get(b.hauler._restoreTaskId);
                if (task) {
                    b.hauler.currentTask = task;
                    task.assignedWorker = b.hauler;
                    task.assignedWorkerId = b.hauler.id;
                }
                delete b.hauler._restoreTaskId;
            }
        }

        if (typeof syncBuildStructureTaskAssignments === 'function') {
            syncBuildStructureTaskAssignments();
        }
        if (typeof syncAllConstructionPrioritiesFromWorld === 'function') {
            syncAllConstructionPrioritiesFromWorld();
        }
        if (typeof syncConstructionPrioritySeqFromWorld === 'function') {
            syncConstructionPrioritySeqFromWorld();
        }
        if (typeof reconcileConstructionMaterialTasks === 'function') {
            reconcileConstructionMaterialTasks();
        }
        if (globalQueue && typeof globalQueue.updateTaskPriorities === 'function') {
            globalQueue.updateTaskPriorities();
        }

        for (const b of buildings) {
            if ((b.type === 'lumberjack_hut' || b.type === 'oak_lumberjack_hut' || b.type === 'drovosek_hut' || b.type === 'lumberjack_hut_oak') && b.lumberjack && b.lumberjack._restoreForestId) {
                b.lumberjack.currentForest = buildingMap.get(b.lumberjack._restoreForestId) || null;
                delete b.lumberjack._restoreForestId;
            }
            if ((b.type === 'forester_hut' || b.type === 'forester_hut_oak') && b.forester && b.forester._restoreForestId) {
                b.forester.currentForest = buildingMap.get(b.forester._restoreForestId) || null;
                delete b.forester._restoreForestId;
            }
            if (b.type === 'farm' && b.farmer && b.farmer._restoreWheatFieldId) {
                b.farmer.currentWheatField = buildingMap.get(b.farmer._restoreWheatFieldId) || null;
                delete b.farmer._restoreWheatFieldId;
            }
            if (b.type === 'fisher_hut' && b.fisher && b.fisher._restoreFishSchoolId) {
                b.fisher.currentFishSchool = buildingMap.get(b.fisher._restoreFishSchoolId) || null;
                delete b.fisher._restoreFishSchoolId;
            }
            if (b.type === 'hunter_hut' && b.hunter && b.hunter._restoreWildAnimalsId) {
                b.hunter.currentWild = buildingMap.get(b.hunter._restoreWildAnimalsId) || null;
                delete b.hunter._restoreWildAnimalsId;
            }
            if (b.type === 'sand_digger_hut' && b.sandDigger && b.sandDigger._restoreQuarryId) {
                b.sandDigger.currentQuarry = buildingMap.get(b.sandDigger._restoreQuarryId) || null;
                delete b.sandDigger._restoreQuarryId;
            }
            if (b.type === 'clay_miner_hut' && b.clayMiner && b.clayMiner._restoreQuarryId) {
                b.clayMiner.currentQuarry = buildingMap.get(b.clayMiner._restoreQuarryId) || null;
                delete b.clayMiner._restoreQuarryId;
            }
            if (b.type === 'stone_mason_hut' && b.stoneMason && b.stoneMason._restoreQuarryId) {
                b.stoneMason.currentQuarry = buildingMap.get(b.stoneMason._restoreQuarryId) || null;
                delete b.stoneMason._restoreQuarryId;
            }
            if (b.type === 'residential_house' && Array.isArray(b.slots)) {
                for (const s of b.slots) {
                    const w = s && s.worker;
                    if (w && w._restoreMineId) {
                        w.currentMine = buildingMap.get(w._restoreMineId) || null;
                        delete w._restoreMineId;
                    }
                }
            }
        }

        gameTime = safeNumber(normalizedPayload.gameTime, gameTime);
        if (normalizedPayload.camera) {
            cameraX = safeNumber(normalizedPayload.camera.x, cameraX);
            cameraY = safeNumber(normalizedPayload.camera.y, cameraY);
        }
        if (normalizedPayload.ui) {
            if (typeof normalizedPayload.ui.showNavGrid === 'boolean') showNavGrid = normalizedPayload.ui.showNavGrid;
            if (typeof normalizedPayload.ui.isometricView === 'boolean') isometricView = normalizedPayload.ui.isometricView;
            if (typeof normalizedPayload.ui.cameraScale === 'number') {
                cameraScale = normalizedPayload.ui.cameraScale;
                if (typeof window.invalidateGrassLandScreenTileCache === 'function') {
                    window.invalidateGrassLandScreenTileCache();
                }
            }
            if (typeof normalizedPayload.ui.cameraScaleIndex === 'number') cameraScaleIndex = normalizedPayload.ui.cameraScaleIndex;
        }

        if (normalizedPayload.world && Array.isArray(normalizedPayload.world.unlockedRegionKeys)) {
            if (typeof getUnlockedRegionKeys === 'function') {
                const keys = getUnlockedRegionKeys();
                keys.clear();
                normalizedPayload.world.unlockedRegionKeys.forEach((k) => {
                    if (typeof k === 'string' && k) keys.add(k);
                });
                if (keys.size === 0 && typeof ensureUnlockedStartRegion === 'function') {
                    ensureUnlockedStartRegion();
                }
            }
        }

        if (typeof enrichHiddenDepositPoolsWithRegionKeys === 'function') {
            enrichHiddenDepositPoolsWithRegionKeys();
        }

        if (typeof updateNavGrid === 'function') {
            updateNavGrid();
        }

        return true;
    };
})();
