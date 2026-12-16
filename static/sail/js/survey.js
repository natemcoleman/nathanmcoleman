// Your own survey of the real-world coasts.
//
// Sailors charted a coast from where they THOUGHT they were. So each time the lookout sees land,
// the patch of coast in view (its true bearing and distance from the ship) is inked around your
// dead-reckoning position, not the ship's true one. The chart then carries your navigation error,
// and never gives your true position away (Nathan, Dec 2026).
//
// A "stamp" is one look at the coast: the disc of coast around the true ship (tl, tn, radius r)
// inked shifted by the offset (ol, on) = believed - true at that moment. When you take a fix, the
// stamps since your last fix are shifted by the correction, tapered along the leg (0 at the last
// fix, all of it at the new one): the way a running survey was corrected.
//
// Ink shows confidence: coast charted soon after a fix is dark, coast charted on a long run of
// dead reckoning is faint. Faint ink always goes under dark ink where they overlap.
import { THEATER, revealFog, lonInMap, wrapLon180 } from './world.js?v=20261216f';

// Round-the-world map: stamps, tiles and the land picture all live in the map's own span of
// longitude (lonInMap); a stamp at the seam is inked into the tiles at both ends.
const nTilesAround = () => Math.round((THEATER.maxLon - THEATER.minLon) / TILE_DEG);
const tileKey = (i, j) => `${THEATER.wrap ? ((i % nTilesAround()) + nTilesAround()) % nTilesAround() : i},${j}`;

const PPD = 20;          // survey pixels per degree (the chart's land layer is 20 px/°)
const TILE_DEG = 10;
const TILE_PX = TILE_DEG * PPD;
const LEVEL_WASH = [0, 0.3, 0.5];   // parchment wash over faint ink

export function confidenceLevel(u) { return u < 0.25 ? 0 : u < 0.7 ? 1 : 2; }

export function createSurvey({ earthTheater }) {
  let stamps = [];               // { tl, tn, ol, on, r, u, g, d }
  // Rubbed out with the chart's Eraser: circles on the chart (where the ink is, not the true
  // coast), each after the first n stamps, so coast you chart again afterwards shows again
  let erasures = [];             // { la, lo, r, n }
  let points = new Map();        // key -> { tl, tn, ol, on, u, g, d } (landfalls, rumours)
  let leg = 0, legDist = 0;
  let lastDR = null;             // { lat, lon } for measuring distance sailed on this leg
  let lastStamp = null;          // { tl, tn, ol, on, r, lvl }
  let lastProbe = null;          // { lat, lon } where we last looked for land and found none
  let fog = null;                // explored-sea grid, revealed around your BELIEVED position

  const tiles = new Map();       // "i,j" -> canvas
  let dirtyAll = true;
  const dirtyTiles = new Set();
  let pending = [];              // stamps added since the last draw
  let builtFrom = null;          // the land image the tiles were drawn from
  const scratch = document.createElement('canvas');
  const sctx = scratch.getContext('2d');
  const compareTiles = new Map();
  let compareFrom = null;

  const cosd = (d) => Math.cos(d * Math.PI / 180);
  const active = () => earthTheater && earthTheater.isActive();

  function ensureFog() {
    const n = THEATER.fogCols * THEATER.fogRows;
    if (!fog || fog.length !== n) fog = new Uint8Array(n);
    return fog;
  }

  function landNear(lat, lon, r) {
    const N = 6;
    for (let iy = -N; iy <= N; iy++) {
      for (let ix = -N; ix <= N; ix++) {
        if (ix * ix + iy * iy > N * N) continue;
        const la = lat + (iy / N) * r, lo = lon + (ix / N) * r / Math.max(0.2, cosd(lat));
        if (earthTheater.isLand(la, lo)) return true;
      }
    }
    return false;
  }

  function pushStamp(s) {
    stamps.push(s);
    pending.push(s);
    revealFog(ensureFog(), s.tl + s.ol, s.tn + s.on, s.r);
  }

  // --- drawing -------------------------------------------------------------------------------
  function tileRangeOf(s) {
    const { minLon, maxLat } = THEATER;
    const bx = (lonInMap(s.tn + s.on) - minLon) * PPD, by = (maxLat - (s.tl + s.ol)) * PPD, R = s.r * PPD + 1;
    return {
      i0: Math.floor((bx - R) / TILE_PX), i1: Math.floor((bx + R) / TILE_PX),
      j0: Math.floor((by - R) / TILE_PX), j1: Math.floor((by + R) / TILE_PX),
    };
  }

  function getTile(i, j) {
    const k = tileKey(i, j);
    let t = tiles.get(k);
    if (!t) { t = document.createElement('canvas'); t.width = TILE_PX; t.height = TILE_PX; t._i = Number(k.split(',')[0]); t._j = j; tiles.set(k, t); }
    return t;
  }

  function drawStamp(s, img, man, onlyKeys = null) {
    const { minLon, maxLat } = THEATER;
    const R = Math.max(1.5, s.r * PPD);
    const size = Math.ceil(R * 2) + 2;
    if (scratch.width < size || scratch.height < size) { scratch.width = size; scratch.height = size; }
    sctx.globalCompositeOperation = 'source-over';
    sctx.clearRect(0, 0, size, size);
    // The coast as it really is around the true spot...
    const ippd = img.width / (man.maxLon - man.minLon);
    const half = (size / 2) * ippd / PPD;
    sctx.imageSmoothingEnabled = false;
    const sx = (lonInMap(s.tn) - man.minLon) * ippd - half, sy = (man.maxLat - s.tl) * ippd - half;
    sctx.drawImage(img, sx, sy, half * 2, half * 2, 0, 0, size, size);
    // At the seam, the rest of the view is at the other end of the land picture
    if (THEATER.wrap && sx < 0) sctx.drawImage(img, sx + img.width, sy, half * 2, half * 2, 0, 0, size, size);
    if (THEATER.wrap && sx + half * 2 > img.width) sctx.drawImage(img, sx - img.width, sy, half * 2, half * 2, 0, 0, size, size);
    // ...cut to what the lookout could see, and faded by how sure you were of your position
    sctx.globalCompositeOperation = 'destination-in';
    sctx.beginPath(); sctx.arc(size / 2, size / 2, R, 0, Math.PI * 2); sctx.fill();
    const lvl = confidenceLevel(s.u);
    if (LEVEL_WASH[lvl] > 0) {
      sctx.globalCompositeOperation = 'source-atop';
      sctx.fillStyle = `rgba(222, 210, 182, ${LEVEL_WASH[lvl]})`;
      sctx.fillRect(0, 0, size, size);
    }
    sctx.globalCompositeOperation = 'source-over';
    // ...and inked where you believed it to be
    const bx = (lonInMap(s.tn + s.on) - minLon) * PPD - size / 2, by = (maxLat - (s.tl + s.ol)) * PPD - size / 2;
    const { i0, i1, j0, j1 } = tileRangeOf(s);
    for (let j = j0; j <= j1; j++) {
      for (let i = i0; i <= i1; i++) {
        if (onlyKeys && !onlyKeys.has(tileKey(i, j))) continue;
        const t = getTile(i, j);
        const tc = t.getContext('2d');
        tc.globalCompositeOperation = lvl === 0 ? 'source-over' : 'destination-over';
        tc.drawImage(scratch, 0, 0, size, size, bx - i * TILE_PX, by - j * TILE_PX, size, size);
        tc.globalCompositeOperation = 'source-over';
      }
    }
  }

  function eraseRange(e) {
    const { minLon, maxLat } = THEATER;
    const bx = (lonInMap(e.lo) - minLon) * PPD, by = (maxLat - e.la) * PPD, R = e.r * PPD;
    return { bx, by, R, i0: Math.floor((bx - R) / TILE_PX), i1: Math.floor((bx + R) / TILE_PX), j0: Math.floor((by - R) / TILE_PX), j1: Math.floor((by + R) / TILE_PX) };
  }
  function applyErase(e, onlyKeys = null) {
    const { bx, by, R, i0, i1, j0, j1 } = eraseRange(e);
    for (let j = j0; j <= j1; j++) {
      for (let i = i0; i <= i1; i++) {
        const k = tileKey(i, j);
        if (onlyKeys && !onlyKeys.has(k)) continue;
        const t = tiles.get(k);
        if (!t) continue;
        const tc = t.getContext('2d');
        tc.globalCompositeOperation = 'destination-out';
        tc.beginPath(); tc.arc(bx - i * TILE_PX, by - j * TILE_PX, R, 0, Math.PI * 2); tc.fill();
        tc.globalCompositeOperation = 'source-over';
      }
    }
  }
  // Draw the stamps in order, with each erasure at its place among them
  function replay(L, onlyKeys = null, stampHit = null) {
    let e = 0;
    const flush = (upTo) => { while (e < erasures.length && erasures[e].n <= upTo) applyErase(erasures[e++], onlyKeys); };
    flush(0);
    stamps.forEach((st, idx) => {
      if (!stampHit || stampHit(st)) drawStamp(st, L.img, L.man, onlyKeys);
      flush(idx + 1);
    });
    flush(Infinity);
  }

  function landImage() {
    const img = earthTheater.getCoastOverlayCanvas();
    const man = earthTheater.getManifest();
    if (!img || !man || !(img.width > 0) || (img.complete === false)) return null;
    return { img, man };
  }

  function sync() {
    const L = landImage();
    if (!L) return false;
    if (builtFrom !== L.img) { builtFrom = L.img; dirtyAll = true; }
    if (dirtyAll) {
      tiles.clear(); dirtyTiles.clear(); pending = [];
      replay(L);
      dirtyAll = false;
      return true;
    }
    if (dirtyTiles.size) {
      for (const k of dirtyTiles) { const t = tiles.get(k); if (t) t.getContext('2d').clearRect(0, 0, TILE_PX, TILE_PX); }
      replay(L, dirtyTiles, (s) => {
        const { i0, i1, j0, j1 } = tileRangeOf(s);
        let hit = false;
        for (let j = j0; j <= j1 && !hit; j++) for (let i = i0; i <= i1 && !hit; i++) hit = dirtyTiles.has(tileKey(i, j));
        return hit;
      });
      dirtyTiles.clear();
      pending = [];
    }
    for (const s of pending) drawStamp(s, L.img, L.man);
    pending = [];
    return true;
  }

  function markTilesOf(s) {
    const { i0, i1, j0, j1 } = tileRangeOf(s);
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) dirtyTiles.add(tileKey(i, j));
  }

  // The modern coastline, for comparing at the end of a voyage: just the shore, in red
  function compareTile(i, j) {
    const L = landImage();
    if (!L) return null;
    if (compareFrom !== L.img) { compareTiles.clear(); compareFrom = L.img; }
    const k = `${i},${j}`;
    let t = compareTiles.get(k);
    if (t) return t;
    t = document.createElement('canvas'); t.width = TILE_PX; t.height = TILE_PX;
    const c = t.getContext('2d', { willReadFrequently: true });
    const { img, man } = L;
    const ippd = img.width / (man.maxLon - man.minLon);
    const lon0 = THEATER.minLon + i * TILE_DEG, lat0 = THEATER.maxLat - j * TILE_DEG;
    c.imageSmoothingEnabled = false;
    c.drawImage(img, (lon0 - man.minLon) * ippd, (man.maxLat - lat0) * ippd, TILE_DEG * ippd, TILE_DEG * ippd, 0, 0, TILE_PX, TILE_PX);
    const d = c.getImageData(0, 0, TILE_PX, TILE_PX);
    const a = new Uint8Array(TILE_PX * TILE_PX);
    for (let p = 0; p < a.length; p++) a[p] = d.data[p * 4 + 3] > 0 ? 1 : 0;
    const out = c.createImageData(TILE_PX, TILE_PX);
    // ...nor is the edge of the map
    const xLim = THEATER.wrap ? TILE_PX : Math.min(TILE_PX, Math.floor((man.maxLon - lon0) * PPD));
    const yLim = Math.min(TILE_PX, Math.floor((lat0 - man.minLat) * PPD));
    for (let y = 0; y < TILE_PX; y++) {
      for (let x = 0; x < TILE_PX; x++) {
        const p = y * TILE_PX + x;
        if (!a[p]) continue;
        // (a tile's own border is not a coast: the land carries on into the next tile)
        const edge = (x > 0 && !a[p - 1]) || (x < xLim - 1 && !a[p + 1]) || (y > 0 && !a[p - TILE_PX]) || (y < yLim - 1 && !a[p + TILE_PX]);
        const o = p * 4;
        if (edge) { out.data[o] = 200; out.data[o + 1] = 30; out.data[o + 2] = 30; out.data[o + 3] = 255; }
        else { out.data[o] = 200; out.data[o + 1] = 60; out.data[o + 2] = 60; out.data[o + 3] = 22; }
      }
    }
    c.putImageData(out, 0, 0);
    compareTiles.set(k, t);
    return t;
  }

  function drawTiles(ctx, toXY, pxPerDeg, w, h, getT, keys) {
    const { minLon, maxLat } = THEATER;
    const size = TILE_DEG * pxPerDeg;
    ctx.imageSmoothingEnabled = true;
    for (const [i, j] of keys) {
      const p = toXY(maxLat - j * TILE_DEG, minLon + i * TILE_DEG);
      if (p.y > h || p.y + size < 0) continue;
      // (a tile at the far side of the wrapping map shows at the other edge of a wide view)
      const xs = THEATER.wrap ? [p.x - 360 * pxPerDeg, p.x, p.x + 360 * pxPerDeg] : [p.x];
      let t = null;
      for (const x of xs) {
        if (x > w || x + size < 0) continue;
        t = t || getT(i, j);
        if (t) ctx.drawImage(t, x, p.y, size, size);
      }
    }
    ctx.imageSmoothingEnabled = true;
  }

  return {
    isActive: active,
    getFog: () => ensureFog(),

    reset() {
      stamps = []; erasures = []; points = new Map(); leg = 0; legDist = 0;
      lastDR = null; lastStamp = null; lastProbe = null;
      fog = null; ensureFog();
      dirtyAll = true; pending = [];
    },

    // A fresh start at a known spot (a new voyage, being put ashore): a new leg, nothing to correct
    newLeg() { leg++; legDist = 0; lastDR = null; lastStamp = null; lastProbe = null; },

    legInfo: () => ({ g: leg, d: legDist }),

    // Called every frame with the ship and the lookout's range: inks what the lookout can see
    observe(st, r) {
      // Distance sailed on this leg is kept everywhere (the tutorial's island uses it too)
      if (lastDR) legDist += Math.hypot(st.drLat - lastDR.lat, wrapLon180(st.drLon - lastDR.lon) * cosd(st.drLat));
      lastDR = { lat: st.drLat, lon: st.drLon };
      if (!active()) return;
      ensureFog();
      revealFog(fog, st.drLat, st.drLon, r);
      const ol = st.drLat - st.lat, on = st.drLon - st.lon, lvl = confidenceLevel(st.drUncertaintyDeg);
      const ref = lastStamp || lastProbe;
      const moved = ref ? Math.hypot(st.lat - ref.tl, (st.lon - ref.tn) * cosd(st.lat)) : Infinity;
      if (lastStamp && moved < r * 0.3 && Math.hypot(ol - lastStamp.ol, on - lastStamp.on) < 0.03 && lastStamp.r >= r && lastStamp.lvl <= lvl) return;
      if (!lastStamp && moved < r * 0.3) return;
      // At high warp the ship can move further than the lookout's range in one frame: fill the gap
      const steps = ref && moved < r * 12 ? Math.max(1, Math.ceil(moved / (r * 0.4))) : 1;
      let inked = null;
      for (let k = 1; k <= steps; k++) {
        const f = k / steps;
        const tl = ref ? ref.tl + (st.lat - ref.tl) * f : st.lat;
        const tn = ref ? ref.tn + (st.lon - ref.tn) * f : st.lon;
        const pol = lastStamp ? lastStamp.ol + (ol - lastStamp.ol) * f : ol;
        const pon = lastStamp ? lastStamp.on + (on - lastStamp.on) * f : on;
        if (!landNear(tl, tn, r)) continue;
        inked = { tl, tn, ol: pol, on: pon, r, u: st.drUncertaintyDeg, g: leg, d: legDist };
        pushStamp(inked);
      }
      if (inked) { lastStamp = { ...inked, lvl }; lastProbe = null; }
      else { lastStamp = null; lastProbe = { tl: st.lat, tn: st.lon }; }
    },

    // A coast seen at a distance (a spyglass bearing): inked around where it would be from your DR
    sight(lat, lon, r, st) {
      if (!active()) return;
      pushStamp({ tl: lat, tn: lon, ol: st.drLat - st.lat, on: st.drLon - st.lon, r, u: st.drUncertaintyDeg, g: leg, d: legDist });
    },

    // A named place (a landfall, a rumoured island found): where YOUR chart puts it
    addPoint(key, lat, lon, st) {
      if (points.has(key)) return;
      const p = { tl: lat, tn: lon, ol: st.drLat - st.lat, on: st.drLon - st.lon, u: st.drUncertaintyDeg, g: leg, d: legDist };
      points.set(key, p);
      revealFog(ensureFog(), lat + p.ol, lon + p.on, 0.4);
    },
    pointPos(key) {
      const p = points.get(key);
      return p ? { lat: p.tl + p.ol, lon: p.tn + p.on, u: p.u, fixed: !!p.fixed } : null;
    },
    removePoint(key) { points.delete(key); },
    // Where your chart puts a true spot you can see right now (for a sounding or a bearing)
    believedNow(lat, lon, st) { return { lat: lat + st.drLat - st.lat, lon: lon + st.drLon - st.lon }; },

    // A fix moved your believed position by (dLat, dLon). Spread that correction along the leg
    // since your last fix. Returns shift(g, d) for other things drawn on the chart this leg.
    fix(dLat, dLon, newUnc, full = true) {
      const g = leg, L = legDist;
      // (no distance sailed since the last fix: the whole error belongs to now)
      const frac = (d) => (L < 1e-3 ? 1 : Math.min(1, Math.max(0, d / L)));
      const shift = (gg, d) => (gg === g ? [dLat * frac(d), dLon * frac(d)] : null);
      for (const p of points.values()) {
        if (p.g !== g) continue;
        const k = frac(p.d);
        p.ol += dLat * k; p.on += dLon * k;
        p.u = full ? Math.min(p.u, Math.max(newUnc, 0.12)) : p.u;
        p.fixed = true;
      }
      if (active() && (Math.abs(dLat) > 1e-5 || Math.abs(dLon) > 1e-5 || full)) {
        const f = ensureFog();
        for (const s of stamps) {
          if (s.g !== g) continue;
          markTilesOf(s);
          const k = frac(s.d);
          s.ol += dLat * k; s.on += dLon * k;
          s.u = full ? Math.min(s.u, Math.max(newUnc, 0.12)) : Math.min(s.u, Math.max(newUnc, s.u * 0.75));
          markTilesOf(s);
          revealFog(f, s.tl + s.ol, s.tn + s.on, s.r);
        }
      }
      leg++; legDist = 0; lastDR = null; lastStamp = null; lastProbe = null;
      return shift;
    },

    // The chart's Eraser: rub out your own coast in a circle of radius r degrees around (lat, lon)
    erase(lat, lon, r) {
      if (!active()) return;
      const last = erasures[erasures.length - 1];
      if (last && last.n === stamps.length && last.r === r && Math.hypot(last.la - lat, wrapLon180(last.lo - lon)) < r * 0.25) return;
      const e = { la: lat, lo: lon, r, n: stamps.length };
      erasures.push(e);
      if (!dirtyAll && sync()) applyErase(e);
    },
    eraseCount: () => erasures.length,

    draw(ctx, toXY, pxPerDeg, w, h) {
      if (!active() || !sync()) return;
      drawTiles(ctx, toXY, pxPerDeg, w, h, (i, j) => tiles.get(`${i},${j}`), [...tiles.values()].map((t) => [t._i, t._j]));
    },

    drawCompare(ctx, toXY, pxPerDeg, w, h) {
      if (!active()) return;
      const { minLon, maxLon, minLat, maxLat } = THEATER;
      const keys = [];
      const nI = Math.ceil((maxLon - minLon) / TILE_DEG), nJ = Math.ceil((maxLat - minLat) / TILE_DEG);
      for (let j = 0; j < nJ; j++) for (let i = 0; i < nI; i++) keys.push([i, j]);
      drawTiles(ctx, toXY, pxPerDeg, w, h, compareTile, keys);
    },

    // Old saves charted the coast at its true position: keep what they had as firm ink
    migrateFromTruth(truthFog) {
      const { minLat, maxLat, minLon, maxLon, fogCols, fogRows } = THEATER;
      if (!truthFog || truthFog.length !== fogCols * fogRows) return;
      const f = ensureFog();
      f.set(truthFog);
      const cw = (maxLon - minLon) / fogCols, ch = (maxLat - minLat) / fogRows;
      for (let r = 0; r < fogRows; r++) {
        for (let c = 0; c < fogCols; c++) {
          if (!truthFog[r * fogCols + c]) continue;
          const lat = maxLat - (r + 0.5) * ch, lon = minLon + (c + 0.5) * cw;
          if (!landNear(lat, lon, cw * 0.75)) continue;
          stamps.push({ tl: lat, tn: lon, ol: 0, on: 0, r: cw * 0.75, u: 0.1, g: -1, d: 0 });
        }
      }
      leg = Math.max(leg, 0) + 1;
      dirtyAll = true;
    },

    getState() {
      const R = (v) => Math.round(v * 1e4) / 1e4;
      const flat = [];
      for (const s of stamps) flat.push(R(s.tl), R(s.tn), R(s.ol), R(s.on), R(s.r), R(s.u), s.g, R(s.d));
      const pts = {};
      for (const [k, p] of points) pts[k] = [R(p.tl), R(p.tn), R(p.ol), R(p.on), R(p.u), p.g, R(p.d)];
      const ers = [];
      for (const e of erasures) ers.push(R(e.la), R(e.lo), R(e.r), e.n);
      return { v: 1, leg, legDist: R(legDist), s: flat, p: pts, e: ers };
    },
    loadState(d) {
      if (!d || d.v !== 1) return false;
      stamps = [];
      for (let i = 0; i + 8 <= d.s.length; i += 8) {
        const a = d.s;
        stamps.push({ tl: a[i], tn: a[i + 1], ol: a[i + 2], on: a[i + 3], r: a[i + 4], u: a[i + 5], g: a[i + 6], d: a[i + 7] });
      }
      erasures = [];
      const E = Array.isArray(d.e) ? d.e : [];
      for (let i = 0; i + 4 <= E.length; i += 4) erasures.push({ la: E[i], lo: E[i + 1], r: E[i + 2], n: E[i + 3] });
      points = new Map();
      for (const [k, a] of Object.entries(d.p || {})) points.set(k, { tl: a[0], tn: a[1], ol: a[2], on: a[3], u: a[4], g: a[5], d: a[6] });
      leg = d.leg ?? 0; legDist = d.legDist ?? 0;
      lastDR = null; lastStamp = null; lastProbe = null;
      dirtyAll = true; pending = [];
      return true;
    },
    stampCount: () => stamps.length,
  };
}
