"""Downloads Three.js r187 + GLTFLoader into static/sail/vendor/three-r187/."""
from pathlib import Path
import urllib.request

ROOT = Path(__file__).resolve().parents[2]
VENDOR = ROOT / "static" / "sail" / "vendor" / "three-r187"
CDN = "https://cdn.jsdelivr.net/npm/three@0.187.0"

FILES = {
    "three.module.js": f"{CDN}/build/three.module.js",
    "three.core.js": f"{CDN}/build/three.core.js",
    "addons/loaders/GLTFLoader.js": f"{CDN}/examples/jsm/loaders/GLTFLoader.js",
    "addons/utils/BufferGeometryUtils.js": f"{CDN}/examples/jsm/utils/BufferGeometryUtils.js",
    "LICENSE": f"{CDN}/LICENSE",
}

for rel, url in FILES.items():
    out = VENDOR / rel
    out.parent.mkdir(parents=True, exist_ok=True)
    urllib.request.urlretrieve(url, out)
    print(f"{rel} ({out.stat().st_size // 1024} KB)")