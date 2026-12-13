// How far a run goes, without drawing: the car physics copied from game.js's step() (keep in step with it), on a
// stand-in for each road (see below).
// No steering model: a chance per boost, cone, puddle and ramp stands in for how well the player steers.
'use strict';
const E = require('../economy.js');
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const smooth = t => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };
function hash(a, b) { let h = Math.imul(a | 0, 374761393) ^ Math.imul(b | 0, 668265263); h = Math.imul(h ^ h >>> 13, 1274126177); return ((h ^ h >>> 16) >>> 0) / 4294967296; }
// The real roads from roads.js where they exist; the rest are stand-ins of the plan's lengths (Desert Canyon's
// washes, stretched and a bit bigger each road) until the roads thread adds them.
const REAL = require('../roads.js'); require('../roads-more.js'); require('../roads-sky.js'); // roads 3 to 7 join the same list
// cones and puddles each road should have: a few more each road, but not one per 100 m, which would make a long road
// a lottery (every hit costs a share of speed, so hits multiply)
const HAZARDS = [8, 10, 12, 14, 16, 18];
const desert = REAL[1] || REAL[0];
function standIn(r, len) {
  const s = len / 1500, A = 1 + .15 * (r - 1);
  return { flags: [.08, .3, .6, 1].map(f => Math.round(f * len)), bonus: desert.bonus, height: d => A * desert.height(d / s) * s ** .3 - .002 * d,
    things: desert.things, ramps: [...Array(Math.floor((len - 150) / 260))].map((_, i) => ({ d: 100 + 260 * i })), standIn: true };
}
// The road's things as game.js's buildThings() lays them out (boosts, cone rows, puddles, the road's own hazards).
function lay(def, spacing) {
  const out = [], end = def.flags[def.flags.length - 1], mix = def.things || { boost: .25, cone: .45, puddle: .3 };
  const kinds = Object.keys(mix), total = kinds.reduce((t, k) => t + mix[k], 0);
  for (let d = 40, n = 0; d < end - 25; n++) {
    let q = hash(n, 11) * total, kind = kinds[kinds.length - 1];
    for (const k of kinds) { if (q < mix[k]) { kind = k; break; } q -= mix[k]; }
    if (n % 4 === 0) kind = 'boost';
    out.push({ d, kind });
    d += (26 + hash(n, 13) * 20 + Math.min(40, d * .03)) * spacing;
  }
  for (const r of def.ramps || []) { for (let i = out.length - 1; i >= 0; i--) if (out[i].d > r.d - 16 && out[i].d < r.d + 8) out.splice(i, 1); out.push({ d: r.d, kind: 'ramp' }); }
  return out.sort((a, b) => a.d - b.d);
}
// the spacing that leaves about HAZARDS cones and puddles on the road
function spacingFor(def, want) {
  let lo = .3, hi = 6;
  for (let i = 0; i < 30; i++) { const m = (lo + hi) / 2, n = lay(def, m).filter(t => t.kind !== 'boost' && t.kind !== 'ramp').length; if (n > want) lo = m; else hi = m; }
  return +((lo + hi) / 2).toFixed(2);
}
const ROADS = E.LENGTH.map((len, r) => {
  const def = REAL[r] || standIn(r, len), spacing = r === 0 ? def.spacing || 1 : spacingFor(def, HAZARDS[r]); // Meadow Hills as it is
  const y = def.height, things = lay(def, spacing);
  return { len: def.flags[def.flags.length - 1], name: def.name || 'stand-in ' + (r + 1), y, slope: d => y(d + .5) - y(d - .5), flags: def.flags, bonus: def.bonus, things,
    spacing, penalty: def.penalty || { cone: .75, puddle: .8 }, standIn: !!def.standIn };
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
      else if (rnd() > dodge) v *= R.penalty[k] ?? .8; // cones, puddles and the road's own hazards
    }
    while (flag < R.flags.length && d >= R.flags[flag]) { coins += Math.round(R.bonus[flag] * st.income * st.pay); flag++; if (flag === R.flags.length) stop = true; }
    if (!stop && !air && v < 1.6 && t > 1) stop = true;
    if (stop && v <= 0 && !air) break;
  }
  const dist = Math.max(0, Math.round(d));
  return { dist, coins: Math.round(dist * st.pay * st.income) + coins, time: t, finished: flag === R.flags.length, maxGlide };
}
module.exports = { run, ROADS, HAZARDS };
if (require.main === module) {
  // the bare car and the finished car on each road, with a middling Launcher
  for (let r = 0; r < E.ROADS; r++) for (const c of [10 * r, 10 * r + 10]) {
    const s = { launcher: 4 * r + 3, car: c, income: 0, road: r }, res = run(E.stats(s), r, { power: .8 });
    console.log(`road ${r + 1} ${ROADS[r].name} (${ROADS[r].len} m, spacing ${ROADS[r].spacing}) car ${c} L${s.launcher}: ${res.dist} m in ${res.time.toFixed(0)} s${res.finished ? ' (finished)' : ''}`);
  }
}
