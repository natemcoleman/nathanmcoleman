// Polar ice for the real-world map: drifting icebergs ("ice islands") south of about 55° S and in
// the Arctic, and a solid edge of pack ice that stops the ship, as it stopped Cook at 71° 10' S in
// January 1774 and at 70° 44' N in August 1778. Everything is procedural and deterministic, so
// the same iceberg is always in the same place, and it blocks the ship like land does.
import * as THREE from 'three';
import { DEG2RAD, METERS_PER_DEG, latLonDeltaToMeters } from './world.js?v=20261216e';

const BERG_CELL = 0.5;     // degrees per iceberg cell (at most one berg per cell)
const FLOE_CELL = 0.06;    // degrees per pack-ice floe
const BERG_RANGE = 2.4;    // draw icebergs within this many degrees of the ship
const PACK_RANGE = 1.3;    // draw pack ice within this many degrees

function hash(a, b, s = 0) {
  let h = Math.imul(a | 0, 374761393) ^ Math.imul(b | 0, 668265263) ^ Math.imul(s | 0, 2147483647);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

// Latitude of the solid pack ice. In the south it bulges furthest south near 107° W (253° E), where
// Cook reached 71° 10' S; elsewhere it lies near 69.5° S. In the north it sits at about 70.7° N.
// (Both repeat exactly every 360°, so the ice is the same however far round the world you have sailed.)
const wrap180 = (d) => ((((d + 180) % 360) + 360) % 360) - 180;
export function packEdgeSouth(lon) {
  const d = wrap180(lon - 253) / 26;
  return -69.4 - 1.95 * Math.exp(-d * d) + 0.25 * Math.sin(lon * 51 * DEG2RAD);
}
export function packEdgeNorth(lon) {
  return 70.72 + 0.12 * Math.sin(lon * 74 * DEG2RAD);
}

function bergChance(lat) {
  if (lat < 0) return Math.min(0.55, Math.max(0, (-lat - 54) / 14) * 0.55);
  return Math.min(0.4, Math.max(0, (lat - 64) / 6) * 0.4);
}

// The iceberg in a cell, or null. Radius in degrees of latitude.
function bergInCell(ci, cjRaw) {
  const lat0 = ci * BERG_CELL, lon0 = cjRaw * BERG_CELL;
  const n = Math.round(360 / BERG_CELL), cj = ((cjRaw % n) + n) % n; // same bergs every time round
  const midLat = lat0 + BERG_CELL / 2;
  if (hash(ci, cj, 1) > bergChance(midLat)) return null;
  const lat = lat0 + (0.15 + 0.7 * hash(ci, cj, 2)) * BERG_CELL;
  const lon = lon0 + (0.15 + 0.7 * hash(ci, cj, 3)) * BERG_CELL;
  const big = hash(ci, cj, 4);
  return { lat, lon, r: 0.018 + big * big * 0.05, h: 22 + big * 70, seed: hash(ci, cj, 5), rot: hash(ci, cj, 6) * Math.PI * 2 };
}

export function inPack(lat, lon) {
  return lat < packEdgeSouth(lon) || lat > packEdgeNorth(lon);
}

// True where ice blocks the ship (pack ice or an iceberg)
export function iceAt(lat, lon) {
  if (lat > -54 && lat < 64) return false;
  if (inPack(lat, lon)) return true;
  const ci = Math.floor(lat / BERG_CELL), cj = Math.floor(lon / BERG_CELL);
  const cosLat = Math.cos(lat * DEG2RAD);
  for (let a = ci - 1; a <= ci + 1; a++) {
    for (let b = cj - 1; b <= cj + 1; b++) {
      const berg = bergInCell(a, b);
      if (!berg) continue;
      if (Math.hypot(lat - berg.lat, (lon - berg.lon) * cosLat) < berg.r) return true;
    }
  }
  return false;
}

function bergGeometry() {
  // A craggy tabular berg: a squashed, jittered icosahedron with a flat-ish top
  const g = new THREE.IcosahedronGeometry(1, 1);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const j = 0.82 + 0.36 * hash(Math.round(x * 97), Math.round(z * 89), Math.round(y * 53));
    p.setXYZ(i, x * j, Math.max(-0.35, Math.min(0.75, y)) * j, z * j);
  }
  g.computeVertexNormals();
  return g;
}

export function createIce(scene) {
  const group = new THREE.Group();
  scene.add(group);
  const bergMat = new THREE.MeshStandardMaterial({ color: 0xeef6fb, roughness: 0.55, flatShading: true, emissive: 0x1b3a52, emissiveIntensity: 0.18 });
  const floeMat = new THREE.MeshStandardMaterial({ color: 0xe3eef4, roughness: 0.8, flatShading: true });
  const MAX_BERGS = 140, MAX_FLOES = 1800;
  const bergs = new THREE.InstancedMesh(bergGeometry(), bergMat, MAX_BERGS);
  const floeGeo = new THREE.CylinderGeometry(1, 1.1, 1, 7);
  const floes = new THREE.InstancedMesh(floeGeo, floeMat, MAX_FLOES);
  bergs.count = 0; floes.count = 0;
  bergs.frustumCulled = false; floes.frustumCulled = false;
  group.add(bergs, floes);
  let anchor = null;
  let enabled = true;
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), t = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0);

  function rebuild(lat, lon) {
    anchor = { lat, lon };
    let nb = 0, nf = 0;
    const cosLat = Math.cos(lat * DEG2RAD);
    // Icebergs
    if (lat < -52 || lat > 62) {
      const lonRange = BERG_RANGE / Math.max(0.2, cosLat);
      for (let a = Math.floor((lat - BERG_RANGE) / BERG_CELL); a <= Math.floor((lat + BERG_RANGE) / BERG_CELL); a++) {
        for (let b = Math.floor((lon - lonRange) / BERG_CELL); b <= Math.floor((lon + lonRange) / BERG_CELL); b++) {
          const berg = bergInCell(a, b);
          if (!berg || nb >= MAX_BERGS || inPack(berg.lat, berg.lon)) continue;
          const { dx, dz } = latLonDeltaToMeters(berg.lat, berg.lon, lat, lon);
          const rM = berg.r * METERS_PER_DEG;
          t.set(dx, 0, dz);
          q.setFromAxisAngle(up, berg.rot);
          s.set(rM, berg.h, rM * (0.7 + 0.5 * berg.seed));
          bergs.setMatrixAt(nb++, m4.compose(t, q, s));
        }
      }
    }
    // Pack ice: a field of low floes beyond the edge, packed tighter the further in
    const southEdge = packEdgeSouth(lon), northEdge = packEdgeNorth(lon);
    if (lat < southEdge + PACK_RANGE || lat > northEdge - PACK_RANGE) {
      const lonRange = PACK_RANGE / Math.max(0.2, cosLat);
      const lonStep = FLOE_CELL / Math.max(0.25, cosLat);
      for (let fl = lat - PACK_RANGE; fl <= lat + PACK_RANGE; fl += FLOE_CELL) {
        for (let fo = lon - lonRange; fo <= lon + lonRange; fo += lonStep) {
          if (nf >= MAX_FLOES) break;
          const ci = Math.round(fl / FLOE_CELL), cj = Math.round(fo / lonStep);
          const flat = ci * FLOE_CELL + (hash(ci, cj, 7) - 0.5) * FLOE_CELL * 0.6;
          const flon = cj * lonStep + (hash(ci, cj, 8) - 0.5) * lonStep * 0.6;
          if (!inPack(flat, flon)) continue;
          const { dx, dz } = latLonDeltaToMeters(flat, flon, lat, lon);
          if (dx * dx + dz * dz > (PACK_RANGE * METERS_PER_DEG) ** 2) continue;
          const rM = FLOE_CELL * METERS_PER_DEG * (0.55 + 0.3 * hash(ci, cj, 9));
          const tall = hash(ci, cj, 10) < 0.06 ? 18 + 30 * hash(ci, cj, 11) : 2.5 + 2 * hash(ci, cj, 12);
          t.set(dx, tall * 0.3, dz);
          q.setFromAxisAngle(up, hash(ci, cj, 13) * 6.28);
          s.set(rM, tall, rM * (0.7 + 0.4 * hash(ci, cj, 14)));
          floes.setMatrixAt(nf++, m4.compose(t, q, s));
        }
      }
    }
    bergs.count = nb; floes.count = nf;
    bergs.instanceMatrix.needsUpdate = true;
    floes.instanceMatrix.needsUpdate = true;
  }

  return {
    setEnabled(v) { enabled = v; group.visible = v; if (!v) { bergs.count = 0; floes.count = 0; anchor = null; } },
    update(shipLat, shipLon) {
      if (!enabled) return;
      if (shipLat > -50 && shipLat < 60) {
        if (bergs.count || floes.count) { bergs.count = 0; floes.count = 0; }
        anchor = null;
        return;
      }
      if (!anchor || Math.abs(shipLat - anchor.lat) > 0.25 || Math.abs(shipLon - anchor.lon) > 0.25 / Math.max(0.25, Math.cos(shipLat * DEG2RAD))) {
        rebuild(shipLat, shipLon);
      }
      const { dx, dz } = latLonDeltaToMeters(anchor.lat, anchor.lon, shipLat, shipLon);
      group.position.set(dx, 0, dz);
    },
  };
}
