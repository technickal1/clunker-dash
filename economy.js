// Clunker Dash's economy: what the upgrades cost, what each level does, what each road pays, and when roads open.
// Pure numbers, no page or drawing, so the tools (tools/econ-sim.js, tools/sim.mjs) and Node tests can load it as is.
//
// Six roads, one car each. The Car is built up 10 levels on each road (save.car runs 0 to 60): level 10 is the
// Clunker fully built and also the Family Wagon's bare frame, once Desert Canyon is open. A road opens when the one
// before it is finished AND its car is fully built. Launcher, Coins and the extras carry over to every road.
// Tuned with tools/econ-sim.js so a family buys something after nearly every run and spends 20 to 30 minutes a road.
'use strict';
const RREcon = (() => {
  const KINDS = ['launcher', 'car', 'income'];
  const ROADS = 6, PER_ROAD = 10;                   // Meadow Hills (Clunker) ... Volcano (Rocket); 10 Car levels each
  const CAR_EVERY = PER_ROAD, TIERS = ROADS;        // older names, still used by the tools
  const LENGTH = [1000, 1500, 2000, 2600, 3300, 4000]; // meters; roads.js has the real flags, these are for the tools
  // Extras are earned by playing, never bought outright and never used up: once earned they stay for good, and coins
  // make them better. Level 0 means not earned yet (it can't be bought); earning one sets level 1.
  // parts: how many pieces of it are hidden on the road; finding them all earns it (game.js places them).
  const EXTRAS = {
    glider: { name: 'Glider', parts: 3, partNames: ['Left wing', 'Right wing', 'Frame'] },
  };
  const MAX = { launcher: 30, car: PER_ROAD * ROADS, income: 20, glider: 5 };
  const clampRoad = r => Math.max(0, Math.min(ROADS - 1, r | 0));

  // ---------- Roads ----------
  // Coins for every meter (and the flag bonuses, times this). Later roads pay more, so the newest road is always the
  // best place to earn and old roads are for fun and records.
  const PAY = [1, 1.6, 2.5, 4, 6.5, 10];
  const pay = road => PAY[clampRoad(road)];
  // Beating a finished road's best time pays this, times the road's pay.
  const timeBonus = road => Math.round(150 * pay(road));
  // How hard each road's surface pulls the car back (m/s²). Longer roads take more: with the faster cars they need,
  // that keeps a run to well under a minute.
  const ROLL = [1.15, 1.45, 1.75, 2.05, 2.35, 2.65];
  // The highest road open in this save. save.roads[i] = { best, time, done }.
  function unlocked(save) {
    let r = 0;
    while (r < ROADS - 1 && save.roads?.[r]?.done && (save.car | 0) >= PER_ROAD * (r + 1)) r++;
    return r;
  }
  // What's still needed to open the next road, or null when every road is open.
  function toUnlock(save) {
    const r = unlocked(save);
    if (r >= ROADS - 1) return null;
    return { road: r + 1, built: Math.min(PER_ROAD, (save.car | 0) - PER_ROAD * r), of: PER_ROAD, finished: !!save.roads?.[r]?.done };
  }
  // The car on screen: which car (tier) and how far it's built, 0 (bare frame) to 10 (finished).
  function carOf(save) {
    const c = save.car | 0, tier = Math.min(Math.floor(c / PER_ROAD), unlocked(save));
    return { tier, stage: Math.min(PER_ROAD, c - PER_ROAD * tier) };
  }
  // The car can be built to the end of the highest open road, no further.
  const carCap = save => PER_ROAD * (unlocked(save) + 1);

  // ---------- Prices ----------
  // Launcher and Coins: base * grow^level all the way up, since every road pays more than the last.
  // Car: each road's 10 levels start from that road's own first price and rise ×1.2 a level.
  const BASE = { launcher: 80, car: 100, income: 150, glider: 400 };
  const GROW = { launcher: 1.2, car: 1.2, income: 1.28, glider: 1.6 };
  const CAR_ROAD = [100, 300, 750, 1900, 4600, 11000]; // the first Car level's price on each road
  const friendly = v => v < 100 ? Math.round(v / 5) * 5 : v < 1000 ? Math.round(v / 10) * 10 : v < 10000 ? Math.round(v / 50) * 50 : v < 100000 ? Math.round(v / 500) * 500 : Math.round(v / 5000) * 5000;
  // Price of going from level n to n+1. Pass the save for the Car, so it knows which roads are open.
  function price(kind, level, save) {
    if (!(kind in MAX)) throw new Error('no upgrade called ' + kind);
    level = level | 0;
    if (level >= MAX[kind]) return Infinity;
    if (kind in EXTRAS) return level < 1 ? Infinity : friendly(BASE[kind] * Math.pow(GROW[kind], level - 1)); // earned first, then upgraded
    if (kind === 'car') {
      if (save && level >= carCap(save)) return Infinity; // finish this road first
      const r = Math.floor(level / PER_ROAD);
      return friendly(CAR_ROAD[r] * Math.pow(GROW.car, level - PER_ROAD * r));
    }
    return friendly(BASE[kind] * Math.pow(GROW[kind], level));
  }

  // ---------- What the levels do ----------
  // Launch speed is the Launcher's spring times the car. A Car level adds a share of speed that differs by road, so
  // a new road's bare frame is exactly as fast as the car just finished, and its 10 levels take the car from about
  // half of the new road to the finish (checked in tools/econ-sim.js).
  const CAR_STEP = [.05, .034, .026, .022, .019, .017];
  function carMult(C) {
    let m = 1;
    for (let r = 0; r < ROADS && C > 0; r++) { const n = Math.min(C, PER_ROAD); m *= Math.pow(1 + CAR_STEP[r], n); C -= n; }
    return m;
  }
  const tier = car => Math.min(TIERS - 1, Math.floor((car | 0) / PER_ROAD)); // the car a Car level belongs to
  // lv is the save, or anything with the levels; lv.road picks the road's surface.
  function stats(lv) {
    const L = lv.launcher | 0, C = Math.min(lv.car | 0, MAX.car), I = lv.income | 0, G = Math.min(lv.glider | 0, MAX.glider), road = clampRoad(lv.road);
    const launch = (16 + 1.2 * L) * carMult(C);
    const roll = ROLL[road] * Math.pow(.985, Math.max(0, C - PER_ROAD * road)); // a better car than the road's own rolls on
    return {
      launch,                                  // m/s at full power
      top: launch * .8,                        // m/s that hills can push it to; a launch or boost over it is kept
      roll,                                    // m/s² the road takes off
      drag: .0002,                             // the air's share of speed²
      climb: Math.max(.55, .92 - .012 * C),    // how much of a hill's pull the car feels going up (down is always .92)
      income: 1 + .25 * I,                     // coins multiplier, for every meter and flag
      pay: pay(road),                          // coins a meter on this road, before the multiplier
      tier: tier(C),
      // the glider: how long its wings hold it up (s), how fast it sinks meanwhile (m/s) and how much speed the air
      // takes (m/s²); null until earned. The air takes a share of the road's own pull, so a glide carries the car
      // a good way but can't skip a whole road.
      glide: G ? { time: 2.6 + .6 * (G - 1), sink: [1.5, 1.3, 1.1, .95, .8][G - 1], drag: roll * (.55 - .05 * (G - 1)) } : null,
    };
  }

  // ---------- Buying ----------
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
  const priceNow = (save, kind) => price(kind, save[kind] | 0, save);
  const canBuy = (save, kind) => (save.coins | 0) >= priceNow(save, kind);
  // Spends the coins and adds the level. Returns what happened, or null if it can't be bought. built is true when
  // this level finished the car for its road. (A new car comes when its road opens, not from a purchase: rebuilt is
  // always -1 now and is kept for older callers.)
  function buy(save, kind) {
    const cost = priceNow(save, kind);
    if (!(save.coins >= cost)) return null;
    save.coins -= cost; save[kind] = (save[kind] | 0) + 1;
    return { kind, level: save[kind], cost, rebuilt: -1, built: kind === 'car' && carOf(save).stage === PER_ROAD };
  }
  // The cheapest thing to buy next, and how many coins short of it the save is (0 = can buy now).
  function next(save) {
    let best = null;
    for (const k of UPGRADES) { const p = priceNow(save, k); if (p < Infinity && (!best || p < best.cost)) best = { kind: k, cost: p }; }
    if (best) best.short = Math.max(0, best.cost - (save.coins | 0));
    return best;
  }
  // Coins paid for Car levels past 10 on the old one-road prices (100 base, ×1.25 a level to 10, then ×1.12),
  // given back when an old save moves to roads.
  function refund(oldCar) {
    let sum = 0;
    for (let l = PER_ROAD; l < Math.min(oldCar | 0, 25); l++) sum += friendly(100 * Math.pow(1.25, 10) * Math.pow(1.12, l - 10));
    return sum;
  }
  return {
    KINDS, EXTRAS, UPGRADES, ROADS, PER_ROAD, CAR_EVERY, TIERS, LENGTH, MAX, BASE, GROW, CAR_ROAD, CAR_STEP, PAY, ROLL,
    price, tier, carOf, carCap, unlocked, toUnlock, pay, timeBonus, stats, canBuy, buy, next, found, hasPart, findPart, refund,
  };
})();
if (typeof module !== 'undefined') module.exports = RREcon;
