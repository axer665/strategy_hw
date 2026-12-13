#!/usr/bin/env node
'use strict';

const fs = require('fs');
const path = require('path');

const root = path.resolve(__dirname, '..', '..');
const dataDir = path.join(root, 'www', 'data');
const mapMetaPath = path.join(dataDir, 'map.json');
const latestEditsPath = path.join(dataDir, 'map-editor', 'latest.json');
const biomesPath = path.join(dataDir, 'biomes.json');

function readJson(p) {
  return JSON.parse(fs.readFileSync(p, 'utf8'));
}

function writeJson(p, obj, pretty = false) {
  const data = pretty
    ? JSON.stringify(obj, null, 2)
    : JSON.stringify(obj);
  fs.writeFileSync(p, data, 'utf8');
}

function loadMapTiles(meta) {
  const { width, height, chunkSize } = meta;
  const tiles = Array.from({ length: height }, () => Array(width).fill(0));
  const chunksX = Math.ceil(width / chunkSize);
  const chunksY = Math.ceil(height / chunkSize);
  for (let cy = 0; cy < chunksY; cy++) {
    for (let cx = 0; cx < chunksX; cx++) {
      const cp = path.join(dataDir, 'chunks', `${cx}_${cy}.json`);
      if (!fs.existsSync(cp)) continue;
      const chunk = readJson(cp);
      const startRow = cy * chunkSize;
      const startCol = cx * chunkSize;
      for (let dr = 0; dr < chunk.tiles.length; dr++) {
        const row = startRow + dr;
        if (row >= height) break;
        const rowArr = chunk.tiles[dr] || [];
        for (let dc = 0; dc < rowArr.length; dc++) {
          const col = startCol + dc;
          if (col >= width) break;
          tiles[row][col] = rowArr[dc] === 1 ? 1 : 0;
        }
      }
    }
  }
  return tiles;
}

function saveChunks(meta, tiles) {
  const { width, height, chunkSize } = meta;
  const chunksX = Math.ceil(width / chunkSize);
  const chunksY = Math.ceil(height / chunkSize);
  for (let cy = 0; cy < chunksY; cy++) {
    for (let cx = 0; cx < chunksX; cx++) {
      const startRow = cy * chunkSize;
      const startCol = cx * chunkSize;
      const outTiles = [];
      for (let dr = 0; dr < chunkSize; dr++) {
        const row = startRow + dr;
        if (row >= height) break;
        const rowOut = [];
        for (let dc = 0; dc < chunkSize; dc++) {
          const col = startCol + dc;
          if (col >= width) break;
          rowOut.push(tiles[row][col] === 1 ? 1 : 0);
        }
        outTiles.push(rowOut);
      }
      const out = { cx, cy, tiles: outTiles };
      const cp = path.join(dataDir, 'chunks', `${cx}_${cy}.json`);
      writeJson(cp, out, false);
    }
  }
}

function main() {
  if (!fs.existsSync(latestEditsPath)) {
    console.error('No latest editor file:', latestEditsPath);
    process.exit(1);
  }
  const meta = readJson(mapMetaPath);
  const env = readJson(latestEditsPath);
  const edits = env.mapEdits || {};
  const tileChanges = Array.isArray(edits.tileChanges) ? edits.tileChanges : [];
  const biomeChanges = Array.isArray(edits.biomeChanges) ? edits.biomeChanges : [];

  const tiles = loadMapTiles(meta);
  for (const ch of tileChanges) {
    const c = Number(ch.col);
    const r = Number(ch.row);
    if (!Number.isInteger(c) || !Number.isInteger(r)) continue;
    if (c < 0 || r < 0 || c >= meta.width || r >= meta.height) continue;
    tiles[r][c] = Number(ch.value) === 1 ? 1 : 0;
  }
  saveChunks(meta, tiles);

  let biomes = { width: meta.width, height: meta.height, biomeByCell: {}, counts: {} };
  if (fs.existsSync(biomesPath)) {
    biomes = readJson(biomesPath);
    biomes.biomeByCell = biomes.biomeByCell || {};
  }
  for (const ch of biomeChanges) {
    const c = Number(ch.col);
    const r = Number(ch.row);
    if (!Number.isInteger(c) || !Number.isInteger(r)) continue;
    if (c < 0 || r < 0 || c >= meta.width || r >= meta.height) continue;
    const key = `${c},${r}`;
    const biome = ch.biome || null;
    if (biome === null) delete biomes.biomeByCell[key];
    else biomes.biomeByCell[key] = String(biome);
  }

  // keep biomeByCell only on land tiles
  for (const key of Object.keys(biomes.biomeByCell)) {
    const [cStr, rStr] = key.split(',');
    const c = Number(cStr);
    const r = Number(rStr);
    if (!Number.isInteger(c) || !Number.isInteger(r) || c < 0 || r < 0 || c >= meta.width || r >= meta.height) {
      delete biomes.biomeByCell[key];
      continue;
    }
    if (tiles[r][c] !== 1 && biomes.biomeByCell[key] !== 'water') {
      delete biomes.biomeByCell[key];
    }
  }

  const counts = { mountain: 0, forest: 0, water: 0, beach: 0 };
  for (const biome of Object.values(biomes.biomeByCell)) {
    if (counts[biome] != null) counts[biome] += 1;
  }
  biomes.width = meta.width;
  biomes.height = meta.height;
  biomes.counts = counts;
  writeJson(biomesPath, biomes, false);

  console.log('Applied edits.');
  console.log('Tile changes:', tileChanges.length);
  console.log('Biome changes:', biomeChanges.length);
}

main();

