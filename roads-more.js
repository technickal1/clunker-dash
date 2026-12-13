// Clunker Dash's roads 3 to 6: Snowy Pass, Beach Boardwalk, City Rooftops and Volcano, added to RR_ROADS (roads.js)
// in order. Same format as roads.js (see its header); everything here is original low-poly scenery.
// Extra fields used here: ramps may carry their own hw (City's kickers span the road); fixed: [{ kind, d, u, hw, hl }]
// things placed exactly (City's gaps); surface(m, da, db, ctx) draws the road strip itself (planks, gaps).
'use strict';
(() => {
  const ROADS = typeof module !== 'undefined' ? require('./roads.js') : window.RR_ROADS;
  const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
  const smooth = t => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };
  const hash = (a, b) => { let h = Math.imul(a | 0, 374761393) ^ Math.imul(b | 0, 668265263); h = Math.imul(h ^ h >>> 13, 1274126177); return ((h ^ h >>> 16) >>> 0) / 4294967296; };
  const pick = (a, i) => a[((i % a.length) + a.length) % a.length];
  const RW = 6;
  const newMesh = () => new Mesh(); // gfx.js's Mesh, looked up when a mesh is built (the headless sim swaps it)

  // ---------- Drawing helpers ----------
  // A stick from a to b with n sides, radius r at a and r2 at b (0: a point). Branches, palm trunks, leaning poles.
  function limb(m, a, b, r, r2, col, n = 4) {
    const dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2], L = Math.hypot(dx, dy, dz) || 1, ux = dx / L, uy = dy / L, uz = dz / L;
    let px = -uz, py = 0, pz = ux; if (Math.abs(uy) > .9) { px = 1; pz = 0; }
    const pl = Math.hypot(px, py, pz); px /= pl; py /= pl; pz /= pl;
    const qx = uy * pz - uz * py, qy = uz * px - ux * pz, qz = ux * py - uy * px, mid = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2];
    const ring = (c, rr, i) => { const t = i / n * 6.2832, cs = Math.cos(t) * rr, sn = Math.sin(t) * rr; return [c[0] + px * cs + qx * sn, c[1] + py * cs + qy * sn, c[2] + pz * cs + qz * sn]; };
    for (let i = 0; i < n; i++) {
      if (r2 > 0) m.quad(ring(a, r, i), ring(a, r, i + 1), ring(b, r2, i + 1), ring(b, r2, i), col, mid);
      else m.tri(ring(a, r, i), ring(a, r, i + 1), b, col, mid);
    }
  }
  // A pitched roof over x0..x1 (ridge along z): eaves at y, ridge at y + h; end: the gable ends' color.
  function roof(m, x0, z0, x1, z1, y, h, col, end) {
    const xm = (x0 + x1) / 2, mid = [xm, y + h / 3, (z0 + z1) / 2];
    m.quad([x0, y, z0], [x0, y, z1], [xm, y + h, z1], [xm, y + h, z0], col, mid);
    m.quad([x1, y, z0], [xm, y + h, z0], [xm, y + h, z1], [x1, y, z1], col, mid);
    m.tri([x0, y, z0], [xm, y + h, z0], [x1, y, z0], end || col, mid);
    m.tri([x0, y, z1], [x1, y, z1], [xm, y + h, z1], end || col, mid);
  }
  // A flat, wobbly shape lying on the ground, seen from above: ice, sand, lava, snow.
  function splat(m, x, y, z, rx, rz, col, seed, n = 6) {
    const c = [x, y, z];
    for (let i = 0; i < n; i++) {
      const a = i / n * 6.2832, b = (i + 1) / n * 6.2832, ja = .8 + hash(seed, i) * .4, jb = .8 + hash(seed, (i + 1) % n) * .4;
      m.tri(c, [x + Math.cos(a) * rx * ja, y, z + Math.sin(a) * rz * ja], [x + Math.cos(b) * rx * jb, y, z + Math.sin(b) * rz * jb], col, 'up');
    }
  }
  // A flat, cartoon puff of smoke or steam standing upright, facing back down the road (where the camera is).
  function puff(m, x, y, z, r, col, seed, n = 9) {
    const c = [x, y, z];
    for (let i = 0; i < n; i++) {
      const a = i / n * 6.2832, b = (i + 1) / n * 6.2832, ja = .75 + hash(seed, i) * .45, jb = .75 + hash(seed, (i + 1) % n) * .45;
      m.tri(c, [x + Math.cos(a) * r * ja, y + Math.sin(a) * r * ja * .8, z], [x + Math.cos(b) * r * jb, y + Math.sin(b) * r * jb * .8, z], col, 'flat');
    }
  }
  // A ring of peaks far round the camera. peak(i) -> { h, top, col, cap }: ridge height, how far the peak rises over
  // it, its color, and a snow color for its tip (or null). foot: how low the ring reaches.
  function ring(m, N, D, peak, foot = -30) {
    for (let i = 0; i < N; i++) {
      const a = i / N * 6.2832, b = (i + 1) / N * 6.2832, A = peak(i), B = peak((i + 1) % N), mid = (a + b) / 2, hm = Math.max(A.h, B.h) + A.top;
      const P = (t, h, r = D) => [Math.cos(t) * r, h, Math.sin(t) * r];
      m.quad(P(a, foot), P(b, foot), P(b, B.h), P(a, A.h), A.col, 'flat');
      m.tri(P(a, A.h), P(b, B.h), P(mid, hm), A.col.map(v => v * 1.07), 'flat');
      if (A.cap && A.top > 14) { const k = .4, r = D * .997, l = (t, h) => P(mid + (t - mid) * k, hm + (h - hm) * k, r); m.tri(l(a, A.h), l(b, B.h), P(mid, hm, r), A.cap, 'flat'); }
    }
    return m;
  }
  // The usual road strip for one 5 m row (as game.js draws it), for roads with a surface() that only changes some rows.
  function plainRow(m, da, db, ctx, rc) {
    const { curveX, roadY } = ctx, ca = curveX(da), cb = curveX(db), y0 = roadY(da) + .02, y1 = roadY(db) + .02, E = .32;
    for (const [a, b, col] of [[-RW, -RW + E, rc.edge], [RW - E, RW, rc.edge], [-RW + E, RW - E, rc.mid]]) m.quad([ca + a, y0, da], [cb + a, y1, db], [cb + b, y1, db], [ca + b, y0, da], col, 'up');
    if (rc.line && ((da / 5) | 0) % 2 === 0) { const de = da + 3, ce = curveX(de), ye = roadY(de) + .05; m.quad([ca - .14, y0 + .03, da], [ce - .14, ye, de], [ce + .14, ye, de], [ca + .14, y0 + .03, da], rc.line, 'up'); }
  }
  // Ramps every so often, each where the road drops away most within its stretch, so the jump (and any glide) carries
  // over the drop. The first comes early, so every run has a jump.
  function dropRamps(height, end, every, from = 90) {
    const out = []; let side = 1, last = -1e9;
    for (let a = from; a < end - 120; a += every) {
      let best = a, drop = -1e9;
      for (let d = Math.max(a, last + every * .7); d < Math.min(a + every * .7, end - 120); d += 5) { const k = height(d) - height(d + 30); if (k > drop) { drop = k; best = d; } }
      if (drop > -1e9) { out.push({ d: best - 3, u: side * (1.2 + hash(best, 3) * .6) }); side = -side; last = best; }
    }
    return out;
  }
  // An extra's three parts: two beside the road, the last in the air 8 m past a ramp's lip, so you jump for it (or,
  // on a road without ramps, by the road too).
  function partsFor(end, ramps) {
    const first = [{ d: Math.round(end * .2), u: -2.7, h: 1.4 }, { d: Math.round(end * .45), u: 2.8, h: 1.4 }];
    if (!ramps.length) return [...first, { d: Math.round(end * .7), u: -2.7, h: 1.4 }];
    const r = ramps.reduce((b, x) => Math.abs(x.d - end * .7) < Math.abs(b.d - end * .7) ? x : b, ramps[0]);
    return [...first, { d: r.d + 10.5, u: r.u, h: 2.8 }];
  }

  // ---------- 3. Snowy Pass: the Trail Truck's road ----------
  // A winding mountain pass between snowy firs. Ice patches slide (almost no steering for a moment); snow drifts slow
  // you, unless the Snowplow found here pushes them aside. Snowmen watch from the roadside.
  const SNOW = [[236, 242, 252], [226, 234, 248], [246, 249, 255], [218, 228, 244]];
  const FIR = [[44, 104, 78], [36, 92, 70], [52, 116, 84]], WHITE = [248, 251, 255];
  const snow = {
    id: 'snow', name: 'Snowy Pass',
    flags: [150, 600, 1200, 2000], bonus: [40, 100, 200, 500],
    // big, slow switchbacks, with tighter ones higher up
    curve: d => { const r = smooth((d - 40) / 160); return r * (26 * Math.sin(d * .0036 - .3) + 9 * Math.sin(d * .0105 + 1) * smooth((d - 600) / 500)); },
    // over the pass: long climbs, crests and swooping drops, downhill overall so the car keeps coasting
    height: d => { const r = smooth((d - 30) / 120); return -.02 * Math.max(0, d) + r * (6 * Math.sin(d * .0052 - 1.2) + 3 * Math.sin(d * .019 + .5) * smooth((d - 250) / 300)); },
    // the mountain rises steeply on one side (+u) and rolls away in snowfields on the other
    ground: (u, d, base) => {
      const e = Math.abs(u) - RW - 1.5, wall = u > 0 ? 1.6 : .6;
      return base + Math.pow(e, 1.3) * .1 * wall + Math.max(0, e - 20) * (.8 + .6 * Math.sin(d * .011 + u * .04)) * .6 * wall + (hash(u * 3 | 0, d * 3 | 0) - .5) * Math.min(e, 6) * .18;
    },
    sky: [.52, .70, .92], fog: [.88, .92, .97],
    grass: SNOW, hill: [150, 162, 184], mountain: [118, 134, 160], shoulder: [196, 202, 214],
    road: { edge: [250, 250, 250], mid: [120, 126, 142], line: [255, 210, 70] },
    scenery(k, ctx) {
      const d0 = k * ctx.CH, out = [];
      for (let n = 0; n < 30; n++) {
        const side = n & 1 ? 1 : -1, far = hash(d0, n), u = side * (RW + 4 + far * far * 75), d = d0 + hash(n, d0) * ctx.CH, s = .8 + hash(d0 + 1, n) * .7, r = hash(n, 7 + d0);
        const kind = r < .58 ? 'fir' : r < .76 ? 'snowbank' : r < .88 ? 'icerock' : Math.abs(u) < 30 ? 'snowman' : 'fir';
        out.push({ n, u, d, s, kind, r: kind === 'fir' ? .3 * s : kind === 'snowbank' ? 1.1 * s : kind === 'snowman' ? .7 : .8 * s });
      }
      if (k % 4 === 2) out.push({ n: 99, u: (k & 8 ? 1 : -1) * (48 + hash(k, 5) * 30), d: d0 + 30, s: 1, kind: 'cabin', r: 4 }); // a log cabin now and then, well back
      return out;
    },
    kinds: {
      fir: { hit: 'crash', slow: .35, draw(m, o, x, y) { // a fir with snow on its tips
        const s = o.s, h = 1.6 * s, g = pick(FIR, o.n), dk = g.map(v => v * .86);
        m.cyl(x, y, o.d, .22 * s, y + h, .14 * s, 5, [96, 70, 52]);
        for (let i = 0; i < 3; i++) {
          const yb = y + h * .7 + i * 1.15 * s, rb = (2 - i * .5) * s, ht = 1.9 * s;
          m.cyl(x, yb, o.d, rb, yb + ht, 0, 6, i & 1 ? dk : g);
          if (i) m.cyl(x, yb + ht * .55, o.d, rb * .5, yb + ht * 1.02, 0, 6, WHITE);
        }
      } },
      snowbank: { hit: 'slow', slow: .82, say: 'Snow!', plow: true, draw: (m, o, x, y) => m.blob(x, y + .25 * o.s, o.d, 1.4 * o.s, .7 * o.s, pick(SNOW, o.n + 1), o.n, 7) },
      icerock: { hit: 'crash', slow: .5, draw(m, o, x, y) {
        const c = 128 + hash(o.n, o.d) * 30; m.blob(x, y + .3 * o.s, o.d, .9 * o.s, .65 * o.s, [c - 6, c + 2, c + 18], o.n, 6);
        m.blob(x, y + .75 * o.s, o.d, .6 * o.s, .22 * o.s, WHITE, o.n + 3, 6); // snow on top
      } },
      snowman: { hit: 'slow', slow: .85, say: 'Snowman!', draw(m, o, x, y) {
        m.blob(x, y + .45, o.d, .62, .5, WHITE, o.n, 7); m.blob(x, y + 1.15, o.d, .46, .38, WHITE, o.n + 1, 7); m.blob(x, y + 1.7, o.d, .32, .28, WHITE, o.n + 2, 6);
        limb(m, [x, y + 1.72, o.d - .28], [x, y + 1.7, o.d - .62], .07, 0, [255, 140, 30]); // a carrot nose, facing the oncoming cars
        m.box(x - .26, y + 1.92, o.d - .26, x + .26, y + 1.97, o.d + .26, [40, 40, 48]); m.box(x - .18, y + 1.97, o.d - .18, x + .18, y + 2.3, o.d + .18, [40, 40, 48]); // a hat
        m.box(x - .34, y + 1.38, o.d - .36, x + .34, y + 1.5, o.d + .2, [220, 50, 60]); // a scarf
      } },
      cabin: { hit: 'crash', slow: .3, draw(m, o, x, y) {
        const w = 3.2, L = 4.5;
        m.box(x - w, y - .5, o.d - L, x + w, y + 3, o.d + L, [140, 92, 58]);
        for (let i = 0; i < 4; i++) m.box(x - w - .05, y + .3 + i * .75, o.d - L - .05, x + w + .05, y + .38 + i * .75, o.d + L + .05, [112, 72, 44]); // the logs' lines
        roof(m, x - w - .7, o.d - L - .6, x + w + .7, o.d + L + .6, y + 3, 2.4, WHITE, [126, 84, 52]);
        m.box(x + 1, y + 3.5, o.d + 1.5, x + 1.8, y + 6, o.d + 2.3, [120, 110, 110]); // the chimney
        m.box(x - .7, y, o.d - L - .08, x + .7, y + 2, o.d - L, [90, 56, 36]); // the door
        for (const sx of [-1, 1]) m.box(x + sx * 1.4, y + 1.2, o.d - L - .08, x + sx * 2.4, y + 2.1, o.d - L, [255, 214, 110]); // lit windows
      } },
    },
    decor(m, k, ctx) {
      const d0 = k * ctx.CH, { curveX, roadY, groundY } = ctx;
      for (let n = 0; n < 10; n++) { // drifts and blue shadows in the snow
        const u = (n & 1 ? 1 : -1) * (RW + 2.5 + hash(d0 + 3, n) * 20), d = d0 + hash(n + 9, d0) * ctx.CH;
        splat(m, curveX(d) + u, groundY(u, d) + .03, d, .9 + hash(n, d0) * .8, .5, n & 2 ? [252, 254, 255] : [206, 218, 238], n + d0, 5);
      }
      for (let d = d0; d < d0 + ctx.CH; d += 20) for (const sd of [-1, 1]) { // orange snow poles mark the road's edges
        const x = curveX(d) + sd * (RW + .9), y = roadY(d);
        m.box(x - .07, y, d - .07, x + .07, y + 1.6, d + .07, [255, 120, 30]); m.box(x - .08, y + 1.1, d - .08, x + .08, y + 1.3, d + .08, [40, 40, 48]);
      }
    },
    things: { boost: .3, cone: .15, ice: .3, drift: .25 },
    spacing: 1.2,
    hazards: {
      // an ice patch: no speed lost, but the wheels barely steer for a moment
      ice: { size: { hw: 1.9, hl: 3.2 }, mesh() {
        const m = newMesh(); splat(m, 0, 0, 0, 1.9, 3.2, [176, 222, 246], 3, 8);
        for (let i = 0; i < 3; i++) m.quad([-1.1 + i * .7, .01, -1.6 + i * .5], [-.9 + i * .7, .01, -1.6 + i * .5], [-.1 + i * .6, .01, 1.4 + i * .3], [-.3 + i * .6, .01, 1.4 + i * .3], [236, 250, 255], 'flat'); // shine
        return m;
      }, hit(S, t, st, api) { S.slide = 1.3; api.pop('Slippery!', ''); } },
      // a snow drift across part of the road
      drift: { size: { hw: 1.8, hl: 1.2 }, plow: true, mesh() { const m = newMesh(); m.blob(0, .1, 0, 1.8, .45, WHITE, 5, 8); return m; },
        hit(S, t, st, api) { S.v *= .82; api.pop('Snow!', ''); } }, // the snowplow shoves it aside (extras.js)
    },
    extra: 'plow',
    backdrop: ctx => ring(new ctx.Mesh(), 44, 650, i => ({ h: 70 + 120 * hash(i, 3), top: 30 + 60 * hash(i, 9), col: [118, 134, 160], cap: WHITE }), -40),
  };
  snow.ramps = []; // ramps only where an extra needs air (Nick, 2026-12-13): the snowplow doesn't
  snow.parts = partsFor(2000, snow.ramps);

  // ---------- 4. Beach Boardwalk: the Hot Hatch's road ----------
  // A plank boardwalk along the shore: the sea on one side, palms, beach huts and umbrellas on the sand, sand blown
  // over the planks that slows you, and jumps where the boardwalk humps over the dunes.
  const SAND = [[244, 222, 160], [236, 212, 150], [248, 230, 176], [230, 206, 146]];
  const SEA = d => -.016 * Math.max(0, d) - 3.4; // the sea's surface, a little below the lowest the boardwalk dips
  const FROND = [[70, 170, 70], [54, 150, 62], [90, 186, 76]], TRUNK = [170, 128, 80];
  const STRIPES = [[240, 70, 80], [40, 150, 230], [255, 200, 40], [60, 190, 120], [250, 130, 40]];
  const PLANK = { edge: [128, 86, 50], mid: [184, 132, 80], seam: [140, 96, 56] };
  const beach = {
    id: 'beach', name: 'Beach Boardwalk',
    flags: [200, 800, 1600, 2600], bonus: [50, 130, 260, 650],
    curve: d => { const r = smooth((d - 40) / 160); return r * (22 * Math.sin(d * .0031 + .4) + 7 * Math.sin(d * .0093 + 2)); },
    // gently downhill, with humps where the boardwalk crosses dunes and inlets
    height: d => { const r = smooth((d - 30) / 120); return -.016 * Math.max(0, d) + r * (1.8 * Math.sin(d * .0084 - 1) + 1.3 * Math.sin(d * .031 + .3) * smooth((d - 200) / 300)); },
    // -u is the sea side: a strip of beach, then the ground runs down under the water; +u rises into dunes
    ground: (u, d, base) => {
      const e = Math.abs(u) - RW - 1.5;
      if (u < 0) { const sea = SEA(d), y = Math.min(base - .5, sea + 1.2) - e * .03; return e < 12 ? y : Math.min(y, sea - .6 - (e - 12) * .2); }
      return base - .5 + Math.pow(e, 1.25) * .08 + Math.max(0, e - 25) * (.5 + .4 * Math.sin(d * .015 + u * .05)) * .5 + (hash(u * 3 | 0, d * 3 | 0) - .5) * Math.min(e, 6) * .15;
    },
    sky: [.30, .64, .98], fog: [.78, .90, .98],
    grass: SAND, hill: [214, 190, 128], mountain: [150, 170, 110], shoulder: [210, 186, 130],
    road: { edge: PLANK.edge, mid: PLANK.mid, line: null },
    // the boardwalk: planks across, darker boards at the edges, on posts
    surface(m, da, db, ctx) {
      const { curveX, roadY } = ctx;
      plainRow(m, da, db, ctx, { edge: PLANK.edge, mid: PLANK.mid, line: null });
      for (let j = 0; j < 4; j++) { const z = da + j * 1.25, c = curveX(z), y = roadY(da) * (1 - j * .25) + roadY(db) * j * .25 + .045; m.quad([c - RW + .32, y, z], [c - RW + .32, y, z + .1], [c + RW - .32, y, z + .1], [c + RW - .32, y, z], PLANK.seam, 'up'); }
      if (((da / 5) | 0) % 2 === 0) for (const sd of [-1, 1]) { const x = curveX(da) + sd * (RW + .12), y = roadY(da) + .02; m.box(x - .14, y - 1.2, da - .14, x + .14, y + .05, da + .14, [112, 76, 44]); }
    },
    scenery(k, ctx) {
      const d0 = k * ctx.CH, out = [];
      for (let n = 0; n < 19; n++) { // the dune side: palms, huts, rocks
        const far = hash(d0, n), u = RW + 4 + far * far * 70, d = d0 + hash(n, d0) * ctx.CH, s = .85 + hash(d0 + 1, n) * .5, r = hash(n, 7 + d0);
        const kind = r < .6 ? 'palm' : r < .7 && u > 16 ? 'hut' : r < .85 ? 'rock' : 'umbrella';
        out.push({ n, u, d, s, kind, r: kind === 'palm' ? .3 * s : kind === 'hut' ? 2.6 : kind === 'rock' ? .8 * s : .4 });
      }
      for (let n = 30; n < 40; n++) { // the beach between the boardwalk and the sea
        const u = -(RW + 3 + hash(d0, n) * 9), d = d0 + hash(n, d0) * ctx.CH, r = hash(n, 3 + d0);
        const kind = r < .45 ? 'umbrella' : r < .7 ? 'castle' : r < .85 ? 'ball' : 'palm';
        out.push({ n, u, d, s: .9 + hash(n, 5) * .3, kind, r: kind === 'palm' ? .3 : .5 });
      }
      return out;
    },
    kinds: {
      palm: { hit: 'crash', slow: .35, draw(m, o, x, y) { // a curved trunk in three pieces, fronds drooping from the top, coconuts
        const s = o.s, lean = (hash(o.n, 2) - .5) * 1.6, lz = (hash(o.n, 4) - .5) * 1.2; let p = [x, y, o.d];
        for (let i = 1; i <= 3; i++) { const t = i / 3, q = [x + lean * t * t * 2 * s, y + 5.2 * s * t, o.d + lz * t * t * 2 * s]; limb(m, p, q, (.26 - .05 * i) * s, (.21 - .05 * i) * s, i & 1 ? TRUNK : TRUNK.map(v => v * .85), 5); p = q; }
        const top = p, g = pick(FROND, o.n);
        for (let i = 0; i < 6; i++) {
          const a = i / 6 * 6.2832 + o.n, L = 2.8 * s, cs = Math.cos(a), sn = Math.sin(a), mid = [top[0] + cs * L * .55, top[1] + .5 * s, top[2] + sn * L * .55], tip = [top[0] + cs * L, top[1] - 1.1 * s, top[2] + sn * L];
          const w = .55 * s, px = -sn * w, pz = cs * w, l = [mid[0] + px, mid[1], mid[2] + pz], r = [mid[0] - px, mid[1], mid[2] - pz];
          m.tri(top, l, mid, g.map(v => v * .85), 'flat'); m.tri(top, mid, r, g, 'flat'); m.tri(l, tip, mid, g.map(v => v * .9), 'flat'); m.tri(mid, tip, r, g.map(v => v * .8), 'flat');
        }
        for (let i = 0; i < 2; i++) m.blob(top[0] + Math.cos(i * 3.1) * .25 * s, top[1] - .3 * s, top[2] + Math.sin(i * 3.1) * .25 * s, .22 * s, .2 * s, [110, 76, 40], i, 4);
      } },
      hut: { hit: 'crash', slow: .3, draw(m, o, x, y) { // a beach hut with striped walls and a pointed roof
        const c = pick(STRIPES, o.n), w = 1.8, L = 1.8;
        m.box(x - w, y - .3, o.d - L, x + w, y + 2.4, o.d + L, [250, 248, 240]);
        for (let i = 0; i < 4; i++) { const z = o.d - L + (i * 2 + .5) * L / 4; m.box(x - w - .03, y - .3, z - .2, x + w + .03, y + 2.4, z + .2, c); }
        roof(m, x - w - .4, o.d - L - .4, x + w + .4, o.d + L + .4, y + 2.4, 1.4, c, [250, 248, 240]);
        m.box(x - .6, y - .3, o.d - L - .06, x + .6, y + 1.8, o.d - L, [80, 120, 170]); // the door
      } },
      umbrella: { hit: 'slow', slow: .88, say: 'Umbrella!', draw(m, o, x, y) {
        const top = [x + (hash(o.n, 9) - .5) * .5, y + 2.2, o.d], a1 = pick(STRIPES, o.n), a2 = [250, 250, 250];
        limb(m, [x, y, o.d], top, .05, .05, [240, 240, 240]);
        for (let i = 0; i < 8; i++) { const a = i / 8 * 6.2832, b = (i + 1) / 8 * 6.2832; m.tri([top[0], top[1] + .3, top[2]], [top[0] + Math.cos(a) * 1.5, top[1] - .3, top[2] + Math.sin(a) * 1.5], [top[0] + Math.cos(b) * 1.5, top[1] - .3, top[2] + Math.sin(b) * 1.5], i & 1 ? a1 : a2, 'flat'); }
        if (o.u < 0) m.quad([x - .6, y + .03, o.d - .4], [x + .6, y + .03, o.d - .4], [x + .6, y + .03, o.d + 1.6], [x - .6, y + .03, o.d + 1.6], pick(STRIPES, o.n + 2), 'up'); // a towel
      } },
      castle: { hit: 'slow', slow: .9, say: 'Sandcastle!', draw(m, o, x, y) {
        const c = [226, 196, 128];
        m.box(x - .7, y, o.d - .7, x + .7, y + .6, o.d + .7, c);
        for (const [dx, dz] of [[-.6, -.6], [.6, -.6], [-.6, .6], [.6, .6]]) m.cyl(x + dx, y, o.d + dz, .28, y + .95, .2, 4, c.map(v => v * .95));
        m.cyl(x, y + .6, o.d, .3, y + 1.4, 0, 6, c);
        limb(m, [x, y + 1.3, o.d], [x, y + 1.9, o.d], .02, .02, [80, 80, 80], 3); m.tri([x, y + 1.9, o.d], [x, y + 1.6, o.d], [x + .4, y + 1.75, o.d], [240, 60, 60], 'flat'); // a little flag
      } },
      ball: { hit: 'slow', slow: .95, say: 'Boing!', draw(m, o, x, y) { m.blob(x, y + .35, o.d, .38, .36, pick(STRIPES, o.n), o.n, 6); m.blob(x, y + .36, o.d, .39, .14, [255, 255, 255], o.n + 1, 6); } },
      rock: { hit: 'crash', slow: .5, draw(m, o, x, y) { const c = 150 + hash(o.n, o.d) * 30; m.blob(x, y + .25 * o.s, o.d, .9 * o.s, .55 * o.s, [c, c - 8, c - 22], o.n, 6); } },
    },
    decor(m, k, ctx) {
      const d0 = k * ctx.CH, { curveX, groundY } = ctx, sea = [56, 150, 210], foam = [236, 248, 255];
      for (let i = 0; i < ctx.CH / 5; i++) { // the sea, from the waterline out into the haze, and a line of surf
        const da = d0 + i * 5, db = da + 5, ca = curveX(da), cb = curveX(db), u0 = -(RW + 12.5), u1 = -170, sa = SEA(da), sb = SEA(db);
        m.quad([ca + u1, sa, da], [cb + u1, sb, db], [cb + u0, sb, db], [ca + u0, sa, da], sea, 'up');
        const f = u0 - 2.5 - 1.2 * Math.sin(da * .09), g = u0 - 2.5 - 1.2 * Math.sin(db * .09);
        m.quad([ca + f - .7, sa + .03, da], [cb + g - .7, sb + .03, db], [cb + g + .5, sb + .03, db], [ca + f + .5, sa + .03, da], foam, 'up');
      }
      for (let n = 0; n < 5; n++) { // starfish on the sand
        const u = (n & 1 ? 1 : -1) * (RW + 2.5 + hash(d0 + 5, n) * 9), d = d0 + hash(n + 21, d0) * ctx.CH, x = curveX(d) + u, y = groundY(u, d) + .03;
        const col = pick([[255, 150, 120], [255, 240, 220], [250, 120, 60]], n + d0);
        for (let a = 0; a < 5; a++) { const t = a / 5 * 6.2832 + n, P = (r, w) => [x + Math.cos(t + w) * r, y, d + Math.sin(t + w) * r]; m.tri([x, y, d], P(.12, -.3), P(.38, 0), col, 'up'); m.tri([x, y, d], P(.38, 0), P(.12, .3), col, 'up'); }
      }
    },
    things: { boost: .3, cone: .25, sand: .45 },
    spacing: 1.4,
    hazards: {
      sand: { size: { hw: 2, hl: 2.6 }, plow: true, mesh() { // sand blown over the planks, in ripples
        const m = newMesh(); splat(m, 0, 0, 0, 2, 2.6, [236, 210, 150], 7, 8);
        for (let i = -1; i <= 1; i++) m.quad([-1.2, .01, i * .8 - .08], [1.2, .01, i * .8 - .08], [1.2, .01, i * .8 + .08], [-1.2, .01, i * .8 + .08], [214, 186, 124], 'flat');
        return m;
      }, hit(S, t, st, api) { S.v *= .85; api.pop('Sand!', ''); } },
    },
    extra: 'bounce',
    // the sea to the horizon with low green islands and a lighthouse; sandy hills inland. Drawn 25 m under the road,
    // so the sea at 20.5 sits just under the near sea. +x (cos > 0) is the dune side.
    backdrop(ctx) {
      const m = ring(new ctx.Mesh(), 36, 650, i => { const land = Math.cos(i / 36 * 6.2832) > .1, isle = hash(i, 3) < .35; return land ? { h: 40 + 50 * hash(i, 3), top: 10 + 25 * hash(i, 9), col: [150, 170, 110], cap: null } : { h: isle ? 26 + 14 * hash(i, 5) : 19, top: isle ? 8 + 10 * hash(i, 9) : 0, col: [88, 146, 104], cap: null }; }, 0);
      const D = 640, sea = [52, 140, 200];
      for (let i = 0; i < 36; i++) { const a = i / 36 * 6.2832, b = (i + 1) / 36 * 6.2832; m.tri([0, 20.5, 0], [Math.cos(b) * D, 20.5, Math.sin(b) * D], [Math.cos(a) * D, 20.5, Math.sin(a) * D], sea, 'flat'); }
      const a = Math.PI * .8, x = Math.cos(a) * 600, z = Math.sin(a) * 600; // a lighthouse
      m.cyl(x, 20, z, 5, 52, 3.5, 8, [250, 250, 250]); m.cyl(x, 32, z, 4.6, 40, 4.2, 8, [230, 60, 60]); m.cyl(x, 52, z, 4, 58, 4, 8, [255, 230, 120]); m.cyl(x, 58, z, 4.6, 62, 0, 8, [230, 60, 60]);
      return m;
    },
  };
  beach.ramps = dropRamps(beach.height, 2600, 260);
  beach.parts = partsFor(2600, beach.ramps);

  // ---------- 5. City Rooftops: the Thunder GT's road ----------
  // A road painted across flat roofs high above the streets. Kicker ramps the width of the road throw the car over the
  // gaps between buildings; a jump that falls short drops into the safety net strung across the gap, and the run ends.
  const ROOF = [[150, 150, 156], [142, 144, 150], [158, 156, 160], [136, 138, 146]];
  const WALLS = [[196, 120, 96], [214, 196, 168], [150, 164, 186], [226, 214, 200], [176, 150, 130], [120, 136, 160]];
  const GLASS = [[90, 130, 170], [110, 160, 200], [70, 100, 140]];
  // where each gap starts (on the 5 m rows), GAP long; the net hangs NET below the roof; each roof is DROP lower
  const GAPS = [400, 760, 1100, 1430, 1800, 2150, 2500, 2850, 3150], GAP = 10, NET = 4, DROP = 1.4;
  const gapAt = d => { for (const g of GAPS) if (d > g && d < g + GAP) return g; return -1; }; // the rows at g and g + GAP are still roof
  const stepsBefore = d => { let n = 0; for (const g of GAPS) if (d >= g + GAP) n++; return n; };
  const roofY = d => -.012 * Math.max(0, d) - DROP * stepsBefore(d) + .6 * Math.sin(d * .006) * smooth((d - 100) / 200);
  const CITY_ROAD = { edge: [250, 250, 250], mid: [84, 88, 100], line: [255, 210, 70] };
  const city = {
    id: 'city', name: 'City Rooftops',
    flags: [250, 1000, 2000, 3300], bonus: [60, 160, 320, 820],
    curve: d => { const r = smooth((d - 40) / 160); return r * (16 * Math.sin(d * .0029 - .3) + 6 * Math.sin(d * .0088 + 1)); },
    // flat roofs, each a step lower than the last; in a gap, the net
    height: d => { const g = gapAt(d); return g >= 0 ? roofY(g) - NET : roofY(d); },
    // the roof runs flat out to its low wall at 26 m (the car stops at 25), then the building's side drops to the street
    ground: (u, d, base) => gapAt(d) >= 0 ? base - 30 : Math.abs(u) < 30 ? base - .05 : base - 45,
    sky: [.34, .58, .92], fog: [.82, .86, .94],
    grass: ROOF, hill: [150, 150, 156], mountain: [132, 146, 170], shoulder: [176, 176, 182],
    road: CITY_ROAD,
    surface(m, da, db, ctx) { if (gapAt(da + 2.5) < 0) plainRow(m, da, db, ctx, CITY_ROAD); }, // no road over a gap
    scenery(k, ctx) {
      const d0 = k * ctx.CH, out = [];
      for (let n = 0; n < 14; n++) { // on the roof: air conditioners, vents, chimneys, water towers
        const side = n & 1 ? 1 : -1, u = side * (RW + 3 + hash(d0, n) * 15), d = d0 + hash(n, d0) * ctx.CH, r = hash(n, 7 + d0);
        if (gapAt(d - 4) >= 0 || gapAt(d + 4) >= 0) continue;
        const kind = r < .4 ? 'aircon' : r < .6 ? 'vent' : r < .8 ? 'tank' : 'chimney';
        out.push({ n, u, d, s: 1, kind, r: kind === 'tank' ? 1.6 : kind === 'aircon' ? 1.1 : .6 });
      }
      for (let n = 20; n < 28; n++) { // the buildings round about, up from the street
        const side = n & 1 ? 1 : -1, u = side * (42 + hash(d0, n) * 90), d = d0 + hash(n, d0) * ctx.CH;
        out.push({ n, u, d, s: 1, kind: 'block', r: 0, h: -14 + 60 * hash(n, d0 + 3) });
      }
      return out;
    },
    kinds: {
      aircon: { hit: 'crash', slow: .5, draw(m, o, x, y) { // a grey box with a fan on top and a grille
        m.box(x - 1, y, o.d - .8, x + 1, y + 1.2, o.d + .8, [190, 194, 200]); m.cyl(x, y + 1.2, o.d, .6, y + 1.28, .6, 8, [60, 64, 72]);
        for (let i = 0; i < 3; i++) m.box(x - 1.02, y + .25 + i * .3, o.d - .6, x - .98, y + .38 + i * .3, o.d + .6, [120, 124, 132]);
      } },
      vent: { hit: 'slow', slow: .9, say: 'Bump!', draw(m, o, x, y) { m.cyl(x, y, o.d, .35, y + 1, .35, 6, [176, 180, 188]); m.cyl(x, y + 1, o.d, .55, y + 1.3, 0, 6, [150, 154, 162]); } },
      chimney: { hit: 'crash', slow: .5, draw(m, o, x, y) { m.box(x - .5, y, o.d - .5, x + .5, y + 2.2, o.d + .5, [170, 86, 66]); m.box(x - .6, y + 2.2, o.d - .6, x + .6, y + 2.45, o.d + .6, [120, 120, 126]); } },
      tank: { hit: 'crash', slow: .35, draw(m, o, x, y) { // a wooden water tank on four legs
        for (const [dx, dz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) limb(m, [x + dx * 1.3, y, o.d + dz * 1.3], [x + dx, y + 3, o.d + dz], .09, .09, [80, 70, 64]);
        m.cyl(x, y + 3, o.d, 1.5, y + 5.6, 1.5, 9, [150, 100, 62]);
        for (const b of [3.6, 4.8]) m.cyl(x, y + b, o.d, 1.53, y + b + .15, 1.53, 9, [70, 70, 76]); // its hoops
        m.cyl(x, y + 5.6, o.d, 1.7, y + 6.6, 0, 9, [96, 70, 50]);
      } },
      block: { hit: 'none', draw(m, o, x, y, ctx) { // a whole building: walls with a band of windows per floor
        const w = 7 + hash(o.n, 1) * 6, L = 7 + hash(o.n, 2) * 8, top = ctx.roadY(o.d) + o.h, bot = top - 80, c = pick(WALLS, o.n + (o.d | 0)), g = pick(GLASS, o.n);
        m.box(x - w, bot, o.d - L, x + w, top, o.d + L, c, 0, 0, c.map(v => v * .8));
        for (let f = top - 3; f > top - 30; f -= 3.5) m.box(x - w - .05, f - 1.4, o.d - L + .8, x + w + .05, f, o.d + L - .8, g);
        if (hash(o.n, 7) < .3) { m.box(x - 1, top, o.d - 1, x + 1, top + 2, o.d + 1, [200, 200, 206]); limb(m, [x, top + 2, o.d], [x, top + 8, o.d], .1, .03, [220, 60, 60]); } // an aerial
      } },
    },
    decor(m, k, ctx) {
      const d0 = k * ctx.CH, { curveX, roadY } = ctx;
      for (let i = 0; i < ctx.CH / 5; i++) { // the roof's low wall at its edge, broken at the gaps
        const da = d0 + i * 5, db = da + 5; if (gapAt(da + 2.5) >= 0) continue;
        for (const sd of [-1, 1]) { const ya = roadY(da), yb = roadY(db), xa = curveX(da) + sd * 26, xb = curveX(db) + sd * 26; m.quad([xa, ya - .1, da], [xb, yb - .1, db], [xb, yb + 1, db], [xa, ya + 1, da], [176, 172, 166], [curveX(da), ya, da]); }
      }
      for (const g of GAPS) if (g + GAP >= d0 && g < d0 + ctx.CH) { // a gap: black and yellow at the edge, the buildings' ends, the net
        if (g >= d0) for (let i = 0; i < 8; i++) { const z0 = g - 1.4, c = curveX(z0), y = roadY(z0) + .06, u = -RW + i * 1.5; m.quad([c + u, y, z0], [c + u + .75, y, z0], [c + u + 1.5, y, g - .1], [c + u + .75, y, g - .1], [30, 30, 36], 'up'); m.tri([c + u + .75, y, z0], [c + u + 1.5, y, z0], [c + u + 1.5, y, g - .1], [255, 200, 40], 'up'); }
        const yA = roadY(g), yB = roadY(g + GAP), yN = yA - NET + .1;
        for (const [z, y, face] of [[g, yA, -1], [g + GAP, yB, 1]]) { const c = curveX(z); m.quad([c - 28, y, z], [c + 28, y, z], [c + 28, y - 30, z], [c - 28, y - 30, z], [176, 110, 90], [c, y - 15, z + face * 5]); m.quad([c - 28, y - .02, z], [c + 28, y - .02, z], [c + 28, y - .5, z], [c - 28, y - .5, z], [240, 240, 240], [c, y, z + face * 5]); }
        const c0 = curveX(g), c1 = curveX(g + GAP), yel = [255, 200, 40];
        for (let i = -4; i <= 4; i++) { const u = i * 1.6; m.quad([c0 + u - .05, yN, g], [c1 + u - .05, yN, g + GAP], [c1 + u + .05, yN, g + GAP], [c0 + u + .05, yN, g], yel, 'flat'); }
        for (let j = 0; j <= 6; j++) { const z = g + j * GAP / 6, c = curveX(z); m.quad([c - 7, yN, z - .05], [c + 7, yN, z - .05], [c + 7, yN, z + .05], [c - 7, yN, z + .05], yel, 'flat'); }
      }
      for (let n = 0; n < 6; n++) { // skylights and roof hatches
        const u = (n & 1 ? 1 : -1) * (RW + 4 + hash(d0 + 5, n) * 14), d = d0 + hash(n + 21, d0) * ctx.CH; if (gapAt(d - 3) >= 0 || gapAt(d + 3) >= 0) continue;
        const x = curveX(d) + u, y = roadY(d) + .03; m.box(x - 1, y - .1, d - 1.5, x + 1, y + .3, d + 1.5, [200, 204, 210], .2, .2, [130, 180, 220]);
      }
    },
    things: { boost: .35, cone: .3, oil: .2, puddle: .15 },
    spacing: 1.6,
    hazards: {
      // an oil slick: slides like ice
      oil: { size: { hw: 1.6, hl: 2 }, mesh() { const m = newMesh(); splat(m, 0, 0, 0, 1.6, 2, [44, 40, 52], 4, 8); splat(m, .3, .01, .3, .7, .9, [92, 70, 130], 5, 6); return m; },
        hit(S, t, st, api) { S.slide = 1.1; api.pop('Oil!', ''); } },
      // the gap between two buildings: on the ground here (no jump, or a short one) the car drops into the net
      gap: { size: { hw: 30, hl: 2.5 }, mesh: null, hit(S, t, st, api) { api.net(t.g + GAP / 2, roofY(t.g) - NET, 'Caught in the net!'); } },
    },
    // a kicker the width of the road 3 m before each gap (its lip half a meter short of the edge), and the gap itself
    ramps: GAPS.map(g => ({ d: g - 3, u: 0, hw: RW - .4 })),
    // game.js counts a hit within hl + 1.8 m of d: so from the roof's edge to 1.5 m short of the far roof
    fixed: GAPS.map(g => ({ kind: 'gap', g, d: g + 4.2, u: 0, hw: 30, hl: 2.5 })),
    extra: 'chute',
    parts: [{ d: 640, u: -2.7, h: 1.4 }, { d: 1600, u: 2.8, h: 1.4 }, { d: GAPS[5] + GAP / 2, u: 0, h: 2.6 }], // the last floats over a gap
    backdrop(ctx) { // a skyline of towers all round
      const m = new ctx.Mesh(), N = 60, D = 620;
      for (let i = 0; i < N; i++) {
        const a = i / N * 6.2832, b = a + 6.2832 / N * (.6 + .3 * hash(i, 2)), h = 30 + 110 * hash(i, 3) * hash(i, 4), c = pick([[132, 146, 170], [150, 160, 180], [120, 130, 156]], i);
        const P = (t, y) => [Math.cos(t) * D, y, Math.sin(t) * D];
        m.quad(P(a, -20), P(b, -20), P(b, h), P(a, h), c, 'flat');
        for (let f = h - 8; f > 0; f -= 9) m.quad(P(a + .002, f - 3), P(b - .002, f - 3), P(b - .002, f), P(a + .002, f), c.map(v => v * 1.12), 'flat');
        if (hash(i, 9) < .2) m.tri(P(a, h), P(b, h), P((a + b) / 2, h + 25), c, 'flat'); // a spire
      }
      return m;
    },
  };

  // ---------- 6. Volcano: the Rocket's road ----------
  // Up and down the black slopes of a smoking volcano: steep climbs, dead trees, glowing lava rocks, steam vents, and
  // six lava streams across the road, each with a kicker the width of the road just before it to jump it.
  const BASALT = [[74, 64, 66], [64, 56, 60], [86, 74, 74], [58, 52, 56]];
  const LAVA = [255, 120, 30], HOT = [255, 200, 60], GLOW = [255, 80, 30];
  const volcano = {
    id: 'volcano', name: 'Volcano',
    flags: [300, 1200, 2500, 4000], bonus: [70, 190, 380, 1000],
    curve: d => { const r = smooth((d - 40) / 160); return r * (24 * Math.sin(d * .0033 - .3) + 10 * Math.sin(d * .0098 + 1)); },
    // long steep climbs and plunging drops, steeper the farther you go
    height: d => { const r = smooth((d - 30) / 120), k = .5 + .5 * smooth((d - 800) / 2000); return -.022 * Math.max(0, d) + r * k * (14 * Math.sin(d * .0036 - 1.4) + 4 * Math.sin(d * .016 + .5)); },
    ground: (u, d, base) => {
      const e = Math.abs(u) - RW - 1.5;
      return base + Math.pow(e, 1.3) * .12 + Math.max(0, e - 22) * (.8 + .6 * Math.sin(d * .012 + u * .05)) * .6 + (hash(u * 3 | 0, d * 3 | 0) - .5) * Math.min(e, 6) * .3;
    },
    sky: [.46, .40, .46], fog: [.62, .52, .50],
    grass: BASALT, hill: [124, 72, 54], mountain: [70, 58, 60], shoulder: [96, 84, 82],
    road: { edge: [255, 200, 60], mid: [104, 100, 108], line: [250, 250, 250] },
    scenery(k, ctx) {
      const d0 = k * ctx.CH, out = [];
      for (let n = 0; n < 46; n++) {
        const side = n & 1 ? 1 : -1, far = hash(d0, n), u = side * (RW + 4 + far * far * 75), d = d0 + hash(n, d0) * ctx.CH, s = .8 + hash(d0 + 1, n) * .7, r = hash(n, 7 + d0);
        const kind = r < .35 ? 'deadtree' : r < .62 ? 'lavarock' : r < .78 ? 'spike' : r < .88 && Math.abs(u) < 30 ? 'steam' : 'pool';
        out.push({ n, u, d, s, kind, r: kind === 'deadtree' ? .3 * s : kind === 'pool' ? 1.6 * s : kind === 'steam' ? .6 : .8 * s });
      }
      return out;
    },
    kinds: {
      deadtree: { hit: 'crash', slow: .4, draw(m, o, x, y) { // a bare black trunk with a few crooked branches
        const s = o.s, c = [52, 44, 44], top = [x + (hash(o.n, 1) - .5) * .6, y + 3.4 * s, o.d + (hash(o.n, 2) - .5) * .6];
        limb(m, [x, y, o.d], top, .22 * s, .08 * s, c, 5);
        for (let i = 0; i < 3; i++) {
          const t = .45 + i * .2, p = [x + (top[0] - x) * t, y + (top[1] - y) * t, o.d + (top[2] - o.d) * t], a = o.n + i * 2.2, L = (1.4 - i * .3) * s;
          limb(m, p, [p[0] + Math.cos(a) * L, p[1] + .9 * L, p[2] + Math.sin(a) * L], .08 * s, 0, c);
        }
      } },
      lavarock: { hit: 'crash', slow: .5, draw(m, o, x, y) { // a black boulder with glowing cracks
        m.blob(x, y + .3 * o.s, o.d, .95 * o.s, .65 * o.s, [56, 48, 52], o.n, 6);
        for (let i = 0; i < 3; i++) { const a = o.n + i * 2.1, r = .9 * o.s; m.tri([x + Math.cos(a) * r * .2, y + .9 * o.s, o.d + Math.sin(a) * r * .2], [x + Math.cos(a - .15) * r, y + .45 * o.s, o.d + Math.sin(a - .15) * r], [x + Math.cos(a + .15) * r, y + .45 * o.s, o.d + Math.sin(a + .15) * r], LAVA, 'flat'); }
      } },
      spike: { hit: 'crash', slow: .5, draw(m, o, x, y) { // shiny black glass spikes
        for (let i = 0; i < 3; i++) { const a = o.n + i * 2.1, dx = Math.cos(a) * .5 * o.s, dz = Math.sin(a) * .5 * o.s; limb(m, [x + dx, y - .2, o.d + dz], [x + dx * 1.8, y + (1.6 + i * .5) * o.s, o.d + dz * 1.8], .35 * o.s, 0, i & 1 ? [40, 30, 56] : [70, 56, 90]); }
      } },
      steam: { hit: 'slow', slow: .88, say: 'Steam!', draw(m, o, x, y) { // a vent puffing steam
        m.cyl(x, y - .1, o.d, .8, y + .4, .4, 6, [100, 90, 84]); m.cyl(x, y + .38, o.d, .38, y + .42, .38, 6, GLOW);
        for (let i = 0; i < 3; i++) puff(m, x + i * i * .2, y + 1 + i * 1.2, o.d - i * .05, .55 + i * .35, [244 - i * 6, 240 - i * 6, 240 - i * 6], o.n + i, 8); // puffs that widen as they rise
      } },
      pool: { hit: 'crash', slow: .5, say: 'Too hot!', draw(m, o, x, y) { // a pool of lava with a dark crust round it
        splat(m, x, y + .02, o.d, 2.4 * o.s, 1.8 * o.s, [60, 40, 40], o.n, 7); splat(m, x, y + .05, o.d, 1.9 * o.s, 1.4 * o.s, LAVA, o.n + 1, 7); splat(m, x, y + .08, o.d, .9 * o.s, .6 * o.s, HOT, o.n + 2, 5);
      } },
    },
    decor(m, k, ctx) {
      const d0 = k * ctx.CH, { curveX, groundY } = ctx;
      for (let n = 0; n < 16; n++) { // glowing cracks and patches of grey ash
        const u = (n & 1 ? 1 : -1) * (RW + 2.5 + hash(d0 + 3, n) * 20), d = d0 + hash(n + 9, d0) * ctx.CH, x = curveX(d) + u, y = groundY(u, d) + .04;
        if (n % 3) { const a = hash(n, d0) * 3, L = 1.5 + hash(d0, n) * 2; m.quad([x, y, d], [x + Math.cos(a) * L, y, d + Math.sin(a) * L], [x + Math.cos(a) * L + .2, y, d + Math.sin(a) * L + .2], [x + .25, y, d + .25], LAVA, 'flat'); }
        else splat(m, x, y, d, 1.4, 1, [128, 120, 120], n + d0, 6);
      }
    },
    things: { boost: .35, cone: .25, rocks: .4 },
    spacing: 1.5,
    hazards: {
      // a stream of lava right across the road: the kicker before it jumps it; rolling through costs some speed, no dent
      // (kind 'lavaflow', not 'lava', so extras.js's heat shield doesn't swap in its crash rule: here it means no loss at all)
      lavaflow: { size: { hw: 7.5, hl: 1.5 }, mesh() {
        const m = newMesh();
        m.quad([-9, 0, -1.9], [9, 0, -1.9], [9, 0, 1.9], [-9, 0, 1.9], [60, 40, 40], 'flat');
        m.quad([-9, .02, -1.5], [9, .02, -1.5], [9, .02, 1.5], [-9, .02, 1.5], LAVA, 'flat');
        for (let i = 0; i < 7; i++) splat(m, -8 + i * 2.6, .04, (hash(i, 3) - .5) * 1.4, .8, .35, HOT, i, 5);
        return m;
      }, hit(S, t, st, api) { if (st.shield) { api.pop('Shield!', 'gold'); return; } S.v *= .92; S.shake = .2; api.pop('Hot hot hot!', ''); /* 8%: young players who miss the kickers still get through */ } },
      // fallen rocks
      rocks: { size: { hw: 1.3, hl: 1.1 }, mesh() { const m = newMesh(); for (let i = 0; i < 3; i++) m.blob(-.8 + i * .8, .25, (hash(i, 1) - .5) * .8, .45, .35, [62, 54, 58], i, 6); return m; },
        hit(S, t, st, api) { S.v *= .75; api.pop('Bonk!', ''); } },
    },
    extra: 'shield',
    // the volcano itself, always ahead, smoking, with lava running down; dark ridges round the rest
    backdrop(ctx) {
      const m = ring(new ctx.Mesh(), 40, 660, i => ({ h: 30 + 70 * hash(i, 3), top: 20 + 40 * hash(i, 9), col: [70, 58, 60], cap: null }), -40);
      const D = 560, a = Math.PI / 2 + .15, cx = Math.cos(a) * D, cz = Math.sin(a) * D, B = 330, T = 45, H = 165, N = 14, col = [84, 66, 64];
      for (let i = 0; i < N; i++) {
        const t0 = i / N * 6.2832, t1 = (i + 1) / N * 6.2832, P = (t, r, y) => [cx + Math.cos(t) * r, y, cz + Math.sin(t) * r];
        m.quad(P(t0, B, -30), P(t1, B, -30), P(t1, T, H), P(t0, T, H), i & 1 ? col : col.map(v => v * .9), 'flat');
      }
      for (const [o, w] of [[-.4, 6], [.25, 9], [.9, 5]]) { // lava running down the side we see
        const t = -Math.PI / 2 + o, P = (r, y) => [cx + Math.cos(t) * r * .995, y, cz + Math.sin(t) * r * .995], n = [-Math.sin(t), 0, Math.cos(t)];
        for (let j = 0; j < 4; j++) {
          const r0 = T + (B - T) * j / 4, r1 = T + (B - T) * (j + 1) / 4, y0 = H - (H + 30) * j / 4, y1 = H - (H + 30) * (j + 1) / 4, w0 = w * (1 + j * .3), w1 = w * (1 + (j + 1) * .3), p0 = P(r0, y0), p1 = P(r1, y1);
          m.quad([p0[0] - n[0] * w0, p0[1], p0[2] - n[2] * w0], [p0[0] + n[0] * w0, p0[1], p0[2] + n[2] * w0], [p1[0] + n[0] * w1, p1[1], p1[2] + n[2] * w1], [p1[0] - n[0] * w1, p1[1], p1[2] - n[2] * w1], j ? LAVA : HOT, 'flat');
        }
      }
      for (let i = 0; i < 6; i++) puff(m, cx + i * i * 6 - 10, H + 20 + i * 30, cz - 20 - i, 34 + i * 16, [150 + i * 8, 140 + i * 8, 140 + i * 8], i, 11); // the smoke plume, drifting off and fading
      return m;
    },
  };
  { // six lava streams, kept clear of the jump ramps, each with a road-wide kicker 10 m before it
    const drops = dropRamps(volcano.height, 4000, 260), lava = [];
    for (const want of [650, 1250, 1850, 2450, 3050, 3550]) {
      let d = want; while (drops.some(r => Math.abs(r.d - d) < 45) || drops.some(r => Math.abs(r.d - (d - 10)) < 45)) d += 10;
      lava.push(d);
    }
    volcano.ramps = lava.map(d => ({ d: d - 10, u: 0, hw: RW - .4 })); // only the kickers over the lava (Nick: ramps only where needed)
    volcano.fixed = lava.map(d => ({ kind: 'lavaflow', d, u: 0, hw: 7.5, hl: 1.5 }));
  }
  volcano.parts = partsFor(4000, volcano.ramps);

  ROADS.push(snow, beach, city, volcano);
})();
