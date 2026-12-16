// People on the islands: villages, canoes, marae, forts and towns, so the Pacific is inhabited the way
// Cook and Drake found it. All procedural (no extra downloads), built from simple shapes at a scale
// that reads well through the spyglass.
import * as THREE from 'three';
import { DEG2RAD, METERS_PER_DEG, latLonDeltaToMeters } from './world.js?v=20261216f';

const M = (color, opts = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.9, flatShading: true, ...opts });
const MAT = {
  thatch: M(0xb08d57), thatchDark: M(0x8a6a3c), wood: M(0x6b4a2e), woodDark: M(0x4a3220),
  stone: M(0x8d8a82), stoneDark: M(0x6d6a63), white: M(0xece6d8), terracotta: M(0xb4583a),
  sail: M(0xe8dcc0, { side: THREE.DoubleSide }), matSail: M(0xc9a96e, { side: THREE.DoubleSide }),
  red: M(0x9b2f24), canvas: M(0xf1ead8), tule: M(0x9c8a5a), bark: M(0x5b4636),
};

function box(w, h, d, mat, x = 0, y = 0, z = 0) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
  m.position.set(x, y, z);
  return m;
}

// ---- Dwellings ----
function fale() {
  // Polynesian fare/fale: open sides, posts, a big rounded thatched roof
  const g = new THREE.Group();
  for (const [x, z] of [[-3.2, -2], [3.2, -2], [-3.2, 2], [3.2, 2]]) g.add(box(0.35, 2.4, 0.35, MAT.wood, x, 1.2, z));
  const roof = new THREE.Mesh(new THREE.SphereGeometry(4.6, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2), MAT.thatch);
  roof.scale.set(1, 0.75, 0.62);
  roof.position.y = 2.3;
  g.add(roof, box(7, 0.3, 4.6, MAT.thatchDark, 0, 0.15, 0));
  return g;
}

function whare() {
  // Māori whare: low A-frame with a deep front porch and red-painted bargeboards
  const g = new THREE.Group();
  g.add(box(5, 1.6, 7, MAT.wood, 0, 0.8, 0));
  const roof = new THREE.Mesh(new THREE.CylinderGeometry(0.01, 3.4, 8, 3, 1), MAT.thatchDark);
  roof.rotation.set(Math.PI / 2, 0, Math.PI);
  roof.scale.set(1, 1, 0.75);
  roof.position.set(0, 2.6, 0.3);
  g.add(roof, box(0.3, 3, 0.3, MAT.red, -2.4, 2, 4.2), box(0.3, 3, 0.3, MAT.red, 2.4, 2, 4.2));
  return g;
}

function melanesianHut() {
  const g = new THREE.Group();
  g.add(box(4, 1.8, 4, MAT.bark, 0, 0.9, 0));
  const roof = new THREE.Mesh(new THREE.ConeGeometry(3.6, 6.5, 6), MAT.thatch);
  roof.position.y = 4.9;
  g.add(roof);
  return g;
}

function plankHouse() {
  // Nuu-chah-nulth cedar plank longhouse at Nootka Sound
  const g = new THREE.Group();
  g.add(box(10, 3.2, 18, MAT.woodDark, 0, 1.6, 0));
  const roof = box(10.6, 0.4, 18.6, MAT.wood, 0, 3.4, 0);
  roof.rotation.z = 0.06;
  g.add(roof, box(0.8, 7, 0.8, MAT.red, 0, 3.5, 9.6)); // carved pole
  return g;
}

function coneHut(mat = MAT.tule, r = 2.4, h = 4) {
  // Tule house (Coast Miwok) or bark shelter: a simple cone
  const m = new THREE.Mesh(new THREE.ConeGeometry(r, h, 7), mat);
  m.position.y = h / 2;
  const g = new THREE.Group();
  g.add(m);
  return g;
}

function adobe(withTower = false) {
  // Spanish colonial: whitewashed walls and a terracotta roof; a church gets a bell tower
  const g = new THREE.Group();
  const w = withTower ? 7 : 6, d = withTower ? 14 : 7;
  g.add(box(w, 3.6, d, MAT.white, 0, 1.8, 0));
  const roof = new THREE.Mesh(new THREE.ConeGeometry(Math.hypot(w, d) * 0.52, 2.2, 4), MAT.terracotta);
  roof.rotation.y = Math.PI / 4;
  roof.scale.set(w / Math.hypot(w, d) * 1.45, 1, d / Math.hypot(w, d) * 1.45);
  roof.position.y = 4.7;
  g.add(roof);
  if (withTower) {
    g.add(box(3, 10, 3, MAT.white, 0, 5, d / 2 + 1));
    const cap = new THREE.Mesh(new THREE.ConeGeometry(2.3, 2.4, 4), MAT.terracotta);
    cap.rotation.y = Math.PI / 4;
    cap.position.set(0, 11.2, d / 2 + 1);
    g.add(cap);
  }
  return g;
}

// ---- Canoes ----
function canoe(kind = 'outrigger') {
  const g = new THREE.Group();
  const len = kind === 'double' ? 16 : kind === 'waka' ? 18 : kind === 'bark' ? 4.5 : kind === 'dugout' ? 9 : 8;
  const hullMat = kind === 'bark' ? MAT.bark : MAT.woodDark;
  const hull = new THREE.Mesh(new THREE.CapsuleGeometry(0.55, len - 1.1, 3, 6), hullMat);
  hull.rotation.x = Math.PI / 2;
  hull.scale.set(1, 1, 0.7);
  if (kind === 'double') {
    const h2 = hull.clone();
    hull.position.x = -1.8; h2.position.x = 1.8;
    g.add(hull, h2, box(4.4, 0.25, 5, MAT.wood, 0, 0.55, 0));
    // Crab-claw sail on a raked mast
    const mast = box(0.22, 7, 0.22, MAT.wood, 0, 3.8, 0.5);
    mast.rotation.x = -0.15;
    const shape = new THREE.Shape();
    shape.moveTo(0, 0); shape.quadraticCurveTo(-2.6, 3.8, -1.2, 7.4); shape.quadraticCurveTo(0.6, 4.2, 2.8, 6.6); shape.lineTo(0, 0);
    const sail = new THREE.Mesh(new THREE.ShapeGeometry(shape), MAT.matSail);
    sail.position.set(0, 0.8, 0.6);
    g.add(mast, sail);
  } else {
    g.add(hull);
    if (kind === 'outrigger') {
      const float = new THREE.Mesh(new THREE.CapsuleGeometry(0.25, len * 0.6, 2, 5), MAT.wood);
      float.rotation.x = Math.PI / 2;
      float.position.x = 2.6;
      g.add(float, box(3, 0.15, 0.2, MAT.wood, 1.3, 0.5, -1.2), box(3, 0.15, 0.2, MAT.wood, 1.3, 0.5, 1.2));
    }
    if (kind === 'waka') g.add(box(0.3, 2.2, 0.5, MAT.red, 0, 1, len / 2 - 0.4));
  }
  g.position.y = 0.25;
  return g;
}

// ---- Monuments and fortifications ----
function marae() {
  // Stepped stone ahu of a Tahitian marae
  const g = new THREE.Group();
  g.add(box(14, 1.4, 6, MAT.stone, 0, 0.7, 0), box(11, 1.4, 4.4, MAT.stoneDark, 0, 2.1, 0), box(8, 1.4, 3, MAT.stone, 0, 3.5, 0));
  for (let i = -2; i <= 2; i++) g.add(box(0.5, 2.5, 0.3, MAT.stoneDark, i * 3, 1.25, 4.5));
  return g;
}

function moaiRow(n = 5) {
  const g = new THREE.Group();
  g.add(box(n * 3.2 + 2, 1.6, 4, MAT.stoneDark, 0, 0.8, 0));
  for (let i = 0; i < n; i++) {
    const x = (i - (n - 1) / 2) * 3.2;
    const body = box(1.6, 5.5, 1.2, MAT.stone, x, 4.35, 0);
    const head = box(1.4, 2.2, 1.5, MAT.stone, x, 7.9, 0.1);
    g.add(body, head);
  }
  return g;
}

function palisade(radius = 16, height = 4) {
  // Māori pā or a European stockade: a ring of stakes
  const g = new THREE.Group();
  const n = Math.round(radius * 2.2);
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2;
    if (i % 17 === 0) continue; // gateway
    const s = box(0.45, height * (0.85 + (i % 3) * 0.08), 0.45, MAT.wood, Math.cos(a) * radius, height / 2, Math.sin(a) * radius);
    g.add(s);
  }
  return g;
}

function fortVenus() {
  // Cook's Fort Venus, 1769: earth bank and stockade around the observatory tents
  const g = palisade(18, 3.2);
  const tent = () => { const t = new THREE.Mesh(new THREE.ConeGeometry(2.6, 3.4, 4), MAT.canvas); t.position.y = 1.7; return t; };
  for (const [x, z] of [[-6, -4], [5, -5], [0, 6]]) { const t = tent(); t.position.x = x; t.position.z = z; g.add(t); }
  g.add(box(0.2, 12, 0.2, MAT.wood, 0, 6, 0), box(2.4, 1.4, 0.05, MAT.red, 1.2, 11.2, 0));
  return g;
}

// ---- Cultures: what a settlement of each people looks like ----
const CULTURES = {
  polynesian: { huts: fale, count: 7, canoes: ['outrigger', 'outrigger', 'double', 'outrigger'], monument: marae },
  tahiti: { huts: fale, count: 8, canoes: ['outrigger', 'double', 'outrigger', 'double', 'outrigger'], monument: marae, extra: fortVenus },
  rapanui: { huts: () => coneHut(MAT.thatch, 2.2, 2.6), count: 4, canoes: ['bark'], monument: () => moaiRow(5) },
  maori: { huts: whare, count: 6, canoes: ['waka', 'waka', 'outrigger'], monument: () => palisade(22, 4.5), monumentUphill: true },
  aboriginal: { huts: () => coneHut(MAT.bark, 1.8, 2.4), count: 4, canoes: ['bark', 'bark'] },
  melanesian: { huts: melanesianHut, count: 6, canoes: ['outrigger', 'outrigger', 'dugout'] },
  nootka: { huts: plankHouse, count: 4, canoes: ['dugout', 'dugout', 'dugout'] },
  miwok: { huts: () => coneHut(MAT.tule, 2.4, 4), count: 6, canoes: [] },
  mapuche: { huts: () => coneHut(MAT.thatchDark, 3, 4.5), count: 5, canoes: ['dugout'] },
  spanish: { huts: () => adobe(false), count: 7, canoes: ['dugout'], monument: () => adobe(true) },
  taino: { huts: () => coneHut(MAT.thatch, 2.6, 4), count: 7, canoes: ['dugout', 'dugout', 'dugout'] },
  kawesqar: { huts: () => coneHut(MAT.bark, 1.6, 2.2), count: 3, canoes: ['bark', 'bark'] },
};

// Which people lived at each historical landfall (none for uninhabited capes, reefs and islets).
export const LANDFALL_CULTURE = {
  'point-venus': 'tahiti', raiatea: 'polynesian', tonga: 'polynesian', marquesas: 'polynesian',
  kauai: 'polynesian', kealakekua: 'polynesian', tuamotu: 'polynesian', rarotonga: 'polynesian', samoa: 'polynesian',
  'easter-island': 'rapanui',
  'poverty-bay': 'maori', 'ship-cove': 'maori', chatham: 'maori',
  'botany-bay': 'aboriginal', 'possession-island': 'aboriginal',
  tanna: 'melanesian', 'new-caledonia': 'melanesian', fiji: 'melanesian', solomons: 'melanesian',
  nootka: 'nootka', guam: 'spanish',
  mocha: 'mapuche', valparaiso: 'spanish', arica: 'spanish', callao: 'spanish', guatulco: 'spanish',
  'new-albion': 'miwok',
  'la-gomera': 'spanish', guanahani: 'taino', 'rum-cay': 'taino', cuba: 'taino', 'mole-st-nicolas': 'taino',
  'la-navidad': 'taino', samana: 'taino', azores: 'spanish', lisbon: 'spanish',
  madeira: 'spanish', 'st-catherine': 'spanish', 'wager-island': 'kawesqar', 'rio-grande': 'spanish',
  'cape-verde': 'spanish',
  // Indian Ocean: Dutch, French and British colonial towns, and the Malay islands
  batavia: 'spanish', 'table-bay-1771': 'spanish', 'table-bay-1775': 'spanish', 'simons-bay': 'spanish', 'port-louis': 'spanish',
  ternate: 'melanesian', 'drake-java': 'melanesian', 'drake-palau': 'melanesian', reunion: 'spanish',
};

// Fictional tutorial islands
export const ISLAND_CULTURE = {
  'mt-solitude': 'polynesian', 'twin-peaks': 'melanesian', 'emerald-atoll': 'polynesian',
  'venus-point': 'tahiti', 'cape-discovery': 'maori',
};

// Buildings are drawn larger than life, like the ships, so they read at sea.
const SCALE = 1.8;

function rng(seedStr) {
  let h = 2166136261;
  for (let i = 0; i < seedStr.length; i++) { h ^= seedStr.charCodeAt(i); h = Math.imul(h, 16777619); }
  return () => { h ^= h << 13; h ^= h >>> 17; h ^= h << 5; return ((h >>> 0) % 100000) / 100000; };
}

// Build a settlement. `placeLand(rand)` returns {x, y, z} for a dwelling on land near the shore (or
// null), `placeHill(rand)` a spot further inland, `placeWater(rand)` a spot just offshore.
export function buildSettlement(culture, seed, { placeLand, placeHill = placeLand, placeWater }) {
  const c = CULTURES[culture];
  const g = new THREE.Group();
  if (!c) return g;
  const rand = rng(seed);
  for (let i = 0; i < c.count; i++) {
    const p = placeLand(rand);
    if (!p) continue;
    const h = c.huts();
    h.position.set(p.x, p.y, p.z);
    h.rotation.y = rand() * Math.PI * 2;
    h.scale.setScalar((0.9 + rand() * 0.3) * SCALE);
    g.add(h);
  }
  if (c.monument) {
    const p = (c.monumentUphill ? placeHill : placeLand)(rand);
    if (p) { const m = c.monument(); m.position.set(p.x, p.y, p.z); m.rotation.y = rand() * Math.PI; m.scale.setScalar(SCALE * 0.9); g.add(m); }
  }
  if (c.extra) {
    const p = placeLand(rand);
    if (p) { const m = c.extra(); m.position.set(p.x, p.y, p.z); m.scale.setScalar(SCALE * 0.9); g.add(m); }
  }
  for (const kind of c.canoes) {
    const p = placeWater(rand);
    if (!p) continue;
    const k = canoe(kind);
    k.position.x = p.x; k.position.z = p.z;
    k.rotation.y = rand() * Math.PI * 2;
    k.userData.water = true;
    k.scale.setScalar(SCALE);
    g.add(k);
  }
  return g;
}

// ---- Fictional islands: place on the island mesh by raycasting onto its terrain ----
export function decorateFictionalIsland(group, island, terrainMeshes) {
  const culture = ISLAND_CULTURE[island.id];
  if (!culture) return;
  group.updateMatrixWorld(true);
  const ray = new THREE.Raycaster();
  const down = new THREE.Vector3(0, -1, 0);
  const groundAt = (x, z) => {
    ray.set(new THREE.Vector3(x, 500, z), down);
    const hit = ray.intersectObjects(terrainMeshes, false)[0];
    return hit ? hit.point.y : null;
  };
  // Settle on the lee shore: the angle where the island's ridge is lowest
  let bestA = 0, bestR = Infinity;
  for (let i = 0; i < 48; i++) {
    const a = (i / 48) * Math.PI * 2;
    const ridge = Math.sin(a * 3 + island.lon) * 0.16 + Math.cos(a * 5 - island.lat) * 0.08;
    if (ridge < bestR) { bestR = ridge; bestA = a; }
  }
  const R = island.radius;
  const at = (a, r) => {
    const x = Math.cos(a) * r, z = Math.sin(a) * r;
    const y = groundAt(x, z);
    return y === null || y > island.height * 0.6 ? null : { x, y: y - 0.2, z };
  };
  const s = buildSettlement(culture, island.id, {
    placeLand: (rand) => at(bestA + (rand() - 0.5) * 0.55, R * (0.82 + rand() * 0.14)),
    placeHill: (rand) => at(bestA + (rand() - 0.5) * 0.3, R * (0.45 + rand() * 0.1)),
    placeWater: (rand) => ({ x: Math.cos(bestA + (rand() - 0.5) * 0.5) * R * (1.25 + rand() * 0.2), y: 0, z: Math.sin(bestA + (rand() - 0.5) * 0.5) * R * (1.25 + rand() * 0.2) }),
  });
  group.add(s);
}

// ---- Real-world map: settlements at historical landfalls, placed on the GEBCO coast ----
export function createRealSettlements(scene, earthTheater) {
  const root = new THREE.Group();
  scene.add(root);
  let sites = [];
  let built = new Map(); // id -> { group, lat, lon, terrainVersion }

  function setLandfalls(list) {
    for (const b of built.values()) root.remove(b.group);
    built = new Map();
    sites = (list || []).filter((l) => LANDFALL_CULTURE[l.id]);
  }

  // Find the coastal spot nearest the landfall: land with water close by.
  function findCoast(lat, lon) {
    let best = null;
    const step = 0.02;
    for (let r = 0; r <= 0.4 && !best; r += step) {
      const n = Math.max(1, Math.round((r / step) * 6));
      for (let k = 0; k < n; k++) {
        const a = (k / n) * Math.PI * 2;
        const pLat = lat + Math.sin(a) * r, pLon = lon + Math.cos(a) * r / Math.cos(lat * DEG2RAD);
        const e = earthTheater.sampleElevationMeters(pLat, pLon);
        if (e === null || e < 2 || e > 120) continue;
        // Water within ~0.06° in some direction
        for (let j = 0; j < 8; j++) {
          const b = (j / 8) * Math.PI * 2;
          const wLat = pLat + Math.sin(b) * 0.06, wLon = pLon + Math.cos(b) * 0.06 / Math.cos(pLat * DEG2RAD);
          if (earthTheater.sampleElevationMeters(wLat, wLon) <= 0) {
            best = { lat: pLat, lon: pLon, seaBearing: b };
            break;
          }
        }
        if (best) break;
      }
    }
    return best;
  }

  function build(site) {
    const coast = findCoast(site.lat, site.lon);
    if (!coast) return null;
    const cosLat = Math.cos(coast.lat * DEG2RAD);
    // Local frame: x east, z south (metres), centred on the coastal spot
    const toLL = (x, z) => ({ lat: coast.lat - z / METERS_PER_DEG, lon: coast.lon + x / (METERS_PER_DEG * cosLat) });
    const seaX = Math.cos(coast.seaBearing), seaZ = -Math.sin(coast.seaBearing);
    const tryLand = (rand, spread, inland) => {
      for (let t = 0; t < 10; t++) {
        const x = (rand() - 0.5) * spread - seaX * inland * rand();
        const z = (rand() - 0.5) * spread - seaZ * inland * rand();
        const ll = toLL(x, z);
        const e = earthTheater.sampleElevationMeters(ll.lat, ll.lon);
        if (e !== null && e > 1.5 && e < 300) return { x, z, ll };
      }
      return null;
    };
    const placed = [];
    const group = buildSettlement(LANDFALL_CULTURE[site.id], site.id, {
      placeLand: (rand) => { const p = tryLand(rand, 140, 60); if (p) placed.push(p); return p ? { x: p.x, y: 0, z: p.z } : null; },
      placeHill: (rand) => { const p = tryLand(rand, 120, 200); if (p) placed.push(p); return p ? { x: p.x, y: 0, z: p.z } : null; },
      placeWater: (rand) => {
        for (let t = 0; t < 10; t++) {
          const d = 90 + rand() * 160;
          const x = seaX * d + (rand() - 0.5) * 120, z = seaZ * d + (rand() - 0.5) * 120;
          const ll = toLL(x, z);
          if (earthTheater.sampleElevationMeters(ll.lat, ll.lon) <= 0) return { x, y: 0, z };
        }
        return null;
      },
    });
    root.add(group);
    return { group, lat: coast.lat, lon: coast.lon, terrainVersion: -1 };
  }

  // Sit each building on the rendered terrain (which is rebuilt as the ship moves)
  function settle(b) {
    b.group.children.forEach((c) => {
      if (c.position.y > 0.2 || c.userData.water) return;
      const lat = b.lat - c.position.z / METERS_PER_DEG;
      const lon = b.lon + c.position.x / (METERS_PER_DEG * Math.cos(b.lat * DEG2RAD));
      const h = earthTheater.getTerrainHeightAt ? earthTheater.getTerrainHeightAt(lat, lon) : null;
      if (h !== null && h !== undefined) c.position.y = h - 0.3;
    });
  }

  return {
    setLandfalls,
    // The inhabited landfall nearest a position, with its people (for the signal guns)
    nearest(lat, lon) {
      let best = null;
      for (const site of sites) {
        const { dx, dz } = latLonDeltaToMeters(site.lat, site.lon, lat, lon);
        const d = Math.hypot(dx, dz);
        if (!best || d < best.dist) best = { id: site.id, name: site.name, culture: LANDFALL_CULTURE[site.id], dist: d };
      }
      return best;
    },
    _debug: () => [...built.entries()].filter(([, b]) => b.group).map(([id, b]) => ({ id, lat: b.lat, lon: b.lon, kids: b.group.children.map((c) => ({ x: Math.round(c.position.x), y: +c.position.y.toFixed(1), z: Math.round(c.position.z), land: !!c.userData.land })) })),
    update(shipLat, shipLon, viewRange) {
      if (!earthTheater.isActive()) { root.visible = false; return; }
      root.visible = true;
      for (const site of sites) {
        const { dx, dz } = latLonDeltaToMeters(site.lat, site.lon, shipLat, shipLon);
        const dist = Math.hypot(dx, dz);
        let b = built.get(site.id);
        if (!b && dist < viewRange + 4000) {
          b = build(site) || { group: null };
          built.set(site.id, b);
        }
        if (!b || !b.group) continue;
        const p = latLonDeltaToMeters(b.lat, b.lon, shipLat, shipLon);
        b.group.position.set(p.dx, 0, p.dz);
        b.group.visible = Math.hypot(p.dx, p.dz) < viewRange;
        const tv = earthTheater.getTerrainVersion ? earthTheater.getTerrainVersion() : 0;
        if (b.group.visible && b.terrainVersion !== tv) {
          // Children placed on land have y = 0 until settled; canoes keep their float height
          b.group.children.forEach((c) => { if (c.position.y <= 0.2 && !c.userData.water) c.userData.land = true; });
          b.group.children.forEach((c) => { if (c.userData.land) c.position.y = 0; });
          settle(b);
          b.terrainVersion = tv;
        }
      }
    },
  };
}
