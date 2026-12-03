import * as THREE from 'three';
import { createSoundEngine } from './audio.js';
import {
  ISLANDS, DEG2RAD, RAD2DEG, latLonDeltaToMeters,
  sampleDepthFathoms, intersectBearingRays, setTheaterBounds,
  createFogGrid, revealFog, getFogPercent, buildIslandMesh,
  registerUploadedGlbFiles, hasSharedColormap,
} from './world.js';
import { createEarthTheater } from './earth_theater.js';
import { createOcean } from './ocean.js';
import { createSky, getLocalSolarHours, formatAlmanacDate } from './sky.js';
import { createShip, SAIL_STATES, SHIP_TIERS } from './ship.js';
import { createSextant, formatClock } from './sextant.js';
import { createSpyglass } from './spyglass.js';
import { createChart } from './chart.js';
import { createLogbook } from './logbook.js';

const SAVE_KEY = 'meridian_sail_m4_v1';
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
const camera = new THREE.PerspectiveCamera(56, window.innerWidth / window.innerHeight, 0.5, 16000);

const sky = createSky(scene);
const ocean = createOcean();
scene.add(ocean.mesh);

const earthTheater = createEarthTheater(scene);

const ship = createShip(scene, {
  sfx,
  earthTheater,
  onShoalContact() {
    if (timeWarp > 1) setWarp(1);
    showToast('Shoals! Cast Lead Line [L] to check fathoms.');
  },
});

const islandMeshes = ISLANDS.map((isl) => {
  const m = buildIslandMesh(isl);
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

function isChronometerUnlocked() {
  // Always unlocked in real-world NASA theaters or after charting 1 new island
  return earthTheater.isActive() || ISLANDS.filter((i) => i.charted).length >= 2;
}

function isNearPortEndeavour() {
  if (earthTheater.isActive()) return true; // Can switch fleet anytime in real-world theaters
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
const GEBCO_PRESETS = {
  'gebco-nz': {
    id: 'gebco-nz',
    title: 'Aotearoa / New Zealand (1769)',
    minLat: -47.5, maxLat: -34.0,
    minLon: 166.0, maxLon: 179.0,
    startLat: -38.75, startLon: 178.15, // Off Poverty Bay / Young Nick's Head
  },
  'gebco-tahiti': {
    id: 'gebco-tahiti',
    title: 'Society Islands & Tahiti (1769)',
    minLat: -19.0, maxLat: -15.5,
    minLon: 207.5, maxLon: 212.5,
    startLat: -17.45, startLon: 210.55, // Off Matavai Bay, Tahiti
  },
  'gebco-hawaii': {
    id: 'gebco-hawaii',
    title: 'Hawaiian Archipelago (1778)',
    minLat: 18.5, maxLat: 22.8,
    minLon: 199.5, maxLon: 205.5,
    startLat: 19.65, startLon: 203.90, // Off Kealakekua Bay, Hawaii
  },
};

async function activateTheaterById(id) {
  stopAutoTask();
  chart.clearAll();
  if (id === 'fictional') {
    earthTheater.clear();
    setTheaterBounds(null);
    fogGrid = createFogGrid(ISLANDS[0].lat, ISLANDS[0].lon);
    ship.resetPosition(-34.28, 170.05, 0.65);
    document.getElementById('chart-theater-tag').textContent = 'NAUTICAL CHART · SOUTH PACIFIC THEATER';
    document.getElementById('menu-theater-state').textContent = 'South Pacific';
  } else if (GEBCO_PRESETS[id]) {
    const preset = GEBCO_PRESETS[id];
    const ok = await earthTheater.loadGlobalPng(GEBCO_PNG_URL, preset);
    if (!ok) {
      showToast(`Could not load ${GEBCO_PNG_URL}`);
      return false;
    }
    const m = earthTheater.getManifest();
    setTheaterBounds(m);
    fogGrid = createFogGrid(m.startLat, m.startLon);
    ship.resetPosition(m.startLat, m.startLon, 0.0);
    gmtHours = (((11.7 - m.startLon / 15) % 24) + 24) % 24;
    document.getElementById('chart-theater-tag').textContent = `NAUTICAL CHART · ${m.title.toUpperCase()}`;
    document.getElementById('menu-theater-state').textContent = m.title.slice(0, 18);
    showToast(`Loaded ${m.title}!`);
  } else {
    const ok = await earthTheater.loadFromUrl(`./assets/theaters/${id}`);
    if (!ok) {
      showToast(`Could not load ./assets/theaters/${id}/`);
      return false;
    }
    const m = earthTheater.getManifest();
    setTheaterBounds(m);
    fogGrid = createFogGrid(m.startLat, m.startLon);
    ship.resetPosition(m.startLat, m.startLon, 0.0);
    gmtHours = (((11.7 - m.startLon / 15) % 24) + 24) % 24;
    document.getElementById('chart-theater-tag').textContent = `NAUTICAL CHART · ${m.title.toUpperCase()}`;
    document.getElementById('menu-theater-state').textContent = m.title.slice(0, 18);
    showToast(`Loaded ${m.title}!`);
  }
  updateProgressionUI();
  logbook.refreshCounts();
  return true;
}

theaterSelect.addEventListener('change', () => activateTheaterById(theaterSelect.value));
document.getElementById('load-theater-btn').addEventListener('click', () => theaterFolderInput.click());
theaterFolderInput.addEventListener('change', async () => {
  const ok = await earthTheater.loadFromFiles(theaterFolderInput.files);
  if (!ok) {
    showToast('Select a theater folder containing theater.json and heightmap_16bit.png');
    return;
  }
  const m = earthTheater.getManifest();
  setTheaterBounds(m);
  chart.clearAll();
  fogGrid = createFogGrid(m.startLat, m.startLon);
  ship.resetPosition(m.startLat, m.startLon, 0.0);
  gmtHours = (((11.7 - m.startLon / 15) % 24) + 24) % 24;
  const opt = document.createElement('option');
  opt.value = m.id;
  opt.textContent = m.title;
  theaterSelect.appendChild(opt);
  theaterSelect.value = m.id;
  document.getElementById('chart-theater-tag').textContent = `NAUTICAL CHART · ${m.title.toUpperCase()}`;
  document.getElementById('menu-theater-state').textContent = m.title.slice(0, 18);
  updateProgressionUI();
  logbook.refreshCounts();
  showToast(`Loaded real-world theater: ${m.title}!`);
});

document.getElementById('menu-theater-btn').addEventListener('click', async () => {
  const opts = ['fictional', ...Object.keys(GEBCO_PRESETS), ...availableTheaters.map((t) => t.id)];
  const curIdx = opts.indexOf(theaterSelect.value);
  const nextId = opts[(curIdx + 1) % opts.length];
  theaterSelect.value = nextId;
  await activateTheaterById(nextId);
});

document.getElementById('menu-season-btn').addEventListener('click', () => {
  dayOfYear = ((dayOfYear + 30 - 1) % 365) + 1;
  const alm = formatAlmanacDate(dayOfYear);
  updateProgressionUI();
  showToast(`Almanac advanced to ${alm.dateStr} — Sun overhead at ${alm.decStr}.`);
});

// Kenney GLB Folder Loader
const glbInput = document.getElementById('glb-folder-input');
document.getElementById('load-glb-btn').addEventListener('click', () => glbInput.click());
document.getElementById('menu-glb-btn').addEventListener('click', () => glbInput.click());
glbInput.addEventListener('change', () => {
  const n = registerUploadedGlbFiles(glbInput.files);
  if (n > 0) showToast(`Loaded ${n} Kenney 3D models${hasSharedColormap() ? ' + colormap.png!' : '!'}`);
});
window.addEventListener('dragover', (e) => e.preventDefault());
window.addEventListener('drop', (e) => {
  e.preventDefault();
  if (e.dataTransfer?.files?.length) {
    const n = registerUploadedGlbFiles(e.dataTransfer.files);
    if (n > 0) showToast(`Loaded ${n} Kenney 3D models!`);
  }
});

const logbook = createLogbook({
  getActiveTierIndex: () => ship.getTierIndex(),
  isNearHarbor: isNearPortEndeavour,
  earthTheater,
  getFogGrid: () => fogGrid,
  onSelectShipTier(idx) {
    ship.setTier(idx);
    sfx.playShipBell(false);
    updateProgressionUI();
    saveProgress();
    showToast(`Assumed command of ${SHIP_TIERS[idx].name}!`);
  },
});

const chart = createChart({
  sfx,
  earthTheater,
  onManualPlotComplete(sight) {
    manualPlotsDone++;
    applySightFix(sight, true);
  },
});
chart.setCenterHandler(() => ship.state);

function handleMarkBearing({ island, bearingRad, bearingDeg }) {
  if (!island) {
    const ray = {
      islandId: 'real-coast',
      originLat: ship.state.drLat,
      originLon: ship.state.drLon,
      bearingRad,
      bearingDeg,
    };
    chart.addBearingRay(ray);
    sfx.playChartInk();
    if (landHit) {
      revealFog(fogGrid, landHit.lat, landHit.lon, 0.35);
      showToast(`Bearing ${String(bearingDeg).padStart(3, '0')}° inked — coastline charted at ${(landHit.distMeters / 1852).toFixed(1)} nm!`);
    } else {
      showToast(`Compass bearing ${String(bearingDeg).padStart(3, '0')}° inked on chart.`);
    }
    return;
  }
  const ray = {
    islandId: island.id,
    originLat: ship.state.drLat,
    originLon: ship.state.drLon,
    bearingRad,
    bearingDeg,
  };
  chart.addBearingRay(ray);
  sfx.playChartInk();

  if (island.charted) {
    showToast(`Bearing ${String(bearingDeg).padStart(3, '0')}° to ${island.name} inked on chart.`);
    saveProgress();
    return;
  }

  const priorRays = chart.getState().bearingRays.filter((r) => r.islandId === island.id && r !== ray);
  let triangulated = false;
  for (const prev of priorRays) {
    if (intersectBearingRays(prev, ray)) {
      triangulated = true;
      break;
    }
  }

  if (triangulated) {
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
    if (tutStep === 2) { tutStep = 3; updateTutorial(); }
  } else {
    showToast(`Bearing ${String(bearingDeg).padStart(3, '0')}° logged — sail along the coast and take a second cross-bearing!`);
  }
  saveProgress();
}

const spyglass = createSpyglass({ sfx, earthTheater, onMarkBearing: handleMarkBearing });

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
  ship.applyCelestialFix(sight.measuredLat, sight.measuredLon);
  logbook.unlockPrinciple(sight.isStarSight ? 'pole-star' : 'meridian-altitude');
  if (!sight.hasChronometer && !sight.isStarSight) logbook.unlockPrinciple('running-latitude');
  updateProgressionUI();
  if (tutStep === 1) { tutStep = 2; updateTutorial(); }

  const fixStr = typeof sight.measuredLon === 'number'
    ? `${Math.abs(sight.measuredLat).toFixed(1)}° S, ${sight.measuredLon.toFixed(1)}° E`
    : `${Math.abs(sight.measuredLat).toFixed(1)}° S`;
  showToast(
    wasManual && manualPlotsDone === 2
      ? `2D Fix inked at ${fixStr} — Auto-Plot unlocked!`
      : `Celestial fix inked at ${fixStr}.`
  );
  saveProgress();
}

function castLeadLine(isAutomated = false) {
  const { fathoms, seabed, nearestIsland, nearestDist } = sampleDepthFathoms(ship.state.lat, ship.state.lon, earthTheater);
  if (!isAutomated) sfx.playLeadSplash();
  chart.addSounding({ lat: ship.state.drLat, lon: ship.state.drLon, fathoms });
  logbook.unlockPrinciple('lead-line');

  if (!isAutomated) {
    manualSoundingsDone++;
    updateProgressionUI();
  }

  if (!earthTheater.isActive() && nearestIsland && nearestDist < nearestIsland.radius * 3.5 && !nearestIsland.reefsMapped) {
    const localSoundings = chart.getState().soundings.filter((s) => {
      const { dx, dz } = latLonDeltaToMeters(s.lat, s.lon, nearestIsland.lat, nearestIsland.lon);
      return Math.hypot(dx, dz) < nearestIsland.radius * 3.6;
    });
    if (localSoundings.length >= 3) {
      nearestIsland.reefsMapped = true;
      logbook.refreshCounts();
      updateProgressionUI();
      if (tutStep === 3) { tutStep = 4; updateTutorial(); }
      if (!isAutomated) {
        sfx.playShipBell(false);
        showToast(`${nearestIsland.name} shoals & reefs mapped on chart!`);
      }
      saveProgress();
      return;
    }
  }

  if (!isAutomated) showToast(`Lead Line: ${fathoms} fathoms — ${seabed}.`);
  saveProgress();
}

const autoPill = document.getElementById('autosurvey-pill');
const autoText = document.getElementById('autosurvey-text');

function startAutoTask(mode, island) {
  autoTask = { mode, island, accumTime: 0 };
  ship.setSail(2);
  setWarp(60);
  autoPill.classList.remove('hidden');
  autoText.textContent = mode === 'survey'
    ? `Running triangulation orbit around ${island.name}…`
    : `Sounding coastal reefs around ${island.name}…`;
  showToast(`Autopilot engaged: ${mode === 'survey' ? 'triangulating coastline' : 'sounding reefs'} at 60× warp.`);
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
  const local = getLocalSolarHours(gmtHours, ship.state.lon);
  let delta = 11.75 - local;
  if (delta < -0.5) delta += 24;
  gmtHours = (gmtHours + delta) % 24;
  showToast('Advanced to 11:45 Local Sun Time — watch the Sun peak at noon!');
}

function warpToNightStars() {
  const local = getLocalSolarHours(gmtHours, ship.state.lon);
  let delta = 22.0 - local;
  if (delta < 0) delta += 24;
  gmtHours = (gmtHours + delta) % 24;
  showToast('Advanced to 22:00 Night — raise Sextant [E] to shoot the Southern Cross!');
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
      tutStep = d.tutStep ?? 0;
      if (typeof d.tierIdx === 'number') ship.setTier(d.tierIdx);
      if (Array.isArray(d.charted)) ISLANDS.forEach((i) => { if (d.charted.includes(i.id)) i.charted = true; });
      if (Array.isArray(d.reefsMapped)) ISLANDS.forEach((i) => { if (d.reefsMapped.includes(i.id)) i.reefsMapped = true; });
      if (Array.isArray(d.fog) && d.fog.length === fogGrid.length) fogGrid.set(d.fog);
      chart.loadState(d.chart);
      logbook.restoreUnlockedIds(d.principles);

      const count = ISLANDS.filter((i) => i.charted).length;
      const note = document.getElementById('start-save-note');
      note.textContent = `Resuming voyage · ${ship.getTier().name} · ${count}/${ISLANDS.length} islands charted.`;
      note.classList.remove('hidden');
    }
  } catch { /* ignore */ }
}

function saveProgress() {
  if (earthTheater.isActive()) return;
  try {
    localStorage.setItem(SAVE_KEY, JSON.stringify({
      lat: ship.state.lat, lon: ship.state.lon,
      drLat: ship.state.drLat, drLon: ship.state.drLon,
      heading: ship.state.heading, gmtHours, dayOfYear,
      tierIdx: ship.getTierIndex(),
      manualPlotsDone, manualSoundingsDone, tutStep,
      charted: ISLANDS.filter((i) => i.charted).map((i) => i.id),
      reefsMapped: ISLANDS.filter((i) => i.reefsMapped).map((i) => i.id),
      fog: Array.from(fogGrid),
      chart: chart.getState(),
      principles: logbook.getUnlockedIds(),
    }));
  } catch { /* ignore */ }
}

let camYaw = 0.25, camPitch = 0.26, camDist = 36, dragCam = false, camPtr = { x: 0, y: 0 };

renderer.domElement.addEventListener('pointerdown', (e) => {
  if (!started || sextant.isActive() || chart.isOpen() || logbook.isOpen()) return;
  dragCam = true;
  camPtr = { x: e.clientX, y: e.clientY };
});
window.addEventListener('pointermove', (e) => {
  if (!dragCam) return;
  const dx = e.clientX - camPtr.x, dy = e.clientY - camPtr.y;
  camPtr = { x: e.clientX, y: e.clientY };
  if (spyglass.isActive()) spyglass.pan(dx * 0.0018, -dy * 0.0018);
  else {
    camYaw -= dx * 0.005;
    camPitch = THREE.MathUtils.clamp(camPitch + dy * 0.004, 0.06, 1.15);
  }
});
window.addEventListener('pointerup', () => { dragCam = false; });
renderer.domElement.addEventListener('wheel', (e) => {
  if (!started || sextant.isActive() || chart.isOpen() || spyglass.isActive() || logbook.isOpen()) return;
  camDist = THREE.MathUtils.clamp(camDist * (e.deltaY > 0 ? 1.08 : 0.92), 18, 95);
}, { passive: true });

const keys = {};
let joySteer = 0;

window.addEventListener('keydown', (e) => {
  if (!started) return;
  sfx.init();
  const k = e.key.toLowerCase();
  keys[k] = true;

  if (k === 'tab') {
    e.preventDefault();
    if (sextant.isActive()) sextant.close();
    if (spyglass.isActive()) spyglass.close();
    if (logbook.isOpen()) logbook.close();
    if (chart.isOpen()) chart.close(); else { setWarp(1); chart.open(ship.state); }
    return;
  }
  if (k === 'j') {
    if (sextant.isActive()) sextant.close();
    if (spyglass.isActive()) spyglass.close();
    if (chart.isOpen()) chart.close();
    if (logbook.isOpen()) logbook.close(); else logbook.open();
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
    else {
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
  if (k === 'w' || k === 'arrowup') { stopAutoTask(); ship.stepSail(1); }
  if (k === 's' || k === 'arrowdown') { stopAutoTask(); ship.stepSail(-1); }
  if (k === 'a' || k === 'd' || k === 'arrowleft' || k === 'arrowright') stopAutoTask();
  if (k === '.') stepWarp(1);
  if (k === ',') stepWarp(-1);
});

window.addEventListener('keyup', (e) => {
  const k = e.key.toLowerCase();
  keys[k] = false;
  if (k === ' ') sextant.setBracing(false);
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
}

const WARP_STEPS = [1, 10, 60, 300];
const warpBtns = [...document.querySelectorAll('.warp-btn')];
function setWarp(val) {
  timeWarp = val;
  warpBtns.forEach((b) => b.classList.toggle('on', Number(b.dataset.warp) === val));
}
function stepWarp(dir) {
  const idx = WARP_STEPS.indexOf(timeWarp);
  setWarp(WARP_STEPS[THREE.MathUtils.clamp(idx + dir, 0, WARP_STEPS.length - 1)]);
}
warpBtns.forEach((b) => b.addEventListener('click', () => setWarp(Number(b.dataset.warp))));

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
  if (chart.isOpen()) chart.close(); else { setWarp(1); chart.open(ship.state); }
});
document.getElementById('sextant-btn').addEventListener('click', () => {
  if (chart.isOpen()) chart.close();
  if (spyglass.isActive()) spyglass.close();
  if (logbook.isOpen()) logbook.close();
  if (sextant.isActive()) sextant.close();
  else {
    setWarp(1);
    sextant.open(lastSky.sun, manualPlotsDone, isChronometerUnlocked(), ship.getTier().swayMult);
  }
});
document.getElementById('act-harbor-btn').addEventListener('click', () => logbook.open('fleet'));
document.getElementById('act-lead-btn').addEventListener('click', () => castLeadLine(false));
document.getElementById('act-sail-up').addEventListener('click', () => { stopAutoTask(); ship.stepSail(1); });
document.getElementById('act-sail-down').addEventListener('click', () => { stopAutoTask(); ship.stepSail(-1); });
document.getElementById('act-noon-btn').addEventListener('click', warpToLocalNoon);
document.getElementById('act-night-btn').addEventListener('click', warpToNightStars);

const actHarborBtn = document.getElementById('act-harbor-btn');
const actAutoSurveyBtn = document.getElementById('act-auto-survey-btn');
const actAutoSoundBtn = document.getElementById('act-auto-sound-btn');
let nearbyUnchartedIsland = null;
let nearbyUnsoundedIsland = null;

actAutoSurveyBtn.addEventListener('click', () => { if (nearbyUnchartedIsland) startAutoTask('survey', nearbyUnchartedIsland); });
actAutoSoundBtn.addEventListener('click', () => { if (nearbyUnsoundedIsland) startAutoTask('sound', nearbyUnsoundedIsland); });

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

document.getElementById('menu-tut-btn').addEventListener('click', () => { tutStep = 0; updateTutorial(); closeMenu(); });
document.getElementById('menu-touch-btn').addEventListener('click', () => {
  touchPref = touchPref === 'auto' ? 'on' : touchPref === 'on' ? 'off' : 'auto';
  applyTouchMode();
});
document.getElementById('menu-reset-btn').addEventListener('click', () => {
  localStorage.removeItem(SAVE_KEY);
  location.reload();
});

let toastTimer = null;
function showToast(msg) {
  const el = document.getElementById('toast-box');
  el.textContent = msg;
  el.classList.remove('hidden');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.add('hidden'), 4800);
}

const TUT_STEPS = [
  { title: 'Leave Port Endeavour', text: 'Press W to raise sails and steer Northeast (heading ~045°) into open water.' },
  { title: 'Dip the Noon Sun', text: 'Press E near 12:00, flip Sun Shade [F], mark the noon peak, and step off Zenith Distance from the Almanac Sun parallel!' },
  { title: 'Triangulate an Island', text: 'Spot Mount Solitude with Spyglass [Q] and press Enter to mark a bearing. Mark a second cross-bearing to chart it!' },
  { title: 'Sound Reefs & Real Theaters', text: 'Cast Lead Line [L] near shore to map bathymetry, or switch to a real NASA theater in the Menu!' },
];
function updateTutorial() {
  const hud = document.getElementById('tut-hud');
  if (tutStep >= TUT_STEPS.length || earthTheater.isActive()) { hud.classList.add('hidden'); return; }
  hud.classList.remove('hidden');
  document.getElementById('tut-step').textContent = `FIRST VOYAGE · ${tutStep + 1}/4`;
  document.getElementById('tut-title').textContent = TUT_STEPS[tutStep].title;
  document.getElementById('tut-text').textContent = TUT_STEPS[tutStep].text;
  for (let i = 0; i < 4; i++) {
    const pip = document.getElementById(`tut-pip-${i}`);
    pip.className = 'tut-pip' + (i < tutStep ? ' done' : i === tutStep ? ' now' : '');
  }
}
document.getElementById('tut-skip-btn').addEventListener('click', () => { tutStep = 4; updateTutorial(); saveProgress(); });

function isAutoSurveyUnlocked() { return ISLANDS.filter((i) => i.charted).length >= 2; }
function isAutoSoundUnlocked() { return manualSoundingsDone >= 3; }

function updateProgressionUI() {
  const chrono = isChronometerUnlocked();
  const alm = formatAlmanacDate(dayOfYear);
  document.getElementById('ro-gmt-label').textContent = chrono ? 'CHRONO GMT' : 'SANDGLASS';
  document.getElementById('ro-almanac').textContent = alm.shortLabel;
  document.getElementById('menu-season-state').textContent = `${alm.dateStr} (${alm.decStr})`;
  document.getElementById('menu-chrono-state').textContent = chrono ? 'K1 Chronometer' : 'Sandglass (Drifts)';
  document.getElementById('menu-vessel-state').textContent = ship.getTier().name;
  document.getElementById('menu-autoplot-state').textContent = manualPlotsDone >= 2 ? 'UNLOCKED' : `${manualPlotsDone} / 2 plots`;
  document.getElementById('menu-autosurvey-state').textContent = isAutoSurveyUnlocked() ? 'UNLOCKED' : 'Chart 1 isle';
  document.getElementById('menu-autosound-state').textContent = isAutoSoundUnlocked() ? 'UNLOCKED' : `${manualSoundingsDone} / 3 soundings`;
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
  showToast('Fair winds! Press W to raise sails.');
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

let lastTime = performance.now();
let saveAccum = 0;
let lastSky = sky.update(ship.state.lat, ship.state.lon, gmtHours, dayOfYear);

loadSave();
applyTouchMode();

function animate(now) {
  requestAnimationFrame(animate);
  const dtReal = Math.min(0.05, (now - lastTime) / 1000);
  lastTime = now;

  const paused = !started || chart.isOpen() || logbook.isOpen();
  const sextantClockMult = sextant.getNoonTrackMultiplier(lastSky.sun);
  const simMult = paused ? 0 : (sextant.isActive() ? sextantClockMult : timeWarp);
  const dtSim = dtReal * simMult;

  waveTime += dtReal * (timeWarp > 1 && !paused ? 1.8 : 1.0);
  gmtHours += dtSim / 120;
  if (gmtHours >= 24) {
    gmtHours -= 24;
    dayOfYear = (dayOfYear % 365) + 1;
    updateProgressionUI();
  }

  if (!isChronometerUnlocked() && dtSim > 0) {
    sandglassDriftHours = (sandglassDriftHours + dtSim * 0.00018) % 24;
  }

  let steer = joySteer;
  if (autoTask && !paused) {
    const orbitR = autoTask.mode === 'survey' ? autoTask.island.radius * 2.4 : autoTask.island.radius * 1.65;
    steer = ship.computeSurveyOrbitSteer(autoTask.island, orbitR);
  } else if (!paused && !sextant.isActive() && !spyglass.isActive()) {
    if (keys['a'] || keys['arrowleft']) steer -= 1;
    if (keys['d'] || keys['arrowright']) steer += 1;
  } else if (sextant.isActive()) {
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
    (sextant.isActive() || spyglass.isActive()) ? 0 : dtSim,
    waveTime,
    gmtHours,
    steer,
    !!autoTask
  );

  if (autoTask && !paused) {
    autoTask.accumTime += dtSim;
    if (autoTask.mode === 'survey' && autoTask.accumTime >= 55) {
      autoTask.accumTime = 0;
      const { dx, dz } = latLonDeltaToMeters(autoTask.island.lat, autoTask.island.lon, ship.state.lat, ship.state.lon);
      const bearingRad = (Math.atan2(dx, -dz) + Math.PI * 2) % (Math.PI * 2);
      const bearingDeg = Math.round(bearingRad * RAD2DEG) % 360;
      handleMarkBearing({ island: autoTask.island, bearingRad, bearingDeg });
      if (autoTask.island.charted) stopAutoTask(`Coastline survey of ${autoTask.island.name} complete!`);
    } else if (autoTask && autoTask.mode === 'sound' && autoTask.accumTime >= 38) {
      autoTask.accumTime = 0;
      castLeadLine(true);
      if (autoTask.island.reefsMapped) {
        sfx.playShipBell(false);
        stopAutoTask(`Reef & shoal soundings around ${autoTask.island.name} complete!`);
      }
    }
  }

  lastSky = sky.update(ship.state.lat, ship.state.lon, gmtHours, dayOfYear);
  ocean.update(waveTime, ship.state.worldOffsetX, ship.state.worldOffsetZ, lastSky.sun.dir, lastSky.colors);

  revealFog(fogGrid, ship.state.lat, ship.state.lon, tier.fogRadiusDeg);
  nearbyUnchartedIsland = null;
  nearbyUnsoundedIsland = null;

  const useRealEarth = earthTheater.isActive();
  if (useRealEarth) {
    earthTheater.updateTerrainAroundShip(ship.state.lat, ship.state.lon);
    for (const { mesh } of islandMeshes) mesh.visible = false;
  } else {
    for (const { isl, mesh } of islandMeshes) {
      const { dx, dz } = latLonDeltaToMeters(isl.lat, isl.lon, ship.state.lat, ship.state.lon);
      mesh.position.set(dx, 0, dz);
      const dist = Math.hypot(dx, dz);
      mesh.visible = dist < tier.spyglassRange;

      if (!isl.charted && dist < 5400) nearbyUnchartedIsland = isl;
      if (!isl.reefsMapped && dist < 3400) nearbyUnsoundedIsland = isl;
    }
  }

  if (tutStep === 0 && started && !useRealEarth) {
    const p = latLonDeltaToMeters(ship.state.lat, ship.state.lon, ISLANDS[0].lat, ISLANDS[0].lon);
    if (Math.hypot(p.dx, p.dz) > 950) { tutStep = 1; updateTutorial(); }
  }

  const inFirstPersonOptic = sextant.isActive() || spyglass.isActive();
  ship.root.visible = !inFirstPersonOptic;

  sfx.updateEnvironment(ship.state.speedKnots, wind.knots, inFirstPersonOptic, chart.isOpen() || logbook.isOpen());

  const targetFov = spyglass.isActive() ? spyglass.getFov() : 56;
  if (Math.abs(camera.fov - targetFov) > 0.05) {
    camera.fov = targetFov;
    camera.updateProjectionMatrix();
  }

  if (sextant.isActive()) {
    const isNight = lastSky.sun.altDeg < -2;
    const targetAz = isNight ? lastSky.sun.poleStar.azDeg : lastSky.sun.azDeg;
    const azRad = targetAz * DEG2RAD;
    camera.position.set(0, ship.root.position.y + 6.5, 0);
    camera.lookAt(Math.sin(azRad) * 1000, ship.root.position.y + 6.5, -Math.cos(azRad) * 1000);
    sextant.update(dtReal, waveTime, ship.state, lastSky.sun, gmtHours);
  } else if (spyglass.isActive()) {
    spyglass.update(camera, ship.state, lastSky.sun, tier.spyglassRange);
  } else {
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

    roSpeed.textContent = `${ship.state.speedKnots.toFixed(1)} kt`;
    roHdg.textContent = `${String(hdgDeg).padStart(3, '0')}°`;
    roClock.textContent = formatClock(localH);
    roGmt.textContent = formatClock(displayedGmt);
    hintSail.textContent = SAIL_STATES[ship.state.sailIdx].name;

    if (useRealEarth) {
      roFoundLabel.textContent = 'SURVEYED';
      roFound.textContent = `${getFogPercent(fogGrid)}%`;
    } else {
      roFoundLabel.textContent = 'CHARTED';
      const chartedCount = ISLANDS.filter((i) => i.charted).length;
      roFound.textContent = `${chartedCount}/${ISLANDS.length}`;
    }

    const windDeg = Math.round(((wind.dirTo * RAD2DEG) % 360 + 360) % 360);
    windArrow.style.transform = `rotate(${windDeg}deg)`;
    windLabel.textContent = `WIND ${Math.round(wind.knots)} kt`;

    const nearNoon = Math.abs(localH - 12) < 0.75;
    statusPill.textContent = autoTask
      ? 'SURVEY AUTOPILOT'
      : nearNoon
        ? 'NOON SIGHT READY'
        : isNight
          ? 'STAR SIGHT READY'
          : timeWarp > 1 ? `WARP ×${timeWarp}` : tier.name.toUpperCase();

    actHarborBtn.classList.toggle('hidden', !isNearPortEndeavour() || inFirstPersonOptic || chart.isOpen() || !!autoTask);
    actNoonBtn.classList.toggle('hidden', nearNoon || inFirstPersonOptic || chart.isOpen() || !!autoTask);
    actNightBtn.classList.toggle('hidden', isNight || inFirstPersonOptic || chart.isOpen() || !!autoTask);

    const showAutoSurvey = !useRealEarth && !autoTask && !inFirstPersonOptic && isAutoSurveyUnlocked() && !!nearbyUnchartedIsland;
    actAutoSurveyBtn.classList.toggle('hidden', !showAutoSurvey);
    if (showAutoSurvey) actAutoSurveyBtn.textContent = `Auto-Survey ${nearbyUnchartedIsland.name}`;

    const showAutoSound = !useRealEarth && !autoTask && !inFirstPersonOptic && isAutoSoundUnlocked() && !!nearbyUnsoundedIsland;
    actAutoSoundBtn.classList.toggle('hidden', !showAutoSound);
    if (showAutoSound) actAutoSoundBtn.textContent = `Auto-Sound ${nearbyUnsoundedIsland.name}`;

    chart.render(ship.state, fogGrid, gmtHours, lastSky.sun.decDeg);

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
