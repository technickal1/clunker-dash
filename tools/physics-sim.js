// How far a run goes for given upgrade levels: the road and car physics copied from game.js (keep in step with it).
// No steering model: a "hit" chance per boost strip / cone / puddle stands in for how well the player steers.
'use strict';
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const smooth = t => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };
function hash(a, b) { let h = Math.imul(a | 0, 374761393) ^ Math.imul(b | 0, 668265263); h = Math.imul(h ^ h >>> 13, 1274126177); return ((h ^ h >>> 16) >>> 0) / 4294967296; }
const RW = 6, EDGE = RW - 1.15;
const FLAGS = [150, 400, 800, 1300], BONUS = [20, 50, 100, 250];
const roadY = d => { const r = smooth((d - 30) / 120); return -.015 * Math.max(0, d) + r * (5.5 * (.45 + .55 * smooth((d - 200) / 400)) * Math.sin(d * .0105 - 1.3) + 2.2 * Math.sin(d * .027 + .5)); };
const slopeAt = d => roadY(d + .5) - roadY(d - .5);
const things = (() => {
  const out = [], end = FLAGS[FLAGS.length - 1], lane = EDGE - 1.3;
  let side = 1;
  for (let d = 40, n = 0; d < end - 25; n++) {
    const r = hash(n, 11);
    if (n % 4 === 0 || r < .15) out.push({ kind: 'boost', d });
    else if (r < .6) out.push({ kind: 'cone', d });
    else out.push({ kind: 'puddle', d });
    side = -side;
    d += 26 + hash(n, 13) * 20 + Math.min(40, d * .03);
  }
  return out;
})();
// skill: chance of hitting a boost, and of dodging a cone or puddle
function run(st, { power = .8, boostHit = .5, dodge = .7, seed = 1 } = {}) {
  const DT = 1 / 60, GOLD = .86;
  let rnd = seed; const R = () => (rnd = (rnd * 16807) % 2147483647) / 2147483647;
  const perfect = power >= GOLD;
  let v = st.launch * (.6 + .4 * power) * (perfect ? 1.15 : 1), d = 0, t = 0, flag = 0, coins = 0, stop = false, ti = 0;
  while (t < 600) {
    t += DT;
    const sl = slopeAt(d);
    let a = -9.8 * sl * (sl > 0 ? (st.climb ?? .92) : .92) - st.roll - .0021 * v * v;
    if (stop) a -= 3.5;
    v = clamp(v + a * DT, 0, Math.max(st.top, v));
    if (v > st.top) v -= (v - st.top) * DT * .7;
    d += v * DT;
    while (ti < things.length && things[ti].d < d) {
      const k = things[ti++].kind;
      if (stop) continue;
      if (k === 'boost') { if (R() < boostHit) v = Math.min(st.top + 3, v + 4); }
      else if (R() > dodge) v *= k === 'cone' ? .72 : .8;
    }
    while (flag < FLAGS.length && d >= FLAGS[flag]) { coins += Math.round(BONUS[flag] * st.income); flag++; if (flag === FLAGS.length) stop = true; }
    if (!stop && v < 1.6 && t > 1) stop = true;
    if (stop && v <= 0) break;
  }
  const dist = Math.max(0, Math.round(d));
  return { dist, coins: Math.round(dist * st.income) + coins, time: t, finished: flag === FLAGS.length };
}
module.exports = { run, FLAGS };
if (require.main === module) {
  const stats = (l, c, i) => ({ launch: 13 + 2.6 * l, top: 24 + 5 * c, roll: Math.max(.2, .45 - .025 * c), income: 1 + .25 * i });
  for (const [l, c] of [[0, 0], [1, 0], [0, 1], [2, 2], [4, 4], [6, 6], [8, 8], [10, 10]]) {
    const r = run(stats(l, c, 0));
    console.log(`launcher ${l} car ${c}: ${r.dist} m, ${r.time.toFixed(0)} s, coins ${r.coins}${r.finished ? ' (finished)' : ''}`);
  }
}
