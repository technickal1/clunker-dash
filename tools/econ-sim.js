// Plays whole sessions with simple bot players to check the upgrade prices: how many runs between purchases,
// and on which run each car rebuild comes. Uses economy.js as shipped and the physics copy in physics-sim.js.
// node tools/econ-sim.js
'use strict';
const E = require('../economy.js');
// try other prices without editing economy.js: BASE=60,80,120 GROW=1.25,1.25,1.3 node tools/econ-sim.js
if (process.env.BASE) process.env.BASE.split(',').forEach((v, i) => E.BASE[E.KINDS[i]] = +v);
if (process.env.TAPER) { const [t, l] = process.env.TAPER.split(','); E.setTaper(+t, +l); }
if (process.env.GROW) process.env.GROW.split(',').forEach((v, i) => E.GROW[E.KINDS[i]] = +v);
const { run } = require('./physics-sim.js');
const PLAYERS = {
  pro: () => ({ power: .93, boostHit: .8, dodge: .9 }),
  average: r => ({ power: .55 + r() * .4, boostHit: .5, dodge: .7 }),
  kid: r => ({ power: .2 + r() * .7, boostHit: .3, dodge: .5 }),
};
const SHOPPERS = {
  cheapest: s => { const n = E.next(s); return n && !n.short ? n.kind : null; },
  carFirst: s => E.canBuy(s, 'car') ? 'car' : E.canBuy(s, 'launcher') ? 'launcher' : E.canBuy(s, 'income') ? 'income' : null,
  // a child who presses OK on whatever card is under the cursor (the garage starts on the cheapest one)
  launcherOnly: s => E.canBuy(s, 'launcher') ? 'launcher' : null,
};
function session(player, shop, runs = 40, seed = 7) {
  let x = seed; const r = () => (x = (x * 16807) % 2147483647) / 2147483647;
  const s = { coins: 0, launcher: 0, car: 0, income: 0 };
  const out = { buys: [], dry: 0, worstDry: 0, rebuild: {}, finishRun: 0, dist: [] };
  for (let n = 1; n <= runs; n++) {
    const res = run(E.stats(s), { ...PLAYERS[player](r), seed: n * 31 + seed });
    s.coins += res.coins; out.dist.push(res.dist);
    if (res.finished && !out.finishRun) out.finishRun = n;
    let bought = 0, k;
    while ((k = shop(s))) { const b = E.buy(s, k); bought++; if (b.rebuilt > 0) out.rebuild[b.rebuilt] = n; }
    if (!E.next(s)) { out.maxRun = out.maxRun || n; break; } // everything bought: nothing left to wait for
    out.buys.push(bought);
    out.dry = bought ? 0 : out.dry + 1; out.worstDry = Math.max(out.worstDry, out.dry);
  }
  out.save = s;
  return out;
}
const RUNS = +process.argv[2] || 30;
for (const p of Object.keys(PLAYERS)) for (const sh of Object.keys(SHOPPERS)) {
  const o = session(p, SHOPPERS[sh], RUNS);
  const noBuy = o.buys.filter(b => !b).length, played = o.buys.length;
  console.log(`${p.padEnd(8)} ${sh.padEnd(12)} runs w/o a buy ${noBuy}/${played}, longest dry ${o.worstDry} | wagon run ${o.rebuild[1] || '-'}, truck ${o.rebuild[2] || '-'}, hatch ${o.rebuild[3] || '-'} | finish run ${o.finishRun || '-'} | all bought ${o.maxRun || '-'} | end L${o.save.launcher} C${o.save.car} I${o.save.income}`);
  if (process.env.V) console.log('   dist ' + o.dist.join(' ') + '\n   buys ' + o.buys.join(' '));
}
