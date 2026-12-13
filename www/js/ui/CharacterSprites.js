// Спрайты персонажей: 8 направлений в мировых осях; стрелка на картинке = движение на экране в изометрии (NavGrid.worldToScreen).
const FACING_WORLD_DIRS = [
    { key: 'e', vx: 1, vy: 0 },
    { key: 'se', vx: 1, vy: 1 },
    { key: 's', vx: 0, vy: 1 },
    { key: 'sw', vx: -1, vy: 1 },
    { key: 'w', vx: -1, vy: 0 },
    { key: 'nw', vx: -1, vy: -1 },
    { key: 'n', vx: 0, vy: -1 },
    { key: 'ne', vx: 1, vy: -1 }
];

/** Ключи видов: папка + префикс файла (facing добавляется как _e, _se, …) */
const CHARACTER_SPRITE_KINDS = {
    warehouse: { base: 'images/workers/worker_' },
    lumberjack: {
        sheet: {
            src: 'images/lumberjack_max.png',
            // Строка = направление (8), столбец = кадр шага (10). Размер кадра — naturalWidth/10 × naturalHeight/8.
            columns: 10,
            rows: 8,
            walkFps: 10,
            // Строка i соответствует FACING_WORLD_DIRS[i]: e, se, s, sw, w, nw, n, ne
            directionRow: null
        },
        drawWidthPx: 23,
        drawHeightPx: 23,
        fallbackBase: 'images/lumberjack/lumberjack_'
    },
    fisher: { base: 'images/lumberjack/lumberjack_' },
    hunter: { base: 'images/lumberjack/lumberjack_' },
    carpenter_shop: { base: 'images/carpenter_shop/carpenter_' },
    carpenter_shop_v2: { base: 'images/carpenter_shop/carpenter_' },
    sawmill: { base: 'images/sawmill/sawmill_' }
};

const CHARACTER_SPRITES = {};

function worldDeltaToFacingKey(dx, dy) {
    const len = Math.hypot(dx, dy);
    if (len < 1e-6) return null;
    const nx = dx / len;
    const ny = dy / len;
    let bestKey = 's';
    let bestDot = -2;
    for (let i = 0; i < FACING_WORLD_DIRS.length; i++) {
        const d = FACING_WORLD_DIRS[i];
        const dl = Math.hypot(d.vx, d.vy);
        const dot = nx * (d.vx / dl) + ny * (d.vy / dl);
        if (dot > bestDot) {
            bestDot = dot;
            bestKey = d.key;
        }
    }
    return bestKey;
}

/**
 * Унифицированное обновление facing по первому waypoint.
 * Работает для любого агента с { position, pathWaypoints, facing }.
 */
function updateFacingFromWaypoints(agent) {
    if (!agent || !agent.position || !Array.isArray(agent.pathWaypoints) || agent.pathWaypoints.length === 0) {
        return;
    }
    const wp = agent.pathWaypoints[0];
    if (!wp || !Number.isFinite(wp.x) || !Number.isFinite(wp.y)) return;
    const dx = wp.x - agent.position.x;
    const dy = wp.y - agent.position.y;
    const key = worldDeltaToFacingKey(dx, dy);
    if (key) agent.facing = key;
}

function loadCharacterSprites() {
    const jobs = [];
    Object.keys(CHARACTER_SPRITE_KINDS).forEach((kind) => {
        CHARACTER_SPRITES[kind] = {};
        const cfg = CHARACTER_SPRITE_KINDS[kind];
        const base = cfg.base || cfg.fallbackBase;
        const sheet = cfg.sheet;
        if (sheet && sheet.src) {
            jobs.push(
                new Promise((resolve) => {
                    const img = new Image();
                    img.onload = () => {
                        const iw = img.naturalWidth;
                        const ih = img.naturalHeight;
                        const columns = sheet.columns || 1;
                        const rows = sheet.rows || 1;
                        const fw =
                            sheet.frameWidth ||
                            (columns > 0 ? Math.max(1, Math.floor(iw / columns)) : 32);
                        const fh =
                            sheet.frameHeight ||
                            (rows > 0 ? Math.max(1, Math.floor(ih / rows)) : 32);
                        const directionRow = { ...(sheet.directionRow || {}) };
                        for (let i = 0; i < FACING_WORLD_DIRS.length; i++) {
                            const k = FACING_WORLD_DIRS[i].key;
                            if (!Number.isInteger(directionRow[k])) directionRow[k] = i;
                        }
                        const isMatrix = columns > 1 && rows > 1;
                        CHARACTER_SPRITES[kind].__sheet = {
                            image: img,
                            frameWidth: fw,
                            frameHeight: fh,
                            columns,
                            rows,
                            directionRow,
                            walkFps: sheet.walkFps != null ? sheet.walkFps : 1,
                            layout: isMatrix ? 'matrix' : 'strip',
                            directions:
                                sheet.directions ||
                                { n: 0, ne: 1, e: 2, se: 3, s: 4, sw: 5, w: 6, nw: 7 }
                        };
                        resolve();
                    };
                    img.onerror = () => {
                        console.warn('Спрайт-лист персонажа не найден:', kind, sheet.src);
                        resolve();
                    };
                    img.src = sheet.src;
                })
            );
        }
        FACING_WORLD_DIRS.forEach((d) => {
            jobs.push(
                new Promise((resolve) => {
                    const img = new Image();
                    img.onload = () => {
                        CHARACTER_SPRITES[kind][d.key] = img;
                        resolve();
                    };
                    img.onerror = () => {
                        console.warn('Спрайт персонажа не найден:', kind, d.key);
                        resolve();
                    };
                    if (!base) {
                        resolve();
                        return;
                    }
                    img.src = `${base}${d.key}.svg`;
                })
            );
        });
    });
    return Promise.all(jobs);
}

function getCharacterSprite(kind, facingKey, walkColumn = 0) {
    const set = CHARACTER_SPRITES[kind];
    if (!set) return null;
    const sheet = set.__sheet;
    if (sheet && sheet.image && sheet.image.complete && sheet.image.naturalWidth) {
        const dir = facingKey || 's';
        const fallbackDir = 's';
        const fw = sheet.frameWidth;
        const fh = sheet.frameHeight;
        const iw = sheet.image.naturalWidth;
        const ih = sheet.image.naturalHeight;

        if (sheet.layout === 'matrix' && sheet.columns >= 1 && sheet.rows >= 1) {
            const row =
                Number.isInteger(sheet.directionRow[dir]) ? sheet.directionRow[dir] : sheet.directionRow[fallbackDir];
            const r = Number.isInteger(row) ? row : 0;
            const maxRow = sheet.rows - 1;
            const safeRow = Math.min(Math.max(0, r), maxRow);
            const maxCol = sheet.columns - 1;
            const col = Math.min(Math.max(0, walkColumn | 0), maxCol);
            const sx = col * fw;
            const sy = safeRow * fh;
            if (sx + fw <= iw && sy + fh <= ih) {
                return {
                    image: sheet.image,
                    sx,
                    sy,
                    sw: fw,
                    sh: fh
                };
            }
        }

        const frameIndex = Number.isInteger(sheet.directions[dir])
            ? sheet.directions[dir]
            : sheet.directions[fallbackDir];
        if (Number.isInteger(frameIndex)) {
            const cols = fw > 0 ? Math.floor(iw / fw) : 0;
            const rows = fh > 0 ? Math.floor(ih / fh) : 0;
            if (cols >= 1 && rows >= 1) {
                const maxIdx = cols * rows - 1;
                let idx = frameIndex;
                if (idx < 0 || idx > maxIdx) {
                    const fb = Number.isInteger(sheet.directions[fallbackDir])
                        ? sheet.directions[fallbackDir]
                        : 0;
                    idx = fb >= 0 && fb <= maxIdx ? fb : 0;
                }
                const sx = (idx % cols) * fw;
                const sy = Math.floor(idx / cols) * fh;
                if (sx + fw <= iw && sy + fh <= ih) {
                    return {
                        image: sheet.image,
                        sx,
                        sy,
                        sw: fw,
                        sh: fh
                    };
                }
            }
        }
    }
    return set[facingKey] || set.s || null;
}

/** Базовый размер спрайта на экране при cameraScale = 1 */
const CHARACTER_SPRITE_BASE_PX = 40;

/** Вписать прямоугольник frameW×frameH в boxW×boxH с сохранением пропорций (без растяжения по осям). */
function characterSpriteDestSizeInBox(frameW, frameH, boxW, boxH) {
    if (!(frameW > 0) || !(frameH > 0)) return { w: boxW, h: boxH };
    const u = Math.min(boxW / frameW, boxH / frameH);
    return { w: frameW * u, h: frameH * u };
}

/**
 * Рисует персонажа в мировых координатах. Возвращает данные для оверлеев.
 * @param fallback {{ fillStyle?: string, radius?: number, walkPlaying?: boolean, walkAnimTime?: number, walkFps?: number, walkColumn?: number }} — кружок, если спрайт не загрузился. Для matrix-sheet: при walkPlaying колонка = кадр шага по строке, циклически 0..columns-1; walkAnimTime — своя фаза (сек), иначе фаза от performance.now().
 */
function drawCharacterSpriteAtWorld(ctx, kind, facingKey, wx, wy, fallback) {
    const toScreen =
        typeof worldToScreenWithCamera === 'function'
            ? worldToScreenWithCamera
            : (x, y) => ({ x, y });
    const pos = toScreen(wx, wy);
    const scale = typeof cameraScale !== 'undefined' ? cameraScale : 1;
    const kindCfg = CHARACTER_SPRITE_KINDS[kind] || null;
    const basePx = (kindCfg && kindCfg.drawSizePx) || CHARACTER_SPRITE_BASE_PX;
    const boxW = ((kindCfg && kindCfg.drawWidthPx) || basePx) * scale;
    const boxH = ((kindCfg && kindCfg.drawHeightPx) || basePx) * scale;

    ctx.save();
    if (typeof isometricView !== 'undefined' && isometricView) ctx.setTransform(1, 0, 0, 1, 0, 0);

    let walkCol = 0;
    const sheetMeta = CHARACTER_SPRITES[kind] && CHARACTER_SPRITES[kind].__sheet;
    if (sheetMeta && sheetMeta.layout === 'matrix' && sheetMeta.columns > 1) {
        const n = sheetMeta.columns;
        if (fallback && fallback.walkColumn != null) {
            walkCol = Math.max(0, Math.min(n - 1, Math.floor(fallback.walkColumn)));
        } else if (fallback && fallback.walkPlaying) {
            const fps =
                fallback.walkFps != null ? fallback.walkFps : sheetMeta.walkFps != null ? sheetMeta.walkFps : 1;
            const hasExplicitWalkTime =
                fallback &&
                Object.prototype.hasOwnProperty.call(fallback, 'walkAnimTime') &&
                Number.isFinite(fallback.walkAnimTime);
            const t = hasExplicitWalkTime
                ? fallback.walkAnimTime
                : typeof performance !== 'undefined'
                  ? performance.now() / 1000
                  : 0;
            walkCol = ((Math.floor(t * fps) % n) + n) % n;
        }
    }

    const img = getCharacterSprite(kind, facingKey, walkCol);
    if (img && img.image && img.image.complete && img.image.naturalWidth) {
        const preserve =
            kindCfg && kindCfg.preserveSpriteAspect !== false;
        const { w: dw, h: dh } = preserve
            ? characterSpriteDestSizeInBox(img.sw, img.sh, boxW, boxH)
            : { w: boxW, h: boxH };
        ctx.drawImage(img.image, img.sx, img.sy, img.sw, img.sh, pos.x - dw / 2, pos.y - dh / 2, dw, dh);
        ctx.restore();
        return { pos, sw: dw, sh: dh, scale, sprite: true };
    }
    if (img && img.complete && img.naturalWidth) {
        const preserve = kindCfg && kindCfg.preserveSpriteAspect !== false;
        const nw = img.naturalWidth;
        const nh = img.naturalHeight;
        const { w: dw, h: dh } = preserve
            ? characterSpriteDestSizeInBox(nw, nh, boxW, boxH)
            : { w: boxW, h: boxH };
        ctx.drawImage(img, pos.x - dw / 2, pos.y - dh / 2, dw, dh);
        ctx.restore();
        return { pos, sw: dw, sh: dh, scale, sprite: true };
    }

    const fill = (fallback && fallback.fillStyle) || '#888888';
    const r = (fallback && fallback.radius != null ? fallback.radius : 4) * scale;
    ctx.fillStyle = fill;
    ctx.beginPath();
    ctx.arc(pos.x, pos.y, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    return { pos, sw: boxW, sh: boxH, scale, sprite: false };
}

window.worldDeltaToFacingKey = worldDeltaToFacingKey;
window.worldDeltaToWorkerDirKey = worldDeltaToFacingKey;
window.updateFacingFromWaypoints = updateFacingFromWaypoints;
window.loadCharacterSprites = loadCharacterSprites;
window.loadWorkerSprites = loadCharacterSprites;
window.getCharacterSprite = getCharacterSprite;
window.getWorkerSprite = function (facingKey) {
    return getCharacterSprite('warehouse', facingKey);
};
window.CHARACTER_SPRITE_BASE_PX = CHARACTER_SPRITE_BASE_PX;
window.WORKER_SPRITE_BASE_PX = CHARACTER_SPRITE_BASE_PX;
window.drawCharacterSpriteAtWorld = drawCharacterSpriteAtWorld;
window.CHARACTER_SPRITE_KINDS = CHARACTER_SPRITE_KINDS;
