// Lunar distances: Greenwich time (and so longitude) from the Moon's motion against the Sun or a star.
// The Moon moves about 0.5° an hour against the sky. Measuring its angle to the Sun or a bright
// star, then finding that angle in the Nautical Almanac's 3-hourly table, gives the time at
// Greenwich. Compared with local time, that gives longitude (15° per hour), with no chronometer.
import * as THREE from 'three';
import {
  getMoonEquatorial, getMoonState, getSolarDeclinationDeg, getLocalSolarHours,
  celestialDir, LUNAR_STARS,
} from './sky.js?v=20261206f';
import { DEG2RAD, RAD2DEG, formatLon } from './world.js?v=20261206f';
import { formatClock } from './sextant.js?v=20261206f';

function angleBetween(ra1H, dec1, ra2H, dec2) {
  const d1 = dec1 * DEG2RAD, d2 = dec2 * DEG2RAD, dra = (ra1H - ra2H) * 15 * DEG2RAD;
  const c = Math.sin(d1) * Math.sin(d2) + Math.cos(d1) * Math.cos(d2) * Math.cos(dra);
  return Math.acos(THREE.MathUtils.clamp(c, -1, 1)) * RAD2DEG;
}

// Geocentric ("cleared") lunar distance for a given almanac date and GMT.
// The Sun's declination is the almanac value for that date, the same one the noon sight uses.
export function lunarDistanceDeg(body, dayOfYear, gmtHours) {
  const m = getMoonEquatorial(dayOfYear, gmtHours);
  if (body.kind === 'sun') return angleBetween(m.raHours, m.decDeg, 12, getSolarDeclinationDeg(dayOfYear));
  return angleBetween(m.raHours, m.decDeg, body.ra, body.dec);
}

function bodyAltitude(body, latDeg, lonDeg, gmtHours, dayOfYear) {
  const local = getLocalSolarHours(gmtHours, lonDeg);
  const ra = body.kind === 'sun' ? 12 : body.ra;
  const dec = body.kind === 'sun' ? getSolarDeclinationDeg(dayOfYear) : body.dec;
  const v = celestialDir(latDeg, dec, (local - ra) * 15);
  return Math.asin(THREE.MathUtils.clamp(v.y, -1, 1)) * RAD2DEG;
}

export const SUN_BODY = { kind: 'sun', name: 'the Sun' };
const STAR_BODIES = LUNAR_STARS.map((s) => ({ kind: 'star', ...s }));

// Which lunar (if any) can be shot from here right now. Picks the body whose distance from the Moon
// changes fastest, because that gives the most precise time.
export function findLunarOpportunity(latDeg, lonDeg, gmtHours, dayOfYear) {
  const moon = getMoonState(latDeg, lonDeg, gmtHours, dayOfYear);
  if (moon.altDeg < 6) return { ok: false, reason: 'The Moon is below the horizon.' };
  const sunAlt = bodyAltitude(SUN_BODY, latDeg, lonDeg, gmtHours, dayOfYear);
  const candidates = [];
  if (sunAlt > 4) candidates.push(SUN_BODY);
  else if (sunAlt < -7) candidates.push(...STAR_BODIES);
  else return { ok: false, reason: 'Twilight: the Sun is too low to use, and the stars are not out yet.' };

  let best = null;
  for (const b of candidates) {
    if (b.kind === 'star' && bodyAltitude(b, latDeg, lonDeg, gmtHours, dayOfYear) < 8) continue;
    const d = lunarDistanceDeg(b, dayOfYear, gmtHours);
    if (d < 18 || d > 125) continue;
    const rate = Math.abs(lunarDistanceDeg(b, dayOfYear, gmtHours + 0.5) - d) * 2; // deg per hour
    if (rate < 0.3) continue;
    if (!best || rate > best.rate) best = { body: b, distance: d, rate };
  }
  if (!best) {
    return {
      ok: false,
      reason: moon.illum < 0.08
        ? 'New Moon: the Moon is lost in the Sun\'s glare.'
        : candidates[0].kind === 'sun'
          ? 'The Moon is too close to (or too far from) the Sun for a good lunar.'
          : 'No almanac star is well placed against the Moon.',
    };
  }
  return { ok: true, moon, ...best };
}

// Scan ahead (up to ~30 days of game time) for the next time a lunar can be shot from here.
export function findNextLunarTime(latDeg, lonDeg, gmtHours, dayOfYear) {
  let g = gmtHours, d = dayOfYear;
  for (let i = 0; i < 30 * 24 * 2; i++) {
    g += 0.5;
    if (g >= 24) { g -= 24; d = (d % 365) + 1; }
    if (findLunarOpportunity(latDeg, lonDeg, g, d).ok) {
      return { hoursAhead: (i + 1) * 0.5, gmtHours: g, dayOfYear: d };
    }
  }
  return null;
}

export function buildAlmanacRows(body, dayOfYear) {
  const rows = [];
  for (let h = 0; h <= 24; h += 3) rows.push({ gmt: h, dist: lunarDistanceDeg(body, dayOfYear, Math.min(h, 23.999)) });
  return rows;
}

export function formatArc(deg) {
  const d = Math.floor(deg);
  const m = (deg - d) * 60;
  return `${d}° ${m.toFixed(1).padStart(4, '0')}′`;
}

const PX_PER_DEG = 150;

export function createLunarInstrument({ sfx, onPlotLongitude, onWarp, onOpen, onClose }) {
  const root = document.createElement('div');
  root.id = 'lunar-overlay';
  root.className = 'hidden';
  root.innerHTML = `
    <div class="hud-panel sex-topbar">
      <div>
        <span id="lun-mode" class="mono tiny text-gold">SEXTANT ON ITS SIDE · LUNAR DISTANCE</span>
        <div id="lun-status" class="sex-status"></div>
      </div>
      <div class="sex-top-actions">
        <button id="lun-warp-btn" class="chip-btn hidden">Wait for the Moon</button>
        <button id="lun-close-btn" class="btn-mini">EXIT [M]</button>
      </div>
    </div>
    <div class="sex-viewport">
      <svg id="lun-svg" viewBox="-160 -160 320 320" aria-label="Lunar distance sight">
        <defs><clipPath id="lun-clip"><circle cx="0" cy="0" r="138"/></clipPath>
          <mask id="lun-phase-mask"><rect x="-30" y="-30" width="60" height="60" fill="white"/><circle id="lun-moon-shadow" cx="7" cy="0" r="17.5" fill="black"/></mask></defs>
        <circle cx="0" cy="0" r="138" fill="rgba(5,12,24,0.55)" stroke="rgba(244,213,141,0.85)" stroke-width="1.5"/>
        <g clip-path="url(#lun-clip)">
          <line x1="-138" y1="0" x2="138" y2="0" stroke="rgba(244,213,141,0.18)" stroke-dasharray="3 5"/>
          <g id="lun-moon"><circle cx="0" cy="0" r="17" fill="rgba(231,227,212,0.10)"/><circle cx="0" cy="0" r="17" fill="#e7e3d4" mask="url(#lun-phase-mask)"/></g>
          <g id="lun-body"><circle id="lun-body-glow" cx="0" cy="0" r="22" fill="rgba(255,236,170,0.35)"/><circle id="lun-body-core" cx="0" cy="0" r="16" fill="#fff6d0" stroke="#f4d58d" stroke-width="1.2"/></g>
        </g>
      </svg>
    </div>
    <div class="hud-panel sex-controls">
      <div>
        <div class="sex-row"><span class="mono tiny muted">INDEX ARC</span><span id="lun-index" class="mono text-gold bold">0° 00.0′</span></div>
        <input id="lun-slider" type="range" min="10" max="130" step="0.01" value="60" class="brass-slider" />
        <div class="sex-row" style="margin-top:6px;">
          <button id="lun-fine-minus" class="chip-btn">− 0.5′</button>
          <span class="mono tiny muted only-desktop">W/S coarse · A/D fine (micrometer)</span><span class="mono tiny muted only-touch">Drag the lens · ± fine</span>
          <button id="lun-fine-plus" class="chip-btn">+ 0.5′</button>
        </div>
        <p class="lun-help">Swing the reflected image along the arc until its edge just touches the Moon's bright edge.</p>
      </div>
      <div>
        <div class="sex-row"><span class="mono tiny muted">OBSERVATIONS</span><span id="lun-obs-count" class="mono text-sky">0 / 3</span></div>
        <div id="lun-obs-list" class="mono tiny lun-obs"></div>
        <div class="bar-track"><div id="lun-brace-bar" class="bar-fill-sage" style="width:100%"></div></div>
        <div class="sex-btn-row">
          <button id="lun-brace-btn" class="chip-btn">Brace [Space]</button>
          <button id="lun-mark-btn" class="btn-primary small-btn">Mark [Enter]</button>
          <button id="lun-work-btn" class="btn-sage small-btn hidden">Work the Lunar</button>
        </div>
      </div>
    </div>
    <div id="lun-result" class="hud-panel sex-result hidden">
      <div class="sex-result-head">
        <div>
          <span class="mono tiny text-sage">LUNAR DISTANCE WORKED</span>
          <h3 id="lun-result-title" class="sex-result-title">--</h3>
        </div>
        <span id="lun-result-pill" class="badge-gold">GMT --</span>
      </div>
      <table id="lun-table" class="lun-table mono"></table>
      <div id="lun-formula" class="sex-formula mono"></div>
      <p id="lun-quality" class="sex-quality"></p>
      <div class="sex-result-actions">
        <button id="lun-discard-btn" class="chip-btn">Discard</button>
        <button id="lun-plot-btn" class="btn-primary small-btn">Plot Longitude</button>
      </div>
    </div>`;
  document.body.appendChild(root);
  const $ = (id) => root.querySelector(`#${id}`);
  const statusEl = $('lun-status'), modeEl = $('lun-mode'), warpBtn = $('lun-warp-btn');
  const slider = $('lun-slider'), indexEl = $('lun-index');
  const bodyG = $('lun-body'), bodyCore = $('lun-body-core'), bodyGlow = $('lun-body-glow');
  const moonShadow = $('lun-moon-shadow');
  const obsCountEl = $('lun-obs-count'), obsListEl = $('lun-obs-list');
  const braceBar = $('lun-brace-bar'), markBtn = $('lun-mark-btn'), workBtn = $('lun-work-btn');
  const resultEl = $('lun-result');

  let active = false;
  let opp = null;
  let index = 60;
  let bracing = false, stamina = 1, swayDeg = 0, swayScale = 1;
  let obs = [];
  let worked = null;
  let ctx = null; // { lat, lon, gmt, doy, localHours, drLon, chrono }

  function setIndex(v) {
    index = THREE.MathUtils.clamp(v, 10, 130);
    slider.value = index.toFixed(2);
    indexEl.textContent = formatArc(index);
  }

  function refreshObs() {
    obsCountEl.textContent = `${obs.length} / 3`;
    obsListEl.innerHTML = obs.map((o, i) => `#${i + 1} ${formatArc(o.dist)} at ${formatClock(o.local)} local`).join('<br>');
    workBtn.classList.toggle('hidden', obs.length === 0);
    markBtn.disabled = obs.length >= 3;
  }

  function open(c, shipSwayMult = 1) {
    ctx = c;
    swayScale = shipSwayMult;
    active = true;
    obs = [];
    worked = null;
    stamina = 1;
    resultEl.classList.add('hidden');
    root.classList.remove('hidden');
    refreshObs();
    retarget();
    onOpen?.();
  }

  function retarget() {
    opp = findLunarOpportunity(ctx.lat, ctx.lon, ctx.gmt, ctx.doy);
    if (!opp.ok) {
      modeEl.textContent = 'LUNAR DISTANCE · NO SIGHT POSSIBLE';
      const next = findNextLunarTime(ctx.lat, ctx.lon, ctx.gmt, ctx.doy);
      statusEl.textContent = next
        ? `${opp.reason} Next good lunar in about ${Math.round(next.hoursAhead)} h.`
        : opp.reason;
      warpBtn.classList.toggle('hidden', !next);
      warpBtn.textContent = next ? `Wait ${Math.round(next.hoursAhead)} h for the Moon` : 'Wait for the Moon';
      bodyG.style.display = 'none';
      markBtn.disabled = true;
      return;
    }
    warpBtn.classList.add('hidden');
    bodyG.style.display = '';
    markBtn.disabled = obs.length >= 3;
    const isSun = opp.body.kind === 'sun';
    modeEl.textContent = `LUNAR DISTANCE · MOON ↔ ${opp.body.name.toUpperCase()}`;
    statusEl.textContent = `Moon ${Math.round(opp.moon.altDeg)}° high, bearing ${String(Math.round(opp.moon.azDeg)).padStart(3, '0')}°. `
      + `${isSun ? 'Sun' : opp.body.name} is about ${Math.round(opp.distance)}° away. The distance changes ${opp.rate.toFixed(2)}° per hour.`;
    bodyCore.setAttribute('r', isSun ? '16' : '3.2');
    bodyCore.setAttribute('fill', isSun ? '#fff6d0' : '#eaf4ff');
    bodyGlow.setAttribute('r', isSun ? '22' : '8');
    bodyGlow.setAttribute('fill', isSun ? 'rgba(255,236,170,0.35)' : 'rgba(180,210,255,0.35)');
    // Moon phase in the lens: shadow offset grows toward new Moon
    const phase = opp.moon.illum;
    // The lit limb faces the Sun (to the right in the lens); the dark part is masked out.
    moonShadow.setAttribute('cx', String(-(4 + phase * 32)));
    if (obs.length === 0) setIndex(opp.distance + (Math.random() < 0.5 ? -1 : 1) * (0.35 + Math.random() * 0.4));
  }

  function close() {
    active = false;
    bracing = false;
    root.classList.add('hidden');
    onClose?.();
  }

  function mark() {
    if (!active || !opp?.ok || obs.length >= 3 || !resultEl.classList.contains('hidden')) return;
    const trueD = lunarDistanceDeg(opp.body, ctx.doy, ctx.gmt);
    const err = index - (trueD + swayDeg);
    obs.push({ dist: trueD + err, err, gmtTrue: ctx.gmt, local: ctx.localHours, doy: ctx.doy, lon: ctx.lon });
    sfx.playSextantTick();
    refreshObs();
    statusEl.textContent = obs.length < 3
      ? `Marked ${formatArc(trueD + err)}. Navigators took a series and averaged them: take ${3 - obs.length} more, or work it now.`
      : 'Three distances taken. Work the lunar.';
  }

  function work() {
    if (!obs.length || !opp?.ok) return;
    const n = obs.length;
    const mean = (k) => obs.reduce((a, o) => a + o[k], 0) / n;
    const D = mean('dist');
    const localAvg = mean('local');
    const gmtTrueAvg = mean('gmtTrue');
    const doy = obs[0].doy;
    const rows = buildAlmanacRows(opp.body, doy);
    // Find the 3-hour interval that brackets the measured distance, nearest to the deck watch's guess
    let pick = null;
    for (let i = 0; i < rows.length - 1; i++) {
      const a = rows[i], b = rows[i + 1];
      const lo = Math.min(a.dist, b.dist), hi = Math.max(a.dist, b.dist);
      if (D >= lo - 0.0001 && D <= hi + 0.0001 && Math.abs(b.dist - a.dist) > 1e-4) {
        const g = a.gmt + 3 * (D - a.dist) / (b.dist - a.dist);
        const score = Math.abs(((g - gmtTrueAvg + 36) % 24) - 12);
        if (!pick || score < pick.score) pick = { i, a, b, g, score };
      }
    }
    if (!pick) {
      // Measurement fell outside today's table (e.g. right at midnight): fall back to the rate
      const rate = (lunarDistanceDeg(opp.body, doy, gmtTrueAvg + 0.5) - lunarDistanceDeg(opp.body, doy, gmtTrueAvg)) * 2;
      const g = gmtTrueAvg + (D - lunarDistanceDeg(opp.body, doy, gmtTrueAvg)) / rate;
      pick = { i: -1, a: null, b: null, g, score: 0 };
    }
    const gmt = ((pick.g % 24) + 24) % 24;
    let lonDeg = ((localAvg - gmt) * 15 + 360) % 360;
    // Express it on the same continuous °E scale the chart uses (110–325 in the Pacific)
    while (lonDeg - ctx.drLon > 180) lonDeg -= 360;
    while (ctx.drLon - lonDeg > 180) lonDeg += 360;

    worked = { gmt, lonDeg, D, n, gmtTrue: gmtTrueAvg };
    $('lun-result-title').textContent = formatLon(lonDeg);
    $('lun-result-pill').textContent = `GMT ${formatClock(gmt)}`;
    $('lun-table').innerHTML =
      `<tr><th colspan="2">NAUTICAL ALMANAC · MOON ↔ ${opp.body.name.toUpperCase()}</th></tr>` +
      rows.map((r, i) => `<tr class="${i === pick.i || i === pick.i + 1 ? 'hl' : ''}"><td>${String(r.gmt).padStart(2, '0')}:00 GMT</td><td>${formatArc(r.dist)}</td></tr>`).join('');
    const interp = pick.a
      ? `GMT = ${String(pick.a.gmt).padStart(2, '0')}:00 + 3 h × (${formatArc(D)} − ${formatArc(pick.a.dist)}) ÷ (${formatArc(pick.b.dist)} − ${formatArc(pick.a.dist)}) = ${formatClock(gmt)}`
      : `GMT (from the hourly rate) = ${formatClock(gmt)}`;
    $('lun-formula').textContent =
      `Mean of ${n} distance${n > 1 ? 's' : ''} = ${formatArc(D)} (cleared of refraction and parallax for you)\n` +
      `${interp}\n` +
      `Local time (ship's watch, set at noon) = ${formatClock(localAvg)}\n` +
      `Longitude = (local − GMT) × 15°/h = ${((localAvg - gmt) * 15).toFixed(2)}° → ${formatLon(lonDeg)}`;
    const meanErr = Math.abs(mean('err'));
    const lonErr = Math.abs(((lonDeg - ctx.trueLon + 540) % 360) - 180);
    let q = meanErr < 0.03 ? 'A very good lunar.' : meanErr < 0.08 ? 'A fair lunar.' : 'A rough lunar: the edges were not quite touching.';
    q += ` Every 1′ of error in the distance moves your longitude by about ½°, which is why navigators averaged several sights.`;
    q += ` (Your error this time: ${lonErr.toFixed(1)}°.)`;
    $('lun-quality').textContent = q;
    resultEl.classList.remove('hidden');
    sfx.playShipBell(false);
  }

  slider.addEventListener('input', () => setIndex(parseFloat(slider.value)));
  $('lun-fine-minus').addEventListener('click', () => setIndex(index - 0.5 / 60));
  $('lun-fine-plus').addEventListener('click', () => setIndex(index + 0.5 / 60));
  $('lun-close-btn').addEventListener('click', close);
  $('lun-brace-btn').addEventListener('pointerdown', () => { bracing = true; });
  $('lun-brace-btn').addEventListener('pointerup', () => { bracing = false; });
  $('lun-brace-btn').addEventListener('pointerleave', () => { bracing = false; });
  markBtn.addEventListener('click', mark);
  workBtn.addEventListener('click', work);
  warpBtn.addEventListener('click', () => {
    const next = findNextLunarTime(ctx.lat, ctx.lon, ctx.gmt, ctx.doy);
    if (next) onWarp?.(next);
  });
  $('lun-discard-btn').addEventListener('click', () => {
    resultEl.classList.add('hidden');
    obs = [];
    worked = null;
    refreshObs();
    retarget();
  });
  $('lun-plot-btn').addEventListener('click', () => {
    if (!worked) return;
    onPlotLongitude?.(worked);
    close();
  });

  return {
    open,
    close,
    mark,
    isActive: () => active,
    setBracing(v) { bracing = v; },
    adjust(deltaDeg) { if (resultEl.classList.contains('hidden')) setIndex(index + deltaDeg); },
    update(dtReal, waveTime, c) {
      if (!active) return;
      const prevOk = opp?.ok;
      ctx = { ...ctx, ...c };
      if (!opp?.ok || Math.floor(waveTime * 2) !== Math.floor((waveTime - dtReal) * 2)) {
        // Re-check availability twice a second (the Moon may rise or set while you watch)
        const o = findLunarOpportunity(ctx.lat, ctx.lon, ctx.gmt, ctx.doy);
        if (o.ok !== prevOk || (o.ok && opp.ok && o.body.name !== opp.body.name && obs.length === 0)) retarget();
        else if (o.ok) opp = { ...opp, moon: o.moon };
      }
      if (bracing && stamina > 0) stamina = Math.max(0, stamina - dtReal * 0.28);
      else if (!bracing) stamina = Math.min(1, stamina + dtReal * 0.2);
      braceBar.style.width = `${Math.round(stamina * 100)}%`;
      const steady = bracing && stamina > 0 ? 0.12 : 1;
      swayDeg = (Math.sin(waveTime * 1.7) * 0.11 + Math.sin(waveTime * 3.1 + 1.3) * 0.05) * swayScale * steady;
      if (!opp?.ok) return;
      const trueD = lunarDistanceDeg(opp.body, ctx.doy, ctx.gmt);
      const rMoon = 17, rBody = opp.body.kind === 'sun' ? 16 : 0;
      // Limbs touch when the offset is zero: the body's image sits just right of the Moon's edge
      const off = (trueD + swayDeg - index) * PX_PER_DEG;
      const x = THREE.MathUtils.clamp(rMoon + rBody + off, -150, 150);
      bodyG.setAttribute('transform', `translate(${x.toFixed(1)}, ${(Math.sin(waveTime * 1.1) * 3 * swayScale * steady).toFixed(1)})`);
    },
  };
}
