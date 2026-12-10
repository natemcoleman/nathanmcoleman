"""Cut the NASA Blue Marble colour map (tools/sail/source/world.jpg, 21600x10800,
60 px per degree) into 10x10 degree JPEG tiles the game loads around the ship.

Run from the repo root:  python tools/sail/make_color_tiles.py
Writes static/sail/assets/tiles/color/<lat0>_<lon0>.jpg (lat0/lon0 = south-west corner,
lon in -180..170) and index.json listing the tiles that hold any land. All-ocean tiles are
skipped: the game colours the sea itself.
"""
import json
from pathlib import Path
import numpy as np
from PIL import Image

Image.MAX_IMAGE_PIXELS = None

def is_sea(r, g, b):
    """Blue Marble sea: deep navy, or the turquoise of shallow banks (the Bahamas, reefs).
    Bright pixels (snow, ice, salt flats) are never sea."""
    return (r < 150) & (((b > g + 6) & (b > r + 6)) | ((b > r + 15) & (b * 5 >= g * 3)))
ROOT = Path(__file__).resolve().parents[2]
SRC = ROOT / "tools" / "sail" / "source" / "world.jpg"
OUT = ROOT / "static" / "sail" / "assets" / "tiles" / "color"
TILE_DEG = 10

def main():
    im = Image.open(SRC).convert("RGB")
    W, H = im.size
    ppd = W // 360
    OUT.mkdir(parents=True, exist_ok=True)
    tiles = []
    for lat0 in range(-90, 90, TILE_DEG):
        for lon0 in range(-180, 180, TILE_DEG):
            x0 = (lon0 + 180) * ppd
            y0 = (90 - lat0 - TILE_DEG) * ppd
            t = im.crop((x0, y0, x0 + TILE_DEG * ppd, y0 + TILE_DEG * ppd))
            a = np.asarray(t).astype(np.int16)
            r, g, b = a[..., 0], a[..., 1], a[..., 2]
            land = ~is_sea(r, g, b)
            if land.mean() < 0.0005:
                continue
            t.save(OUT / f"{lat0}_{lon0}.jpg", quality=82, optimize=True)
            tiles.append(f"{lat0}_{lon0}")
    (OUT / "index.json").write_text(json.dumps({"tileDeg": TILE_DEG, "pxPerDeg": ppd, "tiles": tiles}))
    print(len(tiles), "tiles")

if __name__ == "__main__":
    main()
