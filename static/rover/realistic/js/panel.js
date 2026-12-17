// Eagle's instruments, drawn the way the real panel showed them, in feet and feet per second:
// FDAI attitude ball, X-pointer (forward/lateral velocity), altitude and altitude-rate tape meters, DSKY,
// propellant quantity, caution lights and the mission clock.
import { FT, altitude, crossPointer, fuelPct, lpdAngle, qrot, tiltDeg, GET_START } from './sim.js?v=20261217a';

const $ = (id) => document.getElementById(id);
let fdai, xptr, tapes;
const dsky = {};
const blink = { prog: 0, alarmCode: null, alarmUntil: 0 };

export function initPanel() {
  fdai = $('fdai').getContext('2d');
  xptr = $('xptr').getContext('2d');
  tapes = $('tapes').getContext('2d');
  for (const k of ['prog', 'verb', 'noun', 'r1', 'r2', 'r3', 'compActy', 'progLight']) dsky[k] = $('dsky-' + k);
}

export function showAlarm(code, now) {
  blink.alarmCode = code;
  blink.alarmUntil = now + 2.6;
}

// ---------- helpers ----------
function fmtGET(sec) {
  const s = Math.max(0, Math.floor(sec));
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), x = s % 60;
  return `${String(h).padStart(3, '0')}:${String(m).padStart(2, '0')}:${String(x).padStart(2, '0')}`;
}
// DSKY register: sign + 5 digits
function reg(v) {
  const n = Math.min(99999, Math.round(Math.abs(v)));
  return (v < 0 ? '−' : '+') + String(n).padStart(5, '0');
}

// ---------- FDAI ("8-ball"): grey sky half, black ground half, pitch lines every 10°, roll scale on the rim ----------
function drawFDAI(s) {
  const c = fdai, W = c.canvas.width, H = c.canvas.height, R = W * 0.4;
  c.clearRect(0, 0, W, H);
  // Attitude relative to local vertical: pitch = how far the top leans forward, roll = sideways
  const up = qrot(s.q, [0, 1, 0]), fwd = qrot(s.q, [0, 0, 1]), left = qrot(s.q, [1, 0, 0]);
  const pitch = Math.atan2(-fwd[2], up[2]);   // + = window looking down at the ground (top leaning back)
  const roll = Math.atan2(left[2], up[2]);      // + = rolled right (left side up)
  c.save();
  c.translate(W / 2, H / 2);
  c.beginPath(); c.arc(0, 0, R, 0, Math.PI * 2); c.clip();
  c.rotate(-roll);
  const pxPerDeg = R / 45;
  const off = -(pitch * 180 / Math.PI) * pxPerDeg;   // matches the view out of the window
  c.fillStyle = '#c9c9c4'; c.fillRect(-R * 2, -R * 4 + off, R * 4, R * 4);
  c.fillStyle = '#121212'; c.fillRect(-R * 2, off, R * 4, R * 4);
  c.strokeStyle = '#f2f2f2'; c.lineWidth = 2;
  c.beginPath(); c.moveTo(-R * 2, off); c.lineTo(R * 2, off); c.stroke();
  c.font = '10px JetBrains Mono, monospace'; c.textAlign = 'left';
  for (let d = -90; d <= 90; d += 10) {
    if (!d) continue;
    const y = off - d * pxPerDeg;
    const w = d % 30 === 0 ? R * 0.5 : R * 0.25;
    c.strokeStyle = d > 0 ? '#202020' : '#d8d8d8';
    c.fillStyle = c.strokeStyle;
    c.lineWidth = 1.2;
    c.beginPath(); c.moveTo(-w / 2, y); c.lineTo(w / 2, y); c.stroke();
    if (d % 30 === 0) c.fillText(String(Math.abs(d)), w / 2 + 3, y + 3);
  }
  c.restore();
  // Fixed aircraft symbol and rim
  c.save();
  c.translate(W / 2, H / 2);
  c.strokeStyle = '#ffb000'; c.lineWidth = 3;
  c.beginPath(); c.moveTo(-R * 0.45, 0); c.lineTo(-R * 0.12, 0); c.lineTo(0, R * 0.08); c.lineTo(R * 0.12, 0); c.lineTo(R * 0.45, 0); c.stroke();
  c.strokeStyle = '#555'; c.lineWidth = 4;
  c.beginPath(); c.arc(0, 0, R + 2, 0, Math.PI * 2); c.stroke();
  // Roll ticks
  c.strokeStyle = '#ddd'; c.lineWidth = 1.5;
  for (let d = -60; d <= 60; d += 15) {
    const a = (d - 90) * Math.PI / 180;
    c.beginPath(); c.moveTo(Math.cos(a) * (R + 4), Math.sin(a) * (R + 4)); c.lineTo(Math.cos(a) * (R + 10), Math.sin(a) * (R + 10)); c.stroke();
  }
  const ra = -roll - Math.PI / 2;
  c.fillStyle = '#ffb000';
  c.beginPath();
  c.moveTo(Math.cos(ra) * (R + 3), Math.sin(ra) * (R + 3));
  c.lineTo(Math.cos(ra + 0.07) * (R + 12), Math.sin(ra + 0.07) * (R + 12));
  c.lineTo(Math.cos(ra - 0.07) * (R + 12), Math.sin(ra - 0.07) * (R + 12));
  c.fill();
  c.restore();
  // Tilt from vertical, as a number underneath
  c.fillStyle = '#9aa'; c.font = '10px JetBrains Mono, monospace'; c.textAlign = 'center';
  c.fillText(`TILT ${tiltDeg(s).toFixed(0)}°`, W / 2, H - 3);
}

// ---------- X-pointer: forward and lateral velocity, ft/s. Scale LO = 20 ft/s full deflection, HI = 200 ----------
function drawXPointer(s) {
  const c = xptr, W = c.canvas.width, H = c.canvas.height;
  c.clearRect(0, 0, W, H);
  const { fwd, lat } = crossPointer(s);
  const f = fwd / FT, l = lat / FT;
  const hi = Math.max(Math.abs(f), Math.abs(l)) > 20;
  const full = hi ? 200 : 20;
  const cx = W / 2, cy = H / 2 - 4, R = W * 0.38;
  c.fillStyle = '#0b0b0b'; c.fillRect(cx - R - 6, cy - R - 6, 2 * R + 12, 2 * R + 12);
  c.strokeStyle = '#444'; c.lineWidth = 1;
  for (let k = -4; k <= 4; k++) {
    const p = (k / 4) * R;
    c.beginPath(); c.moveTo(cx + p, cy - 4); c.lineTo(cx + p, cy + 4); c.stroke();
    c.beginPath(); c.moveTo(cx - 4, cy + p); c.lineTo(cx + 4, cy + p); c.stroke();
  }
  const clamp = (v) => Math.max(-1, Math.min(1, v / full));
  // Vertical needle = lateral (moves left/right), horizontal needle = forward (moves up)
  const xL = cx + clamp(l) * R, yF = cy - clamp(f) * R;
  c.strokeStyle = '#f5f5f5'; c.lineWidth = 2.5;
  c.beginPath(); c.moveTo(xL, cy - R); c.lineTo(xL, cy + R); c.stroke();
  c.beginPath(); c.moveTo(cx - R, yF); c.lineTo(cx + R, yF); c.stroke();
  c.fillStyle = '#9aa'; c.font = '10px JetBrains Mono, monospace'; c.textAlign = 'center';
  c.fillText(`FWD ${f >= 0 ? '+' : '−'}${Math.abs(f).toFixed(0)}  LAT ${l >= 0 ? 'R' : 'L'}${Math.abs(l).toFixed(0)}`, cx, H - 3);
  c.fillStyle = hi ? '#ffb000' : '#6b7';
  c.textAlign = 'left';
  c.fillText(hi ? 'HI ×200' : 'LO ×20', 4, 11);
}

// ---------- Tape meters: ALT (ft) and ALT RATE (ft/s), moving tapes behind a fixed index ----------
function drawTape(c, x, w, H, value, unitsPerPx, major, label, fmt) {
  c.save();
  c.beginPath(); c.rect(x, 16, w, H - 32); c.clip();
  c.fillStyle = '#e9e5d8'; c.fillRect(x, 16, w, H - 32);
  const mid = H / 2;
  c.strokeStyle = '#111'; c.fillStyle = '#111'; c.font = 'bold 11px JetBrains Mono, monospace'; c.textAlign = 'right';
  const span = (H / 2) * unitsPerPx;
  const start = Math.floor((value - span) / (major / 5)) * (major / 5);
  for (let v = start; v <= value + span; v += major / 5) {
    const y = mid - (v - value) / unitsPerPx;
    const isMajor = Math.abs(v / major - Math.round(v / major)) < 1e-6;
    c.lineWidth = isMajor ? 1.6 : 0.8;
    c.beginPath(); c.moveTo(x, y); c.lineTo(x + (isMajor ? 12 : 6), y); c.stroke();
    if (isMajor) c.fillText(fmt(v), x + w - 3, y + 4);
  }
  c.restore();
  c.strokeStyle = '#ff6a00'; c.lineWidth = 2;
  c.beginPath(); c.moveTo(x - 4, mid); c.lineTo(x + w + 4, mid); c.stroke();
  c.fillStyle = '#9aa'; c.font = '10px JetBrains Mono, monospace'; c.textAlign = 'center';
  c.fillText(label, x + w / 2, 11);
}
function drawTapes(s, alt) {
  const c = tapes, W = c.canvas.width, H = c.canvas.height;
  c.clearRect(0, 0, W, H);
  const altFt = alt / FT, rate = s.vel[2] / FT;
  // The real tape's scale changes with altitude; here: zoom in as you get lower
  const altScale = altFt > 2000 ? 20 : altFt > 400 ? 5 : 1;
  const altMajor = altFt > 2000 ? 1000 : altFt > 400 ? 200 : 50;
  drawTape(c, 4, W / 2 - 8, H, altFt, altScale, altMajor, 'ALT', (v) => (v < 0 ? '' : Math.round(v)));
  drawTape(c, W / 2 + 4, W / 2 - 8, H, rate, Math.abs(rate) > 50 ? 1 : 0.25, Math.abs(rate) > 50 ? 50 : 10, 'ALT RATE', (v) => (v > 0 ? '+' : '') + Math.round(v));
  c.fillStyle = '#e8e8e8'; c.font = '11px JetBrains Mono, monospace'; c.textAlign = 'center';
  c.fillText(`${Math.round(altFt)} ft`, W / 4, H - 3);
  c.fillText(`${rate >= 0 ? '+' : '−'}${Math.abs(rate).toFixed(1)}`, (3 * W) / 4, H - 3);
}

// ---------- DSKY ----------
function drawDSKY(s, alt, now) {
  const alarm = blink.alarmCode && now < blink.alarmUntil;
  dsky.compActy.classList.toggle('on', Math.random() < 0.35);
  dsky.progLight.classList.toggle('on', !!alarm);
  if (alarm) {
    dsky.prog.textContent = String(s.program);
    dsky.verb.textContent = '05';
    dsky.noun.textContent = '09';
    dsky.r1.textContent = '+0' + blink.alarmCode;
    dsky.r2.textContent = '+00000';
    dsky.r3.textContent = '+00000';
    return;
  }
  const altFt = alt / FT, rate = s.vel[2] / FT;
  dsky.prog.textContent = String(s.program);
  dsky.verb.textContent = '06';
  if (s.program === 64) {
    // Noun 64: R1 = seconds left for redesignation | LPD angle; R2 = altitude rate; R3 = altitude
    dsky.noun.textContent = '64';
    const ttg = Math.max(0, Math.round(s.tf - s.t));
    const lpd = Math.max(0, Math.min(99, Math.round(lpdAngle(s))));
    dsky.r1.textContent = '+' + String(Math.min(99, ttg)).padStart(2, '0') + '0' + String(lpd).padStart(2, '0');
  } else {
    // Noun 60: R1 = forward velocity (xxxx.x), R2 = altitude rate (xxxx.x), R3 = altitude
    dsky.noun.textContent = '60';
    dsky.r1.textContent = reg(crossPointer(s).fwd / FT * 10);
  }
  dsky.r2.textContent = reg(rate * 10);
  dsky.r3.textContent = reg(altFt);
}

// ---------- everything ----------
export function updatePanel(s, now) {
  const alt = altitude(s);
  drawFDAI(s);
  drawXPointer(s);
  drawTapes(s, alt);
  drawDSKY(s, alt, now);
  const pct = fuelPct(s);
  $('qty-fuel').textContent = pct.toFixed(1).padStart(4, '0');
  $('qty-oxid').textContent = (pct * 1.004).toFixed(1).padStart(4, '0');
  $('lt-desqty').classList.toggle('on', s.lowLevelT !== null);
  $('lt-contact').classList.toggle('on', s.contactLight);
  $('lt-master').classList.toggle('on', !!(blink.alarmCode && now < blink.alarmUntil && Math.floor(now * 3) % 2 === 0));
  $('lt-engine').classList.toggle('on', !s.engineOn && !s.done);
  $('thr').textContent = s.engineOn ? Math.round(s.throttle * 100) + '%' : 'OFF';
  $('get').textContent = fmtGET(GET_START + s.t);
  const bingo = s.bingoT === null ? null : s.bingoT - s.t;
  $('bingo').textContent = bingo === null ? '--' : bingo > 0 ? `${Math.ceil(bingo)} s` : 'BINGO';
  $('bingo-row').classList.toggle('warn', bingo !== null && bingo < 30);
  $('rod').textContent = s.program === 66 ? `${(s.rodCmd / FT).toFixed(0)} ft/s` : 'AUTO';
}
