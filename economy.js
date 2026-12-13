// Clunker Dash's economy: what the three upgrades cost, what each level does, and when the car rebuilds.
// Pure numbers, no page or drawing, so tools/econ-sim.js (and Node tests) can load it as is.
// Tuned so a family can buy something after nearly every run: see tools/econ-sim.js for the numbers it was checked with.
'use strict';
const RREcon = (() => {
  const KINDS = ['launcher', 'car', 'income'];
  const CAR_EVERY = 5;                              // the car rebuilds into the next one every 5 Car levels
  const TIERS = 6;                                  // Clunker, Family Wagon, Trail Truck, Hot Hatch, Thunder GT, Rocket
  const MAX = { launcher: 30, car: CAR_EVERY * (TIERS - 1), income: 20 };
  // Price of going from level n to n+1: base * grow^n, then rounded to a friendly number.
  const BASE = { launcher: 80, car: 100, income: 150 };
  const GROW = { launcher: 1.25, car: 1.25, income: 1.3 };
  let TAPER = 10, LATE = 1.12; // from level 10 on, each level costs ×1.12 more instead
  const friendly = v => v < 100 ? Math.round(v / 5) * 5 : v < 1000 ? Math.round(v / 10) * 10 : v < 10000 ? Math.round(v / 50) * 50 : Math.round(v / 500) * 500;
  function price(kind, level) {
    if (!(kind in MAX)) throw new Error('no upgrade called ' + kind);
    level = level | 0;
    if (level >= MAX[kind]) return Infinity;
    // past TAPER levels prices climb more gently: runs stop paying more once the road is finished, so a steep curve
    // there means runs with nothing to buy
    const steep = Math.min(level, TAPER), gentle = level - steep;
    return friendly(BASE[kind] * Math.pow(GROW[kind], steep) * Math.pow(LATE, gentle));
  }
  const tier = car => Math.min(TIERS - 1, Math.floor((car | 0) / CAR_EVERY));
  // What the levels do to the car. lv is the save, or anything with launcher, car and income levels.
  function stats(lv) {
    const L = lv.launcher | 0, C = lv.car | 0, I = lv.income | 0, T = tier(C);
    return {
      launch: (16 + L) * (1 + .05 * C),               // m/s at full power: a better car also leaves the spring faster
      top: 24 + 1.6 * C + 4 * T,                      // m/s that hills can push it to; a launch or boost over it is kept
      roll: 1.1 * Math.pow(.98, C),                   // m/s² the road takes off
      climb: Math.max(.5, .92 - .018 * C - .03 * T),  // how much of a hill's pull the car feels going up (down is always .92)
      income: 1 + .25 * I,                            // coins for every meter and flag
      tier: T,
    };
  }
  const canBuy = (save, kind) => (save.coins | 0) >= price(kind, save[kind] | 0);
  // Spends the coins and adds the level. Returns what happened, or null if it can't be bought.
  function buy(save, kind) {
    const cost = price(kind, save[kind] | 0);
    if (!(save.coins >= cost)) return null;
    const before = tier(save.car);
    save.coins -= cost; save[kind] = (save[kind] | 0) + 1;
    return { kind, level: save[kind], cost, rebuilt: kind === 'car' && tier(save.car) !== before ? tier(save.car) : -1 };
  }
  // The cheapest thing to buy next, and how many coins short of it the save is (0 = can buy now).
  function next(save) {
    let best = null;
    for (const k of KINDS) { const p = price(k, save[k] | 0); if (p < Infinity && (!best || p < best.cost)) best = { kind: k, cost: p }; }
    if (best) best.short = Math.max(0, best.cost - (save.coins | 0));
    return best;
  }
  return { KINDS, CAR_EVERY, TIERS, MAX, BASE, GROW, price, setTaper(t, l) { TAPER = t; LATE = l; }, tier, stats, canBuy, buy, next };
})();
if (typeof module !== 'undefined') module.exports = RREcon;
