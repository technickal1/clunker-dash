// Players on one TV, with pretend phones (no network): the multiplayer bugs House Horde ran into, checked on every change.
// Four phones join and a fifth is told all four cars are taken; each phone drives only its own car; everyone launches
// together; a phone that drops mid-run lets go of everything and its car leaves; a phone that joins mid-run waits for
// the next round; the round ends only when every car has stopped; the end card lists everyone; one player plays as
// before once the others have gone. Also takes screenshots of the lanes and the quarters.
// node tools/party.mjs  -> tools/out/party-*.png
import { createRequire } from 'module';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
const { chromium } = createRequire(import.meta.url)('playwright');
const ROOT = path.resolve(new URL('..', import.meta.url).pathname);
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.woff2': 'font/woff2', '.ttf': 'font/ttf', '.png': 'image/png', '.mp3': 'audio/mpeg' };
const srv = http.createServer((q, r) => { let p = decodeURIComponent(q.url.split('?')[0]); if (p.endsWith('/')) p += 'index.html'; const f = path.join(ROOT, p); if (!fs.existsSync(f)) { r.writeHead(404); return r.end(); } r.writeHead(200, { 'content-type': TYPES[path.extname(f)] || 'application/octet-stream' }); fs.createReadStream(f).pipe(r); }).listen(8768);
fs.mkdirSync(path.join(ROOT, 'tools/out'), { recursive: true });
const b = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const fails = [];
const check = (ok, what) => { console.log((ok ? 'ok   ' : 'FAIL ') + what); if (!ok) fails.push(what); };

for (const layout of ['lanes', 'quads']) {
  console.log(`-- four players, ${layout}`);
  const pg = await b.newPage({ viewport: { width: 1280, height: 720 } });
  const errors = []; pg.on('pageerror', e => errors.push(e.message)); pg.on('console', m => { if (m.type() === 'error' && !/WebSocket|mqtt/i.test(m.text())) errors.push(m.text()); });
  await pg.addInitScript(l => { window.rrTV = true; localStorage.setItem('rr-settings', JSON.stringify({ split: l, play: 'rivals' })); }, layout);
  await pg.goto('http://localhost:8768/index.html');
  await pg.waitForFunction('window.rrDebug', null, { timeout: 30000 });
  const R = (f, a) => pg.evaluate(f, a), wait = ms => pg.waitForTimeout(ms);
  const modes = () => R(() => rrDebug.seats.map(s => s.S.mode));
  const told = n => R(n => { const a = rrDebug.phones.sent(n).filter(t => t[0] === '{').map(t => JSON.parse(t)).filter(o => 'mode' in o); return a.at(-1) || null; }, n); // (the last screen it was told; the pull's power comes between)

  await R(() => { const P = rrDebug.phones; P.fake(); for (const n of [11, 12, 13, 14, 15]) P.open(n); });
  check((await R(() => rrDebug.seats.length)) === 4, 'four phones get four cars');
  check((await told(15))?.full === true, 'a fifth phone is told all four cars are taken');
  check((await told(12))?.player?.name === 'Player 2', 'each phone is told which player it is');
  check((await told(12))?.v >= 2 && (await told(15))?.v >= 2, 'every phone is told the link version (an older phone page reloads itself)');
  if (layout === 'lanes') {
    // the family, as in House Horde: each phone picks who it is, nobody can be picked twice, each edits only themselves
    const say = (n, t) => R(([n, t]) => rrDebug.phones.heard(n, t), [n, t]);
    check((await told(12))?.fam?.length === 6 && (await told(12)).me === -1, 'each phone gets the family list and nobody is picked yet');
    await say(12, 'F 2');
    check((await told(12))?.me === 2 && (await told(12)).player?.name === 'Ava' && (await told(13))?.fam?.[2]?.taken === true, 'a phone picks who it is, and the others see them taken');
    await say(13, 'F 2');
    check((await told(13))?.me === -1, "someone another phone is playing can't be picked");
    await say(12, 'N 2 name Zoë'); await say(12, 'N 3 name Nope');
    const f = await told(13);
    check(f?.fam?.[2]?.name === 'Zoë' && f.fam[3].name === 'Leo', 'a phone renames only its own person');
    check(/Zoë/.test(await R(() => localStorage.getItem('rr-family'))), 'the family is remembered on the TV');
    await say(12, 'N 2 color #4aa3ff');
    let g = (await told(12)).fam;
    check(g[2].color === '#4aa3ff' && g[0].color === '#ffc83d', "taking the colour of someone who isn't playing swaps it with them");
    await say(13, 'F 0'); await say(12, 'N 2 pattern Stripes');
    g = (await told(12)).fam;
    check(g[2].pattern === 'Checks' && g[0].pattern === 'Stripes', "someone who's playing keeps their pattern");
    await say(13, 'N 0 name <b>x'); await wait(200);
  }
  const coins0 = await R(() => rrDebug.save.coins);
  if (layout === 'lanes') check(await R(() => rrDebug.seats[1].key === 'rr-person-2' && rrDebug.seats[1].bank !== rrDebug.save && rrDebug.seats[3].bank === rrDebug.save), 'a player who picked who they are drives from their own garage; the others play the TV game');
  await R(() => rrDebug.phones.heard(15, 'K Enter 1')); // the fifth phone presses: nothing happens anywhere
  await R(() => rrDebug.setMode('ready')); await wait(800);
  check((await modes()).every(m => m === 'ready'), 'everyone gets ready together');
  if (layout === 'lanes') {
    const tags = await R(() => [...document.querySelectorAll('.lane .tag span')].map(e => e.textContent));
    check(tags[1] === 'Zoë' && tags[2] === '<b>x' && tags[0] === 'Player 1', 'the lanes show who is playing (' + tags.join(', ') + ')');
    const cols = await R(() => [...document.querySelectorAll('.lane')].map(e => e.style.getPropertyValue('--me')));
    check(new Set(cols).size === cols.length, 'every lane has its own colour (' + cols.join(' ') + ')');
  }
  // one phone holds: only its car pulls back
  await R(() => rrDebug.phones.heard(13, 'K Enter 1'));
  check(JSON.stringify(await modes()) === JSON.stringify(['ready', 'ready', 'pull', 'ready']), "a phone pulls back only its own car's spring");
  check((await told(13))?.mode === 'pull' && (await told(12))?.mode === 'ready', 'each phone hears about its own car');
  for (const n of [11, 12, 14]) await R(n => rrDebug.phones.heard(n, 'K Enter 1'), n);
  await wait(500);
  for (const n of [11, 12, 13, 14]) { await R(n => rrDebug.phones.heard(n, 'K Enter 0'), n); await wait(120); }
  await wait(300);
  check((await modes()).every(m => m === 'run'), 'everyone launches');
  // a phone steers: only its car moves sideways
  for (let i = 0; i < 8; i++) { await R(() => rrDebug.phones.heard(12, 'A -0.9')); await wait(100); }
  const us = await R(() => rrDebug.seats.map(s => s.S.u));
  check(Math.abs(us[1]) > .5 && Math.abs(us[0]) < .3 && Math.abs(us[2]) < .3 && Math.abs(us[3]) < .3, 'a phone steers only its own car (' + us.map(u => u.toFixed(1)).join(', ') + ')');
  const ghosts = await R(() => document.querySelectorAll('.lane .gh:not([hidden])').length);
  check(ghosts > 0, `the others' cars show as ghosts with their faces over them (${ghosts} faces)`);
  await pg.screenshot({ path: path.join(ROOT, `tools/out/party-${layout}-run.png`) });
  // a phone drops mid-run while holding left: it lets go, and its car leaves; a new phone waits for the next round
  await R(() => { rrDebug.phones.heard(14, 'K ArrowLeft 1'); rrDebug.phones.gone(14); rrDebug.phones.gone(14); });
  check((await R(() => rrDebug.seats.length)) === 3, "a phone that drops takes its car with it (and dropping twice doesn't break anything)");
  await R(() => rrDebug.phones.open(16));
  check((await modes()).at(-1) === 'wait', 'a phone that joins mid-run waits for the next round');
  // the round ends only when every car has stopped
  // (read in one go, between two frames: a car that stops in between would end the round and change the screen)
  const midRound = () => R(() => { const m = rrDebug.seats.map(s => s.S.mode); if (!(m[0] === 'end' && m.slice(1).some(x => x !== 'end' && x !== 'wait'))) return { m };
    rrDebug.action(); return { m, after: rrDebug.seats[0].S.mode, wait: document.body.classList.contains('waitCars'), card: getComputedStyle(document.getElementById('end')).visibility, fin: !document.querySelector('.lane .fin').hidden }; });
  for (let i = 0; i < 90; i++) { const r = await midRound(), m = r.m; if ('after' in r) { check(r.after === 'end', "OK on the end card waits while other cars still drive");
      const mid = { wait: r.wait, card: r.card, fin: r.fin };
      check(mid.wait && mid.card === 'hidden' && mid.fin, `while others still drive, the big card stays out of the way and the lane shows its own finish (${JSON.stringify(mid)})`);
      await pg.screenshot({ path: path.join(ROOT, `tools/out/party-${layout}-waiting.png`) });
      break; } if (!m.some(x => ['run', 'stop', 'pull'].includes(x))) break; await wait(500); }
  for (let i = 0; i < 90 && (await modes()).some(x => ['run', 'stop', 'pull'].includes(x)); i++) await wait(500);
  if (layout === 'lanes') {
    const g = await R(() => { const S = rrDebug.seats; return { own: S[1].result?.earned, kept: JSON.parse(localStorage.getItem('rr-person-2'))?.coins, tv: rrDebug.save.coins, shared: S.filter(s => s.key === 'rr-save' && s.result).reduce((n, s) => n + s.result.earned, 0) }; });
    check(g.own > 0 && g.kept === g.own && g.tv === coins0 + g.shared, `each garage gets its own player's coins (own ${g.own}, kept ${g.kept}; TV game +${g.tv - coins0} of ${g.shared})`);
  }
  const card = await R(() => ({ title: document.getElementById('endTitle').textContent, rows: document.querySelectorAll('#endParty li').length }));
  if (layout === 'lanes') check(await R(() => !document.querySelector('#endParty b b') && /<b>x/.test(document.getElementById('endParty').textContent)), "a name is shown as typed, never as page code");
  check(!(await R(() => document.body.classList.contains('waitCars'))), 'once every car has stopped, the big card shows everyone');
  check(card.title === 'Round over!' && card.rows === 3, `the end card lists everyone who drove (${card.title}, ${card.rows} rows)`);
  await pg.screenshot({ path: path.join(ROOT, `tools/out/party-${layout}-end.png`) });
  await wait(1000); await R(() => rrDebug.action()); await wait(300);
  const next = await modes();
  check(next.slice(1).every(m => m === (next[0] === 'ready' ? 'ready' : 'wait')), 'the next round brings everyone along (' + next.join(', ') + ')');
  if (layout === 'lanes') {
    // shopping on the phone, from your own garage
    await R(() => { rrDebug.seats[1].bank.coins = 5000; });
    await R(() => rrDebug.phones.heard(12, 'F 2')); // (picking again: the phone is told again)
    const shop = (await told(12))?.shop;
    check(shop?.items?.length >= 3 && shop.items.find(i => i.k === 'launcher')?.can, 'the phone shows its own garage with what it can buy');
    await R(() => rrDebug.phones.heard(12, 'G launcher'));
    const after = await R(() => ({ lv: rrDebug.seats[1].bank.launcher, tv: rrDebug.save.launcher, kept: JSON.parse(localStorage.getItem('rr-person-2')).launcher }));
    check(after.lv === 1 && after.kept === 1 && (await told(12))?.shop?.coins < 5000, `a phone buys from its own garage (Launcher ${after.lv}, kept ${after.kept}, TV game ${after.tv})`);
    // a road this player hasn't reached: they borrow the TV game's car, and keep their own garage
    await R(() => { rrDebug.save.open = 2; rrDebug.setRoad(2); });
    const b = await R(() => { const s = rrDebug.seats[1]; return { borrow: s.borrow, same: s.car === rrDebug.seats[0].car, drive: s.drive === rrDebug.save, bank: s.bank !== rrDebug.save }; });
    check(b.borrow && b.same && b.drive && b.bank, "on a road they haven't reached, a player drives the TV game's car but keeps their own garage");
    await R(() => rrDebug.setRoad(0));
    check(await R(() => !rrDebug.seats[1].borrow && rrDebug.seats[1].drive === rrDebug.seats[1].bank && rrDebug.seats[1].bank.launcher === 1), 'back on their own road, they drive their own car again');
  }
  // everyone else leaves: one player, no split
  await R(() => { for (const n of [12, 13, 16]) rrDebug.phones.gone(n); });
  await wait(300);
  check((await R(() => rrDebug.seats.length)) === 1 && !(await R(() => document.body.classList.contains('split'))), 'with the others gone it is one player again, full screen');
  check(errors.length === 0, 'no page errors' + (errors.length ? ': ' + errors.slice(0, 3).join(' | ') : ''));
  await pg.close();
}
await b.close(); srv.close();
if (fails.length) { console.log(`\n${fails.length} failed`); process.exit(1); }
