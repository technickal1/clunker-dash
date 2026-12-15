#!/usr/bin/env node
// Clunker Dash browser smoke test and frame-time check, in headless Chromium (Playwright).
//
//   node tools/smoke.mjs                      desktop keyboard run, then the TV setup (remote keys, 1080p, rrTV)
//   node tools/smoke.mjs --slow 4             also slows the CPU 4x (roughly a Chromecast-class CPU)
//   node tools/smoke.mjs --url https://...    test a published copy instead of this folder
//
// Each pass loads the page, checks the title, plays a full run with simulated keys (pull back, perfect launch, steer),
// opens and closes the pause card, and fails on any page error, console error or failed request. While the car drives
// it times every frame: how long the game's own frame code takes (the part we control) and the gap between frames.
// Screenshots go to tools/out/. Exit code 1 on any failure, so CI can run it.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { ROOT } from './headless.mjs';

const require = createRequire(import.meta.url);
let chromium;
try { ({ chromium } = require('playwright')); } catch { console.error('Playwright is missing: run "npm install" in tools/ (and "npx playwright install chromium" once).'); process.exit(2); }

const args = process.argv.slice(2);
const opt = (n, d) => { const i = args.indexOf('--' + n); return i < 0 ? d : args[i + 1]; };
const SLOW = +opt('slow', 0);
const URL_ARG = opt('url', null);
const OUT = path.join(ROOT, 'tools', 'out');
fs.mkdirSync(OUT, { recursive: true });
// Budgets for the game's own work per frame (JS in the requestAnimationFrame callback), at the 95th percentile.
// A frame at 60 fps has 16.7 ms in all; on desktop the game should use a small slice of it.
const BUDGET_MS = { desktop: 4, tv: 4, slow: 12 };

// ---------- A tiny static server for this folder ----------
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.png': 'image/png', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.mp3': 'audio/mpeg' };
function serve() {
  return new Promise(ok => {
    const srv = http.createServer((req, res) => {
      let p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
      if (p.endsWith('/')) p += 'index.html';
      const f = path.join(ROOT, path.normalize(p));
      if (!f.startsWith(ROOT) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); res.end('not found'); return; }
      res.writeHead(200, { 'content-type': TYPES[path.extname(f)] || 'application/octet-stream', 'cache-control': 'no-store' });
      fs.createReadStream(f).pipe(res);
    }).listen(0, '127.0.0.1', () => ok(srv));
  });
}

// Times every requestAnimationFrame callback the game makes. Runs before any page script.
const FRAME_TIMER = () => {
  const raf = window.requestAnimationFrame.bind(window);
  const t = window.__frames = { on: false, work: [], gap: [], last: 0 };
  window.requestAnimationFrame = cb => raf(ts => {
    const a = performance.now();
    try { cb(ts); } finally {
      if (t.on) { t.work.push(performance.now() - a); if (t.last) t.gap.push(a - t.last); }
      t.last = a;
    }
  });
};

const pct = (a, p) => { if (!a.length) return NaN; const s = [...a].sort((x, y) => x - y); return s[Math.min(s.length - 1, Math.floor(p / 100 * s.length))]; };
const r1 = x => Math.round(x * 10) / 10;

async function pass(browser, base, name, { tv = false, slow = 0 } = {}) {
  const failures = [], notes = [];
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: tv ? 1.5 : 1 });
  const page = await ctx.newPage();
  page.on('pageerror', e => failures.push('page error: ' + e.message));
  // The phone link's public relays can be out of reach (offline, a firewall); that is the network, not the game.
  page.on('console', m => { if (m.type() === 'error' && /WebSocket connection to 'wss:\/\/broker\./.test(m.text())) { if (!notes.some(n => n.startsWith('phone relay'))) notes.push('phone relay unreachable from here (not a game error)'); } else if (m.type() === 'error') failures.push('console error: ' + m.text()); else if (/WebGL failed|Drawing at/.test(m.text())) notes.push(m.text()); });
  page.on('requestfailed', r => { if (!/music\.mp3/.test(r.url())) failures.push('request failed: ' + r.url() + ' ' + (r.failure()?.errorText || '')); });
  page.on('response', r => { if (r.status() >= 400 && !/favicon/.test(r.url())) failures.push('HTTP ' + r.status() + ': ' + r.url()); });
  await page.addInitScript(FRAME_TIMER);
  // Tell the page it is in the TV app, as the Android wrapper does
  if (tv) await page.addInitScript(() => { window.rrTV = true; });
  // Keep the game's saved progress out of the way: every pass starts new.
  await page.addInitScript(() => { if (!sessionStorage.getItem('rr-test')) { localStorage.clear(); sessionStorage.setItem('rr-test', '1'); } localStorage.setItem('rr-settings', JSON.stringify({ units: 'mph', music: false })); });
  let cdp = null;
  if (slow) { cdp = await ctx.newCDPSession(page); await cdp.send('Emulation.setCPUThrottlingRate', { rate: slow }); }

  // Keys: the keyboard on desktop, the remote bridge on the TV (what the Android app calls for each D-pad button)
  const key = async (k, down) => {
    if (tv) await page.evaluate(([k, d]) => window.onRemoteKey(0, k, d), [k, down]);
    else await page.keyboard[down ? 'down' : 'up'](k === 'Enter' ? ' ' : k === 'Back' ? 'Escape' : k);
  };
  const tap = async k => { await key(k, true); await page.waitForTimeout(60); await key(k, false); };
  const mode = () => page.evaluate(() => window.rrDebug?.S.mode);
  const waitMode = (m, ms = 10000) => page.waitForFunction(m => window.rrDebug?.S.mode === m, m, { timeout: ms });
  const step = async (what, f) => { try { await f(); } catch (e) { failures.push(what + ': ' + e.message.split('\n')[0]); throw e; } };

  let frames = null, run = null;
  try {
    await step('load', async () => {
      await page.goto(base + 'index.html', { waitUntil: 'load' });
      await page.waitForFunction(() => window.rrDebug, null, { timeout: 15000 });
      if (await page.isVisible('#nogl')) throw new Error('the page says WebGL is off');
      await waitMode('title');
      if (!(await page.isVisible('#title'))) throw new Error('title screen not visible');
    });
    await page.waitForTimeout(800);
    await page.screenshot({ path: path.join(OUT, `${name}-1-title.png`) });
    await step('play from the title', async () => { await tap('Enter'); await waitMode('ready'); });
    await page.waitForTimeout(400);
    // hold OK to pull back, let go in the gold window to launch
    await step('pull back', async () => { await key('Enter', true); await waitMode('pull'); });
    await step('perfect launch', async () => {
      await page.waitForFunction(() => window.rrDebug.S.power > .9, null, { timeout: 5000, polling: 'raf' });
      await key('Enter', false);
      await waitMode('run', 3000);
    });
    await page.evaluate(() => { window.__frames.on = true; });
    // steer a little each way while it rolls; pause and resume once
    await step('steer', async () => {
      await key('ArrowLeft', true); await page.waitForTimeout(700); await key('ArrowLeft', false);
      await key('ArrowRight', true); await page.waitForTimeout(900); await key('ArrowRight', false);
      const u = await page.evaluate(() => window.rrDebug.S.u);
      if (!(Math.abs(u) > 0.05)) notes.push('steering left then right ended near the middle (u ' + u.toFixed(2) + ')');
    });
    await page.screenshot({ path: path.join(OUT, `${name}-2-run.png`) });
    await step('pause and resume', async () => {
      await page.evaluate(() => { window.__frames.on = false; });
      await tap('Back'); await waitMode('pause', 3000);
      if (!(await page.isVisible('#pause'))) throw new Error('pause card not visible');
      await tap('Back'); await page.waitForFunction(() => ['run', 'stop', 'end'].includes(window.rrDebug.S.mode), null, { timeout: 3000 });
      await page.evaluate(() => { window.__frames.on = true; });
    });
    await step('finish the run', async () => { await waitMode('end', 180000); });
    frames = await page.evaluate(() => { const f = window.__frames; f.on = false; return { work: f.work, gap: f.gap }; });
    run = await page.evaluate(() => ({ d: Math.round(Math.max(window.rrDebug.S.d, window.rrDebug.S.far || 0)), // (the farthest point: a hill may roll the car back a little at the end)
      coins: window.rrDebug.save.coins, runT: +window.rrDebug.S.runT.toFixed(1) }));
    await page.waitForTimeout(600);
    await page.screenshot({ path: path.join(OUT, `${name}-3-end.png`) });
    await step('end card', async () => {
      if (!(await page.isVisible('#end'))) throw new Error('end card not visible');
      // the card may show meters or feet, depending on the units setting
      const shown = (await page.textContent('#endDist')).trim(), m = /^([\d,]+)\s*(m|ft)$/.exec(shown);
      const want = m && (m[2] === 'ft' ? run.d * 3.28084 : run.d), got = m && +m[1].replace(/,/g, '');
      if (!m || Math.abs(got - want) > (m[2] === 'ft' ? 4 : 1)) throw new Error(`end card says "${shown}" but the car went ${run.d} m`);
      if (!(run.coins > 0)) throw new Error('no coins after a run');
    });
    await step('go again', async () => {
      await page.waitForTimeout(1000); await tap('Enter');
      await page.waitForFunction(() => ['ready', 'garage'].includes(window.rrDebug.S.mode), null, { timeout: 3000 });
    });
    // The garage between runs, when the game has one: OK buys the card in focus, Down then OK is Go.
    if (await mode() === 'garage') await step('garage', async () => {
      await page.waitForTimeout(700);
      await page.screenshot({ path: path.join(OUT, `${name}-4-garage.png`) });
      const lv = () => page.evaluate(() => { const s = window.rrDebug.save; return { coins: s.coins, launcher: s.launcher, car: s.car, income: s.income }; });
      // The garage opens on Go; Up moves to the cheapest card that can be bought, and OK buys it.
      const before = await lv(), canBuy = await page.evaluate(() => ['launcher', 'car', 'income'].some(k => typeof RREcon !== 'undefined' && RREcon.canBuy(window.rrDebug.save, k)));
      await tap('ArrowUp'); await page.waitForTimeout(200); await tap('Enter'); await page.waitForTimeout(300);
      const after = await lv(), up = ['launcher', 'car', 'income'].filter(k => after[k] === before[k] + 1);
      const price = up.length === 1 ? await page.evaluate(([k, l]) => window.rrDebug.price?.(k, l), [up[0], before[up[0]]]) : NaN;
      if (canBuy && !(up.length === 1 && after.coins === before.coins - price)) throw new Error(`Up then OK in the garage did not buy one upgrade (before ${JSON.stringify(before)}, after ${JSON.stringify(after)})`);
      run.bought = up.length;
      await tap('ArrowDown'); await page.waitForTimeout(150); await tap('Enter');
      await waitMode('ready', 3000);
    });
  } catch { /* already recorded */ }
  await ctx.close();
  const res = { name, tv, slow, failures, notes, run };
  if (frames && frames.work.length) {
    res.frames = { n: frames.work.length, workP50: r1(pct(frames.work, 50)), workP95: r1(pct(frames.work, 95)), workMax: r1(Math.max(...frames.work)), gapP50: r1(pct(frames.gap, 50)), gapP95: r1(pct(frames.gap, 95)), over33: frames.gap.filter(g => g > 33.4).length };
    const budget = slow ? BUDGET_MS.slow : tv ? BUDGET_MS.tv : BUDGET_MS.desktop;
    if (res.frames.workP95 > budget) failures.push(`frame work p95 ${res.frames.workP95} ms is over the ${budget} ms budget`);
  }
  return res;
}

const srv = URL_ARG ? null : await serve();
const base = URL_ARG || `http://127.0.0.1:${srv.address().port}/`;
// SwiftShader gives headless Chromium WebGL without a GPU.
const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'] });
const results = [];
try {
  results.push(await pass(browser, base, 'desktop'));
  results.push(await pass(browser, base, 'tv', { tv: true }));
  if (SLOW) results.push(await pass(browser, base, `tv-cpu${SLOW}x`, { tv: true, slow: SLOW }));
} finally { await browser.close(); srv?.close(); }

console.log('# Clunker Dash smoke test' + (URL_ARG ? ' (' + URL_ARG + ')' : ''));
console.log('Frame times are from headless Chromium drawing in software, so the gap between frames is not the TV\'s;');
console.log('the game\'s own work per frame is the number to watch for regressions.\n');
console.log('| Pass | Result | Run | Frames timed | Game work p50 / p95 / max ms | Frame gap p50 / p95 ms | Gaps over 33 ms |');
console.log('| --- | --- | --- | --- | --- | --- | --- |');
for (const r of results) {
  const f = r.frames;
  console.log(`| ${r.name} | ${r.failures.length ? 'FAIL' : 'ok'} | ${r.run ? `${r.run.d} m, ${r.run.coins} coins, ${r.run.runT} s` : '-'} | ${f ? f.n : '-'} | ${f ? `${f.workP50} / ${f.workP95} / ${f.workMax}` : '-'} | ${f ? `${f.gapP50} / ${f.gapP95}` : '-'} | ${f ? f.over33 : '-'} |`);
}
for (const r of results) { for (const x of r.failures) console.log(`- ${r.name} FAIL: ${x}`); for (const x of r.notes) console.log(`- ${r.name} note: ${x}`); }
console.log(`\nScreenshots: tools/out/`);
fs.writeFileSync(path.join(OUT, 'smoke.json'), JSON.stringify(results, null, 1));
process.exit(results.some(r => r.failures.length) ? 1 : 0);
