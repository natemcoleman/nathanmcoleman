// Flight-model checks for Realistic mode (static/rover/realistic). Run: npm run test:rover
import test from 'node:test';
import assert from 'node:assert/strict';
import * as S from '../../static/rover/realistic/js/sim.js';

const DT = 1 / 60;

test('left alone, the computer flies into West Crater and Eagle is lost', () => {
  const s = S.newRun('p64');
  while (!s.done && s.t < 400) S.step(s, DT);
  assert.equal(s.done.outcome, 'crash');
  assert.ok(s.done.crater, 'came down in West Crater');
  assert.ok(s.events.some((e) => e.type === 'alarm' && e.code === '1201'));
  assert.ok(s.events.some((e) => e.type === 'alarm' && e.code === '1202'));
});

test('the 460 ft checkpoint is close to where Armstrong took over', () => {
  const s = S.newRun('p64');
  while (S.altitude(s) > 460 * S.FT) S.step(s, DT);
  assert.ok(s.t > 100 && s.t < 130, `time ${s.t}`);
  assert.ok(s.pos[0] > 650 && s.pos[0] < 1000, `distance east of Eagle's spot ${s.pos[0]}`);
  assert.ok(S.fuelPct(s) > 7 && S.fuelPct(s) < 10, `fuel ${S.fuelPct(s)}%`);
});

test('a careful pilot can take over at 460 ft and land on Eagle\'s spot', () => {
  const s = S.newRun('p64');
  while (!s.done && s.t < 400) {
    if (s.program === 64 && S.altitude(s) < 460 * S.FT) S.takeOver(s);
    if (s.program === 66) {
      const d = Math.hypot(s.pos[0], s.pos[1]);
      const alt = S.altitude(s);
      const sp = Math.min(18, 0.06 * d + 0.2);
      const ah = [0.5 * ((-s.pos[0] / (d || 1)) * sp - s.vel[0]), 0.5 * ((-s.pos[1] / (d || 1)) * sp - s.vel[1])];
      s.botAttitude = S.attitudeFor([ah[0], ah[1], S.G_MOON], [-1, 0, 0]);
      const want = d > 40 ? -Math.max(1, Math.min(6, (alt - 25) * 0.05)) * S.FT : -Math.max(1.5, Math.min(5, alt * 0.1)) * S.FT;
      const tgt = d > 40 && alt < 35 ? 0 : want;
      while (s.rodCmd < tgt - 0.2) S.nudgeROD(s, 1);
      while (s.rodCmd > tgt + 0.2) S.nudgeROD(s, -1);
    }
    S.step(s, DT);
  }
  assert.equal(s.done.outcome, 'landed', JSON.stringify(s.done));
  assert.ok(s.done.distEagle < 20);
});

test('a hard touchdown breaks the legs', () => {
  const s = S.newRun('p64');
  s.program = 66;
  s.pos = [0, 0, 0];
  s.pos[2] = 6 - S.altitude(s);   // footpads 6 m above the ground
  s.vel = [0, 0, -5];
  s.q = S.attitudeFor([0, 0, 1], [-1, 0, 0]);
  s.engineOn = false;
  while (!s.done && s.t < 30) S.step(s, DT);
  assert.equal(s.done.outcome, 'crash');
  assert.ok(s.done.reasons.includes('down'));
});
