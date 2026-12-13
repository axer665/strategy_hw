#!/usr/bin/env python3
"""
Прозрачный фон у новых спрайтов зданий (заливка от краёв, цвет как у углов).

Не изменяет эталонные PNG: lumberjack_hut, sawmill, warehouse, carpenter_shop, forest.
Только список TARGETS. Запуск: python3 apply_sprite_background_transparency.py
"""
from __future__ import annotations

from collections import deque
from pathlib import Path

import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parent

TARGETS = (
    "fisher_hut.png",
    "hunter_hut.png",
    "sand_digger_hut.png",
    "clay_miner_hut.png",
    "lumberjack_hut_oak.png",
    "townhall.png",
    "builder_hut.png",
    "stone_mason_hut.png",
)


def flood_edge_background(rgba: np.ndarray, tol: int = 18) -> np.ndarray:
    """rgba uint8 (H,W,4) — обнуляет альфу у компоненты фона, достижимой с краяв."""
    h, w, _ = rgba.shape
    rgb = rgba[:, :, :3].astype(np.int16)
    corners = np.stack(
        [rgb[0, 0], rgb[0, w - 1], rgb[h - 1, 0], rgb[h - 1, w - 1]]
    )
    seed = np.round(corners.mean(axis=0)).astype(np.int16)

    diff = np.abs(rgb - seed).max(axis=2)
    mask_bg = diff <= tol

    vis = np.zeros((h, w), dtype=bool)
    q: deque[tuple[int, int]] = deque()

    for x in range(w):
        if mask_bg[0, x]:
            vis[0, x] = True
            q.append((x, 0))
        if mask_bg[h - 1, x]:
            vis[h - 1, x] = True
            q.append((x, h - 1))
    for y in range(h):
        if mask_bg[y, 0] and not vis[y, 0]:
            vis[y, 0] = True
            q.append((0, y))
        if mask_bg[y, w - 1] and not vis[y, w - 1]:
            vis[y, w - 1] = True
            q.append((w - 1, y))

    while q:
        x, y = q.popleft()
        for nx, ny in ((x + 1, y), (x - 1, y), (x, y + 1), (x, y - 1)):
            if nx < 0 or ny < 0 or nx >= w or ny >= h or vis[ny, nx]:
                continue
            if not mask_bg[ny, nx]:
                continue
            vis[ny, nx] = True
            q.append((nx, ny))

    out = rgba.copy()
    out[:, :, 3] = np.where(vis, 0, out[:, :, 3])
    # У прозрачных пикселей обнуляем RGB — меньше артефактов при фильтрации
    for c in range(3):
        out[:, :, c] = np.where(vis, 0, out[:, :, c])
    return out


def main() -> None:
    for name in TARGETS:
        path = ROOT / name
        if not path.is_file():
            print("skip missing:", path)
            continue
        im = Image.open(path).convert("RGBA")
        arr = np.asarray(im)
        out = flood_edge_background(arr, tol=18)
        # compress_level без «optimize» — иначе сохранение ~6 с на кадр 1376×768
        Image.fromarray(out, "RGBA").save(path, "PNG", compress_level=3)
        a = out[:, :, 3]
        print("updated", path, "alpha range", int(a.min()), int(a.max()))


if __name__ == "__main__":
    main()
