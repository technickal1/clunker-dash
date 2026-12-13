// Clunker Dash's economy: what the three upgrades cost, what each level does, and when the car rebuilds.
// Pure numbers, no page or drawing, so tools/econ-sim.js (and Node tests) can load it as is.
// Tuned so a family can buy something after nearly every run: see tools/econ-sim.js for the numbers it was checked with.
'use strict';
const RREcon = (() => {
  const KINDS = ['launcher', 'car', 'income'];
  const CAR_EVERY = 5;                              // the car rebuilds into the next one every 5 Car levels
  const TIERS = 6;                                  // Clunker, Family Wagon, Trail Truck, Hot Hatch, Thunder GT, Rocket
  // Extras are earned by playing, never bought outright and never used up: once earned they stay for good, and coins
  // make them better. Level 0 means not earned yet (it can't be bought); earning one sets level 1.
  // parts: how many pieces of it are hidden on the road; finding them all earns it (game.js places them).
  const EXTRAS = {
    glider: { name: 'Glider', parts: 3, partNames: ['Left wing', 'Right wing', 'Frame'] },
  };
  const MAX = { launcher: 30, car: CAR_EVERY * (TIERS - 1), income: 20, glider: 5 };
  // Price of going from level n to n+1: base * grow^n, then rounded to a friendly number.
  const BASE = { launcher: 80, car: 100, income: 150, glider: 400 };
  const GROW = { launcher: 1.25, car: 1.25, income: 1.3, glider: 1.6 };
  let TAPER = 10, LATE = 1.12; // from level 10 on, each level costs ×1.12 more instead
  const friendly = v => v < 100 ? Math.round(v / 5) * 5 : v < 1000 ? Math.round(v / 10) * 10 : v < 10000 ? Math.round(v / 50) * 50 : Math.round(v / 500) * 500;
  function price(kind, level) {
    if (!(kind in MAX)) throw new Error('no upgrade called ' + kind);
    level = level | 0;
    if (level >= MAX[kind]) return Infinity;
    if (kind in EXTRAS) return level < 1 ? Infinity : friendly(BASE[kind] * Math.pow(GROW[kind], level - 1)); // earned first, then upgraded
    // past TAPER levels prices climb more gently: runs stop paying more once the road is finished, so a steep curve
    // there means runs with nothing to buy
    const steep = Math.min(level, TAPER), gentle = level - steep;
    return friendly(BASE[kind] * Math.pow(GROW[kind], steep) * Math.pow(LATE, gentle));
  }
  const tier = car => Math.min(TIERS - 1, Math.floor((car | 0) / CAR_EVERY));
  // What the levels do to the car. lv is the save, or anything with launcher, car and income levels.
  function stats(lv) {
    const L = lv.launcher | 0, C = lv.car | 0, I = lv.income | 0, G = Math.min(lv.glider | 0, MAX.glider), T = tier(C);
    return {
      launch: (16 + L) * (1 + .05 * C),               // m/s at full power: a better car also leaves the spring faster
      top: 24 + 1.6 * C + 4 * T,                      // m/s that hills can push it to; a launch or boost over it is kept
      roll: 1.1 * Math.pow(.98, C),                   // m/s² the road takes off
      climb: Math.max(.5, .92 - .018 * C - .03 * T),  // how much of a hill's pull the car feels going up (down is always .92)
      income: 1 + .25 * I,                            // coins for every meter and flag
      tier: T,
      // the glider: how long its wings hold it up (s), how fast it sinks meanwhile (m/s) and how much speed the air takes
      // (m/s²); null until earned. After that time the wings fold and the car drops like any jump.
      glide: G ? { time: 2.6 + .8 * (G - 1), sink: [1.5, 1.3, 1.1, .95, .8][G - 1], drag: .12 } : null,
    };
  }
  const UPGRADES = [...KINDS, ...Object.keys(EXTRAS)]; // everything the garage can sell a level of
  // Parts of an extra found so far, kept in save.parts[id] as one bit a part. Returns the new count, and earns the
  // extra (level 1) when the last one is found.
  const found = (save, id) => { let m = save.parts?.[id] | 0, n = 0; while (m) { n += m & 1; m >>= 1; } return n; };
  const hasPart = (save, id, i) => !!((save.parts?.[id] | 0) & (1 << i));
  function findPart(save, id, i) {
    if (hasPart(save, id, i)) return null;
    save.parts = { ...save.parts, [id]: (save.parts?.[id] | 0) | (1 << i) };
    const n = found(save, id), all = n >= EXTRAS[id].parts;
    if (all && !(save[id] | 0)) save[id] = 1;
    return { id, part: i, found: n, of: EXTRAS[id].parts, earned: all };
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
    for (const k of UPGRADES) { const p = price(k, save[k] | 0); if (p < Infinity && (!best || p < best.cost)) best = { kind: k, cost: p }; }
    if (best) best.short = Math.max(0, best.cost - (save.coins | 0));
    return best;
  }
  return { KINDS, EXTRAS, UPGRADES, found, hasPart, findPart, CAR_EVERY, TIERS, MAX, BASE, GROW, price, setTaper(t, l) { TAPER = t; LATE = l; }, tier, stats, canBuy, buy, next };
})();
if (typeof module !== 'undefined') module.exports = RREcon;
