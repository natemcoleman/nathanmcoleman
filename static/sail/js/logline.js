// The chip log: a wooden board on a line knotted every 47 ft 3 in (14.4 m), streamed astern while a
// 28-second sandglass runs. The number of knots that run out is the ship's speed in knots, because
// 14.4 m in 28 s is the same speed as one nautical mile (1852 m) per hour.
import * as THREE from 'three';

const GLASS_SECONDS = 28;      // historical glass
const GLASS_REAL_SECONDS = 7;  // how long the glass takes on screen (4× faster, to keep it brisk)

export function createLogLine({ sfx, onMeasured, onOpen, onClose }) {
  const root = document.createElement('div');
  root.id = 'logline-overlay';
  root.className = 'hidden';
  root.innerHTML = `
    <div class="hud-panel logline-card">
      <div class="sex-result-head">
        <div>
          <span class="mono tiny text-gold">HEAVING THE LOG · 28-SECOND GLASS</span>
          <h3 id="ll-count" class="sex-result-title">0 knots</h3>
        </div>
        <svg viewBox="0 0 60 90" width="54" height="80" aria-label="Sandglass">
          <path d="M8 4 H52 M8 86 H52 M12 6 Q12 36 30 45 Q12 54 12 84 M48 6 Q48 36 30 45 Q48 54 48 84" stroke="#f4d58d" stroke-width="2" fill="none"/>
          <path id="ll-sand-top" d="" fill="#e9c37a"/>
          <path id="ll-sand-bot" d="" fill="#e9c37a"/>
          <line id="ll-stream" x1="30" y1="45" x2="30" y2="84" stroke="#e9c37a" stroke-width="1.2"/>
        </svg>
      </div>
      <div class="ll-reel"><div id="ll-line" class="ll-line"></div></div>
      <p id="ll-status" class="sex-status">The log-ship is over the stern. Press <kbd>Space</kbd> to turn the glass, then <kbd>Enter</kbd> the moment the last sand runs out ("Nip!").</p>
      <div id="ll-formula" class="sex-formula mono hidden"></div>
      <div class="sex-result-actions">
        <button id="ll-close-btn" class="chip-btn">Close [Esc]</button>
        <button id="ll-go-btn" class="btn-primary small-btn">Turn the Glass [Space]</button>
      </div>
    </div>`;
  document.body.appendChild(root);
  const $ = (id) => root.querySelector(`#${id}`);
  const countEl = $('ll-count'), statusEl = $('ll-status'), formulaEl = $('ll-formula');
  const goBtn = $('ll-go-btn'), lineEl = $('ll-line');
  const sandTop = $('ll-sand-top'), sandBot = $('ll-sand-bot'), stream = $('ll-stream');

  let active = false;
  let phase = 'ready'; // ready → running → done
  let t = 0;           // glass seconds elapsed
  let knotsOut = 0;
  let lastWhole = 0;
  let getSpeed = () => 0;
  let result = null;

  function drawSand(frac) {
    // Top bulb empties from the top down; bottom bulb fills from the bottom up.
    const topH = 36 * (1 - frac), botH = 36 * frac;
    sandTop.setAttribute('d', topH > 0.5 ? `M${30 - topH * 0.45} ${45 - topH} L${30 + topH * 0.45} ${45 - topH} L30 45 Z` : '');
    sandBot.setAttribute('d', botH > 0.5 ? `M14 84 L46 84 L${46 - botH * 0.2} ${84 - botH} L${14 + botH * 0.2} ${84 - botH} Z` : '');
    stream.style.opacity = frac > 0 && frac < 1 ? '1' : '0';
  }

  function reset() {
    phase = 'ready';
    t = 0;
    knotsOut = 0;
    lastWhole = 0;
    result = null;
    drawSand(0);
    countEl.textContent = '0 knots';
    goBtn.textContent = 'Turn the Glass [Space]';
    statusEl.innerHTML = document.body.classList.contains('touch-ui')
      ? 'The log-ship is over the stern. Tap <b>Turn the Glass</b>, then tap <b>Nip!</b> the moment the last sand runs out.'
      : 'The log-ship is over the stern. Press <kbd>Space</kbd> to turn the glass, then <kbd>Enter</kbd> the moment the last sand runs out ("Nip!").';
    formulaEl.classList.add('hidden');
    lineEl.style.backgroundPositionX = '0px';
  }

  function open(speedFn) {
    getSpeed = speedFn;
    active = true;
    reset();
    root.classList.remove('hidden');
    onOpen?.();
  }

  function close() {
    active = false;
    root.classList.add('hidden');
    onClose?.();
  }

  // kind: 'start' (Space) turns the glass, 'mark' (Enter) nips the line; a click does whichever is next.
  function press(kind = null) {
    if (!active) return;
    if (phase === 'ready') {
      if (kind === 'mark') { statusEl.innerHTML = 'First turn the glass with <kbd>Space</kbd>, then press <kbd>Enter</kbd> when the sand runs out.'; return; }
      phase = 'running';
      goBtn.textContent = 'Nip! [Enter]';
      statusEl.textContent = 'Turn! The line is running out. Count the knots, and nip the line when the glass empties.';
      sfx.playSextantTick();
      return;
    }
    if (phase === 'running') {
      if (kind === 'start') return;
      phase = 'done';
      const trueKnots = getSpeed();
      // Half-knot marks were the finest division on the line
      const measured = Math.round(knotsOut * 2) / 2;
      const timingErr = t - GLASS_SECONDS;
      result = { measured, trueKnots, timingErr };
      countEl.textContent = `${measured.toFixed(1)} knots`;
      formulaEl.classList.remove('hidden');
      formulaEl.textContent =
        `Knots are 47 ft 3 in (14.4 m) apart; the glass runs 28 s.\n` +
        `14.4 m ÷ 28 s = 0.514 m/s = 1 nautical mile per hour = 1 knot.\n` +
        `You nipped the line ${Math.abs(timingErr) < 0.6 ? 'right as the glass emptied' : `${Math.abs(timingErr).toFixed(1)} s ${timingErr > 0 ? 'late' : 'early'}`}: ${measured.toFixed(1)} knots logged.`;
      statusEl.textContent = 'Dead reckoning will now use this speed until the wind or your sails change.';
      goBtn.textContent = 'Heave Again [Space]';
      sfx.playShipBell(false);
      onMeasured?.(result);
      return;
    }
    if (kind === 'mark') return;
    reset();
  }

  goBtn.addEventListener('click', () => press());
  $('ll-close-btn').addEventListener('click', close);

  return {
    open,
    close,
    press,
    isActive: () => active,
    update(dtReal) {
      if (!active || phase !== 'running') return;
      const dtGlass = dtReal * (GLASS_SECONDS / GLASS_REAL_SECONDS);
      t += dtGlass;
      // knots run out at the ship's speed: speed (kt) knots per 28 s
      knotsOut += getSpeed() * dtGlass / GLASS_SECONDS;
      const whole = Math.floor(knotsOut);
      if (whole > lastWhole) { lastWhole = whole; sfx.playSextantTick(); }
      countEl.textContent = `${knotsOut.toFixed(1)} knots`;
      lineEl.style.backgroundPositionX = `${(-knotsOut * 60).toFixed(0)}px`;
      drawSand(THREE.MathUtils.clamp(t / GLASS_SECONDS, 0, 1));
      if (t > GLASS_SECONDS + 6) {
        // Missed it: the line ran on. Auto-nip so the player sees why timing matters.
        press('mark');
      }
    },
  };
}
