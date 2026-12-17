// The 3D view for Realistic mode: true-scale ground around Tranquility Base, boulders, the Sun low in the east,
// Earth high in the west, Eagle, dust and the camera. World axes: x = east, y = up, z = south (sim n = -z).
import * as THREE from 'three';
import { surfaceHeight } from './terrain.js?v=20261217c';
import { buildLM, loadNasaLM } from './lm.js?v=20261217c';
import { qrot, PROBE_LEN } from './sim.js?v=20261217c';

if (THREE.ColorManagement && 'enabled' in THREE.ColorManagement) THREE.ColorManagement.enabled = false;

export const toThree = (p, out = new THREE.Vector3()) => out.set(p[0], p[2], -p[1]);

let renderer, scene, camera, sun, lm, dust, boulderMesh, earth, blast;
const levels = [];
const LEVEL_N = 256;                       // cells per side (finest piece: 128 m across at 0.5 m spacing)
const LEVEL_SPACING = [0.5, 2, 8, 32, 128, 512];
const MAX_BOULDERS = 14000;
let boulderCentre = null, boulderAsked = null;
// The crater maths runs in a background thread; the game only copies finished pieces in
let worker = null, jobId = 0;
const pending = new Map();

// Sun: 10.8° up, a little north of due east (Eagle flew west, with the Sun at its back). Earth: ~66° up in the west.
const SUN_DIR = new THREE.Vector3(Math.cos(10.8 * Math.PI / 180), Math.sin(10.8 * Math.PI / 180), 0);
const SUN_TAN = Math.tan(10.8 * Math.PI / 180);
const EARTH_DIR = new THREE.Vector3(-0.398, 0.917, 0.0107).normalize();

export const view = { mode: 'chase', yaw: 0, pitch: 0.22, dist: 34, dragging: false };

export function initWorld(container) {
  renderer = new THREE.WebGLRenderer({ antialias: true, logarithmicDepthBuffer: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setSize(container.clientWidth, container.clientHeight);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  if ('outputColorSpace' in renderer) renderer.outputColorSpace = THREE.SRGBColorSpace;
  container.appendChild(renderer.domElement);

  scene = new THREE.Scene();
  scene.background = new THREE.Color(0x000000);
  camera = new THREE.PerspectiveCamera(55, container.clientWidth / container.clientHeight, 0.2, 600000);

  const L = THREE.REVISION >= 155 ? Math.PI : 1;
  sun = new THREE.DirectionalLight(0xfff8ee, 1.55 * L);
  sun.castShadow = true;
  sun.shadow.mapSize.set(4096, 4096);
  const sc = sun.shadow.camera;
  sc.left = -130; sc.right = 130; sc.top = 130; sc.bottom = -130; sc.near = 1; sc.far = 900;
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.05;
  scene.add(sun, sun.target);
  scene.add(new THREE.AmbientLight(0xffffff, 0.05 * L));    // the Moon's shadows are nearly black
  const fill = new THREE.HemisphereLight(0x9aa6b8, 0x2a2a2a, 0.06 * L);   // earthshine and ground bounce, faint
  scene.add(fill);

  // Ground: nested square grids, finer near the camera
  const mat = new THREE.MeshLambertMaterial({ vertexColors: true });
  LEVEL_SPACING.forEach((sp, k) => {
    const n = LEVEL_N + 1;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * n * 3), 3));
    geo.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(n * n * 3), 3));
    geo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(n * n * 3), 3));
    geo.setIndex(new THREE.BufferAttribute(new Uint32Array(LEVEL_N * LEVEL_N * 6), 1));
    const mesh = new THREE.Mesh(geo, mat);
    mesh.frustumCulled = false;
    mesh.receiveShadow = k <= 3;
    mesh.visible = false;
    scene.add(mesh);
    levels.push({ k, sp, mesh, geo, ce: null, cn: null, ready: false });
  });

  // Boulders
  const bgeo = new THREE.IcosahedronGeometry(1, 1);
  const bp = bgeo.attributes.position;
  for (let i = 0; i < bp.count; i++) {
    const f = 0.8 + 0.35 * Math.abs(Math.sin(i * 12.9898) * 43758.5453 % 1);
    bp.setXYZ(i, bp.getX(i) * f, Math.max(-0.4, bp.getY(i)) * f, bp.getZ(i) * f);
  }
  bgeo.computeVertexNormals();
  boulderMesh = new THREE.InstancedMesh(bgeo, new THREE.MeshLambertMaterial({ color: 0x8e8a86, flatShading: true }), MAX_BOULDERS);
  boulderMesh.castShadow = true;
  boulderMesh.receiveShadow = true;
  boulderMesh.count = 0;
  boulderMesh.frustumCulled = false;
  scene.add(boulderMesh);

  // Earth: 1.9° across, lit by the Sun, so its phase comes out right
  const earthTex = new THREE.TextureLoader().load('../earth_day_2k.jpg');
  if ('colorSpace' in earthTex) earthTex.colorSpace = THREE.SRGBColorSpace;
  earth = new THREE.Mesh(new THREE.SphereGeometry(1, 48, 32), new THREE.MeshLambertMaterial({ map: earthTex }));
  earth.scale.setScalar(300000 * Math.tan(0.95 * Math.PI / 180));
  earth.rotation.set(0.4, 2.2, 0.2);
  scene.add(earth);

  // Eagle
  lm = buildLM();
  scene.add(lm.root);
  loadNasaLM(lm);

  // Dust blown by the engine near the ground
  const DN = 900;
  const dgeo = new THREE.BufferGeometry();
  dgeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(DN * 3), 3));
  dust = {
    points: new THREE.Points(dgeo, new THREE.PointsMaterial({ color: 0xbdb7ae, size: 0.9, map: softDot(), transparent: true, opacity: 0.0, depthWrite: false })),
    p: new Float32Array(DN * 3), v: new Float32Array(DN * 3), life: new Float32Array(DN), n: DN, next: 0
  };
  dust.points.frustumCulled = false;
  scene.add(dust.points);

  window.addEventListener('resize', () => {
    renderer.setSize(container.clientWidth, container.clientHeight);
    camera.aspect = container.clientWidth / container.clientHeight;
    camera.updateProjectionMatrix();
  });
  return { renderer, scene, camera };
}

function softDot() {
  const c = document.createElement('canvas');
  c.width = c.height = 32;
  const g = c.getContext('2d');
  const grd = g.createRadialGradient(16, 16, 0, 16, 16, 16);
  grd.addColorStop(0, 'rgba(255,255,255,0.8)');
  grd.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grd;
  g.fillRect(0, 0, 32, 32);
  return new THREE.CanvasTexture(c);
}

// ---------- ground ----------
function levelWidth(l) { return l.sp * LEVEL_N; }

function applyLevel(l, m) {
  const g = l.geo;
  g.setAttribute('position', new THREE.BufferAttribute(m.pos, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(m.nor, 3));
  g.setAttribute('color', new THREE.BufferAttribute(m.col, 3));
  l.ce = m.ce; l.cn = m.cn;
  l.ready = true;
}

// Each level leaves a hole where the next finer level covers the ground (shrunk by a cell so they overlap a little)
function buildIndex(l, finer) {
  const n = LEVEL_N + 1, sp = l.sp;
  const idx = l.geo.index.array;
  const e0 = l.ce - (LEVEL_N / 2) * sp, n0 = l.cn - (LEVEL_N / 2) * sp;
  let hole = null;
  if (finer && finer.ready && finer.mesh.visible) {
    const w = levelWidth(finer) / 2 - sp * 1.01;
    hole = { e0: finer.ce - w, e1: finer.ce + w, n0: finer.cn - w, n1: finer.cn + w };
  }
  let c = 0;
  for (let j = 0; j < LEVEL_N; j++) {
    for (let i = 0; i < LEVEL_N; i++) {
      if (hole) {
        const ea = e0 + i * sp, eb = ea + sp, na = n0 + j * sp, nb = na + sp;
        if (ea >= hole.e0 && eb <= hole.e1 && na >= hole.n0 && nb <= hole.n1) continue;
      }
      const a = j * n + i, b = a + 1, d = a + n, e = d + 1;
      idx[c++] = a; idx[c++] = b; idx[c++] = d;   // counter-clockwise seen from above
      idx[c++] = b; idx[c++] = e; idx[c++] = d;
    }
  }
  l.geo.setDrawRange(0, c);
  l.geo.index.needsUpdate = true;
}

function startWorker() {
  worker = new Worker(new URL('./ground-worker.js?v=20261217c', import.meta.url), { type: 'module' });
  worker.onmessage = (ev) => {
    const m = ev.data;
    const job = pending.get(m.id);
    pending.delete(m.id);
    if (!job) return;
    if (m.kind === 'level') { job.l.busy = false; applyLevel(job.l, m); reindex(); }
    else if (m.kind === 'boulders') applyBoulders(m.data, job.centre);
  };
}

function reindex() {
  for (const l of levels) l.mesh.visible = l.wanted && l.ready;
  for (let k = levels.length - 1; k >= 0; k--) if (levels[k].ready) buildIndex(levels[k], levels[k - 1]);
}

// Called every frame: decides which pieces to show and asks the background thread for new ones when the camera moves
export function updateGround(camE, camN, camAlt) {
  if (!worker) startWorker();
  let changed = false;
  for (const l of levels) {
    const w = levelWidth(l);
    const want = w > camAlt * 0.7 || l.k === levels.length - 1;
    if (want !== l.wanted) { l.wanted = want; changed = true; }
    if (!want || l.busy) continue;
    const snap = l.sp * 16;
    const ce = Math.round(camE / snap) * snap, cn = Math.round(camN / snap) * snap;
    if (!l.ready || ce !== l.ce || cn !== l.cn) {
      l.busy = true;
      const id = ++jobId;
      pending.set(id, { l });
      worker.postMessage({ kind: 'level', id, ce, cn, sp: l.sp, N: LEVEL_N });
    }
  }
  if (changed) reindex();
}

export function groundBusy() { return levels.some((l) => l.busy); }

// ---------- boulders ----------
const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _s = new THREE.Vector3(), _p = new THREE.Vector3(), _e = new THREE.Euler();
export function updateBoulders(camE, camN, camAlt) {
  if (!worker) return;
  if (camAlt > 1500) { boulderMesh.count = 0; boulderCentre = null; return; }
  if (boulderAsked || (boulderCentre && Math.hypot(camE - boulderCentre[0], camN - boulderCentre[1]) < 80)) return;
  boulderAsked = [camE, camN];
  const id = ++jobId;
  pending.set(id, { centre: boulderAsked });
  worker.postMessage({ kind: 'boulders', id, e: camE, n: camN, radius: Math.min(1100, 350 + camAlt * 0.9), maxCount: MAX_BOULDERS });
}

function applyBoulders(d, centre) {
  boulderAsked = null;
  boulderCentre = centre;
  const c = d.length / 6;
  for (let i = 0; i < c; i++) {
    const e = d[i * 6], g = d[i * 6 + 1], n = d[i * 6 + 2], r = d[i * 6 + 3], h = d[i * 6 + 4], seed = d[i * 6 + 5];
    _e.set(seed * 3, seed * 17, seed * 5);
    _q.setFromEuler(_e);
    _s.set(r * (0.9 + seed * 0.3), h * 0.8, r * (1.1 - seed * 0.3));
    _p.set(e, g + h * 0.3, -n);
    _m.compose(_p, _q, _s);
    boulderMesh.setMatrixAt(i, _m);
  }
  boulderMesh.count = c;
  boulderMesh.instanceMatrix.needsUpdate = true;
}

// ---------- Eagle, dust, explosion ----------
const _b = { x: new THREE.Vector3(), y: new THREE.Vector3(), z: new THREE.Vector3() };
export function placeLM(s) {
  toThree(s.pos, lm.root.position);
  toThree(qrot(s.q, [1, 0, 0]), _b.x);
  toThree(qrot(s.q, [0, 1, 0]), _b.y);
  toThree(qrot(s.q, [0, 0, 1]), _b.z);
  _m.makeBasis(_b.x, _b.y, _b.z);
  lm.root.quaternion.setFromRotationMatrix(_m);
  const thr = s.engineOn ? s.throttle : 0;
  lm.plume.material.opacity = 0.05 + 0.12 * thr;
  lm.plume.visible = s.engineOn;
  lm.plume.scale.set(1, 0.6 + thr * 0.8, 1);
}

export function lmVisible(v) { lm.root.visible = v; }

export function updateDust(s, dt, alt) {
  const on = s.engineOn && alt < 30;
  const strength = on ? Math.min(1, (30 - alt) / 24) * s.throttle / 0.3 : 0;
  // Where the engine axis meets the ground
  const up = qrot(s.q, [0, 1, 0]);
  const t = up[2] > 0.3 ? (alt + 1) / up[2] : alt;
  const ge = s.pos[0] - up[0] * t, gn = s.pos[1] - up[1] * t;
  const gh = surfaceHeight(ge, gn);
  const spawn = Math.floor(strength * 900 * dt);
  for (let k = 0; k < spawn; k++) {
    const i = dust.next; dust.next = (dust.next + 1) % dust.n;
    const a = Math.random() * Math.PI * 2, r = 1 + Math.random() * (2 + alt * 0.15);
    dust.p[i * 3] = ge + Math.cos(a) * r; dust.p[i * 3 + 1] = gh + 0.05 + Math.random() * 0.25; dust.p[i * 3 + 2] = -(gn + Math.sin(a) * r);
    const sp = 25 + Math.random() * 35;
    dust.v[i * 3] = Math.cos(a) * sp; dust.v[i * 3 + 1] = Math.random() * 0.6; dust.v[i * 3 + 2] = -Math.sin(a) * sp;
    dust.life[i] = 0.5 + Math.random() * 0.5;
  }
  const P = dust.points.geometry.attributes.position.array;
  let alive = 0;
  for (let i = 0; i < dust.n; i++) {
    if (dust.life[i] <= 0) { P[i * 3 + 1] = -1e6; continue; }
    dust.life[i] -= dt; alive++;
    for (let c = 0; c < 3; c++) dust.p[i * 3 + c] += dust.v[i * 3 + c] * dt;
    P[i * 3] = dust.p[i * 3]; P[i * 3 + 1] = dust.p[i * 3 + 1]; P[i * 3 + 2] = dust.p[i * 3 + 2];
  }
  dust.points.geometry.attributes.position.needsUpdate = true;
  dust.points.material.opacity = Math.min(0.55, 0.15 + strength * 0.4) * (alive ? 1 : 0);
}

export function explode(s) {
  const g = new THREE.Group();
  const flash = new THREE.Mesh(new THREE.SphereGeometry(1, 24, 16), new THREE.MeshBasicMaterial({ color: 0xffd9a0, transparent: true, opacity: 1, depthWrite: false, blending: THREE.AdditiveBlending }));
  g.add(flash);
  const debris = [];
  const dm = new THREE.MeshStandardMaterial({ color: 0xc99a3c, metalness: 0.7, roughness: 0.4 });
  const sm = new THREE.MeshStandardMaterial({ color: 0xb9bec4, metalness: 0.6, roughness: 0.4 });
  for (let i = 0; i < 70; i++) {
    const m = new THREE.Mesh(new THREE.BoxGeometry(0.2 + Math.random() * 0.9, 0.05 + Math.random() * 0.3, 0.2 + Math.random() * 0.8), i % 3 ? dm : sm);
    m.castShadow = true;
    const a = Math.random() * Math.PI * 2, up = 2 + Math.random() * 12, out = 3 + Math.random() * 14;
    debris.push({ m, v: new THREE.Vector3(Math.cos(a) * out, up, Math.sin(a) * out), w: new THREE.Vector3(Math.random() * 8, Math.random() * 8, Math.random() * 8), rest: false });
    g.add(m);
  }
  toThree(s.pos, g.position);
  g.position.y += 2;
  scene.add(g);
  blast = { g, flash, debris, t: 0 };
  lm.root.visible = false;
}

function updateBlast(dt) {
  if (!blast) return;
  blast.t += dt;
  const k = blast.t;
  blast.flash.scale.setScalar(2 + k * 30);
  blast.flash.material.opacity = Math.max(0, 1 - k * 1.4);
  const base = blast.g.position;
  for (const d of blast.debris) {
    if (d.rest) continue;
    d.v.y -= 1.62 * dt;
    d.m.position.addScaledVector(d.v, dt);
    d.m.rotation.x += d.w.x * dt; d.m.rotation.y += d.w.y * dt; d.m.rotation.z += d.w.z * dt;
    const wx = base.x + d.m.position.x, wz = base.z + d.m.position.z;
    const gy = surfaceHeight(wx, -wz) - base.y;
    if (d.m.position.y < gy) { d.m.position.y = gy; d.rest = true; }
  }
}

export function clearBlast() {
  if (blast) { scene.remove(blast.g); blast = null; }
  lm.root.visible = true;
}

// ---------- camera & render ----------
const _eye = new THREE.Vector3(), _look = new THREE.Vector3(), _tmp = new THREE.Vector3();
export function render(s, dt, alt) {
  updateBlast(dt);
  const lmPos = lm.root.position;
  // Keep the shadow box on Eagle
  sun.position.copy(lmPos).addScaledVector(SUN_DIR, 450);
  sun.target.position.copy(lmPos);
  earth.position.copy(camera.position).addScaledVector(EARTH_DIR, 300000);

  if (view.mode === 'window' && lm.root.visible) {
    lm.eye.getWorldPosition(_eye);
    camera.position.copy(_eye);
    // Looking out of the window: along the LM's forward axis, 25° down from it (the LPD's zero line is near here)
    _tmp.set(0, -Math.sin(0.44), Math.cos(0.44)).applyQuaternion(lm.root.quaternion);
    _look.copy(_eye).add(_tmp);
    camera.up.set(0, 1, 0).applyQuaternion(lm.root.quaternion);
    camera.fov = 62;
    camera.lookAt(_look);
  } else {
    // Chase: behind Eagle along its direction of travel (or its heading when slow), orbit with the mouse
    const vx = s.vel[0], vz = -s.vel[1];
    let heading;
    const sp = Math.hypot(vx, vz);
    if (sp > 3) heading = Math.atan2(vx, vz);
    else { toThree(qrot(s.q, [0, 0, 1]), _tmp); heading = Math.atan2(_tmp.x, _tmp.z); }
    view.smoothHeading = view.smoothHeading === undefined ? heading : view.smoothHeading + angDiff(heading, view.smoothHeading) * Math.min(1, dt * 0.8);
    const yaw = view.smoothHeading + Math.PI + view.yaw;
    const d = view.dist;
    const centre = blast ? blast.g.position : lmPos;
    _look.set(centre.x, centre.y + 3, centre.z);
    camera.position.set(_look.x + Math.sin(yaw) * Math.cos(view.pitch) * d, _look.y + Math.sin(view.pitch) * d, _look.z + Math.cos(yaw) * Math.cos(view.pitch) * d);
    const g = surfaceHeight(camera.position.x, -camera.position.z) + 1.5;
    if (camera.position.y < g) camera.position.y = g;
    camera.up.set(0, 1, 0);
    camera.fov = 55;
    camera.lookAt(_look);
  }
  camera.updateProjectionMatrix();
  // From the window you're inside the cabin: hide Eagle's own hull so it doesn't block the view
  const inside = view.mode === 'window' && lm.root.visible;
  if (inside) lm.root.visible = false;
  renderer.render(scene, camera);
  if (inside) lm.root.visible = true;
}

function angDiff(a, b) { let d = a - b; while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI; return d; }

export function cameraGround() {
  const e = camera.position.x, n = -camera.position.z;
  return { e, n, alt: camera.position.y - surfaceHeight(e, n) };
}

// Where the computer's landing point is on screen (for the window-view LPD marker); null if off-screen
export function project(p) {
  _tmp.copy(toThree(p, new THREE.Vector3())).project(camera);
  if (_tmp.z > 1 || _tmp.z < -1) return null;
  return { x: (_tmp.x + 1) / 2, y: (1 - _tmp.y) / 2 };
}

export function cameraPitchDownDeg() {
  // degrees of the window view's centre below the LM's forward axis (25°)
  return 25;
}

export { PROBE_LEN };
