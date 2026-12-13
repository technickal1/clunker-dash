// The phone as a companion to the TV: a real controller page linked to a real TV page (through a pretend relay in this
// script). The phone shows the TV's screens to tap (title, garage cards, result), buzzes for what happens to its car,
// and draws the finger's trail. Screenshots: tools/out/companion-*.png
// node tools/companion.mjs
import { createRequire } from 'module';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
const { chromium } = createRequire(import.meta.url)('playwright');
const ROOT = path.resolve(new URL('..', import.meta.url).pathname);
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.woff2': 'font/woff2', '.ttf': 'font/ttf', '.png': 'image/png', '.mp3': 'audio/mpeg', '.webmanifest': 'application/json' };
const srv = http.createServer((q, r) => { let p = decodeURIComponent(q.url.split('?')[0]); if (p.endsWith('/')) p += 'index.html'; const f = path.join(ROOT, p); if (!fs.existsSync(f)) { r.writeHead(404); return r.end(); } r.writeHead(200, { 'content-type': TYPES[path.extname(f)] || 'application/octet-stream' }); fs.createReadStream(f).pipe(r); }).listen(8771);
const fails = [];
const check = (ok, what) => { console.log((ok ? 'ok   ' : 'FAIL ') + what); if (!ok) fails.push(what); };

// a pretend MQTT relay: CONNECT, SUBSCRIBE, PUBLISH (QoS 0), PING
const subs = new Map(); // topic -> Set(ws)
const len = (b, at) => { let n = 0, sh = 0, i = at; do { n |= (b[i] & 127) << sh; sh += 7; } while (b[i++] & 128); return [n, i]; };
const enc = n => { const o = []; do { o.push(n % 128 | (n > 127 ? 128 : 0)); n >>= 7; } while (n); return o; };
async function broker(route) {
  let left = Buffer.alloc(0);
  const ws = route; // server side
  route.onMessage(m => {
    left = Buffer.concat([left, Buffer.from(m)]);
    for (;;) {
      if (left.length < 2) return; const [n, at] = len(left, 1); if (left.length < at + n) return;
      const type = left[0] >> 4, body = left.subarray(at, at + n); left = left.subarray(at + n);
      if (type === 1) ws.send(Buffer.from([0x20, 2, 0, 0]));
      if (type === 8) { let i = 2; while (i < body.length) { const l = body[i] << 8 | body[i + 1]; const t = body.subarray(i + 2, i + 2 + l).toString(); i += 3 + l; if (!subs.has(t)) subs.set(t, new Set()); subs.get(t).add(ws); } ws.send(Buffer.from([0x90, 3, body[0], body[1], 0])); }
      if (type === 3) { const l = body[0] << 8 | body[1], t = body.subarray(2, 2 + l).toString(); const pkt = Buffer.concat([Buffer.from([0x30, ...enc(body.length)]), body]); for (const w of subs.get(t) || []) try { w.send(pkt); } catch {} }
      if (type === 12) ws.send(Buffer.from([0xd0, 0]));
    }
  });
  route.onClose(() => { for (const s of subs.values()) s.delete(ws); });
}
const b = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const ctx = await b.newContext();
await ctx.routeWebSocket(/broker\.(emqx|hivemq)/, broker);

fs.mkdirSync(path.join(ROOT, 'tools/out'), { recursive: true });
const tv = await ctx.newPage({ viewport: { width: 1280, height: 720 } });
const errors = []; tv.on('pageerror', e => errors.push('tv: ' + e.message));
await tv.addInitScript(() => { window.rrTV = true; localStorage.setItem('rr-save', JSON.stringify({ coins: 5000, road: 0, open: 0, perRoad: true, roads: [{ best: 0, time: 0, done: false }] })); });
await tv.goto('http://localhost:8771/index.html');
await tv.waitForFunction('window.rrDebug', null, { timeout: 30000 });
await tv.waitForTimeout(1500);
const code = await tv.evaluate(() => [...document.querySelectorAll('#joinCode b')].map(b => b.textContent).join(''));
const pctx = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true }); await pctx.routeWebSocket(/broker\.(emqx|hivemq)/, broker);
const ph = await pctx.newPage();
ph.on('pageerror', e => errors.push('phone: ' + e.message));
await ph.addInitScript(() => { window.buzzed = []; navigator.vibrate = p => { window.buzzed.push(p); return true; }; });
await ph.goto('http://localhost:8771/controller.html#' + code);
await ph.waitForFunction(() => !document.getElementById('pad').hidden, null, { timeout: 20000 });
const P = (f, a) => ph.evaluate(f, a), T = (f, a) => tv.evaluate(f, a), wait = ms => ph.waitForTimeout(ms);
const tapM = async sel => { await ph.click(sel); await wait(400); };
// who's playing, asked on the first link: Dad
await ph.waitForSelector('#who:not([hidden]) .mem', { timeout: 5000 }).catch(() => {});
if (await P(() => !document.getElementById('who').hidden)) { await ph.click('.mem[data-f="0"]'); await wait(400); await ph.click('#whoDone'); await wait(300); }
await ph.waitForSelector('#ctx [data-m="i 0"]', { timeout: 5000 }).catch(() => {});
check(await P(() => /Play/.test(document.querySelector('#ctx [data-m="i 0"]')?.textContent || '')), "the phone shows the TV's title menu (Play, the road, Settings, Load Game)");
check(await P(() => document.querySelectorAll('#ctx .row button').length === 2 && !!document.querySelector('#ctx .road')), 'the title has the road picker and both small buttons');
await ph.screenshot({ path: path.join(ROOT, 'tools/out/companion-title.png') });
await tapM('#ctx [data-m="i 1"]');
check((await T(() => rrDebug.S.mode)) === 'settings', 'tapping Settings on the phone opens it on the TV');
check(await P(() => document.querySelectorAll('#ctx .list button').length >= 8), 'the phone lists the settings');
await tapM('#ctx .list button:last-child');
check((await T(() => rrDebug.S.mode)) === 'title', 'Done on the phone goes back to the title');
// the garage
await T(() => rrDebug.setMode('garage')); await wait(700);
check(await P(() => document.querySelectorAll('#ctx .card').length >= 3), "the phone shows the garage's cards");
await ph.screenshot({ path: path.join(ROOT, 'tools/out/companion-garage.png') });
const c0 = await T(() => rrDebug.save.coins), b0 = await P(() => window.buzzed.length);
await tapM('#ctx [data-m="card 0"]'); await wait(300);
const c1 = await T(() => rrDebug.save.coins);
check(c1 < c0 && (await T(() => rrDebug.save.launcher)) === 1, `tapping a card buys it on the TV (${c0} -> ${c1} coins)`);
check(await P(() => /🪙/.test(document.querySelector('#ctx .coins').textContent) && document.querySelector('#ctx .card.on') !== null), 'the phone follows the coins and which card the TV is on');
check(await P(b => window.buzzed.slice(b).some(p => JSON.stringify(p) === '[20,40,60]'), b0), 'buying buzzes the phone');
await T(() => rrDebug.press('ArrowRight', true)); await wait(400);
check(await P(() => document.querySelector('#ctx .card.on')?.dataset.m === 'card 1'), "moving on the TV's remote moves the phone's highlight too");
await tapM('#ctx .big');
check((await T(() => rrDebug.S.mode)) === 'ready', 'Go on the phone starts the run');
check(await P(() => document.getElementById('ctx').hidden), 'while driving, the whole phone is the pad again');
// haptics and the glow
const b1 = await P(() => window.buzzed.length);
const pad = await ph.$('#touch'), box = await pad.boundingBox();
await ph.mouse.move(box.x + box.width / 2, box.y + box.height / 2); await ph.mouse.down(); await wait(900); await ph.mouse.up(); await wait(600);
check(await P(b => window.buzzed.slice(b).some(p => p.length === 1 && p[0] >= 30), b1), 'the launch buzzes, as hard as the pull');
// steering: the trail and the steer bar
await ph.mouse.move(box.x + box.width / 2, box.y + box.height * .6); await ph.mouse.down();
for (let i = 1; i <= 8; i++) { await ph.mouse.move(box.x + box.width / 2 + i * 12, box.y + box.height * .6 - i * 3); await wait(16); }
await wait(30);
const lit = await P(() => ({ bar: parseFloat(document.querySelector('#steer i').style.width), trail: (() => { const c = document.getElementById('trail'), d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let n = 0; for (let i = 3; i < d.length; i += 16) if (d[i] > 30) n++; return n; })() }));
await ph.screenshot({ path: path.join(ROOT, 'tools/out/companion-steer.png') });
await ph.mouse.up();
check(lit.bar > 10, `the steer bar shows how hard it steers (${lit.bar}%)`);
check(lit.trail > 50, `the finger leaves a trail on the pad (${lit.trail} lit pixels)`);
await wait(4000);
const kinds = await P(() => window.buzzed.length);
check(kinds > b1 + 1, `the phone buzzes during the run (${kinds - b1} buzzes)`);
check(!errors.length, 'no page errors' + (errors.length ? ': ' + errors.join(' | ') : ''));
await b.close(); srv.close();
if (fails.length) { console.log(fails.length + ' failed'); process.exit(1); } else console.log('all companion checks pass');
