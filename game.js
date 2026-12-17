// Clunker Dash: the game. Uses gfx.js for drawing and link.js for phones.
// The road runs along +z. d is the distance along the road, u how far the car is from its middle (+ is right).
// Looking down +z, the screen's right is world -x, so a place on the road is at x = curveX(d) - u.
'use strict';
(() => {
const $ = id => document.getElementById(id);
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const pick = (a, i) => a[((i % a.length) + a.length) % a.length];
const smooth = t => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };
const TV = !!window.rrTV;
const SITE = /^https?:/.test(location.protocol) && !/\.invalid$/.test(location.hostname) ? new URL('.', location.href).href : 'https://technickal1.github.io/clunker-dash/';

// ---------- Save ----------
const ls = (k, v) => { try { if (v === undefined) return localStorage.getItem(k); localStorage.setItem(k, v); } catch {} return null; };
const esc = v => String(v).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
// Three games (save slots), picked on the title's Load Game card; rr-slot says which one is being played. Game 1 keeps
// the old key, so a save from before the slots is simply Game 1. Switching games reloads the page.
const SLOT_KEYS = ['rr-save', 'rr-save-2', 'rr-save-3'];
const SLOT = Math.min(2, Math.max(0, parseInt(ls('rr-slot'), 10) || 0));
const SAVE_KEY = SLOT_KEYS[SLOT];
const RAW = ls(SAVE_KEY); // the save as stored, before any move below changes it
let save = Object.assign({ coins: 0, best: 0, runs: 0, launcher: 0, car: 0, income: 0, glider: 0, parts: {}, road: 0 }, (() => { try { return JSON.parse(localStorage.getItem(SAVE_KEY)) || {}; } catch { return {}; } })());
let saveOff = false; // set while this game is being erased, so nothing writes it back
// (store writes the current player's garage: the game's own save, or with others playing, their person's: seat.key)
const store = () => { let k = SAVE_KEY, b = save; try { k = seat.key; b = seat.bank; } catch {} // (before the seats exist: the game's own)
   if (saveOff && k === SAVE_KEY) return; try { localStorage.setItem(k, JSON.stringify(b)); } catch {} };
// Every road keeps its own best (m), best time (s, 0 = not finished yet) and whether it's done. save.best is the
// loaded road's best, kept in step for the code that only knows one road.
// A save from before the roads: its one best becomes Meadow Hills', and Car levels bought past a finished Clunker
// (the old curve rebuilt every 5) are paid back, since the next cars now come with the next roads.
// (A save stored by the short-lived build that had roads but no refund carries `unsaved`: it moves now too.)
if ((!Array.isArray(save.roads) || save.unsaved && !save.moved) && RREcon.refund) { // (waits for the economy that knows the roads)
  const oldCar = save.car | 0, done = save.best >= 1000;
  if (!Array.isArray(save.roads)) save.roads = [{ best: save.best || 0, time: 0, done }];
  delete save.unsaved;
  if (oldCar > 10) { save.refunded = RREcon.refund(oldCar); save.coins += save.refunded; save.car = 10; }
  save.open = RREcon.unlocked(save); save.road = save.open; // a finished Meadow Hills opens Desert Canyon straight away
  if (RAW) save.moved = Date.now(); // when the save moved to roads: the title explains it until the next Play (not for a new player)
  try { localStorage.setItem(SAVE_KEY, JSON.stringify(save)); } catch {}
}
if (!Array.isArray(save.roads)) save.roads = [{ best: save.best || 0, time: 0, done: save.best >= 1000 }], save.unsaved = true;
// a road's record (best, time, done, levels) in a save: by default the current player's own garage (seat.bank)
const roadSave = (i, sv = seat.bank) => (sv.roads || (sv.roads = []))[i] || (sv.roads[i] = { best: 0, time: 0, done: false });
// pad: the phone's controls ('swipe' touchpad, or 'button': a steering strip and an action button). boosters: 'auto', or
// 'button' (the turbo and parachute wait for Down / the phone's button). pitch: the glider steers up and down too (a trial).
// cam: how close the camera rides behind the car while driving (CAMS).
const settings = Object.assign({ units: 'mph', music: true, pad: 'swipe', boosters: 'auto', pitch: false, cam: 'close', split: 'lanes', play: 'team', gfx: 'classic' }, (() => { try { return JSON.parse(localStorage.getItem('rr-settings')) || {}; } catch { return {}; } })());
const keepSettings = () => ls('rr-settings', JSON.stringify(settings));
const speedOf = v => Math.round(v * (settings.units === 'mph' ? 2.23694 : 3.6));
const distOf = m => Math.round(Math.max(0, m) * (settings.units === 'mph' ? 3.28084 : 1)); // feet with mph, meters with km/h
const tenths = m => Math.round(Math.max(0, m) * 10) / 10; // distances are kept to tenths (finish() too), so every place shows the same feet
const distUnit = () => settings.units === 'mph' ? 'ft' : 'm';
const fmt = n => n.toLocaleString('en-US');
const PIN = '<i class="pin"></i>', COIN = '<i class="coin"></i>';

// ---------- The road ----------
const RW = 6;              // half the road's width
const EDGE = RW - 1.15;    // furthest the car's middle goes from the road's middle
const ROADS = window.RR_ROADS;
let roadNow = 0, ROAD = ROADS[0]; // the road being played (loadRoad switches)
const curveX = d => ROAD.curve(d);
const curveDX = d => (curveX(d + .5) - curveX(d - .5));
const curveDDX = d => (curveX(d + 2) - 2 * curveX(d) + curveX(d - 2)) / 4;
const roadY = d => ROAD.height(d);
const roadEnd = () => ROAD.flags[ROAD.flags.length - 1];
const slopeAt = d => roadY(d + .5) - roadY(d - .5);
// The road is drawn straight between rows 5 m apart; things on it follow those straight pieces, not the smooth curve.
const surf = (f, d) => { const a = Math.floor(d / 5) * 5, t = (d - a) / 5; return f(a) * (1 - t) + f(a + 5) * t; };
const OFF = RW + 19; // how far off the road the car can go before the hills stop it
const COLS = [-170, -120, -82, -55, -38, -27, -19, -13, -RW - 1.5, RW + 1.5, 13, 19, 27, 38, 55, 82, 120, 170];
const groundY = (u, d) => {
  const a = Math.abs(u), base = roadY(d); if (a < RW + 1.5) return base - .04;
  return ROAD.ground(u, d, base);
};

// Coins come from distance (and flag bonuses), not pickups on the road.
const payOf = r => RREcon.pay ? RREcon.pay(r) : 1; // coins a meter on road r, before the Coins multiplier

// The ground as drawn: the terrain grid's corners, blended, so the car sits on what you see. u is scenery side (+ = world +x).
function groundAt(u, d) {
  let j = 0; while (j < COLS.length - 2 && u > COLS[j + 1]) j++;
  const u0 = COLS[j], u1 = COLS[j + 1], tu = clamp((u - u0) / (u1 - u0), 0, 1);
  const a = Math.floor(d / 5) * 5, td = (d - a) / 5, g = (uu, dd) => groundY(uu, dd);
  return (g(u0, a) * (1 - tu) + g(u1, a) * tu) * (1 - td) + (g(u0, a + 5) * (1 - tu) + g(u1, a + 5) * tu) * td;
}
// What a road's own code (roads.js) gets to draw with.
const CTX = { Mesh, hash, pick, clamp, smooth, RW, CH: 60, OFF, curveX, roadY, groundY, groundAt, surf, tree: (...a) => tree(...a) };
// The road for Showcase graphics (three-gfx.js), which adds grass and flowers beside it.
window.rrWorld = { get road() { return ROAD; }, RW, curveX, groundAt, surf };
// ---------- Things on the road: boost strips to aim for, cones and puddles to dodge ----------
// Steering well means going farther, and going farther is what pays.
const BOOST = { hw: 1.6, hl: 2.5 }, // wider than the widest car (the Trail Truck's wheels reach 1.22 m out)
      PUDDLE = { hw: 1.7, hl: 2.3 }, CONE = { hw: .35, hl: .35 }, RAMP = { hw: 1.3, hl: 2.5, h: 1.1 };
const hasExtra = () => !!RREcon.EXTRAS[ROAD.extra];
let things = [];
// A road's ramps may wait for an extra (Meadow's for the glider: ROAD.rampsWith).
let rampsBuilt = true;
const rampsOn = () => !ROAD.rampsWith || (save[ROAD.rampsWith] | 0) > 0;
function buildThings() {
  const out = [], end = roadEnd(), lane = EDGE - 1.3, mix = ROAD.things || { boost: .25, cone: .45, puddle: .3 };
  const kinds = Object.keys(mix), total = kinds.reduce((t, k) => t + mix[k], 0);
  let side = 1;
  for (let d = 40, n = 0; d < end - 25; n++) {
    const u = side * (.3 + hash(n, 12) * .7) * lane;
    let r = hash(n, 11) * total, kind = kinds[kinds.length - 1];
    for (const k of kinds) { if (r < mix[k]) { kind = k; break; } r -= mix[k]; }
    if (n % 4 === 0) kind = 'boost';
    if (kind === 'boost') out.push({ kind, d, u, ...BOOST });
    else if (kind === 'cone') { // a short row of cones across part of the road, with a way round
      for (let i = -1; i <= 1; i++) out.push({ kind, d: d + i * .4, u: clamp(u + i * 1.5, -EDGE + .3, EDGE - .3), ...CONE });
    } else if (kind === 'puddle') out.push({ kind, d, u, ...PUDDLE });
    else out.push({ kind, d, u, hw: 1.6, hl: 2.4, ...(ROAD.hazards?.[kind]?.size || {}) }); // the road's own hazards
    side = -side;
    d += (26 + hash(n, 13) * 20 + Math.min(40, d * .03)) * (ROAD.spacing || 1); // longer roads space them out
  }
  // Ramps, placed just before the road drops away so a jump (and later a glide) goes far. Nothing else sits right by one.
  rampsBuilt = rampsOn();
  if (rampsBuilt) for (const r of ROAD.ramps || []) {
    for (let i = out.length - 1; i >= 0; i--) if (out[i].d > r.d - 16 && out[i].d < r.d + 8) out.splice(i, 1);
    out.push({ kind: 'ramp', ...RAMP, ...r }); // a ramp may be wider than usual (City's kickers span the road)
  }
  // things a road places exactly (City's gaps), with nothing else on top of them
  for (const f of ROAD.fixed || []) {
    for (let i = out.length - 1; i >= 0; i--) if (out[i].kind !== 'ramp' && !out[i].fixed && Math.abs(out[i].d - f.d) < f.hl + 10) out.splice(i, 1);
    out.push({ ...f, fixed: true }); // (exact things never clear each other: Sky Hop's rings float over its gaps)
  }
  // the road's extra: three parts, two by the road, the last in the air just past a ramp, so you have to jump for it
  if (hasExtra()) (ROAD.parts || []).forEach((p, i) => out.push({ kind: 'part', i, ...p, hw: 1.5, hl: 1.6 }));
  things = out.sort((a, b) => a.d - b.d); things.forEach((t, i) => { t.id = i; });
}
buildThings();
// A part already found is gone from the road for good; hit marks it (and anything driven over this run).
// The road's extra (its 3 parts lie on this road) and the garage's cards for it: the three upgrades, then the extra.
const extraOf = () => hasExtra() ? ROAD.extra : null, shopOf = () => RREcon.shop(extraOf());
const markThings = (only = seats) => { for (const st of only) { st.hits = things.map(t => t.kind === 'part' && (st.borrow || RREcon.hasPart(st.drive, ROAD.extra, t.i)) ? -1 : 0); st.hitV = things.map(() => 0); } }; // what each seat has hit, by thing (t.id); loadRoad and reset call it
// seat.thingAt: the first thing not yet behind that seat's car
function boostMesh() {
  const m = new Mesh(), y = .02, base = [235, 110, 30], arrow = [255, 225, 70], W = BOOST.hw, a = W * .78;
  m.quad([-W, 0, -2.5], [W, 0, -2.5], [W, 0, 2.5], [-W, 0, 2.5], base, 'flat');
  for (let z = -2.1; z < 2; z += 1.4) { // chevrons pointing ahead, so it reads without its color
    m.quad([-a, y, z], [0, y, z + .8], [0, y, z + 1.25], [-a, y, z + .45], arrow, 'flat');
    m.quad([0, y, z + .8], [a, y, z], [a, y, z + .45], [0, y, z + 1.25], arrow, 'flat');
  }
  return m;
}
// Flat things on the road (boost strips, puddles, ice, sand, oil, lava) are laid over the road where they lie. The road
// is straight pieces 5 m long, so a stiff strip tipped to the slope at its middle sank into it on the hills (half a
// boost strip vanished under the road, its arrows poking through). Each is cut into rows under a meter long, every
// corner set on the road at its own spot, and kept 3 cm over it so the two never flicker.
const DECAL_UP = .03, decals = new Map(); // thing id -> its mesh on the GPU (freed with the road's things)
let decalSrc = {}; // kind -> the flat model to lay (roadMeshes fills it)
const flatMesh = m => { for (let i = 1; i < m.f.length; i += 3) if (m.f[i] > .12) return false; return m.f.length > 0; };
function drape(src, t) {
  const m = new Mesh(), f = src.f, tt = src.t;
  const lay = p => { const d = t.d + p[2]; return [surf(curveX, d) - t.u + p[0], surf(roadY, d) + DECAL_UP + p[1], d]; };
  const put = (V, k) => {
    let w = -1, L = .9; // the edge longest along the road, if over 90 cm: cut it in half and lay both halves
    for (let i = 0; i < 3; i++) { const dz = Math.abs(V[i][2] - V[(i + 1) % 3][2]); if (dz > L) { L = dz; w = i; } }
    if (w >= 0) {
      const a = V[w], b = V[(w + 1) % 3], mid = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2];
      const one = V.slice(), two = V.slice(); one[(w + 1) % 3] = mid; two[w] = mid; put(one, k); put(two, k); return;
    }
    for (const v of V) m.f.push(...lay(v));
    for (let j = 0; j < 7; j++) m.t.push(tt[k * 7 + j]);
  };
  for (let k = 0; k * 9 < f.length; k++) put([0, 1, 2].map(i => [f[k * 9 + i * 3], f[k * 9 + i * 3 + 1], f[k * 9 + i * 3 + 2]]), k);
  return m;
}
const freeDecals = live => { if (live) for (const g of decals.values()) g.free(); decals.clear(); };
// A yellow kicker ramp with red and white sides; the slope has painted arrows so it reads without color.
function rampMesh() {
  const m = new Mesh(), { hw, hl, h } = RAMP, wood = [255, 204, 64], dark = [214, 150, 40], arrow = [50, 52, 64];
  const p = (x, y, z) => [x, y, z];
  m.quad(p(-hw, 0, -hl), p(hw, 0, -hl), p(hw, h, hl), p(-hw, h, hl), wood, [0, -5, 5]);                 // the slope
  for (let i = 1; i < 5; i++) { const z = -hl + i * hl * .4, y = h * (z + hl) / (2 * hl) + .015; m.quad(p(-hw, y, z - .05), p(hw, y, z - .05), p(hw, y + .02, z + .05), p(-hw, y + .02, z + .05), dark, 'flat'); } // planks
  for (const z of [-1.2, .4]) { const y = t => h * (t + hl) / (2 * hl) + .03; m.quad(p(-.7, y(z), z), p(0, y(z + .8), z + .8), p(0, y(z + 1.2), z + 1.2), p(-.7, y(z + .4), z + .4), arrow, 'flat'); m.quad(p(0, y(z + .8), z + .8), p(.7, y(z), z), p(.7, y(z + .4), z + .4), p(0, y(z + 1.2), z + 1.2), arrow, 'flat'); }
  m.quad(p(-hw, 0, hl), p(hw, 0, hl), p(hw, h, hl), p(-hw, h, hl), dark, [0, h / 2, -5]);                // the back
  for (const s of [-1, 1]) for (let i = 0; i < 4; i++) { // the sides, striped
    const z0 = -hl + i * hl / 2, z1 = z0 + hl / 2, y0 = h * i / 4, y1 = h * (i + 1) / 4;
    m.quad(p(s * hw, 0, z0), p(s * hw, 0, z1), p(s * hw, y1, z1), p(s * hw, y0, z0), i & 1 ? [250, 250, 250] : [225, 60, 50], [-s * 5, 0, 0]);
  }
  return m;
}
// An extra's part floating over the road: a little gold wing inside a gold ring with a cream inner band, and four
// sparkles riding round it. The ring is a real tube (lit), so it reads as a solid hoop as it turns. ~300 triangles.
const PART = { R: 1.0, r: .11, lift: 1.75 }; // ring radius and tube; how high its middle floats at least (m above the road)
// how high a part's middle floats over the road: never so low that the ring (or its bob) dips into the road
const partH = t => Math.max(t.h, PART.lift);
function partMesh() {
  const m = new Mesh(), gold = [255, 205, 50], deep = [230, 150, 25], cream = [255, 246, 214], white = [255, 255, 255];
  const N = 20, S = 4, R = PART.R, r = PART.r; // the hoop: N pieces round, S sides to the tube (outside, front, inside, back)
  for (let i = 0; i < N; i++) for (let k = 0; k < S; k++) {
    const a = i / N * 6.2832, b = (i + 1) / N * 6.2832, s0 = (k + .5) / S * 6.2832, s1 = (k + 1.5) / S * 6.2832;
    const p = (t, q) => { const rr = R + Math.cos(q) * r; return [Math.cos(t) * rr, Math.sin(t) * rr, Math.sin(q) * r]; };
    const mid = [Math.cos((a + b) / 2) * R, Math.sin((a + b) / 2) * R, 0]; // the tube's middle: faces point away from it
    const inner = Math.cos((s0 + s1) / 2) < -.5; // the side facing the middle
    m.quad(p(a, s0), p(b, s0), p(b, s1), p(a, s1), inner ? cream : (i & 1 ? gold : deep), mid);
  }
  // the wing: a swept, two-sided sail with a darker spar and a white stripe, on a little hub
  const L = .62;
  m.tri([0, .42, .1], [-L, -.12, -.22], [0, .02, -.1], gold); m.tri([0, .42, .1], [0, .02, -.1], [L, -.12, -.22], deep);
  m.tri([0, .42, .1], [-L, -.12, -.22], [-L * .55, .06, -.05], white); m.tri([0, .42, .1], [L * .55, .06, -.05], [L, -.12, -.22], white);
  m.box(-.05, -.06, -.12, .05, .44, .12, [120, 70, 25]); // the spar
  // the stand that holds the wing in the ring: two thin struts to the bottom and top of the hoop
  m.box(-.025, -R + r * .5, -.025, .025, -.06, .025, cream); m.box(-.025, .44, -.025, .025, R - r * .5, .025, cream);
  // sparkles: little four-pointed stars just outside the hoop (they glow, so they twinkle as the hoop turns)
  for (let i = 0; i < 4; i++) {
    const a = i / 4 * 6.2832 + .4, cx = Math.cos(a) * (R + .32), cy = Math.sin(a) * (R + .32), z = .02, q = i & 1 ? .17 : .12, w = q * .28;
    m.quad([cx - q, cy, z], [cx, cy - w, z], [cx + q, cy, z], [cx, cy + w, z], white, 'flat');
    m.quad([cx, cy - q, z], [cx + w, cy, z], [cx, cy + q, z], [cx - w, cy, z], white, 'flat');
  }
  return m;
}
// the soft round shade a part casts straight down onto the road, so it plainly floats: darker in the middle
function partShadeMesh() {
  const m = new Mesh(), N = 14, ring = (r0, r1, k) => { for (let i = 0; i < N; i++) {
    const a = i / N * 6.2832, b = (i + 1) / N * 6.2832, p = (t, r) => [Math.cos(t) * r, 0, Math.sin(t) * r];
    if (r0 === 0) m.tri([0, 0, 0], p(b, r1), p(a, r1), k, 'up'); else m.quad(p(a, r0), p(a, r1), p(b, r1), p(b, r0), k, 'up');
  } };
  ring(0, .55, [168, 166, 180]); ring(.55, .9, [196, 194, 206]); ring(.9, 1.2, [226, 225, 232]);
  for (let i = 6; i < m.t.length; i += 7) m.t[i] = 1; // unlit (so Showcase's baked light doesn't wash it out), yet one-sided (two sides would darken twice)
  return m;
}
// A part floating over the road, turning and bobbing; its middle stays partH above the highest bit of road under the
// hoop (on a steep hill one side of the ring would otherwise dip into the slope). Its round shade sits on the road
// below, so it plainly floats; Showcase adds a glow and sparkles round it (gfx.glow).
function drawPart(t, x, y, ty, now) {
  const reach = PART.R + PART.r, over = ROAD.hole?.(t.d);
  const floor = over ? y : Math.max(y, surf(roadY, t.d - reach), surf(roadY, t.d + reach));
  const bob = Math.sin(now * .003 + t.i) * .15, cy = floor + partH(t) + bob;
  gfx.draw(meshes.part, M4.place(mTmp, x, cy, t.d, now * .0025));
  if (!over) { const k = 1 - bob * .6; gfx.multiply(true); gfx.draw(meshes.partShade, M4.place(mTmp, x, y + .07, t.d, ty, Math.atan(slopeAt(t.d)), 0, k, 1, k)); gfx.multiply(false); }
  gfx.glow?.(x, cy, t.d, now, t.i);
}
function coneMesh() {
  const m = new Mesh();
  m.box(-.38, 0, -.38, .38, .07, .38, [60, 60, 66]);
  m.cyl(0, .07, 0, .32, .9, .04, 8, [245, 110, 25]);
  m.cyl(0, .4, 0, .2, .55, .16, 8, [250, 250, 250]); // white band
  return m;
}
function puddleMesh() {
  const m = new Mesh(), N = 12, c = [70, 125, 200], hi = [170, 205, 240];
  for (let i = 0; i < N; i++) {
    const a = i / N * 6.2832, b = (i + 1) / N * 6.2832, ra = .8 + hash(i, 21) * .25, rb = .8 + hash((i + 1) % N, 21) * .25;
    m.tri([0, 0, 0], [Math.cos(b) * 1.7 * rb, 0, Math.sin(b) * 2.3 * rb], [Math.cos(a) * 1.7 * ra, 0, Math.sin(a) * 2.3 * ra], c, 'flat');
  }
  m.quad([-.6, .01, -.5], [.1, .01, -.3], [.1, .01, -.15], [-.6, .01, -.35], hi, 'flat'); // shine
  m.quad([.2, .01, .5], [.8, .01, .7], [.8, .01, .82], [.2, .01, .62], hi, 'flat');
  return m;
}

// ---------- Cars ----------
// Each car is built from boxes in its own colors. Only the first is in this version; the others come with upgrades.
function rustBucket() {
  const m = new Mesh(), rust = [214, 104, 52], dark = [150, 70, 40], cream = [236, 210, 160], glass = [70, 96, 120], grey = [150, 150, 158], teal = [60, 170, 170];
  m.box(-.95, .42, -1.95, .95, 1.1, 1.95, rust, .06, .1);            // body
  m.box(-.82, 1.1, -1.2, .82, 1.72, .75, cream, .12, .2);              // cabin
  m.box(-.84, 1.2, .55, .84, 1.6, .8, glass, .1, .05);                 // windscreen
  m.box(-.84, 1.22, -1.24, .84, 1.6, -1.0, glass, .1, .05);            // back window
  m.box(-.835, 1.22, -.9, .835, 1.58, .45, glass);                     // side windows
  m.box(-.97, .55, -.2, -.9, 1.05, .8, teal);                          // the door from another car
  m.box(.3, 1.1, .9, .75, 1.13, 1.5, dark); m.box(-.6, 1.1, -1.8, -.2, 1.13, -1.4, dark); // rust patches
  m.box(-1, .32, 1.9, 1, .62, 2.1, grey); m.box(-1, .32, -2.1, 1, .62, -1.9, grey);       // bumpers
  m.box(-.8, .7, 1.94, -.45, .9, 1.98, [255, 236, 140]); m.box(.45, .7, 1.94, .8, .9, 1.98, [255, 236, 140]); // lamps
  m.box(-.8, .7, -1.98, -.5, .86, -1.94, [220, 50, 40]); m.box(.5, .7, -1.98, .8, .86, -1.94, [220, 50, 40]);
  m.box(.5, .3, -2.3, .65, .42, -1.9, [90, 90, 96]);                    // exhaust
  const chrome = [205, 208, 215], black = [40, 40, 46];
  m.box(-.55, .5, 1.93, .55, .68, 1.99, black); for (let i = 0; i < 4; i++) m.box(-.5 + i * .28, .53, 1.985, -.4 + i * .28, .65, 2.0, chrome); // grille
  for (const s of [-1, 1]) {
    m.box(s * .9 - .14, 1.18, .5, s * .9 + .14, 1.36, .62, rust); m.box(s * 1.0 - .06, 1.2, .5, s * 1.0 + .06, 1.34, .6, chrome); // mirrors
    for (const z of [1.25, -1.3]) m.box(s * .96 - .05, .78, z - .55, s * .96 + .05, .9, z + .55, dark, .03, .05);       // wheel arches
    m.box(s * .955 - .02, .62, -1.6, s * .955 + .02, .66, 1.6, chrome);                                                    // trim line
    m.box(s * .965 - .02, .9, -.45, s * .965 + .02, .95, -.25, chrome);                                                    // door handle
  }
  m.box(-.6, 1.72, -.95, .6, 1.76, .5, black); for (const x of [-.55, .55]) m.box(x - .04, 1.72, -1, x + .04, 1.84, .55, black); // roof rack
  m.box(-.35, 1.84, -.6, .35, 2.1, .15, [140, 100, 60], .04, .04); // a crate on the rack
  m.box(-.03, 1.1, 1.5, .03, 1.2, 1.7, chrome); // bonnet badge
  return { body: m, wheel: { r: .42, w: .32, at: [[-.95, .42, 1.25], [.95, .42, 1.25], [-.95, .42, -1.3], [.95, .42, -1.3]] } };
}
// cars.js adds the rest as window.RR_CARS, in rebuild order; the built-in Clunker stands in for anything missing.
const CARS = window.RR_CARS && RR_CARS.length ? RR_CARS : [{ name: 'Clunker', make: rustBucket }];
const carOf = () => RREcon.carOf ? RREcon.carOf(save) : { tier: RREcon.tier(save.car), stage: 10 };
const carTier = () => Math.min(carOf().tier, CARS.length - 1);
const CAR_NAMES = ['Clunker', 'Family Wagon', 'Trail Truck', 'Hot Hatch', 'Thunder GT', 'Rocket'];
const carName = t => CARS[t]?.name || CAR_NAMES[t] || 'Rocket';

// ---------- Scenery, built in 60 m pieces as the car goes ----------
const CH = 60;
// Trees, bushes and rocks for road piece k, the same every time: drawn by piece(), and what the car can crash into.
const sceneryOf = k => ROAD.scenery(k, CTX);
const near = new Map(); // piece -> the scenery close enough to the road to hit
const hittable = k => { if (!near.has(k)) near.set(k, sceneryOf(k).filter(o => Math.abs(o.u) < OFF + 2)); return near.get(k); };
// The center line: a short, thin dash every 10 m, its color mostly the road's own, so it reads without shouting.
const faded = (line, mid) => line.map((v, i) => Math.round(v * .3 + mid[i] * .7));
function centerDash(m, da, y0, line, mid) { const ca = curveX(da), de = da + 2, ce = curveX(de), ye = roadY(de) + .05; m.quad([ca - .07, y0 + .03, da], [ce - .07, ye, de], [ce + .07, ye, de], [ca + .07, y0 + .03, da], faded(line, mid), 'up'); }
CTX.centerDash = centerDash;
function piece(k) {
  const m = new Mesh(), d0 = k * CH, STEP = 5, rows = CH / STEP, R = ROAD;
  const us = [-170, -120, -82, -55, -38, -27, -19, -13, -RW - 1.5, RW + 1.5, 13, 19, 27, 38, 55, 82, 120, 170];
  for (let i = 0; i < rows; i++) {
    const da = d0 + i * STEP, db = da + STEP, ca = curveX(da), cb = curveX(db);
    for (let j = 0; R.grid !== false && j < us.length - 1; j++) { // (Sky Hop has no ground: its islands are its own)
      const u0 = us[j], u1 = us[j + 1];
      const p00 = [ca + u0, groundY(u0, da), da], p10 = [ca + u1, groundY(u1, da), da], p01 = [cb + u0, groundY(u0, db), db], p11 = [cb + u1, groundY(u1, db), db];
      if (u0 === -RW - 1.5) { m.quad(p00, p01, p11, p10, R.shoulder || [168, 160, 140], 'up'); continue; } // the shoulder under the road
      const col = R.grass[(hash(i + d0, j) * 4) | 0], hi = clamp(((p00[1] + p11[1]) / 2 - roadY(da)) / 34, 0, 1);
      m.quad(p00, p01, p11, p10, [col[0] + (R.hill[0] - col[0]) * hi, col[1] + (R.hill[1] - col[1]) * hi, col[2] + (R.hill[2] - col[2]) * hi], 'up');
    }
    // the road: white edges, grey middle, and a thin, faded center dash (a game road, not a real one: Nick wants it subtle)
    const y0 = roadY(da) + .02, y1 = roadY(db) + .02, E = .32;
    if (R.surface) { R.surface(m, da, db, CTX); continue; } // a road with its own look (planks, snow, roofs)
    const rc = R.road || {};
    for (const [a, b, col] of [[-RW, -RW + E, rc.edge || [250, 250, 250]], [RW - E, RW, rc.edge || [250, 250, 250]], [-RW + E, RW - E, rc.mid || [118, 122, 134]]]) m.quad([ca + a, y0, da], [cb + a, y1, db], [cb + b, y1, db], [ca + b, y0, da], col, 'up');
    if (rc.line !== null && ((da / STEP) | 0) % 2 === 0) centerDash(m, da, y0, rc.line || [255, 210, 70], rc.mid || [118, 122, 134]);
  }
  const shade = new Mesh(); // the scenery's shadows, darkening what they fall on (drawn after, blended)
  for (const o of sceneryOf(k)) { // trees, cacti, rocks...
    const x = curveX(o.d) + o.u, y = groundAt(o.u, o.d), from = m.f.length;
    R.kinds[o.kind]?.draw(m, o, x, y, CTX);
    if (Math.abs(o.u) < 26) castShade(shade, m.f, from, y);
  }
  m.shade = shade;
  R.decor?.(m, k, CTX); // grass, flowers, pebbles
  R.flags.forEach((fd, i) => { if (fd >= d0 && fd < d0 + CH) checkLine(m, fd, i === R.flags.length - 1); });
  if (k === 0 || k === -1) launchPad(m, k);
  return m;
}
// A thing's shadow on the ground: the outline of its points (f, from index a on, world places) pushed along the sun
// onto the ground at its foot y, cut to at most 6 corners and laid on the ground as drawn. Only for things standing on
// the ground at least .6 m tall (not flat ones, not floating ones) within 26 m of the road's middle, where they show:
// kept that tight so the TV holds 60 fps on the busiest roads (Desert Canyon dipped to 57.5 with 40 m and 10 corners).
const SHADE = { X: new Float32Array(4096), Z: new Float32Array(4096), idx: new Int32Array(4096), hull: new Int32Array(4097) };
function castShade(sh, f, a, y) {
  const n = Math.min((f.length - a) / 3, 4096), L = gfx.LIGHT; if (n < 3) return;
  let lo = Infinity, hi = -Infinity;
  for (let i = 0; i < n; i++) { const py = f[a + i * 3 + 1] - y; if (py < lo) lo = py; if (py > hi) hi = py; }
  if (hi < .6 || lo > .5) return;
  for (let i = 0; i < n; i++) { const p = a + i * 3, h = Math.max(0, f[p + 1] - y); SHADE.X[i] = f[p] - L[0] * h / L[1]; SHADE.Z[i] = f[p + 2] - L[2] * h / L[1]; }
  let c = hull2(SHADE.X, SHADE.Z, n, SHADE.idx, SHADE.hull); if (c < 3) return;
  const H = Array.from(SHADE.hull.subarray(0, c));
  while (H.length > 6) { // drop the corner that cuts least off
    let best = 0, bestA = Infinity;
    for (let i = 0; i < H.length; i++) { const p = H[(i + H.length - 1) % H.length], q = H[i], r = H[(i + 1) % H.length]; const ar = Math.abs((SHADE.X[q] - SHADE.X[p]) * (SHADE.Z[r] - SHADE.Z[p]) - (SHADE.Z[q] - SHADE.Z[p]) * (SHADE.X[r] - SHADE.X[p])); if (ar < bestA) { bestA = ar; best = i; } }
    H.splice(best, 1);
  }
  const at = i => { const x = SHADE.X[H[i]], z = SHADE.Z[H[i]]; return [x, groundAt(x - curveX(z), z) + .06, z]; }, c0 = at(0), K = [175, 175, 186]; // (light kept, a little blue)
  for (let i = 1; i < H.length - 1; i++) sh.tri(c0, at(i), at(i + 1), K, 'up');
}
function tree(m, x, y, z, s, round, seed) {
  const h = (round ? 3 : 2.2) * s, r = .24 * s, R = ROAD;
  m.cyl(x, y, z, r, y + h, r * .6, 6, R.bark);
  if (seed % 3 === 0 && !round) { // a pine: three stacked cones
    const g = pick(R.leaves, seed + 2), dk = g.map(v => v * .85);
    for (let i = 0; i < 3; i++) m.cyl(x, y + h * .55 + i * 1.15 * s, z, (1.9 - i * .45) * s, y + h * .55 + (i * 1.15 + 1.9) * s, 0, 8, i & 1 ? dk : g);
  } else if (round) { m.blob(x, y + h + .9 * s, z, 1.5 * s, 1.3 * s, pick(R.leaves, seed), seed); m.blob(x, y + h + 2.2 * s, z, 1.05 * s, .9 * s, pick(R.leaves, seed + 1), seed + 1); }
  else m.blob(x, y + h + .5 * s, z, 2.5 * s, .75 * s, pick(R.leaves, seed + 2), seed);
}
// A checkpoint painted across the road: a row of gold and white tiles, or a black and white checker at the finish.
function checkLine(m, d, finish) {
  const n = 12, w = 2 * RW / n;
  for (let r = 0; r < (finish ? 2 : 1); r++) for (let i = 0; i < n; i++) {
    const za = d + r * .7, zb = za + .7, ya = surf(roadY, za) + .045, yb = surf(roadY, zb) + .045, ca = surf(curveX, za), cb = surf(curveX, zb), u0 = -RW + i * w, u1 = u0 + w;
    const col = finish ? ((i + r) & 1 ? [30, 30, 36] : [250, 250, 250]) : (i & 1 ? [255, 200, 40] : [250, 250, 250]);
    m.quad([ca + u0, ya, za], [cb + u0, yb, zb], [cb + u1, yb, zb], [ca + u1, ya, za], col, 'up');
  }
}
// The launcher is just a spring and a small peg it pushes from, so the car stays in view.
const PEG = -4.3; // the back stop the spring pushes from; the plate rests against the car's back bumper
function launchPad(m, k) {
  if (k !== 0) return;
  const y = roadY(0);
  m.box(-.55, y, PEG - .5, .55, y + .9, PEG, [80, 84, 96], .06, .06); // the peg
  m.box(-.7, y, PEG - .7, .7, y + .06, PEG + .2, [255, 200, 40]);      // its footing
}
// The push plate: low, so the car stays in view. It rides on the spring and shoves the car off.
function plateMesh() {
  const m = new Mesh();
  m.box(-.85, .08, -.3, .85, 1.05, 0, [255, 200, 40], .04, 0);
  for (const z of [.001, -.301]) for (let i = 0; i < 3; i++) m.box(-.75 + i * .55, .3, z - .03, -.5 + i * .55, .85, z + .03, [36, 36, 42]); // hazard stripes, front and back
  m.box(-.9, 0, -.45, .9, .1, .05, [60, 62, 70]);       // its sled
  return m;
}
// The spring: a coil one unit long along +z, stretched to fit. It grows bigger, thicker and warmer with Launcher levels.
const springLook = L => { const k = Math.sqrt(clamp(L / RREcon.MAX.launcher, 0, 1)); return { r: .3 + .3 * k, t: .05 + .07 * k, col: [200 + 55 * k, 205 - 25 * k, 220 - 170 * k] }; };
function springMesh(L) {
  const m = new Mesh(true), { r: R, t, col } = springLook(L), coils = 6 + Math.round(L * 5 / RREcon.MAX.launcher), N = coils * 12, h = R + .08;
  for (let i = 0; i < N; i++) {
    const a0 = i / 12 * 6.2832, a1 = (i + 1) / 12 * 6.2832, z0 = i / N, z1 = (i + 1) / N;
    const p = (a, z, r) => [Math.cos(a) * r, h + Math.sin(a) * r, z];
    m.quad(p(a0, z0, R - t), p(a1, z1, R - t), p(a1, z1, R + t), p(a0, z0, R + t), col, [0, h, (z0 + z1) / 2]);
    m.quad(p(a0, z0 - t * .12, R), p(a1, z1 - t * .12, R), p(a1, z1 + t * .12, R), p(a0, z0 + t * .12, R), col.map(v => v * .85), [0, h, (z0 + z1) / 2]);
  }
  return m;
}
const backdropMesh = () => ROAD.backdrop ? ROAD.backdrop(CTX) : mountainsMesh();
function mountainsMesh() {
  const m = new Mesh(), R = ROAD.mountain;
  for (let i = 0; i < 40; i++) {
    const a = i / 40 * 6.2832, b = (i + 1) / 40 * 6.2832, D = 650, h = 50 + 100 * hash(i, 3), h2 = 50 + 100 * hash((i + 1) % 40, 3), mid = (a + b) / 2, hm = Math.max(h, h2) + 30 * hash(i, 9);
    m.quad([Math.cos(a) * D, -30, Math.sin(a) * D], [Math.cos(b) * D, -30, Math.sin(b) * D], [Math.cos(b) * D, h2, Math.sin(b) * D], [Math.cos(a) * D, h, Math.sin(a) * D], R, 'flat');
    m.tri([Math.cos(a) * D, h, Math.sin(a) * D], [Math.cos(b) * D, h2, Math.sin(b) * D], [Math.cos(mid) * D, hm, Math.sin(mid) * D], R.map(v => v * 1.06), 'flat');
  }
  return m;
}

// ---------- Light ----------
// Each road's light rig (gfx.js RIG0 says what the numbers are): where the sun is, how warm it is, the sky's light on
// faces looking up and the ground's on faces looking down. The scenery bakes it in, and the car, lit live, wears the
// same one, so the car sits in the scene; its shadow falls away from the same sun. Looking down the road (+z), the
// screen's right is world -x, so dir [-x, +y, -z] is a sun behind the camera, up and to the right.
const LIGHTS = {
  meadow: { dir: [-.45, .82, -.36], sun: [.55, .52, .47], sky: [.62, .63, .67], ground: [.50, .48, .45] },
  desert: { dir: [-.55, .70, -.46], sun: [.62, .54, .42], sky: [.62, .63, .68], ground: [.60, .50, .40] },   // hot, warm sand bouncing up
  snow: { dir: [-.35, .88, -.32], sun: [.50, .50, .50], sky: [.60, .64, .72], ground: [.62, .64, .68] },     // high white sun, the snow lights the underside
  beach: { dir: [-.60, .62, -.50], sun: [.64, .55, .42], sky: [.58, .62, .70], ground: [.58, .53, .45] },    // lower, golden
  city: { dir: [-.42, .80, -.42], sun: [.54, .52, .48], sky: [.58, .62, .70], ground: [.46, .46, .48] },
  volcano: { dir: [-.50, .64, -.58], sun: [.56, .44, .36], sky: [.60, .55, .58], ground: [.74, .42, .28] },  // low red sun, lava glowing from below
  sky: { dir: [-.40, .85, -.36], sun: [.56, .53, .48], sky: [.62, .66, .74], ground: [.64, .66, .70] },      // Sky Hop: bright, the clouds below light the underside
};
const rigOf = () => ROAD.light || LIGHTS[ROAD.id] || LIGHTS.meadow;
// Glass, chrome and lamps flash as they turn to bounce the sun at the camera (cars.js's own colors). 0 to 1.
const SHINE = { '62,92,122': .55, '208,212,220': .45, '255,238,150': .3, '70,96,120': .55, '205,208,215': .45 };
const shiny = (r, g, b) => SHINE[r + ',' + g + ',' + b] || 0;

// ---------- The car's shadow ----------
// Cast from the car's own shape along the road's sun, onto the ground under it, and drawn darkening what it lands on.
// The points of the car that can make its outline from the light (for any way the car turns, tips or flies) are found
// once a car; each frame only those few dozen are pushed along the light and wrapped in an outline.
function shadowPoints(body, wheel) {
  const f = body.f, seen = new Set(), P = [];
  const add = (x, y, z) => { const k = Math.round(x * 50) + ',' + Math.round(y * 50) + ',' + Math.round(z * 50); if (!seen.has(k)) { seen.add(k); P.push(x, y, z); } };
  for (let i = 0; i < f.length; i += 3) add(f[i], Math.max(0, f[i + 1]), f[i + 2]);
  for (const w of wheel.at) for (let i = 0; i < 10; i++) { const a = i / 10 * 6.2832; for (const s of [-1, 1]) add(w[0] + s * wheel.w / 2, Math.max(0, w[1] + Math.cos(a) * wheel.r), w[2] + Math.sin(a) * wheel.r); }
  const n = P.length / 3, keep = new Set(), X = new Float32Array(n), Z = new Float32Array(n), idx = new Int32Array(n), hull = new Int32Array(n + 1);
  // light from all round, from low (15 degrees) to straight down
  for (const el of [.26, .5, .8, 1.1, 1.4]) for (let az = 0; az < 16; az++) {
    const a = az / 16 * 6.2832, ly = Math.sin(el), lx = Math.cos(el) * Math.cos(a), lz = Math.cos(el) * Math.sin(a);
    for (let i = 0; i < n; i++) { const y = P[i * 3 + 1]; X[i] = P[i * 3] - lx * y / ly; Z[i] = P[i * 3 + 2] - lz * y / ly; }
    const h = hull2(X, Z, n, idx, hull); for (let i = 0; i < h; i++) keep.add(hull[i]);
  }
  const out = new Float32Array(keep.size * 3); let j = 0; for (const i of keep) { out[j++] = P[i * 3]; out[j++] = P[i * 3 + 1]; out[j++] = P[i * 3 + 2]; }
  return out;
}
// The convex outline of n points (X, Z): writes its corners' indexes, in order, into hull and returns how many.
// idx is scratch space. (Andrew's monotone chain.)
function hull2(X, Z, n, idx, hull) {
  for (let i = 0; i < n; i++) idx[i] = i;
  const sorted = idx.subarray(0, n).sort((a, b) => X[a] - X[b] || Z[a] - Z[b]);
  const cross = (o, a, b) => (X[a] - X[o]) * (Z[b] - Z[o]) - (Z[a] - Z[o]) * (X[b] - X[o]);
  let k = 0;
  for (let i = 0; i < n; i++) { const p = sorted[i]; while (k >= 2 && cross(hull[k - 2], hull[k - 1], p) <= 0) k--; hull[k++] = p; }
  for (let i = n - 2, t = k + 1; i >= 0; i--) { const p = sorted[i]; while (k >= t && cross(hull[k - 2], hull[k - 1], p) <= 0) k--; hull[k++] = p; }
  return Math.max(0, k - 1);
}
/**
 * The car's contact shadow (Nick, 2026-12-15: the car looked like it hovered, because the sun's shadow falls off to one
 * side and nothing darkened the road right under the tires). Ambient occlusion, faked: a soft, faint footprint of the
 * whole car straight down, and a darker soft patch under each tire where it meets the road. Drawn in every graphics
 * setting, real sun shadows or not; it fades as the car leaves the ground. mB: the wheels' base matrix (on the ground).
 */
const CT = { xyz: new Float32Array(512 * 9 * 3 + 4 * 14 * 9), k: new Float32Array(512 * 9 + 4 * 14 * 3), X: new Float32Array(512), Z: new Float32Array(512) };
function contactShadow(mB, gx, gy, gz, sz, sx, high) {
  const show = clamp(1 - high / 1.1, 0, 1), draw = gfx.contact ? (x, k, n) => gfx.contact(x, k, n, mI) : (x, k, n) => gfx.shadow(x, k, n, mI);
  if (show <= 0) { draw(CT.xyz, CT.k, 0); return; }
  const P = carModel.shadow, n = Math.min(P.length / 3, 512), m = mB, xyz = CT.xyz, K = CT.k; let v = 0;
  const yAt = (x, z) => gy + sz * (z - gz) + sx * (x - gx) + .03;
  const put = (x, z, k) => { xyz[v * 3] = x; xyz[v * 3 + 1] = yAt(x, z); xyz[v * 3 + 2] = z; K[v++] = k; };
  // the footprint: the car's outline seen from straight above, faint in the middle and fading out well past its edge
  for (let i = 0; i < n; i++) { const x = P[i * 3], z = P[i * 3 + 2]; CT.X[i] = m[0] * x + m[8] * z + m[12]; CT.Z[i] = m[2] * x + m[10] * z + m[14]; }
  const h = hull2(CT.X, CT.Z, n, SH.idx, SH.hull);
  if (h >= 3) {
    let cx = 0, cz = 0; for (let i = 0; i < h; i++) { cx += CT.X[SH.hull[i]]; cz += CT.Z[SH.hull[i]]; } cx /= h; cz /= h;
    const D = 1 - .24 * show, grow = .2; // (each corner pushed out from the middle by 20 cm for the soft edge)
    for (let i = 0; i < h; i++) {
      const p = SH.hull[i], q = SH.hull[(i + 1) % h], ax = CT.X[p], az = CT.Z[p], bx = CT.X[q], bz = CT.Z[q];
      const la = Math.hypot(ax - cx, az - cz) || 1, lb = Math.hypot(bx - cx, bz - cz) || 1;
      const ox = ax + (ax - cx) / la * grow, oz = az + (az - cz) / la * grow, px = bx + (bx - cx) / lb * grow, pz = bz + (bz - cz) / lb * grow;
      put(cx, cz, D); put(ax, az, D); put(bx, bz, D);
      put(ax, az, D); put(ox, oz, 1); put(px, pz, 1);
      put(ax, az, D); put(px, pz, 1); put(bx, bz, D);
    }
  }
  // under each tire: a soft oval, darkest where the tire touches
  const W = carModel.wheel, rx = W.w * .5 + .12, rz = W.r * .75 + .1, DK = 1 - .5 * show, SEG = 14;
  for (const w of W.at) {
    const x0 = m[0] * w[0] + m[8] * w[2] + m[12], z0 = m[2] * w[0] + m[10] * w[2] + m[14];
    for (let i = 0; i < SEG; i++) {
      const a = i / SEG * 6.2832, b = (i + 1) / SEG * 6.2832;
      const ex = (t, r) => x0 + (m[0] * Math.cos(t) * rx * r + m[8] * Math.sin(t) * rz * r), ez = (t, r) => z0 + (m[2] * Math.cos(t) * rx * r + m[10] * Math.sin(t) * rz * r);
      put(x0, z0, DK); put(ex(a, 1), ez(a, 1), 1); put(ex(b, 1), ez(b, 1), 1);
    }
  }
  draw(xyz, K, v);
}
// Scratch space for the shadow, sized for the biggest car's points and reused every frame.
const SH = { X: new Float32Array(512), Z: new Float32Array(512), nx: new Float32Array(512), nz: new Float32Array(512), idx: new Int32Array(512), hull: new Int32Array(513), xyz: new Float32Array(512 * 9 * 3), k: new Float32Array(512 * 9) };
/**
 * Draws the car's shadow. m: the car body's matrix. Ground under the car: a plane through (gx, gy, gz) rising sz a
 * meter along the road and sx a meter across it. high: how far the car is above it.
 */
function carShadow(m, gx, gy, gz, sz, sx, high) {
  const P = carModel.shadow, n = Math.min(P.length / 3, 512), L = gfx.LIGHT;
  if (SH.X.length < n) return;
  // In the air the shadow slides along the light as the car climbs, but only so far (1.5 m), so it still shows
  // where the car will come down; and it fades and softens the higher the car flies.
  const across = Math.hypot(L[0], L[2]) / L[1], drop = Math.max(0, high - 1.5 / across);
  const den = L[1] - sz * L[2] - sx * L[0];
  let cx = 0, cz = 0;
  for (let i = 0; i < n; i++) {
    const x = P[i * 3], y = P[i * 3 + 1], z = P[i * 3 + 2];
    const wx = m[0] * x + m[4] * y + m[8] * z + m[12], wy = m[1] * x + m[5] * y + m[9] * z + m[13] - drop, wz = m[2] * x + m[6] * y + m[10] * z + m[14];
    const t = (wy - gy - sz * (wz - gz) - sx * (wx - gx)) / den;
    SH.X[i] = wx - t * L[0]; SH.Z[i] = wz - t * L[2];
  }
  const h = hull2(SH.X, SH.Z, n, SH.idx, SH.hull); if (h < 3) return;
  for (let i = 0; i < h; i++) { cx += SH.X[SH.hull[i]]; cz += SH.Z[SH.hull[i]]; } cx /= h; cz /= h;
  const fly = clamp(high / 8, 0, 1), dark = .4 * (1 - .75 * fly), soft = .14 + .5 * fly; // light kept: 1 - dark at its middle
  const yAt = (x, z) => gy + sz * (z - gz) + sx * (x - gx) + .035;
  const xyz = SH.xyz, K = SH.k; let v = 0;
  const put = (x, z, k) => { xyz[v * 3] = x; xyz[v * 3 + 1] = yAt(x, z); xyz[v * 3 + 2] = z; K[v++] = k; };
  // each corner's outward direction: the sum of its two edges' outward normals (the outline runs counterclockwise)
  const X = SH.X, Z = SH.Z, H = SH.hull, NX = SH.nx, NZ = SH.nz;
  for (let i = 0; i < h; i++) {
    const a = H[(i + h - 1) % h], b = H[i], c = H[(i + 1) % h];
    const e1x = Z[b] - Z[a], e1z = X[a] - X[b], e2x = Z[c] - Z[b], e2z = X[b] - X[c], l1 = Math.hypot(e1x, e1z) || 1, l2 = Math.hypot(e2x, e2z) || 1;
    const nx = e1x / l1 + e2x / l2, nz = e1z / l1 + e2z / l2, l = Math.hypot(nx, nz) || 1; NX[i] = nx / l * soft / 2; NZ[i] = nz / l * soft / 2;
  }
  // a dark middle, pulled in by half the soft edge, and a soft edge out to half beyond the true outline
  const D = 1 - dark;
  for (let i = 0; i < h; i++) {
    const j = (i + 1) % h, p = H[i], q = H[j];
    const ax = X[p] - NX[i], az = Z[p] - NZ[i], bx = X[q] - NX[j], bz = Z[q] - NZ[j], ox = X[p] + NX[i], oz = Z[p] + NZ[i], px = X[q] + NX[j], pz = Z[q] + NZ[j];
    put(cx, cz, D); put(ax, az, D); put(bx, bz, D);
    put(ax, az, D); put(ox, oz, 1); put(px, pz, 1);
    put(ax, az, D); put(px, pz, 1); put(bx, bz, D);
  }
  gfx.shadow(xyz, K, v, mI);
}

// ---------- Drawing ----------
const canvas = $('view');
let gfx = null;
const GL_OPTS = { aa: !TV }; // smooth edges on phones, tablets and computers; the TV keeps its frames instead
try { gfx = Gfx(canvas, GL_OPTS); } catch (e) { console.log('WebGL failed: ' + e.message); }
if (!gfx) { $('nogl').hidden = false; $('title').hidden = true; return; }
const pieces = new Map(), meshes = {}, hazardMeshes = {}; // hazardMeshes: the loaded road's own hazards, by kind
const springs = new Map(); // the launcher's spring for each Launcher level in use (players can differ), baked in the road's light
let carModel, wheelMesh, flameMesh = null, shownTier = -1, shownStage = -1;
// The car for the Car level: rebuilt every RREcon.CAR_EVERY levels (garage.js), so this runs again then.
// Each player's car, built once per kind and stage and shared by everyone driving the same one (seat.car).
const carCache = new Map();
function setCar(t = carTier(), stage = carOf().stage) {
  const key = t + ':' + stage;
  let c = carCache.get(key); if (!c) { c = makeCar(t, stage); carCache.set(key, c); }
  seat.car = c; ({ model: carModel, wheel: wheelMesh, flame: flameMesh } = c);
  shownTier = t; shownStage = stage;
  for (const [k, o] of carCache) if (!seats.some(s => s.car === o)) { o.model.body.free(); o.wheel.free(); o.flame?.free(); carCache.delete(k); } // nobody drives it now
}
function makeCar(t, stage) {
  let car; try { car = CARS[t].make(stage); } catch (e) { console.log('car ' + t + ': ' + e.message); car = rustBucket(); }
  let top = 1.6; { const f = car.body.f; if (f && f.length) { top = -9; for (let i = 1; i < f.length; i += 3) top = Math.max(top, f[i]); } } // the car's highest point, for name tags
  car.body.shine = shiny;
  const model = { body: gfx.upload(car.body, true), wheel: car.wheel, flameAt: car.flame?.at, top, mast: car.mast || [0, top, -.1], shadow: shadowPoints(car.body, car.wheel) };
  let w = car.tire; if (!w) { w = new Mesh(); w.wheel(car.wheel.r, car.wheel.w, 24, [38, 38, 46], [200, 202, 212]); }
  w.shine = shiny;
  return { model, wheel: gfx.upload(w, true), flame: car.flame ? gfx.upload(car.flame.mesh, true) : null };
}
function buildModels() {
  carModel = null; carCache.clear(); for (const s of seats) s.car = null; gfx.light(rigOf()); for (const s of seats) asSeat(s, () => setCar()); RRPlay.meshes(gfx); // (a new context: the old buffers are gone)
  meshes.glider = gfx.upload(RR_GLIDER(), true); // (cars.js)
  roadMeshes(false);
}
canvas.addEventListener('webglcontextlost', e => { e.preventDefault(); lost = true; });
canvas.addEventListener('webglcontextrestored', () => { pieces.clear(); shades.clear(); try { gfx = Gfx(canvas, GL_OPTS); buildModels(); lost = false; } catch {} });
let lost = false;
// The road is short enough to keep every piece once built (about 2 MB). Building one costs a few ms on the TV, so one
// a frame: the nearest missing one in view first, then the rest of the road while nobody is driving.
let LAST_PIECE = Math.ceil((roadEnd() + 220) / CH);
let visFirst = 0, visLast = 0;
const visTris = () => { let n = 0; for (let k = visFirst; k <= visLast; k++) n += (pieces.get(k)?.n || 0) + (shades.get(k)?.n || 0); return Math.round(n / 3); }; // (with the scenery's shadows)
const shades = new Map(); // piece -> its scenery's shadows
function addPiece(k) { const m = piece(k); pieces.set(k, gfx.upload(m)); if (m.shade.count) shades.set(k, gfx.upload(m.shade)); }
function keepPieces(d, all) {
  const first = Math.floor((d - 30) / CH), last = Math.floor((d + 360) / CH);
  let built = false;
  for (let k = first; k <= last; k++) if (!pieces.has(k)) { addPiece(k); built = true; if (!all) break; }
  if (!built && S.mode !== 'run' && S.mode !== 'stop') for (let k = -1; k <= LAST_PIECE; k++) if (!pieces.has(k)) { addPiece(k); break; }
  visFirst = first; visLast = last;
  return [first, last];
}

// Drawing resolution: full on the TV unless frames come slowly, then a step down (kept for next time).
let scale = window.rrFixedScale || 1, fastFrames = 0; // (the split-screen test fixes it: split-bench.js)
function resize() {
  const dpr = Math.min(window.devicePixelRatio || 1, 2), w = Math.round((canvas.clientWidth || innerWidth) * dpr * scale), h = Math.round((canvas.clientHeight || innerHeight) * dpr * scale);
  if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
}
addEventListener('resize', resize); resize();

// ---------- The car's state ----------
let runId = 0;
// smoke (in each seat): puffs from a damaged car: x, y, z, age
// dust (in each seat): kicked up by a landing or a crash, in the world: x, y, z, drift x, y, z, age
// The body on its springs and how it points (display only: none of it changes the car's speed or where it goes).
// bh heave (m), bp pitch, br roll (rad) and their rates; hd heading off the road's line, hk a crash's knock to it;
// ws the front wheels' steer; ap the nose's tilt in the air (gp on the ground).
const BODY0 = { bh: 0, bhv: 0, bp: 0, bpv: 0, br: 0, brv: 0, hd: 0, hk: 0, hkv: 0, ws: 0, ap: 0, apv: 0, gp: 0 };
const newCar = () => Object.assign({
  mode: 'title',  // title, ready, pull, run, stop, end, pause
  d: 0, u: 0, v: 0, vu: 0, drift: 0, spin: 0, pull: 0, power: 0, pullT: 0, perfect: false,
  flag: 0, coins: 0, topSpeed: 0, runT: 0, stopT: 0, far: 0, hop: false, landT: -9, scrape: 0, finished: false, bonkD: -99, damage: 0, shake: 0,
  springD: -1.9, // where the plate is
  // in the air: off a ramp, y is the car's bottom and vy its climb; gliding once the glider's wings are open
  air: false, y: 0, vy: 0, gliding: false, glided: false, glideT: 0, ramp: null, airT: 0, jumps: 0, gotPart: false, earned: false,
  launchV: 0, pushT: 0, ringT: -1, ringA: 0, vn: 0,
}, BODY0);
// Where the car was one step ago, to draw it between steps (frame).
const newPrev = () => ({ d: 0, u: 0, y: 0, air: false, spin: 0, bh: 0, bp: 0, br: 0, hd: 0, hk: 0, ws: 0, ap: 0, springD: -1.9, ringT: -1, runT: 0 });
function keepPrev() { for (const k in PREV) PREV[k] = S[k]; }
// Where the car's wheels rest at (u, d): the road, or the grass and hills beside it.
const baseY = (u, d) => Math.abs(u) > RW ? groundAt(-u, d) + .02 : surf(roadY, d) + .02;
const stats = () => RREcon.stats(save); // launch, top, roll, climb, income: see economy.js
const newInput = () => ({ keys: new Set(), phone: 0, phoneAt: 0, touch: 0, lift: 0, liftAt: 0 });

// ---------- Seats: one per player ----------
// Everything that belongs to one player's car lives in their seat: the car (S), where it was a step ago (PREV), what
// they are pressing (input), which of the road's things they have hit, their camera and the dust and smoke behind them.
// The game works on one seat at a time: useSeat() points S, PREV, input and the rest at it. With one player there is
// one seat and nothing else changes. Keeping each player's state in their own seat means one player's phone can never
// move another player's car (the bug House Horde's lanes were built to avoid).
const newCam = () => ({ x: 0, y: 4, z: -12, ax: 0, ay: 1, az: 0, fov: 1, shift: 0 });
// drive: the save whose levels this car has (stats, the car, extras); bank: the garage its coins go to; key: where the
// bank is kept; borrow: driving the TV game's car on a road this player hasn't reached yet (see fitSeat).
const makeSeat = n => ({ n, m: -1, seenAt: [0, 0, 0], drive: save, bank: save, key: SAVE_KEY, borrow: false, car: null, person: null, S: newCar(), PREV: newPrev(), input: newInput(), hits: [], hitV: [], thingAt: 0, smoke: [], dust: [], cam: newCam(), camD: null, wing: 0, snap: true, modeAt: 0, toast: '', toastAt: 0, result: null, sentButton: '', sentFly: false });
const seats = [makeSeat(0)];
let seat = seats[0], S = seat.S, PREV = seat.PREV, input = seat.input, smoke = seat.smoke, dust = seat.dust, cam = seat.cam;
function useSeat(s) { seat = s; S = s.S; PREV = s.PREV; input = s.input; smoke = s.smoke; dust = s.dust; cam = s.cam; save = s.drive; if (s.car) ({ model: carModel, wheel: wheelMesh, flame: flameMesh } = s.car); }
buildModels(); // (each seat's car needs the seats)
const MAX_SEATS = 4;
// What the phones and the TV say to each other has a version. A phone with an older page than the TV reloads itself
// (once), and then picks the same person again. Raise it with every change to the messages (controller.html too).
const LINK_V = 3;
// ---------- The family: who plays, as in House Horde ----------
// Six people, each with a name, a face, a colour and a pattern (no two share a colour or a pattern). Each phone picks
// who is playing on it and can change their own name, face, colour and pattern; the TV keeps the list (rr-family).
// Someone another phone is playing can't be picked twice. A seat nobody has picked for yet shows as "Player 2" etc.
const FACES = ['👨', '👩', '👧', '👦', '🧔', '👵', '👴', '👶', '🧑', '🦸', '🥷', '🤖', '🦄', '🐱'];
const PATS = ['Stripes', 'Dots', 'Checks', 'Zigzag', 'Grid', 'Waves'];
const PAL = ['#4aa3ff', '#ff5a5f', '#ffc83d', '#3ddc84', '#b47cff', '#ff8a3d', '#2fd6c8', '#ff6fb5', '#9aa7b8'];
const FAM0 = [['Dad', '👨'], ['Mom', '👩'], ['Ava', '👧'], ['Leo', '👦'], ['Gran', '👵'], ['Max', '🧑']].map(([n, e], i) => ({ n, e, c: PAL[i], p: i }));
const okName = v => typeof v === 'string' && v.trim() !== '';
// Anything read back from storage is checked, and clashing colours or patterns are moved to free ones.
function famValid(o) {
  const ms = Array.isArray(o?.members) ? o.members : [];
  const f = FAM0.map((d, i) => { const m = ms[i] && typeof ms[i] === 'object' ? ms[i] : {}; return { n: okName(m.n) ? m.n.trim().slice(0, 10) : d.n, e: FACES.includes(m.e) ? m.e : d.e, c: PAL.includes(m.c) ? m.c : d.c, p: Number.isInteger(m.p) && m.p >= 0 && m.p < PATS.length ? m.p : d.p }; });
  const cs = new Set(), ps = new Set();
  for (const m of f) {
    if (cs.has(m.c)) m.c = PAL.find(c => !cs.has(c) && !f.some(z => z !== m && z.c === c)); cs.add(m.c);
    if (ps.has(m.p)) m.p = PATS.findIndex((_, q) => !ps.has(q) && !f.some(z => z !== m && z.p === q)); ps.add(m.p);
  }
  return f;
}
const family = famValid((() => { try { return JSON.parse(localStorage.getItem('rr-family')); } catch { return null; } })());
const famStore = () => { try { localStorage.setItem('rr-family', JSON.stringify({ members: family })); } catch {} };
let famVer = 0; // goes up with every change, so the lane labels know to redraw
// How a seat looks: its person, or (nobody picked yet) "Player N" in the first colour and pattern no one else is using.
function lookOf(s) {
  if (s.m >= 0) { const m = family[s.m]; return { name: m.n, face: m.e, color: m.c, pattern: PATS[m.p] }; }
  const used = seats.filter(o => o !== s && (o.m >= 0 || o.n < s.n)).map(lookOf);
  const color = PAL.find(c => !used.some(u => u.color === c)), pattern = PATS.find(p => !used.some(u => u.pattern === p));
  return { name: 'Player ' + (s.n + 1), face: '', color, pattern };
}
const playedBy = i => seats.find(s => s.m === i);
// A phone picks who it is ('F i'): not someone another seat is playing.
function pickMember(s, i) {
  if (!Number.isInteger(i) || i < -1 || i >= family.length) return false;
  if (i >= 0) { const o = playedBy(i); if (o && o !== s) return false; }
  s.m = i; famVer++;
  if (s.n && !['pull', 'run', 'stop'].includes(s.S.mode)) fitSeat(s); // (mid-run: from the next round)
  return true;
}
// A phone changes its own person ('N i what value'). Taking a colour or pattern from someone who isn't playing swaps
// it with them; from someone who is, it's refused.
function editMember(s, i, what, v) {
  if (s.m !== i || !family[i]) return false;
  const m = family[i];
  if (what === 'name') { if (!okName(v)) return false; m.n = v.trim().slice(0, 10); }
  else if (what === 'face') { if (!FACES.includes(v)) return false; m.e = v; }
  else if (what === 'color' || what === 'pattern') {
    const k = what === 'color' ? 'c' : 'p', val = k === 'c' ? v : PATS.indexOf(v);
    if (k === 'c' ? !PAL.includes(val) : val < 0) return false;
    const o = family.find(z => z !== m && z[k] === val);
    if (o) { if (playedBy(family.indexOf(o))) return false; o[k] = m[k]; }
    m[k] = val;
  } else return false;
  famVer++; famStore(); return true;
}
// ---------- Each person's own garage ----------
// With others playing, each person drives from their own garage (rr-person-N: coins, levels, roads, as a game's
// save), on whatever road the TV game is on. On a road they haven't reached yet they borrow the TV game's car, and
// their coins still go to their own garage (Nick, 2026-12-13). They shop on their phone. The first player, and anyone
// who hasn't picked who they are, plays the TV game itself; so does everyone with Settings' "Players: Family game".
const PERSON = i => 'rr-person-' + i;
function personSave(i) {
  let o = null; try { o = JSON.parse(localStorage.getItem(PERSON(i))); } catch {}
  o = Object.assign({ coins: 0, best: 0, runs: 0, launcher: 0, car: 0, income: 0, glider: 0, parts: {}, road: 0, open: 0, roads: [], perRoad: 1 }, o && typeof o === 'object' ? o : {});
  if (!Array.isArray(o.roads)) o.roads = [];
  if (RREcon.unlocked) o.open = Math.min(ROADS.length - 1, Math.max(o.open | 0, RREcon.unlocked(o)));
  return o;
}
// Teamwork (the default) or Rivals, picked before a round with others (hhModes in link.js, the party kit)
const MODES = window.hhModes || { list: [{ id: 'team', name: 'Teamwork', icon: '🤝', line: '' }, { id: 'rivals', name: 'Rivals', icon: '🏁', line: '' }], of: id => MODES.list.find(m => m.id === id) || MODES.list[0] }; // (link.js isn't loaded in the headless sim)
const team = () => settings.play !== 'rivals';
const ownGarage = s => s.n > 0 && s.m >= 0 && !team();
// Points a seat at its garage and car for the road being played. Only between runs (a car never changes mid-run).
function fitSeat(s) {
  if (!ownGarage(s)) { s.person = null; s.drive = s.bank = seats[0].bank; s.key = SAVE_KEY; s.borrow = false; }
  else {
    if (!s.person || s.person.m !== s.m) s.person = { m: s.m, save: personSave(s.m) };
    const b = s.person.save; s.bank = b; s.key = PERSON(s.m);
    s.borrow = roadNow > (b.open | 0);
    if (!s.borrow) swapLevels(b.road | 0, roadNow, b);
    s.drive = s.borrow ? seats[0].bank : b;
  }
  asSeat(s, () => { setCar(); markThings([s]); });
}
// A phone buys from its own garage ('G kind'), for its garage's road: the one being played, or (while borrowing)
// the furthest it has reached.
function phoneBuy(s, kind) {
  if (!ownGarage(s) || !s.person) return false;
  if (s.borrow) return false;
  const b = s.bank, r = b.road | 0, kinds = RREcon.shop(RREcon.EXTRAS[ROADS[r].extra] ? ROADS[r].extra : null);
  if (!kinds.includes(kind) || !RREcon.buy(b, kind)) return false;
  if (RREcon.unlocked) b.open = Math.min(ROADS.length - 1, Math.max(b.open | 0, RREcon.unlocked(b)));
  asSeat(s, store);
  if (!['pull', 'run', 'stop'].includes(s.S.mode)) fitSeat(s); // a new part shows on the car right away (between runs)
  return true;
}
// What the phone's garage shows: the coins, the road, and each thing to buy with its level and price.
function shopFor(s) {
  if (!ownGarage(s) || !s.person) return null;
  const b = s.bank, r = b.road | 0, x = ROADS[r].extra, kinds = RREcon.shop(RREcon.EXTRAS[x] ? x : null);
  // a road this person hasn't reached in their own garage: nothing to buy for it (the phone always shows the TV's road)
  if (s.borrow) return { coins: b.coins | 0, road: ROADS[roadNow].name, borrow: true, items: [] };
  const NAME = { launcher: 'Launcher', car: 'Car', income: 'Coins' }, ICON = { launcher: '🎯', car: '🔧', income: '🪙' };
  return { coins: b.coins | 0, road: ROADS[r].name, borrow: s.borrow, items: kinds.map(k => { const lv = b[k] | 0, p = RREcon.price(k, lv, b), E = RREcon.EXTRAS[k]; return { k, name: E ? E.name : NAME[k], icon: E ? '✨' : ICON[k], lv, max: RREcon.MAX[k], price: p === Infinity ? 0 : p, can: p < Infinity && b.coins >= p, locked: !!E && lv < 1 }; }) };
}
// Runs a function as another seat, then goes back to the one that was current.
function asSeat(s, f) { const was = seat; useSeat(s); try { return f(); } finally { useSeat(was); } }
RRPlay.setManual(settings.boosters === 'button');
// The glider's nose, with the "Glider: up and down" setting: +1 up (holds height, costs speed), -1 down (dives, gains
// speed). Up and Down on a remote, or the phone's finger moving up and down while gliding.
const pitchInput = () => {
  let p = (input.keys.has('ArrowUp') ? 1 : 0) - (input.keys.has('ArrowDown') ? 1 : 0);
  if (performance.now() - input.liftAt < 600) p += input.lift;
  return clamp(p, -1, 1);
};
const steerInput = () => {
  let s = (input.keys.has('ArrowRight') ? 1 : 0) - (input.keys.has('ArrowLeft') ? 1 : 0);
  if (performance.now() - input.phoneAt < 600) s += input.phone;
  return clamp(s + input.touch, -1, 1);
};

// ---------- Game steps, 60 a second whatever the frame rate, so every device pays the same ----------
const DT = 1 / 60, PULL_PERIOD = 1.6, GOLD = .86, BACK = 1.5;
// A cone, puddle or bush on a road of rolling hills takes a smaller share of the speed: down in a valley the car is
// carrying what the hill gave it too, and losing a quarter of that would leave it nothing for the next climb.
const soft = k => ROAD.crests ? 1 - (1 - k) * .6 : k;
let clock = 0; // seconds of game steps, in every mode: what turns Sky Hop's fans and slides its bumpers
function step() {
  recGhost(); // (where the car is now, before it moves: its place at runT)
  keepPrev();
  if (!seat.n) clock += DT; // (once a step, however many players)
  const st = stats();
  if (S.mode === 'pull') {
    S.pullT += DT;
    const t = (S.pullT / PULL_PERIOD) % 1; S.power = t < .5 ? t * 2 : 2 - t * 2; // up, then down
    S.pull += (S.power * BACK - S.pull) * Math.min(1, DT * 14);
    S.d = -S.pull; S.springD = S.d - 1.95;
    if (S.pullT > 9) letGo(); // nobody pressed: off it goes anyway
    return;
  }
  if (S.mode !== 'run' && S.mode !== 'stop') { if (S.springD < -1.95) S.springD = Math.min(-1.95, S.springD + DT * 30); return; }
  S.runT += DT;
  if (S.mode === 'run' && !S.air && Math.abs(S.u) > RW && S.v > 3 && S.runT - (seat.grassAt || 0) > .35) { seat.grassAt = S.runT; hapt('grass'); } // a rumble on the grass
  const v0 = S.v, side0 = S.vu + S.drift;
  if (S.net) { // dropped into a gap's safety net (City Rooftops): sink into it, bounce, and the run ends there
    const n = S.net; n.t += DT;
    S.v = Math.max(0, S.v - 14 * DT); S.d += (n.d - S.d) * Math.min(1, DT * 3); S.u += (clamp(S.u, -RW + 1, RW - 1) - S.u) * Math.min(1, DT * 4);
    S.vy -= 9.8 * DT; S.y += S.vy * DT; S.ap += (0 - S.ap) * Math.min(1, DT * 3); S.apv = 0;
    if (S.y < n.y) { S.y = n.y; S.vy = S.vy < -2 ? -S.vy * .35 : 0; S.shake = Math.max(S.shake, .12); }
    S.shake = Math.max(0, S.shake - DT);
    if (n.t > 1.6) { S.net = null; S.air = false; S.gliding = false; S.d = n.d; S.y = n.y; S.v = 0; S.mode = 'stop'; document.body.dataset.mode = 'stop'; }
    return;
  }
  if (S.fall) { // dropped off an island (Sky Hop): it tumbles down into the clouds, and the run ends at the edge it went over
    const f = S.fall; f.t += DT;
    S.v = Math.max(0, S.v - 4 * DT); S.d += S.v * DT * .5; S.vy -= 9.8 * DT; S.y += S.vy * DT;
    S.shake = Math.max(0, S.shake - DT);
    if (f.t > 1.7) { S.fall = null; S.air = false; S.gliding = false; S.d = f.at; S.y = baseY(S.u, S.d); S.v = 0; S.vy = 0; S.mode = 'stop'; document.body.dataset.mode = 'stop'; }
    return;
  }
  const slope = slopeAt(S.d), pull = 9.8 * slope / Math.sqrt(1 + slope * slope); // gravity along the road (m/s²)
  // Hills drive the run: gravity along the road speeds the car up going down and slows it going up, in full, so the
  // speed a valley gives is the speed the next climb takes. The road itself takes only a small steady share (roll) and
  // the air a little more when fast. A climb the car can't finish stops it, and the next upgrade is what gets it over.
  const grass = !S.air && Math.abs(S.u) > RW - .3; // a wheel or more off the road: the grass drags
  const grassK = S.air ? 0 : clamp((Math.abs(S.u) - (RW - .55)) / .5, 0, 1); // (coming in over half a meter as the wheel goes onto it)
  let a = -pull * (slope > 0 ? st.climb : 1) - st.roll * (1 + .25 * Math.min(S.damage, 4)) - (st.drag ?? .0002) * S.v * S.v - grassK * 2.4 * RRPlay.drag(st); // better cars lose a little less going up; a bashed-up car rolls worse; the snowplow shrugs off grass
  if (S.air) a = -(st.drag ?? .0002) * S.v * S.v - (S.gliding ? st.glide.drag : 0); // in the air only the wind slows it: no road, no hills
  S.nose = S.gliding && pitchOn() ? pitchInput() : 0;
  if (S.air) a += S.nose > 0 ? -3.5 * S.nose : -4 * S.nose; // nose up trades speed for height, nose down the other way
  else if (S.mode === 'stop') a -= S.finished ? 9 : 3.5; // past the finish banner it brakes hard, so the run ends soon
  else a += RRPlay.push(S, st, slope, DT, pop); // the turbo, when a climb has slowed the car
  if (S.launchV) { S.pushT += DT; const k = Math.min(1, S.pushT / PUSH_T); S.v = S.launchV * (1 - (1 - k) * (1 - k)); if (k >= 1) S.launchV = 0; } // the plate's shove, easing out
  else if (S.mode === 'stop' && !S.finished && !S.air) { // out of speed: a hill too steep to stop on rolls it back a little, then the brakes hold it
    S.stopT += DT; const hold = (st.roll + .3 + 4 * Math.max(0, S.stopT - 1)) * DT, v = S.v - pull * DT;
    S.v = Math.abs(v) <= hold ? 0 : v - Math.sign(v) * hold;
  }
  else S.v = Math.max(0, S.v + a * DT);
  // steering answers at once, then settles: no slow ease-in on top of the remote's own delay
  // a jump barely steers; a glide does; on ice or oil the wheels barely grip. The side speed tops out at 8 m/s, so at
  // rocket speeds a short wobble moves the car a lane, not off the road (the kid bot flew off Volcano at 250 m/s).
  const want = steerInput() * Math.min(8, S.gliding ? 2.6 + .05 * S.v : S.air ? 1.2 : 3.4 + .07 * S.v) * (S.slide > 0 && !S.air ? .15 : 1);
  if (S.slide > 0) S.slide -= DT;
  S.vu += (want - S.vu) * Math.min(1, DT * 12);
  if (!S.air) { const lim = Math.abs(S.v) * .6 + .5; S.vu = clamp(S.vu, -lim, lim); } // a slow car can't slide sideways faster than it rolls
  // on a bend the car runs wide a little, so steering matters
  S.drift = S.air ? S.drift * (1 - DT * 2) : clamp(S.drift + curveDDX(S.d) * S.v * S.v * .35 * DT, -4, 4) * (1 - DT * .8);
  S.u += (S.vu + S.drift) * DT;
  if (ROAD.rails && Math.abs(S.u) > EDGE) { S.u = Math.sign(S.u) * EDGE; S.vu = -Math.sign(S.u) * 1.5; S.drift = 0; S.v *= 1 - .4 * DT; S.scrape = .25; } // Sky Hop's rails: the car bumps along them
  if (grass) S.vu += (groundAt(-S.u - .5, S.d) - groundAt(-S.u + .5, S.d)) * -6 * DT; // the bank leans the car back toward the road
  if (Math.abs(S.u) > OFF) { S.u = Math.sign(S.u) * OFF; S.vu = 0; S.drift = 0; S.v *= 1 - .8 * DT; S.scrape = .25; } // the hills stop it
  if (S.mode === 'run' && Math.abs(S.u) > RW && (!S.air || S.y - baseY(S.u, S.d) < 2.5)) crashCheck(); // high enough flies over the trees
  S.scrape = Math.max(0, S.scrape - DT); S.shake = Math.max(0, S.shake - DT);
  S.d += S.v * DT; S.far = Math.max(S.far, S.d); // (far: what the run pays for, even if a hill rolls it back a little)
  S.spin += S.v * DT / carModel.wheel.r;
  // Over a crest faster than the road falls away (v² times its bend beats gravity), the car leaves the ground and flies
  // on, landing down the far side: a road with crests (rolling hills) only, and not straight after a landing.
  if (ROAD.crests && S.mode === 'run' && !S.air && !S.ramp && S.runT - S.landT > .3 && S.v > 12) {
    const bend = -(roadY(S.d + 3) - 2 * roadY(S.d) + roadY(S.d - 3)) / 9;
    if (S.v * S.v * bend > 9.8 * 1.08) { S.air = true; S.hop = true; S.y = baseY(S.u, S.d); S.vy = S.v * slopeAt(S.d); S.apv = 0; }
  }
  if (S.ramp) { // up the ramp, and off its lip into the air
    const r = S.ramp;
    if (Math.abs(r.u - S.u) > r.hw + .7 || S.v < 1.6) S.ramp = null; // steered off its side, or too slow to get up it
    else if (S.d >= r.d + r.hl) {
      S.ramp = null; S.air = true; S.hop = false; S.jumps++; S.y = baseY(S.u, S.d) + r.h; S.vy = clamp(S.v * .32, 3.5, 9); if (ROAD.kick) S.vy = ROAD.kick(S.v, S.d, S.vy); // (Sky Hop's kickers aim for the next island)
      S.ap = S.gp; S.apv = .3; // it leaves with the ramp's tilt, nose still lifting
      pop('Jump!', '');
    }
  }
  if (S.air) {
    S.airT += DT;
    S.vy -= 9.8 * DT;
    if (canGlide() && S.vy < 1.5 && (!S.hop || S.y - baseY(S.u, S.d) > 1.5)) glide(); // the wings open by themselves near the top of every jump (off a crest, once it's really flying)
    if (S.gliding && ((S.glideT += DT) > st.glide.time || S.finished)) S.gliding = false; // they hold it up for so long, and not past the finish
    // the wings hold the fall to the glider's sink rate; nose up holds it up a bit more (even climbs slowly), nose down
    // lets it dive (gravity does the rest). The glide still ends after st.glide.time, so it never skips the road.
    // As a real glider does, the wings turn the fall they hold back into speed ahead, so a glide
    // holds its speed instead of bleeding it while the road below runs downhill.
    if (S.gliding) { const want = -st.glide.sink + (S.nose > 0 ? 2.2 : 6) * S.nose; if (S.vy < want) { const vy0 = S.vy; S.vy += (want - S.vy) * Math.min(1, DT * 5); if (vy0 < 0) S.v = Math.sqrt(S.v * S.v + (vy0 * vy0 - Math.min(vy0 * vy0, S.vy * S.vy))); } }
    S.y += S.vy * DT;
    const g = baseY(S.u, S.d);
    if (S.gliding) S.chute = false; else S.v = Math.max(0, S.v - RRPlay.air(S, st, DT, pop, S.y - baseY(S.u, S.d)) * DT); // the parachute opens by itself near the ground
    if (S.y <= g) { // touch down: the bounce springs may send it straight back up
      S.vn = S.vy - S.v * slopeAt(S.d); // how fast it meets the ground: landing on a downslope is the soft way
      const how = RRPlay.land(S, st, pop);
      landed(S.vn, g);
      if (how === 'bounce') { S.y = g; S.gliding = false; }
      else { if (S.glided) S.v = landSpeed(S.v, S.vy, slopeAt(S.d)); if (how === 'hard') { if (!ROAD.softLand && !S.hop && !S.glided) S.v *= .9; S.shake = .2; } S.air = false; S.gliding = false; S.glided = false; S.hop = false; S.landT = S.runT; S.y = g; S.vy = 0; } // (Sky Hop's hops land hard by design: a bump, no speed lost)
    }
  }
  if (S.springD < S.d - 1.95 && S.springD < -1.95) { S.springD = Math.min(-1.95, S.d - 1.95); if (S.springD >= -1.95) S.ringT = 0; } // the plate stops at its rest: the spring rings
  if (S.ringT >= 0) S.ringT += DT;
  S.topSpeed = Math.max(S.topSpeed, S.v);
  while (seat.thingAt < things.length && things[seat.thingAt].d < S.d - 4) seat.thingAt++;
  const high = S.air ? S.y - baseY(S.u, S.d) : 0; // how far the wheels are off the ground
  if (S.mode === 'run') for (let i = seat.thingAt; i < things.length && things[i].d < S.d + 4; i++) {
    const t = things[i];
    if (seat.hits[t.id] || Math.abs(t.d - S.d) > t.hl + 1.8 || Math.abs(t.u - S.u) > t.hw + .85) continue;
    if (t.kind === 'part') { // the car's middle is about .8 m up: it has to be near the part's height
      if (Math.abs(high + .8 - partH(t)) > 1.7) continue;
      seat.hits[t.id] = S.runT; S.gotPart = true;
      const r = RREcon.findPart(save, ROAD.extra, t.i), X = RREcon.EXTRAS[ROAD.extra]; store();
      if (r?.earned) { S.earned = true; pop('You built the ' + X.full + '!', 'gold'); }
      else if (r) pop(X.name + ' part ' + r.found + ' of ' + r.of + '!', 'gold');
      continue;
    }
    const hz0 = ROAD.hazards?.[t.kind];
    if (hz0?.air) { if (Math.abs(high + .8 - t.h) > 1.7) continue; } // a thing in the air (Sky Hop's rings): only at its height
    else if (high > .5) continue; // flying over it
    if (hz0?.miss?.(S, t, clock)) continue; // a moving thing that isn't where the car is just now (a fan's blade, a bumper)
    if (t.kind === 'ramp') { if (!S.air && !S.ramp && S.d < t.d + t.hl - .3 && Math.abs(t.u - S.u) < t.hw + .4) { S.ramp = t; seat.hits[t.id] = S.runT; } continue; }
    seat.hits[t.id] = S.runT;
    if (t.kind === 'boost') { S.v += 3 * clamp(st.roll / 1.15, .45, 1); pop('Boost!', 'gold'); } // (less where the road's pull is small: there a boost carries on far)
    else if (t.kind === 'cone') { seat.hitV[t.id] = S.v; if (!(Math.abs(t.d - S.bonkD) < 2) && !RRPlay.plowed('cone', st, pop)) { S.v *= soft(ROAD.penalty?.cone ?? .75); pop('Bonk!', ''); } S.bonkD = t.d; } // a row of cones slows the car once
    else if (t.kind === 'puddle') { S.v *= soft(ROAD.penalty?.puddle ?? .8); pop('Splash!', ''); if (S === seats[0].S) playSfx('splash', .8); }
    else { // the road's own hazards; the snowplow shoves the soft ones aside and the heat shield shrugs off the hard ones
      const hz = ROAD.hazards?.[t.kind]; if (!hz || RRPlay.plowed(t.kind, st, pop, hz.plow)) continue;
      const keep = RRPlay.shield(t.kind, st, pop, hz.crash); if (keep != null) { S.v *= keep; continue; }
      hz.hit?.(S, t, st, API);
    }
  }
  carBody(v0, side0);
  const R = ROAD;
  while (S.flag < R.flags.length && S.d >= R.flags[S.flag]) {
    const b = Math.round(R.bonus[S.flag] * payOf(roadNow) * st.income); S.coins += b;
    S.flag++;
    if (S.flag === R.flags.length) { S.finished = true; S.finishT = S.runT; S.mode = 'stop'; document.body.dataset.mode = 'stop'; pop('Finish! +' + b + ' coins', 'gold'); }
    else pop('Bonus! +' + b + ' coins', 'gold');
  }
  // a long crawl (a gentle slope holding the car at walking pace) ends the run too, after 3 s, so it doesn't drag on
  S.slowT = S.mode === 'run' && !S.air && S.v < 4.5 && S.v <= v0 && S.turboT <= 0 ? (S.slowT || 0) + DT : 0; // (not while a downhill is picking it up again)
  if (S.mode === 'run' && (S.v < 1.6 || S.slowT > 3) && S.runT > 1 && !S.air) { S.mode = 'stop'; document.body.dataset.mode = 'stop'; }
  if (S.mode === 'stop' && (S.finished ? S.v <= 0 : S.v === 0 && S.stopT > .4) && !S.air) finish();
}
// ---------- The car's body: springs, heading, the nose in the air (display only) ----------
// Three damped springs carry the body over its wheels: heave (up and down), pitch and roll. Speed changes tip it (a
// launch or boost squats the back, a cone or crash dips the nose), steering leans it out, bumps off the road shake it
// and landings press it down. None of it touches S.v, S.d or S.u, so distances and coins are the same as without it.
const W_SPRING = 18.85, W_ROLL = 15.7, ZETA = .5, PUSH_T = .15; // 3 Hz, 2.5 Hz roll, half damped; the launch shove's length (s)
function spring(x, v, x0, w, f, lim) { // one step of a damped spring: S[x] toward x0 at w rad/s, pushed by f; S[v] its rate
  let p = S[x], q = S[v] + (-w * w * (p - x0) - 2 * ZETA * w * S[v] + f) * DT; p += q * DT;
  if (p > lim) { p = lim; if (q > 0) q = 0; } else if (p < -lim) { p = -lim; if (q < 0) q = 0; }
  S[x] = p; S[v] = q;
}
// The body's tilt on the ground: the road's slope (softened, as before) and the ramp it's going up.
function groundPitch(d) {
  let p = Math.atan(slopeAt(d)); // (the hills are big now: the car tips with them in full)
  if (S.ramp) { const r = S.ramp, k = clamp((d - (r.d - r.hl)) / (2 * r.hl), 0, 1); p += Math.atan(r.h / (2 * r.hl)) * Math.min(1, k * 4); }
  return p;
}
function carBody(v0, side0) {
  const ground = !S.air, v = S.v, side = S.vu + S.drift, rnd = () => Math.random() - .5;
  const rough = ground ? (Math.abs(S.u) > RW ? Math.min(1, v / 12) : Math.min(1, v / 30) * .12) : 0; // grass and hills shake it; the road hardly
  // pitch: speeding up squats the back (nose up), slowing down dips the nose
  const fp = (ground ? .25 * (v - v0) / DT : 0) + rnd() * 50 * rough;
  // heave: light over a crest, pressed down in a dip
  const fh = (ground ? -(roadY(S.d + 2) - 2 * roadY(S.d) + roadY(S.d - 2)) / 4 * v * v * 3 : 0) + rnd() * 220 * rough;
  // roll: leans out of a turn and settles; the steady lean is the old one, plus a bend's pull
  const lean = ground && !S.gliding ? clamp(-S.vu * .02, -.08, .08) + clamp(curveDDX(S.d) * v * v * .012, -.04, .04) : 0;
  const fr = (ground ? -.33 * (side - side0) / DT : 0) + rnd() * 60 * rough;
  spring('bh', 'bhv', 0, W_SPRING, fh, .12); spring('bp', 'bpv', 0, W_SPRING, fp, .2); spring('br', 'brv', lean, W_ROLL, fr, .14);
  // heading: the way it's really going (a little more, so it looks keen); on ice or oil it swings past and comes back
  const slide = ground && S.slide > 0, want = -Math.atan2(side, Math.max(v, 3)) * 1.15 * (slide ? 1.7 : 1);
  S.hd += (want - S.hd) * Math.min(1, DT * (slide ? 3 : 10));
  spring('hk', 'hkv', 0, 12.6, 0, .7); // a crash's knock to the heading springs back
  S.ws += (steerInput() * .35 * (1 - clamp(v / 45, 0, .6)) - S.ws) * Math.min(1, DT * 14); // the front wheels turn, less when fast
  // the nose: on the ground it follows the road; in the air it keeps turning, easing toward the way it's flying
  if (ground) { S.gp = groundPitch(S.d); S.ap = S.gp; S.apv = 0; }
  else { const want = Math.atan(S.vy / Math.max(v, 5)) * (S.gliding ? .35 : .7); S.apv *= 1 - DT * 3; S.ap += S.apv * DT + (want - S.ap) * Math.min(1, DT * (S.gliding ? 4 : 2.5)); }
}
// Touching down at vn m/s (into the ground) on ground at height g: the body presses down and rebounds, the nose's
// tilt in the air becomes the body's tilt on its springs, and a hard one kicks up dust at the wheels.
// A glide's landing keeps the speed the fall built (as the road would have, had the car rolled down instead): all of it
// on a downslope or the flat, less coming down into a climb, and no hard-landing knock. Before, the glider held the car
// up over a valley and the fall's speed was then lost, so it stalled on the next climb: earning the glider (and with it
// Meadow's ramps) made runs shorter (sim, pro bot at Launcher 4, Car 4: 1036 m without it, 646 m with it). Only glides:
// plain jumps and the other roads' extras work as before, so their balance doesn't move.
function landSpeed(v, vy, s) {
  if (vy >= 0) return v;
  return Math.sqrt(v * v + clamp(1 - 3 * s, .3, 1) * vy * vy);
}
function landed(vn, g) {
  if (vn < -2.5) { hapt('land', Math.min(1, -vn / 12).toFixed(2)); if (S === seats[0].S) playSfx('land', clamp(-vn / 10, .35, 1)); }
  S.bhv += Math.min(0, vn) * .35;
  const gp = groundPitch(S.d); S.bp = clamp(S.ap - gp, -.12, .12); S.bpv = 0; S.ap = gp; S.apv = 0;
  if (vn < -2.5) { const x = surf(curveX, S.d) - S.u, n = Math.min(4, Math.round(-vn / 2)); for (const [dx, dz] of [[-.9, 1.3], [.9, 1.3], [-.9, -1.3], [.9, -1.3]]) puffs(x + dx, g + .2, S.d + dz, n / 2, .8); }
}
// n dust puffs at (x, y, z), thrown out at up to sp m/s
function puffs(x, y, z, n, sp) {
  for (let i = 0; i < n && dust.length < 24; i++) dust.push({ x, y, z, vx: (Math.random() - .5) * 2 * sp, vy: .6 + Math.random() * sp, vz: (Math.random() - .5) * 2 * sp, t: 0 });
}
// What a road's own hazards (roads.js hazards[kind].hit) get to act with.
const API = { pop, baseY, RW, EDGE, clock: () => clock,
  // the car drops off the road into the drop below, and the run ends where it went over, at (Sky Hop's gaps)
  fall(say, at) { if (S.fall || S.net) return; S.fall = { t: 0, at: Math.max(0, Math.min(S.d - 1, at ?? S.d)) }; if (!S.air) { S.ap = S.gp; S.apv = 0; } S.air = true; S.gliding = false; S.ramp = null; S.vy = Math.min(S.vy, 0); S.chute = false; pop(say || 'Whoa!', ''); },
  crash(say) { S.damage++; S.shake = .45; pop(say || 'Crash!', ''); },
  // the car drops into a net at (d, y) and the run ends there (City Rooftops' gaps)
  net(d, y, say) { if (S.net) return; S.net = { d, y, t: 0 }; if (!S.air) S.y = baseY(S.u, S.d); S.air = true; S.gliding = false; S.ramp = null; S.vy = Math.min(S.vy, 0); pop(say || 'Caught!', ''); } };
// Trees and rocks: a crash, a dent and smoke, and the car loses speed for the rest of the run. Bushes just slow it.
function crashCheck() {
  const k0 = Math.floor(S.d / CH);
  for (let k = k0 - 1; k <= k0 + 1; k++) for (const o of hittable(k)) {
    if (o.hitRun === runId || Math.abs(o.d - S.d) > 1.9 + o.r || Math.abs(-o.u - S.u) > .9 + o.r) continue;
    o.hitRun = runId;
    const kd = ROAD.kinds[o.kind] || {}, st = stats();
    if (kd.hit === 'none') continue;
    if (kd.hit === 'slow') { if (!RRPlay.plowed(o.kind, st, pop, true)) { S.v *= soft(kd.slow ?? .8); if (kd.say) pop(kd.say, ''); } continue; } // the snowplow shoves it aside
    const keep = RRPlay.shield(o.kind, st, pop, true); // the heat shield: no dent, and most of the speed kept
    const away = Math.sign(S.u + o.u || 1), x = curveX(o.d) + o.u, y = groundAt(o.u, o.d);
    puffs(x + away * o.r * .5, y + .4, o.d - o.r * .5, 5, 1.4); S.hkv -= away * (keep != null ? 4 : 6); // dust where it hit, and the nose knocked away from it
    if (keep != null) { S.v *= keep; S.vu = away * 3; continue; }
    S.v *= kd.slow ?? .5; S.damage++; S.shake = .45;
    S.vu = away * 4; // bounce off, away from it
    pop(S.damage >= 3 ? 'Ouch, the car is wrecked!' : kd.say || 'Crash!', '');
  }
}
// The glider's wings open by themselves near the top of a jump (once a jump); Down folds them, to drop onto something.
const canGlide = () => S.air && !S.gliding && !S.glided && !S.finished && !!stats().glide;
function glide() {
  if (S.gliding) { S.gliding = false; return; }
  if (!canGlide()) return;
  S.gliding = S.glided = true; S.glideT = 0; pop('Glide!', 'gold');
}
function letGo() {
  if (S.mode !== 'pull') return;
  const p = S.power, st = stats();
  S.perfect = p >= GOLD;
  S.launchV = Math.max(13, st.launch * (.4 + .6 * p)) * (S.perfect ? 1.15 : 1); // at least 13 m/s, so a first weak pull still reaches the first bonus // a weak pull is a weak launch, even with a big spring
  S.pushT = 0; S.v = 0; S.ringA = .18 + .3 * p; // the plate shoves it up to that speed over PUSH_T (step)
  S.mode = 'run'; S.runT = 0; seat.rec = []; // this run, recorded: it may become the ghost to race
  pop(S.perfect ? 'Perfect!' : p > .6 ? 'Good launch' : 'Off you go', S.perfect ? 'gold' : '');
  hapt('launch', p.toFixed(2)); playSfx('boing', .6 + .4 * p); setTimeout(() => playSfx('whoosh', .5 + .5 * p), 140); // the spring, then the car flying off
  setMode('run');
}
function finish() {
  const st = stats(), far = Math.max(S.d, S.far), dist = Math.max(0, Math.round(far)), rs = roadSave(roadNow);
  const drive = Math.round(dist * payOf(roadNow) * st.income);
  const m = Math.round(Math.max(0, far) * 10) / 10, best = m > rs.best; // the best keeps tenths, so feet shown never disagree with it
  // a finished road's target is its best time
  const time = S.finished ? Math.round(S.finishT * 10) / 10 : 0, fastest = time && (!rs.time || time < rs.time);
  const timeBonus = fastest && rs.time && RREcon.timeBonus ? RREcon.timeBonus(roadNow) : 0;
  const earned = drive + S.coins + timeBonus, bank = seat.bank; // (the coins go to this player's own garage)
  bank.coins += earned; rs.best = Math.max(rs.best, m); if (!seat.borrow) bank.best = rs.best; bank.runs = (bank.runs | 0) + 1;
  if (S.finished && !seat.borrow) rs.done = true; // (a road only counts as finished in a garage that has reached it)
  if (fastest) rs.time = time;
  const opened = seat.borrow ? 0 : checkUnlock();
  keepGhost(m, time);
  store(); showBest();
  seat.result = { m, earned, best: best && bank.runs > 1, finished: S.finished, time };
  if (seat.n) { setMode('end'); asSeat(seats[0], showParty); return; } // another player's run: the end card is the first player's, with everyone on it
  $('endDist').textContent = fmt(distOf(m)) + ' ' + distUnit();
  $('endCoins').textContent = '+' + fmt(earned);
  $('endBest').innerHTML = S.finished ? '⏱ ' + time.toFixed(1) + ' s' + (fastest && save.runs > 1 ? ' · Best time!' : rs.time ? ' · best ' + rs.time.toFixed(1) + ' s' : '')
    : PIN + ' ' + (best && save.runs > 1 ? 'New best!' : 'Best ' + fmt(distOf(rs.best)) + ' ' + distUnit());
  $('endTitle').textContent = opened ? ROADS[opened].name + ' is open!' : S.finished ? 'Road complete!' : S.perfect ? 'Great launch!' : 'Nice run!';
  // the hunt for this road's extra, when there is news: a part found this run, or parts still to find
  const ex = $('endExtra'), id = ROAD.extra, E = RREcon.EXTRAS[id];
  const need = !opened && S.finished && RREcon.toUnlock ? RREcon.toUnlock(save) : null; // finished, but the car isn't built yet
  if (opened) ex.textContent = 'A new road, and a new car to build!';
  else if (need && need.road - 1 === roadNow && need.built < need.of) ex.textContent = 'Build the car (' + need.built + '/' + need.of + ') to open ' + ROADS[need.road].name + '!';
  else if (E) { const found = RREcon.found(save, id), of = E.parts; ex.textContent = S.earned ? 'You built the ' + E.full + '! ' + E.hint : S.gotPart ? E.name + ' part ' + found + ' of ' + of + ' found!' : found && found < of ? E.name + ' parts: ' + found + ' of ' + of + '. Keep looking!' : ''; }
  else ex.textContent = '';
  ex.hidden = !ex.textContent; ex.classList.toggle('gold', S.gotPart || !!opened || !!need);
  if (need && ex.textContent) seat.result.note = ex.textContent; // (in split screen the big card hides this line: the lane's own finish card shows it)
  const nx = RREcon.next(save, shopOf());
  $('again').textContent = OK + (nx && !nx.short ? ' to upgrade' : ' to try again');
  playSfx(opened || S.finished || seat.result.best ? 'fanfare' : 'coins');
  setMode('end'); showParty();
  if (opened) pendingRoad = opened;
}
// The next road opens when this one is finished and its car is fully built (economy.js decides). Returns the road
// that just opened, or 0. The new road is where the next run goes; its car starts as a bare frame.
let pendingRoad = 0;
function goNewRoad() { if (!pendingRoad) return; loadRoad(pendingRoad); pendingRoad = 0; store(); }
function checkUnlock() {
  const before = save.open | 0, now = Math.min(ROADS.length - 1, RREcon.unlocked ? RREcon.unlocked(save) : (0));
  if (now <= before) return 0;
  save.open = now; // (save.road moves when the new road loads: goNewRoad)
  return now;
}
// Switch to road i: its things, scenery, sky and backdrop. Only one road's pieces are ever kept.
// Each road has its own Launcher, Coins and Car levels (only coins carry over): save.launcher, save.income and
// save.car are the loaded road's, and the others wait in save.roads[i].lv. save.car is then that road's car stage,
// 0 (bare frame) to 10. (Switched on once economy.js knows about it: RREcon.perRoad.)
const PER_ROAD_LV = !!RREcon.perRoad, LV = ['launcher', 'income', 'car'];
function swapLevels(from, to, sv = save) {
  if (!PER_ROAD_LV || from === to) return;
  roadSave(from, sv).lv = Object.fromEntries(LV.map(k => [k, sv[k] | 0]));
  const lv = roadSave(to, sv).lv || {};
  for (const k of LV) sv[k] = lv[k] | 0;
  sv.road = to;
}
// A save from before per-road levels: its Launcher and Coins levels stay with the first road (where they were
// bought, clamped to one road's worth), every road after starts fresh, and each road's car is as far built as it was
// (oldCar counted 10 a road). Only coins carry over between roads now, and Nick said they can be readjusted: a big
// pile from the old prices would buy most of the next road at once, so it comes down to START_COINS. The save as it
// was is kept in rr-save-before-perRoad, and the title says what changed until the next Play.
const START_COINS = 3000;
if (PER_ROAD_LV && !save.perRoad) {
  const oldCar = save.car | 0, L = save.launcher | 0, I = save.income | 0;
  let open = save.open | 0; // (a finished road with its car built opens the next, as before)
  while (open < ROADS.length - 1 && roadSave(open).done && oldCar >= 10 * (open + 1)) open++;
  save.open = open; const here = Math.min(save.road | 0, open);
  if (RAW && !ls(SAVE_KEY + '-before-perRoad')) ls(SAVE_KEY + '-before-perRoad', RAW);
  // The old levels were bought road by road (a road's share of each, at that road's prices), so each open road keeps
  // its share: Launcher 8 a road, Coins 5, Car 10. Anything past the newest open road's share is dropped.
  const share = (n, per, r) => clamp(n - per * r, 0, per);
  for (let r = 0; r <= open; r++) roadSave(r).lv = { launcher: share(L, RREcon.perRoad('launcher'), r), income: share(I, RREcon.perRoad('income'), r), car: share(oldCar, 10, r) };
  for (const k of LV) save[k] = (roadSave(here).lv || {})[k] | 0;
  if (RAW) { save.perRoadFrom = save.coins | 0; if (save.coins > START_COINS) save.coins = START_COINS; save.perRoadSeen = false; }
  save.perRoad = Date.now();
  store();
}
// The open roads never fall behind what the save has earned (a save from an older build may lack save.open).
if (RREcon.unlocked) save.open = Math.min(ROADS.length - 1, Math.max(save.open | 0, RREcon.unlocked(save)));
function loadRoad(i, first) {
  if (seat !== seats[0]) return asSeat(seats[0], () => loadRoad(i, first)); // (the road is the TV game's)
  i = clamp(i | 0, 0, ROADS.length - 1);
  if (!first) swapLevels(roadNow, i);
  roadNow = i; ROAD = ROADS[i]; save.road = i; save.best = roadSave(i).best;
  freeDecals(true); buildThings(); markThings(); for (const st of seats) st.thingAt = 0; near.clear();
  for (const m of pieces.values()) m.free(); pieces.clear(); for (const m of shades.values()) m.free(); shades.clear();
  LAST_PIECE = Math.ceil((roadEnd() + 220) / CH);
  roadMeshes(true);
  $('roadName').textContent = ROAD.name;
  if (!first) setCar(); // the car belongs to the road
  for (const s of seats) if (s.n) fitSeat(s); // and each other player's car to theirs
  shown.parts = -1; showBest();
  keepPieces(0, true);
}
// The loaded road's backdrop, hazards and sky on the GPU. fresh: the old ones are still there to free (a road
// switch); after a lost GPU context they're already gone.
function roadMeshes(fresh) {
  gfx.light(rigOf()); // first: everything baked from here on wears this road's light
  if (fresh && meshes.mountains) meshes.mountains.free();
  meshes.mountains = gfx.upload(backdropMesh());
  // the things on the road, baked in this road's light too
  for (const k of ['boost', 'cone', 'puddle', 'ramp', 'part', 'partShade', 'plate', 'puff', 'dust']) if (fresh && meshes[k]) meshes[k].free();
  if (fresh) for (const m of springs.values()) m.free(); springs.clear();
  meshes.boost = gfx.upload(boostMesh()); meshes.cone = gfx.upload(coneMesh()); meshes.puddle = gfx.upload(puddleMesh()); meshes.ramp = gfx.upload(rampMesh()); meshes.part = gfx.upload(partMesh()); meshes.partShade = gfx.upload(partShadeMesh()); meshes.plate = gfx.upload(plateMesh());
  { const pm = new Mesh(); pm.blob(0, 0, 0, .5, .45, [150, 150, 158], 3, 6); meshes.puff = gfx.upload(pm); const dm = new Mesh(); dm.blob(0, 0, 0, .5, .4, ROAD.dust || ROAD.shoulder || [190, 176, 150], 5, 6); meshes.dust = gfx.upload(dm); }
  for (const k in hazardMeshes) { if (fresh) hazardMeshes[k].free(); delete hazardMeshes[k]; }
  freeDecals(fresh); decalSrc = { boost: boostMesh(), puddle: puddleMesh() };
  for (const [k, h] of Object.entries(ROAD.hazards || {})) {
    if (h.mesh) { const hm = h.mesh(); hazardMeshes[k] = gfx.upload(hm); if (!h.move && !h.air && flatMesh(hm)) decalSrc[k] = hm; } // flat and still: laid on the road
    if (h.rotor) hazardMeshes[k + '>'] = gfx.upload(h.rotor());
  }
  gfx.sky(ROAD.sky, ROAD.fog, 70, 340);
}
function reset() {
  if (rampsBuilt !== rampsOn()) { freeDecals(true); buildThings(); } // the glider was just built: the ramps come out
  touches.clear(); input.touch = 0; input.keys.delete('ArrowUp'); input.keys.delete('ArrowDown'); input.lift = 0; seat.snap = true; seat.thingAt = 0; markThings([seat]); RRPlay.reset(S);
  Object.assign(S, { air: false, y: 0, vy: 0, gliding: false, glided: false, glideT: 0, ramp: null, airT: 0, jumps: 0, gotPart: false, earned: false, d: 0, u: 0, v: 0, vu: 0, drift: 0, pull: 0, power: 0, pullT: 0, perfect: false, flag: 0, coins: 0, topSpeed: 0, runT: 0, stopT: 0, slowT: 0, far: 0, hop: false, landT: -9, scrape: 0, finished: false, bonkD: -99, damage: 0, shake: 0, slide: 0, net: null, fall: null, launchV: 0, pushT: 0, ringT: -1, ringA: 0, vn: 0 }); runId++; smoke.length = 0; dust.length = 0;
  Object.assign(S, BODY0); keepPrev();
}

// ---------- Screens ----------
let before = 'ready', menuAt = 0, modeAt = 0;
// What to call the action button here
const OK = TV ? 'Press OK' : matchMedia('(pointer: coarse)').matches ? 'Tap' : 'Press Space';
function setMode(m) {
  if (seat.n) { S.mode = m; seat.modeAt = performance.now(); tellPhones(seat); return; } // another player's car: no screens of its own
  if (seats.length > 1 && (m === 'ready' || m === 'garage' || m === 'title' || m === 'pick')) guestsTo(m === 'ready' ? 'ready' : 'wait');
  if ((m === 'pause' || m === 'settings') && S.mode !== 'pause' && S.mode !== 'settings') before = S.mode;
  S.mode = m; modeAt = performance.now();
  document.body.dataset.mode = m;
  if (m === 'title') { $('again').textContent = OK + ' to try again'; goNewRoad(); } // a road that just opened is the one the title offers
  $('title').hidden = m !== 'title';
  $('end').hidden = m !== 'end';
  $('pause').hidden = m !== 'pause';
  $('settings').hidden = m !== 'settings';
  $('slots').hidden = m !== 'slots';
  $('pick').hidden = m !== 'pick';
  if (m === 'slots') showSlots();
  $('garage').hidden = m !== 'garage';
  if (m === 'garage') garage.open();
  $('power').hidden = m !== 'pull';
  if (m !== 'run' && m !== 'stop' && stick.id !== null) stickEnd();
  document.body.classList.toggle('stickHint', COARSE && !TV && !stick.used && (m === 'run'));
  $('hud').hidden = m === 'title' || m === 'garage' || m === 'slots' || m === 'pick' || m === 'settings' && settingsFrom === 'title'; // (no run to show from the title)
  if (m === 'pick') menuAt = settings.play === 'rivals' ? 1 : 0;
  if (m === 'pause' || m === 'settings' || m === 'title' || m === 'pick') { if (m !== 'pick') menuAt = 0; focusMenu(); }
  if (m === 'settings') showSettings();
  prompt(launchPrompt(m));
  if (window.rrApp?.top) rrApp.top(m === 'title');
  tellPhones();
}
// Down on a remote, the phone's action button, or a tap on the prompt: fold the glider's wings (to drop onto
// something), or, with boosters on the button, fire the turbo or open the parachute.
function useButton() { if (S.gliding) { if (!pitchOn()) glide(); return; } RRPlay.fire(S, stats(), pop); }
// The glider's nose is steerable with that setting, when something can steer it: a remote, a keyboard or a phone
// (on a touch screen alone there is no way to, so the glider stays as it was, with Drop).
const COARSE = matchMedia('(pointer: coarse)').matches;
const pitchOn = () => settings.pitch && (TV || !COARSE || phones.size > 0);
const flyNow = () => (S.mode === 'run' || S.mode === 'stop') && S.gliding && pitchOn();
// What that button does right now, for the prompt and the phones ('' for nothing).
function buttonNow() {
  if (S.mode !== 'run' && S.mode !== 'stop') return '';
  if (S.gliding) return pitchOn() ? '' : 'Drop';
  return RRPlay.ready(S, stats());
}
function prompt(t) { const p = $('prompt'); if (p.textContent !== t) p.textContent = t; p.hidden = !t; }
let popTimer = 0;
// (with others playing, a driving player's words go in their own lane, not over everyone's)
function pop(text, kind) { hapt(haptOf(text)); if (seat === seats[0] && /^(Boost|Turbo|Ring boost)/.test(text)) playSfx('boost', .8); else if (seat === seats[0] && RUN_MODES.includes(S.mode) && POP_SFX[haptOf(text)]) playSfx(POP_SFX[haptOf(text)]); if (seat.n || seats.length > 1 && ['ready', 'pull', 'run', 'stop', 'end'].includes(S.mode)) { seat.toast = text; seat.toastAt = performance.now(); return; } const p = $('pop'); p.textContent = text; p.className = kind || ''; p.hidden = false; void p.offsetWidth; p.classList.add('show'); clearTimeout(popTimer); popTimer = setTimeout(() => { p.hidden = true; }, 1500); }
// Menus: Up and Down move between a card's buttons, OK presses one, Left and Right change a setting.
const MENUS = { pause: 'pause', settings: 'settings', title: 'titleMenu', slots: 'slotList', pick: 'pickList' };
const menuItems = () => MENUS[S.mode] ? [...$(MENUS[S.mode]).querySelectorAll('button:not([hidden])')] : [];
let tickAt = -1; // the button last focused, so a tick sounds only when it changes
function focusMenu() { menuItems().forEach((b, i) => b.classList.toggle('on', i === menuAt)); }
const menuTick = () => { if (menuAt !== tickAt) playSfx('tick'); tickAt = menuAt; };
let settingsFrom = 'title';
function choose(what, step = 1, btn = null) {
  if (what === 'resume') setMode(before === 'pause' || before === 'settings' ? 'ready' : before);
  else if (what === 'play') { if (save.moved && !save.movedSeen || save.perRoadSeen === false) { save.movedSeen = true; save.perRoadSeen = true; store(); showBest(); } }
  if (what === 'play') toRound(RREcon.next(save, shopOf())?.short === 0 ? 'garage' : 'ready');
  else if (what === 'restart') { reset(); setMode('ready'); }
  else if (what === 'title') { reset(); setMode('title'); }
  else if (what === 'quit') window.rrApp?.quit?.();
  else if (what === 'settings') { settingsFrom = S.mode; setMode('settings'); }
  else if (what === 'slots') { slotsAt = 'pick'; setMode('slots'); }
  else if (what === 'slot') { const i = +btn.dataset.i; if (i === SLOT) setMode('title'); else { store(); ls('rr-slot', String(i)); location.reload(); } }
  else if (what === 'eraseMode') { slotsAt = 'erase'; showSlots(); }
  else if (what === 'erase') { eraseI = +btn.dataset.i; slotsAt = 'confirm'; showSlots(); }
  else if (what === 'eraseNo') { slotsAt = 'pick'; showSlots(); }
  else if (what === 'eraseYes') {
    try { localStorage.removeItem(SLOT_KEYS[eraseI]); for (let r = 0; r < ROADS.length; r++) { localStorage.removeItem(ghostKey(SLOT_KEYS[eraseI], r)); ghosts.delete(ghostKey(SLOT_KEYS[eraseI], r)); } } catch {}
    if (eraseI === SLOT) { saveOff = true; location.reload(); } else { slotsAt = 'pick'; showSlots(); pop('Game ' + (eraseI + 1) + ' erased', ''); }
  }
  else if (what === 'slotsBack') { if (slotsAt === 'pick') setMode('title'); else { slotsAt = 'pick'; showSlots(); } }
  else if (what === 'done') setMode(settingsFrom === 'pause' ? 'pause' : 'title');
  else if (what === 'units') { settings.units = settings.units === 'mph' ? 'km/h' : 'mph'; keepSettings(); showSettings(); shown.speed = shown.dist = -1; showBest(); }
  else if (what === 'music') { settings.music = !settings.music; keepSettings(); showSettings(); if (settings.music) startMusic(); else stopMusic(); }
  else if (what === 'pad') setPad(settings.pad === 'button' ? 'swipe' : 'button');
  else if (what === 'boosters') { settings.boosters = settings.boosters === 'button' ? 'auto' : 'button'; RRPlay.setManual(settings.boosters === 'button'); keepSettings(); showSettings(); tellPhones(); }
  else if (what === 'play2') { setPlay(team() ? 'rivals' : 'team'); showSettings(); }
  else if (what === 'team' || what === 'rivals') { setPlay(what); picked = true; const m = pickNext; pickNext = 'ready'; setMode(m); }
  else if (what === 'split') { settings.split = settings.split === 'quads' ? 'lanes' : 'quads'; keepSettings(); showSettings(); }
  else if (what === 'cam') { const k = Object.keys(CAMS), i = k.indexOf(settings.cam); settings.cam = k[((i < 0 ? 0 : i) + (step < 0 ? k.length - 1 : 1)) % k.length]; keepSettings(); showSettings(); }
  else if (what === 'pitch') { settings.pitch = !settings.pitch; keepSettings(); showSettings(); tellPhones(); }
  else if (what === 'gfx') { // Classic (gfx.js) or Showcase (Three.js, three-gfx.js): a different renderer, so the page starts again
    settings.gfx = settings.gfx === 'showcase' ? 'classic' : 'showcase'; keepSettings(); try { store(); } catch {}
    $('setGfx').textContent = 'Switching…'; setTimeout(() => location.reload(), 150);
  }
}
function setPad(style) { settings.pad = style === 'button' ? 'button' : 'swipe'; keepSettings(); showSettings(); tellPhones(); }
function showSettings() { $('setPlay').textContent = MODES.of(settings.play).name; $('setSplit').textContent = settings.split === 'quads' ? 'Quarters' : 'Lanes'; $('setUnits').textContent = settings.units === 'mph' ? 'Miles and feet' : 'Kilometers and meters'; $('setMusic').textContent = settings.music ? 'On' : 'Off'; $('setPad').textContent = settings.pad === 'button' ? 'Steer + button' : 'Swipe pad'; $('setBoost').textContent = settings.boosters === 'button' ? 'On the button' : 'Automatic'; $('setPitch').textContent = settings.pitch ? 'Up and down (try it)' : 'Automatic'; $('setCam').textContent = camOf().name; $('setGfx').textContent = settings.gfx === 'showcase' ? (window.rrRichFailed ? 'Showcase (not on this device)' : 'Showcase') : 'Classic'; }
for (const id of ['pause', 'settings', 'titleMenu', 'slots', 'pick']) $(id).addEventListener('click', e => { const b = e.target.closest('button'); if (b) { e.stopPropagation(); menuAt = Math.max(0, menuItems().indexOf(b)); focusMenu(); choose(b.dataset.do, 1, b); } });
// The Load Game card: pick one of the three games (an empty one starts a new game), or erase one (asks first).
let slotsAt = 'pick', eraseI = 0;
// The Load Game list: each game's row shows a picture of the road it's on, the road's name, its coins and how far
// through the whole game it is (RREcon.progress: 100% = every road finished and everything bought).
function slotInfo(i) {
  let s = null; try { s = i === SLOT ? save : JSON.parse(ls(SLOT_KEYS[i])); } catch {}
  if (!s || !(s.runs > 0 || s.coins > 0)) return null;
  const r = Math.min(ROADS.length - 1, Math.max(0, s.road | 0));
  return { r, name: ROADS[r].name, coins: s.coins | 0, pct: Math.floor(100 * (RREcon.progress ? RREcon.progress(s) : 0)) };
}
function showSlots() {
  const info = SLOT_KEYS.map((_, i) => slotInfo(i));
  const game = (i, act) => {
    const g = info[i], pic = g ? `<img src="thumbs/road-${g.r}.jpg" alt="">` : '<span class="plus"></span>';
    const body = g ? `<span class="sRoad">${g.name}</span><span class="sLine"><i class="coin"></i>${fmt(g.coins)}<span class="sPct"><span class="sBar"><i style="transform:scaleX(${g.pct / 100})"></i></span>${g.pct}%</span></span>`
      : `<span class="sRoad">New game</span><span class="sLine">Start from the first road</span>`;
    return `<button data-do="${act}" data-i="${i}" class="slot${g ? '' : ' empty'}">${pic}<span class="sText"><span class="sHead">Game ${i + 1}${i === SLOT ? ' <em>playing</em>' : ''}</span>${body}</span></button>`;
  };
  let head = 'Load Game', note = '', html = '';
  if (slotsAt === 'pick') { html = [0, 1, 2].map(i => game(i, 'slot')).join('') + (info.some(Boolean) ? '<button data-do="eraseMode">Erase a game</button>' : '') + '<button data-do="slotsBack">Back</button>'; }
  else if (slotsAt === 'erase') { head = 'Erase which game?'; html = [0, 1, 2].filter(i => info[i]).map(i => game(i, 'erase')).join('') + '<button data-do="slotsBack">Back</button>'; }
  else { head = 'Erase Game ' + (eraseI + 1) + '?'; note = 'Its roads, cars and coins are gone for good.'; html = '<button data-do="eraseNo">No, keep it</button><button data-do="eraseYes" class="warn">Yes, erase it</button>'; }
  $('slotsHead').textContent = head; $('slotNote').textContent = note; $('slotList').innerHTML = html;
  menuAt = 0; focusMenu();
}
$('quitBtn').hidden = !window.rrApp?.quit;
$('toGarage').addEventListener('click', e => { e.stopPropagation(); if (S.mode === 'ready') setMode('garage'); }); // (on the TV the remote's Back does it)
$('titleRoad').addEventListener('click', e => { const b = e.target.closest('button'); if (b) { e.stopPropagation(); pickRoad(b.classList.contains('r') ? 1 : -1); } });

// Before a round with others: Teamwork or Rivals (once, until everyone else has gone). Alone: straight on.
let picked = false, pickNext = 'ready';
function toRound(m) { if (seats.length > 1 && !picked) { pickNext = m; setMode('pick'); } else setMode(m); }
$('pickList').innerHTML = MODES.list.map(o => `<button data-do="${o.id}"><i>${o.icon}</i><b>${o.name}</b><span>${o.line}</span></button>`).join('');
function setPlay(id) {
  settings.play = id === 'rivals' ? 'rivals' : 'team'; keepSettings();
  for (const s of seats) if (s.n && !['pull', 'run', 'stop'].includes(s.S.mode)) fitSeat(s); // everyone's garage, now
  famVer++; tellPhones();
}
// One action button does everything: OK on a remote, Enter or Space, a tap, or the phone's big button.
// Launching: hold OK to pull back, let go to launch. (Down is kept free for the glider.)
const DROP_PROMPT = matchMedia('(pointer: coarse)').matches && !TV ? 'Tap here to drop' : 'Press ▼ to drop';
const PRESS = matchMedia('(pointer: coarse)').matches && !TV ? 'Tap here' : 'Press ▼', PITCH_PROMPT = TV || !matchMedia('(pointer: coarse)').matches ? '▲ ▼ to fly up or dive' : '';
const HOLD = TV ? 'Hold OK' : matchMedia('(pointer: coarse)').matches ? 'Hold' : 'Hold Space';
function launchPrompt(m) { return m === 'ready' ? HOLD + ' to pull back' : m === 'pull' ? 'Let go to launch!' : ''; }
function action() {
  // a child mashing OK while the car rolls shouldn't skip the result, or launch with no power
  const since = performance.now() - (seat.n ? seat.modeAt : modeAt);
  if (seat.n) { if (S.mode === 'ready' && since >= 300) { S.pullT = 0; setMode('pull'); } return; } // another player: only their own launch
  if (S.mode === 'end' && stillDriving()) { pop('Waiting for ' + stillDriving() + (stillDriving() > 1 ? ' cars' : ' car'), ''); return; }
  if (S.mode === 'end' && since < 900 || (S.mode === 'ready' || S.mode === 'pull') && since < 300) return;
  switch (S.mode) {
    case 'title': menuItems()[menuAt]?.click(); break;
    case 'settings': case 'slots': case 'pick': menuItems()[menuAt]?.click(); break;
    case 'ready': S.pullT = 0; setMode('pull'); break;
    case 'pull': break; // letting go launches, in press()
    case 'end': reset(); goNewRoad(); toRound(RREcon.next(save, shopOf())?.short === 0 ? 'garage' : 'ready'); break; // the garage only when something can be bought
    case 'garage': garage.key('Enter'); break;
    case 'pause': menuItems()[menuAt]?.click(); break;
  }
}
function back() {
  if (S.mode === 'pause') choose('resume');
  else if (S.mode === 'settings') choose('done');
  else if (S.mode === 'slots') choose('slotsBack');
  else if (S.mode === 'pick') { reset(); setMode('title'); }
  else if (S.mode === 'title') {}
  else if (S.mode === 'garage') garage.key('Back');
  else if (S.mode === 'ready') setMode('garage'); // skipped past the upgrades: back to the garage (its own Back goes to the title)
  else if (S.mode === 'end') { reset(); setMode('title'); }
  else setMode('pause');
}
function press(key, down) {
  if (!$('update').hidden && $('update').classList.contains('done')) { if (down) $('update').hidden = true; return; } // any key closes "Updated!"
  if (down) { startMusic(); sfxWake(); } // the first press anywhere lets the browser play sound
  if (key === 'Enter' || key === ' ') { if (down) action(); else if (S.mode === 'pull') letGo(); return; }
  if (key === 'Back') { if (down && !seat.n) back(); return; }
  // The title's menu is a grid: Play across the top, Settings and Load Game side by side under it. On Play, Left and Right pick
  // the road; on the bottom row they move between Settings and Load Game, and Up goes back to Play.
  if (S.mode === 'title' && /^Arrow/.test(key)) {
    input.keys.delete(key); if (!down) return;
    const items = menuItems(), i = items[menuAt] ? menuAt : 0;
    if (i === 0) { if (key === 'ArrowDown') menuAt = 1; else if (key !== 'ArrowUp') pickRoad(key === 'ArrowRight' ? 1 : -1); }
    else if (key === 'ArrowUp') menuAt = 0;
    else if (key === 'ArrowLeft') menuAt = 1; else if (key === 'ArrowRight') menuAt = Math.min(2, items.length - 1);
    if (i === 0 && menuAt === 0 && key !== 'ArrowUp' && key !== 'ArrowDown') playSfx('tick'); else menuTick(); // (a new road picked ticks too)
    focusMenu(); return;
  }
  if ((key === 'ArrowDown' || key === 'ArrowUp') && (S.mode === 'run' || S.mode === 'stop')) {
    if (down) input.keys.add(key); else input.keys.delete(key); // held: the glider's nose, with that setting
    if (down && key === 'ArrowDown' && !(S.gliding && pitchOn())) useButton();
    return;
  }
  if (down) input.keys.add(key); else input.keys.delete(key);
  if (S.mode === 'garage') { if (down) garage.key(key); return; }
  const items = down && MENUS[S.mode] ? menuItems() : [];
  if (items.length && S.mode === 'pick' && (key === 'ArrowLeft' || key === 'ArrowRight')) { tickAt = menuAt; menuAt = key === 'ArrowLeft' ? 0 : items.length - 1; menuTick(); focusMenu(); return; }
  if (items.length && (key === 'ArrowUp' || key === 'ArrowDown')) { const n = items.length; tickAt = menuAt; menuAt = (menuAt + (key === 'ArrowDown' ? 1 : n - 1)) % n; menuTick(); focusMenu(); }
  if (items.length && S.mode === 'settings' && (key === 'ArrowLeft' || key === 'ArrowRight')) { const b = items[menuAt]; if (b && b.dataset.do !== 'done') choose(b.dataset.do); }
}
// The TV's update screen. install.sh asks the running app to show it (with the update's top three changes) just
// before it installs the new version, so the game doesn't just vanish, and opens the new one with ?updated, which shows
// "Updated!" and the same list (update.txt, from tv/update-notes.txt) until a key is pressed.
function showUpdate(done, notes) {
  $('updHead').textContent = done ? 'Updated!' : 'Updating…';
  $('updSub').textContent = done ? 'What\'s new:' : 'Back in a moment! What\'s new:';
  $('updList').innerHTML = notes.slice(0, 3).map(n => `<li>${n.replace(/[<>&]/g, '')}</li>`).join('');
  $('update').hidden = false; $('update').classList.toggle('done', done);
  // "Updated!" stays until a key is pressed: the TV may be asleep when the update lands, and a page can't tell

}
window.rrUpdating = notes => showUpdate(false, String(notes || '').split('|').map(s => s.trim()).filter(Boolean));
if (/[?&]updated\b/.test(location.search)) fetch('update.txt').then(r => r.ok ? r.text() : '').then(t => { const n = t.split('\n').map(s => s.trim()).filter(s => s && !s.startsWith('#')); if (n.length) showUpdate(true, n); }).catch(() => {});
// The TV app: every remote and game controller.
window.onRemoteKey = (player, key, down) => press(key, down);
const KEYS = { ArrowLeft: 'ArrowLeft', ArrowRight: 'ArrowRight', ArrowUp: 'ArrowUp', ArrowDown: 'ArrowDown', a: 'ArrowLeft', d: 'ArrowRight', w: 'ArrowUp', s: 'ArrowDown', Enter: 'Enter', ' ': 'Enter', Escape: 'Back', Backspace: 'Back', p: 'Back' };
addEventListener('keydown', e => { const k = KEYS[e.key.length === 1 ? e.key.toLowerCase() : e.key]; if (!k) return; e.preventDefault(); if (!e.repeat) press(k, true); });
addEventListener('keyup', e => { const k = KEYS[e.key.length === 1 ? e.key.toLowerCase() : e.key]; if (k) press(k, false); });
const letGoOfAll = () => { input.keys.clear(); touches.clear(); input.touch = 0; input.phone = 0; if (stick.id !== null) stickEnd(); };
addEventListener('blur', letGoOfAll);
// the TV's Home button, a call, another tab: pause rather than drive on unseen
document.addEventListener('visibilitychange', () => { if (document.hidden) { letGoOfAll(); if (S.mode === 'pull' || S.mode === 'run' || S.mode === 'stop') setMode('pause'); } });
// Touch on this device: during a run, a floating joystick steers (Nick, 2026-12-15, like car-evolve games): wherever the
// finger lands, a see-through ring appears under it, the knob follows the finger, and steering is how far the knob is
// pushed left or right of where the finger landed (not where on the screen it is). Pushed past the rim, the ring slides
// along behind the finger, so turning back answers at once. Otherwise a tap is OK. One finger steers; others are ignored.
const touches = new Map(); // (kept: other code clears it when a run starts or the page loses focus)
const stick = { id: null, inp: null, ox: 0, oy: 0, x: 0, y: 0, r: 1, used: false, el: $('stick'), knob: $('stickKnob'), glow: $('stickGlow') };
const stickDraw = () => {
  const dx = stick.x - stick.ox, dy = stick.y - stick.oy, k = clamp(dx / stick.r, -1, 1);
  stick.el.style.transform = `translate3d(${stick.ox}px,${stick.oy}px,0)`;
  stick.knob.style.transform = `translate3d(${dx}px,${dy}px,0)`;
  stick.glow.style.opacity = Math.abs(k).toFixed(2); stick.glow.style.transform = `scaleX(${k < 0 ? -1 : 1})`;
  // a small dead zone in the middle, so a resting thumb doesn't drift the car
  const a = Math.abs(k), DEAD = .08; stick.inp.touch = a < DEAD ? 0 : Math.sign(k) * (a - DEAD) / (1 - DEAD);
};
const stickMove = (x, y) => {
  stick.x = x; stick.y = y;
  const dx = x - stick.ox, dy = y - stick.oy, d = Math.hypot(dx, dy);
  if (d > stick.r) { const f = (d - stick.r) / d; stick.ox += dx * f; stick.oy += dy * f; } // the ring follows a finger that runs past the rim
  stickDraw();
};
const stickStart = e => {
  stick.id = e.pointerId; stick.inp = input; stick.r = stick.el.offsetWidth * .36 || 50; stick.ox = e.clientX; stick.oy = e.clientY;
  stick.used = true; document.body.classList.remove('stickHint');
  stick.el.classList.remove('off'); stick.el.classList.add('on'); stickMove(e.clientX, e.clientY);
};
const stickEnd = () => { stick.id = null; touches.clear(); (stick.inp || input).touch = 0; stick.el.classList.remove('on'); stick.el.classList.add('off'); stick.knob.style.transform = 'translate3d(0,0,0)'; stick.glow.style.opacity = 0; };
canvas.addEventListener('pointerdown', e => { if (S.mode === 'run' || S.mode === 'stop') { if (stick.id !== null) return; canvas.setPointerCapture(e.pointerId); touches.set(e.pointerId, e.clientX); stickStart(e); } else if (S.mode === 'pause') choose('resume'); else action(); });
canvas.addEventListener('pointermove', e => { if (e.pointerId === stick.id) stickMove(e.clientX, e.clientY); });
const lift = e => { if (e.pointerId === stick.id) stickEnd(); };
canvas.addEventListener('pointerup', lift); canvas.addEventListener('pointercancel', lift);
$('touchMenu').addEventListener('click', () => back());
$('end').addEventListener('click', () => action());
$('prompt').addEventListener('pointerdown', e => { if (S.mode === 'run' || S.mode === 'stop') { e.stopPropagation(); useButton(); } }); // touch: the prompt is the drop (or booster) button
canvas.addEventListener('pointerup', () => { if (S.mode === 'pull') letGo(); });
$('title').addEventListener('click', e => { if (!e.target.closest('#join') && !e.target.closest('button') && !e.target.closest('a')) choose('play'); });

// ---------- Music: one loop, gapless through Web Audio ----------
const music = { ctx: null, gain: null, buf: null, src: null, loading: false, el: null };
// On the TV the music plays through an <audio> element instead: Android's own media player keeps big buffers on its own
// threads, where Web Audio on the Chromecast stuttered while the game was busy drawing (Nick, 2026-12-13).
function startMusic() {
  if (!settings.music) return;
  if (TV) {
    if (!music.el) { music.el = new Audio('music.mp3'); music.el.loop = true; music.el.volume = .5; music.el.preload = 'auto'; }
    if (music.el.paused && !document.hidden) music.el.play().catch(e => console.log('music: ' + e.message));
    return;
  }
  try {
    if (!music.ctx) { const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return; try { music.ctx = new AC({ latencyHint: 'playback' }); } catch { music.ctx = new AC(); } /* big buffers: smooth over busy frames */ music.gain = music.ctx.createGain(); music.gain.gain.value = .5; music.gain.connect(music.ctx.destination); }
    if (music.ctx.state === 'suspended' && !document.hidden) music.ctx.resume();
    if (music.src) return;
    if (!music.buf) {
      if (music.loading) return; music.loading = true;
      fetch('music.mp3').then(r => r.arrayBuffer()).then(b => new Promise((ok, no) => music.ctx.decodeAudioData(b, ok, no)))
        .then(b => { music.buf = b; music.loading = false; startMusic(); }).catch(e => { music.loading = false; console.log('music: ' + (e && e.message)); });
      return;
    }
    const src = music.ctx.createBufferSource(); src.buffer = music.buf; src.loop = true; src.connect(music.gain); src.start(); music.src = src;
  } catch (e) { console.log('music: ' + e.message); }
}
function stopMusic() { music.el?.pause(); if (music.src) { try { music.src.stop(); } catch {} music.src = null; } }
document.addEventListener('visibilitychange', () => { if (music.el) { if (document.hidden) music.el.pause(); else if (settings.music) startMusic(); } if (!music.ctx) return; if (document.hidden) music.ctx.suspend(); else if (settings.music) music.ctx.resume(); });

// ---------- Sound effects (Nick's picks, 2026-12-13): a boing as the spring lets go, a whoosh as the car flies off, the
// inside of a car driving while it is on the road (louder and higher the faster it goes, kept under the music), wind
// while the glider is up, a splash through a puddle, and a whoosh for boosts (strips, the turbo, Sky Hop's rings).
// sfx/ holds them trimmed and small (credits in sfx/CREDITS.txt). As with the music, the TV plays them through <audio>
// elements (Android's media player); elsewhere through Web Audio, where the loops are gapless and their volume works
// on iPads too.
// Since 2026-12-17 also our own synthesized ones (tools/sfx-synth.py makes them): a cone's bonk, a crash, the thud of a
// landing, a chime for parts and bonuses, the garage's cash register (and a soft 'nope' when it's too dear), a tick
// between menu buttons, the end card's coin count and a fanfare for a finished road, a new best or a built car.
const SHOTS = { boing: .8, whoosh: .55, splash: .7, boost: .6, bonk: .55, crash: .6, land: .55, chime: .45, buy: .6, nope: .4, tick: .22, coins: .5, fanfare: .55 }, LOOPS = ['drive', 'wind'];
const POP_SFX = { crash: 'crash', bonk: 'bonk', gold: 'chime', finish: 'chime' }; // a run's pops (their haptic kind) that make a sound
const sfx = { ctx: null, gain: null, bufs: {}, els: {}, loops: {}, at: 0 };
function sfxWake() {
  if (TV) { for (const k in SHOTS) if (!sfx.els[k]) { const e = new Audio('sfx/' + k + '.mp3'); e.preload = 'auto'; e.volume = SHOTS[k]; sfx.els[k] = e; }
    for (const k of LOOPS) if (!sfx.loops[k]) { const e = new Audio('sfx/' + k + '.wav'); e.loop = true; e.preload = 'auto'; e.volume = 0; e.preservesPitch = false; sfx.loops[k] = { el: e }; }
    return; }
  if (!sfx.ctx) {
    const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
    try { sfx.ctx = new AC({ latencyHint: 'playback' }); } catch { sfx.ctx = new AC(); }
    sfx.gain = sfx.ctx.createGain(); sfx.gain.gain.value = .8; sfx.gain.connect(sfx.ctx.destination);
    for (const f of [...Object.keys(SHOTS).map(k => k + '.mp3'), ...LOOPS.map(k => k + '.wav')])
      fetch('sfx/' + f).then(r => r.arrayBuffer()).then(b => new Promise((ok, no) => sfx.ctx.decodeAudioData(b, ok, no))).then(b => { sfx.bufs[f.split('.')[0]] = b; }).catch(() => {});
  }
  if (sfx.ctx.state === 'suspended' && !document.hidden) sfx.ctx.resume();
}
function playSfx(k, vol = 1) {
  if (document.hidden) return;
  if (TV) { const e = sfx.els[k]; if (e) { e.volume = clamp(SHOTS[k] * vol, 0, 1); try { e.currentTime = 0; } catch {} e.play().catch(() => {}); } return; }
  const b = sfx.bufs[k]; if (!b || !sfx.ctx) return;
  const src = sfx.ctx.createBufferSource(), g = sfx.ctx.createGain(); g.gain.value = vol * (k === 'whoosh' ? .7 : 1);
  src.buffer = b; src.connect(g); g.connect(sfx.gain); src.start();
}
// One looping sound at a volume (0 = silent and, on the TV, paused) and a speed (1 = as recorded; higher is higher).
function loopSfx(k, want, rate, tell) {
  if (TV) {
    const e = sfx.loops[k]?.el; if (!e) return;
    if (want > 0 && e.paused) e.play().catch(() => {});
    if (!tell && want > 0) return; // the media player is told about 10 times a second, not 60
    e.volume = Math.max(0, Math.min(1, want)); if (want > 0) e.playbackRate = rate; else if (!e.paused) e.pause();
    return;
  }
  if (!sfx.ctx || !sfx.bufs[k]) return;
  let l = sfx.loops[k];
  if (!l) { const src = sfx.ctx.createBufferSource(), g = sfx.ctx.createGain(); src.buffer = sfx.bufs[k]; src.loop = true; g.gain.value = 0; src.connect(g); g.connect(sfx.gain); src.start(); l = sfx.loops[k] = { src, g }; }
  const t = sfx.ctx.currentTime; l.g.gain.setTargetAtTime(want, t, k === 'wind' ? .25 : .08); l.src.playbackRate.setTargetAtTime(rate, t, .1);
}
// Called every frame: the loops follow the first player's car. Driving: on the road (silent in the air, off the road's
// run, or paused). Wind: while the glider is up, louder the faster it flies.
function carSound(st) {
  const on = (st.mode === 'run' || st.mode === 'stop') && !document.hidden, tell = ++sfx.at % 6 === 0;
  const rolling = on && !st.air && st.v > .8, flying = on && st.gliding;
  loopSfx('drive', rolling ? Math.min(1, st.v / 35) * .2 : 0, .8 + .45 * Math.min(1, st.v / 70), tell);
  loopSfx('wind', flying ? (.14 + .12 * Math.min(1, st.v / 60)) : 0, .9 + .25 * Math.min(1, st.v / 80), tell);
}
document.addEventListener('visibilitychange', () => { if (document.hidden) { for (const k in sfx.loops) sfx.loops[k].el?.pause(); sfx.ctx?.suspend(); } else sfx.ctx?.resume(); });
addEventListener('pointerdown', () => { startMusic(); sfxWake(); }, { capture: true });

// ---------- Phones as controllers (link.js) ----------
// A phone opens controller.html, types the four digits shown here (or scans the code), and from then on finds this
// screen by itself. It sends "K key 1|0" for buttons and "A x" for steering, x from -1 to 1. We send it {mode, label}.
const phones = new Map();
let host = null;
const sentTo = new Map(); // what each pretend phone was told (tests only: rrDebug.phones.fake())
const roomCode = String(1000 + (crypto.getRandomValues(new Uint16Array(1))[0] % 9000));
const secret = (() => { let s = ls('rr-secret'); if (!s) { s = [...crypto.getRandomValues(new Uint8Array(20))].map(b => b.toString(16).padStart(2, '0')).join(''); ls('rr-secret', s); } return s; })();
let phonePowerAt = 0;
function tellPower() { // each phone's meter follows its own car's pull, about 15 times a second
  if (!host || !phones.size || performance.now() - phonePowerAt < 66) return;
  phonePowerAt = performance.now();
  for (const [n, s] of phones) if (s && s.S.mode === 'pull') host.send(n, JSON.stringify({ p: Math.round(s.S.power * 100) / 100 }));
}
// ---------- Players on one TV ----------
// The first phone shares the first car with the remote, as before. Each phone after that brings a car of its own, up
// to four; the screen splits into a lane each (or quarters, in Settings). Everyone launches together each round.
// For now every car is built from the same game's garage (the "Family game"); its coins go into that garage.
function seatFor(n) {
  const taken = new Set([...phones.values()].filter(Boolean).map(s => s.n));
  if (!taken.has(0)) return seats[0];
  if (seats.length >= MAX_SEATS) return null;
  let k = 1; while (seats.some(s => s.n === k)) k++;
  const s = makeSeat(k); seats.push(s); fitSeat(s);
  asSeat(s, () => { reset(); S.mode = seats[0].S.mode === 'ready' ? 'ready' : 'wait'; }); // joining mid-run: in from the next round
  return s;
}
function leave(s) { const i = seats.indexOf(s); famVer++; if (i > 0) seats.splice(i, 1); if (seats.length < 2) picked = false; /* (the next group picks again) */ for (const l of laneTags.splice(0)) l.remove(); if (seats[0].S.mode === 'end') asSeat(seats[0], showParty); } // (the car the end card waited on may be this one)
// The first player moved on: everyone else gets ready too (or waits while the garage or the title is open).
function guestsTo(m) { for (const s of seats) if (s.n) asSeat(s, () => { fitSeat(s); reset(); S.mode = m; seat.modeAt = performance.now(); seat.result = null; tellPhones(seat); }); }
// how many other cars are still on the road (the round ends when every car has stopped)
const stillDriving = () => seats.filter(s => s.n && ['pull', 'run', 'stop'].includes(s.S.mode)).length;
// The end card with everyone on it: each player's distance, longest first, and a star for a new best.
let teamKey = '', teamWasBest = false;
function showParty() {
  const el = $('endParty'); if (!el) return;
  el.hidden = seats.length < 2; if (el.hidden) { document.body.classList.remove('waitCars'); return; }
  const rows = seats.filter(s => s.result || s.S.mode !== 'wait').map(s => ({ s, r: s.result })).sort((a, b) => (b.r?.m ?? -1) - (a.r?.m ?? -1));
  const left = stillDriving(), coins = rows.reduce((n, { r }) => n + (r?.earned || 0), 0);
  // Teamwork: the distances add up to the team's, against the team best on this road (kept in the TV game)
  let head = 'Round over!';
  if (!left && team()) {
    const tot = Math.round(rows.reduce((n, { r }) => n + (r?.m || 0), 0) * 10) / 10, key = rows.map(({ r }) => r?.m).join() + '|' + roadNow;
    const rs = roadSave(roadNow, seats[0].bank);
    if (key !== teamKey) { teamKey = key; teamWasBest = tot > (rs.team || 0); if (teamWasBest) { rs.team = tot; asSeat(seats[0], store); } }
    head = (teamWasBest ? '★ Team best! ' : '🤝 Team ') + fmt(distOf(tot)) + ' ' + distUnit();
  }
  $('endTitle').textContent = left ? 'Waiting for ' + left + (left > 1 ? ' cars…' : ' car…') : head;
  document.body.classList.toggle('waitCars', !!left); // (until then each lane shows its own finish card)
  $('endCoins').textContent = '+' + fmt(coins);
  el.innerHTML = rows.map(({ s, r }, i) => { const L = lookOf(s); return `<li style="--me:${L.color}"${!left && !team() && i === 0 && r ? ' class="win"' : ''}><i class="pat-${L.pattern}">${L.face}</i><span>${esc(L.name)}</span><b>${r ? fmt(distOf(r.m)) + ' ' + distUnit() + (r.best ? ' ★' : '') : '…'}</b></li>`; }).join('');
}
// Each phone hears about its own player's car (only); a phone with no seat (all four taken) is told so.
function tellPhones(only) {
  if (!host || !phones.size) return;
  for (const [n, s] of phones) {
    if (only && s !== only) continue;
    if (!s) { host.send(n, JSON.stringify({ mode: 'full', label: '', full: true, v: LINK_V })); continue; }
    asSeat(s, () => tellPhone(n));
  }
}
function tellPhone(n) {
  const label = { title: 'OK', ready: 'Hold to pull back', pull: 'Let go!', run: '', stop: '', end: 'Next', pause: 'OK', settings: 'OK', garage: 'OK' }[S.mode];
  const g = !!stats().glide, run = S.mode === 'run' || S.mode === 'stop';
  seat.sentButton = buttonNow(); seat.sentFly = flyNow(); const look = lookOf(seat);
  // pad: which controls the phone shows. act: what its action button does now. fly: the glider's nose is steerable.
  const t = JSON.stringify({ mode: S.mode, label, glide: g && !pitchOn(), down: g && run && !pitchOn() ? 'Swipe down to drop' : '', pad: settings.pad, act: seat.sentButton, fly: seat.sentFly, auto: autoExtra(), manual: manualExtra(), player: seats.length > 1 || seat.m >= 0 ? { n: seat.n + 1, name: look.name, face: look.face, color: look.color, pattern: look.pattern } : null,
    // the family, for the phone's "Who's playing?" sheet: who this phone is (me), who's taken, and the choices to edit with
    shop: shopFor(seat), menu: !seat.n ? menuFor() : asSeat(seats[0], () => SHARED.includes(S.mode) && (team() || S.mode === 'pick') ? menuFor() : null), play: MODES.of(settings.play).name, v: LINK_V, me: seat.m, fam: family.map((m, i) => ({ name: m.n, face: m.e, color: m.c, pattern: PATS[m.p], taken: !!playedBy(i) && seat.m !== i, playing: !!playedBy(i) })), faces: FACES, colors: PAL, patterns: PATS });
  host.send(n, t);
}
// ---- The phone as a companion: a copy of what the TV shows, to tap (the first phone; the others have their own garage) ----
// title, pause, settings, Load Game: the card's buttons, with the one the remote is on. Garage: the cards and Go.
// End: the result, and the buttons to go on.
const menuLabel = b => b.querySelector('.sHead') ? [...b.querySelectorAll('.sHead,.sRoad')].map(e => e.textContent).join(' · ') : b.textContent.replace(/\s+/g, ' ').trim();
function menuFor() {
  const m = S.mode;
  if (m === 'garage') return { k: 'garage', coins: save.coins | 0, at: garage.at, cards: garage.cards(), road: ROAD.name };
  if (m === 'end') { const w = stillDriving(); return { k: 'end', wait: w, title: $('endTitle').textContent, dist: $('endDist').textContent, coins: $('endCoins').textContent, best: $('endBest').textContent, extra: $('endExtra').hidden ? '' : $('endExtra').textContent }; }
  if (m === 'pick') return { k: 'pick', at: menuAt, items: MODES.list.map(o => o.name), modes: MODES.list };
  if (!MENUS[m]) return null;
  const open = Math.min(ROADS.length - 1, save.open | 0);
  return { k: m, at: menuAt, items: menuItems().map(menuLabel), road: m === 'title' ? { name: ROAD.name, l: roadNow > 0, r: roadNow < open } : null };
}
// What the other phones may work too: the Teamwork/Rivals pick, and in Teamwork the shared garage and the result
const SHARED = ['pick', 'garage', 'end'];
function guestMenu(t) { asSeat(seats[0], () => { if (SHARED.includes(S.mode) && (team() || S.mode === 'pick') && /^(i|card|next) /.test(t + ' ')) phoneMenu(t); }); }
function phoneMenu(t) {
  const [what, arg] = t.split(' '), n = parseInt(arg, 10);
  if (what === 'i' && MENUS[S.mode]) { const b = menuItems()[n]; if (b) { menuAt = n; focusMenu(); b.click(); } }
  else if (what === 'road' && S.mode === 'title') pickRoad(n > 0 ? 1 : -1);
  else if (what === 'card' && S.mode === 'garage') garage.pick(n);
  else if (what === 'next' && S.mode === 'end') action();
  else if (what === 'back') back();
  tellPhones(seats[0]);
}
// Haptics: the phone that drives this car buzzes for what happens to it (game.js says what, the phone how hard).
// Most come from the words that pop up; launches, landings and the grass are told directly.
const RUN_MODES = ['pull', 'run', 'stop'];
const HAPT = [[/Ouch|Crash|wrecked|Whack|Too hot|Hot hot/, 'crash'], [/Bonk|Bump/, 'bonk'], [/Turbo|Boost|boost|Boing|Parachute/, 'boost'],
  [/Splash|Sand|Snow|Slippery|Oil|Bush|Tumbleweed|Umbrella|Steam|Poof|castle/, 'rough'], [/Finish/, 'finish'], [/Bonus|part|built|Plowed|Shield|is open/, 'gold'], [/Jump|Glide/, 'jump']];
function hapt(kind, x) {
  if (!host || !phones.size || !kind) return;
  const now = performance.now(); if (now - (seat.haptAt || 0) < 70) return; seat.haptAt = now; // (two at once: one buzz)
  for (const [n, s] of phones) if (s === seat) host.send(n, 'H ' + kind + (x != null ? ' ' + x : ''));
}
const haptOf = text => (HAPT.find(([r]) => r.test(text)) || [])[1];
// The road's extra when it's built and works by itself (the phone says so on its idle button), else ''.
function autoExtra() {
  const x = ROAD.extra; return hasExtra() && (save[x] | 0) > 0 ? RREcon.EXTRAS[x].name : '';
}
// Whether it waits for the button (the boosters setting), so the phone can say it isn't ready yet.
const manualExtra = () => (ROAD.extra === 'turbo' || ROAD.extra === 'chute') && settings.boosters === 'button';
// During a run the action button's job changes (a turbo charge ready, a glide starting): tell the phones when it does.
function tellButton() { if (host && phones.size && (buttonNow() !== seat.sentButton || flyNow() !== seat.sentFly)) tellPhones(seat); }
function showJoin() {
  const url = SITE + 'controller.html#' + roomCode;
  $('joinCode').innerHTML = [...roomCode].map(c => `<b>${c}</b>`).join('');
  if (window.hhQr) { const q = hhQr(url), svg = $('joinQr'); svg.setAttribute('viewBox', `0 0 ${q.s} ${q.s}`); svg.firstElementChild.setAttribute('d', q.d); }
  $('phoneCount').textContent = phones.size ? phones.size + (phones.size === 1 ? ' phone' : ' phones') + ' connected' : '';
}
// What the TV does when a phone comes, speaks and goes. The tests drive these too, with pretend phones (rrDebug.phones).
const phoneLink = {
  open: n => { const s = seatFor(n); phones.set(n, s); showJoin(); tellPhones(); pop(s ? (s.n ? lookOf(s).name + ' joined' : 'Phone connected') : 'All four cars are taken', ''); },
  heard: (n, t) => { const s = phones.get(n); if (!s) return; asSeat(s, () => heardFrom(t)); },
  gone: n => { if (!phones.has(n)) return; const s = phones.get(n); phones.delete(n); if (s) asSeat(s, () => { input.phone = 0; input.lift = 0; input.keys.clear(); }); if (s && s.n) leave(s); else if (s) { s.m = -1; famVer++; } if (s) tellPhones(); showJoin(); }, // nothing it held stays held
};
if (window.hhHost && window.RTCPeerConnection && crypto.subtle) {
  hhHost({
    code: roomCode, secret, name: window.rrApp?.name?.() || 'Clunker Dash',
    address: () => window.rrApp?.address?.() || '',
    ...phoneLink,
  }).then(h => { host = h; }).catch(e => console.log('phones off: ' + e.message));
  // On a Cast TV (cast/index.html): what the phone that cast it needs to join, once the room is open.
  window.rrCastInfo = () => host ? { secret, name: 'Clunker Dash TV' } : null;
} else $('join').hidden = true;
function heardFrom(t) {
      if (t.startsWith('A ')) { const x = parseFloat(t.slice(2)); if (Number.isFinite(x)) { input.phone = clamp(x, -1, 1); input.phoneAt = performance.now(); } return; }
      if (t.startsWith('Y ')) { const y = parseFloat(t.slice(2)); if (Number.isFinite(y)) { input.lift = clamp(y, -1, 1); input.liftAt = performance.now(); } return; }
      if (t.startsWith('F ')) { if (pickMember(seat, +t.slice(2))) { tellPhones(); if (seats.length > 1) pop(lookOf(seat).name + (seat.n ? '' : ' is playing'), ''); } else tellPhones(seat); return; }
      if (t.startsWith('G ')) { if (phoneBuy(seat, t.slice(2))) { pop('Bought!', 'gold'); hapt('buy'); tellPhones(seat); } else tellPhones(seat); return; }
      if (t.startsWith('M ')) { if (!seat.n) phoneMenu(t.slice(2)); else guestMenu(t.slice(2)); return; } // the first phone works the TV's screens from its own copy of them
      if (t.startsWith('N ')) { const m = /^N (\d) (name|face|color|pattern) (.+)$/s.exec(t); if (m && editMember(seat, +m[1], m[2], m[3])) tellPhones(); else tellPhones(seat); return; }
      if (t === 'S pad button' || t === 'S pad swipe') { if (!seat.n) setPad(t.slice(6)); return; } // the phone's own style switch
      const m = /^K (ArrowLeft|ArrowRight|ArrowUp|ArrowDown|Enter|Back) ([01])$/.exec(t);
      if (m) press(m[1], m[2] === '1');
}
showJoin();

// ---------- Camera and frame ----------
// cam: each seat's camera (newCam)
// The driving camera, by the Camera setting: how far behind (m), how high, how far ahead it looks and how high there.
// Close (Nick, 2026-12-13) sits low right behind the car so it fills the bottom of the screen; Far is about the old view.
const CAMS = { close: { back: 5, up: 2.4, ahead: 11, look: .7, name: 'Close' }, medium: { back: 5.4, up: 2.6, ahead: 12, look: 1, name: 'Medium' }, far: { back: 11.5, up: 5, ahead: 14, look: 1.1, name: 'Far' } };
const camOf = () => CAMS[settings.cam] || CAMS.close;
// Portrait: a phone or tablet held upright (never the TV). Its screen is narrow, so the camera opens its view taller
// (to see as much of the road's width as it can), rides higher and further back, and sits the car in the lower part of
// the screen with the road running up it. The same Camera setting picks Close, Medium or Far.
const CAMS_P = { close: { back: 5.8, up: 3, ahead: 14, look: 0 }, medium: { back: 7.6, up: 3.9, ahead: 15, look: .2 }, far: { back: 12, up: 6, ahead: 17, look: .5 } };
// how far each portrait view moves the picture up (share of half the screen), to clear the screen's panels
const PORT_SHIFT = { run: 0, ready: 0, title: .15, garage: .56, end: 0 };
// (a lane of a split TV screen is tall and narrow too, so it gets the same camera)
let viewW = 1, viewH = 1; // the view being drawn, in pixels
const portrait = () => (!TV || seats.length > 1) && viewH > viewW * 1.05;
// the view's height (radians) for a portrait screen of this shape: tall enough to show about a road's width near the car
const portraitFov = () => clamp(2 * Math.atan(.48 * viewH / viewW), 1, 1.6);
// seat.camD: the car's d the camera last followed
const mCar = M4.make(), mBase = M4.make(), mTmp = M4.make(), mTmp2 = M4.make(), mWheel = M4.make(), mI = M4.place(M4.make(), 0, 0, 0);
// seat.wing: how open the glider's wings are, 0 to 1
const inCar = (x, y, z, yaw, pitch, roll, sx, sy, sz) => M4.mul(mWheel, mCar, M4.place(mTmp, x, y, z, yaw, pitch, roll, sx, sy, sz)); // a place on the car
let last = 0, acc = 0, slowFrames = 0, frameCount = 0, titleT = 0, fpsN = 0, fpsT = 0;
const hud = { track: $('track'), dist: $('dist'), speed: $('speed'), marker: $('marker'), coins: $('coinCount'), fill: $('powerFill') };
let shown = { dist: -1, speed: -1, coins: -1, flagW: -1, power: -1, parts: -1 };
addEventListener('resize', () => { shown.flagW = shown.dist = -1; }); // turned sideways or upright: the road bar's width changed
// Where player i of n draws, in pixels from the bottom left: lanes side by side, or quarters for four (Settings).
function laneRect(i, n) {
  const W = canvas.width, H = canvas.height;
  if (n === 4 && settings.split === 'quads') { const w = W >> 1, h = H >> 1; return [(i & 1) * w, i < 2 ? h : 0, w, h]; }
  const w = Math.floor(W / n); return [i * w, 0, i === n - 1 ? W - i * w : w, H];
}
// Each lane's own label, over its top: the player's colour, pattern and name, distance, speed, and what to do now.
const laneTags = [];
function laneTag(i, s, x, y, w, h) {
  let el = laneTags[i];
  if (!el) { el = laneTags[i] = document.createElement('div'); el.className = 'lane'; el.innerHTML = '<div class="tag"><i></i><span></span><b></b></div><p class="say"></p><div class="fin" hidden></div><div class="pow"><i></i></div>'; document.body.append(el); }
  const L = lookOf(s), W = canvas.width, H = canvas.height, st = s.S;
  const key = [x, y, w, h, W, H].join();
  if (el.dataset.at !== key) { el.dataset.at = key; Object.assign(el.style, { left: x / W * 100 + '%', width: w / W * 100 + '%', top: (H - y - h) / H * 100 + '%', height: h / H * 100 + '%' }); }
  const who = s.n + ':' + famVer; if (el.dataset.n !== who) { el.dataset.n = who; el.style.setProperty('--me', L.color); const i = el.querySelector('.tag i'); i.className = 'pat-' + L.pattern; i.textContent = L.face; el.querySelector('.tag span').textContent = L.name; }
  const d = fmt(distOf(tenths(st.d))) + ' ' + distUnit(), b = el.querySelector('.tag b'); if (b.textContent !== d) b.textContent = d;
  const toast = performance.now() - s.toastAt < 1500 ? s.toast : '';
  const say = toast || st.mode === 'end' ? toast : { ready: (s.n ? 'Hold' : HOLD) + ' to pull back', pull: 'Let go to launch!', wait: 'Next round soon' }[st.mode] || '';
  const p = el.querySelector('.say'); if (p.textContent !== say) p.textContent = say; p.hidden = !say;
  // this player's own finish card, in their lane (the big card with everyone waits until every car has stopped)
  const r = st.mode === 'end' && s.result, f = el.querySelector('.fin'), fk = r ? [r.m, r.earned, r.best, r.finished, r.time, r.note].join() : '';
  if (f.dataset.k !== fk) { f.dataset.k = fk; f.hidden = !r; if (r) f.innerHTML = `<b>${r.finished ? '⏱ ' + r.time.toFixed(1) + ' s' : fmt(distOf(r.m)) + ' ' + distUnit()}</b><span>${COIN} +${fmt(r.earned)}</span>${r.best ? '<em>★ New best!</em>' : ''}${r.note ? '<em>' + esc(r.note) + '</em>' : ''}`; }
  const pw = el.querySelector('.pow'); pw.hidden = st.mode !== 'pull'; if (!pw.hidden) pw.firstElementChild.style.transform = `scaleY(${st.power})`;
  // a face over each other player's ghost car in this lane (moved with a transform, so the page isn't laid out again)
  for (const o of seats) {
    if (o === s) continue;
    let g = el.querySelector(`.gh[data-n="${o.n}"]`);
    if (!g) { g = document.createElement('div'); g.className = 'gh'; g.dataset.n = o.n; g.innerHTML = '<b></b>'; el.append(g); }
    const at = nearby(o) && gfx.project(o.seenAt[0], o.seenAt[1], o.seenAt[2], ghostAt);
    const show = !!at && Math.abs(at[0]) < 1.1 && Math.abs(at[1]) < 1.1;
    if (g.hidden !== !show) g.hidden = !show; if (!show) continue;
    const L = lookOf(o), who = L.color + L.face + L.name;
    if (g.dataset.who !== who) { g.dataset.who = who; g.style.setProperty('--me', L.color); const b = g.firstElementChild; b.className = 'pat-' + L.pattern; b.textContent = L.face || L.name.replace(/\D/g, ''); }
    g.style.transform = `translate(${((at[0] + 1) * 50).toFixed(1)}%,${((1 - at[1]) * 50).toFixed(1)}%)`;
  }
}
const ghostAt = [0, 0];
function laneTagsOff() { if (laneTags.length) for (const l of laneTags.splice(0)) l.remove(); }

// Another player's car in this view, at its place on the road (only within 90 m: further off it's a speck).
const mOB = M4.make(), mOC = M4.make();
// Drawn see-through (a ghost, tinted with its player's colour) so it never hides the road or this player's own car.
const NEAR = ['pull', 'run', 'stop', 'end', 'ready'];
const nearby = o => NEAR.includes(o.S.mode) && Math.abs(o.S.d - S.d) < 90 && ghostA(o) > .05;
// how solid a ghost is: fading out as it comes up to the camera, so a car right behind it never fills the view
const ghostA = o => .45 * clamp((o.S.d - cam.z - 3) / 7, 0, 1);
function drawOther(o, mix, myD) {
  const carModel = (o.car || seats[0].car).model, wheelMesh = (o.car || seats[0].car).wheel;
  const s = o.S, P = o.PREV, d = mix(P.d, s.d);
  if (Math.abs(d - myD) > 90 || !NEAR.includes(s.mode)) return;
  const u = mix(P.u, s.u), off = Math.abs(u) > RW, under = off ? groundAt(-u, d) + .02 : surf(roadY, d) + .02;
  let y = s.air ? (P.air ? mix(P.y, s.y) : s.y) : under; if (s.ramp) { const r = s.ramp; y += clamp((d - (r.d - r.hl)) / (2 * r.hl), 0, 1) * r.h; }
  const yaw = Math.atan2(curveDX(d), 1) + mix(P.hd, s.hd) + mix(P.hk, s.hk), pitch = s.air ? (P.air ? mix(P.ap, s.ap) : s.ap) : groundPitch(d);
  M4.place(mOB, surf(curveX, d) - u, y, d, yaw, pitch, 0);
  M4.mul(mOC, mOB, M4.mul(mTmp2, M4.place(mTmp, 0, .5 + mix(P.bh, s.bh), 0, 0, mix(P.bp, s.bp), mix(P.br, s.br)), M4.place(mWheel, 0, -.5, 0)));
  gfx.draw(carModel.body, mOC);
  const spin = mix(P.spin, s.spin), ws = mix(P.ws, s.ws);
  for (const w of carModel.wheel.at) { M4.place(mTmp, w[0], w[1], w[2], w[2] > 0 ? -ws : 0, -spin); gfx.draw(wheelMesh, M4.mul(mWheel, mOB, mTmp)); }
  o.seenAt[0] = mOB[12]; o.seenAt[1] = mOB[13] + carModel.top + .9; o.seenAt[2] = mOB[14]; // where its name tag goes
}
const rgbOf = c => [1, 3, 5].map(i => parseInt(c.slice(i, i + 2), 16) / 255);
// the other players' cars, as ghosts, after the sky (so the sky shows through them too): depth first, then colour
function drawGhosts(mix, d) {
  const others = seats.filter(o => o !== seat && nearby(o)), best = bestPose(mix, d); if (!others.length && !best) return;
  if (best) { gfx.ghost('depth'); drawBest(best); gfx.ghost('color', BEST_RGB, best.a); drawBest(best); }
  for (const o of others) { gfx.ghost('depth'); drawOther(o, mix, d); gfx.ghost('color', rgbOf(lookOf(o).color), ghostA(o)); drawOther(o, mix, d); }
  gfx.ghost(null);
}

// ---- Recorded ghosts: each player's best run on each road, kept and replayed as a gold see-through car to race ----
// While the car runs, 10 samples a second, 5 numbers each: d·10, u·100, y·100 (null when on the ground: found again
// from the road), turn·1000, nose·1000 (null on the ground). About 12 KB a minute of driving; at most ten minutes kept.
const GHOST_HZ = 10, GHOST_MAX = 600 * GHOST_HZ * 5, BEST_RGB = [1, .78, .2];
const ghostKey = (key, r) => key + '-ghost-' + r;
const ghosts = new Map(); // storage key -> { m, time, p } or null (read once)
function ghostFor(key, r) {
  const k = ghostKey(key, r);
  if (!ghosts.has(k)) { let g = null; try { g = JSON.parse(localStorage.getItem(k)); } catch {} ghosts.set(k, g && Array.isArray(g.p) && g.p.length >= 10 ? g : null); }
  return ghosts.get(k);
}
// the ghost this player races on this road: none if their garage's best is now below it (that game was erased)
function myGhost() { const g = ghostFor(seat.key, roadNow); return g && g.m <= roadSave(roadNow).best + .05 ? g : null; }
// a finished run beats any run that didn't finish; then the faster time, or the longer distance
const beats = (a, b) => !b || (a.time ? !b.time || a.time < b.time : !b.time && a.m > b.m);
function recGhost() {
  const r = seat.rec; if (!r || (S.mode !== 'run' && S.mode !== 'stop') || r.length >= GHOST_MAX || S.runT < r.length / 5 / GHOST_HZ - 1e-6) return;
  let y = null;
  if (S.air) y = S.y; else if (S.ramp) { const R = S.ramp; y = baseY(S.u, S.d) + clamp((S.d - (R.d - R.hl)) / (2 * R.hl), 0, 1) * R.h; }
  r.push(Math.round(S.d * 10), Math.round(S.u * 100), y == null ? null : Math.round(y * 100), Math.round((S.hd + S.hk) * 1000), S.air ? Math.round(S.ap * 1000) : null);
}
// at the end of a run: it becomes the ghost when it beats the one kept (or there is none yet)
function keepGhost(m, time) {
  const p = seat.rec; seat.rec = null;
  if (!p || p.length < 10 || (saveOff && seat.key === SAVE_KEY) || !beats({ m, time }, myGhost())) return;
  const k = ghostKey(seat.key, roadNow), g = { v: 1, m, time, p }; ghosts.set(k, g);
  try { localStorage.setItem(k, JSON.stringify(g)); } catch {}
}
// where the ghost is t seconds after its launch (it waits where it stopped once its run is over)
function ghostPose(g, t) {
  const p = g.p, n = p.length / 5; let k = Math.min(t * GHOST_HZ, n - 1.0001); if (k < 0) k = 0;
  const a = Math.floor(k) * 5, b = a + 5, f = k - Math.floor(k), L = j => p[a + j] + (p[b + j] - p[a + j]) * f;
  const d = L(0) / 10, u = L(1) / 100, yA = p[a + 2], yB = p[b + 2];
  const y = yA == null && yB == null ? baseY(u, d) : ((yA == null ? baseY(p[a + 1] / 100, p[a] / 10) * 100 : yA) * (1 - f) + (yB == null ? baseY(p[b + 1] / 100, p[b] / 10) * 100 : yB) * f) / 100;
  const pitch = p[a + 4] != null && p[b + 4] != null ? L(4) / 1000 : groundPitch(d);
  return { d, u, y, yaw: Math.atan2(curveDX(d), 1) + L(3) / 1000, pitch, done: t * GHOST_HZ >= n - 1 };
}
// this player's best run, racing alongside from the launch (only while they drive)
function bestPose(mix, myD) {
  seat.bestOn = false;
  if (S.mode !== 'run' && S.mode !== 'stop') return null;
  const g = myGhost(); if (!g) return null;
  const q = ghostPose(g, mix(PREV.runT, S.runT));
  if (Math.abs(q.d - myD) > 120) return null;
  q.a = .45 * clamp((q.d - cam.z - 3) / 7, 0, 1); if (q.a < .05) return null; // fading as it comes up to the camera
  return q;
}
const mGh = M4.make(); let bestFrames = 0; // (frames that drew a best-run ghost, for the tests)
function drawBest(q) {
  M4.place(mGh, surf(curveX, q.d) - q.u, q.y, q.d, q.yaw, q.pitch, 0);
  gfx.draw(carModel.body, mGh);
  for (const w of carModel.wheel.at) { M4.place(mTmp, w[0], w[1], w[2], 0, -q.d * 2.5); gfx.draw(wheelMesh, M4.mul(mWheel, mGh, mTmp)); }
  seat.bestOn = true; bestFrames++; seat.bestAt = [mGh[12], mGh[13] + carModel.top + .6, mGh[14]]; // where its star goes
}
// a gold star over the best-run ghost, in this view (a lane, or the whole screen)
let soloBox = null;
function bestTag(box) {
  let g = box.querySelector('.gh.best');
  if (!g) { g = document.createElement('div'); g.className = 'gh best'; g.innerHTML = '<b>★</b>'; box.append(g); }
  const at = seat.bestOn && gfx.project(seat.bestAt[0], seat.bestAt[1], seat.bestAt[2], ghostAt);
  const show = !!at && Math.abs(at[0]) < 1.1 && Math.abs(at[1]) < 1.1;
  if (g.hidden !== !show) g.hidden = !show;
  if (show) g.style.transform = `translate(${((at[0] + 1) * 50).toFixed(1)}%,${((1 - at[1]) * 50).toFixed(1)}%)`;
}
function soloTag(on) {
  if (!on) { if (soloBox && !soloBox.hidden) soloBox.hidden = true; return; }
  if (!soloBox) { soloBox = document.createElement('div'); soloBox.className = 'lane solo'; document.body.append(soloBox); }
  if (soloBox.hidden) soloBox.hidden = false;
  bestTag(soloBox);
}

// One player's view of the road, into part of the screen (x, y from the bottom left, as WebGL counts).
function drawView(dt, now, mix, vx, vy, vw, vh) {
  const d = mix(PREV.d, S.d), u = mix(PREV.u, S.u), cx = surf(curveX, d), cy = surf(roadY, d) + .02, yaw = Math.atan2(curveDX(d), 1) + mix(PREV.hd, S.hd) + mix(PREV.hk, S.hk);
  const offRoad = Math.abs(u) > RW, carX = cx - u, under = offRoad ? groundAt(-u, d) + .02 : cy;
  let carY = S.air ? (PREV.air ? mix(PREV.y, S.y) : S.y) : under, pitch = groundPitch(d);
  if (S.ramp) { const r = S.ramp, k = clamp((d - (r.d - r.hl)) / (2 * r.hl), 0, 1); carY += k * r.h; }
  if (S.air) pitch = PREV.air ? mix(PREV.ap, S.ap) : S.ap;
  if (S.fall) pitch -= S.fall.t * 1.6; // tumbling nose first into the clouds
  const air = Math.max(0, carY - under); // how high it flies, for the camera
  const bank = offRoad && !S.air ? Math.atan(groundAt(-u + .6, d) - groundAt(-u - .6, d)) * .8 : 0;
  // where the camera wants to be
  const port = portrait(), pf = port ? portraitFov() : 1;
  let ex, ey, ez, lx, ly, lz, fov = pf, shift = 0;
  if (S.mode === 'garage') {
    titleT += dt;
    const a = Math.sin(titleT * .3) * .55; // swinging slowly across its front, so the launcher's frame stays behind it
    ex = carX + Math.sin(a) * 8.5; ey = carY + 1.4; ez = d + Math.cos(a) * 8.5; lx = carX; ly = carY - 1.7; lz = d;
    if (port) { ex = carX + Math.sin(a) * 9.5; ez = d + Math.cos(a) * 9.5; ly = carY + .4; fov = 1; shift = PORT_SHIFT.garage; } // in the gap between the coins and the cards
  } else if (S.mode === 'title') {
    titleT += dt;
    const a = .6 + Math.sin(titleT * .25) * .5;
    ex = carX + Math.sin(a) * 7.5; ey = carY + 2.6; ez = d + Math.cos(a) * 7.5; lx = carX; ly = carY + 1; lz = d + .5;
    if (port) { fov = 1.15; shift = PORT_SHIFT.title; } // between the name and the menu
  } else if (S.mode === 'end') {
    // high behind and to one side, above any flag banner the car stopped under
    ex = carX + 4; ey = carY + 9.5; ez = d - 7; lx = carX; ly = carY + .5; lz = d + 2;
    if (port) { ex = carX + 2.5; ey = carY + 7; ez = d - 6; shift = PORT_SHIFT.end; } // the car under the card
  } else {
    const C = port ? CAMS_P[settings.cam] || CAMS_P.close : camOf(), moving = S.mode === 'run' || S.mode === 'stop', fast = moving ? clamp((S.v - 30) / 60, 0, 1) : 0, back = moving ? C.back + 2.2 * fast * (C.back < 6 ? 1 : .3) : 10.5, // at rocket speeds the close camera eases back a little, so the whole car stays on screen
    b = d - back;
    const follow = Math.abs(u) > RW ? .9 : C.back < 6 ? .75 : .6; // off the road (or riding close), the camera follows the car out
    ex = curveX(b) - u * follow; ey = roadY(b) + (moving ? C.up + .5 * fast : 5.6) + air * .75 + seat.wing * (1.4 + C.back * .1); ez = b; // up with it when it flies
    // before the launch, look down at the car and spring so they sit mid-screen, clear of the prompt
    const ah = d + (moving ? C.ahead : 5); lx = curveX(ah) - u * (follow - .1); ly = roadY(ah) + (moving ? C.look : .2) + air * .6; lz = ah;
    if (S.fall) { ly = Math.min(ly, carY) - 2; lz = d + 6; } // falling: look down after it
    if (!moving) { ex = carX - 5.5; ey = roadY(d) + 3.6; ez = d - 7.5; lx = carX - .5; ly = roadY(d) + .5; lz = d - 1.8; } // before the launch: from the side and behind, so the spring and plate show
    if (!moving && port) { ex = carX - 3.5; ey = roadY(d) + 4.4; ez = d - 8.5; lx = carX - .2; lz = d - 1.6; shift = PORT_SHIFT.ready; }
    fov = pf + clamp(S.v / 60, 0, .2) * (port ? .6 : 1);
    if (moving && port) shift = PORT_SHIFT.run;
  }
  if (S.shake > 0) { const j = S.shake * .6; ex += (Math.random() - .5) * j; ey += (Math.random() - .5) * j; }
  // with others playing, a player who has finished watches their car from a camera slowly circling it (Nick)
  if (seats.length > 1 && S.mode === 'end') { const a = Math.PI + (performance.now() - (seat.n ? seat.modeAt : modeAt)) / 1000 * .35; ex = carX + Math.sin(a) * 6.5; ez = d + Math.cos(a) * 6.5; ey = Math.max(carY + 2.6, groundY(curveX(ez) - ex, ez) + 1.6); lx = carX; ly = carY + .7; lz = d; fov = pf; shift = 0; }
  // ride along with the car before easing toward the new spot, so at speed the camera doesn't trail metres behind
  if (seat.camD !== null && !seat.snap) { const dz = d - seat.camD; cam.z += dz; cam.az += dz; } seat.camD = d;
  const k = seat.snap ? 1 : 1 - Math.exp(-dt * (S.mode === 'title' || S.mode === 'garage' ? 2 : 5)); seat.snap = false;
  cam.x += (ex - cam.x) * k; cam.y += (ey - cam.y) * k; cam.z += (ez - cam.z) * k; cam.ax += (lx - cam.ax) * k; cam.ay += (ly - cam.ay) * k; cam.az += (lz - cam.az) * k; cam.fov += (fov - cam.fov) * k; cam.shift += (shift - cam.shift) * k;
  { const g = groundY(curveX(cam.z) - cam.x, cam.z) + 1.2; if (cam.y < g) cam.y = g; }

  const [first, last2] = keepPieces(cam.z, frameCount < 3);
  gfx.begin(vw, vh, cam.x, cam.y, cam.z, cam.ax, cam.ay, cam.az, cam.fov, cam.shift, vx, vy);
  for (let p = first; p <= last2; p++) gfx.draw(pieces.get(p), mI);
  gfx.multiply(true); for (let p = first; p <= last2; p++) gfx.draw(shades.get(p), mI); gfx.multiply(false); // the trees' and rocks' shadows
  // the launcher's moving parts
  if (cam.z < 60) {
    // short at rest, squeezed when pulled back; once it has shoved the car off it overshoots its rest and rings down
    const rt = mix(PREV.ringT, S.ringT), ring = rt >= 0 && PREV.ringT >= 0 ? S.ringA * Math.sin(rt * 37.7) * Math.exp(-rt * 8) : 0, sd = mix(PREV.springD, S.springD) + ring;
    const y0 = roadY(0), len = Math.max(.3, sd - .3 - PEG);
    const L = save.launcher | 0; let sp = springs.get(L); if (!sp) { if (springs.size > 6) { for (const m of springs.values()) m.free(); springs.clear(); } sp = gfx.upload(springMesh(L)); springs.set(L, sp); }
    gfx.draw(sp, M4.place(mTmp, 0, y0, PEG, 0, 0, 0, 1, 1, len));
    gfx.draw(meshes.plate, M4.place(mTmp, 0, y0, sd + .05));
  }
  // boost strips, cones and puddles ahead
  for (let i = seat.thingAt; i < things.length; i++) {
    const t = things[i]; if (t.d > d + 170) break;
    const x = surf(curveX, t.d) - t.u, y = surf(roadY, t.d), ty = Math.atan2(curveDX(t.d), 1);
    if (t.kind === 'cone') {
      if (!seat.hits[t.id]) gfx.draw(meshes.cone, M4.place(mTmp, x, y, t.d, ty));
      else { const k = S.runT - seat.hits[t.id]; if (k < 1.4) gfx.draw(meshes.cone, M4.place(mTmp, x + Math.sign(t.u - S.u || 1) * -2 * k, y + 5 * k - 9 * k * k, t.d + (seat.hitV[t.id] || 10) * .8 * k, ty + k * 9, k * 7)); }
    } else if (t.kind === 'part') { if (!seat.hits[t.id]) drawPart(t, x, y, ty, now); }
    else if (t.kind === 'ramp') gfx.draw(meshes.ramp, M4.place(mTmp, x, y + .03, t.d, ty, Math.atan(slopeAt(t.d)), 0, t.hw / RAMP.hw, 1, 1));
    else { // the road's own hazards: ice, sand, lava... and Sky Hop's moving ones (a bumper sliding, a fan's blades turning)
      if (decalSrc[t.kind]) { let g = decals.get(t.id); if (!g) decals.set(t.id, g = gfx.upload(drape(decalSrc[t.kind], t))); gfx.draw(g, mI); continue; } // flat ones lie on the road
      const hm = t.kind === 'boost' ? meshes.boost : t.kind === 'puddle' ? meshes.puddle : hazardMeshes[t.kind], mv = ROAD.hazards?.[t.kind]?.move?.(t, clock);
      if (hm) gfx.draw(hm, M4.place(mTmp, x - (mv ? mv.du : 0), y + .03, t.d, ty, mv ? 0 : Math.atan(slopeAt(t.d))));
      const rot = mv && hazardMeshes[t.kind + '>']; if (rot) gfx.draw(rot, M4.place(mTmp, x, y + ROAD.hazards[t.kind].hub, t.d, ty, 0, mv.roll));
    }
  }
  // the car: its wheels on the ground (mBase), the body on its springs above them (mCar)
  const roll = (S.gliding ? clamp(S.vu * .05, -.3, .3) : 0) /* a glider banks into the turn */ + bank + .035 * Math.min(S.damage, 3); // a dented car leans
  M4.place(mBase, carX, carY, d, yaw, pitch, roll);
  M4.mul(mCar, mBase, M4.mul(mTmp2, M4.place(mTmp, 0, .5 + mix(PREV.bh, S.bh), 0, 0, mix(PREV.bp, S.bp), mix(PREV.br, S.br)), M4.place(mWheel, 0, -.5, 0))); // (tipping about a point half a meter up)
  // its shadow, cast along the sun onto the ground under it (the road, or the bank beside it); none over a hole
  if (!ROAD.hole?.(d)) { const sz = offRoad ? (groundAt(-u, d + 1) - groundAt(-u, d - 1)) / 2 : (surf(roadY, d + 1) - surf(roadY, d - 1)) / 2;
    const sx = offRoad ? (groundAt(-u + .6, d) - groundAt(-u - .6, d)) / 1.2 : 0;
    carShadow(mCar, carX, S.ramp ? under : carY - air, d, sz, sx, air); contactShadow(mBase, carX, S.ramp ? under : carY - air, d, sz, sx, air); }
  // smoke from a damaged car, more the worse it is. Puffs ride along with the car and only drift a few meters back
  // before fading, so they never reach the camera 9 m behind and fill the screen.
  if (S.damage && S.mode !== 'title' && S.mode !== 'garage' && smoke.length < 30 && Math.random() < dt * 5 * Math.min(S.damage, 3)) smoke.push({ x: (Math.random() - .5) * .6, y: 1.3, z: 1.1, t: 0 });
  for (let i = smoke.length - 1; i >= 0; i--) {
    const p = smoke[i]; p.t += dt; p.y += dt * 1.4; p.x += dt * .3; p.z -= dt * 3;
    if (p.t > 1.6) { smoke.splice(i, 1); continue; }
    const k = (.3 + p.t * .5) * Math.min(1, (1.6 - p.t) * 2.5); gfx.draw(meshes.puff, M4.place(mTmp, carX + p.x, carY + p.y, d + p.z, 0, 0, 0, k, k, k));
  }
  for (let i = dust.length - 1; i >= 0; i--) { // dust from a landing or a crash, left behind in the air
    const p = dust[i]; p.t += dt; if (p.t > 1) { dust.splice(i, 1); continue; }
    p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt; p.vy -= dt * .8; p.vx *= 1 - dt * 2; p.vz *= 1 - dt * 2;
    const k = (.35 + p.t * .9) * Math.min(1, (1 - p.t) * 3); gfx.draw(meshes.dust, M4.place(mTmp, p.x, p.y, p.z, 0, 0, 0, k, k * .8, k));
  }
  gfx.draw(carModel.body, mCar);
  { const spin = mix(PREV.spin, S.spin), ws = mix(PREV.ws, S.ws), hang = S.air ? .06 : 0; // the front wheels steer; in the air they hang a little
    for (const w of carModel.wheel.at) { M4.place(mTmp, w[0], w[1] - hang, w[2], w[2] > 0 ? -ws : 0, -spin); /* rolling forward: the top of the wheel goes forward */ gfx.draw(wheelMesh, M4.mul(mWheel, mBase, mTmp)); } }
  // the glider: its wings open while gliding; it grows a little with each level
  seat.wing += (S.gliding - seat.wing) * Math.min(1, dt * 7);
  if (seat.wing > .03) { const g = Math.min(save.glider | 0, 5), span = (.9 + .05 * g) * seat.wing; M4.place(mTmp, carModel.mast[0], carModel.mast[1] - .02, carModel.mast[2], 0, 0, 0, span, .3 + .7 * seat.wing, .8 + .2 * seat.wing); gfx.draw(meshes.glider, M4.mul(mWheel, mCar, mTmp)); }
  RRPlay.draw(gfx, S, stats(), save, inCar, dt); // the road extras: snowplow blade, turbo flame, parachute
  if (flameMesh) { const f = carModel.flameAt; M4.place(mTmp, f[0], f[1], f[2], 0, 0, 0, 1, 1, .8 + .3 * Math.random()); gfx.draw(flameMesh, M4.mul(mWheel, mCar, mTmp)); }
  gfx.fog(380, 900); gfx.draw(meshes.mountains, M4.place(mTmp, cam.x, cy - 25, cam.z)); gfx.fog(70, 340);
  gfx.end();
  drawGhosts(mix, d); // the other players' cars, when they're near this one
}
function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(.1, (now - (last || now)) / 1000); last = now;
  if (lost || document.hidden) return;
  if (S.mode !== 'pause') { acc += dt; let n = 0; while (acc >= DT && n++ < 6) { for (const s of seats) { useSeat(s); step(); } useSeat(seats[0]); acc -= DT; } if (acc > DT) acc = DT; }
  carSound(seats[0].S);
  // Steps come 60 a second, frames whenever the screen wants them (120 on some tablets): the car is drawn between its
  // last two steps, so it glides rather than judders. (al: how far between, 0 to 1.)
  const al = S.mode === 'pause' ? 1 : clamp(acc / DT, 0, 1), mix = (a, b) => a + (b - a) * al;
  tellPower();
  // slow frames during a run: draw fewer pixels
  frameCount++;
  if (S.mode === 'run' && dt > .024) slowFrames++; else if (dt < .02) slowFrames = Math.max(0, slowFrames - 1);
  if (slowFrames > 90 && scale > .6 && !window.rrFixedScale) { scale = Math.round((scale - .1) * 10) / 10; slowFrames = fastFrames = 0; resize(); console.log('Drawing at ' + scale); }
  if (scale < 1 && dt < .018 && !window.rrFixedScale) { if (++fastFrames > 600) { scale = Math.min(1, Math.round((scale + .1) * 10) / 10); fastFrames = 0; resize(); console.log('Drawing at ' + scale); } } else fastFrames = 0;
  // the frame rate goes to the TV's log every 10 seconds of driving, for tuning
  if (S.mode === 'run') { fpsN++; fpsT += dt; if (fpsT > 10) { console.log('FPS ' + JSON.stringify({ fps: +(fpsN / fpsT).toFixed(1), scale, pieces: pieces.size, tris: visTris(), d: Math.round(S.d) })); fpsN = fpsT = 0; } }

  // one view per player: the whole screen, or a lane each (quarters for four, with that setting)
  const split = seats.length > 1 && !['title', 'garage', 'slots', 'settings', 'pick'].includes(S.mode);
  document.body.classList.toggle('split', split);
  if (!split) { viewW = canvas.width; viewH = canvas.height; drawView(dt, now, mix, 0, 0, canvas.width, canvas.height); soloTag(true); laneTagsOff(); }
  else { for (let i = 0; i < seats.length; i++) { const [x, y, w, h] = laneRect(i, seats.length); viewW = w; viewH = h; useSeat(seats[i]); drawView(dt, now, mix, x, y, w, h); laneTag(i, seats[i], x, y, w, h); bestTag(laneTags[i]); } soloTag(false); useSeat(seats[0]); }
  const d = mix(PREV.d, S.d);

  // the numbers, changed only when they change
  const dist = distOf(tenths(d)), kmh = speedOf(S.v), R = ROAD, total = R.flags[R.flags.length - 1];
  if (dist !== shown.dist) { hud.dist.textContent = fmt(dist); shown.dist = dist; const w = Math.round(clamp(d / total, 0, 1) * 1000) / 10; if (w !== shown.flagW) { hud.marker.style.transform = `translateX(${w / 100 * hud.track.clientWidth}px)`; shown.flagW = w; } }
  if (kmh !== shown.speed) { if (shown.speed < 0) $('speedUnit').textContent = settings.units === 'mph' ? 'mph' : 'km/h'; hud.speed.textContent = kmh; shown.speed = kmh; }
  const coins = S.mode === 'end' || S.mode === 'title' ? save.coins : save.coins + S.coins + Math.round(Math.max(0, S.d) * payOf(roadNow) * stats().income); if (coins !== shown.coins) { const t = fmt(coins); hud.coins.textContent = t; { const box = hud.coins.parentNode; if (box) box.className = t.length > 9 ? 'longer' : t.length > 7 ? 'long' : ''; } shown.coins = coins; } // (a million and up: smaller, clear of the road bar)
  if (S.mode === 'run' || S.mode === 'stop') { const b = buttonNow(); prompt(!b ? (flyNow() ? PITCH_PROMPT : '') : b === 'Drop' ? DROP_PROMPT : PRESS + ' for ' + b); }
  tellButton();
  // the parts of this road's extra, while it is still to be built: its garage picture (parts found drawn in, the rest dashed) and "1/3"
  { const n = !hasExtra() || save[ROAD.extra] ? -2 : RREcon.found(save, ROAD.extra), k = ROAD.extra + n; if (k !== shown.parts) { shown.parts = k; const el = $('parts'); el.hidden = n < 0; el.dataset.x = ROAD.extra || ''; if (n >= 0) { const of = RREcon.EXTRAS[ROAD.extra].parts; el.innerHTML = RRArt.extra(ROAD.extra, 1, Array.from({ length: of }, (_, i) => RREcon.hasPart(save, ROAD.extra, i))) + `<span>${n}/${of}</span>`; } } }
  if (S.mode === 'pull') { const p = Math.round(S.power * 100); if (p !== shown.power) { hud.fill.style.transform = `scaleY(${S.power})`; $('power').classList.toggle('gold', S.power >= GOLD); shown.power = p; } }
}

// ---------- Start ----------
$('roadName').textContent = ROAD.name;
const flagMarks = $('flags');
{ const e = document.createElement('i'); e.style.left = '100%'; e.textContent = '🏁'; flagMarks.append(e); } // only the finish on the bar; the best pin is the other mark
// The title's road picker: every road opened so far can be played again; the next one shows locked.
function pickRoad(step) {
  const n = Math.min(ROADS.length - 1, save.open | 0), i = roadNow + step;
  if (i < 0 || i > n) { $('titleRoad').classList.remove('nope'); void $('titleRoad').offsetWidth; $('titleRoad').classList.add('nope'); return; }
  pendingRoad = 0; // the player chose: no newer road takes over at the next Go
  loadRoad(i); store();
}
function showBest() {
  const rs = roadSave(roadNow), open = Math.min(ROADS.length - 1, save.open | 0);
  $('titleRoad').innerHTML = `<button class="l"${roadNow > 0 ? '' : ' hidden'}>◀</button><span>${ROAD.name}</span><button class="r"${roadNow < open ? '' : ' hidden'}>▶</button>`;
  const note = $('titleNote'), perRoad = save.perRoad && save.perRoadSeen === false;
  note.hidden = !(save.moved && !save.movedSeen) && !perRoad;
  if (!note.hidden) note.innerHTML = perRoad
    ? `<b>Every road starts fresh!</b>Each road has its own Launcher, Car and Coins upgrades now. Only coins carry over`
      + (save.perRoadFrom > save.coins ? `, set to ${COIN} ${fmt(save.coins)} for the new prices.` : '.')
    : `<b>A road for every car!</b>Build the ${carName(carTier())} on ${ROAD.name} to open the next road.`
      + (save.refunded ? ` Car upgrades paid back: ${COIN} ${fmt(save.refunded)}` : '');
  $('titleBest').innerHTML = (rs.time ? '⏱ ' + rs.time.toFixed(1) + ' s &nbsp; ' : save.best ? PIN + ' Best ' + fmt(distOf(save.best)) + ' ' + distUnit() + ' &nbsp; ' : '') + (save.coins || save.best ? COIN + ' ' + fmt(save.coins) : '');
  const pin = $('bestPin'), total = ROAD.flags[ROAD.flags.length - 1], at = clamp(save.best / total, 0, 1);
  pin.hidden = !save.best; pin.style.left = at * 100 + '%';
  // near the finish, the pin stands in for the checkered flag
  // the finish flag always shows; when the best is at or past it, the pin stands just before the flag instead of on it
  pin.classList.toggle('high', at > .955);
  $('coinCount').textContent = fmt(save.coins); shown.coins = -1;
}
showBest();
const garage = RRGarage({
  save, store, pop, carName, springLook,
  speed: v => speedOf(v) + ' ' + settings.units,
  onBuy: r => { // a new part on the car; finishing it can open the next road
    if (r.kind === 'car') setCar();
    const o = checkUnlock(); if (o) { pendingRoad = o; pop(ROADS[o].name + ' is open!', 'gold'); }
    store(); showBest(); shown.coins = -1; asSeat(seats[0], () => hapt('buy'));
    playSfx(r.built || o ? 'fanfare' : 'buy');
  },
  onNope: () => playSfx('nope'), onMove: () => playSfx('tick'),
  onGo: () => { goNewRoad(); setMode('ready'); },
  onFocus: () => tellPhones(seats[0]), // the first phone's copy of the garage follows the remote
  onBack: () => { reset(); setMode('title'); },
  extra: extraOf, roadName: r => ROADS[r]?.name || 'the next road',
});
loadRoad(Math.min(save.road | 0, save.open | 0), true); setCar();
reset(); setMode('title'); // (reset gives the extras their per-run state: without it the first run after starting had no turbo)
if (TV) startMusic();
requestAnimationFrame(frame);
if ('serviceWorker' in navigator && !TV && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => {});
window.rrDebug = { get S() { return S; }, ghost: () => myGhost(), get bestOn() { return !!seat.bestOn; }, get bestFrames() { return bestFrames; }, get sfx() { return sfx; }, get seats() { return seats; }, useSeat, phones: { ...phoneLink, sent: n => sentTo.get(n) || [], fake() { host = { send: (n, t) => { const a = sentTo.get(n) || []; a.push(t); if (a.length > 60) a.shift(); sentTo.set(n, a); } }; } }, hitOf: t => seat.hits[t.id], // when the current seat hit a road thing (0: not yet)
  save, stats, canGlide, setMode, action, press, visTris, hasPart: i => RREcon.hasPart(save, ROAD.extra, i), get extra() { return extraOf(); }, econ: RREcon,
  get things() { return things; }, get road() { return roadNow; }, roads: ROADS,
  setRoad: i => { reset(); loadRoad(i); setCar(); }, // the bots pick a road between runs, like the title's picker
  price: (kind, level) => RREcon.price(kind, level, save), // coins from level to level + 1; Infinity when maxed (or the Car past the open roads)
  buy: kind => { const r = RREcon.buy(save, kind); if (!r) return false; if (kind === 'car') setCar(); const o = checkUnlock(); if (o) pendingRoad = o; store(); showBest(); return r; },
  goNewRoad: () => goNewRoad(),
};
})();
