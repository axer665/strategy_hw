#!/usr/bin/env python3
"""Генерирует map.json с ромбовидной картой (в изометрии выглядит как квадрат)."""
import json
import os

SIZE = 501  # 501x501, центр 250, радиус 250 — большая карта
CENTER = SIZE // 2
RADIUS = SIZE // 2

tiles = []
for row in range(SIZE):
    tiles.append([])
    for col in range(SIZE):
        if abs(col - CENTER) + abs(row - CENTER) <= RADIUS:
            tiles[row].append(1)
        else:
            tiles[row].append(0)

out = {"width": SIZE, "height": SIZE, "tiles": tiles}
path = os.path.join(os.path.dirname(__file__), "..", "data", "map.json")
os.makedirs(os.path.dirname(path), exist_ok=True)
with open(path, "w", encoding="utf-8") as f:
    json.dump(out, f, separators=(",", ":"))

print(f"Generated {path}: {SIZE}x{SIZE} diamond (radius {RADIUS})")
