import { ISLANDS, getFogPercent, formatLat, formatLon } from './world.js?v=20261210g';
import { SHIP_TIERS } from './ship.js?v=20261210g';

const PRINCIPLES = [
  {
    id: 'dead-reckoning',
    title: 'Dead Reckoning (DR)',
    tag: 'COURSE & SPEED',
    unlocked: true,
    summary: 'Estimating position by advancing your last fix along your compass heading at the speed measured by your chip log. Unseen ocean currents slowly push your true position away from your DR track.',
  },
  {
    id: 'meridian-altitude',
    title: 'Meridian Altitude (Noon Sight)',
    tag: 'SOLAR LATITUDE',
    unlocked: false,
    summary: 'At local solar noon, the Sun crosses your north–south meridian at its highest arc. Subtracting its peak altitude (H₀) from 90° yields your Zenith Distance (z)—your angular distance from the Sun’s overhead latitude.',
  },
  {
    id: 'solar-declination',
    title: 'Seasonal Solar Declination (δ)',
    tag: 'NAUTICAL ALMANAC',
    unlocked: true,
    summary: 'Because Earth’s axis tilts 23.4°, the Sun’s overhead latitude migrates between 23.4° N (June) and 23.4° S (December). Mariners look up today’s declination in the Nautical Almanac and combine it with Zenith Distance: Lat = δ ± z.',
  },
  {
    id: 'pole-star',
    title: 'Celestial Pole Star Sights',
    tag: 'NIGHT NAVIGATION',
    unlocked: false,
    summary: 'Because Earth’s rotational axis points toward the Celestial Poles, the altitude of Polaris (north) or the South Celestial Pole near Acrux (south) above your horizon equals your latitude at any hour of the night.',
  },
  {
    id: 'running-latitude',
    title: 'Running Down the Latitude',
    tag: 'PRE-CHRONOMETER TACTIC',
    unlocked: false,
    summary: 'Before reliable sea clocks existed, mariners sailed north or south until reaching their destination’s exact latitude, then turned due East or West along that parallel until land appeared.',
  },
  {
    id: 'longitude-problem',
    title: 'The Longitude Problem (15°/hr)',
    tag: 'EARTH ROTATION',
    unlocked: false,
    summary: 'Earth rotates 360° in 24 hours—15° every hour. Every 4 minutes of time difference between your local solar noon (12:00) and Greenwich Mean Time equals 1° of longitude East or West.',
  },
  {
    id: 'chronometer',
    title: 'The Marine Chronometer',
    tag: 'PRECISION TIMEKEEPING',
    unlocked: false,
    summary: 'Unlike pendulum clocks ruined by rolling waves, Larcum Kendall’s K1 chronometer carried by Captain Cook kept Greenwich time across months at sea, turning every noon sight into a true 2D latitude-and-longitude fix.',
  },
  {
    id: 'signal-guns',
    title: 'Signal Guns & Echoes',
    tag: 'GUNS AT SEA',
    unlocked: false,
    summary: 'Ships fired guns to salute a fort, to call boats back, and to keep company in fog. A navigator could even judge the distance to unseen cliffs from the echo: sound travels about 343 m a second, so an echo after 6 seconds means the shore is about 1 km away.',
  },
  {
    id: 'lunar-distance',
    title: 'Lunar Distances',
    tag: 'LONGITUDE WITHOUT A CLOCK',
    unlocked: false,
    summary: 'The Moon moves about its own width (½°) every hour against the Sun and stars, so the sky is a clock anyone on Earth can read. Measure the angle between the Moon and the Sun or a bright star, look it up in Maskelyne\'s Nautical Almanac (1767) to get Greenwich time, and compare with local time: 15° of longitude per hour. Cook fixed longitudes this way on his first voyage.',
  },
  {
    id: 'leeway',
    title: 'Leeway & Trimming the Yards',
    tag: 'ADVANCED SAILING',
    unlocked: false,
    summary: 'A square-rigger could not sail closer than about six points (67°) to the wind, so she zig-zagged (tacked) to make ground upwind. Close-hauled she also slid sideways, making leeway of 5° or more, which navigators estimated and added to their dead reckoning. The yards were braced round to suit the wind: square when running, sharp up when close-hauled.',
  },
  {
    id: 'scurvy',
    title: 'Water, Provisions & Scurvy',
    tag: 'EXPEDITION SUPPLIES',
    unlocked: false,
    summary: 'Long voyages were limited by fresh water and by scurvy, a vitamin C deficiency that killed more sailors than storms or battle. Cook carried sauerkraut and malt, and gathered fresh fruit and greens at every landfall. He did not lose a single man to scurvy on his first voyage.',
  },
  {
    id: 'triangulation',
    title: 'Running Survey & Triangulation',
    tag: 'COASTAL MAPPING',
    unlocked: false,
    summary: 'Captain Cook charted unfamiliar coasts by taking compass bearings to prominent peaks from two separate ship positions. Where two Lines of Position intersect, the landmark’s true location is fixed on the chart.',
  },
  {
    id: 'lead-line',
    title: 'Lead Line Soundings',
    tag: 'BATHYMETRY & REEFS',
    unlocked: false,
    summary: 'A tapered lead weight armed with tallow is cast ahead of the bow on a marked hemp line. It measures depth in fathoms (6 feet) and brings up bottom samples—sand, mud, or coral—warning of shoals.',
  },
];

export function createLogbook({ getVoyage = null, getActiveTierIndex, getShipName = (i) => SHIP_TIERS[i].name, isStoryFleet = () => false, canBoardStoryShip = () => false, isStoryShipLost = () => false, onSelectShipTier, isNearHarbor, earthTheater = null, getFogGrid = null }) {
  const modal = document.getElementById('log-modal');
  const bodyEl = document.getElementById('log-body');
  const closeBtn = document.getElementById('log-close-btn');
  const tabIslandsBtn = document.getElementById('log-tab-islands');
  const tabFleetBtn = document.getElementById('log-tab-fleet');
  const tabPrinciplesBtn = document.getElementById('log-tab-principles');
  const badgeBtnCount = document.getElementById('log-btn-count');

  let openState = false;
  let activeTab = 'fleet';

  function unlockPrinciple(id) {
    const p = PRINCIPLES.find((x) => x.id === id);
    if (p) p.unlocked = true;
    refreshCounts();
  }

  function getUnlockedIds() {
    return PRINCIPLES.filter((p) => p.unlocked).map((p) => p.id);
  }

  function restoreUnlockedIds(ids) {
    if (!Array.isArray(ids)) return;
    PRINCIPLES.forEach((p) => { if (ids.includes(p.id)) p.unlocked = true; });
    refreshCounts();
  }

  function refreshCounts() {
    const useReal = earthTheater && earthTheater.isActive();
    const islCount = ISLANDS.filter((i) => i.charted).length;
    const fleetCount = SHIP_TIERS.filter((t) => t.isUnlocked(ISLANDS)).length;
    const priCount = PRINCIPLES.filter((p) => p.unlocked).length;

    const voyage = getVoyage ? getVoyage() : null;
    if (voyage && voyage.active) {
      const found = voyage.landfalls.filter((l) => l.found).length;
      tabIslandsBtn.textContent = `Voyage Log (${found}/${voyage.landfalls.length})`;
    } else if (useReal) {
      const pct = getFogGrid ? getFogPercent(getFogGrid()) : 0;
      tabIslandsBtn.textContent = `Real-World Survey (${pct}%)`;
    } else {
      tabIslandsBtn.textContent = `Charted Islands (${islCount}/${ISLANDS.length})`;
    }
    tabFleetBtn.textContent = isStoryFleet() ? 'Fleet & Vessels' : `Fleet & Vessels (${fleetCount}/${SHIP_TIERS.length})`;
    tabPrinciplesBtn.textContent = `Navigation Principles (${priCount}/${PRINCIPLES.length})`;
    if (badgeBtnCount) badgeBtnCount.textContent = 'Logbook';
  }

  function render() {
    refreshCounts();
    bodyEl.innerHTML = '';

    if (activeTab === 'islands') {
      const voyage = getVoyage ? getVoyage() : null;
      if (voyage && voyage.active) {
        const head = document.createElement('div');
        head.className = 'log-card active-ship';
        const charted = voyage.regions.filter((r) => r.charted).length;
        head.innerHTML = `
          <div class="log-card-top">
            <span class="mono tiny text-sage">COASTLINE SURVEYS</span>
            <span class="mono tiny text-gold">${charted}/${voyage.regions.length} CHARTED</span>
          </div>
          <div class="log-card-copy">${voyage.regions.map((r) => `${r.charted ? '✓' : '·'} ${r.name}: ${Math.round(r.pct * 100)}% of coast seen${r.charted ? '' : ` (need ${Math.round(r.need * 100)}%)`}`).join('<br/>')}</div>
          <div class="log-card-meta mono">Sail close along a coast or mark spyglass bearings on it to lift the fog. Source: GEBCO world elevation.</div>
        `;
        bodyEl.appendChild(head);
        for (const lf of voyage.landfalls) {
          const card = document.createElement('div');
          const isNext = lf.id === voyage.nextId;
          card.className = `log-card ${lf.found ? '' : 'locked'}`;
          card.innerHTML = lf.found ? `
            <div class="log-card-top">
              <span class="mono tiny text-sage">VOYAGE ${lf.voyage} · ${lf.year}</span>
              <span class="mono tiny text-gold">${formatLat(lf.lat)} · ${formatLon(lf.lon)}</span>
            </div>
            <div class="log-card-title">${lf.name}</div>
            <div class="log-card-copy">${lf.notes}</div>
          ` : `
            <div class="log-card-top">
              <span class="mono tiny ${isNext ? 'text-gold' : 'muted'}">${isNext ? 'CURRENT ORDERS' : `VOYAGE ${lf.voyage}`}</span>
              <span class="mono tiny muted">NOT YET FOUND</span>
            </div>
            <div class="log-card-title">${isNext ? lf.name : 'Unknown landfall'}</div>
            <div class="log-card-copy">${isNext ? lf.clue : 'Complete earlier orders to learn more.'}</div>
          `;
          bodyEl.appendChild(card);
        }
        const rumorsFound = voyage.rumors.filter((r) => r.found).length;
        const rh = document.createElement('div');
        rh.className = 'log-card active-ship';
        rh.innerHTML = `
          <div class="log-card-top">
            <span class="mono tiny text-sky">RUMOURED ISLANDS · FREE EXPLORATION</span>
            <span class="mono tiny text-gold">${rumorsFound}/${voyage.rumors.length} FOUND</span>
          </div>
          <div class="log-card-copy">Sailors' tales place these islands only roughly. They are marked on the chart with dotted circles: the real island is somewhere near.</div>
        `;
        bodyEl.appendChild(rh);
        for (const r of voyage.rumors) {
          const card = document.createElement('div');
          card.className = `log-card ${r.found ? '' : 'locked'}`;
          card.innerHTML = r.found ? `
            <div class="log-card-top">
              <span class="mono tiny text-sage">RUMOUR CONFIRMED</span>
              <span class="mono tiny text-gold">${formatLat(r.lat)} · ${formatLon(r.lon)}</span>
            </div>
            <div class="log-card-title">${r.name}</div>
            <div class="log-card-copy">${r.notes}</div>
          ` : `
            <div class="log-card-top">
              <span class="mono tiny muted">RUMOUR</span>
              <span class="mono tiny muted">REPORTED NEAR ${formatLat(r.rumorLat, 0)} · ${formatLon(r.rumorLon, 0)}</span>
            </div>
            <div class="log-card-title">Unconfirmed island</div>
            <div class="log-card-copy">“${r.rumor}”</div>
          `;
          bodyEl.appendChild(card);
        }
        return;
      }
      if (earthTheater && earthTheater.isActive()) {
        const m = earthTheater.getManifest();
        const pct = getFogGrid ? getFogPercent(getFogGrid()) : 0;
        const card = document.createElement('div');
        card.className = 'log-card active-ship';
        card.innerHTML = `
          <div class="log-card-top">
            <span class="mono tiny text-sage">NASA REAL-WORLD THEATER</span>
            <span class="mono tiny text-gold">${pct}% CHARTED</span>
          </div>
          <div class="log-card-title">${m.title}</div>
          <div class="log-card-copy">
            Bounds: ${Math.abs(m.minLat).toFixed(1)}°S to ${Math.abs(m.maxLat).toFixed(1)}°S · ${m.minLon.toFixed(1)}°E to ${m.maxLon.toFixed(1)}°E.<br/>
            Sail along the coast to lift the chart fog of war and cast your Lead Line [L] to record real bathymetry soundings.
          </div>
          <div class="log-card-meta mono">Source: ${m.credit || 'NASA Visible Earth'}</div>
        `;
        bodyEl.appendChild(card);
        return;
      }

      for (const isl of ISLANDS) {
        const card = document.createElement('div');
        card.className = `log-card ${isl.charted ? '' : 'locked'}`;
        if (isl.charted) {
          card.innerHTML = `
            <div class="log-card-top">
              <span class="mono tiny text-sage">COASTLINE CHARTED</span>
              <span class="mono tiny text-gold">${Math.abs(isl.lat).toFixed(1)}° S · ${isl.lon.toFixed(1)}° E</span>
            </div>
            <div class="log-card-title">${isl.name}</div>
            <div class="log-card-copy">${isl.notes}</div>
            <div class="log-card-meta mono">Reef Soundings: ${isl.reefsMapped ? 'COMPLETE (BATHYMETRY MAPPED)' : 'PENDING — CAST LEAD LINE [L]'}</div>
          `;
        } else {
          card.innerHTML = `
            <div class="log-card-top">
              <span class="mono tiny muted">UNCHARTED RUMOR</span>
              <span class="mono tiny muted">??.?° S · ???.?° E</span>
            </div>
            <div class="log-card-title">Unverified Landfall</div>
            <div class="log-card-copy">“${isl.rumor}”</div>
            <div class="log-card-meta mono">Sight through Spyglass [Q] & mark 2 bearings to ink coastline.</div>
          `;
        }
        bodyEl.appendChild(card);
      }
    } else if (activeTab === 'fleet') {
      const currentIdx = getActiveTierIndex();
      const inPort = isNearHarbor();
      const story = isStoryFleet();
      SHIP_TIERS.forEach((tier, idx) => {
        if (story) {
          // A historical fleet: list the voyage's ships by name; the story picks which you sail
          const isCurrent = idx === currentIdx;
          const lost = isStoryShipLost(idx);
          const canBoard = !isCurrent && canBoardStoryShip(idx);
          const status = isCurrent ? 'YOUR SHIP' : lost ? 'LOST' : canBoard ? 'READY TO BOARD' : 'LOCKED';
          const card = document.createElement('div');
          card.className = `log-card ${isCurrent ? 'active-ship' : lost || !canBoard ? 'locked' : ''}`;
          card.innerHTML = `
            <div class="log-card-top">
              <span class="mono tiny text-sky">${['SMALL SHIP', 'MEDIUM SHIP', 'LARGE SHIP'][idx]}</span>
              <span class="mono tiny ${isCurrent ? 'text-sage' : 'text-gold'}">${status}</span>
            </div>
            <div class="log-card-title">${getShipName(idx)}</div>
            <div class="stat-pills">
              <span class="stat-pill">SPEED ${Math.round(tier.speedMult * 100)}%</span>
              <span class="stat-pill">DECK SWAY ${Math.round(tier.swayMult * 100)}%</span>
            </div>
          `;
          if (canBoard) {
            const btn = document.createElement('button');
            btn.className = 'btn-primary small-btn';
            btn.style.marginTop = '8px';
            btn.textContent = `Move your flag to the ${getShipName(idx)}`;
            btn.addEventListener('click', () => { onSelectShipTier(idx); render(); });
            card.appendChild(btn);
          } else if (!isCurrent && !lost) {
            const meta = document.createElement('div');
            meta.className = 'log-card-meta mono';
            meta.textContent = idx === 1 ? 'Unlocks after 3 landfalls.' : 'Unlocks after 7 landfalls and 2 coasts charted.';
            card.appendChild(meta);
          }
          bodyEl.appendChild(card);
          return;
        }
        const unlocked = tier.isUnlocked(ISLANDS);
        const isCurrent = idx === currentIdx;
        const card = document.createElement('div');
        card.className = `log-card ${unlocked ? (isCurrent ? 'active-ship' : '') : 'locked'}`;
        card.innerHTML = `
          <div class="log-card-top">
            <span class="mono tiny ${unlocked ? 'text-sky' : 'muted'}">${tier.subtitle.toUpperCase()}</span>
            <span class="mono tiny ${isCurrent ? 'text-sage' : 'text-gold'}">${isCurrent ? 'ACTIVE COMMAND' : unlocked ? 'READY IN PORT' : 'LOCKED'}</span>
          </div>
          <div class="log-card-title">${tier.name}</div>
          <div class="log-card-copy">${tier.desc}</div>
          <div class="stat-pills">
            <span class="stat-pill">SPEED ${Math.round(tier.speedMult * 100)}%</span>
            <span class="stat-pill">DECK SWAY ${Math.round(tier.swayMult * 100)}%</span>
            <span class="stat-pill">LOOKOUT ${(tier.spyglassRange / 1852).toFixed(1)} nm</span>
          </div>
        `;
        if (unlocked && !isCurrent) {
          const btn = document.createElement('button');
          btn.className = inPort ? 'btn-primary small-btn' : 'chip-btn';
          btn.style.marginTop = '8px';
          btn.textContent = inPort ? `Board ${tier.name}` : 'Return to Port Endeavour to Board';
          btn.disabled = !inPort;
          btn.addEventListener('click', () => {
            onSelectShipTier(idx);
            render();
          });
          card.appendChild(btn);
        } else if (!unlocked) {
          const meta = document.createElement('div');
          meta.className = 'log-card-meta mono';
          meta.textContent = `Unlock: ${tier.unlockText}`;
          card.appendChild(meta);
        }
        bodyEl.appendChild(card);
      });
    } else {
      for (const p of PRINCIPLES) {
        const card = document.createElement('div');
        card.className = `log-card ${p.unlocked ? '' : 'locked'}`;
        if (p.unlocked) {
          card.innerHTML = `
            <div class="log-card-top"><span class="mono tiny text-sky">${p.tag}</span><span class="mono tiny text-sage">MASTERED</span></div>
            <div class="log-card-title">${p.title}</div>
            <div class="log-card-copy">${p.summary}</div>
          `;
        } else {
          card.innerHTML = `
            <div class="log-card-top"><span class="mono tiny muted">${p.tag}</span><span class="mono tiny muted">LOCKED</span></div>
            <div class="log-card-title">Undiscovered Technique</div>
            <div class="log-card-copy">Use your instruments and chart new islands to unlock this entry.</div>
          `;
        }
        bodyEl.appendChild(card);
      }
    }
  }

  function open(tab = null) {
    if (tab) activeTab = tab;
    openState = true;
    tabIslandsBtn.classList.toggle('on', activeTab === 'islands');
    tabFleetBtn.classList.toggle('on', activeTab === 'fleet');
    tabPrinciplesBtn.classList.toggle('on', activeTab === 'principles');
    render();
    modal.classList.remove('hidden');
  }

  function close() {
    openState = false;
    modal.classList.add('hidden');
  }

  tabIslandsBtn.addEventListener('click', () => open('islands'));
  tabFleetBtn.addEventListener('click', () => open('fleet'));
  tabPrinciplesBtn.addEventListener('click', () => open('principles'));
  closeBtn.addEventListener('click', close);

  return {
    isOpen: () => openState,
    open, close, unlockPrinciple, getUnlockedIds, restoreUnlockedIds, refreshCounts,
  };
}