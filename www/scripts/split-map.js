#!/usr/bin/env node
/** Разбивает map.json на чанки 50x50 для ускорения загрузки */
const fs = require('fs');
const path = require('path');

const CHUNK_SIZE = 50;
const DATA_DIR = path.join(__dirname, '..', 'data');
const CHUNKS_DIR = path.join(DATA_DIR, 'chunks');
const MAP_FILE = path.join(DATA_DIR, 'map.json');
const MAP_BACKUP = path.join(DATA_DIR, 'map.full.json');

async function splitMap() {
    const data = JSON.parse(fs.readFileSync(MAP_FILE, 'utf8'));
    const { width, height, tiles } = data;
    
    if (!fs.existsSync(CHUNKS_DIR)) {
        fs.mkdirSync(CHUNKS_DIR, { recursive: true });
    }

    fs.copyFileSync(MAP_FILE, MAP_BACKUP);
    console.log('Бэкап сохранён в map.full.json');

    const chunksX = Math.ceil(width / CHUNK_SIZE);
    const chunksY = Math.ceil(height / CHUNK_SIZE);
    
    for (let cy = 0; cy < chunksY; cy++) {
        for (let cx = 0; cx < chunksX; cx++) {
            const startRow = cy * CHUNK_SIZE;
            const startCol = cx * CHUNK_SIZE;
            const chunkRows = [];
            for (let r = startRow; r < Math.min(startRow + CHUNK_SIZE, height); r++) {
                const row = tiles[r] || [];
                const chunkRow = [];
                for (let c = startCol; c < Math.min(startCol + CHUNK_SIZE, width); c++) {
                    chunkRow.push(row[c] ?? 0);
                }
                chunkRows.push(chunkRow);
            }
            const chunkData = { cx, cy, tiles: chunkRows };
            const fileName = `${cx}_${cy}.json`;
            fs.writeFileSync(path.join(CHUNKS_DIR, fileName), JSON.stringify(chunkData));
        }
    }

    const manifest = { width, height, chunkSize: CHUNK_SIZE };
    fs.writeFileSync(MAP_FILE, JSON.stringify(manifest));
    console.log(`Карта разбита на ${chunksX * chunksY} чанков (${chunksX}×${chunksY})`);
}

splitMap().catch(err => { console.error(err); process.exit(1); });
