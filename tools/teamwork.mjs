// Teamwork and Rivals (the party kit's standard): with others playing, the TV and every phone ask how to play before
// the round; Teamwork shares the TV game's garage and adds up everyone's distance; Rivals is each person's own garage,
// and the phones always show the road the TV is on. Pretend phones, no network.
// node tools/teamwork.mjs  -> tools/out/teamwork-*.png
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
const srv = http.createServer((q, r) => { let p = decodeURIComponent(q.url.split('?')[0]); if (p.endsWith('/')) p += 'index.html'; const f = path.join(ROOT, p); if (!fs.existsSync(f)) { r.writeHead(404); return r.end(); } r.writeHead(200, { 'content-type': TYPES[path.extname(f)] || 'application/octet-stream' }); fs.createReadStream(f).pipe(r); }).listen(8772);
fs.mkdirSync(path.join(ROOT, 'tools/out'), { recursive: true });
const b = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const fails = [];
const check = (ok, what) => { console.log((ok ? 'ok   ' : 'FAIL ') + what); if (!ok) fails.push(what); };


const pg = await b.newPage({ viewport: { width: 1280, height: 720 } });
const errors = []; pg.on('pageerror', e => errors.push(e.message)); pg.on('console', m => { if (m.type() === 'error' && !/WebSocket|mqtt/i.test(m.text())) errors.push(m.text()); });
await pg.addInitScript(() => { window.rrTV = true; if (!sessionStorage.getItem('t')) { sessionStorage.setItem('t', 1); localStorage.clear(); localStorage.setItem('rr-save', JSON.stringify({ coins: 4000, road: 1, open: 1, perRoad: true, perRoadSeen: true, roads: [{ best: 900, time: 0, done: true }, { best: 0, time: 0, done: false }] })); } });
await pg.goto('http://localhost:8772/index.html');
await pg.waitForFunction('window.rrDebug', null, { timeout: 30000 });
const R = (f, a) => pg.evaluate(f, a), wait = ms => pg.waitForTimeout(ms);
const said = n => R(n => rrDebug.phones.sent(n).filter(t => t[0] === '{').map(t => JSON.parse(t)).filter(o => 'mode' in o).at(-1) || null, n);
const say = (n, t) => R(([n, t]) => rrDebug.phones.heard(n, t), [n, t]);
const modes = () => R(() => rrDebug.seats.map(s => s.S.mode));
await R(() => { const P = rrDebug.phones; P.fake(); P.open(11); P.open(12); });
await say(11, 'F 0'); await say(12, 'F 2'); await wait(200);
check((await R(() => rrDebug.S.mode)) === 'title', 'two phones join on the title');
await say(11, 'M i 0'); await wait(300); // Play, from the first phone
check((await R(() => rrDebug.S.mode)) === 'pick', 'Play with others asks how to play first');
const p12 = await said(12);
check(p12?.menu?.k === 'pick' && p12.menu.modes.map(m => m.name).join() === 'Teamwork,Rivals' && p12.menu.at === 0, 'every phone shows the same pick, Teamwork first');
await pg.screenshot({ path: path.join(ROOT, 'tools/out/teamwork-pick.png') });
await say(12, 'M i 0'); await wait(300); // the second phone picks Teamwork
check(['ready', 'garage'].includes(await R(() => rrDebug.S.mode)), 'any player can pick (' + await R(() => rrDebug.S.mode) + ')');
check(await R(() => rrDebug.seats[1].bank === rrDebug.save && rrDebug.seats[1].key === 'rr-save'), 'Teamwork: everyone plays the TV game (one garage, one coin pot)');
check((await said(12))?.play === 'Teamwork', 'the phones are told it is Teamwork');
// the shared garage: the other phone sees it and can buy
await R(() => rrDebug.setMode('garage')); await wait(400);
const g12 = await said(12);
check(g12?.menu?.k === 'garage' && g12.menu.road === 'Desert Canyon', "Teamwork: the other phones show the TV's garage, on the TV's road");
const c0 = await R(() => rrDebug.save.coins);
await say(12, 'M card 0'); await wait(300);
check((await R(() => rrDebug.save.coins)) < c0, 'Teamwork: any player can buy from the shared garage');
await say(12, 'M card ' + g12.menu.cards.length); await wait(300);
check((await R(() => rrDebug.S.mode)) === 'ready', "Teamwork: any player's Go starts the round");
check((await modes()).every(m => m === 'ready'), 'everyone gets ready (no second pick this round)');
// a round: both distances add up to the team's
for (const n of [11, 12]) await say(n, 'K Enter 1'); await wait(600);
for (const n of [11, 12]) { await say(n, 'K Enter 0'); await wait(100); }
for (let i = 0; i < 120 && (await modes()).some(m => m !== 'end'); i++) await wait(500);
await wait(300);
const end = await R(() => ({ t: document.getElementById('endTitle').textContent, m: rrDebug.seats.map(s => s.result?.m || 0), team: rrDebug.save.roads[1].team }));
const tot = Math.round(end.m.reduce((a, b) => a + b, 0) * 10) / 10;
check(/Team/.test(end.t) && Math.abs(end.team - tot) < .2, `Teamwork: the round ends with the team's distance and a team best (${end.t}; kept ${end.team} m)`);
await pg.screenshot({ path: path.join(ROOT, 'tools/out/teamwork-end.png') });
check((await said(12))?.menu?.k === 'end', 'Teamwork: the other phones get the result to tap Next on');
// Rivals, from Settings: own garages, and the phone shows the TV's road (not their own furthest)
await R(() => { rrDebug.setMode('title'); }); await wait(200);
await R(() => document.querySelector('#settings [data-do="play2"]').click()); await wait(300);
check(await R(() => JSON.parse(localStorage.getItem('rr-settings')).play === 'rivals' && rrDebug.seats[1].key === 'rr-person-2'), 'Rivals (from Settings): each person plays from their own garage');
const r12 = await said(12);
check(r12?.play === 'Rivals' && r12.shop?.road === 'Desert Canyon' && r12.shop.borrow && r12.shop.items.length === 0, "Rivals: a person who hasn't reached the TV's road sees that road, with nothing to buy there (" + r12?.shop?.road + ')');
check(!r12?.menu, "Rivals: the other phones don't work the TV's title");
check(!errors.length, 'no page errors' + (errors.length ? ': ' + errors.slice(0, 3).join(' | ') : ''));
await b.close(); srv.close();
if (fails.length) { console.log(fails.length + ' failed'); process.exit(1); } else console.log('all teamwork checks pass');
