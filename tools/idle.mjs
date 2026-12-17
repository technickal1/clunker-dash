// Browser test for the idle prototypes (prototypes/vendor-cart, prototypes/bun-baron on prototypes/idle-kit).
// For each game: the TV at 1080p played with the remote's keys (sell, buy, hire, a milestone, New Town / Secret
// Recipe), time away, pretend phones (who's playing, the Teamwork/Rivals pick, Rivals' own markets, haptics), frame
// times with every stall busy, "Play on this phone" in portrait, and the phone controller. Fails on any page error.
// Usage: node tools/idle.mjs [shots]   (shots saves screenshots to tools/out/)
import { chromium } from 'playwright';
import http from 'http';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'), shots = process.argv.includes('shots');
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.webmanifest': 'application/manifest+json' };
const server = http.createServer((q, r) => {
  const f = path.join(root, decodeURIComponent(new URL(q.url, 'http://x').pathname));
  if (!f.startsWith(root) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { r.writeHead(404); return r.end(); }
  r.writeHead(200, { 'content-type': TYPES[path.extname(f)] || 'application/octet-stream' }); fs.createReadStream(f).pipe(r);
}).listen(0);
const base = `http://localhost:${server.address().port}/prototypes/`;
if (shots) fs.mkdirSync(path.join(root, 'tools/out'), { recursive: true });
const shot = (p, name) => shots && p.screenshot({ path: path.join(root, 'tools/out', name) });
let fails = 0;
const ok = (c, what) => { console.log((c ? '  ✓ ' : '  ✗ ') + what); if (!c) fails++; };
const browser = await chromium.launch();
const watch = p => { p.on('pageerror', e => { console.log('  ✗ page error: ' + e.message); fails++; }); p.on('console', m => { if (m.type() === 'error' && !/WebSocket|ERR_|net::/.test(m.text())) { console.log('  ✗ console: ' + m.text()); fails++; } }); };

for (const game of ['vendor-cart', 'bun-baron']) {
  console.log(game);
  const ctx = await browser.newContext({ viewport: { width: 1920, height: 1080 } });
  const p = await ctx.newPage(); watch(p);
  await p.goto(base + game + '/index.html'); await p.waitForTimeout(500);
  const G = 'window.vcDebug';
  ok(await p.evaluate(G + '.layer()') === 'help', 'the first visit opens How to play');
  await shot(p, game + '-help.png');
  await p.keyboard.press('Enter');
  ok(!await p.evaluate(G + '.layer()'), 'OK closes it');
  ok(await p.evaluate(() => document.querySelector('.focus')?.classList.contains('sell')), 'the remote starts on the first stall');
  ok(await p.evaluate(() => document.querySelector('.sell.hint') && /Tap the/.test(document.querySelector('.tip').textContent)), 'the tip says to tap, and that stall is ringed');
  await p.waitForTimeout(2600);
  ok(await p.evaluate(G + '.team.cash') >= 1, 'the first stall sells by itself, slowly');
  const fits = await p.evaluate(() => { const a = document.getElementById('app'); return a.scrollHeight <= a.clientHeight + 1 && [...document.querySelectorAll('.card')].every(c => c.scrollHeight <= c.clientHeight + 2); });
  ok(fits, 'the TV screen fits with nothing cut off');
  const c1 = await p.evaluate(G + '.team.cash'); for (let k = 0; k < 4; k++) await p.keyboard.press('Enter'); await p.waitForTimeout(200);
  ok(await p.evaluate(G + '.team.cash') > c1, 'OK on a stall hurries a sale');
  for (let k = 0; k < 6; k++) { await p.keyboard.press('Enter'); await p.waitForTimeout(700); }
  await p.keyboard.press('ArrowDown');
  ok(await p.evaluate(() => document.querySelector('.focus')?.classList.contains('buy')), 'Down goes to Buy');
  const n0 = await p.evaluate(G + '.team.n[0]'); await p.keyboard.press('Enter');
  ok(await p.evaluate(G + '.team.n[0]') === n0 + 1, 'OK on Buy buys a cart');
  await p.evaluate(G + '.team.cash = 2e3'); await p.waitForTimeout(200);
  await p.keyboard.press('ArrowDown'); await p.keyboard.press('Enter');
  ok(await p.evaluate(G + '.team.helper[0]') === 1, 'Down, OK hires the first helper');
  await p.evaluate(G + '.team.cash = 1e5'); await p.waitForTimeout(200);
  await p.evaluate(G + ".team.buy = 'max'"); await p.evaluate(`${G}.act(null, 'buy', 0)`);
  ok(await p.evaluate(G + '.team.n[0]') >= 25, 'Max buys past the first milestone (' + await p.evaluate(G + '.team.n[0]') + ' carts)');
  // the rest open, every helper hired: frame times with everything busy
  await p.evaluate(`(() => { const s = ${G}.team; s.cash = 1e9; for (let i = 0; i < 6; i++) { s.buy = 10; ${G}.act(null, 'buy', i); ${G}.act(null, 'hire', i); } s.buy = 1; })()`);
  ok(await p.evaluate(G + '.team.helper.join()') === '1,1,1,1,1,1', 'every stall open with a helper');
  const ft = await p.evaluate(() => new Promise(done => { const t = []; let l = performance.now(); const f = n => { t.push(n - l); l = n; if (t.length < 180) requestAnimationFrame(f); else done(t.slice(5)); }; requestAnimationFrame(f); }));
  ft.sort((a, b) => a - b);
  ok(ft[Math.floor(ft.length * .95)] < 25, `frame times with every stall busy: median ${ft[ft.length >> 1].toFixed(1)} ms, 95% ${ft[Math.floor(ft.length * .95)].toFixed(1)} ms`);
  await shot(p, game + '-tv.png');
  // Secret Recipe / New Town
  await p.evaluate(G + '.team.life = 5e6');
  await p.evaluate(`${G}.act(null, 'town', 0)`); await p.waitForTimeout(100);
  ok(await p.evaluate(G + '.layer()') === 'confirm', 'the prestige button asks first');
  await shot(p, game + '-prestige.png');
  await p.keyboard.press('Enter'); await p.waitForTimeout(100);
  ok(await p.evaluate(G + '.team.stars') === 22 && await p.evaluate(G + '.team.n[0]') === 1 && await p.evaluate(G + '.team.helper[0]') === 0, 'starting over keeps 22 stars and goes back to one stall');
  // time away: a helper's stall earns while the game is closed
  await p.evaluate(`(() => { const s = ${G}.team; s.helper[0] = 1; s.at = Date.now() - 3600e3; localStorage.setItem('${game === 'vendor-cart' ? 'vc' : 'bun'}-team', JSON.stringify(s)); Storage.prototype.setItem = () => {}; })()`);
  await p.reload(); await p.waitForTimeout(400);
  ok(await p.evaluate(G + '.layer()') === 'away' && /\$/.test(await p.textContent('#awayCash')), 'time away pays and says so (' + await p.textContent('#awayCash') + ')');
  await shot(p, game + '-away.png');
  await p.keyboard.press('Enter');
  // pretend phones
  await p.evaluate(G + '.fakeHost()');
  await p.evaluate(`${G}.link.open(1)`); await p.waitForTimeout(150);
  let sent = await p.evaluate(G + '.sent.filter(([n, t]) => n === 1 && t[0] === "{").map(([, t]) => JSON.parse(t)).pop()');
  ok(sent && sent.me === -1 && sent.fam.length === 6, 'a new phone is asked who is playing');
  await p.evaluate(`${G}.link.heard(1, 'F 2')`); await p.waitForTimeout(150);
  ok(await p.evaluate(G + '.layer()') === 'pick', 'the first player brings up the Teamwork/Rivals pick');
  await shot(p, game + '-pick.png');
  await p.evaluate(`${G}.link.open(2)`); await p.evaluate(`${G}.link.heard(2, 'F 2')`); await p.evaluate(`${G}.link.heard(2, 'F 4')`);
  ok(await p.evaluate(G + '.seats.get(2).m') === 4, 'nobody can pick a family member twice');
  await p.evaluate(`${G}.link.heard(1, 'M team')`);
  ok(await p.evaluate(G + '.settings.play') === 'team' && !await p.evaluate(G + '.layer()'), 'a phone picks Teamwork');
  const c0 = await p.evaluate(G + '.team.n[1]'); await p.evaluate(G + '.team.cash = 1e4'); await p.evaluate(`${G}.link.heard(2, 'B 1')`);
  ok(await p.evaluate(G + '.team.n[1]') === c0 + 1, 'Teamwork: a phone buys for the family');
  ok(await p.evaluate(G + '.sent.some(([n, t]) => n === 2 && t === "H buy")'), 'that phone buzzes for it');
  for (let k = 0; k < 4; k++) await p.evaluate(`${G}.link.heard(1, 'T 0')`); await p.waitForTimeout(300);
  ok(await p.evaluate(G + '.sent.some(([n, t]) => n === 1 && t === "H sell")'), 'a phone that tapped buzzes when the sale lands');
  sent = await p.evaluate(G + '.sent.filter(([n, t]) => n === 1 && t[0] === "{").map(([, t]) => JSON.parse(t)).pop()');
  ok(sent && sent.b && sent.b.st.length === 6 && sent.play === 'team', 'phones get the same market the TV shows');
  // Rivals
  await p.evaluate(`${G}.act(null, 'mode', 0)`); await p.keyboard.press('ArrowRight'); await p.keyboard.press('Enter'); await p.waitForTimeout(400);
  ok(await p.evaluate(G + '.settings.play') === 'rivals' && await p.evaluate(() => document.body.classList.contains('rivals')), 'the remote picks Rivals');
  for (let k = 0; k < 4; k++) await p.evaluate(`${G}.link.heard(1, 'T 0')`); await p.waitForTimeout(300);
  ok(await p.evaluate(G + '.rivalOf(2).cash') > 0, 'Rivals: a phone sells in its own market');
  await shot(p, game + '-rivals.png');
  await p.evaluate(`${G}.settings.play = 'team'; localStorage.clear()`);
  await ctx.close();

  // Play on this phone, portrait
  const ph = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  const q = await ph.newPage(); watch(q);
  await q.goto(base + game + '/index.html?play'); await q.waitForTimeout(500);
  await q.tap('#help [data-act=helpClose]');
  for (let k = 0; k < 4; k++) await q.tap('.card .sell'); await q.waitForTimeout(300);
  ok(await q.evaluate('vcDebug.team.cash') >= 1, 'phone: taps sell');
  const fitsP = await q.evaluate(() => { const a = document.getElementById('app'); return a.scrollHeight <= a.clientHeight + 1 && [...document.querySelectorAll('.card')].every(c => c.scrollHeight <= c.clientHeight + 2) && getComputedStyle(document.getElementById('join')).display === 'none'; });
  ok(fitsP, 'phone: portrait fits, no TV panel');
  await q.evaluate(`(() => { const s = vcDebug.team; s.cash = 5e5; for (let i = 0; i < 4; i++) { s.buy = 10; vcDebug.act(null, 'buy', i); } vcDebug.act(null, 'hire', 0); })()`); await q.waitForTimeout(300);
  await shot(q, game + '-phone.png');
  // the controller, shown a message as the TV would send it
  await q.goto(base + game + '/controller.html'); await q.waitForTimeout(300);
  await shot(q, game + '-controller-code.png');
  await q.evaluate(() => { const s = VC.fresh(); s.cash = 12345; s.n = [30, 12, 3, 0, 0, 0]; s.helper[0] = 1; show({ v: 1, play: 'team', pick: false, modes: [{ id: 'team', name: 'Teamwork', icon: '🤝', line: '' }, { id: 'rivals', name: 'Rivals', icon: '🏁', line: '' }], me: 1, fam: [{ name: 'Mom', face: '👩', color: '#4aa3ff' }, { name: 'Dad', face: '👨', color: '#ff5a5f' }], b: VCUI.view(s) }); });
  await q.waitForTimeout(300);
  ok(!(await q.isHidden('#playing')) && (await q.textContent('.cash')).includes('12.3'), 'controller: shows the TV\'s market');
  await shot(q, game + '-controller.png');
  await ph.close();
}
await browser.close(); server.close();
console.log(fails ? `${fails} failed` : 'all passed');
process.exit(fails ? 1 : 0);
