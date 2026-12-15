// Clunker Dash's roads: one for each car, in order. Everything that makes a road itself lives here: its length and
// bonus flags, its bends and hills, colors, what grows beside it, what lies on it, its ramps and the parts of its extra.
// game.js draws and drives whichever road is loaded (only that one's scenery is built, so the TV keeps 60 fps).
//
// A road:
//   id, name, flags (m; the last is the finish), bonus (coins at each flag, before the Coins multiplier and pay)
//   curve(d) -> x of the road's middle; height(d) -> y of the road; ground(u, d, base) -> y of the land u off the
//     middle, where base = height(d) (optional: rolling banks like Meadow Hills)
//   sky, fog: [r,g,b] 0-1. grass: four ground colors; hill: the color high banks fade to; shoulder; mountain
//   road: { edge, mid, line } colors (line null for none)
//   scenery(k, ctx) -> [{ kind, u, d, s, r, n }] for 60 m piece k (u: + is world +x; r: how near counts as a hit)
//   kinds[kind] = { draw(m, o, x, y, ctx), hit: 'crash' | 'slow' | 'none', slow: speed kept, say }
//   decor(m, k, ctx): grass tufts, pebbles and such (no hits)
//   things: { boost, cone, puddle } shares of the road's things; hazards[kind] = { mesh(), hit(S, t, st, api) }
//   ramps: [{ d, u }]; rampsWith: an extra that must be built before the ramps appear; extra: the extra hidden here (economy.js EXTRAS); parts: [{ d, u, h }] where its parts float
//   backdrop(ctx) -> Mesh for the far distance (optional; default mountains in the road's mountain color)
// ctx (from game.js): Mesh, hash, pick, clamp, smooth, RW, CH, OFF, curveX, roadY, groundY, groundAt, tree(m, x, y, z, s, round, seed)
'use strict';
const RR_ROADS = (() => {
  const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
  const smooth = t => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };
  const hash = (a, b) => { let h = Math.imul(a | 0, 374761393) ^ Math.imul(b | 0, 668265263); h = Math.imul(h ^ h >>> 13, 1274126177); return ((h ^ h >>> 16) >>> 0) / 4294967296; };
  const pick = (a, i) => a[((i % a.length) + a.length) % a.length];
  const RW = 6;

  // Rolling hills, as in car-evolve style games: the road leaves the launcher on a hilltop and swoops down, and every
  // hill after that is a climb the car's momentum has to carry it over. Hills get deeper and longer along the road, so
  // a stronger launch or a better car is what gets it over the next one. Each crest sits rise·d high (0: as high as the
  // launcher); depth (m) is crest to valley and length (m) crest to crest, from d0/l0 at the start to d1/l1 by the end,
  // wobbling a little (wob, dwob) so no two hills match. Phase is summed once per meter, so height(d) stays cheap.
  function hills(o) {
    const N = Math.ceil(o.len + 900), ph = new Float32Array(N + 1), seed = o.seed || 0, wob = o.wob ?? .15, dwob = o.dwob ?? .2;
    let p = 0;
    for (let i = 0; i < N; i++) { ph[i] = p; p += 1 / ((o.l0 + (o.l1 - o.l0) * smooth(i / o.len)) * (1 + wob * Math.sin(i * .0131 + seed))); }
    ph[N] = p;
    return d => {
      if (d <= 0) return 0;
      if (d > N - 1) d = N - 1;
      const i = d | 0, P = ph[i] + (ph[i + 1] - ph[i]) * (d - i), D = (o.d0 + (o.d1 - o.d0) * smooth(d / (o.len * .85))) * (1 + dwob * Math.sin(d * .0071 + 1 + seed));
      // (easing in over the first 70 m, so a strong launch doesn't fly off the top; and the first crests sit a few meters
      // under the launcher, so even a weak launch of a bare car gets over the first hill and down the far side)
      return (o.rise || 0) * d - (o.lead ?? 5) * smooth(d / 260) - D * smooth(d / 70) * (1 - Math.cos(6.2832 * P)) / 2;
    };
  }

  // ---------- 1. Meadow Hills: the Clunker's road ----------
  const meadow = {
    id: 'meadow', name: 'Meadow Hills',
    flags: [80, 300, 600, 1000], bonus: [20, 50, 100, 250],
    curve: d => { const r = smooth((d - 40) / 160); return r * (20 * Math.sin(d * .0043 - .3) + 8 * Math.sin(d * .0121 + 1)); },
    height: hills({ len: 1000, d0: 8, d1: 22, l0: 140, l1: 240 }), // the launcher on a hilltop, then rolling hills, bigger as it goes
    crests: true, // fast enough over a crest, the car leaves the ground
    ground: (u, d, base) => {
      const e = Math.abs(u) - RW - 1.5;
      return base + Math.pow(e, 1.3) * .1 + Math.max(0, e - 22) * (.7 + .6 * Math.sin(d * .013 + u * .05)) * .55 + (hash(u * 3 | 0, d * 3 | 0) - .5) * Math.min(e, 6) * .22;
    },
    sky: [.40, .66, .96], fog: [.80, .90, .97],
    grass: [[118, 196, 72], [104, 184, 66], [132, 204, 84], [96, 172, 60]],
    hill: [196, 214, 110], mountain: [124, 168, 156], shoulder: [168, 160, 140],
    road: { edge: [250, 250, 250], mid: [118, 122, 134], line: [255, 210, 70] },
    leaves: [[76, 160, 70], [96, 176, 64], [60, 140, 74]], bark: [122, 86, 54],
    scenery(k, ctx) {
      const d0 = k * ctx.CH, out = [];
      for (let n = 0; n < 40; n++) {
        const side = n & 1 ? 1 : -1, far = hash(d0, n), u = side * (RW + 4 + far * far * 75), d = d0 + hash(n, d0) * ctx.CH, s = .8 + hash(d0 + 1, n) * .7, kind = hash(n, 7 + d0);
        out.push({ n, u, d, s, kind: kind < .62 ? 'tree' : kind < .85 ? 'bush' : 'rock', round: kind < .3, r: kind < .62 ? .3 * s : kind < .85 ? 1 * s : .8 * s });
      }
      return out;
    },
    kinds: {
      tree: { hit: 'crash', slow: .35, draw: (m, o, x, y, ctx) => ctx.tree(m, x, y, o.d, o.s, o.round, o.n + Math.floor(o.d / ctx.CH) * ctx.CH) },
      bush: { hit: 'slow', slow: .8, say: 'Bush!', draw: (m, o, x, y) => m.blob(x, y + .5 * o.s, o.d, 1.1 * o.s, .7 * o.s, pick(meadow.leaves, o.n), o.n) },
      rock: { hit: 'crash', slow: .5, draw: (m, o, x, y) => { const c = 150 + hash(o.n, o.d) * 40; m.blob(x, y + .25 * o.s, o.d, .9 * o.s, .55 * o.s, [c, c - 4, c - 12], o.n); } },
    },
    decor(m, k, ctx) {
      const d0 = k * ctx.CH, { curveX, groundY } = ctx;
      for (let n = 0; n < 18; n++) { // grass tufts
        const u = (n & 1 ? 1 : -1) * (RW + 2 + hash(d0 + 3, n) * 22), d = d0 + hash(n + 9, d0) * ctx.CH, x = curveX(d) + u, y = groundY(u, d);
        for (let b = 0; b < 3; b++) { const a = b * 2.1 + n, cx = Math.cos(a) * .35, cz = Math.sin(a) * .35; m.tri([x - cz, y, d + cx], [x + cz, y, d - cx], [x + cx * .6, y + .8 + b * .15, d + cz * .6], b === 1 ? [110, 200, 70] : [88, 176, 58], 'flat'); }
      }
      for (let n = 0; n < 14; n++) { // flowers in the grass by the road
        const u = (n & 1 ? 1 : -1) * (RW + 2.5 + hash(d0 + 5, n) * 14), d = d0 + hash(n + 21, d0) * ctx.CH, x = curveX(d) + u, y = groundY(u, d) + .02;
        const col = pick([[255, 240, 120], [255, 255, 255], [240, 120, 170], [170, 140, 255]], n + d0);
        m.tri([x - .3, y, d - .3], [x + .3, y, d - .3], [x, y, d + .35], col, 'flat'); m.tri([x - .3, y, d + .15], [x + .3, y, d + .15], [x, y, d - .45], col, 'flat');
      }
    },
    things: { boost: .25, cone: .45, puddle: .3 },
    ramps: [{ d: 172, u: 1.6 }, { d: 330, u: -1.8 }, { d: 480, u: 1.2 }, { d: 700, u: -1.5 }], // each just over a crest, so the jump (and the glide) carries down the far side
    extra: 'glider',
    rampsWith: 'glider', // the ramps show up once the glider is built (Nick): before that there's nothing to jump for
    // h: the part's middle, above the road. All three by the road, since there are no ramps until the glider is built.
    parts: [{ d: 140, u: -2.6, h: 1.4 }, { d: 385, u: 2.8, h: 1.4 }, { d: 500, u: -2.7, h: 1.4 }],
  };

  // ---------- 2. Desert Canyon: the Family Wagon's road ----------
  // Long straights between sweeping bends, washes that dip and rise, red rock walls closing in, cacti to dodge.
  const sand = [[226, 184, 120], [216, 172, 108], [234, 194, 132], [208, 162, 100]];
  const desert = {
    id: 'desert', name: 'Desert Canyon',
    flags: [120, 450, 900, 1500], bonus: [30, 75, 150, 375],
    curve: d => { const r = smooth((d - 50) / 200); return r * (26 * Math.sin(d * .0031 + .4) + 10 * Math.sin(d * .0093 - .8) + 4 * Math.sin(d * .021)); },
    // washes: long dips between the straights, deeper and longer further on
    height: hills({ len: 1500, d0: 10, d1: 30, l0: 240, l1: 400, seed: 2 }),
    crests: true,
    // flat sand by the road, then the canyon walls rise steeply, in ledges
    ground: (u, d, base) => {
      const e = Math.abs(u) - RW - 1.5, wall = Math.max(0, e - 18);
      return base + e * .04 + wall * (1.1 + .5 * Math.sin(d * .009 + u * .03)) + Math.floor(wall / 9) * 1.5 + (hash(u * 3 | 0, d * 3 | 0) - .5) * Math.min(e, 4) * .12;
    },
    sky: [.55, .74, .95], fog: [.96, .86, .72],
    grass: sand, hill: [196, 98, 64], mountain: [190, 104, 70], shoulder: [200, 168, 120],
    road: { edge: [250, 236, 206], mid: [112, 108, 112], line: [255, 255, 255] },
    leaves: [[92, 150, 80], [110, 160, 84], [80, 136, 76]], bark: [150, 110, 70],
    scenery(k, ctx) {
      const d0 = k * ctx.CH, out = [];
      for (let n = 0; n < 34; n++) {
        const side = n & 1 ? 1 : -1, far = hash(d0, n + 3), u = side * (RW + 3.5 + far * far * 70), d = d0 + hash(n, d0 + 5) * ctx.CH, s = .8 + hash(d0 + 2, n) * .7, kind = hash(n, 9 + d0);
        out.push({ n, u, d, s, kind: kind < .45 ? 'cactus' : kind < .7 ? 'weed' : kind < .9 ? 'redrock' : 'skull', r: kind < .45 ? .4 * s : kind < .7 ? .7 * s : kind < .9 ? 1 * s : .5 });
      }
      return out;
    },
    kinds: {
      // a saguaro: a ribbed trunk and one or two arms bending up
      cactus: { hit: 'crash', slow: .4, say: 'Ouch, a cactus!', draw(m, o, x, y) {
        const s = o.s, g = pick([[76, 150, 78], [64, 136, 70], [90, 160, 84]], o.n), h = 3.2 * s, r = .32 * s;
        m.cyl(x, y, o.d, r, y + h, r * .85, 6, g);
        m.blob(x, y + h, o.d, r * .9, r * .7, g, o.n);
        for (let a = 0; a < 1 + (o.n % 2); a++) {
          const sd = a ? -1 : 1, ay = y + h * (.35 + .15 * a), ax = x + sd * r * 2.2, top = ay + h * .35;
          m.box(Math.min(x, ax) + (sd > 0 ? r * .5 : 0), ay - r * .45, o.d - r * .45, Math.max(x, ax) - (sd < 0 ? r * .5 : 0), ay + r * .45, o.d + r * .45, g);
          m.cyl(ax, ay - r * .4, o.d, r * .55, top, r * .5, 6, g);
        }
      } },
      // a tumbleweed: a loose ball of dry twigs; the car just pushes through it
      weed: { hit: 'slow', slow: .9, say: 'Tumbleweed!', draw: (m, o, x, y) => { m.blob(x, y + .55 * o.s, o.d, .7 * o.s, .55 * o.s, [176, 140, 86], o.n); m.blob(x + .1, y + .62 * o.s, o.d - .1, .5 * o.s, .42 * o.s, [150, 116, 70], o.n + 1); } },
      // a red sandstone boulder, flat-ish and layered
      redrock: { hit: 'crash', slow: .5, draw: (m, o, x, y) => { const c = pick([[196, 102, 66], [180, 92, 60], [210, 120, 78]], o.n); m.blob(x, y + .35 * o.s, o.d, 1.1 * o.s, .6 * o.s, c, o.n); m.blob(x + .2 * o.s, y + .85 * o.s, o.d + .1, .7 * o.s, .35 * o.s, c.map(v => v * 1.08), o.n + 2); } },
      // a bleached cow skull: just for looks, the car rolls over it
      skull: { hit: 'none', draw: (m, o, x, y) => { const w = [240, 232, 214]; m.blob(x, y + .15, o.d, .35, .2, w, o.n); m.box(x - .55, y + .15, o.d - .05, x + .55, y + .23, o.d + .05, w); } },
    },
    decor(m, k, ctx) {
      const d0 = k * ctx.CH, { curveX, groundY } = ctx;
      for (let n = 0; n < 16; n++) { // dry grass
        const u = (n & 1 ? 1 : -1) * (RW + 2 + hash(d0 + 3, n) * 18), d = d0 + hash(n + 9, d0) * ctx.CH, x = curveX(d) + u, y = groundY(u, d);
        for (let b = 0; b < 3; b++) { const a = b * 2.1 + n, cx = Math.cos(a) * .3, cz = Math.sin(a) * .3; m.tri([x - cz, y, d + cx], [x + cz, y, d - cx], [x + cx * .6, y + .55 + b * .1, d + cz * .6], b === 1 ? [214, 186, 110] : [190, 160, 92], 'flat'); }
      }
      for (let n = 0; n < 12; n++) { // pebbles
        const u = (n & 1 ? 1 : -1) * (RW + 2 + hash(d0 + 7, n) * 12), d = d0 + hash(n + 31, d0) * ctx.CH, x = curveX(d) + u, y = groundY(u, d) + .02, c = 150 + hash(n, d0) * 50;
        m.tri([x - .25, y, d - .2], [x + .25, y, d - .15], [x, y + .12, d + .25], [c, c * .8, c * .6], 'flat');
      }
    },
    things: { boost: .3, cone: .4, puddle: .3 }, spacing: 1.1,
    ramps: [], // (Nick, 2026-12-13: ramps only where an extra needs air; the turbo doesn't)
    extra: 'turbo',
    parts: [{ d: 210, u: 2.6, h: 1.4 }, { d: 700, u: -2.8, h: 1.4 }, { d: 1190, u: -2.7, h: 1.4 }],
    // mesas on the horizon: flat-topped red buttes instead of peaks
    backdrop(ctx) {
      const m = new ctx.Mesh(), c = [196, 112, 78], top = [216, 132, 92];
      for (let i = 0; i < 26; i++) {
        const a = i / 26 * 6.2832 + hash(i, 4) * .1, w = .08 + hash(i, 5) * .12, D = 620 + hash(i, 6) * 60, h = 40 + 90 * hash(i, 7);
        const p = (t, y, r = D) => [Math.cos(t) * r, y, Math.sin(t) * r];
        m.quad(p(a - w, -30), p(a + w, -30), p(a + w * .8, h), p(a - w * .8, h), i & 1 ? c : c.map(v => v * .92), 'flat');
        m.quad(p(a - w * .8, h), p(a + w * .8, h), p(a + w * .8, h, D + 30), p(a - w * .8, h, D + 30), top, 'flat');
      }
      return m;
    },
  };

  const list = [meadow, desert];
  list.hills = hills; // (roads-more.js shapes its hills with it too)
  return list;
})();
if (typeof module !== 'undefined') module.exports = RR_ROADS;
else window.RR_ROADS = RR_ROADS;
