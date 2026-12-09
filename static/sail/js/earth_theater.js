import * as THREE from 'three';
import { DEG2RAD, METERS_PER_DEG, TUTORIAL_METERS_PER_DEG, latLonDeltaToMeters } from './world.js?v=20261209d';

export function createEarthTheater(scene) {
  let manifest = null;
  let pixels = null;
  let width = 0;
  let height = 0;
  let coastOverlayCanvas = null;
  let cachedGlobalImg = null;
  let cachedGlobalUrl = null;
  // Real-world land colours: NASA Blue Marble (topography & bathymetry, public domain),
  // 2576×1288, the same image the Moon Rover game uses for its Earth.
  const COLOR_MAP_URL = './assets/theaters/earth_color_2576.jpg';
  let colorPixels = null, colorW = 0, colorH = 0;
  const SRGB_TO_LINEAR = new Float32Array(256).map((_, i) => Math.pow(i / 255, 2.2));
  const LAND_BRIGHTEN = 1.7; // the satellite mosaic is dark; lift it toward the game's lighting
  const landColor = { r: 0, g: 0, b: 0 };
  // Average of the four nearest map pixels that show land (sea pixels are skipped so coasts
  // don't turn blue). Returns null when all four are sea; the caller then colours by height.
  function sampleLandColor(lat, lon) {
    if (!colorPixels) return null;
    const fx = (((wrapLon180(lon) + 180) / 360) * colorW) - 0.5;
    const fy = ((90 - lat) / 180) * colorH - 0.5;
    const x0 = Math.floor(fx), y0 = Math.floor(fy), tx = fx - x0, ty = fy - y0;
    let r = 0, g = 0, b = 0, wsum = 0;
    for (let k = 0; k < 4; k++) {
      const dx = k & 1, dy = k >> 1;
      const x = ((x0 + dx) % colorW + colorW) % colorW, y = Math.min(colorH - 1, Math.max(0, y0 + dy));
      const idx = (y * colorW + x) * 4;
      const pr = colorPixels[idx], pg = colorPixels[idx + 1], pb = colorPixels[idx + 2];
      if (pb > pg + 6 && pb > pr + 6) continue; // sea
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
    if (colorPixels) return;
    try {
      const img = await loadImage(COLOR_MAP_URL);
      const c = document.createElement('canvas');
      c.width = colorW = img.width; c.height = colorH = img.height;
      const ctx = c.getContext('2d', { willReadFrequently: true });
      ctx.drawImage(img, 0, 0);
      colorPixels = ctx.getImageData(0, 0, colorW, colorH).data;
      anchorLat = null; // rebuild the terrain with the new colours
    } catch { /* keep the height-based colours */ }
  }

  // The patch around the ship is a grid that is finest at the centre (about 55 m between
  // vertices) and coarser toward its edges (about 700 m), where it is far away and hazy anyway.
  // 60 km across, so tall coasts show up to about 30 km off on the big real-world map.
  const SEGMENTS = 220;
  let terrainVersion = 0;
  const PATCH_METERS = 60000;
  const GRID_A = 0.2; // centre spacing as a fraction of an even grid's spacing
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
      const val = sampleRawBilinear(u, v);
      let elev = val > 2.0
        ? Math.max(1.5, (val / 255) * manifest.maxElevM)
        // Smooth coastal shelf apron (val 0..2 from bilinear bleed near shore)
        : -220.0 + (val / 2.0) * 212.0;
      // Islets the image is too coarse to show: a cone with a shallow shelf around it
      if (manifest.islets) {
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
          if (lat < a0 || lat > a1 || lon < o0 || lon > o1) continue;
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
  function updateTerrainAroundShip(shipLat, shipLon) {
    if (!manifest || !pixels) return;
    if (builtScale !== METERS_PER_DEG) { builtScale = METERS_PER_DEG; anchorLat = null; }
    const distFromAnchor = anchorLat === null
      ? Infinity
      : Math.hypot(...Object.values(latLonDeltaToMeters(shipLat, shipLon, anchorLat, anchorLon)));

    const nowMs = performance.now();
    // At high warp the ship can cross the patch quickly: rebuild at most four times a second
    if (distFromAnchor > 9000 && (anchorLat === null || nowMs - lastRebuildMs > 250)) {
      lastRebuildMs = nowMs;
      // Snap anchor to a fixed 0.1° world grid
      anchorLat = Math.round(shipLat * 10) / 10;
      anchorLon = Math.round(shipLon * 10) / 10;

      const pos = terrainGeo.attributes.position;
      const col = terrainGeo.attributes.color;
      const cosLat = Math.cos(anchorLat * DEG2RAD);
      // Land heights. The map is squeezed sideways (a degree is 13.3 km here, 111 km on Earth),
      // so real heights would make every coast a cliff: show 30% of the true height on the
      // real-world map (slopes about 2.5× steeper than Earth's, so hills still read from sea).
      // The compact tutorial scale keeps 65%.
      const vScale = METERS_PER_DEG === TUTORIAL_METERS_PER_DEG ? 0.65 : 0.3;

      for (let i = 0; i < pos.count; i++) {
        const vx = pos.getX(i);
        const vz = pos.getZ(i);
        const vLat = anchorLat - vz / METERS_PER_DEG;
        const vLon = anchorLon + vx / (METERS_PER_DEG * cosLat);
        const elevM = sampleElevationMeters(vLat, vLon);

        const shown = elevM + landDetail(vLat, vLon, elevM);
        const y = elevM > -8 ? Math.max(-10, Math.max(elevM > 2.5 ? 1.5 : -10, shown) * vScale) : -16;
        pos.setY(i, y);

        // Polar coasts (Antarctica, Alaska, South Georgia) are snow and ice down to the shore
        const snowLine = Math.abs(vLat) > 64 ? -1 : Math.abs(vLat) > 52 ? 260 : Infinity;
        const real = elevM > 2.5 && manifest.isGlobalEquirect ? sampleLandColor(vLat, vLon) : null;
        if (elevM <= 2.5) col.setXYZ(i, 0.85, 0.76, 0.56);
        else if (real) col.setXYZ(i, real.r, real.g, real.b);
        else if (shown >= snowLine) col.setXYZ(i, 0.9, 0.93, 0.96);
        else if (shown < 550) col.setXYZ(i, 0.29, 0.45, 0.28);
        else if (shown < 1600) col.setXYZ(i, 0.43, 0.41, 0.37);
        else col.setXYZ(i, 0.88, 0.90, 0.93);
      }
      pos.needsUpdate = true;
      col.needsUpdate = true;
      terrainGeo.computeVertexNormals();
      terrainVersion++;
    }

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
    const pos = terrainGeo.attributes.position;
    const h = (r, c) => pos.getY(r * (SEGMENTS + 1) + c);
    return (h(r0, c0) * (1 - tx) + h(r0, c0 + 1) * tx) * (1 - tz) + (h(r0 + 1, c0) * (1 - tx) + h(r0 + 1, c0 + 1) * tx) * tz;
  }

  return {
    getTerrainHeightAt,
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
