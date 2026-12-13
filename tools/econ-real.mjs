#!/usr/bin/env node
// Six-road careers on the real game.js (headless, no drawing): bots start from nothing, play, shop between runs with
// the garage's own offer (the three upgrades and the road's extra), and move on when the next road opens, as players do.
// Per road it reports minutes, runs, dry spells, how far the bare car gets on its first run, and the longest run.
//
//   node tools/econ-real.mjs [careers=3] [profiles=pro,average,kid] [maxRuns=150 per road]
//
// The bot driving is copied from tools/sim.mjs (the playtest thread's) so that file stays theirs.
import { loadGame } from './headless.mjs';

//   node tools/econ-real.mjs probe ROAD [SPEED,SPEED...]   how far pro and average get on one road at set levels
const PROBE = process.argv[2] === 'probe';
const CAREERS = PROBE ? 0 : +(process.argv[2] || 3);
const PROFILES = PROBE ? [] : (process.argv[3] || 'pro,average,kid').split(',');
const MAX_RUNS = +(process.argv[4] || 150);
const FRAME = 1 / 60, OVERHEAD_S = 8, RW = 6, EDGE = 4.85;
const BOTS = {
  pro: { lag: .15, notice: 1, launch: 'gold', wobble: 0, hold: [0, 0] },
  average: { lag: .35, notice: .75, launch: 'good', wobble: 0, hold: [.15, .45] },
  kid: { lag: .6, notice: .35, launch: 'random', wobble: .25, hold: [.4, 1.2] },
};
function rng(seed) { let s = seed >>> 0 || 1; return () => { s ^= s << 13; s >>>= 0; s ^= s >> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; }; }
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;

const g = loadGame(), { dbg } = g, S = dbg.S, save = dbg.save, E = dbg.econ, ROADS = dbg.roads;
const press = k => { g.key(k, true); g.key(k, false); };
const waitFrames = n => { for (let i = 0; i < n; i++) g.frame(); };
// OK on the end card, minus the garage (its cards need a real page): on to a newly opened road, and back to the launcher
const nextRun = () => { waitFrames(60); dbg.goNewRoad(); dbg.setRoad(dbg.road); dbg.setMode('ready'); };
const GOOD = new Set(['boost', 'ramp', 'part']);

function playRun(bot, rand) {
  if (S.mode === 'end') nextRun();
  if (S.mode !== 'ready') dbg.setMode('ready');
  waitFrames(20);
  g.key('Enter', true);
  const target = bot.launch === 'gold' ? .9 + rand() * .08 : bot.launch === 'good' ? .55 + rand() * .45 : null;
  const waitT = bot.launch === 'random' ? .35 + rand() * 3 : 0;
  let t = 0, prev = 0;
  while (S.mode === 'pull') {
    g.frame(); t += FRAME;
    if (t < .32) { prev = S.power; continue; }
    if (target !== null ? S.power >= target || (S.power < prev && S.power >= target - .06) : t >= waitT) { g.key('Enter', false); break; }
    prev = S.power;
  }
  const decisions = [], lagN = Math.round(bot.lag / FRAME), noticed = new Map();
  let held = 0, holdT = 0, frames = 0;
  const setSteer = s => {
    if (s === held) return;
    if (held === 1) g.key('ArrowRight', false); if (held === -1) g.key('ArrowLeft', false);
    if (s === 1) g.key('ArrowRight', true); if (s === -1) g.key('ArrowLeft', true);
    held = s;
  };
  while (S.mode !== 'end') {
    decisions.push(decide(bot, rand, noticed));
    let want = decisions.length > lagN ? decisions.shift() : 0;
    if (holdT > 0) { holdT -= FRAME; want = held; }
    else if (bot.wobble && rand() < bot.wobble * FRAME) { want = rand() < .5 ? -1 : 1; holdT = .3 + rand() * .7; }
    else if (want && want !== held) holdT = bot.hold[0] + rand() * (bot.hold[1] - bot.hold[0]);
    setSteer(want);
    g.frame();
    if (++frames > 60 * 300) throw new Error('a run went on for 5 minutes (road ' + dbg.road + ', d ' + Math.round(S.d) + ')');
  }
  setSteer(0);
  return { dist: Math.round(S.d), finished: S.finished, runT: S.runT, net: !!S.net };
}
function decide(bot, rand, noticed) {
  const things = dbg.things, ahead = Math.max(14, S.v * 1.7);
  let target = clamp(S.u, -3, 3), aim = null;
  for (const th of things) {
    if (dbg.hitOf(th) || th.d < S.d + 1) continue;
    if (th.d > S.d + ahead) break;
    if (th.kind === 'gap') continue; // nothing to steer round: the kicker before it is the way over
    let n = noticed.get(th); if (n === undefined) { n = rand() < bot.notice; noticed.set(th, n); }
    if (!n) continue;
    aim = th; break;
  }
  if (aim) {
    if (GOOD.has(aim.kind)) target = aim.u;
    else {
      let lo = Infinity, hi = -Infinity;
      for (const th of things) if (!dbg.hitOf(th) && !GOOD.has(th.kind) && th.kind !== 'gap' && Math.abs(th.d - aim.d) < 2) { lo = Math.min(lo, th.u - th.hw); hi = Math.max(hi, th.u + th.hw); }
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
// the garage's offer, cheapest first, as many as the coins allow
function shop() {
  const kinds = E.shop ? E.shop(ROADS[dbg.road].extra) : ['launcher', 'car', 'income', 'glider'];
  let n = 0;
  for (let guard = 0; guard < 200; guard++) {
    const o = kinds.map(k => ({ k, p: dbg.price(k, save[k] | 0) })).filter(o => o.p <= save.coins).sort((a, b) => a.p - b.p)[0];
    if (!o || !dbg.buy(o.k)) break;
    n++;
  }
  return n;
}
function career(profile, seed) {
  const bot = BOTS[profile], rand = rng(seed * 7919 + profile.length);
  Object.assign(save, { coins: 0, best: 0, runs: 0, launcher: 0, car: 0, income: 0, parts: {}, roads: [], open: 0, road: 0 });
  for (const k of Object.keys(E.EXTRAS)) save[k] = 0;
  dbg.setRoad(0);
  const per = [];
  let road = 0, r = null, playT = 0;
  for (let total = 0; total < MAX_RUNS * ROADS.length; total++) {
    if (S.mode === 'end') nextRun(); // goes on to a newly opened road, as OK does
    if (dbg.road !== road || !r) {
      road = dbg.road;
      r = { road, name: ROADS[road].name, len: E.LENGTH[road], runs: 0, minutes: 0, dry: 0, maxDry: 0, noBuy: 0, first: null, longest: 0, nets: 0, finishedAt: null, extraAt: null, levelsIn: { L: save.launcher, I: save.income } };
      per.push(r);
    }
    const res = playRun(bot, rand);
    r.runs++; r.minutes += (res.runT + OVERHEAD_S) / 60; r.longest = Math.max(r.longest, res.runT); if (res.net) r.nets++;
    if (r.first === null) r.first = res.dist / r.len;
    if (res.finished && r.finishedAt === null) r.finishedAt = r.runs;
    const ex = ROADS[road].extra; if (ex && save[ex] && r.extraAt === null) r.extraAt = r.runs;
    const n = shop();
    if (n) r.dry = 0; else { r.noBuy++; r.maxDry = Math.max(r.maxDry, ++r.dry); }
    const lv = (save.road | 0) !== road ? save.roads[road]?.lv || {} : save; // game.js moves a road's levels to roads[i].lv when it leaves
    r.levelsOut = { L: lv.launcher | 0, I: lv.income | 0, C: lv.car | 0 };
    if (road === ROADS.length - 1 && save.roads[road]?.done && E.carOf(save).stage >= 10 && (!E.perRoad || save.launcher >= E.perRoad('launcher'))) break; // the last road done
    if (r.runs >= MAX_RUNS) { r.stuck = true; break; }
  }
  return per;
}
const mean = a => a.reduce((x, y) => x + y, 0) / (a.length || 1);
const t0 = Date.now();
if (PROBE) {
  const r = +process.argv[3], list = (process.argv[4] || String(E.SPEED[r])).split(',').map(Number), rand = rng(5);
  Object.assign(save, { roads: Array.from({ length: ROADS.length }, () => ({ best: 0, time: 0, done: true, lv: { launcher: 0, income: 0, car: 10 } })), open: ROADS.length - 1, perRoad: 1 });
  for (const k of Object.keys(E.EXTRAS)) save[k] = +(process.env.EXTRA || 0); // EXTRA=n: every extra at level n
  const at = (bot, L, C, n = 4) => { const out = []; for (let i = 0; i < n; i++) { dbg.setRoad(r); Object.assign(save, { launcher: L, car: C, income: 0, coins: 0 }); const x = playRun(BOTS[bot], rand); save.coins = 0; out.push(Math.round(100 * x.dist / E.LENGTH[r]) + (x.finished ? '*' : '')); } return out.join(' '); };
  for (const v of list) {
    E.SPEED[r] = v;
    console.log(`road ${r + 1} SPEED ${v}: bare pro ${at('pro', 0, 0, 2)} avg ${at('average', 0, 0, 2)} | L4 C5 pro ${at('pro', 4, 5)} avg ${at('average', 4, 5)} | built pro ${at('pro', 8, 10)} avg ${at('average', 8, 10)} kid ${at('kid', 8, 10)}`);
  }
}
for (const p of PROFILES) {
  const cs = []; for (let c = 0; c < CAREERS; c++) cs.push(career(p, c + 1));
  console.log(`\n${p} (${CAREERS} careers): minutes, runs, runs with no buy, worst dry spell, bare car's first run, longest run, run it first finished, nets`);
  for (let i = 0; i < ROADS.length; i++) {
    const rs = cs.map(c => c[i]).filter(Boolean);
    if (!rs.length) { console.log(`  road ${i + 1}: never reached`); continue; }
    const f = x => Math.round(x);
    console.log(`  ${i + 1} ${rs[0].name.padEnd(16)} ${String(rs[0].len).padStart(4)} m: ${mean(rs.map(r => r.minutes)).toFixed(1)} min (${rs.map(r => r.minutes.toFixed(0)).join('/')}), ${f(mean(rs.map(r => r.runs)))} runs, no buy ${mean(rs.map(r => r.noBuy)).toFixed(1)}, worst dry ${Math.max(...rs.map(r => r.maxDry))}, first ${f(100 * mean(rs.map(r => r.first)))}%, longest ${f(Math.max(...rs.map(r => r.longest)))} s, finish run ${rs.map(r => r.finishedAt ?? '-').join('/')}, nets ${mean(rs.map(r => r.nets)).toFixed(1)}${rs.some(r => r.stuck) ? ', STUCK ' + rs.filter(r => r.stuck).length : ''} → L${f(mean(rs.map(r => r.levelsOut.L)))} I${f(mean(rs.map(r => r.levelsOut.I)))}`);
  }
}
console.log(`\n${((Date.now() - t0) / 1000).toFixed(0)} s`);
