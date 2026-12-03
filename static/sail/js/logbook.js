import { ISLANDS, getFogPercent } from './world.js';
import { SHIP_TIERS } from './ship.js';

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

export function createLogbook({ getActiveTierIndex, onSelectShipTier, isNearHarbor, earthTheater = null, getFogGrid = null }) {
  const modal = document.getElementById('log-modal');
  const bodyEl = document.getElementById('log-body');
  const closeBtn = document.getElementById('log-close-btn');
  const tabIslandsBtn = document.getElementById('log-tab-islands');
  const tabFleetBtn = document.getElementById('log-tab-fleet');
  const tabPrinciplesBtn = document.getElementById('log-tab-principles');
  const badgeBtnCount = document.getElementById('log-btn-count');

  let openState = false;
  let activeTab = 'islands';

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

    if (useReal) {
      const pct = getFogGrid ? getFogPercent(getFogGrid()) : 0;
      tabIslandsBtn.textContent = `Real-World Survey (${pct}%)`;
    } else {
      tabIslandsBtn.textContent = `Charted Islands (${islCount}/${ISLANDS.length})`;
    }
    tabFleetBtn.textContent = `Fleet & Vessels (${fleetCount}/${SHIP_TIERS.length})`;
    tabPrinciplesBtn.textContent = `Navigation Principles (${priCount}/${PRINCIPLES.length})`;
    if (badgeBtnCount) badgeBtnCount.textContent = `Log ${priCount}/${PRINCIPLES.length}`;
  }

  function render() {
    refreshCounts();
    bodyEl.innerHTML = '';

    if (activeTab === 'islands') {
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
      SHIP_TIERS.forEach((tier, idx) => {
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