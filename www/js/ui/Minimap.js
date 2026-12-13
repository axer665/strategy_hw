// Миниатюра карты в углу экрана (экранные координаты, после resetViewTransform).
(function () {
    const MARGIN = 10;
    const MAX_W = 240;
    const MAX_H = 200;
    const PAD = 4;
    const ISO_OX = 500;
    const ISO_OY = 150;

    /** Растр тайлов рисуется один раз — перерисовка тысяч fillRect каждый кадр сильно грузила CPU */
    let tilesRasterCache = null;
    let tilesRasterKey = '';

    const BUILDING_DOT = {
        forest: '#2e7d32',
        oak_forest: '#5d4037',
        fish_school: '#0288d1',
        well: '#0277bd',
        fisher_hut: '#01579b',
        wild_animals: '#6d4c41',
        hunter_hut: '#4e342e',
        sand_deposit: '#c9a86c',
        sand_quarry: '#a67c2d',
        sand_digger_hut: '#8d6e42',
        clay_deposit: '#a0522d',
        clay_quarry: '#8b4513',
        clay_miner_hut: '#6d4320',
        stone_deposit: '#757575',
        stone_quarry: '#546e7a',
        stone_mason_hut: '#455a64',
        copper_deposit: '#cd7f32',
        copper_mine: '#8d5520',
        tin_deposit: '#90a4ae',
        tin_mine: '#607d8b',
        residential_house: '#546e7a',
        lumberjack_hut: '#6d4c41',
        oak_lumberjack_hut: '#5d4037',
        drovosek_hut: '#5d4037',
        forester_hut: '#1b5e20',
        forester_hut_oak: '#33691e',
        wheat_field: '#c9a227',
        farm: '#6B8E23',
        mill: '#D4A574',
        bakery: '#C4A574',
        charcoal_burner_hut: '#424242',
        copper_smeltery: '#b87333',
        tin_smeltery: '#90a4ae',
        bronze_smeltery: '#8d6e63',
        boilermaker_hut: '#546e7a',
        pig_farm: '#c48a6a',
        butcher_shop: '#8d4a4a',
        sausage_factory: '#a05252',
        tannery: '#8d6e4a',
        flax_workshop: '#6a8fa8',
        spinning_workshop: '#7a9eb5',
        paper_factory: '#e8dcc8',
        book_workshop: '#8b7355',
        armor_workshop: '#6b5b4f',
        bronze_forge: '#7a5c42',
        bronze_weapons_workshop: '#b87333',
        flax_field: '#7eb8c9',
        sawmill: '#8d6e63',
        carpenter_shop: '#ef6c00',
        carpenter_shop_v2: '#e65100',
        pottery_shop: '#bf360c',
        universal_workshop: '#6a4f2b',
        tavern: '#5d4037',
        specialists_hall: '#4e342e',
        warehouse: '#1976d2'
    };

    function viewportWorldAABB(canvasW, canvasH) {
        const scale = typeof cameraScale !== 'undefined' ? cameraScale : 1;
        const cx = canvasW / 2;
        const cy = canvasH / 2;
        function toWorld(sx, sy) {
            const ux = scale !== 1 ? cx + (sx - cx) / scale : sx;
            const uy = scale !== 1 ? cy + (sy - cy) / scale : sy;
            if (typeof isometricView === 'undefined' || !isometricView) {
                return { x: ux + cameraX, y: uy + cameraY };
            }
            const viewX = ux + 2 * uy - ISO_OX - 2 * ISO_OY;
            const viewY = -ux + 2 * uy + ISO_OX - 2 * ISO_OY;
            return { x: viewX + cameraX, y: viewY + cameraY };
        }
        const pts = [
            toWorld(0, 0),
            toWorld(canvasW, 0),
            toWorld(0, canvasH),
            toWorld(canvasW, canvasH)
        ];
        let minX = Infinity;
        let maxX = -Infinity;
        let minY = Infinity;
        let maxY = -Infinity;
        for (let i = 0; i < pts.length; i++) {
            const p = pts[i];
            minX = Math.min(minX, p.x);
            maxX = Math.max(maxX, p.x);
            minY = Math.min(minY, p.y);
            maxY = Math.max(maxY, p.y);
        }
        return { minX, maxX, minY, maxY };
    }

    function getTilesRasterCanvas(mw, mh) {
        const wInt = Math.max(2, Math.ceil(mw));
        const hInt = Math.max(2, Math.ceil(mh));
        const key =
            (typeof mapWidth !== 'undefined' ? mapWidth : 0) +
            ':' +
            (typeof mapHeight !== 'undefined' ? mapHeight : 0) +
            ':' +
            wInt +
            'x' +
            hInt;
        if (tilesRasterCache && tilesRasterKey === key) return tilesRasterCache;

        const c = document.createElement('canvas');
        c.width = wInt;
        c.height = hInt;
        const cctx = c.getContext('2d');
        if (!cctx || typeof mapWidth === 'undefined') return null;

        const tileW = wInt / mapWidth;
        const tileH = hInt / mapHeight;
        const tw = Math.max(1, tileW);
        const th = Math.max(1, tileH);

        for (let row = 0; row < mapHeight; row++) {
            for (let col = 0; col < mapWidth; col++) {
                const land =
                    typeof isMapTileValid === 'function'
                        ? isMapTileValid(col, row)
                        : typeof getMapTile === 'function' && getMapTile(col, row) === 1;
                cctx.fillStyle = land ? '#2a4a32' : '#0f1822';
                cctx.fillRect(col * tileW, row * tileH, tw, th);
            }
        }

        tilesRasterCache = c;
        tilesRasterKey = key;
        return c;
    }

    function invalidateMinimapCache() {
        tilesRasterCache = null;
        tilesRasterKey = '';
    }

    function drawMinimap(ctx) {
        if (typeof mapTiles === 'undefined' || !mapTiles || typeof mapWidth === 'undefined') return;

        const canvasW = ctx.canvas.width;
        const canvasH = ctx.canvas.height;
        const CELL = typeof NAV_CELL !== 'undefined' ? NAV_CELL : 25;
        const worldW = mapWidth * CELL;
        const worldH = mapHeight * CELL;
        if (worldW <= 0 || worldH <= 0) return;

        const aspect = worldW / worldH;
        let mw = MAX_W;
        let mh = MAX_H;
        if (aspect > mw / mh) mh = mw / aspect;
        else mw = mh * aspect;

        const x0 = canvasW - MARGIN - mw - PAD * 2;
        const y0 = canvasH - MARGIN - mh - PAD * 2 - 18;
        const tx0 = x0 + PAD;
        const ty0 = y0 + PAD + 14;

        ctx.save();
        ctx.fillStyle = 'rgba(12, 18, 24, 0.88)';
        ctx.fillRect(x0, y0, mw + PAD * 2, mh + PAD * 2 + 14);
        ctx.strokeStyle = 'rgba(120, 160, 200, 0.55)';
        ctx.lineWidth = 1;
        ctx.strokeRect(x0 + 0.5, y0 + 0.5, mw + PAD * 2 - 1, mh + PAD * 2 + 14 - 1);

        ctx.fillStyle = 'rgba(200, 210, 220, 0.9)';
        ctx.font = '11px Arial, sans-serif';
        ctx.textAlign = 'left';
        ctx.fillText('Карта', tx0, y0 + 11);

        const tileRaster = getTilesRasterCanvas(mw, mh);
        if (tileRaster) {
            ctx.imageSmoothingEnabled = false;
            ctx.drawImage(tileRaster, tx0, ty0, mw, mh);
        }

        if (typeof buildings !== 'undefined' && buildings.length) {
            for (let i = 0; i < buildings.length; i++) {
                const b = buildings[i];
                const c = BUILDING_DOT[b.type] || '#90a4ae';
                const px = tx0 + (b.position.x / worldW) * mw;
                const py = ty0 + (b.position.y / worldH) * mh;
                ctx.fillStyle = c;
                ctx.fillRect(px - 1.5, py - 1.5, 3, 3);
            }
        }

        if (typeof warehouses !== 'undefined') {
            for (let w = 0; w < warehouses.length; w++) {
                const wh = warehouses[w];
                if (!wh.workers) continue;
                for (let j = 0; j < wh.workers.length; j++) {
                    const unit = wh.workers[j];
                    const px = tx0 + (unit.position.x / worldW) * mw;
                    const py = ty0 + (unit.position.y / worldH) * mh;
                    ctx.fillStyle = '#fff59d';
                    ctx.fillRect(px - 1, py - 1, 2, 2);
                }
            }
        }

        if (typeof buildings !== 'undefined') {
            for (let i = 0; i < buildings.length; i++) {
                const b = buildings[i];
                if (!b.lumberjack) continue;
                const lj = b.lumberjack;
                const px = tx0 + (lj.position.x / worldW) * mw;
                const py = ty0 + (lj.position.y / worldH) * mh;
                ctx.fillStyle = '#ffb74d';
                ctx.fillRect(px - 1, py - 1, 2, 2);
            }
            for (let i = 0; i < buildings.length; i++) {
                const b = buildings[i];
                if (!b.farmer) continue;
                const fr = b.farmer;
                const px = tx0 + (fr.position.x / worldW) * mw;
                const py = ty0 + (fr.position.y / worldH) * mh;
                ctx.fillStyle = '#dce775';
                ctx.fillRect(px - 1, py - 1, 2, 2);
            }
        }

        const vb = viewportWorldAABB(canvasW, canvasH);
        const vx0 = tx0 + (vb.minX / worldW) * mw;
        const vy0 = ty0 + (vb.minY / worldH) * mh;
        const vx1 = tx0 + (vb.maxX / worldW) * mw;
        const vy1 = ty0 + (vb.maxY / worldH) * mh;
        const rx = Math.min(vx0, vx1);
        const ry = Math.min(vy0, vy1);
        const rw = Math.max(2, Math.abs(vx1 - vx0));
        const rh = Math.max(2, Math.abs(vy1 - vy0));

        ctx.strokeStyle = 'rgba(255, 245, 180, 0.95)';
        ctx.lineWidth = 1.5;
        ctx.setLineDash([3, 3]);
        ctx.strokeRect(rx + 0.5, ry + 0.5, rw - 1, rh - 1);
        ctx.setLineDash([]);

        ctx.restore();
    }

    window.drawMinimap = drawMinimap;
    window.invalidateMinimapCache = invalidateMinimapCache;
})();
