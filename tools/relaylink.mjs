// The phone link's fallback: when the direct Wi-Fi link can't come up (a device that can't reach the TV), the phone
// talks to the TV through the message relay. Runs two pages, a TV and a controller, with a pretend relay in this script
// (both public relays are routed here) and the controller's direct link made to fail.
// node tools/relaylink.mjs
import { createRequire } from 'module';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
const { chromium } = createRequire(import.meta.url)('playwright');
const ROOT = path.resolve(new URL('..', import.meta.url).pathname);
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.woff2': 'font/woff2', '.ttf': 'font/ttf', '.png': 'image/png', '.mp3': 'audio/mpeg', '.webmanifest': 'application/json' };
const srv = http.createServer((q, r) => { let p = decodeURIComponent(q.url.split('?')[0]); if (p.endsWith('/')) p += 'index.html'; const f = path.join(ROOT, p); if (!fs.existsSync(f)) { r.writeHead(404); return r.end(); } r.writeHead(200, { 'content-type': TYPES[path.extname(f)] || 'application/octet-stream' }); fs.createReadStream(f).pipe(r); }).listen(8770);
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
const tv = await ctx.newPage({ viewport: { width: 1280, height: 720 } });
const errors = []; tv.on('pageerror', e => errors.push('tv: ' + e.message));
await tv.addInitScript(() => { window.rrTV = true; });
await tv.goto('http://localhost:8770/index.html');
await tv.waitForFunction('window.rrDebug', null, { timeout: 30000 });
await tv.waitForTimeout(1500);
const code = await tv.evaluate(() => [...document.querySelectorAll('#joinCode b')].map(b => b.textContent).join(''));
check(/^\d{4}$/.test(code), 'the TV shows a room code (' + code + ')');
const ph = await ctx.newPage({ viewport: { width: 390, height: 800 }, hasTouch: true });
ph.on('pageerror', e => errors.push('phone: ' + e.message)); 
// the phone can't reach the TV directly: its WebRTC never gets past "checking"
await ph.addInitScript(() => { const R = window.RTCPeerConnection; window.RTCPeerConnection = function (c) { return new R({ ...c, iceTransportPolicy: 'relay' }); }; window.RTCPeerConnection.prototype = R.prototype; }); // (no TURN server: no way through)
await ph.goto('http://localhost:8770/controller.html#' + code);
await ph.waitForFunction(() => !document.getElementById('pad').hidden, null, { timeout: 20000 }).catch(() => {});
check(await ph.evaluate(() => !document.getElementById('pad').hidden), "a device that can't reach the TV directly still connects, through the relay");
await ph.waitForTimeout(1500);
check(await tv.evaluate(() => document.getElementById('phoneCount').textContent.includes('1 phone')), 'the TV counts the phone');
const big = await ph.evaluate(() => document.getElementById('big').textContent);
check(big && big !== 'Waiting…', 'the phone shows what the TV is doing (' + big + ')');
// a tap on the pad is OK on the TV's title: the TV leaves the title
const mode0 = await tv.evaluate(() => rrDebug.S.mode);
await ph.evaluate(() => { const r = document.getElementById('touch').getBoundingClientRect(), o = { clientX: r.left + 50, clientY: r.top + 50, pointerId: 1, bubbles: true }; const t = document.getElementById('touch'); t.dispatchEvent(new PointerEvent('pointerdown', o)); t.dispatchEvent(new PointerEvent('pointerup', o)); });
await tv.waitForFunction(m => rrDebug.S.mode !== m, mode0, { timeout: 5000 }).catch(() => {});
check((await tv.evaluate(() => rrDebug.S.mode)) !== mode0, 'a tap on the phone works the TV through the relay (' + mode0 + ' -> ' + (await tv.evaluate(() => rrDebug.S.mode)) + ')');
await ph.waitForTimeout(7000);
check(await ph.evaluate(() => !document.getElementById('pad').hidden && /✓/.test(document.getElementById('status').textContent)), 'the link stays up (pings through the relay)');
check(!errors.length, 'no page errors' + (errors.length ? ': ' + errors.join(' | ') : ''));
await b.close(); srv.close();
if (fails.length) { console.log(fails.length + ' failed'); process.exit(1); } else console.log('all relay-link checks pass');
