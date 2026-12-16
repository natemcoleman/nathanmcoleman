import * as THREE from 'three';
import { createSoundEngine } from './audio.js?v=20261216f';
import {
  ISLANDS, DEG2RAD, RAD2DEG, latLonDeltaToMeters,
  sampleDepthFathoms, intersectBearingRays, setTheaterBounds,
  createFogGrid, revealFog, getFogPercent, buildIslandMesh,
  progressContext, formatLat, formatLon, formatLatLon, bumpFogVersion, THEATER, lonNear, lonInMap, METERS_PER_DEG, getWindAt, setStormField,
  setRealWorldScale,
} from './world.js?v=20261216f';
import { PACIFIC_MAP, MISSIONS, RUMORS, season } from './voyage.js?v=20261216f';
import { createEarthTheater } from './earth_theater.js?v=20261216f';
import { createOcean } from './ocean.js?v=20261216f';
import { createSky, getLocalSolarHours, formatAlmanacDate } from './sky.js?v=20261216f';
import { createShip, SAIL_STATES, SHIP_TIERS } from './ship.js?v=20261216f';
import { createSextant, formatClock } from './sextant.js?v=20261216f';
import { createSpyglass } from './spyglass.js?v=20261216f';
import { createChart } from './chart.js?v=20261216f';
import { createLogbook } from './logbook.js?v=20261216f';
import { createLunarInstrument } from './lunar.js?v=20261216f';
import { createExpedition } from './expedition.js?v=20261216f';
import { decorateFictionalIsland, createRealSettlements, ISLAND_CULTURE } from './settlements.js?v=20261216f';
import { createGunnery } from './guns.js?v=20261216f';
import { createIce, iceAt } from './ice.js?v=20261216f';
import { createAshore } from './ashore.js?v=20261216f';
import { createSurvey } from './survey.js?v=20261216f';
import { createStorms } from './storms.js?v=20261216f';

const SAVE_KEY = 'meridian_sail_m4_v1';
const LAST_THEATER_KEY = 'meridian_sail_last_theater';
const sfx = createSoundEngine();

const container = document.getElementById('canvas-container');
const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;
container.appendChild(renderer.domElement);

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(56, window.innerWidth / window.innerHeight, 0.5, 45000);
// Haze on distant land, in the sky's horizon colour (set each frame), so far coasts fade out
scene.fog = new THREE.Fog(0x9bc4dd, 7000, 40000);

const sky = createSky(scene);
const ocean = createOcean();

// Rain for storms: short streaks in a box that follows the camera
const rain = (() => {
  const N = 1400, BOX = 70, H = 50;
  const pos = new Float32Array(N * 6);
  const drops = [];
  for (let i = 0; i < N; i++) drops.push({ x: (Math.random() - 0.5) * BOX * 2, y: Math.random() * H, z: (Math.random() - 0.5) * BOX * 2, v: 26 + Math.random() * 10 });
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const mat = new THREE.LineBasicMaterial({ color: 0xc8d2dc, transparent: true, opacity: 0, fog: false });
  const lines = new THREE.LineSegments(geo, mat);
  lines.frustumCulled = false;
  lines.visible = false;
  scene.add(lines);
  return {
    update(dt, amount) {
      lines.visible = amount > 0.25;
      if (!lines.visible) return;
      mat.opacity = Math.min(0.55, (amount - 0.25) * 0.9);
      const c = camera.position;
      for (let i = 0; i < N; i++) {
        const d = drops[i];
        d.y -= d.v * dt;
        if (d.y < c.y - 20) { d.y = c.y + H * Math.random() + 10; d.x = c.x + (Math.random() - 0.5) * BOX * 2; d.z = c.z + (Math.random() - 0.5) * BOX * 2; }
        if (Math.abs(d.x - c.x) > BOX) d.x = c.x + (Math.random() - 0.5) * BOX * 2;
        if (Math.abs(d.z - c.z) > BOX) d.z = c.z + (Math.random() - 0.5) * BOX * 2;
        const o = i * 6;
        pos[o] = d.x; pos[o + 1] = d.y; pos[o + 2] = d.z;
        pos[o + 3] = d.x + 0.6; pos[o + 4] = d.y + 1.6; pos[o + 5] = d.z;
      }
      geo.attributes.position.needsUpdate = true;
    },
  };
})();
scene.add(ocean.mesh);

const earthTheater = createEarthTheater(scene);
// Your own chart of the real coasts, inked where you believed you were (js/survey.js)
const survey = createSurvey({ earthTheater });
// Storms on the real-world voyages (js/storms.js): they blow you off course and hide the sky
const storms = createStorms();
setStormField((la, lo) => (voyage.active ? storms.field(la, lo) : null));
let stormOvercast = 0;
const skyHidden = () => stormOvercast >= 0.5;
function blockedBySky() {
  if (!skyHidden()) return false;
  showToast(`The sky is hidden by the ${storms.kindName()}: no Sun or stars until it passes.`);
  return true;
}
const realSettlements = createRealSettlements(scene, earthTheater);

const ship = createShip(scene, {
  sfx,
  earthTheater,
  onShoalContact() {
    if (timeWarp > 1) setWarp(1);
    const st = ship.state;
    const iced = [[0.05, 0], [-0.05, 0], [0, 0.12], [0, -0.12]].some(([a, o]) => iceAt(st.lat + a, st.lon + o)) && Math.abs(st.lat) > 50;
    showToast(iced
      ? 'Ice! The way is blocked by ice. Bear away and find open water.'
      : 'Shoals! Sound with the lead line [L]. If she is stuck fast, use "Kedge Off".');
  },
});
const ice = createIce(scene);

const islandMeshes = ISLANDS.map((isl) => {
  const m = buildIslandMesh(isl);
  decorateFictionalIsland(m, isl, m.children.filter((c) => c.isMesh));
  scene.add(m);
  return { isl, mesh: m };
});

let started = false;
let timeWarp = 1;
let gmtHours = 0.37;
let dayOfYear = 280; // Oct 7, 1769 (Cook's New Zealand landfall)
let sandglassDriftHours = 0;
let waveTime = 0;
let fogGrid = createFogGrid();
let manualPlotsDone = 0;
let manualSoundingsDone = 0;
let tutStep = 0;
let touchPref = 'auto';
let autoTask = null;
let availableTheaters = [];
let manualBearingsDone = 0;
let lunarsDone = 0;
let ashore = false;
let hullUiAccum = 0;
const ADVANCED_KEY = 'meridian_sail_advanced';
let advancedMode = false;
let missionIntroPending = false; // voyage opening card waiting for Set Sail
// Enemy ships at sea: on unless switched off in the Menu (Nathan's choice, 9 Dec 2026).
// New key so everyone starts with the new default.
const ENEMIES_KEY = 'meridian_enemy_ships_v2';
let enemiesOn = true;
try { enemiesOn = localStorage.getItem(ENEMIES_KEY) !== '0'; } catch { /* ignore */ }
try { advancedMode = localStorage.getItem(ADVANCED_KEY) === '1'; } catch { /* ignore */ }
const expedition = createExpedition();

// Pacific voyage progress (landfalls found, coast regions charted)
const voyage = {
  active: false,
  found: new Set(),
  regionCells: new Map(), // region id -> Int32Array of fog-cell indices that are coastline
  // Cells actually surveyed: sailed close past (~1 km) or fixed with a spyglass bearing.
  // Separate from the lookout fog so seeing a coast from afar doesn't count as charting it.
  surveyGrid: null,
  mission: MISSIONS.cook,
  rumorsFound: new Set(),
  charted: new Set(),
  lastRegionCheck: 0,
};

function isPacific() { return voyage.active && earthTheater.isActive(); }

const missionForTheater = (id) => Object.values(MISSIONS).find((m) => m.theater.id === id) || null;
const LF = () => voyage.mission.landfalls;
const REGIONS = () => voyage.mission.regions;

function nextLandfall() { return LF().find((l) => !voyage.found.has(l.id)) || null; }
// Only the current voyage's landfalls (and earlier ones) count. Columbus's voyages revisit the same
// waters: sailing to Dominica on voyage 2 passes Martinique (voyage 4), and counting it early
// sent the ship home to Spain for voyage 4 (Nathan, Dec 2026).
// A voyage's last landfall (usually the voyage home) only counts once the rest of that voyage
// is done: voyage 2 starts off Cádiz, which is also where it ends.
function landfallOpen(lf) {
  // Between voyages (the ship is about to be moved to the next voyage's start), nothing counts
  if (voyage.pendingStart) return false;
  const n = nextLandfall();
  if (n && lf.voyage && n.voyage && lf.voyage > n.voyage) return false;
  if (lf.voyage) {
    const same = LF().filter((l) => l.voyage === lf.voyage);
    if (same.length > 1 && same[same.length - 1] === lf && same.some((l) => l !== lf && !voyage.found.has(l.id))) return false;
    // Nothing after a change of ship (a wreck, a capture, a rescue) counts before it happens: the
    // Wager sailing north past Cape Pilar must not log the longboat's later visit there (Dec 2026).
    const i = same.indexOf(lf);
    if (same.slice(0, i).some((l) => l.shipAfter !== undefined && !voyage.found.has(l.id))) return false;
    // ...and a change of ship only happens once the voyage has got that far (Columbus passes
    // La Isabela on his way to the ruins of La Navidad)
    if (lf.shipAfter !== undefined && same.slice(0, i).some((l) => !voyage.found.has(l.id))) return false;
  }
  return true;
}

// Historical fleets (Columbus, Drake, the Wager): the story decides which ship you sail and
// what each ship is called. Each voyage has its own fleet and flagship; a landfall with
// `shipAfter` moves you to another ship (the Santa María's wreck, the Wager's longboat).
function storyShip() {
  const m = isPacific() && voyage.mission;
  if (!m || !m.fleet) return null;
  const lfs = LF();
  const next = nextLandfall();
  const v = next ? next.voyage : lfs[lfs.length - 1].voyage;
  const f = m.fleet[v] || m.fleet[1];
  let tier = f.flag, name = f.names[f.flag], boat = !!f.boat;
  const lost = new Set(f.lost || []);
  for (const lf of lfs) {
    if (lf.voyage === v && lf.shipAfter !== undefined && voyage.found.has(lf.id)) {
      tier = lf.shipAfter; name = lf.shipName || f.names[tier]; boat = !!lf.boat;
      (lf.lost || []).forEach((i) => lost.add(i));
    }
  }
  return { tier, name, names: f.names, lost, boat };
}
// In a historical fleet you can move to another of the voyage's ships once it is unlocked
// (Fleet tab), unless she has been lost; the story's own ship is always yours.
function canBoardStoryShip(idx) {
  const s = storyShip();
  if (!s) return false;
  return idx === s.tier || (!s.lost.has(idx) && SHIP_TIERS[idx].isUnlocked(ISLANDS));
}
function shipNameFor(idx) {
  const s = storyShip();
  if (!s) return SHIP_TIERS[idx].name;
  return idx === s.tier ? s.name : s.names[idx];
}
function applyStoryShip({ keepChoice = false } = {}) {
  const s = storyShip();
  if (!s) { ship.setBoat(false); return; }
  if (!(keepChoice && canBoardStoryShip(ship.getTierIndex()))) { // else a saved ship you chose yourself
    if (ship.getTierIndex() !== s.tier) ship.setTier(s.tier);
  }
  // Open boats (the Wager's longboat, the Bounty's launch, the James Caird) use a rowboat with a lugsail
  ship.setBoat(s.boat && ship.getTierIndex() === s.tier);
}

function getVoyageView() {
  if (!isPacific()) return { active: false };
  const next = nextLandfall();
  return {
    active: true,
    nextId: next ? next.id : null,
    missionLabel: voyage.mission.label,
    free: !!voyage.mission.free,
    landfalls: LF().map((l) => ({ ...l, found: voyage.found.has(l.id) })),
    rumors: RUMORS.map((r) => ({ ...r, found: voyage.rumorsFound.has(r.id) })),
    regions: REGIONS().map((r) => ({ ...r, charted: voyage.charted.has(r.id), pct: regionPercent(r) })),
  };
}

function syncProgressContext() {
  progressContext.mode = isPacific() ? 'pacific' : 'fictional';
  progressContext.missionId = isPacific() ? voyage.mission.id : null;
  progressContext.landfallsFound = voyage.found.size;
  progressContext.regionsCharted = voyage.charted.size;
}

// A fog cell is "coastline" if it holds both land and sea (sampled on a 3×3 sub-grid).
function computeRegionCoastCells() {
  voyage.regionCells.clear();
  const { minLat, maxLat, minLon, maxLon, fogCols, fogRows } = THEATER;
  const cellW = (maxLon - minLon) / fogCols, cellH = (maxLat - minLat) / fogRows;
  for (const r of REGIONS()) {
    // (on the round-the-world map a region's columns may run on past the seam)
    const rLon0 = lonInMap(r.minLon), rLon1 = rLon0 + (r.maxLon - r.minLon);
    const c0 = Math.max(0, Math.floor((rLon0 - minLon) / cellW));
    const c1 = THEATER.wrap ? Math.floor((rLon1 - minLon) / cellW) : Math.min(fogCols - 1, Math.floor((rLon1 - minLon) / cellW));
    const r0 = Math.max(0, Math.floor((maxLat - r.maxLat) / cellH));
    const r1 = Math.min(fogRows - 1, Math.floor((maxLat - r.minLat) / cellH));
    const cells = [];
    for (let row = r0; row <= r1; row++) {
      for (let col = c0; col <= c1; col++) {
        let land = 0, sea = 0;
        for (let sy = 0; sy < 3; sy++) {
          for (let sx = 0; sx < 3; sx++) {
            const lat = maxLat - (row + (sy + 0.5) / 3) * cellH;
            const lon = minLon + (col + (sx + 0.5) / 3) * cellW;
            if (earthTheater.isLand(lat, lon)) land++; else sea++;
          }
        }
        if (land && sea) cells.push(row * fogCols + (col % fogCols));
      }
    }
    voyage.regionCells.set(r.id, Int32Array.from(cells));
  }
}

function regionPercent(r) {
  const cells = voyage.regionCells.get(r.id);
  if (!cells || !cells.length) return 0;
  let seen = 0;
  const grid = voyage.surveyGrid || fogGrid;
  for (const i of cells) if (grid[i]) seen++;
  return seen / cells.length;
}

function checkVoyageProgress(force = false) {
  if (!isPacific()) return;
  const now = performance.now();
  // Landfalls: sighted once the ship is within ~0.6° (≈ 2 km at game scale)
  for (const lf of LF()) {
    if (voyage.found.has(lf.id) || !landfallOpen(lf)) continue;
    // Some landfalls are reached by crossing a latitude (the Antarctic Circle, the edge of the ice)
    // anywhere within a band of longitude, rather than by finding one spot
    if (lf.reach && typeof lf.reach.lon === 'number') {
      // ...or by rounding a cape: crossing its meridian between two latitudes (the Cape of Good Hope)
      const r = lf.reach, { lat } = ship.state;
      const L = lonNear(ship.state.lon, r.lon);
      const west = r.dir !== 'east';
      const past = west ? L <= r.lon && L >= r.lon - 60 : L >= r.lon && L <= r.lon + 60;
      if (past && lat >= r.latMin && lat <= r.latMax) { markLandfallFound(lf, 'sail'); return; }
      continue;
    }
    if (lf.reach) {
      const { lat, lon } = ship.state, r = lf.reach;
      // Heading south by default below the equator; `dir: 'north'` for a northbound crossing
      const north = r.dir ? r.dir === 'north' : r.lat >= 0;
      const past = north ? lat >= r.lat : lat <= r.lat;
      const L = lonNear(lon, (r.lonMin + r.lonMax) / 2);
      if (past && L >= r.lonMin && L <= r.lonMax) { markLandfallFound(lf, 'sail'); return; }
      continue;
    }
    const { dx, dz } = latLonDeltaToMeters(lf.lat, lf.lon, ship.state.lat, ship.state.lon);
    if (Math.hypot(dx, dz) < 0.6 * METERS_PER_DEG) { markLandfallFound(lf, 'sail'); return; }
  }
  for (const r of RUMORS) {
    if (voyage.rumorsFound.has(r.id)) continue;
    const { dx, dz } = latLonDeltaToMeters(r.lat, r.lon, ship.state.lat, ship.state.lon);
    if (Math.hypot(dx, dz) < 0.6 * METERS_PER_DEG) markRumorFound(r);
  }
  if (!force && now - voyage.lastRegionCheck < 1500) return;
  voyage.lastRegionCheck = now;
  for (const r of REGIONS()) {
    if (voyage.charted.has(r.id)) continue;
    if (regionPercent(r) >= r.need) {
      voyage.charted.add(r.id);
      syncProgressContext();
      sfx.playShipBell(true);
      logbook.unlockPrinciple('triangulation');
      showToast(`Coastline charted: ${r.name}! Inked onto your chart.`);
      logbook.refreshCounts();
      updateProgressionUI();
      if (autoTask && autoTask.coast) stopAutoTask(`Running survey complete: ${r.name} charted.`);
      saveProgress();
    }
  }
}

function surveyAt(lat, lon, radiusDeg) {
  if (isPacific() && voyage.surveyGrid) revealFog(voyage.surveyGrid, lat, lon, radiusDeg);
}

function markRumorFound(r) {
  if (voyage.rumorsFound.has(r.id)) return;
  voyage.rumorsFound.add(r.id);
  survey.addPoint(`rumor:${r.id}`, r.lat, r.lon, ship.state);
  revealFog(fogGrid, r.lat, r.lon, 0.5);
  sfx.playShipBell(false);
  showToast(`Rumour confirmed: ${r.name} at ${formatLatLon(r.lat, r.lon)}! Logged in your Captain's Log.`);
  logbook.refreshCounts();
  updateTutorial();
  saveProgress();
}

// A good fix from bearings on a known coast: dead reckoning snaps back to the ship's true position.
// Without this, hidden currents drag the DR estimate far from where the ship really is during long
// autopilot surveys, and the survey gets drawn in the wrong place on the chart.
function applyCoastalFix() {
  const st = ship.state;
  const before = { lat: st.drLat, lon: st.drLon };
  st.drLat = st.lat;
  st.drLon = st.lon;
  st.drUncertaintyDeg = 0.04;
  st.drTrack.push({ lat: st.lat, lon: st.lon, fix: true });
  if (st.drTrack.length > 260) st.drTrack.shift();
  noteFix(before, true);
}

// A fix just moved where you think you are. On the real maps, the coast you charted since your
// last fix (and the dashed track, bearings and soundings with it) is pulled into place: none of it
// at the last fix, all of the correction at this one, as a running survey was corrected.
function noteFix(before, full) {
  const st = ship.state;
  const dLat = st.drLat - before.lat, dLon = st.drLon - before.lon;
  const shift = survey.fix(dLat, dLon, st.drUncertaintyDeg, full);
  if (!survey.isActive()) return;
  chart.applyLegShift(shift);
  // The dashed track: from the previous fix up to the point before this one
  const tr = st.drTrack;
  const end = tr.length - 1; // this fix
  let start = end - 1;
  while (start > 0 && !tr[start].fix) start--;
  const seg = [0];
  for (let i = start + 1; i < end; i++) seg.push(seg[seg.length - 1] + Math.hypot(tr[i].lat - tr[i - 1].lat, (tr[i].lon - tr[i - 1].lon) * Math.cos(tr[i].lat * DEG2RAD)));
  const last = tr[end - 1];
  const total = end - 1 > start ? seg[seg.length - 1] + Math.hypot(before.lat - last.lat, (before.lon - last.lon) * Math.cos(before.lat * DEG2RAD)) : 0;
  if (total <= 1e-6) return;
  for (let i = start + 1; i < end; i++) {
    const f = seg[i - start] / total;
    tr[i] = { ...tr[i], lat: tr[i].lat + dLat * f, lon: tr[i].lon + dLon * f };
  }
}

// "Compare to Modern Map" opens up once a voyage (or the whole mission) is done
function compareAllowed() {
  if (!isPacific()) return false;
  if (forceCompare || voyage.mission.free) return true; // Free Sail: the modern map any time
  const lfs = LF();
  if (!lfs.length || !nextLandfall()) return lfs.length > 0;
  const byVoyage = new Map();
  for (const l of lfs) { const v = l.voyage || 1; if (!byVoyage.has(v)) byVoyage.set(v, []); byVoyage.get(v).push(l); }
  for (const list of byVoyage.values()) if (byVoyage.size > 1 && list.every((l) => voyage.found.has(l.id))) return true;
  return false;
}
let forceCompare = false;

function markLandfallFound(lf, how) {
  if (voyage.found.has(lf.id)) return;
  const hadChrono = isChronometerUnlocked();
  const hadTier2 = SHIP_TIERS[1].isUnlocked(ISLANDS);
  const hadTier3 = SHIP_TIERS[2].isUnlocked(ISLANDS);
  const couldCompare = compareAllowed();
  voyage.found.add(lf.id);
  survey.addPoint(`lf:${lf.id}`, lf.lat, lf.lon, ship.state);
  syncProgressContext();
  revealFog(fogGrid, lf.lat, lf.lon, 0.5);
  if (!couldCompare && compareAllowed()) {
    setTimeout(() => showToast('Voyage complete! Open the Chart and press "Compare to Modern Map" to see how close your survey came.'), 2600);
  }
  sfx.playShipBell(true);
  let extra = '';
  if (!hadChrono && isChronometerUnlocked()) {
    sandglassDriftHours = 0;
    logbook.unlockPrinciple('chronometer');
    logbook.unlockPrinciple('longitude-problem');
    // Kendall's K1 sailed with Cook; for the other voyages (most before chronometers existed) say it plainly
    extra = voyage.mission?.id === 'cook'
      ? ' The Board of Longitude sends Kendall\'s K1 chronometer: longitude unlocked!'
      : ' Longitude unlocked: your Greenwich clock now keeps true time, so a noon sight gives your longitude too.';
  } else if (voyage.mission?.fleet) {
    // Historical fleets: say when another of the voyage's ships can take your flag
    const nowOpen = [1, 2].find((i) => (i === 1 ? !hadTier2 : !hadTier3) && SHIP_TIERS[i].isUnlocked(ISLANDS) && canBoardStoryShip(i) && i > ship.getTierIndex());
    if (nowOpen !== undefined) extra = ` The ${shipNameFor(nowOpen)} is ready for you: move your flag from the Fleet tab of the Logbook.`;
  } else if (!hadTier2 && SHIP_TIERS[1].isUnlocked(ISLANDS)) {
    extra = ' The Endeavour bark is ready: board her from the Fleet tab.';
  } else if (!hadTier3 && SHIP_TIERS[2].isUnlocked(ISLANDS)) {
    extra = ' HMS Resolution is ready: board her from the Fleet tab.';
  }
  showToast(lf.toast ? `${lf.toast}${extra}` : `Landfall${how === 'spyglass' ? ' sighted' : ''}: ${lf.name} (${lf.year})!${extra}`);
  // A new voyage that historically began elsewhere: move the ship to its starting port
  const nextLf = nextLandfall();
  const newVoyage = nextLf && nextLf.startFrom && nextLf.voyage !== lf.voyage;
  // A change of ship (a wreck, a rescue) gets its own card that says why, so it is never missed
  // in a passing toast (Nathan, Dec 2026). A new voyage's card below says it instead.
  if (lf.shipToast && !newVoyage) {
    setTimeout(() => {
      const s = storyShip();
      openStoryCard({ tag: 'A CHANGE OF SHIP', title: lf.name, body: lf.shipToast,
        goal: `${s ? `Your ship now: ${s.name}. ` : ''}${nextLf ? `Next: ${nextLf.name}. ${nextLf.clue}` : ''}` });
    }, 2500);
  }
  if (newVoyage) {
    const sf = nextLf.startFrom;
    if (!sf.here) earthTheater.ensureTilesAround(sf.lat, sf.lon);
    if (autoTask) stopAutoTask();
    setWarp(1);
    voyage.pendingStart = true;
    const forMission = voyage.mission;
    setTimeout(() => {
      voyage.pendingStart = false;
      if (voyage.mission !== forMission || !isPacific()) return;
      const st = ship.state;
      // `here`: the next voyage carries straight on from where this one ended (Elcano from Timor)
      if (!sf.here) {
        ship.resetPosition(sf.lat, sf.lon, sf.heading);
        st.drLat = st.lat; st.drLon = st.lon; st.drUncertaintyDeg = 0.04;
        st.drTrack = [{ lat: st.lat, lon: st.lon, fix: true }];
        survey.newLeg();
      }
      if (sf.dayOfYear) dayOfYear = sf.dayOfYear;
      applyStoryShip();
      revealFog(fogGrid, st.lat, st.lon, 0.6);
      const s = storyShip();
      openStoryCard({ tag: `VOYAGE ${nextLf.voyage} · ${nextLf.year}`, title: 'A new voyage', body: [lf.shipToast, sf.toast].filter(Boolean).join(' '),
        goal: `${s ? `Your ship: ${s.name}. ` : ''}Your first goal: ${nextLf.name}. ${nextLf.clue}` });
      updateProgressionUI();
      saveProgress();
    }, 6000);
  }
  // A wreck or a change of ship within the voyage (a new voyage's flagship waits for the move above)
  if (lf.shipAfter !== undefined) applyStoryShip();
  logbook.refreshCounts();
  updateProgressionUI();
  updateTutorial();
  saveProgress();
}
function isChronometerUnlocked() {
  // Pacific voyage: after the first two landfalls. Other real maps: always. Fictional: chart 1 new island.
  if (isPacific()) return voyage.found.size >= 2;
  return earthTheater.isActive() || ISLANDS.filter((i) => i.charted).length >= 2;
}

// ---- Signal guns and threats at sea ----
let simClock = 0;           // simulated seconds since load (for timed effects)
let tradeBanUntil = -1;     // a gun fired near a village: no trade ashore until then
let combatWarned = false;
const guns = createGunnery({
  scene, sfx, ship, earthTheater, getWind: getWindAt, toast: (m) => showToast(m),
  onHullChanged: () => updateHullUI(),
  onCaptured() {
    // Put ashore at the last landfall you made (or the voyage's start) with a patched-up ship
    const lastId = [...voyage.found].pop();
    const lf = lastId && LF().find((l) => l.id === lastId);
    const T = voyage.mission?.theater;
    if (lf) ship.resetPosition(lf.lat, lf.lon, ship.state.heading);
    else if (T) ship.resetPosition(T.startLat, T.startLon, T.startHeading);
    ship.state.hull = 60;
    survey.newLeg();
    if (advancedMode) { expedition.state.food *= 0.5; expedition.state.water *= 0.5; }
    setWarp(1);
    updateHullUI();
    saveProgress();
  },
  onEnemyStruck() {
    if (advancedMode) {
      expedition.state.water = Math.min(60, expedition.state.water + 12);
      expedition.state.food = Math.min(90, expedition.state.food + 15);
      showToast('Your boarding party takes water and biscuit from her hold.');
    }
    saveProgress();
  },
});
function updateHullUI() {
  const h = Math.round(ship.state.hull ?? 100);
  const show = h < 100 || !!guns.getEnemy();
  document.getElementById('ro-hull-wrap').classList.toggle('hidden', !show);
  const el = document.getElementById('ro-hull');
  el.textContent = `${h}%`;
  el.className = `ro-v ${h < 40 ? 'text-coral' : h < 75 ? 'text-gold' : 'text-sage'}`;
}
// Who is ashore near you: a European port salutes back, a village is frightened by the gun
function nearbySettlementForGun() {
  const s = ship.state;
  if (earthTheater.isActive()) {
    const n = realSettlements.nearest(s.lat, s.lon);
    if (!n || n.dist > 4500) return null;
    const european = n.culture === 'spanish';
    return { name: n.name, european, spanishEnemy: european && voyage.mission?.id === 'drake' };
  }
  for (const isl of ISLANDS) {
    const { dx, dz } = latLonDeltaToMeters(isl.lat, isl.lon, s.lat, s.lon);
    const d = Math.hypot(dx, dz);
    if (isl.type === 'harbor' && d < 3000) return { name: isl.name, european: true };
    if (ISLAND_CULTURE[isl.id] && d < isl.radius * 4 + 1500) return { name: isl.charted ? isl.name : 'the island', european: false };
  }
  return null;
}
function fireGun() {
  if (!started) return;
  const result = guns.fire({ nearVillage: nearbySettlementForGun() });
  // Swing the view round so the shot can be seen flying out over the side
  if (result && !dragCam) {
    if (!gunCam) gunCam = { back: camYaw };
    gunCam.target = -guns.getLastFireSide() * 1.4;
    gunCam.until = performance.now() + 4200;
  }
  if (result) { logbook.unlockPrinciple('signal-guns'); logbook.refreshCounts(); }
  updateHullUI();
}

function isNearPortEndeavour() {
  if (earthTheater.isActive()) return true; // Can switch fleet anytime in real-world theaters
  if (isTutorialActive()) return true;      // The tutorial hands you new ships wherever you are
  const { dx, dz } = latLonDeltaToMeters(ship.state.lat, ship.state.lon, ISLANDS[0].lat, ISLANDS[0].lon);
  return Math.hypot(dx, dz) < 1650;
}

// Theater Selector & Folder Loader
const theaterSelect = document.getElementById('theater-select');
const theaterFolderInput = document.getElementById('theater-folder-input');

async function populateTheaterList() {
  try {
    const res = await fetch('./assets/theaters/index.json');
    if (!res.ok) return;
    availableTheaters = await res.json();
    for (const t of availableTheaters) {
      const opt = document.createElement('option');
      opt.value = t.id;
      opt.textContent = t.title;
      theaterSelect.appendChild(opt);
    }
  } catch { /* ignore if index.json not generated yet */ }
}
populateTheaterList();

const GEBCO_PNG_URL = './assets/theaters/gebco_08_rev_elev_5400x2700.jpg';

function setTheaterLabels(title) {
  document.getElementById('chart-theater-tag').textContent = `NAUTICAL CHART · ${title.toUpperCase()}`;
  document.getElementById('menu-theater-state').textContent = title.length > 20 ? `${title.slice(0, 19)}…` : title;
}

// Ships are earned separately in each voyage: never sail a ship this theater hasn't unlocked yet
function clampTierToUnlocked() {
  let idx = ship.getTierIndex();
  while (idx > 0 && !SHIP_TIERS[idx].isUnlocked(ISLANDS)) idx--;
  if (idx !== ship.getTierIndex()) ship.setTier(idx);
}

// Opening card for a voyage: who you are, and one clear first goal
const missionIntroEl = document.getElementById('mission-intro');
function openMissionIntro(mission) {
  const first = mission.landfalls?.[0];
  const card = mission.introCard || {
    tag: mission.label,
    title: mission.theater.title,
    body: (mission.intro || '').replace(/\s*Open the Chart for your orders\.?/, ''),
    goal: first ? `Your first goal: ${first.name}. ${first.clue} Set sail and steer for it; your orders stay in the card at the top right.` : '',
  };
  document.getElementById('mi-tag').innerHTML = `<span class="dot-sage"></span>${card.tag}`;
  document.getElementById('mi-title').textContent = card.title;
  document.getElementById('mi-body').textContent = mission.free ? card.body
    : `${card.body} Your chart starts with what was known then: brown coasts from earlier voyages (not always in the right place) and dotted rumours.`;
  const keys = isTouchUI() ? ' (Sail + sets sail; drag in the bottom-left corner to steer)' : ' (W sets sail; A and D steer)';
  document.getElementById('mi-goal').textContent = card.goal + keys;
  document.getElementById('mi-go').textContent = 'Make Sail';
  setWarp(1);
  // Picked on the start screen: show it once the player presses Set Sail
  if (started) missionIntroEl.classList.remove('hidden'); else missionIntroPending = true;
}
// The same card for story moments mid-voyage: a wreck, a rescue, a new voyage starting elsewhere
function openStoryCard({ tag, title, body, goal }) {
  document.getElementById('mi-tag').innerHTML = `<span class="dot-sage"></span>${tag}`;
  document.getElementById('mi-title').textContent = title;
  document.getElementById('mi-body').textContent = body;
  document.getElementById('mi-goal').textContent = goal || '';
  document.getElementById('mi-go').textContent = 'Carry On';
  setWarp(1);
  missionIntroEl.classList.remove('hidden');
}
const isMissionIntroOpen = () => !missionIntroEl.classList.contains('hidden');
document.getElementById('mi-go').addEventListener('click', () => missionIntroEl.classList.add('hidden'));
document.getElementById('mi-chart').addEventListener('click', () => { missionIntroEl.classList.add('hidden'); chart.open(ship.state); });

let currentTheaterId = 'fictional';
async function activateTheaterById(id, { restore = true, skipSave = false } = {}) {
  // Each voyage keeps its own save: leaving one never loses it
  if (started && !skipSave) saveProgress();
  stopAutoTask();
  chart.clearAll();
  chart.setPeriodChart([]);
  voyage.active = false;
  missionIntroPending = false;
  // The real-world voyages use the big, true-to-the-calendar scale; the tutorial stays compact
  setRealWorldScale(!!missionForTheater(id));
  setWarpSteps(!!missionForTheater(id));
  if (id === 'fictional') {
    ship.setBoat(false);
    guns.setThreat(null);
    earthTheater.clear();
    setTheaterBounds(null);
    syncProgressContext();
    fogGrid = createFogGrid(ISLANDS[0].lat, ISLANDS[0].lon);
    ship.resetPosition(-34.28, 170.05, 0.65);
    setTheaterLabels('Tutorial · South Pacific');
    document.getElementById('menu-theater-state').textContent = 'Tutorial';
    if (restore) loadSave();
    syncProgressContext();
    if (tutStep >= TUT_STEPS.length - 1) progressContext.tutorialTier = 2;
    clampTierToUnlocked();
  } else if (missionForTheater(id)) {
    const mission = missionForTheater(id);
    const T = mission.theater;
    showToast('Loading the ocean…');
    const ok = await earthTheater.loadGlobalPng(GEBCO_PNG_URL, T);
    if (!ok) {
      showToast(`Could not load ${GEBCO_PNG_URL}`);
      return false;
    }
    voyage.active = true;
    voyage.mission = mission;
    // The charts these navigators carried: earlier coasts (with their errors) and rumours
    fetch(`./assets/period_charts/${mission.id}.json?v=20261216f`).then((r) => (r.ok ? r.json() : [])).then((f) => {
      if (voyage.mission === mission) chart.setPeriodChart(f);
    }).catch(() => {});
    guns.setThreat(enemiesOn ? mission.threats : null);
    realSettlements.setLandfalls(mission.landfalls);
    voyage.found.clear();
    voyage.pendingStart = false;
    voyage.charted.clear();
    voyage.rumorsFound.clear();
    setTheaterBounds(PACIFIC_MAP);
    syncProgressContext();
    computeRegionCoastCells();
    fogGrid = createFogGrid(T.startLat, T.startLon);
    voyage.surveyGrid = new Uint8Array(fogGrid.length);
    survey.reset();
    storms.reset();
    ship.resetPosition(T.startLat, T.startLon, T.startHeading);
    dayOfYear = T.startDayOfYear;
    gmtHours = (((9.0 - T.startLon / 15) % 24) + 24) % 24;
    setTheaterLabels(T.title);
    ship.setTier(0);
    const resumed = restore && loadPacificSave();
    // Detailed heights around the ship before she sails, so the coast doesn't shift under her
    await Promise.race([earthTheater.ensureTilesAround(ship.state.lat, ship.state.lon), new Promise((res) => setTimeout(res, 8000))]);
    syncProgressContext();
    clampTierToUnlocked();
    // Cook sailed the Endeavour from the start
    if (mission.startTier && ship.getTierIndex() < mission.startTier) ship.setTier(mission.startTier);
    applyStoryShip({ keepChoice: voyage.found.size > 0 });
    if (mission.free && resumed) showToast('Resuming Free Sail.');
    else if (voyage.found.size) showToast(`Resuming ${T.title}: ${voyage.found.size}/${LF().length} landfalls.`);
    else openMissionIntro(mission);
  } else {
    const ok = await earthTheater.loadFromUrl(`./assets/theaters/${id}`);
    if (!ok) {
      showToast(`Could not load ./assets/theaters/${id}/`);
      return false;
    }
    const m = earthTheater.getManifest();
    setTheaterBounds(m);
    syncProgressContext();
    fogGrid = createFogGrid(m.startLat, m.startLon);
    ship.resetPosition(m.startLat, m.startLon, 0.0);
    gmtHours = (((11.7 - m.startLon / 15) % 24) + 24) % 24;
    setTheaterLabels(m.title);
    showToast(`Loaded ${m.title}!`);
  }
  try { localStorage.setItem(LAST_THEATER_KEY, id); } catch { /* ignore */ }
  currentTheaterId = id;
  bumpFogVersion();
  updateTutorial();
  updateProgressionUI();
  logbook.refreshCounts();
  return true;
}

theaterSelect.addEventListener('change', () => activateTheaterById(theaterSelect.value));
theaterFolderInput.addEventListener('change', async () => {
  const ok = await earthTheater.loadFromFiles(theaterFolderInput.files);
  if (!ok) {
    showToast('Select a theater folder containing theater.json and heightmap_16bit.png');
    return;
  }
  const m = earthTheater.getManifest();
  voyage.active = false;
  setTheaterBounds(m);
  syncProgressContext();
  chart.clearAll();
  fogGrid = createFogGrid(m.startLat, m.startLon);
  ship.resetPosition(m.startLat, m.startLon, 0.0);
  gmtHours = (((11.7 - m.startLon / 15) % 24) + 24) % 24;
  const opt = document.createElement('option');
  opt.value = m.id;
  opt.textContent = m.title;
  theaterSelect.appendChild(opt);
  theaterSelect.value = m.id;
  setTheaterLabels(m.title);
  updateTutorial();
  updateProgressionUI();
  logbook.refreshCounts();
  showToast(`Loaded real-world theater: ${m.title}!`);
});

// Menu → Change Voyage: a list of every voyage with its progress. Switching asks first, and says
// plainly that the voyage you leave is kept (Nate, Dec 2026: it used to jump to the next mission).
const voyagePickerEl = document.getElementById('voyage-picker');
const vpPick = document.getElementById('vp-pick');
const vpConfirm = document.getElementById('vp-confirm');
const isVoyagePickerOpen = () => !voyagePickerEl.classList.contains('hidden');
const voyageTitle = (id) => {
  if (id === 'fictional') return 'Learn to navigate (the tutorial)';
  const opt = [...theaterSelect.options].find((o) => o.value === id);
  return opt ? opt.textContent : id;
};
function readVoyageSave(id) {
  try {
    const m = missionForTheater(id);
    const raw = localStorage.getItem(m ? m.saveKey : SAVE_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch { return null; }
}
// A short progress note for the list and the confirm card
function voyageProgress(id) {
  const d = readVoyageSave(id);
  const m = missionForTheater(id);
  if (!m && id !== 'fictional') return { started: false, text: '' };
  if (!d) return { started: false, text: 'Not started' };
  if (!m) {
    const done = (d.tutStep ?? 0) >= TUT_STEPS.length;
    return { started: true, text: done ? 'Finished' : `Lesson ${Math.min(TUT_STEPS.length, (d.tutStep ?? 0) + 1)} of ${TUT_STEPS.length}` };
  }
  if (m.free) { const n = (d.rumors || []).length; return { started: true, text: n ? `${n} rumour${n === 1 ? '' : 's'} found` : 'Under way' }; }
  const n = (d.found || []).length, total = m.landfalls.length;
  return { started: true, text: n >= total ? 'Complete' : n ? `Landfall ${n} of ${total}` : 'Under way' };
}
function openVoyagePicker() {
  closeMenu();
  setWarp(1);
  if (isPacific() || !earthTheater.isActive()) saveProgress(); // so the list shows where you are now
  const list = document.getElementById('vp-list');
  list.innerHTML = '';
  const ids = [...theaterSelect.options].map((o) => o.value);
  for (const id of ids) {
    const b = document.createElement('button');
    const cur = id === currentTheaterId;
    const pr = voyageProgress(id);
    b.className = `vp-item${cur ? ' current' : ''}`;
    b.innerHTML = '<span class="vp-name"></span><span class="vp-state"></span>';
    b.querySelector('.vp-name').textContent = voyageTitle(id);
    const st = b.querySelector('.vp-state');
    st.textContent = cur ? 'Sailing now' : pr.text;
    if (!cur && pr.started) st.classList.add('started');
    b.addEventListener('click', () => (cur ? closeVoyagePicker() : confirmVoyage(id)));
    list.appendChild(b);
  }
  vpPick.classList.remove('hidden');
  vpConfirm.classList.add('hidden');
  voyagePickerEl.classList.remove('hidden');
}
function closeVoyagePicker() { voyagePickerEl.classList.add('hidden'); }
let vpTarget = null;
function confirmVoyage(id) {
  vpTarget = id;
  const pr = voyageProgress(id);
  document.getElementById('vp-c-title').textContent = voyageTitle(id);
  const leaving = currentTheaterId === 'fictional' ? 'the tutorial' : voyageTitle(currentTheaterId).replace(/:.*$/, '').replace(/,\s*\d{4}.*$/, '');
  document.getElementById('vp-c-body').textContent = `You will leave ${leaving}. Nothing is lost: it is saved just as it is, and you can carry on with it from this list any time.`
    + (pr.started ? ` You have been on this voyage before (${pr.text.toLowerCase()}).` : '');
  document.getElementById('vp-c-go').textContent = pr.started ? 'Carry on where I left off' : 'Set off on this voyage';
  document.getElementById('vp-c-fresh').classList.toggle('hidden', !pr.started);
  vpPick.classList.add('hidden');
  vpConfirm.classList.remove('hidden');
}
async function switchVoyage(id, fresh) {
  closeVoyagePicker();
  // Starting over clears only that voyage's save, and only after the voyage you leave is saved
  if (started) saveProgress();
  if (fresh) {
    const m = missionForTheater(id);
    try { localStorage.removeItem(m ? m.saveKey : SAVE_KEY); } catch { /* ignore */ }
    if (!m) { tutStep = 0; tutEnteredStep = -1; tutFlags.clear(); ISLANDS.forEach((i) => { i.charted = false; i.reefsMapped = false; }); }
  }
  theaterSelect.value = id;
  await activateTheaterById(id, { restore: true, skipSave: true });
}
document.getElementById('menu-theater-btn').addEventListener('click', openVoyagePicker);
document.getElementById('vp-close').addEventListener('click', closeVoyagePicker);
document.getElementById('vp-c-back').addEventListener('click', () => { vpConfirm.classList.add('hidden'); vpPick.classList.remove('hidden'); });
document.getElementById('vp-c-go').addEventListener('click', () => switchVoyage(vpTarget, false));
document.getElementById('vp-c-fresh').addEventListener('click', () => switchVoyage(vpTarget, true));
voyagePickerEl.addEventListener('click', (e) => { if (e.target === voyagePickerEl) closeVoyagePicker(); });

document.getElementById('menu-season-btn').addEventListener('click', () => {
  dayOfYear = ((dayOfYear + 30 - 1) % 365) + 1;
  const alm = formatAlmanacDate(dayOfYear);
  updateProgressionUI();
  showToast(`Almanac advanced to ${alm.dateStr} — Sun overhead at ${alm.decStr}.`);
});

const logbook = createLogbook({
  getVoyage: () => getVoyageView(),
  getActiveTierIndex: () => ship.getTierIndex(),
  getShipName: shipNameFor,
  isStoryFleet: () => !!storyShip(),
  canBoardStoryShip,
  isStoryShipLost: (idx) => !!storyShip()?.lost.has(idx),
  isNearHarbor: isNearPortEndeavour,
  earthTheater,
  getFogGrid: () => fogGrid,
  onSelectShipTier(idx) {
    ship.setTier(idx);
    const st = storyShip();
    ship.setBoat(!!st?.boat && idx === st.tier);
    sfx.playShipBell(false);
    updateProgressionUI();
    saveProgress();
    showToast(`Assumed command of the ${shipNameFor(idx)}!`);
  },
});

const chart = createChart({
  sfx,
  earthTheater,
  survey,
  getCompareAllowed: compareAllowed,
  getVoyage: getVoyageView,
  onChartEdited: () => saveProgress(),
  onManualPlotComplete(sight) {
    manualPlotsDone++;
    applySightFix(sight, true);
  },
});
chart.setCenterHandler(() => ship.state);

// Always-open minimap (bottom-left). Zoom levels in pixels per degree; the choice is remembered.
const minimapEl = document.getElementById('minimap');
const minimapCanvas = document.getElementById('minimap-canvas');
const MINIMAP_ZOOMS = [2.5, 5, 9, 18, 36];
let minimapZoomIdx = Math.min(MINIMAP_ZOOMS.length - 1, Math.max(0, Number(localStorage.getItem('meridian_minimap_zoom') ?? 2)));
let minimapAccum = 1;
function setMinimapZoom(d) {
  minimapZoomIdx = Math.min(MINIMAP_ZOOMS.length - 1, Math.max(0, minimapZoomIdx + d));
  localStorage.setItem('meridian_minimap_zoom', String(minimapZoomIdx));
  minimapAccum = 1;
}
document.getElementById('minimap-in').addEventListener('click', (e) => { e.stopPropagation(); setMinimapZoom(1); });
document.getElementById('minimap-out').addEventListener('click', (e) => { e.stopPropagation(); setMinimapZoom(-1); });
minimapEl.addEventListener('click', () => { if (!chart.isOpen()) { setWarp(1); chart.open(ship.state); if (tutFlags.has('sight')) tutFlag('chart'); } });

function handleMarkBearing({ island, landHit = null, bearingRad, bearingDeg, automated = false }) {
  const brgStr = String(bearingDeg).padStart(3, '0');
  if (!island) {
    // Real-world coast: the ray is drawn from where you THINK you are (DR), but the coastline
    // you sighted is real, so it is inked at the true hit point.
    if (!landHit) return;
    // Follow Coast's bearings are inked from where you think you are, like any other: the
    // autopilot no longer fixes your position, so your survey drifts until YOU take a fix (Nathan, Dec 2026)
    const ray = {
      islandId: 'real-coast',
      leg: survey.legInfo().g,
      legD: survey.legInfo().d,
      originLat: ship.state.drLat,
      originLon: ship.state.drLon,
      trueOriginLat: ship.state.lat,
      trueOriginLon: ship.state.lon,
      hitLat: landHit.lat,
      hitLon: landHit.lon,
      bearingRad,
      bearingDeg,
    };
    if (!automated) sfx.playChartInk();
    revealFog(fogGrid, landHit.lat, landHit.lon, 0.3);
    surveyAt(landHit.lat, landHit.lon, 0.3);
    survey.sight(landHit.lat, landHit.lon, 0.3, ship.state);

    // Two cross-bearings on the same stretch of coast from well-separated positions fix it firmly
    const prior = chart.getState().bearingRays.filter((r) => r.islandId === 'real-coast' && typeof r.hitLat === 'number');
    const cross = prior.find((r) => {
      const d = latLonDeltaToMeters(r.hitLat, r.hitLon, landHit.lat, landHit.lon);
      const angle = Math.abs(Math.atan2(Math.sin(r.bearingRad - bearingRad), Math.cos(r.bearingRad - bearingRad)));
      return Math.hypot(d.dx, d.dz) < 0.3 * METERS_PER_DEG && angle > 12 * DEG2RAD;
    });
    chart.addBearingRay(ray);
    if (cross && !automated) applyCoastalFix();
    if (cross) {
      revealFog(fogGrid, landHit.lat, landHit.lon, 0.6);
      surveyAt(landHit.lat, landHit.lon, 0.6);
      survey.sight(landHit.lat, landHit.lon, 0.6, ship.state);
      logbook.unlockPrinciple('triangulation');
    }
    if (!automated) {
      manualBearingsDone++;
      updateProgressionUI();
    }

    // Sighting a Cook landfall through the spyglass counts as finding it
    if (isPacific()) {
      const rumor = RUMORS.find((r) => {
        if (voyage.rumorsFound.has(r.id)) return false;
        const d = latLonDeltaToMeters(r.lat, r.lon, landHit.lat, landHit.lon);
        return Math.hypot(d.dx, d.dz) < 0.45 * METERS_PER_DEG;
      });
      if (rumor) markRumorFound(rumor);
      const lf = LF().find((l) => {
        if (voyage.found.has(l.id) || !landfallOpen(l)) return false;
        const d = latLonDeltaToMeters(l.lat, l.lon, landHit.lat, landHit.lon);
        return Math.hypot(d.dx, d.dz) < 0.45 * METERS_PER_DEG;
      });
      if (lf) { markLandfallFound(lf, 'spyglass'); return; }
      checkVoyageProgress(true);
    }
    if (!automated) {
      const nm = (landHit.distMeters / 1852).toFixed(1);
      showToast(cross
        ? `Cross-bearing ${brgStr}° fixes the coast at ${formatLatLon(landHit.lat, landHit.lon)}!`
        : `Bearing ${brgStr}° inked: coastline at ${nm} nm. Take a cross-bearing from another spot to fix it.`);
    }
    saveProgress();
    return;
  }
  const ray = {
    islandId: island.id,
    originLat: ship.state.drLat,
    originLon: ship.state.drLon,
    trueOriginLat: ship.state.lat,
    trueOriginLon: ship.state.lon,
    bearingRad,
    bearingDeg,
  };
  chart.addBearingRay(ray);
  sfx.playChartInk();
  if (!automated) { manualBearingsDone++; updateProgressionUI(); }

  if (island.charted) {
    applyCoastalFix();
    showToast(`Bearing ${String(bearingDeg).padStart(3, '0')}° to ${island.name} inked on chart.`);
    saveProgress();
    return;
  }

  const priorRays = chart.getState().bearingRays.filter((r) => r.islandId === island.id && r !== ray);
  let triangulated = false;
  // Test the geometry with the true positions the bearings were taken from: dead-reckoning
  // drift shifts the drawn rays but must not make a good pair of cross-bearings fail.
  const truePos = (r) => ({ ...r, originLat: r.trueOriginLat ?? r.originLat, originLon: r.trueOriginLon ?? r.originLon });
  for (const prev of priorRays) {
    if (intersectBearingRays(truePos(prev), truePos(ray))) {
      triangulated = true;
      break;
    }
  }

  if (triangulated) {
    applyCoastalFix();
    const hadChrono = isChronometerUnlocked();
    const hadTier2 = SHIP_TIERS[1].isUnlocked(ISLANDS);
    island.charted = true;
    sfx.playShipBell(true);
    logbook.unlockPrinciple('triangulation');

    if (!hadChrono && isChronometerUnlocked()) {
      sandglassDriftHours = 0;
      logbook.unlockPrinciple('chronometer');
      logbook.unlockPrinciple('longitude-problem');
      showToast(`Triangulated ${island.name}! Royal Society awarded the Marine Chronometer (Longitude unlocked)!`);
    } else if (!hadTier2 && SHIP_TIERS[1].isUnlocked(ISLANDS)) {
      showToast(`Charted ${island.name}! Ocean Bark (Endeavour) unlocked at Port Endeavour!`);
    } else {
      showToast(`Triangulated! ${island.name} coastline inked onto your chart!`);
    }

    logbook.refreshCounts();
    updateProgressionUI();
  } else {
    const tooClose = priorRays.some((r) => Math.abs(Math.atan2(Math.sin(r.bearingRad - bearingRad), Math.cos(r.bearingRad - bearingRad))) < 11 * DEG2RAD);
    showToast(tooClose
      ? `Bearing ${String(bearingDeg).padStart(3, '0')}° logged, but it's almost parallel to your last one. Sail further along the coast until the bearing has changed by at least 15°, then mark again.`
      : `Bearing ${String(bearingDeg).padStart(3, '0')}° logged — sail along the coast and take a second cross-bearing!`);
  }
  saveProgress();
}

const spyglass = createSpyglass({ sfx, earthTheater, onMarkBearing: handleMarkBearing });


function lunarContext() {
  return {
    lat: ship.state.lat, lon: ship.state.lon, trueLon: ship.state.lon,
    gmt: gmtHours, doy: dayOfYear,
    localHours: getLocalSolarHours(gmtHours, ship.state.lon),
    drLon: ship.state.drLon,
  };
}

const lunar = createLunarInstrument({
  sfx,
  onPlotLongitude(w) {
    const drBefore = { lat: ship.state.drLat, lon: ship.state.drLon };
    ship.applyLongitudeFix(w.lonDeg);
    noteFix(drBefore, false);
    chart.addPlottedFix(ship.state.drLat, w.lonDeg, `Lunar ${formatClock(getLocalSolarHours(gmtHours, ship.state.lon))}`);
    // The lunar also tells you how wrong the deck watch is: reset its Greenwich time
    if (!isChronometerUnlocked()) sandglassDriftHours = ((w.gmt - w.gmtTrue) % 24 + 24) % 24;
    lunarsDone++;
    tutFlag('lunar');
    logbook.unlockPrinciple('lunar-distance');
    logbook.unlockPrinciple('longitude-problem');
    logbook.refreshCounts();
    showToast(`Lunar longitude plotted: ${formatLon(w.lonDeg)}. Your deck watch now reads Greenwich time.`);
    saveProgress();
  },
  onWarp(next) {
    gmtHours = next.gmtHours;
    if (next.dayOfYear !== dayOfYear) { dayOfYear = next.dayOfYear; updateProgressionUI(); }
    lunar.close();
    lunar.open(lunarContext(), ship.getTier().swayMult);
  },
});

function openLunar() {
  if (chart.isOpen()) chart.close();
  if (spyglass.isActive()) spyglass.close();
  if (sextant.isActive()) sextant.close();
  if (logbook.isOpen()) logbook.close();
  if (lunar.isActive()) { lunar.close(); return; }
  if (blockedBySky()) return;
  setWarp(1);
  stopAutoTask();
  lunar.open(lunarContext(), ship.getTier().swayMult);
}


function setAdvancedMode(on) {
  advancedMode = !!on;
  ship.setAdvanced(advancedMode);
  try { localStorage.setItem(ADVANCED_KEY, advancedMode ? '1' : '0'); } catch { /* ignore */ }
  document.getElementById('advanced-toggle').checked = advancedMode;
  if (advancedMode) document.querySelector('.advanced-details')?.setAttribute('open', '');
  document.getElementById('stores-bar').classList.toggle('hidden', !advancedMode);
  document.getElementById('ro-trim-wrap').classList.toggle('hidden', !advancedMode);
  document.getElementById('menu-autotrim-btn').classList.toggle('hidden', !advancedMode);
  document.getElementById('act-lunar-btn').classList.toggle('hidden', !advancedMode);
  document.querySelectorAll('.trim-touch').forEach((b) => b.classList.toggle('hidden', !advancedMode));
  if (!advancedMode && lunar.isActive()) lunar.close();
  const st = document.getElementById('menu-advanced-state');
  st.textContent = advancedMode ? 'ON' : 'OFF';
  st.className = `mono ${advancedMode ? 'text-sage' : 'muted'}`;
  if (started) { checkTutorial(); updateTutorial(); }
  if (advancedMode) { logbook.unlockPrinciple('leeway'); logbook.unlockPrinciple('scurvy'); logbook.refreshCounts(); }
}

// Anchored close to land with sails furled: send the boats ashore for water, food and fruit.
function isAtAnchorNearLand() {
  if (ship.state.sailIdx !== 0 || ship.state.speedKnots > 1.2) return false;
  if (earthTheater.isActive()) return nearCoast;
  return ISLANDS.some((isl) => {
    const { dx, dz } = latLonDeltaToMeters(ship.state.lat, ship.state.lon, isl.lat, isl.lon);
    return Math.hypot(dx, dz) < isl.radius * 4 + 600;
  });
}

const sextant = createSextant({
  sfx,
  onSightPlotManual(sight) { chart.open(ship.state, sight); },
  onSightPlotAuto(sight) { sfx.playChartInk(); applySightFix(sight, false); },
  onWarpToNoon: warpToLocalNoon,
  onClose() { setWarp(1); },
});

function applySightFix(sight, wasManual) {
  const localClock = formatClock(getLocalSolarHours(gmtHours, ship.state.lon));
  chart.addPlottedFix(sight.measuredLat, sight.measuredLon, localClock);
  const drBefore = { lat: ship.state.drLat, lon: ship.state.drLon };
  ship.applyCelestialFix(sight.measuredLat, sight.measuredLon);
  noteFix(drBefore, typeof sight.measuredLon === 'number');
  logbook.unlockPrinciple(sight.isStarSight ? 'pole-star' : 'meridian-altitude');
  if (!sight.hasChronometer && !sight.isStarSight) logbook.unlockPrinciple('running-latitude');
  updateProgressionUI();
  tutFlag('sight');
  if (TUT_STEPS[tutStep]?.key === 'position' && isTutorialActive()) tutFlag('posfix');
  if (typeof sight.measuredLon === 'number' && !sight.isStarSight) tutFlag('chrono-fix');

  const fixStr = typeof sight.measuredLon === 'number'
    ? formatLatLon(sight.measuredLat, sight.measuredLon)
    : formatLat(sight.measuredLat);
  showToast(
    wasManual && manualPlotsDone === 2
      ? `2D Fix inked at ${fixStr} — Auto-Plot unlocked!`
      : `Celestial fix inked at ${fixStr}.`
  );
  saveProgress();
}

// True positions of soundings per island, so reef mapping doesn't depend on dead-reckoning drift
const islandSoundings = new Map();

function castLeadLine(isAutomated = false) {
  const { fathoms, seabed, nearestIsland, nearestDist } = sampleDepthFathoms(ship.state.lat, ship.state.lon, earthTheater);
  if (!isAutomated) { sfx.playLeadSplash(); if (TUT_STEPS[tutStep]?.key === 'sound') tutFlag('sound'); }
  chart.addSounding({ lat: ship.state.drLat, lon: ship.state.drLon, fathoms, leg: survey.legInfo().g, legD: survey.legInfo().d });
  logbook.unlockPrinciple('lead-line');
  if (earthTheater.isActive()) {
    revealFog(fogGrid, ship.state.lat, ship.state.lon, 0.2);
    surveyAt(ship.state.lat, ship.state.lon, 0.35);
  }

  if (!isAutomated) {
    manualSoundingsDone++;
    updateProgressionUI();
  }

  if (!earthTheater.isActive() && nearestIsland && nearestDist < nearestIsland.radius * 3.5 && !nearestIsland.reefsMapped) {
    const list = islandSoundings.get(nearestIsland.id) || [];
    const isNewSpot = list.every((p) => {
      const d = latLonDeltaToMeters(p.lat, p.lon, ship.state.lat, ship.state.lon);
      return Math.hypot(d.dx, d.dz) > nearestIsland.radius * 0.6;
    });
    if (isNewSpot) list.push({ lat: ship.state.lat, lon: ship.state.lon });
    islandSoundings.set(nearestIsland.id, list);
    if (list.length >= 3) {
      nearestIsland.reefsMapped = true;
      logbook.refreshCounts();
      updateProgressionUI();
      if (!isAutomated) {
        sfx.playShipBell(false);
        showToast(`${nearestIsland.name} shoals & reefs mapped on chart!`);
      }
      saveProgress();
      return;
    }
    if (!isAutomated) {
      showToast(`Lead Line: ${fathoms} fathoms, ${seabed}. ${list.length}/3 soundings around ${nearestIsland.name}.`);
      saveProgress();
      return;
    }
  }

  if (!isAutomated) showToast(`Lead Line: ${fathoms} fathoms — ${seabed}.`);
  saveProgress();
}

const autoPill = document.getElementById('autosurvey-pill');
const autoText = document.getElementById('autosurvey-text');

// Autopilot tasks. Fictional islands: orbit the island. Real coasts: a running survey that keeps
// the land ~1.5 km off the port beam and follows its general line, like Cook's coastal surveys.
// side: -1 keeps the land on your left (port), +1 on your right (starboard).
function startAutoTask(mode, island = null, side = -1) {
  const coast = !island;
  autoTask = {
    mode, island, coast, side, accumTime: 0, simTime: 0, traveled: 0,
    startLat: ship.state.lat, startLon: ship.state.lon,
    lastLat: ship.state.lat, lastLon: ship.state.lon,
  };
  if (coast && earthTheater.isActive()) {
    // Follow the main coast past any small islands, unless only small islands are in reach
    // (then circle the nearest one, as before)
    let big = false;
    for (let k = 0; k < 24 && !big; k++) {
      if (rayToCoast(ship.state.lat, ship.state.lon, (k / 24) * Math.PI * 2, 6000, 100, 50, true) !== null) big = true;
    }
    autoTask.skipIslets = big;
  }
  ship.setSail(2);
  setWarp(WARP_STEPS[2]);
  autoPill.classList.remove('hidden');
  const where = coast ? 'this coast' : island.name;
  const sideWord = side < 0 ? 'left' : 'right';
  autoText.textContent = mode === 'survey'
    ? (coast ? `Following the coast with the land on your ${sideWord}, taking bearings…` : `Running survey: taking bearings along ${where}…`)
    : `Sounding the shoals around ${where}…`;
  showToast(mode === 'survey' && coast
    ? `Autopilot engaged: following the coastline with the land on your ${sideWord} at ${WARP_STEPS[2]}× warp. Press STOP to take the helm.`
    : `Autopilot engaged: ${mode === 'survey' ? 'surveying the coastline' : 'sounding reefs'} at ${WARP_STEPS[2]}× warp.`);
}

// Keep the coast `targetDist` metres off one beam. side -1: land on the left (port),
// +1: land on the right (starboard). Positive helm turns to starboard.
// Small islands off a coast made Follow Coast circle each one or bounce between them (Nathan,
// Dec 2026). A land point is an islet when little of the ground within ~2.5 km of it is land;
// the follower looks past islets to the main coast (it still steers clear of one ahead).
const isletCache = new Map();
function isIslet(lat, lon) {
  const key = `${Math.round(lat * 100)}_${Math.round(lon * 100)}`;
  let v = isletCache.get(key);
  if (v !== undefined) return v;
  const R = 2500 / METERS_PER_DEG, cosLat = Math.cos(lat * DEG2RAD);
  let land = 0, n = 0;
  for (const f of [0.35, 0.7, 1]) {
    for (let k = 0; k < 12; k++) {
      const a = (k / 12) * Math.PI * 2 + f;
      n++;
      if (earthTheater.isLand(lat + Math.cos(a) * R * f, lon + (Math.sin(a) * R * f) / cosLat)) land++;
    }
  }
  v = land / n < 0.16;
  if (isletCache.size > 20000) isletCache.clear();
  isletCache.set(key, v);
  return v;
}
// First coast along a bearing, in metres, or null. skipIslets: look past small islands.
function rayToCoast(lat, lon, brg, maxM, stepM, startM, skipIslets) {
  if (!skipIslets) {
    const hit = earthTheater.raycastLandAlongBearing(lat, lon, brg, maxM, stepM, startM);
    return hit ? hit.distMeters : null;
  }
  const cosLat = Math.cos(lat * DEG2RAD);
  for (let d = startM; d <= maxM; d += stepM) {
    const la = lat + (Math.cos(brg) * d) / METERS_PER_DEG;
    const lo = lon + (Math.sin(brg) * d) / (METERS_PER_DEG * cosLat);
    if (earthTheater.isLand(la, lo) && !isIslet(la, lo)) return d;
  }
  return null;
}

// Follow Coast used to steer off a single ray abeam, so it swerved round every little crag and
// was hard to follow (Nathan, Dec 2026). Now it looks at the coast along a stretch of ~4 km
// (five beam rays from points behind and ahead of the ship), steers parallel to the line through
// them, and eases in or out to hold its distance. Crags smaller than that stretch average out.
function coastLine(targetDist, side, skip) {
  const st = ship.state;
  const cosLat = Math.cos(st.lat * DEG2RAD);
  const h = st.heading;
  const pts = [];
  for (let k = -1; k <= 3; k++) {
    const along = k * 900;
    const la = st.lat + (Math.cos(h) * along) / METERS_PER_DEG;
    const lo = st.lon + (Math.sin(h) * along) / (METERS_PER_DEG * cosLat);
    const brg = h + side * Math.PI / 2;
    const d = rayToCoast(la, lo, brg, targetDist * 3, 60, 30, skip);
    if (d === null) continue;
    // in metres, ship-centred: x east, y north
    pts.push({ x: Math.sin(h) * along + Math.sin(brg) * d, y: Math.cos(h) * along + Math.cos(brg) * d, d, k });
  }
  if (pts.length < 2) return null;
  // Least-squares direction of the coast, pointed the way the ship is going
  const mx = pts.reduce((a, p) => a + p.x, 0) / pts.length, my = pts.reduce((a, p) => a + p.y, 0) / pts.length;
  let sxx = 0, syy = 0, sxy = 0;
  for (const p of pts) { sxx += (p.x - mx) ** 2; syy += (p.y - my) ** 2; sxy += (p.x - mx) * (p.y - my); }
  let dir = 0.5 * Math.atan2(2 * sxy, sxx - syy); // angle from +x (east)
  let brgLine = Math.PI / 2 - dir;                 // as a compass bearing
  if (Math.cos(brgLine - h) < 0) brgLine += Math.PI;
  const ds = pts.map((p) => p.d).sort((a, b) => a - b);
  const dist = ds[Math.floor(ds.length / 2)];
  return { brg: brgLine, dist };
}

function coastFollowSteer(targetDist, side = -1) {
  const { lat, lon, heading } = ship.state;
  // If you started beside a small island, follow that island round as before
  const skip = !!(autoTask && autoTask.skipIslets);
  const ray = (rel, max, skipIt = skip) => rayToCoast(lat, lon, heading + rel, max, 50, 30, skipIt);
  // Safety first: land close ahead or close on the bow
  const ahead = ray(0, targetDist * 1.1, false);
  if (ahead !== null && ahead < targetDist * 0.9) return -side;
  const portFwd = ray(side * 0.6, targetDist * 1.2, false);
  if (portFwd !== null && portFwd < targetDist * 0.55) return -side * 0.7;
  // The coast's general line, re-read every ~250 m sailed (this runs every physics step)
  if (autoTask) {
    const c = autoTask.line;
    if (!c || Math.abs(autoTask.traveled - c.at) > 250 || autoTask.simTime - c.t > 30) {
      autoTask.line = { at: autoTask.traveled, t: autoTask.simTime, v: coastLine(targetDist, side, skip) };
    }
  }
  const line = autoTask ? autoTask.line.v : coastLine(targetDist, side, skip);
  if (line) {
    if (autoTask) { autoTask.acquire = null; autoTask.lastCoastSeen = autoTask.simTime; }
    // Parallel to the coast, angled in (too far off) or out (too close) by up to ~25°
    const err = THREE.MathUtils.clamp((line.dist - targetDist) / targetDist, -1, 1);
    const want = line.brg + side * err * 0.45;
    const diff = Math.atan2(Math.sin(want - heading), Math.cos(want - heading));
    return THREE.MathUtils.clamp(diff * 1.2, -0.8, 0.8);
  }
  const port = ray(side * Math.PI / 2, targetDist * 3);
  if (port !== null) {
    if (autoTask) { autoTask.acquire = null; autoTask.lastCoastSeen = autoTask.simTime; }
    return THREE.MathUtils.clamp(side * (port - targetDist) / (targetDist * 0.8), -1, 1) * 0.6;
  }
  if (portFwd !== null) return -side * 0.15;

  // No coast on the port side within reach. Turning to port blindly here is what made the ship
  // circle forever when the coast was a little too far away, so instead steer for the nearest
  // land until it is close enough to follow.
  const acquire = findNearestLandBearing();
  if (!acquire) return side * 0.8;
  const diff = Math.atan2(Math.sin(acquire.bearing - heading), Math.cos(acquire.bearing - heading));
  return THREE.MathUtils.clamp(diff * 1.5, -1, 1);
}

// Sweep 24 bearings for the nearest land (cached briefly; it is called every physics sub-step)
function findNearestLandBearing() {
  if (!autoTask) return null;
  const st = ship.state;
  const c = autoTask.acquire;
  if (c && c.simTime === autoTask.simTime) return c.result;
  if (c && autoTask.simTime - c.simTime < 8) return c.result;
  let best = null;
  for (let k = 0; k < 24; k++) {
    const brg = (k / 24) * Math.PI * 2;
    const d = rayToCoast(st.lat, st.lon, brg, 6000, 100, 50, !!autoTask.skipIslets);
    if (d !== null && (!best || d < best.dist)) best = { bearing: brg, dist: d };
  }
  autoTask.acquire = { simTime: autoTask.simTime, result: best };
  return best;
}

// Run from an enemy: steer straight away from her, edging round any land ahead, with full sail and
// time kept sped up (it used to drop back to 1× whenever she closed, Nathan, Dec 2026)
function fleeSteer() {
  const en = guns.getEnemy();
  const st = ship.state;
  if (!en) return 0;
  const { dx, dz } = latLonDeltaToMeters(st.lat, st.lon, en.lat, en.lon);
  const away = Math.atan2(dx, -dz); // bearing from her to you
  // Best heading: away from her, on a fast point of sail (a beam or broad reach), clear of land
  if (!autoTask.fleeAt || simClock - autoTask.fleeAt > 20) {
    const wind = getWindAt(st.lat, st.lon, gmtHours);
    const windFrom = wind.dirTo + Math.PI;
    let best = -Infinity, want = away;
    for (let off = -2.0; off <= 2.01; off += 0.25) {
      const h = away + off;
      const rel = Math.abs(Math.atan2(Math.sin(h - windFrom), Math.cos(h - windFrom)));
      const eff = rel < 0.56 ? 0.65 : rel < 1.1 ? 0.82 : rel < 2.4 ? 1.15 : 0.9;
      const clear = !earthTheater.raycastLandAlongBearing(st.lat, st.lon, h, 2500, 100, 50);
      const score = (clear ? 0 : -10) + eff * Math.cos(off) - Math.abs(off) * 0.05;
      if (score > best) { best = score; want = h; }
    }
    autoTask.fleeWant = want;
    autoTask.fleeAt = simClock;
  }
  const want = autoTask.fleeWant;
  const diff = Math.atan2(Math.sin(want - st.heading), Math.cos(want - st.heading));
  return THREE.MathUtils.clamp(diff * 1.5, -1, 1);
}
function startFlee() {
  const en = guns.getEnemy();
  if (!en || en.mode === 'struck') return;
  autoTask = { mode: 'flee', island: null, coast: false, accumTime: 0, simTime: 0, traveled: 0,
    startLat: ship.state.lat, startLon: ship.state.lon, lastLat: ship.state.lat, lastLon: ship.state.lon };
  ship.setSail(2);
  setWarp(Math.max(timeWarp, WARP_STEPS[1]));
  autoPill.classList.remove('hidden');
  autoText.textContent = `Running from the ${en.name} under full sail…`;
  showToast(`All sail! You run from the ${en.name}, and time stays sped up. Press STOP to take the helm again.`);
}

function autoSteerFn() {
  if (!autoTask) return null;
  if (autoTask.mode === 'flee') return fleeSteer;
  if (autoTask.coast) {
    // Stand well off (Nathan, Dec 2026: 700 m hugged every crag)
    const d = autoTask.mode === 'survey' ? 1500 : 900;
    return () => coastFollowSteer(d, autoTask.side ?? -1);
  }
  const orbitR = autoTask.mode === 'survey' ? autoTask.island.radius * 2.4 : autoTask.island.radius * 1.65;
  return () => ship.computeSurveyOrbitSteer(autoTask.island, orbitR);
}

function tickAutoTask(dtSim) {
  if (!autoTask) return;
  if (autoTask.mode === 'flee') {
    const en = guns.getEnemy();
    if (!en || en.mode === 'struck') stopAutoTask(en ? null : 'You got away! Take the helm again.');
    return;
  }
  autoTask.accumTime += dtSim;
  autoTask.simTime += dtSim;
  const step = latLonDeltaToMeters(ship.state.lat, ship.state.lon, autoTask.lastLat, autoTask.lastLon);
  autoTask.traveled += Math.hypot(step.dx, step.dz);
  autoTask.lastLat = ship.state.lat;
  autoTask.lastLon = ship.state.lon;

  if (autoTask.coast) {
    if (autoTask.accumTime >= 40) {
      autoTask.accumTime = 0;
      if (autoTask.mode === 'survey') {
        const brg = ship.state.heading + (autoTask.side ?? -1) * Math.PI / 2;
        const hit = earthTheater.raycastLandAlongBearing(ship.state.lat, ship.state.lon, brg, ship.getTier().spyglassRange);
        if (hit) {
          const bearingRad = (brg + Math.PI * 4) % (Math.PI * 2);
          handleMarkBearing({ island: null, landHit: hit, bearingRad, bearingDeg: Math.round(bearingRad * RAD2DEG) % 360, automated: true });
        }
      } else {
        castLeadLine(true);
      }
      if (!autoTask) return;
    }
    // Watchdog: if no coast has been in reach on the port side for several minutes of sailing,
    // the autopilot is wandering (or circling). Hand the helm back instead of looping forever.
    if (autoTask.lastCoastSeen === undefined) autoTask.lastCoastSeen = autoTask.simTime;
    if (autoTask.simTime - autoTask.lastCoastSeen > 300) {
      stopAutoTask('Autopilot lost the coast. Sail within about a mile of land and try again.');
      return;
    }
    const home = latLonDeltaToMeters(ship.state.lat, ship.state.lon, autoTask.startLat, autoTask.startLon);
    if (autoTask.traveled > 6000 && Math.hypot(home.dx, home.dz) < 600) {
      stopAutoTask('Running survey complete: you are back where you started.');
    } else if (autoTask.simTime > 6 * 3600) {
      stopAutoTask('Autopilot handed back the helm after a long watch.');
    }
    return;
  }

  if (autoTask.mode === 'survey' && autoTask.accumTime >= 55) {
    autoTask.accumTime = 0;
    const { dx, dz } = latLonDeltaToMeters(autoTask.island.lat, autoTask.island.lon, ship.state.lat, ship.state.lon);
    const bearingRad = (Math.atan2(dx, -dz) + Math.PI * 2) % (Math.PI * 2);
    const bearingDeg = Math.round(bearingRad * RAD2DEG) % 360;
    applyCoastalFix();
    handleMarkBearing({ island: autoTask.island, bearingRad, bearingDeg, automated: true });
    if (autoTask.island.charted) stopAutoTask(`Coastline survey of ${autoTask.island.name} complete!`);
  } else if (autoTask.mode === 'sound' && autoTask.accumTime >= 38) {
    autoTask.accumTime = 0;
    applyCoastalFix();
    castLeadLine(true);
    if (autoTask.island.reefsMapped) {
      sfx.playShipBell(false);
      stopAutoTask(`Reef & shoal soundings around ${autoTask.island.name} complete!`);
    }
  }
}

function stopAutoTask(msg = null) {
  if (!autoTask) return;
  autoTask = null;
  autoPill.classList.add('hidden');
  setWarp(1);
  if (msg) showToast(msg);
}

document.getElementById('autosurvey-cancel-btn').addEventListener('click', () => stopAutoTask('Autopilot disengaged.'));

function warpToLocalNoon() {
  if (blockedBySky()) return;
  const local = getLocalSolarHours(gmtHours, ship.state.lon);
  let delta = 11.75 - local;
  if (delta < -0.5) delta += 24;
  gmtHours = (gmtHours + delta) % 24;
  setWarp(1);
  showToast('Jumped ahead to 11:45, just before noon. Time is back to normal speed for the sight.');
  if (tutFlags.has('fastwarp')) tutFlag('warpnoon');
}

function warpToNightStars() {
  if (blockedBySky()) return;
  const local = getLocalSolarHours(gmtHours, ship.state.lon);
  let delta = 22.0 - local;
  if (delta < 0) delta += 24;
  gmtHours = (gmtHours + delta) % 24;
  showToast(ship.state.lat < 0
    ? 'Advanced to 22:00. Raise the Sextant [E] to shoot the Southern Cross!'
    : 'Advanced to 22:00. Raise the Sextant [E] to shoot Polaris!');
}

function loadSave() {
  try {
    const raw = localStorage.getItem(SAVE_KEY);
    if (!raw) return;
    const d = JSON.parse(raw);
    if (typeof d.lat === 'number' && !earthTheater.isActive()) {
      ship.state.lat = d.lat; ship.state.lon = d.lon;
      ship.state.drLat = d.drLat ?? d.lat; ship.state.drLon = d.drLon ?? d.lon;
      ship.state.heading = d.heading ?? 0.65;
      gmtHours = d.gmtHours ?? gmtHours;
      dayOfYear = d.dayOfYear ?? dayOfYear;
      manualPlotsDone = d.manualPlotsDone ?? 0;
      manualSoundingsDone = d.manualSoundingsDone ?? 0;
      // v4 added the time-warp lesson at index 3; v3 dropped the log-line lesson at index 1
      const v3Step = d.tutVersion >= 3 ? (d.tutStep ?? 0) : d.tutVersion === 2 ? Math.max(0, (d.tutStep ?? 0) - ((d.tutStep ?? 0) >= 2 ? 1 : 0)) : 0;
      // v5 added the 'position' lesson at index 6
      const v4Step = d.tutVersion >= 4 ? (d.tutStep ?? 0) : v3Step >= 3 ? v3Step + 1 : v3Step;
      tutStep = d.tutVersion === 5 ? (d.tutStep ?? 0) : v4Step >= 6 ? v4Step + 1 : v4Step;
      if (typeof d.tierIdx === 'number') ship.setTier(d.tierIdx);
      if (Array.isArray(d.charted)) ISLANDS.forEach((i) => { if (d.charted.includes(i.id)) i.charted = true; });
      if (Array.isArray(d.reefsMapped)) ISLANDS.forEach((i) => { if (d.reefsMapped.includes(i.id)) i.reefsMapped = true; });
      if (Array.isArray(d.fog) && d.fog.length === fogGrid.length) { fogGrid.set(d.fog); bumpFogVersion(); }
      chart.loadState(d.chart);
      logbook.restoreUnlockedIds(d.principles);
      loadExtra(d);

      const count = ISLANDS.filter((i) => i.charted).length;
      const note = document.getElementById('start-save-note');
      note.textContent = `Resuming voyage · ${ship.getTier().name} · ${count}/${ISLANDS.length} islands charted.`;
      note.classList.remove('hidden');
    }
  } catch { /* ignore */ }
}

// Fog grids are packed 8 cells per byte and base64-encoded so a whole-Pacific save stays small.
function packFog(grid) {
  const bytes = new Uint8Array(Math.ceil(grid.length / 8));
  for (let i = 0; i < grid.length; i++) if (grid[i]) bytes[i >> 3] |= 1 << (i & 7);
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
  return btoa(bin);
}

// Landfalls added when the map went round the world (Dec 2026)
const GLOBE_LANDFALLS = new Set(['batavia', 'table-bay-1771', 'first-antarctic-circle', 'table-bay-1775',
  'drake-palau', 'ternate', 'celebes-reef', 'drake-java', 'drake-good-hope', 'sierra-leone', 'plymouth-1580',
  'amsterdam-island', 'magellan-good-hope', 'cocos-keeling', 'port-louis', 'simons-bay']);
// Saves made before the map was extended to the poles (rows for 60° N to 58° S only), and before
// it went all the way round the globe (columns for 110° E to 365° E only, Dec 2026)
const LEGACY_FOG = { maxLat: 60, minLat: -58 };
const LEGACY_LONS = { minLon: 110, maxLon: 365 };
// Copy a saved grid (cells 0/1, any of the old shapes) into today's grid
function placeOldGrid(cells, grid) {
  const { fogCols, fogRows, maxLat, minLat, minLon, maxLon } = THEATER;
  const cell = (maxLat - minLat) / fogRows;
  const colsNow = fogCols, colsOld = Math.round((LEGACY_LONS.maxLon - LEGACY_LONS.minLon) / cell);
  const rowsNow = fogRows, rowsOld = Math.round((LEGACY_FOG.maxLat - LEGACY_FOG.minLat) / cell);
  const n = cells.length;
  for (const cols of [colsNow, colsOld]) {
    for (const rows of [rowsNow, rowsOld]) {
      if (cols * rows !== n && Math.ceil(cols * rows / 8) * 8 !== n) continue;
      if (cols === colsOld && maxLon - minLon < 359) continue; // only the round-the-world map grew
      const rowOff = rows === rowsOld ? Math.round((maxLat - LEGACY_FOG.maxLat) / cell) : 0;
      const colOff = cols === colsOld && cols !== colsNow ? Math.round((LEGACY_LONS.minLon - minLon) / cell) : 0;
      grid.fill(0);
      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          if (cells[r * cols + c]) grid[(r + rowOff) * colsNow + ((c + colOff) % colsNow)] = 1;
        }
      }
      bumpFogVersion();
      return true;
    }
  }
  return false;
}
// The explored-sea grid of your own chart is mostly empty: store it as run lengths
// ("cells off, cells on, cells off, ...") so saves stay small.
function packRuns(grid) {
  const runs = [];
  let cur = 0, n = 0;
  for (let i = 0; i < grid.length; i++) {
    const v = grid[i] ? 1 : 0;
    if (v === cur) n++;
    else { runs.push(n); cur = v; n = 1; }
  }
  runs.push(n);
  return `${grid.length}:${runs.join(',')}`;
}
function unpackRuns(str, grid) {
  const [len, body] = String(str).split(':');
  if (!body) return false;
  const cells = Number(len) === grid.length ? grid : new Uint8Array(Number(len));
  cells.fill(0);
  let i = 0, v = 0;
  for (const r of body.split(',')) { const n = Number(r); if (v) cells.fill(1, i, i + n); i += n; v ^= 1; }
  if (cells !== grid) return placeOldGrid(cells, grid);
  bumpFogVersion();
  return true;
}

function unpackFog(str, grid) {
  const bin = atob(str);
  if (bin.length !== Math.ceil(grid.length / 8)) {
    const cells = new Uint8Array(bin.length * 8);
    for (let i = 0; i < cells.length; i++) cells[i] = (bin.charCodeAt(i >> 3) >> (i & 7)) & 1;
    return placeOldGrid(cells, grid);
  }
  for (let i = 0; i < grid.length; i++) grid[i] = (bin.charCodeAt(i >> 3) >> (i & 7)) & 1;
  bumpFogVersion();
  return true;
}

function loadPacificSave() {
  try {
    const raw = localStorage.getItem(voyage.mission.saveKey);
    if (!raw) return false;
    const d = JSON.parse(raw);
    ship.resetPosition(d.lat, d.lon, d.heading ?? 0);
    ship.state.drLat = d.drLat ?? d.lat;
    ship.state.drLon = d.drLon ?? d.lon;
    ship.state.drTrack = [{ lat: ship.state.drLat, lon: ship.state.drLon }];
    gmtHours = d.gmtHours ?? gmtHours;
    dayOfYear = d.dayOfYear ?? dayOfYear;
    manualPlotsDone = Math.max(manualPlotsDone, d.manualPlotsDone ?? 0);
    manualSoundingsDone = Math.max(manualSoundingsDone, d.manualSoundingsDone ?? 0);
    manualBearingsDone = d.manualBearingsDone ?? 0;
    (d.found || []).forEach((id) => voyage.found.add(id));
    // Saves from before the map went round the world carry on as they were: the Indian Ocean
    // landfalls added since then count as done if the voyage had already got past them
    if (!d.globe) {
      LF().forEach((l, i, all) => {
        if (!GLOBE_LANDFALLS.has(l.id) || voyage.found.has(l.id)) return;
        const prev = all[i - 1];
        if (all.slice(i + 1).some((x) => voyage.found.has(x.id)) || (prev && voyage.found.has(prev.id))) voyage.found.add(l.id);
      });
    }
    // Repair saves from before landfallOpen(): drop later voyages' landfalls found too early
    for (const l of LF()) if (voyage.found.has(l.id) && !landfallOpen(l)) voyage.found.delete(l.id);
    (d.charted || []).forEach((id) => voyage.charted.add(id));
    (d.rumors || []).forEach((id) => voyage.rumorsFound.add(id));
    syncProgressContext();
    if (typeof d.tierIdx === 'number') ship.setTier(d.tierIdx);
    if (d.fog) unpackFog(d.fog, fogGrid);
    if (d.survey && voyage.surveyGrid) unpackFog(d.survey, voyage.surveyGrid);
    chart.loadState(d.chart);
    // Your own survey (Dec 2026). Older saves charted coasts at their true spots: keep those.
    storms.loadState(d.storms);
    if (!(d.surveyLog && survey.loadState(d.surveyLog) && d.chartFog && unpackRuns(d.chartFog, survey.getFog()))) {
      survey.reset();
      survey.migrateFromTruth(fogGrid);
    }
    logbook.restoreUnlockedIds(d.principles);
    loadExtra(d);
    return true;
  } catch { return false; }
}

function extraSave() {
  return {
    lunarsDone,
    autoTrim: ship.state.autoTrim, hull: ship.state.hull,
    stores: expedition.save(),
  };
}

function loadExtra(d) {
  lunarsDone = Math.max(lunarsDone, d.lunarsDone ?? 0);
  ship.state.autoTrim = !!d.autoTrim;
  ship.state.hull = typeof d.hull === 'number' ? d.hull : 100;
  updateHullUI();
  expedition.load(d.stores);
}

function saveProgress() {
  if (isPacific()) {
    try {
      localStorage.setItem(voyage.mission.saveKey, JSON.stringify({
        lat: ship.state.lat, lon: ship.state.lon,
        drLat: ship.state.drLat, drLon: ship.state.drLon,
        heading: ship.state.heading, gmtHours, dayOfYear,
        tierIdx: ship.getTierIndex(),
        manualPlotsDone, manualSoundingsDone, manualBearingsDone,
        found: [...voyage.found],
        globe: 1, // made on the round-the-world map (Dec 2026)
        charted: [...voyage.charted],
        rumors: [...voyage.rumorsFound],
        fog: packFog(fogGrid),
        survey: voyage.surveyGrid ? packFog(voyage.surveyGrid) : null,
        chartFog: packRuns(survey.getFog()),
        surveyLog: survey.getState(),
        storms: storms.getState(),
        chart: chart.getState(),
        principles: logbook.getUnlockedIds(),
        ...extraSave(),
      }));
    } catch { /* ignore */ }
    return;
  }
  if (earthTheater.isActive()) return;
  try {
    localStorage.setItem(SAVE_KEY, JSON.stringify({
      lat: ship.state.lat, lon: ship.state.lon,
      drLat: ship.state.drLat, drLon: ship.state.drLon,
      heading: ship.state.heading, gmtHours, dayOfYear,
      tierIdx: ship.getTierIndex(),
      manualPlotsDone, manualSoundingsDone, tutStep, tutVersion: 5,
      charted: ISLANDS.filter((i) => i.charted).map((i) => i.id),
      reefsMapped: ISLANDS.filter((i) => i.reefsMapped).map((i) => i.id),
      fog: Array.from(fogGrid),
      chart: chart.getState(),
      principles: logbook.getUnlockedIds(),
      ...extraSave(),
    }));
  } catch { /* ignore */ }
}

let camYaw = 0.25, camPitch = 0.26, camDist = 36, dragCam = false, camPtr = { x: 0, y: 0 };
let gunCam = null; // { target, back, until }: a short look over the side when the guns fire

renderer.domElement.addEventListener('pointerdown', (e) => {
  if (!started || sextant.isActive() || chart.isOpen() || logbook.isOpen()) return;
  if (freeCam.isActive()) { freeCam.pointerDown(e); return; }
  dragCam = true;
  gunCam = null;
  camPtr = { x: e.clientX, y: e.clientY };
});
window.addEventListener('pointermove', (e) => {
  if (freeCam.isActive()) { freeCam.pointerMove(e); return; }
  if (!dragCam) return;
  const dx = e.clientX - camPtr.x, dy = e.clientY - camPtr.y;
  camPtr = { x: e.clientX, y: e.clientY };
  if (spyglass.isActive()) spyglass.pan(dx * 0.0018, -dy * 0.0018);
  else {
    camYaw -= dx * 0.005;
    camPitch = THREE.MathUtils.clamp(camPitch + dy * 0.004, 0.06, 1.15);
  }
});
window.addEventListener('pointerup', (e) => { dragCam = false; if (freeCam.isActive()) freeCam.pointerUp(e); });
renderer.domElement.addEventListener('wheel', (e) => {
  if (!started || sextant.isActive() || chart.isOpen() || spyglass.isActive() || logbook.isOpen()) return;
  if (freeCam.isActive()) { freeCam.wheel(e); return; }
  camDist = THREE.MathUtils.clamp(camDist * (e.deltaY > 0 ? 1.08 : 0.92), 18, 95);
}, { passive: true });

const keys = {};
let joySteer = 0;

window.addEventListener('keydown', (e) => {
  if (!started) return;
  sfx.init();
  const k = e.key.toLowerCase();
  keys[k] = true;
  // Go Ashore owns the keyboard: W/A/S/D fly, Space/R up, F/C down, Esc goes back to the ship.
  if (freeCam.isActive()) {
    if (k === ' ' || k === 'tab') e.preventDefault();
    if (k === 'escape') leaveAshore();
    return;
  }

  if (k === 'tab') {
    e.preventDefault();
    if (sextant.isActive()) sextant.close();
    if (spyglass.isActive()) spyglass.close();
    if (logbook.isOpen()) logbook.close();
    if (chart.isOpen()) chart.close(); else { setWarp(1); chart.open(ship.state); if (tutFlags.has('sight')) tutFlag('chart'); }
    return;
  }
  if (k === 'j') {
    if (sextant.isActive()) sextant.close();
    if (spyglass.isActive()) spyglass.close();
    if (chart.isOpen()) chart.close();
    if (logbook.isOpen()) logbook.close(); else logbook.open();
    return;
  }
  // Number keys (top row or number pad) pick the time warp: 1 normal, then the three faster steps
  if (/^[1-9]$/.test(e.key) && !lunar.isActive()) {
    const idx = Number(e.key) - 1;
    if (idx < WARP_STEPS.length) setWarp(WARP_STEPS[idx]);
    return;
  }
  if (k === 'm' && advancedMode) { openLunar(); return; }
  if (lunar.isActive()) {
    if (k === ' ') { e.preventDefault(); lunar.setBracing(true); }
    if (k === 'enter') lunar.mark();
    if (k === 'escape') lunar.close();
    return;
  }
  if (k === 'escape') {
    if (chart.isOpen()) chart.close();
    if (sextant.isActive()) sextant.close();
    if (spyglass.isActive()) spyglass.close();
    if (logbook.isOpen()) logbook.close();
    closeMenu();
    return;
  }
  if (k === 'q') {
    if (chart.isOpen()) chart.close();
    if (sextant.isActive()) sextant.close();
    if (logbook.isOpen()) logbook.close();
    if (spyglass.isActive()) spyglass.close();
    else { setWarp(1); spyglass.open(ship.state.heading); }
    return;
  }
  if (k === 'e') {
    if (chart.isOpen()) chart.close();
    if (spyglass.isActive()) spyglass.close();
    if (logbook.isOpen()) logbook.close();
    if (sextant.isActive()) sextant.close();
    else if (!blockedBySky()) {
      setWarp(1);
      sextant.open(lastSky.sun, manualPlotsDone, isChronometerUnlocked(), ship.getTier().swayMult);
    }
    return;
  }
  if (spyglass.isActive()) {
    if (k === 'enter') spyglass.markBearing();
    return;
  }
  if (sextant.isActive()) {
    if (k === ' ') { e.preventDefault(); sextant.setBracing(true); }
    if (k === 'enter') sextant.markSight();
    if (k === 'f') sextant.toggleShade();
    return;
  }
  if (chart.isOpen() || logbook.isOpen()) return;

  if (k === 'l') { castLeadLine(false); return; }
  if (k === 'g') { fireGun(); return; }
  if (k === 'r' && !actRunBtn.classList.contains('hidden')) { startFlee(); return; }
  if (advancedMode && (k === 'z' || k === 'c')) {
    if (ship.state.autoTrim) { ship.state.autoTrim = false; updateProgressionUI(); }
    ship.adjustTrim(k === 'c' ? 0.06 : -0.06);
    return;
  }
  if (k === 'w' || k === 'arrowup') { stopAutoTask(); ship.stepSail(1); }
  if (k === 's' || k === 'arrowdown') { stopAutoTask(); ship.stepSail(-1); }
  if (k === 'a' || k === 'd' || k === 'arrowleft' || k === 'arrowright') stopAutoTask();
});

window.addEventListener('keyup', (e) => {
  const k = e.key.toLowerCase();
  keys[k] = false;
  if (k === ' ') { sextant.setBracing(false); lunar.setBracing(false); }
});

const joyZone = document.getElementById('joy-zone');
const joyBase = document.getElementById('joy-base');
const joyKnob = document.getElementById('joy-knob');
let joyId = null, joyOrigin = { x: 0, y: 0 };

joyZone.addEventListener('pointerdown', (e) => {
  sfx.init();
  stopAutoTask();
  joyId = e.pointerId;
  const r = joyZone.getBoundingClientRect();
  joyOrigin = { x: e.clientX - r.left, y: e.clientY - r.top };
  joyBase.style.left = `${joyOrigin.x}px`;
  joyBase.style.top = `${joyOrigin.y}px`;
  joyZone.classList.add('active');
  joyZone.setPointerCapture(e.pointerId);
});
joyZone.addEventListener('pointermove', (e) => {
  if (e.pointerId !== joyId) return;
  const r = joyZone.getBoundingClientRect();
  const dx = THREE.MathUtils.clamp((e.clientX - r.left) - joyOrigin.x, -44, 44);
  const dy = THREE.MathUtils.clamp((e.clientY - r.top) - joyOrigin.y, -44, 44);
  joyKnob.style.transform = `translate(${dx}px, ${dy}px)`;
  joySteer = dx / 44;
});
const endJoy = () => {
  joyId = null; joySteer = 0;
  joyKnob.style.transform = 'translate(0px, 0px)';
  joyZone.classList.remove('active');
};
joyZone.addEventListener('pointerup', endJoy);
joyZone.addEventListener('pointercancel', endJoy);

function applyTouchMode() {
  const isTouch = touchPref === 'on' || (touchPref === 'auto' && window.matchMedia('(pointer: coarse)').matches);
  document.body.classList.toggle('touch-ui', isTouch);
  joyZone.classList.toggle('hidden', !isTouch);
  document.getElementById('menu-touch-state').textContent = touchPref.toUpperCase();
  if (started) updateTutorial();
  if (isTouch) stripKeyHints(document.body);
}

// The tutorial's warp steps, and bigger ones for the real-world voyages: their world is 4.2× larger
// and the ships 1.7× slower, so 7.3× the warp keeps the time a crossing takes to play about the same.
const TUTORIAL_WARP_STEPS = [1, 10, 60, 300];
const REAL_WARP_STEPS = [1, 75, 450, 2200];
let WARP_STEPS = TUTORIAL_WARP_STEPS;
const warpBtns = [...document.querySelectorAll('.warp-btn')];
function setWarpSteps(real) {
  WARP_STEPS = real ? REAL_WARP_STEPS : TUTORIAL_WARP_STEPS;
  warpBtns.forEach((b, i) => { b.dataset.warp = String(WARP_STEPS[i]); b.textContent = `${WARP_STEPS[i]}×`; });
  setWarp(1);
}
const isTouchUI = () => document.body.classList.contains('touch-ui');

// ---- Touch: drag on an instrument's lens to move its arm (the slider alone was too fiddly) ----
function attachLensDrag(el, onDelta) {
  if (!el) return;
  let id = null, lastY = 0;
  el.style.touchAction = 'none';
  el.addEventListener('pointerdown', (e) => { id = e.pointerId; lastY = e.clientY; try { el.setPointerCapture(e.pointerId); } catch { /* ignore */ } e.preventDefault(); });
  el.addEventListener('pointermove', (e) => {
    if (e.pointerId !== id) return;
    const dy = e.clientY - lastY;
    lastY = e.clientY;
    if (dy) onDelta(-dy);
  });
  const end = (e) => { if (e.pointerId === id) id = null; };
  el.addEventListener('pointerup', end);
  el.addEventListener('pointercancel', end);
}
attachLensDrag(document.getElementById('sex-svg'), (up) => sextant.adjustAngle(up * 0.05));
attachLensDrag(document.getElementById('lun-svg'), (up) => lunar.adjust(up * 0.006));

// ---- Touch: spyglass zoom buttons ----
document.getElementById('spy-zoom-in').addEventListener('click', () => spyglass.zoom(-3));
document.getElementById('spy-zoom-out').addEventListener('click', () => spyglass.zoom(3));

// ---- Touch: the "More" tray holds the less-used actions so the screen stays clear ----
const uiActions = document.getElementById('ui-actions');
const trayDot = document.getElementById('tray-dot');
function setTray(open) { uiActions.classList.toggle('tray-open', open); }
document.getElementById('act-tray-btn').addEventListener('click', () => setTray(!uiActions.classList.contains('tray-open')));
uiActions.querySelectorAll('.action-row > .chip-btn').forEach((b) => b.addEventListener('click', () => {
  if (isTouchUI() && !b.classList.contains('trim-touch')) setTray(false);
}));
function refreshTrayDot() {
  const urgent = ['act-harbor-btn', 'act-auto-survey-btn', 'act-follow-right-btn', 'act-auto-sound-btn']
    .some((id) => !document.getElementById(id).classList.contains('hidden'));
  trayDot.classList.toggle('hidden', !urgent);
}
setInterval(refreshTrayDot, 700);
document.getElementById('act-trim-left').addEventListener('click', () => { if (ship.state.autoTrim) { ship.state.autoTrim = false; updateProgressionUI(); } ship.adjustTrim(-0.06); });
document.getElementById('act-trim-right').addEventListener('click', () => { if (ship.state.autoTrim) { ship.state.autoTrim = false; updateProgressionUI(); } ship.adjustTrim(0.06); });

// ---- Touch: tap the tutorial card to show or hide its full text ----
document.getElementById('tut-hud').addEventListener('click', (e) => {
  if (e.target.closest('button')) return;
  document.getElementById('tut-hud').classList.toggle('expanded');
});
// Tap the readouts to show the extra ones (sandglass, almanac, charted)
document.querySelector('.readouts-bar').addEventListener('click', (e) => e.currentTarget.classList.toggle('expanded'));
document.querySelector('.readouts-bar').style.pointerEvents = 'auto';

// ---- Full screen: the Fullscreen API where it exists; on iPhone, explain Add to Home Screen ----
const fsHelp = document.getElementById('fs-help');
const isStandalone = () => window.matchMedia('(display-mode: fullscreen)').matches
  || window.matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
const fsElement = () => document.fullscreenElement || document.webkitFullscreenElement;
function toggleFullscreen() {
  const root = document.documentElement;
  const req = root.requestFullscreen || root.webkitRequestFullscreen;
  if (fsElement()) { (document.exitFullscreen || document.webkitExitFullscreen).call(document); return; }
  if (req && (document.fullscreenEnabled || document.webkitFullscreenEnabled)) {
    Promise.resolve(req.call(root, { navigationUI: 'hide' })).then(() => {
      screen.orientation?.lock?.('landscape').catch(() => {});
    }).catch(() => fsHelp.classList.remove('hidden'));
  } else if (isStandalone()) {
    showToast('Meridian is already running full screen.');
  } else {
    fsHelp.classList.remove('hidden');
  }
}
function refreshFsState() {
  const on = !!fsElement() || isStandalone();
  const st = document.getElementById('menu-fs-state');
  st.textContent = on ? 'ON' : 'OFF';
  st.className = `mono ${on ? 'text-sage' : 'muted'}`;
  document.getElementById('start-fs-btn').classList.toggle('hidden', isStandalone());
}
document.addEventListener('fullscreenchange', refreshFsState);
document.addEventListener('webkitfullscreenchange', refreshFsState);
document.getElementById('menu-fs-btn').addEventListener('click', () => { closeMenu(); toggleFullscreen(); });
document.getElementById('start-fs-btn').addEventListener('click', toggleFullscreen);
document.getElementById('fs-help-close').addEventListener('click', () => fsHelp.classList.add('hidden'));
refreshFsState();

// On phones, drop keyboard hints like "[Enter]" or "[E]" from button labels (they change at runtime)
const KEY_HINT = /\s*\[(?:[A-Za-z]|Enter|Space|Tab|Esc)\]/g;
function stripKeyHints(root) {
  if (!isTouchUI()) return;
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    if (n.parentElement?.closest('button') && KEY_HINT.test(n.nodeValue)) n.nodeValue = n.nodeValue.replace(KEY_HINT, '');
    KEY_HINT.lastIndex = 0;
  }
}
new MutationObserver((muts) => {
  if (!isTouchUI()) return;
  for (const m of muts) stripKeyHints(m.target.nodeType === 3 ? m.target.parentElement || document.body : m.target);
}).observe(document.body, { subtree: true, childList: true, characterData: true });
stripKeyHints(document.body);
let stormWarpNoted = false;
function setWarp(val) {
  // In a storm you can still speed through it, but only up to the middle warp step
  if (skyHidden() && val > WARP_STEPS[2]) {
    val = WARP_STEPS[2];
    if (!stormWarpNoted) { stormWarpNoted = true; showToast(`In a storm, time speeds up to ${WARP_STEPS[2]}× at most.`); }
  }
  timeWarp = val;
  if (val >= WARP_STEPS[2]) tutFlag('fastwarp');
  warpBtns.forEach((b) => b.classList.toggle('on', Number(b.dataset.warp) === val));
}

// Lead line and (Advanced Mode) lunar distance each have their own button
document.getElementById('act-lead-btn').addEventListener('click', () => castLeadLine(false));
document.getElementById('act-gun-btn').addEventListener('click', fireGun);
const actRunBtn = document.getElementById('act-run-btn');
actRunBtn.addEventListener('click', startFlee);
document.getElementById('act-lunar-btn').addEventListener('click', () => { if (advancedMode) openLunar(); });

// Stuck against land: offer to kedge off (boats carry an anchor out and the crew warps her free)
let groundedTime = 0;
const kedgeBtn = document.getElementById('act-kedge-btn');
function updateGrounded(dtReal, paused) {
  if (paused) return;
  if (ship.state.aground) groundedTime += dtReal; else groundedTime = Math.max(0, groundedTime - dtReal * 0.5);
  kedgeBtn.classList.toggle('hidden', groundedTime < 2.5);
}
kedgeBtn.addEventListener('click', () => {
  stopAutoTask();
  setWarp(1);
  if (ship.kedgeOff()) {
    groundedTime = 0;
    kedgeBtn.classList.add('hidden');
    showToast('The boats carried the kedge anchor out and the crew warped her off into open water.');
  } else {
    showToast('No open water found nearby to kedge into.');
  }
});
// Drop focus after any click so Space/Enter never re-press a button behind the game's own keys
document.addEventListener('click', (e) => { const b = e.target.closest?.('button'); if (b) b.blur(); });
warpBtns.forEach((b) => b.addEventListener('click', () => {
  // On phones only the current warp shows: tapping it steps to the next speed
  if (isTouchUI()) setWarp(WARP_STEPS[(WARP_STEPS.indexOf(timeWarp) + 1) % WARP_STEPS.length]);
  else setWarp(Number(b.dataset.warp));
}));

document.getElementById('log-btn').addEventListener('click', () => {
  if (chart.isOpen()) chart.close();
  if (sextant.isActive()) sextant.close();
  if (spyglass.isActive()) spyglass.close();
  if (logbook.isOpen()) logbook.close(); else logbook.open();
});
document.getElementById('spyglass-btn').addEventListener('click', () => {
  if (chart.isOpen()) chart.close();
  if (sextant.isActive()) sextant.close();
  if (logbook.isOpen()) logbook.close();
  if (spyglass.isActive()) spyglass.close(); else { setWarp(1); spyglass.open(ship.state.heading); }
});
document.getElementById('chart-btn').addEventListener('click', () => {
  if (sextant.isActive()) sextant.close();
  if (spyglass.isActive()) spyglass.close();
  if (logbook.isOpen()) logbook.close();
  if (chart.isOpen()) chart.close(); else { setWarp(1); chart.open(ship.state); if (tutFlags.has('sight')) tutFlag('chart'); }
});
document.getElementById('sextant-btn').addEventListener('click', () => {
  if (chart.isOpen()) chart.close();
  if (spyglass.isActive()) spyglass.close();
  if (logbook.isOpen()) logbook.close();
  if (sextant.isActive()) sextant.close();
  else if (!blockedBySky()) {
    setWarp(1);
    sextant.open(lastSky.sun, manualPlotsDone, isChronometerUnlocked(), ship.getTier().swayMult);
  }
});
document.getElementById('act-harbor-btn').addEventListener('click', () => logbook.open('fleet'));
document.getElementById('advanced-toggle').addEventListener('change', (e) => setAdvancedMode(e.target.checked));
function syncEnemiesUI() {
  const st = document.getElementById('menu-enemies-state');
  st.textContent = enemiesOn ? 'ON' : 'OFF';
  st.className = `mono ${enemiesOn ? 'text-sage' : 'muted'}`;
}
syncEnemiesUI();
document.getElementById('menu-enemies-btn').addEventListener('click', () => {
  enemiesOn = !enemiesOn;
  try { localStorage.setItem(ENEMIES_KEY, enemiesOn ? '1' : '0'); } catch { /* ignore */ }
  syncEnemiesUI();
  guns.setThreat(enemiesOn && isPacific() ? voyage.mission.threats : null);
  updateHullUI();
  showToast(enemiesOn
    ? (isPacific() && voyage.mission.threats ? `Enemy ships on: watch for a ${voyage.mission.threats.ship}.` : 'Enemy ships on. They appear in the Drake, Columbus and Wager voyages.')
    : 'Enemy ships off.');
});
document.getElementById('menu-advanced-btn').addEventListener('click', () => {
  setAdvancedMode(!advancedMode);
  showToast(advancedMode
    ? 'Advanced Mode: trim the yards with Z/C, you cannot sail closer than about 67° to the wind, and the crew needs supplies.'
    : 'Advanced Mode off.');
  saveProgress();
});
document.getElementById('menu-autotrim-btn').addEventListener('click', () => {
  ship.state.autoTrim = !ship.state.autoTrim;
  updateProgressionUI();
});
document.getElementById('act-sail-up').addEventListener('click', () => { stopAutoTask(); ship.stepSail(1); });
document.getElementById('act-sail-down').addEventListener('click', () => { stopAutoTask(); ship.stepSail(-1); });
document.getElementById('act-noon-btn').addEventListener('click', warpToLocalNoon);
document.getElementById('act-night-btn').addEventListener('click', warpToNightStars);

const actHarborBtn = document.getElementById('act-harbor-btn');
const actAutoSurveyBtn = document.getElementById('act-auto-survey-btn');
const actFollowRightBtn = document.getElementById('act-follow-right-btn');
const actAutoSoundBtn = document.getElementById('act-auto-sound-btn');
let nearbyUnchartedIsland = null;
let nearbyUnsoundedIsland = null;
let nearCoast = false;
let coastCheckAccum = 0;

actAutoSurveyBtn.addEventListener('click', () => {
  if (earthTheater.isActive()) { if (nearCoast) startAutoTask('survey', null, -1); }
  else if (nearbyUnchartedIsland) startAutoTask('survey', nearbyUnchartedIsland);
});
actFollowRightBtn.addEventListener('click', () => {
  if (earthTheater.isActive() && nearCoast) startAutoTask('survey', null, 1);
});
actAutoSoundBtn.addEventListener('click', () => {
  if (earthTheater.isActive()) { if (nearCoast) startAutoTask('sound'); }
  else if (nearbyUnsoundedIsland) startAutoTask('sound', nearbyUnsoundedIsland);
});

// Go Ashore: fly a free camera over the land near the ship (the ship waits).
const freeCam = createAshore({ camera, renderer, earthTheater, getShipState: () => ship.state });
const actAshoreBtn = document.getElementById('act-ashore-btn');
function enterAshore() {
  if (freeCam.isActive() || !earthTheater.isActive() || !nearCoast) return;
  if (autoTask) stopAutoTask();
  if (spyglass.isActive()) spyglass.close();
  if (sextant.isActive()) sextant.close();
  if (chart.isOpen()) chart.close();
  setWarp(1);
  gunCam = null;
  freeCam.enter(camera.position.clone());
  document.body.classList.add('ashore');
}
function leaveAshore() {
  if (!freeCam.isActive()) return;
  freeCam.exit();
  ocean.mesh.position.set(0, 0, 0);
  ocean.uniforms.uFogRange.value.set(3200, 6800);
  sky.setCenter(0, 0);
  document.body.classList.remove('ashore');
}
actAshoreBtn.addEventListener('click', enterAshore);
document.getElementById('ashore-back-btn').addEventListener('click', leaveAshore);

const menuSheet = document.getElementById('menu-sheet');
const menuBackdrop = document.getElementById('menu-backdrop');
const closeMenu = () => { menuSheet.classList.add('hidden'); menuBackdrop.classList.add('hidden'); };
document.getElementById('menu-btn').addEventListener('click', () => {
  menuSheet.classList.toggle('hidden'); menuBackdrop.classList.toggle('hidden');
});
document.getElementById('menu-close-btn').addEventListener('click', closeMenu);
menuBackdrop.addEventListener('click', closeMenu);
document.getElementById('menu-fleet-btn').addEventListener('click', () => { closeMenu(); logbook.open('fleet'); });

const musicStateEl = document.getElementById('menu-music-state');
const sfxStateEl = document.getElementById('menu-sfx-state');
document.getElementById('menu-music-btn').addEventListener('click', () => {
  sfx.init();
  const next = !sfx.isMusicOn();
  sfx.setMusicOn(next);
  musicStateEl.textContent = next ? 'ON' : 'OFF';
  musicStateEl.className = `mono ${next ? 'text-sage' : 'muted'}`;
});
document.getElementById('menu-sfx-btn').addEventListener('click', () => {
  sfx.init();
  const next = !sfx.isSfxOn();
  sfx.setSfxOn(next);
  sfxStateEl.textContent = next ? 'ON' : 'OFF';
  sfxStateEl.className = `mono ${next ? 'text-sage' : 'muted'}`;
});

document.getElementById('menu-tut-btn').addEventListener('click', () => {
  closeMenu();
  if (earthTheater.isActive()) { showToast('Choose "Tutorial" on the start screen (Menu → Theater) to replay it.'); return; }
  tutStep = 0; tutEnteredStep = -1; tutFlags.clear(); updateTutorial();
});
document.getElementById('menu-touch-btn').addEventListener('click', () => {
  touchPref = touchPref === 'auto' ? 'on' : touchPref === 'on' ? 'off' : 'auto';
  applyTouchMode();
});
document.getElementById('menu-reset-btn').addEventListener('click', () => {
  localStorage.removeItem(isPacific() ? voyage.mission.saveKey : SAVE_KEY);
  location.reload();
});

let toastTimer = null;
// Two messages in the same moment (a landfall and a rumour) used to wipe the first one out before
// it could be read. A new message now waits until the current one has been up for 2.5 s.
let toastShownAt = 0;
const toastQueue = [];
function showToast(msg) {
  const el = document.getElementById('toast-box');
  const now = performance.now();
  if (!el.classList.contains('hidden') && now - toastShownAt < 2500 && el.textContent !== msg) {
    if (!toastQueue.includes(msg)) toastQueue.push(msg);
    if (toastQueue.length > 3) toastQueue.shift();
    if (toastQueue.length === 1) setTimeout(flushToastQueue, 2500 - (now - toastShownAt));
    return;
  }
  el.textContent = msg;
  el.classList.remove('hidden');
  toastShownAt = now;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.add('hidden'), 4800);
}
function flushToastQueue() {
  const next = toastQueue.shift();
  if (next === undefined) return;
  toastShownAt = 0;
  showToast(next);
  if (toastQueue.length) setTimeout(flushToastQueue, 2500);
}

// ---- Tutorial: a guided first voyage (about 5–10 minutes) that teaches each instrument and why
// a navigator needs it. Each step advances itself when the player has done the thing. ----
const tutFlags = new Set();
function tutFlag(f) {
  if (!isTutorialActive()) return;
  tutFlags.add(f);
  checkTutorial();
}
function distToIsland(id) {
  const isl = ISLANDS.find((i) => i.id === id);
  const { dx, dz } = latLonDeltaToMeters(ship.state.lat, ship.state.lon, isl.lat, isl.lon);
  return Math.hypot(dx, dz);
}
const TUT_STEPS = [
  {
    key: 'sail',
    title: 'Make sail',
    holdNoon: true,
    touchText: 'Tap <b>Sail +</b> twice to set full sail, then steer by dragging in the bottom-left corner.',
    touchWhy: 'Sails are your engine: Sail + sets more canvas, Sail − takes it in. Take them all in to stop.',
    text: 'Press <kbd>W</kbd> twice to set full sail, then steer with <kbd>A</kbd>/<kbd>D</kbd>.',
    why: 'Sails are your engine: W sets more canvas, S takes it in. Furl them (S) to stop.',
    done: () => ship.state.sailIdx === 2 && ship.state.speedKnots > 2,
  },
  {
    key: 'noon',
    title: 'Find your latitude: the noon sight',
    touchText: 'Tap the sextant button (top right), then follow the steps at the top of the screen: <b>1</b> tap <b>Sun Shade</b>, <b>2</b> drag up or down on the lens until the Sun\'s lower edge touches the horizon line, <b>3</b> hold <b>Brace</b> and tap <b>Mark Sight</b>. Then plot it on the chart.',
    text: 'Press <kbd>E</kbd> for the sextant, then follow the steps at the top of the screen: <b>1</b> flip down the Sun Shade (<kbd>F</kbd>), <b>2</b> move the arm with <kbd>W</kbd>/<kbd>S</kbd> until the Sun\'s lower edge touches the horizon line, <b>3</b> hold <kbd>Space</kbd> to steady yourself and press <kbd>Enter</kbd>. Then plot it on the chart.',
    why: 'At local noon the Sun is at its highest. Its height, with the almanac\'s declination, gives your latitude exactly. Without the shade the Sun would blind you.',
    done: () => tutFlags.has('sight'),
    holdNoon: true,
    enter: () => { if (Math.abs(getLocalSolarHours(gmtHours, ship.state.lon) - 12) > 0.6) warpToLocalNoon(); },
  },
  {
    key: 'drift',
    title: 'See the drift',
    touchText: 'Open the chart (map button, top right). Compare "your best guess" (the dashed track) with the gold line you just plotted.',
    text: 'Open the chart with <kbd>Tab</kbd>. Compare "your best guess" (the dashed track) with the gold line you just plotted.',
    why: 'Hidden ocean currents carry the ship off course, and dead reckoning can\'t see them. Every fix snaps your reckoning back to the truth. That is why navigators took sights every day.',
    done: () => tutFlags.has('chart'),
  },
  {
    key: 'warp',
    title: 'Skip ahead in time',
    touchText: 'The crew has taken in sail so the ship waits for you. Voyages take days, so you can speed up time. Tap <b>WARP</b> (bottom right) until it reads <b>300×</b> and watch the day go by. Then tap <b>Warp to Noon</b> to jump straight to the next noon.',
    touchWhy: 'Speed up across open sea; go back to 1× near land and other ships. The game pauses the clock while an instrument or the chart is open, and slows down for you if a ship comes close.',
    text: 'The crew has taken in sail so the ship waits for you. Voyages take days, so you can speed up time with the warp buttons (bottom right) or the keys <kbd>1</kbd> normal, <kbd>2</kbd> 10×, <kbd>3</kbd> 60×, <kbd>4</kbd> 300×. Press <kbd>4</kbd> and watch the day go by. Then press <b>Warp to Noon</b> to jump straight to the next noon.',
    why: 'Speed up across open sea; go back to 1× near land and other ships. The game pauses the clock while an instrument or the chart is open, and slows down for you if a ship comes close. Warp to Noon and Warp to Stars jump to the next time for a sight.',
    done: () => tutFlags.has('fastwarp') && tutFlags.has('warpnoon'),
    // Heave to first, so the ship doesn't race off (or onto an island) while the clock runs fast
    enter: () => { ship.setSail(0); showToast('The crew takes in sail, so the ship waits here while you try the clock.'); },
  },
  {
    key: 'lunar',
    title: 'Find your longitude: a lunar distance',
    touchText: 'Tap <b>More → Lunar</b>. Drag on the lens (fine-tune with ±0.5′) until the Sun\'s edge just touches the Moon\'s bright edge, mark it, then Work the Lunar and plot it.',
    advanced: true,
    text: 'Press <kbd>M</kbd> for a lunar distance. Swing the Sun\'s image along the arc (<kbd>W</kbd>/<kbd>S</kbd>, fine with <kbd>A</kbd>/<kbd>D</kbd>) until its edge just touches the Moon\'s bright edge, mark it, then Work the Lunar and plot it.',
    why: 'Latitude is easy, longitude is hard: it needs the time at Greenwich. The Moon moves against the Sun like the hand of a clock, and the almanac tells you what Greenwich time each distance means. 1 hour of difference = 15° of longitude.',
    done: () => tutFlags.has('lunar'),
  },
  {
    key: 'voyage',
    title: 'Sail to Mount Solitude',
    touchText: 'Mount Solitude lies at 32.2° S, 172.3° E, to the north-east. Steer about 040° and tap <b>WARP</b> (bottom right) to speed up time. Check the chart on the way.',
    text: 'Mount Solitude lies at 32.2° S, 172.3° E, to the north-east. Steer about 040° and speed up time with <kbd>2</kbd> or <kbd>3</kbd> (<kbd>1</kbd> is normal speed). Check the chart [Tab] on the way.',
    why: 'This is the whole game: knowing where you are and where the island is, and steering between them. The rumoured position is a dotted circle on your chart.',
    done: () => distToIsland('mt-solitude') < 5200,
    enter: () => { if (timeWarp < 10) setWarp(10); },
  },
  {
    key: 'position',
    title: 'Where you think you are',
    touchText: 'You have sighted Mount Solitude. Open the chart: the island is drawn faintly where your reckoning says it is, which is not quite where it really is. Now tap <b>Warp to Noon</b>, take a noon sight with the sextant and plot it. Watch the island move into place.',
    text: 'You have sighted Mount Solitude. Open the chart (<kbd>Tab</kbd>): the island is drawn faintly where your reckoning says it is, which is not quite where it really is. Now press <b>Warp to Noon</b>, take a noon sight (<kbd>E</kbd>) and plot it. Watch the island move into place.',
    why: 'Navigators drew what they saw from where they THOUGHT they were, so any error in their position went into their charts too. A fix shows how far off you were, and everything you charted since your last fix shifts to match. On the real voyages, faint ink is guesswork and dark ink was charted after a fix.',
    done: () => tutFlags.has('posfix'),
    holdNoon: true,
    enter: () => {
      // Heave to beside the island, and make sure the reckoning is visibly off (north of the truth),
      // so the lesson has something to show. A noon sight (latitude) then puts it right.
      ship.setSail(0);
      const st = ship.state;
      if (st.drLat - st.lat < 0.45) st.drLat = st.lat + 0.5;
      st.drUncertaintyDeg = Math.max(st.drUncertaintyDeg, 0.6);
      const isl = ISLANDS.find((i) => i.id === 'mt-solitude');
      survey.removePoint('isl:mt-solitude');
      survey.addPoint('isl:mt-solitude', isl.lat, isl.lon, st);
      showToast('The crew heaves to off Mount Solitude, so the ship waits while you check your position.');
    },
  },
  {
    key: 'sound',
    title: 'Sound the approach',
    touchText: 'Tap WARP until it reads 1× and, as you close the island, tap <b>More → Lead Line</b> to sound the depth.',
    text: 'Slow down (<kbd>1</kbd> for normal time) and, as you close the island, cast the lead line with <kbd>L</kbd> to sound the depth.',
    why: 'Uncharted coasts hide reefs. The lead line measures depth in fathoms (6 ft each). Under about 5 fathoms you are in danger of running aground.',
    done: () => tutFlags.has('sound'),
    enter: () => setWarp(1),
  },
  {
    key: 'survey',
    title: 'Chart the island',
    touchText: 'Tap the spyglass button (top right), drag to aim at the peak and tap <b>Mark Bearing</b>. Sail along the coast and take a second bearing from somewhere else.',
    text: 'Press <kbd>Q</kbd> for the spyglass, centre the peak and press <kbd>Enter</kbd> to take a bearing. Sail along the coast and take a second bearing from somewhere else.',
    why: 'Two bearings from two places cross at the peak: that fixes it on the chart. Cook charted whole coastlines this way (a "running survey").',
    done: () => ISLANDS.find((i) => i.id === 'mt-solitude').charted,
  },
  {
    key: 'board',
    title: 'Board a bigger ship',
    touchText: 'The bark Endeavour is yours. Open the Logbook (book button, top right): the Fleet tab lists your ships. Take command of her.',
    text: 'The bark Endeavour is yours. Open the Logbook <kbd>J</kbd>: the Fleet tab lists your ships. Take command of her.',
    why: 'Bigger ships are faster, roll less (steadier sextant sights) and have a higher lookout, so you see more of the sea.',
    done: () => ship.getTierIndex() >= 1,
  },
  {
    key: 'chrono',
    title: 'A full fix with the chronometer',
    touchText: 'Charting the island earned you Kendall\'s K1 chronometer. Take another noon sight with the sextant: this time it gives latitude and longitude at once.',
    text: 'Charting the island earned you Kendall\'s K1 chronometer. Take another noon sight [E]: this time it gives latitude and longitude at once.',
    why: 'A clock that keeps Greenwich time at sea turns every noon sight into a full position. It replaced the lunar distance, which took hours of arithmetic.',
    done: () => tutFlags.has('chrono-fix'),
    holdNoon: true,
    enter: () => { if (Math.abs(getLocalSolarHours(gmtHours, ship.state.lon) - 12) > 0.6) showToast('Press "Warp to Noon" (or wait) for the next noon sight.'); },
  },
  {
    key: 'flagship',
    title: 'Take command of the Resolution',
    touchText: 'The flagship is ready. Open the Logbook (Fleet tab) and board her, then feel the difference at full sail.',
    text: 'The flagship is ready. Open the Logbook <kbd>J</kbd> (Fleet tab) and board her, then feel the difference at full sail.',
    why: 'You now have every tool Cook had. When she is yours you can sail the real oceans with Cook, Drake, Columbus or the Wager.',
    done: () => ship.getTierIndex() >= 2,
  },
];
let tutEnteredStep = -1;
// The lunar-distance lesson only runs in Advanced Mode
const tutStepSkipped = (st) => st.advanced && !advancedMode;
function isTutorialActive() { return !earthTheater.isActive() && tutStep < TUT_STEPS.length; }
function checkTutorial() {
  if (!started || !isTutorialActive()) return;
  let advanced = false;
  while (tutStep < TUT_STEPS.length && (tutStepSkipped(TUT_STEPS[tutStep]) || TUT_STEPS[tutStep].done())) { tutStep++; advanced = true; }
  progressContext.tutorialTier = tutFlags.has('chrono-fix') || tutStep >= TUT_STEPS.length - 1 ? 2 : 0;
  if (advanced) {
    sfx.playShipBell(tutStep >= TUT_STEPS.length);
    if (tutStep >= TUT_STEPS.length) openTutorialDone();
    updateTutorial();
    saveProgress();
  }
}
// Tutorial: each control appears only once a lesson introduces it (data-tut-from="<step key>")
function applyTutorialReveal() {
  const inTut = isTutorialActive();
  document.querySelectorAll('[data-tut-from]').forEach((el) => {
    const k = el.dataset.tutFrom;
    const idx = k === 'never' ? Infinity : TUT_STEPS.findIndex((st) => st.key === k);
    el.classList.toggle('tut-locked', inTut && tutStep < idx);
  });
}
function updateTutorial() {
  applyTutorialReveal();
  const hud = document.getElementById('tut-hud');
  const pips = hud.querySelectorAll('.tut-pip');
  if (isPacific() && voyage.mission.free) {
    hud.classList.remove('hidden');
    pips.forEach((p) => p.classList.add('hidden'));
    document.getElementById('tut-skip-btn').classList.add('hidden');
    document.getElementById('tut-step').textContent = `FREE SAIL · ${voyage.rumorsFound.size}/${RUMORS.length} RUMOURS FOUND`;
    document.getElementById('tut-title').textContent = 'Sail anywhere';
    document.getElementById('tut-text').innerHTML = `No orders: chart any coast you like, or chase a rumoured island (dotted circles on the chart).<span class="tut-why">${isTouchUI() ? 'The Chart' : 'The Chart (<kbd>Tab</kbd>)'} can show the modern map, and its Eraser rubs out your own coast.</span>`;
    return;
  }
  if (isPacific()) {
    // Voyage orders card: the mission's next landfall
    const next = nextLandfall();
    const total = LF().length;
    const label = voyage.mission.label;
    hud.classList.remove('hidden');
    pips.forEach((p) => p.classList.add('hidden'));
    document.getElementById('tut-skip-btn').classList.add('hidden');
    document.getElementById('tut-step').textContent = next
      ? `${label} · LANDFALL ${voyage.found.size + 1}/${total}${voyage.mission.id === 'cook' ? ` · VOYAGE ${next.voyage}` : ` · ${next.year}`}`
      : `${label} · ALL ${total} LANDFALLS`;
    document.getElementById('tut-title').textContent = next ? next.name : 'Mission complete';
    document.getElementById('tut-text').innerHTML = next
      ? `${next.clue}<span class="tut-why">Sail close to it to make landfall. ${isTouchUI() ? 'The Chart' : 'The Chart (<kbd>Tab</kbd>)'} shows where you are.</span>`
      : 'Every landfall is on your chart. Chase the rumoured islands (dotted circles on the chart) and keep surveying coastlines.';
    return;
  }
  pips.forEach((p) => p.classList.add('hidden'));
  document.getElementById('tut-skip-btn').classList.remove('hidden');
  if (!isTutorialActive()) { hud.classList.add('hidden'); return; }
  hud.classList.remove('hidden');
  const step = TUT_STEPS[tutStep];
  if (tutEnteredStep !== tutStep) { tutEnteredStep = tutStep; hud.classList.add('expanded'); if (started) step.enter?.(); }
  const shown = TUT_STEPS.filter((st) => !tutStepSkipped(st));
  document.getElementById('tut-step').textContent = `TUTORIAL · STEP ${shown.indexOf(step) + 1} OF ${shown.length}`;
  document.getElementById('tut-title').textContent = step.title;
  const touch = isTouchUI();
  document.getElementById('tut-text').innerHTML = `${(touch && step.touchText) || step.text}<span class="tut-why">Why: ${(touch && step.touchWhy) || step.why}</span>`;
}
document.getElementById('tut-skip-btn').addEventListener('click', () => { tutStep = TUT_STEPS.length; updateTutorial(); saveProgress(); openTutorialDone(); });

// End of the tutorial: say so plainly and offer the real voyages
const tutDoneEl = document.getElementById('tut-done');
function openTutorialDone() {
  setWarp(1);
  tutDoneEl.classList.remove('hidden');
}
function closeTutorialDone() { tutDoneEl.classList.add('hidden'); }
tutDoneEl.querySelectorAll('[data-mission-theater]').forEach((b) => b.addEventListener('click', async () => {
  closeTutorialDone();
  saveProgress();
  theaterSelect.value = b.dataset.missionTheater;
  await activateTheaterById(b.dataset.missionTheater);
}));
document.getElementById('tut-done-stay').addEventListener('click', closeTutorialDone);

function isAutoSurveyUnlocked() {
  if (earthTheater.isActive()) return true; // Follow Coast is always offered near land (Nathan, Dec 2026)
  return ISLANDS.filter((i) => i.charted).length >= 2;
}
function isAutoSoundUnlocked() { return manualSoundingsDone >= 3; }

function updateProgressionUI() {
  const chrono = isChronometerUnlocked();
  const alm = formatAlmanacDate(dayOfYear);
  document.getElementById('ro-gmt-label').textContent = chrono ? 'GREENWICH' : 'GREENWICH ≈';
  document.getElementById('ro-almanac').textContent = alm.dateStr;
  document.getElementById('menu-season-state').textContent = `${alm.dateStr} (${alm.decStr})`;
  document.getElementById('menu-chrono-state').textContent = chrono ? 'K1 Chronometer' : 'Sandglass (Drifts)';
  document.getElementById('menu-vessel-state').textContent = shipNameFor(ship.getTierIndex());
  document.getElementById('menu-autoplot-state').textContent = manualPlotsDone >= 2 ? 'UNLOCKED' : `${manualPlotsDone} / 2 plots`;
  document.getElementById('menu-autosurvey-state').textContent = isAutoSurveyUnlocked()
    ? 'UNLOCKED'
    : earthTheater.isActive() ? `${manualBearingsDone} / 2 bearings` : 'Chart 1 isle';
  document.getElementById('menu-autosound-state').textContent = isAutoSoundUnlocked() ? 'UNLOCKED' : `${manualSoundingsDone} / 3 soundings`;
  document.getElementById('menu-autotrim-state').textContent = ship.state.autoTrim ? 'Mr. Gore (auto)' : 'You (Z/C)';
}

document.getElementById('start-btn').addEventListener('click', () => {
  sfx.init();
  sfx.playShipBell(true);
  started = true;
  document.getElementById('start-overlay').classList.add('hidden');
  document.getElementById('hud-root').classList.remove('hidden');
  updateTutorial();
  updateProgressionUI();
  logbook.refreshCounts();
  if (missionIntroPending && isPacific() && !voyage.found.size) {
    missionIntroPending = false;
    missionIntroEl.classList.remove('hidden');
  } else {
    showToast(isTouchUI() ? 'Fair winds! Tap Sail + to raise sails.' : 'Fair winds! Press W to raise sails.');
  }
});

const roSpeed = document.getElementById('ro-speed');
const roHdg = document.getElementById('ro-hdg');
const roClock = document.getElementById('ro-clock');
const roGmt = document.getElementById('ro-gmt');
const roFoundLabel = document.getElementById('ro-found-label');
const roFound = document.getElementById('ro-found');
const hintSail = document.getElementById('hint-sail');
const windArrow = document.getElementById('wind-arrow');
const windLabel = document.getElementById('wind-label');
const statusPill = document.getElementById('status-pill');
const actNoonBtn = document.getElementById('act-noon-btn');
const actNightBtn = document.getElementById('act-night-btn');
const roWater = document.getElementById('ro-water');
const roFood = document.getElementById('ro-food');
const roCitrus = document.getElementById('ro-citrus');
const roHealth = document.getElementById('ro-health');
const roAshore = document.getElementById('ro-ashore');
const trimBand = document.getElementById('ro-trim-band');
const trimMark = document.getElementById('ro-trim-mark');

let lastTime = performance.now();
let tutCheckAccum = 0;
let saveAccum = 0;
let lastSky = sky.update(ship.state.lat, ship.state.lon, gmtHours, dayOfYear);

loadSave();
applyTouchMode();
setAdvancedMode(advancedMode);

// Resume the Pacific voyage if that is where the player was last
try {
  const lastId = localStorage.getItem(LAST_THEATER_KEY);
  if (missionForTheater(lastId)) {
    theaterSelect.value = lastId;
    activateTheaterById(lastId).then((ok) => {
      if (!ok) return;
      const note = document.getElementById('start-save-note');
      note.textContent = voyage.mission.free
        ? `Resuming Free Sail · ${shipNameFor(ship.getTierIndex())} · ${voyage.rumorsFound.size}/${RUMORS.length} rumours found.`
        : `Resuming ${voyage.mission.theater.title} · ${shipNameFor(ship.getTierIndex())} · ${voyage.found.size}/${LF().length} landfalls.`;
      note.classList.remove('hidden');
    });
  }
} catch { /* ignore */ }

function animate(now) {
  requestAnimationFrame(animate);
  const dtReal = Math.min(0.05, (now - lastTime) / 1000);
  lastTime = now;

  const paused = !started || chart.isOpen() || logbook.isOpen() || isMissionIntroOpen() || isVoyagePickerOpen() || freeCam.isActive();
  const sextantClockMult = sextant.getNoonTrackMultiplier(lastSky.sun);
  const simMult = paused ? 0 : (sextant.isActive() ? sextantClockMult : lunar.isActive() ? 1 : timeWarp);
  const dtSim = dtReal * simMult;

  waveTime += dtReal * (timeWarp > 1 && !paused ? 1.8 : 1.0);
  gmtHours += dtSim / 120;
  // Tutorial noon sights: the Sun waits at its peak until the learner has taken the sight
  const holdNoon = started && isTutorialActive() && !!TUT_STEPS[tutStep]?.holdNoon;
  if (holdNoon) {
    const local = getLocalSolarHours(gmtHours, ship.state.lon);
    if (local > 11.98 && local < 13) gmtHours -= local - 11.98;
  }
  sextant.setNoonHeld(holdNoon);
  if (gmtHours >= 24) {
    gmtHours -= 24;
    dayOfYear = (dayOfYear % 365) + 1;
    updateProgressionUI();
  }

  if (!isChronometerUnlocked() && dtSim > 0) {
    sandglassDriftHours = (sandglassDriftHours + dtSim * 0.00018) % 24;
  }

  // Instruments read the keys first; steering only gets them when no instrument is up.
  // (The sextant used to be skipped while an autopilot task was running, so W/S did nothing.)
  let steer = joySteer;
  const instrumentUp = sextant.isActive() || spyglass.isActive() || lunar.isActive();
  if (autoTask && !paused) {
    steer = autoSteerFn();
  } else if (!paused && !instrumentUp) {
    if (keys['a'] || keys['arrowleft']) steer -= 1;
    if (keys['d'] || keys['arrowright']) steer += 1;
  }
  if (sextant.isActive()) {
    if (keys['w'] || keys['arrowup']) sextant.adjustAngle(dtReal * 10);
    if (keys['s'] || keys['arrowdown']) sextant.adjustAngle(-dtReal * 10);
  } else if (spyglass.isActive()) {
    let panYaw = joySteer * 0.45 * dtReal;
    let panPitch = 0;
    if (keys['a'] || keys['arrowleft']) panYaw -= 0.45 * dtReal;
    if (keys['d'] || keys['arrowright']) panYaw += 0.45 * dtReal;
    if (keys['w'] || keys['arrowup']) panPitch += 0.25 * dtReal;
    if (keys['s'] || keys['arrowdown']) panPitch -= 0.25 * dtReal;
    if (panYaw || panPitch) spyglass.pan(panYaw, panPitch);
  }

  const tier = ship.getTier();
  const { wind } = ship.update(
    paused ? 0 : dtReal,
    (sextant.isActive() || spyglass.isActive() || lunar.isActive()) ? 0 : dtSim,
    waveTime,
    gmtHours,
    steer,
    !!autoTask
  );

  if (autoTask && !paused && !sextant.isActive() && !spyglass.isActive()) tickAutoTask(dtSim);
  updateGrounded(dtReal, paused);
  if (!paused) {
    simClock += dtSim;
    guns.update(dtReal, dtSim, gmtHours, { allowSpawn: started && earthTheater.isActive() && !isTutorialActive() });
    const en = guns.getEnemy();
    if (en) {
      const { dx, dz } = latLonDeltaToMeters(en.lat, en.lon, ship.state.lat, ship.state.lon);
      const d = Math.hypot(dx, dz);
      const fleeing = autoTask?.mode === 'flee';
      if (d < 6000 && autoTask && !fleeing) stopAutoTask('A strange sail! Autopilot disengaged.');
      if (d < 3500 && timeWarp > 1 && en.mode !== 'struck' && !fleeing) { setWarp(1); if (!combatWarned) { combatWarned = true; showToast(`The ${en.name} is closing. Time slowed so you can fight or run: your guns [G] fire from the beam, or press Run For It [R] to escape with time sped up.`); } }
    } else combatWarned = false;
    // Carpenters patch the hull at anchor near land (about 10% a game hour)
    if ((ship.state.hull ?? 100) < 100 && ship.state.sailIdx === 0 && ship.state.speedKnots < 1.2 && (earthTheater.isActive() ? nearCoast : isAtAnchorNearLand()) && dtSim > 0) {
      ship.state.hull = Math.min(100, ship.state.hull + dtSim / 12);
    }
    hullUiAccum += dtReal;
    if (hullUiAccum > 0.5) { hullUiAccum = 0; updateHullUI(); }
  }

  if (lunar.isActive()) {
    if (keys['w'] || keys['arrowup']) lunar.adjust(dtReal * 1.2);
    if (keys['s'] || keys['arrowdown']) lunar.adjust(-dtReal * 1.2);
    if (keys['d'] || keys['arrowright']) lunar.adjust(dtReal * 0.04);
    if (keys['a'] || keys['arrowleft']) lunar.adjust(-dtReal * 0.04);
    lunar.update(dtReal, waveTime, lunarContext());
  }


  if (advancedMode && started && !paused) {
    ashore = isAtAnchorNearLand() && simClock > tradeBanUntil;
    const msg = expedition.update(dtSim, { ashore, tropical: Math.abs(ship.state.lat) < 28 });
    if (msg) showToast(msg);
    ship.state.crewEff = expedition.crewEff();
    // A weak crew can't handle full sail
    if (expedition.state.health < 0.35 && ship.state.sailIdx === 2) {
      ship.setSail(1);
      showToast('The crew is too weak to set full sail. Find fresh water and fruit ashore.');
    }
  }

  // Storms: move them on, tell the player when one arrives or clears, and grey the sky
  {
    const st = ship.state;
    const ev = storms.update(dtSim, st.lat, st.lon, isPacific() && started && !voyage.pendingStart);
    const kind = storms.kindName();
    if (ev === 'warn') showToast(`The glass is falling: a ${kind} is coming. Take a sight now if you can; you won't see the sky in it.`);
    if (ev === 'start') {
      setWarp(1);
      stormWarpNoted = false;
      showToast(`Storm coming, the sky is clouding over! The ${kind} will push you off course, and your reckoning can't tell. You can still speed up time, up to ${WARP_STEPS[2]}×.`);
    }
    if (ev === 'clear') {
      setWarp(1);
      showToast('Skies clearing: take a sight to find out where the storm has blown you.');
    }
    stormOvercast = isPacific() ? storms.overcastAt(st.lat, st.lon) : 0;
    // Your reckoning grows less sure while the gale throws the ship about
    if (stormOvercast > 0) st.drUncertaintyDeg = Math.min(1.8, st.drUncertaintyDeg + dtSim * 0.0004 * stormOvercast);
    if (stormOvercast > 0.5 && sextant.isActive()) sextant.close();
    rain.update(dtReal, stormOvercast);
    const lerp = (a, b, t) => a + (b - a) * t;
    scene.fog.near = lerp(7000, 900, stormOvercast);
    scene.fog.far = lerp(40000, 9000, stormOvercast);
    if (!freeCam.isActive()) ocean.uniforms.uFogRange.value.set(lerp(3200, 700, stormOvercast), lerp(6800, 3600, stormOvercast));
  }
  season.day = dayOfYear; // the monsoons follow the calendar
  lastSky = sky.update(ship.state.lat, ship.state.lon, gmtHours, dayOfYear, stormOvercast);
  ocean.update(waveTime, ship.state.worldOffsetX, ship.state.worldOffsetZ, lastSky.sun.dir, lastSky.colors);
  scene.fog.color.copy(lastSky.colors.horizon);

  // In a storm the lookout sees far less
  const lookout = tier.fogRadiusDeg * (1 - 0.55 * stormOvercast);
  revealFog(fogGrid, ship.state.lat, ship.state.lon, lookout);
  if (!voyage.pendingStart) survey.observe(ship.state, lookout);
  nearbyUnchartedIsland = null;
  nearbyUnsoundedIsland = null;

  const useRealEarth = earthTheater.isActive();
  if (useRealEarth) {
    if (freeCam.isActive()) {
      const f = freeCam.getFocusLatLon();
      earthTheater.updateTerrainAroundShip(ship.state.lat, ship.state.lon, f.lat, f.lon);
    } else earthTheater.updateTerrainAroundShip(ship.state.lat, ship.state.lon);
    realSettlements.update(ship.state.lat, ship.state.lon, tier.spyglassRange);
    ice.update(ship.state.lat, ship.state.lon);
    for (const { mesh } of islandMeshes) mesh.visible = false;
    coastCheckAccum += dtReal;
    if (coastCheckAccum > 0.5) {
      coastCheckAccum = 0;
      nearCoast = false;
      for (let k = 0; k < 8 && !nearCoast; k++) {
        if (earthTheater.raycastLandAlongBearing(ship.state.lat, ship.state.lon, (k / 8) * Math.PI * 2, 5000, 100, 50)) nearCoast = true;
      }
    }
    surveyAt(ship.state.lat, ship.state.lon, 0.3);
    checkVoyageProgress();
  } else {
    ice.update(0, 0);
    for (const { isl, mesh } of islandMeshes) {
      const { dx, dz } = latLonDeltaToMeters(isl.lat, isl.lon, ship.state.lat, ship.state.lon);
      mesh.position.set(dx, 0, dz);
      const dist = Math.hypot(dx, dz);
      mesh.visible = dist < tier.spyglassRange;

      if (!isl.charted && dist < 5400) nearbyUnchartedIsland = isl;
      if (!isl.reefsMapped && dist < 3400) nearbyUnsoundedIsland = isl;
    }
  }

  tutCheckAccum += dtReal;
  if (tutCheckAccum > 0.4) { tutCheckAccum = 0; checkTutorial(); }

  const inFirstPersonOptic = sextant.isActive() || spyglass.isActive() || lunar.isActive();
  ship.root.visible = !inFirstPersonOptic;

  sfx.updateEnvironment(ship.state.speedKnots, wind.knots, inFirstPersonOptic, chart.isOpen() || logbook.isOpen());

  const targetFov = spyglass.isActive() ? spyglass.getFov() : 56;
  if (Math.abs(camera.fov - targetFov) > 0.05) {
    camera.fov = targetFov;
    camera.updateProjectionMatrix();
  }

  if (lunar.isActive()) {
    const azRad = lastSky.moon.azDeg * DEG2RAD;
    const altRad = THREE.MathUtils.clamp(lastSky.moon.altDeg, 0, 60) * DEG2RAD;
    camera.position.set(0, ship.root.position.y + 6.5, 0);
    camera.lookAt(Math.sin(azRad) * 1000, ship.root.position.y + 6.5 + Math.tan(altRad) * 1000 * 0.6, -Math.cos(azRad) * 1000);
  } else if (sextant.isActive()) {
    const isNight = lastSky.sun.altDeg < -2;
    const targetAz = isNight ? lastSky.sun.poleStar.azDeg : lastSky.sun.azDeg;
    const azRad = targetAz * DEG2RAD;
    camera.position.set(0, ship.root.position.y + 6.5, 0);
    camera.lookAt(Math.sin(azRad) * 1000, ship.root.position.y + 6.5, -Math.cos(azRad) * 1000);
    sextant.update(dtReal, waveTime, ship.state, lastSky.sun, gmtHours);
  } else if (spyglass.isActive()) {
    spyglass.update(camera, ship.state, lastSky.sun, tier.spyglassRange);
  } else if (freeCam.isActive()) {
    const p = freeCam.update(dtReal, keys);
    // The sea plane (14 km) and sky dome (11 km) are built around the ship: bring them along.
    ocean.mesh.position.set(p.x, 0, p.z);
    ocean.uniforms.uFogRange.value.set(9000, 32000); // you can see much further from up high
    ocean.update(waveTime, ship.state.worldOffsetX + p.x, ship.state.worldOffsetZ + p.z, lastSky.sun.dir, lastSky.colors);
    sky.setCenter(p.x, p.z);
  } else {
    if (gunCam) {
      const goal = performance.now() < gunCam.until ? gunCam.target : gunCam.back;
      const d = Math.atan2(Math.sin(goal - camYaw), Math.cos(goal - camYaw));
      camYaw += d * Math.min(1, dtReal * 3.5);
      if (performance.now() >= gunCam.until && Math.abs(d) < 0.01) { camYaw = gunCam.back; gunCam = null; }
    }
    const totalYaw = -ship.state.heading + camYaw;
    const cx = Math.sin(totalYaw) * Math.cos(camPitch) * camDist;
    const cy = Math.sin(camPitch) * camDist + 4;
    const cz = Math.cos(totalYaw) * Math.cos(camPitch) * camDist;
    camera.position.set(cx, ship.root.position.y + cy, cz);
    camera.lookAt(0, ship.root.position.y + 4.5, 0);
  }

  if (started) {
    const hdgDeg = Math.round(((ship.state.heading * RAD2DEG) % 360 + 360) % 360);
    const localH = lastSky.sun.localHours;
    const isNight = lastSky.sun.altDeg < -2;
    const displayedGmt = isChronometerUnlocked() ? gmtHours : (gmtHours + sandglassDriftHours) % 24;

    roSpeed.textContent = `${ship.state.speedKnots < 0.3 ? '0.0' : ship.state.speedKnots.toFixed(1)} kt`;
    if (advancedMode) {
      const es = expedition.state;
      roWater.textContent = `${Math.ceil(es.water)} d`;
      roFood.textContent = `${Math.ceil(es.food)} d`;
      roCitrus.textContent = `${Math.ceil(es.citrus)} d`;
      roHealth.textContent = `${Math.round(es.health * 100)}%`;
      roWater.classList.toggle('text-coral', es.water < 8);
      roCitrus.classList.toggle('text-coral', es.citrus <= 0);
      roHealth.classList.toggle('text-coral', es.health < 0.6);
      roAshore.classList.toggle('hidden', !ashore);
      const toPct = (r) => `${(r / 0.75) * 100}%`;
      const band = 0.14;
      trimBand.style.left = toPct(Math.max(0, ship.state.trimOptimal - band));
      trimBand.style.width = toPct(Math.min(0.75, ship.state.trimOptimal + band) - Math.max(0, ship.state.trimOptimal - band));
      trimMark.style.left = `calc(${toPct(ship.state.yardTrim)} - 1px)`;
    }
    roHdg.textContent = `${String(hdgDeg).padStart(3, '0')}°`;
    roClock.textContent = formatClock(localH);
    roGmt.textContent = formatClock(displayedGmt);
    hintSail.textContent = SAIL_STATES[ship.state.sailIdx].name;

    if (isPacific() && voyage.mission.free) {
      roFoundLabel.textContent = 'RUMOURS FOUND';
      roFound.textContent = `${voyage.rumorsFound.size}/${RUMORS.length}`;
    } else if (isPacific()) {
      roFoundLabel.textContent = 'LANDFALLS';
      roFound.textContent = `${voyage.found.size}/${LF().length}`;
    } else if (useRealEarth) {
      roFoundLabel.textContent = 'SURVEYED';
      roFound.textContent = `${getFogPercent(fogGrid)}%`;
    } else {
      roFoundLabel.textContent = 'ISLANDS CHARTED';
      const chartedCount = ISLANDS.filter((i) => i.charted).length;
      roFound.textContent = `${chartedCount}/${ISLANDS.length}`;
    }

    const windDeg = Math.round(((wind.dirTo * RAD2DEG) % 360 + 360) % 360);
    windArrow.style.transform = `rotate(${windDeg}deg)`;
    windLabel.textContent = `WIND ${Math.round(wind.knots)} kt`;

    const nearNoon = Math.abs(localH - 12) < 0.75;
    statusPill.textContent = autoTask
      ? (autoTask.mode === 'flee' ? 'RUNNING BEFORE THE ENEMY' : autoTask.coast && autoTask.mode === 'survey' ? 'FOLLOWING THE COAST' : 'SURVEY AUTOPILOT')
      : advancedMode && ship.state.inIrons && ship.state.sailIdx > 0
        ? 'IN IRONS · BEAR AWAY'
      : advancedMode && ship.state.overpressed
        ? 'OVERPRESSED · REEF [S]'
      : advancedMode && ashore
        ? 'AT ANCHOR · BOATS ASHORE'
      : nearNoon
        ? 'NOON: TIME FOR A SUN SIGHT'
        : isNight
          ? 'NIGHT: TIME FOR A STAR SIGHT'
          : timeWarp > 1 ? `WARP ×${timeWarp}` : shipNameFor(ship.getTierIndex()).toUpperCase();

    actHarborBtn.classList.toggle('hidden', !!storyShip() || !isNearPortEndeavour() || !SHIP_TIERS.some((t, i) => i > ship.getTierIndex() && t.isUnlocked(ISLANDS)) || inFirstPersonOptic || chart.isOpen() || !!autoTask);
    actNoonBtn.classList.toggle('hidden', nearNoon || inFirstPersonOptic || chart.isOpen() || !!autoTask);
    actNightBtn.classList.toggle('hidden', isNight || inFirstPersonOptic || chart.isOpen() || !!autoTask);

    const surveyTarget = useRealEarth ? nearCoast : !!nearbyUnchartedIsland;
    const soundTarget = useRealEarth ? nearCoast : !!nearbyUnsoundedIsland;
    const showAutoSurvey = !autoTask && !inFirstPersonOptic && isAutoSurveyUnlocked() && surveyTarget;
    actAutoSurveyBtn.classList.toggle('hidden', !showAutoSurvey);
    if (showAutoSurvey) actAutoSurveyBtn.textContent = useRealEarth ? '◀ Follow Coast: Land on Left' : `Auto-Survey ${nearbyUnchartedIsland.name}`;
    actFollowRightBtn.classList.toggle('hidden', !(showAutoSurvey && useRealEarth));

    document.getElementById('act-gun-btn').classList.toggle('hidden', ship.isBoat());
    {
      const en = guns.getEnemy();
      const enD = en ? Math.hypot(...Object.values(latLonDeltaToMeters(en.lat, en.lon, ship.state.lat, ship.state.lon))) : Infinity;
      actRunBtn.classList.toggle('hidden', !(en && en.mode !== 'struck' && enD < 12000 && autoTask?.mode !== 'flee' && !inFirstPersonOptic));
    }
    actAshoreBtn.classList.toggle('hidden', !(useRealEarth && nearCoast && !autoTask && !inFirstPersonOptic && !chart.isOpen()));

    const showAutoSound = !autoTask && !inFirstPersonOptic && isAutoSoundUnlocked() && soundTarget;
    actAutoSoundBtn.classList.toggle('hidden', !showAutoSound);
    if (showAutoSound) actAutoSoundBtn.textContent = useRealEarth ? 'Auto-Sound Coast' : `Auto-Sound ${nearbyUnsoundedIsland.name}`;

    chart.render(ship.state, fogGrid, gmtHours, lastSky.sun.decDeg);
    minimapAccum += dtReal;
    if (minimapAccum > 0.1 && minimapEl.offsetParent !== null) {
      minimapAccum = 0;
      chart.renderMini(minimapCanvas, ship.state, fogGrid, MINIMAP_ZOOMS[minimapZoomIdx]);
    }

    saveAccum += dtReal;
    if (saveAccum > 12) { saveAccum = 0; saveProgress(); }
  }

  renderer.render(scene, camera);
}

window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});

requestAnimationFrame(animate);
// Small hook for automated testing in a headless browser
window.__meridian = { survey, storms, followCoast(side = -1) { startAutoTask("survey", null, side); }, getTrack: () => ship.state.drTrack, save: () => saveProgress(), testFix(lat, lon = null) { const b = { lat: ship.state.drLat, lon: ship.state.drLon }; ship.applyCelestialFix(lat, lon); chart.addPlottedFix(lat, lon, 'test'); noteFix(b, typeof lon === 'number'); }, setForceCompare(v) { forceCompare = !!v; chart.syncCompareBtn(); }, getSun: () => lastSky.sun, getAutoTask: () => autoTask, getWarpNow: () => timeWarp, ship, guns, chart, getCamYaw: () => camYaw, setCamYaw(v) { camYaw = v; gunCam = null; }, spyglass, getWarp: () => timeWarp, getTutStep: () => tutStep, expedition, earthTheater, realSettlements, getTime: () => ({ gmtHours, dayOfYear }), getFogGrid: () => fogGrid, markFound(id) { const lf = LF().find((l) => l.id === id); if (lf) markLandfallFound(lf, "test"); }, setTime(g, d) { gmtHours = g; if (d) dayOfYear = d; } };
window.__meridianReady = true;
