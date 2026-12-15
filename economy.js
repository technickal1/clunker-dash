// Clunker Dash's economy: what the upgrades cost, what each level does, what each road pays, and when roads open.
// Pure numbers, no page or drawing, so the tools (tools/econ-real.mjs, tools/sim.mjs) and Node tests can load it as is.
//
// Six roads, one car each, then the bonus road Sky Hop (the Rocket again, opened by finishing Volcano), and every road stands on its own: it has its own Launcher (8 levels), Car (10 levels: a
// bare frame to the finished car) and Coins (5 levels), and its own extra. Only coins carry from road to road.
// save.launcher, save.car and save.income are the levels on the road being played (save.road); game.js keeps the
// other roads' levels in save.roads[i].lv and swaps them in when the road changes. A road opens when the one before
// it is finished AND its car is fully built.
// Tuned with tools/econ-real.mjs (bots play the real game) for 15 to 30 minutes a road, a bit longer each road.
'use strict';
const RREcon = (() => {
  const KINDS = ['launcher', 'car', 'income'];
  const ROADS = 7, PER_ROAD = 10;                   // Meadow Hills (Clunker) ... Volcano (Rocket), then the bonus road Sky Hop; 10 Car levels each
  const CAR_EVERY = PER_ROAD, TIERS = ROADS;        // older names, still used by the tools
  const LENGTH = [1000, 1500, 2000, 2600, 3300, 4000, 2400]; // meters; roads.js has the real flags, these are for the tools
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
  // Levels per road (each road starts again at 0): the garage draws one bar block per level.
  const PER = { launcher: 8, car: PER_ROAD, income: 5 };
  const MAX = { ...PER };
  for (const k in EXTRAS) MAX[k] = 5;
  const perRoad = kind => MAX[kind] | 0;
  const BONUS = 6; // Sky Hop, the bonus road: it opens as soon as Volcano is finished (beating the game), built Rocket or not
  const clampRoad = r => Math.max(0, Math.min(ROADS - 1, r | 0));

  // ---------- Roads ----------
  // Coins for every meter (and the flag bonuses, times this). Later roads pay more, so the newest road is always the
  // best place to earn and old roads are for fun and records.
  const PAY = [1, 1.3, 1.6, 2, 2.5, 3, 3.5];
  const pay = road => PAY[clampRoad(road)];
  // Beating a finished road's best time pays this, times the road's pay.
  const timeBonus = road => Math.round(150 * pay(road));
  // Each road is Meadow Hills made bigger. With K = length / 1000, launch speeds grow by K^.55 (KEXP, times the road's
  // own SPEED, which evens out its hills), the road's pull (roll) by K^.1 and the air's share of speed² (drag)
  // by 1/K, so the same levels reach the same share of every road.
  const K = LENGTH.map(l => l / LENGTH[0]);
  const SPEED = [.89, .9, .8, 1.2, 1.3, .97, 1.12]; // each road's own hills and hazards, set with tools/econ-real.mjs probe
  // The road's own pull is small (rolling hills, 2026-12-15): it's the hills that slow the car, and the speed a downhill
  // gives back, so a run is momentum over crests, and a car that can't make the next one stops there.
  // Later roads are longer, but their cars aren't that much faster (Nick: speeds got too high too quickly, and at
  // rocket speeds the hills stop mattering): launches grow by K^.55 instead of K^.75 and the road pulls about the same (K^.1),
  // so the same levels still reach the same share of every road. Sky Hop keeps its own (its kickers aim by speed).
  const KEXP = [.55, .55, .55, .55, .55, .55, .75];
  const ROLL = K.map(k => .5 * Math.pow(k, .1));
  // Sky Hop plays slower and rolls farther: its kickers throw the car just over the next gap at the speeds a run has
  // (about 30 m/s bare to 110 m/s built), so a run is a string of hops, and a jump never skips a whole island.
  ROLL[4] = 1.3; // City Rooftops is flat: there the road's pull is what ends a run, so it pulls more, and the car is quicker
  ROLL[6] = 1.3; // (2400 m, ROLL 1.3, SPEED 1.05: every bot finishes, the longest run about 66 s)
  const DRAG = K.map(k => .0002 / k);
  // A road's levels: the flat fields for the road being played, save.roads[r].lv for the others.
  const lvOf = (save, r) => r === (save.road | 0) ? save : save.roads?.[r]?.lv || {};
  // The highest road open in this save. save.roads[i] = { best, time, done, lv }.
  function unlocked(save) {
    let r = 0;
    while (r < ROADS - 1 && save.roads?.[r]?.done && ((lvOf(save, r).car | 0) >= PER_ROAD || r === BONUS - 1)) r++;
    return r;
  }
  // What's still needed to open the next road, or null when every road is open.
  function toUnlock(save) {
    const r = unlocked(save);
    if (r >= ROADS - 1) return null;
    return { road: r + 1, built: r + 1 === BONUS ? PER_ROAD : Math.min(PER_ROAD, lvOf(save, r).car | 0), of: PER_ROAD, finished: !!save.roads?.[r]?.done };
  }
  // The car on screen: the road's car (tier) and how far it's built, 0 (bare frame) to 10 (finished).
  const carOf = save => ({ tier: clampRoad(save.road), stage: Math.min(PER_ROAD, save.car | 0) });

  // ---------- Prices ----------
  // On road r, level n of an upgrade costs SCALE[r] * BASE * GROW^n: cheap at the start of each road, dearer towards
  // its end, and each road dearer than the last as it pays more.
  const BASE = { launcher: 80, car: 100, income: 150, glider: 400 };
  const GROW = { launcher: 1.15, car: 1.15, income: 1.2, glider: 1.6 };
  const SCALE = [5, 12, 20, 32, 48, 64, 55]; // each road's prices, from what it pays (tools/econ-real.mjs); lower from Desert on since the hills (runs there take longer)
  // Extras: 5 levels each, priced like the road they're found on (the glider's 400 on Meadow Hills, scaled up).
  for (const [k, x] of Object.entries(EXTRAS)) { BASE[k] = Math.round(400 / SCALE[0] * SCALE[x.road]); GROW[k] = 1.6; }
  const friendly = v => v < 100 ? Math.round(v / 5) * 5 : v < 1000 ? Math.round(v / 10) * 10 : v < 10000 ? Math.round(v / 50) * 50 : v < 100000 ? Math.round(v / 500) * 500 : Math.round(v / 5000) * 5000;
  // How many levels of an upgrade a road has (kept for older callers: the same on every road now).
  const cap = kind => perRoad(kind);
  // Price of going from level n to n+1 on the save's road (Meadow Hills without a save); Infinity at the top.
  function price(kind, level, save) {
    if (!(kind in MAX)) throw new Error('no upgrade called ' + kind);
    level = level | 0;
    if (level >= MAX[kind]) return Infinity;
    if (kind in EXTRAS) return level < 1 ? Infinity : friendly(BASE[kind] * Math.pow(GROW[kind], level - 1)); // earned first, then upgraded
    return friendly(SCALE[clampRoad(save?.road)] * BASE[kind] * Math.pow(GROW[kind], level));
  }
  const carCap = () => PER_ROAD;

  // ---------- What the levels do ----------
  // Launch speed is the Launcher's spring times the car, times the road's own scale (see K above). Each Car level adds
  // 7.4%, so the finished car launches about twice as fast as its bare frame.
  const CAR_STEP = .11;
  const tier = () => 0; // older name: the car now belongs to the road (carOf)
  const spring = L => 16 + .75 * L; // the Launcher's push, m/s at full power before the car's share
  // lv is the save, or anything with the levels; lv.road picks the road. Only this road's levels and extra count.
  function stats(lv) {
    const road = clampRoad(lv.road), L = Math.min(lv.launcher | 0, MAX.launcher), C = Math.min(lv.car | 0, MAX.car), I = Math.min(lv.income | 0, MAX.income);
    const X = k => EXTRAS[k].road === road ? Math.min(lv[k] | 0, MAX[k]) : 0, pick = (k, a) => X(k) ? a[X(k) - 1] : 0; // an extra's level here, and its number at that level
    const G = X('glider');
    const launch = spring(L) * Math.pow(1 + CAR_STEP, C) * Math.pow(K[road], KEXP[road]) * SPEED[road];
    const roll = ROLL[road];
    return {
      launch,                                  // m/s at full power
      top: launch * .8,                        // (what the garage's gauge shows; hills and launches aren't capped by it)
      roll,                                    // m/s² the road takes off
      drag: DRAG[road],                        // the air's share of speed²
      climb: 1 - .008 * C,                     // how much of a hill's pull the car feels going up (down is always all of it)
      income: 1 + .15 * I,                     // coins multiplier, for every meter and flag
      pay: pay(road),                          // coins a meter on this road, before the multiplier
      tier: road,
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
  // Old saves: coins paid for Car levels past 10 on the old one-road prices (100 base, ×1.25 a level to 10, then ×1.12),
  // given back when an old save moves to roads.
  function refund(oldCar) {
    let sum = 0;
    for (let l = PER_ROAD; l < Math.min(oldCar | 0, 25); l++) sum += friendly(100 * Math.pow(1.25, 10) * Math.pow(1.12, l - 10));
    return sum;
  }
  // How far through the whole game a save is, 0 to 1: every bar block bought on every road (Launcher, Car, Coins and the
  // road's extra) counts one, and finishing a road counts five, so the number climbs a little with each buy and 1 means
  // everything is done (all seven roads, Sky Hop too). Shown on the Load Game list.
  const FINISH = 5;
  function progress(save) {
    let got = 0, all = 0;
    for (let r = 0; r < ROADS; r++) {
      const lv = lvOf(save, r), extra = Object.keys(EXTRAS).find(k => EXTRAS[k].road === r);
      for (const k of extra ? [...KINDS, extra] : KINDS) { all += MAX[k]; got += Math.min(MAX[k], (k === extra ? save[k] : lv[k]) | 0); }
      all += FINISH; if (save.roads?.[r]?.done) got += FINISH;
    }
    return got / all;
  }
  const shop = extra => extra in EXTRAS ? [...KINDS, extra] : extra === undefined ? [...KINDS, 'glider'] : [...KINDS]; // what a road's garage sells (Sky Hop: no extra)
  return {
    KINDS, EXTRAS, UPGRADES, ROADS, BONUS, PER_ROAD, PER, CAR_EVERY, TIERS, LENGTH, MAX, BASE, GROW, SCALE, CAR_STEP, PAY, ROLL, DRAG, SPEED, K,
    perRoad, lvOf, shop, progress, price, cap, spring, tier, carOf, carCap, unlocked, toUnlock, pay, timeBonus, stats, canBuy, buy, next, found, hasPart, findPart, refund,
  };
})();
if (typeof module !== 'undefined') module.exports = RREcon;
