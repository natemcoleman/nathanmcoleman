"""Build the detailed land-height tiles for Meridian's real-world map.

Sources (in tools/sail/source/, see tools/sail/topo.py): the eight NASA Blue Marble topography
tiles a1..d2 (any size; a missing or wrong one falls back to the coarse GEBCO image), and
world.jpg, the Blue Marble colour map, whose sea pixels give the coastline.

Output: static/sail/assets/tiles/height/<lat0>_<lon0>.png, 10x10 degree tiles at 60 px/degree,
8-bit grey: 0..19 sea (0 = open ocean, 19 = right at the shore), 20 = low land (1.5 m),
21..255 = land at (v - 20) * 28 m. Tiles with no land are skipped (open ocean everywhere).

Run from the repo root:  python tools/sail/make_height_tiles.py
(needs numpy and Pillow; re-run whenever a source tile is added or replaced)
"""
import json
import sys
from pathlib import Path
import numpy as np
from PIL import Image

sys.path.insert(0, str(Path(__file__).resolve().parent))
from topo import ROOT, M_PER_LEVEL, load_topo, load_land  # noqa: E402

OUT = ROOT / "static" / "sail" / "assets" / "tiles" / "height"
PPD = 60                 # output pixels per degree (matches world.jpg)
TILE_DEG = 10
M_PER_LEVEL_IN = M_PER_LEVEL
M_PER_LEVEL_OUT = 28.0
MARGIN = 14

def main():
    W, H = 360 * PPD, 180 * PPD
    topo, used, fallback = load_topo(PPD)
    print("topography from", used, "; GEBCO elsewhere")
    # Where only the coarse GEBCO heights exist, the coastline comes from the colour map alone
    land = load_land(PPD) | ((topo > 0) & ~fallback)
    del fallback

    OUT.mkdir(parents=True, exist_ok=True)
    tiles = []
    T = TILE_DEG * PPD
    for lat0 in range(-90, 90, TILE_DEG):
        for lon0 in range(-180, 180, TILE_DEG):
            x0 = (lon0 + 180) * PPD
            y0 = (90 - lat0 - TILE_DEG) * PPD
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
