#!/usr/bin/env python3
"""
Изометрический PNG: цвета и подписи легенды — из data/map-biome-palette.json
(тот же файл, что подхватывает MapData.js при loadMap).

По умолчанию поверх чанков + biomes.json накладываются правки map-editor
(tileChanges, biomeChanges), см. --edits / --no-edits.

Размеры в подписи — только суша (тайл == 1): охват ромбов суши в px на изо-проекции.
"""
import argparse
import json
import math
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parents[1]
DATA = ROOT / "data"
PALETTE_PATH = DATA / "map-biome-palette.json"
DEFAULT_EDITS = DATA / "map-editor" / "edits-20260425-203405.json"
DEFAULT_OUT = ROOT / "images" / "iso-map-from-edits.png"

NAV_CELL = 25
ISO_OFFSET_X = 500
ISO_OFFSET_Y = 150
PAD = 8
LEGEND_W = 200
CAPTION_H = 52

RESOURCE_BIOMES = frozenset({
    "fish_school", "wild_animals", "sand_deposit", "clay_deposit",
    "stone_deposit", "copper_deposit",
})


def world_to_screen(wx, wy):
    return (
        (wx - wy) / 2 + ISO_OFFSET_X,
        (wx + wy) / 4 + ISO_OFFSET_Y,
    )


def hex_to_rgb(h):
    h = str(h).strip().lstrip("#")
    return tuple(int(h[i : i + 2], 16) for i in (0, 2, 4))


def load_palette():
    data = json.loads(PALETTE_PATH.read_text(encoding="utf-8"))
    rgb = {k: hex_to_rgb(v) for k, v in data.items() if isinstance(v, str) and v.startswith("#")}
    order = data.get("legendOrder") or [
        "water", "forest", "mountain", "beach", "clay", "stone", "land", "void",
    ]
    labels = data.get("legendLabels") or {}
    return rgb, order, labels


def load_map():
    meta = json.loads((DATA / "map.json").read_text(encoding="utf-8"))
    w, h = meta["width"], meta["height"]
    chunk_size = meta.get("chunkSize")
    tiles = []
    if chunk_size:
        cx_n = math.ceil(w / chunk_size)
        cy_n = math.ceil(h / chunk_size)
        for r in range(h):
            tiles.append([0] * w)
        for cy in range(cy_n):
            for cx in range(cx_n):
                path = DATA / "chunks" / f"{cx}_{cy}.json"
                chunk = json.loads(path.read_text(encoding="utf-8"))
                sr, sc = chunk["cy"] * chunk_size, chunk["cx"] * chunk_size
                for dr, row in enumerate(chunk["tiles"]):
                    r = sr + dr
                    if r >= h:
                        continue
                    for dc, val in enumerate(row):
                        c = sc + dc
                        if c < w:
                            tiles[r][c] = val
    else:
        tiles = meta["tiles"]

    biome_by = {}
    bio_path = DATA / "biomes.json"
    if bio_path.exists():
        bj = json.loads(bio_path.read_text(encoding="utf-8"))
        biome_by = bj.get("biomeByCell") or {}
    return tiles, w, h, biome_by


def apply_map_edits(tiles, biome_by, edits_path: Path) -> None:
    """Накладывает mapEdits из JSON редактора (как в getMapEditPayload)."""
    raw = json.loads(edits_path.read_text(encoding="utf-8"))
    me = raw.get("mapEdits") or raw
    for ch in me.get("tileChanges") or []:
        r, c = int(ch["row"]), int(ch["col"])
        v = int(ch["value"])
        if 0 <= r < len(tiles) and 0 <= c < len(tiles[r]):
            tiles[r][c] = v
    for ch in me.get("biomeChanges") or []:
        r, c = int(ch["row"]), int(ch["col"])
        key = f"{c},{r}"
        b = ch.get("biome")
        if b is None or b == "":
            biome_by.pop(key, None)
        else:
            biome_by[key] = str(b)


def effective_biome(biome_by, col, row):
    key = f"{col},{row}"
    b = biome_by.get(key)
    if not b:
        return None
    if b in RESOURCE_BIOMES:
        return None
    return b


def is_plain_land_grass_cell(tile, biome, biome_by):
    if tile != 1:
        return False
    if biome == "water":
        return False
    if biome_by:
        if biome in ("forest", "mountain", "beach", "clay", "stone"):
            return False
    return True


def fill_for_cell(tile, biome, biome_by, rgb):
    if biome == "water":
        return rgb["water"]
    if tile != 1:
        return rgb["void"]
    if not is_plain_land_grass_cell(tile, biome, biome_by):
        if biome == "forest":
            return rgb["forest"]
        if biome == "mountain":
            return rgb["mountain"]
        if biome == "beach":
            return rgb["beach"]
        if biome == "clay":
            return rgb["clay"]
        if biome == "stone":
            return rgb["stone"]
    return rgb["land"]


def should_draw(tile, biome):
    if biome == "water":
        return True
    return tile == 1


def corners(col, row):
    x0, y0 = col * NAV_CELL, row * NAV_CELL
    x1, y1 = x0 + NAV_CELL, y0 + NAV_CELL
    return [
        world_to_screen(x0, y0),
        world_to_screen(x1, y0),
        world_to_screen(x1, y1),
        world_to_screen(x0, y1),
    ]


def land_grid_bounds(tiles, mw, mh):
    """Как getMapContentBounds: прямоугольник по клеткам суши (tile==1)."""
    min_c, max_c = mw, -1
    min_r, max_r = mh, -1
    for r in range(mh):
        for c in range(mw):
            if tiles[r][c] == 1:
                min_c = min(min_c, c)
                max_c = max(max_c, c)
                min_r = min(min_r, r)
                max_r = max(max_r, r)
    if max_c < min_c:
        return None
    return min_c, max_c, min_r, max_r


def iso_px_span_world_rect(min_c, max_c, min_r, max_r):
    """Охват в экранных px четырёх углов мирового прямоугольника суши (целые мир. координаты)."""
    x0 = min_c * NAV_CELL
    y0 = min_r * NAV_CELL
    x1 = (max_c + 1) * NAV_CELL
    y1 = (max_r + 1) * NAV_CELL
    pts = (
        world_to_screen(x0, y0),
        world_to_screen(x1, y0),
        world_to_screen(x1, y1),
        world_to_screen(x0, y1),
    )
    xs = [p[0] for p in pts]
    ys = [p[1] for p in pts]
    return max(xs) - min(xs), max(ys) - min(ys)


def main():
    ap = argparse.ArgumentParser(description="Изо-карта в PNG (чанки + biomes + опционально правки редактора).")
    ap.add_argument(
        "--edits",
        type=Path,
        default=DEFAULT_EDITS,
        help="JSON редактора с mapEdits (tileChanges, biomeChanges)",
    )
    ap.add_argument(
        "--no-edits",
        action="store_true",
        help="Не накладывать правки, только data/map.json + chunks + biomes.json",
    )
    ap.add_argument("-o", "--output", type=Path, default=DEFAULT_OUT, help="Путь к выходному PNG")
    args = ap.parse_args()

    rgb, legend_order, legend_labels = load_palette()
    tiles, mw, mh, biome_by = load_map()
    biome_by = dict(biome_by)

    if not args.no_edits:
        ep = args.edits
        if not ep.is_file():
            raise SystemExit(f"Файл правок не найден: {ep} (используйте --no-edits или --edits ПУТЬ)")
        apply_map_edits(tiles, biome_by, ep)

    cells = []
    land_screen_x = []
    land_screen_y = []

    for row in range(mh):
        for col in range(mw):
            tile = tiles[row][col] if col < len(tiles[row]) else 0
            biome = effective_biome(biome_by, col, row)
            if not should_draw(tile, biome):
                continue
            fill = fill_for_cell(tile, biome, biome_by, rgb)
            pts = corners(col, row)
            metric = (col + 0.5) * NAV_CELL + (row + 0.5) * NAV_CELL
            cells.append((metric, col, fill, pts))
            if tile == 1:
                for p in pts:
                    land_screen_x.append(p[0])
                    land_screen_y.append(p[1])

    cells.sort(key=lambda x: (x[0], x[1]))

    min_x = min(p[0] for _, _, _, cr in cells for p in cr)
    max_x = max(p[0] for _, _, _, cr in cells for p in cr)
    min_y = min(p[1] for _, _, _, cr in cells for p in cr)
    max_y = max(p[1] for _, _, _, cr in cells for p in cr)

    map_w = int(math.ceil(max_x - min_x)) + PAD * 2
    map_h = int(math.ceil(max_y - min_y)) + PAD * 2
    total_w = map_w + LEGEND_W
    total_h = map_h + CAPTION_H

    if land_screen_x:
        span_x = max(land_screen_x) - min(land_screen_x)
        span_y = max(land_screen_y) - min(land_screen_y)
        land_w = int(math.ceil(span_x))
        land_h = int(math.ceil(span_y))
        land_w_round = int(round(span_x))
        land_h_round = int(round(span_y))
    else:
        land_w = land_h = land_w_round = land_h_round = 0

    gb = land_grid_bounds(tiles, mw, mh)
    if gb:
        min_c, max_c, min_r, max_r = gb
        world_w = (max_c - min_c + 1) * NAV_CELL
        world_h = (max_r - min_r + 1) * NAV_CELL
        rect_iso_w, rect_iso_h = iso_px_span_world_rect(min_c, max_c, min_r, max_r)
        rect_iso_w_i = int(math.ceil(rect_iso_w))
        rect_iso_h_i = int(math.ceil(rect_iso_h))
    else:
        world_w = world_h = rect_iso_w_i = rect_iso_h_i = 0

    im = Image.new("RGB", (total_w, total_h), (10, 14, 18))
    drw = ImageDraw.Draw(im)

    def tx(x):
        return x - min_x + PAD

    def ty(y):
        return y - min_y + PAD

    for _, _, fill, pts in cells:
        poly = [(tx(p[0]), ty(p[1])) for p in pts]
        drw.polygon(poly, fill=fill)

    legend_x = map_w + 8
    ly = 16
    try:
        font = ImageFont.truetype("/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf", 12)
        font_title = ImageFont.truetype("/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf", 13)
        font_cap = ImageFont.truetype("/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf", 14)
        font_small = ImageFont.truetype("/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf", 10)
    except OSError:
        font = font_title = font_cap = font_small = ImageFont.load_default()

    drw.text((legend_x, ly), "Легенда", fill=(240, 245, 250), font=font_title)
    ly += 22
    for key in legend_order:
        if key not in rgb:
            continue
        label = legend_labels.get(key, key)
        c = rgb[key]
        drw.rectangle([legend_x, ly - 10, legend_x + 14, ly + 4], fill=c)
        drw.text((legend_x + 22, ly - 2), label, fill=(221, 228, 236), font=font)
        ly += 22

    src = "чанки+biomes" if args.no_edits else args.edits.name
    line1 = (
        f"Суша изо (все углы ромбов): {land_w}×{land_h} px  ·  мир AABB: {world_w}×{world_h} px  ·  {src}"
    )
    drw.text((PAD, map_h + 6), line1, fill=(220, 230, 240), font=font_cap)
    line2 = (
        f"По прямоугольнику суши в мире (4 угла→изо): {rect_iso_w_i}×{rect_iso_h_i} px; "
        f"round охвата ромбов: {land_w_round}×{land_h_round}. "
        "Неровные px — из-за формул (wx−wy)/2 и (wx+wy)/4 при шаге 25."
    )
    drw.text((PAD, map_h + 26), line2, fill=(190, 200, 210), font=font_small)

    out = args.output
    out.parent.mkdir(parents=True, exist_ok=True)
    im.save(out, "PNG")
    print(f"Saved {out} ({total_w}x{total_h}), caption land {land_w}x{land_h} px")


if __name__ == "__main__":
    main()
