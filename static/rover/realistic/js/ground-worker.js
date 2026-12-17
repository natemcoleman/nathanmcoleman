// Background thread: works out ground pieces and boulder fields so the game never has to wait for the crater maths.
import { heightGrid, albedo, bouldersNear, surfaceHeight } from './terrain.js?v=20261217c';

const SUN_TAN = Math.tan(10.8 * Math.PI / 180);   // the Sun is 10.8° up, almost due east

function level({ id, ce, cn, sp, N }) {
  const n = N + 1;
  const e0 = ce - (N / 2) * sp, n0 = cn - (N / 2) * sp;
  const H = heightGrid(e0, n0, sp, n, sp * 2.5);
  const pos = new Float32Array(n * n * 3);
  const col = new Float32Array(n * n * 3);
  const nor = new Float32Array(n * n * 3);
  for (let j = 0; j < n; j++) {
    for (let i = 0; i < n; i++) {
      const idx = j * n + i, e = e0 + i * sp, nn = n0 + j * sp;
      pos[idx * 3] = e; pos[idx * 3 + 1] = H[idx]; pos[idx * 3 + 2] = -nn;
      const a = albedo(e, nn, sp) * 0.62;
      col[idx * 3] = a; col[idx * 3 + 1] = a * 0.985; col[idx * 3 + 2] = a * 0.965;
    }
  }
  // Long shadows: scan each east–west row from the Sun's side
  const drop = sp * SUN_TAN;
  for (let j = 0; j < n; j++) {
    let hor = -Infinity;
    for (let i = n - 1; i >= 0; i--) {
      const idx = j * n + i;
      hor = Math.max(H[idx], hor - drop);
      const depth = hor - H[idx];
      if (depth > 0.01) {
        const k = depth > sp * 0.6 ? 0.06 : 1 - 0.94 * (depth / (sp * 0.6));
        col[idx * 3] *= k; col[idx * 3 + 1] *= k; col[idx * 3 + 2] *= k;
      }
    }
  }
  // Normals from the height grid (three.js axes: x east, y up, z south)
  for (let j = 0; j < n; j++) {
    for (let i = 0; i < n; i++) {
      const il = Math.max(0, i - 1), ir = Math.min(n - 1, i + 1), jd = Math.max(0, j - 1), ju = Math.min(n - 1, j + 1);
      const dx = (H[j * n + ir] - H[j * n + il]) / ((ir - il) * sp);
      const dn = (H[ju * n + i] - H[jd * n + i]) / ((ju - jd) * sp);
      const L = Math.hypot(dx, 1, dn), idx = (j * n + i) * 3;
      nor[idx] = -dx / L; nor[idx + 1] = 1 / L; nor[idx + 2] = dn / L;
    }
  }
  postMessage({ kind: 'level', id, ce, cn, pos, col, nor }, [pos.buffer, col.buffer, nor.buffer]);
}

// Boulders near (e, n): 6 numbers each (e, ground height, n, radius, height, seed)
function boulders({ id, e, n, radius, maxCount }) {
  const list = bouldersNear(e, n, radius);
  const out = new Float32Array(Math.min(list.length, maxCount) * 6);
  let c = 0;
  for (const b of list) {
    if (c >= maxCount) break;
    if (b.r < 0.15 && Math.hypot(b.e - e, b.n - n) > 150) continue;
    out.set([b.e, surfaceHeight(b.e, b.n), b.n, b.r, b.h, b.seed], c * 6);
    c++;
  }
  const data = out.slice(0, c * 6);
  postMessage({ kind: 'boulders', id, data }, [data.buffer]);
}

onmessage = (ev) => {
  const m = ev.data;
  if (m.kind === 'level') level(m);
  else if (m.kind === 'boulders') boulders(m);
};
