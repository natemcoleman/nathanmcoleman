import * as THREE from 'three';
import { METERS_PER_DEG, DEG2RAD } from './world.js?v=20261211b';

// "Go Ashore": a camera that leaves the ship to look at the land nearby.
// It works like the ship camera: it circles a point on the ground (the focus).
// Drag turns around that point (drag right = turn right), scroll zooms in and out,
// W/A/S/D slide the focus over the land, and a click on any spot glides the focus
// there, so that spot ends up in the middle of the screen. Esc goes back to the ship.
const LEASH_M = 50000;      // the terrain patch is rebuilt around the focus while ashore
const MIN_AGL = 8;          // metres above the ground or sea
const MIN_DIST = 250, MAX_DIST = 12000;

export function createAshore({ camera, renderer, earthTheater, getShipState }) {
  let active = false;
  const focus = new THREE.Vector3();
  let yaw = 0;              // direction the camera looks, 0 = north, clockwise
  let pitch = 0.35;         // how steeply the camera looks down at the focus
  let dist = 3000;          // camera distance from the focus
  let glide = null;         // { from, to, dist0, dist1, yaw0, yaw1, t, dur }
  let down = null;          // pointer-down point, for telling a click from a drag
  let lastTerrainVersion = -1;
  const raycaster = new THREE.Raycaster();
  const ndc = new THREE.Vector2();
  const camPos = new THREE.Vector3();

  function toLatLon(x, z) {
    const s = getShipState();
    return { lat: s.lat - z / METERS_PER_DEG, lon: s.lon + x / (METERS_PER_DEG * Math.cos(s.lat * DEG2RAD)) };
  }
  function groundAt(x, z) {
    const { lat, lon } = toLatLon(x, z);
    const h = earthTheater.getTerrainHeightAt(lat, lon);
    return Math.max(h ?? 0, 1.5);
  }
  const wrapAngle = (a) => Math.atan2(Math.sin(a), Math.cos(a));

  function clampToLeash(v) {
    const r = Math.hypot(v.x, v.z);
    if (r > LEASH_M) { v.x *= LEASH_M / r; v.z *= LEASH_M / r; }
  }

  function glideTo(target, { newDist = dist, newYaw = yaw } = {}) {
    const to = target.clone();
    clampToLeash(to);
    to.y = groundAt(to.x, to.z);
    const d = focus.distanceTo(to);
    glide = {
      from: focus.clone(), to,
      dist0: dist, dist1: THREE.MathUtils.clamp(newDist, MIN_DIST, MAX_DIST),
      yaw0: yaw, yaw1: yaw + wrapAngle(newYaw - yaw),
      t: 0, dur: THREE.MathUtils.clamp(d / 3000, 1.0, 3.5),
    };
  }

  function enter(startCamPos) {
    active = true;
    glide = null;
    // Start exactly where the ship camera is: circling the ship.
    focus.set(0, 0, 0);
    const dx = -startCamPos.x, dz = -startCamPos.z;
    yaw = Math.atan2(dx, -dz);
    dist = THREE.MathUtils.clamp(startCamPos.length(), MIN_DIST, MAX_DIST);
    pitch = THREE.MathUtils.clamp(Math.atan2(startCamPos.y, Math.hypot(dx, dz)), 0.15, 0.6);
    // Then glide over to the most striking land nearby: the highest ground within about 12 km,
    // with nearer hills preferred, seen from the ship's side.
    const s = getShipState();
    const cosLat = Math.cos(s.lat * DEG2RAD);
    let best = null;
    for (let k = 0; k < 32; k++) {
      const b = (k / 32) * Math.PI * 2;
      for (let d = 400; d <= 12000; d += 300) {
        const e = earthTheater.sampleElevationMeters(s.lat + (Math.cos(b) * d) / METERS_PER_DEG, s.lon + (Math.sin(b) * d) / (METERS_PER_DEG * cosLat));
        if (e === null || e <= 0) continue;
        const score = e - d * 0.08;
        if (!best || score > best.score) best = { b, d, score };
      }
    }
    if (best) {
      glideTo(new THREE.Vector3(Math.sin(best.b) * best.d, 0, -Math.cos(best.b) * best.d), { newDist: 3500, newYaw: best.b });
      pitch = Math.max(pitch, 0.3);
    }
  }

  function exit() {
    active = false; glide = null; down = null;
    camera.near = 0.5; camera.updateProjectionMatrix();
  }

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
    if (glide) { glide.yaw0 += dx * 0.005; glide.yaw1 += dx * 0.005; }
    yaw += dx * 0.005;                                              // drag right: turn right
    pitch = THREE.MathUtils.clamp(pitch + dy * 0.004, 0.04, 1.45);  // drag down: look down more
  }
  function pointerUp(e) {
    if (!down) return;
    const wasClick = !down.moved;
    down = null;
    if (!wasClick) return;
    const p = pickGround(e.clientX, e.clientY);
    if (p) glideTo(p);
  }
  function wheel(e) {
    const k = e.deltaY > 0 ? 1.12 : 1 / 1.12;
    if (glide) glide.dist1 = THREE.MathUtils.clamp(glide.dist1 * k, MIN_DIST, MAX_DIST);
    else dist = THREE.MathUtils.clamp(dist * k, MIN_DIST, MAX_DIST);
  }

  // Places the camera; returns its position, so the sea and sky can be centred on it.
  function update(dtReal, keys) {
    const fwd = (keys['w'] || keys['arrowup'] ? 1 : 0) - (keys['s'] || keys['arrowdown'] ? 1 : 0);
    const side = (keys['d'] || keys['arrowright'] ? 1 : 0) - (keys['a'] || keys['arrowleft'] ? 1 : 0);
    if (fwd || side) glide = null;

    if (glide) {
      glide.t = Math.min(1, glide.t + dtReal / glide.dur);
      const k = glide.t * glide.t * (3 - 2 * glide.t);
      focus.lerpVectors(glide.from, glide.to, k);
      dist = glide.dist0 + (glide.dist1 - glide.dist0) * k;
      yaw = glide.yaw0 + (glide.yaw1 - glide.yaw0) * k;
      if (glide.t >= 1) glide = null;
    } else if (fwd || side) {
      let speed = dist * 0.7;
      if (keys['shift']) speed *= 3;
      const fx = Math.sin(yaw), fz = -Math.cos(yaw);
      focus.x += (fx * fwd - fz * side) * speed * dtReal;
      focus.z += (fz * fwd + fx * side) * speed * dtReal;
      clampToLeash(focus);
    }
    // The focus rides on the ground, eased so it doesn't jump over every bump
    const gy = groundAt(focus.x, focus.z);
    focus.y += (gy - focus.y) * Math.min(1, glide ? 1 : dtReal * 6);

    const cp = Math.cos(pitch);
    camPos.set(focus.x - Math.sin(yaw) * cp * dist, focus.y + Math.sin(pitch) * dist, focus.z + Math.cos(yaw) * cp * dist);
    camPos.y = Math.max(camPos.y, groundAt(camPos.x, camPos.z) + MIN_AGL);
    camera.position.copy(camPos);
    camera.lookAt(focus);
    // High above the land the default near plane (0.5 m) leaves too little depth precision
    // and the far sea flickers against the sea floor: push it out with height.
    const near = THREE.MathUtils.clamp((camPos.y - groundAt(camPos.x, camPos.z)) * 0.1, 0.5, 60);
    if (Math.abs(near - camera.near) > camera.near * 0.15) { camera.near = near; camera.updateProjectionMatrix(); }
    return camPos;
  }

  return {
    isActive: () => active,
    // Terrain is built around what you are looking at
    getFocusLatLon: () => toLatLon(focus.x, focus.z),
    enter, exit, update, pointerDown, pointerMove, pointerUp, wheel,
  };
}
