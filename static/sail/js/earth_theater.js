import * as THREE from 'three';
import { DEG2RAD, METERS_PER_DEG, TUTORIAL_METERS_PER_DEG, latLonDeltaToMeters } from './world.js?v=20261216f';

export function createEarthTheater(scene) {
  let manifest = null;
  let pixels = null;
  let width = 0;
  let height = 0;
  let coastOverlayCanvas = null;
  let cachedGlobalImg = null;
  let cachedGlobalUrl = null;
  // Detailed real-world heights: NASA Blue Marble topography (about 1 km per pixel), cut into
  // 10°×10° tiles by tools/sail/make_height_tiles.py, with the coastline from the colour map.
  // 8-bit: 0..19 sea (19 at the shore), 20 low land, 21..255 land at (v - 20) × 28 m.
  // Tiles near the ship load in the background; elsewhere the coarse GEBCO image is used.
  const HEIGHT_TILE_DIR = './assets/tiles/height';
  let heightIndex = null;                              // { D, ppd, mPer, has: Uint8Array(648) }
  const heightTiles = new Array(648).fill(null);       // { px: Uint8Array, n, used } | 'loading' | 'failed'
  const tileSlot = (lat0, lon0, D) => ((lat0 + 90) / D) * (360 / D) + (lon0 + 180) / D;
  const decodeHeight = (v) => (v < 20 ? -8 - (19 - v) * 11.5 : v === 20 ? 1.5 : (v - 20) * heightIndex.mPer);
  async function loadHeightIndex() {
    if (heightIndex) return;
    try {
      const j = await (await fetch(`${HEIGHT_TILE_DIR}/index.json`)).json();
      const D = j.tileDeg, has = new Uint8Array((180 / D) * (360 / D));
      for (const k of j.tiles) { const [a, b] = k.split('_').map(Number); has[tileSlot(a, b, D)] = 1; }
      heightIndex = { D, ppd: j.pxPerDeg, mPer: j.mPerLevel, has };
    } catch { /* GEBCO only */ }
  }
  function loadHeightTile(slot, lat0, lon0) {
    heightTiles[slot] = 'loading';
    return loadImage(`${HEIGHT_TILE_DIR}/${lat0}_${lon0}.png`).then((img) => {
      const c = document.createElement('canvas');
      c.width = img.width; c.height = img.height;
      const ctx = c.getContext('2d', { willReadFrequently: true });
      ctx.drawImage(img, 0, 0);
      const rgba = ctx.getImageData(0, 0, img.width, img.height).data;
      const px = new Uint8Array(img.width * img.height);
      for (let i = 0; i < px.length; i++) px[i] = rgba[i * 4];
      heightTiles[slot] = { px, n: img.width, used: performance.now() };
      const loaded = heightTiles.map((t, i) => [t, i]).filter(([t]) => t && typeof t === 'object');
      if (loaded.length > 16) { loaded.sort((a, b) => a[0].used - b[0].used); heightTiles[loaded[0][1]] = null; }
      terrainDirty = true; // rebuild the terrain with the sharper heights
    }).catch(() => { heightTiles[slot] = 'failed'; });
  }
  // Detailed height at a point, or null when no tile covers it (yet)
  let coarseOnly = false; // while drawing the whole-map overlay: don't fetch every tile
  function sampleTileHeight(lat, lon) {
    if (!heightIndex || coarseOnly) return null;
    const D = heightIndex.D, wl = wrapLon180(lon);
    const lat0 = Math.floor(lat / D) * D, lon0 = Math.floor(wl / D) * D;
    if (lat0 < -90 || lat0 >= 90) return null;
    const slot = tileSlot(lat0, lon0, D);
    if (!heightIndex.has[slot]) return null;
    const t = heightTiles[slot];
    if (!t || typeof t !== 'object') { if (!t) loadHeightTile(slot, lat0, lon0); return null; }
    const ppd = heightIndex.ppd, N = t.n;
    const fx = (wl - lon0) * ppd - 0.5, fy = (lat0 + D - lat) * ppd - 0.5;
    const x0 = Math.max(0, Math.min(N - 2, Math.floor(fx))), y0 = Math.max(0, Math.min(N - 2, Math.floor(fy)));
    const tx = Math.max(0, Math.min(1, fx - x0)), ty = Math.max(0, Math.min(1, fy - y0));
    const i = y0 * N + x0;
    const h00 = decodeHeight(t.px[i]), h10 = decodeHeight(t.px[i + 1]);
    const h01 = decodeHeight(t.px[i + N]), h11 = decodeHeight(t.px[i + N + 1]);
    return (h00 * (1 - tx) + h10 * tx) * (1 - ty) + (h01 * (1 - tx) + h11 * tx) * ty;
  }
  // Load the detailed tiles in a 3×3 block around a point; resolves when they are in
  function ensureTilesAround(lat, lon) {
    if (!heightIndex) return Promise.resolve();
    const D = heightIndex.D, jobs = [];
    for (let a = -1; a <= 1; a++) {
      for (let b = -1; b <= 1; b++) {
        const la = lat + a * D, lo = wrapLon180(lon + b * D);
        const lat0 = Math.floor(la / D) * D, lon0 = Math.floor(lo / D) * D;
        if (lat0 < -90 || lat0 >= 90) continue;
        const slot = tileSlot(lat0, lon0, D);
        if (heightIndex.has[slot] && !heightTiles[slot]) jobs.push(loadHeightTile(slot, lat0, lon0));
        sampleLandColor(la, lo); // starts the colour tile too
      }
    }
    return Promise.all(jobs);
  }

  // Real-world land colours: NASA Blue Marble Next Generation (public domain), 500 m per
  // pixel, cut into 10°×10° tiles by tools/sail/make_color_tiles.py. Tiles load around the
  // ship as she sails; until a tile arrives (or where it has no land) land is coloured by height.
  const COLOR_TILE_DIR = './assets/tiles/color';
  let colorIndex = null;               // { tileDeg, pxPerDeg, tiles: Set }
  const colorTiles = new Map();        // key -> { px, size } | 'loading' | 'failed'
  const SRGB_TO_LINEAR = new Float32Array(256).map((_, i) => Math.pow(i / 255, 2.2));
  const LAND_BRIGHTEN = 1.6; // the satellite mosaic is dark; lift it toward the game's lighting
  const landColor = { r: 0, g: 0, b: 0 };
  function colorTileFor(lat, lon) {
    if (!colorIndex) return null;
    const D = colorIndex.tileDeg;
    const wl = wrapLon180(lon);
    const lat0 = Math.floor(lat / D) * D, lon0 = Math.floor(wl / D) * D;
    const key = `${lat0}_${lon0}`;
    if (!colorIndex.tiles.has(key)) return null;
    const t = colorTiles.get(key);
    if (t && typeof t === 'object') { t.used = performance.now(); return { t, lat0, lon0, wl }; }
    if (!t) loadColorTile(key);
    return null;
  }
  async function loadColorTile(key) {
    colorTiles.set(key, 'loading');
    try {
      const img = await loadImage(`${COLOR_TILE_DIR}/${key}.jpg`);
      const c = document.createElement('canvas');
      c.width = img.width; c.height = img.height;
      const ctx = c.getContext('2d', { willReadFrequently: true });
      ctx.drawImage(img, 0, 0);
      colorTiles.set(key, { px: ctx.getImageData(0, 0, img.width, img.height).data, size: img.width, used: performance.now() });
      // Keep at most 12 tiles in memory
      const loaded = [...colorTiles.entries()].filter(([, v]) => typeof v === 'object');
      if (loaded.length > 12) {
        loaded.sort((a, b) => a[1].used - b[1].used);
        colorTiles.delete(loaded[0][0]);
      }
      terrainDirty = true; // rebuild the terrain with the new colours
    } catch { colorTiles.set(key, 'failed'); }
  }
  // Average of the four nearest map pixels that show land (sea pixels are skipped so coasts
  // don't turn blue). Returns null for sea or a tile not loaded yet; the caller colours by height.
  function sampleLandColor(lat, lon) {
    const hit = colorTileFor(lat, lon);
    if (!hit) return null;
    const { t, lat0, lon0, wl } = hit;
    const ppd = colorIndex.pxPerDeg, N = t.size;
    const fx = (wl - lon0) * ppd - 0.5, fy = (lat0 + colorIndex.tileDeg - lat) * ppd - 0.5;
    const x0 = Math.floor(fx), y0 = Math.floor(fy), tx = fx - x0, ty = fy - y0;
    let r = 0, g = 0, b = 0, wsum = 0;
    for (let k = 0; k < 4; k++) {
      const dx = k & 1, dy = k >> 1;
      const x = Math.min(N - 1, Math.max(0, x0 + dx)), y = Math.min(N - 1, Math.max(0, y0 + dy));
      const idx = (y * N + x) * 4;
      const pr = t.px[idx], pg = t.px[idx + 1], pb = t.px[idx + 2];
      const pm = Math.max(pr, pg, pb);
      if ((pr < 150 && ((pb > pg + 6 && pb > pr + 6) || (pb > pr + 15 && pb * 5 >= pg * 3)))
        || (pm < 70 && pb > pr + 5 && pb * 2 >= pg) || (pm < 20 && pb >= pg - 1 && pb >= pr) || pm < 12) continue; // sea, incl. shallow banks and very dark water
      const w = (dx ? tx : 1 - tx) * (dy ? ty : 1 - ty) + 1e-4;
      r += SRGB_TO_LINEAR[pr] * w; g += SRGB_TO_LINEAR[pg] * w; b += SRGB_TO_LINEAR[pb] * w; wsum += w;
    }
    if (!wsum) return null;
    landColor.r = Math.min(1, (r / wsum) * LAND_BRIGHTEN);
    landColor.g = Math.min(1, (g / wsum) * LAND_BRIGHTEN);
    landColor.b = Math.min(1, (b / wsum) * LAND_BRIGHTEN);
    return landColor;
  }
  async function loadColorMap() {
    if (colorIndex) return;
    try {
      const res = await fetch(`${COLOR_TILE_DIR}/index.json`);
      const j = await res.json();
      colorIndex = { tileDeg: j.tileDeg, pxPerDeg: j.pxPerDeg, tiles: new Set(j.tiles) };
      terrainDirty = true;
    } catch { /* keep the height-based colours */ }
  }

  // The patch around the ship is a grid that is finest at the centre (about 50 m between
  // vertices) and coarser toward its edges (about 400 m), where it is far away and hazy anyway.
  // 60 km across, so tall coasts show up to about 30 km off on the big real-world map.
  // Rebuilds are spread over several frames (a few ms each) into a second copy of the grid,
  // which is swapped in when finished, so the finer grid costs no stutter.
  const SEGMENTS = 360;
  let terrainVersion = 0;
  let terrainDirty = false;
  const PATCH_METERS = 60000;
  const GRID_A = 0.3; // centre spacing as a fraction of an even grid's spacing
  const warp = (u) => u * (GRID_A + (1 - GRID_A) * u * u);           // u in [-1, 1]
  const unwarp = (w) => {                                             // inverse, by Newton's method
    let u = w;
    for (let i = 0; i < 6; i++) u -= (warp(u) - w) / (GRID_A + 3 * (1 - GRID_A) * u * u);
    return u;
  };
  const terrainGeo = new THREE.PlaneGeometry(PATCH_METERS, PATCH_METERS, SEGMENTS, SEGMENTS);
  terrainGeo.rotateX(-Math.PI / 2);
  {
    const pos = terrainGeo.attributes.position, half = PATCH_METERS / 2;
    for (let i = 0; i < pos.count; i++) {
      pos.setX(i, warp(pos.getX(i) / half) * half);
      pos.setZ(i, warp(pos.getZ(i) / half) * half);
    }
  }
  // Small ridges and gullies on land, fixed to the world, finer than the elevation data
  // (about 210 m per pixel at game scale). Display only: coastlines and soundings are unchanged.
  const hash = (x, y) => { const h = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return h - Math.floor(h); };
  function valueNoise(x, y) {
    const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi;
    const sx = xf * xf * (3 - 2 * xf), sy = yf * yf * (3 - 2 * yf);
    const a = hash(xi, yi), b = hash(xi + 1, yi), c = hash(xi, yi + 1), d = hash(xi + 1, yi + 1);
    return (a + (b - a) * sx) + ((c + (d - c) * sx) - (a + (b - a) * sx)) * sy;
  }
  function landDetail(lat, lon, elevM) {
    if (elevM < 12) return 0;
    const x = lon * METERS_PER_DEG * Math.cos(lat * DEG2RAD), y = lat * METERS_PER_DEG;
    let n = 0, amp = 1, f = 1 / 420, total = 0;
    for (let o = 0; o < 3; o++) { n += (1 - Math.abs(valueNoise(x * f, y * f) * 2 - 1)) * amp; total += amp; amp *= 0.5; f *= 2.1; }
    n = n / total - 0.5;                       // ridged, about -0.5..0.5
    const fade = Math.min(1, (elevM - 12) / 120); // flat near the shore so beaches stay put
    return n * Math.min(elevM, 1400) * 0.22 * fade;
  }
  terrainGeo.setAttribute('color', new THREE.BufferAttribute(new Float32Array((SEGMENTS + 1) * (SEGMENTS + 1) * 3), 3));
  // The copy that the next rebuild is written into
  const backGeo = terrainGeo.clone();

  const terrainMesh = new THREE.Mesh(
    terrainGeo,
    new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, flatShading: true })
  );
  terrainMesh.visible = false;
  terrainMesh.frustumCulled = false;
  scene.add(terrainMesh);

  function loadImage(src) {
    return new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = reject;
      img.src = src;
    });
  }

  function wrapLon180(lon) {
    return (((lon + 180) % 360) + 360) % 360 - 180;
  }

  // Bilinear pixel lookup so terrain slopes are smooth and never stair-step
  function sampleRawBilinear(u, v) {
    const fx = THREE.MathUtils.clamp(u, 0, 1) * (width - 1);
    const fy = THREE.MathUtils.clamp(v, 0, 1) * (height - 1);
    const x0 = Math.floor(fx), y0 = Math.floor(fy);
    const x1 = Math.min(width - 1, x0 + 1), y1 = Math.min(height - 1, y0 + 1);
    const tx = fx - x0, ty = fy - y0;

    const c00 = pixels[(y0 * width + x0) * 4];
    const c10 = pixels[(y0 * width + x1) * 4];
    const c01 = pixels[(y1 * width + x0) * 4];
    const c11 = pixels[(y1 * width + x1) * 4];
    return (c00 * (1 - tx) + c10 * tx) * (1 - ty) + (c01 * (1 - tx) + c11 * tx) * ty;
  }

  function sampleElevationMeters(lat, lon) {
    if (!manifest || !pixels) return null;

    if (manifest.isGlobalEquirect) {
      if (lat < -90 || lat > 90) return -3000;
      const wLon = wrapLon180(lon);
      const u = (wLon + 180) / 360;
      const v = (90 - lat) / 180;
      const detailed = sampleTileHeight(lat, lon);
      const val = detailed === null ? sampleRawBilinear(u, v) : 0;
      let elev = detailed !== null ? detailed : val > 2.0
        ? Math.max(1.5, (val / 255) * manifest.maxElevM)
        // Smooth coastal shelf apron (val 0..2 from bilinear bleed near shore)
        : -220.0 + (val / 2.0) * 212.0;
      // Islets the image is too coarse to show: a cone with a shallow shelf around it
      if (manifest.islets && detailed === null) {
        for (const it of manifest.islets) {
          const dLat = lat - it.lat;
          if (dLat > it.r * 2 || dLat < -it.r * 2) continue;
          const dLon = (wrapLon180(lon - it.lon)) * Math.cos(it.lat * DEG2RAD);
          const d = Math.hypot(dLat, dLon) / it.r;
          if (d >= 2) continue;
          const e = d < 1 ? Math.max(1.5, it.h * Math.pow(1 - d, 1.2)) : -8 - (d - 1) * 180;
          if (e > elev) elev = e;
        }
      }
      // Straits too narrow for the image: carve a navigable channel along each one
      if (manifest.channels && elev > -30) {
        for (const ch of manifest.channels) {
          if (!ch.box) {
            const la = ch.pts.map((p) => p[0]), lo = ch.pts.map((p) => p[1]);
            const wMax = Math.max(ch.w, ...ch.pts.map((p) => p[2] || 0));
            ch.box = [Math.min(...la) - wMax * 1.6, Math.max(...la) + wMax * 1.6, Math.min(...lo) - wMax * 3, Math.max(...lo) + wMax * 3];
          }
          const [a0, a1, o0, o1] = ch.box;
          if (lat < a0 || lat > a1) continue;
          lon = (o0 + o1) / 2 + wrapLon180(lon - (o0 + o1) / 2); // the channel's own side of the seam
          if (lon < o0 || lon > o1) continue;
          const c = Math.cos(lat * DEG2RAD);
          // Distance to the line, measured in half-widths (1 = the channel edge)
          let best = Infinity;
          for (let i = 0; i < ch.pts.length - 1; i++) {
            const [y1, x1, w1 = ch.w] = ch.pts[i], [y2, x2, w2 = ch.w] = ch.pts[i + 1];
            const ax = (x1 - lon) * c, ay = y1 - lat, bx = (x2 - lon) * c, by = y2 - lat;
            const dx = bx - ax, dy = by - ay;
            const t = Math.max(0, Math.min(1, -(ax * dx + ay * dy) / (dx * dx + dy * dy)));
            best = Math.min(best, Math.hypot(ax + dx * t, ay + dy * t) / (w1 + (w2 - w1) * t));
          }
          if (best < 1) elev = Math.min(elev, -30 - 40 * (1 - best));
          else if (best < 1.6 && elev > 0) elev = Math.min(elev, 1.5 + (elev - 1.5) * (best - 1) / 0.6);
        }
      }
      return elev;
    }

    const u = (lon - manifest.minLon) / (manifest.maxLon - manifest.minLon);
    const v = (manifest.maxLat - lat) / (manifest.maxLat - manifest.minLat);
    if (u < 0 || u > 1 || v < 0 || v > 1) return -3500;

    const px = Math.min(width - 1, Math.max(0, Math.floor(u * (width - 1))));
    const py = Math.min(height - 1, Math.max(0, Math.floor(v * (height - 1))));
    const idx = (py * width + px) * 4;
    const raw16 = (pixels[idx] << 8) | pixels[idx + 1];
    return manifest.minElevM + (raw16 / 65535) * (manifest.maxElevM - manifest.minElevM);
  }

  function buildCoastOverlayCanvas() {
    // Whole-ocean theaters get roughly one overlay pixel per source pixel so coasts stay crisp
    // when zoomed in on the chart; small regional maps keep the old 1024² overlay.
    let outW = 1024, outH = 1024;
    if (manifest.isGlobalEquirect) {
      const pxPerDeg = width / 360;
      outW = Math.min(4096, Math.round((manifest.maxLon - manifest.minLon) * pxPerDeg));
      outH = Math.min(4096, Math.round((manifest.maxLat - manifest.minLat) * pxPerDeg));
    }
    coastOverlayCanvas = document.createElement('canvas');
    coastOverlayCanvas.width = outW;
    coastOverlayCanvas.height = outH;
    const pctx = coastOverlayCanvas.getContext('2d');
    const out = pctx.createImageData(outW, outH);
    coarseOnly = true;

    for (let y = 0; y < outH; y++) {
      const lat = manifest.maxLat - ((y + 0.5) / outH) * (manifest.maxLat - manifest.minLat);
      for (let x = 0; x < outW; x++) {
        const lon = manifest.minLon + ((x + 0.5) / outW) * (manifest.maxLon - manifest.minLon);
        const elevM = sampleElevationMeters(lat, lon);
        if (elevM <= 0) continue;
        const shade = Math.min(45, Math.max(0, elevM / 60));
        const idx = (y * outW + x) * 4;
        out.data[idx]     = 118 - shade * 0.4;
        out.data[idx + 1] = 136 - shade * 0.3;
        out.data[idx + 2] = 92 - shade * 0.3;
        out.data[idx + 3] = 235;
      }
    }
    coarseOnly = false;
    pctx.putImageData(out, 0, 0);
  }

  function ingest(json, img) {
    manifest = json;
    width = img.width;
    height = img.height;
    const c = document.createElement('canvas');
    c.width = width;
    c.height = height;
    const ctx = c.getContext('2d', { willReadFrequently: true });
    ctx.drawImage(img, 0, 0);
    pixels = ctx.getImageData(0, 0, width, height).data;

    buildCoastOverlayCanvas();
    // The real-world map's chart uses a sharper land layer made from the Blue Marble data
    // (tools/sail/make_chart_coast.py), so small islands like the Bahamas show up.
    if (json.isGlobalEquirect && json.minLon === 5 && json.maxLon === 365 && json.minLat === -76 && json.maxLat === 73) {
      loadImage('./assets/tiles/chart_coast.png').then((im) => { if (manifest === json) coastOverlayCanvas = im; }).catch(() => {});
    }
    terrainMesh.visible = true;
    anchorLat = null;
    anchorLon = null;
  }

  async function loadGlobalPng(pngUrl, regionConfig) {
    try {
      if (!cachedGlobalImg || cachedGlobalUrl !== pngUrl) {
        cachedGlobalImg = await loadImage(pngUrl);
        cachedGlobalUrl = pngUrl;
      }
      loadColorMap(); // in the background: the land is recoloured when it arrives
      await loadHeightIndex();
      ingest(
        {
          isGlobalEquirect: true,
          minElevM: -220,
          maxElevM: 6400,
          credit: 'GEBCO_08 Global Elevation (5400x2700)',
          ...regionConfig,
        },
        cachedGlobalImg
      );
      return true;
    } catch {
      return false;
    }
  }

  async function loadFromUrl(baseUrl) {
    try {
      const res = await fetch(`${baseUrl}/theater.json`);
      if (!res.ok) return false;
      const json = await res.json();
      const img = await loadImage(`${baseUrl}/heightmap_16bit.png`);
      ingest(json, img);
      return true;
    } catch {
      return false;
    }
  }

  async function loadFromFiles(fileList) {
    let jsonFile = null, pngFile = null;
    for (const f of fileList) {
      if (f.name === 'theater.json') jsonFile = f;
      if (f.name === 'heightmap_16bit.png') pngFile = f;
    }
    if (!jsonFile || !pngFile) return false;
    const json = JSON.parse(await jsonFile.text());
    const url = URL.createObjectURL(pngFile);
    const img = await loadImage(url);
    URL.revokeObjectURL(url);
    ingest(json, img);
    return true;
  }

  function clear() {
    manifest = null;
    pixels = null;
    coastOverlayCanvas = null;
    terrainMesh.visible = false;
  }

  function isLand(lat, lon) {
    const elev = sampleElevationMeters(lat, lon);
    return elev !== null && elev > 0.0;
  }

  // Raycast along a compass bearing from the ship to find the first landfall (for Spyglass bearings)
  function raycastLandAlongBearing(startLat, startLon, bearingRad, maxMeters = 22000, stepM = 250, startM = 400) {
    if (!manifest || !pixels) return null;
    const cosLat = Math.cos(startLat * DEG2RAD);
    for (let d = startM; d <= maxMeters; d += stepM) {
      const lat = startLat + (Math.cos(bearingRad) * d) / METERS_PER_DEG;
      const lon = startLon + (Math.sin(bearingRad) * d) / (METERS_PER_DEG * cosLat);
      const elev = sampleElevationMeters(lat, lon);
      if (elev !== null && elev > 0.0) {
        return { lat, lon, distMeters: d, elevM: Math.round(elev) };
      }
    }
    return null;
  }

  // Lock terrain vertices to fixed world lat/lon coordinates so peaks NEVER morph as the ship moves
  let anchorLat = null, anchorLon = null, lastRebuildMs = 0;
  let builtScale = METERS_PER_DEG;
  let job = null; // a rebuild in progress: { geo, anchorLat, anchorLon, cosLat, vScale, i }
  const SLICE_MS = 4;

  function startJob(focusLat, focusLon) {
    ensureTilesAround(focusLat, focusLon); // keep the next tiles coming ahead of the ship
    // Snap anchor to a fixed 0.1° world grid
    const aLat = Math.round(focusLat * 10) / 10, aLon = Math.round(focusLon * 10) / 10;
    job = {
      geo: terrainMesh.geometry === terrainGeo ? backGeo : terrainGeo,
      anchorLat: aLat, anchorLon: aLon, cosLat: Math.cos(aLat * DEG2RAD),
      // Land heights. The map is squeezed sideways (a degree is 13.3 km here, 111 km on Earth),
      // so true heights would make every coast a cliff. Real-world map: 60% of the true height
      // (30% was too low to see land easily, Nathan, Dec 2026).
      // The compact tutorial scale keeps 65%.
      vScale: METERS_PER_DEG === TUTORIAL_METERS_PER_DEG ? 0.65 : 0.6,
      i: 0,
    };
  }

  function runJob(budgetMs) {
    const { geo, anchorLat: aLat, anchorLon: aLon, cosLat, vScale } = job;
    const pos = geo.attributes.position;
    const col = geo.attributes.color;
    const t0 = performance.now();
    let i = job.i;
    while (i < pos.count) {
      const end = Math.min(pos.count, i + 2000);
      for (; i < end; i++) {
        const vx = pos.getX(i);
        const vz = pos.getZ(i);
        const vLat = aLat - vz / METERS_PER_DEG;
        const vLon = aLon + vx / (METERS_PER_DEG * cosLat);
        const elevM = sampleElevationMeters(vLat, vLon);

        const shown = elevM + landDetail(vLat, vLon, elevM);
        // Land always stands at least 18 m out of the water (beach ridge and trees), or low
        // islands like the Bahamas vanish into the horizon
        const y = elevM > 0 ? Math.max(18, shown * vScale + 14) : elevM > -8 ? Math.max(-10, elevM * 0.65) : -16;
        pos.setY(i, y);

        // Polar coasts (Antarctica, Alaska, South Georgia) are snow and ice down to the shore
        const snowLine = Math.abs(vLat) > 64 ? -1 : Math.abs(vLat) > 52 ? 260 : Infinity;
        const real = elevM > 0 && manifest.isGlobalEquirect ? sampleLandColor(vLat, vLon) : null;
        if (real) col.setXYZ(i, real.r, real.g, real.b);
        // Sea floor past the edge of the 14 km sea plane is seen from afar (and from Go Ashore):
        // colour it like deep water, not sand, so the horizon doesn't show a beige band.
        else if (elevM <= -40) col.setXYZ(i, 0.04, 0.2, 0.33);
        else if (elevM <= 2.5) col.setXYZ(i, 0.85, 0.76, 0.56);
        else if (shown >= snowLine) col.setXYZ(i, 0.9, 0.93, 0.96);
        else if (shown < 550) col.setXYZ(i, 0.29, 0.45, 0.28);
        else if (shown < 1600) col.setXYZ(i, 0.43, 0.41, 0.37);
        else col.setXYZ(i, 0.88, 0.90, 0.93);
      }
      if (performance.now() - t0 > budgetMs) break;
    }
    job.i = i;
    if (i < pos.count) return;
    // Finished: show it. (The material is flat-shaded, so no vertex normals are needed.)
    pos.needsUpdate = true;
    col.needsUpdate = true;
    terrainMesh.geometry = geo;
    anchorLat = job.anchorLat;
    anchorLon = job.anchorLon;
    job = null;
    terrainVersion++;
  }

  // The patch is built around `focus` (the ship, or the Go Ashore camera) and placed relative to the ship,
  // which is always the scene origin.
  function updateTerrainAroundShip(shipLat, shipLon, focusLat = shipLat, focusLon = shipLon) {
    if (!manifest || !pixels) return;
    if (builtScale !== METERS_PER_DEG) { builtScale = METERS_PER_DEG; anchorLat = null; }
    const nowMs = performance.now();
    if (anchorLat === null) {
      // Nothing usable on screen yet: build it all now
      startJob(focusLat, focusLon);
      runJob(Infinity);
      terrainDirty = false;
      lastRebuildMs = nowMs;
    } else if (!job) {
      const distFromAnchor = Math.hypot(...Object.values(latLonDeltaToMeters(focusLat, focusLon, anchorLat, anchorLon)));
      // At high warp the ship can cross the patch quickly: start a rebuild at most four times a second
      if ((distFromAnchor > 9000 || terrainDirty) && nowMs - lastRebuildMs > 250) {
        lastRebuildMs = nowMs;
        terrainDirty = false;
        startJob(focusLat, focusLon);
      }
    }
    if (job) runJob(SLICE_MS);

    // Translate the rigid terrain mesh smoothly relative to the ship
    const { dx, dz } = latLonDeltaToMeters(anchorLat, anchorLon, shipLat, shipLon);
    terrainMesh.position.set(dx, 0, dz);
  }

  // Height of the rendered terrain patch (bilinear over its grid), so props sit on the visible ground.
  function getTerrainHeightAt(lat, lon) {
    if (anchorLat === null) return null;
    const { dx, dz } = latLonDeltaToMeters(lat, lon, anchorLat, anchorLon);
    const half = PATCH_METERS / 2;
    if (Math.abs(dx) >= half || Math.abs(dz) >= half) return null;
    const fx = ((unwarp(dx / half) + 1) / 2) * SEGMENTS, fz = ((unwarp(dz / half) + 1) / 2) * SEGMENTS;
    if (fx < 0 || fz < 0 || fx >= SEGMENTS || fz >= SEGMENTS) return null;
    const c0 = Math.floor(fx), r0 = Math.floor(fz), tx = fx - c0, tz = fz - r0;
    const pos = terrainMesh.geometry.attributes.position;
    const h = (r, c) => pos.getY(r * (SEGMENTS + 1) + c);
    return (h(r0, c0) * (1 - tx) + h(r0, c0 + 1) * tx) * (1 - tz) + (h(r0 + 1, c0) * (1 - tx) + h(r0 + 1, c0 + 1) * tx) * tz;
  }

  return {
    getTerrainHeightAt,
    getTerrainMesh: () => terrainMesh,
    ensureTilesAround,
    getTerrainVersion: () => terrainVersion,
    isActive: () => !!manifest,
    getManifest: () => manifest,
    getCoastOverlayCanvas: () => coastOverlayCanvas,
    loadGlobalPng,
    loadFromUrl,
    loadFromFiles,
    clear,
    sampleElevationMeters,
    isLand,
    raycastLandAlongBearing,
    updateTerrainAroundShip,
  };
}
