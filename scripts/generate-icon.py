"""Draw the app icon (a stylised calculator) as PNG files with the standard library only.

    python -I scripts/generate-icon.py

Writes icon-192.png and icon-512.png in the project root. The drawing keeps all detail
inside the central 80 % so the icons also work as Android "maskable" icons.
"""
from __future__ import annotations

import struct
import zlib
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent

BACKGROUND = (31, 92, 112)      # teal blue, also the theme colour
BODY = (243, 239, 230)
DISPLAY = (52, 74, 58)
DIGITS = (168, 214, 150)
KEY = (58, 58, 62)
KEY_ACCENT = (224, 122, 46)


def rounded(x: float, y: float, left: float, top: float, right: float, bottom: float, radius: float) -> bool:
    if not (left <= x <= right and top <= y <= bottom):
        return False
    cx = min(max(x, left + radius), right - radius)
    cy = min(max(y, top + radius), bottom - radius)
    return (x - cx) ** 2 + (y - cy) ** 2 <= radius ** 2


def pixel(u: float, v: float) -> tuple[int, int, int]:
    """Colour at normalised coordinates (0..1)."""
    if not rounded(u, v, 0.28, 0.16, 0.72, 0.84, 0.05):
        return BACKGROUND
    if rounded(u, v, 0.33, 0.22, 0.67, 0.36, 0.015):
        # Three "digit" bars on the display.
        for i in range(3):
            left = 0.44 + i * 0.075
            if rounded(u, v, left, 0.26, left + 0.05, 0.32, 0.006):
                return DIGITS
        return DISPLAY
    for row in range(4):
        for col in range(4):
            left = 0.33 + col * 0.088
            top = 0.42 + row * 0.095
            if rounded(u, v, left, top, left + 0.07, top + 0.072, 0.012):
                return KEY_ACCENT if col == 3 else KEY
    return BODY


def png(size: int) -> bytes:
    samples = 3  # 3x3 supersampling for smooth edges
    rows = bytearray()
    for y in range(size):
        rows.append(0)  # filter type: none
        for x in range(size):
            acc = [0, 0, 0]
            for sy in range(samples):
                for sx in range(samples):
                    c = pixel((x + (sx + 0.5) / samples) / size, (y + (sy + 0.5) / samples) / size)
                    acc[0] += c[0]; acc[1] += c[1]; acc[2] += c[2]
            n = samples * samples
            rows.extend((round(acc[0] / n), round(acc[1] / n), round(acc[2] / n)))

    def chunk(kind: bytes, data: bytes) -> bytes:
        return struct.pack(">I", len(data)) + kind + data + struct.pack(">I", zlib.crc32(kind + data) & 0xFFFFFFFF)

    header = struct.pack(">IIBBBBB", size, size, 8, 2, 0, 0, 0)
    return b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", header) + chunk(b"IDAT", zlib.compress(bytes(rows), 9)) + chunk(b"IEND", b"")


def main() -> None:
    for size in (192, 512):
        path = ROOT / f"icon-{size}.png"
        path.write_bytes(png(size))
        print(f"{path.name}: {path.stat().st_size} bytes")


if __name__ == "__main__":
    main()
