// Drives the real game on roads 3-6 in Chromium: screenshots along each road, the most triangles in view, and a
// check of the new hazards (ice slides, a gap's net ends the run, a kicker clears a gap).
// node tools/roads.mjs [shots]  -> tools/out/road-<name>-<d>.png (screenshots)
import { createRequire } from 'module';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
const { chromium } = createRequire(import.meta.url)('playwright');
const ROOT = path.resolve(new URL('..', import.meta.url).pathname);
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.woff2': 'font/woff2', '.ttf': 'font/ttf', '.png': 'image/png', '.mp3': 'audio/mpeg' };
const srv = http.createServer((q, r) => { let p = decodeURIComponent(q.url.split('?')[0]); if (p.endsWith('/')) p += 'index.html'; const f = path.join(ROOT, p); if (!fs.existsSync(f)) { r.writeHead(404); r.end(); return; } r.writeHead(200, { 'content-type': TYPES[path.extname(f)] || 'application/octet-stream' }); fs.createReadStream(f).pipe(r); }).listen(8766);
fs.mkdirSync(path.join(ROOT, 'tools/out'), { recursive: true });
const b = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const pg = await b.newPage({ viewport: { width: 1280, height: 720 } });
const errors = []; pg.on('pageerror', e => errors.push(e.message)); pg.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
await pg.addInitScript(() => localStorage.setItem('rr-save', JSON.stringify({ coins: 0, launcher: 20, car: 25, income: 5, glider: 0, open: 5, road: 2, roads: [] })));
await pg.goto('http://localhost:8766/index.html');
await pg.waitForFunction('window.rrDebug', null, { timeout: 30000 });
const shots = process.argv.includes('shots');
const wait = ms => pg.waitForTimeout(ms);
for (const [i, marks] of [[2, [60, 700, 1450]], [3, [480, 1300, 2100]], [4, [380, 1500, 2830]], [5, [600, 2050, 3300]]]) {
  const info = await pg.evaluate(i => { rrDebug.setRoad(i); const R = rrDebug.roads[i]; return { name: R.name, hz: rrDebug.things.filter(t => !['boost', 'cone', 'ramp', 'part'].includes(t.kind)).length, all: rrDebug.things.length, ramps: rrDebug.things.filter(t => t.kind === 'ramp').length, kinds: [...new Set(rrDebug.things.map(t => t.kind))].join(',') }; }, i);
  let most = 0;
  for (const d of marks) {
    await pg.evaluate(d => { const S = rrDebug.S; rrDebug.setMode('run'); S.mode = 'run'; S.d = d; S.v = 22; S.u = 0; S.damage = 0; S.runT = 2; }, d);
    await wait(900);
    const t = await pg.evaluate(() => rrDebug.visTris()); most = Math.max(most, t);
    if (shots) await pg.screenshot({ path: path.join(ROOT, `tools/out/road-${info.name.split(' ')[0].toLowerCase()}-${d}.png`) });
  }
  console.log(`${info.name}: ${info.all} things (${info.hz} hazards of its own, ${info.ramps} ramps; ${info.kinds}); most triangles in view ${most}`);
}
// hazards: ice slides on Snowy Pass
const ice = await pg.evaluate(async () => {
  rrDebug.setRoad(2); const t = rrDebug.things.find(t => t.kind === 'ice'); const S = rrDebug.S;
  rrDebug.setMode('run'); S.mode = 'run'; S.runT = 2; S.d = t.d - 8; S.u = t.u; S.v = 20; S.vu = 0;
  await new Promise(r => setTimeout(r, 900)); return { slide: S.slide, v: S.v.toFixed(1) };
});
console.log('ice:', JSON.stringify(ice));
// City: roll into a gap without a jump -> net, run ends; take the kicker fast -> clears it
const gap = await pg.evaluate(async () => {
  rrDebug.setRoad(4); const S = rrDebug.S, g = rrDebug.things.find(t => t.kind === 'gap');
  rrDebug.setMode('run'); S.mode = 'run'; S.runT = 2; S.d = g.g - 1; S.u = 0; S.v = 6; S.air = false;
  await new Promise(r => setTimeout(r, 6000)); const a = { mode: S.mode, d: +S.d.toFixed(1), y: +S.y.toFixed(2), g: g.g };
  rrDebug.setRoad(4); const g2 = rrDebug.things.find(t => t.kind === 'gap'); rrDebug.setMode('run'); S.mode = 'run'; S.runT = 2; S.d = g2.g - 20; S.u = 0; S.v = 25;
  await new Promise(r => setTimeout(r, 2500)); return { slow: a, fast: { mode: S.mode, d: +S.d.toFixed(1), net: !!S.net, jumps: S.jumps } };
});
console.log('gap:', JSON.stringify(gap));
console.log(errors.length ? 'ERRORS: ' + errors.join(' | ') : 'no page errors');
await b.close(); srv.close();
