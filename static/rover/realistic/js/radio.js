// Voice loop as subtitles (lines from the real Apollo 11 transcript, plus Aldrin-style readouts built from
// your own numbers), and generated sounds: Quindar tones, engine rumble, master alarm, contact light.
import { FT, altitude, crossPointer, lpdAngle } from './sim.js?v=20261217c';

let ctx = null, master = null, engine = null, engineGain = null;
// Real voices: clips cut from NASA's Apollo 11 air-to-ground recording (tools/rover/cut_radio_clips.py)
const CLIP_IDS = ['goLanding', 'goAck', 'alarm1201', 'go1201', 'go1202', 'quantity', 'sixty', 'thirty', 'contact', 'shutdown', 'landed', 'reply'];
const clips = {};
function loadClips() {
  for (const id of CLIP_IDS) {
    fetch(`audio/${id}.mp3?v=20261217c`).then((r) => (r.ok ? r.arrayBuffer() : Promise.reject()))
      .then((b) => ctx.decodeAudioData(b)).then((buf) => { clips[id] = buf; }).catch(() => {});
  }
}
function playClip(id) {
  const buf = clips[id];
  if (!ctx || !buf) return 0;
  const src = ctx.createBufferSource(); src.buffer = buf;
  const g = ctx.createGain(); g.gain.value = 1.6;
  src.connect(g).connect(master);
  src.start(ctx.currentTime + 0.05);
  return buf.duration;
}
const sub = () => document.getElementById('subtitles');
const lines = [];

export function initAudio() {
  if (ctx) return;
  try {
    ctx = new (window.AudioContext || window.webkitAudioContext)();
    master = ctx.createGain(); master.gain.value = 0.5; master.connect(ctx.destination);
    // Engine: low filtered noise felt through the structure
    const buf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const d = buf.getChannelData(0);
    let b = 0;
    for (let i = 0; i < d.length; i++) { b = 0.985 * b + 0.015 * (Math.random() * 2 - 1); d[i] = b * 6; }
    engine = ctx.createBufferSource(); engine.buffer = buf; engine.loop = true;
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 180;
    engineGain = ctx.createGain(); engineGain.gain.value = 0;
    engine.connect(lp).connect(engineGain).connect(master);
    engine.start();
    loadClips();
  } catch { ctx = null; }
}

export function setEngineSound(level) {
  if (!ctx) return;
  engineGain.gain.setTargetAtTime(level * 0.55, ctx.currentTime, 0.08);
}

function tone(freq, dur, when = 0, vol = 0.15, type = 'sine') {
  if (!ctx) return;
  const o = ctx.createOscillator(), g = ctx.createGain();
  o.type = type; o.frequency.value = freq;
  const t = ctx.currentTime + when;
  g.gain.setValueAtTime(0, t);
  g.gain.linearRampToValueAtTime(vol, t + 0.01);
  g.gain.setValueAtTime(vol, t + dur - 0.02);
  g.gain.linearRampToValueAtTime(0, t + dur);
  o.connect(g).connect(master);
  o.start(t); o.stop(t + dur + 0.05);
}
export function masterAlarm() { for (let i = 0; i < 4; i++) tone(i % 2 ? 2500 : 750, 0.18, i * 0.2, 0.07, 'square'); }
export function contactSound() { tone(1200, 0.12, 0, 0.08); }
export function crashSound() {
  if (!ctx) return;
  const buf = ctx.createBuffer(1, ctx.sampleRate * 1.5, ctx.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / d.length, 3);
  const src = ctx.createBufferSource(); src.buffer = buf;
  const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 500;
  const g = ctx.createGain(); g.gain.value = 0.9;
  src.connect(lp).connect(g).connect(master); src.start();
}

// ---------- subtitles ----------
// who: 'CDR' Armstrong, 'LMP' Aldrin, 'CAPCOM' Duke (Houston). Houston's calls open and close with Quindar beeps.
// clip: id of a real recording to play with the subtitle (falls back to the subtitle alone)
export function say(who, text, hold = 3.6, clip = null) {
  const names = { CDR: 'ARMSTRONG', LMP: 'ALDRIN', CAPCOM: 'HOUSTON' };
  const dur = clip ? playClip(clip) : 0;
  if (dur) hold = Math.max(hold, dur + 0.8);
  else if (who === 'CAPCOM') { tone(2525, 0.25, 0, 0.05); tone(2475, 0.25, Math.min(hold, 2.4), 0.05); }
  lines.push({ who: names[who] || who, text, until: performance.now() / 1000 + hold, cls: who.toLowerCase() });
  while (lines.length > 3) lines.shift();
  draw();
}
function draw() {
  const now = performance.now() / 1000;
  const live = lines.filter((l) => l.until > now);
  sub().innerHTML = live.map((l) => `<div class="line ${l.cls}"><b>${l.who}</b> ${l.text}</div>`).join('');
}
export function clearRadio() { lines.length = 0; draw(); co.next = 0; co.last = ''; }
setInterval(draw, 400);

// ---------- Aldrin's readouts, from your own numbers ----------
// Above ~800 ft he read altitude, rate and the LPD angle; lower down, altitude, rate and forward speed.
const co = { next: 0, last: '' };
function half(v) {
  const a = Math.round(Math.abs(v) * 2) / 2;
  const w = Math.floor(a);
  return a - w ? (w ? `${w}½` : '½') : String(w);
}
function roundAlt(ft) {
  if (ft > 1000) return Math.round(ft / 500) * 500;
  if (ft > 200) return Math.round(ft / 10) * 10;
  return Math.round(ft / 5) * 5;
}
export function callouts(s, t) {
  if (s.done || t < co.next) return;
  const alt = altitude(s) / FT;
  if (alt < 8) return;
  const rate = -s.vel[2] / FT;
  const fwd = crossPointer(s).fwd / FT;
  let text;
  if (s.program === 64 && alt > 700) {
    text = `${roundAlt(alt).toLocaleString('en-US')} feet, down at ${Math.round(rate)}, ${Math.round(lpdAngle(s))} degrees.`;
    co.next = t + 9;
  } else {
    const parts = [`${roundAlt(alt)} feet`, rate >= 0 ? `down ${half(rate)}` : `up ${half(-rate)}`];
    if (Math.abs(fwd) >= 0.75) parts.push(`${Math.round(Math.abs(fwd))} ${fwd >= 0 ? 'forward' : 'back'}`);
    text = parts.join(', ') + '.';
    co.next = t + (alt > 200 ? 6 : 4.5);
  }
  if (text !== co.last) { say('LMP', text, 3.4); co.last = text; }
}
