// Exports Meadow Hills from the real web game into one file the Unity version loads (Assets/Clunker/Resources/meadow.bytes).
// Nothing is copied by hand: this runs game.js, roads.js and cars.js in Node (tools/headless.mjs, with real meshes),
// asks them for every mesh and number, and writes them out. Run it again after the web game's road or cars change:
//   node unity/tools/export-meadow.mjs
//
// Unity's x axis points the other way from the web game's (Unity is left-handed), so x is mirrored here, once, and
// every triangle's winding flipped to match. The Unity code then uses the web game's numbers as they are, except x.
//
// File layout (little-endian):
//   "CDM2", int32 json length, json (UTF-8: tables, things, scenery hits, car facts), int32 palette size, RGB bytes,
//   int32 mesh count, then for each mesh: name (int32 length + UTF-8), int32 flags (1 = unlit), int32 triangles,
//   then per triangle: 9 float32 corners, 3 float32 normal, uint16 palette index, uint8 flat.
import fs from 'node:fs';
import path from 'node:path';
import { loadGame, ROOT } from '../../tools/headless.mjs';

// game.js keeps everything inside one function, so a line is added at its end (in memory only, never on disk) that lets
// this script ask it for its own values.
const read = fs.readFileSync;
fs.readFileSync = function (f, ...a) {
  const s = read.call(this, f, ...a);
  if (typeof f === 'string' && path.basename(f) === 'game.js') { const i = s.lastIndexOf('})();'); return s.slice(0, i) + 'globalThis.__rrEval = src => eval(src);\n' + s.slice(i); }
  return s;
};
const g = loadGame({ realMeshes: true, save: { coins: 0, glider: 1, road: 0, roads: [{ best: 0, time: 0, done: false }] } });
if (g.errors.length) { console.error(g.errors.join('\n')); process.exit(1); }
fs.readFileSync = read;
const run = src => g.win.__rrEval(src);

const palette = new Map(), pal = [];
const colorIndex = (r, gg, b) => {
  const c = [r, gg, b].map(v => Math.max(0, Math.min(255, Math.round(v))));
  const key = c.join(',');
  if (!palette.has(key)) { palette.set(key, pal.length); pal.push(c); }
  return palette.get(key);
};
const meshes = [];
// m: a gfx.js Mesh (f: 9 numbers a triangle, t: nx ny nz r g b flat a triangle)
function addMesh(name, m, flags = 0) {
  const n = m.f.length / 9, out = Buffer.alloc(n * (12 * 4 + 3));
  let o = 0;
  for (let i = 0; i < n; i++) {
    const f = m.f, t = m.t, a = i * 9, b = i * 7;
    // mirror x, and swap b and c so the face still points the same way
    const P = [[f[a], f[a + 1], f[a + 2]], [f[a + 6], f[a + 7], f[a + 8]], [f[a + 3], f[a + 4], f[a + 5]]];
    for (const p of P) { out.writeFloatLE(-p[0], o); out.writeFloatLE(p[1], o + 4); out.writeFloatLE(p[2], o + 8); o += 12; }
    out.writeFloatLE(-t[b], o); out.writeFloatLE(t[b + 1], o + 4); out.writeFloatLE(t[b + 2], o + 8); o += 12;
    out.writeUInt16LE(colorIndex(t[b + 3], t[b + 4], t[b + 5]), o); o += 2;
    out.writeUInt8(t[b + 6] ? 1 : 0, o); o += 1;
  }
  meshes.push({ name, flags, n, data: out });
}

// Everything as flat arrays and plain objects, so Unity's JsonUtility can read it.
const J = run(`(() => {
  const out = { road: ROAD.id, name: ROAD.name, flags: ROAD.flags, bonus: ROAD.bonus, RW, EDGE, OFF, CH, PEG, ramp: RAMP };
  // the road's middle (curveX, the web game's sign) and height, every quarter meter, so Unity needs none of roads.js's math
  out.tabD0 = -80; out.tabStep = .25; out.curve = []; out.height = [];
  for (let d = -80; d <= roadEnd() + 420; d += .25) { out.curve.push(+curveX(d).toFixed(4)); out.height.push(+roadY(d).toFixed(4)); }
  // the ground beside the road as drawn: groundY at the terrain grid's corners (COLS across, every 5 m along)
  out.gridCols = COLS; out.gridD0 = -80; out.gridStep = 5; out.grid = []; out.gridRows = 0;
  for (let d = -80; d <= roadEnd() + 420; d += 5) { out.grid.push(...COLS.map(u => +groundY(u, d).toFixed(4))); out.gridRows++; }
  out.things = things.map(t => ({ kind: t.kind, d: t.d, u: t.u, hw: t.hw, hl: t.hl, h: t.h || 0, i: t.i || 0, id: t.id }));
  out.rampsWith = ROAD.rampsWith;
  // what the car can hit beside the road (u: the scenery's side, + = the web game's +x)
  out.scenery = [];
  for (let k = -1; k <= LAST_PIECE + 4; k++) for (const o of hittable(k)) out.scenery.push({ kind: o.kind, u: o.u, d: o.d, r: o.r });
  out.kinds = Object.entries(ROAD.kinds).map(([name, v]) => ({ name, hit: v.hit, slow: v.slow ?? .5, say: v.say || '' }));
  const L = rigOf(); out.lightDir = L.dir; out.sun = L.sun; out.skyLight = L.sky; out.groundLight = L.ground; out.sky = ROAD.sky; out.fog = ROAD.fog;
  out.prices = Object.fromEntries(['launcher', 'car', 'income', 'glider'].map(k => [k, Array.from({ length: RREcon.MAX[k] }, (_, l) => { const p = RREcon.price(k, l, { road: 0 }); return p === Infinity ? -1 : p; })]));
  out.glider = RREcon.EXTRAS.glider;
  out.stageNames = RR_PARTS; out.carName = RR_CARS[0].name;
  out.firstPiece = -1; out.lastPiece = LAST_PIECE + 4;
  return out;
})()`);
J.cars = [];
// the scenery, in 60 m pieces as the web game builds them
for (let k = J.firstPiece; k <= J.lastPiece; k++) addMesh('piece' + k, run(`piece(${k})`));
for (const [name, src, flags] of [['boost', 'boostMesh()'], ['ramp', 'rampMesh()'], ['part', 'partMesh()', 1], ['cone', 'coneMesh()'], ['puddle', 'puddleMesh()'], ['plate', 'plateMesh()'], ['mountains', 'backdropMesh()'], ['glider', 'RR_GLIDER()']])
  addMesh(name, run(src), flags || 0);
for (let L = 0; L <= J.prices.launcher.length; L++) addMesh('spring' + L, run(`springMesh(${L})`));
// the Clunker, at every stage from the bare frame (0) to finished (10)
for (let s = 0; s <= 10; s++) {
  const c = run(`(() => { const c = RR_CARS[0].make(${s}); globalThis.__car = c; return { wheel: c.wheel, mast: c.mast, len: c.len, stage: c.stage }; })()`);
  addMesh('car' + s, run('__car.body')); addMesh('tire' + s, run('__car.tire'));
  J.cars.push({ r: c.wheel.r, w: c.wheel.w, wheelAt: c.wheel.at.flatMap(p => [-p[0], p[1], p[2]]), mast: [-c.mast[0], c.mast[1], c.mast[2]], len: c.len });
}

const json = Buffer.from(JSON.stringify(J));
const parts = [Buffer.from('CDM2'), Buffer.alloc(4), json, Buffer.alloc(4), Buffer.from(pal.flat()), Buffer.alloc(4)];
parts[1].writeInt32LE(json.length); parts[3].writeInt32LE(pal.length); parts[5].writeInt32LE(meshes.length);
for (const m of meshes) {
  const nm = Buffer.from(m.name), h = Buffer.alloc(12 + nm.length);
  h.writeInt32LE(nm.length, 0); nm.copy(h, 4); h.writeInt32LE(m.flags, 4 + nm.length); h.writeInt32LE(m.n, 8 + nm.length);
  parts.push(h, m.data);
}
const file = path.join(ROOT, 'unity/Assets/Clunker/Resources/meadow.bytes');
fs.mkdirSync(path.dirname(file), { recursive: true });
fs.writeFileSync(file, Buffer.concat(parts));
const tris = meshes.reduce((t, m) => t + m.n, 0);
console.log(`${path.relative(ROOT, file)}: ${meshes.length} meshes, ${tris} triangles, ${pal.length} colors, ${(fs.statSync(file).size / 1e6).toFixed(1)} MB`);
