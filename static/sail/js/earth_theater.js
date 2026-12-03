import * as THREE from 'three';
import { DEG2RAD, METERS_PER_DEG, latLonDeltaToMeters } from './world.js';

export function createEarthTheater(scene) {
  let manifest = null;
  let pixels = null;
  let width = 0;
  let height = 0;
  let coastOverlayCanvas = null;
  let cachedGlobalImg = null;
  let cachedGlobalUrl = null;

  const SEGMENTS = 104;
  const PATCH_METERS = 26000;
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

  function sampleElevationMeters(lat, lon) {
    if (!manifest || !pixels) return null;

    if (manifest.isGlobalEquirect) {
      if (lat < -90 || lat > 90) return -3000;
      const wLon = wrapLon180(lon);
      const u = (wLon + 180) / 360;
      const v = (90 - lat) / 180;
      const px = Math.min(width - 1, Math.max(0, Math.floor(u * (width - 1))));
      const py = Math.min(height - 1, Math.max(0, Math.floor(v * (height - 1))));
      const val = pixels[(py * width + px) * 4]; // Grayscale 0..255 (0 = ocean)
      if (val > 0) {
        return Math.max(2.0, (val / 255) * manifest.maxElevM);
      }
      // Check immediate 1-pixel neighbors for shallow coastal shelf depth
      for (let dy = -1; dy <= 1; dy++) {
        const ny = py + dy;
        if (ny < 0 || ny >= height) continue;
        for (let dx = -1; dx <= 1; dx++) {
          const nx = (px + dx + width) % width;
          if (pixels[(ny * width + nx) * 4] > 0) return -12.0; // ~6.5 fathoms near beach
        }
      }
      return -220.0; // ~120 fathoms open sea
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
    const outW = 1024;
    const outH = 1024;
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
    lastMeshLat = null;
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

  let lastMeshLat = null, lastMeshLon = null;
  function updateTerrainAroundShip(shipLat, shipLon) {
    if (!manifest || !pixels) return;
    const moved = lastMeshLat === null
      ? Infinity
      : Math.hypot(...Object.values(latLonDeltaToMeters(shipLat, shipLon, lastMeshLat, lastMeshLon)));

    if (moved > 500) {
      lastMeshLat = shipLat;
      lastMeshLon = shipLon;
      const pos = terrainGeo.attributes.position;
      const col = terrainGeo.attributes.color;
      const cosLat = Math.cos(shipLat * DEG2RAD);

      for (let i = 0; i < pos.count; i++) {
        const vx = pos.getX(i);
        const vz = pos.getZ(i);
        const vLat = shipLat - vz / METERS_PER_DEG;
        const vLon = shipLon + vx / (METERS_PER_DEG * cosLat);
        const elevM = sampleElevationMeters(vLat, vLon);

        const y = elevM > -12 ? Math.max(-10, elevM * 0.65) : -16;
        pos.setY(i, y);

        if (elevM <= 2.5) col.setXYZ(i, 0.85, 0.76, 0.56);
        else if (elevM < 550) col.setXYZ(i, 0.29, 0.45, 0.28);
        else if (elevM < 1600) col.setXYZ(i, 0.43, 0.41, 0.37);
        else col.setXYZ(i, 0.88, 0.90, 0.93);
      }
      pos.needsUpdate = true;
      col.needsUpdate = true;
      terrainGeo.computeVertexNormals();
      terrainMesh.position.set(0, 0, 0);
    } else {
      const { dx, dz } = latLonDeltaToMeters(lastMeshLat, lastMeshLon, shipLat, shipLon);
      terrainMesh.position.set(dx, 0, dz);
    }
  }

  return {
    isActive: () => !!manifest,
    getManifest: () => manifest,
    getCoastOverlayCanvas: () => coastOverlayCanvas,
    loadGlobalPng,
    loadFromUrl,
    loadFromFiles,
    clear,
    sampleElevationMeters,
    isLand,
    updateTerrainAroundShip,
  };
}