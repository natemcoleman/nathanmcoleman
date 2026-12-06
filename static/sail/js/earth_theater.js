import * as THREE from 'three';
import { DEG2RAD, METERS_PER_DEG, latLonDeltaToMeters } from './world.js?v=20261206i';

export function createEarthTheater(scene) {
  let manifest = null;
  let pixels = null;
  let width = 0;
  let height = 0;
  let coastOverlayCanvas = null;
  let cachedGlobalImg = null;
  let cachedGlobalUrl = null;

  const SEGMENTS = 120;
  let terrainVersion = 0;
  const PATCH_METERS = 28000;
  const terrainGeo = new THREE.PlaneGeometry(PATCH_METERS, PATCH_METERS, SEGMENTS, SEGMENTS);
  terrainGeo.rotateX(-Math.PI / 2);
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
  let anchorLat = null, anchorLon = null;
  function updateTerrainAroundShip(shipLat, shipLon) {
    if (!manifest || !pixels) return;
    const distFromAnchor = anchorLat === null
      ? Infinity
      : Math.hypot(...Object.values(latLonDeltaToMeters(shipLat, shipLon, anchorLat, anchorLon)));

    if (distFromAnchor > 5500) {
      // Snap anchor to a fixed 0.1° world grid
      anchorLat = Math.round(shipLat * 10) / 10;
      anchorLon = Math.round(shipLon * 10) / 10;

      const pos = terrainGeo.attributes.position;
      const col = terrainGeo.attributes.color;
      const cosLat = Math.cos(anchorLat * DEG2RAD);

      for (let i = 0; i < pos.count; i++) {
        const vx = pos.getX(i);
        const vz = pos.getZ(i);
        const vLat = anchorLat - vz / METERS_PER_DEG;
        const vLon = anchorLon + vx / (METERS_PER_DEG * cosLat);
        const elevM = sampleElevationMeters(vLat, vLon);

        const y = elevM > -8 ? Math.max(-10, elevM * 0.65) : -16;
        pos.setY(i, y);

        if (elevM <= 2.5) col.setXYZ(i, 0.85, 0.76, 0.56);
        else if (elevM < 550) col.setXYZ(i, 0.29, 0.45, 0.28);
        else if (elevM < 1600) col.setXYZ(i, 0.43, 0.41, 0.37);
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
    const step = PATCH_METERS / SEGMENTS;
    const fx = (dx + PATCH_METERS / 2) / step, fz = (dz + PATCH_METERS / 2) / step;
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
