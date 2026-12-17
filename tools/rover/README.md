# Moon Rover (LRO Lunar Explorer)

Open-world Moon game at `/rover/`: fly an Apollo lunar module over real NASA terrain, drive the rover, dock with Columbia, and hunt for hidden finds.

Everything the page serves lives in `static/rover/`. There is no bundler: the browser loads the ES modules directly, so you edit a file, refresh, and you're done. Because the page uses ES modules it needs a web server (`hugo server`); opening `index.html` straight from disk won't work.

## Files

| File | What it is |
| --- | --- |
| `static/rover/index.html` | Page markup: HUD, menus, modals |
| `static/rover/css/game.css` | Hand-written game styles (HUD panels, buttons, phone layout) |
| `static/rover/css/tailwind.css` | Generated Tailwind utilities. Don't edit; run `npm run rover:css` |
| `static/rover/vendor/` | Three.js r187 and r128 (ES module builds, minified) and geotiff.js. Re-download with `npm run rover:vendor` |
| `static/rover/textures.json` + maps | NASA Moon color and 16-bit elevation maps the game loads on startup, plus optional NASA Earth maps (`earth` entry) |
| `tools/rover/make-textures.py` | Rebuilds the web maps from the NASA TIFFs (`python tools/rover/make-textures.py`, needs numpy + Pillow) |
| `tools/rover/build-css.mjs` | Builds `tailwind.css` from the classes used in the HTML and JS |
| `tools/rover/fetch-vendor.mjs` | Downloads the libraries into `vendor/` |

## Code: `static/rover/js/`

One module per part of the game. Each module imports exactly what it uses, so the imports at the top of a file show what it depends on, including `import * as THREE from 'three'` (resolved by the import map in `index.html`).

| Module | Contents |
| --- | --- |
| `main.js` | Animation loop and startup (`window.onload`) |
| `three-compat.js` | Keeps colours and lighting the same on old and new Three.js |
| `constants.js` | Moon size, gravity, real landing sites and landmarks |
| `state.js` | Game state objects: `gameState`, `lander`, `rover`, `keys`, camera state, seismic events |
| `audio.js` | Generated sound effects and soundtrack (Web Audio, no files) |
| `coords.js` | Latitude/longitude math, terrain height and collision against the Moon mesh |
| `procedural-moon.js` | Fallback color and elevation maps when the NASA maps aren't loaded |
| `nasa-maps.js` | Loading NASA maps: `textures.json` on startup, dropped `.tif`/`.jpg` files |
| `scene.js` | Three.js scene: Moon, Earth, Sun, lander, rover, Columbia, particles |
| `modes.js` | Warping to sites, deploying and boarding the rover, autopilot helpers |
| `lander.js` | Lander flight: orbital physics, attitude, landing and tipping |
| `rover.js` | Rover driving, jumps, stunts and tumbling |
| `camera.js` | Chase cameras and the orbital view |
| `scan.js` | Lidar scan and landmark discovery |
| `hud.js` | Telemetry, toasts and the mission sites list |
| `input.js` | Keyboard, mouse, touch and drag-and-drop |
| `challenges.js` | Orbit predictor ring, Hadley Rille Run, South Pole Ice |
| `apollo-ops.js` | Ascent stage separation, crashes, rendezvous and docking with Columbia, ALSEP stations, LOLA overlays |
| `context-ui.js` | Context-aware controls: shows only the buttons that matter right now |
| `save.js` | Progress saving (browser `localStorage`, versioned) |
| `finds.js` | Hidden finds, Ping, and the Field Journal |
| `apollo11.js` | Retro hold, surface temperature and solar battery, the "30 Seconds of Fuel" challenge |
| `radio.js` | Mission Control radio: Quindar tones, static and subtitles (recorded clips optional) |
| `tutorial.js` | Guided first mission for new players (land → rover → Ping → first find); skippable, replay from the menu |
| `earth.js` | Return to Earth: once docked with Columbia, Trans-Earth injection burn, coast, re-entry corridor, splashdown |
| `astro.js` | Astronaut on foot (EVA): step out of the rover (V), walk/run, jetpack (SPACE), board again; human-scale readouts (`ASTRO_M_PER_UNIT`); counts for finds, scans and challenge checkpoints |
| `vr.js` | WebXR headset mode (Meta Quest browser): "Play in VR" / menu "Enter VR", levelled camera rig, Quest controllers mapped to keys. `?vrpreview` shows the VR view on a normal screen; `?vrscale=0.035` sets game units per real metre |

## Three.js version

The game runs on Three.js r187. The original r128 is kept next to it so the upgrade can be undone:

- **Compare:** open `/rover/?three=128` for the old version, `/rover/` for the new one.
- **Roll back for everyone:** in `static/rover/index.html`, change `THREE_DEFAULT = '187'` to `'128'`.
- `js/three-compat.js` undoes the r152 colour-management and r155 physical-lighting changes so both versions look alike. Code that creates lights or colour textures should go through its helpers (`directionalLight`, `ambientLight`, `pointLight`, `setSRGB`).

## Mission Control radio

Houston's calls show as subtitles, opened and closed by Quindar beeps over light static. There is no computer voice. Players can turn the radio on or off under Menu → Mission Control radio.

Every call has an id (`landing`, `a11Down`, `find.luna9`, `scan.tycho`, …). To play a real recording for a call:

1. In the browser console on `/rover/`, run `lroRadioLines()` to list every id and its text.
2. Save the clip as `static/rover/audio/radio/<id>.mp3` (for example `a11Down.mp3` for "We copy you on the ground…").
3. List the ids that have clips in `static/rover/audio/radio/manifest.json`: `{ "files": ["a11Down", "landing"] }`

Calls with a clip play it while the subtitle shows; calls without one show the subtitle alone. `{cs}` in a line is the callsign (Eagle, or Rover when driving).

## Realistic mode (Land Eagle)

`/rover/realistic/` is a separate page: Apollo 11's landing at true scale (metres, real lunar gravity, real LM mass, engine and fuel). The Explore start screen links to it with the **Explore | Realistic** switch; that switch is the only change to Explore, and the Realistic page never loads `static/rover/js/`.

| File | What it is |
| --- | --- |
| `realistic/index.html`, `realistic/realistic.css` | Page, instrument panel, start and result cards (hand-written CSS, no Tailwind) |
| `realistic/js/terrain.js` | Ground around Tranquility Base: West Crater, Little West, boulder field, cratered mare. A stand-in modelled on the real site, not a measured height map |
| `realistic/js/sim.js` | Flight model (no Three.js, runs in Node): P64 approach guidance, P66 rate-of-descent mode, fuel, low-level light and Bingo, 1201/1202 alarms, touchdown limits (10 ft/s down, 4 ft/s sideways, 12°) |
| `realistic/js/world.js` | 3D view: six nested 256×256 ground grids (0.5 m to 512 m spacing) with low-Sun shadows, boulders, Earth, dust, explosion, chase and window cameras |
| `realistic/js/ground-worker.js` | Background worker that builds ground grids (heights, colours, shadows, normals) and boulder lists, so the page doesn't stutter. Uses `heightGrid()` in terrain.js, which looks craters up once per grid |
| `realistic/js/lm.js` | Eagle at real size |
| `realistic/js/panel.js` | FDAI, X-pointer, altitude/rate tapes, DSKY (Noun 64/60), propellant gauge, caution lights, clock |
| `realistic/js/radio.js` | Transcript lines and Aldrin-style readouts as subtitles; generated sounds |
| `realistic/assets/lm.glb` | NASA 3D Resources' Apollo Lunar Module (Draco-compressed, no copyright), scaled in `lm.js` to real size; the simple built-in model is the fallback |
| `realistic/vendor/` | Three.js r187 GLTFLoader, DRACOLoader and the Draco decoder (MIT) |
| `realistic/audio/*.mp3` | Real Apollo 11 voices, cut from NASA's air-to-ground recording by `tools/rover/cut_radio_clips.py` (start/end times are in the script; adjust and re-run if a clip is off) |
| `realistic/js/main.js` | Loop, keys, checkpoint (460 ft, unlocked once reached; `localStorage` key `lro_realistic_checkpoint_v1`), results |

Imports carry `?v=YYYYMMDDx` cache-bust tags: bump all of them together (index.html and every import in `realistic/js/`). Flight-model tests: `npm run test:rover`. `window.__eagle` is a test hook.

## Commands

```sh
npm run rover:vendor   # once: download Three.js and geotiff.js into static/rover/vendor/
npm run rover:css      # after adding or changing Tailwind classes
```

`rover:css` needs the build tools installed once (they aren't saved to package.json):

```sh
npm i --no-save tailwindcss@4 esbuild
```

The generated CSS is committed, so the site build (`hugo --gc --minify`) doesn't need Node.

## Credits

Maps: NASA Scientific Visualization Studio (SVS 4720), LROC/ASU, LOLA/GSFC.

## VR (Meta Quest)

Open `/rover/` in the Quest browser and tap **Play in VR** (start screen) or **Enter VR** (menu). Buttons only appear on WebXR headsets.

| Controller | Does |
|---|---|
| Left stick | Fly / drive (WASD) |
| Right stick | Yaw left/right; pull down = descend while hovering |
| Right trigger | Engine (SPACE) / rover brake |
| Left trigger | Climb / boost (SHIFT) / rover turbo |
| A | The main on-screen action (same as the big prompt button) |
| B | The first secondary action |
| X | Ping |
| Y | Hover assist on/off |

The HTML HUD can't render inside VR. Camera shake is off in VR. The view stays level with the horizon; look around with your head.
