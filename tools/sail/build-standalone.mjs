// Packs static/sail/{index.html,css/game.css,js/*.js} into static/sail/test.html
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const SAIL = path.join(ROOT, 'static', 'sail');

let html = fs.readFileSync(path.join(SAIL, 'index.html'), 'utf8');
const css = fs.readFileSync(path.join(SAIL, 'css', 'game.css'), 'utf8');

// Point importmap to CDN for standalone file:// execution
html = html.replace(
  /<script type="importmap">[\s\S]*?<\/script>/,
  `<script type="importmap">{"imports":{"three":"https://cdn.jsdelivr.net/npm/three@0.187.0/build/three.module.js","three/addons/":"https://cdn.jsdelivr.net/npm/three@0.187.0/examples/jsm/"}}</script>`
);
html = html.replace('<link rel="stylesheet" href="css/game.css" />', `<style>\n${css}\n</style>`);

order = [
    "audio.js", "world.js", "ocean.js", "sky.js",
    "ship.js", "sextant.js", "spyglass.js", "chart.js", "logbook.js", "main.js",
]
const bundledJs = order.map((file) => {
  const src = fs.readFileSync(path.join(SAIL, 'js', file), 'utf8');
  return src
    .replace(/^import\s+[\s\S]*?from\s+['"]\.\/[^'"]+['"];?\s*$/gm, '')
    .replace(/^export\s+(?=(function|const|let|class)\b)/gm, '');
}).join('\n\n');

html = html.replace('<script type="module" src="js/main.js"></script>', `<script type="module">\n${bundledJs}\n</script>`);
fs.writeFileSync(path.join(SAIL, 'test.html'), html);
console.log(`Built static/sail/test.html (${(html.length / 1024).toFixed(1)} KB)`);