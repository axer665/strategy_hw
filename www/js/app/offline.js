function showOfflinePanel() {
    document.getElementById('offlinePanel').style.display = 'block';
    updateOfflineTimerDisplay();
}

window.runOfflineCatchUpSeconds = function runOfflineCatchUpSeconds(seconds) {
    const totalSeconds = Number(seconds);
    if (!Number.isFinite(totalSeconds) || totalSeconds <= 0) {
        return Promise.resolve(0);
    }

    const totalMs = Math.floor(totalSeconds * 1000);
    const step = 1000;
    const stepsPerChunk = 50;
    let simulatedMs = 0;
    const previousOfflineFlag = isOfflineSimulationRunning;
    isOfflineSimulationRunning = true;

    return new Promise((resolve) => {
        function tick() {
            let processed = 0;

            while (simulatedMs < totalMs && processed < stepsPerChunk) {
                gameTime += step;

                for (let i = 0; i < buildings.length; i++) {
                    const building = buildings[i];
                    if (building.update) {
                        building.update(step);
                    }
                }

                for (let i = 0; i < warehouses.length; i++) {
                    const w = warehouses[i];
                    if (w && typeof w.update === 'function') w.update(step);
                }

                if (typeof reconcileConstructionMaterialTasks === 'function') {
                    reconcileConstructionMaterialTasks();
                }
                if (typeof finalizeCompletedConstructionSites === 'function') {
                    finalizeCompletedConstructionSites();
                }

                if (gameTime % 2000 < step) {
                    globalQueue.distributeTasks();
                }

                simulatedMs += step;
                processed += 1;
            }

            if (simulatedMs < totalMs) {
                setTimeout(tick, 0);
                return;
            }

            isOfflineSimulationRunning = previousOfflineFlag;
            resolve(Math.floor(simulatedMs / 1000));
        }

        tick();
    });
};

function hideOfflinePanel() {
    document.getElementById('offlinePanel').style.display = 'none';
    document.getElementById('offlineResults').style.display = 'none';
}

function selectOfflineTime(seconds, evt) {
    selectedOfflineTime = seconds;
    updateOfflineTimerDisplay();

    // Убираем выделение со всех опций
    document.querySelectorAll('.offline-option').forEach(option => {
        option.classList.remove('selected');
    });

    // Добавляем выделение к выбранной опции
    if (evt && evt.target) evt.target.classList.add('selected');
}

function selectCustomTime() {
    const customTime = parseInt(document.getElementById('customTime').value);
    if (customTime >= 60 && customTime <= 86400) {
        selectedOfflineTime = customTime;
        updateOfflineTimerDisplay();
    } else {
        alert('Пожалуйста, введите время от 60 до 86400 секунд');
    }
}

function updateOfflineTimerDisplay() {
    const hours = Math.floor(selectedOfflineTime / 3600);
    const minutes = Math.floor((selectedOfflineTime % 3600) / 60);
    const seconds = selectedOfflineTime % 60;

    document.getElementById('offlineTimer').textContent =
        `${hours.toString().padStart(2, '0')}:${minutes.toString().padStart(2, '0')}:${seconds.toString().padStart(2, '0')}`;
}

function startOfflineSimulation() {
    if (selectedOfflineTime <= 0) {
        alert('Пожалуйста, выберите время симуляции');
        return;
    }

    console.log(`🚀 Запуск оффлайн-симуляции на ${selectedOfflineTime} секунд...`);

    // Сохраняем текущее состояние игры
    saveGameState();
    originalGameTime = gameTime;

    isOfflineSimulationRunning = true;
    offlineSimulationTime = selectedOfflineTime;

    // Скрываем панель выбора и показываем прогресс
    document.getElementById('offlineResults').style.display = 'block';
    document.getElementById('offlineResultsContent').innerHTML =
        '<div style="color: #4CAF50;">⏳ Выполняется симуляция... Пожалуйста, подождите.</div>';

    // Запускаем симуляцию
    simulateOfflineProgress();
}

function saveGameState() {
    simulationStartState = {
        gameTime: gameTime,
        initialResources: calculateTotalResources(),
        buildingsData: buildings.map(building => ({
            id: building.id,
            type: building.type,
            position: { x: building.position.x, y: building.position.y },
            storage: {...building.storage},
            ...((building.type === 'lumberjack_hut' || building.type === 'oak_lumberjack_hut' || building.type === 'drovosek_hut' || building.type === 'lumberjack_hut_oak') && {
                storageCapacity: building.storageCapacity,
                lastTaskTime: building.lastTaskTime
            }),
            ...(building.type === 'warehouse' && {
                capacities: building.capacities,
                taskQueueLength: building.taskQueue.length,
                workersCount: building.workers.length
            }),
            ...(building.type === 'sawmill' && {
                lastWoodRequestTime: building.lastWoodRequestTime,
                lastPlankCollectTime: building.lastPlankCollectTime
            }),
            ...(building.type === 'mill' && {
                lastWheatRequestTime: building.lastWheatRequestTime,
                lastFlourCollectTime: building.lastFlourCollectTime
            }),
            ...(building.type === 'bakery' && {
                lastFlourRequestTime: building.lastFlourRequestTime,
                lastWaterRequestTime: building.lastWaterRequestTime,
                lastBreadCollectTime: building.lastBreadCollectTime
            }),
            ...(building.type === 'charcoal_burner_hut' && {
                lastWoodRequestTime: building.lastWoodRequestTime,
                lastCoalCollectTime: building.lastCoalCollectTime
            }),
            ...(building.type === 'copper_smeltery' && {
                lastCopperRequestTime: building.lastCopperRequestTime,
                lastCoalRequestTime: building.lastCoalRequestTime,
                lastIngotCollectTime: building.lastIngotCollectTime
            }),
            ...(building.type === 'tin_smeltery' && {
                lastTinRequestTime: building.lastTinRequestTime,
                lastCoalRequestTime: building.lastCoalRequestTime,
                lastIngotCollectTime: building.lastIngotCollectTime
            }),
            ...(building.type === 'bronze_smeltery' && {
                lastTinIngotRequestTime: building.lastTinIngotRequestTime,
                lastCopperIngotRequestTime: building.lastCopperIngotRequestTime,
                lastCoalRequestTime: building.lastCoalRequestTime,
                lastIngotCollectTime: building.lastIngotCollectTime
            }),
            ...(building.type === 'boilermaker_hut' && {
                lastTinIngotRequestTime: building.lastTinIngotRequestTime,
                lastCopperIngotRequestTime: building.lastCopperIngotRequestTime,
                lastCoalRequestTime: building.lastCoalRequestTime,
                lastToolsCollectTime: building.lastToolsCollectTime
            }),
            ...(building.type === 'pig_farm' && {
                lastWheatRequestTime: building.lastWheatRequestTime,
                lastWaterRequestTime: building.lastWaterRequestTime,
                lastPigCollectTime: building.lastPigCollectTime
            }),
            ...(building.type === 'butcher_shop' && {
                lastPigRequestTime: building.lastPigRequestTime,
                lastMeatCollectTime: building.lastMeatCollectTime,
                lastHidesCollectTime: building.lastHidesCollectTime
            }),
            ...(building.type === 'sausage_factory' && {
                lastMeatRequestTime: building.lastMeatRequestTime,
                lastSausageCollectTime: building.lastSausageCollectTime
            }),
            ...(building.type === 'tannery' && {
                lastHidesRequestTime: building.lastHidesRequestTime,
                lastLeatherCollectTime: building.lastLeatherCollectTime
            }),
            ...(building.type === 'flax_workshop' && {
                lastFlaxCollectTime: building.lastFlaxCollectTime
            }),
            ...(building.type === 'spinning_workshop' && {
                lastFlaxRequestTime: building.lastFlaxRequestTime,
                lastLinenThreadCollectTime: building.lastLinenThreadCollectTime
            }),
            ...(building.type === 'paper_factory' && {
                lastWoodRequestTime: building.lastWoodRequestTime,
                lastPaperCollectTime: building.lastPaperCollectTime
            }),
            ...(building.type === 'book_workshop' && {
                lastPaperRequestTime: building.lastPaperRequestTime,
                lastWorkToolsRequestTime: building.lastWorkToolsRequestTime
            }),
            ...(building.type === 'armor_workshop' && {
                lastLeatherRequestTime: building.lastLeatherRequestTime,
                lastLinenThreadRequestTime: building.lastLinenThreadRequestTime,
                lastWorkToolsRequestTime: building.lastWorkToolsRequestTime
            }),
            ...(building.type === 'bronze_forge' && {
                lastBronzeIngotRequestTime: building.lastBronzeIngotRequestTime,
                lastCoalRequestTime: building.lastCoalRequestTime,
                lastBlankCollectTime: building.lastBlankCollectTime
            }),
            ...(building.type === 'bronze_weapons_workshop' && {
                lastWoodRequestTime: building.lastWoodRequestTime,
                lastLeatherRequestTime: building.lastLeatherRequestTime,
                lastLinenThreadRequestTime: building.lastLinenThreadRequestTime,
                lastBronzeBlankRequestTime: building.lastBronzeBlankRequestTime
            }),
            ...((building.type === 'carpenter_shop' || building.type === 'carpenter_shop_v2') && {
                lastWoodRequestTime: building.lastWoodRequestTime,
                lastPlankRequestTime: building.lastPlankRequestTime,
                lastProductRequestTime: building.lastProductRequestTime
            }),
            ...(building.type === 'pottery_shop' && {
                lastClayRequestTime: building.lastClayRequestTime,
                lastProductRequestTime: building.lastProductRequestTime
            })
        })),
        globalQueueData: globalQueue ? {
            taskCount: globalQueue.getTaskCount(),
            pendingTaskCount: globalQueue.getPendingTaskCount(),
            assignedTaskCount: globalQueue.getAssignedTaskCount(),
            inProgressTaskCount: globalQueue.getInProgressTaskCount()
        } : null
    };
}

function calculateTotalResources() {
    let totalWood = 0;
    let totalSand = 0;
    let totalClay = 0;
    let totalStone = 0;
    let totalPlanks = 0;
    let totalTables = 0;
    let totalChairs = 0;
    let totalStools = 0;
    let totalRoofTiles = 0;
    let totalClayWares = 0;

    buildings.forEach(building => {
        totalWood += building.getResourceAmount('wood') || 0;
        totalSand += building.getResourceAmount('sand') || 0;
        totalClay += building.getResourceAmount('clay') || 0;
        totalStone += building.getResourceAmount('stone') || 0;
        totalPlanks += building.getResourceAmount('planks') || 0;
        totalTables += building.getResourceAmount('tables') || 0;
        totalChairs += building.getResourceAmount('chairs') || 0;
        totalStools += building.getResourceAmount('stools') || 0;
        totalRoofTiles += building.getResourceAmount('roof_tiles') || 0;
        totalClayWares += building.getResourceAmount('clay_wares') || 0;
    });
    warehouses.forEach(warehouse => {
        totalSand += warehouse.getResourceAmount('sand') || 0;
        totalClay += warehouse.getResourceAmount('clay') || 0;
        totalStone += warehouse.getResourceAmount('stone') || 0;
        totalRoofTiles += warehouse.getResourceAmount('roof_tiles') || 0;
        totalClayWares += warehouse.getResourceAmount('clay_wares') || 0;
    });

    return {
        totalWood,
        totalSand,
        totalClay,
        totalStone,
        totalPlanks,
        totalTables,
        totalChairs,
        totalStools,
        totalRoofTiles,
        totalClayWares
    };
}

function simulateOfflineProgress() {
    const startTime = Date.now();
    let simulatedTime = 0;
    const step = 1000;

    console.log(`🎯 Запуск симуляции с полной точностью: ${offlineSimulationTime} секунд`);

    // Отключаем консольные логи для производительности
    const originalConsoleLog = console.log;
    const originalConsoleWarn = console.warn;

    console.log = function() {};
    console.warn = function() {};

    let lastProgressUpdate = 0;
    let stepsCompleted = 0;

    function simulationStep() {
        if (simulatedTime >= offlineSimulationTime * 1000) {
            // Восстанавливаем консоль
            console.log = originalConsoleLog;
            console.warn = originalConsoleWarn;

            console.log(`✅ Симуляция завершена! Выполнено ${stepsCompleted} шагов`);
            completeOfflineSimulation();
            return;
        }

        // Выполняем полный шаг симуляции
        gameTime += step;
        stepsCompleted++;

        // Обновляем все здания
        for (let i = 0; i < buildings.length; i++) {
            const building = buildings[i];
            if (building.update) {
                building.update(step);
            }
        }

        // Обновляем все склады
        for (let i = 0; i < warehouses.length; i++) {
            const warehouse = warehouses[i];
            if (warehouse && typeof warehouse.update === 'function') warehouse.update(step);
        }

        if (typeof reconcileConstructionMaterialTasks === 'function') {
            reconcileConstructionMaterialTasks();
        }
        if (typeof finalizeCompletedConstructionSites === 'function') {
            finalizeCompletedConstructionSites();
        }

        // Распределяем задачи
        if (gameTime % 2000 < step) {
            globalQueue.distributeTasks();
        }

        simulatedTime += step;

        // Обновление прогресса
        const currentTime = Date.now();
        if (currentTime - lastProgressUpdate > 1000) {
            const progress = (simulatedTime / (offlineSimulationTime * 1000)) * 100;
            const elapsedRealTime = (currentTime - startTime) / 1000;
            const speed = (simulatedTime / 1000) / elapsedRealTime;

            document.getElementById('offlineResultsContent').innerHTML =
                `<div style="color: #4CAF50;">
                ⏳ Прогресс: ${progress.toFixed(1)}%<br>
                🕐 Прошло: ${formatTime(elapsedRealTime)}<br>
                ⚡ Скорость: ${speed.toFixed(1)}x<br>
                📊 Шагов: ${stepsCompleted}
            </div>`;

            lastProgressUpdate = currentTime;
        }

        setTimeout(simulationStep, 0);
    }

    simulationStep();
}

function formatTime(seconds) {
    const hours = Math.floor(seconds / 3600);
    const minutes = Math.floor((seconds % 3600) / 60);
    const secs = Math.floor(seconds % 60);
    return `${hours.toString().padStart(2, '0')}:${minutes.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
}

function completeOfflineSimulation() {
    isOfflineSimulationRunning = false;

    // Рассчитываем результаты
    const finalResources = calculateTotalResources();
    const initialResources = simulationStartState.initialResources;

    const results = {
        woodGained: finalResources.totalWood - initialResources.totalWood,
        sandGained: finalResources.totalSand - (initialResources.totalSand || 0),
        clayGained: finalResources.totalClay - (initialResources.totalClay || 0),
        stoneGained: finalResources.totalStone - (initialResources.totalStone || 0),
        planksGained: finalResources.totalPlanks - initialResources.totalPlanks,
        tablesGained: finalResources.totalTables - initialResources.totalTables,
        chairsGained: finalResources.totalChairs - initialResources.totalChairs,
        stoolsGained: finalResources.totalStools - initialResources.totalStools,
        simulatedTime: selectedOfflineTime
    };

    console.log('✅ Оффлайн-симуляция завершена!', results);

    // Показываем результаты
    showOfflineResults(results);

    // Обновляем UI (счётчики задаёт initGame → window.updateUI)
    if (typeof window.updateUI === 'function') window.updateUI();
    updateQueueInfo();
    updateWarehouseInfo();
}

function showOfflineResults(results) {
    const currentResources = calculateTotalResources();

    let resultsHTML = `
        <div style="color: #4CAF50; margin-bottom: 15px;">
            ✅ Симуляция завершена! Просимулировано: ${formatTime(results.simulatedTime)}
        </div>
        <div class="offline-result-item">
            🌳 Дерево: <strong>+${results.woodGained}</strong> (всего: ${currentResources.totalWood})
        </div>
        <div class="offline-result-item">
            Песок: <strong>+${results.sandGained}</strong> (всего: ${currentResources.totalSand})
        </div>
        <div class="offline-result-item">
            Глина: <strong>+${results.clayGained}</strong> (всего: ${currentResources.totalClay})
        </div>
        <div class="offline-result-item">
            Камень (блоки): <strong>+${results.stoneGained}</strong> (всего: ${currentResources.totalStone})
        </div>
        <div class="offline-result-item">
            📦 Доски: <strong>+${results.planksGained}</strong> (всего: ${currentResources.totalPlanks})
        </div>
        <div class="offline-result-item">
            🪑 Столы: <strong>+${results.tablesGained}</strong> (всего: ${currentResources.totalTables})
        </div>
        <div class="offline-result-item">
            🪑 Стулья: <strong>+${results.chairsGained}</strong> (всего: ${currentResources.totalChairs})
        </div>
        <div class="offline-result-item">
            🪑 Табуреты: <strong>+${results.stoolsGained}</strong> (всего: ${currentResources.totalStools})
        </div>
        <div style="margin-top: 15px;">
            <button onclick="hideOfflinePanel()" style="background-color: #4CAF50;">Продолжить игру</button>
        </div>
    `;

    document.getElementById('offlineResultsContent').innerHTML = resultsHTML;
}
