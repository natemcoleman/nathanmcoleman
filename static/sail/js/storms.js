// Storms on the real-world voyages (Nathan, Dec 2026).
//
// A storm is a circle of gale about 1.6° across its half-width that drifts over the ship. Inside it
// the sky is overcast (no sights), the wind blows hard and turns around the centre, and the sea sets
// the ship bodily downwind, which dead reckoning can't see. So your position and your charting
// drift until the storm passes and you take a sight again.
//
// Where: storms come by region (not by season), at rates loosely after the real ones:
// gales in the Roaring Forties and Furious Fifties, worst off Cape Horn; winter gales in the North
// Atlantic; hurricanes, typhoons and cyclones in the tropical belts. Never two at once, never in the
// first hours of a voyage, and always a long quiet spell after one, so it stays a story beat and not
// a punishment.

const DEG = Math.PI / 180;

// Chance of a storm starting near you, per sim hour
const REGIONS = [
  { name: 'Cape Horn', kind: 'gale', rate: 0.05, test: (lat, lon) => lat < -53 && lat > -62 && lon > 280 && lon < 300 },
  { name: 'the Cape of Good Hope', kind: 'gale', rate: 0.035, test: (lat, lon) => lat < -32 && lat > -44 && lon > 12 && lon < 32 },
  { name: 'the Roaring Forties', kind: 'gale', rate: 0.025, test: (lat) => lat < -40 && lat > -65 },
  { name: 'the North Atlantic', kind: 'gale', rate: 0.018, test: (lat, lon) => lat > 44 && lat < 66 && lon > 300 && lon < 365 },
  { name: 'the hurricane belt', kind: 'hurricane', rate: 0.01, test: (lat, lon) => lat > 10 && lat < 32 && lon > 275 && lon < 340 },
  { name: 'the typhoon belt', kind: 'typhoon', rate: 0.01, test: (lat, lon) => lat > 8 && lat < 32 && lon > 115 && lon < 165 },
  { name: 'the eastern Pacific', kind: 'hurricane', rate: 0.006, test: (lat, lon) => lat > 9 && lat < 22 && lon > 240 && lon < 268 },
  { name: 'the South Seas', kind: 'cyclone', rate: 0.008, test: (lat, lon) => lat < -9 && lat > -26 && lon > 145 && lon < 205 },
  // Indian Ocean cyclones off Mauritius and Madagascar and in the Bay of Bengal
  { name: 'the southern Indian Ocean', kind: 'cyclone', rate: 0.009, test: (lat, lon) => lat < -8 && lat > -26 && lon > 42 && lon < 118 },
  { name: 'the Bay of Bengal', kind: 'cyclone', rate: 0.008, test: (lat, lon) => lat > 8 && lat < 23 && lon > 80 && lon < 98 },
  { name: 'the Arabian Sea', kind: 'cyclone', rate: 0.005, test: (lat, lon) => lat > 8 && lat < 24 && lon > 55 && lon < 76 },
];
// Region tests use the map's own longitudes (5° E round to 365° E)
const mapLon = (lon) => ((((lon - 5) % 360) + 360) % 360) + 5;

export const STORM_NAMES = { gale: 'gale', hurricane: 'hurricane', typhoon: 'typhoon', cyclone: 'cyclone' };

export function createStorms() {
  let storm = null;          // { lat, lon, r, vLat, vLon, age, life, kind, region }
  let quietHours = 8;        // no storm for the first hours of a voyage
  let rollAccum = 0;
  let wasOver = false, warned = false;
  let rng = Math.random;

  function regionAt(lat, lon) { const L = mapLon(lon); return REGIONS.find((r) => r.test(lat, L)) || null; }

  function envelope(s) {
    // Builds over the first 15% of its life, eases over the last 25%
    const t = s.age / s.life;
    return Math.max(0, Math.min(1, t / 0.15, (1 - t) / 0.25));
  }

  function spawn(lat, lon, reg) {
    const tropical = reg.kind !== 'gale';
    const r = tropical ? 1.3 : 1.7;
    // Gales come out of the west on the westerlies; tropical storms track west (and poleward)
    const speed = 0.22; // degrees per sim hour
    const dirLon = tropical ? -1 : 1;
    const poleward = tropical ? (lat >= 0 ? 0.35 : -0.35) : 0;
    const cos = Math.max(0.25, Math.cos(lat * DEG));
    const vLon = (dirLon * speed) / cos, vLat = poleward * speed;
    // Start it upwind, so it arrives in a few hours and passes over the ship
    const lead = r + 0.8 + rng() * 0.8;
    const side = (rng() - 0.5) * r * 0.8; // not always dead centre
    storm = {
      lat: lat - vLat * (lead / speed) + side, lon: lon - dirLon * lead / cos, r, vLat, vLon,
      age: 0, life: (2 * lead + 2 * r) / speed, kind: reg.kind, region: reg.name,
    };
    warned = false;
  }

  function field(lat, lon) {
    if (!storm) return null;
    const cos = Math.cos(lat * DEG);
    const dy = lat - storm.lat, dx = (lon - storm.lon) * cos;
    const d = Math.hypot(dx, dy);
    if (d >= storm.r) return null;
    const core = 1 - d / storm.r;
    const s = Math.min(1, core * 1.6) * envelope(storm);
    if (s <= 0) return null;
    const b = Math.atan2(dx, dy); // bearing from the centre to here
    // Turns anticlockwise in the north, clockwise in the south, curling in toward the centre
    const dirTo = storm.lat >= 0 ? b - Math.PI / 2 - 0.35 : b + Math.PI / 2 + 0.35;
    const strong = storm.kind === 'gale' ? 1 : 1.25;
    return { s, dirTo, knots: 26 * strong, setKnots: 1.6 * strong };
  }

  return {
    field,
    reset() { storm = null; quietHours = 8; rollAccum = 0; wasOver = false; warned = false; },
    // The cloud over the ship, 0..1 (the sky is hidden once it passes 0.5)
    overcastAt(lat, lon) {
      if (!storm) return 0;
      const cos = Math.cos(lat * DEG);
      const d = Math.hypot(lat - storm.lat, (lon - storm.lon) * cos);
      const edge = storm.r * 1.15;
      if (d >= edge) return 0;
      return Math.min(1, ((edge - d) / (storm.r * 0.3)) * Math.min(1, envelope(storm) * 3));
    },
    isOver(lat, lon) { return this.overcastAt(lat, lon) >= 0.5; },
    current: () => storm,
    // dtSim in seconds. Returns 'warn' | 'start' | 'clear' | null for the game to show.
    update(dtSim, lat, lon, allowed) {
      const h = dtSim / 3600;
      let ev = null;
      if (storm) {
        storm.age += h;
        storm.lat += storm.vLat * h;
        storm.lon += storm.vLon * h;
        if (storm.age >= storm.life) { storm = null; quietHours = 30; }
      } else if (allowed) {
        quietHours -= h;
        rollAccum += h;
        if (quietHours <= 0 && rollAccum >= 1) {
          const reg = regionAt(lat, lon);
          const n = Math.floor(rollAccum);
          rollAccum -= n;
          if (reg && rng() < 1 - Math.pow(1 - reg.rate, n)) spawn(lat, lon, reg);
        }
      }
      if (storm && !warned && allowed) {
        const cos = Math.cos(lat * DEG);
        const d = Math.hypot(lat - storm.lat, (lon - storm.lon) * cos);
        if (d < storm.r * 1.15 + 0.5) { warned = true; ev = 'warn'; }
      }
      const over = allowed && this.isOver(lat, lon);
      if (over && !wasOver) ev = 'start';
      if (!over && wasOver) ev = 'clear';
      wasOver = over;
      return ev;
    },
    kindName: () => (storm ? STORM_NAMES[storm.kind] : 'storm'),
    regionName: () => (storm ? storm.region : ''),
    // For tests: start one right here
    forceHere(lat, lon, kind = 'gale') {
      const reg = REGIONS.find((r) => r.kind === kind) || REGIONS[1];
      spawn(lat, lon, reg);
      storm.lon = lon; storm.lat = lat; storm.age = storm.life * 0.3;
    },
    getState: () => ({ storm, quietHours }),
    loadState(d) { if (d) { storm = d.storm || null; quietHours = d.quietHours ?? 8; wasOver = false; warned = !!storm; } },
  };
}
