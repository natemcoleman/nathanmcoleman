"""Build the detailed land-height tiles for Meridian's real-world map.

Sources (in tools/sail/source/, kept out of the published site):
  a1.jpg a2.jpg b1.jpg b2.jpg d1.jpg d2.jpg  NASA Blue Marble topography, 90x90 degree tiles,
      10800 px (120 px/degree), about 26 m of height per grey level, 0 = sea level/ocean.
      (c1/c2, 0-90 E, are not used by any voyage; the game falls back to GEBCO there.)
  world.jpg  NASA Blue Marble colour map, 60 px/degree: its sea pixels give the coastline.

Output: static/sail/assets/tiles/height/<lat0>_<lon0>.png, 10x10 degree tiles at 60 px/degree,
8-bit grey: 0..19 sea (0 = open ocean, 19 = right at the shore), 20 = low land (1.5 m),
21..255 = land at (v - 20) * 28 m. Tiles with no land are skipped (open ocean everywhere).

Run from the repo root:  python tools/sail/make_height_tiles.py
"""
import json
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
OUT = ROOT / "static" / "sail" / "assets" / "tiles" / "height"
PPD = 60                 # output pixels per degree (matches world.jpg)
TILE_DEG = 10
M_PER_LEVEL_IN = 26.0    # source topography metres per grey level
M_PER_LEVEL_OUT = 28.0
# name -> (lon0 in 0..360 °E, lat_top)
TOPO = {"a1": (180, 90), "a2": (180, 0), "b1": (270, 90), "b2": (270, 0), "d1": (90, 90), "d2": (90, 0)}
MARGIN = 14

def main():
    W, H = 360 * PPD, 180 * PPD
    topo = np.zeros((H, W), np.uint8)
    have = np.zeros((H, W), bool)
    for name, (lon0, top) in TOPO.items():
        p = SRC / f"{name}.jpg"
        if not p.exists():
            print("missing", p); continue
        im = Image.open(p).convert("L").resize((90 * PPD, 90 * PPD), Image.BOX)
        # world grid: x from -180 E, y from 90 N
        x0 = ((lon0 + 180) % 360) * PPD
        y0 = (90 - top) * PPD
        topo[y0:y0 + 90 * PPD, x0:x0 + 90 * PPD] = np.asarray(im)
        have[y0:y0 + 90 * PPD, x0:x0 + 90 * PPD] = True
        print("loaded", name)
    col = np.asarray(Image.open(SRC / "world.jpg").convert("RGB")).astype(np.int16)
    assert col.shape[:2] == (H, W), col.shape
    r, g, b = col[..., 0], col[..., 1], col[..., 2]
    land = ~is_sea(r, g, b) | (topo > 0)
    del col, r, g, b

    OUT.mkdir(parents=True, exist_ok=True)
    tiles = []
    T = TILE_DEG * PPD
    for lat0 in range(-90, 90, TILE_DEG):
        for lon0 in range(-180, 180, TILE_DEG):
            x0 = (lon0 + 180) * PPD
            y0 = (90 - lat0 - TILE_DEG) * PPD
            if not have[y0:y0 + T, x0:x0 + T].all():
                continue
            # crop with a margin (wrapping in longitude) so shore distances are right at the edges
            ys = np.clip(np.arange(y0 - MARGIN, y0 + T + MARGIN), 0, H - 1)
            xs = np.arange(x0 - MARGIN, x0 + T + MARGIN) % W
            L = land[np.ix_(ys, xs)]
            if not L[MARGIN:-MARGIN, MARGIN:-MARGIN].any():
                continue
            E = topo[np.ix_(ys, xs)].astype(np.float32) * M_PER_LEVEL_IN
            # distance from land in pixels (up to 19) by repeated dilation
            dist = np.full(L.shape, 19, np.uint8)
            cur = L.copy()
            for d in range(19):
                dist[cur & (dist == 19)] = d
                nxt = cur.copy()
                nxt[1:] |= cur[:-1]; nxt[:-1] |= cur[1:]; nxt[:, 1:] |= cur[:, :-1]; nxt[:, :-1] |= cur[:, 1:]
                cur = nxt
            v = np.where(L, np.clip(20 + np.round(E / M_PER_LEVEL_OUT), 20, 255), np.clip(19 - dist.astype(np.int16) + 1, 0, 19))
            v = v[MARGIN:-MARGIN, MARGIN:-MARGIN].astype(np.uint8)
            Image.fromarray(v, "L").save(OUT / f"{lat0}_{lon0}.png", optimize=True)
            tiles.append(f"{lat0}_{lon0}")
    (OUT / "index.json").write_text(json.dumps({"tileDeg": TILE_DEG, "pxPerDeg": PPD, "mPerLevel": M_PER_LEVEL_OUT, "tiles": tiles}))
    print(len(tiles), "tiles")

if __name__ == "__main__":
    main()
