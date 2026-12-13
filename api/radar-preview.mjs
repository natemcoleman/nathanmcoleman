// Vercel Function: /api/radar-preview
// Link previews for shared Mini Desktop Radar configurator links (/radar/?h=...&f=...&t=...&screen=...).
// Message apps (iMessage, WhatsApp, Slack, Discord, Facebook, X...) don't run JavaScript, so they never see
// the colors the configurator applies. vercel.json sends only those preview bots here; this returns a tiny
// page whose og:image is the matching render in static/radar/previews (made by tools/radar-previews/render.py).
// Real visitors never reach this function and get the normal Hugo page.

const SITE = 'https://www.nathanmcoleman.com';
const PREVIEW_DIR = '/radar/previews';
const DEFAULTS = { h: '111b20', f: '111b20', t: 'classic', screen: 'flat' };
const THEMES = ['classic', 'modern', 'off'];
const SCREENS = ['flat', 'domed'];

const hex = (v, fallback) => (/^[0-9a-f]{6}$/i.test(v || '') ? v.toLowerCase() : fallback);
const pick = (v, list, fallback) => (list.includes(v) ? v : fallback);
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');

export function previewPage(search) {
  const p = new URLSearchParams(search);
  const screen = p.get('screen') === 'rounded' ? 'domed' : p.get('screen');
  const h = hex(p.get('h'), DEFAULTS.h);
  const f = hex(p.get('f'), DEFAULTS.f);
  const t = pick(p.get('t'), THEMES, DEFAULTS.t);
  const s = pick(screen, SCREENS, DEFAULTS.screen);

  const image = `${SITE}${PREVIEW_DIR}/h-${h}_f-${f}_${s}_${t}.jpg`;
  const query = p.toString();
  const pageUrl = `${SITE}/radar/${query ? '?' + query : ''}`;
  const title = 'My Mini Desktop Radar build';
  const description = 'See this custom Mini Desktop Radar configuration in 3D, then build your own.';

  return `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8">
<title>${esc(title)}</title>
<meta name="description" content="${esc(description)}">
<meta property="og:type" content="website">
<meta property="og:site_name" content="Dragonfly Development">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(description)}">
<meta property="og:url" content="${esc(pageUrl)}">
<meta property="og:image" content="${esc(image)}">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="${esc(title)}">
<meta name="twitter:description" content="${esc(description)}">
<meta name="twitter:image" content="${esc(image)}">
<link rel="canonical" href="${esc(pageUrl)}">
</head><body><a href="${esc(pageUrl)}">${esc(title)}</a></body></html>`;
}

export default {
  async fetch(request) {
    return new Response(previewPage(new URL(request.url).search), {
      headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'public, max-age=3600' },
    });
  },
};
