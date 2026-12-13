// Couch Castle (working title), a prototype. A family hybrid-casual strategy game: dust bunnies march out from under the
// bed toward the couch castle; each player is a toy hero who walks the rug and bops them, and builds pillow towers on the
// pads. Between waves the castle grows: upgrades on real-time timers (one builder), a kitchen that bakes crumbs even
// while nobody plays, and helpers who cut a build's time (the "alliance help" of the genre, on one couch). Win five
// waves to take back a room, then the next room of the house opens (the map).
// The party kit (kit/README.md) as in Clunker Dash: phones join with the room code or QR (link.js), pick who they are,
// Teamwork or Rivals is picked before play, phones mirror the TV's screen and buzz.
'use strict';
const TV = !!window.rrTV || /[?&]tv\b/.test(location.search);
if (TV) document.body.classList.add('tv');
const $ = id => document.getElementById(id);
const clamp = (x, a, b) => x < a ? a : x > b ? b : x;
const now = () => Date.now();
const LINK_V = 1;
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const COARSE = matchMedia('(pointer: coarse)').matches && !TV;

// ---------- Save ----------
const SAVE_KEY = 'cc-save-1';
const fresh = () => ({ crumbs: 80, lv: { kitchen: 1, wall: 1, toys: 1, tower: 1 }, build: null, kitchenAt: now(), chapter: 0, wave: 1, towers: [], best: 0, mode: 'team', group: '', purses: {}, toysOf: {} });
let save; try { save = Object.assign(fresh(), JSON.parse(localStorage.getItem(SAVE_KEY)) || {}); } catch (e) { save = fresh(); }
const store = () => { try { localStorage.setItem(SAVE_KEY, JSON.stringify(save)); } catch (e) {} };
if (/[?&]fresh\b/.test(location.search)) { save = fresh(); store(); }

// ---------- Players ----------
const FAM = [['Dad', '👨'], ['Mom', '👩'], ['Ava', '👧'], ['Leo', '👦'], ['Gran', '👵'], ['Max', '🧑']];
const PCOL = ['#ff8a4c', '#46b8ff', '#7bd24a', '#d58cff'], PRGB = [[255, 138, 76], [70, 184, 255], [123, 210, 74], [213, 140, 255]];
const PSYM = ['●', '▲', '■', '◆']; // a shape for each colour, so players tell each other apart without colour
const HEROES = [
  { name: 'Sir Teddy', face: '🧸', range: 2.8, dmg: 3, rate: .55, splash: 1.6, power: 'Pillow Slam', what: 'Up close, bops a crowd' },
  { name: 'Archer Duck', face: '🦆', range: 7.5, dmg: 1.7, rate: .45, power: 'Feather Volley', what: 'Shoots from far away' },
  { name: 'Wizard Whiskers', face: '🐱', range: 5.2, dmg: 1.1, rate: .7, slow: 1, power: 'Freeze Purr', what: 'Slows them down' },
];
const POWER_CD = 9;
const seats = []; // { local, n (phone), m (family member, -1 for none), slot (colour and shape), hero, x, z, yaw, ax, ay, act, cd, pcd, bops, got }
const keyOf = s => s.local ? 'remote' : s.m >= 0 ? 'f' + s.m : 'p' + s.n;
const nameOf = s => s.m >= 0 ? FAM[s.m][0] : s.local ? 'Remote' : 'Player ' + (s.slot + 1);
const faceOf = s => s.m >= 0 ? FAM[s.m][1] : s.local ? '🎮' : '📱';
function newSeat(o) {
  const used = new Set(seats.map(s => s.slot)); let slot = 0; while (used.has(slot)) slot++;
  if (slot > 3) return null;
  const s = Object.assign({ local: false, n: 0, m: -1, slot, hero: slot % 3, x: 11, z: -3 + slot * 2, yaw: -Math.PI / 2, ax: 0, ay: 0, act: false, cd: 0, pcd: 0, bops: 0, got: 0, swing: 0, helped: '' }, o);
  seats.push(s); return s;
}
const local = newSeat({ local: true });

// Teamwork (default): one crumb pot, the castle and its upgrades shared, and a team total. Rivals: each player's own
// crumbs (and own Toy Box level for their hero); the castle is still everyone's, and the most bops wins the wave.
const team = () => save.mode !== 'rivals' || seats.length < 2;
const purseOf = s => team() ? save.crumbs : (save.purses[keyOf(s)] ?? 40);
function addCrumbs(s, n) { if (team() || !s) save.crumbs += n; else save.purses[keyOf(s)] = purseOf(s) + n; }
function spend(s, n) { if (purseOf(s) < n) return false; addCrumbs(s, -n); return true; }
const toysLv = s => team() ? save.lv.toys : (save.toysOf[keyOf(s)] || 1);

// ---------- The castle's buildings ----------
const BUILD = {
  kitchen: { name: 'Kitchen', icon: '🍳', base: 40, what: lv => `Bakes ${rate(lv)} 🍪 a minute, even while you're away` },
  wall: { name: 'Pillow Wall', icon: '🛡️', base: 30, what: lv => `The castle takes ${wallMax(lv)} bumps` },
  toys: { name: 'Toy Box', icon: '🧸', base: 50, what: lv => `Heroes hit ${Math.round((1 + .3 * (lv - 1)) * 100)}% as hard` },
  tower: { name: 'Towers', icon: '🗼', base: 45, what: lv => `Towers hit ${Math.round((1 + .35 * (lv - 1)) * 100)}%, cost ${towerCost(lv)} 🍪` },
};
const MAX_LV = 8;
const rate = lv => 4 + 4 * lv;
const wallMax = lv => 20 + 10 * (lv - 1);
const towerCost = lv => Math.max(15, 30 - 3 * (lv - 1));
const costOf = (k, lv) => Math.round(BUILD[k].base * Math.pow(1.75, lv - 1));
const secsOf = lv => Math.round(6 * Math.pow(lv, 1.6)); // short for the prototype: 6 s, 18 s, 35 s, 55 s...
const lvOf = (k, s) => k === 'toys' && s && !team() ? toysLv(s) : save.lv[k];

// The kitchen bakes in real time, and while the game is closed (up to two hours).
let bakeAcc = 0;
(function away() {
  const ms = Math.min(now() - (save.kitchenAt || now()), 2 * 3600e3), got = Math.floor(rate(save.lv.kitchen) * ms / 60000);
  save.kitchenAt = now();
  if (got > 0) { save.crumbs += got; for (const k in save.purses) save.purses[k] += got; store(); setTimeout(() => pop(`The kitchen baked ${got} 🍪 while you were away`, 4), 600); }
})();

// ---------- Sound (a few blips, no files) ----------
let ac = null;
function beep(f, t = .08, type = 'square', v = .05) {
  try { ac = ac || new (window.AudioContext || window.webkitAudioContext)(); const o = ac.createOscillator(), g = ac.createGain(); o.type = type; o.frequency.value = f; g.gain.setValueAtTime(v, ac.currentTime); g.gain.exponentialRampToValueAtTime(.0001, ac.currentTime + t); o.connect(g).connect(ac.destination); o.start(); o.stop(ac.currentTime + t); } catch (e) {}
}
const SND = { bop: () => beep(660, .05, 'triangle', .04), build: () => { beep(520, .08); setTimeout(() => beep(780, .12), 80); }, power: () => beep(220, .25, 'sawtooth', .06), hurt: () => beep(140, .2, 'sawtooth', .07), win: () => [523, 659, 784, 1046].forEach((f, i) => setTimeout(() => beep(f, .14, 'triangle', .07), i * 110)), lose: () => [400, 300, 200].forEach((f, i) => setTimeout(() => beep(f, .2, 'sawtooth', .06), i * 150)), tick: () => beep(900, .03, 'square', .03) };

// ---------- Drawing ----------
const canvas = $('c');
const gfx = Gfx(canvas, { aa: !TV });
if (!gfx) document.body.innerHTML = '<p style="padding:40px">This needs WebGL.</p>';
gfx.sky([.95, .9, .82], [.95, .9, .82], 300, 500);
gfx.light({ dir: [-.3, .9, .45], sun: [.5, .48, .44], sky: [.62, .6, .62], ground: [.42, .38, .36] });
let roomMesh = null, roomCh = -1;
const M = {
  castle: gfx.upload(ccCastle()), tower: gfx.upload(ccTower(), true), bunny: gfx.upload(ccBunny(), true), sock: gfx.upload(ccSock(), true), king: gfx.upload(ccKing(), true),
  heroes: CC_HERO_MESH.map(f => gfx.upload(f(), true)), rings: PRGB.map(c => gfx.upload(ccRing(c), true)),
  shots: [gfx.upload(ccPillow([255, 248, 236]), true), gfx.upload(ccPillow([255, 214, 60]), true), gfx.upload(ccPillow([140, 230, 255]), true), gfx.upload(ccPillow([255, 220, 120]), true)],
  barBg: gfx.upload(ccUnit([60, 20, 30]), true), barFg: gfx.upload(ccUnit([123, 210, 74]), true), frost: gfx.upload(ccUnit([170, 230, 255]), true),
};
const mI = M4.place(M4.make(), 0, 0, 0), mT = M4.make();

// ---------- The path ----------
const SEG = []; let PATH_LEN = 0;
for (let i = 0; i + 1 < CC_PATH.length; i++) { const [ax, az] = CC_PATH[i], [bx, bz] = CC_PATH[i + 1], l = Math.hypot(bx - ax, bz - az); SEG.push({ ax, az, bx, bz, l, at: PATH_LEN }); PATH_LEN += l; }
function along(d, o) {
  let s = SEG[SEG.length - 1]; for (const q of SEG) if (d < q.at + q.l) { s = q; break; }
  const t = clamp((d - s.at) / s.l, 0, 1); o.x = s.ax + (s.bx - s.ax) * t; o.z = s.az + (s.bz - s.az) * t; o.yaw = Math.atan2(s.bx - s.ax, s.bz - s.az); return o;
}

// ---------- A wave ----------
const KINDS = { bunny: { hp: 4, speed: 2.4, crumbs: 2, dmg: 1, size: 1 }, sock: { hp: 12, speed: 1.5, crumbs: 5, dmg: 2, size: 1 }, king: { hp: 150, speed: .75, crumbs: 60, dmg: 10, size: 1.6 } };
let enemies = [], shots = [], queue = [], spawnT = 0, wallHp = 0, waveT = 0, waveOver = false;
function waveList(n) {
  const L = []; const b = 5 + 3 * n, s = 2 * (n - 1);
  for (let i = 0; i < b + s; i++) L.push(i % 3 === 2 && L.filter(k => k === 'sock').length < s ? 'sock' : 'bunny');
  if (n === 5) L.splice(Math.floor(L.length / 2), 0, 'king');
  return L;
}
const hpScale = () => (1 + .15 * (save.wave - 1)) * Math.pow(1.7, save.chapter);
function startWave() {
  queue = waveList(save.wave); enemies = []; shots = []; spawnT = 1.2; waveT = 0; waveOver = false;
  wallHp = wallMax(save.lv.wall);
  seats.forEach((s, i) => { s.x = 11; s.z = -3 + i * 2; s.bops = 0; s.got = 0; s.pcd = 0; s.cd = 0; s.act = false; });
  setScreen('wave');
  pop(save.wave === 5 ? 'Here comes the Dust King! 👑' : `Wave ${save.wave}!`, 1.6);
}
function hurt(e, dmg, by) {
  if (e.hp <= 0) return;
  e.hp -= dmg; e.hitT = .15;
  if (e.hp > 0) return;
  const K = KINDS[e.k], who = by && by.tower ? seats.find(s => keyOf(s) === by.owner) || null : by;
  addCrumbs(who, K.crumbs); if (who) { who.bops++; who.got += K.crumbs; hapt(who, e.k === 'king' ? 'gold' : 'bop'); }
  SND.bop();
}
function nearest(x, z, r) { let best = null, bd = r * r; for (const e of enemies) { if (e.hp <= 0) continue; const d = (e.x - x) ** 2 + (e.z - z) ** 2; if (d < bd) { bd = d; best = e; } } return best; }
function padNear(s) { for (let i = 0; i < CC_PADS.length; i++) { const [x, z] = CC_PADS[i]; if ((s.x - x) ** 2 + (s.z - z) ** 2 < 2.4 * 2.4) return i; } return -1; }
const towerAt = i => save.towers.find(t => t.pad === i);
function act(s) {
  const p = padNear(s);
  if (p >= 0 && !towerAt(p)) {
    const c = towerCost(save.lv.tower);
    if (spend(s, c)) { save.towers.push({ pad: p, owner: keyOf(s), cd: 0 }); store(); pop(`${nameOf(s)} built a pillow tower`, 1.4); SND.build(); hapt(s, 'buy'); }
    else { pop(`A tower needs ${c} 🍪`, 1.2); hapt(s, 'no'); }
    return;
  }
  if (s.pcd > 0) return;
  const H = HEROES[s.hero], mult = 1 + .3 * (toysLv(s) - 1);
  s.pcd = POWER_CD; SND.power(); hapt(s, 'power');
  if (s.hero === 0) { for (const e of enemies) if ((e.x - s.x) ** 2 + (e.z - s.z) ** 2 < 4 * 4) { hurt(e, 8 * mult, s); e.d = Math.max(0, e.d - 2); } s.swing = .5; }
  if (s.hero === 1) { const L = enemies.filter(e => e.hp > 0).sort((a, b) => ((a.x - s.x) ** 2 + (a.z - s.z) ** 2) - ((b.x - s.x) ** 2 + (b.z - s.z) ** 2)).slice(0, 6); for (const e of L) shots.push({ x: s.x, y: 2, z: s.z, t: e, dmg: 4 * mult, by: s, m: 1, v: 22 }); }
  if (s.hero === 2) { for (const e of enemies) if ((e.x - s.x) ** 2 + (e.z - s.z) ** 2 < 6.5 * 6.5) { e.slowT = 3; e.slowK = .15; hurt(e, 2 * mult, s); } }
  pop(`${H.power}!`, .8);
}
function updateWave(dt) {
  waveT += dt;
  // spawning
  spawnT -= dt;
  if (queue.length && spawnT <= 0) { const k = queue.shift(), K = KINDS[k], hp = K.hp * hpScale(); enemies.push({ k, hp, max: hp, d: 0, x: CC_PATH[0][0], z: CC_PATH[0][1], yaw: 0, slowT: 0, slowK: 1, hitT: 0, bob: Math.random() * 6 }); spawnT = Math.max(.45, .9 - .05 * save.wave); }
  // the bunnies walk the runner
  for (const e of enemies) {
    if (e.hp <= 0) continue;
    e.slowT -= dt; e.hitT -= dt;
    const sp = KINDS[e.k].speed * (e.slowT > 0 ? e.slowK : 1);
    e.d += sp * dt; e.bob += dt * sp * 4; along(e.d, e);
    if (e.d >= PATH_LEN) { e.hp = 0; e.leaked = true; wallHp -= KINDS[e.k].dmg; SND.hurt(); for (const s of seats) hapt(s, 'castle'); }
  }
  for (const e of enemies) if (e.hp <= 0) { if (e.fade === undefined) e.fade = e.leaked ? 0 : .25; else e.fade -= dt; } // a bopped one shrinks away
  enemies = enemies.filter(e => e.hp > 0 || e.fade > 0);
  // heroes
  for (const s of seats) {
    let ax = s.ax, ay = s.ay;
    if (s.local) { ax = (keys.has('ArrowRight') ? 1 : 0) - (keys.has('ArrowLeft') ? 1 : 0) + touch.x; ay = (keys.has('ArrowUp') ? 1 : 0) - (keys.has('ArrowDown') ? 1 : 0) + touch.y; }
    const l = Math.hypot(ax, ay); if (l > 1) { ax /= l; ay /= l; }
    s.x = clamp(s.x + ax * 8 * dt, -20.5, 14); s.z = clamp(s.z - ay * 8 * dt, -11.5, 11.5);
    if (l > .15) s.yaw = Math.atan2(ax, -ay);
    s.cd -= dt; s.pcd -= dt; s.swing -= dt;
    if (s.act) { s.act = false; act(s); }
    const H = HEROES[s.hero], mult = 1 + .3 * (toysLv(s) - 1);
    if (s.cd <= 0) {
      const t = nearest(s.x, s.z, H.range);
      if (t) {
        s.cd = H.rate; if (l <= .15) s.yaw = Math.atan2(t.x - s.x, t.z - s.z);
        if (H.splash) { s.swing = .25; for (const e of enemies) if ((e.x - t.x) ** 2 + (e.z - t.z) ** 2 < H.splash * H.splash) hurt(e, H.dmg * mult, s); }
        else shots.push({ x: s.x, y: 2, z: s.z, t, dmg: H.dmg * mult, by: s, slow: H.slow, m: s.hero, v: 18 });
      }
    }
  }
  // pillow towers
  const tdmg = 2 * (1 + .35 * (save.lv.tower - 1));
  for (const w of save.towers) {
    w.cd = (w.cd || 0) - dt; if (w.cd > 0) continue;
    const [x, z] = CC_PADS[w.pad], t = nearest(x, z, 6.5);
    if (t) { w.cd = .9; shots.push({ x, y: 3.8, z, t, dmg: tdmg, by: { tower: 1, owner: w.owner }, m: 3, v: 16 }); }
  }
  // shots
  for (const p of shots) {
    const t = p.t, dx = t.x - p.x, dy = 1 - p.y, dz = t.z - p.z, l = Math.hypot(dx, dy, dz), step = p.v * dt;
    if (l <= step + .4) { if (t.hp > 0) { hurt(t, p.dmg, p.by); if (p.slow) { t.slowT = 1.5; t.slowK = Math.min(t.slowK, .5); } } p.done = true; continue; }
    if (t.hp <= 0) { p.done = true; continue; }
    p.x += dx / l * step; p.y += dy / l * step; p.z += dz / l * step; p.spin = (p.spin || 0) + dt * 12;
  }
  shots = shots.filter(p => !p.done);
  // the end
  if (wallHp <= 0 && !waveOver) { waveOver = true; endWave(false); }
  else if (!queue.length && !enemies.length && !waveOver) { waveOver = true; endWave(true); }
}
let lastRes = null;
function endWave(won) {
  const bonus = won ? 10 + 6 * save.wave : 0, n = save.wave, ch = save.chapter;
  if (won) { if (team()) save.crumbs += bonus; else for (const s of seats) addCrumbs(s, bonus); }
  const total = seats.reduce((a, s) => a + s.bops, 0), newBest = won && team() && total > save.best;
  if (newBest) save.best = total;
  let line = '';
  if (won && n === 5) { save.chapter++; save.wave = 1; line = `${CC_ROOMS[ch % 4].name} is ours! Next: the ${CC_ROOMS[save.chapter % 4].name} ${CC_ROOMS[save.chapter % 4].icon}`; }
  else if (won) { save.wave++; line = `+${bonus} 🍪 for the wave`; }
  else line = 'The dust bunnies got in! Build up and try again.';
  store();
  lastRes = { won, n, line, total, newBest };
  (won ? SND.win : SND.lose)();
  for (const s of seats) hapt(s, won ? 'finish' : 'crash');
  setScreen('res');
}

// ---------- Screens and the menus on them ----------
let screen = 'title', sel = 0;
const SCREENS = { title: $('title'), pick: $('pick'), base: $('base'), res: $('res') };
function setScreen(s) {
  screen = s; sel = s === 'base' ? 0 : s === 'pick' ? (save.mode === 'rivals' ? 1 : 0) : 0;
  document.body.dataset.s = s;
  for (const k in SCREENS) SCREENS[k].hidden = k !== s;
  hudShow();
  $('act').hidden = !(COARSE && s === 'wave');
  for (const s2 of seats) { s2.ax = s2.ay = 0; s2.act = false; }
  keys.clear(); touch.x = touch.y = 0;
  drawMenu(); tellPhones(true);
}
const groupSig = () => seats.map(keyOf).sort().join();
// what each screen offers, as cards: the TV shows them, every phone shows the same ones to tap
function cards(s = local) {
  if (screen === 'title') return [{ t: '▶ Play', go: 1 }];
  if (screen === 'res') return [{ t: 'Back to the castle', go: 1 }];
  if (screen === 'pick') return hhModes.list.map(m => ({ t: m.icon + ' ' + m.name, d: MODE_LINE[m.id], go: m.id === save.mode }));
  if (screen !== 'base') return [];
  const L = [], n = save.wave, room = CC_ROOMS[save.chapter % 4];
  const count = waveList(n).length;
  L.push({ t: `⚔️ Wave ${n} of 5`, d: n === 5 ? 'The Dust King comes!' : `${count} dust bunnies and socks`, p: 'Defend! ▶', go: 1, cls: 'go' });
  for (const k of ['kitchen', 'wall', 'toys', 'tower']) {
    const B = BUILD[k], lv = lvOf(k, s), b = save.build, c = costOf(k, lv);
    const mine = b && b.key === k && (k !== 'toys' || team() || b.for === keyOf(s));
    let p, cls = '';
    if (mine) { const left = Math.max(0, Math.ceil((b.ends - now()) / 1000)); p = `⏳ ${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}` + (team() && !b.helped.includes(keyOf(s)) ? ' · OK: help!' : ''); cls = 'busy'; }
    else if (lv >= MAX_LV) { p = 'Top level ★'; cls = 'no'; }
    else if (b) { p = 'The builder is busy'; cls = 'no'; }
    else if (purseOf(s) < c) { p = `Needs ${c} 🍪`; cls = 'no'; }
    else p = `⬆ ${c} 🍪 · ${secsOf(lv)} s`;
    L.push({ t: `${B.icon} ${B.name} <small>Lv ${lv}</small>`, d: B.what(lv), p, cls, bar: mine ? 1 - (b.ends - now()) / (b.total * 1000) : 0 });
  }
  const H = HEROES[s.hero];
  L.push({ t: `${H.face} ${H.name}`, d: `${H.what}. Power: ${H.power}`, p: (s.local ? 'Your' : nameOf(s) + "'s") + ' hero · OK: switch' });
  return L;
}
function actCard(s, i) {
  if (screen === 'title') return toBase();
  if (screen === 'res') return setScreen('base');
  if (screen === 'pick') { const m = hhModes.list[i]; if (!m) return; save.mode = m.id; save.group = groupSig(); store(); pop(m.icon + ' ' + m.name + '!', 1.2); for (const q of seats) hapt(q, 'buy'); return after ? (after(), after = null) : setScreen('base'); }
  if (screen !== 'base') return;
  if (i === 0) return needPick(startWave);
  if (i === 5) { s.hero = (s.hero + 1) % 3; SND.tick(); hapt(s, 'buy'); return refresh(); }
  const k = ['kitchen', 'wall', 'toys', 'tower'][i - 1]; if (!k) return;
  const b = save.build;
  if (b && b.key === k) { // help: everyone in the room can cut a build's time once (Teamwork)
    if (!team() || b.helped.includes(keyOf(s))) return;
    b.helped.push(keyOf(s)); b.ends = now() + (b.ends - now()) * .7; store(); SND.build(); hapt(s, 'buy'); pop(`${nameOf(s)} helped! ⏩`, 1.2); return refresh();
  }
  const lv = lvOf(k, s);
  if (b || lv >= MAX_LV) { hapt(s, 'no'); return; }
  if (!spend(s, costOf(k, lv))) { hapt(s, 'no'); pop(`Not enough crumbs`, 1); return; }
  const t = secsOf(lv); save.build = { key: k, ends: now() + t * 1000, total: t, helped: [], for: keyOf(s) }; store(); SND.build(); hapt(s, 'buy');
  refresh();
}
let after = null;
// Teamwork or Rivals is picked before playing with more than one player, and again when a new group sits down.
function needPick(then) { if (seats.length > 1 && save.group !== groupSig()) { after = then; setScreen('pick'); } else then(); }
function toBase() { needPick(() => setScreen('base')); }
function finishBuild() {
  const b = save.build; if (!b || now() < b.ends) return;
  if (b.key === 'toys' && !team()) save.toysOf[b.for] = (save.toysOf[b.for] || 1) + 1; else save.lv[b.key]++;
  save.build = null; store(); SND.win(); for (const s of seats) hapt(s, 'finish');
  pop(`${BUILD[b.key].icon} ${BUILD[b.key].name} is now Lv ${b.key === 'toys' && !team() ? save.toysOf[b.for] : save.lv[b.key]}!`, 2);
  refresh();
}
// the party kit's two ways to play, in this game's words
const MODE_LINE = { team: 'One castle, one crumb pot. Beat your team best!', rivals: 'Your own crumbs and Toy Box. Most bops wins!' };
let menuKey = '';
function drawMenu() {
  if (screen === 'base') {
    const L = cards(local), ch = save.chapter;
    $('map').innerHTML = CC_ROOMS.map((r, i) => `<span class="${i < ch ? 'done' : i === ch % 4 ? 'now' : ''}">${r.icon} ${r.name}${i < ch ? ' ✓' : ''}</span>`).join('<em>›</em>') + (ch >= 4 ? ` <span class="now">Round ${Math.floor(ch / 4) + 1}</span>` : '');
    $('purse').innerHTML = team() ? `🍪 ${save.crumbs} <small>${seats.length > 1 ? 'Teamwork · one pot' : ''}${save.best ? ' · team best ' + save.best + ' bops' : ''}</small>` : `<small>Rivals · </small>` + seats.map(s => `<span style="color:${PCOL[s.slot]}">${PSYM[s.slot]} ${esc(nameOf(s))} 🍪 ${purseOf(s)}</span>`).join(' ');
    const html = L.map((c, i) => `<div class="card ${c.cls || ''}${i === sel ? ' sel' : ''}" data-i="${i}"><div class="t">${c.t}</div><div class="d">${esc(c.d || '')}</div><div class="p">${esc(c.p || '')}</div>${c.bar ? `<div class="bar" style="width:100%;transform:scaleX(${clamp(c.bar, 0, 1).toFixed(3)})"></div>` : ''}</div>`).join('');
    if (html !== menuKey) { $('cards').innerHTML = html; menuKey = html; }
  } else menuKey = '';
  if (screen === 'pick') $('modes').innerHTML = hhModes.list.map((m, i) => `<div class="mode${i === sel ? ' sel' : ''}" data-i="${i}"><i>${m.icon}</i><b>${m.name}</b><span>${MODE_LINE[m.id]}</span></div>`).join('');
  if (screen === 'res' && lastRes) {
    const r = lastRes, top = Math.max(...seats.map(s => s.bops));
    $('resT').textContent = r.won ? `Wave ${r.n} cleared! 🎉` : 'Oh no! 🧹';
    $('resSub').textContent = r.line;
    $('resRows').innerHTML = seats.map(s => `<div class="row" style="--me:${PCOL[s.slot]}"><span class="sw">${PSYM[s.slot]}</span>${faceOf(s)} ${esc(nameOf(s))} · ${HEROES[s.hero].face}<b>${!team() && s.bops === top && top > 0 ? '👑 ' : ''}${s.bops} bops · +${s.got} 🍪</b></div>`).join('') +
      (team() && seats.length > 1 ? `<div class="row" style="--me:#ffc83d"><span class="sw">🤝</span>Team total<b>${r.total} bops${r.newBest ? ' · ★ team best!' : ' · best ' + save.best}</b></div>` : '');
  }
}
function refresh() { drawMenu(); tellPhones(true); }
$('cards').addEventListener('click', e => { const c = e.target.closest('.card'); if (c) { sel = +c.dataset.i; actCard(local, sel); drawMenu(); } });
$('modes').addEventListener('click', e => { const c = e.target.closest('.mode'); if (c) actCard(local, +c.dataset.i); });
$('playBtn').onclick = () => actCard(local, 0); $('resBtn').onclick = () => actCard(local, 0);

// ---------- Keys: the TV remote's D-pad, a keyboard ----------
const keys = new Set(), touch = { x: 0, y: 0, id: null, ox: 0, oy: 0 };
const KEYMAP = { ArrowLeft: 'ArrowLeft', ArrowRight: 'ArrowRight', ArrowUp: 'ArrowUp', ArrowDown: 'ArrowDown', a: 'ArrowLeft', d: 'ArrowRight', w: 'ArrowUp', s: 'ArrowDown', Enter: 'Enter', ' ': 'Enter', Escape: 'Back', Backspace: 'Back', GoBack: 'Back', BrowserBack: 'Back' };
addEventListener('keydown', e => {
  const k = KEYMAP[e.key] || (e.keyCode === 23 ? 'Enter' : e.keyCode === 4 ? 'Back' : null); if (!k) return;
  e.preventDefault(); if (e.repeat && screen === 'wave') return;
  press(local, k, true);
});
addEventListener('keyup', e => { const k = KEYMAP[e.key]; if (k) keys.delete(k); });
function press(s, k, down) {
  if (screen === 'wave') { if (k === 'Enter' && down) s.act = true; else if (s.local && k.startsWith('Arrow')) down ? keys.add(k) : keys.delete(k); return; }
  if (!down) return;
  if (k === 'Back') { if (screen === 'base') setScreen('title'); else if (screen === 'pick') setScreen('title'); return; }
  const n = cards(s).length, cols = screen === 'base' ? 3 : screen === 'pick' ? 2 : 1;
  if (k === 'Enter') { actCard(s, sel); return drawMenu(); }
  if (k === 'ArrowLeft') sel = Math.max(0, sel - 1);
  if (k === 'ArrowRight') sel = Math.min(n - 1, sel + 1);
  if (k === 'ArrowUp' && sel - cols >= 0) sel -= cols;
  if (k === 'ArrowDown' && sel + cols < n) sel += cols;
  SND.tick(); drawMenu(); tellPhones(true);
}
// Touch play (on this phone or tablet): drag anywhere on the left for the stick, the button on the right for the power.
const stick = $('stick');
canvas.addEventListener('pointerdown', e => { if (screen !== 'wave' || touch.id !== null) return; touch.id = e.pointerId; touch.ox = e.clientX; touch.oy = e.clientY; stick.hidden = false; stick.style.left = e.clientX + 'px'; stick.style.top = e.clientY + 'px'; });
addEventListener('pointermove', e => { if (e.pointerId !== touch.id) return; const r = innerHeight * .12, dx = (e.clientX - touch.ox) / r, dy = (e.clientY - touch.oy) / r, l = Math.max(1, Math.hypot(dx, dy)); touch.x = dx / l; touch.y = -dy / l; stick.firstElementChild.style.transform = `translate(${touch.x * 60}%,${-touch.y * 60}%)`; });
const untouch = e => { if (e.pointerId !== touch.id) return; touch.id = null; touch.x = touch.y = 0; stick.hidden = true; };
addEventListener('pointerup', untouch); addEventListener('pointercancel', untouch);
$('act').addEventListener('pointerdown', e => { e.stopPropagation(); local.act = true; });

// ---------- Phones (party kit) ----------
let host = null;
const roomCode = String(1000 + (crypto.getRandomValues(new Uint16Array(1))[0] % 9000));
const secret = (() => { let s = localStorage.getItem('cc-secret'); if (!s) { s = [...crypto.getRandomValues(new Uint8Array(20))].map(b => b.toString(16).padStart(2, '0')).join(''); try { localStorage.setItem('cc-secret', s); } catch (e) {} } return s; })();
const phones = new Map(); // phone number -> seat
function hapt(s, kind) { if (!s) return; if (s.n && host) host.send(s.n, 'H ' + kind); else if (s.local && COARSE && navigator.vibrate) try { navigator.vibrate(kind === 'bop' ? 12 : kind === 'castle' || kind === 'crash' ? [40, 30, 40] : 25); } catch (e) {} }
let toldAt = 0;
function tellPhones(now_) {
  if (!host || !phones.size) return;
  const t = performance.now(); if (!now_ && t - toldAt < 900) return; toldAt = t;
  for (const [n, s] of phones) {
    const c = cards(s).map(c => ({ t: c.t.replace(/<[^>]+>/g, ''), d: c.d || '', p: c.p || '', cls: c.cls || (c.go ? 'go' : '') }));
    host.send(n, JSON.stringify({ v: LINK_V, s: screen, sel: s === local ? -1 : sel, cards: c, me: s.m, name: nameOf(s), face: faceOf(s), color: PCOL[s.slot], sym: PSYM[s.slot], hero: HEROES[s.hero].name + ' ' + HEROES[s.hero].face, power: HEROES[s.hero].power, crumbs: purseOf(s), mode: hhModes.of(save.mode).name, wave: save.wave, room: CC_ROOMS[save.chapter % 4].name,
      fam: FAM.map(([name, face], i) => ({ name, face, taken: seats.some(q => q !== s && q.m === i) })) }));
  }
}
const phoneLink = {
  open: n => { const s = newSeat({ n }); if (!s) { pop('Four heroes is the most', 1.5); return; } phones.set(n, s); if (screen === 'wave') { s.x = 11; s.z = 0; } pop('A phone joined!', 1.2); refresh(); },
  heard: (n, t) => heard(phones.get(n), t),
  gone: n => { const s = phones.get(n); phones.delete(n); const i = seats.indexOf(s); if (i >= 0) seats.splice(i, 1); refresh(); },
};
if (window.hhHost && window.RTCPeerConnection && crypto.subtle) {
  hhHost({
    code: roomCode, secret, name: 'Couch Castle', address: () => window.rrApp?.address?.() || '',
    ...phoneLink,
  }).then(h => { host = h; }).catch(e => console.log('phones off: ' + e.message));
  window.rrCastInfo = () => host ? { secret, name: 'Couch Castle TV' } : null;
  const url = new URL('controller.html#' + roomCode, location.href).href;
  if (window.hhQr && location.protocol === 'https:') { const q = hhQr(url), svg = $('join').querySelector('svg'); svg.setAttribute('viewBox', `0 0 ${q.s} ${q.s}`); svg.firstElementChild.setAttribute('d', q.d); }
  else $('join').querySelector('svg').style.display = 'none';
  $('code').textContent = roomCode; $('join').hidden = false;
}
function heard(s, t) {
  if (!s) return;
  if (t.startsWith('A ')) { const x = parseFloat(t.slice(2)); if (Number.isFinite(x)) s.ax = clamp(x, -1, 1); return; }
  if (t.startsWith('Y ')) { const y = parseFloat(t.slice(2)); if (Number.isFinite(y)) s.ay = clamp(y, -1, 1); return; }
  if (t.startsWith('F ')) { const i = +t.slice(2); if (FAM[i] && !seats.some(q => q !== s && q.m === i)) { s.m = i; pop(`${FAM[i][1]} ${FAM[i][0]} is playing!`, 1.2); hapt(s, 'buy'); } return refresh(); }
  if (t.startsWith('M ')) { const i = +t.slice(2); if (Number.isInteger(i)) { if (screen !== 'base') sel = i; actCard(s, i); drawMenu(); tellPhones(true); } return; }
  const m = /^K (ArrowLeft|ArrowRight|ArrowUp|ArrowDown|Enter|Back) ([01])$/.exec(t);
  if (m) { if (screen === 'wave' && m[1] === 'Enter') { if (m[2] === '1') s.act = true; } else if (screen !== 'wave') press(s, m[1], m[2] === '1'); }
}

// ---------- Pop-up words ----------
let popT = 0;
function pop(text, secs = 1.2) { const p = $('pop'); p.textContent = text; p.classList.add('on'); popT = secs; hudShow(); }
// the HUD shows in a wave; on the other screens only its pop-up words show, while there are some
function hudShow() { const w = screen === 'wave'; $('hud').hidden = !w && popT <= 0; for (const c of $('hud').children) c.style.visibility = w || c.id === 'pop' ? '' : 'hidden'; }

// ---------- Frame ----------
const tags = [];
const shadowXYZ = new Float32Array(18 * 3 * 64), shadowK = new Float32Array(18 * 64);
let shown = {}, last = performance.now(), acc = 0, secT = 0, fpsN = 0, fpsT = 0;
function resize() { const r = Math.min(devicePixelRatio || 1, TV ? 1.5 : 2), w = Math.round(innerWidth * r), h = Math.round(innerHeight * r); if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; } }
function frame(t) {
  requestAnimationFrame(frame);
  const dt = Math.min(.1, (t - last) / 1000); last = t;
  if (screen === 'wave') { acc += dt; while (acc >= 1 / 60) { updateWave(1 / 60); acc -= 1 / 60; } }
  // timers in real time
  secT += dt;
  if (secT >= 1) {
    secT = 0; finishBuild();
    bakeAcc += rate(save.lv.kitchen) / 60; const got = Math.floor(bakeAcc);
    if (got) { bakeAcc -= got; save.crumbs += got; for (const k in save.purses) save.purses[k] += got; }
    save.kitchenAt = now(); store();
    if (screen === 'base') drawMenu(); tellPhones();
  }
  if (popT > 0) { popT -= dt; if (popT <= 0) { $('pop').classList.remove('on'); hudShow(); } }
  render(t / 1000);
  fpsN++; fpsT += dt; if (fpsT >= 5) { console.log('FPS ' + JSON.stringify({ fps: Math.round(fpsN / fpsT), s: screen, e: enemies.length })); fpsN = 0; fpsT = 0; }
}
function render(time) {
  resize();
  if (roomCh !== save.chapter) { if (roomMesh) roomMesh.free(); roomMesh = gfx.upload(ccRoom(save.chapter)); roomCh = save.chapter; }
  const W = canvas.width, H = canvas.height, aspect = W / H, k = Math.max(1, (16 / 9) / aspect);
  // in the menus the camera drifts slowly around the castle; in a wave it looks down on the whole rug
  let ex = 0, ey = 31 * k, ez = 23 * k, cx = 0, cy = 0, cz = -.5;
  if (screen !== 'wave') { const a = Math.sin(time * .15) * .25; ex = 14 + Math.sin(a) * 30; ez = Math.cos(a) * 30; ey = 18; cx = 12; cz = 0; cy = 2; }
  gfx.begin(W, H, ex, ey, ez, cx, cy, cz, .8);
  gfx.draw(roomMesh, mI); gfx.draw(M.castle, mI);
  let sn = 0;
  const shadow = (x, z, r) => { if (sn >= 64) return; const o = sn * 54, ko = sn * 18; for (let i = 0; i < 6; i++) { const a0 = i / 6 * Math.PI * 2, a1 = (i + 1) / 6 * Math.PI * 2; shadowXYZ.set([x, .16, z, x + Math.cos(a0) * r, .16, z + Math.sin(a0) * r, x + Math.cos(a1) * r, .16, z + Math.sin(a1) * r], o + i * 9); shadowK.set([.55, 1, 1], ko + i * 3); } sn++; };
  for (const w of save.towers) { const [x, z] = CC_PADS[w.pad]; gfx.draw(M.tower, M4.place(mT, x, .12, z, 0)); shadow(x, z, 1.6); }
  for (const e of enemies) {
    const K = KINDS[e.k], s = K.size * (e.hp <= 0 ? Math.max(0, e.fade / .25) : 1), hop = Math.abs(Math.sin(e.bob)) * .35 * (e.k === 'bunny' ? 1 : .3);
    if (e.hitT > 0) gfx.lit(1.9); else if (e.slowT > 0) gfx.lit(.75);
    gfx.draw(M[e.k], M4.place(mT, e.x, .1 + hop, e.z, e.yaw, 0, e.k === 'sock' ? Math.sin(e.bob) * .15 : 0, s, s, s));
    gfx.lit(1);
    shadow(e.x, e.z, .9 * K.size);
    if (e.hp > 0 && e.hp < e.max) {
      const y = (e.k === 'king' ? 6.2 : 3.2), f = e.hp / e.max, w = e.k === 'king' ? 4 : 1.8;
      gfx.draw(M.barBg, M4.place(mT, e.x - w / 2, y, e.z, 0, 0, 0, w, .32, .1)); gfx.draw(M.barFg, M4.place(mT, e.x - w / 2, y + .02, e.z + .06, 0, 0, 0, w * f, .28, .1));
    }
  }
  for (const s of seats) {
    if (screen !== 'wave') continue;
    gfx.draw(M.rings[s.slot], M4.place(mT, s.x, 0, s.z));
    const sw = s.swing > 0 ? Math.sin(s.swing * 12) * .4 : 0, step = Math.hypot(s.ax, s.ay) > .1 || (s.local && (keys.size || touch.id !== null)) ? Math.abs(Math.sin(time * 12)) * .2 : 0;
    gfx.draw(M.heroes[s.hero], M4.place(mT, s.x, .2 + step, s.z, s.yaw + sw, 0, 0, 1.15, 1.15, 1.15));
    shadow(s.x, s.z, 1);
  }
  for (const p of shots) gfx.draw(M.shots[p.m], M4.place(mT, p.x, p.y, p.z, p.spin || 0, (p.spin || 0) * .7));
  if (screen === 'wave') gfx.shadow(shadowXYZ, shadowK, sn * 18, mI);
  gfx.end();
  // HUD: hero tags, crumbs, the castle's health
  if (screen === 'wave') {
    seats.forEach((s, i) => {
      let el = tags[i]; if (!el) { el = tags[i] = document.createElement('div'); el.className = 'tag'; el.innerHTML = '<i></i><b></b><u>⚡</u>'; document.body.append(el); }
      const key = s.slot + faceOf(s) + nameOf(s);
      if (el.dataset.k !== key) { el.dataset.k = key; el.style.setProperty('--me', PCOL[s.slot]); el.firstChild.textContent = PSYM[s.slot] + faceOf(s); el.children[1].textContent = nameOf(s); }
      const ready = s.pcd <= 0; if (el.lastChild.classList.contains('ready') !== ready) el.lastChild.classList.toggle('ready', ready);
      const at = gfx.project(s.x, 4.8, s.z); el.hidden = !at;
      if (at) el.style.transform = `translate(calc(${((at[0] + 1) / 2 * innerWidth).toFixed(0)}px - 50%),calc(${((1 - at[1]) / 2 * innerHeight).toFixed(0)}px - 100%))`;
    });
    const cr = team() ? save.crumbs : purseOf(local); if (shown.cr !== cr) { shown.cr = cr; $('crumbN').textContent = cr; $('crumbWho').textContent = team() ? 'crumbs' : 'your crumbs (Remote)'; }
    const wf = clamp(wallHp / wallMax(save.lv.wall), 0, 1); if (shown.wf !== wf) { shown.wf = wf; $('wallFill').style.transform = `scaleX(${wf})`; }
    const wn = `${CC_ROOMS[save.chapter % 4].icon} ${CC_ROOMS[save.chapter % 4].name} · Wave ${save.wave}/5 · ${queue.length + enemies.filter(e => e.hp > 0).length} left`; if (shown.wn !== wn) { shown.wn = wn; $('waveName').textContent = wn; }
    const p = padNear(local), h = p >= 0 && !towerAt(p) ? `OK: build a pillow tower (${towerCost(save.lv.tower)} 🍪)` : local.pcd > 0 ? `${HEROES[local.hero].power} in ${Math.ceil(local.pcd)} s` : `OK: ${HEROES[local.hero].power}!`;
    if (shown.h !== h) { shown.h = h; $('hint').textContent = (COARSE ? h.replace('OK: ', '') : h); }
  }
  for (let i = 0; i < tags.length; i++) if (tags[i]) tags[i].hidden = screen !== 'wave' || i >= seats.length || tags[i].hidden;
}
// a test hook for the browser check: tools can read the state and fast-forward
window.ccDebug = { get save() { return save; }, get seats() { return seats; }, get enemies() { return enemies; }, get screen() { return screen; }, startWave, actCard, step: n => { for (let i = 0; i < n; i++) updateWave(1 / 60); }, heard, phones, phoneLink, fakeHost: () => { const out = []; host = { send: (n, t) => out.push([n, t]) }; return out; } };
setScreen('title');
requestAnimationFrame(frame);
