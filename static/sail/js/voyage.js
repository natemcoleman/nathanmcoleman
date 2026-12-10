// Captain Cook's Pacific Voyage: one continuous real-world theater covering the whole Pacific.
// Longitudes are continuous degrees East (0–360), so 210° E = 150° W. This keeps the
// 180° meridian from splitting the map and matches the sextant's chronometer longitude.

// One real-world map shared by every mission: the whole Pacific, the Americas and the Atlantic
// east to Europe and Africa (365° E = 5° E, just past Greenwich).
export const PACIFIC_MAP = {
  // South to the Antarctic coast (Cook's furthest south, 71° 10' S) and north past the Bering
  // Strait (his furthest north, 70° 44' N)
  minLat: -76.0, maxLat: 73.0,
  minLon: 110.0, maxLon: 365.0,
  fogCellDeg: 0.25,
  // Small islands the coarse elevation image misses entirely (low coral islands and islets).
  // Each is drawn as a low cone: r is its radius in degrees, h its summit height in metres.
  islets: [
    { lat: 24.05, lon: 285.47, r: 0.09, h: 40 },   // Guanahani (San Salvador)
    { lat: 23.67, lon: 285.15, r: 0.07, h: 30 },   // Rum Cay
    { lat: 23.25, lon: 284.95, r: 0.08, h: 45 },   // Long Island (Fernandina)
    { lat: 22.75, lon: 285.80, r: 0.09, h: 45 },   // Crooked Island (Isabela)
    { lat: 24.55, lon: 284.70, r: 0.08, h: 35 },   // Eleuthera-Cat Island area
    { lat: -21.15, lon: 184.80, r: 0.10, h: 65 },  // Tongatapu
    { lat: -29.03, lon: 167.95, r: 0.06, h: 300 }, // Norfolk Island
    { lat: -10.73, lon: 142.40, r: 0.05, h: 120 }, // Possession Island
  ],
  // Narrow straits the coarse elevation image closes up. Each is a line of [lat, lon] points
  // carved into open water, `w` degrees either side of the line.
  channels: [
    // A third number on a point sets the half-width there (the reaches are much wider than the Narrows)
    { name: 'Strait of Magellan', w: 0.08, pts: [
      [-52.30, 292.10, 0.12], [-52.38, 291.40, 0.1], [-52.52, 290.50], [-52.60, 290.10, 0.1], [-52.66, 289.80],
      [-52.95, 289.45, 0.14], [-53.20, 289.15, 0.16], [-53.55, 288.95, 0.16], [-53.88, 288.72, 0.17], [-53.80, 288.20, 0.14],
      [-53.62, 287.70, 0.13], [-53.45, 287.35, 0.14], [-53.25, 287.00, 0.14], [-53.05, 286.55, 0.12], [-52.88, 285.90, 0.1],
      [-52.74, 285.35, 0.1], [-52.55, 284.90, 0.12] ] },
    { name: 'Strait of Le Maire', w: 0.08, pts: [[-54.45, 295.05], [-54.80, 295.00], [-55.15, 294.95]] },
  ],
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
  { id: 'dusky-sound', name: 'Dusky Sound, New Zealand', lat: -45.75, lon: 166.55, voyage: 2, year: 1773,
    clue: 'Second voyage, in HMS Resolution: after the first ever crossing of the Antarctic Circle, rest the crew in a deep fiord at the southwest corner of New Zealand (~45.8° S, 166.5° E).',
    notes: 'In March 1773, after four months out of sight of land, Resolution anchored in Dusky Sound for six weeks. The crew brewed spruce beer against scurvy and William Hodges painted the fiord.' },
  { id: 'tonga', name: 'Tongatapu (Friendly Isles)', lat: -21.15, lon: 184.80, voyage: 2, year: 1773,
    clue: 'After a winter sweep through the tropics, run down the latitude of 21° S, east of the 180° meridian, to find the Friendly Isles.',
    notes: 'Cook was so well received in October 1773 that he named Tonga the Friendly Islands.' },
  { id: 'antarctic-circle', name: 'The Antarctic Circle', lat: -66.56, lon: 213.0, voyage: 2, year: 1773,
    reach: { lat: -66.56, lonMin: 190, lonMax: 240 },
    toast: 'You have crossed the Antarctic Circle (66° 34\' S), as Cook did on 20 December 1773. Beware the ice islands!',
    clue: 'Search for the Great Southern Continent. Sail far south from New Zealand and cross the Antarctic Circle (66° 34\' S) somewhere between 170° W and 120° W. Watch for ice islands.',
    notes: 'Cook crossed the Antarctic Circle three times, the first ships ever to do so. Fog, sleet and huge icebergs ("ice islands") surrounded the Resolution, and the rigging froze solid.' },
  { id: 'furthest-south', name: 'Furthest South: 71° 10\' S', lat: -71.17, lon: 253.1, voyage: 2, year: 1774,
    reach: { lat: -71.0, lonMin: 240, lonMax: 266 },
    toast: 'Furthest south! A solid field of ice and ice mountains blocks the way at 71° S, just as it stopped Cook on 30 January 1774.',
    clue: 'Push as far south as the ice allows, near 107° W (253° E). Cook reached 71° 10\' S before a wall of ice stopped him.',
    notes: 'On 30 January 1774 an unbroken field of ice, studded with nearly a hundred "ice hills", stopped Resolution at 71° 10\' S, 106° 54\' W. No one sailed further south for 49 years. Cook wrote that he had gone "farther than any other man has been before me".' },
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
  { id: 'south-georgia', name: 'Possession Bay, South Georgia', lat: -54.05, lon: 322.85, voyage: 2, year: 1775,
    clue: 'Run east across the Southern Ocean, round Cape Horn and search the South Atlantic for land near 54° S, 37° W.',
    notes: 'Cook landed in January 1775 and claimed the island for the King. When he sailed round its end he named it Cape Disappointment: it was an island, not the southern continent. He concluded any continent must lie under the ice near the Pole.' },
  { id: 'kauai', name: 'Waimea, Kauai', lat: 21.95, lon: 200.33, voyage: 3, year: 1778,
    // Voyage 3 begins at Tahiti, as Cook's did: the ship is moved there once voyage 2 is done
    startFrom: { lat: -17.10, lon: 210.45, heading: 0, dayOfYear: 342,
      toast: 'Voyage 2 complete! December 1777: on your third voyage, Resolution and Discovery sail north from Tahiti.' },
    clue: 'Third voyage: the Admiralty orders you to find the Northwest Passage from the Pacific side. Sailing north from Tahiti, unknown islands lie near 22° N, 160° W.',
    notes: 'In January 1778 Cook became the first known European to reach Hawaii. He named the group the Sandwich Islands.' },
  { id: 'nootka', name: 'Nootka Sound', lat: 49.60, lon: 233.40, voyage: 3, year: 1778,
    clue: 'Search the northwest coast of America for the Northwest Passage (~49.6° N, 126.6° W).',
    notes: 'Cook refitted at Nootka Sound in April 1778 and traded with the Mowachaht people before heading north toward the Bering Strait.' },
  { id: 'unalaska', name: 'Unalaska, Aleutian Islands', lat: 53.88, lon: 193.46, voyage: 3, year: 1778,
    clue: 'Follow the coast of Alaska west and find a way north through the Aleutian Islands (~53.9° N, 166.5° W).',
    notes: 'Cook anchored at Unalaska in June 1778, where Russian fur traders and Aleut hunters already lived, then pushed north into the Bering Sea.' },
  { id: 'icy-cape', name: 'Icy Cape: Furthest North', lat: 70.33, lon: 198.15, voyage: 3, year: 1778,
    reach: { lat: 70.3, lonMin: 186, lonMax: 206 },
    toast: 'Furthest north! A wall of ice blocks the Northwest Passage at 70° 44\' N, as it stopped Cook on 18 August 1778.',
    clue: 'Pass through the Bering Strait (~66° N, 169° W) and sail north along the coast of America as far as the ice allows (~70.5° N).',
    notes: 'On 18 August 1778 a wall of ice twelve feet high stopped both ships at 70° 44\' N. Cook named the nearby headland Icy Cape. There was no passage: he turned back to winter in the Sandwich Islands.' },
  { id: 'kealakekua', name: 'Kealakekua Bay, Hawaii', lat: 19.48, lon: 204.07, voyage: 3, year: 1779,
    clue: 'Beaten by the ice, sail south to winter in the Sandwich Islands. Anchor in a bay on the west coast of the Big Island (~19.5° N, 155.9° W).',
    notes: 'Cook anchored here on 17 January 1779, during the Makahiki festival. He was killed on the shore on 14 February 1779. Clerke tried the Bering Strait once more, and King brought the ships home in 1780.' },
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
    notes: 'Drake wintered here from June 1578 and tried and executed Thomas Doughty for mutiny, on the spot where Magellan had hanged mutineers 58 years before.' },
  { id: 'cape-virgins', name: 'Cape Virgins (Strait of Magellan)', lat: -52.33, lon: 291.65, voyage: 1, year: 1578,
    clue: 'Run south to the eastern mouth of the Strait of Magellan (~52.3° S, 68.4° W).',
    notes: 'The white cliffs that mark the Atlantic entrance of the Strait. On 20 August 1578, about to enter, Drake renamed the Pelican the Golden Hind in honour of his patron, Sir Christopher Hatton.' },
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

// Christopher Columbus's four voyages (1492–1504), one after another.
export const COLUMBUS_THEATER = {
  ...PACIFIC_MAP,
  id: 'atlantic-columbus',
  missionId: 'columbus',
  title: 'Christopher Columbus: The Four Voyages (1492–1504)',
  // Just out of Palos de la Frontera, bound for the Canaries
  startLat: 36.75, startLon: 352.55,
  startHeading: 3.93, // ≈ 225°, southwest
  startDayOfYear: 215, // 3 August 1492
};

export const COLUMBUS_LANDFALLS = [
  { id: 'la-gomera', name: 'San Sebastián, La Gomera', lat: 28.09, lon: 342.89, voyage: 1, year: 1492,
    clue: 'Run southwest to the Canary Islands (~28° N, 17° W) to take on water and stores at La Gomera.',
    notes: 'The fleet spent a month in the Canaries while the Pinta\'s broken rudder was repaired at Gran Canaria. On 6 September 1492 Columbus sailed from La Gomera due west along 28° N, trusting the trade winds to carry him to Asia.' },
  { id: 'guanahani', name: 'Guanahani (San Salvador)', lat: 24.05, lon: 285.47, voyage: 1, year: 1492,
    clue: 'Sail west along your latitude. After five weeks at sea, land was sighted near 24° N, 74.5° W.',
    notes: 'At 2 a.m. on 12 October 1492 Rodrigo de Triana on the Pinta cried "¡Tierra!". The Lucayan Taíno called the island Guanahani.' },
  { id: 'rum-cay', name: 'Santa María de la Concepción', lat: 23.67, lon: 285.15, voyage: 1, year: 1492,
    clue: 'Taíno guides point to more islands to the southwest. Find the next one near 23.7° N.',
    notes: 'Columbus named each island for a saint or a monarch as he worked through the Bahamas, asking everywhere for gold.' },
  { id: 'cuba', name: 'Bariay Bay, Cuba', lat: 21.08, lon: 284.03, voyage: 1, year: 1492,
    clue: 'The Taíno speak of a great land called "Colba" to the south (~21° N, 76° W).',
    notes: 'Columbus reached Cuba on 28 October 1492 and believed it was part of the Asian mainland, perhaps Cathay.' },
  { id: 'mole-st-nicolas', name: 'Môle Saint-Nicolas, Hispaniola', lat: 19.80, lon: 286.62, voyage: 1, year: 1492,
    clue: 'Cross the Windward Passage east from Cuba to a large mountainous island (~19.8° N, 73.4° W).',
    notes: 'Columbus reached the island on 6 December 1492 and a few days later named it La Española, "the Spanish Island".' },
  { id: 'la-navidad', name: 'La Navidad', lat: 19.74, lon: 287.88, voyage: 1, year: 1492,
    clue: 'Follow the north coast of Hispaniola east. Beware the reefs near 19.7° N, 72.1° W on Christmas Eve.',
    notes: 'The Santa María ran aground around midnight on Christmas Eve 1492. Her timbers built La Navidad, where 39 men stayed behind; none survived.',
    shipAfter: 0, lost: [2], shipToast: 'The Santa María is wrecked on a reef. Columbus moves his flag to the little Niña.' },
  { id: 'samana', name: 'Samaná Bay', lat: 19.20, lon: 290.60, voyage: 1, year: 1493,
    clue: 'Sail to the eastern end of Hispaniola (~19.2° N, 69.4° W) before turning for home.',
    notes: 'The only armed clash of the voyage happened here with the Ciguayo people. Columbus called it the Gulf of Arrows.' },
  { id: 'azores', name: 'Santa Maria, Azores', lat: 36.95, lon: 334.90, voyage: 1, year: 1493,
    clue: 'Head north to the westerlies, then run east for home. A storm drives you to the Azores (~37° N, 25° W).',
    notes: 'After a terrible February storm the crew went ashore barefoot to give thanks, and the Portuguese governor briefly arrested them.' },
  { id: 'lisbon', name: 'Lisbon', lat: 38.69, lon: 350.79, voyage: 1, year: 1493,
    clue: 'Another storm forces you into the mouth of the Tagus, near 38.7° N, 9.2° W.',
    notes: 'Columbus met King João II of Portugal, then sailed on to Palos, arriving on 15 March 1493 to a hero\'s welcome.' },

  // Second voyage (1493–1496): a fleet of 17 ships and about 1,200 settlers
  { id: 'dominica', name: 'Dominica', lat: 15.42, lon: 298.65, voyage: 2, year: 1493,
    clue: 'Second voyage, in the Marigalante: cross the Atlantic further south, with the trade winds, to the islands of the Caribs (~15.4° N, 61.4° W).',
    notes: 'After a fast 21-day crossing from the Canaries, land was sighted at dawn on Sunday 3 November 1493, so Columbus named it Dominica. The same day he named nearby Marie-Galante after his flagship.',
    startFrom: { lat: 36.40, lon: 353.30, heading: 3.93, dayOfYear: 268,
      toast: 'Voyage 1 complete! 25 September 1493: Columbus leaves Cádiz with 17 ships to settle Hispaniola. You command the flagship Marigalante.' } },
  { id: 'guadeloupe', name: 'Guadeloupe', lat: 16.05, lon: 298.40, voyage: 2, year: 1493,
    clue: 'Run north along the island chain to a great double island with a smoking volcano (~16° N, 61.6° W).',
    notes: 'The fleet stayed six days. Columbus named the island for the monastery of Santa María de Guadalupe in Spain.' },
  { id: 'puerto-rico', name: 'Añasco Bay, Puerto Rico', lat: 18.28, lon: 292.80, voyage: 2, year: 1493,
    clue: 'Pass the many small islands he called the Virgins and follow a long green island west (~18.3° N, 67.2° W).',
    notes: 'Columbus landed on 19 November 1493 and named the island San Juan Bautista. Its later name, Puerto Rico, first belonged to its harbour.' },
  { id: 'navidad-ruins', name: 'The ruins of La Navidad', lat: 19.74, lon: 287.88, voyage: 2, year: 1493,
    clue: 'Return to the fort you left on the north coast of Hispaniola (~19.7° N, 72.1° W).',
    notes: 'On 28 November 1493 the fleet found La Navidad burned and all 39 men dead, killed after quarrels with the Taíno over gold and women.' },
  { id: 'la-isabela', name: 'La Isabela, Hispaniola', lat: 19.89, lon: 288.92, voyage: 2, year: 1494,
    clue: 'Beat east along the coast to found the first Spanish town in the Americas (~19.9° N, 71.1° W).',
    notes: 'Founded on 2 January 1494, La Isabela was a disaster of disease, hunger and mutiny. It was abandoned within four years.',
    shipAfter: 0, shipToast: 'Leaving the big ships at La Isabela, Columbus explores Cuba and Jamaica in the Niña.' },
  { id: 'jamaica', name: 'Discovery Bay, Jamaica', lat: 18.47, lon: 282.59, voyage: 2, year: 1494,
    clue: 'The Taíno of Cuba speak of an island rich in gold to the south. Find its north coast (~18.5° N, 77.4° W).',
    notes: 'Columbus reached Jamaica on 5 May 1494. There was no gold. He then spent months tracing Cuba\'s south coast and made his crew swear that it was the mainland of Asia.' },
  { id: 'cadiz-1496', name: 'Cádiz', lat: 36.50, lon: 353.70, voyage: 2, year: 1496,
    clue: 'Sail home to Spain (~36.5° N, 6.3° W). Against the trade winds, it is a long, hungry passage.',
    notes: 'Columbus reached Cádiz on 11 June 1496, dressed in a friar\'s plain robe. The colony he left behind was in revolt.' },

  // Third voyage (1498–1500): south to the Cape Verde Islands, then west
  { id: 'cape-verde', name: 'Santiago, Cape Verde', lat: 14.92, lon: 336.50, voyage: 3, year: 1498,
    clue: 'Third voyage: run south past the Canaries to the Portuguese Cape Verde Islands (~14.9° N, 23.5° W).',
    notes: 'Columbus wanted to cross the ocean further south, where he believed he would find gold and a continent. He left Santiago on 4 July 1498.',
    startFrom: { lat: 36.70, lon: 353.30, heading: 3.93, dayOfYear: 150,
      toast: 'Voyage 2 complete! 30 May 1498: Columbus sails from Sanlúcar with six ships. He takes three of them south toward the equator.' } },
  { id: 'trinidad', name: 'Trinidad', lat: 10.07, lon: 298.08, voyage: 3, year: 1498,
    clue: 'Sail west near 10° N. The crew are short of water when three hills appear (~10.1° N, 61.9° W).',
    notes: 'The becalmed fleet nearly died of heat in the doldrums. On 31 July 1498 a sailor sighted three peaks, and Columbus named the island for the Holy Trinity.' },
  { id: 'paria', name: 'Paria Peninsula, Venezuela', lat: 10.65, lon: 298.06, voyage: 3, year: 1498,
    clue: 'Cross the Gulf of Paria to its northern shore (~10.7° N, 61.9° W).',
    notes: 'On 5 August 1498 Columbus\'s men stepped onto the mainland of South America. So much fresh water poured from the Orinoco that he wrote this must be "a very great continent".' },
  { id: 'margarita', name: 'Margarita Island', lat: 11.00, lon: 296.10, voyage: 3, year: 1498,
    clue: 'Leave the Gulf through the "Dragon\'s Mouth" and sail west to an island of pearls (~11° N, 63.9° W).',
    notes: 'Columbus passed the pearl island but did not stop. Other captains soon got rich on its pearl beds.' },
  { id: 'santo-domingo', name: 'Santo Domingo, Hispaniola', lat: 18.47, lon: 290.11, voyage: 3, year: 1498,
    clue: 'Sail northwest to the new capital on Hispaniola\'s south coast (~18.5° N, 69.9° W).',
    notes: 'The colony was in rebellion. In 1500 the royal investigator Francisco de Bobadilla arrested Columbus and his brothers and sent them home to Spain in chains.' },

  // Fourth voyage (1502–1504): the "High Voyage", in search of a strait to Asia
  { id: 'martinique', name: 'Martinique', lat: 14.60, lon: 299.00, voyage: 4, year: 1502,
    clue: 'Fourth voyage, in La Capitana: make a fast crossing to the Windward Islands (~14.6° N, 61° W).',
    notes: 'Forbidden to land on Hispaniola, the old admiral set out with four worn ships to find a sea passage to Asia. His 13-year-old son Fernando sailed with him. The crossing took just 21 days.',
    startFrom: { lat: 36.40, lon: 353.30, heading: 3.93, dayOfYear: 129,
      toast: 'Voyage 3 complete! 9 May 1502: Columbus, now 50 and freed by the King and Queen, sails from Cádiz on his last voyage. You command La Capitana.' } },
  { id: 'hurricane', name: 'Off Santo Domingo: the hurricane', lat: 18.20, lon: 289.80, voyage: 4, year: 1502,
    clue: 'A storm is coming. Ask for shelter at Santo Domingo (~18.2° N, 70.2° W).',
    notes: 'The governor refused Columbus entry and ignored his warning of a hurricane. A treasure fleet of about 30 ships sailed anyway and most were lost. Columbus\'s ships rode it out.' },
  { id: 'guanaja', name: 'Guanaja, Honduras', lat: 16.45, lon: 274.11, voyage: 4, year: 1502,
    clue: 'Sail west past Jamaica to an island off Central America (~16.5° N, 85.9° W).',
    notes: 'On 30 July 1502 the fleet met a great Maya trading canoe, carved from a single tree and loaded with cotton cloth, copper and cacao.' },
  { id: 'gracias-a-dios', name: 'Cape Gracias a Dios', lat: 15.00, lon: 276.85, voyage: 4, year: 1502,
    clue: 'Fight east along the coast against wind and current until it turns south (~15° N, 83.2° W).',
    notes: 'It took 28 days of storms to make about 170 miles. When the coast finally turned south on 14 September, Columbus named the cape "Thanks be to God".' },
  { id: 'portobelo', name: 'Portobelo, Panama', lat: 9.55, lon: 280.35, voyage: 4, year: 1502,
    clue: 'Run south and east down the coast of Veragua to a fine harbour (~9.6° N, 79.7° W).',
    notes: 'Columbus named Puerto Bello on 2 November 1502. He was only about 50 miles from the Pacific, but there was no strait.' },
  { id: 'belen', name: 'Belén River, Panama', lat: 8.88, lon: 279.15, voyage: 4, year: 1503,
    clue: 'Shipworm is eating the hulls. Look for gold at a river mouth to the west (~8.9° N, 80.9° W).',
    notes: 'Columbus tried to found a gold-mining town here in early 1503. The Ngäbe people attacked it and he abandoned it, leaving one rotten ship behind.' },
  { id: 'st-anns-bay', name: 'St Ann\'s Bay, Jamaica', lat: 18.44, lon: 282.80, voyage: 4, year: 1503,
    clue: 'The ships are sinking under you. Run north for Jamaica (~18.4° N, 77.2° W) before they founder.',
    notes: 'On 25 June 1503 Columbus ran his last two ships aground as huts. The crew were marooned for a year. Columbus used his almanac\'s prediction of the lunar eclipse of 29 February 1504 to persuade the Taíno to keep feeding them.' },
  { id: 'sanlucar-1504', name: 'Sanlúcar de Barrameda', lat: 36.78, lon: 353.65, voyage: 4, year: 1504,
    clue: 'Rescued at last, sail home to Spain (~36.8° N, 6.4° W).',
    notes: 'Columbus reached Spain on 7 November 1504, sick and worn out. He died at Valladolid in 1506, still believing he had reached Asia.' },
];

export const COLUMBUS_REGIONS = [
  { id: 'canaries', name: 'Canary Islands', minLat: 27.5, maxLat: 29.5, minLon: 341.5, maxLon: 346.5, need: 0.45 },
  { id: 'bahamas', name: 'The Bahamas', minLat: 22.5, maxLat: 25.6, minLon: 283.5, maxLon: 287.0, need: 0.35 },
  { id: 'cuba-north', name: 'North Coast of Cuba', minLat: 20.5, maxLat: 23.3, minLon: 279.0, maxLon: 285.5, need: 0.35 },
  { id: 'hispaniola', name: 'North Coast of Hispaniola', minLat: 19.1, maxLat: 20.2, minLon: 286.0, maxLon: 291.5, need: 0.4 },
  { id: 'lesser-antilles', name: 'The Lesser Antilles', minLat: 14.0, maxLat: 18.8, minLon: 297.0, maxLon: 299.5, need: 0.3 },
  { id: 'jamaica-coast', name: 'Coast of Jamaica', minLat: 17.6, maxLat: 18.6, minLon: 281.5, maxLon: 283.8, need: 0.35 },
  { id: 'paria-coast', name: 'Gulf of Paria & Trinidad', minLat: 9.9, maxLat: 11.2, minLon: 297.0, maxLon: 299.2, need: 0.35 },
  { id: 'veragua', name: 'Coast of Honduras to Panama', minLat: 8.6, maxLat: 16.2, minLon: 276.0, maxLon: 281.0, need: 0.3 },
];

// HMS Wager (1740–1742): part of Anson's squadron, wrecked off Patagonia after rounding Cape Horn.
// The survivors split up; this route follows Bulkeley's longboat back through the Strait of Magellan.
export const WAGER_THEATER = {
  ...PACIFIC_MAP,
  id: 'atlantic-wager',
  missionId: 'wager',
  title: 'HMS Wager: Anson\'s Squadron (1740–1742)',
  // In the Channel off the Isle of Wight, as Anson's squadron sailed from St Helens
  startLat: 50.45, startLon: 358.75,
  startHeading: 4.1, // ≈ 235°, down-Channel
  startDayOfYear: 261, // 18 September 1740
};

export const WAGER_LANDFALLS = [
  { id: 'madeira', name: 'Funchal, Madeira', lat: 32.64, lon: 343.09, voyage: 1, year: 1740,
    clue: 'Clear the Channel and run south to Madeira (~32.6° N, 16.9° W) for wine and water.',
    notes: 'Anson\'s six warships and two supply ships reached Madeira after a slow 40-day passage. The Wager was a converted merchantman, crammed with stores and invalid soldiers.' },
  { id: 'st-catherine', name: 'St Catherine\'s Island, Brazil', lat: -27.60, lon: 311.50, voyage: 1, year: 1740,
    clue: 'Cross the equator and find the Portuguese island of Santa Catarina off Brazil (~27.6° S, 48.5° W).',
    notes: 'The squadron rested here for a month. Fever and scurvy had already begun to kill the crews.' },
  { id: 'wager-san-julian', name: 'Port San Julián, Patagonia', lat: -49.30, lon: 292.30, voyage: 1, year: 1741,
    clue: 'Run south down the coast of Patagonia to the bay Magellan and Drake used (~49.3° S).',
    notes: 'The last anchorage before the Horn. Anson ordered his captains to rendezvous in the Pacific if the squadron was scattered.' },
  { id: 'le-maire', name: 'Strait of Le Maire', lat: -54.80, lon: 295.10, voyage: 1, year: 1741,
    clue: 'Pass between Tierra del Fuego and Staten Island (~54.8° S, 64.9° W) to reach the Horn.',
    notes: 'The squadron shot through the strait on 7 March 1741 in fine weather. It was the last calm they would see for weeks.' },
  { id: 'wager-horn', name: 'Cape Horn', lat: -55.98, lon: 292.73, voyage: 1, year: 1741,
    clue: 'Fight west around Cape Horn (~56° S, 67.3° W) against the westerlies and the current.',
    notes: 'For two months the ships beat against gales and mountainous seas. Dead reckoning failed: Anson turned north believing he was clear of land, and nearly hit it.' },
  { id: 'wager-island', name: 'Wager Island (the wreck)', lat: -47.68, lon: 285.05, voyage: 1, year: 1741,
    clue: 'Separated from the squadron, Captain Cheap heads north for the rendezvous. Land is closer than he thinks (~47.7° S, 75° W).',
    notes: 'On 14 May 1741 the Wager struck rocks in the Gulf of Penas. The castaways fought hunger and each other; the crew mutinied against Captain Cheap.',
    shipAfter: 0, lost: [1, 2], shipName: 'Speedwell (longboat)', shipToast: 'The Wager is wrecked. The carpenter lengthens her longboat, the Speedwell, and you sail on in her.' },
  { id: 'wager-pilar', name: 'Cape Pilar (Strait of Magellan)', lat: -52.72, lon: 285.32, voyage: 1, year: 1741,
    clue: 'Gunner Bulkeley takes the longboat Speedwell south to the western mouth of the Strait of Magellan (~52.7° S).',
    notes: 'In October 1741 eighty-one men crammed into the lengthened longboat to sail home the long way round. Cheap, Byron and a few others stayed behind and eventually reached Chiloé.' },
  { id: 'wager-virgins', name: 'Cape Virgins', lat: -52.33, lon: 291.65, voyage: 1, year: 1741,
    clue: 'Work east through the Strait and out into the Atlantic at Cape Virgins (~52.3° S, 68.4° W).',
    notes: 'Starving men were left ashore along the way when the boat could no longer carry them.' },
  { id: 'rio-grande', name: 'Rio Grande, Brazil', lat: -31.85, lon: 307.60, voyage: 1, year: 1742,
    clue: 'Run north up the coast to a Portuguese settlement near 32° S, 52.4° W.',
    notes: 'On 28 January 1742 thirty survivors reached Rio Grande after 3,000 miles in an open boat, one of the great feats of seamanship. Back in England, the court martial that followed changed naval law.' },
];

export const WAGER_REGIONS = [
  { id: 'brazil', name: 'Coast of Brazil', minLat: -30.0, maxLat: -22.0, minLon: 310.0, maxLon: 316.0, need: 0.35 },
  { id: 'wager-patagonia', name: 'Patagonian Coast', minLat: -52.0, maxLat: -40.0, minLon: 291.0, maxLon: 298.5, need: 0.4 },
  { id: 'fuego', name: 'Tierra del Fuego & Cape Horn', minLat: -56.2, maxLat: -53.5, minLon: 290.0, maxLon: 297.0, need: 0.3 },
  { id: 'penas', name: 'Gulf of Penas', minLat: -49.5, maxLat: -45.5, minLon: 284.0, maxLon: 286.6, need: 0.3 },
];

export const MISSIONS = {
  cook: { id: 'cook', theater: PACIFIC_THEATER, landfalls: null, regions: null, label: "COOK'S VOYAGES", saveKey: 'meridian_sail_pacific_v2',
    startTier: 1,
    introCard: {
      tag: 'HMS ENDEAVOUR · APRIL 1769',
      title: 'Captain Cook\'s first voyage',
      body: 'You command HMS Endeavour. The Royal Society has sent you to Tahiti to watch Venus cross the face of the Sun on 3 June 1769. After that, the Admiralty\'s sealed orders send you south to look for a great unknown continent.',
      goal: 'Your first goal: Tahiti is the island ahead of you, to the west. Set sail and steer toward it. When you are close to Matavai Bay, the landfall is logged and your next destination appears in the card at the top right.',
    } },
  drake: { id: 'drake', theater: DRAKE_THEATER, landfalls: DRAKE_LANDFALLS, regions: DRAKE_REGIONS, label: "DRAKE'S RAID", saveKey: 'meridian_sail_drake_v1',
    intro: 'June 1578: the Golden Hind sails for Patagonia. Open the Chart for your orders.',
    // Historical fleets: each voyage's ship names by size (small, medium, large) and the one you command
    fleet: { 1: { names: ['Marigold', 'Elizabeth', 'Golden Hind'], flag: 2 } },
    threats: { ship: 'Spanish warship', model: 'ship-pirate-large', height: 23, knots: 8.6, rate: 0.12 } },
  columbus: { id: 'columbus', theater: COLUMBUS_THEATER, landfalls: COLUMBUS_LANDFALLS, regions: COLUMBUS_REGIONS, label: 'COLUMBUS 1492–1504', saveKey: 'meridian_sail_columbus_v1',
    intro: 'August 1492: the Santa María, Pinta and Niña leave Palos for the Indies. Open the Chart for your orders.',
    fleet: {
      1: { names: ['Niña', 'Pinta', 'Santa María'], flag: 2 },
      2: { names: ['Niña', 'Gallega', 'Marigalante'], flag: 2 },
      3: { names: ['Correo', 'Vaqueña', 'the flagship'], flag: 2 },
      4: { names: ['Vizcaína', 'Santiago de Palos', 'La Capitana'], flag: 2 },
    },
    threats: { ship: 'Portuguese caravel', model: 'ship-pirate-small', height: 15, knots: 8.0, rate: 0.04 } },
  wager: { id: 'wager', theater: WAGER_THEATER, landfalls: WAGER_LANDFALLS, regions: WAGER_REGIONS, label: 'HMS WAGER', saveKey: 'meridian_sail_wager_v1',
    fleet: { 1: { names: ['Tryal', 'HMS Wager', 'HMS Centurion'], flag: 1 } },
    intro: 'September 1740: Anson\'s squadron sails to raid Spain\'s Pacific empire, and the Wager is its weakest ship. Open the Chart for your orders.',
    threats: { ship: 'Spanish warship', model: 'ship-pirate-large', height: 23, knots: 8.4, rate: 0.1 } },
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
  { id: 'bermuda', name: 'Bermuda', lat: 32.32, lon: 295.24, rumorLat: 33.0, rumorLon: 296.4,
    rumor: 'The "Isle of Devils": a reef-ringed island far out in the western Atlantic.',
    notes: 'Shipwrecked colonists bound for Virginia were stranded here in 1609, a tale that inspired Shakespeare\'s The Tempest.' },
  { id: 'cape-verde', name: 'Cape Verde Islands', lat: 15.00, lon: 336.40, rumorLat: 15.8, rumorLon: 335.4,
    rumor: 'Portuguese islands off Africa where ships bound south take on water and goats.',
    notes: 'Columbus sailed from here on his third voyage in 1498. The islands were a stop on every Portuguese route to India.' },
  { id: 'noronha', name: 'Fernando de Noronha', lat: -3.85, lon: 327.58, rumorLat: -3.2, rumorLon: 328.6,
    rumor: 'A small island with a tall rock spire lies off the shoulder of Brazil.',
    notes: 'Darwin visited in 1832 on the Beagle. Its peak was a landmark for ships crossing the equator.' },
  { id: 'tristan', name: 'Tristan da Cunha', lat: -37.10, lon: 347.70, rumorLat: -36.4, rumorLon: 346.6,
    rumor: 'A volcanic island in the empty South Atlantic, far from any coast.',
    notes: 'The most remote inhabited island in the world, sighted by the Portuguese in 1506.' },
];

// Piecewise wind bands for the Pacific: vectors are where the wind blows TO, in knots.
// Roaring Forties / westerlies blow east, the trades blow west toward the equator,
// and the doldrums near the equator are light.
const WIND_BANDS = [
  { lat: -74, e: -9, n: -2 },   // polar easterlies off the ice
  { lat: -66, e: -4, n: 1 },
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
  { lat: 58, e: 15, n: 2 },
  { lat: 66, e: -6, n: -3 },    // Arctic: light easterlies through the Bering Strait
  { lat: 73, e: -9, n: -3 },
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

// Surface currents (knots, east / north components).
// Broad zonal drifts by latitude, plus named boundary currents drawn as
// polylines [lat, lon °E]: each pushes along its own path, strongest on its
// centre line and fading to nothing at halfWidth degrees away. Speeds are
// typical observed surface speeds (Gulf Stream core ~2.5-3 kn, Kuroshio ~2 kn).
const STREAMS = [
  { name: 'Gulf Stream', w: 0.7, kn: 2.8, pts: [[23.5, 277], [24.3, 279.3], [25.5, 279.9], [28, 279.9], [30.5, 279.6], [33, 282.5], [35.2, 284.6], [36.5, 288], [38.5, 293], [40, 300], [41.5, 310]] },
  { name: 'North Atlantic Drift', w: 3, kn: 0.6, pts: [[41.5, 310], [45, 320], [50, 335], [55, 345]] },
  { name: 'Canary Current', w: 3, kn: 0.6, pts: [[42, 350], [33, 349], [27, 343], [21, 341], [15, 341]] },
  { name: 'Caribbean Current', w: 2, kn: 1.0, pts: [[13, 300], [14.5, 290], [16, 280], [19.5, 274], [22, 274.5], [23.5, 277]] },
  { name: 'Labrador Current', w: 2, kn: 0.7, pts: [[62, 298], [55, 303], [50, 307], [45, 309]] },
  { name: 'Brazil Current', w: 2.5, kn: 0.7, pts: [[-10, 326], [-20, 320], [-30, 313], [-38, 305]] },
  { name: 'Falklands Current', w: 2, kn: 0.6, pts: [[-55, 295], [-48, 298], [-40, 302]] },
  { name: 'Humboldt Current', w: 4, kn: 0.6, pts: [[-45, 284], [-35, 286], [-25, 288], [-15, 283], [-6, 278.5]] },
  { name: 'California Current', w: 3, kn: 0.5, pts: [[48, 234], [40, 234.5], [32, 239], [24, 245]] },
  { name: 'East Australian Current', w: 1.5, kn: 1.2, pts: [[-15, 154], [-25, 154.5], [-30, 154], [-37, 151]] },
  { name: 'Kuroshio', w: 1, kn: 2.0, pts: [[22, 123], [25, 123.5], [30, 129], [34, 138], [36, 142]] },
  { name: 'Alaska Current', w: 2, kn: 0.5, pts: [[50, 225], [55, 224], [58, 213], [56, 200]] },
];

function streamPush(s, lat, lon) {
  const k = Math.cos(lat * Math.PI / 180);
  let best = Infinity, bu = 0, bv = 0;
  for (let i = 0; i < s.pts.length - 1; i++) {
    const [la0, lo0] = s.pts[i], [la1, lo1] = s.pts[i + 1];
    const ax = (lo1 - lo0) * k, ay = la1 - la0;
    const px = (lon - lo0) * k, py = lat - la0;
    const L2 = ax * ax + ay * ay;
    const t = Math.max(0, Math.min(1, (px * ax + py * ay) / L2));
    const d = Math.hypot(px - ax * t, py - ay * t);
    if (d < best) { best = d; const L = Math.sqrt(L2); bu = ax / L; bv = ay / L; }
  }
  if (best >= s.w) return null;
  const f = 1 - (best / s.w) ** 2;
  return { u: bu * s.kn * f, v: bv * s.kn * f };
}

export function getPacificCurrent(lat, lon) {
  let uEast = 0, vNorth = 0;
  const band = (lo, hi, edge = 3) => {
    const a = Math.min(1, Math.max(0, (lat - lo) / edge));
    const b = Math.min(1, Math.max(0, (hi - lat) / edge));
    return Math.min(a, b);
  };
  // Broad drifts, scaled down where a named current takes over.
  uEast -= 0.75 * band(-20, 1);         // South Equatorial Current (west)
  uEast -= 0.6 * band(8, 20);           // North Equatorial Current (west)
  uEast += 0.6 * band(3, 9, 2);         // Equatorial Counter Current (east)
  uEast += 0.55 * band(-58, -38, 5);    // West Wind Drift / Antarctic Circumpolar (east)
  uEast += 0.35 * band(38, 50);         // North Pacific Drift (east)
  for (const s of STREAMS) {
    const p = streamPush(s, lat, lon);
    if (!p) continue;
    // A boundary current replaces most of the broad drift under it.
    const f = Math.hypot(p.u, p.v) / s.kn;
    uEast = uEast * (1 - 0.7 * f) + p.u;
    vNorth = vNorth * (1 - 0.7 * f) + p.v;
  }
  return { uEast, vNorth };
}

MISSIONS.cook.landfalls = LANDFALLS;
MISSIONS.cook.regions = SURVEY_REGIONS;
