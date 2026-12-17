// Realistic mode: land Apollo 11's Eagle at true scale. Separate from Explore (../js), which this page never loads.
import * as S from './sim.js?v=20261217c';
import { initWorld, updateGround, updateBoulders, placeLM, updateDust, render, explode, clearBlast, view, cameraGround, project } from './world.js?v=20261217c';
import { initPanel, updatePanel, showAlarm } from './panel.js?v=20261217c';
import { initAudio, say, callouts, clearRadio, setEngineSound, masterAlarm, contactSound, crashSound } from './radio.js?v=20261217c';
import { surfaceHeight } from './terrain.js?v=20261217c';

const $ = (id) => document.getElementById(id);
const CP_KEY = 'lro_realistic_checkpoint_v1';
const BEST_KEY = 'lro_realistic_best_v1';

let s = null;
let running = false, paused = false;
let checkpoint = null;          // the state at 460 ft (fixed: where the computer had Eagle when Armstrong took over)
let abortArmed = 0;
const held = new Set();

// ---------- checkpoint: run the computer's approach once to find the 460 ft state ----------
function computeCheckpoint() {
  const r = S.newRun('p64');
  while (!r.done && S.altitude(r) > 460 * S.FT && r.t < 300) S.step(r, 0.02);
  return S.snapshot(r);
}
function checkpointUnlocked() { try { return localStorage.getItem(CP_KEY) === '1'; } catch { return false; } }
function unlockCheckpoint() { try { localStorage.setItem(CP_KEY, '1'); } catch { /* private mode */ } refreshStartButtons(); }
function refreshStartButtons() {
  const ok = checkpointUnlocked();
  $('go-p66').disabled = !ok;
  $('cp-note').classList.toggle('hidden', ok);
  $('res-p66').classList.toggle('hidden', !ok);
}

// ---------- start / restart ----------
function start(kind) {
  initAudio();
  if (kind === 'p66' && !checkpoint) checkpoint = computeCheckpoint();
  s = S.newRun(kind, kind === 'p66' ? checkpoint : null);
  clearBlast();
  clearRadio();
  view.yaw = 0; view.smoothHeading = undefined;
  for (const id of ['start', 'result', 'paused']) $(id).classList.add('hidden');
  for (const id of ['status', 'panel', 'topright']) $(id).classList.remove('hidden');
  running = true; paused = false;
  if (kind === 'p64') {
    setTimeout(() => say('CAPCOM', 'Eagle, Houston. You\'re Go for landing. Over.', 4, 'goLanding'), 600);
    setTimeout(() => say('LMP', 'Roger. Understand. Go for landing.', 3.5, 'goAck'), 4300);
  } else {
    unlockCheckpoint();
    toast('460 ft: the moment Armstrong took over. The computer is heading for West Crater. You are flying (P66).');
  }
  updatePhase();
}

function updatePhase() {
  const ph = $('phase'), hint = $('hint');
  if (s.program === 64) {
    ph.textContent = 'P64 · THE COMPUTER IS FLYING';
    ph.classList.remove('you');
    hint.innerHTML = `It's taking you into West Crater. The DSKY's second number is the LPD angle: look that many degrees down the window scale (press <kbd>C</kbd>) to see where it's landing.<br><kbd>P</kbd> take over.`;
  } else {
    ph.textContent = 'P66 · YOU ARE FLYING';
    ph.classList.add('you');
    hint.innerHTML = `<kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd> tilt to move, then level to stop · <kbd>↑</kbd><kbd>↓</kbd> descent rate ${(s.rodCmd / S.FT).toFixed(0)} ft/s · <kbd>H</kbd> controls`;
  }
}

// ---------- events from the flight model ----------
function handleEvents() {
  while (s.events.length) {
    const ev = s.events.shift();
    const now = s.t;
    switch (ev.type) {
      case 'alarm':
        masterAlarm();
        showAlarm(ev.code, now);
        if (ev.code === '1201') {
          say('CDR', '1201.', 2.5, 'alarm1201');
          setTimeout(() => say('CAPCOM', 'Roger. 1201 alarm. We\'re Go. Same type. We\'re Go.', 6, 'go1201'), 2600);
        } else {
          say('LMP', 'Program alarm. 1202.', 2.5);
          setTimeout(() => say('CAPCOM', 'Roger. 1202. We copy it.', 3.5, 'go1202'), 2600);
        }
        break;
      case 'p66':
        updatePhase();
        toast('P66: you have it. The computer now holds the descent rate you set with ↑ ↓.');
        break;
      case 'lowLevel':
        say('LMP', 'Five percent. Quantity light.', 3.5, 'quantity');
        masterAlarm();
        break;
      case 'call60': say('CAPCOM', '60 seconds.', 3, 'sixty'); break;
      case 'call30': say('CAPCOM', '30 seconds.', 3, 'thirty'); break;
      case 'bingo': say('CAPCOM', 'Bingo. Land in 20 seconds or abort.', 4); break;
      case 'fuelOut': toast('The descent engine has run dry.'); break;
      case 'contact': contactSound(); say('LMP', 'Contact light.', 3, 'contact'); break;
      case 'touchdown':
        say('CDR', 'Shutdown.', 2, 'shutdown');
        setTimeout(() => say('CDR', 'Houston, Tranquility Base here. The Eagle has landed.', 5, 'landed'), 2000);
        setTimeout(() => say('CAPCOM', 'Roger, Twan... Tranquility, we copy you on the ground. You got a bunch of guys about to turn blue. We\'re breathing again. Thanks a lot.', 7, 'reply'), 6600);
        setTimeout(() => showResult(), 4200);
        break;
      case 'crash':
        crashSound();
        explode(s);
        setTimeout(() => showResult(), 2600);
        break;
      case 'abort':
        say('CDR', 'Abort stage.', 3);
        setTimeout(() => showResult(), 1500);
        break;
    }
  }
}

// ---------- result card ----------
const ft = (m) => (m / S.FT).toFixed(1);
function showResult() {
  running = false;
  const d = s.done;
  const rows = [];
  let title, lead;
  const bingoText = d.beforeBingo === undefined || d.beforeBingo === null ? 'Light never came on' : d.beforeBingo >= 0 ? `${Math.round(d.beforeBingo)} s before Bingo` : `${Math.round(-d.beforeBingo)} s after Bingo`;
  if (d.outcome === 'abort') {
    title = 'Abort';
    lead = 'You hit ABORT STAGE. In 1969 the ascent stage would have fired, left the descent stage behind and flown back up to Mike Collins in Columbia. No landing today.';
  } else {
    const r = d.reasons;
    if (d.outcome === 'landed') {
      title = d.distEagle < 60 ? 'The Eagle has landed, right on the spot' : 'The Eagle has landed';
      lead = d.vDown > 6 * S.FT ? 'Down safely, though that was a firm one.' : 'A soft, level touchdown.';
    } else {
      title = 'Eagle was lost';
      const why = [];
      if (r.includes('fuel')) why.push('The engine ran out of fuel above the surface, and Eagle fell.');
      if (r.includes('down') && !r.includes('fuel')) why.push(`You hit at ${ft(d.vDown)} ft/s. The legs were built for 10.`);
      if (r.includes('side')) why.push(`You were sliding sideways at ${ft(d.vSide)} ft/s. Over 4 ft/s, a footpad digs in and the LM tips over.`);
      if (r.includes('slope')) why.push(d.crater ? `You came down on West Crater's wall, ${d.slope.toFixed(0)}° steep. This is where the computer was taking Armstrong.` : `The ground under the legs sloped ${d.slope.toFixed(0)}°. Past 12° the LM tips over.`);
      if (r.includes('tilt')) why.push(`Eagle was tilted ${d.tilt.toFixed(0)}° when it touched. Level it before you land.`);
      if (r.includes('padRock')) why.push('A footpad came down on a boulder.');
      if (r.includes('bellRock')) why.push('A boulder under the descent stage hit the engine bell.');
      lead = why.join(' ');
    }
    const mark = (ok) => (ok ? 'ok' : 'bad');
    rows.push(['Coming down at', `${ft(d.vDown)} ft/s`, 'limit 10', mark(d.vDown <= S.LIMIT_DOWN)]);
    rows.push(['Sliding sideways at', `${ft(d.vSide)} ft/s`, 'limit 4', mark(d.vSide <= S.LIMIT_SIDE)]);
    rows.push(['Ground slope', `${d.slope.toFixed(1)}°`, 'limit 12°', mark(d.slope <= S.LIMIT_TILT_DEG)]);
    rows.push(['Fuel', bingoText, 'Eagle: ~20 s before', d.beforeBingo === null || d.beforeBingo >= 0 ? 'ok' : 'bad']);
    rows.push(['From Eagle\'s real spot', `${Math.round(d.distEagle)} m (${Math.round(d.distEagle / S.FT)} ft)`, '', '']);
    const get = S.GET_START + d.t;
    const dt = Math.round(get - S.EAGLE_LANDED_GET);
    rows.push(['Touchdown time', fmtGET(get), dt === 0 ? 'same as Eagle' : `${Math.abs(dt)} s ${dt < 0 ? 'before' : 'after'} Eagle`, '']);
    if (d.outcome === 'landed') saveBest(d);
  }
  $('res-title').textContent = title;
  $('res-lead').textContent = lead;
  $('res-table').innerHTML = rows.map((r) => `<tr><td>${r[0]}</td><td class="${r[3]}">${r[1]}</td><td>${r[2]}</td></tr>`).join('');
  $('res-history').textContent = 'In 1969: Armstrong took over at about 460 ft, flew over West Crater\'s boulders and set Eagle down about 400 m beyond it, at 102:45:40. Houston\'s "30 seconds" call had come nine seconds earlier. Later analysis found about 45 seconds of fuel left in the tanks, because sloshing fuel had set off the low-level light early.';
  $('result').classList.remove('hidden');
  refreshStartButtons();
}

function saveBest(d) {
  try {
    const prev = JSON.parse(localStorage.getItem(BEST_KEY) || 'null');
    const cur = { dist: Math.round(d.distEagle), vDown: +ft(d.vDown), beforeBingo: d.beforeBingo === null ? null : Math.round(d.beforeBingo), when: Date.now() };
    if (!prev || cur.dist < prev.dist) localStorage.setItem(BEST_KEY, JSON.stringify(cur));
  } catch { /* ignore */ }
}

function fmtGET(sec) {
  const x = Math.floor(sec);
  return `${Math.floor(x / 3600)}:${String(Math.floor((x % 3600) / 60)).padStart(2, '0')}:${String(x % 60).padStart(2, '0')}`;
}

let toastTimer = 0;
function toast(msg) {
  const t = $('toast');
  t.textContent = msg;
  t.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove('show'), 3800);
}

// ---------- input ----------
function setKeys() {
  if (!s) return;
  const k = s.keys;
  k.pitch = (held.has('KeyW') ? 1 : 0) - (held.has('KeyS') ? 1 : 0);
  k.roll = (held.has('KeyD') ? 1 : 0) - (held.has('KeyA') ? 1 : 0);
  k.yaw = (held.has('KeyE') ? 1 : 0) - (held.has('KeyQ') ? 1 : 0);
}
window.addEventListener('keydown', (e) => {
  if (e.code === 'Escape') { if (running) togglePause(); return; }
  if (e.code === 'KeyH') { $('keys-card').classList.toggle('hidden'); return; }
  if (!running || paused || !s) return;
  if (['Space', 'ArrowUp', 'ArrowDown'].includes(e.code)) e.preventDefault();
  held.add(e.code);
  setKeys();
  if ((e.code === 'KeyP' || e.code === 'Space') && s.program === 64) S.takeOver(s);
  if (e.code === 'ArrowUp' || e.code === 'ArrowDown') {
    if (s.program === 64) toast('The computer has the descent rate. Press P to take over first.');
    else { S.nudgeROD(s, e.code === 'ArrowUp' ? 1 : -1); updatePhase(); }
  }
  if (e.code === 'KeyC') toggleView();
  if (e.code === 'KeyX') {
    if (performance.now() - abortArmed < 2000) S.abort(s);
    else { abortArmed = performance.now(); toast('Press X again to abort the landing'); }
  }
  if (s.program === 64 && /^Key[WASDQE]$/.test(e.code)) toast('The computer is flying. Press P to take over.');
});
window.addEventListener('keyup', (e) => { held.delete(e.code); setKeys(); });
window.addEventListener('blur', () => { held.clear(); setKeys(); });

function toggleView() {
  view.mode = view.mode === 'chase' ? 'window' : 'chase';
  $('view-btn').textContent = view.mode === 'chase' ? 'View: Chase' : 'View: Window';
  $('lpd').classList.toggle('hidden', view.mode !== 'window');
}
function togglePause() {
  paused = !paused;
  $('paused').classList.toggle('hidden', !paused);
}

let drag = null;
window.addEventListener('pointerdown', (e) => { if (e.target.tagName === 'CANVAS' && e.target.id !== 'fdai') drag = { x: e.clientX, y: e.clientY }; });
window.addEventListener('pointermove', (e) => {
  if (!drag) return;
  view.yaw -= (e.clientX - drag.x) * 0.006;
  view.pitch = Math.max(-0.05, Math.min(1.45, view.pitch + (e.clientY - drag.y) * 0.004));
  drag = { x: e.clientX, y: e.clientY };
});
window.addEventListener('pointerup', () => { drag = null; });
window.addEventListener('wheel', (e) => { view.dist = Math.max(14, Math.min(400, view.dist * Math.exp(e.deltaY * 0.001))); }, { passive: true });

// ---------- LPD scale on Armstrong's window ----------
function drawLPD() {
  const c = $('lpd');
  const v = $('view');
  if (c.width !== v.clientWidth || c.height !== v.clientHeight) { c.width = v.clientWidth; c.height = v.clientHeight; }
  const g = c.getContext('2d');
  g.clearRect(0, 0, c.width, c.height);
  if (view.mode !== 'window' || !s) return;
  // Window camera looks 25° below the LM's forward axis with a 62° vertical field of view
  const H = c.height, W = c.width;
  // Window frame: the LM's left window is a slanted, roughly triangular pane
  const pane = [[0.1, 0.03], [0.92, 0.03], [0.985, 0.5], [0.6, 0.985], [0.05, 0.9]];
  g.fillStyle = 'rgba(28, 30, 33, 0.94)';
  g.beginPath();
  g.rect(0, 0, W, H);
  pane.forEach(([px, py], i) => (i ? g.lineTo(px * W, py * H) : g.moveTo(px * W, py * H)));
  g.closePath();
  g.fill('evenodd');
  g.strokeStyle = '#5b6066'; g.lineWidth = 6;
  g.beginPath();
  pane.forEach(([px, py], i) => (i ? g.lineTo(px * W, py * H) : g.moveTo(px * W, py * H)));
  g.closePath();
  g.stroke();
  const yFor = (deg) => H / 2 + (Math.tan((deg - 25) * Math.PI / 180) / Math.tan(31 * Math.PI / 180)) * (H / 2);
  const x = W * 0.5;
  g.strokeStyle = 'rgba(255,255,255,0.55)'; g.fillStyle = 'rgba(255,255,255,0.75)'; g.lineWidth = 1.2;
  g.font = '12px JetBrains Mono, monospace';
  g.beginPath(); g.moveTo(x, yFor(0)); g.lineTo(x, yFor(55)); g.stroke();
  for (let d = 0; d <= 55; d += 5) {
    const y = yFor(d);
    const w = d % 10 === 0 ? 26 : 12;
    g.beginPath(); g.moveTo(x - w, y); g.lineTo(x + w, y); g.stroke();
    if (d % 10 === 0) g.fillText(String(d), x + 30, y + 4);
  }
  if (s.program === 64) {
    const lpd = S.lpdAngle(s);
    const y = yFor(lpd);
    g.strokeStyle = '#ffb000'; g.lineWidth = 2;
    g.beginPath(); g.moveTo(x - 40, y); g.lineTo(x + 40, y); g.stroke();
    g.fillStyle = '#ffb000';
    g.fillText(`LPD ${Math.round(lpd)}°`, x - 100, y + 4);
    const p = project([S.AUTO_TARGET.e, S.AUTO_TARGET.n, surfaceHeight(S.AUTO_TARGET.e, S.AUTO_TARGET.n)]);
    if (p) {
      g.beginPath(); g.arc(p.x * W, p.y * H, 9, 0, Math.PI * 2); g.stroke();
    }
  }
}

// ---------- main loop ----------
let last = performance.now();
const STEP = 1 / 120;
let acc = 0;
let wasAbove460 = true;
function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.1, (now - last) / 1000);
  last = now;
  if (!s) return;
  if (running && !paused) {
    acc += dt;
    while (acc >= STEP) { S.step(s, STEP); acc -= STEP; }
    handleEvents();
    callouts(s, s.t);
    const alt = S.altitude(s);
    if (wasAbove460 && alt < 460 * S.FT && s.kind === 'p64') { wasAbove460 = false; if (!checkpointUnlocked()) { unlockCheckpoint(); toast('Checkpoint unlocked: you can now restart from 460 ft.'); } }
  } else if (s.done && !paused) {
    handleEvents();
  }
  const alt = S.altitude(s);
  setEngineSound(s.engineOn && running ? s.throttle : 0);
  placeLM(s);
  updateDust(s, paused ? 0 : dt, alt);
  const cg = cameraGround();
  updateGround(cg.e, cg.n, Math.max(1, cg.alt));
  updateBoulders(s.pos[0], s.pos[1], alt);
  render(s, paused ? 0 : dt, alt);
  updatePanel(s, s.t);
  drawLPD();
}

// ---------- boot ----------
function boot() {
  initWorld($('view'));
  initPanel();
  // Show Eagle at the start point behind the card
  s = S.newRun('p64');
  checkpoint = computeCheckpoint();
  refreshStartButtons();
  if (matchMedia('(hover: none) and (pointer: coarse)').matches) {
    $('touch-note').classList.remove('hidden');
    $('go-p64').disabled = true; $('go-p66').disabled = true;
  }
  $('go-p64').onclick = () => { wasAbove460 = true; start('p64'); };
  $('go-p66').onclick = () => start('p66');
  $('res-p64').onclick = () => { wasAbove460 = true; start('p64'); };
  $('res-p66').onclick = () => start('p66');
  $('view-btn').onclick = toggleView;
  $('keys-btn').onclick = () => $('keys-card').classList.toggle('hidden');
  $('pause-btn').onclick = togglePause;
  $('resume-btn').onclick = togglePause;
  $('restart-btn').onclick = () => { paused = false; $('paused').classList.add('hidden'); start(s.kind); };
  requestAnimationFrame(frame);
}
boot();

// Test hook (headless playtests)
window.__eagle = { S, get s() { return s; }, start, view, toggleView };
