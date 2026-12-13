// Vercel Routing Middleware: gives each shared configurator link its own preview image.
// Lives at the repo root so Vercel runs it before serving the Hugo build.
//
// Link-preview bots (iMessage, WhatsApp, Slack, Discord, Facebook, X...) don't run JavaScript,
// so they never see the colors the configurator applies. When one of those bots asks for a
// configurator link, this returns a tiny page with the matching og:image. Real visitors are
// passed straight through to your normal Hugo page, untouched.

export const config = {
  matcher: ['/radar', '/radar/'],   // the configurator page (content/configurator/configurator.md)
};

const SITE = 'https://www.nathanmcoleman.com';
const PREVIEW_DIR = '/radar/previews';            // static/radar/previews in the repo
const DEFAULTS = { h: '111b20', f: '111b20', t: 'classic', screen: 'flat' };
const THEMES = ['classic', 'modern', 'off'];
const SCREENS = ['flat', 'domed'];

const BOT_PATTERN =
  /facebookexternalhit|facebot|twitterbot|slackbot|slack-imgproxy|discordbot|whatsapp|telegrambot|linkedinbot|skypeuripreview|applebot|imessage|pinterest|redditbot|embedly|vkshare|bingpreview|googlebot|mastodon|bluesky|signal/i;

const hex = (v, fallback) => (/^[0-9a-f]{6}$/i.test(v || '') ? v.toLowerCase() : fallback);
const pick = (v, list, fallback) => (list.includes(v) ? v : fallback);
const esc = (s) => s.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');

export default function middleware(request) {
  const ua = request.headers.get('user-agent') || '';
  if (!BOT_PATTERN.test(ua)) return; // normal visitor: serve the regular page

  const url = new URL(request.url);
  const p = url.searchParams;
  const screen = p.get('screen') === 'rounded' ? 'domed' : p.get('screen');

  const h = hex(p.get('h'), DEFAULTS.h);
  const f = hex(p.get('f'), DEFAULTS.f);
  const t = pick(p.get('t'), THEMES, DEFAULTS.t);
  const s = pick(screen, SCREENS, DEFAULTS.screen);

  // Same naming as tools/radar-previews/render.py: h-<housing>_f-<faceplate>_<screen>_<theme>.jpg
  const image = `${SITE}${PREVIEW_DIR}/h-${h}_f-${f}_${s}_${t}.jpg`;
  const pageUrl = `${SITE}${url.pathname}${url.search}`;
  const title = 'My Mini Desktop Radar build';
  const description = 'See this custom Mini Desktop Radar configuration in 3D, then build your own.';

  const html = `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8">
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

  return new Response(html, {
    headers: {
      'content-type': 'text/html; charset=utf-8',
      'cache-control': 'public, max-age=3600',
    },
  });
}
