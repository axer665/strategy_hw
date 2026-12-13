function ensureRegionIsBuildable(x, y) {
    if (typeof window !== 'undefined' && window.__allowSystemPlacement) return true;
    if (typeof window !== 'undefined' && typeof window.canBuildAtWorld === 'function') {
        if (!window.canBuildAtWorld(x, y)) {
            if (typeof alert === 'function') {
                alert('Этот регион пока закрыт для строительства.');
            }
            return false;
        }
    }
    return true;
}

function addLumberjackHut(x, y) {
    if (x == null || y == null) { const pos = findFreePosition('lumberjack_hut'); if (!pos) return; x = pos.x; y = pos.y; }
    else { const snapped = snapBuildingPositionToGrid(x, y, 'lumberjack_hut'); x = snapped.x; y = snapped.y; }
    if (!ensureRegionIsBuildable(x, y)) return;
    const hut = new LumberjackHut(new Vector2(x, y));
    buildings.push(hut);
    updateNavGrid();
}
window.addLumberjackHut = addLumberjackHut;

function addSmallWarehouse(x, y) {
    if (x == null || y == null) { const pos = findFreePosition('warehouse'); if (!pos) return; x = pos.x; y = pos.y; }
    else { const snapped = snapBuildingPositionToGrid(x, y, 'warehouse'); x = snapped.x; y = snapped.y; }
    if (!ensureRegionIsBuildable(x, y)) return;
    const warehouse = new Warehouse(new Vector2(x, y), CONFIG.WAREHOUSE_TYPES.SMALL);
    warehouses.push(warehouse);
    buildings.push(warehouse);
    updateNavGrid();
}
window.addSmallWarehouse = addSmallWarehouse;

function addFurnitureWarehouse(x, y) {
    if (x == null || y == null) { const pos = findFreePosition('warehouse'); if (!pos) return; x = pos.x; y = pos.y; }
    else { const snapped = snapBuildingPositionToGrid(x, y, 'warehouse'); x = snapped.x; y = snapped.y; }
    if (!ensureRegionIsBuildable(x, y)) return;
    const warehouse = new Warehouse(new Vector2(x, y), CONFIG.WAREHOUSE_TYPES.FURNITURE);
    warehouses.push(warehouse);
    buildings.push(warehouse);
    updateNavGrid();
}
window.addFurnitureWarehouse = addFurnitureWarehouse;

function addLargeWarehouse(x, y) {
    if (x == null || y == null) { const pos = findFreePosition('warehouse'); if (!pos) return; x = pos.x; y = pos.y; }
    else { const snapped = snapBuildingPositionToGrid(x, y, 'warehouse'); x = snapped.x; y = snapped.y; }
    if (!ensureRegionIsBuildable(x, y)) return;
    const warehouse = new Warehouse(new Vector2(x, y), CONFIG.WAREHOUSE_TYPES.LARGE);
    warehouses.push(warehouse);
    buildings.push(warehouse);
    updateNavGrid();
}
window.addLargeWarehouse = addLargeWarehouse;

// Старая функция для обратной совместимости
function addWarehouse(x, y) {
    addLargeWarehouse(x, y);
}

function addForest(x, y) {
    if (x == null || y == null) { const pos = findFreePosition('forest'); if (!pos) return; x = pos.x; y = pos.y; }
    else { const snapped = snapBuildingPositionToGrid(x, y, 'forest'); x = snapped.x; y = snapped.y; }
    if (!ensureRegionIsBuildable(x, y)) return;
    const forest = new Forest(new Vector2(x, y), { type: 'forest', resourceType: 'wood' });
    forests.push(forest);
    buildings.push(forest);
    updateNavGrid();
}
window.addForest = addForest;

function addOakForest(x, y) {
    if (x == null || y == null) { const pos = findFreePosition('oak_forest'); if (!pos) return; x = pos.x; y = pos.y; }
    else { const snapped = snapBuildingPositionToGrid(x, y, 'oak_forest'); x = snapped.x; y = snapped.y; }
    if (!ensureRegionIsBuildable(x, y)) return;
    const forest = new Forest(new Vector2(x, y), { type: 'oak_forest', resourceType: 'wood_oak' });
    forests.push(forest);
    buildings.push(forest);
    updateNavGrid();
}
window.addOakForest = addOakForest;

function addWheatField(x, y) {
    if (x == null || y == null) {
        const pos = findFreePosition('wheat_field');
        if (!pos) return;
        x = pos.x;
        y = pos.y;
    } else {
        const snapped = snapBuildingPositionToGrid(x, y, 'wheat_field');
        x = snapped.x;
        y = snapped.y;
    }
    if (!ensureRegionIsBuildable(x, y)) return;
    const field = new WheatField(new Vector2(x, y));
    wheatFields.push(field);
    buildings.push(field);
    updateNavGrid();
}
window.addWheatField = addWheatField;

function addFlaxField(x, y) {
    if (x == null || y == null) {
        const pos = findFreePosition('flax_field');
        if (!pos) return;
        x = pos.x;
        y = pos.y;
    } else {
        const snapped = snapBuildingPositionToGrid(x, y, 'flax_field');
        x = snapped.x;
        y = snapped.y;
    }
    if (!ensureRegionIsBuildable(x, y)) return;
    const field = new WheatField(new Vector2(x, y), {
        type: 'flax_field',
        resourceType: 'flax',
    });
    flaxFields.push(field);
    buildings.push(field);
    updateNavGrid();
}
window.addFlaxField = addFlaxField;

function addFarm(x, y) {
    if (x == null || y == null) {
        const pos = findFreePosition('farm');
        if (!pos) return;
        x = pos.x;
        y = pos.y;
    } else {
        const snapped = snapBuildingPositionToGrid(x, y, 'farm');
        x = snapped.x;
        y = snapped.y;
    }
    if (!ensureRegionIsBuildable(x, y)) return;
    const farm = new Farm(new Vector2(x, y));
    buildings.push(farm);
    updateNavGrid();
}
window.addFarm = addFarm;

function addFishSchool(x, y) {
    if (x == null || y == null) { const pos = findFreePosition('fish_school'); if (!pos) return; x = pos.x; y = pos.y; }
    else { const snapped = snapBuildingPositionToGrid(x, y, 'fish_school'); x = snapped.x; y = snapped.y; }
    if (!ensureRegionIsBuildable(x, y)) return;
    const school = new FishSchool(new Vector2(x, y));
    fishSchools.push(school);
    buildings.push(school);
    updateNavGrid();
}
window.addFishSchool = addFishSchool;

function addFisherHut(x, y) {
    if (x == null || y == null) { const pos = findFreePosition('fisher_hut'); if (!pos) return; x = pos.x; y = pos.y; }
    else { const snapped = snapBuildingPositionToGrid(x, y, 'fisher_hut'); x = snapped.x; y = snapped.y; }
    if (!ensureRegionIsBuildable(x, y)) return;
    const hut = new FisherHut(new Vector2(x, y));
    buildings.push(hut);
    updateNavGrid();
}
window.addFisherHut = addFisherHut;

function addWildAnimals(x, y) {
    if (x == null || y == null) { const pos = findFreePosition('wild_animals'); if (!pos) return; x = pos.x; y = pos.y; }
    else { const snapped = snapBuildingPositionToGrid(x, y, 'wild_animals'); x = snapped.x; y = snapped.y; }
    if (!ensureRegionIsBuildable(x, y)) return;
    const herd = new WildAnimals(new Vector2(x, y));
    wildAnimalHerds.push(herd);
    buildings.push(herd);
    updateNavGrid();
}
window.addWildAnimals = addWildAnimals;

function addHunterHut(x, y) {
    if (x == null || y == null) { const pos = findFreePosition('hunter_hut'); if (!pos) return; x = pos.x; y = pos.y; }
    else { const snapped = snapBuildingPositionToGrid(x, y, 'hunter_hut'); x = snapped.x; y = snapped.y; }
    if (!ensureRegionIsBuildable(x, y)) return;
    const hut = new HunterHut(new Vector2(x, y));
    buildings.push(hut);
    updateNavGrid();
}
window.addHunterHut = addHunterHut;

function addGroceryWarehouse(x, y) {
    if (x == null || y == null) { const pos = findFreePosition('warehouse_grocery'); if (!pos) return; x = pos.x; y = pos.y; }
    else { const snapped = snapBuildingPositionToGrid(x, y, 'warehouse_grocery'); x = snapped.x; y = snapped.y; }
    if (!ensureRegionIsBuildable(x, y)) return;
    const warehouse = new Warehouse(new Vector2(x, y), CONFIG.WAREHOUSE_TYPES.GROCERY);
    warehouses.push(warehouse);
    buildings.push(warehouse);
    updateNavGrid();
}
window.addGroceryWarehouse = addGroceryWarehouse;

function addSandDeposit(x, y) {
    if (x == null || y == null) { const pos = findFreePosition('sand_deposit'); if (!pos) return; x = pos.x; y = pos.y; }
    else { const snapped = snapBuildingPositionToGrid(x, y, 'sand_deposit'); x = snapped.x; y = snapped.y; }
    if (!ensureRegionIsBuildable(x, y)) return;
    const dep = new SandDeposit(new Vector2(x, y));
    sandDeposits.push(dep);
    buildings.push(dep);
    updateNavGrid();
}
window.addSandDeposit = addSandDeposit;

function addClayDeposit(x, y) {
    if (x == null || y == null) { const pos = findFreePosition('clay_deposit'); if (!pos) return; x = pos.x; y = pos.y; }
    else { const snapped = snapBuildingPositionToGrid(x, y, 'clay_deposit'); x = snapped.x; y = snapped.y; }
    if (!ensureRegionIsBuildable(x, y)) return;
    const dep = new ClayDeposit(new Vector2(x, y));
    clayDeposits.push(dep);
    buildings.push(dep);
    updateNavGrid();
}
window.addClayDeposit = addClayDeposit;

function addCopperDeposit(x, y) {
    if (x == null || y == null) {
        const pos = findFreePosition('copper_deposit');
        if (!pos) return;
        x = pos.x;
        y = pos.y;
    } else {
        const snapped = snapBuildingPositionToGrid(x, y, 'copper_deposit');
        x = snapped.x;
        y = snapped.y;
    }
    if (!ensureRegionIsBuildable(x, y)) return;
    const dep = new CopperDeposit(new Vector2(x, y));
    copperDeposits.push(dep);
    buildings.push(dep);
    updateNavGrid();
}
window.addCopperDeposit = addCopperDeposit;

function addTinDeposit(x, y) {
    if (x == null || y == null) {
        const pos = findFreePosition('tin_deposit');
        if (!pos) return;
        x = pos.x;
        y = pos.y;
    } else {
        const snapped = snapBuildingPositionToGrid(x, y, 'tin_deposit');
        x = snapped.x;
        y = snapped.y;
    }
    if (!ensureRegionIsBuildable(x, y)) return;
    const dep = new TinDeposit(new Vector2(x, y));
    tinDeposits.push(dep);
    buildings.push(dep);
    updateNavGrid();
}
window.addTinDeposit = addTinDeposit;

function addStoneDeposit(x, y) {
    if (x == null || y == null) { const pos = findFreePosition('stone_deposit'); if (!pos) return; x = pos.x; y = pos.y; }
    else { const snapped = snapBuildingPositionToGrid(x, y, 'stone_deposit'); x = snapped.x; y = snapped.y; }
    if (typeof isPlacementFree === 'function' && !isPlacementFree('stone_deposit', x, y)) return;
    const dep = new StoneDeposit(new Vector2(x, y));
    stoneDeposits.push(dep);
    buildings.push(dep);
    if (typeof updateNavGrid === 'function') updateNavGrid();
}
window.addStoneDeposit = addStoneDeposit;

function addSawmill(x, y) {
    if (x == null || y == null) { const pos = findFreePosition('sawmill'); if (!pos) return; x = pos.x; y = pos.y; }
    else { const snapped = snapBuildingPositionToGrid(x, y, 'sawmill'); x = snapped.x; y = snapped.y; }
    if (!ensureRegionIsBuildable(x, y)) return;
    const sawmill = new Sawmill(new Vector2(x, y));
    sawmills.push(sawmill);
    buildings.push(sawmill);
    updateNavGrid();
}
window.addSawmill = addSawmill;

function addMill(x, y) {
    if (x == null || y == null) {
        const pos = findFreePosition('mill');
        if (!pos) return;
        x = pos.x;
        y = pos.y;
    } else {
        const snapped = snapBuildingPositionToGrid(x, y, 'mill');
        x = snapped.x;
        y = snapped.y;
    }
    if (!ensureRegionIsBuildable(x, y)) return;
    const mill = new Mill(new Vector2(x, y));
    buildings.push(mill);
    updateNavGrid();
}
window.addMill = addMill;

function addBakery(x, y) {
    if (x == null || y == null) {
        const pos = findFreePosition('bakery');
        if (!pos) return;
        x = pos.x;
        y = pos.y;
    } else {
        const snapped = snapBuildingPositionToGrid(x, y, 'bakery');
        x = snapped.x;
        y = snapped.y;
    }
    if (!ensureRegionIsBuildable(x, y)) return;
    const bakery = new Bakery(new Vector2(x, y));
    buildings.push(bakery);
    updateNavGrid();
}
window.addBakery = addBakery;

function addCharcoalBurnerHut(x, y) {
    if (x == null || y == null) {
        const pos = findFreePosition('charcoal_burner_hut');
        if (!pos) return;
        x = pos.x;
        y = pos.y;
    } else {
        const snapped = snapBuildingPositionToGrid(x, y, 'charcoal_burner_hut');
        x = snapped.x;
        y = snapped.y;
    }
    if (!ensureRegionIsBuildable(x, y)) return;
    const hut = new CharcoalBurnerHut(new Vector2(x, y));
    buildings.push(hut);
    updateNavGrid();
}
window.addCharcoalBurnerHut = addCharcoalBurnerHut;

function addCopperSmeltery(x, y) {
    if (x == null || y == null) {
        const pos = findFreePosition('copper_smeltery');
        if (!pos) return;
        x = pos.x;
        y = pos.y;
    } else {
        const snapped = snapBuildingPositionToGrid(x, y, 'copper_smeltery');
        x = snapped.x;
        y = snapped.y;
    }
    if (!ensureRegionIsBuildable(x, y)) return;
    const smeltery = new CopperSmeltery(new Vector2(x, y));
    buildings.push(smeltery);
    updateNavGrid();
}
window.addCopperSmeltery = addCopperSmeltery;

function addTinSmeltery(x, y) {
    if (x == null || y == null) {
        const pos = findFreePosition('tin_smeltery');
        if (!pos) return;
        x = pos.x;
        y = pos.y;
    } else {
        const snapped = snapBuildingPositionToGrid(x, y, 'tin_smeltery');
        x = snapped.x;
        y = snapped.y;
    }
    if (!ensureRegionIsBuildable(x, y)) return;
    const smeltery = new TinSmeltery(new Vector2(x, y));
    buildings.push(smeltery);
    updateNavGrid();
}
window.addTinSmeltery = addTinSmeltery;

function addBronzeSmeltery(x, y) {
    if (x == null || y == null) {
        const pos = findFreePosition('bronze_smeltery');
        if (!pos) return;
        x = pos.x;
        y = pos.y;
    } else {
        const snapped = snapBuildingPositionToGrid(x, y, 'bronze_smeltery');
        x = snapped.x;
        y = snapped.y;
    }
    if (!ensureRegionIsBuildable(x, y)) return;
    const smeltery = new BronzeSmeltery(new Vector2(x, y));
    buildings.push(smeltery);
    updateNavGrid();
}
window.addBronzeSmeltery = addBronzeSmeltery;

function addBoilermakerHut(x, y) {
    if (x == null || y == null) {
        const pos = findFreePosition('boilermaker_hut');
        if (!pos) return;
        x = pos.x;
        y = pos.y;
    } else {
        const snapped = snapBuildingPositionToGrid(x, y, 'boilermaker_hut');
        x = snapped.x;
        y = snapped.y;
    }
    if (!ensureRegionIsBuildable(x, y)) return;
    const hut = new BoilermakerHut(new Vector2(x, y));
    buildings.push(hut);
    updateNavGrid();
}
window.addBoilermakerHut = addBoilermakerHut;

function addPigFarm(x, y) {
    if (x == null || y == null) {
        const pos = findFreePosition('pig_farm');
        if (!pos) return;
        x = pos.x;
        y = pos.y;
    } else {
        const snapped = snapBuildingPositionToGrid(x, y, 'pig_farm');
        x = snapped.x;
        y = snapped.y;
    }
    if (!ensureRegionIsBuildable(x, y)) return;
    const farm = new PigFarm(new Vector2(x, y));
    buildings.push(farm);
    updateNavGrid();
}
window.addPigFarm = addPigFarm;

function addButcherShop(x, y) {
    if (x == null || y == null) {
        const pos = findFreePosition('butcher_shop');
        if (!pos) return;
        x = pos.x;
        y = pos.y;
    } else {
        const snapped = snapBuildingPositionToGrid(x, y, 'butcher_shop');
        x = snapped.x;
        y = snapped.y;
    }
    if (!ensureRegionIsBuildable(x, y)) return;
    const shop = new ButcherShop(new Vector2(x, y));
    buildings.push(shop);
    updateNavGrid();
}
window.addButcherShop = addButcherShop;

function addSausageFactory(x, y) {
    if (x == null || y == null) {
        const pos = findFreePosition('sausage_factory');
        if (!pos) return;
        x = pos.x;
        y = pos.y;
    } else {
        const snapped = snapBuildingPositionToGrid(x, y, 'sausage_factory');
        x = snapped.x;
        y = snapped.y;
    }
    if (!ensureRegionIsBuildable(x, y)) return;
    const factory = new SausageFactory(new Vector2(x, y));
    buildings.push(factory);
    updateNavGrid();
}
window.addSausageFactory = addSausageFactory;

function addTannery(x, y) {
    if (x == null || y == null) {
        const pos = findFreePosition('tannery');
        if (!pos) return;
        x = pos.x;
        y = pos.y;
    } else {
        const snapped = snapBuildingPositionToGrid(x, y, 'tannery');
        x = snapped.x;
        y = snapped.y;
    }
    if (!ensureRegionIsBuildable(x, y)) return;
    const tannery = new Tannery(new Vector2(x, y));
    buildings.push(tannery);
    updateNavGrid();
}
window.addTannery = addTannery;

function addFlaxWorkshop(x, y) {
    if (x == null || y == null) {
        const pos = findFreePosition('flax_workshop');
        if (!pos) return;
        x = pos.x;
        y = pos.y;
    } else {
        const snapped = snapBuildingPositionToGrid(x, y, 'flax_workshop');
        x = snapped.x;
        y = snapped.y;
    }
    if (!ensureRegionIsBuildable(x, y)) return;
    const workshop = new FlaxWorkshop(new Vector2(x, y));
    buildings.push(workshop);
    updateNavGrid();
}
window.addFlaxWorkshop = addFlaxWorkshop;

function addSpinningWorkshop(x, y) {
    if (x == null || y == null) {
        const pos = findFreePosition('spinning_workshop');
        if (!pos) return;
        x = pos.x;
        y = pos.y;
    } else {
        const snapped = snapBuildingPositionToGrid(x, y, 'spinning_workshop');
        x = snapped.x;
        y = snapped.y;
    }
    if (!ensureRegionIsBuildable(x, y)) return;
    const workshop = new SpinningWorkshop(new Vector2(x, y));
    buildings.push(workshop);
    updateNavGrid();
}
window.addSpinningWorkshop = addSpinningWorkshop;

function addPaperFactory(x, y) {
    if (x == null || y == null) {
        const pos = findFreePosition('paper_factory');
        if (!pos) return;
        x = pos.x;
        y = pos.y;
    } else {
        const snapped = snapBuildingPositionToGrid(x, y, 'paper_factory');
        x = snapped.x;
        y = snapped.y;
    }
    if (!ensureRegionIsBuildable(x, y)) return;
    const factory = new PaperFactory(new Vector2(x, y));
    buildings.push(factory);
    updateNavGrid();
}
window.addPaperFactory = addPaperFactory;

function addBookWorkshop(x, y) {
    if (x == null || y == null) {
        const pos = findFreePosition('book_workshop');
        if (!pos) return;
        x = pos.x;
        y = pos.y;
    } else {
        const snapped = snapBuildingPositionToGrid(x, y, 'book_workshop');
        x = snapped.x;
        y = snapped.y;
    }
    if (!ensureRegionIsBuildable(x, y)) return;
    const workshop = new BookWorkshop(new Vector2(x, y));
    buildings.push(workshop);
    updateNavGrid();
}
window.addBookWorkshop = addBookWorkshop;

function addArmorWorkshop(x, y) {
    if (x == null || y == null) {
        const pos = findFreePosition('armor_workshop');
        if (!pos) return;
        x = pos.x;
        y = pos.y;
    } else {
        const snapped = snapBuildingPositionToGrid(x, y, 'armor_workshop');
        x = snapped.x;
        y = snapped.y;
    }
    if (!ensureRegionIsBuildable(x, y)) return;
    const workshop = new ArmorWorkshop(new Vector2(x, y));
    buildings.push(workshop);
    updateNavGrid();
}
window.addArmorWorkshop = addArmorWorkshop;

function addBronzeForge(x, y) {
    if (x == null || y == null) {
        const pos = findFreePosition('bronze_forge');
        if (!pos) return;
        x = pos.x;
        y = pos.y;
    } else {
        const snapped = snapBuildingPositionToGrid(x, y, 'bronze_forge');
        x = snapped.x;
        y = snapped.y;
    }
    if (!ensureRegionIsBuildable(x, y)) return;
    const forge = new BronzeForge(new Vector2(x, y));
    buildings.push(forge);
    updateNavGrid();
}
window.addBronzeForge = addBronzeForge;

function addBronzeWeaponsWorkshop(x, y) {
    if (x == null || y == null) {
        const pos = findFreePosition('bronze_weapons_workshop');
        if (!pos) return;
        x = pos.x;
        y = pos.y;
    } else {
        const snapped = snapBuildingPositionToGrid(x, y, 'bronze_weapons_workshop');
        x = snapped.x;
        y = snapped.y;
    }
    if (!ensureRegionIsBuildable(x, y)) return;
    const workshop = new BronzeWeaponsWorkshop(new Vector2(x, y));
    buildings.push(workshop);
    updateNavGrid();
}
window.addBronzeWeaponsWorkshop = addBronzeWeaponsWorkshop;

function addOakLumberjackHut(x, y) {
    if (x == null || y == null) { const pos = findFreePosition('oak_lumberjack_hut'); if (!pos) return; x = pos.x; y = pos.y; }
    else { const snapped = snapBuildingPositionToGrid(x, y, 'oak_lumberjack_hut'); x = snapped.x; y = snapped.y; }
    if (!ensureRegionIsBuildable(x, y)) return;
    const hut = new OakLumberjackHut(new Vector2(x, y));
    buildings.push(hut);
    updateNavGrid();
}
window.addOakLumberjackHut = addOakLumberjackHut;

/** @deprecated */
function addDrovosekHut(x, y) {
    return addOakLumberjackHut(x, y);
}
window.addDrovosekHut = addDrovosekHut;

function addLumberjackHutOak(x, y) {
    return addOakLumberjackHut(x, y);
}
window.addLumberjackHutOak = addLumberjackHutOak;

function addForesterHut(x, y) {
    if (x == null || y == null) { const pos = findFreePosition('forester_hut'); if (!pos) return; x = pos.x; y = pos.y; }
    else { const snapped = snapBuildingPositionToGrid(x, y, 'forester_hut'); x = snapped.x; y = snapped.y; }
    if (!ensureRegionIsBuildable(x, y)) return;
    const hut = new ForesterHut(new Vector2(x, y), {
        type: 'forester_hut',
        targetForestType: 'forest',
        targetForestResourceType: 'wood',
        title: 'Дом лесника',
    });
    buildings.push(hut);
    updateNavGrid();
}
window.addForesterHut = addForesterHut;

function addForesterHutOak(x, y) {
    if (x == null || y == null) { const pos = findFreePosition('forester_hut_oak'); if (!pos) return; x = pos.x; y = pos.y; }
    else { const snapped = snapBuildingPositionToGrid(x, y, 'forester_hut_oak'); x = snapped.x; y = snapped.y; }
    if (!ensureRegionIsBuildable(x, y)) return;
    const hut = new ForesterHut(new Vector2(x, y), {
        type: 'forester_hut_oak',
        targetForestType: 'oak_forest',
        targetForestResourceType: 'wood_oak',
        title: 'Дом лесника (дуб)',
    });
    buildings.push(hut);
    updateNavGrid();
}
window.addForesterHutOak = addForesterHutOak;

function addCarpenterShop(x, y) {
    if (x == null || y == null) { const pos = findFreePosition('carpenter_shop'); if (!pos) return; x = pos.x; y = pos.y; }
    else { const snapped = snapBuildingPositionToGrid(x, y, 'carpenter_shop'); x = snapped.x; y = snapped.y; }
    if (!ensureRegionIsBuildable(x, y)) return;
    const shop = new CarpenterShop(new Vector2(x, y));
    carpenterShops.push(shop);
    buildings.push(shop);
    updateNavGrid();
}
window.addCarpenterShop = addCarpenterShop;

function addCarpenterShopV2(x, y) {
    if (x == null || y == null) { const pos = findFreePosition('carpenter_shop_v2'); if (!pos) return; x = pos.x; y = pos.y; }
    else { const snapped = snapBuildingPositionToGrid(x, y, 'carpenter_shop_v2'); x = snapped.x; y = snapped.y; }
    if (!ensureRegionIsBuildable(x, y)) return;
    const shop = new CarpenterShopV2(new Vector2(x, y));
    carpenterShops.push(shop);
    buildings.push(shop);
    updateNavGrid();
}
window.addCarpenterShopV2 = addCarpenterShopV2;

function addPotteryShop(x, y) {
    if (x == null || y == null) { const pos = findFreePosition('pottery_shop'); if (!pos) return; x = pos.x; y = pos.y; }
    else { const snapped = snapBuildingPositionToGrid(x, y, 'pottery_shop'); x = snapped.x; y = snapped.y; }
    if (!ensureRegionIsBuildable(x, y)) return;
    const shop = new PotteryShop(new Vector2(x, y));
    potteryShops.push(shop);
    buildings.push(shop);
    updateNavGrid();
}
window.addPotteryShop = addPotteryShop;

function addUniversalWorkshop(x, y) {
    if (x == null || y == null) {
        const pos = findFreePosition('universal_workshop');
        if (!pos) return;
        x = pos.x;
        y = pos.y;
    } else {
        const snapped = snapBuildingPositionToGrid(x, y, 'universal_workshop');
        x = snapped.x;
        y = snapped.y;
    }
    if (!ensureRegionIsBuildable(x, y)) return;
    const shop = new UniversalWorkshop(new Vector2(x, y));
    buildings.push(shop);
    updateNavGrid();
}
window.addUniversalWorkshop = addUniversalWorkshop;

function addTavern(x, y) {
    if (x == null || y == null) {
        const pos = findFreePosition('tavern');
        if (!pos) return;
        x = pos.x;
        y = pos.y;
    } else {
        const snapped = snapBuildingPositionToGrid(x, y, 'tavern');
        x = snapped.x;
        y = snapped.y;
    }
    if (!ensureRegionIsBuildable(x, y)) return;
    const tavern = new Tavern(new Vector2(x, y));
    buildings.push(tavern);
    updateNavGrid();
}
window.addTavern = addTavern;

function addSpecialistsHall(x, y) {
    if (x == null || y == null) {
        const pos = findFreePosition('specialists_hall');
        if (!pos) return;
        x = pos.x;
        y = pos.y;
    } else {
        const snapped = snapBuildingPositionToGrid(x, y, 'specialists_hall');
        x = snapped.x;
        y = snapped.y;
    }
    if (!ensureRegionIsBuildable(x, y)) return;
    const hall = new SpecialistsHall(new Vector2(x, y));
    buildings.push(hall);
    updateNavGrid();
}
window.addSpecialistsHall = addSpecialistsHall;

function addTownHall(x, y) {
    // Ратуша может быть только одна на текущей карте
    if (Array.isArray(buildings) && buildings.some(b => b && b.type === 'townhall')) {
        console.warn('Ратуша уже существует на карте — второй экземпляр запрещён');
        return;
    }
    if (x == null || y == null) { const pos = findFreePosition('townhall'); if (!pos) return; x = pos.x; y = pos.y; }
    else { const snapped = snapBuildingPositionToGrid(x, y, 'townhall'); x = snapped.x; y = snapped.y; }
    if (!ensureRegionIsBuildable(x, y)) return;
    const hall = new TownHall(new Vector2(x, y));
    buildings.push(hall);
    updateNavGrid();
}
window.addTownHall = addTownHall;

function addBuilderHut(x, y) {
    if (typeof countBuilderHutsOnMap === 'function' && typeof getMaxBuilderHutsLimit === 'function' && countBuilderHutsOnMap() >= getMaxBuilderHutsLimit()) {
        return;
    }
    if (x == null || y == null) { const pos = findFreePosition('builder_hut'); if (!pos) return; x = pos.x; y = pos.y; }
    else { const snapped = snapBuildingPositionToGrid(x, y, 'builder_hut'); x = snapped.x; y = snapped.y; }
    if (!ensureRegionIsBuildable(x, y)) return;
    const hut = new BuilderHut(new Vector2(x, y));
    buildings.push(hut);
    updateNavGrid();
}
window.addBuilderHut = addBuilderHut;

function addWorkerToAllWarehouses() {
    warehouses.forEach(warehouse => warehouse.addWorker());
}
window.addWorkerToAllWarehouses = addWorkerToAllWarehouses;
window.addWarehouse = addWarehouse;
