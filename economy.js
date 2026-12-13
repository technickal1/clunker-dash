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
  // road: the road (0 = Meadow Hills) whose 3 parts earn it. Every extra works by itself once built; nothing to press.
  // hint: what the end card says the run it is built.
  const EXTRAS = {
    glider: { name: 'Glider', full: 'hang glider', road: 0, parts: 3, partNames: ['Left wing', 'Right wing', 'Frame'], hint: 'Hit a ramp to fly.' },
    turbo: { name: 'Turbo', full: 'turbo', road: 1, parts: 3, partNames: ['Nozzle', 'Tank', 'Spark plug'], hint: 'It fires by itself when a climb slows you.' },
    plow: { name: 'Snowplow', full: 'snowplow', road: 2, parts: 3, partNames: ['Blade', 'Left arm', 'Right arm'], hint: 'Snow, bushes and cones can\'t slow you now.' },
    bounce: { name: 'Springs', full: 'bounce springs', road: 3, parts: 3, partNames: ['Front spring', 'Back spring', 'Pump'], hint: 'Every landing bounces you on.' },
    chute: { name: 'Parachute', full: 'parachute', road: 4, parts: 3, partNames: ['Canopy', 'Lines', 'Pack'], hint: 'It opens by itself when you fall.' },
    shield: { name: 'Shield', full: 'heat shield', road: 5, parts: 3, partNames: ['Nose plate', 'Side plates', 'Cooler'], hint: 'Nothing can crash your car now.' },
  };
  const MAX = { launcher: 8 * ROADS, car: PER_ROAD * ROADS, income: 5 * ROADS, glider: 5 };
  const clampRoad = r => Math.max(0, Math.min(ROADS - 1, r | 0));

  // ---------- Roads ----------
  // Coins for every meter (and the flag bonuses, times this). Later roads pay more, so the newest road is always the
  // best place to earn and old roads are for fun and records.
  const PAY = [1, 1.3, 1.6, 2, 2.5, 3];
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

  // ---------- Prices ----------
  // Each road has its own share of every upgrade: 10 Car levels, 8 Launcher levels and 5 Coins levels. They carry
  // over, but more can only be bought once the next road is open, so no road can be skipped by piling on Launcher, and
  // every road has something new to buy. On road r, an upgrade's levels cost SCALE[r] * BASE * GROW^(level on this
  // road): cheap at the start of each road, dearer towards its end.
  const PER = { launcher: 8, car: PER_ROAD, income: 5 };
  const BASE = { launcher: 80, car: 100, income: 150, glider: 400 };
  const GROW = { launcher: 1.15, car: 1.15, income: 1.2, glider: 1.6 };
  const SCALE = [2.2, 21.8, 58.3, 135, 280, 532]; // each road's prices, from what it pays (tools/econ-calibrate.js --prices)
  // Extras: 5 levels each, priced like the road they're found on (the glider's 400 on Meadow Hills, scaled up).
  for (const [k, x] of Object.entries(EXTRAS)) { MAX[k] = 5; BASE[k] = Math.round(400 * SCALE[x.road] / SCALE[0]); GROW[k] = 1.6; }
  const friendly = v => v < 100 ? Math.round(v / 5) * 5 : v < 1000 ? Math.round(v / 10) * 10 : v < 10000 ? Math.round(v / 50) * 50 : v < 100000 ? Math.round(v / 500) * 500 : Math.round(v / 5000) * 5000;
  // How many levels of an upgrade the open roads allow. A car built but stuck short of the finish may also take the
  // next road's Launcher levels, so a family that can't reach the finish yet always has a way to get there.
  function cap(kind, save) {
    if (!(kind in PER)) return MAX[kind];
    const r = unlocked(save), stuck = kind === 'launcher' && (save.car | 0) >= PER_ROAD * (r + 1) && !save.roads?.[r]?.done;
    return Math.min(MAX[kind], PER[kind] * (r + 1 + stuck));
  }
  // Price of going from level n to n+1; Infinity at the top, or past what the open roads allow (pass the save).
  function price(kind, level, save) {
    if (!(kind in MAX)) throw new Error('no upgrade called ' + kind);
    level = level | 0;
    if (level >= MAX[kind] || save && level >= cap(kind, save)) return Infinity;
    if (kind in EXTRAS) return level < 1 ? Infinity : friendly(BASE[kind] * Math.pow(GROW[kind], level - 1)); // earned first, then upgraded
    const r = Math.min(ROADS - 1, Math.floor(level / PER[kind]));
    return friendly(SCALE[r] * BASE[kind] * Math.pow(GROW[kind], level - PER[kind] * r));
  }
  const carCap = save => cap('car', save);

  // ---------- What the levels do ----------
  // Launch speed is the Launcher's spring times the car. A Car level adds a share of speed that differs by road, so
  // a new road's bare frame is exactly as fast as the car just finished, and its 10 levels take the car from about
  // half of the new road to the finish (checked in tools/econ-sim.js).
  const CAR_STEP = [.074, .019, .025, .016, .019, .016];
  function carMult(C) {
    let m = 1;
    for (let r = 0; r < ROADS && C > 0; r++) { const n = Math.min(C, PER_ROAD); m *= Math.pow(1 + CAR_STEP[r], n); C -= n; }
    return m;
  }
  const tier = car => Math.min(TIERS - 1, Math.floor((car | 0) / PER_ROAD)); // the car a Car level belongs to
  const spring = L => 16 + .75 * L; // the Launcher's push, m/s at full power before the car's share
  // lv is the save, or anything with the levels; lv.road picks the road's surface.
  function stats(lv) {
    const L = lv.launcher | 0, C = Math.min(lv.car | 0, MAX.car), I = lv.income | 0, G = Math.min(lv.glider | 0, MAX.glider), road = clampRoad(lv.road);
    const X = k => Math.min(lv[k] | 0, MAX[k]), pick = (k, a) => X(k) ? a[X(k) - 1] : 0; // an extra's level, and its number at that level
    const launch = spring(L) * carMult(C);
    const roll = ROLL[road] * Math.pow(.985, Math.max(0, C - PER_ROAD * road)); // a better car than the road's own rolls on
    return {
      launch,                                  // m/s at full power
      top: launch * .8,                        // m/s that hills can push it to; a launch or boost over it is kept
      roll,                                    // m/s² the road takes off
      drag: .0002,                             // the air's share of speed²
      climb: Math.max(.55, .92 - .012 * C),    // how much of a hill's pull the car feels going up (down is always .92)
      income: 1 + .15 * I,                     // coins multiplier, for every meter and flag
      pay: pay(road),                          // coins a meter on this road, before the multiplier
      tier: tier(C),
      // the glider: how long its wings hold it up (s), how fast it sinks meanwhile (m/s) and how much speed the air
      // takes (m/s²); null until earned. One glide covers at most 7.5% to 13.5% of the road (by Glider level) at
      // the car's launch speed, and the air takes most of what the road would, so gliding carries the car well
      // but never skips a whole road, however fast the car.
      glide: G ? { time: Math.min(2.6 + .6 * (G - 1), (.06 + .015 * G) * LENGTH[road] / launch), sink: [1.5, 1.3, 1.1, .95, .8][G - 1], drag: roll * (.8 - .05 * (G - 1)) } : null,
      // The road extras, null until built. Turbo: fires by itself when a climb has slowed the car, pushing (m/s²) for
      // time (s), charges times a run.
      turbo: X('turbo') ? { push: pick('turbo', [4, 5, 6, 7, 8]), time: 1.5, charges: pick('turbo', [1, 1, 2, 2, 3]) } : null,
      // Snowplow: snow, bushes and cones take no speed; drag is how much of the grass's (and snow's) drag is left.
      plow: X('plow') ? { drag: pick('plow', [.7, .55, .42, .32, .25]) } : null,
      // Bounce springs: one hop after a landing, leaving the ground at hop (m/s) up; the hop lasts 2·hop/9.8 s.
      bounce: X('bounce') ? { hop: pick('bounce', [4.6, 5.1, 5.6, 6.1, 6.6]) } : null,
      // Parachute: opens by itself when the car falls fast; it then sinks no faster than sink (m/s), lands without the
      // hard-landing bump, and pushes on by boost (m/s) when it touches down.
      chute: X('chute') ? { sink: pick('chute', [3, 2.6, 2.3, 2, 1.8]), boost: pick('chute', [.5, 1, 1.5, 2, 2.5]) } : null,
      // Heat shield: a crash into a tree, rock or lava dents nothing and keeps this share of the speed.
      shield: X('shield') ? { keep: pick('shield', [.6, .7, .78, .86, .94]) } : null,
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
  // The cheapest thing to buy next, and how many coins short of it the save is (0 = can buy now). kinds: what the garage
  // offers (on a road, the three upgrades and that road's extra: see shop()).
  function next(save, kinds = UPGRADES) {
    let best = null;
    for (const k of kinds) { const p = priceNow(save, k); if (p < Infinity && (!best || p < best.cost)) best = { kind: k, cost: p }; }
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
  const shop = extra => [...KINDS, extra in EXTRAS ? extra : 'glider']; // what a road's garage sells
  return {
    KINDS, EXTRAS, UPGRADES, ROADS, PER_ROAD, PER, CAR_EVERY, TIERS, LENGTH, MAX, BASE, GROW, SCALE, CAR_STEP, PAY, ROLL,
    shop, price, cap, spring, tier, carOf, carCap, unlocked, toUnlock, pay, timeBonus, stats, canBuy, buy, next, found, hasPart, findPart, refund,
  };
})();
if (typeof module !== 'undefined') module.exports = RREcon;
