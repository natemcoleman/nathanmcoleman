import * as THREE from 'three';
import { DEG2RAD, formatLat, formatLon } from './world.js?v=20261216e';
import { createSextantSideView } from './sextant_side.js?v=20261216e';

export function formatClock(hours) {
  const norm = ((hours % 24) + 24) % 24;
  const h = Math.floor(norm);
  const m = Math.floor((norm - h) * 60);
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

function renderCurvedEarthDiagram(svgEl, captionEl, sight) {
  const cx = 110, cy = 142, R = 95;
  const latAbs = Math.min(65, Math.max(5, Math.abs(sight.measuredLat)));
  const isSouth = sight.measuredLat < 0;
  const theta = latAbs * DEG2RAD;

  const eqX = cx + R, eqY = cy;
  const shipX = cx + R * Math.cos(theta);
  const shipY = cy - R * Math.sin(theta);

  const zx = Math.cos(theta), zy = -Math.sin(theta);
  const hx = Math.sin(theta), hy = Math.cos(theta);

  const h1X = shipX - hx * 46, h1Y = shipY - hy * 46;
  const h2X = shipX + hx * 56, h2Y = shipY + hy * 56;
  const zEndX = shipX + zx * 66, zEndY = shipY + zy * 66;
  const sunRayStartX = shipX + 95, sunRayStartY = shipY;
  const aR = 30;
  const azX = shipX + zx * aR, azY = shipY + zy * aR;
  const asX = shipX + aR, asY = shipY;
  const ahX = shipX + hx * aR, ahY = shipY + hy * aR;

  const cR = 34;
  const cEqX = cx + cR, cEqY = cy;
  const cShX = cx + cR * Math.cos(theta), cShY = cy - cR * Math.sin(theta);

  const H0 = sight.measuredAlt.toFixed(1);
  const Z = latAbs.toFixed(1);
  const zd = (sight.zenithDist ?? latAbs).toFixed(1);
  const decLabel = formatLat(sight.decDeg ?? 0);

  if (sight.isStarSight) {
    svgEl.innerHTML = `
      <defs><clipPath id="globe-clip"><rect x="0" y="0" width="360" height="150"/></clipPath></defs>
      <g clip-path="url(#globe-clip)">
        <circle cx="${cx}" cy="${cy}" r="${R}" fill="#0f2942" stroke="#475569" stroke-width="1.5"/>
        <line x1="${cx}" y1="${cy - R - 28}" x2="${cx}" y2="${cy}" stroke="#7dd3fc" stroke-width="1.4" stroke-dasharray="4 3"/>
        <text x="${cx - 48}" y="${cy - R - 14}" fill="#7dd3fc" font-size="9.5" font-family="JetBrains Mono, monospace">CELESTIAL POLE</text>
        <line x1="${cx}" y1="${cy}" x2="${eqX + 36}" y2="${eqY}" stroke="#64748b" stroke-width="1.2"/>
        <text x="${eqX + 8}" y="${eqY - 4}" fill="#94a3b8" font-size="9" font-family="JetBrains Mono, monospace">EQUATOR 0°</text>
        <line x1="${cx}" y1="${cy}" x2="${shipX}" y2="${shipY}" stroke="#f4d58d" stroke-width="1.4"/>
        <path d="M ${cEqX} ${cEqY} A ${cR} ${cR} 0 0 0 ${cShX} ${cShY}" fill="none" stroke="#f4d58d" stroke-width="2"/>
        <text x="${cx + 39}" y="${cy - 8}" fill="#f4d58d" font-size="10" font-weight="700" font-family="JetBrains Mono, monospace">${Z}°</text>
        <line x1="${h1X}" y1="${h1Y}" x2="${h2X}" y2="${h2Y}" stroke="#7dd3fc" stroke-width="1.6"/>
        <line x1="${shipX}" y1="${shipY}" x2="${shipX}" y2="${shipY - 75}" stroke="#e0f2fe" stroke-width="2"/>
        <text x="${shipX + 6}" y="${shipY - 62}" fill="#e0f2fe" font-size="9" font-family="JetBrains Mono, monospace">POLE STAR</text>
        <circle cx="${shipX}" cy="${shipY}" r="4.5" fill="#7ec4a0"/>
      </g>`;
    captionEl.textContent = `Because the Celestial Pole sits straight above Earth's pole, its angle above your horizon (${H0}°) equals your Latitude (${Z}° ${isSouth ? 'S' : 'N'}) directly!`;
  } else {
    svgEl.innerHTML = `
      <defs><clipPath id="globe-clip"><rect x="0" y="0" width="360" height="150"/></clipPath></defs>
      <g clip-path="url(#globe-clip)">
        <circle cx="${cx}" cy="${cy}" r="${R}" fill="#0f2942" stroke="#475569" stroke-width="1.5"/>
        <line x1="${cx}" y1="${cy}" x2="${eqX + 85}" y2="${eqY}" stroke="#f4d58d" stroke-width="1.3" stroke-dasharray="4 3"/>
        <text x="${eqX + 12}" y="${eqY - 5}" fill="#f4d58d" font-size="9" font-family="JetBrains Mono, monospace">SUN OVERHEAD ${decLabel}</text>
        <line x1="${cx}" y1="${cy}" x2="${shipX}" y2="${shipY}" stroke="#7ec4a0" stroke-width="1.4"/>
        <path d="M ${cEqX} ${cEqY} A ${cR} ${cR} 0 0 0 ${cShX} ${cShY}" fill="none" stroke="#f4d58d" stroke-width="2.2"/>
        <text x="${cx + 39}" y="${cy - 8}" fill="#f4d58d" font-size="10" font-weight="700" font-family="JetBrains Mono, monospace">Lat ${Z}°</text>
        <line x1="${h1X}" y1="${h1Y}" x2="${h2X}" y2="${h2Y}" stroke="#7dd3fc" stroke-width="1.6"/>
        <text x="${h2X - 24}" y="${h2Y + 11}" fill="#7dd3fc" font-size="8.5" font-family="JetBrains Mono, monospace">HORIZON</text>
        <line x1="${shipX}" y1="${shipY}" x2="${zEndX}" y2="${zEndY}" stroke="#7ec4a0" stroke-width="1.4" stroke-dasharray="3 3"/>
        <text x="${zEndX - 16}" y="${zEndY - 5}" fill="#7ec4a0" font-size="8.5" font-family="JetBrains Mono, monospace">ZENITH</text>
        <line x1="${shipX}" y1="${shipY}" x2="${sunRayStartX}" y2="${sunRayStartY}" stroke="#fde047" stroke-width="2"/>
        <text x="${sunRayStartX - 54}" y="${sunRayStartY - 6}" fill="#fde047" font-size="9" font-family="JetBrains Mono, monospace">NOON SUN</text>
        <path d="M ${azX} ${azY} A ${aR} ${aR} 0 0 1 ${asX} ${asY}" fill="none" stroke="#f4d58d" stroke-width="2.4"/>
        <text x="${shipX + 24}" y="${shipY - 19}" fill="#f4d58d" font-size="9.5" font-weight="700" font-family="JetBrains Mono, monospace">z=${zd}°</text>
        <path d="M ${asX} ${asY} A ${aR} ${aR} 0 0 1 ${ahX} ${ahY}" fill="none" stroke="#7dd3fc" stroke-width="2"/>
        <text x="${shipX + 33}" y="${shipY + 14}" fill="#7dd3fc" font-size="9.5" font-weight="700" font-family="JetBrains Mono, monospace">H₀=${H0}°</text>
        <circle cx="${shipX}" cy="${shipY}" r="4.5" fill="#7ec4a0"/>
      </g>`;
    const rule = sight.northSun ? 'δ − z' : 'δ + z';
    captionEl.textContent = sight.hasChronometer
      ? `Latitude = ${rule} = ${formatLat(sight.measuredLat)}. Chronometer GMT at local noon shows Earth's rotation (15°/hr) → Longitude ${formatLon(sight.measuredLon)}.`
      : `90° − H₀ (${H0}°) = zenith distance z (${zd}°): how far you are from the latitude where the Sun is overhead today (${decLabel}). Latitude = ${rule} = ${formatLat(sight.measuredLat)}.`;
  }
}

// How much of the deck's sway ends up in a reading (see markSight)
const SWAY_ERROR_SHARE = 0.06;

export function createSextant({ sfx, onSightPlotManual, onSightPlotAuto, onWarpToNoon, onClose }) {
  let noonHeld = false;
  const sideView = createSextantSideView(document.getElementById('sex-side'));
  const plainEl = document.getElementById('sex-plain');
  const overlay = document.getElementById('sextant-overlay');
  const whiteoutEl = document.getElementById('whiteout-overlay');
  const modeTag = document.getElementById('sex-mode-tag');
  const lensBg = document.getElementById('sex-lens-bg');
  const horizonG = document.getElementById('sex-horizon-g');
  const sunDisk = document.getElementById('sex-sun-disk');
  const sunGlare = document.getElementById('sex-sun-glare');
  const sunCore = document.getElementById('sex-sun-core');
  const starDisk = document.getElementById('sex-star-disk');
  const angleVal = document.getElementById('sex-angle-val');
  const noonStatus = document.getElementById('sex-noon-status');
  const sunDirEl = document.getElementById('sex-sun-dir');
  const braceBar = document.getElementById('sex-brace-bar');
  const swayLabel = document.getElementById('sex-sway-label');
  const slider = document.getElementById('sex-slider');
  const shadeBtn = document.getElementById('sex-shade-btn');
  const warpNoonBtn = document.getElementById('sex-warp-noon-btn');
  const braceBtn = document.getElementById('sex-brace-btn');
  const markBtn = document.getElementById('sex-mark-btn');
  const closeBtn = document.getElementById('sex-close-btn');

  const resultCard = document.getElementById('sex-result-card');
  const resultBadge = document.getElementById('sex-result-badge');
  const resultLat = document.getElementById('sex-result-lat');
  const zenithPill = document.getElementById('sex-zenith-pill');
  const diagramSvg = document.getElementById('earth-diagram-svg');
  const diagramCaption = document.getElementById('diagram-caption');
  const formulaEl = document.getElementById('sex-formula');
  const qualityEl = document.getElementById('sex-quality-note');
  const manualBtn = document.getElementById('sex-plot-manual-btn');
  const autoBtn = document.getElementById('sex-plot-auto-btn');
  const retakeBtn = document.getElementById('sex-retake-btn');

  let active = false;
  let indexAngle = 48.0;
  let lastTickAngle = 48.0;
  let bracing = false;
  let shadeOn = false;
  let stamina = 1.0;
  let currentSwayDeg = 0;
  let currentRollDeg = 0;
  let lastSun = null;
  let lastGmtHours = 0;
  let lastShip = null;
  let hasChronometer = false;
  let swayScale = 1.0;
  let lastSight = null;
  let manualPlotsDone = 0;
  let peakSunAltSeen = -99;
  // A refusal ("turn on the shade first") stays on screen for a few seconds. Before, the
  // per-frame status text overwrote it at once, so pressing Mark seemed to do nothing.
  let holdUntil = 0;
  const isTouch = () => document.body.classList.contains('touch-ui');
  const K = (desktop, touch) => (isTouch() ? touch : desktop);
  function say(html, { warn = false, hold = 0 } = {}) {
    if (!hold && performance.now() < holdUntil) return;
    if (hold) holdUntil = performance.now() + hold;
    noonStatus.innerHTML = html;
    noonStatus.classList.toggle('sex-warn', warn);
  }
  function nudge(el) {
    el.classList.remove('nudge');
    void el.offsetWidth;
    el.classList.add('nudge');
  }

  function applyShadeVisuals(isNight) {
    if (isNight) {
      shadeBtn.classList.add('hidden');
      lensBg.setAttribute('fill', 'rgba(4, 10, 22, 0.45)');
      whiteoutEl.style.opacity = '0';
      return;
    }
    shadeBtn.classList.remove('hidden');
    shadeBtn.textContent = `Sun Shade: ${shadeOn ? 'ON' : 'OFF'}`;
    shadeBtn.classList.toggle('shade-on', shadeOn);
    if (shadeOn) {
      lensBg.setAttribute('fill', 'rgba(95, 16, 16, 0.36)');
      sunGlare.setAttribute('fill', 'rgba(239, 68, 68, 0.14)');
      sunCore.setAttribute('fill', '#fca5a5');
      whiteoutEl.style.opacity = '0';
    } else {
      lensBg.setAttribute('fill', 'rgba(255, 248, 220, 0.10)');
      sunGlare.setAttribute('fill', 'rgba(255, 250, 205, 0.75)');
      sunCore.setAttribute('fill', '#ffffff');
    }
  }

  function toggleShade() {
    shadeOn = !shadeOn;
    sfx.playShadeFlip();
    applyShadeVisuals(lastSun && lastSun.altDeg < -2);
  }

  function open(sun, manualPlots, chronoUnlocked = false, shipSwayMult = 1.0) {
    active = true;
    manualPlotsDone = manualPlots;
    hasChronometer = chronoUnlocked;
    swayScale = shipSwayMult;
    lastSun = sun;
    lastSight = null;
    stamina = 1.0;
    peakSunAltSeen = sun.altDeg;
    holdUntil = 0;

    const isNight = sun.altDeg < -2;
    const targetAlt = isNight ? sun.poleStar.altDeg : (sun.altDeg > 10 ? sun.altDeg : 55);
    indexAngle = THREE.MathUtils.clamp(targetAlt - 14, 2, 89);
    lastTickAngle = indexAngle;
    slider.value = indexAngle.toFixed(1);

    sunDisk.classList.toggle('hidden', isNight);
    starDisk.classList.toggle('hidden', !isNight);
    modeTag.textContent = isNight
      ? `SEXTANT · STAR SIGHT (${sun.poleStar.name.toUpperCase()})`
      : hasChronometer
        ? 'SEXTANT + CHRONOMETER · NOON SIGHT FOR A FULL POSITION'
        : 'SEXTANT · NOON SIGHT FOR LATITUDE';

    const slip = document.getElementById('sex-almanac-slip');
    if (slip) slip.textContent = isNight ? '' : `ALMANAC: today the Sun stands overhead at ${formatLat(sun.decDeg ?? 0)}`;
    applyShadeVisuals(isNight);
    resultCard.classList.add('hidden');
    overlay.classList.remove('hidden');
  }

  function close() {
    active = false;
    bracing = false;
    whiteoutEl.style.opacity = '0';
    overlay.classList.add('hidden');
    resultCard.classList.add('hidden');
    onClose?.();
  }

  function adjustAngle(delta) {
    if (!active || !resultCard.classList.contains('hidden')) return;
    indexAngle = THREE.MathUtils.clamp(indexAngle + delta, 2, 89);
    slider.value = indexAngle.toFixed(1);
    if (Math.abs(indexAngle - lastTickAngle) >= 0.45) {
      lastTickAngle = indexAngle;
      sfx.playSextantTick();
    }
  }

  function markSight() {
    if (!active || !lastSun) return;
    const isNight = lastSun.altDeg < -2;

    if (!isNight) {
      if (!shadeOn) {
        say(`Not yet: looking at the Sun without the dark glass would blind you. ${K('Press <kbd>F</kbd> or tap', 'Tap')} <b>Sun Shade</b> first.`, { warn: true, hold: 4000 });
        nudge(shadeBtn);
        sfx.playShoalBump?.();
        return;
      }
      const noonDeltaMin = Math.abs(lastSun.localHours - 12) * 60;
      if (lastSun.altDeg < 5 || noonDeltaMin > 45) {
        say(`Not yet: a latitude sight must be taken at local noon, and it is ${formatClock(lastSun.localHours)}. Tap <b>Warp to 11:45</b>, then follow the Sun up to its peak.`, { warn: true, hold: 4500 });
        nudge(warpNoonBtn);
        return;
      }

      // The lens draws the Sun against the horizon without the deck's sway (both move together),
      // so the reading follows what the player sees: the arm's distance from the Sun, plus a small
      // share of the sway (an unbraced sight is a little rougher, a braced one sharp). The full
      // sway used to count, up to 2-3° (150 nm) off with the Sun sitting right on the line.
      const alignError = (lastSun.altDeg - indexAngle) + currentSwayDeg * SWAY_ERROR_SHARE;
      const observedAlt = THREE.MathUtils.clamp(lastSun.altDeg - alignError, 5, 89.5);
      const northSun = lastSun.azDeg < 90 || lastSun.azDeg > 270;
      const absErr = Math.abs(alignError);
      const decDeg = lastSun.decDeg;

      // A sight taken a little before or after noon sees the Sun below its peak. Navigators
      // "reduced" such a sight to the meridian (an ex-meridian sight) using the time from noon.
      // Solve sin h = sin φ sin δ + cos φ cos δ cos t exactly for latitude φ, taking the root
      // nearer the dead-reckoning latitude. Without this, a sight 30–45 min from noon was 1–2°
      // (60–120 nm) off, which is why sun fixes looked wrong while star fixes were right.
      const tRad = (lastSun.localHours - 12) * 15 * DEG2RAD;
      const dRad = decDeg * DEG2RAD;
      const A = Math.sin(dRad), B = Math.cos(dRad) * Math.cos(tRad);
      const R = Math.hypot(A, B), psi = Math.atan2(B, A);
      const x = Math.asin(THREE.MathUtils.clamp(Math.sin(observedAlt * DEG2RAD) / R, -1, 1));
      const norm = (v) => { let d = v / DEG2RAD; if (d > 90) d = 180 - d; if (d < -90) d = -180 - d; return d; };
      const guess = lastShip ? lastShip.drLat : decDeg + (northSun ? -1 : 1) * (90 - observedAlt);
      const roots = [norm(x - psi), norm(Math.PI - x - psi)];
      let measuredLat = Math.abs(roots[0] - guess) <= Math.abs(roots[1] - guess) ? roots[0] : roots[1];
      if (!Number.isFinite(measuredLat)) measuredLat = northSun ? decDeg - (90 - observedAlt) : decDeg + (90 - observedAlt);
      // The noon altitude this sight corresponds to (what the chart's dividers measure)
      const zenithDist = Math.abs(measuredLat - decDeg);
      const measuredAlt = 90 - zenithDist;
      const sunNorthOfYou = measuredLat <= decDeg;
      const decStr = formatLat(decDeg);

      // Longitude from Chronometer GMT vs Local Solar Time (15° per hour), as continuous degrees East
      let deltaHours = lastSun.localHours - lastGmtHours;
      if (deltaHours < 0) deltaHours += 24;
      let measuredLon = deltaHours * 15;
      // Same continuous °E scale as the chart (east of Greenwich is 360°+ on the Atlantic maps)
      if (lastShip) {
        while (measuredLon - lastShip.drLon > 180) measuredLon -= 360;
        while (lastShip.drLon - measuredLon > 180) measuredLon += 360;
      }
      const lonOffsetFrom180 = measuredLon - 180; // signed offset from 180° meridian on chart

      lastSight = {
        measuredAlt,
        measuredLat,
        measuredLon: hasChronometer ? measuredLon : null,
        lonOffsetFrom180: hasChronometer ? lonOffsetFrom180 : null,
        zenithDist,
        decDeg,
        northSun: sunNorthOfYou,
        absErr,
        isStarSight: false,
        hasChronometer,
      };

      const latLine =
        `Sun noon altitude H₀ = ${measuredAlt.toFixed(1)}° (Sun bears ${sunNorthOfYou ? 'North' : 'South'})\n` +
        `Zenith distance z = 90° − ${measuredAlt.toFixed(1)}° = ${zenithDist.toFixed(1)}°\n` +
        `Almanac declination δ = ${decStr}\n` +
        `Latitude = δ ${sunNorthOfYou ? '−' : '+'} z = ${formatLat(measuredLat)}`;

      if (hasChronometer) {
        resultBadge.textContent = 'YOUR POSITION FROM THE NOON SUN AND THE CHRONOMETER';
        resultLat.textContent = `${formatLat(measuredLat)} · ${formatLon(measuredLon)}`;
        plainEl.innerHTML = `The Sun's height at noon gives your latitude (how far south or north you are). The chronometer says it is ${formatClock(lastGmtHours)} at Greenwich while it is noon here, and that time difference gives your longitude. Together they put you on the chart.`;
        zenithPill.textContent = `GMT ${formatClock(lastGmtHours)} → ${formatLon(measuredLon)}`;
        formulaEl.textContent =
          `${latLine}\n` +
          `Chronometer GMT ${formatClock(lastGmtHours)} vs Local Sun ${formatClock(lastSun.localHours)}: ` +
          `${deltaHours.toFixed(2)} h × 15°/h = ${measuredLon.toFixed(1)}° E of Greenwich (${formatLon(measuredLon)})`;
      } else {
        resultBadge.textContent = 'YOUR LATITUDE FROM THE NOON SUN';
        resultLat.textContent = `You are at ${formatLat(measuredLat).replace(/S$/, 'South').replace(/N$/, 'North')}`;
        plainEl.innerHTML = `The higher the noon Sun, the closer you are to where it stands overhead today. That tells you how far ${measuredLat < 0 ? 'south' : 'north'} you are, but not how far east or west: for that you need a clock that keeps Greenwich time.`;
        zenithPill.textContent = `z = ${zenithDist.toFixed(1)}° · δ = ${decStr}`;
        formulaEl.textContent =
          `${latLine}\n` +
          `Longitude: needs the Marine Chronometer`;
      }

      if (absErr < 0.35) qualityEl.textContent = 'A good, sharp sight.';
      else if (absErr < 1.1) qualityEl.textContent = 'A fair sight: the deck was moving a little. Holding Space steadies you.';
      else qualityEl.textContent = 'A rough sight: the Sun was not quite on the horizon line. You can plot it anyway or take it again.';
      const minsFromNoon = Math.round(Math.abs(lastSun.localHours - 12) * 60);
      if (minsFromNoon > 3) {
        qualityEl.textContent += ` Taken ${minsFromNoon} minutes from noon, so the Sun was ${(measuredAlt - observedAlt).toFixed(1)}° below its peak; the latitude is worked from the time, as navigators did.`;
      }
    } else {
      const pole = lastSun.poleStar;
      const alignError = (pole.altDeg - indexAngle) + currentSwayDeg * SWAY_ERROR_SHARE;
      const measuredAlt = THREE.MathUtils.clamp(pole.altDeg - alignError, 5, 89.5);
      const latMag = measuredAlt;
      const measuredLat = pole.isSouth ? -latMag : latMag;
      const absErr = Math.abs(alignError);

      lastSight = {
        measuredAlt,
        measuredLat,
        measuredLon: null,
        lonOffsetFrom180: null,
        zenithDist: latMag,
        absErr,
        isStarSight: true,
        hasChronometer: false,
      };
      resultBadge.textContent = 'YOUR LATITUDE FROM THE STARS';
      resultLat.textContent = `You are at ${latMag.toFixed(1)}° ${pole.isSouth ? 'South' : 'North'}`;
      plainEl.innerHTML = `The height of the celestial pole above the horizon equals your latitude, so a star sight tells you how far ${pole.isSouth ? 'south' : 'north'} you are.`;
      zenithPill.textContent = `POLE ALT: ${measuredAlt.toFixed(1)}°`;
      formulaEl.textContent =
        `Target: ${pole.name} (South Celestial Pole)\n` +
        `Measured Star Altitude (H₀) = ${measuredAlt.toFixed(1)}°\n` +
        `Pole Altitude = Latitude → ${latMag.toFixed(1)}° ${pole.isSouth ? 'South' : 'North'}`;

      qualityEl.textContent = absErr < 0.45
        ? 'A good, sharp sight.'
        : 'A fair sight: the deck was moving a little. Holding Space steadies you.';
    }

    sfx.playShipBell(false);
    renderCurvedEarthDiagram(diagramSvg, diagramCaption, lastSight);

    autoBtn.classList.toggle('hidden', manualPlotsDone < 2);
    manualBtn.textContent = manualPlotsDone < 2
      ? 'Plot It on the Chart'
      : 'Plot It Myself';
    resultCard.classList.remove('hidden');
  }

  slider.addEventListener('input', () => {
    indexAngle = parseFloat(slider.value);
    if (Math.abs(indexAngle - lastTickAngle) >= 0.45) {
      lastTickAngle = indexAngle;
      sfx.playSextantTick();
    }
  });
  window.addEventListener('wheel', (e) => {
    if (!active) return;
    e.preventDefault();
    adjustAngle(e.deltaY > 0 ? -0.25 : 0.25);
  }, { passive: false });

  const setBrace = (v) => { bracing = v; braceBtn.classList.toggle('on', v); };
  braceBtn.addEventListener('pointerdown', () => setBrace(true));
  braceBtn.addEventListener('pointerup', () => setBrace(false));
  braceBtn.addEventListener('pointerleave', () => setBrace(false));

  shadeBtn.addEventListener('click', toggleShade);
  markBtn.addEventListener('click', markSight);
  closeBtn.addEventListener('click', close);
  warpNoonBtn.addEventListener('click', () => onWarpToNoon?.());
  retakeBtn.addEventListener('click', () => resultCard.classList.add('hidden'));
  manualBtn.addEventListener('click', () => {
    if (!lastSight) return;
    const s = lastSight;
    close();
    onSightPlotManual?.(s);
  });
  autoBtn.addEventListener('click', () => {
    if (!lastSight) return;
    const s = lastSight;
    close();
    onSightPlotAuto?.(s);
  });

  return {
    isActive: () => active,
    open, close, adjustAngle, markSight, setBracing: setBrace, toggleShade,

    setNoonHeld(v) { noonHeld = !!v; },

    getNoonTrackMultiplier(sun) {
      if (!active || !resultCard.classList.contains('hidden')) return 1;
      const isNight = sun.altDeg < -2;
      // Normal speed while the sextant is up: a sight off noon is now worked from the time, so
      // there is no need to race the Sun to its peak (the old 14× clock moved it mid-sight)
      void sun;
      return 1;
    },

    update(dt, waveTime, shipState, sun, gmtHours) {
      if (!active) return;
      lastSun = sun;
      lastGmtHours = gmtHours;
      lastShip = shipState;

      const effectiveBrace = bracing && stamina > 0.04;
      stamina = THREE.MathUtils.clamp(stamina + (effectiveBrace ? -dt * 0.22 : dt * 0.30), 0, 1);
      braceBar.style.width = `${Math.round(stamina * 100)}%`;
      swayLabel.textContent = effectiveBrace ? 'STEADYING…' : 'HOLD SPACE';

      const swayMult = (effectiveBrace ? 0.14 : 1.0) * swayScale;
      const organicPitch = Math.sin(waveTime * 1.9) * 1.35 + Math.cos(waveTime * 3.1) * 0.5;
      currentSwayDeg = (shipState.pitch * 18 + organicPitch) * swayMult;
      currentRollDeg = (shipState.roll * 26 + Math.sin(waveTime * 1.4) * 3.0) * swayMult;

      const pxPerDeg = 11;
      const horizonY = currentSwayDeg * pxPerDeg;
      horizonG.setAttribute('transform', `translate(0, ${horizonY.toFixed(1)}) rotate(${currentRollDeg.toFixed(1)})`);

      const isNight = sun.altDeg < -2;
      sunDisk.classList.toggle('hidden', isNight);
      starDisk.classList.toggle('hidden', !isNight);
      applyShadeVisuals(isNight);

      sideView.update(indexAngle, isNight ? sun.poleStar.altDeg : sun.altDeg, { isStar: isNight });
      if (!isNight) {
        const sunOffsetY = horizonY - (sun.altDeg - indexAngle) * pxPerDeg - 11;
        sunDisk.setAttribute('transform', `translate(0, ${THREE.MathUtils.clamp(sunOffsetY, -180, 180).toFixed(1)})`);
        sunDirEl.textContent = `SUN BEARING: ${Math.round(sun.azDeg)}°`;

        const angularDistToCenter = Math.abs((sun.altDeg + currentSwayDeg) - indexAngle);
        const noonDeltaMin = Math.abs(sun.localHours - 12) * 60;
        const inWindow = noonDeltaMin <= 45 && sun.altDeg >= 5;
        warpNoonBtn.classList.toggle('hidden', inWindow);
        if (sun.altDeg > peakSunAltSeen) peakSunAltSeen = sun.altDeg;
        const isDipping = sun.localHours > 12.01 && (peakSunAltSeen - sun.altDeg) > 0.03;
        // How far the Sun's lower edge sits from the horizon, ignoring the deck's sway
        const offDeg = sun.altDeg - indexAngle;
        const armHint = offDeg > 0
          ? K('raise the arm (<kbd>W</kbd> or scroll up)', 'drag up on the lens')
          : K('lower the arm (<kbd>S</kbd> or scroll down)', 'drag down on the lens');

        if (!shadeOn && sun.altDeg > 2 && angularDistToCenter < 12) {
          const glareIntensity = THREE.MathUtils.clamp(1.0 - (angularDistToCenter / 12), 0, 1);
          whiteoutEl.style.opacity = (Math.pow(glareIntensity, 1.3) * 0.96).toFixed(2);
        } else {
          whiteoutEl.style.opacity = '0';
        }

        if (resultCard.classList.contains('hidden')) {
          // One clear next step at a time: shade → noon → bring the Sun to the horizon → mark
          if (!shadeOn) {
            say(`<b>Step 1:</b> ${K('press <kbd>F</kbd> or tap', 'tap')} <b>Sun Shade</b> to flip down the dark glass. You can't look at the Sun without it.`);
          } else if (!inWindow) {
            say(`<b>Step 2:</b> it is ${formatClock(sun.localHours)} local time. A latitude sight is taken at noon: tap <b>Warp to 11:45</b>.`);
          } else if (Math.abs(offDeg) > 0.3) {
            say(`<b>Step 3:</b> the Sun is ${Math.abs(offDeg).toFixed(1)}° ${offDeg > 0 ? 'above' : 'below'} the horizon line: ${armHint} until its lower edge just touches the line.`);
          } else if (noonHeld && sun.localHours > 11.9) {
            say(`<b>Mark now!</b> It is noon and the Sun is at its highest. ${K('Hold <kbd>Space</kbd> to steady, then press <kbd>Enter</kbd>', 'Hold <b>Brace</b>, then tap <b>Mark Sight</b>')}.`);
          } else if (isDipping) {
            say(`<b>Mark now!</b> The Sun has passed its noon peak (${formatClock(sun.localHours)}). ${K('Hold <kbd>Space</kbd> to steady, then press <kbd>Enter</kbd>', 'Hold <b>Brace</b>, then tap <b>Mark Sight</b>')}.`);
          } else {
            say(`<b>Mark now!</b> The Sun's lower edge is on the horizon line. ${K('Hold <kbd>Space</kbd> to steady, then press <kbd>Enter</kbd>', 'Hold <b>Brace</b>, then tap <b>Mark Sight</b>')}.`);
          }
        }
      } else {
        whiteoutEl.style.opacity = '0';
        const starOffsetY = horizonY - (sun.poleStar.altDeg - indexAngle) * pxPerDeg;
        starDisk.setAttribute('transform', `translate(0, ${THREE.MathUtils.clamp(starOffsetY, -180, 180).toFixed(1)})`);
        sunDirEl.textContent = `STAR BEARING: ${Math.round(sun.poleStar.azDeg)}°`;
        warpNoonBtn.classList.remove('hidden');
        if (resultCard.classList.contains('hidden')) {
          say(`NIGHT SIGHT (${formatClock(sun.localHours)}): bring ${sun.poleStar.name} down to the horizon line, then ${K('press <kbd>Enter</kbd>', 'tap <b>Mark Sight</b>')}.`);
        }
      }

      angleVal.textContent = `${indexAngle.toFixed(1)}°`;
    },
  };
}