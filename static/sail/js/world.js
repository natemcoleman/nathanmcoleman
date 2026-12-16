import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { getPacificWind, getPacificCurrent } from './voyage.js?v=20261216f';

// World scale. The tutorial keeps its compact scale (3,180 game metres per degree of latitude).
// The real-world voyages use 13,320 m/°: with the game clock (1 game hour = 120 simulated
// seconds) and 1.85 game m/s per knot, a ship then covers its real distance per game hour,
// so crossings take real weeks on the calendar. Real ships also sail slower there
// (SPEED_FACTOR), and the warp steps are larger so play time stays about the same.
export const TUTORIAL_METERS_PER_DEG = 3180;
export const REAL_METERS_PER_DEG = 13320;
export let METERS_PER_DEG = TUTORIAL_METERS_PER_DEG;
// Boat speed through the water as a fraction of the wind speed (before sail and point of sail)
export let SPEED_FACTOR = 0.78;
export function setRealWorldScale(real) {
  METERS_PER_DEG = real ? REAL_METERS_PER_DEG : TUTORIAL_METERS_PER_DEG;
  SPEED_FACTOR = real ? 0.45 : 0.78;
}
export const DEG2RAD = Math.PI / 180;
export const RAD2DEG = 180 / Math.PI;

export const DEFAULT_THEATER = {
  minLat: -41.0, maxLat: 26.0,
  minLon: 164.0, maxLon: 186.0,
  fogCols: 110,  fogRows: 220,
  wrap: false,   // true when the map goes all the way round the globe
};

export const THEATER = { ...DEFAULT_THEATER };

// Which wind/current model and progression rules are active: 'fictional' or 'pacific'.
export const progressContext = { mode: 'fictional', landfallsFound: 0, regionsCharted: 0 };

export function wrapLon180(lon) {
  return (((lon + 180) % 360) + 360) % 360 - 180;
}

// The real-world map goes all the way round the globe. The ship's longitude runs on continuously
// (sail east from 350° E and it reads 370°, 380°...), so dead reckoning and tracks never jump.
// Anything that compares two longitudes, or looks one up in a map or grid, goes through these.
// lonNear: the same meridian as `lon`, written within 180° of `ref`.
export function lonNear(lon, ref) { return ref + wrapLon180(lon - ref); }
// lonInMap: the same meridian, inside the theater's own span [minLon, minLon + 360).
export function lonInMap(lon) {
  if (!THEATER.wrap) return lon;
  const span = THEATER.maxLon - THEATER.minLon;
  return THEATER.minLon + ((((lon - THEATER.minLon) % span) + span) % span);
}

export function formatLat(lat, digits = 1) {
  return `${Math.abs(lat).toFixed(digits)}° ${lat < 0 ? 'S' : 'N'}`;
}

// Longitudes are stored as continuous degrees East (e.g. 210° E); show them as navigators would (150° W).
export function formatLon(lon, digits = 1) {
  const w = wrapLon180(lon);
  if (Math.abs(Math.abs(w) - 180) < 0.05) return `${(180).toFixed(digits)}°`;
  return `${Math.abs(w).toFixed(digits)}° ${w < 0 ? 'W' : 'E'}`;
}

export function formatLatLon(lat, lon, digits = 1) {
  return `${formatLat(lat, digits)}, ${formatLon(lon, digits)}`;
}

export function setTheaterBounds(manifest = null) {
  if (!manifest) {
    Object.assign(THEATER, DEFAULT_THEATER);
  } else if (manifest.fogCellDeg) {
    // Whole-ocean theaters keep their exact bounds and a fixed fog cell size
    THEATER.minLat = manifest.minLat;
    THEATER.maxLat = manifest.maxLat;
    THEATER.minLon = manifest.minLon;
    THEATER.maxLon = manifest.maxLon;
    THEATER.fogCols = Math.round((manifest.maxLon - manifest.minLon) / manifest.fogCellDeg);
    THEATER.fogRows = Math.round((manifest.maxLat - manifest.minLat) / manifest.fogCellDeg);
    THEATER.wrap = manifest.maxLon - manifest.minLon >= 359.99;
  } else {
    THEATER.wrap = false;
    // Ensure latitude range includes ±25° so solar declination & divider step-offs fit on chart
    THEATER.minLat = Math.min(manifest.minLat - 1.5, -26.0);
    THEATER.maxLat = Math.max(manifest.maxLat + 1.5, 26.0);
    THEATER.minLon = manifest.minLon - 1.5;
    THEATER.maxLon = manifest.maxLon + 1.5;
    THEATER.fogCols = 130;
    THEATER.fogRows = 220;
  }
}

export const ISLANDS = [
  { id: 'port-endeavour', name: 'Port Endeavour', lat: -34.5, lon: 170.0, radius: 310, height: 62, color: 0x4b7447, sand: 0xd9c28f, type: 'harbor', charted: true, reefsMapped: true, rumor: 'Home harbor & Royal Society drydock.', notes: 'Sheltered anchorage with a stone watchtower and wooden pier on the northern cove. Starting meridian reference and drydock for outfitting larger expedition vessels.' },
  { id: 'mt-solitude', name: 'Mount Solitude', lat: -32.2, lon: 172.3, radius: 420, height: 220, color: 0x3b6344, sand: 0xd4be8b, type: 'volcano', charted: false, reefsMapped: false, rumor: 'Tall volcanic cone reported near 32.2° S, northeast of port.', notes: 'Steep basalt cone visible from over 6 nautical miles in clear weather. Deep water approaches closely on the western lee side.' },
  { id: 'twin-peaks', name: 'Twin Peaks Isle', lat: -36.0, lon: 173.8, radius: 390, height: 155, color: 0x486e46, sand: 0xd8c392, type: 'twin', charted: false, reefsMapped: false, rumor: 'Twin-peaked isle & reef wreck sighted near 36.0° S.', notes: 'Saddle-backed island with treacherous coral ledges along its western shoal—marked by the half-submerged hull of an earlier barque.' },
  { id: 'emerald-atoll', name: 'Emerald Atoll', lat: -29.8, lon: 175.6, radius: 350, height: 48, color: 0x5c8a52, sand: 0xe6d6ab, type: 'atoll', charted: false, reefsMapped: false, rumor: 'Coral atoll with watchtower rumored near 29.8° S.', notes: 'Low ring-shaped coral atoll enclosing a calm turquoise lagoon. Its low profile makes sextant latitude sights essential before sighting land.' },
  { id: 'venus-point', name: 'Venus Point Atoll', lat: -28.4, lon: 181.6, radius: 380, height: 75, color: 0x4f7d49, sand: 0xeadab2, type: 'atoll', charted: false, reefsMapped: false, rumor: 'Royal Society Transit of Venus outpost reported beyond 180° E, near 28.4° S.', notes: 'Lush volcanic spire and coral barrier beyond the 180° meridian, chosen by astronomers to time the Transit of Venus across the solar disk.' },
  { id: 'cape-discovery', name: 'Cape Discovery', lat: -38.2, lon: 183.4, radius: 470, height: 245, color: 0x355c42, sand: 0xd2bc88, type: 'twin', charted: false, reefsMapped: false, rumor: 'High southern headland & twin fjords rumored far east near 38.2° S.', notes: 'Dramatic southern landmass battered by roaring westerly swells. Reaching it without a Marine Chronometer risks drifting tens of miles off course.' },
];

export function latLonDeltaToMeters(lat, lon, refLat, refLon) {
  const cosLat = Math.cos(refLat * DEG2RAD);
  const dx = wrapLon180(lon - refLon) * METERS_PER_DEG * cosLat;
  const dz = -(lat - refLat) * METERS_PER_DEG;
  return { dx, dz };
}

// A storm (js/storms.js) adds its own gale on top of the ordinary winds and currents
let stormField = null;
export function setStormField(fn) { stormField = fn; }

export function getWindAt(lat, lon, gmtHours) {
  const base = baseWindAt(lat, lon, gmtHours);
  const f = stormField && stormField(lat, lon);
  if (!f || f.s <= 0) return base;
  // Blend the direction toward the gale's and add its strength
  const x = Math.sin(base.dirTo) * (1 - f.s) + Math.sin(f.dirTo) * f.s;
  const y = Math.cos(base.dirTo) * (1 - f.s) + Math.cos(f.dirTo) * f.s;
  return { dirTo: (Math.atan2(x, y) + Math.PI * 2) % (Math.PI * 2), knots: base.knots + f.s * f.knots };
}

function baseWindAt(lat, lon, gmtHours) {
  if (progressContext.mode === 'pacific') return getPacificWind(lat, lon, gmtHours);
  const shift = Math.sin(gmtHours * 0.18) * 0.25;
  const dirTo = (130 * DEG2RAD) + shift + (lat + 34) * 0.03;
  const knots = 12.5 + Math.sin(gmtHours * 0.25 + lon * 0.3) * 2.5;
  return { dirTo, knots };
}

export function getCurrentAt(lat, lon) {
  const base = baseCurrentAt(lat, lon);
  const f = stormField && stormField(lat, lon);
  if (!f || f.s <= 0) return base;
  // The gale drives the ship (and the sea) bodily downwind: invisible to dead reckoning
  return { uEast: base.uEast + Math.sin(f.dirTo) * f.setKnots * f.s, vNorth: base.vNorth + Math.cos(f.dirTo) * f.setKnots * f.s };
}

function baseCurrentAt(lat, lon) {
  if (progressContext.mode === 'pacific') return getPacificCurrent(lat, lon);
  const uEast = (0.72 + 0.58 * Math.sin((lat + 35) * 0.45)) * 1.35;
  const vNorth = (0.78 * Math.cos((lon - 170) * 0.35) - 0.15) * 1.35;
  return { uEast, vNorth };
}

export function sampleDepthFathoms(lat, lon, earthTheater = null) {
  // Use real NASA bathymetry / coastal shelf when a real-world theater is active
  if (earthTheater && earthTheater.isActive()) {
    const elevM = earthTheater.sampleElevationMeters(lat, lon);
    const fathoms = Math.max(2, Math.round(Math.abs(Math.min(-3.6, elevM)) / 1.8288));
    let seabed = 'abyssal ooze (no bottom)';
    if (fathoms <= 6) seabed = 'shallow sand & coastal reef';
    else if (fathoms <= 20) seabed = 'continental shelf sand & shell';
    else if (fathoms <= 80) seabed = 'gray slope mud & gravel';
    return { fathoms, seabed, nearestIsland: null, nearestDist: Infinity };
  }

  let minFathoms = 140;
  let nearestIsland = null;
  let nearestDist = Infinity;

  for (const isl of ISLANDS) {
    const { dx, dz } = latLonDeltaToMeters(lat, lon, isl.lat, isl.lon);
    const dist = Math.hypot(dx, dz);
    if (dist < nearestDist) {
      nearestDist = dist;
      nearestIsland = isl;
    }
    const shoalEdge = isl.radius * 1.24;
    const shelfEdge = isl.radius * 3.4;
    if (dist < shelfEdge) {
      const t = THREE.MathUtils.clamp((dist - shoalEdge) / (shelfEdge - shoalEdge), 0, 1);
      const ridge = Math.sin(Math.atan2(dz, dx) * 4 + isl.lon) * 1.4;
      const f = 2.5 + Math.pow(t, 1.35) * 38 + ridge * (1 - t);
      if (f < minFathoms) minFathoms = f;
    }
  }

  const fathoms = Math.max(2, Math.round(minFathoms));
  let seabed = 'deep blue water (no bottom)';
  if (fathoms <= 5) seabed = 'sharp coral reef & shell';
  else if (fathoms <= 14) seabed = 'fine gray sand & broken shell';
  else if (fathoms <= 35) seabed = 'shelly mud & coarse sand';

  return { fathoms, seabed, nearestIsland, nearestDist };
}

export function intersectBearingRays(r1, r2) {
  const cosLat = Math.cos(((r1.originLat + r2.originLat) * 0.5) * DEG2RAD);
  const dx1 = Math.sin(r1.bearingRad) / cosLat, dy1 = Math.cos(r1.bearingRad);
  const dx2 = Math.sin(r2.bearingRad) / cosLat, dy2 = Math.cos(r2.bearingRad);

  const det = dx1 * dy2 - dy1 * dx2;
  if (Math.abs(det) < 0.18) return null;

  const rx = wrapLon180(r2.originLon - r1.originLon);
  const ry = r2.originLat - r1.originLat;
  const t1 = (rx * dy2 - ry * dx2) / det;
  const t2 = (rx * dy1 - ry * dx1) / det;
  if (t1 < 0 || t2 < 0) return null;

  return { lon: r1.originLon + dx1 * t1, lat: r1.originLat + dy1 * t1 };
}

export function createFogGrid(startLat = ISLANDS[0].lat, startLon = ISLANDS[0].lon) {
  const grid = new Uint8Array(THEATER.fogCols * THEATER.fogRows);
  revealFog(grid, startLat, startLon, 0.95);
  return grid;
}

// Bumped whenever a fog cell is lifted, so the chart can cache its fog layer.
export let fogVersion = 0;
export function bumpFogVersion() { fogVersion++; }

export function revealFog(grid, lat, lon, radiusDeg = 0.65) {
  const { minLat, maxLat, minLon, maxLon, fogCols, fogRows, wrap } = THEATER;
  if (wrap) lon = lonInMap(lon);
  const r2 = radiusDeg * radiusDeg;
  const lonR = radiusDeg / Math.max(0.05, Math.cos(lat * DEG2RAD));
  // On the round-the-world map a circle near the seam carries on at the other edge of the grid
  let c0 = Math.floor(((lon - lonR - minLon) / (maxLon - minLon)) * fogCols);
  let c1 = Math.ceil(((lon + lonR - minLon) / (maxLon - minLon)) * fogCols);
  if (!wrap) { c0 = Math.max(0, c0); c1 = Math.min(fogCols - 1, c1); }
  else if (c1 - c0 >= fogCols) { c0 = 0; c1 = fogCols - 1; }
  const r0 = Math.max(0, Math.floor(((maxLat - (lat + radiusDeg)) / (maxLat - minLat)) * fogRows));
  const r1 = Math.min(fogRows - 1, Math.ceil(((maxLat - (lat - radiusDeg)) / (maxLat - minLat)) * fogRows));

  for (let r = r0; r <= r1; r++) {
    const cellLat = maxLat - ((r + 0.5) / fogRows) * (maxLat - minLat);
    const dLat = cellLat - lat;
    for (let c = c0; c <= c1; c++) {
      const cellLon = minLon + ((c + 0.5) / fogCols) * (maxLon - minLon);
      const dLon = (cellLon - lon) * Math.cos(lat * DEG2RAD);
      const cc = wrap ? ((c % fogCols) + fogCols) % fogCols : c;
      const idx = r * fogCols + cc;
      if (!grid[idx] && dLat * dLat + dLon * dLon <= r2) { grid[idx] = 1; fogVersion++; }
    }
  }
}

export function getFogPercent(grid) {
  if (!grid || !grid.length) return 0;
  let count = 0;
  for (let i = 0; i < grid.length; i++) if (grid[i]) count++;
  return Math.min(100, Math.round((count / grid.length) * 100));
}

const uploadedBlobUrls = new Map();
let sharedColormapTex = null;

const loadingManager = new THREE.LoadingManager();
loadingManager.setURLModifier((url) => {
  const cleanName = url.split('/').pop().split('?')[0].toLowerCase();
  return uploadedBlobUrls.has(cleanName) ? uploadedBlobUrls.get(cleanName) : url;
});

const gltfLoader = new GLTFLoader(loadingManager);
const texLoader = new THREE.TextureLoader();
const modelCache = new Map();
export const onModelsUpdatedListeners = [];

export function hasSharedColormap() { return !!sharedColormapTex; }

export function registerUploadedGlbFiles(fileList) {
  let glbCount = 0;
  for (const file of fileList) {
    const lower = file.name.toLowerCase();
    if (!lower.endsWith('.glb') && !lower.endsWith('.png') && !lower.endsWith('.jpg')) continue;
    if (uploadedBlobUrls.has(lower)) URL.revokeObjectURL(uploadedBlobUrls.get(lower));
    const blobUrl = URL.createObjectURL(file);
    uploadedBlobUrls.set(lower, blobUrl);

    if (lower === 'colormap.png') {
      sharedColormapTex = texLoader.load(blobUrl);
      sharedColormapTex.colorSpace = THREE.SRGBColorSpace;
      sharedColormapTex.flipY = false;
    }
    if (lower.endsWith('.glb')) glbCount++;
  }
  if (glbCount > 0 || uploadedBlobUrls.has('colormap.png')) {
    modelCache.clear();
    const totalGlbs = [...uploadedBlobUrls.keys()].filter((k) => k.endsWith('.glb')).length;
    const countEl = document.getElementById('menu-glb-count');
    if (countEl) countEl.textContent = `${totalGlbs} loaded`;
    onModelsUpdatedListeners.forEach((fn) => fn());
  }
  return glbCount;
}

function fixKenneyMaterials(root) {
  root.traverse((o) => {
    if (!o.isMesh) return;
    o.castShadow = true;
    o.receiveShadow = true;
    const mats = Array.isArray(o.material) ? o.material : [o.material];
    for (const m of mats) {
      if (!m) continue;
      m.metalness = 0.05;
      m.roughness = 0.82;
      if (!m.map && sharedColormapTex) m.map = sharedColormapTex;
      if (m.map) {
        m.map.colorSpace = THREE.SRGBColorSpace;
        m.map.flipY = false;
        m.map.needsUpdate = true;
      }
      m.needsUpdate = true;
    }
  });
}

export async function loadKenneyModel(name, targetHeight = null, { detailed = false } = {}) {
  const lowerKey = `${name.toLowerCase()}.glb`;
  const customUrl = uploadedBlobUrls.get(lowerKey);
  if (!customUrl && location.protocol === 'file:') return null;
  const url = customUrl || `./assets/models/${name}.glb`;

  if (!modelCache.has(name)) {
    const promise = new Promise((resolve) => {
      gltfLoader.load(url, (gltf) => {
        if (detailed) gltf.scene.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
        else fixKenneyMaterials(gltf.scene);
        resolve(gltf.scene);
      }, undefined, () => resolve(null));
    });
    modelCache.set(name, promise);
  }
  const base = await modelCache.get(name);
  if (!base) return null;
  const clone = base.clone(true);
  if (!detailed) fixKenneyMaterials(clone);
  if (targetHeight) {
    const box = new THREE.Box3().setFromObject(clone);
    const h = Math.max(0.01, box.max.y - box.min.y);
    clone.scale.setScalar(targetHeight / h);
  }
  return clone;
}

export function buildIslandMesh(island) {
  const group = new THREE.Group();
  const geo = new THREE.CylinderGeometry(island.radius * 0.22, island.radius, island.height, 28, 6);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
    const ang = Math.atan2(z, x);
    const r = Math.hypot(x, z);
    const ridge = Math.sin(ang * 3 + island.lon) * 0.16 + Math.cos(ang * 5 - island.lat) * 0.08;
    const scale = 1 + ridge * (r / island.radius);
    let ny = y;
    if (island.type === 'twin' && y > 0) ny += Math.cos(ang * 2) * island.height * 0.32;
    else if (island.type === 'atoll' && r < island.radius * 0.45 && y > 0) ny -= island.height * 0.65;
    pos.setXYZ(i, x * scale, ny, z * scale);
  }
  geo.computeVertexNormals();

  const terrain = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color: island.color, roughness: 0.92, flatShading: true }));
  terrain.position.y = island.height * 0.38 - 4;
  terrain.receiveShadow = true;
  group.add(terrain);

  const beach = new THREE.Mesh(
    new THREE.CylinderGeometry(island.radius * 0.96, island.radius * 1.14, 7, 28),
    new THREE.MeshStandardMaterial({ color: island.sand, roughness: 0.95, flatShading: true })
  );
  beach.position.y = -1.0;
  group.add(beach);

  const propsGroup = new THREE.Group();
  group.add(propsGroup);
  decorateIsland(propsGroup, island);
  onModelsUpdatedListeners.push(() => { propsGroup.clear(); decorateIsland(propsGroup, island); });

  return group;
}

async function decorateIsland(group, island) {
  const placeProp = async (modelName, height, x, y, z, rotY = 0, fallbackFn = null) => {
    const m = await loadKenneyModel(modelName, height);
    const obj = m || (fallbackFn ? fallbackFn() : null);
    if (!obj) return;
    obj.position.set(x, y, z);
    obj.rotation.y = rotY;
    group.add(obj);
  };

  const palmFallback = () => {
    const g = new THREE.Group();
    const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.7, 1.2, 16, 6), new THREE.MeshStandardMaterial({ color: 0x7c5333 }));
    trunk.position.y = 8;
    const crown = new THREE.Mesh(new THREE.ConeGeometry(6.5, 5, 7), new THREE.MeshStandardMaterial({ color: 0x3f7a44, flatShading: true }));
    crown.position.y = 16;
    g.add(trunk, crown);
    return g;
  };

  if (island.type === 'harbor') {
    await placeProp('structure-platform-dock', 12, 0, 1.5, -island.radius * 1.08, 0, () => {
      const d = new THREE.Mesh(new THREE.BoxGeometry(16, 2, 38), new THREE.MeshStandardMaterial({ color: 0x7c5333 }));
      d.position.y = 1;
      return d;
    });
    await placeProp('tower-complete-large', 42, 54, 10, -island.radius * 0.65, 0.4, () => {
      const t = new THREE.Mesh(new THREE.CylinderGeometry(6, 8, 42, 8), new THREE.MeshStandardMaterial({ color: 0xe2e8f0 }));
      t.position.y = 21;
      return t;
    });
    await placeProp('structure', 16, -45, 5, -island.radius * 0.72, 0.2);
    await placeProp('flag-high-pennant', 28, 58, 42, -island.radius * 0.65, 0);
  } else if (island.type === 'twin') {
    await placeProp('ship-wreck', 18, -island.radius * 1.15, 0, 45, 1.1);
  } else if (island.type === 'atoll') {
    await placeProp('tower-watch', 32, island.radius * 0.6, 5, 0, 0.8);
  }

  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2 + island.lon;
    const r = island.radius * (0.68 + (i % 3) * 0.1);
    const palmModel = i % 2 === 0 ? 'palm-bend' : 'palm-straight';
    await placeProp(palmModel, 22, Math.cos(a) * r, 4, Math.sin(a) * r, a, palmFallback);
    if (i % 2 === 0) {
      const rockModel = i % 4 === 0 ? 'rocks-a' : 'rocks-sand-a';
      await placeProp(rockModel, 13, Math.cos(a + 0.3) * (island.radius * 1.08), -0.5, Math.sin(a + 0.3) * (island.radius * 1.08), a);
    }
  }
}