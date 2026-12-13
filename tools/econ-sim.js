// Plays whole careers across the six roads with simple bot players, using economy.js as shipped and the stand-in
// physics in physics-sim.js: minutes and runs on each road, runs in a row with nothing to buy, how far the bare car
// gets on a new road (with and without the best glider), and run lengths.
//   node tools/econ-sim.js [careers]
// tools/sim.mjs (the playtest thread's) plays the real game.js and is the final word; this one is for quick tuning.
'use strict';
const E = require('../economy.js');
const { run, ROADS } = require('./physics-sim.js');
const OVERHEAD = 8; // seconds a run costs beyond driving: pulling back, the end card, shopping
const PLAYERS = {
  pro: r => ({ power: .9 + r() * .1, boostHit: .8, dodge: .95, rampHit: .8 }),
  average: r => ({ power: .55 + r() * .4, boostHit: .5, dodge: .85, rampHit: .5 }),
  kid: r => ({ power: .2 + r() * .7, boostHit: .3, dodge: .7, rampHit: .3 }),
};
const shop = s => { const n = E.next(s); return n && !n.short ? n.kind : null; }; // the garage opens on the cheapest
function career(player, seed) {
  let x = seed * 7919 + 1; const r = () => (x = (x * 16807) % 2147483647) / 2147483647;
  const s = { coins: 0, launcher: 0, car: 0, income: 0, glider: 0, road: 0, roads: [] };
  const per = [], t0 = { min: 0, runs: 0 };
  let road = 0, cur = { runs: 0, sec: 0, dry: 0, worstDry: 0, noBuy: 0, firstDist: 0, glideFirst: 0, longest: 0 }, passed505 = 0, n = 0;
  while (n++ < 2000) {
    s.road = road;
    const res = run(E.stats(s), road, { ...PLAYERS[player](r), seed: n * 31 + seed });
    if (!cur.runs) {
      cur.firstDist = res.dist / ROADS[road].len;
      const g = run(E.stats({ ...s, glider: 5 }), road, { ...PLAYERS[player](r), rampHit: 1, seed: 5 }), ng = run(E.stats({ ...s, glider: 0 }), road, { ...PLAYERS[player](r), rampHit: 1, seed: 5 });
      cur.glideFirst = g.dist / ROADS[road].len; cur.noGlideFirst = ng.dist / ROADS[road].len;
    }
    cur.runs++; cur.sec += res.time + OVERHEAD; cur.longest = Math.max(cur.longest, res.time);
    s.coins += res.coins;
    if (road === 0 && res.dist > 505) passed505++;
    if (!s.glider && passed505 >= 3) s.glider = 1; // its three parts, found over a few runs past the third ramp
    if (res.finished) (s.roads[road] = s.roads[road] || {}).done = true;
    let bought = 0, k;
    while ((k = shop(s))) { E.buy(s, k); bought++; }
    cur.dry = bought ? 0 : cur.dry + 1; cur.worstDry = Math.max(cur.worstDry, cur.dry); cur.noBuy += !bought;
    if (E.unlocked(s) > road || (road === E.ROADS - 1 && s.roads[road]?.done && s.car >= E.MAX.car)) {
      per.push({ ...cur, min: cur.sec / 60, L: s.launcher, I: s.income, G: s.glider }); road++;
      if (road >= E.ROADS) break;
      cur = { runs: 0, sec: 0, dry: 0, worstDry: 0, noBuy: 0, firstDist: 0, glideFirst: 0, longest: 0 };
    }
  }
  return { per, save: s };
}
// average minutes and the rest per road, over n careers of one player
function careers(player, n) {
  const all = [...Array(n)].map((_, i) => career(player, i + 1));
  return [...Array(E.ROADS)].map((_, r) => { const rows = all.map(c => c.per[r]).filter(Boolean); const av = f => rows.reduce((a, b) => a + f(b), 0) / rows.length; return rows.length ? { min: av(o => o.min), L: av(o => o.L), I: av(o => o.I), reached: rows.length / n } : null; });
}
module.exports = { career, careers };
if (require.main !== module) return;
const N = +process.argv[2] || 5, pct = v => Math.round(v * 100) + '%';
for (const p of Object.keys(PLAYERS)) {
  const all = [...Array(N)].map((_, i) => career(p, i + 1));
  console.log(`\n${p} (${N} careers): per road, the average of minutes, runs, runs with no buy, worst dry spell, first run's share of the road (bare car / with a level-5 glider / no glider, ramps taken), longest run`);
  for (let r = 0; r < E.ROADS; r++) {
    const rows = all.map(c => c.per[r]).filter(Boolean);
    if (!rows.length) { console.log(`  road ${r + 1}: not reached`); continue; }
    const avg = f => rows.reduce((a, b) => a + f(b), 0) / rows.length, mx = f => Math.max(...rows.map(f));
    console.log(`  road ${r + 1} (${ROADS[r].len} m): ${avg(o => o.min).toFixed(1)} min, ${avg(o => o.runs).toFixed(0)} runs, no buy ${avg(o => o.noBuy).toFixed(1)}, worst dry ${mx(o => o.worstDry)}, first run ${pct(avg(o => o.firstDist))} / ${pct(avg(o => o.glideFirst))} / ${pct(avg(o => o.noGlideFirst))}, longest ${mx(o => o.longest).toFixed(0)} s, leaves with Launcher ${avg(o => o.L).toFixed(0)} Coins ${avg(o => o.I).toFixed(0)}${rows.length < all.length ? ` (${rows.length} of ${all.length} got here)` : ''}`);
  }
}
