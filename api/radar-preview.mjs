// Vercel Function: /api/radar-preview  (vercel.json routes /radar/ here)
// Serves the normal configurator page, with the link-preview image swapped to match the link's
// configuration (/radar/?h=...&f=...&t=...&screen=...). Message apps (iMessage, WhatsApp, Slack,
// Discord...) don't run JavaScript, so this is the only way their previews can show the right colors.
// Images live in static/radar/previews (made by tools/radar-previews/render.py).
// If anything goes wrong, it redirects to the plain static page so the configurator always loads.

const SITE = 'https://www.nathanmcoleman.com';
const PREVIEW_DIR = '/radar/previews';
const DEFAULT_IMAGE = `${SITE}${PREVIEW_DIR}/h-111b20_f-111b20_flat_classic.jpg`;
const THEMES = ['classic', 'modern', 'off'];
const SCREENS = ['flat', 'domed'];
const COLOR_DEFAULT = '111b20';

const hex = (v) => (/^[0-9a-f]{6}$/i.test(v || '') ? v.toLowerCase() : COLOR_DEFAULT);
const pick = (v, list, fallback) => (list.includes(v) ? v : fallback);
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');

export function imageFor(params) {
  const p = new URLSearchParams(params);
  if (!['h', 'f', 't', 'screen'].some((k) => p.has(k))) return DEFAULT_IMAGE;
  const screen = p.get('screen') === 'rounded' ? 'domed' : p.get('screen');
  const s = pick(screen, SCREENS, 'flat');
  const t = pick(p.get('t'), THEMES, 'classic');
  return `${SITE}${PREVIEW_DIR}/h-${hex(p.get('h'))}_f-${hex(p.get('f'))}_${s}_${t}.jpg`;
}

export function personalize(html, search) {
  const image = esc(imageFor(search));
  const query = new URLSearchParams(search).toString();
  const pageUrl = esc(`${SITE}/radar/${query ? '?' + query : ''}`);
  return html
    .split(esc(DEFAULT_IMAGE)).join(image)
    .split(DEFAULT_IMAGE).join(image)
    .replace(/(<meta property="og:url" content=")[^"]*(")/, `$1${pageUrl}$2`);
}

export default {
  async fetch(request) {
    const url = new URL(request.url);
    const staticPage = new URL('/radar/index.html', url.origin);
    try {
      const res = await fetch(staticPage, { headers: { accept: 'text/html' } });
      if (!res.ok) throw new Error(`static page returned ${res.status}`);
      const html = personalize(await res.text(), url.search);
      return new Response(html, {
        headers: {
          'Content-Type': 'text/html; charset=utf-8',
          // Cached per full URL (query included); Vercel clears it on every deploy
          'Cache-Control': 'public, max-age=0, must-revalidate',
          'CDN-Cache-Control': 'public, s-maxage=86400, stale-while-revalidate=86400',
        },
      });
    } catch (err) {
      console.error('radar-preview fallback:', err);
      staticPage.search = url.search;
      return Response.redirect(staticPage.toString(), 307);
    }
  },
};
