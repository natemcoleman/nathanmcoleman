"""Stitch NASA tiled topography (a1..d2.jpg) + global bath.jpg into a Meridian theater.

Examples (run from repo root):
  # 1. Cook's 1769 South Pacific Theater (New Zealand to Tahiti across 180°):
  python tools/sail/make_earth_maps.py --name south-pacific-1769 \
      --title "South Pacific — Cook's 1769 Voyage" \
      --min-lat -44.0 --max-lat -15.0 --min-lon 170.0 --max-lon 213.0 \
      --start-lat -38.7 --start-lon 178.1

  # 2. High-detail Aotearoa / New Zealand (D2 tile):
  python tools/sail/make_earth_maps.py --name new-zealand \
      --title "Aotearoa / New Zealand (1769)" \
      --min-lat -47.5 --max-lat -34.0 --min-lon 166.0 --max-lon 179.0 \
      --start-lat -38.7 --start-lon 178.1

  # 3. High-detail Tahiti & Society Islands (A2 tile, 207°E..213°E = 153°W..147°W):
  python tools/sail/make_earth_maps.py --name tahiti \
      --title "Society Islands & Tahiti (1769)" \
      --min-lat -19.0 --max-lat -15.5 --min-lon 207.5 --max-lon 212.5 \
      --start-lat -17.9 --start-lon 210.2
"""
import argparse
import json
from pathlib import Path
import numpy as np
from PIL import Image

Image.MAX_IMAGE_PIXELS = None
ROOT = Path(__file__).resolve().parents[2]
ELE_DIR = ROOT / "static" / "sail" / "ele_data"
THEATERS_DIR = ROOT / "static" / "sail" / "assets" / "theaters"

# Each NASA tile spans 90x90 degrees using continuous 0..360°E longitude
TILES = [
    ("c1.jpg",   0.0,  90.0,   0.0, 90.0),
    ("d1.jpg",  90.0, 180.0,   0.0, 90.0),
    ("a1.jpg", 180.0, 270.0,   0.0, 90.0),
    ("b1.jpg", 270.0, 360.0,   0.0, 90.0),
    ("c2.jpg",   0.0,  90.0, -90.0,  0.0),
    ("d2.jpg",  90.0, 180.0, -90.0,  0.0),
    ("a2.jpg", 180.0, 270.0, -90.0,  0.0),
    ("b2.jpg", 270.0, 360.0, -90.0,  0.0),
]


def norm_lon_360(lon):
    return lon + 360.0 if lon < 0.0 else lon


def stitch_land_elevation(min_lat, max_lat, min_lon, max_lon, out_size):
    canvas = Image.new("L", (out_size, out_size), 0)
    lon_span = max_lon - min_lon
    lat_span = max_lat - min_lat

    for fname, t_lon0, t_lon1, t_lat0, t_lat1 in TILES:
        # Check overlap with requested bounding box
        ov_lon0 = max(min_lon, t_lon0)
        ov_lon1 = min(max_lon, t_lon1)
        ov_lat0 = max(min_lat, t_lat0)
        ov_lat1 = min(max_lat, t_lat1)
        if ov_lon1 <= ov_lon0 or ov_lat1 <= ov_lat0:
            continue

        tile_path = ELE_DIR / fname
        if not tile_path.exists():
            print(f"Warning: {fname} not found in {ELE_DIR}, leaving region as ocean.")
            continue

        with Image.open(tile_path) as im:
            tw, th = im.size
            # Source crop in tile pixel coordinates
            sx0 = int(round(((ov_lon0 - t_lon0) / 90.0) * tw))
            sx1 = int(round(((ov_lon1 - t_lon0) / 90.0) * tw))
            sy0 = int(round(((t_lat1 - ov_lat1) / 90.0) * th))
            sy1 = int(round(((t_lat1 - ov_lat0) / 90.0) * th))
            crop = im.crop((sx0, sy0, max(sx0 + 1, sx1), max(sy0 + 1, sy1))).convert("L")

            # Destination rectangle on output theater canvas
            dx0 = int(round(((ov_lon0 - min_lon) / lon_span) * out_size))
            dx1 = int(round(((ov_lon1 - min_lon) / lon_span) * out_size))
            dy0 = int(round(((max_lat - ov_lat1) / lat_span) * out_size))
            dy1 = int(round(((max_lat - ov_lat0) / lat_span) * out_size))
            resized = crop.resize((max(1, dx1 - dx0), max(1, dy1 - dy0)), Image.BILINEAR)
            canvas.paste(resized, (dx0, dy0))

    return np.asarray(canvas, dtype=np.float32)


def crop_bathymetry(min_lat, max_lat, min_lon, max_lon, out_size):
    bath_path = ELE_DIR / "bath.jpg"
    if not bath_path.exists():
        print("Note: bath.jpg not found; using uniform deep ocean.")
        return np.full((out_size, out_size), 128.0, dtype=np.float32)

    canvas = Image.new("L", (out_size, out_size), 128)
    lon_span = max_lon - min_lon
    lat_span = max_lat - min_lat

    with Image.open(bath_path) as im:
        bw, bh = im.size
        # Split into <=180°E and >180°E segments if box crosses the antimeridian
        segments = []
        if min_lon < 180.0 and max_lon > 180.0:
            segments.append((min_lon, 180.0, min_lon, 180.0))
            segments.append((180.0, max_lon, -180.0, max_lon - 360.0))
        elif min_lon >= 180.0:
            segments.append((min_lon, max_lon, min_lon - 360.0, max_lon - 360.0))
        else:
            segments.append((min_lon, max_lon, min_lon, max_lon))

        y0 = int(round(((90.0 - max_lat) / 180.0) * bh))
        y1 = int(round(((90.0 - min_lat) / 180.0) * bh))

        for seg_lon0, seg_lon1, world_lon0, world_lon1 in segments:
            sx0 = int(round(((world_lon0 + 180.0) / 360.0) * bw))
            sx1 = int(round(((world_lon1 + 180.0) / 360.0) * bw))
            crop = im.crop((sx0, y0, max(sx0 + 1, sx1), max(y0 + 1, y1))).convert("L")

            dx0 = int(round(((seg_lon0 - min_lon) / lon_span) * out_size))
            dx1 = int(round(((seg_lon1 - min_lon) / lon_span) * out_size))
            resized = crop.resize((max(1, dx1 - dx0), out_size), Image.BILINEAR)
            canvas.paste(resized, (dx0, 0))

    return np.asarray(canvas, dtype=np.float32)


def build_theater(args):
    min_lon = norm_lon_360(args.min_lon)
    max_lon = norm_lon_360(args.max_lon)
    start_lon = norm_lon_360(args.start_lon)
    if max_lon <= min_lon:
        max_lon += 360.0
    if start_lon < min_lon:
        start_lon += 360.0

    land_raw = stitch_land_elevation(args.min_lat, args.max_lat, min_lon, max_lon, args.size)
    bath_raw = crop_bathymetry(args.min_lat, args.max_lat, min_lon, max_lon, args.size)

    # Filter out JPEG compression noise over water (<= 4 out of 255)
    is_land = land_raw > 4.0
    land_m = np.where(is_land, ((land_raw - 4.0) / 251.0) * args.max_elev, 0.0)

    # bath.jpg: bright (255) = shallow shelf (-2m), dark (0) = abyssal ocean (-5500m)
    ocean_m = -2.0 - ((255.0 - bath_raw) / 255.0) * 5500.0
    elev_m = np.where(is_land, np.maximum(2.0, land_m), ocean_m)

    min_elev = float(elev_m.min())
    max_elev = float(elev_m.max())
    span = max(1.0, max_elev - min_elev)
    quant = np.round(np.clip((elev_m - min_elev) / span, 0.0, 1.0) * 65535.0).astype(np.uint16)

    rgb = np.zeros((args.size, args.size, 3), dtype=np.uint8)
    rgb[..., 0] = (quant >> 8).astype(np.uint8)
    rgb[..., 1] = (quant & 255).astype(np.uint8)
    rgb[..., 2] = np.where(is_land, 255, 0).astype(np.uint8)

    out_dir = THEATERS_DIR / args.name
    out_dir.mkdir(parents=True, exist_ok=True)
    Image.fromarray(rgb, mode="RGB").save(out_dir / "heightmap_16bit.png", optimize=True)

    manifest = {
        "id": args.name,
        "title": args.title,
        "minLat": args.min_lat,
        "maxLat": args.max_lat,
        "minLon": round(min_lon, 4),
        "maxLon": round(max_lon, 4),
        "startLat": args.start_lat,
        "startLon": round(start_lon, 4),
        "minElevM": round(min_elev, 2),
        "maxElevM": round(max_elev, 2),
        "width": args.size,
        "height": args.size,
        "credit": "NASA Visible Earth Topography & Bathymetry",
    }
    (out_dir / "theater.json").write_text(json.dumps(manifest, indent=2), encoding="utf-8")

    # Update index of available theaters
    index_file = THEATERS_DIR / "index.json"
    existing = json.loads(index_file.read_text(encoding="utf-8")) if index_file.exists() else []
    existing = [t for t in existing if t.get("id") != args.name]
    existing.append({"id": args.name, "title": args.title})
    index_file.write_text(json.dumps(existing, indent=2), encoding="utf-8")

    land_pct = 100.0 * float(is_land.mean())
    print(f"Built {out_dir.relative_to(ROOT)} ({land_pct:.1f}% land, {min_elev:.0f}m .. +{max_elev:.0f}m)")


if __name__ == "__main__":
    p = argparse.ArgumentParser()
    p.add_argument("--name", required=True, help="Slug folder name under static/sail/assets/theaters/")
    p.add_argument("--title", required=True, help="Display title in game")
    p.add_argument("--min-lat", type=float, required=True)
    p.add_argument("--max-lat", type=float, required=True)
    p.add_argument("--min-lon", type=float, required=True, help="Western longitude (-180..360)")
    p.add_argument("--max-lon", type=float, required=True, help="Eastern longitude (-180..360)")
    p.add_argument("--start-lat", type=float, required=True)
    p.add_argument("--start-lon", type=float, required=True)
    p.add_argument("--max-elev", type=float, default=3200.0)
    p.add_argument("--size", type=int, default=1024)
    build_theater(p.parse_args())