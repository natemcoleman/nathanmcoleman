// Downloads Three.js r187 + GLTFLoader into static/sail/vendor/three-r187/
// Run from repo root: node tools/sail/fetch-vendor.mjs
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const VENDOR = path.join(ROOT, 'static', 'sail', 'vendor', 'three-r187');
const CDN = 'https://cdn.jsdelivr.net/npm/three@0.187.0';

const FILES = {
  'three.module.js': `${CDN}/build/three.module.js`,
  'three.core.js': `${CDN}/build/three.core.js`,
  'addons/loaders/GLTFLoader.js': `${CDN}/examples/jsm/loaders/GLTFLoader.js`,
  'addons/utils/BufferGeometryUtils.js': `${CDN}/examples/jsm/utils/BufferGeometryUtils.js`,
  'addons/utils/SkeletonUtils.js': '${CDN}/examples/jsm/utils/SkeletonUtils.js',
  'LICENSE': `${CDN}/LICENSE`,
};

for (const [rel, url] of Object.entries(FILES)) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${url}: HTTP ${res.status}`);
  const out = path.join(VENDOR, rel);
  fs.mkdirSync(path.dirname(out), { recursive: true });
  const text = await res.text();
  fs.writeFileSync(out, text);
  console.log(`${rel} (${(text.length / 1024).toFixed(0)} KB)`);
}