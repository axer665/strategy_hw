#!/usr/bin/env python3
"""
Каменотёс: перекраска ТОЛЬКО в stone_mason_hut.png.
lumberjack_hut.png только читается, файл образца не перезаписывается.
"""
from __future__ import annotations

from pathlib import Path

import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parent


def main() -> None:
    src = ROOT / "lumberjack_hut.png"
    dst = ROOT / "stone_mason_hut.png"
    im = Image.open(src).convert("RGBA")
    a = np.asarray(im, dtype=np.float32) / 255.0
    r, g, b, al = a[..., 0], a[..., 1], a[..., 2], a[..., 3]

    lum = 0.299 * r + 0.587 * g + 0.114 * b
    # Тёмный контур
    outline = lum < 0.18
    # Трава (зелёнее остального)
    grass = (g > r * 1.12) & (g > b * 1.05) & (g > 0.22)
    # Крыша: приглушённый сине-зелёный, без сильного красного
    roof = (r < 0.42) & (g < 0.48) & (b < 0.5) & (g >= r * 0.85) & (lum > 0.12) & (lum < 0.55)
    # «Дерево» — коричневато, не трава и не контур
    wood = ~outline & ~grass & ~roof & (lum > 0.15) & (r > g * 0.65) & (r + g > b * 1.2)

    nr, ng, nb = r.copy(), g.copy(), b.copy()
    # Каменная кладка: холодный серый + лёгкий шум от координат
    yy, xx = np.mgrid[0 : r.shape[0], 0 : r.shape[1]]
    noise = 0.04 * np.sin(xx * 0.08) * np.cos(yy * 0.07)
    base = 0.55 * r + 0.25 * g + 0.2 * b
    stone = np.clip(base * 0.75 + 0.18 + noise, 0, 1)
    nr = np.where(wood, stone * 0.95 + 0.05, nr)
    ng = np.where(wood, stone * 0.92 + 0.05, ng)
    nb = np.where(wood, stone * 0.98 + 0.08, nb)

    out = np.stack([nr, ng, nb, al], axis=-1)
    out = (np.clip(out, 0, 1) * 255).astype(np.uint8)
    Image.fromarray(out, "RGBA").save(dst, "PNG", optimize=True)
    print("wrote", dst)


if __name__ == "__main__":
    main()
