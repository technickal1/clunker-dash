// Recorded ghosts: a run is recorded, the best one is kept, and the next run races it as a gold see-through car.
// node tools/ghost.mjs  -> tools/out/ghost-*.png
import { createRequire } from 'module';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
const { chromium } = createRequire(import.meta.url)('playwright');
const ROOT = path.resolve(new URL('..', import.meta.url).pathname);
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.woff2': 'font/woff2', '.ttf': 'font/ttf', '.png': 'image/png', '.mp3': 'audio/mpeg' };
const srv = http.createServer((q, r) => { let p = decodeURIComponent(q.url.split('?')[0]); if (p.endsWith('/')) p += 'index.html'; const f = path.join(ROOT, p); if (!fs.existsSync(f)) { r.writeHead(404); return r.end(); } r.writeHead(200, { 'content-type': TYPES[path.extname(f)] || 'application/octet-stream' }); fs.createReadStream(f).pipe(r); }).listen(8769);
fs.mkdirSync(path.join(ROOT, 'tools/out'), { recursive: true });
const b = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const fails = [];
const check = (ok, what) => { console.log((ok ? 'ok   ' : 'FAIL ') + what); if (!ok) fails.push(what); };
const pg = await b.newPage({ viewport: { width: 1280, height: 720 } });
const errors = []; pg.on('pageerror', e => errors.push(e.message)); pg.on('console', m => { if (m.type() === 'error' && !/WebSocket|mqtt/i.test(m.text())) errors.push(m.text()); });
await pg.addInitScript(() => { if (!sessionStorage.getItem('g')) { sessionStorage.setItem('g', 1); localStorage.clear(); } window.rrTV = true; });
await pg.goto('http://localhost:8769/index.html');
await pg.waitForFunction('window.rrDebug', null, { timeout: 30000 });
const R = (f, a) => pg.evaluate(f, a), wait = ms => pg.waitForTimeout(ms);
async function run(power, shot) {
  await R(() => { rrDebug.setRoad(rrDebug.road); rrDebug.setMode('ready'); }); await wait(400); // (a fresh car, as the end card's OK gives)
  await pg.keyboard.down('Enter');
  await pg.waitForFunction(p => rrDebug.S.mode === 'pull' && rrDebug.S.power > p, power, { timeout: 8000, polling: 'raf' });
  await pg.keyboard.up('Enter');
  let seen = false; const f0 = await R(() => rrDebug.bestFrames);
  for (let i = 0; i < 400; i++) {
    await wait(100);
    const s = await R(() => ({ m: rrDebug.S.mode, on: rrDebug.bestOn, ahead: rrDebug.bestOn ? rrDebug.seats[0].bestAt[2] - rrDebug.S.d : 0 }));
    if (s.on) seen = true;
    if (s.on && s.ahead > 14 && shot) { await pg.screenshot({ path: path.join(ROOT, 'tools/out/' + shot) }); shot = ''; }
    if (s.m === 'end') break;
  }
  // (a frame-by-frame count: a quick car can pass the ghost between two looks from here)
  return { seen: seen || (await R(() => rrDebug.bestFrames)) > f0, d: await R(() => Math.max(rrDebug.S.d, rrDebug.S.far || 0)) }; // (the run counts its farthest point: a hill may roll it back a little)
}
check((await R(() => rrDebug.ghost())) === null, 'a new game has no ghost');
const r1 = await run(.95);
const g1 = await R(() => { const g = rrDebug.ghost(); return g && { m: g.m, n: g.p.length / 5, size: localStorage.getItem('rr-save-ghost-0')?.length }; });
check(!!g1 && Math.abs(g1.m - r1.d) < .2, `the first run becomes the ghost (${g1?.m} m, ${g1?.n} samples, ${g1?.size} bytes)`);
check(!r1.seen, 'no ghost to race on the very first run');
const r2 = await run(.3, 'ghost-race.png');
check(r2.seen, 'the next run races the ghost, with a star over it');
const g2 = await R(() => rrDebug.ghost().m);
check(r2.d > r1.d ? Math.abs(g2 - r2.d) < .2 : g2 === g1.m, `the ghost is the better run (runs ${r1.d.toFixed(1)}, ${r2.d.toFixed(1)}; ghost ${g2})`);
await R(() => { const s = rrDebug.save; s.roads[0].best = 1; });
check((await R(() => rrDebug.ghost())) === null, "a ghost better than the garage's best (an erased game) isn't raced");
check(!errors.length, 'no page errors' + (errors.length ? ': ' + errors.slice(0, 3).join(' | ') : ''));
await b.close(); srv.close();
if (fails.length) { console.log(fails.length + ' failed'); process.exit(1); } else console.log('all ghost checks pass');
