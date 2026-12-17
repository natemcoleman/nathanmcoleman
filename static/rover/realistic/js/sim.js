// Eagle's flight model at true scale (metres, seconds, kilograms). No Three.js, so it runs in Node for tests.
// World frame: e (east), n (north), u (up), origin at Eagle's real landing spot.
// Body frame: y up (engine thrust), z forward (out of the commander's window), x = y × z, which points LEFT.
import { surfaceHeight, rockUnder, WEST_CRATER } from './terrain.js?v=20261217c';

export const G_MOON = 1.62;
export const FT = 0.3048;
export const DPS_MAX_N = 45040;           // Descent engine full thrust (10,125 lbf)
export const THROTTLE_MIN = 0.10;         // Throttleable 10–65 % (65–92.5 % was avoided)
export const THROTTLE_MAX = 0.65;
export const ISP = 305;                   // s
export const DRY_KG = 7000;               // LM minus usable descent propellant (ascent stage, descent stage, crew, RCS)
export const DPS_LOAD_KG = 8248;          // Full descent propellant load (the gauge's 100 %)
export const UNUSABLE_KG = 33;            // Left in the lines: the engine quits here
export const LOW_LEVEL_PCT = 5.6;         // Low-level sensor: "Quantity light"
export const BINGO_AFTER_S = 94;          // Houston's countdown from the low-level light to "Bingo" (land in 20 s or abort)
export const PAD_RADIUS = 4.7;            // Footpads on a 9.4 m circle
export const PROBE_LEN = 1.73;            // Contact probes under three footpads (not the ladder leg)
// Touchdown limits (LM design): 10 ft/s down, 4 ft/s sideways, ~12° tilt
export const LIMIT_DOWN = 10 * FT;
export const LIMIT_SIDE = 4 * FT;
export const LIMIT_TILT_DEG = 12;

export const GET_START = 102 * 3600 + 41 * 60 + 32;   // P64 began at 102:41:32 ground elapsed time
export const EAGLE_LANDED_GET = 102 * 3600 + 45 * 60 + 40;   // "Contact light"
export const EAGLE_BEFORE_BINGO = 21;                 // Eagle landed ~21 s before Bingo (30 s call at 102:45:31)

// Where the computer was taking them: the boulder field on West Crater's near side
export const AUTO_TARGET = { e: WEST_CRATER.e + 30, n: WEST_CRATER.n + 10 };

// ---------- tiny vector / quaternion helpers ----------
const v3 = (x = 0, y = 0, z = 0) => [x, y, z];
const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const scl = (a, s) => [a[0] * s, a[1] * s, a[2] * s];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const len = (a) => Math.hypot(a[0], a[1], a[2]);
const norm = (a) => { const l = len(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
export const vec = { add, sub, scl, dot, cross, len, norm };

// Quaternions as [x, y, z, w]
function qmul(a, b) {
  return [
    a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1],
    a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0],
    a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3],
    a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2]
  ];
}
const qconj = (q) => [-q[0], -q[1], -q[2], q[3]];
function qnorm(q) { const l = Math.hypot(q[0], q[1], q[2], q[3]) || 1; return [q[0] / l, q[1] / l, q[2] / l, q[3] / l]; }
export function qrot(q, v) {
  const p = qmul(qmul(q, [v[0], v[1], v[2], 0]), qconj(q));
  return [p[0], p[1], p[2]];
}
// Quaternion whose body axes x, y, z map to the given orthonormal world vectors
function qFromAxes(x, y, z) {
  const m00 = x[0], m01 = y[0], m02 = z[0];
  const m10 = x[1], m11 = y[1], m12 = z[1];
  const m20 = x[2], m21 = y[2], m22 = z[2];
  const tr = m00 + m11 + m22;
  let q;
  if (tr > 0) {
    const s = 0.5 / Math.sqrt(tr + 1);
    q = [(m21 - m12) * s, (m02 - m20) * s, (m10 - m01) * s, 0.25 / s];
  } else if (m00 > m11 && m00 > m22) {
    const s = 2 * Math.sqrt(1 + m00 - m11 - m22);
    q = [0.25 * s, (m01 + m10) / s, (m02 + m20) / s, (m21 - m12) / s];
  } else if (m11 > m22) {
    const s = 2 * Math.sqrt(1 + m11 - m00 - m22);
    q = [(m01 + m10) / s, 0.25 * s, (m12 + m21) / s, (m02 - m20) / s];
  } else {
    const s = 2 * Math.sqrt(1 + m22 - m00 - m11);
    q = [(m02 + m20) / s, (m12 + m21) / s, 0.25 * s, (m10 - m01) / s];
  }
  return qnorm(q);
}
export function attitudeFor(upDir, fwdHint) {
  const y = norm(upDir);
  let z = sub(fwdHint, scl(y, dot(fwdHint, y)));
  if (len(z) < 1e-6) z = [0, 1, 0];
  z = norm(z);
  const x = cross(y, z);
  return qFromAxes(x, y, z);
}

// ---------- the run ----------
const DEG = Math.PI / 180;
const WEST = [-1, 0, 0];

export function bodyAxes(s) {
  return { x: qrot(s.q, [1, 0, 0]), y: qrot(s.q, [0, 1, 0]), z: qrot(s.q, [0, 0, 1]) };
}

// The four footpads in body coordinates: +z is the forward (ladder) leg, which has no contact probe
export const PADS = [
  { b: [0, 0, PAD_RADIUS], probe: false, name: 'forward' },
  { b: [0, 0, -PAD_RADIUS], probe: true, name: 'aft' },
  { b: [PAD_RADIUS, 0, 0], probe: true, name: 'left' },
  { b: [-PAD_RADIUS, 0, 0], probe: true, name: 'right' }
];

// Start states. 'p64': 102:41:32, the computer flying the approach. 'p66': 102:43:22, Armstrong takes over at ~460 ft.
// Numbers come from Aldrin's callouts in the Apollo Lunar Surface Journal; positions are set so that the
// computer's target sits in West Crater's boulder field, as it did.
export const STARTS = {
  p64: { t: 0, pos: [10200, 0, 2010], vel: [-152, 0, -30], fuel: 1370, program: 64, tf: 150 },
  p66: null    // filled in by calibration below (the state the autopilot reaches at t = 110 s)
};

export function newRun(kind = 'p64', checkpoint = null) {
  const st = kind === 'p66' && checkpoint ? checkpoint : STARTS.p64;
  const s = {
    t: st.t,
    pos: st.pos.slice(),
    vel: st.vel.slice(),
    q: [0, 0, 0, 1],
    w: v3(),                        // body angular rate, rad/s
    fuel: st.fuel,                  // usable descent propellant, kg
    throttle: 0.35,
    throttleCmd: 0.35,
    program: st.program,
    tf: st.tf ?? STARTS.p64.tf,
    rodCmd: st.rodCmd ?? st.vel[2], // P66 commanded altitude rate, m/s
    keys: { pitch: 0, roll: 0, yaw: 0 },
    engineOn: true,
    contactLight: false,
    lowLevelT: null,
    bingoT: null,
    calls: {},
    alarms: st.program === 64 ? [{ t: 47, code: '1201' }, { t: 71, code: '1202' }] : [],
    events: [],
    done: null,                     // {outcome:'landed'|'crash'|'abort', ...}
    maxAlt: 0,
    p66T: st.program === 66 ? st.t : null,
    kind
  };
  // Initial attitude: as the guidance wants it right now
  s.q = st.q ? st.q.slice() : attitudeFor(guidanceAccel(s), WEST);
  s.w = v3();
  return s;
}

export function mass(s) { return DRY_KG + Math.max(0, s.fuel); }
export function fuelPct(s) { return ((Math.max(0, s.fuel) + UNUSABLE_KG) / DPS_LOAD_KG) * 100; }
export function groundUnder(s) { return surfaceHeight(s.pos[0], s.pos[1]); }
export function altitude(s) { return s.pos[2] - groundUnder(s); }
export function hoverBurnKgS(s) { return (mass(s) * G_MOON) / (ISP * 9.80665); }
export function tiltDeg(s) { return Math.acos(Math.max(-1, Math.min(1, qrot(s.q, [0, 1, 0])[2]))) / DEG; }

// Velocity in the commander's frame, as the cross-pointer shows it: forward (window direction) and lateral (right)
export function crossPointer(s) {
  const { x, z } = bodyAxes(s);
  const fwd = norm([z[0], z[1], 0]);
  const left = norm([x[0], x[1], 0]);
  return { fwd: dot(s.vel, fwd), lat: -dot(s.vel, left) };   // lat > 0 = drifting right
}

// LPD angle (degrees below the window's straight-ahead line) to the computer's target, as shown in Noun 64
export function lpdAngle(s) {
  const tgt = [AUTO_TARGET.e, AUTO_TARGET.n, surfaceHeight(AUTO_TARGET.e, AUTO_TARGET.n)];
  const los = norm(sub(tgt, s.pos));
  const { y, z } = bodyAxes(s);
  return Math.atan2(-dot(los, y), dot(los, z)) / DEG;
}

// ---------- guidance ----------
// P64: minimum-effort steering (zero-effort miss / velocity) to a point 30 m above the target, arriving at
// 1 m/s down at time tf. After that the computer descends vertically at 3 ft/s (P65-style) onto the target.
function guidanceAccel(s) {
  const tgo = s.tf - s.t;
  const gnd = surfaceHeight(AUTO_TARGET.e, AUTO_TARGET.n);
  const g = [0, 0, -G_MOON];
  if (tgo > 3) {
    const rT = [AUTO_TARGET.e, AUTO_TARGET.n, gnd + 30];
    const vT = [0, 0, -1];
    const zem = sub(rT, add(add(s.pos, scl(s.vel, tgo)), scl(g, 0.5 * tgo * tgo)));
    const zev = sub(vT, add(s.vel, scl(g, tgo)));
    return add(scl(zem, 6 / (tgo * tgo)), scl(zev, -2 / tgo));   // thrust acceleration (gravity is already in ZEM/ZEV)
  }
  // Terminal: null horizontal velocity over the target, descend at 3 ft/s
  const he = AUTO_TARGET.e - s.pos[0], hn = AUTO_TARGET.n - s.pos[1];
  return [0.08 * he - 0.6 * s.vel[0], 0.08 * hn - 0.6 * s.vel[1], G_MOON + 1.2 * (-3 * FT - s.vel[2])];
}

// guidanceAccel returns the wanted thrust acceleration (m/s², world frame)
// Rate command toward a desired attitude (the autopilot's attitude hold)
function steerTo(s, qd, maxRate) {
  let qe = qmul(qconj(s.q), qd);
  if (qe[3] < 0) qe = scl([qe[0], qe[1], qe[2]], -1).concat(-qe[3]);
  const ang = 2 * Math.acos(Math.min(1, qe[3]));
  const sn = Math.sqrt(Math.max(1e-12, 1 - qe[3] * qe[3]));
  const axis = [qe[0] / sn, qe[1] / sn, qe[2] / sn];
  const rate = Math.min(maxRate, 1.6 * ang);
  return ang < 1e-5 ? v3() : scl(axis, rate);
}

// ---------- stepping ----------
const RCS_ACC = 12 * DEG;           // rad/s² the RCS jets can change the rate by
const HAND_RATE = 7 * DEG;          // P66 hand controller rate (key held)
const AUTO_RATE = 9 * DEG;

function emit(s, type, data = {}) { s.events.push({ type, t: s.t, ...data }); }

export function takeOver(s) {
  if (s.program !== 64 || s.done) return false;
  s.program = 66;
  s.p66T = s.t;
  s.rodCmd = Math.round(s.vel[2] / FT) * FT;
  emit(s, 'p66');
  return true;
}
export function nudgeROD(s, dir) {
  if (s.program !== 66 || s.done) return;
  s.rodCmd = Math.max(-40 * FT, Math.min(10 * FT, s.rodCmd + dir * FT));
}
export function abort(s) {
  if (s.done) return;
  s.done = { outcome: 'abort', t: s.t };
  emit(s, 'abort');
}

export function step(s, dt) {
  if (s.done) return;
  s.t += dt;
  const m = mass(s);
  const ax = bodyAxes(s);
  const cosTilt = Math.max(0.2, ax.y[2]);

  // ---- attitude ----
  let wCmd;
  if (s.program === 64) {
    const thrustDir = guidanceAccel(s);
    // The LM never pitches past ~70° from vertical here; keep the window facing west (the direction of travel)
    wCmd = steerTo(s, attitudeFor(thrustDir, WEST), AUTO_RATE);
    s.throttleCmd = (len(thrustDir) * m) / DPS_MAX_N;
  } else {
    const k = s.keys;
    wCmd = [k.pitch * HAND_RATE, -k.yaw * HAND_RATE, k.roll * HAND_RATE];   // +1 = forward / right / right
    if (s.botAttitude) wCmd = steerTo(s, s.botAttitude, AUTO_RATE);
    // Rate-of-descent mode: the computer throttles to hold the commanded altitude rate
    const aUp = G_MOON + 1.1 * (s.rodCmd - s.vel[2]);
    s.throttleCmd = (m * aUp) / cosTilt / DPS_MAX_N;
  }
  for (let i = 0; i < 3; i++) {
    const d = wCmd[i] - s.w[i];
    s.w[i] += Math.max(-RCS_ACC * dt, Math.min(RCS_ACC * dt, d));
  }
  const wl = len(s.w);
  if (wl > 0) {
    const h = (wl * dt) / 2;
    const sh = Math.sin(h) / wl;
    s.q = qnorm(qmul(s.q, [s.w[0] * sh, s.w[1] * sh, s.w[2] * sh, Math.cos(h)]));
  }

  // ---- engine ----
  s.throttleCmd = Math.max(THROTTLE_MIN, Math.min(THROTTLE_MAX, s.throttleCmd));
  if (s.engineOn && s.fuel <= 0) {
    s.engineOn = false;
    emit(s, 'fuelOut');
  }
  s.throttle += (s.throttleCmd - s.throttle) * Math.min(1, dt / 0.3);
  const thrust = s.engineOn ? s.throttle * DPS_MAX_N : 0;
  if (s.engineOn) s.fuel -= (thrust / (ISP * 9.80665)) * dt;

  // ---- translation ----
  const acc = add([0, 0, -G_MOON], scl(qrot(s.q, [0, 1, 0]), thrust / m));
  s.vel = add(s.vel, scl(acc, dt));
  s.pos = add(s.pos, scl(s.vel, dt));

  // ---- timeline: alarms and fuel calls ----
  while (s.alarms.length && s.t >= s.alarms[0].t) emit(s, 'alarm', { code: s.alarms.shift().code });
  if (s.lowLevelT === null && fuelPct(s) <= LOW_LEVEL_PCT) {
    s.lowLevelT = s.t;
    s.bingoT = s.t + BINGO_AFTER_S;
    emit(s, 'lowLevel');
  }
  if (s.bingoT !== null) {
    for (const [key, before] of [['call60', 60], ['call30', 30], ['bingo', 0]]) {
      if (!s.calls[key] && s.t >= s.bingoT - before) { s.calls[key] = true; emit(s, key); }
    }
  }

  // ---- contact & touchdown ----
  const alt = altitude(s);
  s.maxAlt = Math.max(s.maxAlt, alt);
  if (alt > 12) return;
  let lowestPad = Infinity, probeTouch = false;
  const padGround = [];
  for (const p of PADS) {
    const w = add(s.pos, qrot(s.q, p.b));
    const g = surfaceHeight(w[0], w[1]);
    padGround.push({ w, g });
    const clear = w[2] - g;
    lowestPad = Math.min(lowestPad, clear);
    if (p.probe && clear - PROBE_LEN <= 0) probeTouch = true;
  }
  if (probeTouch && !s.contactLight) { s.contactLight = true; emit(s, 'contact'); }
  if (lowestPad > 0) return;

  // Touchdown: judge it
  const vDown = -s.vel[2];
  const vSide = Math.hypot(s.vel[0], s.vel[1]);
  const tilt = tiltDeg(s);
  const slopeX = (padGround[2].g - padGround[3].g) / (2 * PAD_RADIUS);
  const slopeZ = (padGround[0].g - padGround[1].g) / (2 * PAD_RADIUS);
  const slope = Math.atan(Math.hypot(slopeX, slopeZ)) / DEG;
  let padRock = 0;
  for (const pg of padGround) padRock = Math.max(padRock, rockUnder(pg.w[0], pg.w[1], 0.47));
  const bellRock = rockUnder(s.pos[0], s.pos[1], 1.3);
  const reasons = [];
  if (vDown > LIMIT_DOWN) reasons.push('down');
  if (vSide > LIMIT_SIDE) reasons.push('side');
  if (tilt > LIMIT_TILT_DEG + 3) reasons.push('tilt');
  if (slope > LIMIT_TILT_DEG) reasons.push('slope');
  if (padRock > 0.6) reasons.push('padRock');
  if (bellRock > 0.5) reasons.push('bellRock');
  if (!s.engineOn && vDown > LIMIT_DOWN) reasons.push('fuel');
  const crater = Math.hypot(s.pos[0] - WEST_CRATER.e, s.pos[1] - WEST_CRATER.n) < WEST_CRATER.D * 0.75;
  s.engineOn = false;
  s.done = {
    outcome: reasons.length ? 'crash' : 'landed',
    reasons, t: s.t, vDown, vSide, tilt, slope, padRock, bellRock, crater,
    fuelPct: fuelPct(s),
    beforeBingo: s.bingoT === null ? null : s.bingoT - s.t,
    hoverSecLeft: Math.max(0, s.fuel) / hoverBurnKgS(s),
    distEagle: Math.hypot(s.pos[0], s.pos[1]),
    program: s.program
  };
  emit(s, s.done.outcome === 'landed' ? 'touchdown' : 'crash');
}

// A copy of the state for a checkpoint (plain JSON, so it can live in localStorage)
export function snapshot(s) {
  return {
    t: s.t, pos: s.pos.slice(), vel: s.vel.slice(), q: s.q.slice(), fuel: s.fuel,
    program: 66, tf: s.tf, rodCmd: Math.round(s.vel[2] / FT) * FT
  };
}
