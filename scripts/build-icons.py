#!/usr/bin/env python3
"""Generate SF Sweep app icons from one geometric source.

Parchment background (#eae8de) with the original street-line colors from the v1
icon (public/icons/icon.svg before #18): green horizontals #2bd96b, red solid
vertical #ff4d5e, yellow dashed vertical #ffc83d. Writes public/icons/icon.svg,
raster PNG/ICO fallbacks, the 180px apple-touch icon, and a maskable 512 with
the motif inset in the safe zone.
Re-run: python3 scripts/build-icons.py (or pnpm icons)
"""
from __future__ import annotations

from pathlib import Path
from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "public" / "icons"
FAVICON = ROOT / "public" / "favicon.ico"

PARCHMENT = (0xEA, 0xE8, 0xDE, 255)
# Original v1 icon strokes, kept exactly.
GREEN = (0x2B, 0xD9, 0x6B, 255)   # #2bd96b horizontals
RED = (0xFF, 0x4D, 0x5E, 255)     # #ff4d5e solid vertical
YELLOW = (0xFF, 0xC8, 0x3D, 255)  # #ffc83d dashed vertical
GREEN_HEX = "#2bd96b"
RED_HEX = "#ff4d5e"
YELLOW_HEX = "#ffc83d"

# Same motif as the original icon: two horizontals, one solid vertical, one dashed vertical.
# Coordinates are on a 512 canvas, matching the historical SVG.
W = 512
RX = 96
STROKE = 40
H1, H2 = 150, 362
V1, V2 = 150, 362
PAD = 96  # line inset from the edge (96..416)
DASH, GAP = 44, 30
# Maskable safe zone: keep the motif inside the center 80% (10% inset each side),
# plus a little extra so round/squircle masks do not clip the caps.
MASKABLE_SCALE = 0.76


def svg(scale: float = 1.0, rounded: bool = True) -> str:
    # scale around the canvas center; background always fills 0..512
    def t(n: float) -> float:
        return 256 + (n - 256) * scale

    sw = STROKE * scale
    rx = f' rx="{RX}"' if rounded else ""

    def h(y: float, color: str, dashed: bool = False) -> str:
        extra = f' stroke-dasharray="{DASH * scale:.2f} {GAP * scale:.2f}"' if dashed else ""
        return (
            f'<path d="M{t(PAD):.2f} {t(y):.2f}H{t(W - PAD):.2f}" fill="none" '
            f'stroke="{color}" stroke-width="{sw:.2f}" stroke-linecap="round"{extra}/>'
        )

    def v(x: float, color: str, dashed: bool = False) -> str:
        extra = f' stroke-dasharray="{DASH * scale:.2f} {GAP * scale:.2f}"' if dashed else ""
        return (
            f'<path d="M{t(x):.2f} {t(PAD):.2f}V{t(W - PAD):.2f}" fill="none" '
            f'stroke="{color}" stroke-width="{sw:.2f}" stroke-linecap="round"{extra}/>'
        )

    return (
        '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">\n'
        f'  <rect width="512" height="512"{rx} fill="#eae8de"/>\n'
        f'  {h(H1, GREEN_HEX)}\n'
        f'  {h(H2, GREEN_HEX)}\n'
        f'  {v(V1, RED_HEX)}\n'
        f'  {v(V2, YELLOW_HEX, dashed=True)}\n'
        '</svg>\n'
    )


def _draw_segment(draw: ImageDraw.ImageDraw, a, b, color, sw: int) -> None:
    draw.line([a, b], fill=color, width=sw, joint="curve")
    r = sw / 2
    for x, y in (a, b):
        draw.ellipse((x - r, y - r, x + r, y + r), fill=color)


def _draw_lines(draw: ImageDraw.ImageDraw, size: int, scale: float) -> None:
    s = size / W
    sw = max(1, round(STROKE * scale * s))

    def pt(n: float) -> float:
        return (size / 2) + (n - 256) * scale * s

    # horizontals (green)
    for y in (H1, H2):
        x1, x2, yy = pt(PAD), pt(W - PAD), pt(y)
        _draw_segment(draw, (x1, yy), (x2, yy), GREEN, sw)
    # solid vertical (red)
    _draw_segment(draw, (pt(V1), pt(PAD)), (pt(V1), pt(W - PAD)), RED, sw)
    # dashed vertical (yellow)
    x, y1, y2 = pt(V2), pt(PAD), pt(W - PAD)
    dash_px = DASH * scale * s
    gap_px = GAP * scale * s
    y = y1
    while y < y2:
        y_end = min(y + dash_px, y2)
        _draw_segment(draw, (x, y), (x, y_end), YELLOW, sw)
        y = y_end + gap_px


def raster(size: int, scale: float = 1.0, rounded: bool = True) -> Image.Image:
    im = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    draw = ImageDraw.Draw(im)
    if rounded:
        rad = max(1, round(RX * size / W))
        draw.rounded_rectangle((0, 0, size - 1, size - 1), radius=rad, fill=PARCHMENT)
    else:
        draw.rectangle((0, 0, size - 1, size - 1), fill=PARCHMENT)
    _draw_lines(draw, size, scale)
    return im


def main() -> None:
    OUT.mkdir(parents=True, exist_ok=True)
    (OUT / "icon.svg").write_text(svg(scale=1.0, rounded=True))
    raster(192, 1.0, True).convert("RGB").save(OUT / "icon-192.png", optimize=True)
    raster(512, 1.0, True).convert("RGB").save(OUT / "icon-512.png", optimize=True)
    raster(512, MASKABLE_SCALE, False).convert("RGB").save(OUT / "icon-512-maskable.png", optimize=True)
    raster(180, 1.0, True).convert("RGB").save(OUT / "apple-touch-icon.png", optimize=True)
    raster(32, 1.0, True).convert("RGB").save(OUT / "icon-32.png", optimize=True)
    # Multi-size ICO fallback for browsers that ignore the SVG favicon.
    ico_sizes = [(16, 16), (32, 32), (48, 48)]
    raster(48, 1.0, True).convert("RGBA").save(FAVICON, format="ICO", sizes=ico_sizes)
    print(
        "Wrote icon.svg, icon-32.png, icon-192.png, icon-512.png, "
        "icon-512-maskable.png, apple-touch-icon.png, favicon.ico"
    )


if __name__ == "__main__":
    main()
