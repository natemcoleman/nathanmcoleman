import * as THREE from 'three';
import {
  DEG2RAD, METERS_PER_DEG, SPEED_FACTOR, ISLANDS,
  latLonDeltaToMeters, getWindAt, getCurrentAt,
  loadKenneyModel, onModelsUpdatedListeners, progressContext,
} from './world.js?v=20261216f';
import { sampleWaveHeight, sampleWaveSlope } from './ocean.js?v=20261216f';
import { iceAt } from './ice.js?v=20261216f';

// `furl` is how much canvas is shown: 1 = fully set, small = rolled up tight under the yard.
export const SAIL_STATES = [
  { name: 'FURLED', mult: 0.0, furl: 0.07 },
  { name: 'REEFED', mult: 0.55, furl: 0.55 },
  { name: 'FULL',   mult: 1.0, furl: 1.0 },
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
    unlockText: 'Chart 2 islands (1 new landfall) · Cook: yours from the start · other voyages: make 3 landfalls',
    isUnlocked: (islands) => (progressContext.mode === 'pacific'
      ? progressContext.missionId === 'cook' || progressContext.missionId === 'free' || progressContext.landfallsFound >= 3
      : islands.filter((i) => i.charted).length >= 2),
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
    unlockText: 'Chart 3 islands & map 2 coastal reefs · Pacific: 7 landfalls & 2 coasts charted',
    isUnlocked: (islands) => (progressContext.mode === 'pacific'
      ? progressContext.missionId === 'free' || (progressContext.landfallsFound >= 7 && progressContext.regionsCharted >= 2)
      : (progressContext.tutorialTier || 0) >= 2
        || (islands.filter((i) => i.charted).length >= 3 && islands.filter((i) => i.reefsMapped).length >= 2)),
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
    sail.name = `sail-proc-${m}`;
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
  let boatMode = false; // an open boat (longboat, launch, James Caird): Kenney rowboat with a mast and lugsail
  let currentHullMesh = buildProceduralShip(0);
  hullGroup.add(currentHullMesh);
  let loadedAssetName = 'Procedural Cutter';
  let shoalCooldown = 0;
  let sailNodes = [];
  let furlAmount = SAIL_STATES[0].furl;

  // Find the sail meshes (Kenney models name them sail-a / sail-b) and remember their rest pose.
  // Furling scales each sail up toward its yard, so the canvas visibly rolls up or drops.
  function collectSails(root) {
    const found = [];
    root.updateMatrixWorld(true);
    root.traverse((o) => {
      if (!o.isMesh || !/^sail/i.test(o.name)) return;
      if (!o.geometry.boundingBox) o.geometry.computeBoundingBox();
      const bb = o.geometry.boundingBox;
      found.push({
        node: o,
        baseY: o.position.y,
        baseScale: o.scale.clone(),
        minY: bb.min.y,
        maxY: bb.max.y,
      });
    });
    return found;
  }

  function applyFurl(amount) {
    for (const s of sailNodes) {
      s.node.visible = amount > 0.1;
      const sy = s.baseScale.y * amount;
      s.node.scale.set(s.baseScale.x, sy, s.baseScale.z * (0.35 + 0.65 * amount));
      // Keep the top edge (the yard) fixed while the bottom edge rises
      const topRest = s.baseY + s.maxY * s.baseScale.y;
      s.node.position.y = topRest - s.maxY * sy;
    }
  }

  function loadCurrentTierMesh() {
    const tier = SHIP_TIERS[tierIdx];
    hullGroup.remove(currentHullMesh);
    currentHullMesh = buildProceduralShip(tierIdx);
    hullGroup.add(currentHullMesh);
    sailNodes = collectSails(currentHullMesh);
    applyFurl(furlAmount);
    loadedAssetName = `Procedural ${tier.name}`;

    if (boatMode) {
      loadKenneyModel('boat-row-large', 2.3).then((boat) => {
        if (!boat || !boatMode) return;
        hullGroup.remove(currentHullMesh);
        const g = new THREE.Group();
        boat.rotation.y = MODEL_YAW_OFFSET;
        g.add(boat);
        const wood = new THREE.MeshStandardMaterial({ color: 0x6b4a2b, roughness: 0.9 });
        const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.14, 7.5, 8), wood);
        mast.position.set(0, 4.2, -0.6);
        const yard = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 3.6, 6), wood);
        yard.rotation.z = Math.PI / 2 - 0.25;
        yard.position.set(0, 7.2, -0.35);
        // A lugsail hung from the yard; named like the Kenney sails so it furls with the sail setting
        const sailGeo = new THREE.PlaneGeometry(3.4, 4.6);
        sailGeo.translate(0, -2.3, 0);
        const sail = new THREE.Mesh(sailGeo, new THREE.MeshStandardMaterial({ color: 0xe8dcc0, emissive: 0x4a4436, roughness: 0.95, side: THREE.DoubleSide }));
        sail.name = 'sail-boat';
        sail.rotation.y = 0.12; // set nearly square across the boat, as a longboat's lugsail was off the wind
        sail.position.set(0, 7.3, -0.3);
        g.add(mast, yard, sail);
        g.position.y = -0.3;
        hullGroup.add(g);
        currentHullMesh = g;
        sailNodes = collectSails(g);
        applyFurl(furlAmount);
        loadedAssetName = 'Kenney boat-row-large.glb + mast';
      });
      return;
    }
    loadKenneyModel(tier.glbName, tier.height).then((model) => {
      const badge = document.getElementById('asset-badge');
      if (!model || SHIP_TIERS[tierIdx].id !== tier.id || boatMode) return;
      hullGroup.remove(currentHullMesh);
      model.rotation.y = MODEL_YAW_OFFSET;
      model.position.y = -0.6;
      hullGroup.add(model);
      currentHullMesh = model;
      sailNodes = collectSails(model);
      applyFurl(furlAmount);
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
    // Dead reckoning uses the ship's true speed through the water (the log line was removed);
    // currents and leeway are still invisible to it.
    log: { bias: 1, valid: true },
    // Advanced Mode: yard trim (0 = square, 0.75 rad = braced sharp up), crew strength from supplies
    advanced: false, yardTrim: 0.3, autoTrim: false, crewEff: 1, inIrons: false,
    trimOptimal: 0.3, overpressed: false, leewayDeg: 0,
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
    hullGroup,
    getHullMesh: () => currentHullMesh,
    state,
    resetPosition,
    // Send the boats out with a kedge anchor and warp the ship off into open water.
    // Moves the ship (and its reckoning, since the crew knows how far they towed her).
    kedgeOff() {
      const startLat = state.lat, startLon = state.lon;
      const cosLat = Math.cos(startLat * DEG2RAD);
      const toLatLon = (dist, ang) => ({
        lat: startLat + (Math.cos(ang) * dist) / METERS_PER_DEG,
        lon: startLon + (Math.sin(ang) * dist) / (METERS_PER_DEG * cosLat),
      });
      let target = null;
      if (earthTheater && earthTheater.isActive()) {
        const clear = (lat, lon) => {
          if (earthTheater.isLand(lat, lon)) return false;
          for (let k = 0; k < 8; k++) {
            const a = (k / 8) * Math.PI * 2;
            if (earthTheater.isLand(lat + Math.cos(a) * 450 / METERS_PER_DEG, lon + Math.sin(a) * 450 / (METERS_PER_DEG * cosLat))) return false;
          }
          return true;
        };
        outer: for (let d = 300; d <= 40000; d += 150) {
          for (let k = 0; k < 32; k++) {
            const ang = (k / 32) * Math.PI * 2;
            const p = toLatLon(d, ang);
            if (clear(p.lat, p.lon)) { target = { ...p, ang }; break outer; }
          }
        }
      } else {
        for (const isl of ISLANDS) {
          const { dx, dz } = latLonDeltaToMeters(startLat, startLon, isl.lat, isl.lon);
          const dist = Math.hypot(dx, dz);
          if (dist < isl.radius * 1.24 + 120) {
            const ang = Math.atan2(dx, -dz);
            const out = isl.radius * 1.24 + 400;
            target = {
              lat: isl.lat + (Math.cos(ang) * out) / METERS_PER_DEG,
              lon: isl.lon + (Math.sin(ang) * out) / (METERS_PER_DEG * Math.cos(isl.lat * DEG2RAD)),
              ang,
            };
          }
        }
      }
      if (!target) return false;
      const dLat = target.lat - startLat, dLon = target.lon - startLon;
      state.lat = target.lat; state.lon = target.lon;
      state.drLat += dLat; state.drLon += dLon;
      state.worldOffsetX += dLon * METERS_PER_DEG * cosLat;
      state.worldOffsetZ -= dLat * METERS_PER_DEG;
      state.heading = (target.ang + Math.PI * 2) % (Math.PI * 2);
      state.speedKnots = 0;
      state.aground = false;
      return true;
    },
    getTier: () => SHIP_TIERS[tierIdx],
    getTierIndex: () => tierIdx,
    setTier(idx) {
      const next = THREE.MathUtils.clamp(idx, 0, SHIP_TIERS.length - 1);
      if (next === tierIdx) return;
      tierIdx = next;
      loadCurrentTierMesh();
    },
    getAssetName: () => loadedAssetName,
    isBoat: () => boatMode,
    setBoat(on) {
      if (!!on === boatMode) return;
      boatMode = !!on;
      loadCurrentTierMesh();
    },

    stepSail(delta) {
      const prev = state.sailIdx;
      state.sailIdx = THREE.MathUtils.clamp(state.sailIdx + delta, 0, SAIL_STATES.length - 1);
      if (state.sailIdx !== prev) sfx.playSailTrim(state.sailIdx > prev);
    },

    setAdvanced(on) { state.advanced = !!on; },
    adjustTrim(delta) { state.yardTrim = THREE.MathUtils.clamp(state.yardTrim + delta, 0, 0.75); },

    applyLongitudeFix(measuredLon) {
      state.drLon = measuredLon;
      state.drUncertaintyDeg = Math.max(0.08, state.drUncertaintyDeg * 0.6);
      state.drTrack.push({ lat: state.drLat, lon: state.drLon, fix: true });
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

    // steerInput is either a number (player helm, -1..1) or, for the autopilot, a function that
    // returns the helm for the ship's current position. The autopilot is re-evaluated every
    // physics sub-step and turns in simulated time, so its turning circle stays the same at 60×
    // or 300× warp instead of spiralling out because the ship outruns its rudder.
    update(dtReal, dtSim, waveTime, gmtHours, steerInput, autopilotActive = false) {
      shoalCooldown = Math.max(0, shoalCooldown - dtReal);
      const tier = SHIP_TIERS[tierIdx];
      const steerFn = typeof steerInput === 'function' ? steerInput : null;
      let lastSteer = steerFn ? 0 : steerInput;

      const turnRate = 0.92 * (0.62 + 0.38 * Math.min(1, state.speedKnots / 8));
      if (!steerFn) {
        state.heading = (state.heading + steerInput * turnRate * dtReal + Math.PI * 2) % (Math.PI * 2);
      }

      // Sails animate toward the set canvas (also when paused at the chart)
      const furlTarget = SAIL_STATES[state.sailIdx].furl;
      if (Math.abs(furlTarget - furlAmount) > 0.001) {
        furlAmount += (furlTarget - furlAmount) * Math.min(1, dtReal * 3.2);
        applyFurl(furlAmount);
      }

      let wind = getWindAt(state.lat, state.lon, gmtHours);
      const windFrom = (wind.dirTo + Math.PI) % (Math.PI * 2);
      const relAngle = Math.abs(Math.atan2(Math.sin(state.heading - windFrom), Math.cos(state.heading - windFrom)));

      // Advanced sailing applies when the player has the helm; the survey autopilot sails the
      // forgiving way so it can never trap itself head-to-wind.
      const adv = state.advanced && !autopilotActive;
      let sailEff = 1.0;
      let leewayFrac = 0;
      state.inIrons = false;
      state.overpressed = false;
      if (!adv) {
        if (relAngle < 0.56) sailEff = autopilotActive ? 0.65 : 0.28;
        else if (relAngle < 1.1) sailEff = 0.82;
        else if (relAngle < 2.4) sailEff = 1.15;
        else sailEff = 0.90;
        state.leewayDeg = 0;
      } else {
        // A square-rigger can't sail closer than about 6 points (67°) to the wind.
        if (relAngle < 1.05) { sailEff = 0; state.inIrons = true; }
        else if (relAngle < 1.25) sailEff = 0.62;
        else if (relAngle < 2.4) sailEff = 1.15;
        else sailEff = 0.95;
        // Yards: square before the wind, braced sharp up when close-hauled.
        state.trimOptimal = 0.75 * THREE.MathUtils.clamp((Math.PI - relAngle) / (Math.PI - 1.2), 0, 1);
        if (state.autoTrim) state.yardTrim += (state.trimOptimal - state.yardTrim) * Math.min(1, dtReal * 1.5);
        const trimErr = Math.abs(state.yardTrim - state.trimOptimal);
        sailEff *= 1 - 0.35 * Math.min(1, (trimErr / 0.45) ** 2);
        // Leeway: sliding sideways, worst close-hauled (about 6°), none running before the wind.
        leewayFrac = 0.105 * THREE.MathUtils.clamp((2.4 - relAngle) / 1.35, 0, 1);
        state.leewayDeg = Math.atan(leewayFrac) * 180 / Math.PI;
        // Carrying full sail in a strong breeze buries the lee rail and slows her.
        if (state.sailIdx === 2 && wind.knots > 19 && relAngle < 2.6) { sailEff *= 0.85; state.overpressed = true; }
      }

      // In a gale the crew shortens sail: past ~22 kt more wind doesn't make her faster (storms, Dec 2026)
      const targetKnots = Math.min(wind.knots, 22) * SPEED_FACTOR * tier.speedMult * SAIL_STATES[state.sailIdx].mult * sailEff
        * (state.advanced ? state.crewEff : 1);
      // In advanced mode the ship carries her way longer, which is what lets her tack through the wind.
      state.speedKnots += (targetKnots - state.speedKnots) * Math.min(1, dtReal * (adv ? (targetKnots < state.speedKnots ? 0.35 : 0.9) : 2.5));

      state.lastWindKnots = wind.knots;
      // Leeward direction (perpendicular to the heading, away from the wind)
      const windSide = Math.sin(state.heading - windFrom) >= 0 ? 1 : -1;

      const KNOT_TO_MPS = 1.85;
      // Keep each sub-step under ~50 m so high warp can never hop across a reef or a thin
      // isthmus into an enclosed lagoon (map cells are ~200 m), which left the ship trapped.
      const estMps = state.speedKnots * 1.85 + 4;
      const subSteps = dtSim > 0
        ? Math.min(600, Math.max(1, Math.ceil(dtSim / 0.4), Math.ceil((dtSim * estMps) / 50)))
        : 0;
      const stepDt = subSteps > 0 ? dtSim / subSteps : 0;
      const useRealEarth = earthTheater && earthTheater.isActive();

      let scrapedShoal = false;
      const AUTO_TURN_RATE = 0.11; // rad per simulated second (~170 m turning circle at 10 kt)
      for (let s = 0; s < subSteps; s++) {
        if (steerFn) {
          lastSteer = THREE.MathUtils.clamp(steerFn(), -1, 1);
          state.heading = (state.heading + lastSteer * AUTO_TURN_RATE * stepDt + Math.PI * 2) % (Math.PI * 2);
        }
        const boatMps = state.speedKnots * KNOT_TO_MPS;
        const fwdEast = Math.sin(state.heading) * boatMps;
        const fwdNorth = Math.cos(state.heading) * boatMps;

        const curr = getCurrentAt(state.lat, state.lon);
        const leeMps = boatMps * leewayFrac;
        const leeEast = Math.cos(state.heading) * leeMps * windSide;
        const leeNorth = -Math.sin(state.heading) * leeMps * windSide;
        const trueEast = fwdEast + leeEast + curr.uEast * KNOT_TO_MPS;
        const trueNorth = fwdNorth + leeNorth + curr.vNorth * KNOT_TO_MPS;

        const cosLat = Math.cos(state.lat * DEG2RAD);
        let nextLat = state.lat + (trueNorth * stepDt) / METERS_PER_DEG;
        let nextLon = state.lon + (trueEast * stepDt) / (METERS_PER_DEG * cosLat);

        if (useRealEarth) {
          // Real NASA coastline collision: test separate lat/lon axes so ship slides along shores
          // Pack ice and icebergs block the ship just like a coast
          const blocked = (a, o) => earthTheater.isLand(a, o) || iceAt(a, o);
          if (blocked(nextLat, nextLon)) {
            scrapedShoal = true;
            if (!blocked(state.lat, nextLon)) {
              nextLat = state.lat;
            } else if (!blocked(nextLat, state.lon)) {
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

        // Dead reckoning: logged speed along the compass heading, plus the officer's leeway allowance
        // (he allows about two-thirds of the true leeway). Currents are invisible to DR.
        const drCos = Math.cos(state.drLat * DEG2RAD);
        const b = state.log.bias;
        state.drLat += ((fwdNorth * b + leeNorth * 0.66) * stepDt) / METERS_PER_DEG;
        state.drLon += ((fwdEast * b + leeEast * 0.66) * stepDt) / (METERS_PER_DEG * drCos);
      }

      state.aground = scrapedShoal;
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
      // Heel: the wind on the beam pushes her over, more with more canvas.
      const heel = state.advanced
        ? -windSide * Math.sin(relAngle) * Math.min(1.3, wind.knots / 18) * SAIL_STATES[state.sailIdx].mult * 0.16 * tier.swayMult
        : 0;
      const targetRoll = (slope.dydx * cosH + slope.dydz * sinH) * 3.1 * tier.swayMult + lastSteer * -0.06 + heel;

      state.pitch += (targetPitch - state.pitch) * Math.min(1, dtReal * 5);
      state.roll += (targetRoll - state.roll) * Math.min(1, dtReal * 5);

      root.position.set(0, h, 0);
      root.rotation.set(0, -state.heading, 0);
      hullGroup.rotation.set(state.pitch, 0, state.roll);

      return { wind, curr: getCurrentAt(state.lat, state.lon) };
    },
  };
}