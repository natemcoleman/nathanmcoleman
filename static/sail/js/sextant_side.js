// A side view of the sextant, drawn live beside the lens, so a first-time player can see what
// the instrument is doing: moving the arm turns the mirror on it, which swings the Sun's reflected
// image down until it sits on the horizon seen through the clear half of the horizon mirror.
// Optics are real: the arm turns the index mirror by half the angle the scale reads.

const NS = 'http://www.w3.org/2000/svg';
const D2R = Math.PI / 180;

const I = { x: 206, y: 112 };     // pivot and index mirror (top of the arm)
const H = { x: 146, y: 214 };    // horizon mirror, on the line of sight
const EYE = { x: 352, y: 214 };
const ARC_R = 140;               // arc of the frame, centred on the pivot

const unit = (v) => { const l = Math.hypot(v.x, v.y) || 1; return { x: v.x / l, y: v.y / l }; };
const rot = (v, a) => ({ x: v.x * Math.cos(a) - v.y * Math.sin(a), y: v.x * Math.sin(a) + v.y * Math.cos(a) });
const reflect = (d, n) => { const k = 2 * (d.x * n.x + d.y * n.y); return { x: d.x - k * n.x, y: d.y - k * n.y }; };
const add = (p, v, s = 1) => ({ x: p.x + v.x * s, y: p.y + v.y * s });

// Horizon mirror: turns the ray coming down from the index mirror into the eyepiece
const dIH = unit({ x: H.x - I.x, y: H.y - I.y });
const nH = unit({ x: 1 - dIH.x, y: 0 - dIH.y });
// Which way the index mirror turns as the reading rises: pick the sign that sends a Sun at
// the reading's altitude exactly down to the horizon mirror
function sunDir(altDeg) { return { x: Math.cos(altDeg * D2R), y: Math.sin(altDeg * D2R) }; } // travelling down-right
const TURN = (() => {
  const test = 40;
  const err = (k) => {
    const r = unit(reflect(sunDir(test), rot(nH, (k * test * D2R) / 2)));
    return Math.hypot(r.x - dIH.x, r.y - dIH.y);
  };
  return err(1) < err(-1) ? 1 : -1;
})();
// The arm hangs from the pivot; at a reading of 60° it points straight down
const armDirAt = (reading) => rot({ x: 0, y: 1 }, (TURN * (reading - 60) * D2R) / 2);

function el(tag, attrs = {}, parent) {
  const e = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
  if (parent) parent.appendChild(e);
  return e;
}

export function createSextantSideView(container) {
  container.innerHTML = '';
  const svg = el('svg', { viewBox: '0 0 380 318', width: '100%', role: 'img', 'aria-label': 'Side view of the sextant' }, container);
  const note = document.createElement('div');
  note.className = 'side-note small';
  container.appendChild(note);

  // Sea and horizon to the left
  el('rect', { x: 0, y: H.y, width: 70, height: 318 - H.y, fill: 'rgba(14,60,100,0.55)' }, svg);
  el('line', { x1: 0, y1: H.y, x2: 70, y2: H.y, stroke: '#7dd3fc', 'stroke-width': 1.5 }, svg);
  el('text', { x: 4, y: H.y + 14, fill: '#7dd3fc', 'font-size': 10, 'font-family': 'JetBrains Mono, monospace' }, svg).textContent = 'HORIZON';

  // Frame: the arc and the struts from pivot to its ends
  const arcFrom = 0, arcTo = 125; // readings covered by the arc
  const arcPt = (r) => add(I, armDirAt(r), ARC_R);
  const a0 = arcPt(arcFrom), a1 = arcPt(arcTo);
  el('path', { d: `M${I.x},${I.y} L${a0.x},${a0.y} A${ARC_R},${ARC_R} 0 0 ${TURN > 0 ? 1 : 0} ${a1.x},${a1.y} Z`, fill: 'rgba(180,140,60,0.10)', stroke: '#b08d4a', 'stroke-width': 3, 'stroke-linejoin': 'round' }, svg);
  // Scale ticks every 10°, labelled every 30°
  for (let r = 0; r <= 120; r += 10) {
    const d = armDirAt(r);
    const p1 = add(I, d, ARC_R - (r % 30 === 0 ? 11 : 7)), p2 = add(I, d, ARC_R);
    el('line', { x1: p1.x, y1: p1.y, x2: p2.x, y2: p2.y, stroke: '#f4d58d', 'stroke-width': 1.2 }, svg);
    if (r % 30 === 0) {
      const t = add(I, d, ARC_R + 12);
      el('text', { x: t.x, y: t.y + 3, fill: '#f4d58d', 'font-size': 9, 'text-anchor': 'middle', 'font-family': 'JetBrains Mono, monospace' }, svg).textContent = `${r}°`;
    }
  }

  // Telescope and eye
  el('rect', { x: H.x + 70, y: H.y - 6, width: 90, height: 12, rx: 3, fill: '#3b3324', stroke: '#b08d4a', 'stroke-width': 1.5 }, svg);
  el('circle', { cx: EYE.x + 6, cy: EYE.y, r: 7, fill: 'none', stroke: '#e2e8f0', 'stroke-width': 1.5 }, svg);
  el('circle', { cx: EYE.x + 6, cy: EYE.y, r: 2.5, fill: '#e2e8f0' }, svg);

  // Light: horizon straight through the clear half (blue), Sun via the two mirrors (gold)
  el('line', { x1: 0, y1: H.y, x2: EYE.x, y2: EYE.y, stroke: '#7dd3fc', 'stroke-width': 1.6, 'stroke-dasharray': '5 3', opacity: 0.9 }, svg);
  const sunRay = el('polyline', { fill: 'none', stroke: '#fbbf24', 'stroke-width': 2, 'stroke-linejoin': 'round' }, svg);
  const sunGlow = el('circle', { r: 14, fill: 'rgba(255,240,180,0.35)' }, svg);
  const sunDisk = el('circle', { r: 8, fill: '#fff7d6', stroke: '#fbbf24', 'stroke-width': 1.5 }, svg);

  // Horizon mirror (fixed): left half clear glass, right half silvered
  const hm = rot(nH, Math.PI / 2);
  const hA = add(H, hm, -14), hB = add(H, hm, 14);
  el('line', { x1: hA.x, y1: hA.y, x2: hB.x, y2: hB.y, stroke: '#cbd5e1', 'stroke-width': 4, 'stroke-linecap': 'round' }, svg);

  // The index arm and its mirror (these move)
  const armG = el('g', {}, svg);
  const arm = el('line', { stroke: '#d4a84b', 'stroke-width': 6, 'stroke-linecap': 'round' }, armG);
  const handle = el('circle', { r: 7, fill: '#d4a84b', stroke: '#fff3c4', 'stroke-width': 1.5 }, armG);
  const pointer = el('path', { fill: '#ffffff' }, armG);
  const mirror = el('line', { stroke: '#e2e8f0', 'stroke-width': 5, 'stroke-linecap': 'round' }, armG);
  el('circle', { cx: I.x, cy: I.y, r: 4, fill: '#1e293b', stroke: '#f4d58d', 'stroke-width': 1.5 }, svg);
  const reading = el('text', { fill: '#ffffff', 'font-size': 13, 'font-weight': 700, 'font-family': 'JetBrains Mono, monospace', 'text-anchor': 'middle' }, svg);

  // Labels with leader lines
  const label = (text, x, y, tx, ty, color = '#cbd5e1') => {
    const g = el('g', {}, svg);
    el('line', { x1: x, y1: y, x2: tx, y2: ty, stroke: color, 'stroke-width': 0.8, opacity: 0.7 }, g);
    el('text', { x, y: y - 3, fill: color, 'font-size': 9.5, 'font-family': 'Inter, sans-serif' }, g).textContent = text;
    return g;
  };
  label('Mirror on the arm', I.x + 34, I.y - 34, I.x + 6, I.y - 6);
  label('Horizon glass (half clear)', 6, H.y - 56, H.x - 4, H.y - 8);
  label('Eyepiece', EYE.x - 40, EYE.y - 28, EYE.x - 20, EYE.y - 7);
  const armLabel = label('The arm: you move this', 0, 0, 0, 0, '#f4d58d');

  return {
    // reading: what the arm is set to; sunAlt: where the Sun really is (degrees)
    update(readingDeg, sunAltDeg, { isStar = false } = {}) {
      const r = Math.max(0, Math.min(120, readingDeg));
      const d = armDirAt(r);
      const tip = add(I, d, ARC_R - 2);
      arm.setAttribute('x1', I.x); arm.setAttribute('y1', I.y);
      arm.setAttribute('x2', tip.x); arm.setAttribute('y2', tip.y);
      const hpos = add(I, d, ARC_R - 26);
      handle.setAttribute('cx', hpos.x); handle.setAttribute('cy', hpos.y);
      const pt = add(I, d, ARC_R + 1), side = rot(d, Math.PI / 2);
      const pa = add(add(I, d, ARC_R - 9), side, 4), pb = add(add(I, d, ARC_R - 9), side, -4);
      pointer.setAttribute('d', `M${pt.x},${pt.y} L${pa.x},${pa.y} L${pb.x},${pb.y} Z`);
      const rp = add(I, d, ARC_R * 0.55);
      reading.setAttribute('x', rp.x + (TURN > 0 ? -26 : 26)); reading.setAttribute('y', rp.y);
      reading.textContent = `${r.toFixed(1)}°`;
      const al = armLabel.children;
      al[0].setAttribute('x1', 300); al[0].setAttribute('y1', 300);
      al[0].setAttribute('x2', hpos.x + 5); al[0].setAttribute('y2', hpos.y + 4);
      al[1].setAttribute('x', 376); al[1].setAttribute('y', 312); al[1].setAttribute('text-anchor', 'end');

      // The index mirror turns with the arm, by half the reading
      const nI = rot(nH, (TURN * r * D2R) / 2);
      const mv = rot(nI, Math.PI / 2);
      const m1 = add(I, mv, -15), m2 = add(I, mv, 15);
      mirror.setAttribute('x1', m1.x); mirror.setAttribute('y1', m1.y);
      mirror.setAttribute('x2', m2.x); mirror.setAttribute('y2', m2.y);

      // Sun's light: in from the Sun, off the arm's mirror, down past the horizon mirror
      const s = sunDir(Math.max(-5, Math.min(95, sunAltDeg)));
      const L = Math.min(118, (I.y - 12) / Math.max(0.05, s.y), (I.x - 20) / Math.max(0.05, s.x));
      const sunPos = add(I, s, -L);
      sunDisk.setAttribute('cx', sunPos.x); sunDisk.setAttribute('cy', sunPos.y);
      sunGlow.setAttribute('cx', sunPos.x); sunGlow.setAttribute('cy', sunPos.y);
      sunDisk.setAttribute('fill', isStar ? '#e0f2fe' : '#fff7d6');
      const out = unit(reflect(s, nI));
      const lenIH = Math.hypot(H.x - I.x, H.y - I.y);
      const hit = add(I, out, lenIH);
      const out2 = unit(reflect(out, nH));
      const end = add(hit, out2, EYE.x - H.x);
      sunRay.setAttribute('points', `${sunPos.x},${sunPos.y} ${I.x},${I.y} ${hit.x},${hit.y} ${end.x},${end.y}`);

      const off = sunAltDeg - r;
      const body = isStar ? 'star' : 'Sun';
      note.innerHTML = Math.abs(off) <= 0.6
        ? `<b class="text-sage">Lined up.</b> The ${body}'s reflection and the horizon reach your eye together, so the scale reads the ${body}'s height: <b>${r.toFixed(1)}°</b>.`
        : off > 0
          ? `The ${body}'s reflection is <b>above</b> the horizon: swing the arm to a higher reading. The mirror tips with it and lowers the reflection.`
          : `The ${body}'s reflection is <b>below</b> the horizon: swing the arm back to a lower reading. The mirror tips the other way and lifts it.`;
    },
  };
}
