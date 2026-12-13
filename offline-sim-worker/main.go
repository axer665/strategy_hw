package main

import (
	"context"
	"encoding/json"
	"fmt"
	"io/ioutil"
	"log"
	"os"
	"path/filepath"
	"strconv"
	"strings"
	"sync"
	"time"

	"github.com/dop251/goja"
	"github.com/jackc/pgx/v5/pgxpool"
)

type cfg struct {
	dsn               string
	runEvery          time.Duration
	simulateAfter     time.Duration
	activeWindow      time.Duration
	batchSize         int
	workers           int
	lockStaleAfter    time.Duration
	maxCatchupSeconds int64
	instanceID        string
	jsRoot            string
	debugMetrics      bool
}

type job struct {
	id             string
	stateRaw       []byte
	updatedAt      time.Time
	lastSimulated  *time.Time
	targetCatchupS int64
}

type jsEngine struct {
	program *goja.Program
	mapMask [][]uint8
	mapW    int
	mapH    int
	mu      sync.Mutex
}

type simMetrics struct {
	Buildings        int
	Warehouses       int
	WorkersTotal     int
	WorkersMoving    int
	LumberjacksTotal int
	LumberjacksAway  int
	TasksTotal       int
	WoodTotal        float64
	PlanksTotal      float64
}

func legacyPollerMain() {
	conf := loadCfg()
	ctx := context.Background()
	engine, err := buildJSEngine(conf.jsRoot)
	if err != nil {
		log.Fatalf("js engine init error: %v", err)
	}

	pool, err := pgxpool.New(ctx, conf.dsn)
	if err != nil {
		log.Fatalf("db connect error: %v", err)
	}
	defer pool.Close()

	log.Printf(
		"offline-sim-worker started: runEvery=%s simulateAfter=%s activeWindow=%s workers=%d batchSize=%d",
		conf.runEvery, conf.simulateAfter, conf.activeWindow, conf.workers, conf.batchSize,
	)

	runTick(ctx, pool, conf, engine)

	ticker := time.NewTicker(conf.runEvery)
	defer ticker.Stop()

	for range ticker.C {
		runTick(ctx, pool, conf, engine)
	}
}

func loadCfg() cfg {
	host := env("DB_HOST", "postgres-economic")
	port := env("DB_PORT", "5432")
	db := env("DB_DATABASE", "api_db")
	user := env("DB_USERNAME", "api_user")
	pass := env("DB_PASSWORD", "api_password")
	sslmode := env("DB_SSLMODE", "disable")

	dsn := env("DATABASE_URL", fmt.Sprintf("postgres://%s:%s@%s:%s/%s?sslmode=%s", user, pass, host, port, db, sslmode))
	return cfg{
		dsn:               dsn,
		runEvery:          envDuration("SIM_RUN_EVERY", time.Hour),
		simulateAfter:     envDuration("SIMULATE_AFTER", time.Hour),
		activeWindow:      envDuration("ACTIVE_WINDOW", 2*time.Minute),
		batchSize:         envInt("BATCH_SIZE", 200),
		workers:           envInt("WORKERS", 8),
		lockStaleAfter:    envDuration("LOCK_STALE_AFTER", 15*time.Minute),
		maxCatchupSeconds: int64(envInt("MAX_CATCHUP_SECONDS", 6*3600)),
		instanceID:        env("SIM_INSTANCE_ID", fmt.Sprintf("sim-%d", time.Now().UnixNano())),
		jsRoot:            env("SIM_JS_ROOT", "/sim-www/js"),
		debugMetrics:      envBool("SIM_DEBUG_METRICS", false),
	}
}

func runTick(ctx context.Context, pool *pgxpool.Pool, conf cfg, engine *jsEngine) {
	start := time.Now()
	total := 0
	for {
		jobs, err := claimBatch(ctx, pool, conf)
		if err != nil {
			log.Printf("claim batch error: %v", err)
			return
		}
		if len(jobs) == 0 {
			break
		}
		total += len(jobs)
		processBatch(ctx, pool, conf, jobs, engine)
	}
	log.Printf("tick done: processed=%d elapsed=%s", total, time.Since(start))
}

func claimBatch(ctx context.Context, pool *pgxpool.Pool, conf cfg) ([]job, error) {
	tx, err := pool.Begin(ctx)
	if err != nil {
		return nil, err
	}
	defer tx.Rollback(ctx)

	q := `
WITH candidates AS (
    SELECT id
    FROM offline_states
    WHERE
        updated_at <= NOW() - $1::interval
        AND (last_simulated_at IS NULL OR last_simulated_at <= NOW() - $2::interval)
        AND (processing_started_at IS NULL OR processing_started_at <= NOW() - $3::interval)
    ORDER BY updated_at ASC
    LIMIT $4
    FOR UPDATE SKIP LOCKED
),
claimed AS (
    UPDATE offline_states s
    SET processing_started_at = NOW(),
        processing_owner = $5
    WHERE s.id IN (SELECT id FROM candidates)
    RETURNING s.id, s.state, s.updated_at, s.last_simulated_at
)
SELECT id::text, state::text, updated_at, last_simulated_at
FROM claimed;
`

	rows, err := tx.Query(
		ctx, q,
		durationToPgInterval(conf.activeWindow),
		durationToPgInterval(conf.simulateAfter),
		durationToPgInterval(conf.lockStaleAfter),
		conf.batchSize,
		conf.instanceID,
	)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	items := make([]job, 0, conf.batchSize)
	for rows.Next() {
		var j job
		var stateTxt string
		if err := rows.Scan(&j.id, &stateTxt, &j.updatedAt, &j.lastSimulated); err != nil {
			return nil, err
		}
		j.stateRaw = []byte(stateTxt)
		j.targetCatchupS = computeCatchupSeconds(time.Now(), j.updatedAt, conf.maxCatchupSeconds)
		items = append(items, j)
	}
	if rows.Err() != nil {
		return nil, rows.Err()
	}

	if err := tx.Commit(ctx); err != nil {
		return nil, err
	}
	return items, nil
}

func processBatch(ctx context.Context, pool *pgxpool.Pool, conf cfg, jobs []job, engine *jsEngine) {
	ch := make(chan job)
	wg := sync.WaitGroup{}

	for i := 0; i < conf.workers; i++ {
		wg.Add(1)
		go func() {
			defer wg.Done()
			for j := range ch {
				processOne(ctx, pool, conf, j, engine)
			}
		}()
	}

	for _, j := range jobs {
		ch <- j
	}
	close(ch)
	wg.Wait()
}

func processOne(ctx context.Context, pool *pgxpool.Pool, conf cfg, j job, engine *jsEngine) {
	var before simMetrics
	if conf.debugMetrics {
		before = extractMetrics(j.stateRaw)
	}

	newStateRaw, err := engine.runSimulation(j.stateRaw, j.targetCatchupS)
	if err != nil {
		log.Printf("simulate error id=%s: %v", j.id, err)
		clearClaim(ctx, pool, conf, j.id)
		return
	}

	if conf.debugMetrics {
		after := extractMetrics(newStateRaw)
		log.Printf(
			"sim-metrics id=%s catchup_s=%d buildings=%d->%d workers=%d->%d workers_moving=%d->%d lumberjacks_away=%d->%d tasks=%d->%d wood=%.0f->%.0f planks=%.0f->%.0f",
			j.id,
			j.targetCatchupS,
			before.Buildings, after.Buildings,
			before.WorkersTotal, after.WorkersTotal,
			before.WorkersMoving, after.WorkersMoving,
			before.LumberjacksAway, after.LumberjacksAway,
			before.TasksTotal, after.TasksTotal,
			before.WoodTotal, after.WoodTotal,
			before.PlanksTotal, after.PlanksTotal,
		)
	}

	q := `
UPDATE offline_states
SET
    state = $1::jsonb,
    updated_at = NOW(),
    last_simulated_at = NOW(),
    processing_started_at = NULL,
    processing_owner = NULL
WHERE id = $2::uuid AND processing_owner = $3;
`
	ct, err := pool.Exec(ctx, q, string(newStateRaw), j.id, conf.instanceID)
	if err != nil {
		log.Printf("update error id=%s: %v", j.id, err)
		return
	}
	if ct.RowsAffected() != 1 {
		log.Printf("update skipped id=%s (owner mismatch)", j.id)
	}
}

func clearClaim(ctx context.Context, pool *pgxpool.Pool, conf cfg, id string) {
	_, _ = pool.Exec(
		ctx,
		`UPDATE offline_states SET processing_started_at = NULL, processing_owner = NULL WHERE id = $1::uuid AND processing_owner = $2`,
		id,
		conf.instanceID,
	)
}

func buildJSEngine(jsRoot string) (*jsEngine, error) {
	mapMask, mapW, mapH, err := loadMapMask(jsRoot)
	if err != nil {
		return nil, err
	}

	files := []string{
		"core/config.js",
		"tasks/Task.js",
		"core/Building.js",
		"settlement/TownHall.js",
		"world/Forest.js",
		"map/NavGrid.js",
		"core/WorkerNeeds.js",
		"workers/Lumberjack.js",
		"settlement/LumberjackHut.js",
		"settlement/OakLumberjackHut.js",
		"world/WheatField.js",
		"workers/Farmer.js",
		"settlement/Farm.js",
		"world/FishSchool.js",
		"world/Well.js",
		"workers/Fisher.js",
		"settlement/FisherHut.js",
		"world/WildAnimals.js",
		"workers/Hunter.js",
		"settlement/HunterHut.js",
		"world/SandDeposit.js",
		"world/SandQuarry.js",
		"workers/SandDigger.js",
		"settlement/SandDiggerHut.js",
		"world/ClayDeposit.js",
		"world/ClayQuarry.js",
		"workers/ClayMiner.js",
		"settlement/ClayMinerHut.js",
		"world/StoneDeposit.js",
		"world/StoneQuarry.js",
		"workers/Stonemason.js",
		"settlement/StonemasonHut.js",
		"world/CopperDeposit.js",
		"settlement/CopperMine.js",
		"workers/ResidentWorker.js",
		"settlement/ResidentialHouse.js",
		"workers/Worker.js",
		"tasks/Warehouse.js",
		"workers/Carpenter.js",
		"settlement/Sawmill.js",
		"workers/Miller.js",
		"settlement/Mill.js",
		"workers/Baker.js",
		"settlement/Bakery.js",
		"workers/CharcoalBurner.js",
		"settlement/CharcoalBurnerHut.js",
		"workers/CopperSmelter.js",
		"settlement/CopperSmeltery.js",
		"workers/TinSmelter.js",
		"settlement/TinSmeltery.js",
		"workers/BronzeSmelter.js",
		"settlement/BronzeSmeltery.js",
		"workers/BronzeSmith.js",
		"settlement/BronzeForge.js",
		"workers/BronzeWeaponsmith.js",
		"settlement/BronzeWeaponsWorkshop.js",
		"workers/Boilermaker.js",
		"settlement/BoilermakerHut.js",
		"workers/PigFarmer.js",
		"settlement/PigFarm.js",
		"workers/Butcher.js",
		"settlement/ButcherShop.js",
		"workers/SausageMaker.js",
		"settlement/SausageFactory.js",
		"workers/Tanner.js",
		"settlement/Tannery.js",
		"workers/FlaxGatherer.js",
		"settlement/FlaxWorkshop.js",
		"workers/Spinner.js",
		"settlement/SpinningWorkshop.js",
		"workers/PaperMaster.js",
		"settlement/PaperFactory.js",
		"workers/BookBinder.js",
		"settlement/BookWorkshop.js",
		"workers/Armorer.js",
		"settlement/ArmorWorkshop.js",
		"workers/CarpenterWorker.js",
		"workers/CarpenterWorkerV2.js",
		"settlement/CarpenterShop.js",
		"settlement/CarpenterShopV2.js",
		"workers/PotteryWorker.js",
		"settlement/PotteryShop.js",
		"workers/UniversalWorker.js",
		"settlement/UniversalWorkshop.js",
		"workers/TavernCook.js",
		"settlement/Tavern.js",
		"workers/SpecialistsHallOwner.js",
		"settlement/SpecialistsHall.js",
		"workers/Builder.js",
		"workers/BuilderHauler.js",
		"settlement/BuilderHut.js",
		"settlement/ConstructionSite.js",
		"tasks/GlobalTaskQueue.js",
	}

	var b strings.Builder
	b.WriteString(simPreludeJS)
	for _, name := range files {
		raw, err := ioutil.ReadFile(filepath.Join(jsRoot, name))
		if err != nil {
			return nil, fmt.Errorf("read js %s: %w", name, err)
		}
		b.Write(raw)
		b.WriteString("\n")
	}
	b.WriteString(simDriverJS)

	prog, err := goja.Compile("sim-engine.js", b.String(), true)
	if err != nil {
		return nil, fmt.Errorf("compile js engine: %w", err)
	}

	return &jsEngine{program: prog, mapMask: mapMask, mapW: mapW, mapH: mapH}, nil
}

func (e *jsEngine) runSimulation(stateRaw []byte, catchupSeconds int64) ([]byte, error) {
	e.mu.Lock()
	defer e.mu.Unlock()

	vm := goja.New()
	_ = vm.Set("mapWidth", e.mapW)
	_ = vm.Set("mapHeight", e.mapH)
	_ = vm.Set("isMapTileValid", func(call goja.FunctionCall) goja.Value {
		col := int(call.Argument(0).ToInteger())
		row := int(call.Argument(1).ToInteger())
		if row < 0 || row >= e.mapH || col < 0 || col >= e.mapW {
			return vm.ToValue(false)
		}
		return vm.ToValue(e.mapMask[row][col] == 1)
	})
	if _, err := vm.RunProgram(e.program); err != nil {
		return nil, err
	}

	fn, ok := goja.AssertFunction(vm.Get("simulateSnapshot"))
	if !ok {
		return nil, fmt.Errorf("simulateSnapshot is not a function")
	}

	result, err := fn(goja.Undefined(), vm.ToValue(string(stateRaw)), vm.ToValue(catchupSeconds))
	if err != nil {
		return nil, err
	}
	return []byte(result.String()), nil
}

func loadMapMask(jsRoot string) ([][]uint8, int, int, error) {
	baseRoot := filepath.Clean(filepath.Join(jsRoot, ".."))
	mapPath := filepath.Join(baseRoot, "data", "map.json")
	raw, err := ioutil.ReadFile(mapPath)
	if err != nil {
		return nil, 0, 0, fmt.Errorf("read map.json: %w", err)
	}

	var meta struct {
		Width     int       `json:"width"`
		Height    int       `json:"height"`
		ChunkSize int       `json:"chunkSize"`
		Tiles     [][]uint8 `json:"tiles"`
	}
	if err := json.Unmarshal(raw, &meta); err != nil {
		return nil, 0, 0, fmt.Errorf("parse map.json: %w", err)
	}
	if meta.Width <= 0 || meta.Height <= 0 {
		return nil, 0, 0, fmt.Errorf("invalid map size")
	}

	mask := make([][]uint8, meta.Height)
	for r := 0; r < meta.Height; r++ {
		mask[r] = make([]uint8, meta.Width)
	}

	if meta.ChunkSize > 0 {
		chunksX := (meta.Width + meta.ChunkSize - 1) / meta.ChunkSize
		chunksY := (meta.Height + meta.ChunkSize - 1) / meta.ChunkSize
		chunksDir := filepath.Join(baseRoot, "data", "chunks")
		for cy := 0; cy < chunksY; cy++ {
			for cx := 0; cx < chunksX; cx++ {
				chunkPath := filepath.Join(chunksDir, fmt.Sprintf("%d_%d.json", cx, cy))
				cRaw, err := ioutil.ReadFile(chunkPath)
				if err != nil {
					return nil, 0, 0, fmt.Errorf("read chunk %s: %w", chunkPath, err)
				}
				var chunk struct {
					CX    int       `json:"cx"`
					CY    int       `json:"cy"`
					Tiles [][]uint8 `json:"tiles"`
				}
				if err := json.Unmarshal(cRaw, &chunk); err != nil {
					return nil, 0, 0, fmt.Errorf("parse chunk %s: %w", chunkPath, err)
				}
				startRow := chunk.CY * meta.ChunkSize
				startCol := chunk.CX * meta.ChunkSize
				for dr := 0; dr < len(chunk.Tiles); dr++ {
					row := startRow + dr
					if row < 0 || row >= meta.Height {
						continue
					}
					for dc := 0; dc < len(chunk.Tiles[dr]); dc++ {
						col := startCol + dc
						if col < 0 || col >= meta.Width {
							continue
						}
						mask[row][col] = chunk.Tiles[dr][dc]
					}
				}
			}
		}
	} else if len(meta.Tiles) > 0 {
		for r := 0; r < meta.Height && r < len(meta.Tiles); r++ {
			for c := 0; c < meta.Width && c < len(meta.Tiles[r]); c++ {
				mask[r][c] = meta.Tiles[r][c]
			}
		}
	} else {
		return nil, 0, 0, fmt.Errorf("map has no tiles or chunkSize")
	}

	return mask, meta.Width, meta.Height, nil
}

const simPreludeJS = `
var console = { log: function(){}, warn: function(){}, error: function(){} };
var window = {};
class Vector2 {
  constructor(x, y) { this.x = Number(x || 0); this.y = Number(y || 0); }
  distanceTo(other) { const dx = this.x - other.x; const dy = this.y - other.y; return Math.sqrt(dx * dx + dy * dy); }
  moveTowards(target, speed, deltaTime) {
    const dx = target.x - this.x; const dy = target.y - this.y;
    const dist = Math.sqrt(dx*dx + dy*dy);
    if (dist <= 0.0001) return true;
    const moveDistance = speed * (deltaTime / 1000);
    if (moveDistance >= dist) { this.x = target.x; this.y = target.y; return true; }
    this.x += (dx / dist) * moveDistance; this.y += (dy / dist) * moveDistance; return false;
  }
}
var cameraScale = 1;
var isometricView = true;
var showNavGrid = false;
var buildings = [];
var warehouses = [];
var forests = [];
var wheatFields = [];
var flaxFields = [];
var wells = [];
var fishSchools = [];
var wildAnimalHerds = [];
var sandDeposits = [];
var clayDeposits = [];
var stoneDeposits = [];
var copperDeposits = [];
var sawmills = [];
var carpenterShops = [];
var potteryShops = [];
var globalQueue = null;
var gameTime = 0;
function worldDeltaToFacingKey(dx, dy) { return 's'; }
function worldDeltaToWorkerDirKey(dx, dy) { return 's'; }
function getBuildingPixelSize(type) { return { w: 1, h: 1 }; }
`

const simDriverJS = `
function __plainToVec(p){ if(!p||typeof p.x!=='number'||typeof p.y!=='number'){ return new Vector2(0,0);} return new Vector2(p.x,p.y); }
function __clone(obj){ return obj ? JSON.parse(JSON.stringify(obj)) : null; }
function __makeBuilding(plain){
  if (plain.underConstruction && plain.construction) {
    var planned = (typeof plain.plannedBuildCode === 'string' && plain.plannedBuildCode) ? plain.plannedBuildCode : plain.type;
    return new ConstructionSite(__plainToVec(plain.position), plain.type || planned, planned);
  }
  if (plain.type === 'forest') { const b = new Building(__plainToVec(plain.position), 'forest'); b.trees = [{}]; return b; }
  if (plain.type === 'fish_school') { return new FishSchool(__plainToVec(plain.position)); }
  if (plain.type === 'well') { return new Well(__plainToVec(plain.position)); }
  if (plain.type === 'wild_animals') { return new WildAnimals(__plainToVec(plain.position)); }
  if (plain.type === 'lumberjack_hut') { return new LumberjackHut(__plainToVec(plain.position)); }
  if (plain.type === 'oak_lumberjack_hut' || plain.type === 'drovosek_hut' || plain.type === 'lumberjack_hut_oak') { return new OakLumberjackHut(__plainToVec(plain.position)); }
  if (plain.type === 'wheat_field') { return new WheatField(__plainToVec(plain.position)); }
  if (plain.type === 'flax_field') { return new WheatField(__plainToVec(plain.position), { type: 'flax_field', resourceType: 'flax' }); }
  if (plain.type === 'farm') { return new Farm(__plainToVec(plain.position)); }
  if (plain.type === 'fisher_hut') { return new FisherHut(__plainToVec(plain.position)); }
  if (plain.type === 'hunter_hut') { return new HunterHut(__plainToVec(plain.position)); }
  if (plain.type === 'warehouse') {
    if (plain.warehouseType && typeof plain.warehouseType === 'object') {
      return new Warehouse(__plainToVec(plain.position), plain.warehouseType);
    }
    const wt = { name: plain.name || 'Warehouse', color: plain.color || '#4CAF50', capacities: plain.capacities || {wood:0,planks:0,tables:0,chairs:0,stools:0}};
    return new Warehouse(__plainToVec(plain.position), wt);
  }
  if (plain.type === 'sawmill') { return new Sawmill(__plainToVec(plain.position)); }
  if (plain.type === 'mill') { return new Mill(__plainToVec(plain.position)); }
  if (plain.type === 'bakery') { return new Bakery(__plainToVec(plain.position)); }
  if (plain.type === 'charcoal_burner_hut') { return new CharcoalBurnerHut(__plainToVec(plain.position)); }
  if (plain.type === 'copper_smeltery') { return new CopperSmeltery(__plainToVec(plain.position)); }
  if (plain.type === 'tin_smeltery') { return new TinSmeltery(__plainToVec(plain.position)); }
  if (plain.type === 'bronze_smeltery') { return new BronzeSmeltery(__plainToVec(plain.position)); }
  if (plain.type === 'bronze_forge') { return new BronzeForge(__plainToVec(plain.position)); }
  if (plain.type === 'bronze_weapons_workshop') { return new BronzeWeaponsWorkshop(__plainToVec(plain.position)); }
  if (plain.type === 'boilermaker_hut') { return new BoilermakerHut(__plainToVec(plain.position)); }
  if (plain.type === 'pig_farm') { return new PigFarm(__plainToVec(plain.position)); }
  if (plain.type === 'butcher_shop') { return new ButcherShop(__plainToVec(plain.position)); }
  if (plain.type === 'sausage_factory') { return new SausageFactory(__plainToVec(plain.position)); }
  if (plain.type === 'tannery') { return new Tannery(__plainToVec(plain.position)); }
  if (plain.type === 'flax_workshop') { return new FlaxWorkshop(__plainToVec(plain.position)); }
  if (plain.type === 'spinning_workshop') { return new SpinningWorkshop(__plainToVec(plain.position)); }
  if (plain.type === 'paper_factory') { return new PaperFactory(__plainToVec(plain.position)); }
  if (plain.type === 'book_workshop') { return new BookWorkshop(__plainToVec(plain.position)); }
  if (plain.type === 'armor_workshop') { return new ArmorWorkshop(__plainToVec(plain.position)); }
  if (plain.type === 'carpenter_shop') { return new CarpenterShop(__plainToVec(plain.position)); }
  if (plain.type === 'carpenter_shop_v2') { return new CarpenterShopV2(__plainToVec(plain.position)); }
  if (plain.type === 'pottery_shop') { return new PotteryShop(__plainToVec(plain.position)); }
  if (plain.type === 'universal_workshop') { return new UniversalWorkshop(__plainToVec(plain.position)); }
  if (plain.type === 'tavern') { return new Tavern(__plainToVec(plain.position)); }
  if (plain.type === 'specialists_hall') { return new SpecialistsHall(__plainToVec(plain.position)); }
  if (plain.type === 'townhall') { return new TownHall(__plainToVec(plain.position)); }
  if (plain.type === 'builder_hut') { return new BuilderHut(__plainToVec(plain.position)); }
  if (plain.type === 'sand_deposit') { return new SandDeposit(__plainToVec(plain.position)); }
  if (plain.type === 'sand_quarry') { return new SandQuarry(__plainToVec(plain.position)); }
  if (plain.type === 'sand_digger_hut') { return new SandDiggerHut(__plainToVec(plain.position)); }
  if (plain.type === 'clay_deposit') { return new ClayDeposit(__plainToVec(plain.position)); }
  if (plain.type === 'clay_quarry') { return new ClayQuarry(__plainToVec(plain.position)); }
  if (plain.type === 'clay_miner_hut') { return new ClayMinerHut(__plainToVec(plain.position)); }
  if (plain.type === 'stone_deposit') { return new StoneDeposit(__plainToVec(plain.position)); }
  if (plain.type === 'stone_quarry') { return new StoneQuarry(__plainToVec(plain.position)); }
  if (plain.type === 'stone_mason_hut') { return new StonemasonHut(__plainToVec(plain.position)); }
  if (plain.type === 'copper_deposit') { return new CopperDeposit(__plainToVec(plain.position)); }
  if (plain.type === 'copper_mine') {
    var _ccap = CONFIG.COPPER_DEPOSIT && CONFIG.COPPER_DEPOSIT.CAPACITY ? CONFIG.COPPER_DEPOSIT.CAPACITY : 80;
    var _crem = (typeof plain.copperDepositRemaining === 'number' && isFinite(plain.copperDepositRemaining)) ? plain.copperDepositRemaining : _ccap;
    var _cmax = (typeof plain.copperDepositMax === 'number' && isFinite(plain.copperDepositMax)) ? plain.copperDepositMax : _ccap;
    return new CopperMine(__plainToVec(plain.position), { copperDepositRemaining: _crem, copperDepositMax: _cmax });
  }
  if (plain.type === 'residential_house') { return new ResidentialHouse(__plainToVec(plain.position)); }
  if (plain.type) { return new Building(__plainToVec(plain.position), plain.type); }
  return null;
}
function __finalizeConstructionBuilding(site){
  if (!site || !site.underConstruction || !site.construction || site.construction.status !== 'done') return null;
  var code = site.plannedBuildCode || site.type;
  var built = null;
  if (code === 'warehouse_small') {
    built = new Warehouse(__plainToVec(site.position), CONFIG.WAREHOUSE_TYPES.SMALL);
    warehouses.push(built);
  } else if (code === 'warehouse_large') {
    built = new Warehouse(__plainToVec(site.position), CONFIG.WAREHOUSE_TYPES.LARGE);
    warehouses.push(built);
  } else if (code === 'warehouse_furniture') {
    built = new Warehouse(__plainToVec(site.position), CONFIG.WAREHOUSE_TYPES.FURNITURE);
    warehouses.push(built);
  } else if (code === 'lumberjack_hut') {
    built = new LumberjackHut(__plainToVec(site.position));
  } else if (code === 'oak_lumberjack_hut' || code === 'drovosek_hut' || code === 'lumberjack_hut_oak') {
    built = new OakLumberjackHut(__plainToVec(site.position));
  } else if (code === 'fisher_hut') {
    built = new FisherHut(__plainToVec(site.position));
  } else if (code === 'hunter_hut') {
    built = new HunterHut(__plainToVec(site.position));
  } else if (code === 'warehouse_grocery') {
    built = new Warehouse(__plainToVec(site.position), CONFIG.WAREHOUSE_TYPES.GROCERY);
    warehouses.push(built);
  } else if (code === 'sawmill') {
    built = new Sawmill(__plainToVec(site.position));
    sawmills.push(built);
  } else if (code === 'mill') {
    built = new Mill(__plainToVec(site.position));
  } else if (code === 'bakery') {
    built = new Bakery(__plainToVec(site.position));
  } else if (code === 'charcoal_burner_hut') {
    built = new CharcoalBurnerHut(__plainToVec(site.position));
  } else if (code === 'copper_smeltery') {
    built = new CopperSmeltery(__plainToVec(site.position));
  } else if (code === 'tin_smeltery') {
    built = new TinSmeltery(__plainToVec(site.position));
  } else if (code === 'bronze_smeltery') {
    built = new BronzeSmeltery(__plainToVec(site.position));
  } else if (code === 'bronze_forge') {
    built = new BronzeForge(__plainToVec(site.position));
  } else if (code === 'bronze_weapons_workshop') {
    built = new BronzeWeaponsWorkshop(__plainToVec(site.position));
  } else if (code === 'boilermaker_hut') {
    built = new BoilermakerHut(__plainToVec(site.position));
  } else if (code === 'pig_farm') {
    built = new PigFarm(__plainToVec(site.position));
  } else if (code === 'butcher_shop') {
    built = new ButcherShop(__plainToVec(site.position));
  } else if (code === 'sausage_factory') {
    built = new SausageFactory(__plainToVec(site.position));
  } else if (code === 'tannery') {
    built = new Tannery(__plainToVec(site.position));
  } else if (code === 'flax_workshop') {
    built = new FlaxWorkshop(__plainToVec(site.position));
  } else if (code === 'spinning_workshop') {
    built = new SpinningWorkshop(__plainToVec(site.position));
  } else if (code === 'paper_factory') {
    built = new PaperFactory(__plainToVec(site.position));
  } else if (code === 'book_workshop') {
    built = new BookWorkshop(__plainToVec(site.position));
  } else if (code === 'armor_workshop') {
    built = new ArmorWorkshop(__plainToVec(site.position));
  } else if (code === 'carpenter_shop') {
    built = new CarpenterShop(__plainToVec(site.position));
    carpenterShops.push(built);
  } else if (code === 'carpenter_shop_v2') {
    built = new CarpenterShopV2(__plainToVec(site.position));
    carpenterShops.push(built);
  } else if (code === 'pottery_shop') {
    built = new PotteryShop(__plainToVec(site.position));
    potteryShops.push(built);
  } else if (code === 'universal_workshop') {
    built = new UniversalWorkshop(__plainToVec(site.position));
  } else if (code === 'tavern') {
    built = new Tavern(__plainToVec(site.position));
  } else if (code === 'specialists_hall') {
    built = new SpecialistsHall(__plainToVec(site.position));
  } else if (code === 'builder_hut') {
    built = new BuilderHut(__plainToVec(site.position));
  } else if (code === 'townhall') {
    built = new TownHall(__plainToVec(site.position));
  } else if (code === 'sand_quarry') {
    var res = site.sandQuarryReserve || {};
    var cur = (typeof res.currentResource === 'number' && isFinite(res.currentResource)) ? res.currentResource : CONFIG.SAND_QUARRY.CAPACITY;
    var maxRes = (typeof res.maxResource === 'number' && isFinite(res.maxResource)) ? res.maxResource : CONFIG.SAND_QUARRY.CAPACITY;
    built = new SandQuarry(__plainToVec(site.position), { currentResource: cur, maxResource: maxRes });
  } else if (code === 'sand_digger_hut') {
    built = new SandDiggerHut(__plainToVec(site.position));
  } else if (code === 'clay_quarry') {
    var cres = site.clayQuarryReserve || {};
    var ccur = (typeof cres.currentResource === 'number' && isFinite(cres.currentResource)) ? cres.currentResource : CONFIG.CLAY_QUARRY.CAPACITY;
    var cmax = (typeof cres.maxResource === 'number' && isFinite(cres.maxResource)) ? cres.maxResource : CONFIG.CLAY_QUARRY.CAPACITY;
    built = new ClayQuarry(__plainToVec(site.position), { currentResource: ccur, maxResource: cmax });
  } else if (code === 'clay_miner_hut') {
    built = new ClayMinerHut(__plainToVec(site.position));
  } else if (code === 'stone_quarry') {
    var sres = site.stoneQuarryReserve || {};
    var scur = (typeof sres.currentResource === 'number' && isFinite(sres.currentResource)) ? sres.currentResource : CONFIG.STONE_QUARRY.CAPACITY;
    var smax = (typeof sres.maxResource === 'number' && isFinite(sres.maxResource)) ? sres.maxResource : CONFIG.STONE_QUARRY.CAPACITY;
    built = new StoneQuarry(__plainToVec(site.position), { currentResource: scur, maxResource: smax });
  } else if (code === 'stone_mason_hut') {
    built = new StonemasonHut(__plainToVec(site.position));
  } else if (code === 'copper_mine') {
    var cmres = site.copperMineReserve || {};
    var cmcap = CONFIG.COPPER_DEPOSIT && CONFIG.COPPER_DEPOSIT.CAPACITY ? CONFIG.COPPER_DEPOSIT.CAPACITY : 80;
    var cmcur = (typeof cmres.currentResource === 'number' && isFinite(cmres.currentResource)) ? cmres.currentResource : cmcap;
    var cmmax = (typeof cmres.maxResource === 'number' && isFinite(cmres.maxResource)) ? cmres.maxResource : cmcap;
    built = new CopperMine(__plainToVec(site.position), { copperDepositRemaining: cmcur, copperDepositMax: cmmax });
  } else if (code === 'residential_house') {
    built = new ResidentialHouse(__plainToVec(site.position));
  } else if (code === 'wheat_field') {
    built = new WheatField(__plainToVec(site.position));
    wheatFields.push(built);
  } else if (code === 'flax_field') {
    built = new WheatField(__plainToVec(site.position), { type: 'flax_field', resourceType: 'flax' });
    flaxFields.push(built);
  } else if (code === 'farm') {
    built = new Farm(__plainToVec(site.position));
  } else if (code === 'well') {
    built = new Well(__plainToVec(site.position));
    wells.push(built);
  } else {
    built = new Building(__plainToVec(site.position), code);
  }
  built.id = site.id || built.id;
  built.storage = site.storage || {};
  built.underConstruction = false;
  delete built.construction;
  delete built.plannedBuildCode;
  delete site.sandQuarryReserve;
  delete site.clayQuarryReserve;
  delete site.stoneQuarryReserve;
  for (var i = 0; i < buildings.length; i++) {
    if (buildings[i] && buildings[i].id === site.id) {
      buildings[i] = built;
      if (typeof updateNavGrid === 'function') updateNavGrid();
      return built;
    }
  }
  buildings.push(built);
  if (typeof updateNavGrid === 'function') updateNavGrid();
  return built;
}
window.finalizeConstructionBuilding = __finalizeConstructionBuilding;
function __restore(snapshot){
  buildings = []; warehouses = []; forests = []; wheatFields = []; flaxFields = []; wells = []; fishSchools = []; wildAnimalHerds = []; sandDeposits = []; clayDeposits = []; stoneDeposits = []; copperDeposits = []; sawmills = []; carpenterShops = []; potteryShops = [];
  gameTime = Number(snapshot.gameTime || 0);
  if (typeof updateNavGridSize === 'function') updateNavGridSize(mapWidth, mapHeight);
  globalQueue = new GlobalTaskQueue();
  var map = {};
  (snapshot.buildings || []).forEach(function(plain){
    var b = __makeBuilding(plain); if(!b) return;
    b.id = plain.id || b.id;
    b.storage = plain.storage || {};
    b.position = __plainToVec(plain.position || {x:0,y:0});
    if (plain.construction && typeof plain.construction === 'object') {
      b.construction = __clone(plain.construction);
      b.underConstruction = !!plain.underConstruction;
      if (typeof plain.plannedBuildCode === 'string' && plain.plannedBuildCode) b.plannedBuildCode = plain.plannedBuildCode;
    }
    if (plain.sandQuarryReserve && typeof plain.sandQuarryReserve === 'object') b.sandQuarryReserve = __clone(plain.sandQuarryReserve);
    if (plain.clayQuarryReserve && typeof plain.clayQuarryReserve === 'object') b.clayQuarryReserve = __clone(plain.clayQuarryReserve);
    if (plain.stoneQuarryReserve && typeof plain.stoneQuarryReserve === 'object') b.stoneQuarryReserve = __clone(plain.stoneQuarryReserve);
    if (plain.copperMineReserve && typeof plain.copperMineReserve === 'object') b.copperMineReserve = __clone(plain.copperMineReserve);
    buildings.push(b); map[b.id] = b;
    if (b.type === 'forest') forests.push(b);
    if (b.type === 'wheat_field') wheatFields.push(b);
    if (b.type === 'flax_field') flaxFields.push(b);
    if (b.type === 'well') wells.push(b);
    if (b.type === 'fish_school') fishSchools.push(b);
    if (b.type === 'wild_animals') wildAnimalHerds.push(b);
    if (b.type === 'sand_deposit') sandDeposits.push(b);
    if (b.type === 'clay_deposit') clayDeposits.push(b);
    if (b.type === 'stone_deposit') stoneDeposits.push(b);
    if (b.type === 'copper_deposit') copperDeposits.push(b);
    if (b.type === 'warehouse') {
      b.capacities = plain.capacities || b.capacities;
      b.name = plain.name || b.name;
      b.color = plain.color || b.color;
      b.lastQueueSort = Number(plain.lastQueueSort || 0);
      b.workers = [];
      (plain.workers || []).forEach(function(wp){
        var w = new Worker(b);
        w.id = wp.id || w.id; w.state = wp.state || 'idle'; w.stateTimer = Number(wp.stateTimer || 0);
        w.position = __plainToVec(wp.position || plain.position); w.homePosition = __plainToVec(wp.homePosition || plain.position);
        w.isCarrying = !!wp.isCarrying; w.carryingType = wp.carryingType || null; w.facing = wp.facing || 's';
        w.pathWaypoints = (wp.pathWaypoints || []).map(__plainToVec); w.currentTask = null; w._restoreTaskId = wp.currentTaskId || null;
        b.workers.push(w);
      });
      if (b.workers.length === 0) b.workers.push(new Worker(b));
      b.taskQueue = []; b._restoreTaskQueueIds = plain.taskQueueIds || [];
      warehouses.push(b);
    }
    if (b.type === 'lumberjack_hut') {
      b.storageCapacity = Number(plain.storageCapacity || b.storageCapacity);
      b.lastTaskTime = Number(plain.lastTaskTime || 0);
      if (plain.lumberjack) {
        b.lumberjack.state = plain.lumberjack.state || b.lumberjack.state;
        b.lumberjack.stateTimer = Number(plain.lumberjack.stateTimer || 0);
        b.lumberjack.workTimer = Number(plain.lumberjack.workTimer || 0);
        b.lumberjack.isCarrying = !!plain.lumberjack.isCarrying;
        b.lumberjack.facing = plain.lumberjack.facing || b.lumberjack.facing;
        b.lumberjack.position = __plainToVec(plain.lumberjack.position || plain.position);
        b.lumberjack.pathWaypoints = (plain.lumberjack.pathWaypoints || []).map(__plainToVec);
        b.lumberjack._restoreForestId = plain.lumberjack.currentForestId || null;
      }
    }
    if (b.type === 'farm') {
      b.storageCapacity = Number(plain.storageCapacity || b.storageCapacity);
      b.lastTaskTime = Number(plain.lastTaskTime || 0);
      b.harvestResourceType = plain.harvestResourceType || b.harvestResourceType || 'wheat';
      if (plain.farmer && b.farmer) {
        b.farmer.state = plain.farmer.state || b.farmer.state;
        b.farmer.stateTimer = Number(plain.farmer.stateTimer || 0);
        b.farmer.workTimer = Number(plain.farmer.workTimer || 0);
        b.farmer.isCarrying = !!plain.farmer.isCarrying;
        b.farmer.carryAmount = Number(plain.farmer.carryAmount || 0);
        b.farmer.harvestPower = Number(plain.farmer.harvestPower || 1);
        b.farmer.facing = plain.farmer.facing || b.farmer.facing;
        b.farmer.position = __plainToVec(plain.farmer.position || plain.position);
        b.farmer.pathWaypoints = (plain.farmer.pathWaypoints || []).map(__plainToVec);
        b.farmer._restoreWheatFieldId = plain.farmer.currentWheatFieldId || null;
      }
    }
    if (b.type === 'fisher_hut') {
      b.storageCapacity = Number(plain.storageCapacity || b.storageCapacity);
      b.lastTaskTime = Number(plain.lastTaskTime || 0);
      if (plain.fisher) {
        b.fisher.state = plain.fisher.state || b.fisher.state;
        b.fisher.stateTimer = Number(plain.fisher.stateTimer || 0);
        b.fisher.workTimer = Number(plain.fisher.workTimer || 0);
        b.fisher.isCarrying = !!plain.fisher.isCarrying;
        b.fisher.carryAmount = Number(plain.fisher.carryAmount || 0);
        b.fisher.harvestPower = Number(plain.fisher.harvestPower || 1);
        b.fisher.facing = plain.fisher.facing || b.fisher.facing;
        b.fisher.position = __plainToVec(plain.fisher.position || plain.position);
        b.fisher.pathWaypoints = (plain.fisher.pathWaypoints || []).map(__plainToVec);
        b.fisher._restoreFishSchoolId = plain.fisher.currentFishSchoolId || null;
      }
    }
    if (b.type === 'hunter_hut') {
      b.lastTaskTimeMeat = Number(plain.lastTaskTimeMeat || 0);
      b.lastTaskTimeHides = Number(plain.lastTaskTimeHides || 0);
      if (plain.hunter && b.hunter) {
        b.hunter.state = plain.hunter.state || b.hunter.state;
        b.hunter.stateTimer = Number(plain.hunter.stateTimer || 0);
        b.hunter.workTimer = Number(plain.hunter.workTimer || 0);
        b.hunter.isCarrying = !!plain.hunter.isCarrying;
        b.hunter.carryAmount = Number(plain.hunter.carryAmount || 0);
        b.hunter.carryingType = plain.hunter.carryingType || null;
        b.hunter.harvestPower = Number(plain.hunter.harvestPower || 1);
        b.hunter.facing = plain.hunter.facing || b.hunter.facing;
        b.hunter.position = __plainToVec(plain.hunter.position || plain.position);
        b.hunter.pathWaypoints = (plain.hunter.pathWaypoints || []).map(__plainToVec);
        b.hunter._idleBecauseStorageFull = !!plain.hunter.idleBecauseStorageFull;
        b.hunter._restoreWildAnimalsId = plain.hunter.currentWildAnimalsId || null;
      }
    }
    if (b.type === 'sand_digger_hut') {
      b.storageCapacity = Number(plain.storageCapacity || b.storageCapacity);
      b.lastTaskTime = Number(plain.lastTaskTime || 0);
      if (plain.sandDigger) {
        b.sandDigger.state = plain.sandDigger.state || b.sandDigger.state;
        b.sandDigger.stateTimer = Number(plain.sandDigger.stateTimer || 0);
        b.sandDigger.workTimer = Number(plain.sandDigger.workTimer || 0);
        b.sandDigger.isCarrying = !!plain.sandDigger.isCarrying;
        b.sandDigger.carryAmount = Number(plain.sandDigger.carryAmount || 0);
        b.sandDigger.harvestPower = Number(plain.sandDigger.harvestPower || 1);
        b.sandDigger.facing = plain.sandDigger.facing || b.sandDigger.facing;
        b.sandDigger.position = __plainToVec(plain.sandDigger.position || plain.position);
        b.sandDigger.pathWaypoints = (plain.sandDigger.pathWaypoints || []).map(__plainToVec);
        b.sandDigger._restoreQuarryId = plain.sandDigger.currentQuarryId || null;
      }
    }
    if (b.type === 'clay_miner_hut' && plain.clayMiner && b.clayMiner) {
      b.storageCapacity = Number(plain.storageCapacity || b.storageCapacity);
      b.lastTaskTime = Number(plain.lastTaskTime || 0);
      b.harvestResourceType = plain.harvestResourceType || b.harvestResourceType || 'clay';
      b.clayMiner.state = plain.clayMiner.state || b.clayMiner.state;
      b.clayMiner.stateTimer = Number(plain.clayMiner.stateTimer || 0);
      b.clayMiner.isCarrying = !!plain.clayMiner.isCarrying;
      b.clayMiner.carryAmount = Number(plain.clayMiner.carryAmount || 0);
      b.clayMiner.harvestPower = Number(plain.clayMiner.harvestPower || 1);
      b.clayMiner.facing = plain.clayMiner.facing || b.clayMiner.facing;
      b.clayMiner.position = __plainToVec(plain.clayMiner.position || plain.position);
      b.clayMiner.pathWaypoints = (plain.clayMiner.pathWaypoints || []).map(__plainToVec);
      b.clayMiner._restoreQuarryId = plain.clayMiner.currentQuarryId || null;
    }
    if (b.type === 'stone_mason_hut' && plain.stoneMason && b.stoneMason) {
      b.storageCapacity = Number(plain.storageCapacity || b.storageCapacity);
      b.lastTaskTime = Number(plain.lastTaskTime || 0);
      b.harvestResourceType = plain.harvestResourceType || b.harvestResourceType || 'stone';
      b.stoneMason.state = plain.stoneMason.state || b.stoneMason.state;
      b.stoneMason.stateTimer = Number(plain.stoneMason.stateTimer || 0);
      b.stoneMason.isCarrying = !!plain.stoneMason.isCarrying;
      b.stoneMason.carryAmount = Number(plain.stoneMason.carryAmount || 0);
      b.stoneMason.harvestPower = Number(plain.stoneMason.harvestPower || 1);
      b.stoneMason.facing = plain.stoneMason.facing || b.stoneMason.facing;
      b.stoneMason.position = __plainToVec(plain.stoneMason.position || plain.position);
      b.stoneMason.pathWaypoints = (plain.stoneMason.pathWaypoints || []).map(__plainToVec);
      b.stoneMason._restoreQuarryId = plain.stoneMason.currentQuarryId || null;
    }
    if (b.type === 'fish_school') {
      if (plain.maxResource != null) b.maxResource = Number(plain.maxResource);
      if (plain.currentResource != null) b.currentResource = Number(plain.currentResource);
    }
    if (b.type === 'wild_animals') {
      if (plain.resourceType) b.resourceType = plain.resourceType;
      if (plain.maxResource != null) b.maxResource = Number(plain.maxResource);
      if (plain.currentResource != null) b.currentResource = Number(plain.currentResource);
    }
    if (b.type === 'sand_deposit') {
      if (plain.maxResource != null) b.maxResource = Number(plain.maxResource);
      if (plain.currentResource != null) b.currentResource = Number(plain.currentResource);
    }
    if (b.type === 'sand_quarry' && !plain.underConstruction) {
      if (plain.maxResource != null) b.maxResource = Number(plain.maxResource);
      if (plain.currentResource != null) b.currentResource = Number(plain.currentResource);
    }
    if (b.type === 'clay_deposit') {
      if (plain.maxResource != null) b.maxResource = Number(plain.maxResource);
      if (plain.currentResource != null) b.currentResource = Number(plain.currentResource);
    }
    if (b.type === 'clay_quarry' && !plain.underConstruction) {
      if (plain.maxResource != null) b.maxResource = Number(plain.maxResource);
      if (plain.currentResource != null) b.currentResource = Number(plain.currentResource);
    }
    if (b.type === 'stone_deposit') {
      if (plain.maxResource != null) b.maxResource = Number(plain.maxResource);
      if (plain.currentResource != null) b.currentResource = Number(plain.currentResource);
    }
    if (b.type === 'stone_quarry' && !plain.underConstruction) {
      if (plain.maxResource != null) b.maxResource = Number(plain.maxResource);
      if (plain.currentResource != null) b.currentResource = Number(plain.currentResource);
    }
    if (b.type === 'copper_mine' && !plain.underConstruction) {
      b.lastTaskTime = Number(plain.lastTaskTime || 0);
      if (Array.isArray(plain.workerSlots)) b.workerSlots = plain.workerSlots.map(function(id){ return id == null ? null : String(id); });
      var _cdcap2 = CONFIG.COPPER_DEPOSIT && CONFIG.COPPER_DEPOSIT.CAPACITY ? CONFIG.COPPER_DEPOSIT.CAPACITY : 80;
      var _mx = (typeof plain.copperDepositMax === 'number' && isFinite(plain.copperDepositMax)) ? plain.copperDepositMax : _cdcap2;
      var _rm = (typeof plain.copperDepositRemaining === 'number' && isFinite(plain.copperDepositRemaining)) ? plain.copperDepositRemaining : _cdcap2;
      _mx = Math.max(0, _mx);
      _rm = Math.max(0, Math.min(_mx, _rm));
      b.copperDepositMax = _mx;
      b.copperDepositRemaining = _rm;
    }
    if (b.type === 'wheat_field' || b.type === 'flax_field') {
      if (plain.resourceType) b.resourceType = plain.resourceType;
      if (plain.maxResource != null) b.maxResource = Number(plain.maxResource);
      if (plain.currentResource != null) b.currentResource = Number(plain.currentResource);
    }
    if (b.type === 'well') {
      if (plain.resourceType) b.resourceType = plain.resourceType;
      if (plain.maxResource != null) b.maxResource = Number(plain.maxResource);
      if (plain.currentResource != null) b.currentResource = Number(plain.currentResource);
      b.lastTaskTime = Number(plain.lastTaskTime || 0);
    }
    if (b.type === 'sawmill') {
      b.lastWoodRequestTime = Number(plain.lastWoodRequestTime || 0);
      b.lastPlankCollectTime = Number(plain.lastPlankCollectTime || 0);
      if (plain.carpenter) {
        b.carpenter.state = plain.carpenter.state || b.carpenter.state;
        b.carpenter.stateTimer = Number(plain.carpenter.stateTimer || 0);
        b.carpenter.workTimer = Number(plain.carpenter.workTimer || 0);
        b.carpenter.needsRest = !!plain.carpenter.needsRest;
        b.carpenter.facing = plain.carpenter.facing || b.carpenter.facing;
      }
      sawmills.push(b);
    }
    if (b.type === 'mill') {
      b.lastWheatRequestTime = Number(plain.lastWheatRequestTime || 0);
      b.lastFlourCollectTime = Number(plain.lastFlourCollectTime || 0);
      if (plain.miller) {
        b.miller.state = plain.miller.state || b.miller.state;
        b.miller.stateTimer = Number(plain.miller.stateTimer || 0);
        b.miller.facing = plain.miller.facing || b.miller.facing;
        if (plain.miller.position) b.miller.position = __plainToVec(plain.miller.position);
        b.miller.pathWaypoints = Array.isArray(plain.miller.pathWaypoints) ? plain.miller.pathWaypoints.map(__plainToVec) : [];
      }
    }
    if (b.type === 'bakery') {
      b.lastFlourRequestTime = Number(plain.lastFlourRequestTime || 0);
      b.lastWaterRequestTime = Number(plain.lastWaterRequestTime || 0);
      b.lastBreadCollectTime = Number(plain.lastBreadCollectTime || 0);
      if (plain.baker) {
        b.baker.state = plain.baker.state || b.baker.state;
        b.baker.stateTimer = Number(plain.baker.stateTimer || 0);
        b.baker.facing = plain.baker.facing || b.baker.facing;
        if (plain.baker.position) b.baker.position = __plainToVec(plain.baker.position);
        b.baker.pathWaypoints = Array.isArray(plain.baker.pathWaypoints) ? plain.baker.pathWaypoints.map(__plainToVec) : [];
      }
    }
    if (b.type === 'charcoal_burner_hut') {
      b.lastWoodRequestTime = Number(plain.lastWoodRequestTime || 0);
      b.lastCoalCollectTime = Number(plain.lastCoalCollectTime || 0);
      if (plain.charcoalBurner) {
        b.charcoalBurner.state = plain.charcoalBurner.state || b.charcoalBurner.state;
        b.charcoalBurner.stateTimer = Number(plain.charcoalBurner.stateTimer || 0);
        b.charcoalBurner.facing = plain.charcoalBurner.facing || b.charcoalBurner.facing;
        if (plain.charcoalBurner.position) b.charcoalBurner.position = __plainToVec(plain.charcoalBurner.position);
        b.charcoalBurner.pathWaypoints = Array.isArray(plain.charcoalBurner.pathWaypoints) ? plain.charcoalBurner.pathWaypoints.map(__plainToVec) : [];
      }
    }
    if (b.type === 'copper_smeltery') {
      b.lastCopperRequestTime = Number(plain.lastCopperRequestTime || 0);
      b.lastCoalRequestTime = Number(plain.lastCoalRequestTime || 0);
      b.lastIngotCollectTime = Number(plain.lastIngotCollectTime || 0);
      if (plain.smelter) {
        b.smelter.state = plain.smelter.state || b.smelter.state;
        b.smelter.stateTimer = Number(plain.smelter.stateTimer || 0);
        b.smelter.facing = plain.smelter.facing || b.smelter.facing;
        if (plain.smelter.position) b.smelter.position = __plainToVec(plain.smelter.position);
        b.smelter.pathWaypoints = Array.isArray(plain.smelter.pathWaypoints) ? plain.smelter.pathWaypoints.map(__plainToVec) : [];
      }
    }
    if (b.type === 'tin_smeltery') {
      b.lastTinRequestTime = Number(plain.lastTinRequestTime || 0);
      b.lastCoalRequestTime = Number(plain.lastCoalRequestTime || 0);
      b.lastIngotCollectTime = Number(plain.lastIngotCollectTime || 0);
      if (plain.smelter) {
        b.smelter.state = plain.smelter.state || b.smelter.state;
        b.smelter.stateTimer = Number(plain.smelter.stateTimer || 0);
        b.smelter.facing = plain.smelter.facing || b.smelter.facing;
        if (plain.smelter.position) b.smelter.position = __plainToVec(plain.smelter.position);
        b.smelter.pathWaypoints = Array.isArray(plain.smelter.pathWaypoints) ? plain.smelter.pathWaypoints.map(__plainToVec) : [];
      }
    }
    if (b.type === 'bronze_smeltery') {
      b.lastTinIngotRequestTime = Number(plain.lastTinIngotRequestTime || 0);
      b.lastCopperIngotRequestTime = Number(plain.lastCopperIngotRequestTime || 0);
      b.lastCoalRequestTime = Number(plain.lastCoalRequestTime || 0);
      b.lastIngotCollectTime = Number(plain.lastIngotCollectTime || 0);
      if (plain.smelter) {
        b.smelter.state = plain.smelter.state || b.smelter.state;
        b.smelter.stateTimer = Number(plain.smelter.stateTimer || 0);
        b.smelter.facing = plain.smelter.facing || b.smelter.facing;
        if (plain.smelter.position) b.smelter.position = __plainToVec(plain.smelter.position);
        b.smelter.pathWaypoints = Array.isArray(plain.smelter.pathWaypoints) ? plain.smelter.pathWaypoints.map(__plainToVec) : [];
      }
    }
    if (b.type === 'bronze_forge') {
      b.lastBronzeIngotRequestTime = Number(plain.lastBronzeIngotRequestTime || 0);
      b.lastCoalRequestTime = Number(plain.lastCoalRequestTime || 0);
      b.lastBlankCollectTime = Number(plain.lastBlankCollectTime || 0);
      if (plain.bronzeSmith) {
        b.bronzeSmith.state = plain.bronzeSmith.state || b.bronzeSmith.state;
        b.bronzeSmith.stateTimer = Number(plain.bronzeSmith.stateTimer || 0);
        b.bronzeSmith.facing = plain.bronzeSmith.facing || b.bronzeSmith.facing;
        if (plain.bronzeSmith.position) b.bronzeSmith.position = __plainToVec(plain.bronzeSmith.position);
        b.bronzeSmith.pathWaypoints = Array.isArray(plain.bronzeSmith.pathWaypoints) ? plain.bronzeSmith.pathWaypoints.map(__plainToVec) : [];
      }
    }
    if (b.type === 'bronze_weapons_workshop') {
      b.lastWoodRequestTime = Number(plain.lastWoodRequestTime || 0);
      b.lastLeatherRequestTime = Number(plain.lastLeatherRequestTime || 0);
      b.lastLinenThreadRequestTime = Number(plain.lastLinenThreadRequestTime || 0);
      b.lastBronzeBlankRequestTime = Number(plain.lastBronzeBlankRequestTime || 0);
      b.craftQueue = Array.isArray(plain.craftQueue) ? plain.craftQueue.map(function(q){ return { itemCode: String(q && q.itemCode || ''), amount: Number(q && q.amount || 0) }; }).filter(function(q){ return q.itemCode && q.amount > 0; }) : [];
      b.activeOrder = plain.activeOrder && typeof plain.activeOrder === 'object' ? plain.activeOrder : null;
      if (plain.bronzeWeaponsmith) {
        b.bronzeWeaponsmith.state = plain.bronzeWeaponsmith.state || b.bronzeWeaponsmith.state;
        b.bronzeWeaponsmith.stateTimer = Number(plain.bronzeWeaponsmith.stateTimer || 0);
        b.bronzeWeaponsmith.craftWorkProgress = Number(plain.bronzeWeaponsmith.craftWorkProgress || 0);
        b.bronzeWeaponsmith.facing = plain.bronzeWeaponsmith.facing || b.bronzeWeaponsmith.facing;
        if (plain.bronzeWeaponsmith.position) b.bronzeWeaponsmith.position = __plainToVec(plain.bronzeWeaponsmith.position);
        b.bronzeWeaponsmith.pathWaypoints = Array.isArray(plain.bronzeWeaponsmith.pathWaypoints) ? plain.bronzeWeaponsmith.pathWaypoints.map(__plainToVec) : [];
        if (b.activeOrder) b.bronzeWeaponsmith.currentOrder = { itemCode: String(b.activeOrder.itemCode || '') };
      }
    }
    if (b.type === 'boilermaker_hut') {
      b.lastTinIngotRequestTime = Number(plain.lastTinIngotRequestTime || 0);
      b.lastCopperIngotRequestTime = Number(plain.lastCopperIngotRequestTime || 0);
      b.lastCoalRequestTime = Number(plain.lastCoalRequestTime || 0);
      b.lastToolsCollectTime = Number(plain.lastToolsCollectTime || 0);
      if (plain.boilermaker) {
        b.boilermaker.state = plain.boilermaker.state || b.boilermaker.state;
        b.boilermaker.stateTimer = Number(plain.boilermaker.stateTimer || 0);
        b.boilermaker.facing = plain.boilermaker.facing || b.boilermaker.facing;
        if (plain.boilermaker.position) b.boilermaker.position = __plainToVec(plain.boilermaker.position);
        b.boilermaker.pathWaypoints = Array.isArray(plain.boilermaker.pathWaypoints) ? plain.boilermaker.pathWaypoints.map(__plainToVec) : [];
      }
    }
    if (b.type === 'pig_farm') {
      b.lastWheatRequestTime = Number(plain.lastWheatRequestTime || 0);
      b.lastWaterRequestTime = Number(plain.lastWaterRequestTime || 0);
      b.lastPigCollectTime = Number(plain.lastPigCollectTime || 0);
      b.animals = Array.isArray(plain.animals) ? plain.animals.map(function(a){ return { stage: Number(a && a.stage) || 1 }; }) : [];
      if (plain.pigFarmer) {
        b.pigFarmer.state = plain.pigFarmer.state || b.pigFarmer.state;
        b.pigFarmer.stateTimer = Number(plain.pigFarmer.stateTimer || 0);
        b.pigFarmer.facing = plain.pigFarmer.facing || b.pigFarmer.facing;
        if (plain.pigFarmer.position) b.pigFarmer.position = __plainToVec(plain.pigFarmer.position);
        b.pigFarmer.pathWaypoints = Array.isArray(plain.pigFarmer.pathWaypoints) ? plain.pigFarmer.pathWaypoints.map(__plainToVec) : [];
      }
    }
    if (b.type === 'butcher_shop') {
      b.lastPigRequestTime = Number(plain.lastPigRequestTime || 0);
      b.lastMeatCollectTime = Number(plain.lastMeatCollectTime || 0);
      b.lastHidesCollectTime = Number(plain.lastHidesCollectTime || 0);
      if (plain.butcher) {
        b.butcher.state = plain.butcher.state || b.butcher.state;
        b.butcher.stateTimer = Number(plain.butcher.stateTimer || 0);
        b.butcher.facing = plain.butcher.facing || b.butcher.facing;
        if (plain.butcher.position) b.butcher.position = __plainToVec(plain.butcher.position);
        b.butcher.pathWaypoints = Array.isArray(plain.butcher.pathWaypoints) ? plain.butcher.pathWaypoints.map(__plainToVec) : [];
      }
    }
    if (b.type === 'sausage_factory') {
      b.lastMeatRequestTime = Number(plain.lastMeatRequestTime || 0);
      b.lastSausageCollectTime = Number(plain.lastSausageCollectTime || 0);
      if (plain.sausageMaker) {
        b.sausageMaker.state = plain.sausageMaker.state || b.sausageMaker.state;
        b.sausageMaker.stateTimer = Number(plain.sausageMaker.stateTimer || 0);
        b.sausageMaker.facing = plain.sausageMaker.facing || b.sausageMaker.facing;
        if (plain.sausageMaker.position) b.sausageMaker.position = __plainToVec(plain.sausageMaker.position);
        b.sausageMaker.pathWaypoints = Array.isArray(plain.sausageMaker.pathWaypoints) ? plain.sausageMaker.pathWaypoints.map(__plainToVec) : [];
      }
    }
    if (b.type === 'tannery') {
      b.lastHidesRequestTime = Number(plain.lastHidesRequestTime || 0);
      b.lastLeatherCollectTime = Number(plain.lastLeatherCollectTime || 0);
      if (plain.tanner) {
        b.tanner.state = plain.tanner.state || b.tanner.state;
        b.tanner.stateTimer = Number(plain.tanner.stateTimer || 0);
        b.tanner.facing = plain.tanner.facing || b.tanner.facing;
        if (plain.tanner.position) b.tanner.position = __plainToVec(plain.tanner.position);
        b.tanner.pathWaypoints = Array.isArray(plain.tanner.pathWaypoints) ? plain.tanner.pathWaypoints.map(__plainToVec) : [];
      }
    }
    if (b.type === 'flax_workshop') {
      b.lastFlaxCollectTime = Number(plain.lastFlaxCollectTime || 0);
      if (plain.flaxGatherer) {
        b.flaxGatherer.state = plain.flaxGatherer.state || b.flaxGatherer.state;
        b.flaxGatherer.stateTimer = Number(plain.flaxGatherer.stateTimer || 0);
        b.flaxGatherer.facing = plain.flaxGatherer.facing || b.flaxGatherer.facing;
        if (plain.flaxGatherer.position) b.flaxGatherer.position = __plainToVec(plain.flaxGatherer.position);
        b.flaxGatherer.pathWaypoints = Array.isArray(plain.flaxGatherer.pathWaypoints) ? plain.flaxGatherer.pathWaypoints.map(__plainToVec) : [];
      }
    }
    if (b.type === 'spinning_workshop') {
      b.lastFlaxRequestTime = Number(plain.lastFlaxRequestTime || 0);
      b.lastLinenThreadCollectTime = Number(plain.lastLinenThreadCollectTime || 0);
      if (plain.spinner) {
        b.spinner.state = plain.spinner.state || b.spinner.state;
        b.spinner.stateTimer = Number(plain.spinner.stateTimer || 0);
        b.spinner.facing = plain.spinner.facing || b.spinner.facing;
        if (plain.spinner.position) b.spinner.position = __plainToVec(plain.spinner.position);
        b.spinner.pathWaypoints = Array.isArray(plain.spinner.pathWaypoints) ? plain.spinner.pathWaypoints.map(__plainToVec) : [];
      }
    }
    if (b.type === 'paper_factory') {
      b.lastWoodRequestTime = Number(plain.lastWoodRequestTime || 0);
      b.lastPaperCollectTime = Number(plain.lastPaperCollectTime || 0);
      if (plain.paperMaster) {
        b.paperMaster.state = plain.paperMaster.state || b.paperMaster.state;
        b.paperMaster.stateTimer = Number(plain.paperMaster.stateTimer || 0);
        b.paperMaster.facing = plain.paperMaster.facing || b.paperMaster.facing;
        if (plain.paperMaster.position) b.paperMaster.position = __plainToVec(plain.paperMaster.position);
        b.paperMaster.pathWaypoints = Array.isArray(plain.paperMaster.pathWaypoints) ? plain.paperMaster.pathWaypoints.map(__plainToVec) : [];
      }
    }
    if (b.type === 'book_workshop') {
      b.lastPaperRequestTime = Number(plain.lastPaperRequestTime || 0);
      b.lastWorkToolsRequestTime = Number(plain.lastWorkToolsRequestTime || 0);
      b.craftQueue = Array.isArray(plain.craftQueue) ? plain.craftQueue.map(function(q){ return { itemCode: String(q && q.itemCode || ''), amount: Number(q && q.amount || 0) }; }).filter(function(q){ return q.itemCode && q.amount > 0; }) : [];
      b.activeOrder = plain.activeOrder && typeof plain.activeOrder === 'object' ? plain.activeOrder : null;
      if (plain.bookBinder) {
        b.bookBinder.state = plain.bookBinder.state || b.bookBinder.state;
        b.bookBinder.stateTimer = Number(plain.bookBinder.stateTimer || 0);
        b.bookBinder.bookWorkProgress = Number(plain.bookBinder.bookWorkProgress || 0);
        b.bookBinder.lunchBreakTaken = !!plain.bookBinder.lunchBreakTaken;
        b.bookBinder.facing = plain.bookBinder.facing || b.bookBinder.facing;
        if (plain.bookBinder.position) b.bookBinder.position = __plainToVec(plain.bookBinder.position);
        b.bookBinder.pathWaypoints = Array.isArray(plain.bookBinder.pathWaypoints) ? plain.bookBinder.pathWaypoints.map(__plainToVec) : [];
        if (b.activeOrder) b.bookBinder.currentOrder = { itemCode: String(b.activeOrder.itemCode || '') };
      }
    }
    if (b.type === 'armor_workshop') {
      b.lastLeatherRequestTime = Number(plain.lastLeatherRequestTime || 0);
      b.lastLinenThreadRequestTime = Number(plain.lastLinenThreadRequestTime || 0);
      b.lastWorkToolsRequestTime = Number(plain.lastWorkToolsRequestTime || 0);
      b.craftQueue = Array.isArray(plain.craftQueue) ? plain.craftQueue.map(function(q){ return { itemCode: String(q && q.itemCode || ''), amount: Number(q && q.amount || 0) }; }).filter(function(q){ return q.itemCode && q.amount > 0; }) : [];
      b.activeOrder = plain.activeOrder && typeof plain.activeOrder === 'object' ? plain.activeOrder : null;
      if (plain.armorer) {
        b.armorer.state = plain.armorer.state || b.armorer.state;
        b.armorer.stateTimer = Number(plain.armorer.stateTimer || 0);
        b.armorer.craftWorkProgress = Number(plain.armorer.craftWorkProgress || 0);
        b.armorer.lunchBreakTaken = !!plain.armorer.lunchBreakTaken;
        b.armorer.facing = plain.armorer.facing || b.armorer.facing;
        if (plain.armorer.position) b.armorer.position = __plainToVec(plain.armorer.position);
        b.armorer.pathWaypoints = Array.isArray(plain.armorer.pathWaypoints) ? plain.armorer.pathWaypoints.map(__plainToVec) : [];
        if (b.activeOrder) b.armorer.currentOrder = { itemCode: String(b.activeOrder.itemCode || '') };
      }
    }
    if (b.type === 'carpenter_shop') {
      b.lastWoodRequestTime = Number(plain.lastWoodRequestTime || 0);
      b.lastPlankRequestTime = Number(plain.lastPlankRequestTime || 0);
      b.lastProductRequestTime = Number(plain.lastProductRequestTime || 0);
      b.productionQueue = plain.productionQueue || [];
      if (plain.carpenter) {
        b.carpenter.state = plain.carpenter.state || b.carpenter.state;
        b.carpenter.stateTimer = Number(plain.carpenter.stateTimer || 0);
        b.carpenter.workTimer = Number(plain.carpenter.workTimer || 0);
        b.carpenter.needsRest = !!plain.carpenter.needsRest;
        b.carpenter.currentProduct = plain.carpenter.currentProduct || null;
        b.carpenter.facing = plain.carpenter.facing || b.carpenter.facing;
      }
      carpenterShops.push(b);
    }
    if (b.type === 'carpenter_shop_v2') {
      b.lastWoodRequestTime = Number(plain.lastWoodRequestTime || 0);
      b.lastPlankRequestTime = Number(plain.lastPlankRequestTime || 0);
      b.lastProductRequestTime = Number(plain.lastProductRequestTime || 0);
      b.productionQueue = plain.productionQueue || [];
      if (plain.carpenter) {
        b.carpenter.state = plain.carpenter.state || b.carpenter.state;
        b.carpenter.stateTimer = Number(plain.carpenter.stateTimer || 0);
        b.carpenter.workTimer = Number(plain.carpenter.workTimer || 0);
        b.carpenter.needsRest = !!plain.carpenter.needsRest;
        b.carpenter.currentProduct = plain.carpenter.currentProduct || null;
        b.carpenter.facing = plain.carpenter.facing || b.carpenter.facing;
      }
      carpenterShops.push(b);
    }
    if (b.type === 'pottery_shop') {
      b.lastClayRequestTime = Number(plain.lastClayRequestTime || 0);
      b.lastProductRequestTime = Number(plain.lastProductRequestTime || 0);
      if (plain.potter && b.potter) {
        b.potter.state = plain.potter.state || b.potter.state;
        b.potter.stateTimer = Number(plain.potter.stateTimer || 0);
        b.potter.workTimer = Number(plain.potter.workTimer || 0);
        b.potter.needsRest = !!plain.potter.needsRest;
        b.potter.currentProduct = plain.potter.currentProduct || null;
        b.potter.facing = plain.potter.facing || b.potter.facing;
      }
      potteryShops.push(b);
    }
    if (b.type === 'tavern') {
      b.lastFishRequestTime = Number(plain.lastFishRequestTime || 0);
      b.lastMeatRequestTime = Number(plain.lastMeatRequestTime || 0);
      b.lastWaterRequestTime = Number(plain.lastWaterRequestTime || 0);
      b.lastWoodRequestTime = Number(plain.lastWoodRequestTime || 0);
      if (plain.cook && b.cook) {
        b.cook.state = plain.cook.state || b.cook.state;
        b.cook.stateTimer = Number(plain.cook.stateTimer || 0);
        b.cook.facing = plain.cook.facing || b.cook.facing;
        var pd = plain.cook.pendingDish;
        b.cook.pendingDish = (pd === 'fish' || pd === 'meat' || pd === 'drinking_water') ? pd : null;
      }
    }
    if (b.type === 'builder_hut') {
      if (plain.builder && b.builder) {
        b.builder.state = plain.builder.state || b.builder.state;
        b.builder.stateTimer = Number(plain.builder.stateTimer || 0);
        b.builder.currentBuildingId = plain.builder.currentBuildingId || null;
        b.builder.position = __plainToVec(plain.builder.position || plain.position);
        b.builder.homePosition = __plainToVec(plain.builder.homePosition || plain.position);
        b.builder.pathWaypoints = (plain.builder.pathWaypoints || []).map(__plainToVec);
        b.builder.facing = plain.builder.facing || b.builder.facing;
      }
      if (plain.hauler && b.hauler) {
        b.hauler.id = plain.hauler.id || b.hauler.id;
        b.hauler.state = plain.hauler.state || b.hauler.state;
        b.hauler.stateTimer = Number(plain.hauler.stateTimer || 0);
        b.hauler.position = __plainToVec(plain.hauler.position || plain.position);
        b.hauler.homePosition = __plainToVec(plain.hauler.homePosition || plain.position);
        b.hauler.pathWaypoints = (plain.hauler.pathWaypoints || []).map(__plainToVec);
        b.hauler.facing = plain.hauler.facing || b.hauler.facing;
        b.hauler.isCarrying = !!plain.hauler.isCarrying;
        b.hauler.carryingType = plain.hauler.carryingType || null;
        b.hauler.sourceWarehouseId = plain.hauler.sourceWarehouseId || null;
        b.hauler.currentTask = null;
        b.hauler._restoreTaskId = plain.hauler.currentTaskId || null;
      }
    }
  });
  var taskMap = {};
  var deliverMatMerge = {};
  (snapshot.tasks || []).forEach(function(tp){
    if (tp.type === 'deliver_build_material') {
      var mkey = String(tp.targetId || '') + '_' + String(tp.productType || '');
      var chunk = (tp.buildMaterialUnitsRemaining != null && isFinite(Number(tp.buildMaterialUnitsRemaining))) ? Math.max(1, Math.floor(Number(tp.buildMaterialUnitsRemaining))) : 1;
      if (deliverMatMerge[mkey]) {
        var main = deliverMatMerge[mkey];
        var cur = main.buildMaterialUnitsRemaining;
        var b = (typeof cur === 'number' && isFinite(cur)) ? Math.max(0, Math.floor(cur)) : 1;
        main.buildMaterialUnitsRemaining = b + chunk;
        main.buildMaterialInFlight = 0;
        return;
      }
    }
    var t = new Task(tp.type, tp.sourceId || null, tp.targetId || null, __plainToVec(tp.position), Number(tp.priority || 0), tp.productType || null);
    t.id = tp.id || t.id; t.createdAt = Number(tp.createdAt || 0); t.assignedWarehouse = tp.assignedWarehouse || null;
    t.status = tp.status || 'pending'; t.lastPriorityUpdate = Number(tp.lastPriorityUpdate || 0);
    t.assignedWorkerId = tp.assignedWorkerId || null; t.assignedWorker = null;
    if (tp.type === 'deliver_build_material') {
      var ch = (tp.buildMaterialUnitsRemaining != null && isFinite(Number(tp.buildMaterialUnitsRemaining))) ? Math.max(1, Math.floor(Number(tp.buildMaterialUnitsRemaining))) : 1;
      t.buildMaterialUnitsRemaining = ch;
      t.buildMaterialInFlight = (tp.buildMaterialInFlight != null && isFinite(Number(tp.buildMaterialInFlight))) ? Math.max(0, Math.floor(Number(tp.buildMaterialInFlight))) : 0;
      deliverMatMerge[String(tp.targetId || '') + '_' + String(tp.productType || '')] = t;
    }
    globalQueue.tasks.set(t.id, t); globalQueue.taskKeys.add(t.getKey()); taskMap[t.id] = t;
  });
  globalQueue.assignedTasks.clear();
  (snapshot.assignedTasks || []).forEach(function(entry){ if(Array.isArray(entry) && entry.length >= 2){ globalQueue.assignedTasks.set(entry[0], entry[1]); }});
  warehouses.forEach(function(w){
    w.taskQueue = (w._restoreTaskQueueIds || []).map(function(id){ return taskMap[id]; }).filter(Boolean);
    w.workers.forEach(function(worker){ if(worker._restoreTaskId && taskMap[worker._restoreTaskId]){ worker.currentTask = taskMap[worker._restoreTaskId]; }});
  });
  buildings.forEach(function(b){
    if (b.type === 'lumberjack_hut' && b.lumberjack && b.lumberjack._restoreForestId) { b.lumberjack.currentForest = map[b.lumberjack._restoreForestId] || null; delete b.lumberjack._restoreForestId; }
    if (b.type === 'farm' && b.farmer && b.farmer._restoreWheatFieldId) { b.farmer.currentWheatField = map[b.farmer._restoreWheatFieldId] || null; delete b.farmer._restoreWheatFieldId; }
    if (b.type === 'fisher_hut' && b.fisher && b.fisher._restoreFishSchoolId) { b.fisher.currentFishSchool = map[b.fisher._restoreFishSchoolId] || null; delete b.fisher._restoreFishSchoolId; }
    if (b.type === 'hunter_hut' && b.hunter && b.hunter._restoreWildAnimalsId) { b.hunter.currentWild = map[b.hunter._restoreWildAnimalsId] || null; delete b.hunter._restoreWildAnimalsId; }
    if (b.type === 'sand_digger_hut' && b.sandDigger && b.sandDigger._restoreQuarryId) {
      b.sandDigger.currentQuarry = map[b.sandDigger._restoreQuarryId] || null;
      delete b.sandDigger._restoreQuarryId;
    }
    if (b.type === 'clay_miner_hut' && b.clayMiner && b.clayMiner._restoreQuarryId) {
      b.clayMiner.currentQuarry = map[b.clayMiner._restoreQuarryId] || null;
      delete b.clayMiner._restoreQuarryId;
    }
    if (b.type === 'stone_mason_hut' && b.stoneMason && b.stoneMason._restoreQuarryId) {
      b.stoneMason.currentQuarry = map[b.stoneMason._restoreQuarryId] || null;
      delete b.stoneMason._restoreQuarryId;
    }
    if (b.type === 'builder_hut' && b.hauler && b.hauler._restoreTaskId) {
      var task = taskMap[b.hauler._restoreTaskId];
      if (task) {
        b.hauler.currentTask = task;
        task.assignedWorker = b.hauler;
        task.assignedWorkerId = b.hauler.id;
      }
      delete b.hauler._restoreTaskId;
    }
  });
  if (typeof updateNavGrid === 'function') updateNavGrid();
}
function __serialize(){
  function vec(v){ return v && typeof v.x === 'number' && typeof v.y === 'number' ? {x:v.x,y:v.y} : null; }
  function serWorker(w){ return {id:w.id,state:w.state,stateTimer:w.stateTimer,position:vec(w.position),homePosition:vec(w.homePosition),isCarrying:!!w.isCarrying,carryingType:w.carryingType||null,facing:w.facing||'s',currentTaskId:w.currentTask?w.currentTask.id:null,pathWaypoints:(w.pathWaypoints||[]).map(vec).filter(Boolean)}; }
  function serBuilding(b){
    var base={id:b.id,type:b.type,position:vec(b.position),storage:b.storage||{}};
    base.underConstruction = !!b.underConstruction;
    if (b.plannedBuildCode) base.plannedBuildCode = b.plannedBuildCode;
    if (b.construction && typeof b.construction === 'object') base.construction = __clone(b.construction);
    if (b.sandQuarryReserve && typeof b.sandQuarryReserve === 'object') base.sandQuarryReserve = __clone(b.sandQuarryReserve);
    if (b.clayQuarryReserve && typeof b.clayQuarryReserve === 'object') base.clayQuarryReserve = __clone(b.clayQuarryReserve);
    if (b.stoneQuarryReserve && typeof b.stoneQuarryReserve === 'object') base.stoneQuarryReserve = __clone(b.stoneQuarryReserve);
    if (b.copperMineReserve && typeof b.copperMineReserve === 'object') base.copperMineReserve = __clone(b.copperMineReserve);
    if(b.type==='warehouse'){ base.warehouseType=b.warehouseType||null;base.capacities=b.capacities||{};base.name=b.name||'';base.color=b.color||'';base.lastQueueSort=Number(b.lastQueueSort||0);base.taskQueueIds=(b.taskQueue||[]).map(function(t){return t.id;});base.workers=(b.workers||[]).map(serWorker); }
    if(b.type==='lumberjack_hut'&&b.lumberjack){ base.storageCapacity=Number(b.storageCapacity||0);base.lastTaskTime=Number(b.lastTaskTime||0);base.lumberjack={state:b.lumberjack.state||'idle',stateTimer:Number(b.lumberjack.stateTimer||0),workTimer:Number(b.lumberjack.workTimer||0),isCarrying:!!b.lumberjack.isCarrying,facing:b.lumberjack.facing||'s',position:vec(b.lumberjack.position),currentForestId:b.lumberjack.currentForest?b.lumberjack.currentForest.id:null,pathWaypoints:(b.lumberjack.pathWaypoints||[]).map(vec).filter(Boolean)}; }
    if(b.type==='wheat_field'){ base.resourceType=b.resourceType||'wheat'; base.maxResource=Number(b.maxResource||0); base.currentResource=Number(b.currentResource||0); }
    if(b.type==='flax_field'){ base.resourceType=b.resourceType||'flax'; base.maxResource=Number(b.maxResource||0); base.currentResource=Number(b.currentResource||0); }
    if(b.type==='well'){ base.resourceType=b.resourceType||'water'; base.maxResource=Number(b.maxResource||0); base.currentResource=Number(b.currentResource||0); base.lastTaskTime=Number(b.lastTaskTime||0); }
    if(b.type==='farm'&&b.farmer){ base.storageCapacity=Number(b.storageCapacity||0);base.lastTaskTime=Number(b.lastTaskTime||0);base.harvestResourceType=b.harvestResourceType||'wheat';base.farmer={state:b.farmer.state||'idle',stateTimer:Number(b.farmer.stateTimer||0),workTimer:Number(b.farmer.workTimer||0),isCarrying:!!b.farmer.isCarrying,carryAmount:Number(b.farmer.carryAmount||0),harvestPower:Number(b.farmer.harvestPower||1),facing:b.farmer.facing||'s',position:vec(b.farmer.position),currentWheatFieldId:b.farmer.currentWheatField?b.farmer.currentWheatField.id:null,pathWaypoints:(b.farmer.pathWaypoints||[]).map(vec).filter(Boolean)}; }
    if(b.type==='fish_school'){ base.resourceType=b.resourceType||'fish'; base.maxResource=Number(b.maxResource||0); base.currentResource=Number(b.currentResource||0); }
    if(b.type==='wild_animals'){ base.resourceType=b.resourceType||'carcass'; base.maxResource=Number(b.maxResource||0); base.currentResource=Number(b.currentResource||0); }
    if(b.type==='fisher_hut'&&b.fisher){ base.storageCapacity=Number(b.storageCapacity||0);base.lastTaskTime=Number(b.lastTaskTime||0);base.harvestResourceType=b.harvestResourceType||'fish';base.fisher={state:b.fisher.state||'idle',stateTimer:Number(b.fisher.stateTimer||0),workTimer:Number(b.fisher.workTimer||0),isCarrying:!!b.fisher.isCarrying,carryAmount:Number(b.fisher.carryAmount||0),harvestPower:Number(b.fisher.harvestPower||1),facing:b.fisher.facing||'s',position:vec(b.fisher.position),currentFishSchoolId:b.fisher.currentFishSchool?b.fisher.currentFishSchool.id:null,pathWaypoints:(b.fisher.pathWaypoints||[]).map(vec).filter(Boolean)}; }
    if(b.type==='hunter_hut'&&b.hunter){ base.lastTaskTimeMeat=Number(b.lastTaskTimeMeat||0);base.lastTaskTimeHides=Number(b.lastTaskTimeHides||0);base.hunter={state:b.hunter.state||'idle',stateTimer:Number(b.hunter.stateTimer||0),workTimer:Number(b.hunter.workTimer||0),isCarrying:!!b.hunter.isCarrying,carryAmount:Number(b.hunter.carryAmount||0),carryingType:b.hunter.carryingType||null,harvestPower:Number(b.hunter.harvestPower||1),facing:b.hunter.facing||'s',position:vec(b.hunter.position),currentWildAnimalsId:b.hunter.currentWild?b.hunter.currentWild.id:null,pathWaypoints:(b.hunter.pathWaypoints||[]).map(vec).filter(Boolean),idleBecauseStorageFull:!!b.hunter._idleBecauseStorageFull}; }
    if(b.type==='sawmill'&&b.carpenter){ base.lastWoodRequestTime=Number(b.lastWoodRequestTime||0);base.lastPlankCollectTime=Number(b.lastPlankCollectTime||0);base.carpenter={state:b.carpenter.state||'idle',stateTimer:Number(b.carpenter.stateTimer||0),workTimer:Number(b.carpenter.workTimer||0),needsRest:!!b.carpenter.needsRest,facing:b.carpenter.facing||'s'}; }
    if(b.type==='mill'&&b.miller){ base.lastWheatRequestTime=Number(b.lastWheatRequestTime||0);base.lastFlourCollectTime=Number(b.lastFlourCollectTime||0);base.miller={state:b.miller.state||'idle',stateTimer:Number(b.miller.stateTimer||0),facing:b.miller.facing||'s',position:vec(b.miller.position),pathWaypoints:(b.miller.pathWaypoints||[]).map(vec).filter(Boolean)}; }
    if(b.type==='bakery'&&b.baker){ base.lastFlourRequestTime=Number(b.lastFlourRequestTime||0);base.lastWaterRequestTime=Number(b.lastWaterRequestTime||0);base.lastBreadCollectTime=Number(b.lastBreadCollectTime||0);base.baker={state:b.baker.state||'idle',stateTimer:Number(b.baker.stateTimer||0),facing:b.baker.facing||'s',position:vec(b.baker.position),pathWaypoints:(b.baker.pathWaypoints||[]).map(vec).filter(Boolean)}; }
    if(b.type==='charcoal_burner_hut'&&b.charcoalBurner){ base.lastWoodRequestTime=Number(b.lastWoodRequestTime||0);base.lastCoalCollectTime=Number(b.lastCoalCollectTime||0);base.charcoalBurner={state:b.charcoalBurner.state||'idle',stateTimer:Number(b.charcoalBurner.stateTimer||0),facing:b.charcoalBurner.facing||'s',position:vec(b.charcoalBurner.position),pathWaypoints:(b.charcoalBurner.pathWaypoints||[]).map(vec).filter(Boolean)}; }
    if(b.type==='copper_smeltery'&&b.smelter){ base.lastCopperRequestTime=Number(b.lastCopperRequestTime||0);base.lastCoalRequestTime=Number(b.lastCoalRequestTime||0);base.lastIngotCollectTime=Number(b.lastIngotCollectTime||0);base.smelter={state:b.smelter.state||'idle',stateTimer:Number(b.smelter.stateTimer||0),facing:b.smelter.facing||'s',position:vec(b.smelter.position),pathWaypoints:(b.smelter.pathWaypoints||[]).map(vec).filter(Boolean)}; }
    if(b.type==='tin_smeltery'&&b.smelter){ base.lastTinRequestTime=Number(b.lastTinRequestTime||0);base.lastCoalRequestTime=Number(b.lastCoalRequestTime||0);base.lastIngotCollectTime=Number(b.lastIngotCollectTime||0);base.smelter={state:b.smelter.state||'idle',stateTimer:Number(b.smelter.stateTimer||0),facing:b.smelter.facing||'s',position:vec(b.smelter.position),pathWaypoints:(b.smelter.pathWaypoints||[]).map(vec).filter(Boolean)}; }
    if(b.type==='bronze_smeltery'&&b.smelter){ base.lastTinIngotRequestTime=Number(b.lastTinIngotRequestTime||0);base.lastCopperIngotRequestTime=Number(b.lastCopperIngotRequestTime||0);base.lastCoalRequestTime=Number(b.lastCoalRequestTime||0);base.lastIngotCollectTime=Number(b.lastIngotCollectTime||0);base.smelter={state:b.smelter.state||'idle',stateTimer:Number(b.smelter.stateTimer||0),facing:b.smelter.facing||'s',position:vec(b.smelter.position),pathWaypoints:(b.smelter.pathWaypoints||[]).map(vec).filter(Boolean)}; }
    if(b.type==='bronze_forge'&&b.bronzeSmith){ base.lastBronzeIngotRequestTime=Number(b.lastBronzeIngotRequestTime||0);base.lastCoalRequestTime=Number(b.lastCoalRequestTime||0);base.lastBlankCollectTime=Number(b.lastBlankCollectTime||0);base.bronzeSmith={state:b.bronzeSmith.state||'idle',stateTimer:Number(b.bronzeSmith.stateTimer||0),facing:b.bronzeSmith.facing||'s',position:vec(b.bronzeSmith.position),pathWaypoints:(b.bronzeSmith.pathWaypoints||[]).map(vec).filter(Boolean)}; }
    if(b.type==='bronze_weapons_workshop'&&b.bronzeWeaponsmith){ base.lastWoodRequestTime=Number(b.lastWoodRequestTime||0);base.lastLeatherRequestTime=Number(b.lastLeatherRequestTime||0);base.lastLinenThreadRequestTime=Number(b.lastLinenThreadRequestTime||0);base.lastBronzeBlankRequestTime=Number(b.lastBronzeBlankRequestTime||0);base.craftQueue=(b.craftQueue||[]).map(function(q){return{itemCode:String(q&&q.itemCode||''),amount:Number(q&&q.amount||0)};});base.activeOrder=b.activeOrder||null;base.bronzeWeaponsmith={state:b.bronzeWeaponsmith.state||'idle',stateTimer:Number(b.bronzeWeaponsmith.stateTimer||0),craftWorkProgress:Number(b.bronzeWeaponsmith.craftWorkProgress||0),facing:b.bronzeWeaponsmith.facing||'s',position:vec(b.bronzeWeaponsmith.position),pathWaypoints:(b.bronzeWeaponsmith.pathWaypoints||[]).map(vec).filter(Boolean)}; }
    if(b.type==='boilermaker_hut'&&b.boilermaker){ base.lastTinIngotRequestTime=Number(b.lastTinIngotRequestTime||0);base.lastCopperIngotRequestTime=Number(b.lastCopperIngotRequestTime||0);base.lastCoalRequestTime=Number(b.lastCoalRequestTime||0);base.lastToolsCollectTime=Number(b.lastToolsCollectTime||0);base.boilermaker={state:b.boilermaker.state||'idle',stateTimer:Number(b.boilermaker.stateTimer||0),facing:b.boilermaker.facing||'s',position:vec(b.boilermaker.position),pathWaypoints:(b.boilermaker.pathWaypoints||[]).map(vec).filter(Boolean)}; }
    if(b.type==='pig_farm'&&b.pigFarmer){ base.lastWheatRequestTime=Number(b.lastWheatRequestTime||0);base.lastWaterRequestTime=Number(b.lastWaterRequestTime||0);base.lastPigCollectTime=Number(b.lastPigCollectTime||0);base.animals=Array.isArray(b.animals)?b.animals.map(function(a){return{stage:Number(a&&a.stage)||1};}):[];base.pigFarmer={state:b.pigFarmer.state||'idle',stateTimer:Number(b.pigFarmer.stateTimer||0),facing:b.pigFarmer.facing||'s',position:vec(b.pigFarmer.position),pathWaypoints:(b.pigFarmer.pathWaypoints||[]).map(vec).filter(Boolean)}; }
    if(b.type==='butcher_shop'&&b.butcher){ base.lastPigRequestTime=Number(b.lastPigRequestTime||0);base.lastMeatCollectTime=Number(b.lastMeatCollectTime||0);base.lastHidesCollectTime=Number(b.lastHidesCollectTime||0);base.butcher={state:b.butcher.state||'idle',stateTimer:Number(b.butcher.stateTimer||0),facing:b.butcher.facing||'s',position:vec(b.butcher.position),pathWaypoints:(b.butcher.pathWaypoints||[]).map(vec).filter(Boolean)}; }
    if(b.type==='sausage_factory'&&b.sausageMaker){ base.lastMeatRequestTime=Number(b.lastMeatRequestTime||0);base.lastSausageCollectTime=Number(b.lastSausageCollectTime||0);base.sausageMaker={state:b.sausageMaker.state||'idle',stateTimer:Number(b.sausageMaker.stateTimer||0),facing:b.sausageMaker.facing||'s',position:vec(b.sausageMaker.position),pathWaypoints:(b.sausageMaker.pathWaypoints||[]).map(vec).filter(Boolean)}; }
    if(b.type==='tannery'&&b.tanner){ base.lastHidesRequestTime=Number(b.lastHidesRequestTime||0);base.lastLeatherCollectTime=Number(b.lastLeatherCollectTime||0);base.tanner={state:b.tanner.state||'idle',stateTimer:Number(b.tanner.stateTimer||0),facing:b.tanner.facing||'s',position:vec(b.tanner.position),pathWaypoints:(b.tanner.pathWaypoints||[]).map(vec).filter(Boolean)}; }
    if(b.type==='flax_workshop'&&b.flaxGatherer){ base.lastFlaxCollectTime=Number(b.lastFlaxCollectTime||0);base.flaxGatherer={state:b.flaxGatherer.state||'idle',stateTimer:Number(b.flaxGatherer.stateTimer||0),facing:b.flaxGatherer.facing||'s',position:vec(b.flaxGatherer.position),pathWaypoints:(b.flaxGatherer.pathWaypoints||[]).map(vec).filter(Boolean)}; }
    if(b.type==='spinning_workshop'&&b.spinner){ base.lastFlaxRequestTime=Number(b.lastFlaxRequestTime||0);base.lastLinenThreadCollectTime=Number(b.lastLinenThreadCollectTime||0);base.spinner={state:b.spinner.state||'idle',stateTimer:Number(b.spinner.stateTimer||0),facing:b.spinner.facing||'s',position:vec(b.spinner.position),pathWaypoints:(b.spinner.pathWaypoints||[]).map(vec).filter(Boolean)}; }
    if(b.type==='paper_factory'&&b.paperMaster){ base.lastWoodRequestTime=Number(b.lastWoodRequestTime||0);base.lastPaperCollectTime=Number(b.lastPaperCollectTime||0);base.paperMaster={state:b.paperMaster.state||'idle',stateTimer:Number(b.paperMaster.stateTimer||0),facing:b.paperMaster.facing||'s',position:vec(b.paperMaster.position),pathWaypoints:(b.paperMaster.pathWaypoints||[]).map(vec).filter(Boolean)}; }
    if(b.type==='book_workshop'&&b.bookBinder){ base.lastPaperRequestTime=Number(b.lastPaperRequestTime||0);base.lastWorkToolsRequestTime=Number(b.lastWorkToolsRequestTime||0);base.craftQueue=(b.craftQueue||[]).map(function(q){return{itemCode:String(q&&q.itemCode||''),amount:Number(q&&q.amount||0)};});base.activeOrder=b.activeOrder||null;base.bookBinder={state:b.bookBinder.state||'idle',stateTimer:Number(b.bookBinder.stateTimer||0),bookWorkProgress:Number(b.bookBinder.bookWorkProgress||0),lunchBreakTaken:!!b.bookBinder.lunchBreakTaken,facing:b.bookBinder.facing||'s',position:vec(b.bookBinder.position),pathWaypoints:(b.bookBinder.pathWaypoints||[]).map(vec).filter(Boolean)}; }
    if(b.type==='armor_workshop'&&b.armorer){ base.lastLeatherRequestTime=Number(b.lastLeatherRequestTime||0);base.lastLinenThreadRequestTime=Number(b.lastLinenThreadRequestTime||0);base.lastWorkToolsRequestTime=Number(b.lastWorkToolsRequestTime||0);base.craftQueue=(b.craftQueue||[]).map(function(q){return{itemCode:String(q&&q.itemCode||''),amount:Number(q&&q.amount||0)};});base.activeOrder=b.activeOrder||null;base.armorer={state:b.armorer.state||'idle',stateTimer:Number(b.armorer.stateTimer||0),craftWorkProgress:Number(b.armorer.craftWorkProgress||0),lunchBreakTaken:!!b.armorer.lunchBreakTaken,facing:b.armorer.facing||'s',position:vec(b.armorer.position),pathWaypoints:(b.armorer.pathWaypoints||[]).map(vec).filter(Boolean)}; }
    if(b.type==='carpenter_shop'&&b.carpenter){ base.lastWoodRequestTime=Number(b.lastWoodRequestTime||0);base.lastPlankRequestTime=Number(b.lastPlankRequestTime||0);base.lastProductRequestTime=Number(b.lastProductRequestTime||0);base.productionQueue=b.productionQueue||[];base.carpenter={state:b.carpenter.state||'idle',stateTimer:Number(b.carpenter.stateTimer||0),workTimer:Number(b.carpenter.workTimer||0),needsRest:!!b.carpenter.needsRest,currentProduct:b.carpenter.currentProduct||null,facing:b.carpenter.facing||'s'}; }
    if(b.type==='carpenter_shop_v2'&&b.carpenter){ base.lastWoodRequestTime=Number(b.lastWoodRequestTime||0);base.lastPlankRequestTime=Number(b.lastPlankRequestTime||0);base.lastProductRequestTime=Number(b.lastProductRequestTime||0);base.productionQueue=b.productionQueue||[];base.carpenter={state:b.carpenter.state||'idle',stateTimer:Number(b.carpenter.stateTimer||0),workTimer:Number(b.carpenter.workTimer||0),needsRest:!!b.carpenter.needsRest,currentProduct:b.carpenter.currentProduct||null,facing:b.carpenter.facing||'s'}; }
    if(b.type==='pottery_shop'&&b.potter){ base.lastClayRequestTime=Number(b.lastClayRequestTime||0);base.lastProductRequestTime=Number(b.lastProductRequestTime||0);base.potter={state:b.potter.state||'idle',stateTimer:Number(b.potter.stateTimer||0),workTimer:Number(b.potter.workTimer||0),needsRest:!!b.potter.needsRest,currentProduct:b.potter.currentProduct||null,facing:b.potter.facing||'s'}; }
    if(b.type==='tavern'&&b.cook){ base.lastFishRequestTime=Number(b.lastFishRequestTime||0);base.lastMeatRequestTime=Number(b.lastMeatRequestTime||0);base.lastWaterRequestTime=Number(b.lastWaterRequestTime||0);base.lastWoodRequestTime=Number(b.lastWoodRequestTime||0);base.cook={state:b.cook.state||'idle',stateTimer:Number(b.cook.stateTimer||0),facing:b.cook.facing||'s',pendingDish:(b.cook.pendingDish==='fish'||b.cook.pendingDish==='meat'||b.cook.pendingDish==='drinking_water')?b.cook.pendingDish:null}; }
    if(b.type==='builder_hut'){
      if (b.builder) base.builder={state:b.builder.state||'idle',stateTimer:Number(b.builder.stateTimer||0),currentBuildingId:b.builder.currentBuildingId||null,position:vec(b.builder.position),homePosition:vec(b.builder.homePosition),pathWaypoints:(b.builder.pathWaypoints||[]).map(vec).filter(Boolean),facing:b.builder.facing||'s'};
      if (b.hauler) base.hauler={id:b.hauler.id||null,state:b.hauler.state||'idle',stateTimer:Number(b.hauler.stateTimer||0),currentTaskId:b.hauler.currentTask?b.hauler.currentTask.id:null,position:vec(b.hauler.position),homePosition:vec(b.hauler.homePosition),pathWaypoints:(b.hauler.pathWaypoints||[]).map(vec).filter(Boolean),facing:b.hauler.facing||'s',isCarrying:!!b.hauler.isCarrying,carryingType:b.hauler.carryingType||null,sourceWarehouseId:b.hauler.sourceWarehouseId||null};
    }
    if(b.type==='sand_deposit'){ base.resourceType=b.resourceType||'sand'; base.maxResource=Number(b.maxResource||0); base.currentResource=Number(b.currentResource||0); }
    if(b.type==='sand_quarry' && !b.underConstruction){ base.resourceType=b.resourceType||'sand'; base.maxResource=Number(b.maxResource||0); base.currentResource=Number(b.currentResource||0); }
    if(b.type==='sand_digger_hut'&&b.sandDigger){ base.storageCapacity=Number(b.storageCapacity||0); base.lastTaskTime=Number(b.lastTaskTime||0); base.harvestResourceType=b.harvestResourceType||'sand'; base.sandDigger={state:b.sandDigger.state||'idle',stateTimer:Number(b.sandDigger.stateTimer||0),workTimer:Number(b.sandDigger.workTimer||0),isCarrying:!!b.sandDigger.isCarrying,carryAmount:Number(b.sandDigger.carryAmount||0),harvestPower:Number(b.sandDigger.harvestPower||1),facing:b.sandDigger.facing||'s',position:vec(b.sandDigger.position),currentQuarryId:b.sandDigger.currentQuarry?b.sandDigger.currentQuarry.id:null,pathWaypoints:(b.sandDigger.pathWaypoints||[]).map(vec).filter(Boolean)}; }
    if(b.type==='clay_deposit'){ base.resourceType=b.resourceType||'clay'; base.maxResource=Number(b.maxResource||0); base.currentResource=Number(b.currentResource||0); }
    if(b.type==='clay_quarry' && !b.underConstruction){ base.resourceType=b.resourceType||'clay'; base.maxResource=Number(b.maxResource||0); base.currentResource=Number(b.currentResource||0); }
    if(b.type==='clay_miner_hut'&&b.clayMiner){ base.storageCapacity=Number(b.storageCapacity||0); base.lastTaskTime=Number(b.lastTaskTime||0); base.harvestResourceType=b.harvestResourceType||'clay'; base.clayMiner={state:b.clayMiner.state||'idle',stateTimer:Number(b.clayMiner.stateTimer||0),isCarrying:!!b.clayMiner.isCarrying,carryAmount:Number(b.clayMiner.carryAmount||0),harvestPower:Number(b.clayMiner.harvestPower||1),facing:b.clayMiner.facing||'s',position:vec(b.clayMiner.position),currentQuarryId:b.clayMiner.currentQuarry?b.clayMiner.currentQuarry.id:null,pathWaypoints:(b.clayMiner.pathWaypoints||[]).map(vec).filter(Boolean)}; }
    if(b.type==='stone_deposit'){ base.resourceType=b.resourceType||'stone'; base.maxResource=Number(b.maxResource||0); base.currentResource=Number(b.currentResource||0); }
    if(b.type==='stone_quarry' && !b.underConstruction){ base.resourceType=b.resourceType||'stone'; base.maxResource=Number(b.maxResource||0); base.currentResource=Number(b.currentResource||0); }
    if(b.type==='stone_mason_hut'&&b.stoneMason){ base.storageCapacity=Number(b.storageCapacity||0); base.lastTaskTime=Number(b.lastTaskTime||0); base.harvestResourceType=b.harvestResourceType||'stone'; base.stoneMason={state:b.stoneMason.state||'idle',stateTimer:Number(b.stoneMason.stateTimer||0),isCarrying:!!b.stoneMason.isCarrying,carryAmount:Number(b.stoneMason.carryAmount||0),harvestPower:Number(b.stoneMason.harvestPower||1),facing:b.stoneMason.facing||'s',position:vec(b.stoneMason.position),currentQuarryId:b.stoneMason.currentQuarry?b.stoneMason.currentQuarry.id:null,pathWaypoints:(b.stoneMason.pathWaypoints||[]).map(vec).filter(Boolean)}; }
    if(b.type==='copper_mine' && !b.underConstruction){
      var _cdcap = CONFIG.COPPER_DEPOSIT && CONFIG.COPPER_DEPOSIT.CAPACITY ? CONFIG.COPPER_DEPOSIT.CAPACITY : 80;
      base.lastTaskTime=Number(b.lastTaskTime||0);
      base.workerSlots=(b.workerSlots||[]).map(function(id){ return id==null?null:String(id); });
      base.copperDepositRemaining=(typeof b.copperDepositRemaining==='number'&&isFinite(b.copperDepositRemaining))?b.copperDepositRemaining:_cdcap;
      base.copperDepositMax=(typeof b.copperDepositMax==='number'&&isFinite(b.copperDepositMax))?b.copperDepositMax:_cdcap;
    }
    return base;
  }
  var tasks = Array.from(globalQueue.tasks.values()).map(function(t){
    var o={id:t.id,type:t.type,sourceId:t.sourceId,targetId:t.targetId,position:vec(t.position),priority:Number(t.priority||0),createdAt:Number(t.createdAt||0),assignedWarehouse:t.assignedWarehouse||null,status:t.status||'pending',productType:t.productType||null,lastPriorityUpdate:Number(t.lastPriorityUpdate||0),assignedWorkerId:t.assignedWorkerId||null};
    if (t.type==='deliver_build_material' && t.buildMaterialUnitsRemaining!=null && isFinite(Number(t.buildMaterialUnitsRemaining))) o.buildMaterialUnitsRemaining=Number(t.buildMaterialUnitsRemaining);
    if (t.type==='deliver_build_material' && t.buildMaterialInFlight!=null && isFinite(Number(t.buildMaterialInFlight))) o.buildMaterialInFlight=Number(t.buildMaterialInFlight);
    return o;
  });
  var assignedTasks = Array.from(globalQueue.assignedTasks.entries());
  return {version:2,savedAt:new Date().toISOString(),schema:'economic.runtime.snapshot',gameTime:Number(gameTime||0),buildings:buildings.map(serBuilding),tasks:tasks,assignedTasks:assignedTasks};
}
function simulateSnapshot(stateRawJson, catchupSeconds){
  var snapshot = JSON.parse(stateRawJson);
  __restore(snapshot);
  var totalMs = Math.max(0, Number(catchupSeconds || 0)) * 1000;
  var step = 1000;
  var simulated = 0;
  while (simulated < totalMs){
    gameTime += step;
    for (var i=0;i<buildings.length;i++){ var b=buildings[i]; if (b && typeof b.update === 'function') b.update(step); }
    for (var j=0;j<warehouses.length;j++){ warehouses[j].update(step); }
    if (gameTime % 2000 < step) { globalQueue.distributeTasks(); }
    simulated += step;
  }
  return JSON.stringify(__serialize());
}
`

func computeCatchupSeconds(now time.Time, updatedAt time.Time, maxCatchupSeconds int64) int64 {
	diff := now.Sub(updatedAt)
	if diff <= 0 {
		return 0
	}
	s := int64(diff / time.Second)
	if s > maxCatchupSeconds {
		return maxCatchupSeconds
	}
	return s
}

func durationToPgInterval(d time.Duration) string {
	seconds := int64(d / time.Second)
	return fmt.Sprintf("%d seconds", seconds)
}

func extractMetrics(stateRaw []byte) simMetrics {
	metrics := simMetrics{}
	var payload map[string]any
	if err := json.Unmarshal(stateRaw, &payload); err != nil {
		return metrics
	}

	buildingsRaw, _ := payload["buildings"].([]any)
	metrics.Buildings = len(buildingsRaw)

	for _, bAny := range buildingsRaw {
		b, ok := bAny.(map[string]any)
		if !ok {
			continue
		}

		bType, _ := b["type"].(string)
		storage, _ := b["storage"].(map[string]any)
		metrics.WoodTotal += getNumber(storage, "wood")
		metrics.PlanksTotal += getNumber(storage, "planks")

		if bType == "warehouse" {
			metrics.Warehouses++
			workersRaw, _ := b["workers"].([]any)
			metrics.WorkersTotal += len(workersRaw)
			for _, wAny := range workersRaw {
				w, ok := wAny.(map[string]any)
				if !ok {
					continue
				}
				state, _ := w["state"].(string)
				if state != "" && state != "idle" {
					metrics.WorkersMoving++
				}
			}
		}

		if bType == "lumberjack_hut" {
			metrics.LumberjacksTotal++
			lAny, ok := b["lumberjack"].(map[string]any)
			if ok {
				posAny, _ := b["position"].(map[string]any)
				ljPosAny, _ := lAny["position"].(map[string]any)
				if !samePoint(posAny, ljPosAny) {
					metrics.LumberjacksAway++
				}
			}
		}
	}

	tasksRaw, _ := payload["tasks"].([]any)
	metrics.TasksTotal = len(tasksRaw)
	return metrics
}

func samePoint(a map[string]any, b map[string]any) bool {
	ax, ay := getNumber(a, "x"), getNumber(a, "y")
	bx, by := getNumber(b, "x"), getNumber(b, "y")
	return ax == bx && ay == by
}

func getNumber(m map[string]any, key string) float64 {
	if m == nil {
		return 0
	}
	v, ok := m[key]
	if !ok {
		return 0
	}
	switch n := v.(type) {
	case float64:
		return n
	case float32:
		return float64(n)
	case int:
		return float64(n)
	case int64:
		return float64(n)
	case json.Number:
		f, _ := n.Float64()
		return f
	default:
		return 0
	}
}

func env(key string, def string) string {
	v := os.Getenv(key)
	if v == "" {
		return def
	}
	return v
}

func envInt(key string, def int) int {
	v := os.Getenv(key)
	if v == "" {
		return def
	}
	n, err := strconv.Atoi(v)
	if err != nil {
		return def
	}
	return n
}

func envDuration(key string, def time.Duration) time.Duration {
	v := os.Getenv(key)
	if v == "" {
		return def
	}
	d, err := time.ParseDuration(v)
	if err != nil {
		return def
	}
	return d
}

func envBool(key string, def bool) bool {
	v := strings.TrimSpace(strings.ToLower(os.Getenv(key)))
	if v == "" {
		return def
	}
	return v == "1" || v == "true" || v == "yes" || v == "on"
}
