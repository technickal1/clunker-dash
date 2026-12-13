// Drives the bonus road, Sky Hop, in Chromium: screenshots along it, the most triangles in view, and checks that a
// short jump falls into the clouds and ends the run, a fast kicker clears a gap, the fans and bumpers hit and miss,
// a ring boosts, Sky Hop opens once Volcano is finished, and its garage has no extra card.
// node tools/sky.mjs [shots]  -> tools/out/sky-<d>.png
import { createRequire } from 'module';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
const { chromium } = createRequire(import.meta.url)('playwright');
const ROOT = path.resolve(new URL('..', import.meta.url).pathname);
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.woff2': 'font/woff2', '.ttf': 'font/ttf', '.png': 'image/png', '.mp3': 'audio/mpeg' };
const srv = http.createServer((q, r) => { let p = decodeURIComponent(q.url.split('?')[0]); if (p.endsWith('/')) p += 'index.html'; const f = path.join(ROOT, p); if (!fs.existsSync(f)) { r.writeHead(404); r.end(); return; } r.writeHead(200, { 'content-type': TYPES[path.extname(f)] || 'application/octet-stream' }); fs.createReadStream(f).pipe(r); }).listen(8767);
fs.mkdirSync(path.join(ROOT, 'tools/out'), { recursive: true });
const b = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const pg = await b.newPage({ viewport: { width: 1280, height: 720 } });
const errors = []; pg.on('pageerror', e => errors.push(e.message)); pg.on('console', m => { if (m.type() === 'error' && !/WebSocket|mqtt/i.test(m.text())) errors.push(m.text()); }); // (the phone link's brokers may be out of reach)
// a save that has just finished Volcano (its Rocket not fully built): Sky Hop should be open
const done = { best: 4000, time: 200, done: true };
await pg.addInitScript(s => { if (!localStorage.getItem('rr-save')) localStorage.setItem('rr-save', s); }, JSON.stringify({ coins: 500, launcher: 0, car: 7, income: 0, open: 5, road: 5, perRoad: 1, roads: [0, 1, 2, 3, 4].map(() => ({ ...done, lv: { launcher: 8, car: 10, income: 5 } })).concat([{ ...done, lv: { launcher: 8, car: 7, income: 5 } }]) }));
await pg.goto('http://localhost:8767/index.html');
await pg.waitForFunction('window.rrDebug', null, { timeout: 30000 });
const shots = process.argv.includes('shots');
const wait = ms => pg.waitForTimeout(ms);
const fails = [];
const check = (ok, what) => { console.log((ok ? 'ok   ' : 'FAIL ') + what); if (!ok) fails.push(what); };
check(await pg.evaluate(() => rrDebug.save.open === 6), 'Sky Hop is open once Volcano is finished');
const info = await pg.evaluate(() => { rrDebug.setRoad(6); const T = rrDebug.things; return { name: rrDebug.roads[6].name, all: T.length, kinds: [...new Set(T.map(t => t.kind))].join(','), gaps: T.filter(t => t.kind === 'gap').length, ramps: T.filter(t => t.kind === 'ramp').length }; });
console.log(`${info.name}: ${info.all} things (${info.gaps} gaps, ${info.ramps} kickers; ${info.kinds})`);
check(info.gaps === info.ramps && info.gaps > 10, 'a kicker before every gap');
let most = 0;
for (const d of [-5, 150, 650, 1440, 2000, 2350]) {
  await pg.evaluate(d => { const S = rrDebug.S; rrDebug.setMode('run'); S.mode = 'run'; S.d = d; S.v = d < 0 ? 0 : 20; S.u = 0; S.damage = 0; S.runT = 2; S.air = false; S.fall = null; }, d);
  await wait(700);
  const t = await pg.evaluate(() => rrDebug.visTris()); most = Math.max(most, t);
  if (shots) await pg.screenshot({ path: path.join(ROOT, `tools/out/sky-${d}.png`) });
}
console.log('most triangles in view ' + most);
check(most < 22000, 'triangles in view under 22k');
// roll slowly off an island's end without a jump: into the clouds, and the run ends at the edge
const slow = await pg.evaluate(async () => {
  rrDebug.setRoad(6); const S = rrDebug.S, g = rrDebug.things.find(t => t.kind === 'gap' && t.g > 300);
  rrDebug.setMode('run'); Object.assign(S, { mode: 'run', runT: 2, d: g.g - 1, u: 0, v: 5, air: false, fall: null });
  let fell = false; for (let i = 0; i < 60; i++) { await new Promise(r => setTimeout(r, 100)); fell = fell || !!S.fall; if (rrDebug.S.mode === 'end') break; }
  return { fell, mode: S.mode, d: +S.d.toFixed(1), g: g.g };
});
console.log('slow:', JSON.stringify(slow));
check(slow.fell && slow.mode === 'end' && slow.d <= slow.g, 'a car that rolls off falls, and the run ends at the edge');
const shotFall = async name => { if (shots) await pg.screenshot({ path: path.join(ROOT, `tools/out/sky-${name}.png`) }); };
// take a kicker fast: clears the gap
const fast = await pg.evaluate(async () => {
  rrDebug.setRoad(6); const S = rrDebug.S, g = rrDebug.things.find(t => t.kind === 'gap' && t.G === 15);
  rrDebug.setMode('run'); Object.assign(S, { mode: 'run', runT: 2, d: g.g - 25, u: 0, v: 26, air: false, fall: null, jumps: 0 });
  await new Promise(r => setTimeout(r, 2400)); return { fell: !!S.fall, mode: S.mode, d: +S.d.toFixed(1), jumps: S.jumps, past: g.g + g.G };
});
console.log('fast:', JSON.stringify(fast));
check(!fast.fell && fast.jumps === 1 && fast.d > fast.past, 'a fast kicker clears a 15 m gap');
// a jump that's too slow for a long gap falls short
const short = await pg.evaluate(async () => {
  rrDebug.setRoad(6); const S = rrDebug.S, g = rrDebug.things.filter(t => t.kind === 'gap' && t.G === 15).pop();
  rrDebug.setMode('run'); Object.assign(S, { mode: 'run', runT: 2, d: g.g - 12, u: 0, v: 7, air: false, fall: null, jumps: 0 });
  let fell = false; for (let i = 0; i < 60 && !fell; i++) { await new Promise(r => setTimeout(r, 100)); fell = fell || !!S.fall; }
  return { fell, jumps: S.jumps };
});
console.log('short:', JSON.stringify(short));
check(short.fell && short.jumps === 1, 'a slow jump over a 15 m gap falls short');
await pg.evaluate(() => { rrDebug.setRoad(6); const S = rrDebug.S, g = rrDebug.things.find(t => t.kind === 'gap' && t.g > 600); rrDebug.setMode('run'); Object.assign(S, { mode: 'run', runT: 2, d: g.g + 3, u: 0, v: 3, air: true, y: rrDebug.roads[6].height(g.g) - .5, vy: -2, fall: null }); });
await wait(500); await shotFall('falling');
// the fans and bumpers: in every lane they're sometimes in the way and sometimes not (over 10 s of their turning)
const lanes = await pg.evaluate(() => {
  const H = rrDebug.roads[6].hazards, out = {};
  for (const kind of ['fan', 'slider']) {
    const t = rrDebug.things.find(t => t.kind === kind);
    out[kind] = [-3.5, 0, 3.5].map(u => { let hit = 0, n = 0; for (let c = 0; c < 10; c += .02) { n++; if (!H[kind].miss({ d: t.d, u }, t, c)) hit++; } return Math.round(100 * hit / n); });
  }
  return out;
});
console.log('share of the time in the way, by lane (left, middle, right):', JSON.stringify(lanes));
check(Object.values(lanes).every(a => a.every(p => p > 5 && p < 60)), 'fans and bumpers are in every lane some of the time, never most of it');
// and in the game, a few passes through them get hit
const movers = await pg.evaluate(async () => {
  let hit = 0, n = 0;
  for (const kind of ['fan', 'slider']) for (const u of [-3.5, 0, 3.5]) for (let k = 0; k < 3; k++) {
    rrDebug.setRoad(6); const S = rrDebug.S, t = rrDebug.things.filter(t => t.kind === kind)[k];
    rrDebug.setMode('run'); Object.assign(S, { mode: 'run', runT: 2, d: t.d - 8, u, vu: 0, v: 18, air: false, fall: null });
    await new Promise(r => setTimeout(r, 700)); n++; if (rrDebug.hitOf(t)) hit++;
  }
  return { hit, n };
});
console.log('passes hit:', JSON.stringify(movers));
check(movers.hit > 0 && movers.hit < movers.n, 'some passes through them get hit, not all');
// fly through a ring: a boost
const ring = await pg.evaluate(async () => {
  rrDebug.setRoad(6); const S = rrDebug.S, t = rrDebug.things.find(t => t.kind === 'ring'), H = rrDebug.roads[6];
  rrDebug.setMode('run'); const floor = H.height(t.d);
  Object.assign(S, { mode: 'run', runT: 2, d: t.d - 3, u: t.u, vu: 0, v: 20, air: true, y: floor + t.h - .8 + .3, vy: 1, fall: null });
  await new Promise(r => setTimeout(r, 400)); return { hit: !!rrDebug.hitOf(t) };
});
check(ring.hit, 'flying through a ring counts');
// the garage on Sky Hop: Launcher, Car, Coins, no extra card
const cards = await pg.evaluate(async () => { rrDebug.setRoad(6); rrDebug.setMode('garage'); await new Promise(r => setTimeout(r, 300)); return [...document.querySelectorAll('#cards .up')].filter(e => e.style.display !== 'none').map(e => e.dataset.kind).join(','); });
if (shots) await pg.screenshot({ path: path.join(ROOT, 'tools/out/sky-garage.png') });
check(cards === 'launcher,car,income', 'the garage has no extra card on Sky Hop (' + cards + ')');
const back = await pg.evaluate(async () => { rrDebug.setRoad(5); rrDebug.setMode('garage'); await new Promise(r => setTimeout(r, 300)); return [...document.querySelectorAll('#cards .up')].filter(e => e.style.display !== 'none').map(e => e.dataset.kind).join(','); });
check(back === 'launcher,car,income,shield', 'and Volcano\'s garage still has its Shield card (' + back + ')');
console.log(errors.length ? 'ERRORS: ' + errors.join(' | ') : 'no page errors');
await b.close(); srv.close();
process.exit(fails.length || errors.length ? 1 : 0);
