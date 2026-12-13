#!/usr/bin/env node
// Clunker Dash balance sim: bots play the real game.js headless, buy upgrades between runs, and we count.
//
//   node tools/sim.mjs                 full report (a few seconds)
//   node tools/sim.mjs --quick         fewer runs, for CI
//   node tools/sim.mjs --json out.json also write every number
//   options: --careers N  --runs N  --profiles pro,average,kid,idle  --shop cheapest|even|car  --seed N
//
// It exits non-zero if the game throws, a run never ends, or a number goes NaN, so it doubles as a test.
import fs from 'node:fs';
import { loadGame } from './headless.mjs';

const args = process.argv.slice(2);
const opt = (name, def) => { const i = args.indexOf('--' + name); return i < 0 ? def : args[i + 1]; };
const QUICK = args.includes('--quick');
const CAREERS = +opt('careers', QUICK ? 2 : 6);
const RUNS = +opt('runs', QUICK ? 25 : 80);
const PROFILES = opt('profiles', 'pro,average,kid').split(',');
const SHOP = opt('shop', 'even');
const SEED = +opt('seed', 1);
const JSON_OUT = opt('json', null);
const ONLY = opt('only', 'all'); // all | careers | sweeps
const FRAME = 1 / 60, OVERHEAD_S = 8; // seconds a real run costs beyond driving: pull back, end card, shopping
const KINDS = ['launcher', 'car', 'income'];
const STUCK_RUNS = +opt('stuck', 40); // runs in a row with everything bought before a career is called stuck
const NO_GLIDER = args.includes('--no-glider'); // play as before the glider: never pick up its parts

// ---------- Bots ----------
// lag: seconds before the bot reacts to what it sees. notice: chance it reacts to a thing on the road at all.
// launch: how it picks the moment to let go. wobble: chance a second of a random press (small children).
// hold: once it presses Left or Right it keeps holding for this many seconds at least (min, max), as people
// with a remote do, which is how cars overshoot and end up on the grass.
const BOTS = {
  pro: { lag: .15, notice: 1, launch: 'gold', wobble: 0, hold: [0, 0] },
  average: { lag: .35, notice: .75, launch: 'good', wobble: 0, hold: [.15, .45] },
  kid: { lag: .6, notice: .35, launch: 'random', wobble: .25, hold: [.4, 1.2] },
  idle: { lag: 0, notice: 0, launch: 'random', wobble: 0, hold: [0, 0] },
  wild: { lag: .6, notice: .3, launch: 'random', wobble: 1.2, hold: [.5, 1.5] }, // a toddler mashing Left and Right // never steers: shows what steering is worth
};
function rng(seed) { let s = seed >>> 0 || 1; return () => { s ^= s << 13; s >>>= 0; s ^= s >> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; }; }

const STAND_IN = args.includes('--six-roads'); // fill roads 3-6 with stretched copies of the last real road
const g = loadGame({ standInRoads: STAND_IN });
const { dbg } = g, S = dbg.S, save = dbg.save;
let things = dbg.things; // the loaded road's: read again every run, as roads change
const ROADS = dbg.roads || [{ name: 'Road', flags: [1000] }];
const roadLen = i => { const f = ROADS[i]?.flags; return f ? f[f.length - 1] : 1000; };
function onRoad(i) { if (!dbg.setRoad || !ROADS[i]) return false; dbg.setRoad(i); things = dbg.things; return true; }
if (NO_GLIDER) for (const th of things) if (th.kind === 'part') th.h = 99; // out of reach: the game as it was before extras
const ECON = g.win.RREcon || dbg.econ || null;
const priceOf = (kind, lvl) => dbg.price ? dbg.price(kind, lvl) : ECON?.price ? ECON.price(kind, lvl) : placeholderPrice(kind, lvl);
// Until the game has real prices: the plan's "about x1.2 a level", from a guessed first price.
const PLACEHOLDER = { launcher: 60, car: 80, income: 70 };
function placeholderPrice(kind, lvl) { return lvl >= 25 ? Infinity : Math.round(PLACEHOLDER[kind] * Math.pow(1.2, lvl)); }
const PRICES_REAL = !!(dbg.price || ECON?.price);
const CAR_EVERY = ECON?.CAR_EVERY || 5;
const tierOf = lvl => ECON?.tier ? ECON.tier(lvl) : Math.floor(lvl / CAR_EVERY);
function buy(kind) {
  if (dbg.buy) return dbg.buy(kind) !== false;
  const p = priceOf(kind, save[kind]);
  if (!(p <= save.coins)) return false;
  save.coins -= p; save[kind]++; return true;
}
const RW = 6, EDGE = 4.85; // match game.js: the road's half width, and RW - 1.15

const press = (k) => { g.key(k, true); g.key(k, false); };
const waitFrames = (n) => { for (let i = 0; i < n; i++) g.frame(); };
const problems = [];

/** One run with this bot, from the ready screen to the end card. Returns what happened. */
function playRun(bot, rand) {
  // from the end card, OK (after the game's 0.9 s guard) resets the car and goes back to the launcher, as a player would
  if (S.mode === 'end') { waitFrames(60); press('Enter'); }
  if (S.mode !== 'ready') dbg.setMode('ready');
  if (S.d > 0 || S.flag || S.coins) throw new Error('a new run did not start from the launcher (d ' + S.d + ', flag ' + S.flag + ')');
  things = dbg.things;
  if (NO_GLIDER) for (const th of things) if (th.kind === 'part') th.h = 99; // out of reach: the game as it was before extras
  const road = dbg.road | 0;
  waitFrames(20); // the game ignores OK for 300 ms after a screen appears
  g.key('Enter', true); // hold OK to pull back; letting go launches
  if (S.mode !== 'pull') throw new Error('OK on the ready screen did not start the pull (mode ' + S.mode + ')');
  // when to let go
  const target = bot.launch === 'gold' ? .9 + rand() * .08 : bot.launch === 'good' ? .55 + rand() * .45 : null;
  const waitT = bot.launch === 'random' ? .35 + rand() * 3 : 0;
  let t = 0, prevPower = 0;
  while (S.mode === 'pull') {
    g.frame(); t += FRAME;
    if (t < .32) { prevPower = S.power; continue; }
    if (target !== null ? S.power >= target || (S.power < prevPower && S.power >= target - .06) : t >= waitT) { g.key('Enter', false); break; }
    prevPower = S.power;
  }
  const power = S.power;
  // drive
  const decisions = [], lagN = Math.round(bot.lag / FRAME);
  let glideM = 0, held = 0, holdT = 0, frames = 0, scrapeFrames = 0, grassFrames = 0, noticed = new Map();
  const setSteer = (s) => {
    if (s === held) return;
    if (held === 1) g.key('ArrowRight', false); if (held === -1) g.key('ArrowLeft', false);
    if (s === 1) g.key('ArrowRight', true); if (s === -1) g.key('ArrowLeft', true);
    held = s;
  };
  while (S.mode !== 'end') {
    decisions.push(decide(bot, rand, noticed));
    let want = decisions.length > lagN ? decisions.shift() : 0;
    // a press, once started, is held for a while; a random press now and then (a child pressing for fun)
    if (holdT > 0) { holdT -= FRAME; want = held; }
    else if (bot.wobble && rand() < bot.wobble * FRAME) { want = rand() < .5 ? -1 : 1; holdT = .3 + rand() * .7; }
    else if (want && want !== held) holdT = bot.hold[0] + rand() * (bot.hold[1] - bot.hold[0]);
    setSteer(want);
    g.frame(); frames++;
    if (S.scrape > .2) scrapeFrames++;
    if (S.gliding) glideM += S.v * FRAME;
    if (Math.abs(S.u) > RW - .3) grassFrames++;
    if (!Number.isFinite(S.d) || !Number.isFinite(S.v) || !Number.isFinite(S.u)) throw new Error('NaN in the car state: ' + JSON.stringify({ d: S.d, v: S.v, u: S.u }));
    if (frames > 60 * 240) throw new Error('a run went on for 4 minutes without ending (d ' + Math.round(S.d) + ', v ' + S.v.toFixed(2) + ', mode ' + S.mode + ')');
  }
  setSteer(0);
  const hits = { boost: 0, cone: 0, puddle: 0, ramp: 0, part: 0 }, seen = { boost: 0, cone: 0, puddle: 0, ramp: 0, part: 0 };
  for (const th of things) { if (th.d <= S.d + 3) seen[th.kind]++; if (dbg.hitOf(th) > 0) hits[th.kind]++; }
  return { road, glideM: Math.round(glideM), dist: Math.round(S.d), airS: +S.airT.toFixed(1), jumps: S.jumps | 0, power: +power.toFixed(3), perfect: S.perfect, flags: S.flag, finished: S.finished, runT: +S.runT.toFixed(1), top: +S.topSpeed.toFixed(1), hits, seen, scrapeS: +(scrapeFrames * FRAME).toFixed(1), grassS: +(grassFrames * FRAME).toFixed(1), crashes: S.damage | 0 };
}

/** Which way the bot wants to steer this frame: aim for boost strips, go round cones and puddles, stay off the edges. */
function decide(bot, rand, noticed) {
  if (bot.notice === 0) return 0;
  const ahead = Math.max(14, S.v * 1.7);
  let target = clamp(S.u, -3, 3), aim = null;
  for (let i = 0; i < things.length; i++) {
    const th = things[i];
    if (dbg.hitOf(th) || th.d < S.d + 1 || (NO_GLIDER && th.kind === 'part')) continue;
    if (th.d > S.d + ahead) break;
    let n = noticed.get(th); if (n === undefined) { n = rand() < bot.notice; noticed.set(th, n); }
    if (!n) continue;
    aim = th; break;
  }
  if (aim) {
    if (aim.kind === 'boost' || aim.kind === 'ramp' || aim.kind === 'part') target = aim.u; // things worth driving into
    else {
      // everything bad within a couple of meters of it, as one blocked span
      let lo = Infinity, hi = -Infinity;
      for (const th of things) if (!dbg.hitOf(th) && th.kind !== 'boost' && Math.abs(th.d - aim.d) < 2) { lo = Math.min(lo, th.u - th.hw); hi = Math.max(hi, th.u + th.hw); }
      // the car is .85 m either side of its middle; aim a little wider than that, and only at gaps it can reach
      const pad = 1.4, left = lo - pad, right = hi + pad, reach = EDGE - .4;
      if (S.u > left - .2 && S.u < right + .2) {
        const canL = left - .3 >= -reach, canR = right + .3 <= reach;
        target = canL && (!canR || S.u - left < right - S.u) ? left - .3 : canR ? right + .3 : Math.abs(left) < Math.abs(right) ? -reach : reach;
      } else target = S.u;
    }
  }
  target = clamp(target, -EDGE + .4, EDGE - .4);
  const err = target - (S.u + (S.vu + S.drift) * .25);
  return err > .35 ? 1 : err < -.35 ? -1 : 0;
}
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;

/** Spend coins between runs. even: lowest level first. cheapest: cheapest first. car: Car whenever possible. */
function shop() {
  const bought = [];
  for (let guard = 0; guard < 100; guard++) {
    const options = [...KINDS, ...EXTRAS].map(k => ({ k, p: priceOf(k, save[k]), l: save[k] })).filter(o => o.p <= save.coins);
    if (!options.length) break;
    options.sort(SHOP === 'cheapest' ? (a, b) => a.p - b.p : SHOP === 'car' ? (a, b) => (b.k === 'car') - (a.k === 'car') || a.p - b.p : (a, b) => a.l - b.l || a.p - b.p);
    if (!buy(options[0].k)) break;
    bought.push(options[0].k);
  }
  return bought;
}
const EXTRAS = Object.keys(ECON?.EXTRAS || { glider: 1 });
function resetSave(road = 0) { Object.assign(save, { coins: 0, best: 0, runs: 0, launcher: 0, car: 0, income: 0, parts: {}, roads: [], open: road, road }); for (const k of EXTRAS) save[k] = 0; if (dbg.setRoad) dbg.setRoad(road); }

// ---------- 1. Careers: start from nothing, play and shop ----------
function career(profile, seed) {
  const bot = BOTS[profile], rand = rng(seed * 7919 + profile.length);
  resetSave();
  const runs = [], tierAt = {}, opened = []; let openSeen = 0, playT = 0, dry = 0, maxDry = 0, partsAt = [], gliderAt = null, cappedRun = 0, stuck = null;
  for (let r = 1; r <= RUNS; r++) {
    const before = save.coins;
    const res = playRun(bot, rand);
    res.earned = save.coins - before;
    playT += res.runT + OVERHEAD_S;
    const bought = shop();
    const nParts = [0, 1, 2].filter(i => dbg.hasPart(i)).length;
    while (partsAt.length < nParts) partsAt.push({ run: r, minutes: +(playT / 60).toFixed(1) });
    if (save.glider && !gliderAt) gliderAt = { run: r, minutes: +(playT / 60).toFixed(1) };
    res.bought = bought; res.levels = { launcher: save.launcher, car: save.car, income: save.income, glider: save.glider | 0 }; res.minutes = +(playT / 60).toFixed(1);
    if (bought.length) dry = 0; else maxDry = Math.max(maxDry, ++dry);
    const tier = tierOf(save.car);
    if (!(tier in tierAt)) tierAt[tier] = { run: r, minutes: res.minutes };
    runs.push(res);
    // a road is opened: note the save as it stands, to see how a car just good enough for it does there
    if ((save.open | 0) > openSeen) { openSeen = save.open | 0; opened.push({ road: openSeen, run: r, minutes: res.minutes, levels: { ...res.levels }, coins: save.coins }); }
    if (ROADS.length > 1 && (save.roads?.[ROADS.length - 1]?.done)) break; // the last road is beaten
    // Nothing left to buy (every upgrade at what the open roads allow): the family can only keep trying to finish.
    // Keep playing, but give up after STUCK_RUNS such runs in a row and note where the career got stuck.
    res.capped = [...KINDS, ...EXTRAS].every(k => !Number.isFinite(priceOf(k, save[k])));
    cappedRun = res.capped ? cappedRun + 1 : 0;
    if (cappedRun >= STUCK_RUNS) { stuck = { road: save.open | 0, run: r, minutes: res.minutes }; break; }
  }
  return { profile, seed, runs, tierAt, maxDry, partsAt, gliderAt, opened, stuck };
}

// ---------- 2. Level sweeps: one upgrade at a time, then all together ----------
function sweep(profile, levelsFor, n = 4) {
  const bot = BOTS[profile], rand = rng(99 + profile.length);
  const out = [];
  for (const lv of levelsFor) {
    let dist = 0, coins = 0, fin = 0, secs = 0;
    for (let i = 0; i < n; i++) {
      resetSave(); Object.assign(save, lv);
      const r = playRun(bot, rand); dist += r.dist; coins += save.coins; fin += r.finished ? 1 : 0; secs += r.runT;
    }
    out.push({ ...lv, dist: Math.round(dist / n), coins: Math.round(coins / n), secs: Math.round(secs / n), finished: fin / n });
  }
  return out;
}

// ---------- 3. A road just opened: how far does the car that opened it go there, with and without a full glider? ----------
function probe(profile, road, levels, glider, n = 4) {
  const bot = BOTS[profile], rand = rng(500 + road * 31 + profile.length);
  let dist = 0, fin = 0, glide = 0, maxGlide = 0; const hits = {}, seen = {};
  for (let i = 0; i < n; i++) {
    resetSave(road); Object.assign(save, levels, { glider }); save.open = road;
    const r = playRun(bot, rand); dist += r.dist; fin += r.finished ? 1 : 0; glide += r.glideM; maxGlide = Math.max(maxGlide, r.glideM);
    for (const k in r.hits) { hits[k] = (hits[k] | 0) + r.hits[k]; seen[k] = (seen[k] | 0) + r.seen[k]; }
  }
  return { dist: Math.round(dist / n), finished: fin / n, glideM: Math.round(glide / n), maxGlide, hits, seen };
}
// What a player has when road i opens, if no career got there: Car at the unlock level, the others near it.
const guessLevels = i => ECON?.PER ? { launcher: ECON.PER.launcher * i, car: ECON.PER.car * i, income: ECON.PER.income * i } : { launcher: Math.min(30, 10 * i), car: Math.min(MAX_CAR, 10 * i), income: Math.min(20, 8 * i) };
const MAX_CAR = ECON?.MAX?.car ?? 25, MAX_GLIDER = ECON?.MAX?.glider ?? 5;

// Road i with everything its caps allow (Launcher, Car and Coins at what roads 1..i+1 sell, a full glider): can the
// best car a family can have there finish it? bare: the same with nothing on the road (no cones, puddles or boosts).
function maxedLevels(i) { const P = ECON?.PER || { launcher: 8, car: 10, income: 5 }; return { launcher: P.launcher * (i + 1), car: P.car * (i + 1), income: P.income * (i + 1) }; }
function probeBare(profile, road, levels, glider, n = 3) {
  const bot = BOTS[profile], rand = rng(900 + road), out = [];
  for (let i = 0; i < n; i++) { resetSave(road); Object.assign(save, levels, { glider }); save.open = road; const th = dbg.things; th.length = 0; const r = playRun(bot, rand); out.push(r.dist); }
  return Math.round(mean(out));
}
// ---------- Report ----------
const t0 = Date.now();
const median = a => { const s = [...a].sort((x, y) => x - y); return s.length ? s[s.length >> 1] : NaN; };
const mean = a => a.reduce((x, y) => x + y, 0) / (a.length || 1);
const report = { pricesReal: PRICES_REAL, shop: SHOP, careers: {}, sweeps: {} };
const lines = [];
const P = (s = '') => lines.push(s);
P(`# Clunker Dash balance sim`);
P(`${CAREERS} careers of up to ${RUNS} runs per bot, shop policy "${SHOP}", prices ${PRICES_REAL ? 'from the game' : 'PLACEHOLDER (x1.2 a level from ' + JSON.stringify(PLACEHOLDER) + '): the game has no prices yet'}.`);
P(`Play time counts driving plus ${OVERHEAD_S} s a run for the launch, end card and shopping.`);
P();
try {
  for (const profile of ONLY === 'sweeps' ? [] : PROFILES) {
    const cs = []; for (let c = 0; c < CAREERS; c++) cs.push(career(profile, SEED + c));
    report.careers[profile] = cs;
    const runsAll = cs.flatMap(c => c.runs);
    P(`## ${profile} bot`);
    const tiers = [...new Set(cs.flatMap(c => Object.keys(c.tierAt).map(Number)))].sort((a, b) => a - b).filter(t => t > 0);
    if (ROADS.length > 1) { /* one car a road: the per-road table below says it */ } else if (tiers.length) {
      P(`| Car rebuild | Car level | Runs (median) | Minutes (median) | Careers that got there |`);
      P(`| --- | --- | --- | --- | --- |`);
      for (const t of tiers) { const got = cs.filter(c => c.tierAt[t]); P(`| Tier ${t + 1} | ${t * CAR_EVERY} | ${median(got.map(c => c.tierAt[t].run))} | ${median(got.map(c => c.tierAt[t].minutes))} | ${got.length}/${cs.length} |`); }
    } else P(`No career reached the first car rebuild (Car level ${CAR_EVERY}) in ${RUNS} runs.`);
    const withBuy = runsAll.filter(r => r.bought.length).length;
    P();
    P(`- Runs followed by at least one purchase: ${Math.round(withBuy / runsAll.length * 100)}%. Longest dry spell: ${Math.max(...cs.map(c => c.maxDry))} runs in a row with nothing to buy.`);
    const fin = runsAll.filter(r => r.finished);
    P(`- Runs that reach the finish take ${fin.length ? median(fin.map(r => r.runT)) + ' s (median)' : '-'}; runs that stop short take ${median(runsAll.filter(r => !r.finished).map(r => r.runT))} s.`);
    P(`- Perfect launches: ${Math.round(mean(runsAll.map(r => r.perfect ? 1 : 0)) * 100)}%. Roads finished: ${runsAll.filter(r => r.finished).length} of ${runsAll.length} runs.`);
    const hit = k => { const h = runsAll.reduce((s, r) => s + r.hits[k], 0), n = runsAll.reduce((s, r) => s + r.seen[k], 0); return n ? Math.round(h / n * 100) + '%' : '-'; };
    const crashed = runsAll.filter(r => r.crashes > 0).length;
    P(`- Off the road: ${mean(runsAll.map(r => r.grassS)).toFixed(1)} s a run on the grass. Runs with a crash into a tree or rock: ${Math.round(crashed / runsAll.length * 100)}% (${mean(runsAll.map(r => r.crashes)).toFixed(2)} crashes a run).`);
    P(`- Things driven over, of those reached: boosts ${hit('boost')}, cones ${hit('cone')}, puddles ${hit('puddle')}, ramps ${hit('ramp')}. Time scraping the edge: ${mean(runsAll.map(r => r.scrapeS)).toFixed(1)} s a run.`);
    const partTxt = [0, 1, 2].map(i => { const got = cs.filter(c => c.partsAt[i]); return got.length ? `part ${i + 1} run ${median(got.map(c => c.partsAt[i].run))} (${got.length}/${cs.length})` : `part ${i + 1} never`; }).join(', ');
    const gl = cs.filter(c => c.gliderAt);
    P(`- Glider hunt (median run it was found, careers that found it): ${partTxt}. Glider earned: ${gl.length ? 'run ' + median(gl.map(c => c.gliderAt.run)) + ', ' + median(gl.map(c => c.gliderAt.minutes)) + ' min' : 'never'} (${gl.length}/${cs.length}). In the air: ${mean(runsAll.map(r => r.airS)).toFixed(1)} s a run, ${mean(runsAll.map(r => r.jumps)).toFixed(1)} jumps.`);
    if (ROADS.length > 1) {
      P();
      P(`| Road | Length m | Opened at run (min) | Runs there | Minutes there | Runs with a buy | Longest dry | Runs with all bought | Careers stuck | Finishing run s | First 3 runs there m | Longest glide m |`);
      P(`| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |`);
      for (let i = 0; i < ROADS.length; i++) {
        const per = cs.map(c => c.runs.filter(r => r.road === i)).filter(rs => rs.length);
        if (!per.length) { P(`| ${i + 1} ${ROADS[i].name} | ${roadLen(i)} | not reached | | | | | | | | | |`); continue; }
        const op = cs.map(c => c.opened.find(o => o.road === i)).filter(Boolean);
        const all = per.flat(), dryOf = rs => { let d = 0, m = 0; for (const r of rs) { if (r.bought.length) d = 0; else m = Math.max(m, ++d); } return m; };
        const fin = all.filter(r => r.finished);
        P(`| ${i + 1} ${ROADS[i].name} | ${roadLen(i)} | ${i === 0 ? 'start' : op.length ? median(op.map(o => o.run)) + ' (' + median(op.map(o => o.minutes)) + ')' : '-'} | ${median(per.map(rs => rs.length))} | ${median(per.map(rs => +(mean(rs.map(r => r.runT + OVERHEAD_S)) * rs.length / 60).toFixed(1)))} | ${Math.round(all.filter(r => r.bought.length).length / all.length * 100)}% | ${Math.max(...per.map(dryOf))} | ${Math.round(all.filter(r => r.capped).length / all.length * 100)}% | ${cs.filter(c => c.stuck?.road === i).length}/${per.length} | ${fin.length ? median(fin.map(r => r.runT)) : '-'} | ${[0, 1, 2].map(k => median(per.map(rs => rs[k]?.dist).filter(x => x != null))).join(', ')} | ${Math.max(...all.map(r => r.glideM))} |`);
      }
    }
    P();
    P(`| Run | Distance m | Coins earned | Run length s | Launcher / Car / Coins / Glider after shopping |`);
    P(`| --- | --- | --- | --- | --- |`);
    for (const r of [1, 2, 3, 5, 8, 12, 20, 30, 45, 60, 80, 100].filter(r => r <= RUNS)) {
      const rs = cs.map(c => c.runs[r - 1]).filter(Boolean); if (!rs.length) continue;
      const lv = rs[0].levels;
      P(`| ${r} | ${median(rs.map(x => x.dist))} | ${median(rs.map(x => x.earned))} | ${median(rs.map(x => x.runT))} | ${[...KINDS, 'glider'].map(k => median(rs.map(x => x.levels[k] | 0))).join(' / ')} |`);
    }
    P();
  }
  // What each upgrade is worth on its own, for the pro and kid bots
  if (ONLY !== 'careers') {
  P(`## Distance by upgrade level (one upgrade raised, the others at 0)`);
  const levels = [0, 1, 2, 3, 5, 8, 12, 16, 20];
  for (const profile of ['pro', 'kid'].filter(p => PROFILES.includes(p) || p === 'pro')) {
    const rows = {};
    for (const k of KINDS) rows[k] = sweep(profile, levels.map(l => ({ [k]: l })), QUICK ? 2 : 4);
    const all = sweep(profile, levels.map(l => ({ launcher: l, car: l, income: l })), QUICK ? 2 : 4);
    report.sweeps[profile] = { ...rows, all };
    P(`**${profile} bot**, meters (seconds the run took):`);
    P();
    P(`| Level | ${levels.join(' | ')} |`);
    P(`| --- | ${levels.map(() => '---').join(' | ')} |`);
    for (const k of KINDS.filter(k => k !== 'income')) P(`| ${k} only | ${rows[k].map(x => `${x.dist} (${x.secs})`).join(' | ')} |`);
    P(`| all three | ${all.map(x => `${x.dist} (${x.secs})`).join(' | ')} |`);
    P(`| coins a run, all three | ${all.map(x => x.coins).join(' | ')} |`);
    P();
  }
  // Each road as it opens: the car that just opened it, with no glider and with a full one
  if (ROADS.length > 1 && dbg.setRoad) {
    P(`## Each road when it opens (the car that opened it; glider off vs maxed vs every extra maxed)`);
    P(`Levels come from the average bot's careers when they opened the road, or Car at 10 a road otherwise. Meters, and the share of runs that finish.`);
    P();
    P(`| Road | Length m | Levels L/C/I | Pro, no glider | Pro, full glider | Pro, every extra maxed | Kid, no glider | Kid, full glider | Kid, every extra maxed | Longest glide m |`);
    P(`| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |`);
    report.roads = [];
    for (let i = 0; i < ROADS.length; i++) {
      const op = (report.careers.average || []).map(c => c.opened.find(o => o.road === i)).filter(Boolean);
      const lv = op.length ? { launcher: median(op.map(o => o.levels.launcher)), car: median(op.map(o => o.levels.car)), income: median(op.map(o => o.levels.income)) } : guessLevels(i);
      const n = QUICK ? 2 : 4, row = { road: i, lv, pro0: probe('pro', i, lv, 0, n), proG: probe('pro', i, lv, MAX_GLIDER, n), kid0: probe('kid', i, lv, 0, n), kidG: probe('kid', i, lv, MAX_GLIDER, n) };
      const allX = { ...lv, ...Object.fromEntries(EXTRAS.map(k => [k, ECON?.MAX?.[k] ?? 5])) }; row.proX = probe('pro', i, allX, MAX_GLIDER, n); row.kidX = probe('kid', i, allX, MAX_GLIDER, n);
      report.roads.push(row);
      const f = x => `${x.dist} (${Math.round(x.finished * 100)}%)`;
      P(`| ${i + 1} ${ROADS[i].name} | ${roadLen(i)} | ${lv.launcher}/${lv.car}/${lv.income}${op.length ? '' : ' (guess)'} | ${f(row.pro0)} | ${f(row.proG)} | ${f(row.proX)} | ${f(row.kid0)} | ${f(row.kidG)} | ${f(row.kidX)} | ${Math.max(row.proG.maxGlide, row.kidG.maxGlide)} |`);
    }
    P();
  }
  if (ROADS.length > 1 && dbg.setRoad) {
    P(`## Each road with everything its caps allow (the best car a family can have there)`);
    P(`Launcher, Car and Coins at what the open roads sell, every extra at its top level. Bare: the same run with nothing on the road. Meters, and the share of runs that finish.`);
    P();
    P(`| Road | Length m | Levels L/C/I | Launch m/s | Pro | Average | Kid | Pro, bare road | Pro hits cones / puddles | Longest glide m |`);
    P(`| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |`);
    report.maxed = [];
    for (let i = 0; i < ROADS.length; i++) {
      const lv = { ...maxedLevels(i), ...Object.fromEntries(EXTRAS.map(k => [k, ECON?.MAX?.[k] ?? 5])) }, n = QUICK ? 2 : 4, row = { road: i, lv, pro: probe('pro', i, lv, MAX_GLIDER, n), average: probe('average', i, lv, MAX_GLIDER, n), kid: probe('kid', i, lv, MAX_GLIDER, n), bare: probeBare('pro', i, lv, MAX_GLIDER, 2) };
      report.maxed.push(row);
      const hk = k => { const h = row.pro.hits?.[k] | 0, n = row.pro.seen?.[k] | 0; return n ? Math.round(h / n * 100) + '%' : '-'; };
      const f = x => `${x.dist} (${Math.round(x.finished * 100)}%)`, launch = ECON?.stats ? ECON.stats({ ...lv, road: i }).launch.toFixed(0) : '-';
      P(`| ${i + 1} ${ROADS[i].name} | ${roadLen(i)} | ${lv.launcher}/${lv.car}/${lv.income} | ${launch} | ${f(row.pro)} | ${f(row.average)} | ${f(row.kid)} | ${row.bare} | ${hk('cone')} / ${hk('puddle')} | ${Math.max(row.pro.maxGlide, row.kid.maxGlide)} |`);
    }
    P();
  }
  // The extras on their own: each one at levels 0, 1, 3 and 5 on an early save (Launcher 4, Car 4, Coins 3), on its own
  // road once that road exists (else on Meadow Hills, so what it adds still shows)
  {
    const base = { launcher: 4, car: 4, income: 3 }, xl = [0, 1, 3, 5];
    P(`## What each extra adds (Launcher 4, Car 4, Coins 3; meters, seconds)`);
    P(`| Extra | ${xl.map(l => 'Lv ' + l).join(' | ')} |`);
    P(`| --- | ${xl.map(() => '---').join(' | ')} |`);
    report.extras = {};
    for (const profile of ['pro', 'kid']) for (const k of EXTRAS) {
      const r = ECON?.EXTRAS?.[k]?.road | 0, own = r > 0 && onRoad(r);
      const row = sweep(profile, xl.map(l => ({ ...base, [k]: l })), QUICK ? 2 : 6);
      if (own) onRoad(0);
      report.extras[profile + ' ' + k] = row;
      P(`| ${profile}: ${k} (${own ? ROADS[r].name : 'Meadow Hills'}) | ${row.map(x => `${x.dist} (${x.secs})`).join(' | ')} |`);
    }
    P();
  }
  // Steering: does it pay?
  const steer = {};
  for (const profile of ['pro', 'idle']) steer[profile] = sweep(profile, [{}, { launcher: 5, car: 5, income: 0 }, { launcher: 10, car: 10 }], QUICK ? 3 : 8);
  report.steering = steer;
  P(`## What steering is worth (pro bot vs a bot that never steers, same launch luck aside)`);
  P(`| Levels L/C | Pro m | Never steers m |`);
  P(`| --- | --- | --- |`);
  ['0/0', '5/5', '10/10'].forEach((l, i) => P(`| ${l} | ${steer.pro[i].dist} | ${steer.idle[i].dist} |`));
  P();
  }
} catch (e) {
  problems.push(e.stack || String(e));
}
problems.push(...g.errors);
P(`Simulated ${report && Object.values(report.careers).flat().reduce((s, c) => s + c.runs.length, 0)} career runs in ${((Date.now() - t0) / 1000).toFixed(1)} s.`);
if (problems.length) { P(); P(`## PROBLEMS`); for (const p of problems) P('- ' + p.split('\n').slice(0, 4).join(' / ')); }
console.log(lines.join('\n'));
if (JSON_OUT) fs.writeFileSync(JSON_OUT, JSON.stringify({ ...report, problems, markdown: lines.join('\n') }, null, 1));
process.exit(problems.length ? 1 : 0);
