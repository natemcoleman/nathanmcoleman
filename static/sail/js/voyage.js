// Captain Cook's Pacific Voyage: one continuous real-world theater covering the whole Pacific.
// Longitudes are continuous degrees East (0–360), so 210° E = 150° W. This keeps the
// 180° meridian from splitting the map and matches the sextant's chronometer longitude.

// One real-world map shared by every mission: the whole Pacific plus South America's Atlantic coast.
export const PACIFIC_MAP = {
  minLat: -58.0, maxLat: 60.0,
  minLon: 110.0, maxLon: 325.0,
  fogCellDeg: 0.25,
};

export const PACIFIC_THEATER = {
  ...PACIFIC_MAP,
  id: 'pacific-cook',
  missionId: 'cook',
  title: "Captain Cook's Pacific (1769–1779)",
  // East of Tahiti, approaching from the Tuamotus as Endeavour did in April 1769
  startLat: -17.15, startLon: 212.40,
  startHeading: 4.55, // ≈ 260°, toward Tahiti

  startDayOfYear: 103, // 13 April 1769
};

// Cook's historical landfalls, in voyage order. `clue` is what the Admiralty / Royal Society
// orders tell the player before they find it; `notes` is the Captain's Log entry once found.
export const LANDFALLS = [
  { id: 'point-venus', name: 'Point Venus, Tahiti', lat: -17.49, lon: 210.51, voyage: 1, year: 1769,
    clue: 'Matavai Bay, Tahiti. Set up the observatory for the Transit of Venus (3 June 1769).',
    notes: 'Cook, Green and Solander timed the Transit of Venus from a fort on Point Venus. Their measurements were meant to fix the distance from the Earth to the Sun.' },
  { id: 'raiatea', name: 'Raiatea & Huahine', lat: -16.80, lon: 208.55, voyage: 1, year: 1769,
    clue: 'The Society Islands lie ~2° west-northwest of Tahiti. Tupaia offers to pilot you there.',
    notes: 'Guided by the Raiatean navigator Tupaia, Cook charted the leeward Society Islands and named the group after the Royal Society.' },
  { id: 'poverty-bay', name: "Poverty Bay (Young Nick's Head)", lat: -38.75, lon: 177.97, voyage: 1, year: 1769,
    clue: 'Sail southwest to find the "Great Southern Continent". Land was sighted near 38.7° S, 178° E.',
    notes: "Ship's boy Nicholas Young first sighted New Zealand on 6 October 1769. Cook named the headland Young Nick's Head." },
  { id: 'ship-cove', name: 'Ship Cove, Queen Charlotte Sound', lat: -41.10, lon: 174.24, voyage: 1, year: 1770,
    clue: 'Circumnavigate the North Island and find the strait between the two islands (~41° S, 174° E).',
    notes: "Cook's favourite anchorage in New Zealand. From the hills here he saw the strait that now bears his name, proving New Zealand was two islands." },
  { id: 'botany-bay', name: 'Botany Bay', lat: -34.00, lon: 151.22, voyage: 1, year: 1770,
    clue: 'Sail west across the Tasman Sea to the unknown east coast of New Holland (~34° S).',
    notes: 'Named for the many new plants Banks and Solander collected. Cook then ran north along 2,000 miles of uncharted coast.' },
  { id: 'endeavour-reef', name: 'Endeavour Reef', lat: -15.78, lon: 145.57, voyage: 1, year: 1770,
    clue: 'Follow the coast north inside the Great Barrier Reef. Cast the lead often near 15.8° S.',
    notes: 'On 11 June 1770 Endeavour struck the reef. The crew threw cannon overboard and fothered a sail over the hole to reach the Endeavour River.' },
  { id: 'possession-island', name: 'Possession Island', lat: -10.73, lon: 142.40, voyage: 1, year: 1770,
    clue: 'Find a passage between New Holland and New Guinea at the northern tip (~10.7° S).',
    notes: 'At the tip of Cape York Cook claimed the east coast for Britain, then sailed through Torres Strait to prove the passage existed.' },
  { id: 'tonga', name: 'Tongatapu (Friendly Isles)', lat: -21.15, lon: 184.80, voyage: 2, year: 1773,
    clue: 'Second voyage: run down the latitude of 21° S, east of the 180° meridian, to find the Friendly Isles.',
    notes: 'Cook was so well received that he named Tonga the Friendly Islands.' },
  { id: 'easter-island', name: 'Easter Island (Rapa Nui)', lat: -27.12, lon: 250.63, voyage: 2, year: 1774,
    clue: 'A lonely island near 27.1° S, 109.4° W. Without a chronometer, earlier navigators struggled to find it again.',
    notes: "Cook's men sketched the great moai. Kendall's K1 chronometer let Cook find this tiny speck of land on the first try." },
  { id: 'marquesas', name: 'Marquesas (Tahuata)', lat: -9.95, lon: 220.90, voyage: 2, year: 1774,
    clue: 'Mendaña\'s Marquesas lie near 10° S, 139° W. Fix their true position.',
    notes: 'Cook corrected the Spanish position of the Marquesas, which had been charted almost two centuries earlier.' },
  { id: 'tanna', name: 'Port Resolution, Tanna', lat: -19.53, lon: 169.50, voyage: 2, year: 1774,
    clue: 'The New Hebrides chain runs north–south near 169° E. Look for the glowing volcano on Tanna.',
    notes: 'Cook anchored beneath the active Mount Yasur volcano and charted the whole New Hebrides archipelago.' },
  { id: 'new-caledonia', name: 'Balade, New Caledonia', lat: -20.30, lon: 164.40, voyage: 2, year: 1774,
    clue: 'A large unknown island lies southwest of the New Hebrides (~20° S, 164° E).',
    notes: 'Cook named New Caledonia after the Scottish highlands its mountains reminded him of.' },
  { id: 'norfolk-island', name: 'Norfolk Island', lat: -29.03, lon: 167.95, voyage: 2, year: 1774,
    clue: 'A small uninhabited island lies on the way back to New Zealand (~29° S, 168° E).',
    notes: 'Cook reported the tall Norfolk Island pines and flax, which later made the island a naval supply base.' },
  { id: 'kauai', name: 'Waimea, Kauai', lat: 21.95, lon: 200.33, voyage: 3, year: 1778,
    clue: 'Third voyage: sailing north from Tahiti, unknown islands lie near 22° N, 160° W.',
    notes: 'In January 1778 Cook became the first known European to reach Hawaii. He named the group the Sandwich Islands.' },
  { id: 'nootka', name: 'Nootka Sound', lat: 49.60, lon: 233.40, voyage: 3, year: 1778,
    clue: 'Search the northwest coast of America for the Northwest Passage (~49.6° N, 126.6° W).',
    notes: 'Cook refitted at Nootka Sound and traded with the Mowachaht people before heading north toward the Bering Strait.' },
  { id: 'kealakekua', name: 'Kealakekua Bay, Hawaii', lat: 19.48, lon: 204.07, voyage: 3, year: 1779,
    clue: 'Return south to the Big Island of Hawaii (~19.5° N, 155.9° W).',
    notes: 'Cook was killed here on 14 February 1779. Clerke and King brought the ships home, completing the voyage.' },
];

// Coastline survey regions. A region is charted once enough of its coast cells
// have been lifted from the fog (by sailing close or by spyglass bearings).
export const SURVEY_REGIONS = [
  { id: 'society', name: 'Society Islands', minLat: -18.0, maxLat: -16.2, minLon: 207.6, maxLon: 211.0, need: 0.7 },
  { id: 'nz-north', name: 'New Zealand: North Island', minLat: -41.7, maxLat: -34.2, minLon: 172.4, maxLon: 178.8, need: 0.5 },
  { id: 'nz-south', name: 'New Zealand: South Island', minLat: -47.6, maxLat: -40.4, minLon: 166.2, maxLon: 174.6, need: 0.5 },
  { id: 'new-holland', name: 'East Coast of New Holland', minLat: -38.6, maxLat: -10.4, minLon: 142.2, maxLon: 154.2, need: 0.4 },
  { id: 'tonga', name: 'Friendly Isles (Tonga)', minLat: -22.0, maxLat: -18.0, minLon: 183.5, maxLon: 186.5, need: 0.55 },
  { id: 'new-hebrides', name: 'New Hebrides', minLat: -20.5, maxLat: -13.0, minLon: 166.0, maxLon: 170.5, need: 0.5 },
  { id: 'new-caledonia', name: 'New Caledonia', minLat: -23.0, maxLat: -19.5, minLon: 163.5, maxLon: 168.5, need: 0.5 },
  { id: 'hawaii', name: 'Sandwich Islands (Hawaii)', minLat: 18.8, maxLat: 22.4, minLon: 199.5, maxLon: 205.5, need: 0.55 },
  { id: 'nw-america', name: 'Northwest Coast of America', minLat: 44.0, maxLat: 56.0, minLon: 228.0, maxLon: 237.0, need: 0.35 },
];

// Francis Drake's raid up the Pacific coast of the Americas in the Golden Hind (1578–1579)
export const DRAKE_THEATER = {
  ...PACIFIC_MAP,
  id: 'pacific-drake',
  missionId: 'drake',
  title: 'Francis Drake: Coast of South America (1578–1579)',
  // Off Patagonia, sailing south for Port San Julián
  startLat: -47.6, startLon: 295.2,
  startHeading: 3.6, // ≈ 205°, south-southwest
  startDayOfYear: 170, // 19 June 1578
};

export const DRAKE_LANDFALLS = [
  { id: 'san-julian', name: 'Port San Julián, Patagonia', lat: -49.30, lon: 292.30, voyage: 1, year: 1578,
    clue: 'Find the sheltered Patagonian harbour Magellan used, near 49.3° S on the Atlantic coast.',
    notes: 'Drake wintered here in June 1578, tried and executed Thomas Doughty for mutiny, and renamed the Pelican the Golden Hind.' },
  { id: 'cape-virgins', name: 'Cape Virgins (Strait of Magellan)', lat: -52.33, lon: 291.65, voyage: 1, year: 1578,
    clue: 'Run south to the eastern mouth of the Strait of Magellan (~52.3° S, 68.4° W).',
    notes: 'The white cliffs that mark the Atlantic entrance of the Strait. Drake entered on 21 August 1578.' },
  { id: 'cape-pilar', name: 'Cape Pilar (Pacific exit)', lat: -52.72, lon: 285.32, voyage: 1, year: 1578,
    clue: 'Thread the Strait westward and reach the Pacific at Cape Pilar (~52.7° S, 74.7° W).',
    notes: 'Drake took only 16 days to pass the Strait, then a great storm scattered his fleet and drove the Golden Hind south.' },
  { id: 'cape-horn', name: 'Drake Passage (south of Tierra del Fuego)', lat: -56.00, lon: 292.70, voyage: 1, year: 1578,
    clue: 'Storm-driven south, Drake found open sea below Tierra del Fuego. Find its southern tip (~56° S, 67.3° W).',
    notes: 'Drake learned Tierra del Fuego was islands, not part of a southern continent. The sea there still bears his name.' },
  { id: 'mocha', name: 'Mocha Island', lat: -38.37, lon: 286.08, voyage: 1, year: 1578,
    clue: 'Sail north along the coast of Chile to an island near 38.4° S.',
    notes: 'Drake landed for water in November 1578 and was attacked by the Mapuche; he was wounded in the face by an arrow.' },
  { id: 'valparaiso', name: 'Valparaíso', lat: -33.03, lon: 288.37, voyage: 1, year: 1578,
    clue: 'A Spanish harbour lies near 33° S. A treasure ship rides at anchor.',
    notes: 'Drake surprised the port in December 1578 and seized the ship Capitana with wine and Peruvian gold.' },
  { id: 'arica', name: 'Arica', lat: -18.48, lon: 289.67, voyage: 1, year: 1579,
    clue: 'The silver of Potosí is shipped from a port near 18.5° S.',
    notes: 'Drake raided Arica in February 1579, taking bars of silver bound for Panama.' },
  { id: 'callao', name: 'Callao (port of Lima)', lat: -12.05, lon: 282.85, voyage: 1, year: 1579,
    clue: 'The port of Lima, capital of Peru, lies near 12° S, 77.2° W.',
    notes: 'In Callao harbour Drake learned that the treasure galleon Nuestra Señora de la Concepción had just sailed for Panama.' },
  { id: 'cacafuego', name: 'Cape San Francisco (the Cacafuego)', lat: 0.66, lon: 279.92, voyage: 1, year: 1579,
    clue: 'Chase the treasure galleon north. Catch her off Cape San Francisco, just north of the equator.',
    notes: 'On 1 March 1579 Drake captured the "Cacafuego", the richest prize of the voyage: gold, silver and jewels.' },
  { id: 'cano', name: 'Isla del Caño', lat: 8.71, lon: 276.12, voyage: 1, year: 1579,
    clue: 'Careen the Golden Hind at a small island off Central America (~8.7° N, 83.9° W).',
    notes: 'Drake refitted here and captured a ship carrying Spanish charts of the Pacific.' },
  { id: 'guatulco', name: 'Guatulco, New Spain', lat: 15.73, lon: 263.87, voyage: 1, year: 1579,
    clue: 'Take on water at a Mexican port near 15.7° N, 96.1° W before heading out to sea.',
    notes: 'Drake\'s last raid on New Spain, in April 1579. From here he struck far out into the Pacific.' },
  { id: 'new-albion', name: "New Albion (Drake's Bay)", lat: 38.00, lon: 237.03, voyage: 1, year: 1579,
    clue: 'Search north for a passage home. Careen in a bay on the coast of California (~38° N, 123° W).',
    notes: 'Drake claimed the land as "Nova Albion" in June 1579, then crossed the Pacific to complete the second circumnavigation of the world.' },
];

export const DRAKE_REGIONS = [
  { id: 'patagonia', name: 'Patagonian Coast', minLat: -52.0, maxLat: -40.0, minLon: 291.0, maxLon: 298.5, need: 0.4 },
  { id: 'magellan', name: 'Strait of Magellan & Tierra del Fuego', minLat: -56.2, maxLat: -51.5, minLon: 284.5, maxLon: 294.0, need: 0.3 },
  { id: 'chile', name: 'Coast of Chile', minLat: -42.0, maxLat: -18.5, minLon: 285.5, maxLon: 291.0, need: 0.4 },
  { id: 'peru', name: 'Coast of Peru', minLat: -18.5, maxLat: -3.5, minLon: 278.5, maxLon: 290.0, need: 0.4 },
  { id: 'central-america', name: 'Pacific Coast of New Spain', minLat: 7.0, maxLat: 18.0, minLon: 262.0, maxLon: 279.5, need: 0.35 },
  { id: 'new-albion', name: 'New Albion (California)', minLat: 35.5, maxLat: 40.5, minLon: 235.5, maxLon: 239.5, need: 0.45 },
];

export const MISSIONS = {
  cook: { id: 'cook', theater: PACIFIC_THEATER, landfalls: null, regions: null, label: "COOK'S VOYAGES", saveKey: 'meridian_sail_pacific_v2' },
  drake: { id: 'drake', theater: DRAKE_THEATER, landfalls: DRAKE_LANDFALLS, regions: DRAKE_REGIONS, label: "DRAKE'S RAID", saveKey: 'meridian_sail_drake_v1' },
};

// Rumoured islands for free exploration on the real-world map, shared by every mission.
// The chart shows each rumour at the vague position sailors reported (rumorLat/rumorLon);
// the real island is somewhere nearby.
export const RUMORS = [
  { id: 'tuamotu', name: 'Tuamotu Archipelago', lat: -15.12, lon: 212.35, rumorLat: -15.6, rumorLon: 213.2,
    rumor: 'Low coral islands, "the Dangerous Archipelago", east of Tahiti.',
    notes: 'A maze of atolls barely above the sea. Many early ships were wrecked on their reefs.' },
  { id: 'pitcairn', name: 'Pitcairn Island', lat: -25.07, lon: 229.90, rumorLat: -24.4, rumorLon: 228.6,
    rumor: 'A lone high island sighted by Carteret in 1767, its longitude badly charted.',
    notes: 'Carteret placed it far from its true spot; the Bounty mutineers hid here in 1790 because no one could find it.' },
  { id: 'rarotonga', name: 'Rarotonga (Cook Islands)', lat: -21.23, lon: 200.22, rumorLat: -20.5, rumorLon: 201.0,
    rumor: 'Islanders at Raiatea speak of a mountainous island to the southwest.',
    notes: 'The largest of the Cook Islands, home to skilled Polynesian voyagers.' },
  { id: 'samoa', name: 'Samoa (Navigator Islands)', lat: -13.85, lon: 188.25, rumorLat: -14.4, rumorLon: 187.3,
    rumor: 'Islands of great canoe-builders lie north of the Friendly Isles.',
    notes: 'Bougainville called them the Navigator Islands for the islanders\' superb canoes.' },
  { id: 'fiji', name: 'Fiji (Viti Levu)', lat: -17.80, lon: 178.00, rumorLat: -17.0, rumorLon: 179.0,
    rumor: 'Tongans trade with a large island group to their west.',
    notes: 'Tasman first sighted Fiji in 1643; its reefs kept most Europeans away for over a century.' },
  { id: 'solomons', name: 'Solomon Islands', lat: -9.60, lon: 160.15, rumorLat: -8.6, rumorLon: 161.5,
    rumor: "Mendaña's lost \"Isles of Solomon\", rumoured to hold King Solomon's gold.",
    notes: 'Mendaña found them in 1568 but misjudged their longitude so badly they were lost for 200 years.' },
  { id: 'guam', name: 'Guam (Marianas)', lat: 13.45, lon: 144.79, rumorLat: 14.2, rumorLon: 145.8,
    rumor: 'The Manila galleons water at an island in the far northwest.',
    notes: 'Magellan landed here in 1521; Spanish galleons stopped at Guam on every Acapulco–Manila crossing.' },
  { id: 'lord-howe', name: 'Lord Howe Island', lat: -31.55, lon: 159.08, rumorLat: -30.8, rumorLon: 158.0,
    rumor: 'A sharp twin-peaked island far out in the Tasman Sea.',
    notes: 'Uninhabited until 1788. Its twin peaks, Mount Gower and Mount Lidgbird, rise straight from the sea.' },
  { id: 'chatham', name: 'Chatham Islands', lat: -43.90, lon: 183.50, rumorLat: -43.2, rumorLon: 184.6,
    rumor: 'Whalers whisper of islands east of New Zealand, beyond the 180° meridian.',
    notes: 'Home of the Moriori people; first reached by Europeans in 1791 aboard HMS Chatham.' },
  { id: 'juan-fernandez', name: 'Juan Fernández Islands', lat: -33.64, lon: 281.17, rumorLat: -33.0, rumorLon: 282.3,
    rumor: 'A green island with fresh water lies some 360 miles off the coast of Chile.',
    notes: 'Alexander Selkirk was marooned here for four years: the inspiration for Robinson Crusoe.' },
  { id: 'galapagos', name: 'Galápagos Islands', lat: -0.60, lon: 269.50, rumorLat: 0.3, rumorLon: 270.7,
    rumor: '"Las Islas Encantadas": enchanted islands that seem to drift on the currents, west of Peru.',
    notes: 'Strong currents made the islands hard to find, so sailors called them enchanted. Darwin arrived in 1835.' },
  { id: 'falklands', name: 'Falkland Islands', lat: -51.70, lon: 300.50, rumorLat: -51.0, rumorLon: 301.8,
    rumor: 'Windswept islands lie off Patagonia, east of the Strait of Magellan.',
    notes: 'Sighted by English and Dutch navigators in the 1590s; later disputed between Britain, France and Spain.' },
];

// Piecewise wind bands for the Pacific: vectors are where the wind blows TO, in knots.
// Roaring Forties / westerlies blow east, the trades blow west toward the equator,
// and the doldrums near the equator are light.
const WIND_BANDS = [
  { lat: -60, e: 18, n: 1 },
  { lat: -40, e: 16, n: 2 },
  { lat: -32, e: 6, n: 3 },
  { lat: -25, e: -10, n: 7 },
  { lat: -10, e: -12, n: 5 },
  { lat: -3, e: -6, n: 2 },
  { lat: 3, e: -6, n: -2 },
  { lat: 10, e: -12, n: -5 },
  { lat: 25, e: -10, n: -6 },
  { lat: 32, e: 6, n: -2 },
  { lat: 40, e: 15, n: 2 },
  { lat: 62, e: 16, n: 2 },
];

function lerpBand(lat) {
  if (lat <= WIND_BANDS[0].lat) return WIND_BANDS[0];
  for (let i = 0; i < WIND_BANDS.length - 1; i++) {
    const a = WIND_BANDS[i], b = WIND_BANDS[i + 1];
    if (lat <= b.lat) {
      const t = (lat - a.lat) / (b.lat - a.lat);
      const s = t * t * (3 - 2 * t);
      return { e: a.e + (b.e - a.e) * s, n: a.n + (b.n - a.n) * s };
    }
  }
  return WIND_BANDS[WIND_BANDS.length - 1];
}

export function getPacificWind(lat, lon, gmtHours) {
  const band = lerpBand(lat);
  const gust = Math.sin(gmtHours * 0.25 + lon * 0.21) * 0.12;
  const veer = Math.sin(gmtHours * 0.18 + lat * 0.1) * 0.12;
  let e = band.e * (1 + gust), n = band.n * (1 + gust);
  const c = Math.cos(veer), s = Math.sin(veer);
  [e, n] = [e * c - n * s, e * s + n * c];
  const knots = Math.max(7, Math.hypot(e, n));
  return { dirTo: (Math.atan2(e, n) + Math.PI * 2) % (Math.PI * 2), knots };
}

// Simplified Pacific surface currents (knots, east / north components).
export function getPacificCurrent(lat, lon) {
  let uEast = 0, vNorth = 0;
  const band = (lo, hi, edge = 3) => {
    const a = Math.min(1, Math.max(0, (lat - lo) / edge));
    const b = Math.min(1, Math.max(0, (hi - lat) / edge));
    return Math.min(a, b);
  };
  uEast -= 0.9 * band(-20, 1);          // South Equatorial Current (west)
  uEast -= 0.7 * band(8, 20);           // North Equatorial Current (west)
  uEast += 0.6 * band(3, 9, 2);         // Equatorial Counter Current (east)
  uEast += 0.55 * band(-58, -38, 5);    // West Wind Drift (east)
  uEast += 0.4 * band(38, 50);          // North Pacific Drift (east)
  if (lon < 157 && lat > -38 && lat < -14) vNorth -= 0.9;  // East Australian Current
  if (lon > 228 && lat > 18 && lat < 48) vNorth -= 0.5;    // California Current
  return { uEast: uEast * 1.35, vNorth: vNorth * 1.35 };
}

MISSIONS.cook.landfalls = LANDFALLS;
MISSIONS.cook.regions = SURVEY_REGIONS;
