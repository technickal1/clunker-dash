// Clunker Dash's bonus road, Sky Hop: opens once Volcano is finished. Added to RR_ROADS after roads 1 to 6.
// The road runs over floating islands high above a sea of clouds. Each island has its own colors; a kicker the width
// of the road at the end of each one throws the car over the gap to the next, and a jump that falls short drops the
// car into the clouds, which ends the run. The gaps grow longer the farther you get, so the Launcher and Car upgrades
// are what carry you over them. On the islands: windmill fans whose blades sweep the road, bumpers that slide across
// it, cloud puffs that slow you, and gold rings over some gaps that give a boost if you fly through them.
// Same format as roads.js (see its header), plus what roads-more.js adds (surface, fixed things, ramp hw), and:
//   grid: false     no terrain grid; the islands are drawn by decor() and the drop below is empty
//   kick(v, d, vy) -> vy   how hard a kicker at d throws the car up, given the usual throw vy
//   rails: true     low walls at the island edges keep the car on the island (it bumps off them)
//   softLand: true  a hard landing bumps the car but costs no speed (every hop here lands hard)
//   hole(d)         true over a gap (no shadow there)
//   hazards[kind].air      hit only when flying at the thing's height h (the rings), like the extras' parts
//   hazards[kind].miss(S, t, clock)  true when a moving thing isn't where the car is right now (blades, bumpers)
//   hazards[kind].move(t, clock) -> { du, roll }  how it's drawn now: shifted du across the road, its rotor turned by roll
//   hazards[kind].rotor() -> Mesh, hub: a part drawn turned by move().roll, hub meters up (the fan's blades)
'use strict';
(() => {
  const ROADS = typeof module !== 'undefined' ? require('./roads.js') : window.RR_ROADS;
  const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
  const smooth = t => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };
  const hash = (a, b) => { let h = Math.imul(a | 0, 374761393) ^ Math.imul(b | 0, 668265263); h = Math.imul(h ^ h >>> 13, 1274126177); return ((h ^ h >>> 16) >>> 0) / 4294967296; };
  const pick = (a, i) => a[((i % a.length) + a.length) % a.length];
  const RW = 6;
  const newMesh = () => new Mesh(); // gfx.js's Mesh, looked up when a mesh is built (the headless sim swaps it)

  // ---------- The islands ----------
  // Each island's colors: the road, its stripes and rails, the grass at the edge, and the rock underneath.
  const THEMES = [
    { name: 'Mint', road: [200, 214, 210], line: [255, 255, 255], rail: [40, 190, 140], top: [110, 214, 120], rock: [150, 116, 92], deco: 'flower' },
    { name: 'Bubblegum', road: [222, 196, 214], line: [255, 255, 255], rail: [240, 90, 170], top: [255, 160, 206], rock: [150, 96, 140], deco: 'lolly' },
    { name: 'Lemon', road: [210, 206, 186], line: [80, 80, 96], rail: [255, 206, 40], top: [236, 232, 110], rock: [170, 132, 78], deco: 'crystal' },
    { name: 'Lagoon', road: [190, 208, 226], line: [255, 255, 255], rail: [40, 150, 240], top: [110, 220, 230], rock: [96, 120, 150], deco: 'shard' },
    { name: 'Lavender', road: [208, 200, 226], line: [255, 255, 255], rail: [150, 100, 240], top: [196, 160, 246], rock: [118, 96, 140], deco: 'shroom' },
    { name: 'Tangerine', road: [222, 204, 190], line: [255, 255, 255], rail: [255, 130, 40], top: [250, 186, 90], rock: [160, 100, 70], deco: 'flower' },
    { name: 'Cherry', road: [214, 196, 196], line: [255, 230, 120], rail: [230, 50, 60], top: [130, 210, 110], rock: [120, 90, 86], deco: 'lolly' },
  ];
  const END = 2400, TAIL = 320; // the finish, and how far the last island runs on past it
  const SLOPE = .008;           // each island runs gently downhill
  const FLOOR = 1.2;            // over a gap the 'road' is this far under the lower edge: a car that sinks to it falls
  const ISLES = [], GAPS = [];
  {
    let a = -60, b = 220, y = 0, n = 0;
    for (;;) {
      const isle = { a, b, y, n, th: THEMES[n % THEMES.length] };
      ISLES.push(isle);
      if (b >= END + TAIL) break;
      // gaps on the 5 m rows: 10 m for the first half, then 10 or 15 (no 20s: a finished car should reliably make it)
      const G = b < 1200 ? 10 : hash(n, 1) < .5 ? 10 : 15;
      const ye = y - SLOPE * (b - a), step = [-1.6, -2.4, -1, .8, -2, -1.2][Math.floor(hash(n, 3) * 6)];
      const na = b + G; let nb = na + 95 + 5 * Math.floor(hash(n, 2) * 14);
      if (nb > END - 60) nb = END + TAIL; // the finish stands on the last island, well clear of its gap
      GAPS.push({ g: b, G, floor: Math.max(ye, ye + step) - FLOOR });
      a = na; b = nb; y = ye + step; n++;
    }
  }
  const isleAt = d => { for (const s of ISLES) if (d >= s.a && d <= s.b) return s; return null; };
  const gapAt = d => { for (const g of GAPS) if (d > g.g && d < g.g + g.G) return g; return null; };
  const height = d => {
    if (d < ISLES[0].a) return 0;
    const s = isleAt(d); if (s) return s.y - SLOPE * (d - s.a);
    const g = gapAt(d); return g ? g.floor : 0;
  };
  const SEA = d => -.012 * Math.max(0, d) - 46; // the top of the clouds far below

  // ---------- Drawing helpers ----------
  // An island's cross-section, out from the road's middle: grass edge, cliff, belly. [u, y below the top]
  const PROFILE = [[RW + 2.4, 0], [RW + 2, -2.2], [RW * .6, -5.2], [0, -7.6]];
  const ROW = 5;
  // A flat, cartoon puff of cloud standing upright, facing back down the road (where the camera is).
  function puff(m, x, y, z, r, col, seed, n = 9) {
    const c = [x, y, z];
    for (let i = 0; i < n; i++) {
      const a = i / n * 6.2832, b = (i + 1) / n * 6.2832, ja = .75 + hash(seed, i) * .45, jb = .75 + hash(seed, (i + 1) % n) * .45;
      m.tri(c, [x + Math.cos(a) * r * ja, y + Math.sin(a) * r * ja * .6, z], [x + Math.cos(b) * r * jb, y + Math.sin(b) * r * jb * .6, z], col, 'flat');
    }
  }
  // A little floating island, far off: a grassy top and a rock cone under it.
  function islet(m, x, y, z, s, th, seed) {
    m.cyl(x, y, z, 4 * s, y - 7 * s, 0, 6, th.rock);
    m.cyl(x, y, z, 4.2 * s, y + .6 * s, 3.6 * s, 6, th.top);
    if (hash(seed, 4) < .6) m.blob(x + s, y + 2.2 * s, z, 1.4 * s, 1.4 * s, th.rail, seed, 6); // a round tree in the island's color
  }
  // The little things in each island's grass, beside the rails.
  const DECO = {
    flower(m, x, y, z, th, n) { const c = n & 1 ? [255, 255, 255] : th.rail; m.tri([x - .3, y, z - .3], [x + .3, y, z - .3], [x, y, z + .35], c, 'up'); m.tri([x - .3, y, z + .15], [x + .3, y, z + .15], [x, y, z - .45], c, 'up'); },
    lolly(m, x, y, z, th, n) { m.box(x - .05, y, z - .05, x + .05, y + 1.1, z + .05, [250, 250, 250]); m.blob(x, y + 1.4, z, .4, .4, n & 1 ? th.rail : [255, 240, 120], n, 6); },
    crystal(m, x, y, z, th, n) { m.cyl(x, y, z, .35, y + 1 + (n % 3) * .3, 0, 4, n & 1 ? [120, 230, 255] : [255, 255, 255]); },
    shard(m, x, y, z, th, n) { m.cyl(x, y, z, .4, y + .8, 0, 5, n & 1 ? [230, 250, 255] : th.rail); },
    shroom(m, x, y, z, th, n) { m.cyl(x, y, z, .12, y + .6, .12, 5, [250, 246, 236]); m.cyl(x, y + .55, z, .5, y + .95, 0, 6, n & 1 ? th.rail : [240, 80, 90]); },
  };

  // ---------- Things on the road ----------
  const HUB = 6.6, BLADE = 6.3, FAN_SPIN = 1.3;  // the windmill's hub height, blade length and turn (rad/s)
  const RING_H = 4.6;                           // the rings' middle above the gap's floor
  const FANS = [], SLIDERS = [], RINGS = [];
  for (const s of ISLES) {
    if (s.n < 1 || s.b > END) continue;
    const r = hash(s.n, 9), mid = Math.round((s.a + s.b) / 2);
    if (s.n >= 2 && r < .4) FANS.push({ kind: 'fan', d: mid, u: 0, hw: RW, hl: .6, ph: s.n * 1.7 });
    else if (r < .75) SLIDERS.push({ kind: 'slider', d: mid, u: 0, hw: RW, hl: .8, ph: s.n * 2.3 });
    if (s.b - s.a > 150 && s.n >= 9) SLIDERS.push({ kind: 'slider', d: mid + 40, u: 0, hw: RW, hl: .8, ph: s.n * 1.1 + 1 }); // long islands later on get a second
  }
  GAPS.forEach((g, i) => { if (i >= 1 && hash(i, 21) < .55 && g.g < END) RINGS.push({ kind: 'ring', d: g.g + g.G / 2, u: (hash(i, 22) - .5) * 5, hw: 1.4, hl: .6, h: RING_H }); });

  const sky = {
    id: 'sky', name: 'Sky Hop', bonus: [80, 220, 440, 1150], flags: [350, 1000, 1700, END],
    curve: d => { const r = smooth((d - 60) / 200); return r * (14 * Math.sin(d * .0034 + .2) + 5 * Math.sin(d * .0105 - 1)); },
    height,
    ground: (u, d, base) => base - 300, // nothing beside the islands: a long way down
    grid: false, rails: true, softLand: true, hole: d => !!gapAt(d),
    penalty: { cone: .85 }, // a hop every 100 m or so leaves less speed to spare than on the other roads
    // A kicker throws the car up at vy (m/s), as on every road, but never higher than it takes to land about 22 m onto
    // the next island: a fast car makes the hop with room to spare instead of sailing over that island into the next
    // gap. A slow car gets the usual throw, which may fall short: that's what the upgrades are for.
    kick(v, d, vy) {
      vy = clamp(vy * 1.12, 4.2, 9); // a little more lob than other roads' ramps, so a slow car still clears a 10 m gap
      const g = GAPS.find(g => g.g > d - 2); if (!g) return vy;
      const land = g.g + g.G + 22, t = (land - d) / Math.max(v, 1), h = height(d) + 1.1 - height(land);
      return clamp(Math.min(vy, (4.9 * t * t - h) / t), 0, vy);
    },
    sky: [.42, .70, .98], fog: [.84, .92, 1],
    grass: [[240, 246, 255], [232, 240, 252], [246, 250, 255], [226, 236, 250]], hill: [240, 246, 255], mountain: [236, 242, 252], shoulder: [200, 200, 210],
    road: { edge: [255, 255, 255], mid: [200, 214, 210], line: [255, 255, 255] },
    // the road on an island, in its colors; nothing over a gap
    surface(m, da, db, ctx) {
      const s = isleAt(da + 2.5); if (!s) return;
      const { curveX, roadY } = ctx, ca = curveX(da), cb = curveX(db), y0 = roadY(da) + .02, y1 = roadY(db) + .02, E = .32, th = s.th;
      for (const [a, b, col] of [[-RW, -RW + E, [255, 255, 255]], [RW - E, RW, [255, 255, 255]], [-RW + E, RW - E, th.road]]) m.quad([ca + a, y0, da], [cb + a, y1, db], [cb + b, y1, db], [ca + b, y0, da], col, 'up');
      if (((da / 5) | 0) % 2 === 0) { const de = da + 3, ce = curveX(de), ye = roadY(de) + .05; m.quad([ca - .14, y0 + .03, da], [ce - .14, ye, de], [ce + .14, ye, de], [ca + .14, y0 + .03, da], th.line, 'up'); }
    },
    scenery(k, ctx) { // far off: little floating islands, hot-air balloons and clouds, none in the way
      const d0 = k * ctx.CH, out = [];
      for (let n = 0; n < 7; n++) {
        const side = n & 1 ? 1 : -1, u = side * (30 + hash(d0, n) * 130), d = d0 + hash(n, d0) * ctx.CH, r = hash(n, 7 + d0);
        out.push({ n, u, d, s: .7 + hash(d0 + 1, n) * .9, kind: r < .45 ? 'islet' : r < .65 ? 'balloon' : 'cloud', r: 0, h: -26 + 40 * hash(n, d0 + 3) });
      }
      return out;
    },
    kinds: {
      islet: { hit: 'none', draw: (m, o, x, y, ctx) => islet(m, x, ctx.roadY(o.d) + o.h, o.d, o.s, pick(THEMES, o.n + (o.d | 0)), o.n + (o.d | 0)) },
      balloon: { hit: 'none', draw(m, o, x, y, ctx) { // a striped hot-air balloon and its basket
        const Y = ctx.roadY(o.d) + o.h + 12, s = o.s * 1.6, c = pick(THEMES, o.n + (o.d | 0)).rail;
        m.cyl(x, Y, o.d, 2.2 * s, Y + 2.4 * s, 2.6 * s, 8, c); m.cyl(x, Y + 2.4 * s, o.d, 2.6 * s, Y + 4.2 * s, 1.6 * s, 8, [255, 255, 255]); m.cyl(x, Y + 4.2 * s, o.d, 1.6 * s, Y + 5 * s, 0, 8, c);
        m.cyl(x, Y - 1.6 * s, o.d, .3 * s, Y, 2.2 * s, 6, c.map(v => v * .8));
        m.box(x - .5 * s, Y - 2.4 * s, o.d - .5 * s, x + .5 * s, Y - 1.7 * s, o.d + .5 * s, [150, 100, 60]);
      } },
      cloud: { hit: 'none', draw: (m, o, x, y, ctx) => { const Y = ctx.roadY(o.d) + o.h; for (let i = 0; i < 3; i++) puff(m, x + (i - 1) * 4 * o.s, Y + (i === 1 ? 1.5 : 0) * o.s, o.d + i * .1, (3 + (i === 1)) * o.s * 1.4, [255, 255, 255], o.n + i, 8); } },
    },
    decor(m, k, ctx) {
      const d0 = k * ctx.CH, { curveX, roadY } = ctx;
      // the sea of clouds far below
      { const y = SEA(d0 + 30), c0 = curveX(d0), c1 = curveX(d0 + ctx.CH); m.quad([c0 - 600, y, d0], [c1 - 600, y, d0 + ctx.CH], [c1 + 600, y, d0 + ctx.CH], [c0 + 600, y, d0], [236, 244, 255], 'up'); }
      for (let n = 0; n < 4; n++) { const u = (n & 1 ? 1 : -1) * (25 + hash(d0, n + 40) * 120), d = d0 + hash(n + 40, d0) * ctx.CH; m.blob(curveX(d) + u, SEA(d) + 1, d, 14 + hash(n, d0 + 9) * 12, 3, [250, 252, 255], n + d0, 7); }
      for (let i = 0; i < ctx.CH / ROW; i++) {
        const da = d0 + i * ROW, db = da + ROW, s = isleAt(da + 2.5); if (!s) continue;
        const th = s.th, ya = roadY(da), yb = roadY(db), ca = curveX(da), cb = curveX(db), stripe = ((da / ROW) | 0) & 1;
        // the island under the road: grass edge, cliff and belly on both sides, a little rougher row by row
        const ja = .85 + hash(da | 0, 5) * .35, jb = .85 + hash(db | 0, 5) * .35;
        for (const sd of [-1, 1]) {
          for (let j = 0; j < PROFILE.length - 1; j++) {
            const [u0, h0] = PROFILE[j], [u1, h1] = PROFILE[j + 1], col = j === 0 ? th.top.map(v => v * .82) : th.rock.map(v => v * (1 - j * .12));
            m.quad([ca + sd * u0, ya + h0 * (j ? ja : 1), da], [cb + sd * u0, yb + h0 * (j ? jb : 1), db], [cb + sd * u1, yb + h1 * jb, db], [ca + sd * u1, ya + h1 * ja, da], col, [(ca + cb) / 2, (ya + yb) / 2 - 3, (da + db) / 2]);
          }
          // the grass between the road and the rail, and the rail: striped in the island's color and white
          m.quad([ca + sd * RW, ya - .01, da], [cb + sd * RW, yb - .01, db], [cb + sd * PROFILE[0][0], yb - .01, db], [ca + sd * PROFILE[0][0], ya - .01, da], th.top, 'up');
          const rc = stripe ? th.rail : [255, 255, 255], r0 = RW + .35, r1 = RW + .75, H = .6;
          m.quad([ca + sd * r0, ya, da], [cb + sd * r0, yb, db], [cb + sd * r0, yb + H, db], [ca + sd * r0, ya + H, da], rc, [(ca + cb) / 2 + sd * 9, ya, da + 2.5]);
          m.quad([ca + sd * r0, ya + H, da], [cb + sd * r0, yb + H, db], [cb + sd * r1, yb + H, db], [ca + sd * r1, ya + H, da], rc.map(v => Math.min(255, v * 1.08)), 'up');
          m.quad([ca + sd * r1, ya, da], [cb + sd * r1, yb, db], [cb + sd * r1, yb + H, db], [ca + sd * r1, ya + H, da], rc, [(ca + cb) / 2, ya, da + 2.5]);
          if (hash(da | 0, sd + 7) < .55) { const z = da + hash(da | 0, sd + 8) * ROW, u = RW + 1.2 + hash(da | 0, sd + 9) * .9, c = curveX(z); DECO[th.deco](m, c + sd * u, roadY(z) + .01, z, th, (da / ROW | 0) + sd); }
        }
        // the island's ends: a cliff face across, and the warning stripes at the edge of the drop
        for (const [z, face] of [[s.a, -1], [s.b, 1]]) {
          if (z < da || z > db || (face < 0 && s.n === 0)) continue;
          const c = curveX(z), y = roadY(z), C = [c, y - 3, z - face * 2];
          for (const sd of [-1, 1]) for (let j = 0; j < PROFILE.length - 1; j++) m.tri([c + sd * PROFILE[j][0], y + PROFILE[j][1], z], [c + sd * PROFILE[j + 1][0], y + PROFILE[j + 1][1], z], [c, y - 2.6, z], j ? th.rock.map(v => v * .9) : th.top.map(v => v * .8), C);
          m.quad([c - PROFILE[0][0], y, z], [c + PROFILE[0][0], y, z], [c + PROFILE[0][0], y - 2.6, z], [c - PROFILE[0][0], y - 2.6, z], th.rock.map(v => v * .95), C);
          if (face > 0) for (let q = 0; q < 8; q++) { const z0 = z - 1.4, cz = curveX(z0), yy = roadY(z0) + .06, u = -RW + q * 1.5; m.quad([cz + u, yy, z0], [cz + u + .75, yy, z0], [cz + u + 1.5, yy, z - .1], [cz + u + .75, yy, z - .1], [30, 30, 36], 'up'); m.tri([cz + u + .75, yy, z0], [cz + u + 1.5, yy, z0], [cz + u + 1.5, yy, z - .1], th.rail, 'up'); }
        }
        // rocks hanging under the island
        if (hash(da | 0, 31) < .35) { const u = (hash(da | 0, 32) - .5) * 8, y = ya - 6.5; m.cyl(ca + u, y, da + 2.5, 1.4 + hash(da | 0, 33), y - 4 - hash(da | 0, 34) * 5, 0, 5, th.rock.map(v => v * .75)); }
      }
    },
    things: { boost: .25, cloudpuff: .45, cone: .3 },
    spacing: 1.3,
    hazards: {
      // a puff of cloud sitting on the road: the car pushes through it, a little slower
      cloudpuff: { size: { hw: 1.7, hl: 1.6 }, mesh() { const m = newMesh(); for (let i = 0; i < 4; i++) m.blob(-1 + (i % 2) * 1.6 - (i > 1 ? .4 : 0), .5 + (i > 1) * .6, (i - 1.5) * .5, 1 - (i > 1) * .25, .7, [255, 255, 255], i, 7); return m; },
        hit(S, t, st, api) { S.v *= .9; api.pop('Poof!', ''); } },
      // where the island ends: a car down here (no jump, or a short one) falls into the clouds, and the run ends
      gap: { size: { hw: 30, hl: 2.5 }, mesh: null, hit(S, t, st, api) { api.fall('Into the clouds!', t.g - .5); } },
      // a windmill over the road: two long blades turning on an A-frame, sweeping down across the road. Steer to the
      // side the blade isn't on.
      fan: { size: { hw: RW, hl: .6 }, hub: HUB,
        mesh() { // the A-frame behind the blades and the hub's housing
          const m = newMesh(), Y = [250, 250, 250], legC = [255, 206, 40];
          for (const sd of [-1, 1]) m.box(sd * 6.9 - .25, 0, .45, sd * 6.9 + .25, .4, .95, [90, 90, 100]); // feet
          for (const sd of [-1, 1]) { const a = [sd * 6.9, 0, .7], b = [0, HUB, .7], n = 4; // legs leaning in to the hub
            for (let i = 0; i < n; i++) { const t0 = i / n * 6.2832, t1 = (i + 1) / n * 6.2832, P = (p, t) => [p[0] + Math.cos(t) * .22, p[1], p[2] + Math.sin(t) * .22]; m.quad(P(a, t0), P(a, t1), P(b, t1), P(b, t0), legC, [sd * 3.4, HUB / 2, .7]); } }
          m.box(-.7, HUB - .7, .4, .7, HUB + .7, 1.6, Y, .1, .1); // the housing
          return m;
        },
        rotor() { // two blades, red and white in bands so the turning reads, and the nose cone
          const m = newMesh(), red = [230, 60, 70], wh = [250, 250, 250];
          for (const sd of [-1, 1]) for (let i = 0; i < 4; i++) { const r0 = .5 + i * (BLADE - .5) / 4, r1 = .5 + (i + 1) * (BLADE - .5) / 4, w0 = .55 - i * .06, w1 = .55 - (i + 1) * .06; m.quad([-w0, sd * r0, -.1], [w0, sd * r0, -.1], [w1, sd * r1, -.1], [-w1, sd * r1, -.1], i & 1 ? wh : red, 'flat'); }
          m.blob(0, 0, -.3, .6, .6, [255, 206, 40], 3, 6);
          return m;
        },
        move: (t, c) => ({ du: 0, roll: c * FAN_SPIN + t.ph }),
        // a blade near the bottom of its sweep (within about 38°) is where the car is: lower than its roof, near its side
        miss(S, t, c) {
          if (Math.abs(S.d - t.d) > 1.2) return true;
          const roll = c * FAN_SPIN + t.ph;
          for (const k of [0, Math.PI]) { const a = roll + k, cs = Math.cos(a); if (cs > .79 && Math.abs(S.u - (t.u - 5.6 * Math.sin(a))) < 1.4) return false; }
          return true;
        },
        hit(S, t, st, api) { S.v *= .85; S.shake = .35; S.vu = (S.u > 0 ? 1 : -1) * 5; api.pop('Whack! A fan!', ''); } },
      // a padded bumper that slides from side to side across the road
      slider: { size: { hw: RW, hl: .8 },
        mesh() { const m = newMesh(); m.box(-1.3, 0, -.5, 1.3, 1.3, .5, [240, 70, 120], .12, .08); for (const z of [-.51, .51]) m.box(-1.3, .5, z - .01, 1.3, .8, z + .01, [255, 255, 255]); m.box(-.9, 1.3, -.3, .9, 1.45, .3, [255, 206, 40]); return m; },
        move: (t, c) => ({ du: 3.8 * Math.sin(c * 1.4 + t.ph), roll: 0 }),
        miss: (S, t, c) => Math.abs(S.d - t.d) > 1.3 || Math.abs(S.u - (t.u + 3.8 * Math.sin(c * 1.4 + t.ph))) > 2.2,
        hit(S, t, st, api) { S.v *= .9; S.shake = .25; S.vu = (S.u > t.u + 3.8 * Math.sin(api.clock() * 1.4 + t.ph) ? 1 : -1) * 4; api.pop('Boing!', ''); } },
      // a gold ring over a gap: fly through it for a boost
      ring: { size: { hw: 1.4, hl: .6 }, air: true,
        mesh() { const m = newMesh(), N = 14, R = 1.7, r = .2, gold = [255, 206, 40];
          for (let i = 0; i < N; i++) { const a = i / N * 6.2832, b = (i + 1) / N * 6.2832, P = (t, rr, z) => [Math.cos(t) * rr, RING_H + Math.sin(t) * rr, z];
            m.quad(P(a, R - r, -r), P(b, R - r, -r), P(b, R + r, -r), P(a, R + r, -r), gold, [0, RING_H, 1]); m.quad(P(a, R + r, -r), P(b, R + r, -r), P(b, R + r, r), P(a, R + r, r), gold.map(v => v * .9), [0, RING_H, 0]); }
          return m; },
        hit(S, t, st, api) { S.v += 3; api.pop('Ring boost!', 'gold'); } },
    },
    // a kicker the width of the road 3 m before each gap (its lip half a meter short of the edge)
    ramps: GAPS.map(g => ({ d: g.g - 3, u: 0, hw: RW - .4 })),
    // game.js counts a hit within hl + 1.8 m of d: so from just past the edge to 1.5 m short of the far island
    fixed: [
      ...GAPS.map(g => { const a = g.g + .3, b = g.g + g.G - 1.5; return { kind: 'gap', g: g.g, G: g.G, d: (a + b) / 2, u: 0, hw: 30, hl: (b - a) / 2 - 1.8 }; }),
      ...FANS, ...SLIDERS, ...RINGS,
    ],
    parts: [], // no extra here: the bonus road is about the jumps
    backdrop(ctx) { // banks of cloud all round, and a few far islands in front of them
      const m = new ctx.Mesh(), N = 44, D = 640;
      for (let i = 0; i < N; i++) {
        const a = i / N * 6.2832, b = (i + 1) / N * 6.2832, h = -10 + 26 * hash(i, 3), h2 = -10 + 26 * hash((i + 1) % N, 3), mid = (a + b) / 2, P = (t, y) => [Math.cos(t) * D, y, Math.sin(t) * D];
        m.quad(P(a, -60), P(b, -60), P(b, h2), P(a, h), [246, 250, 255], 'flat');
        m.tri(P(a, h), P(b, h2), P(mid, Math.max(h, h2) + 8 + 10 * hash(i, 4)), [255, 255, 255], 'flat');
      }
      for (let i = 0; i < 9; i++) { const a = i / 9 * 6.2832 + hash(i, 6), r = 560, x = Math.cos(a) * r, z = Math.sin(a) * r, th = pick(THEMES, i), s = 4 + hash(i, 7) * 4, y = 10 + hash(i, 8) * 50;
        m.cyl(x, y, z, 4 * s, y - 8 * s, 0, 6, th.rock.map(v => v * .9)); m.cyl(x, y, z, 4.2 * s, y + .8 * s, 3.6 * s, 6, th.top); }
      return m;
    },
  };
  // for the tools: where the islands and gaps are
  sky.islands = ISLES.map(s => ({ a: s.a, b: s.b, y: s.y, theme: s.th.name }));
  sky.gaps = GAPS.map(g => ({ g: g.g, G: g.G, floor: g.floor }));

  ROADS.push(sky);
})();
