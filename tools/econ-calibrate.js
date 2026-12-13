// Works out the launch speed that finishes each road (v_fin[r], at full power, finishing on an ordinary launch most
// of the time) from the road's real hills and things, with each road's pull (economy.js ROLL) as set. Then:
//   - CAR_STEP[r]: the speed share a Car level adds on road r, so 10 levels (plus the Launcher levels a family buys
//     meanwhile) take the car from v_fin[r-1] to v_fin[r]: a new road's bare frame is the car just finished;
//   - how far that bare frame gets on the new road, and how long a finishing run takes.
// Prints numbers to paste into economy.js.
//   node tools/econ-calibrate.js [--prices]   (--prices also scales the Car prices to the minutes wanted per road)
'use strict';
const E = require('../economy.js');
const { run, ROADS } = require('./physics-sim.js');
// a good player's run (the sim's pro bot finishes Meadow Hills at Launcher 10, Car 10 in the real game; this one does too)
const SEEDS = 24, ORDINARY = { power: .93, boostHit: .8, dodge: .95, rampHit: .8 };
const FIN = +(process.env.FIN || .65);
const LAUNCHER_AT_END = r => E.PER.launcher * (r + 1);    // Launcher levels a family has by the end of road r
const spring = E.spring;
const st = (launch, roll, road) => ({ launch, top: launch * .8, roll, drag: .0002, climb: .8, income: 1, pay: 1, glide: null });
const share = (launch, roll, r) => { let f = 0, dsum = 0; for (let s = 1; s <= SEEDS; s++) { const o = run(st(launch, roll, r), r, { ...ORDINARY, seed: s }); f += o.finished; dsum += o.dist; } return { fin: f / SEEDS, dist: dsum / SEEDS / ROADS[r].len }; };
function solve(f, lo, hi, want, up = true) { for (let i = 0; i < 40; i++) { const m = (lo + hi) / 2; if ((f(m) < want) === up) lo = m; else hi = m; } return (lo + hi) / 2; }
const ROLL = E.ROLL.slice(), vfin = [], bare = [];
for (let r = 0; r < ROADS.length; r++) {
  vfin[r] = solve(v => share(v, ROLL[r], r).fin, 5, 800, FIN);
  if (r) bare[r] = share(vfin[r - 1], ROLL[r], r).dist;
}
// Car share: carMult(10(r+1)) = vfin[r] / spring(L at the end of road r, all of its levels a road bought); one road's 10 levels multiply it by
// (1 + CAR_STEP[r])^10.
const mult = vfin.map((v, r) => v / spring(LAUNCHER_AT_END(r)));
const step = mult.map((m, r) => Math.pow(m / (r ? mult[r - 1] : 1), 1 / 10) - 1);
console.log('launch speed that finishes each road:', vfin.map(v => v.toFixed(1)).join(', '));
console.log('ROLL =', JSON.stringify(ROLL.map(k => +k.toFixed(2))));
console.log('CAR_STEP =', JSON.stringify(step.map(s => +s.toFixed(4))));
for (let r = 0; r < ROADS.length; r++) {
  const t = run(st(vfin[r], ROLL[r], r), r, { ...ORDINARY, seed: 3 });
  console.log(`road ${r + 1} ${ROADS[r].name}: ${ROADS[r].len} m, finishing run ${t.time.toFixed(0)} s; the bare car gets ${r ? Math.round(bare[r] * 100) + '%' : '-'} of it`);
}

// ---------- Prices: scale each road's Car prices until an average family spends its target minutes there ----------
// (runs only with --prices, as it plays many careers)
if (process.argv.includes('--prices')) {
  ROLL.forEach((k, r) => E.ROLL[r] = +k.toFixed(2));
  step.forEach((v, r) => E.CAR_STEP[r] = Math.max(.005, +v.toFixed(4)));
  const TARGET = [18, 22, 24, 26, 28, 30];
  const { careers } = require('./econ-sim.js');
  for (let pass = 0; pass < 10; pass++) {
    const per = careers('average', 6);
    per.forEach((o, r) => { if (o) E.SCALE[r] *= Math.pow(TARGET[r] / Math.max(1, o.min), 1.1); });
    console.log('pass', pass, per.map((o, r) => o ? o.min.toFixed(1) + ' (L' + o.L.toFixed(0) + ' I' + o.I.toFixed(0) + ')' : '-').join(' / '), 'min');
  }
  console.log('SCALE =', JSON.stringify(E.SCALE.map(v => +v.toPrecision(3))));
}
