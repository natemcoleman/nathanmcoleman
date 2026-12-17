// Lunar Module "Eagle" at real size, in metres. Origin = centre of the footpads' undersides (y = 0), +y up, +z forward (window side).
import * as THREE from 'three';
import { GLTFLoader } from '../vendor/loaders/GLTFLoader.js?v=20261217c';
import { DRACOLoader } from '../vendor/loaders/DRACOLoader.js?v=20261217c';

const PAD_R = 4.7;      // footpads on a 9.4 m circle
const PROBE = 1.73;

// NASA 3D Resources' Apollo Lunar Module (public, no copyright): front (ladder, hatch) is +z, pads on the axes,
// pad undersides at y = 0.10, pads 6.43 m apart in the file. Scaled so the pads sit 9.4 m apart, as on the real LM.
const NASA_LM = { url: 'assets/lm.glb?v=20261217c', scale: 9.4 / 6.43, padY: 0.1026 };

export function loadNasaLM(lm) {
  const draco = new DRACOLoader();
  draco.setDecoderPath('vendor/draco/');
  const loader = new GLTFLoader();
  loader.setDRACOLoader(draco);
  return new Promise((resolve) => {
    loader.load(NASA_LM.url, (gltf) => {
      const model = gltf.scene;
      model.scale.setScalar(NASA_LM.scale);
      model.position.y = -NASA_LM.padY * NASA_LM.scale;
      model.traverse((o) => {
        if (o.isMesh) {
          o.castShadow = true;
          o.receiveShadow = true;
          if (o.material) o.material.side = THREE.DoubleSide;
        }
      });
      lm.simple.visible = false;
      lm.root.add(model);
      lm.nasa = model;
      draco.dispose();
      resolve(true);
    }, undefined, () => resolve(false));   // keep the simple model if the file can't load
  });
}

export function buildLM() {
  const outer = new THREE.Group();
  const root = new THREE.Group();   // the simple built-in model (fallback)
  outer.add(root);
  const mats = {
    gold: new THREE.MeshStandardMaterial({ color: 0xc99a3c, roughness: 0.38, metalness: 0.75 }),
    goldDark: new THREE.MeshStandardMaterial({ color: 0x8a6424, roughness: 0.5, metalness: 0.6 }),
    black: new THREE.MeshStandardMaterial({ color: 0x1b1d20, roughness: 0.7, metalness: 0.2 }),
    silver: new THREE.MeshStandardMaterial({ color: 0xb9bec4, roughness: 0.42, metalness: 0.6 }),
    grey: new THREE.MeshStandardMaterial({ color: 0x8d9298, roughness: 0.55, metalness: 0.4 }),
    strut: new THREE.MeshStandardMaterial({ color: 0xd8b36a, roughness: 0.35, metalness: 0.8 }),
    window: new THREE.MeshStandardMaterial({ color: 0x0b1520, roughness: 0.1, metalness: 0.9 })
  };
  const add = (geo, mat, x, y, z, parent = root) => {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    m.castShadow = true;
    m.receiveShadow = true;
    parent.add(m);
    return m;
  };

  // ---- Descent stage: octagonal box ~4.2 m across, 1.65 m tall, wrapped in gold and black foil ----
  const ds = add(new THREE.CylinderGeometry(2.25, 2.25, 1.65, 8), mats.gold, 0, 2.25, 0);
  ds.rotation.y = Math.PI / 8;
  // Black foil panels on the four main faces
  for (let i = 0; i < 4; i++) {
    const a = (i * Math.PI) / 2;
    const p = add(new THREE.BoxGeometry(1.5, 1.2, 0.05), mats.black, Math.sin(a) * 2.09, 2.25, Math.cos(a) * 2.09);
    p.rotation.y = a;
  }
  // Descent engine bell (1.5 m exit)
  const bell = add(new THREE.CylinderGeometry(0.42, 0.75, 1.0, 20, 1, true), mats.grey, 0, 1.05, 0);
  bell.material = mats.grey.clone();
  bell.material.side = THREE.DoubleSide;

  // ---- Legs: primary strut, two side braces, footpad; contact probes on three ----
  const legs = [];
  const LEGS = [
    { a: 0, probe: false, ladder: true },          // +z forward
    { a: Math.PI, probe: true },                   // aft
    { a: Math.PI / 2, probe: true },               // +x right
    { a: -Math.PI / 2, probe: true }               // left
  ];
  const strutBetween = (p0, p1, r, mat, parent) => {
    const d = new THREE.Vector3().subVectors(p1, p0);
    const m = add(new THREE.CylinderGeometry(r, r, d.length(), 8), mat, 0, 0, 0, parent);
    m.position.copy(p0).addScaledVector(d, 0.5);
    m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize());
    return m;
  };
  for (const L of LEGS) {
    const g = new THREE.Group();
    g.rotation.y = L.a;
    root.add(g);
    const pad = new THREE.Vector3(0, 0.32, PAD_R);
    strutBetween(new THREE.Vector3(0, 2.95, 2.05), pad, 0.085, mats.strut, g);
    strutBetween(new THREE.Vector3(0.9, 1.5, 1.95), new THREE.Vector3(0, 1.25, 3.55), 0.05, mats.strut, g);
    strutBetween(new THREE.Vector3(-0.9, 1.5, 1.95), new THREE.Vector3(0, 1.25, 3.55), 0.05, mats.strut, g);
    add(new THREE.CylinderGeometry(0.47, 0.42, 0.22, 16), mats.goldDark, 0, 0.11, PAD_R, g);
    if (L.probe) strutBetween(new THREE.Vector3(0, 0.05, PAD_R + 0.25), new THREE.Vector3(0, -PROBE, PAD_R + 0.35), 0.02, mats.silver, g);
    if (L.ladder) {
      // Ladder on the forward strut and the porch
      for (let k = 0; k < 9; k++) {
        const t = k / 9;
        add(new THREE.BoxGeometry(0.55, 0.03, 0.05), mats.silver, 0, 0.6 + t * 2.2, PAD_R - 0.15 - t * 2.45 - 0.2, g);
      }
      add(new THREE.BoxGeometry(1.0, 0.06, 0.8), mats.silver, 0, 3.08, 2.4, g);
    }
    legs.push(g);
  }

  // ---- Ascent stage (crew cabin): silver/black, sits on top, a little forward ----
  const asc = new THREE.Group();
  asc.position.y = 3.1;
  root.add(asc);
  const cabin = add(new THREE.CylinderGeometry(1.2, 1.25, 2.35, 10), mats.silver, 0, 1.35, 0.25, asc);
  cabin.rotation.y = Math.PI / 10;
  // Flat crew compartment front with the two triangular windows
  const front = add(new THREE.BoxGeometry(2.2, 1.6, 0.6), mats.silver, 0, 1.55, 1.15, asc);
  front.rotation.x = -0.05;
  const winGeo = new THREE.BufferGeometry();
  winGeo.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0, 0.55, 0, 0, 0, 0.5, 0], 3));
  winGeo.computeVertexNormals();
  const wl = add(winGeo, mats.window, -0.85, 1.75, 1.46, asc);
  wl.material = mats.window.clone();
  wl.material.side = THREE.DoubleSide;
  const wr = add(winGeo.clone(), wl.material, 0.85, 1.75, 1.46, asc);
  wr.scale.x = -1;
  add(new THREE.BoxGeometry(0.8, 0.85, 0.08), mats.black, 0, 0.75, 1.47, asc);   // forward hatch
  // Aft equipment bay and black thermal panels
  add(new THREE.BoxGeometry(2.3, 1.2, 1.2), mats.black, 0, 0.9, -1.25, asc);
  add(new THREE.BoxGeometry(0.9, 1.35, 0.6), mats.grey, 0, 1.0, -1.95, asc);
  // Docking tunnel and drogue on top
  add(new THREE.CylinderGeometry(0.55, 0.6, 0.45, 16), mats.silver, 0, 2.75, 0.1, asc);
  // RCS quads at the four corners: block + 4 thrusters
  for (const [qx, qz] of [[1.45, 1.0], [-1.45, 1.0], [1.45, -0.9], [-1.45, -0.9]]) {
    add(new THREE.BoxGeometry(0.35, 0.35, 0.35), mats.grey, qx, 1.85, qz, asc);
    add(new THREE.ConeGeometry(0.07, 0.25, 8), mats.black, qx, 2.12, qz, asc);
    const dn = add(new THREE.ConeGeometry(0.07, 0.25, 8), mats.black, qx, 1.58, qz, asc);
    dn.rotation.x = Math.PI;
  }
  // Rendezvous radar dish (forward, top) and S-band antenna (aft, on a boom)
  const rr = add(new THREE.CylinderGeometry(0.3, 0.3, 0.08, 16), mats.gold, 0.9, 2.55, 0.9, asc);
  rr.rotation.x = 0.6;
  add(new THREE.CylinderGeometry(0.03, 0.03, 0.9, 6), mats.silver, -0.8, 2.6, -1.0, asc);
  const sb = add(new THREE.SphereGeometry(0.42, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2.6), mats.silver, -0.8, 3.05, -1.0, asc);
  sb.material = mats.silver.clone();
  sb.material.side = THREE.DoubleSide;
  sb.rotation.x = -1.1;
  // VHF antennas
  add(new THREE.CylinderGeometry(0.015, 0.015, 0.9, 4), mats.silver, 0.6, 2.85, -1.4, asc);
  add(new THREE.CylinderGeometry(0.015, 0.015, 0.9, 4), mats.silver, -0.4, 2.85, -1.7, asc);

  // ---- Exhaust: in vacuum the descent engine's plume is nearly invisible; a faint glow at the bell ----
  const plumeMat = new THREE.MeshBasicMaterial({ color: 0xffe2b0, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending });
  const plume = new THREE.Mesh(new THREE.ConeGeometry(0.75, 4.5, 20, 1, true), plumeMat);
  plume.rotation.x = Math.PI;
  plume.position.y = 0.55 - 2.25;
  outer.add(plume);

  // Commander's eye (left window), for the window view
  const eye = new THREE.Object3D();
  eye.position.set(-0.55, 3.1 + 1.95, 2.0);   // just outside the left window, so the cabin doesn't block the view
  outer.add(eye);

  return { root: outer, simple: root, plume, eye, legs };
}
