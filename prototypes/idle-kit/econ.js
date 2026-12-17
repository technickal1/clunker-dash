// The idle kit's economy (Vendor Cart, Bun Baron), with no page in it, so the TV, the phones and the balance sim share
// it. Words here are Vendor Cart's; Bun Baron's are the same with a bakery. A market is six stalls, starting with one magnet cart. Each stall makes a sale when tapped (or by itself once a
// vendor is hired), and a sale pays for every one of that stall's carts. Prices grow by a fixed rate per cart, and every
// milestone (25, 50, 100... carts) makes that stall sell twice as fast. "New Town" starts the market over in a bigger
// town for Market Stars, each one +2% on everything, for good.
'use strict';
(function (root) {
  // The numbers are the same for every theme; the theme (theme.js, window.THEME) names the stalls and their helpers.
  const NUMBERS = [
    { cost: 4, grow: 1.07, pay: 1, time: 0.6, helperCost: 1e3 },
    { cost: 60, grow: 1.15, pay: 60, time: 3, helperCost: 1.5e4 },
    { cost: 720, grow: 1.14, pay: 540, time: 6, helperCost: 1e5 },
    { cost: 8640, grow: 1.13, pay: 4320, time: 12, helperCost: 5e5 },
    { cost: 103680, grow: 1.12, pay: 51840, time: 24, helperCost: 1.2e6 },
    { cost: 1.24416e6, grow: 1.11, pay: 622080, time: 48, helperCost: 1e7 },
  ];
  const named = (root.THEME && root.THEME.stations) || NUMBERS.map((_, i) => ({ id: 's' + i, name: 'Stall ' + (i + 1), icon: '🛒', helper: { name: 'Helper ' + (i + 1), face: '🙂' } }));
  const STATIONS = NUMBERS.map((n, i) => ({ ...named[i], ...n, helper: { ...named[i].helper, cost: n.helperCost } }));
  const MILESTONES = [25, 50, 100, 200, 300, 400, 500, 600, 700, 800, 900, 1000];
  const SLOW = 0.25; // a stall with no helper sells by itself, 4x slower; hiring its helper makes it full speed
  const TAP = 0.25; // a tap hurries a sale along by a quarter
  const STAR_BONUS = 0.02; // each Market Star
  const AWAY_CAP = 12 * 3600; // the most time away that pays, in seconds
  // Market Stars for everything ever earned: 10 at $1M, 100 at $100M, 1,000 at $10B.
  const starsFor = earned => Math.floor(10 * Math.sqrt(Math.max(0, earned) / 1e6));

  const fresh = keep => ({
    cash: 0, earned: 0, stars: keep ? keep.stars : 0, life: keep ? keep.life : 0, resets: keep ? keep.resets : 0,
    n: [1, 0, 0, 0, 0, 0], helper: [0, 0, 0, 0, 0, 0], prog: [0, 0, 0, 0, 0, 0], run: [0, 0, 0, 0, 0, 0], buy: 1, at: Date.now(),
  });
  // A save from storage, checked: anything missing or broken falls back to a fresh market's value.
  function load(o) {
    const s = fresh(); if (!o || typeof o !== 'object') return s;
    const num = (v, d) => Number.isFinite(v) && v >= 0 ? v : d;
    for (const k of ['cash', 'earned', 'stars', 'life', 'resets', 'at']) s[k] = num(o[k], s[k]);
    for (const k of ['n', 'helper', 'prog', 'run']) if (Array.isArray(o[k])) for (let i = 0; i < 6; i++) s[k][i] = num(o[k][i], s[k][i]);
    s.n = s.n.map(Math.floor); s.helper = s.helper.map(v => v ? 1 : 0); s.run = s.run.map(v => v ? 1 : 0);
    if ([1, 10, 100, 'max'].includes(o.buy)) s.buy = o.buy;
    return s;
  }

  const mult = s => 1 + STAR_BONUS * s.stars;
  const speedUps = n => MILESTONES.filter(m => n >= m).length;
  const timeOf = (s, i) => STATIONS[i].time / 2 ** speedUps(s.n[i]);
  const speedOf = (s, i) => s.helper[i] ? 1 : SLOW;
  const waitOf = (s, i) => timeOf(s, i) / speedOf(s, i); // seconds a sale really takes
  const payOf = (s, i) => STATIONS[i].pay * s.n[i] * mult(s);
  const nextMilestone = n => MILESTONES.find(m => m > n) || 0;
  // What k more machines cost, and how many the cash buys now (at least 1 is shown, even when it can't be bought).
  const costOf = (s, i, k) => { const t = STATIONS[i]; return t.cost * t.grow ** s.n[i] * (t.grow ** k - 1) / (t.grow - 1); };
  function maxOf(s, i) { const t = STATIONS[i]; return Math.max(0, Math.floor(Math.log(s.cash * (t.grow - 1) / (t.cost * t.grow ** s.n[i]) + 1) / Math.log(t.grow))); }
  const amountOf = (s, i) => s.buy === 'max' ? Math.max(1, maxOf(s, i)) : s.buy;
  // Cash a second, from every open stall (they all sell by themselves).
  const rate = s => STATIONS.reduce((r, t, i) => r + (s.n[i] ? payOf(s, i) / waitOf(s, i) : 0), 0);

  function earn(s, v) { s.cash += v; s.earned += v; s.life += v; }
  // Time passes: every stall that is selling moves on. Returns the stalls that made a sale, for the page to show.
  function tick(s, dt, out = []) {
    out.length = 0;
    for (let i = 0; i < 6; i++) {
      if (!s.n[i]) continue;
      const T = timeOf(s, i); s.prog[i] += dt * speedOf(s, i);
      if (s.prog[i] < T) continue;
      const k = Math.floor(s.prog[i] / T);
      earn(s, k * payOf(s, i)); out.push(i); s.prog[i] -= k * T;
    }
    return out;
  }
  // A tap hurries that stall's sale along.
  function tap(s, i) { if (!s.n[i]) return false; s.prog[i] += TAP * timeOf(s, i); return true; }
  // Buy machines. Returns how many, or 0. A milestone reached is reported so the page can celebrate it.
  function buy(s, i) {
    const k = amountOf(s, i), c = costOf(s, i, k);
    if (k < 1 || c > s.cash + 1e-9) return 0;
    const before = speedUps(s.n[i]); s.cash -= c; s.n[i] += k;
    return { k, milestone: speedUps(s.n[i]) > before };
  }
  function hire(s, i) { const c = STATIONS[i].helper.cost; if (s.helper[i] || !s.n[i] || s.cash < c) return false; s.cash -= c; s.helper[i] = 1; return true; }
  const cycleBuy = s => { s.buy = { 1: 10, 10: 100, 100: 'max', max: 1 }[s.buy]; return s.buy; };
  // Time away (the game was closed or the TV asleep): every stall kept selling (slowly without its helper). Returns what they made.
  function away(s, now = Date.now()) {
    let sec = Math.min(AWAY_CAP, Math.max(0, (now - s.at) / 1000)); s.at = now; if (sec < 5) sec = 0; // (a reload is not time away)
    const v = rate(s) * sec; if (v > 0) earn(s, v);
    return { sec, v };
  }
  const starsToGain = s => Math.max(0, starsFor(s.life) - s.stars);
  // The New Town: everything goes back to one magnet cart, the Market Stars earned are kept for good.
  function newTown(s) {
    const g = starsToGain(s); if (g < 1) return 0;
    const next = fresh({ stars: s.stars + g, life: s.life, resets: s.resets + 1 }); next.buy = s.buy;
    Object.assign(s, next); return g;
  }
  // How much the whole market is worth, for Rivals' crown: everything earned ever (so a New Town doesn't drop you).
  const worth = s => s.life;

  const UNITS = ['', 'K', 'M', 'B', 'T', 'Qa', 'Qi', 'Sx', 'Sp', 'Oc', 'No', 'Dc'];
  function money(v) {
    if (!(v >= 0)) v = 0;
    if (v < 1000) return '$' + (v < 10 && v % 1 ? v.toFixed(2) : Math.floor(v).toString());
    const u = Math.min(UNITS.length - 1, Math.floor(Math.log10(v) / 3)), x = v / 1000 ** u;
    return '$' + (x < 10 ? x.toFixed(2) : x < 100 ? x.toFixed(1) : Math.floor(x)) + ' ' + UNITS[u];
  }
  const count = v => v < 1e4 ? String(Math.floor(v)) : money(v).slice(1).replace(' ', '');

  const VC = { STATIONS, MILESTONES, SLOW, speedOf, waitOf, STAR_BONUS, AWAY_CAP, fresh, load, mult, timeOf, payOf, costOf, maxOf, amountOf, nextMilestone, speedUps, rate, tick, tap, buy, hire, cycleBuy, away, starsFor, starsToGain, newTown, worth, money, count };
  if (typeof module === 'object' && module.exports) module.exports = VC; else root.VC = VC;
})(typeof window !== 'undefined' ? window : globalThis);
