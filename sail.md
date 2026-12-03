# Meridian: Age of Sail — Technical Specification & Development Roadmap

## 1. Project Overview & Design Pillars
**Meridian** is an educational, interactive 3D seafaring navigation game built as a zero-framework static web application (Three.js r187 + vanilla ES modules + custom matte navy/brass/parchment CSS). Inspired by Captain James Cook's Pacific voyages, it teaches real historical navigation principles—dead reckoning, celestial latitude/longitude fixes, running coastal surveys, and lead-line soundings—through tactile, accessible gameplay loops.

### Core Design Pillars
1. **Arcade-Friendly Sailing (V1):** Forgiving point-of-sail physics (`W`/`S` sail states: `FURLED`, `REEFED`, `FULL`; `A`/`D` helm). A clear wind-rose indicates wind direction and a gentle "no-go zone" upwind. *(Note: An opt-in **Advanced Realism Mode** with manual yardarm trim, tacking/jibing momentum, hull heel, and leeway is planned for the backlog.)*
2. **Pure Navigation Stakes (V1):** The core challenge is charting unknown waters and not getting lost. Hidden regional ocean currents slowly push the vessel off course, causing Dead Reckoning to drift and giving celestial fixes real purpose. *(Note: Expedition survival stakes—water, provisions, scurvy/morale, and hull reef damage—are planned for a later milestone.)*
3. **Scaffolded Learning Curve (Manual → Automated):** The first two times a player uses a new plotting instrument (e.g., latitude lines, triangulation bearings), the Chart Table opens and requires them to place the line manually on the parchment with visual math explanations. After two manual plots, an **Auto-Plot** button unlocks to prevent tedious repetition while still displaying the mathematical reduction.
4. **Ship-Centered Coordinate System:** To prevent WebGL floating-point precision jitter across ocean scales, the player's ship remains near `(0, 0, 0)` in Three.js world space while the ocean wave shader, islands, and celestial dome update dynamically from the ship's true geographic `(lat, lon)` and simulation clock (`gmtHours`).
5. **Desktop-First with Responsive Touch Support:** Designed primarily for keyboard + mouse, while preserving a responsive HUD, safe-area insets, and a floating left-thumb touch joystick (`body.touch-ui`).

---

## 2. Repository & File Structure

The project lives in `static/sail/` (alongside `static/rover/` in a Hugo site, or standalone via any static HTTP server), with build/vendor utilities in `tools/sail/`.

```text
repo-root/
├── tools/
│   └── sail/
│       └── fetch-vendor.mjs         # Downloads Three.js r187 + GLTFLoader + BufferGeometryUtils
└── static/
    └── sail/
        ├── index.html               # App shell, HUD, Sextant SVG reticle, Chart modal, Menu
        ├── css/
        │   └── game.css             # Matte navy/brass/parchment theme, responsive & touch layout
        ├── vendor/
        │   └── three-r187/          # Vendored Three.js ES modules (via importmap)
        │       ├── three.module.js
        │       ├── three.core.js
        │       └── addons/
        │           ├── loaders/GLTFLoader.js
        │           └── utils/BufferGeometryUtils.js
        ├── assets/
        │   └── models/              # Curated Kenney Pirate Kit .glb files (embedded colormap)
        │       ├── ship-small.glb
        │       ├── ship-medium.glb
        │       ├── ship-large.glb
        │       ├── boat-row-small.glb
        │       ├── structure-platform-dock.glb
        │       ├── structure.glb
        │       ├── tower-complete-large.glb
        │       ├── tower-watch.glb
        │       ├── flag-high-pennant.glb
        │       ├── palm-bend.glb
        │       ├── palm-straight.glb
        │       ├── rocks-a.glb
        │       ├── rocks-sand-a.glb
        │       └── ship-wreck.glb
        └── js/
            ├── main.js              # Boot, requestAnimationFrame loop, camera, input, tutorial, save/load
            ├── world.js             # 1/20th scale theater, islands, winds, currents, Fog of War, GLB loader
            ├── ocean.js             # Custom GLSL wave shader + matching CPU wave height/slope sampler
            ├── sky.js               # Accurate rotating celestial dome (Sun, stars, lighting, day/night)
            ├── ship.js              # Arcade sailing physics, buoyancy/rocking, Dead Reckoning tracker
            ├── sextant.js           # First-person sextant overlay, brace stamina mechanic, sight math
            ├── chart.js             # 2D HTML5 Canvas interactive parchment chart & manual ruler plotting
            ├── spyglass.js          # [MILESTONE 2] First-person spyglass, compass bearings & triangulation
            ├── journal.js           # [MILESTONE 2] Captain's Log / Field Journal modal & discovery entries
            └── challenges.js        # [MILESTONE 4] Historical scenario missions & medal scoring
```

### Key Technical Conventions
* **World Scale:** 1/20th scale Earth (`METERS_PER_DEG = 5566` meters per degree of latitude; 1 knot visual speed = `1.9` m/s).
* **Coordinate Mapping:** Geographic `(lat, lon)` maps to Three.js `(X, Z)` where `+X = East` and `-Z = North` (`dx = (lon - refLon) * METERS_PER_DEG * cos(refLat)`, `dz = -(lat - refLat) * METERS_PER_DEG`).
* **Asset Fallbacks:** `loadKenneyModel(name, targetHeight)` in `world.js` caches `.glb` loads via `GLTFLoader` and returns `null` if a file is missing so callers gracefully render procedural Three.js primitive fallbacks.
* **Persistence:** Saved automatically to `localStorage` under `meridian_sail_m1_v1` (increment version key when schema changes).

---

## 3. Milestones Overview

| Milestone | Theme | Core Deliverables | Status |
| :--- | :--- | :--- | :--- |
| **Milestone 1** | **Playable Vertical Slice (Latitude & DR)** | 3D rocking ocean shader + CPU buoyancy, rotating equinox sky dome, starter ship (`ship-small.glb`), arcade wind/sailing, time warp (`1×`–`300×`), Dead Reckoning drift vs. hidden currents, first-person Sextant with `Space` brace mechanic, manual → auto latitude plotting, interactive parchment Chart Table with Fog of War, 3-step guided tutorial. | **Complete** |
| **Milestone 2** | **Coastal Charting & Captain's Log** | First-person Spyglass & Bearing Compass, two-point triangulation to ink coastlines onto the parchment chart, Lead Line depth soundings & reef hazard overlay, Captain's Log (`J`) Field Journal with historical & natural history entries. | **Next** |
| **Milestone 3** | **Longitude, Stars & Ship Progression** | Marine Chronometer (GMT vs. local noon math: $1\text{ hr} = 15^\circ$ longitude) for 2D lat/lon fixes, nighttime star sights (Southern Cross / Polaris), 4-tier ship progression (`boat-row-small` → `ship-small` → `ship-medium` → `ship-large`) with distinct stats and instruments. | **Planned** |
| **Milestone 4** | **Historical Scenarios & Realism** | Standalone Cook scenarios (*Transit of Venus*, *Great Barrier Reef Escape*, *Cape Horn Gale*) with bronze/silver/gold medals, optional Advanced Sailing Mode (yardarm trim & tacking), optional Expedition Supplies mode, real-world Earth coastline/bathymetry texture pipeline. | **Planned** |

---

## 4. Detailed Specification for Next Features

### Feature Set A: Milestone 2 — Coastal Charting, Soundings & Captain's Log

#### 1. Spyglass & Running Survey Triangulation (`js/spyglass.js`)
* **Historical Principle:** Captain Cook charted thousands of miles of coastline (Newfoundland, New Zealand, eastern Australia) using a *running survey*—sailing parallel to shore and taking magnetic compass bearings to prominent landmarks (headlands, peaks, towers) from two or more known ship positions. Where two bearing rays intersect, the landmark's true position is fixed.
* **Controls & UX:**
  * Press `Q` (or click the **Spyglass** HUD button) to enter a zoomed circular brass spyglass view (`FOV` narrowed from `56°` to `22°`).
  * Mouse movement or `A`/`D` pans the spyglass horizontally; a compass azimuth tape along the top shows exact magnetic bearing (`000°`–`359°`).
  * Each island has 2–3 named **Survey Landmarks** (e.g., *South Headland*, *Volcanic Peak*, *Wreck Point*) rendered with subtle glints when within `3,200 m`.
  * Clicking or pressing `Enter` when a landmark is centered logs a **Bearing Ray** (`{ originLat, originLon, bearingDeg, landmarkId, timestamp }`) onto the Chart Table.
* **Triangulation Resolution:**
  * Once a player logs **two bearing rays** to the same landmark separated by at least `15°` of angular parallax, the rays intersect on the Chart Table.
  * When all landmarks of an island are triangulated, the island's true coastline silhouette inks permanently onto the parchment chart in crisp dark sepia (replacing the rough dashed discovery circle), awarding a **Charted Island** completion entry.
  * Follow the **Manual → Auto** rule: for the first 2 triangulations, let the player click the intersection point on the Chart Table; unlock **Auto-Intersect** afterward.

#### 2. Lead Line Soundings & Reef Overlay (`js/world.js`, `js/chart.js`)
* **Historical Principle:** In shallow or uncharted waters, a leadsman heaved a tallow-armed lead weight on a marked line (`by the mark, twain!`) to measure water depth and check seabed composition before running aground.
* **Mechanics:**
  * Add shallow **Shoals & Coral Reefs** around islands (using Kenney `rocks-a`, `rocks-b`, `rocks-sand-a` meshes) defined by a continuous bathymetry function `getDepthMeters(lat, lon)` (deep ocean `> 100 m`, coastal shelf `15–40 m`, dangerous reef `< 5 m`).
  * Pressing `L` (or clicking **Cast Lead**) drops a sounding line when moving `< 6 knots`, displaying depth in **fathoms** ($1\text{ fathom} = 6\text{ ft} \approx 1.83\text{ m}$) and logging a numeric sounding point directly onto the parchment chart.
  * Add a toggleable **Soundings & Hazards** layer on the Chart Table (analogous to the LOLA Slope Hazard overlay in *Lunar Explorer*), color-coding charted depths from safe blue (`> 10 fathoms`) to shoal amber (`3–10 fathoms`) and reef red (`< 3 fathoms`).

#### 3. Captain's Log / Field Journal (`js/journal.js`)
* **UX & Architecture:** Triggered via `J` or a top-right **Log** button; modeled on *Lunar Explorer*'s Field Journal modal with category tabs (`All`, `Islands & Coasts`, `Navigation Principles`, `Natural History`, `Landmarks`).
* **Content Structure:**
  * **Navigation Principles:** Automatically unlocked as the player performs each technique (*Dead Reckoning*, *Meridian Altitude / Latitude*, *Two-Point Triangulation*, *Fathom Soundings*), explaining the real-world math and Cook's historical context.
  * **Natural History & Landmarks:** Observing wildlife/flora near islands through the spyglass or discovering `ship-wreck.glb` unlocks illustrated log entries (a nod to botanist Joseph Banks aboard *HMS Endeavour*).

---

### Feature Set B: Milestone 3 — Longitude, Star Sights & Ship Progression

#### 1. Marine Chronometer & Longitude (`js/sextant.js`, `js/sky.js`)
* **Historical Principle:** Earth rotates $360^\circ$ in $24\text{ hours}$, or **$15^\circ$ per hour** ($1^\circ$ every $4\text{ minutes}$). Comparing local solar noon (`12:00` local apparent time) against an accurate clock set to Greenwich Mean Time (`GMT`) reveals exact longitude:
  $$\text{Longitude} = (\text{Local Time} - \text{GMT}) \times 15^\circ$$
* **Gameplay Implementation:**
  * Before unlocking the Chronometer, the player's ship carries a **Sandglass** that drifts randomly by `±15–40 minutes` per day, demonstrating why 18th-century sailors could not trust clock-based longitude and had to "run down the latitude."
  * Once the **Marine Chronometer** is unlocked (Tier 3/4), taking a noon sight compares local noon to exact GMT, displays the step-by-step time-to-degrees formula, and plots a **vertical Longitude Line** on the Chart Table.
  * Where the vertical Longitude Line crosses the horizontal Latitude Line, a **2D Celestial Fix (`✕`)** snaps into place, resetting Dead Reckoning error (`drLat = trueLat`, `drLon = trueLon`, `drUncertaintyDeg = 0.02`).

#### 2. Nighttime Star Sights (`js/sextant.js`, `js/sky.js`)
* **Mechanics:** At night (when `sun.dir.y < -0.08` and stars fade in), raising the Sextant switches to **Star Sight Mode**.
* **Southern vs. Northern Hemisphere:**
  * In the Southern Theater, players sight **Acrux** (bottom star of the Southern Cross / Crux) or **Canopus** using its known declination ($\delta$) from an onboard **Nautical Almanac** panel:
    $$\text{Latitude} = 90^\circ - \text{Star Altitude} + \text{Declination}$$
  * Allows fixing latitude at night without waiting for solar noon.

#### 3. Four-Tier Ship Progression (`js/ship.js`, `assets/models/`)
Players unlock larger vessels at Port Endeavour by charting islands and completing surveys:
1. **Tier 1 — Ship's Cutter (`boat-row-small.glb`):** Coastal tutorial craft; fast turning, shallow draft (can cross reefs), slow in open ocean (`max ~5 kt`), carries Compass + Lead Line.
2. **Tier 2 — Coastal Survey Schooner (`ship-small.glb`):** Agile fore-and-aft rigged explorer (`max ~8.5 kt`); adds Sextant + Spyglass + Time Warp.
3. **Tier 3 — Ocean Bark (`ship-medium.glb`):** Sturdy *Endeavour*-style collier (`max ~10.5 kt`); higher crow's-nest lookout radius (`0.85°` Fog of War reveal), adds Nautical Almanac for night star sights.
4. **Tier 4 — Resolution-Class Explorer (`ship-large.glb`):** Flagship explorer (`max ~12.5 kt`); smoother hull stability in heavy swells (less sextant sway), carries the **Marine Chronometer** for exact longitude fixes.

---

### Feature Set C: Milestone 4 — Historical Scenarios & Backlog Modes

* **Historical Challenge Scenarios (`js/challenges.js`):**
  1. *Transit of Venus (1769):* Navigate across the South Pacific to locate Tahiti before the astronomical transit window closes.
  2. *Endeavour on the Reef (1770):* Navigate a narrow, fog-shrouded coral labyrinth using only the Lead Line and Spyglass bearings without running aground.
  3. *Gale off Cape Horn:* Survive storm swells and heavy current drift, taking a braced sextant sight during a brief cloud break to find safe harbor.
* **Backlog Toggle — Advanced Sailing Mode:** Adds manual yardarm angle control (`Z`/`C` to brace yards), wind leeway push, hull heeling angle affecting speed, and tacking momentum through the wind eye.
* **Backlog Toggle — Expedition Supplies:** Adds Fresh Water, Hardtack/Provisions, and Citrus/Sauerkraut stores that deplete during time warp and replenish at charted ports or lush islands.
* **Real-World Earth Pipeline (`tools/sail/make-ocean-textures.py`):** Offline Python script (modeled on `tools/rover/make-textures.py`) to downsample NASA Blue Marble / ETOPO bathymetry into regional heightmaps and coastline masks for real-world Pacific theaters.

---

## 5. Instructions for the Next AI Agent

When starting work on **Milestone 2**, follow these guidelines:
1. **Read existing files first:** Inspect `static/sail/index.html`, `static/sail/css/game.css`, and `static/sail/js/{main,world,ship,sextant,chart}.js` before modifying them so all DOM IDs, CSS variables (`--gold`, `--sage`, `--sky`, `--panel`), and module exports remain consistent.
2. **Maintain zero build-step JS:** Keep all JavaScript in native ES modules under `static/sail/js/` using the Three.js import map in `index.html`.
3. **Preserve fallbacks & responsiveness:** Every new Kenney `.glb` reference must pass through `loadKenneyModel()` with a procedural fallback, and all new HUD overlays must support both desktop shortcuts and touch screens (`body.touch-ui`).
4. **Incremental implementation order for Milestone 2:**
   * Step 1: Add landmark definitions and bathymetry (`getDepthMeters`) to `world.js`.
   * Step 2: Build `spyglass.js` (first-person spyglass zoom, azimuth readout, landmark sighting) and connect bearing rays + triangulation to `chart.js`.
   * Step 3: Add Lead Line soundings (`L` key / HUD button) and the Chart Table `Soundings & Hazards` overlay.
   * Step 4: Build `journal.js` (Captain's Log modal) and wire automatic entry unlocks to navigation milestones.
```

You can download `MERIDIAN_SPEC.md` directly from the document editor on the right and share it with your next AI agent to kick off Milestone 2!