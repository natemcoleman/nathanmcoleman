"""Build the chart's land layer for the real-world map from the Blue Marble data.

Output: static/sail/assets/tiles/chart_coast.png, 20 px/degree covering the game map
(lat 73 N to 76 S, lon 110 E to 365 E i.e. 5 E). A pixel is land if ANY source pixel under it
is land, so small islands (the Bahamas, atolls) still show. Land is shaded by height, with a
dark coastline. Run from the repo root:  python tools/sail/make_chart_coast.py
"""
from pathlib import Path
import numpy as np
from PIL import Image

Image.MAX_IMAGE_PIXELS = None

def is_sea(r, g, b):
    """Blue Marble sea: deep navy, the turquoise of shallow banks (the Bahamas, reefs), or very dark
    water (missed before Dec 2026, which put land across the Patagonian shelf and the Bering Sea).
    Bright pixels (snow, ice, salt flats) are never sea."""
    mx = np.maximum(np.maximum(r, g), b)
    return (((r < 150) & (((b > g + 6) & (b > r + 6)) | ((b > r + 15) & (b * 5 >= g * 3))))
            # Very dark open ocean (Southern Ocean, Bering Sea, Atlantic shelves) and murky shelf water
            | ((mx < 70) & (b > r + 5) & (b * 2 >= g))
            | ((mx < 20) & (b >= g - 1) & (b >= r))
            | (mx < 12))
ROOT = Path(__file__).resolve().parents[2]
SRC = ROOT / "tools" / "sail" / "source"
OUT = ROOT / "static" / "sail" / "assets" / "tiles" / "chart_coast.png"
MIN_LAT, MAX_LAT, MIN_LON, MAX_LON = -76, 73, 110, 365
SRC_PPD, OUT_PPD = 60, 20
K = SRC_PPD // OUT_PPD
TOPO = {"a1": (180, 90), "a2": (180, 0), "b1": (270, 90), "b2": (270, 0), "d1": (90, 90), "d2": (90, 0)}

def main():
    W, H = 360 * SRC_PPD, 180 * SRC_PPD
    col = np.asarray(Image.open(SRC / "world.jpg").convert("RGB")).astype(np.int16)
    land = ~is_sea(col[..., 0], col[..., 1], col[..., 2])
    del col
    topo = np.zeros((H, W), np.uint8)
    for name, (lon0, top) in TOPO.items():
        im = Image.open(SRC / f"{name}.jpg").convert("L").resize((90 * SRC_PPD, 90 * SRC_PPD), Image.BOX)
        x0 = ((lon0 + 180) % 360) * SRC_PPD
        y0 = (90 - top) * SRC_PPD
        topo[y0:y0 + 90 * SRC_PPD, x0:x0 + 90 * SRC_PPD] = np.asarray(im)
    land |= topo > 0
    # crop the map region (longitudes wrap), rows from the north
    xs = (np.arange(MIN_LON * SRC_PPD, MAX_LON * SRC_PPD) + 180 * SRC_PPD) % W
    ys = np.arange((90 - MAX_LAT) * SRC_PPD, (90 - MIN_LAT) * SRC_PPD)
    L = land[np.ix_(ys, xs)]
    T = topo[np.ix_(ys, xs)]
    h, w = L.shape[0] // K, L.shape[1] // K
    Lp = L[:h * K, :w * K].reshape(h, K, w, K).any(axis=(1, 3))
    Tp = T[:h * K, :w * K].reshape(h, K, w, K).max(axis=(1, 3)).astype(np.float32)
    # coastline: land pixels next to sea
    edge = Lp & ~(np.roll(Lp, 1, 0) & np.roll(Lp, -1, 0) & np.roll(Lp, 1, 1) & np.roll(Lp, -1, 1))
    shade = np.clip(Tp * 26 / 3000, 0, 1)[..., None]
    low, high = np.array([150, 160, 105]), np.array([120, 100, 70])
    rgb = low * (1 - shade) + high * shade
    rgb[edge] = [70, 62, 40]
    out = np.zeros((h, w, 4), np.uint8)
    out[..., :3] = rgb.astype(np.uint8)
    out[..., 3] = np.where(Lp, 255, 0)
    Image.fromarray(out, "RGBA").save(OUT, optimize=True)
    print(OUT, w, h)

if __name__ == "__main__":
    main()
