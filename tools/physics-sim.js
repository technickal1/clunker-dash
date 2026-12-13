// How far a run goes, without drawing: the car physics copied from game.js's step() (keep in step with it), on a
// stand-in for each road. Road 0 is Meadow Hills as in game.js; the later ones are made-up hills of the plan's
// lengths, a bit bigger each road, until roads.js lands and tools/sim.mjs plays the real ones.
// No steering model: a chance per boost, cone, puddle and ramp stands in for how well the player steers.
'use strict';
const E = require('../economy.js');
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const smooth = t => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };
function hash(a, b) { let h = Math.imul(a | 0, 374761393) ^ Math.imul(b | 0, 668265263); h = Math.imul(h ^ h >>> 13, 1274126177); return ((h ^ h >>> 16) >>> 0) / 4294967296; }
const meadowY = d => { const r = smooth((d - 30) / 120); return -.015 * Math.max(0, d) + r * (2.8 * (.25 + .75 * smooth((d - 200) / 400)) * Math.sin(d * .0105 - 1.3) + 2.2 * (.4 + .6 * smooth((d - 250) / 300)) * Math.sin(d * .027 + .5)); };
const ROADS = E.LENGTH.map((len, r) => {
  const s = Math.sqrt(len / 1000), A = 1 + .25 * r;
  const y = r === 0 ? meadowY : d => { const k = smooth((d - 30) / 150); return -.015 * Math.max(0, d) + k * A * (2.8 * Math.sin(d * .0105 / s - 1.3 + r) + 2.2 * Math.sin(d * .027 / s + .5 + r)); };
  const flags = [.08, .3, .6, 1].map(f => Math.round(f * len)), bonus = [20, 50, 100, 250];
  const things = [];
  for (let d = 40, n = 0; d < len - 25; n++) {
    const q = hash(n, 11 + r);
    things.push({ d, kind: n % 4 === 0 || q < .15 ? 'boost' : q < .6 ? 'cone' : 'puddle' });
    d += 26 + hash(n, 13 + r) * 20 + Math.min(40, d * .03);
  }
  for (let d = 70; d < len - 100; d += 240) things.push({ d, kind: 'ramp' });
  things.sort((a, b) => a.d - b.d);
  return { len, y, slope: d => y(d + .5) - y(d - .5), flags, bonus, things };
});
// skill: power is the launch bar (0 to 1; .86 and up is Perfect), then the chance to hit a boost, dodge a cone or
// puddle, and take a ramp.
function run(st, road, { power = .8, boostHit = .5, dodge = .7, rampHit = .5, seed = 1 } = {}) {
  const R = ROADS[road], DT = 1 / 60;
  let x = seed * 9301 + 49297; const rnd = () => (x = (x * 16807) % 2147483647) / 2147483647;
  const perfect = power >= .86;
  let v = Math.max(13, st.launch * (.4 + .6 * power)) * (perfect ? 1.15 : 1), d = 0, t = 0, flag = 0, coins = 0, stop = false, ti = 0;
  let air = 0, vy = 0, y = 0, gliding = false, glideT = 0, glided = 0, maxGlide = 0;
  while (t < 900) {
    t += DT;
    let a;
    if (air) {
      a = -st.drag * v * v - (gliding ? st.glide.drag : 0);
      vy -= 9.8 * DT;
      if (st.glide && !gliding && !glided && vy < 1.5) { gliding = true; glideT = 0; glided = d; }
      if (gliding && ((glideT += DT) > st.glide.time || flag === R.flags.length)) { gliding = false; maxGlide = Math.max(maxGlide, d - glided); }
      if (gliding && vy < -st.glide.sink) vy += (-st.glide.sink - vy) * Math.min(1, DT * 5);
      y += vy * DT;
      if (y <= 0) { if (vy < -6) v *= .9; air = 0; gliding = false; glided = 0; y = 0; }
    } else {
      const sl = R.slope(d);
      a = -9.8 * sl * (sl > 0 ? st.climb : .92) - st.roll - st.drag * v * v;
      if (stop) a -= flag === R.flags.length ? 9 : 3.5;
    }
    v = clamp(v + a * DT, 0, Math.max(st.top, v));
    d += v * DT;
    while (ti < R.things.length && R.things[ti].d < d) {
      const k = R.things[ti++].kind;
      if (stop || air) continue;
      if (k === 'ramp') { if (rnd() < rampHit && v > 1.6) { air = 1; vy = clamp(v * .32, 3.5, 9); y = 1.1; } }
      else if (k === 'boost') { if (rnd() < boostHit) v += 3; }
      else if (rnd() > dodge) v *= k === 'cone' ? .75 : .8;
    }
    while (flag < R.flags.length && d >= R.flags[flag]) { coins += Math.round(R.bonus[flag] * st.income * st.pay); flag++; if (flag === R.flags.length) stop = true; }
    if (!stop && !air && v < 1.6 && t > 1) stop = true;
    if (stop && v <= 0 && !air) break;
  }
  const dist = Math.max(0, Math.round(d));
  return { dist, coins: Math.round(dist * st.pay * st.income) + coins, time: t, finished: flag === R.flags.length, maxGlide };
}
module.exports = { run, ROADS };
if (require.main === module) {
  // the bare car and the finished car on each road, with a middling Launcher
  for (let r = 0; r < E.ROADS; r++) for (const c of [10 * r, 10 * r + 10]) {
    const s = { launcher: 4 * r + 3, car: c, income: 0, road: r }, res = run(E.stats(s), r, { power: .8 });
    console.log(`road ${r + 1} (${ROADS[r].len} m) car ${c} L${s.launcher}: ${res.dist} m in ${res.time.toFixed(0)} s${res.finished ? ' (finished)' : ''}`);
  }
}
