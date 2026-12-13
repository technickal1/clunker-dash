// Balance bot for the Vendor Cart prototype (prototypes/idle-kit/econ.js): a player who taps every idle
// station (tapRate a second at most), hires a helper as soon as it can and otherwise buys whatever adds the most cash a
// second for its price. Reports when each helper is hired, when the first prestige (New Town, Secret Recipe) is worth 10 stars, and
// how much faster the second run goes. Usage: node tools/idle-sim.mjs [game=vendor-cart|bun-baron] [tapsPerSecond=3] [minutes=60]
import { createRequire } from 'module';
const need = createRequire(import.meta.url), args = process.argv.slice(2), game = args[0] && isNaN(args[0]) ? args.shift() : 'vendor-cart';
globalThis.window = globalThis; need(`../prototypes/${game}/theme.js`); // the stall and helper names
const P = need('../prototypes/idle-kit/econ.js'), W = globalThis.THEME.w;
const taps = +args[0] || 3, mins = +args[1] || 60;
function play(s, label) {
  const dt = 0.1, log = []; let tapBudget = 0, t = 0, recipeAt = 0;
  const gain = (i) => { const r = P.payOf(s, i) / P.timeOf(s, i) / Math.max(1, s.n[i]); return r; };
  while (t < mins * 60) {
    tapBudget = Math.min(taps, tapBudget + taps * dt);
    for (let i = 0; i < 6 && tapBudget >= 1; i++) if (P.tap(s, i)) tapBudget--;
    P.tick(s, dt); t += dt;
    for (let guard = 0; guard < 50; guard++) {
      const h = [0, 1, 2, 3, 4, 5].find(i => s.n[i] && !s.helper[i] && s.cash >= P.STATIONS[i].helper.cost);
      if (h !== undefined) { P.hire(s, h); log.push(`${(t / 60).toFixed(1)} min: hired ${P.STATIONS[h].helper.name}`); continue; }
      s.buy = 1; let best = -1, bv = 0;
      for (let i = 0; i < 6; i++) { const c = P.costOf(s, i, 1); if (c > s.cash) continue; const v = (s.n[i] ? gain(i) : P.STATIONS[i].pay / P.STATIONS[i].time) / c; if (v > bv) { bv = v; best = i; } }
      if (best < 0) break; P.buy(s, best);
    }
    if (!recipeAt && P.starsToGain(s) >= 10) { recipeAt = t; log.push(`${(t / 60).toFixed(1)} min: ${W.prestige} worth 10 ${W.stars} (+20%)`); }
  }
  console.log(`\n${label}: after ${mins} min, ${P.money(s.cash)} cash, ${P.money(P.rate(s))}/s, machines ${s.n.join(',')}, stars to gain ${P.starsToGain(s)}`);
  for (const l of log) console.log('  ' + l);
  return s;
}
const s = play(P.fresh(), `Run 1 (${taps} taps/s)`);
const g = P.newTown(s); console.log(`\n${W.prestige}: +${g} ${W.stars} (x${P.mult(s).toFixed(2)})`);
play(s, 'Run 2');
