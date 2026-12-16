import { THEATER, ISLANDS, getWindAt, getCurrentAt, formatLat, formatLon, fogVersion, wrapLon180 } from './world.js?v=20261216f';

// On the round-the-world map every longitude difference is taken the short way round, so
// anything within 180° of the chart's centre is drawn there, whichever side of the seam it is on.
const wrapD = (d) => (THEATER.wrap ? wrapLon180(d) : d);

// A line through many points. On the wrapping map a step of more than 90° of longitude is the
// line going round the back of the globe: lift the pen there instead of drawing across the chart.
function tracePath(c, pts, P, k, getLL = (pt) => pt) {
  let prevX = null;
  for (const pt of pts) {
    const [lat, lon] = getLL(pt);
    const p = P(lat, lon);
    if (prevX === null || Math.abs(p.x - prevX) > 90 * k) c.moveTo(p.x, p.y); else c.lineTo(p.x, p.y);
    prevX = p.x;
  }
}

// A picture of the whole map (land, fog). P puts its west edge on the nearest copy of the map;
// on the wrapping map the copies either side are drawn too where they show.
function drawMapImage(c, img, P, k, w, top, bottom, west, east) {
  const tl = P(top, west), br = P(bottom, east);
  const width = (east - west) * k, height = br.y - tl.y;
  if (!THEATER.wrap) { c.drawImage(img, tl.x, tl.y, br.x - tl.x, height); return { tl, br }; }
  const step = 360 * k;
  for (let n = -2; n <= 2; n++) {
    const x = tl.x + n * step;
    if (x > w || x + width < 0) continue;
    c.drawImage(img, x, tl.y, width, height);
  }
  return { tl, br: { x: tl.x + width, y: br.y } };
}

function drawArrow(ctx, x, y, dx, dy, color) {
  ctx.strokeStyle = color; ctx.lineWidth = 1.6;
  ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + dx, y + dy); ctx.stroke();
  const a = Math.atan2(dy, dx);
  ctx.beginPath();
  ctx.moveTo(x + dx, y + dy);
  ctx.lineTo(x + dx - Math.cos(a - 0.5) * 6, y + dy - Math.sin(a - 0.5) * 6);
  ctx.moveTo(x + dx, y + dy);
  ctx.lineTo(x + dx - Math.cos(a + 0.5) * 6, y + dy - Math.sin(a + 0.5) * 6);
  ctx.stroke();
}

function drawCompassRose(ctx, cx, cy, r) {
  ctx.save(); ctx.translate(cx, cy);
  ctx.strokeStyle = 'rgba(41, 37, 36, 0.55)'; ctx.lineWidth = 1.2;
  ctx.beginPath(); ctx.arc(0, 0, r, 0, Math.PI * 2); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(0, -r - 6); ctx.lineTo(0, r + 6); ctx.moveTo(-r - 6, 0); ctx.lineTo(r + 6, 0); ctx.stroke();
  ctx.fillStyle = '#292524'; ctx.font = '700 11px "JetBrains Mono", monospace';
  ctx.fillText('N', -4, -r - 9);
  ctx.restore();
}

function drawVerticalDividers(ctx, x, y0, y1, onTarget) {
  const midY = (y0 + y1) * 0.5;
  const spread = Math.abs(y1 - y0);
  const hingeX = x + Math.min(48, Math.max(18, spread * 0.32));

  ctx.save();
  ctx.strokeStyle = onTarget ? '#15803d' : '#b45309';
  ctx.lineWidth = 3.2;
  ctx.beginPath(); ctx.moveTo(x, y0); ctx.lineTo(hingeX, midY); ctx.lineTo(x, y1); ctx.stroke();

  ctx.fillStyle = '#f4d58d'; ctx.strokeStyle = '#78350f'; ctx.lineWidth = 1.5;
  ctx.beginPath(); ctx.arc(hingeX, midY, 5.5, 0, Math.PI * 2); ctx.fill(); ctx.stroke();

  ctx.fillStyle = '#1c1917';
  ctx.beginPath(); ctx.arc(x, y0, 4, 0, Math.PI * 2); ctx.fill();
  ctx.restore();
}

function drawHorizontalDividers(ctx, x0, x1, y, onTarget) {
  const midX = (x0 + x1) * 0.5;
  const spread = Math.abs(x1 - x0);
  const hingeY = y - Math.min(48, Math.max(18, spread * 0.32));

  ctx.save();
  ctx.strokeStyle = onTarget ? '#15803d' : '#b45309';
  ctx.lineWidth = 3.2;
  ctx.beginPath(); ctx.moveTo(x0, y); ctx.lineTo(midX, hingeY); ctx.lineTo(x1, y); ctx.stroke();

  ctx.fillStyle = '#f4d58d'; ctx.strokeStyle = '#78350f'; ctx.lineWidth = 1.5;
  ctx.beginPath(); ctx.arc(midX, hingeY, 5.5, 0, Math.PI * 2); ctx.fill(); ctx.stroke();

  ctx.fillStyle = '#1c1917';
  ctx.beginPath(); ctx.arc(x0, y, 4, 0, Math.PI * 2); ctx.fill();
  ctx.restore();
}

export function createChart({ sfx, earthTheater = null, onManualPlotComplete, getVoyage = null, survey = null, getCompareAllowed = null, onChartEdited = null }) {
  const modal = document.getElementById('chart-modal');
  const canvas = document.getElementById('chart-canvas');
  const wrap = canvas.parentElement;
  const ctx = canvas.getContext('2d');
  const closeBtn = document.getElementById('chart-close-btn');
  const overlayBtn = document.getElementById('chart-overlay-btn');
  const soundingsBtn = document.getElementById('chart-soundings-btn');
  const linesBtn = document.getElementById('chart-lines-btn');
  const saveBtn = document.getElementById('chart-save-btn');
  const centerBtn = document.getElementById('chart-center-btn');
  const plotBanner = document.getElementById('chart-plot-banner');
  const plotTargetEl = document.getElementById('chart-plot-target');
  const plotCancelBtn = document.getElementById('chart-plot-cancel');
  const cursorCoordsEl = document.getElementById('chart-cursor-coords');
  const markBtn = document.getElementById('chart-mark-btn');
  const clearMarksBtn = document.getElementById('chart-clear-marks-btn');
  const compareBtn = document.getElementById('chart-compare-btn');
  const legendEl = document.getElementById('chart-legend');

  // "Compare to Modern Map": the true coastline in red over your own survey. Only offered once a
  // voyage is done, so it can't be used to find where you really are mid-voyage.
  let showCompare = false;
  const compareAllowed = () => !!(survey && survey.isActive() && getCompareAllowed && getCompareAllowed());
  function syncCompareBtn() {
    const ok = compareAllowed();
    if (!ok) showCompare = false;
    compareBtn.classList.toggle('hidden', !ok);
    compareBtn.classList.toggle('on', showCompare);
    const free = !!getVoyage?.()?.free;
    compareBtn.textContent = showCompare ? 'Hide Modern Map' : free ? 'Show Modern Map' : 'Compare to Modern Map';
    syncEraserBtn();
  }
  compareBtn.addEventListener('click', () => { showCompare = !showCompare; syncCompareBtn(); });

  // The Eraser: rub out your own coastline (the green survey ink) by dragging over it. Coast you
  // sail past again afterwards is charted again. Real maps only; works in every voyage.
  const eraserBtn = document.getElementById('chart-eraser-btn');
  const ERASER_PX = 16;      // radius on screen
  let eraserMode = false;
  let erasing = false;
  let lastErase = null;
  function syncEraserBtn() {
    const ok = !!(survey && survey.isActive());
    if (!ok) eraserMode = false;
    eraserBtn.classList.toggle('hidden', !ok);
    eraserBtn.classList.toggle('on', eraserMode);
    eraserBtn.textContent = eraserMode ? 'Eraser: ON (drag over your coast)' : 'Eraser';
    wrap.classList.toggle('erasing', eraserMode);
  }
  function setEraserMode(on) {
    eraserMode = on;
    if (on && markMode) setMarkMode(false);
    syncEraserBtn();
  }
  eraserBtn.addEventListener('click', () => setEraserMode(!eraserMode));
  function eraseAt(x, y) {
    const { lat, lon } = xyToLatLon(x, y);
    const r = ERASER_PX / pxPerDeg;
    // Fill in along the stroke so a quick drag leaves no gaps
    if (lastErase) {
      const n = Math.ceil(Math.hypot(x - lastErase.x, y - lastErase.y) / (ERASER_PX * 0.5));
      for (let i = 1; i < n; i++) {
        const q = xyToLatLon(lastErase.x + (x - lastErase.x) * i / n, lastErase.y + (y - lastErase.y) * i / n);
        survey.erase(q.lat, q.lon, r);
      }
    }
    survey.erase(lat, lon, r);
    lastErase = { x, y };
  }

  // Where your chart puts a landfall or rumoured island: where you THOUGHT you were when you saw
  // it. Old saves (from before Dec 2026) have no such record and fall back to the true spot.
  const chartedAt = (key, lat, lon) => (survey && survey.pointPos(key)) || { lat, lon };

  // The period chart: what the mission's navigators already had on paper when they sailed.
  // Brown coasts from earlier voyages (with their errors) and dotted rumours (js: assets/period_charts).
  let periodChart = [];
  let periodLabels = [];   // label boxes drawn last frame, for the hover notes
  const PERIOD_INK = 'rgba(107, 59, 24, 0.85)';
  function tracePeriodLines(c, P, f, k) {
    for (const ln of f.lines) {
      c.beginPath();
      tracePath(c, ln, P, k);
      c.stroke();
    }
  }
  function drawPeriodChart(c, P, k, w, h, withLabels, labelFits) {
    if (!periodChart.length) return;
    c.save();
    c.lineJoin = 'round'; c.lineCap = 'round';
    for (const f of periodChart) {
      const rumor = f.kind === 'rumored';
      c.strokeStyle = PERIOD_INK;
      c.lineWidth = withLabels ? (rumor ? 1.8 : 1.5) : 1.1;
      c.setLineDash(rumor ? [2, 5] : []);
      tracePeriodLines(c, P, f, k);
    }
    c.setLineDash([]);
    if (withLabels) {
      periodLabels = [];
      c.font = 'italic 600 11px Inter, sans-serif';
      for (const f of periodChart) {
        const p = P(f.at[0], f.at[1]);
        if (p.x < -200 || p.x > w + 20 || p.y < -20 || p.y > h + 20) continue;
        const text = f.kind === 'rumored' ? `? ${f.label}` : f.label;
        // Small islands' labels only when zoomed in a little
        if (k < 6 && f.kind === 'charted' && f.lines.length > 0 && f.lines.every((l) => l.length < 12)) continue;
        if (!labelFits(p.x, p.y, text)) continue;
        c.fillStyle = 'rgba(244, 236, 216, 0.6)';
        const tw = c.measureText(text).width;
        c.fillRect(p.x - 2, p.y - 11, tw + 4, 14);
        c.fillStyle = f.kind === 'rumored' ? '#4c1d95' : '#6b3b18';
        c.fillText(text, p.x, p.y);
        periodLabels.push({ x0: p.x - 2, x1: p.x + tw + 2, y0: p.y - 12, y1: p.y + 4, f });
      }
    }
    c.restore();
  }
  // Hovering a period-chart label shows its note
  function drawPeriodNote(c, w, h) {
    if (hoverLat === null || pendingSight) return;
    const hp = latLonToXY(hoverLat, hoverLon);
    const hit = periodLabels.find((r) => hp.x >= r.x0 && hp.x <= r.x1 && hp.y >= r.y0 && hp.y <= r.y1);
    if (!hit) return;
    const words = hit.f.note.split(' ');
    c.font = '12px Inter, sans-serif';
    const lines = []; let cur = '';
    for (const wd of words) {
      const t = cur ? `${cur} ${wd}` : wd;
      if (c.measureText(t).width > 300 && cur) { lines.push(cur); cur = wd; } else cur = t;
    }
    if (cur) lines.push(cur);
    const bw = 316, bh = 22 + lines.length * 16;
    const x = Math.min(w - bw - 8, hp.x + 12), y = Math.min(h - bh - 8, hp.y + 14);
    c.fillStyle = 'rgba(250, 244, 228, 0.97)'; c.fillRect(x, y, bw, bh);
    c.strokeStyle = '#6b3b18'; c.lineWidth = 1.2; c.strokeRect(x, y, bw, bh);
    c.fillStyle = '#3b2412'; c.font = '700 12px Inter, sans-serif';
    c.fillText(hit.f.kind === 'rumored' ? `Rumour: ${hit.f.label}` : `Old chart: ${hit.f.label}`, x + 8, y + 16);
    c.font = '12px Inter, sans-serif';
    lines.forEach((ln, i) => c.fillText(ln, x + 8, y + 32 + i * 16));
  }

  // Your own marks on the chart. The one you pick (the newest, or click one) gets the blue
  // arrow on the minimap, so you can steer for a rumour or any spot you choose.
  const marks = [];          // { lat, lon, n }
  let targetMark = null;     // the n of the mark the minimap points to
  let markMode = false;
  let downPtr = null;
  function setMarkMode(on) {
    markMode = on;
    if (on && eraserMode) setEraserMode(false);
    markBtn.classList.toggle('on', on);
    markBtn.textContent = on ? 'Click the chart to place it…' : 'Add Mark';
    wrap.classList.toggle('marking', on);
  }
  function updateMarkButtons() { clearMarksBtn.classList.toggle('hidden', marks.length === 0); }
  markBtn.addEventListener('click', () => setMarkMode(!markMode));
  clearMarksBtn.addEventListener('click', () => { marks.length = 0; targetMark = null; updateMarkButtons(); });

  let openState = false;
  let showVectors = false;
  let showSoundings = true;
  let showSightLines = localStorage.getItem('meridian_sight_lines') !== 'off';
  let camLat = -33.5;
  let camLon = 173.0;
  let pxPerDeg = 50;
  let dragging = false;
  let lastPtr = { x: 0, y: 0 };
  let hoverLat = null;
  let hoverLon = null;
  let hoverXY = null;

  let pendingSight = null;
  let plotStage = 'lat';
  let shipStateAtOpen = null;
  let dividerLon = 171.0;

  const plottedFixes = [];
  const bearingRays = [];
  const soundings = [];

  // Fog of war is drawn from a 1-pixel-per-cell offscreen canvas that is rebuilt only when
  // cells change, so the whole-Pacific grid (~350k cells) stays cheap to draw at any zoom.
  const fogCanvas = document.createElement('canvas');
  let fogCanvasKey = '';
  let fogCanvasBuiltAt = 0;

  // (on the round-the-world map, never so far out that one side of the globe meets the other)
  function minZoom() { return earthTheater && earthTheater.isActive() ? Math.max(3.5, (wrap.clientWidth || 0) / 330) : 11; }

  function clampCamera() {
    const w = wrap.clientWidth, h = wrap.clientHeight;
    const halfW = w * 0.5 / pxPerDeg, halfH = h * 0.5 / pxPerDeg;
    const { minLat, maxLat, minLon, maxLon } = THEATER;
    const clampAxis = (v, lo, hi, half) => (hi - lo <= half * 2 ? (lo + hi) * 0.5 : Math.min(hi - half, Math.max(lo + half, v)));
    if (pxPerDeg < minZoom()) pxPerDeg = minZoom();
    // The round-the-world map has no east or west edge: pan on round as far as you like
    if (!THEATER.wrap) camLon = clampAxis(camLon, minLon, maxLon, halfW);
    camLat = clampAxis(camLat, minLat, maxLat, halfH);
  }

  function rebuildFogCanvas(fogGrid, useRealEarth) {
    const { fogCols, fogRows } = THEATER;
    const key = `${fogCols}x${fogRows}:${useRealEarth}`;
    const now = performance.now();
    if (key === fogCanvasKey && fogCanvas._version === fogVersion) return;
    if (key === fogCanvasKey && now - fogCanvasBuiltAt < 400) return;
    fogCanvas.width = fogCols;
    fogCanvas.height = fogRows;
    const fctx = fogCanvas.getContext('2d');
    const img = fctx.createImageData(fogCols, fogRows);
    // Real maps: unexplored water is a darker, opaque parchment so nothing leaks through and
    // the explored sea around your track reads clearly.
    const [r, g, b, a] = useRealEarth ? [196, 182, 150, 252] : [72, 61, 45, 56];
    for (let i = 0; i < fogGrid.length; i++) {
      if (fogGrid[i]) continue;
      const o = i * 4;
      img.data[o] = r; img.data[o + 1] = g; img.data[o + 2] = b; img.data[o + 3] = a;
    }
    fctx.putImageData(img, 0, 0);
    fogCanvas._version = fogVersion;
    fogCanvasKey = key;
    fogCanvasBuiltAt = now;
  }

  function resize() {
    const rect = wrap.getBoundingClientRect();
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.max(1, Math.floor(rect.width * dpr));
    canvas.height = Math.max(1, Math.floor(rect.height * dpr));
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  function latLonToXY(lat, lon) {
    const w = wrap.clientWidth, h = wrap.clientHeight;
    return { x: w * 0.5 + wrapD(lon - camLon) * pxPerDeg, y: h * 0.5 - (lat - camLat) * pxPerDeg };
  }

  function xyToLatLon(x, y) {
    const w = wrap.clientWidth, h = wrap.clientHeight;
    return { lon: camLon + (x - w * 0.5) / pxPerDeg, lat: camLat - (y - h * 0.5) / pxPerDeg };
  }

  function open(shipState, sightForManualPlot = null) {
    openState = true;
    modal.classList.remove('hidden');
    syncCompareBtn();
    legendEl.textContent = survey && survey.isActive() && getVoyage?.()?.free
      ? 'Dotted = rumours (point at a label to read it) · Green = your own survey, drawn where you thought you were: dark after a fix, faint by guesswork · Eraser rubs it out'
      : survey && survey.isActive()
      ? 'Brown lines = charts from earlier voyages (may be wrong) · Dotted = rumours (point at a label to read it) · Green = your own survey, drawn where you thought you were: dark after a fix, faint by guesswork'
      : 'Gold lines = positions from the Sun and stars · Blue lines = spyglass bearings · Numbers = depth in fathoms';
    resize();
    pendingSight = sightForManualPlot;
    shipStateAtOpen = shipState;
    plotStage = 'lat';
    wrap.classList.toggle('plotting', !!pendingSight);
    plotBanner.classList.toggle('hidden', !pendingSight);

    if (pendingSight) {
      const anchorLat = pendingSight.isStarSight ? 0 : (pendingSight.decDeg || 0);
      const targetLat = pendingSight.measuredLat;
      camLat = (anchorLat + targetLat) * 0.5;
      camLon = shipState.drLon;
      dividerLon = shipState.drLon;
      const spanDeg = Math.max(34, Math.abs(targetLat - anchorLat) + 10);
      pxPerDeg = Math.max(12, Math.min(34, (wrap.clientHeight * 0.78) / spanDeg));
      plotTargetEl.textContent = latPlotHint(null);
    } else {
      camLat = shipState.drLat;
      camLon = shipState.drLon;
      pxPerDeg = earthTheater && earthTheater.isActive() ? 18 : 52;
    }
    clampCamera();
  }

  // Download the chart as it is drawn now, with a small caption strip.
  function saveChartImage() {
    const W = canvas.width, H = canvas.height;
    const scale = W / Math.max(1, wrap.clientWidth);
    const band = Math.round(40 * scale);
    const out = document.createElement('canvas');
    out.width = W; out.height = H + band;
    const o = out.getContext('2d');
    o.drawImage(canvas, 0, 0);
    o.fillStyle = '#2c2419'; o.fillRect(0, H, W, band);
    o.fillStyle = '#f4d58d';
    o.font = `700 ${Math.round(15 * scale)}px Inter, sans-serif`;
    o.textBaseline = 'middle';
    const tag = (document.getElementById('chart-theater-tag')?.textContent || 'Nautical chart').replace(/^NAUTICAL CHART · /, '');
    o.fillText(`Charted in Meridian · ${tag}`, Math.round(14 * scale), H + band / 2);
    o.textAlign = 'right';
    o.font = `${Math.round(13 * scale)}px Inter, sans-serif`;
    o.fillText('nathanmcoleman.com/sail', W - Math.round(14 * scale), H + band / 2);
    const d = new Date();
    const name = `meridian-chart-${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}.png`;
    out.toBlob((blob) => {
      if (!blob) return;
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url; a.download = name;
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 4000);
      saveBtn.textContent = 'Saved ✓';
      setTimeout(() => { saveBtn.textContent = 'Save Image'; }, 1800);
    }, 'image/png');
  }

  function close() {
    if (markMode) setMarkMode(false);
    if (eraserMode) setEraserMode(false);
    openState = false;
    pendingSight = null;
    wrap.classList.remove('plotting');
    plotBanner.classList.add('hidden');
    modal.classList.add('hidden');
  }

  // Plain-language guidance for drawing the latitude line with the dividers
  function latPlotHint(lat) {
    const anchorLat = pendingSight.isStarSight ? 0 : (pendingSight.decDeg || 0);
    const from = pendingSight.isStarSight ? 'the Equator (red line)' : 'the orange "Sun overhead" line';
    const target = `${pendingSight.zenithDist.toFixed(1)}°`;
    const intro = `Your dividers are pinned on ${from}. Open them ${target} toward ${pendingSight.measuredLat < anchorLat ? 'the bottom (south)' : 'the top (north)'} of the chart, then click to draw your latitude line.`;
    if (lat === null || lat === undefined) return intro;
    const span = Math.abs(lat - anchorLat);
    const rightSide = pendingSight.measuredLat <= anchorLat ? lat <= anchorLat : lat >= anchorLat;
    if (!rightSide) return `Wrong side of the line: move ${pendingSight.measuredLat < anchorLat ? 'down (south)' : 'up (north)'}.`;
    const off = span - pendingSight.zenithDist;
    if (Math.abs(off) <= 0.85) return 'That\'s it: click to draw your latitude line.';
    const further = off < 0;
    const towardSouth = pendingSight.measuredLat < anchorLat;
    const dir = further === towardSouth ? 'down' : 'up';
    return `Dividers open ${span.toFixed(1)}° of ${target}: move ${dir} ${Math.abs(off).toFixed(1)}°, then click.`;
  }

  canvas.addEventListener('pointerdown', (e) => {
    const rect = canvas.getBoundingClientRect();
    const x = e.clientX - rect.left, y = e.clientY - rect.top;
    downPtr = { x, y };

    if (eraserMode && !pendingSight) {
      erasing = true;
      lastErase = null;
      downPtr = null;
      eraseAt(x, y);
      canvas.setPointerCapture(e.pointerId);
      return;
    }

    if (markMode && !pendingSight) {
      const { lat, lon } = xyToLatLon(x, y);
      const n = marks.reduce((a, m) => Math.max(a, m.n), 0) + 1;
      marks.push({ lat, lon, n });
      if (marks.length > 12) marks.shift();
      targetMark = n;
      downPtr = null; // so this click's release doesn't toggle the new mark off again
      sfx.playChartInk();
      setMarkMode(false);
      updateMarkButtons();
      return;
    }

    if (pendingSight) {
      const { lat, lon } = xyToLatLon(x, y);
      if (plotStage === 'lat') {
        const anchorLat = pendingSight.isStarSight ? 0 : (pendingSight.decDeg || 0);
        const spanDeg = Math.abs(lat - anchorLat);
        const rightSide = pendingSight.measuredLat <= anchorLat ? lat <= anchorLat : lat >= anchorLat;
        if (rightSide && Math.abs(spanDeg - pendingSight.zenithDist) <= 0.85) {
          sfx.playChartInk();
          if (pendingSight.hasChronometer && typeof pendingSight.measuredLon === 'number') {
            plotStage = 'lon';
            camLat = pendingSight.measuredLat;
            pxPerDeg = 42;
            const off180 = wrapLon180(pendingSight.measuredLon - 180);
            const dirStr = off180 < 0 ? 'west' : 'east';
            const deltaDeg = Math.abs(off180).toFixed(1);
            if (Math.abs(off180) < 30) {
              camLon = pendingSight.measuredLon - off180 * 0.5;
              plotTargetEl.textContent = `Latitude drawn. Now longitude: move the pointer ${deltaDeg}° ${dirStr} of the 180° line, to ${formatLon(pendingSight.measuredLon)}, and click.`;
            } else {
              // Far from the 180° line (the Atlantic): just point at the longitude
              camLon = pendingSight.measuredLon;
              plotTargetEl.textContent = `Latitude drawn. Now longitude: move the pointer along your latitude line to ${formatLon(pendingSight.measuredLon)}, and click.`;
            }
          } else {
            const sight = pendingSight;
            pendingSight = null;
            wrap.classList.remove('plotting');
            plotBanner.classList.add('hidden');
            pxPerDeg = 52;
            camLat = sight.measuredLat;
            // The wide plotting view may have been pushed off the ship by the map edge: come back to it
            camLon = shipStateAtOpen ? shipStateAtOpen.drLon : camLon;
            clampCamera();
            onManualPlotComplete?.(sight);
          }
        } else {
          plotTargetEl.textContent = latPlotHint(lat);
        }
      } else if (plotStage === 'lon') {
        if (Math.abs(wrapD(lon - pendingSight.measuredLon)) <= 0.85) {
          const sight = pendingSight;
          pendingSight = null;
          wrap.classList.remove('plotting');
          plotBanner.classList.add('hidden');
          pxPerDeg = 52;
          camLat = sight.measuredLat;
          camLon = sight.measuredLon;
          clampCamera();
          sfx.playChartInk();
          onManualPlotComplete?.(sight);
        } else {
          plotTargetEl.textContent = `Not quite: the pointer is at ${formatLon(lon)}. Move ${wrapD(lon - pendingSight.measuredLon) < 0 ? 'right' : 'left'} to ${formatLon(pendingSight.measuredLon)} and click.`;
        }
      }
      return;
    }

    dragging = true;
    lastPtr = { x: e.clientX, y: e.clientY };
    canvas.setPointerCapture(e.pointerId);
  });

  canvas.addEventListener('pointermove', (e) => {
    const rect = canvas.getBoundingClientRect();
    const { lat, lon } = xyToLatLon(e.clientX - rect.left, e.clientY - rect.top);
    hoverLat = lat;
    hoverLon = lon;
    if (pendingSight && plotStage === 'lat') plotTargetEl.textContent = latPlotHint(lat);
    cursorCoordsEl.textContent = `${formatLat(lat)} · ${formatLon(lon)}`;
    hoverXY = { x: e.clientX - rect.left, y: e.clientY - rect.top };
    if (erasing) { eraseAt(hoverXY.x, hoverXY.y); return; }
    if (dragging) {
      camLon -= (e.clientX - lastPtr.x) / pxPerDeg;
      camLat += (e.clientY - lastPtr.y) / pxPerDeg;
      lastPtr = { x: e.clientX, y: e.clientY };
      clampCamera();
    }
  });

  canvas.addEventListener('pointerleave', () => { hoverXY = null; });
  canvas.addEventListener('pointerup', (e) => {
    dragging = false;
    if (erasing) { erasing = false; lastErase = null; onChartEdited?.(); return; }
    // A click (not a drag) on one of your marks makes the minimap point to it; click it again to stop
    if (!downPtr || pendingSight) return;
    const rect = canvas.getBoundingClientRect();
    const x = e.clientX - rect.left, y = e.clientY - rect.top;
    if (Math.hypot(x - downPtr.x, y - downPtr.y) > 5) return;
    const hit = marks.find((m) => { const p = latLonToXY(m.lat, m.lon); return Math.hypot(p.x - x, p.y - y) < 14; });
    if (hit) targetMark = targetMark === hit.n ? null : hit.n;
    downPtr = null;
  });
  canvas.addEventListener('pointercancel', () => { dragging = false; erasing = false; lastErase = null; });
  canvas.addEventListener('wheel', (e) => {
    e.preventDefault();
    pxPerDeg = Math.max(minZoom(), Math.min(180, pxPerDeg * (e.deltaY > 0 ? 0.9 : 1.12)));
    clampCamera();
  }, { passive: false });

  overlayBtn.addEventListener('click', () => {
    showVectors = !showVectors;
    overlayBtn.textContent = `${showVectors ? 'Hide' : 'Show'} Winds & Currents`;
    overlayBtn.classList.toggle('on', showVectors);
  });
  soundingsBtn.addEventListener('click', () => {
    showSoundings = !showSoundings;
    soundingsBtn.textContent = `Soundings & Reefs: ${showSoundings ? 'ON' : 'OFF'}`;
    soundingsBtn.classList.toggle('on', showSoundings);
  });
  const syncLinesBtn = () => {
    linesBtn.textContent = `Sight Lines: ${showSightLines ? 'ON' : 'OFF'}`;
    linesBtn.classList.toggle('on', showSightLines);
  };
  syncLinesBtn();
  linesBtn.addEventListener('click', () => {
    showSightLines = !showSightLines;
    try { localStorage.setItem('meridian_sight_lines', showSightLines ? 'on' : 'off'); } catch (e) { /* private mode */ }
    syncLinesBtn();
  });
  saveBtn.addEventListener('click', saveChartImage);
  closeBtn.addEventListener('click', close);
  plotCancelBtn.addEventListener('click', () => {
    pendingSight = null;
    wrap.classList.remove('plotting');
    plotBanner.classList.add('hidden');
  });

  window.addEventListener('resize', () => { if (openState) resize(); });

  return {
    isOpen: () => openState,
    open, close,
    syncCompareBtn,
    xyOf: (lat, lon) => latLonToXY(lat, lon), // for tests
    setPeriodChart(features) { periodChart = Array.isArray(features) ? features : []; periodLabels = []; },
    // A fix pulled this leg's survey into place: move the bearings and soundings drawn on it too
    applyLegShift(shift) {
      for (const list of [bearingRays, soundings]) {
        for (const it of list) {
          if (it.leg === undefined) continue;
          const d = shift(it.leg, it.legD);
          if (!d) continue;
          if (list === bearingRays) { it.originLat += d[0]; it.originLon += d[1]; }
          else { it.lat += d[0]; it.lon += d[1]; }
        }
      }
    },
    clearAll() {
      plottedFixes.length = 0;
      bearingRays.length = 0;
      soundings.length = 0;
      marks.length = 0; targetMark = null; updateMarkButtons();
    },
    getState() { return { plottedFixes, bearingRays, soundings, marks, targetMark }; },
    loadState(saved) {
      if (Array.isArray(saved?.marks)) { marks.splice(0, marks.length, ...saved.marks); targetMark = saved.targetMark ?? null; updateMarkButtons(); }
      if (Array.isArray(saved?.plottedFixes)) plottedFixes.splice(0, plottedFixes.length, ...saved.plottedFixes);
      if (Array.isArray(saved?.bearingRays)) bearingRays.splice(0, bearingRays.length, ...saved.bearingRays);
      if (Array.isArray(saved?.soundings)) soundings.splice(0, soundings.length, ...saved.soundings);
    },
    addPlottedFix(lat, lon, timeLabel) {
      plottedFixes.push({ lat, lon, timeLabel });
      if (plottedFixes.length > 8) plottedFixes.shift();
    },
    addBearingRay(ray) {
      bearingRays.push(ray);
      if (bearingRays.length > 28) bearingRays.shift();
    },
    addSounding(s) {
      const existingIdx = soundings.findIndex((x) => Math.hypot(x.lat - s.lat, wrapD(x.lon - s.lon)) < 0.08);
      if (existingIdx >= 0) soundings[existingIdx] = s;
      else soundings.push(s);
      if (soundings.length > 140) soundings.shift();
    },
    setCenterHandler(fn) {
      centerBtn.addEventListener('click', () => { const s = fn(); camLat = s.drLat; camLon = s.drLon; clampCamera(); });
    },

    // Always-open minimap: a small, simplified chart centred on your best guess. Shows the
    // revealed coast, the voyage's landfalls, your dead-reckoning track and only your latest fix.
    renderMini(mc, shipState, fogGrid, zoomPx = 9) {
      if (!mc || openState) return;
      const rect = mc.getBoundingClientRect();
      if (rect.width < 2) return;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const W = Math.floor(rect.width * dpr), H = Math.floor(rect.height * dpr);
      if (mc.width !== W || mc.height !== H) { mc.width = W; mc.height = H; }
      const m = mc.getContext('2d');
      m.setTransform(dpr, 0, 0, dpr, 0, 0);
      const w = rect.width, h = rect.height;
      const cLat = shipState.drLat, cLon = shipState.drLon, k = zoomPx;
      const P = (lat, lon) => ({ x: w * 0.5 + wrapD(lon - cLon) * k, y: h * 0.5 - (lat - cLat) * k });

      m.fillStyle = '#d9ccb0';
      m.fillRect(0, 0, w, h);
      const useRealEarth = earthTheater && earthTheater.isActive();
      const surveying = useRealEarth && survey && survey.isActive();
      if (useRealEarth && !surveying) {
        const man = earthTheater.getManifest();
        const coastImg = earthTheater.getCoastOverlayCanvas();
        if (man && coastImg) drawMapImage(m, coastImg, P, k, w, man.maxLat, man.minLat, man.minLon, man.maxLon);
      }
      const { minLat, maxLat, minLon, maxLon } = THEATER;
      if (surveying) fogGrid = survey.getFog();
      rebuildFogCanvas(fogGrid, useRealEarth);
      {
        m.imageSmoothingEnabled = true;
        const { tl, br } = drawMapImage(m, fogCanvas, P, k, w, maxLat, minLat, minLon, maxLon);
        m.fillStyle = 'rgba(60, 48, 32, 0.38)';
        if (tl.x > 0 && !THEATER.wrap) m.fillRect(0, 0, tl.x, h);
        if (br.x < w && !THEATER.wrap) m.fillRect(br.x, 0, w - br.x, h);
        if (tl.y > 0) m.fillRect(0, 0, w, tl.y);
        if (br.y < h) m.fillRect(0, br.y, w, h - br.y);
      }
      // What was already charted when the voyage began, then your survey over it
      if (useRealEarth) drawPeriodChart(m, P, k, w, h, false, null);
      if (surveying) survey.draw(m, P, k, w, h);

      // Only the two lines that matter at a glance: the Equator and the 180th meridian
      m.lineWidth = 1;
      const eq = P(0, cLon).y;
      if (eq > 0 && eq < h) { m.strokeStyle = 'rgba(153, 27, 27, 0.5)'; m.beginPath(); m.moveTo(0, eq); m.lineTo(w, eq); m.stroke(); }
      const dl = P(cLat, 180).x;
      if (dl > 0 && dl < w) { m.strokeStyle = 'rgba(30, 58, 138, 0.5)'; m.beginPath(); m.moveTo(dl, 0); m.lineTo(dl, h); m.stroke(); }

      if (!useRealEarth) {
        for (const isl of ISLANDS) {
          if (!isl.charted) continue;
          const p = P(isl.lat, isl.lon);
          m.fillStyle = '#7b8c60'; m.strokeStyle = '#2c2419'; m.lineWidth = 1;
          m.beginPath(); m.arc(p.x, p.y, Math.max(3, k * 0.16), 0, Math.PI * 2); m.fill(); m.stroke();
        }
      }

      // Voyage: found landfalls as red dots, the next one circled, with an edge arrow if it is off the map
      const voyage = getVoyage ? getVoyage() : null;
      let nextLf = null;
      if (voyage && voyage.active) {
        for (const r of voyage.rumors) {
          if (!r.found) continue;
          const at = chartedAt(`rumor:${r.id}`, r.lat, r.lon);
          const p = P(at.lat, at.lon);
          m.fillStyle = '#0f766e'; m.beginPath(); m.arc(p.x, p.y, 2.5, 0, Math.PI * 2); m.fill();
        }
        for (const lf of voyage.landfalls) {
          const at = lf.found ? chartedAt(`lf:${lf.id}`, lf.lat, lf.lon) : lf;
          const p = P(at.lat, at.lon);
          if (lf.id === voyage.nextId) nextLf = { lf, p };
          if (!lf.found) continue;
          m.fillStyle = '#7f1d1d'; m.beginPath(); m.arc(p.x, p.y, 3, 0, Math.PI * 2); m.fill();
        }
      }

      if (shipState.drTrack.length > 1) {
        m.strokeStyle = 'rgba(41, 37, 36, 0.8)'; m.lineWidth = 1.2; m.setLineDash([3, 3]);
        m.beginPath();
        tracePath(m, shipState.drTrack, P, k, (pt) => [pt.lat, pt.lon]);
        m.stroke(); m.setLineDash([]);
      }

      // Latest fix only: a short gold latitude tick, or a red cross for a full fix
      const fix = plottedFixes[plottedFixes.length - 1];
      if (fix) {
        if (typeof fix.lon === 'number') {
          const p = P(fix.lat, fix.lon);
          m.strokeStyle = '#991b1b'; m.lineWidth = 2;
          m.beginPath(); m.moveTo(p.x - 4, p.y - 4); m.lineTo(p.x + 4, p.y + 4); m.moveTo(p.x + 4, p.y - 4); m.lineTo(p.x - 4, p.y + 4); m.stroke();
        } else if (showSightLines) {
          const y = P(fix.lat, cLon).y;
          m.strokeStyle = 'rgba(161, 98, 7, 0.75)'; m.lineWidth = 1.5;
          m.beginPath(); m.moveTo(0, y); m.lineTo(w, y); m.stroke();
        }
      }

      if (nextLf) {
        const { lf, p } = nextLf;
        const inside = p.x > 14 && p.x < w - 14 && p.y > 14 && p.y < h - 14;
        m.strokeStyle = '#b45309'; m.fillStyle = '#92400e'; m.lineWidth = 1.8;
        if (inside) {
          m.setLineDash([3, 2]); m.beginPath(); m.arc(p.x, p.y, 8, 0, Math.PI * 2); m.stroke(); m.setLineDash([]);
        } else {
          const a = Math.atan2(p.y - h * 0.5, p.x - w * 0.5);
          const rx = w * 0.5 - 12, ry = h * 0.5 - 12;
          const t = Math.min(Math.abs(rx / Math.cos(a) || Infinity), Math.abs(ry / Math.sin(a) || Infinity));
          const ex = w * 0.5 + Math.cos(a) * t, ey = h * 0.5 + Math.sin(a) * t;
          m.save(); m.translate(ex, ey); m.rotate(a);
          m.beginPath(); m.moveTo(8, 0); m.lineTo(-5, -6); m.lineTo(-5, 6); m.closePath(); m.fill();
          m.restore();
        }
        m.font = 'italic 700 10px Inter, sans-serif';
        const label = `Next: ${lf.name}`;
        const tw = m.measureText(label).width;
        m.fillStyle = 'rgba(217, 204, 176, 0.85)'; m.fillRect(4, h - 18, tw + 8, 14);
        m.fillStyle = '#92400e'; m.fillText(label, 8, h - 7);
      }

      // Your chosen mark: a blue ring, or a blue arrow on the edge pointing the way
      const tm = marks.find((mk) => mk.n === targetMark);
      for (const mk of marks) {
        const p = P(mk.lat, mk.lon);
        m.fillStyle = '#1d4ed8'; m.beginPath(); m.arc(p.x, p.y, 2.5, 0, Math.PI * 2); m.fill();
      }
      if (tm) {
        const p = P(tm.lat, tm.lon);
        const inside = p.x > 14 && p.x < w - 14 && p.y > 14 && p.y < h - 14;
        m.strokeStyle = '#1d4ed8'; m.fillStyle = '#1d4ed8'; m.lineWidth = 1.8;
        if (inside) {
          m.beginPath(); m.arc(p.x, p.y, 7, 0, Math.PI * 2); m.stroke();
        } else {
          const a = Math.atan2(p.y - h * 0.5, p.x - w * 0.5);
          const rx = w * 0.5 - 12, ry = h * 0.5 - 12;
          const t = Math.min(Math.abs(rx / Math.cos(a) || Infinity), Math.abs(ry / Math.sin(a) || Infinity));
          const ex = w * 0.5 + Math.cos(a) * t, ey = h * 0.5 + Math.sin(a) * t;
          m.save(); m.translate(ex, ey); m.rotate(a);
          m.beginPath(); m.moveTo(8, 0); m.lineTo(-5, -6); m.lineTo(-5, 6); m.closePath(); m.fill();
          m.restore();
        }
        m.font = 'italic 700 10px Inter, sans-serif';
        const label = `Your mark ${tm.n}`;
        const tw = m.measureText(label).width;
        m.fillStyle = 'rgba(217, 204, 176, 0.85)'; m.fillRect(4, h - 34, tw + 8, 14);
        m.fillStyle = '#1e3a8a'; m.fillText(label, 8, h - 23);
      }

      const drP = P(shipState.drLat, shipState.drLon);
      const uncPx = Math.max(6, shipState.drUncertaintyDeg * k);
      m.fillStyle = 'rgba(180, 83, 9, 0.14)'; m.strokeStyle = 'rgba(180, 83, 9, 0.65)'; m.lineWidth = 1;
      m.beginPath(); m.arc(drP.x, drP.y, uncPx, 0, Math.PI * 2); m.fill(); m.stroke();
      m.save(); m.translate(drP.x, drP.y); m.rotate(shipState.heading);
      m.fillStyle = '#1c1917';
      m.beginPath(); m.moveTo(0, -7); m.lineTo(5, 6); m.lineTo(0, 3); m.lineTo(-5, 6); m.closePath(); m.fill();
      m.restore();

      // North marker
      m.fillStyle = '#473c2d'; m.font = '700 10px "JetBrains Mono", monospace';
      m.fillText('N', w - 14, 25);
      m.beginPath(); m.moveTo(w - 10.5, 5); m.lineTo(w - 6.5, 13); m.lineTo(w - 14.5, 13); m.closePath(); m.fill();
    },

    render(shipState, fogGrid, gmtHours, solarDecDeg = 0) {
      if (!openState) return;
      const w = wrap.clientWidth, h = wrap.clientHeight;
      // Optional labels (rumours) skip any spot another label already covers
      const usedLabels = [];
      const labelFits = (x, y, text) => {
        const r = { x0: x - 2, x1: x + ctx.measureText(text).width + 2, y0: y - 12, y1: y + 3 };
        if (usedLabels.some((u) => r.x0 < u.x1 && r.x1 > u.x0 && r.y0 < u.y1 && r.y1 > u.y0)) return false;
        usedLabels.push(r);
        return true;
      };

      ctx.fillStyle = '#d9ccb0';
      ctx.fillRect(0, 0, w, h);

      // Draw Real NASA Coastline Overlay if a real-world theater is active!
      const useRealEarth = earthTheater && earthTheater.isActive();
      const surveying = useRealEarth && survey && survey.isActive();
      if (surveying) fogGrid = survey.getFog();
      if (useRealEarth && !surveying) {
        const m = earthTheater.getManifest();
        const coastImg = earthTheater.getCoastOverlayCanvas();
        if (m && coastImg) drawMapImage(ctx, coastImg, latLonToXY, pxPerDeg, w, m.maxLat, m.minLat, m.minLon, m.maxLon);
      }

      // Fog of War (hides uncharted real coastlines & unknown sea alike until explored!)
      const { minLat, maxLat, minLon, maxLon } = THEATER;
      rebuildFogCanvas(fogGrid, useRealEarth);
      {
        ctx.imageSmoothingEnabled = pxPerDeg < 30;
        const { tl: tl0, br: br0 } = drawMapImage(ctx, fogCanvas, latLonToXY, pxPerDeg, w, maxLat, minLat, minLon, maxLon);
        ctx.imageSmoothingEnabled = true;
        // Beyond the theater edge: the unknown, shaded so it doesn't read as blank chart
        // (the round-the-world map has edges only at the top and bottom)
        const tl = THEATER.wrap ? { x: 0, y: tl0.y } : tl0, br = THEATER.wrap ? { x: w, y: br0.y } : br0;
        ctx.fillStyle = 'rgba(60, 48, 32, 0.38)';
        if (tl.x > 0) ctx.fillRect(0, 0, tl.x, h);
        if (br.x < w) ctx.fillRect(br.x, 0, w - br.x, h);
        if (tl.y > 0) ctx.fillRect(Math.max(0, tl.x), 0, Math.min(w, br.x) - Math.max(0, tl.x), tl.y);
        if (br.y < h) ctx.fillRect(Math.max(0, tl.x), br.y, Math.min(w, br.x) - Math.max(0, tl.x), h - br.y);
      }
      // Your survey: the coast inked where you believed you were, then (after a voyage) the modern map
      if (useRealEarth) drawPeriodChart(ctx, latLonToXY, pxPerDeg, w, h, true, labelFits);
      if (surveying) {
        survey.draw(ctx, latLonToXY, pxPerDeg, w, h);
        if (showCompare) survey.drawCompare(ctx, latLonToXY, pxPerDeg, w, h);
      }

      // Graticule + Solar Declination Parallel
      const latStep = pxPerDeg < 8 ? 10 : pxPerDeg < 24 ? 5 : 1;
      const lonStep = pxPerDeg < 8 ? 10 : pxPerDeg < 24 ? 5 : 2;
      ctx.font = '600 11px "JetBrains Mono", monospace';
      let lonLabelRight = -Infinity;
      // Round-the-world map: the meridians on screen, however far round you have panned
      const halfSpan = (w * 0.5) / pxPerDeg + lonStep;
      const lonFrom = THEATER.wrap ? Math.floor((camLon - halfSpan) / lonStep) * lonStep : Math.ceil(minLon / lonStep) * lonStep;
      const lonTo = THEATER.wrap ? camLon + halfSpan : Math.ceil(maxLon);
      for (let lon = lonFrom; lon <= lonTo; lon += lonStep) {
        const { x } = latLonToXY(camLat, lon);
        if (x < -20 || x > w + 20) continue;
        const is180 = Math.abs(Math.abs(wrapLon180(lon)) - 180) < 1e-6;
        const label = is180 ? '180°' : formatLon(lon, 0).replace(' ', '');
        if (is180) {
          ctx.strokeStyle = '#1e3a8a'; ctx.lineWidth = 2.0;
          ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, h); ctx.stroke();
          ctx.fillStyle = '#1e3a8a';
        } else {
          ctx.strokeStyle = 'rgba(55, 45, 32, 0.20)'; ctx.lineWidth = 1;
          ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, h); ctx.stroke();
          ctx.fillStyle = '#473c2d';
        }
        // Skip a label that would run into the previous one
        if (x + 4 > lonLabelRight + 6) {
          ctx.fillText(label, x + 4, 15);
          lonLabelRight = x + 4 + ctx.measureText(label).width;
        }
      }
      for (let lat = Math.floor(minLat); lat <= Math.ceil(maxLat); lat++) {
        if (lat !== 0 && Math.abs(lat) % latStep !== 0) continue;
        const { y } = latLonToXY(lat, camLon);
        if (y < -20 || y > h + 20) continue;
        if (lat === 0) {
          ctx.strokeStyle = 'rgba(153, 27, 27, 0.65)'; ctx.lineWidth = 1.6;
          ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(w, y); ctx.stroke();
          ctx.fillStyle = '#991b1b'; ctx.fillText('0° EQUATOR', 8, y - 5);
        } else {
          ctx.strokeStyle = 'rgba(55, 45, 32, 0.22)'; ctx.lineWidth = 1;
          ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(w, y); ctx.stroke();
          ctx.fillStyle = '#473c2d'; ctx.fillText(`${Math.abs(lat)}°${lat < 0 ? 'S' : 'N'}`, 8, y - 4);
        }
      }

      // Polar circles
      for (const pc of [66.56, -66.56]) {
        const { y } = latLonToXY(pc, camLon);
        if (y < -20 || y > h + 20) continue;
        ctx.strokeStyle = 'rgba(14, 116, 144, 0.6)'; ctx.lineWidth = 1.2; ctx.setLineDash([8, 5]);
        ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(w, y); ctx.stroke(); ctx.setLineDash([]);
        ctx.fillStyle = '#155e75'; ctx.fillText(pc > 0 ? 'ARCTIC CIRCLE' : 'ANTARCTIC CIRCLE', 60, y - 5);
      }

      // Draw live Solar Declination line (subsolar parallel)
      const sunLineY = latLonToXY(solarDecDeg, camLon).y;
      if ((showSightLines || pendingSight) && sunLineY >= -20 && sunLineY <= h + 20) {
        ctx.strokeStyle = '#b45309';
        ctx.lineWidth = 1.8;
        ctx.setLineDash([6, 4]);
        ctx.beginPath(); ctx.moveTo(0, sunLineY); ctx.lineTo(w, sunLineY); ctx.stroke();
        ctx.setLineDash([]);
        ctx.fillStyle = '#92400e';
        ctx.fillText(`SUN OVERHEAD (${Math.abs(solarDecDeg).toFixed(1)}°${solarDecDeg >= 0 ? 'N' : 'S'})`, 110, sunLineY - 5);
      }

      if (showVectors) {
        for (let lat = Math.floor(minLat); lat <= Math.ceil(maxLat); lat += 2) {
          for (let lon = Math.floor(THEATER.wrap ? (camLon - halfSpan) / 2 : minLon / 2) * 2; lon <= (THEATER.wrap ? camLon + halfSpan : Math.ceil(maxLon)); lon += 2) {
            const p = latLonToXY(lat, lon);
            if (p.x < -30 || p.x > w + 30 || p.y < -30 || p.y > h + 30) continue;
            const curr = getCurrentAt(lat, lon);
            const wind = getWindAt(lat, lon, gmtHours);
            drawArrow(ctx, p.x, p.y, curr.uEast * 14, -curr.vNorth * 14, 'rgba(13, 128, 128, 0.78)');
            drawArrow(ctx, p.x, p.y, Math.sin(wind.dirTo) * 18, -Math.cos(wind.dirTo) * 18, 'rgba(30, 64, 125, 0.55)');
          }
        }
      }

      // Spyglass Triangulation Bearing Rays (drawn in both fictional and real-world theaters)
      for (const ray of bearingRays) {
        const p0 = latLonToXY(ray.originLat, ray.originLon);
        // Real-coast rays stop where they struck land; island rays run on past the island
        let lenDeg = 3.2;
        if (typeof ray.hitLat === 'number') {
          const oLat = ray.trueOriginLat ?? ray.originLat, oLon = ray.trueOriginLon ?? ray.originLon;
          lenDeg = Math.hypot(ray.hitLat - oLat, wrapD(ray.hitLon - oLon) * Math.cos(oLat * Math.PI / 180));
        }
        const lenPx = lenDeg * pxPerDeg;
        const x1 = p0.x + Math.sin(ray.bearingRad) * lenPx;
        const y1 = p0.y - Math.cos(ray.bearingRad) * lenPx;
        ctx.strokeStyle = 'rgba(30, 64, 175, 0.55)';
        ctx.lineWidth = 1.4; ctx.setLineDash([4, 3]);
        ctx.beginPath(); ctx.moveTo(p0.x, p0.y); ctx.lineTo(x1, y1); ctx.stroke();
        ctx.setLineDash([]);
        ctx.fillStyle = '#1e3a8a';
        ctx.beginPath(); ctx.arc(p0.x, p0.y, 2.5, 0, Math.PI * 2); ctx.fill();
      }

      // Fictional Theater Islands (only when not using real NASA elevation theater)
      if (!useRealEarth) {
        for (const isl of ISLANDS) {
          const p = latLonToXY(isl.lat, isl.lon);
          if (isl.charted) {
            if (showSoundings && isl.reefsMapped) {
              const reefR = Math.max(14, pxPerDeg * 0.34);
              ctx.strokeStyle = 'rgba(185, 28, 28, 0.7)';
              ctx.fillStyle = 'rgba(14, 165, 233, 0.14)';
              ctx.lineWidth = 1.5; ctx.setLineDash([3, 3]);
              ctx.beginPath(); ctx.arc(p.x, p.y, reefR, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
              ctx.setLineDash([]);
            }
            const rPx = Math.max(8, pxPerDeg * 0.16);
            ctx.fillStyle = '#7b8c60'; ctx.strokeStyle = '#2c2419'; ctx.lineWidth = 2;
            ctx.beginPath();
            for (let i = 0; i < 10; i++) {
              const a = (i / 10) * Math.PI * 2;
              const wobble = 1 + Math.sin(a * 3 + isl.lon) * 0.22;
              const vx = p.x + Math.cos(a) * rPx * wobble;
              const vy = p.y + Math.sin(a) * rPx * wobble;
              if (i === 0) ctx.moveTo(vx, vy); else ctx.lineTo(vx, vy);
            }
            ctx.closePath(); ctx.fill(); ctx.stroke();
            ctx.fillStyle = '#1f1a12'; ctx.font = '700 12px Inter, sans-serif';
            ctx.fillText(isl.name, p.x + rPx + 6, p.y + 4);
          } else if (survey && survey.pointPos(`isl:${isl.id}`)) {
            // Sighted but not yet charted: drawn faintly where your reckoning puts it
            const at = survey.pointPos(`isl:${isl.id}`);
            const q = latLonToXY(at.lat, at.lon);
            const rPx = Math.max(8, pxPerDeg * 0.16);
            ctx.fillStyle = at.fixed ? 'rgba(123, 140, 96, 0.85)' : 'rgba(123, 140, 96, 0.35)';
            ctx.strokeStyle = at.fixed ? '#2c2419' : 'rgba(44, 36, 25, 0.45)';
            ctx.lineWidth = 2; ctx.setLineDash(at.fixed ? [] : [4, 3]);
            ctx.beginPath();
            for (let i = 0; i < 10; i++) {
              const a = (i / 10) * Math.PI * 2;
              const wobble = 1 + Math.sin(a * 3 + isl.lon) * 0.22;
              const vx = q.x + Math.cos(a) * rPx * wobble, vy = q.y + Math.sin(a) * rPx * wobble;
              if (i === 0) ctx.moveTo(vx, vy); else ctx.lineTo(vx, vy);
            }
            ctx.closePath(); ctx.fill(); ctx.stroke(); ctx.setLineDash([]);
            ctx.fillStyle = '#1f1a12'; ctx.font = 'italic 700 12px Inter, sans-serif';
            ctx.fillText(at.fixed ? `${isl.name} (moved into place by your fix)` : `${isl.name} (where you reckon it is)`, q.x + rPx + 6, q.y + 4);
          } else {
            const approx = latLonToXY(isl.lat, isl.lon - 0.5);
            ctx.fillStyle = 'rgba(71, 56, 38, 0.72)';
            ctx.font = 'italic 11px Inter, sans-serif';
            const short = `? ${isl.rumor.split(/,| near | sighted | reported | rumou?red /)[0].trim()}`;
            if (labelFits(approx.x - 30, approx.y, short)) ctx.fillText(short, approx.x - 30, approx.y);
          }
        }
      }

      // Captain Cook's landfalls: found ones are inked, the next objective is circled
      const voyage = getVoyage ? getVoyage() : null;
      if (voyage && voyage.active) {
        for (const r of voyage.regions) {
          if (!r.charted) continue;
          const tl = latLonToXY(r.maxLat, r.minLon);
          const br = latLonToXY(r.minLat, r.maxLon);
          ctx.strokeStyle = 'rgba(21, 128, 61, 0.55)'; ctx.lineWidth = 1.2; ctx.setLineDash([2, 4]);
          ctx.strokeRect(tl.x, tl.y, br.x - tl.x, br.y - tl.y);
          ctx.setLineDash([]);
          ctx.fillStyle = '#14532d'; ctx.font = '700 10px "JetBrains Mono", monospace';
          ctx.fillText(`${r.name.toUpperCase()} · CHARTED`, tl.x + 3, tl.y - 4);
        }
        // Rumoured islands: a dotted circle at the vague reported spot until someone actually finds them
        for (const r of voyage.rumors) {
          const at = r.found ? chartedAt(`rumor:${r.id}`, r.lat, r.lon) : { lat: r.rumorLat, lon: r.rumorLon };
          const p = latLonToXY(at.lat, at.lon);
          if (p.x < -200 || p.x > w + 60 || p.y < -60 || p.y > h + 60) continue;
          if (r.found) {
            ctx.fillStyle = '#0f766e';
            ctx.beginPath(); ctx.arc(p.x, p.y, 3.5, 0, Math.PI * 2); ctx.fill();
            ctx.fillStyle = '#134e4a'; ctx.font = '600 11px Inter, sans-serif';
            ctx.fillText(r.name, p.x + 6, p.y + 4);
          } else {
            const rad = Math.max(8, pxPerDeg * 1.1);
            ctx.strokeStyle = 'rgba(71, 56, 38, 0.55)'; ctx.lineWidth = 1.2; ctx.setLineDash([2, 3]);
            ctx.beginPath(); ctx.arc(p.x, p.y, rad, 0, Math.PI * 2); ctx.stroke();
            ctx.setLineDash([]);
            ctx.fillStyle = 'rgba(71, 56, 38, 0.8)'; ctx.font = 'italic 11px Inter, sans-serif';
            const text = pxPerDeg >= 12 ? `? ${r.rumor}` : '?';
            const shown = text.length > 70 ? `${text.slice(0, 68)}…` : text;
            if (labelFits(p.x + rad + 4, p.y + 4, shown)) ctx.fillText(shown, p.x + rad + 4, p.y + 4);
          }
        }
        for (const lf of voyage.landfalls) {
          const at = lf.found ? chartedAt(`lf:${lf.id}`, lf.lat, lf.lon) : lf;
          const p = latLonToXY(at.lat, at.lon);
          if (p.x < -60 || p.x > w + 60 || p.y < -30 || p.y > h + 30) continue;
          const isNext = lf.id === voyage.nextId;
          if (lf.found) {
            ctx.fillStyle = '#7f1d1d';
            ctx.beginPath(); ctx.arc(p.x, p.y, 4, 0, Math.PI * 2); ctx.fill();
            ctx.fillStyle = '#1f1a12'; ctx.font = '700 11px Inter, sans-serif';
            ctx.fillText(`${lf.name} (${lf.year})`, p.x + 7, p.y + 4);
          } else if (isNext) {
            ctx.strokeStyle = '#b45309'; ctx.lineWidth = 2; ctx.setLineDash([4, 3]);
            ctx.beginPath(); ctx.arc(p.x, p.y, Math.max(10, pxPerDeg * 0.9), 0, Math.PI * 2); ctx.stroke();
            ctx.setLineDash([]);
            ctx.fillStyle = '#92400e'; ctx.font = 'italic 700 11px Inter, sans-serif';
            ctx.fillText(`Next: ${lf.name}`, p.x + Math.max(12, pxPerDeg * 0.9) + 4, p.y + 4);
          }
        }
      }

      if (showSoundings) {
        ctx.font = '700 10px "JetBrains Mono", monospace';
        for (const s of soundings) {
          const p = latLonToXY(s.lat, s.lon);
          if (p.x < -20 || p.x > w + 20 || p.y < -20 || p.y > h + 20) continue;
          ctx.fillStyle = s.fathoms <= 6 ? '#991b1b' : s.fathoms <= 20 ? '#0369a1' : '#475569';
          ctx.fillText(`${s.fathoms}`, p.x - 6, p.y + 3);
        }
      }

      // Your marks: a blue pennant on a staff; the one the minimap points to has a ring
      for (const mk of marks) {
        const p = latLonToXY(mk.lat, mk.lon);
        if (p.x < -40 || p.x > w + 40 || p.y < -40 || p.y > h + 40) continue;
        const isTarget = mk.n === targetMark;
        ctx.strokeStyle = '#1e3a8a'; ctx.fillStyle = '#1d4ed8'; ctx.lineWidth = 2;
        ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(p.x, p.y - 16); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(p.x, p.y - 16); ctx.lineTo(p.x + 11, p.y - 12); ctx.lineTo(p.x, p.y - 8); ctx.closePath(); ctx.fill();
        if (isTarget) { ctx.beginPath(); ctx.arc(p.x, p.y, 7, 0, Math.PI * 2); ctx.stroke(); }
        ctx.fillStyle = '#1e3a8a'; ctx.font = '700 11px Inter, sans-serif';
        ctx.fillText(isTarget ? `Mark ${mk.n} (minimap arrow)` : `Mark ${mk.n}`, p.x + 13, p.y - 8);
      }

      for (const fix of plottedFixes) {
        const { y } = latLonToXY(fix.lat, camLon);
        if (!showSightLines) {
          // Lines hidden: keep only the small red cross of each full fix.
          if (typeof fix.lon === 'number') {
            const { x } = latLonToXY(fix.lat, fix.lon);
            ctx.strokeStyle = '#991b1b'; ctx.lineWidth = 2.5;
            ctx.beginPath();
            ctx.moveTo(x - 6, y - 6); ctx.lineTo(x + 6, y + 6);
            ctx.moveTo(x + 6, y - 6); ctx.lineTo(x - 6, y + 6);
            ctx.stroke();
          }
          continue;
        }
        ctx.strokeStyle = '#a16207'; ctx.lineWidth = 2;
        ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(w, y); ctx.stroke();
        ctx.fillStyle = '#854d0e'; ctx.font = '700 11px "JetBrains Mono", monospace';

        if (typeof fix.lon === 'number') {
          const { x } = latLonToXY(fix.lat, fix.lon);
          ctx.strokeStyle = '#0369a1'; ctx.lineWidth = 2;
          ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, h); ctx.stroke();
          ctx.strokeStyle = '#991b1b'; ctx.lineWidth = 2.5;
          ctx.beginPath();
          ctx.moveTo(x - 6, y - 6); ctx.lineTo(x + 6, y + 6);
          ctx.moveTo(x + 6, y - 6); ctx.lineTo(x - 6, y + 6);
          ctx.stroke();
          ctx.fillText(`2D FIX ${formatLat(fix.lat)}, ${formatLon(fix.lon)} (${fix.timeLabel})`, x + 10, y - 8);
        } else {
          ctx.fillText(`LAT ${formatLat(fix.lat)} (${fix.timeLabel})`, 68, y - 5);
        }
      }

      if (shipState.drTrack.length > 1) {
        ctx.strokeStyle = '#292524'; ctx.lineWidth = 1.8; ctx.setLineDash([5, 4]);
        ctx.beginPath();
        tracePath(ctx, shipState.drTrack, latLonToXY, pxPerDeg, (pt) => [pt.lat, pt.lon]);
        ctx.stroke();
        ctx.setLineDash([]);
      }

      const drP = latLonToXY(shipState.drLat, shipState.drLon);
      const uncPx = Math.max(10, shipState.drUncertaintyDeg * pxPerDeg);
      ctx.fillStyle = 'rgba(180, 83, 9, 0.14)';
      ctx.strokeStyle = 'rgba(180, 83, 9, 0.65)';
      ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.arc(drP.x, drP.y, uncPx, 0, Math.PI * 2); ctx.fill(); ctx.stroke();

      ctx.save();
      ctx.translate(drP.x, drP.y);
      ctx.rotate(shipState.heading);
      ctx.fillStyle = '#1c1917';
      ctx.beginPath(); ctx.moveTo(0, -9); ctx.lineTo(6, 7); ctx.lineTo(0, 4); ctx.lineTo(-6, 7); ctx.closePath(); ctx.fill();
      ctx.restore();
      ctx.fillStyle = '#1c1917'; ctx.font = '700 10.5px "JetBrains Mono", monospace';
      ctx.fillText('YOUR BEST GUESS', drP.x + 12, drP.y - 8);

      if (pendingSight && hoverLat !== null && hoverLon !== null) {
        if (plotStage === 'lat') {
          const anchorLat = pendingSight.isStarSight ? 0 : (pendingSight.decDeg || 0);
          const anchor = latLonToXY(anchorLat, dividerLon);
          const tip = latLonToXY(hoverLat, dividerLon);
          const spanDeg = Math.abs(hoverLat - anchorLat);
          const rightSide = pendingSight.measuredLat <= anchorLat ? hoverLat <= anchorLat : hoverLat >= anchorLat;
          const onTarget = rightSide && Math.abs(spanDeg - pendingSight.zenithDist) <= 0.85;

          drawVerticalDividers(ctx, anchor.x, anchor.y, tip.y, onTarget);
          ctx.strokeStyle = onTarget ? '#15803d' : '#b45309'; ctx.lineWidth = 2.2;
          ctx.beginPath(); ctx.moveTo(0, tip.y); ctx.lineTo(w, tip.y); ctx.stroke();

          ctx.fillStyle = onTarget ? '#14532d' : '#78350f';
          ctx.fillRect(anchor.x - 108, tip.y + 8, 216, 22);
          ctx.fillStyle = '#fff'; ctx.font = '700 11px "JetBrains Mono", monospace';
          ctx.fillText(
            onTarget ? `${spanDeg.toFixed(1)}° · CLICK NOW` : `${spanDeg.toFixed(1)}° of ${pendingSight.zenithDist.toFixed(1)}°`,
            anchor.x - 98, tip.y + 23
          );
        } else if (plotStage === 'lon') {
          const latPt = latLonToXY(pendingSight.measuredLat, 180);
          const tipPt = latLonToXY(pendingSight.measuredLat, hoverLon);
          const onTarget = Math.abs(wrapD(hoverLon - pendingSight.measuredLon)) <= 0.85;

          ctx.strokeStyle = '#a16207'; ctx.lineWidth = 2;
          ctx.beginPath(); ctx.moveTo(0, latPt.y); ctx.lineTo(w, latPt.y); ctx.stroke();

          drawHorizontalDividers(ctx, latPt.x, tipPt.x, latPt.y, onTarget);
          ctx.strokeStyle = onTarget ? '#15803d' : '#0369a1'; ctx.lineWidth = 2.2;
          ctx.beginPath(); ctx.moveTo(tipPt.x, 0); ctx.lineTo(tipPt.x, h); ctx.stroke();

          ctx.fillStyle = onTarget ? '#14532d' : '#0c4a6e';
          ctx.fillRect(tipPt.x - 105, latPt.y + 10, 210, 22);
          ctx.fillStyle = '#fff'; ctx.font = '700 11px "JetBrains Mono", monospace';
          ctx.fillText(
            onTarget ? `FIX ${formatLon(pendingSight.measuredLon)} — CLICK TO INK!` : `LON ${formatLon(hoverLon)} / ${formatLon(pendingSight.measuredLon)}`,
            tipPt.x - 95, latPt.y + 25
          );
        }
      }

      drawPeriodNote(ctx, w, h);
      // The eraser's circle under the pointer
      if (eraserMode && hoverXY) {
        ctx.save();
        ctx.strokeStyle = '#7c2d12'; ctx.lineWidth = 1.5; ctx.setLineDash([4, 3]);
        ctx.fillStyle = 'rgba(255, 250, 235, 0.35)';
        ctx.beginPath(); ctx.arc(hoverXY.x, hoverXY.y, ERASER_PX, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
        ctx.restore();
      }

      if (surveying && showCompare) {
        const text = 'RED = the modern coastline · your own survey is in green and brown ink';
        ctx.font = '700 11px "JetBrains Mono", monospace';
        const tw = ctx.measureText(text).width;
        ctx.fillStyle = 'rgba(244, 236, 216, 0.92)'; ctx.fillRect(10, h - 34, tw + 16, 22);
        ctx.strokeStyle = '#991b1b'; ctx.lineWidth = 1.2; ctx.strokeRect(10, h - 34, tw + 16, 22);
        ctx.fillStyle = '#991b1b'; ctx.fillText(text, 18, h - 19);
      }

      drawCompassRose(ctx, w - 58, h - 58, 34);
    },
  };
}
