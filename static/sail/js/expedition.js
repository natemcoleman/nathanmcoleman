// Expedition supplies for Advanced Mode: fresh water, provisions and antiscorbutics.
// Gentle by design: running short weakens the crew (slower sailing, a cap on canvas) but never ends
// the voyage. Anchoring near land and sending the boats ashore restores stores.
const DAY_SIM_SECONDS = 2880; // one game day (24 game hours × 120 simulated seconds)

export const STORE_MAX = { water: 60, food: 90, citrus: 45 };

export function createExpedition() {
  const st = {
    water: 45, food: 70, citrus: 35, health: 1,
    shoreTimer: 0, warned: {},
  };

  function crewEff() {
    // 100% health → full speed; at worst the crew still sails at 70%.
    return 0.7 + 0.3 * st.health;
  }

  return {
    state: st,
    crewEff,
    reset() { Object.assign(st, { water: 45, food: 70, citrus: 35, health: 1, shoreTimer: 0, warned: {} }); },
    load(d) { if (d) Object.assign(st, { water: d.water ?? 45, food: d.food ?? 70, citrus: d.citrus ?? 35, health: d.health ?? 1 }); },
    save() { return { water: st.water, food: st.food, citrus: st.citrus, health: st.health }; },

    // Returns a message for the toast when something noteworthy happens.
    update(dtSim, { ashore = false, tropical = false } = {}) {
      if (dtSim <= 0) return null;
      const days = dtSim / DAY_SIM_SECONDS;
      let msg = null;
      if (ashore) {
        // Watering and foraging parties: a few game hours tops everything up
        st.water = Math.min(STORE_MAX.water, st.water + days * 120);
        st.food = Math.min(STORE_MAX.food, st.food + days * 90);
        if (tropical) st.citrus = Math.min(STORE_MAX.citrus, st.citrus + days * 60);
        st.health = Math.min(1, st.health + days * 0.5);
      } else {
        st.water = Math.max(0, st.water - days);
        st.food = Math.max(0, st.food - days);
        st.citrus = Math.max(0, st.citrus - days);
        let decay = 0;
        if (st.citrus <= 0) decay += 0.035;  // scurvy sets in after weeks without fresh food
        if (st.water <= 0) decay += 0.08;
        if (st.food <= 0) decay += 0.05;
        if (decay) st.health = Math.max(0, st.health - days * decay);
        else st.health = Math.min(1, st.health + days * 0.02);
      }
      const warn = (key, cond, text) => {
        if (cond && !st.warned[key]) { st.warned[key] = true; msg = text; }
        if (!cond) st.warned[key] = false;
      };
      warn('water', st.water < 8, 'Fresh water is running low. Find land, anchor, and send the boats ashore.');
      warn('citrus', st.citrus <= 0, 'The sauerkraut and citrus are gone. Scurvy will weaken the crew until you find fresh fruit in the tropics.');
      warn('food', st.food < 10, 'Provisions are running low.');
      warn('health', st.health < 0.6, 'The crew is weak: the ship sails slower until they recover ashore.');
      return msg;
    },
  };
}
