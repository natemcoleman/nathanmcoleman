import * as THREE from 'three';
import {
  DEG2RAD, METERS_PER_DEG, ISLANDS,
  latLonDeltaToMeters, getWindAt, getCurrentAt,
  loadKenneyModel, onModelsUpdatedListeners,
} from './world.js';
import { sampleWaveHeight, sampleWaveSlope } from './ocean.js';

export const SAIL_STATES = [
  { name: 'FURLED', mult: 0.0 },
  { name: 'REEFED', mult: 0.55 },
  { name: 'FULL',   mult: 1.0 },
];

export const SHIP_TIERS = [
  {
    id: 'cutter',
    name: 'Survey Cutter',
    subtitle: 'Tier 1 · Coastal Dispatch Boat',
    glbName: 'ship-small',
    height: 15,
    speedMult: 1.0,
    swayMult: 1.0,
    fogRadiusDeg: 0.65,
    spyglassRange: 11500,
    unlockText: 'Starting vessel',
    isUnlocked: () => true,
    desc: 'Agile single-masted cutter ideal for tight coastal soundings and learning meridian sights. Lively roll in open-ocean swells.',
  },
  {
    id: 'bark',
    name: 'Ocean Bark (Endeavour)',
    subtitle: 'Tier 2 · Converted Collier Bark',
    glbName: 'ship-medium',
    height: 19,
    speedMult: 1.24,
    swayMult: 0.70,
    fogRadiusDeg: 0.85,
    spyglassRange: 14500,
    unlockText: 'Chart 2 islands (1 new landfall)',
    isUnlocked: (islands) => islands.filter((i) => i.charted).length >= 2,
    desc: 'Sturdy flat-floored bark modeled on HMS Endeavour. Carries more canvas on broad reaches and cuts sextant deck sway by 30%.',
  },
  {
    id: 'explorer',
    name: 'Explorer Ship (Resolution)',
    subtitle: 'Tier 3 · Royal Society Flagship',
    glbName: 'ship-large',
    height: 23,
    speedMult: 1.48,
    swayMult: 0.50,
    fogRadiusDeg: 1.10,
    spyglassRange: 18000,
    unlockText: 'Chart 3 islands & map 2 coastal reefs',
    isUnlocked: (islands) => islands.filter((i) => i.charted).length >= 3 && islands.filter((i) => i.reefsMapped).length >= 2,
    desc: 'Full-rigged expedition ship modeled on HMS Resolution. High crow’s-nest lookout range, fast ocean passages, and 50% steadier deck.',
  },
];

const MODEL_YAW_OFFSET = Math.PI;

function buildProceduralShip(tierIdx = 0) {
  const g = new THREE.Group();
  const scale = 1 + tierIdx * 0.24;
  const hull = new THREE.Mesh(
    new THREE.BoxGeometry(3.8 * scale, 2.2 * scale, 11 * scale),
    new THREE.MeshStandardMaterial({ color: tierIdx === 2 ? 0x4a2c18 : 0x6b4226, roughness: 0.85 })
  );
  hull.position.y = 0.6 * scale;
  const bow = new THREE.Mesh(
    new THREE.ConeGeometry(2.6 * scale, 4.2 * scale, 4),
    new THREE.MeshStandardMaterial({ color: 0x5c3720, roughness: 0.85 })
  );
  bow.rotation.set(-Math.PI / 2, Math.PI / 4, 0);
  bow.position.set(0, 0.7 * scale, -7.2 * scale);

  const masts = tierIdx + 1;
  for (let m = 0; m < masts; m++) {
    const zOff = (m - (masts - 1) * 0.5) * 4.2 * scale;
    const mastH = (13 - m * 1.4) * scale;
    const mast = new THREE.Mesh(
      new THREE.CylinderGeometry(0.18 * scale, 0.25 * scale, mastH, 8),
      new THREE.MeshStandardMaterial({ color: 0x8b6240 })
    );
    mast.position.set(0, mastH * 0.55, zOff);
    const sail = new THREE.Mesh(
      new THREE.PlaneGeometry(5.6 * scale, 6.8 * scale),
      new THREE.MeshStandardMaterial({ color: 0xf1e8d2, side: THREE.DoubleSide, roughness: 0.9 })
    );
    sail.position.set(0, mastH * 0.62, zOff - 0.5);
    g.add(mast, sail);
  }
  g.add(hull, bow);
  return g;
}

export function createShip(scene, { sfx, earthTheater = null, onShoalContact }) {
  const root = new THREE.Group();
  const hullGroup = new THREE.Group();
  root.add(hullGroup);
  scene.add(root);

  let tierIdx = 0;
  let currentHullMesh = buildProceduralShip(0);
  hullGroup.add(currentHullMesh);
  let loadedAssetName = 'Procedural Cutter';
  let shoalCooldown = 0;

  function loadCurrentTierMesh() {
    const tier = SHIP_TIERS[tierIdx];
    hullGroup.remove(currentHullMesh);
    currentHullMesh = buildProceduralShip(tierIdx);
    hullGroup.add(currentHullMesh);
    loadedAssetName = `Procedural ${tier.name}`;

    loadKenneyModel(tier.glbName, tier.height).then((model) => {
      const badge = document.getElementById('asset-badge');
      if (!model || SHIP_TIERS[tierIdx].id !== tier.id) return;
      hullGroup.remove(currentHullMesh);
      model.rotation.y = MODEL_YAW_OFFSET;
      model.position.y = -0.6;
      hullGroup.add(model);
      currentHullMesh = model;
      loadedAssetName = `Kenney ${tier.glbName}.glb`;
      if (badge) badge.textContent = loadedAssetName;
    });
  }

  loadCurrentTierMesh();
  onModelsUpdatedListeners.push(loadCurrentTierMesh);

  const state = {
    lat: -34.28, lon: 170.05, heading: 0.65,
    sailIdx: 0, speedKnots: 0,
    worldOffsetX: 0, worldOffsetZ: 0,
    pitch: 0, roll: 0,
    drLat: -34.28, drLon: 170.05,
    drTrack: [{ lat: -34.28, lon: 170.05 }],
    drUncertaintyDeg: 0.04, drSampleAccum: 0,
  };

  function resetPosition(lat, lon, heading = 0.0) {
    // If requested spawn is on dry land in a real theater, nudge outward in rings to open water
    let safeLat = lat, safeLon = lon;
    if (earthTheater && earthTheater.isActive() && earthTheater.isLand(safeLat, safeLon)) {
      outer: for (let r = 1; r <= 30; r++) {
        const dDeg = r * 0.05;
        for (let a = 0; a < 16; a++) {
          const ang = (a / 16) * Math.PI * 2;
          const tLat = lat + Math.sin(ang) * dDeg;
          const tLon = lon + Math.cos(ang) * dDeg;
          if (!earthTheater.isLand(tLat, tLon)) {
            safeLat = tLat;
            safeLon = tLon;
            break outer;
          }
        }
      }
    }

    state.lat = safeLat;
    state.lon = safeLon;
    state.drLat = safeLat;
    state.drLon = safeLon;
    state.heading = heading;
    state.sailIdx = 0;
    state.speedKnots = 0;
    state.drTrack = [{ lat: safeLat, lon: safeLon }];
    state.drUncertaintyDeg = 0.04;
  }

  return {
    root,
    state,
    resetPosition,
    getTier: () => SHIP_TIERS[tierIdx],
    getTierIndex: () => tierIdx,
    setTier(idx) {
      const next = THREE.MathUtils.clamp(idx, 0, SHIP_TIERS.length - 1);
      if (next === tierIdx) return;
      tierIdx = next;
      loadCurrentTierMesh();
    },
    getAssetName: () => loadedAssetName,

    stepSail(delta) {
      const prev = state.sailIdx;
      state.sailIdx = THREE.MathUtils.clamp(state.sailIdx + delta, 0, SAIL_STATES.length - 1);
      if (state.sailIdx !== prev) sfx.playSailTrim(state.sailIdx > prev);
    },

    setSail(idx) {
      state.sailIdx = THREE.MathUtils.clamp(idx, 0, SAIL_STATES.length - 1);
    },

    applyCelestialFix(measuredLat, measuredLon = null) {
      state.drLat = measuredLat;
      if (typeof measuredLon === 'number') {
        state.drLon = measuredLon;
        state.drUncertaintyDeg = 0.05;
      } else {
        state.drUncertaintyDeg = Math.max(0.08, state.drUncertaintyDeg * 0.55);
      }
      state.drTrack.push({ lat: state.drLat, lon: state.drLon, fix: true });
    },

    computeSurveyOrbitSteer(island, targetRadiusMeters) {
      const { dx, dz } = latLonDeltaToMeters(state.lat, state.lon, island.lat, island.lon);
      const dist = Math.max(1, Math.hypot(dx, dz));
      const outEast = dx / dist, outNorth = -dz / dist;
      const tanEast = outNorth, tanNorth = -outEast;

      const radialErr = THREE.MathUtils.clamp((dist - targetRadiusMeters) / 450, -0.75, 0.75);
      const desEast = tanEast - outEast * radialErr;
      const desNorth = tanNorth - outNorth * radialErr;
      const desiredHeading = (Math.atan2(desEast, desNorth) + Math.PI * 2) % (Math.PI * 2);

      const diff = Math.atan2(Math.sin(desiredHeading - state.heading), Math.cos(desiredHeading - state.heading));
      return THREE.MathUtils.clamp(diff * 2.2, -1, 1);
    },

    update(dtReal, dtSim, waveTime, gmtHours, steerInput, autopilotActive = false) {
      shoalCooldown = Math.max(0, shoalCooldown - dtReal);
      const tier = SHIP_TIERS[tierIdx];

      const turnRate = 0.92 * (0.62 + 0.38 * Math.min(1, state.speedKnots / 8));
      state.heading = (state.heading + steerInput * turnRate * dtReal + Math.PI * 2) % (Math.PI * 2);

      const wind = getWindAt(state.lat, state.lon, gmtHours);
      const windFrom = (wind.dirTo + Math.PI) % (Math.PI * 2);
      const relAngle = Math.abs(Math.atan2(Math.sin(state.heading - windFrom), Math.cos(state.heading - windFrom)));

      let sailEff = 1.0;
      if (relAngle < 0.56) sailEff = autopilotActive ? 0.65 : 0.28;
      else if (relAngle < 1.1) sailEff = 0.82;
      else if (relAngle < 2.4) sailEff = 1.15;
      else sailEff = 0.90;

      const targetKnots = wind.knots * 0.78 * tier.speedMult * SAIL_STATES[state.sailIdx].mult * sailEff;
      state.speedKnots += (targetKnots - state.speedKnots) * Math.min(1, dtReal * 2.5);

      const KNOT_TO_MPS = 1.85;
      const subSteps = dtSim > 0 ? Math.min(12, Math.max(1, Math.ceil(dtSim / 0.4))) : 0;
      const stepDt = subSteps > 0 ? dtSim / subSteps : 0;
      const useRealEarth = earthTheater && earthTheater.isActive();

      let scrapedShoal = false;
      for (let s = 0; s < subSteps; s++) {
        const boatMps = state.speedKnots * KNOT_TO_MPS;
        const fwdEast = Math.sin(state.heading) * boatMps;
        const fwdNorth = Math.cos(state.heading) * boatMps;

        const curr = getCurrentAt(state.lat, state.lon);
        const trueEast = fwdEast + curr.uEast * KNOT_TO_MPS;
        const trueNorth = fwdNorth + curr.vNorth * KNOT_TO_MPS;

        const cosLat = Math.cos(state.lat * DEG2RAD);
        let nextLat = state.lat + (trueNorth * stepDt) / METERS_PER_DEG;
        let nextLon = state.lon + (trueEast * stepDt) / (METERS_PER_DEG * cosLat);

        if (useRealEarth) {
          // Real NASA coastline collision: test separate lat/lon axes so ship slides along shores
          if (earthTheater.isLand(nextLat, nextLon)) {
            scrapedShoal = true;
            if (!earthTheater.isLand(state.lat, nextLon)) {
              nextLat = state.lat;
            } else if (!earthTheater.isLand(nextLat, state.lon)) {
              nextLon = state.lon;
            } else {
              nextLat = state.lat;
              nextLon = state.lon;
            }
          }
        } else {
          for (const isl of ISLANDS) {
            const minR = isl.radius * 1.24;
            const { dx, dz } = latLonDeltaToMeters(nextLat, nextLon, isl.lat, isl.lon);
            const dist = Math.hypot(dx, dz);
            if (dist < minR) {
              const nx = dist > 0.01 ? dx / dist : 0;
              const nz = dist > 0.01 ? dz / dist : -1;
              nextLat = isl.lat + (-nz * minR) / METERS_PER_DEG;
              nextLon = isl.lon + (nx * minR) / (METERS_PER_DEG * Math.cos(isl.lat * DEG2RAD));
              scrapedShoal = true;
            }
          }
        }

        const actualEast = (nextLon - state.lon) * METERS_PER_DEG * cosLat;
        const actualNorth = (nextLat - state.lat) * METERS_PER_DEG;
        state.lat = nextLat;
        state.lon = nextLon;
        state.worldOffsetX += actualEast;
        state.worldOffsetZ -= actualNorth;

        const drCos = Math.cos(state.drLat * DEG2RAD);
        state.drLat += (fwdNorth * stepDt) / METERS_PER_DEG;
        state.drLon += (fwdEast * stepDt) / (METERS_PER_DEG * drCos);
      }

      if (scrapedShoal) {
        state.speedKnots = Math.max(2.5, state.speedKnots * 0.88);
        if (shoalCooldown <= 0 && !autopilotActive) {
          shoalCooldown = 3.0;
          sfx.playShoalBump();
          onShoalContact?.();
        }
      }

      if (dtSim > 0) {
        state.drUncertaintyDeg = Math.min(1.8, state.drUncertaintyDeg + (dtSim * 0.00018));
        state.drSampleAccum += dtSim;
        if (state.drSampleAccum > 40 && state.speedKnots > 0.3) {
          state.drSampleAccum = 0;
          state.drTrack.push({ lat: state.drLat, lon: state.drLon });
          if (state.drTrack.length > 260) state.drTrack.shift();
        }
      }

      const h = sampleWaveHeight(state.worldOffsetX, state.worldOffsetZ, waveTime);
      const slope = sampleWaveSlope(state.worldOffsetX, state.worldOffsetZ, waveTime);
      const cosH = Math.cos(state.heading), sinH = Math.sin(state.heading);
      const targetPitch = (slope.dydx * sinH - slope.dydz * cosH) * 2.4 * tier.swayMult;
      const targetRoll = (slope.dydx * cosH + slope.dydz * sinH) * 3.1 * tier.swayMult + steerInput * -0.06;

      state.pitch += (targetPitch - state.pitch) * Math.min(1, dtReal * 5);
      state.roll += (targetRoll - state.roll) * Math.min(1, dtReal * 5);

      root.position.set(0, h, 0);
      root.rotation.set(0, -state.heading, 0);
      hullGroup.rotation.set(state.pitch, 0, state.roll);

      return { wind, curr: getCurrentAt(state.lat, state.lon) };
    },
  };
}