// Works out each road's numbers from its hills, so the economy fits whatever roads there are:
//   - ROLL[r]: how hard road r pulls, set so the car finished on the road before (its launch speed v_fin[r-1])
//     gets about HALF way along road r on an ordinary launch;
//   - v_fin[r]: the launch speed (at full power) that finishes road r on an ordinary launch most of the time.
// Then CAR_STEP[r] follows: the speed share a Car level adds on road r so 10 levels (plus the Launcher levels a
// family buys meanwhile) take the car from v_fin[r-1] to v_fin[r]. Prints numbers to paste into economy.js.
//   node tools/econ-calibrate.js
'use strict';
const E = require('../economy.js');
const { run, ROADS } = require('./physics-sim.js');
const SEEDS = 24, ORDINARY = { power: .8, boostHit: .5, dodge: +(process.env.DODGE || .85), rampHit: .5 };
const HALF = +(process.env.HALF || .5), FIN = +(process.env.FIN || .65);
const LAUNCHER_AT_END = r => 5 * (r + 1);                 // Launcher levels a family has by the end of road r
const spring = L => 16 + 1.2 * L;                          // keep in step with economy.js
const st = (launch, roll, road) => ({ launch, top: launch * .8, roll, drag: .0002, climb: .8, income: 1, pay: 1, glide: null });
const share = (launch, roll, r) => { let f = 0, dsum = 0; for (let s = 1; s <= SEEDS; s++) { const o = run(st(launch, roll, r), r, { ...ORDINARY, seed: s }); f += o.finished; dsum += o.dist; } return { fin: f / SEEDS, dist: dsum / SEEDS / ROADS[r].len }; };
function solve(f, lo, hi, want, up = true) { for (let i = 0; i < 40; i++) { const m = (lo + hi) / 2; if ((f(m) < want) === up) lo = m; else hi = m; } return (lo + hi) / 2; }
const ROLL = [E.ROLL[0]], vfin = [];
vfin[0] = solve(v => share(v, ROLL[0], 0).fin, 5, 400, FIN);
for (let r = 1; r < ROADS.length; r++) {
  ROLL[r] = solve(k => share(vfin[r - 1], k, r).dist, .2, 20, HALF, false); // more pull, less distance
  vfin[r] = solve(v => share(v, ROLL[r], r).fin, 5, 800, FIN);
}
// Car share: carMult(10(r+1)) = vfin[r] / spring(L at the end of road r); one road's 10 levels multiply it by
// (1 + CAR_STEP[r])^10.
const mult = vfin.map((v, r) => v / spring(LAUNCHER_AT_END(r)));
const step = mult.map((m, r) => Math.pow(m / (r ? mult[r - 1] : 1), 1 / 10) - 1);
console.log('launch speed that finishes each road:', vfin.map(v => v.toFixed(1)).join(', '));
console.log('ROLL =', JSON.stringify(ROLL.map(k => +k.toFixed(2))));
console.log('CAR_STEP =', JSON.stringify(step.map(s => +s.toFixed(4))));
for (let r = 0; r < ROADS.length; r++) {
  const t = run(st(vfin[r], ROLL[r], r), r, { ...ORDINARY, seed: 3 });
  console.log(`road ${r + 1}: ${ROADS[r].len} m, finishing run ${t.time.toFixed(0)} s, ${t.dist} m`);
}

// ---------- Prices: scale each road's Car prices until an average family spends its target minutes there ----------
// (runs only with --prices, as it plays many careers)
if (process.argv.includes('--prices')) {
  ROLL.forEach((k, r) => E.ROLL[r] = +k.toFixed(2));
  step.forEach((v, r) => E.CAR_STEP[r] = Math.max(.005, +v.toFixed(4)));
  const TARGET = [20, 22, 24, 26, 28, 30];
  const { careers } = require('./econ-sim.js');
  for (let pass = 0; pass < 6; pass++) {
    const per = careers('average', 6);
    per.forEach((o, r) => { if (o) E.CAR_ROAD[r] *= Math.pow(TARGET[r] / Math.max(1, o.min), .8); });
    console.log('pass', pass, per.map((o, r) => o ? o.min.toFixed(1) : '-').join(' / '), 'min');
  }
  console.log('CAR_ROAD =', JSON.stringify(E.CAR_ROAD.map(v => Math.round(v / 10) * 10)));
}
