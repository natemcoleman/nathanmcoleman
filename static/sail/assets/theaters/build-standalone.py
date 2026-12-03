"""Packs static/sail/{index.html,css/game.css,js/*.js} into static/sail/test.html."""
from pathlib import Path
import re

ROOT = Path(__file__).resolve().parents[2]
SAIL = ROOT / "static" / "sail"

html = (SAIL / "index.html").read_text(encoding="utf-8")
css = (SAIL / "css" / "game.css").read_text(encoding="utf-8")

cdn_map = (
    '<script type="importmap">{"imports":{'
    '"three":"https://cdn.jsdelivr.net/npm/three@0.187.0/build/three.module.js",'
    '"three/addons/":"https://cdn.jsdelivr.net/npm/three@0.187.0/examples/jsm/"'
    "}}</script>"
)
html = re.sub(r'<script type="importmap">[\s\S]*?</script>', cdn_map, html, count=1)
html = html.replace('<link rel="stylesheet" href="css/game.css" />', f"<style>\n{css}\n</style>")

order = [
    "audio.js", "world.js", "ocean.js", "sky.js",
    "ship.js", "sextant.js", "spyglass.js", "chart.js", "main.js",
]

bundled_parts = [
    "import * as THREE from 'three';\nimport { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';"
]
for name in order:
    src = (SAIL / "js" / name).read_text(encoding="utf-8")
    # Strip all module imports (both external 'three' and relative './') and top-level exports
    src = re.sub(r"^import\s+[\s\S]*?from\s+['\"][^'\"]+['\"];?\s*$", "", src, flags=re.M)
    src = re.sub(r"^export\s+(?=(function|const|let|class)\b)", "", src, flags=re.M)
    bundled_parts.append(f"// --- {name} ---\n{src.strip()}")

bundled_js = "\n\n".join(bundled_parts)
html = html.replace(
    '<script type="module" src="js/main.js"></script>',
    f'<script type="module">\n{bundled_js}\n</script>',
)

out_path = SAIL / "test.html"
out_path.write_text(html, encoding="utf-8")
print(f"Built {out_path.relative_to(ROOT)} ({len(html) / 1024:.1f} KB)")