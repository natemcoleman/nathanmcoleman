import * as THREE from 'three';
import { METERS_PER_DEG, DEG2RAD } from './world.js?v=20261210g';

// "Go Ashore": a free-flying camera for looking at the land near the ship.
// The ship waits at the origin while you fly; drag to look, W/A/S/D to move,
// scroll to rise or sink, click any hill to glide to it, Esc to go back.
const LEASH_M = 50000;      // the terrain patch is rebuilt around the camera while ashore
const MIN_AGL = 6;          // metres above the ground or sea
const MAX_ALT = 6000;

export function createAshore({ camera, renderer, earthTheater, getShipState }) {
  let active = false;
  const pos = new THREE.Vector3();
  let yaw = 0, pitch = -0.15;
  let glide = null;         // { from, to, yaw0, yaw1, pitch0, pitch1, t, dur }
  let down = null;          // pointer-down point, for telling a click from a drag
  let lastTerrainVersion = -1;
  const raycaster = new THREE.Raycaster();
  const ndc = new THREE.Vector2();

  function toLatLon(x, z) {
    const s = getShipState();
    return { lat: s.lat - z / METERS_PER_DEG, lon: s.lon + x / (METERS_PER_DEG * Math.cos(s.lat * DEG2RAD)) };
  }
  function groundAt(x, z) {
    const { lat, lon } = toLatLon(x, z);
    const h = earthTheater.getTerrainHeightAt(lat, lon);
    return Math.max(h ?? 0, 1.5);
  }

  function lookYawPitch(from, at) {
    const dx = at.x - from.x, dz = at.z - from.z;
    return { yaw: Math.atan2(dx, -dz), pitch: Math.atan2(at.y - from.y, Math.hypot(dx, dz)) };
  }

  function wrapAngle(a) { return Math.atan2(Math.sin(a), Math.cos(a)); }

  // Fly to a viewpoint short of `target`, looking at it.
  function glideToward(target, standOff = 900) {
    const dx = target.x - pos.x, dz = target.z - pos.z;
    const dist = Math.hypot(dx, dz);
    const back = Math.min(standOff, dist * 0.6);
    const to = new THREE.Vector3(target.x - (dx / (dist || 1)) * back, 0, target.z - (dz / (dist || 1)) * back);
    to.y = Math.max(target.y + Math.max(120, back * 0.3), groundAt(to.x, to.z) + 60);
    clampToLeash(to);
    const look = lookYawPitch(to, target);
    glide = {
      from: pos.clone(), to,
      yaw0: yaw, yaw1: yaw + wrapAngle(look.yaw - yaw),
      pitch0: pitch, pitch1: THREE.MathUtils.clamp(look.pitch, -1.2, 0.3),
      t: 0, dur: THREE.MathUtils.clamp(pos.distanceTo(to) / 2500, 1.2, 4),
    };
  }

  function clampToLeash(v) {
    const r = Math.hypot(v.x, v.z);
    if (r > LEASH_M) { v.x *= LEASH_M / r; v.z *= LEASH_M / r; return true; }
    return false;
  }

  function enter(startPos) {
    active = true;
    glide = null;
    pos.copy(startPos);
    const s = getShipState();
    // Face the nearest land and glide toward its coast.
    let best = null;
    for (let k = 0; k < 24; k++) {
      const b = (k / 24) * Math.PI * 2;
      const hit = earthTheater.raycastLandAlongBearing(s.lat, s.lon, b, 15000, 150, 100);
      if (hit && (!best || hit.distMeters < best.d)) best = { b, d: hit.distMeters };
    }
    if (best) {
      const d = best.d + 1500; // look a little inland of the shore
      const x = Math.sin(best.b) * d, z = -Math.cos(best.b) * d;
      const target = new THREE.Vector3(x, groundAt(x, z), z);
      const look = lookYawPitch(pos, target);
      yaw = look.yaw; pitch = THREE.MathUtils.clamp(look.pitch, -0.6, 0.2);
      glideToward(target, 2200);
    } else {
      yaw = Math.atan2(-pos.x, pos.z); pitch = -0.15;
    }
  }

  function exit() { active = false; glide = null; down = null; }

  function pickGround(clientX, clientY) {
    const mesh = earthTheater.getTerrainMesh?.();
    if (!mesh || !mesh.visible) return null;
    const v = earthTheater.getTerrainVersion();
    if (v !== lastTerrainVersion) {
      lastTerrainVersion = v;
      mesh.geometry.computeBoundingBox();
      mesh.geometry.computeBoundingSphere();
    }
    const r = renderer.domElement.getBoundingClientRect();
    ndc.set(((clientX - r.left) / r.width) * 2 - 1, -((clientY - r.top) / r.height) * 2 + 1);
    raycaster.setFromCamera(ndc, camera);
    raycaster.far = 40000;
    const hit = raycaster.intersectObject(mesh, false)[0];
    return hit ? hit.point.clone() : null;
  }

  function pointerDown(e) { down = { x: e.clientX, y: e.clientY, lx: e.clientX, ly: e.clientY, moved: false }; }
  function pointerMove(e) {
    if (!down) return;
    const dx = e.clientX - down.lx, dy = e.clientY - down.ly;
    down.lx = e.clientX; down.ly = e.clientY;
    if (Math.hypot(e.clientX - down.x, e.clientY - down.y) > 5) down.moved = true;
    if (!down.moved) return;
    glide = null;
    yaw -= dx * 0.004;
    pitch = THREE.MathUtils.clamp(pitch + dy * 0.004, -1.45, 1.2);
  }
  function pointerUp(e) {
    if (!down) return;
    const wasClick = !down.moved;
    down = null;
    if (!wasClick) return;
    const p = pickGround(e.clientX, e.clientY);
    if (p) { p.y = Math.max(p.y, 0); glideToward(p); }
  }
  function wheel(e) {
    glide = null;
    const agl = pos.y - groundAt(pos.x, pos.z);
    pos.y += (e.deltaY > 0 ? 1 : -1) * Math.max(15, agl * 0.18);
  }

  // Returns the camera position, so the sea and sky can be centred on it.
  function update(dtReal, keys) {
    const fwd = (keys['w'] || keys['arrowup'] ? 1 : 0) - (keys['s'] || keys['arrowdown'] ? 1 : 0);
    const side = (keys['d'] || keys['arrowright'] ? 1 : 0) - (keys['a'] || keys['arrowleft'] ? 1 : 0);
    const lift = (keys[' '] || keys['r'] ? 1 : 0) - (keys['f'] || keys['c'] ? 1 : 0);
    if (fwd || side || lift) glide = null;

    if (glide) {
      glide.t = Math.min(1, glide.t + dtReal / glide.dur);
      const k = glide.t * glide.t * (3 - 2 * glide.t);
      pos.lerpVectors(glide.from, glide.to, k);
      // Arc over high ground on the way
      pos.y += Math.sin(Math.PI * k) * Math.min(600, glide.from.distanceTo(glide.to) * 0.08);
      yaw = glide.yaw0 + (glide.yaw1 - glide.yaw0) * k;
      pitch = glide.pitch0 + (glide.pitch1 - glide.pitch0) * k;
      if (glide.t >= 1) glide = null;
    } else {
      const agl = Math.max(0, pos.y - groundAt(pos.x, pos.z));
      let speed = THREE.MathUtils.clamp(agl * 1.2, 80, 1500);
      if (keys['shift']) speed *= 3;
      const fx = Math.sin(yaw), fz = -Math.cos(yaw);
      pos.x += (fx * fwd + -fz * side) * speed * dtReal;
      pos.z += (fz * fwd + fx * side) * speed * dtReal;
      pos.y += lift * Math.max(60, speed * 0.6) * dtReal;
    }
    clampToLeash(pos);
    pos.y = THREE.MathUtils.clamp(pos.y, groundAt(pos.x, pos.z) + MIN_AGL, MAX_ALT);

    camera.position.copy(pos);
    const cp = Math.cos(pitch);
    camera.lookAt(pos.x + Math.sin(yaw) * cp * 100, pos.y + Math.sin(pitch) * 100, pos.z - Math.cos(yaw) * cp * 100);
    return pos;
  }

  return {
    isActive: () => active,
    getFocusLatLon: () => toLatLon(pos.x, pos.z),
    isNearEdge: () => Math.hypot(pos.x, pos.z) > LEASH_M - 50,
    enter, exit, update, pointerDown, pointerMove, pointerUp, wheel,
  };
}
