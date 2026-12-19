"""Erzeugt die App-Icons (PNG) ohne externe Abhängigkeiten. Aufruf: python3 tools/make_icons.py"""
import math
import os
import struct
import zlib

ROOT = os.path.join(os.path.dirname(__file__), '..', 'icons')


def rect(x, y, cx, cy, w, h, a):
    """Punkt in gedrehtem Rechteck (Mittelpunkt cx,cy; Winkel a)."""
    dx, dy = x - cx, y - cy
    c, s = math.cos(-a), math.sin(-a)
    rx, ry = dx * c - dy * s, dx * s + dy * c
    return abs(rx) <= w / 2 and abs(ry) <= h / 2


def sample(u, v, scale):
    """u,v in 0..1 -> RGB. scale < 1 schrumpft das Motiv (maskable)."""
    bg_t = v
    col = (int(26 + 10 * (1 - bg_t)), int(32 + 10 * (1 - bg_t)), int(40 + 12 * (1 - bg_t)))
    # Motiv-Koordinaten
    x, y = (u - 0.5) / scale, (v - 0.5) / scale
    r = math.hypot(x, y)
    if 0.40 <= r <= 0.44:
        col = (224, 69, 47)
    a = -0.6
    # Ketten
    for side in (-1, 1):
        ox, oy = -math.sin(a) * side * 0.17, math.cos(a) * side * 0.17
        if rect(x, y, ox, oy, 0.56, 0.12, a):
            k = (x * math.cos(a) + y * math.sin(a)) * 40
            col = (40, 42, 44) if int(k) % 2 else (70, 72, 74)
    # Wanne
    if rect(x, y, 0, 0, 0.50, 0.30, a):
        col = (190, 52, 38)
    if rect(x, y, -0.02, 0, 0.40, 0.22, a):
        col = (224, 69, 47)
    # Rohr
    if rect(x, y, math.cos(a) * 0.24, math.sin(a) * 0.24, 0.36, 0.055, a):
        col = (60, 64, 70)
    # Turm
    if math.hypot(x + 0.02, y) <= 0.12:
        col = (150, 38, 28)
    if math.hypot(x + 0.03, y + 0.015) <= 0.075:
        col = (235, 95, 70)
    return col


def render(size, scale, ss=3):
    px = []
    for j in range(size):
        row = []
        for i in range(size):
            acc = [0, 0, 0]
            for sj in range(ss):
                for si in range(ss):
                    c = sample((i + (si + 0.5) / ss) / size, (j + (sj + 0.5) / ss) / size, scale)
                    acc[0] += c[0]; acc[1] += c[1]; acc[2] += c[2]
            n = ss * ss
            row.append((acc[0] // n, acc[1] // n, acc[2] // n))
        px.append(row)
    return px


def write_png(path, px):
    h, w = len(px), len(px[0])
    raw = b''.join(b'\x00' + bytes(v for p in row for v in p) for row in px)

    def chunk(tag, data):
        c = struct.pack('>I', len(data)) + tag + data
        return c + struct.pack('>I', zlib.crc32(tag + data) & 0xffffffff)

    png = b'\x89PNG\r\n\x1a\n' + chunk(b'IHDR', struct.pack('>IIBBBBB', w, h, 8, 2, 0, 0, 0))
    png += chunk(b'IDAT', zlib.compress(raw, 9)) + chunk(b'IEND', b'')
    with open(path, 'wb') as f:
        f.write(png)


os.makedirs(ROOT, exist_ok=True)
write_png(os.path.join(ROOT, 'apple-touch-icon.png'), render(180, 1.0))
write_png(os.path.join(ROOT, 'icon-192.png'), render(192, 1.0))
write_png(os.path.join(ROOT, 'icon-512.png'), render(512, 1.0, 2))
write_png(os.path.join(ROOT, 'icon-maskable-512.png'), render(512, 0.78, 2))
print('Icons erzeugt in', os.path.abspath(ROOT))
