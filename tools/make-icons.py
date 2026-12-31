#!/usr/bin/env python3
"""Draws the PNG copies of favicon.svg (browsers that do not take an SVG icon, and the home-screen icon).

    python3 tools/make-icons.py

The shapes are the ones in favicon.svg, typed again here: keep the two in step. No libraries needed.
"""
import os, struct, zlib

RED = (0xC2, 0x2F, 0x29)
WHITE = (255, 255, 255)
HEPT = [(32, 1), (57, 13), (63.2, 39.1), (45.9, 60.8), (18.1, 60.8), (0.8, 39.1), (7, 13)]
CROWN = [(16, 44), (16, 23), (24.5, 31), (32, 18), (39.5, 31), (48, 23), (48, 44)]
JEWELS = [(16, 20.5, 3), (32, 15, 3), (48, 20.5, 3)]


def inside(poly, x, y):
    hit = False
    for i in range(len(poly)):
        (x1, y1), (x2, y2) = poly[i], poly[(i + 1) % len(poly)]
        if (y1 > y) != (y2 > y) and x < x1 + (y - y1) * (x2 - x1) / (y2 - y1):
            hit = not hit
    return hit


def colour(x, y, solid):
    """The colour at a point of the 64 x 64 drawing, or None where it is clear."""
    if inside(CROWN, x, y) or any((x - cx) ** 2 + (y - cy) ** 2 <= r * r for cx, cy, r in JEWELS):
        return WHITE
    if solid or inside(HEPT, x, y):
        return RED
    return None


def png(size, solid=False, pad=0.0, n=4):
    """size x size pixels, n x n samples a pixel. solid fills the square (home-screen icons are cropped by the system)."""
    rows = []
    scale = 64.0 * (1 + 2 * pad) / size
    for py in range(size):
        row = bytearray([0])
        for px in range(size):
            r = g = b = a = 0
            for sy in range(n):
                for sx in range(n):
                    c = colour((px + (sx + 0.5) / n) * scale - 64 * pad, (py + (sy + 0.5) / n) * scale - 64 * pad, solid)
                    if c:
                        r += c[0]; g += c[1]; b += c[2]; a += 1
            row += bytes([r // a, g // a, b // a, a * 255 // (n * n)]) if a else bytes(4)
        rows.append(bytes(row))

    def chunk(kind, data):
        body = kind + data
        return struct.pack('>I', len(data)) + body + struct.pack('>I', zlib.crc32(body))

    return (b'\x89PNG\r\n\x1a\n' + chunk(b'IHDR', struct.pack('>IIBBBBB', size, size, 8, 6, 0, 0, 0)) +
            chunk(b'IDAT', zlib.compress(b''.join(rows), 9)) + chunk(b'IEND', b''))


root = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')
for name, data in (('favicon-32.png', png(32)), ('apple-touch-icon.png', png(180, solid=True, pad=0.14))):
    with open(os.path.join(root, name), 'wb') as f:
        f.write(data)
    print(name, len(data), 'bytes')
