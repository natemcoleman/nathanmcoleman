"""Shared helpers for the Sail map tools: the Blue Marble sea test and the world height grid.

Height sources, in tools/sail/source/:
  a1 a2 b1 b2 c1 c2 d1 d2 .jpg  NASA Blue Marble topography ("gebco_08_rev_elev_<X>_grey_geo"),
      one 90x90 degree tile each, grey 0 = sea level/ocean, about 26 m of height per grey level.
      Any size works (10800 px or a 5400 px copy): each is resized to the output grid.
      a = 180-90 W, b = 90-0 W, c = 0-90 E, d = 90-180 E; 1 = north, 2 = south.
      A file that is not a grey height map (for example the colour Blue Marble picture of the
      same tile) is skipped with a warning.
  Anything not covered falls back to the coarse GEBCO image the game itself uses
  (static/sail/assets/theaters/gebco_08_rev_elev_5400x2700.jpg, 15 px/degree, 0..6400 m).
"""
from pathlib import Path
import numpy as np
from PIL import Image

Image.MAX_IMAGE_PIXELS = None

ROOT = Path(__file__).resolve().parents[2]
SRC = ROOT / "tools" / "sail" / "source"
GEBCO = ROOT / "static" / "sail" / "assets" / "theaters" / "gebco_08_rev_elev_5400x2700.jpg"
M_PER_LEVEL = 26.0
# name -> (lon0 in 0..360 E, lat_top)
TOPO = {"a1": (180, 90), "a2": (180, 0), "b1": (270, 90), "b2": (270, 0),
        "c1": (0, 90), "c2": (0, 0), "d1": (90, 90), "d2": (90, 0)}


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


def _looks_like_heights(path):
    """A grey height map: no colour, and some pixels at exactly sea level (black)."""
    small = np.asarray(Image.open(path).convert("RGB").resize((450, 450), Image.BOX)).astype(np.int16)
    colour = np.abs(small[..., 0] - small[..., 2]).mean() + np.abs(small[..., 1] - small[..., 2]).mean()
    sea = (small.max(axis=2) <= 2).mean()
    return colour < 4 and sea > 0.03


def load_topo(ppd):
    """World height grid at `ppd` px/degree, x from 180 W, y from 90 N, in topo grey levels
    (about 26 m each). Returns (topo uint8 array, list of names used, fallback_mask)."""
    W, H = 360 * ppd, 180 * ppd
    # Start from GEBCO everywhere: 0..255 = 0..6400 m, here converted to 26 m levels
    g = Image.open(GEBCO).convert("L").resize((W, H), Image.BILINEAR)
    topo = np.clip(np.asarray(g).astype(np.float32) * (6400.0 / 255.0) / M_PER_LEVEL, 0, 255).astype(np.uint8)
    fallback = np.ones((H, W), bool)
    used = []
    T = 90 * ppd
    for name, (lon0, top) in TOPO.items():
        p = SRC / f"{name}.jpg"
        if not p.exists():
            print(f"  {name}: missing, using GEBCO there")
            continue
        if not _looks_like_heights(p):
            print(f"  {name}: {p.name} is not a grey height map (colour picture?), using GEBCO there")
            continue
        im = Image.open(p).convert("L").resize((T, T), Image.BOX)
        x0 = ((lon0 + 180) % 360) * ppd
        y0 = (90 - top) * ppd
        topo[y0:y0 + T, x0:x0 + T] = np.asarray(im)
        fallback[y0:y0 + T, x0:x0 + T] = False
        used.append(name)
    return topo, used, fallback


def load_land(ppd_expected=60):
    """Land mask from world.jpg (60 px/degree)."""
    col = np.asarray(Image.open(SRC / "world.jpg").convert("RGB")).astype(np.int16)
    assert col.shape[:2] == (180 * ppd_expected, 360 * ppd_expected), col.shape
    return ~is_sea(col[..., 0], col[..., 1], col[..., 2])
