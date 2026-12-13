#!/usr/bin/env python3
"""Делает фон изображений прозрачным (убирает клетчатый/белый фон)."""
import os
import sys
from pathlib import Path

try:
    from PIL import Image
except ImportError:
    print("Установите Pillow: pip install Pillow")
    sys.exit(1)

def make_bg_transparent(img_path, output_path=None):
    """Заменяет белый/светло-серый клетчатый фон на прозрачность."""
    img = Image.open(img_path).convert("RGBA")
    w, h = img.size
    data = list(img.getdata())
    
    # Цвета углов — вероятный фон (клетчатый паттерн)
    corners = [data[0], data[w-1], data[(h-1)*w], data[(h-1)*w + w-1]]
    
    def is_bg(r, g, b):
        brightness = (r + g + b) / 3
        is_gray = abs(r - g) < 20 and abs(g - b) < 20 and abs(r - b) < 20
        if brightness >= 250:
            return True
        if is_gray and brightness >= 100:
            return True
        for cr, cg, cb, _ in corners:
            if abs(r - cr) < 25 and abs(g - cg) < 25 and abs(b - cb) < 25:
                return True
        return False
    
    new_data = [(r, g, b, 0) if is_bg(r, g, b) else (r, g, b, a)
                for r, g, b, a in data]
    
    img.putdata(new_data)
    out = output_path or img_path
    img.save(out, "PNG")
    print(f"Обработано: {img_path}")

def main():
    base = Path(__file__).parent.parent / "images" / "buildings"
    if not base.exists():
        print(f"Папка не найдена: {base}")
        sys.exit(1)
    
    for f in base.glob("*.png"):
        make_bg_transparent(str(f))

if __name__ == "__main__":
    main()
