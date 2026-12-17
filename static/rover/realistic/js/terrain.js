// Tranquility Base at true scale, in metres. Pure functions (no Three.js) so the flight model can be tested in Node.
// Frame: e = east, n = north, u = up. Origin = where Eagle really landed (0.674 N, 23.473 E).
// The ground is a stand-in built from the real site's main features (West Crater, Little West, the boulder
// field, a cratered mare plain), not a measured height map: LRO's metre-scale model of the site could replace it later.

export const MOON_R = 1737400;

// Real features, positions relative to Eagle. Eagle flew in from the east and landed ~400 m west of West Crater.
export const WEST_CRATER = { e: 400, n: -15, D: 185, depth: 30, rim: 6 };
const LITTLE_WEST = { e: 60, n: -4, D: 33, depth: 5, rim: 0.8 };
export const FEATURES = [WEST_CRATER, LITTLE_WEST];

// ---------- deterministic hashing ----------
function hash2(ix, iy, seed) {
  let h = (ix * 374761393 + iy * 668265263 + seed * 2147483647) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}
function hash3(ix, iy, seed, k) {
  return hash2(ix + k * 7919, iy - k * 104729, seed);
}

// Smooth value noise for gentle swells of the mare surface
function vnoise(x, y, seed) {
  const ix = Math.floor(x), iy = Math.floor(y);
  const fx = x - ix, fy = y - iy;
  const sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy);
  const a = hash2(ix, iy, seed), b = hash2(ix + 1, iy, seed), c = hash2(ix, iy + 1, seed), d = hash2(ix + 1, iy + 1, seed);
  return (a + (b - a) * sx) + ((c + (d - c) * sx) - (a + (b - a) * sx)) * sy;
}

// ---------- crater population (roughly the size–frequency of an old mare surface) ----------
// Each level: one candidate crater per cell, diameter between d0 and 2.2·d0.
export const CRATER_LEVELS = [
  { d0: 1.1, cell: 2.6, p: 0.55, seed: 11 },
  { d0: 2.4, cell: 5.4, p: 0.55, seed: 12 },
  { d0: 5, cell: 11, p: 0.6, seed: 13 },
  { d0: 11, cell: 24, p: 0.6, seed: 14 },
  { d0: 24, cell: 52, p: 0.6, seed: 15 },
  { d0: 52, cell: 120, p: 0.55, seed: 16 },
  { d0: 110, cell: 260, p: 0.5, seed: 17 },
  { d0: 240, cell: 600, p: 0.45, seed: 18 },
  { d0: 520, cell: 1400, p: 0.4, seed: 19 },
  { d0: 1100, cell: 3200, p: 0.35, seed: 20 }
];

// Keep Eagle's real spot (and a little apron) clear of random craters bigger than a metre or two
function protectedSpot(e, n, D) {
  const r2 = e * e + n * n;
  if (D > 3 && r2 < 45 * 45) return true;
  // Keep random craters off West Crater so its shape reads clearly
  const de = e - WEST_CRATER.e, dn = n - WEST_CRATER.n;
  if (D > 8 && de * de + dn * dn < 170 * 170) return true;
  return false;
}

function craterProfile(x, D, depth, rim) {
  // x = r / R
  if (x < 1) return rim + depth * (x * x - 1) * (1 - 0.25 * (1 - x * x));
  if (x > 2.4) return 0;
  const t = (x - 1) / 0.45;
  return rim * Math.exp(-t * t);
}

function craterAt(lv, cx, cy) {
  if (hash3(cx, cy, lv.seed, 0) > lv.p) return null;
  const e = (cx + 0.15 + 0.7 * hash3(cx, cy, lv.seed, 1)) * lv.cell;
  const n = (cy + 0.15 + 0.7 * hash3(cx, cy, lv.seed, 2)) * lv.cell;
  const D = lv.d0 * (1 + 1.2 * hash3(cx, cy, lv.seed, 3));
  if (protectedSpot(e, n, D)) return null;
  const age = Math.pow(hash3(cx, cy, lv.seed, 4), 0.6);   // most craters are worn down
  const depth = D * (0.2 - 0.15 * age);
  const rim = D * (0.035 - 0.03 * age);
  return { e, n, D, depth, rim, age };
}

// minD: skip craters smaller than this (used by coarse render meshes, which can't show them anyway)
export function groundHeight(e, n, minD = 0) {
  let h = 4 * (vnoise(e / 2500, n / 2500, 3) - 0.5) + 1.5 * (vnoise(e / 600, n / 600, 4) - 0.5);
  for (const lv of CRATER_LEVELS) {
    if (lv.d0 * 2.2 < minD) continue;
    const cx0 = Math.floor(e / lv.cell), cy0 = Math.floor(n / lv.cell);
    const reach = Math.ceil((lv.d0 * 2.2 * 1.2) / lv.cell);
    for (let cy = cy0 - reach; cy <= cy0 + reach; cy++) {
      for (let cx = cx0 - reach; cx <= cx0 + reach; cx++) {
        const c = craterAt(lv, cx, cy);
        if (!c || c.D < minD) continue;
        const de = e - c.e, dn = n - c.n;
        const R = c.D / 2;
        const d2 = de * de + dn * dn;
        if (d2 > R * R * 5.8) continue;
        h += craterProfile(Math.sqrt(d2) / R, c.D, c.depth, c.rim);
      }
    }
  }
  for (const f of FEATURES) {
    const de = e - f.e, dn = n - f.n;
    const R = f.D / 2;
    const d2 = de * de + dn * dn;
    if (d2 > R * R * 5.8) continue;
    h += craterProfile(Math.sqrt(d2) / R, f.D, f.depth, f.rim);
  }
  return h;
}

// Height including the Moon's curvature, measured in the flat frame of the landing site
export function surfaceHeight(e, n, minD = 0) {
  return groundHeight(e, n, minD) - (e * e + n * n) / (2 * MOON_R);
}

// Heights for a whole square grid at once (n × n points from (e0, n0), spacing sp). Same result as calling
// surfaceHeight at every point, but each crater is looked up once for the grid instead of once per point.
export function heightGrid(e0, n0, sp, n, minD = 0) {
  const span = sp * (n - 1);
  const list = [];
  const consider = (c) => {
    const reach = (c.D / 2) * 2.41;   // sqrt(5.8): where the rim falls to zero
    if (c.e + reach < e0 || c.e - reach > e0 + span || c.n + reach < n0 || c.n - reach > n0 + span) return;
    list.push(c);
  };
  for (const lv of CRATER_LEVELS) {
    if (lv.d0 * 2.2 < minD) continue;
    const pad = lv.d0 * 2.2 * 1.2;
    const cx0 = Math.floor((e0 - pad) / lv.cell), cx1 = Math.floor((e0 + span + pad) / lv.cell);
    const cy0 = Math.floor((n0 - pad) / lv.cell), cy1 = Math.floor((n0 + span + pad) / lv.cell);
    for (let cy = cy0; cy <= cy1; cy++) for (let cx = cx0; cx <= cx1; cx++) {
      const c = craterAt(lv, cx, cy);
      if (c && c.D >= minD) consider(c);
    }
  }
  for (const f of FEATURES) consider(f);
  // Bucket the craters so each point only checks the few that can reach it
  const B = 16, bs = span / B || 1;
  const buckets = Array.from({ length: B * B }, () => []);
  for (const c of list) {
    const reach = (c.D / 2) * 2.41;
    const i0 = Math.max(0, Math.floor((c.e - reach - e0) / bs)), i1 = Math.min(B - 1, Math.floor((c.e + reach - e0) / bs));
    const j0 = Math.max(0, Math.floor((c.n - reach - n0) / bs)), j1 = Math.min(B - 1, Math.floor((c.n + reach - n0) / bs));
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) buckets[j * B + i].push(c);
  }
  const out = new Float32Array(n * n);
  for (let j = 0; j < n; j++) {
    const nn = n0 + j * sp;
    const bj = Math.min(B - 1, Math.floor((j * sp) / bs));
    for (let i = 0; i < n; i++) {
      const e = e0 + i * sp;
      let h = 4 * (vnoise(e / 2500, nn / 2500, 3) - 0.5) + 1.5 * (vnoise(e / 600, nn / 600, 4) - 0.5);
      const bucket = buckets[bj * B + Math.min(B - 1, Math.floor((i * sp) / bs))];
      for (let k = 0; k < bucket.length; k++) {
        const c = bucket[k];
        const de = e - c.e, dn = nn - c.n, R = c.D / 2;
        const d2 = de * de + dn * dn;
        if (d2 > R * R * 5.8) continue;
        h += craterProfile(Math.sqrt(d2) / R, c.D, c.depth, c.rim);
      }
      out[j * n + i] = h - (e * e + nn * nn) / (2 * MOON_R);
    }
  }
  return out;
}

// Brightness of the ground (fresh ejecta and young craters are lighter)
export function albedo(e, n, sp = 1) {
  let a = 0.9 + 0.12 * (vnoise(e / 90, n / 90, 7) - 0.5) + 0.08 * (vnoise(e / 700, n / 700, 8) - 0.5);
  if (sp < 3) a += 0.1 * (vnoise(e / 4, n / 4, 9) - 0.5) + 0.06 * (vnoise(e / 1.2, n / 1.2, 10) - 0.5);
  const de = e - WEST_CRATER.e, dn = n - WEST_CRATER.n;
  const x = Math.sqrt(de * de + dn * dn) / (WEST_CRATER.D / 2);
  if (x < 3.2) a += 0.14 * Math.max(0, 1 - Math.abs(x - 1.15) / 2);
  return a;
}

// ---------- boulders ----------
// Thick around West Crater (its walls and ejecta), sparse elsewhere. Each: {e, n, r (radius m), h (height above ground)}
const B_CELL = 8;
function boulderDensity(e, n) {
  const de = e - WEST_CRATER.e, dn = n - WEST_CRATER.n;
  const x = Math.sqrt(de * de + dn * dn) / (WEST_CRATER.D / 2);
  let d = 0.0015;
  if (x > 0.45 && x < 2.3) d += 0.05 * Math.min(1, (x - 0.45) / 0.3) * Math.min(1, (2.3 - x) / 0.9);
  if (e * e + n * n < 40 * 40) d = 0.0008;   // Eagle's spot: a few small rocks only
  return d;
}

function bouldersInCell(cx, cy, out) {
  const e0 = cx * B_CELL, n0 = cy * B_CELL;
  const dens = boulderDensity(e0 + B_CELL / 2, n0 + B_CELL / 2);
  const expected = dens * B_CELL * B_CELL;
  const count = Math.floor(expected + hash2(cx, cy, 51));
  for (let k = 0; k < count; k++) {
    const e = e0 + hash3(cx, cy, 52, k) * B_CELL;
    const n = n0 + hash3(cx, cy, 53, k) * B_CELL;
    const big = dens > 0.01;
    const u = hash3(cx, cy, 54, k);
    // Mostly small, a few big blocks (up to ~4 m across in the crater field)
    const r = big ? 0.2 + 1.7 * Math.pow(u, 3) : 0.12 + 0.45 * Math.pow(u, 3);
    out.push({ e, n, r, h: r * (0.9 + 0.5 * hash3(cx, cy, 55, k)), seed: hash3(cx, cy, 56, k) });
  }
}

export function bouldersNear(e, n, radius) {
  const out = [];
  const c0 = Math.floor((e - radius) / B_CELL), c1 = Math.floor((e + radius) / B_CELL);
  const r0 = Math.floor((n - radius) / B_CELL), r1 = Math.floor((n + radius) / B_CELL);
  for (let cy = r0; cy <= r1; cy++) for (let cx = c0; cx <= c1; cx++) bouldersInCell(cx, cy, out);
  return out.filter((b) => (b.e - e) ** 2 + (b.n - n) ** 2 <= radius * radius);
}

// Tallest rock top (above local ground) touching a circle of radius rad around (e, n)
export function rockUnder(e, n, rad) {
  let top = 0;
  for (const b of bouldersNear(e, n, rad + 2.2)) {
    const d = Math.hypot(b.e - e, b.n - n);
    if (d < rad + b.r * 0.7) top = Math.max(top, b.h);
  }
  return top;
}
