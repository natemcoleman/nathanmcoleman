// Signal guns, gun smoke and threats at sea.
// The guns salute European ports, sound out cliffs by their echo, and fight off enemy ships.
// They are never a way to attack people ashore: firing near a village frightens the people and
// costs you their trade. Enemy ships (Kenney pirate models) only appear in voyages that list a
// `threats` entry: Spanish warships for Drake and the Wager, Portuguese caravels for Columbus.
import * as THREE from 'three';
import { METERS_PER_DEG, DEG2RAD, ISLANDS, latLonDeltaToMeters, loadKenneyModel } from './world.js?v=20261206j';

const SOUND_MPS = 343;
const RELOAD_S = 6;          // real seconds between your broadsides
const GUN_RANGE = 1100;      // metres: beyond this a ball falls short
const ENEMY_RELOAD_S = 9;
const KNOT_TO_MPS = 1.85;

function smokeTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d');
  const grad = g.createRadialGradient(32, 32, 2, 32, 32, 31);
  grad.addColorStop(0, 'rgba(236,236,232,0.95)');
  grad.addColorStop(0.5, 'rgba(215,215,210,0.55)');
  grad.addColorStop(1, 'rgba(200,200,196,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 64, 64);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export function createGunnery({ scene, sfx, ship, earthTheater, getWind, toast, onHullChanged, onCaptured, onEnemyStruck }) {
  const smokeTex = smokeTexture();
  const smokeRoot = new THREE.Group();
  scene.add(smokeRoot);
  const puffs = [];
  let readyAt = 0;           // wall-clock time (ms) when the guns are loaded again
  let sinceStart = 0;       // sim seconds since this voyage's threats were set
  let threat = null;        // { name, ship, rate }
  let enemy = null;
  let spawnAccum = 0;
  let forceSpawnIn = -1;    // sim seconds until an alarm brings a ship out (a Spanish port you fired near)

  ship.state.hull = ship.state.hull ?? 100;

  // ---- Smoke: puffs live at a lat/lon and drift downwind, growing and fading ----
  function puff(lat, lon, y, size = 4, life = 5.5) {
    const mat = new THREE.SpriteMaterial({ map: smokeTex, transparent: true, depthWrite: false, opacity: 0.85 });
    const s = new THREE.Sprite(mat);
    s.scale.setScalar(size);
    smokeRoot.add(s);
    puffs.push({ s, lat, lon, y, age: 0, life: life * (0.8 + Math.random() * 0.4), size });
  }
  // A broadside: a row of puffs along one side of a ship, blown out over the water
  function broadsideSmoke(lat, lon, heading, side, len = 18) {
    const cosLat = Math.cos(lat * DEG2RAD);
    const fwdE = Math.sin(heading), fwdN = Math.cos(heading);
    const outE = fwdN * side, outN = -fwdE * side; // starboard (+1) or larboard (-1)
    for (let i = 0; i < 7; i++) {
      const along = (i / 6 - 0.5) * len;
      const out = 10 + Math.random() * 8;
      const e = fwdE * along + outE * out, n = fwdN * along + outN * out;
      puff(lat + n / METERS_PER_DEG, lon + e / (METERS_PER_DEG * cosLat), 2.5 + Math.random() * 1.5, 3.5 + Math.random() * 2);
    }
  }
  function updateSmoke(dtReal, shipLat, shipLon, gmtHours) {
    for (let i = puffs.length - 1; i >= 0; i--) {
      const p = puffs[i];
      p.age += dtReal;
      if (p.age > p.life) { smokeRoot.remove(p.s); p.s.material.dispose(); puffs.splice(i, 1); continue; }
      const w = getWind(p.lat, p.lon, gmtHours);
      const mps = w.knots * 0.514 * 0.9;
      p.lat += (Math.cos(w.dirTo) * mps * dtReal) / METERS_PER_DEG;
      p.lon += (Math.sin(w.dirTo) * mps * dtReal) / (METERS_PER_DEG * Math.cos(p.lat * DEG2RAD));
      p.y += dtReal * 0.8;
      const { dx, dz } = latLonDeltaToMeters(p.lat, p.lon, shipLat, shipLon);
      p.s.position.set(dx, p.y, dz);
      const k = p.age / p.life;
      p.s.scale.setScalar(p.size * (1 + k * 2.2));
      p.s.material.opacity = 0.7 * (1 - k) * Math.min(1, p.age * 6);
    }
  }

  // ---- Echoes: the time for a gun's report to come back off the nearest cliffs ----
  function nearestLandMeters(lat, lon) {
    let best = Infinity;
    if (earthTheater.isActive()) {
      for (let k = 0; k < 16; k++) {
        const hit = earthTheater.raycastLandAlongBearing(lat, lon, (k / 16) * Math.PI * 2, 4000, 60, 30);
        if (hit && hit.distMeters < best) best = hit.distMeters;
      }
    } else {
      for (const isl of ISLANDS) {
        const { dx, dz } = latLonDeltaToMeters(isl.lat, isl.lon, lat, lon);
        best = Math.min(best, Math.max(30, Math.hypot(dx, dz) - isl.radius));
      }
    }
    return best;
  }

  // ---- Enemy ships ----
  function bearingTo(fromLat, fromLon, toLat, toLon) {
    const { dx, dz } = latLonDeltaToMeters(toLat, toLon, fromLat, fromLon);
    return { brg: Math.atan2(dx, -dz), dist: Math.hypot(dx, dz) };
  }
  const angDiff = (a, b) => Math.atan2(Math.sin(a - b), Math.cos(a - b));
  function isWater(lat, lon) {
    if (earthTheater.isActive()) return !earthTheater.isLand(lat, lon);
    return !ISLANDS.some((isl) => {
      const { dx, dz } = latLonDeltaToMeters(lat, lon, isl.lat, isl.lon);
      return Math.hypot(dx, dz) < isl.radius * 1.4;
    });
  }

  function spawnEnemy(reason = 'chance') {
    if (enemy || !threat) return false;
    const s = ship.state;
    for (let t = 0; t < 24; t++) {
      const brg = Math.random() * Math.PI * 2;
      const d = 7000 + Math.random() * 2000;
      const lat = s.lat + (Math.cos(brg) * d) / METERS_PER_DEG;
      const lon = s.lon + (Math.sin(brg) * d) / (METERS_PER_DEG * Math.cos(s.lat * DEG2RAD));
      if (!isWater(lat, lon)) continue;
      const group = new THREE.Group();
      scene.add(group);
      enemy = {
        group, lat, lon, heading: (brg + Math.PI) % (Math.PI * 2), knots: threat.knots ?? 8.4,
        hull: 100, mode: 'closing', reload: ENEMY_RELOAD_S * 0.6, name: threat.ship, struckAt: 0, seen: false,
      };
      const e = enemy;
      loadKenneyModel(threat.model || 'ship-pirate-medium', threat.height || 19).then((m) => {
        if (!m || enemy !== e) return;
        m.rotation.y = Math.PI;
        m.position.y = -0.6;
        group.add(m);
      });
      const dir = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'][Math.round(((brg / (Math.PI * 2)) * 8) % 8 + 8) % 8];
      toast(reason === 'alarm'
        ? `The alarm gun brought out a ${threat.ship}! She is to the ${dir}. Sail away from her, or turn side-on and fire your guns (G) when she is close.`
        : `Sail ho! A ${threat.ship} to the ${dir}, and she may be hostile. Sail away from her, or turn side-on and fire your guns (G) when she is close.`);
      return true;
    }
    return false;
  }

  function removeEnemy() {
    if (!enemy) return;
    scene.remove(enemy.group);
    enemy = null;
  }

  function enemyFires() {
    const s = ship.state;
    const { brg, dist } = bearingTo(enemy.lat, enemy.lon, s.lat, s.lon);
    const side = angDiff(brg, enemy.heading) > 0 ? 1 : -1;
    broadsideSmoke(enemy.lat, enemy.lon, enemy.heading, side);
    sfx.playCannon(dist / SOUND_MPS * 0.25, Math.max(0.25, 1 - dist / 2000), true);
    const hitChance = THREE.MathUtils.clamp(0.6 - dist / 2600, 0.12, 0.6);
    if (Math.random() < hitChance) {
      const dmg = 7 + Math.random() * 7;
      s.hull = Math.max(0, s.hull - dmg);
      onHullChanged?.();
      if (s.hull <= 0) {
        toast(`Your ship is shot to pieces and the ${enemy.name} takes her. You and your crew are set adrift and reach a friendly coast.`);
        removeEnemy();
        onCaptured?.();
      } else {
        toast(`The ${enemy.name} hits you! Hull ${Math.round(s.hull)}%. Turn away and run, or answer with your own broadside.`);
      }
    } else {
      toast(`The ${enemy.name} fires a broadside. Her shot falls short and throws up spray.`);
    }
  }

  function updateEnemy(dtReal, dtSim) {
    if (!enemy) return;
    const s = ship.state;
    const { brg, dist } = bearingTo(enemy.lat, enemy.lon, s.lat, s.lon);
    if (enemy.mode === 'struck') {
      enemy.knots = Math.max(0, enemy.knots - dtReal * 2);
      if (performance.now() - enemy.struckAt > 25000 || dist > 9000) removeEnemy();
    } else if (dist > 15000) {
      toast(`You have lost the ${enemy.name} astern.`);
      removeEnemy();
      return;
    } else {
      let want = brg;
      if (enemy.hull < 35) { enemy.mode = 'fleeing'; want = brg + Math.PI; }
      else if (dist < 900) {
        // Close enough: turn to bring her broadside to bear (keep you on her beam)
        enemy.mode = 'engaging';
        const opt1 = brg + Math.PI / 2, opt2 = brg - Math.PI / 2;
        want = Math.abs(angDiff(opt1, enemy.heading)) < Math.abs(angDiff(opt2, enemy.heading)) ? opt1 : opt2;
      } else enemy.mode = 'closing';
      // Steer, avoiding land a little ahead
      const look = 600;
      const aheadLat = enemy.lat + (Math.cos(want) * look) / METERS_PER_DEG;
      const aheadLon = enemy.lon + (Math.sin(want) * look) / (METERS_PER_DEG * Math.cos(enemy.lat * DEG2RAD));
      if (!isWater(aheadLat, aheadLon)) want += 0.9;
      enemy.heading = (enemy.heading + THREE.MathUtils.clamp(angDiff(want, enemy.heading), -1, 1) * 0.12 * Math.min(dtSim, 5) + Math.PI * 2) % (Math.PI * 2);
      const targetKnots = enemy.mode === 'fleeing' ? (threat?.knots ?? 8.4) * 0.6 : enemy.mode === 'engaging' ? 5 : (threat?.knots ?? 8.4);
      enemy.knots += (targetKnots - enemy.knots) * Math.min(1, dtReal * 0.5);
      // Her broadside: she needs you within range and on her beam
      enemy.reload -= dtReal;
      const rel = Math.abs(angDiff(brg, enemy.heading));
      if (enemy.reload <= 0 && dist < GUN_RANGE * 1.05 && rel > 0.8 && rel < 2.35 && enemy.mode !== 'fleeing') {
        enemy.reload = ENEMY_RELOAD_S * (0.85 + Math.random() * 0.3);
        enemyFires();
        if (!enemy) return;
      }
    }
    // Move (simulated time, like your ship)
    const mps = enemy.knots * KNOT_TO_MPS;
    const steps = Math.max(1, Math.ceil((dtSim * mps) / 50));
    for (let i = 0; i < steps; i++) {
      const dt = dtSim / steps;
      const nLat = enemy.lat + (Math.cos(enemy.heading) * mps * dt) / METERS_PER_DEG;
      const nLon = enemy.lon + (Math.sin(enemy.heading) * mps * dt) / (METERS_PER_DEG * Math.cos(enemy.lat * DEG2RAD));
      if (!isWater(nLat, nLon)) { enemy.heading = (enemy.heading + 0.6) % (Math.PI * 2); break; }
      enemy.lat = nLat; enemy.lon = nLon;
    }
    const p = latLonDeltaToMeters(enemy.lat, enemy.lon, s.lat, s.lon);
    enemy.group.position.set(p.dx, Math.sin(performance.now() * 0.0011) * 0.35, p.dz);
    enemy.group.rotation.set(Math.sin(performance.now() * 0.0009) * 0.03, -enemy.heading, Math.sin(performance.now() * 0.0013) * 0.05 + (enemy.mode === 'struck' ? 0.12 : 0));
    enemy.group.visible = dist < (ship.getTier().spyglassRange || 12000);
  }

  // ---- Your gun ----
  // context: { nearVillage: {name, european, spanishEnemy} | null }
  function fire(context = {}) {
    const now = performance.now();
    if (now < readyAt) { toast(`The gun crews are still reloading (${Math.ceil((readyAt - now) / 1000)} s).`); return null; }
    readyAt = now + RELOAD_S * 1000;
    const s = ship.state;
    let side = 1;
    let result = 'signal';
    if (enemy && enemy.mode !== 'struck') {
      const { brg, dist } = bearingTo(s.lat, s.lon, enemy.lat, enemy.lon);
      const rel = angDiff(brg, s.heading);
      side = rel > 0 ? 1 : -1;
      broadsideSmoke(s.lat, s.lon, s.heading, side, 14);
      sfx.playCannon(0, 1);
      if (dist > GUN_RANGE * 1.6) {
        toast(`She is ${(dist / 1852).toFixed(1)} nm off, far out of range. Your shot falls into the sea.`);
      } else if (Math.abs(rel) < 0.75 || Math.abs(rel) > 2.4) {
        toast('Your guns fire from the sides of the ship: turn to bring her abeam (on your beam) first.');
      } else if (dist > GUN_RANGE) {
        toast('Short! Close to within about half a mile to hit her.');
      } else {
        const hit = Math.random() < THREE.MathUtils.clamp(0.8 - dist / 2200, 0.2, 0.8);
        if (hit) {
          enemy.hull -= 13 + Math.random() * 9;
          if (enemy.hull <= 0) {
            enemy.mode = 'struck';
            enemy.struckAt = performance.now();
            toast(`The ${enemy.name} strikes her colours! She drifts out of the fight.`);
            onEnemyStruck?.(enemy.name);
          } else if (enemy.hull < 35) {
            toast(`Hit! The ${enemy.name} is badly damaged and turns to run.`);
          } else {
            toast(`Hit! Splinters fly from the ${enemy.name}. Keep her abeam and reload.`);
          }
        } else {
          toast('A miss. Your shot skips past her bow.');
        }
      }
      result = 'battle';
    } else {
      broadsideSmoke(s.lat, s.lon, s.heading, side, 6);
      sfx.playCannon(0, 0.9);
      const v = context.nearVillage;
      const echoM = nearestLandMeters(s.lat, s.lon);
      const echoS = (2 * echoM) / SOUND_MPS;
      if (echoM < 3500) sfx.playCannon(echoS, Math.max(0.12, 0.55 - echoM / 7000), true);
      if (v && !v.european) {
        result = 'village';
        toast(`The gun's roar terrifies the people of ${v.name}. Their canoes flee and nobody will trade with you here for two days.`);
      } else if (v && v.spanishEnemy) {
        result = 'alarm';
        toast(`${v.name} answers with an alarm gun! The Spanish know you are here.`);
        sfx.playCannon(2.2, 0.4, true);
        if (threat && !enemy) forceSpawnIn = 600;
      } else if (v && v.european) {
        result = 'salute';
        for (let i = 0; i < 3; i++) sfx.playCannon(2.5 + i * 1.6, 0.35, true);
        toast(`${v.name} returns your salute, gun for gun. A good welcome for the ship's company.`);
      } else if (echoM < 3500) {
        toast(`The echo comes back off the land after ${echoS.toFixed(1)} s. Sound travels about 343 m a second there and back, so the shore is about ${(echoM / 1852).toFixed(1)} nm (${Math.round(echoM)} m) away.`);
      } else {
        toast('The gun booms across the empty sea. No echo: there is no land within about 2 nm.');
      }
    }
    return result;
  }

  return {
    fire,
    setThreat(t) { threat = t || null; removeEnemy(); spawnAccum = 0; sinceStart = 0; forceSpawnIn = -1; },
    getEnemy: () => enemy,
    getReload: () => Math.max(0, (readyAt - performance.now()) / 1000),
    spawnEnemy,
    clear() { removeEnemy(); puffs.forEach((p) => smokeRoot.remove(p.s)); puffs.length = 0; },
    update(dtReal, dtSim, gmtHours, { allowSpawn = true } = {}) {
      updateSmoke(dtReal, ship.state.lat, ship.state.lon, gmtHours);
      if (threat && !enemy && allowSpawn && dtSim > 0) {
        if (forceSpawnIn > 0) {
          forceSpawnIn -= dtSim;
          if (forceSpawnIn <= 0) { forceSpawnIn = -1; spawnEnemy('alarm'); }
        }
        spawnAccum += dtSim;
        sinceStart += dtSim;
        // Roll for a strange sail every half day, never on the voyage's first day
        if (spawnAccum > 1440) { spawnAccum = 0; if (sinceStart > 2880 && Math.random() < threat.rate) spawnEnemy(); }
      }
      updateEnemy(dtReal, dtSim);
    },
  };
}
