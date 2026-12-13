"""Render a link-preview image for every Mini Desktop Radar configurator combination.

Usage (from the repo root):
    pip install playwright && python -m playwright install chromium
    python tools/radar-previews/render.py

Then commit static/radar/previews/. api/radar-preview.mjs (routed in vercel.json) fills in the matching image for each /radar/ link.

Reads the active colors straight from layouts/_default/configurator/single.html,
so adding a color there and re-running this keeps the previews in sync.
Output: static/radar/previews/h-<housing>_f-<faceplate>_<screen>_<theme>.jpg
"""
import base64, os, re, subprocess, sys, time
from playwright.sync_api import sync_playwright

REPO = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
OUT = sys.argv[1] if len(sys.argv) > 1 else os.path.join(REPO, 'static/radar/previews')
os.makedirs(OUT, exist_ok=True)

tpl = open(os.path.join(REPO, 'layouts/_default/configurator/single.html'), encoding='utf-8').read()
block = re.search(r'const availableColors = \[(.*?)\];', tpl, re.S).group(1)
colors = [m.group(1).lower() for line in block.splitlines()
          if not line.strip().startswith('//')
          for m in [re.search(r'hex:\s*"#([0-9a-fA-F]{6})"', line)] if m]
print('colors:', colors)
SCREENS = ['flat', 'domed']
THEMES = ['classic', 'modern', 'off']

srv = subprocess.Popen([sys.executable, '-m', 'http.server', '8765', '-d', REPO],
                       stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
time.sleep(1)
n = 0
try:
    with sync_playwright() as p:
        chrome = os.environ.get('CHROME_PATH')  # optional: use an installed Chrome instead
        b = p.chromium.launch(executable_path=chrome or None, headless=True,
                              args=['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'])
        pg = b.new_page(viewport={'width': 1200, 'height': 630})
        pg.on('pageerror', lambda e: print('pageerror:', e))
        pg.goto('http://localhost:8765/tools/radar-previews/index.html')
        pg.wait_for_function('window.ready === true', timeout=120000)
        pg.evaluate('t => window.loadClassic(t)', 2.0)
        pg.evaluate('v => window.setView(v)', {'theta': -25, 'phi': 72, 'distance': 3.75, 'offsetY': -0.02})
        # Classic theme uses a still from the video at 2.0 s; camera is a 3/4 view
        for h in colors:
            for f in colors:
                for s in SCREENS:
                    for t in THEMES:
                        d = pg.evaluate('c => window.renderConfig(c)',
                                        dict(housing=h, faceplate=f, screen=s, theme=t))
                        with open(os.path.join(OUT, f'h-{h}_f-{f}_{s}_{t}.jpg'), 'wb') as fh:
                            fh.write(base64.b64decode(d.split(',')[1]))
                        n += 1
        b.close()
finally:
    srv.terminate()
print('rendered', n)
