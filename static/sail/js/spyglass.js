import * as THREE from 'three';
import { ISLANDS, RAD2DEG, latLonDeltaToMeters } from './world.js?v=20261206a';

export function createSpyglass({ sfx, earthTheater = null, onMarkBearing }) {
  const overlay = document.getElementById('spyglass-overlay');
  const whiteoutEl = document.getElementById('whiteout-overlay');
  const statusEl = document.getElementById('spy-target-status');
  const bearingEl = document.getElementById('spy-bearing');
  const zoomEl = document.getElementById('spy-zoom');
  const markBtn = document.getElementById('spy-mark-btn');
  const closeBtn = document.getElementById('spy-close-btn');

  let active = false;
  let lookYaw = 0;
  let lookPitch = 0.02;
  let fov = 14;
  let lockedTarget = null;

  function open(shipHeading) {
    active = true;
    lookYaw = shipHeading;
    lookPitch = 0.02;
    fov = 14;
    lockedTarget = null;
    sfx.playSpyglassSlide(true);
    overlay.classList.remove('hidden');
  }

  function close() {
    if (active) sfx.playSpyglassSlide(false);
    active = false;
    whiteoutEl.style.opacity = '0';
    overlay.classList.add('hidden');
  }

  function markBearing() {
    if (!active) return;
    const brgDeg = Math.round(((lookYaw * RAD2DEG) % 360 + 360) % 360);
    if (!lockedTarget) {
      statusEl.textContent = earthTheater && earthTheater.isActive()
        ? 'No coastline on this bearing. Center land in the crosshair before marking!'
        : 'Center an island peak in the crosshair before marking a bearing!';
      return;
    }
    onMarkBearing?.({
      island: lockedTarget?.island || null,
      landHit: lockedTarget?.landHit || null,
      bearingRad: lookYaw,
      bearingDeg: brgDeg,
    });
  }

  markBtn.addEventListener('click', markBearing);
  closeBtn.addEventListener('click', close);
  window.addEventListener('wheel', (e) => {
    if (!active) return;
    e.preventDefault();
    fov = THREE.MathUtils.clamp(fov + (e.deltaY > 0 ? 1.5 : -1.5), 7, 26);
  }, { passive: false });

  return {
    isActive: () => active,
    open, close, markBearing,
    getFov: () => fov,
    pan(dYaw, dPitch) {
      lookYaw = (lookYaw + dYaw + Math.PI * 2) % (Math.PI * 2);
      lookPitch = THREE.MathUtils.clamp(lookPitch + dPitch, -0.18, 0.35);
    },
    update(camera, shipState, sun, maxRangeMeters = 14000) {
      if (!active) return;
      const lookDir = new THREE.Vector3(
        Math.sin(lookYaw) * Math.cos(lookPitch),
        Math.sin(lookPitch),
        -Math.cos(lookYaw) * Math.cos(lookPitch)
      ).normalize();

      camera.position.set(0, 7.5, 0);
      camera.lookAt(lookDir.clone().multiplyScalar(1000));

      const brgDeg = Math.round(((lookYaw * RAD2DEG) % 360 + 360) % 360);
      bearingEl.textContent = `BEARING: ${String(brgDeg).padStart(3, '0')}°`;
      zoomEl.textContent = `MAG: ${(56 / fov).toFixed(1)}×`;

      const sunAngleDeg = Math.acos(THREE.MathUtils.clamp(lookDir.dot(sun.dir), -1, 1)) * RAD2DEG;
      if (sun.altDeg > 1 && sunAngleDeg < 14) {
        const glare = Math.pow(1.0 - sunAngleDeg / 14, 1.3) * 0.96;
        whiteoutEl.style.opacity = glare.toFixed(2);
        lockedTarget = null;
        statusEl.textContent = '☀ BLINDING GLARE! Swing the spyglass away from the Sun!';
        return;
      }
      whiteoutEl.style.opacity = '0';
      lockedTarget = null;

      if (earthTheater && earthTheater.isActive()) {
        const hit = earthTheater.raycastLandAlongBearing(shipState.lat, shipState.lon, lookYaw, maxRangeMeters);
        if (hit) {
          lockedTarget = { landHit: hit };
          const nm = (hit.distMeters / 1852).toFixed(1);
          statusEl.textContent = `COASTLINE SIGHTED (${nm} nm, elev ~${hit.elevM}m) — Press Mark Bearing [Enter] to plot LOP!`;
        } else {
          statusEl.textContent = 'Open sea on this bearing. Sweep toward land to sight the coast.';
        }
        return;
      }

      let spottedText = 'Sweep the horizon with mouse drag or A/D · Scroll to zoom';
      for (const isl of ISLANDS) {
        const { dx, dz } = latLonDeltaToMeters(isl.lat, isl.lon, shipState.lat, shipState.lon);
        const dist = Math.hypot(dx, dz);
        if (dist > maxRangeMeters) continue;
        const toIsl = new THREE.Vector3(dx, 25, dz).normalize();
        const angErr = Math.acos(THREE.MathUtils.clamp(lookDir.dot(toIsl), -1, 1)) * RAD2DEG;
        // Must be near the crosshair: tolerance shrinks as you zoom in
        if (angErr < Math.max(1.2, fov * 0.12)) {
          lockedTarget = { island: isl };
          const nm = (dist / 1852).toFixed(1);
          spottedText = isl.charted
            ? `CHARTED: ${isl.name} (${nm} nm · bearing ${String(brgDeg).padStart(3, '0')}°)`
            : `TARGET LOCKED: ${isl.name} (${nm} nm) — Press Mark Bearing [Enter] to plot Line of Position!`;
          break;
        }
      }
      statusEl.textContent = spottedText;
    },
  };
}
