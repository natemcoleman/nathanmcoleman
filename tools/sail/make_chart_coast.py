"""Build the chart's land layer for the real-world map from the Blue Marble data.

Output: static/sail/assets/tiles/chart_coast.png, 20 px/degree covering the game map
(lat 73 N to 76 S, all the way round from 5 E to 365 E = 5 E). A pixel is land if ANY source pixel under it
is land, so small islands (the Bahamas, atolls) still show. Land is shaded by height, with a
dark coastline. Run from the repo root:  python tools/sail/make_chart_coast.py
"""
import sys
from pathlib import Path
import numpy as np
from PIL import Image

sys.path.insert(0, str(Path(__file__).resolve().parent))
from topo import ROOT, load_topo, load_land  # noqa: E402

OUT = ROOT / "static" / "sail" / "assets" / "tiles" / "chart_coast.png"
# The whole globe, cut at 5 E (the map's seam): 5 E eastward round to 365 E = 5 E again
MIN_LAT, MAX_LAT, MIN_LON, MAX_LON = -76, 73, 5, 365
SRC_PPD, OUT_PPD = 60, 20
K = SRC_PPD // OUT_PPD

def main():
    W, H = 360 * SRC_PPD, 180 * SRC_PPD
    topo, used, fallback = load_topo(SRC_PPD)
    land = load_land(SRC_PPD) | ((topo > 0) & ~fallback)
    del fallback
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
