// Vendor Cart (prototype): the TV, and "Play on this phone". One family market that grows from a single magnet cart to
// a robot shop. Tap a stall to make a sale, buy more carts, hire a vendor to sell by itself (they keep going while the
// game is closed), and move to a New Town for Market Stars that make everything pay more, for good.
// The party kit (clunker-dash/kit/README.md): phones join with the QR or the room code, pick who they are, and the
// family picks Teamwork (one shared market, the default) or Rivals (a market each, on their own phone).
'use strict';
const B = window.VC, T = window.THEME, W = T.w, $ = id => document.getElementById(id);
for (const k in T.vars) document.body.style.setProperty('--' + k, T.vars[k]);
const PLAY = /[?&]play\b/.test(location.search) || !!window.SOLO; // "Play on this phone": no TV panel, no phones
document.body.classList.add(PLAY ? 'play' : 'tv');
const SITE = location.href.replace(/[?#].*$/, '').replace(/index\.html$/, '');
const ls = (k, v) => { try { if (v === undefined) return JSON.parse(localStorage.getItem(k)); localStorage.setItem(k, JSON.stringify(v)); } catch {} return null; };
const settings = Object.assign({ play: 'team' }, ls(T.id + '-settings') || {});
const MODES = [ // the kit's two ways to play (link.js hhModes), in this game's words
  { id: 'team', name: 'Teamwork', icon: '🤝', line: T.modes.team },
  { id: 'rivals', name: 'Rivals', icon: '🏁', line: T.modes.rivals },
];
// Who's playing: each phone picks one (nobody twice; no two share a colour or a pattern)
const FAM = [['Mom', '👩', '#4aa3ff', 'Stripes'], ['Dad', '👨', '#ff5a5f', 'Dots'], ['Sis', '👧', '#ffc83d', 'Checks'], ['Bro', '👦', '#3ddc84', 'Zigzag'], ['Grandma', '👵', '#b47cff', 'Grid'], ['Grandpa', '👴', '#ff8a3d', 'Waves']]
  .map(([name, face, color, pattern]) => ({ name, face, color, pattern }));
const esc = t => String(t).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

// ---------- the markets ----------
const team = B.load(ls(T.id + '-team'));
const rivals = new Map(); // family index -> that player's own market (Rivals)
const rivalOf = m => { if (!rivals.has(m)) { const s = B.load(ls(T.id + '-rival-' + m)); B.away(s); rivals.set(m, s); } return rivals.get(m); };
function store() {
  const now = Date.now(); team.at = now; ls(T.id + '-team', team);
  for (const [m, s] of rivals) { s.at = now; ls(T.id + '-rival-' + m, s); }
}
setInterval(store, 5000);
addEventListener('pagehide', store);

// ---------- the screen ----------
const ui = VCUI.build($('game'), (kind, i, el) => act(null, kind, i, el));
$('game').querySelector('.top').insertAdjacentHTML('afterbegin', '<div class="logo">' + T.logo + '</div>');
$('game').querySelector('.top').insertAdjacentHTML('beforeend', '<button class="mode" data-nav data-act="mode">🤝 Teamwork</button>');
const modeBtn = $('game').querySelector('.mode');
if (PLAY) modeBtn.hidden = true;
// the page fits the screen it's on: what doesn't fit is drawn smaller, and nothing scrolls
const fit = () => {
  const b = document.body; b.style.removeProperty('--u');
  const base = parseFloat(getComputedStyle(b).getPropertyValue('--u')) || 1, app = $('app');
  for (let u = base; u > base * .5 && (app.scrollHeight > app.clientHeight + 1 || app.scrollWidth > app.clientWidth + 1 || [...document.querySelectorAll('.card')].some(c => c.scrollHeight > c.clientHeight + 2)); ) b.style.setProperty('--u', (u *= .96) + 'px');
};
addEventListener('resize', fit); if (document.fonts) document.fonts.ready.then(fit);

let toastT = 0;
function toast(t) { const e = $('toast'); e.textContent = t; e.classList.add('on'); clearTimeout(toastT); toastT = setTimeout(() => e.classList.remove('on'), 1800); }

// ---------- doing things (the remote, a tap here, or a phone) ----------
// who: null for this screen, or a phone's number. In Teamwork everyone works the family market; in Rivals a phone works
// its own (this screen shows the scores).
function marketOf(who) {
  if (PLAY || settings.play === 'team') return team;
  const m = who == null ? -1 : seats.get(who)?.m ?? -1; // Rivals: the remote only watches
  return m >= 0 ? rivalOf(m) : null;
}
const tapper = [];
function act(who, kind, i, el) {
  sfxWake();
  if (kind === 'mode') return openPick();
  if (kind === 'help') return overlay('help');
  if (kind === 'helpClose') { try { localStorage.setItem(T.id + '-seenHelp', '1'); } catch {} return overlay(null); }
  const s = marketOf(who); if (!s) return;
  if (kind === 'tap') { if (B.tap(s, i)) { tapper[i] = who; if (s === team) pressFx(i); } else if (who != null && !s.n[i]) hapt(who, 'no'); }
  else if (kind === 'buy') {
    const r = B.buy(s, i);
    if (!r) { if (who != null) hapt(who, 'no'); return refresh(); }
    if (who != null) hapt(who, r.milestone ? 'gold' : 'buy');
    if (s === team) { blip(r.milestone ? 880 : 520, .08); burst(i, r.milestone ? 14 : 3); if (r.milestone) toast('⚡ ' + B.STATIONS[i].name + ' ' + W.sell + ' twice as fast!'); else if (s.n[i] === r.k) toast(B.STATIONS[i].icon + ' ' + B.STATIONS[i].name + ' open!'); }
  }
  else if (kind === 'hire') {
    if (!B.hire(s, i)) { if (who != null) hapt(who, 'no'); return refresh(); }
    if (who != null) hapt(who, 'gold');
    if (s === team) { blip(660, .12); burst(i, 10); toast(B.STATIONS[i].helper.face + ' ' + B.STATIONS[i].helper.name + ' is ' + W.selling + ' for you!'); }
  }
  else if (kind === 'amount') B.cycleBuy(s);
  else if (kind === 'town') { if (who == null) return openTown(); doTown(s, who); }
  refresh();
}
function doTown(s, who) {
  const g = B.newTown(s); if (!g) { if (who != null) hapt(who, 'no'); return; }
  if (who != null) hapt(who, 'finish');
  if (s === team) { toast(W.starIcon + ' +' + B.count(g) + ' ' + W.stars + '! Everything pays ' + Math.round((B.mult(s) - 1) * 100) + '% more'); for (let i = 0; i < 6; i++) burst(i, 8); }
  store(); refresh();
}
function openTown() {
  const g = B.starsToGain(team);
  $('confirmWhy').textContent = g >= 1 ? W.prestigeWhy + ' The ' + W.stars + ' stay for good: each one makes everything pay 2% more.'
    : 'Earn ' + B.money(1e6) + ' in all to find your first ' + W.stars + '. You have ' + B.money(team.life) + '.';
  $('confirmGain').textContent = g >= 1 ? '+' + B.count(g) + ' ⭐' : '🔒';
  $('confirm').querySelector('[data-do=townYes]').hidden = g < 1;
  overlay('confirm');
}

// ---------- cards over the game ----------
let layer = null; // the open card's element, or null
function overlay(id) { for (const o of document.querySelectorAll('.over')) o.hidden = o.id !== id; layer = id ? $(id) : null; focusFirst(); refresh(); }
document.addEventListener('click', e => {
  const b = e.target.closest('[data-do]'); if (!b) return;
  const d = b.dataset.do;
  if (d === 'awayOk' || d === 'townNo') overlay(null);
  else if (d === 'townYes') { overlay(null); doTown(team, null); }
  else if (d.startsWith('mode:')) pickMode(d.slice(5));
});
let picked = false;
function openPick() {
  $('modes').innerHTML = MODES.map(m => `<button data-nav data-do="mode:${m.id}" class="${settings.play === m.id ? 'on' : ''}"><i>${m.icon}</i><b>${m.name}</b><span>${m.line}</span></button>`).join('');
  overlay('pick');
  const on = $('modes').querySelector('.on'); if (on) focusOn(on);
}
function pickMode(id) {
  if (!MODES.some(m => m.id === id)) return;
  settings.play = id; picked = true; ls(T.id + '-settings', settings);
  document.body.classList.toggle('rivals', id === 'rivals' && !PLAY);
  overlay(null); toast(id === 'team' ? '🤝 Teamwork: one family ' + W.market : '🏁 Rivals: a ' + W.market + ' each, on your own phone');
  for (const n of seats.keys()) hapt(n, 'buy');
  showJoin();
}
function showAway(r, why) {
  if (r.v <= 0 || r.sec < 20) return;
  $('awayWhy').textContent = why; $('awayCash').textContent = '+' + B.money(r.v); overlay('away');
}

// ---------- the remote: move between buttons with the D-pad, OK presses ----------
let cur = null;
const navs = () => [...(layer || document).querySelectorAll('[data-nav]')].filter(e => !e.closest('[hidden]') && e.offsetParent !== null && (layer || !e.closest('.over')));
function focusOn(e) { if (cur) cur.classList.remove('focus'); cur = e; if (e) { e.classList.add('focus'); e.focus({ preventScroll: true }); } }
function focusFirst() { const all = navs(); focusOn(all.includes(cur) ? cur : all.find(e => e.classList.contains('sell')) || all[0] || null); }
function move(dx, dy) {
  const all = navs(); if (!all.includes(cur)) return focusFirst();
  const a = cur.getBoundingClientRect(), ax = a.left + a.width / 2, ay = a.top + a.height / 2;
  let best = null, bs = Infinity;
  for (const e of all) {
    if (e === cur) continue;
    // along: how far in that direction (edge to edge); side: the gap across it (0 when they line up)
    const r = e.getBoundingClientRect(), along = dx > 0 ? r.left - a.right : dx < 0 ? a.left - r.right : dy > 0 ? r.top - a.bottom : a.top - r.bottom;
    const side = dx ? Math.max(0, r.top - a.bottom, a.top - r.bottom) : Math.max(0, r.left - a.right, a.left - r.right);
    if (along < -8 || ((r.left + r.right) / 2 - ax) * dx + ((r.top + r.bottom) / 2 - ay) * dy <= 4) continue;
    const sc = Math.max(0, along) + side * 3; if (sc < bs) { bs = sc; best = e; }
  }
  if (best) focusOn(best);
}
const KEYS = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
addEventListener('keydown', e => {
  sfxWake();
  if (KEYS[e.key]) { e.preventDefault(); move(...KEYS[e.key]); return; }
  if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); if (e.repeat && !cur?.classList.contains('sell')) return; if (!cur || !navs().includes(cur)) return focusFirst(); cur.classList.add('press'); setTimeout(() => cur && cur.classList.remove('press'), 90); cur.click(); return; }
  if (e.key === 'Escape' || e.key === 'Backspace' || e.key === 'GoBack') { if (layer && layer.id !== 'pick') { e.preventDefault(); overlay(null); } else if (layer && picked) { e.preventDefault(); overlay(null); } }
});

// ---------- the little pops: rising buns over a station when it bakes, drawn at half size (cheap on the TV) ----------
const fx = $('fx'), g = fx.getContext('2d'), parts = [];
const bun = (() => { // drawn once, by the theme (a coin, a pecan roll...)
  const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d');
  T.sprite(x);
  return c;
})();
function sizeFx() { fx.width = Math.ceil(innerWidth / 2); fx.height = Math.ceil(innerHeight / 2); }
sizeFx(); addEventListener('resize', sizeFx);
function burst(i, k) {
  if (document.body.classList.contains('rivals')) return;
  const r = ui.cards[i].sell.getBoundingClientRect(), cx = (r.left + r.width / 2) / 2, cy = (r.top + r.height / 2) / 2;
  for (let j = 0; j < k && parts.length < 70; j++) parts.push({ x: cx + (Math.random() - .5) * r.width * .3, y: cy, vx: (Math.random() - .5) * 60, vy: -60 - Math.random() * 90, t: 0, life: .9 + Math.random() * .5, s: (14 + Math.random() * 12) * r.width / 300 });
}
function pressFx(i) { const b = ui.cards[i].sell; b.classList.add('press'); setTimeout(() => b.classList.remove('press'), 90); }
const lastBurst = [];
function drawFx(dt) {
  if (!parts.length && !fx.dirty) return;
  g.clearRect(0, 0, fx.width, fx.height); fx.dirty = parts.length > 0;
  for (let j = parts.length - 1; j >= 0; j--) {
    const p = parts[j]; p.t += dt; if (p.t > p.life) { parts.splice(j, 1); continue; }
    p.x += p.vx * dt; p.y += p.vy * dt; p.vy += 40 * dt;
    g.globalAlpha = Math.min(1, (p.life - p.t) * 3); g.drawImage(bun, p.x - p.s, p.y - p.s, p.s * 2, p.s * 2);
  }
  g.globalAlpha = 1;
}

// ---------- sound: a soft blip, made here (no files) ----------
let ac = null, blipAt = 0;
function sfxWake() { if (!ac) try { ac = new (window.AudioContext || window.webkitAudioContext)(); } catch {} else if (ac.state === 'suspended') ac.resume(); }
function blip(f, len) {
  if (!ac || ac.state !== 'running') return; const t = ac.currentTime; if (t - blipAt < .06) return; blipAt = t;
  const o = ac.createOscillator(), v = ac.createGain(); o.type = 'sine'; o.frequency.setValueAtTime(f, t); o.frequency.exponentialRampToValueAtTime(f * 1.6, t + len);
  v.gain.setValueAtTime(.12, t); v.gain.exponentialRampToValueAtTime(.001, t + len + .05); o.connect(v).connect(ac.destination); o.start(t); o.stop(t + len + .06);
}

// ---------- phones (link.js): join, who's playing, the mode pick, the market to tap, and buzzes ----------
const seats = new Map(); // phone number -> { m: family index or -1 }
let host = null;
const roomCode = String(1000 + (crypto.getRandomValues(new Uint16Array(1))[0] % 9000));
const secret = (() => { let s = ls(T.id + '-secret'); if (!s) { s = [...crypto.getRandomValues(new Uint8Array(20))].map(b => b.toString(16).padStart(2, '0')).join(''); ls(T.id + '-secret', s); } return s; })();
const takenBy = m => [...seats.values()].some(s => s.m === m);
function hapt(n, kind) { if (host && n != null && seats.has(n)) host.send(n, 'H ' + kind); }
const lastSent = new Map();
function tellPhones(force) {
  if (!host || !seats.size) return;
  const fam = FAM.map((f, m) => ({ ...f, taken: takenBy(m) }));
  const pick = layer && layer.id === 'pick';
  const lead = leader();
  for (const [n, seat] of seats) {
    const s = marketOf(n), me = seat.m;
    const t = JSON.stringify({ v: 1, play: settings.play, pick, modes: MODES, me, fam: fam.map((f, m) => ({ ...f, taken: f.taken && m !== me })), b: s && me >= 0 ? VCUI.view(s) : null, crown: settings.play === 'rivals' && me >= 0 && me === lead });
    if (force || lastSent.get(n) !== t) { lastSent.set(n, t); host.send(n, t); }
  }
}
function heard(n, t) {
  const seat = seats.get(n); if (!seat) return;
  const [k, a] = t.split(' '), i = Math.max(0, Math.min(5, parseInt(a, 10) || 0));
  if (k === 'F') { const m = parseInt(a, 10); if (m >= 0 && m < FAM.length && !takenBy(m)) { seat.m = m; toast(FAM[m].face + ' ' + FAM[m].name + ' is playing'); hapt(n, 'buy'); if (!picked && !PLAY) openPick(); } showJoin(); }
  else if (seat.m < 0) return tellPhones(true);
  else if (k === 'M' && layer && layer.id === 'pick') pickMode(a);
  else if (k === 'O') { if (layer && layer.id === 'away') overlay(null); }
  else if (k === 'T') act(n, 'tap', i); else if (k === 'B') act(n, 'buy', i); else if (k === 'R') act(n, 'hire', i);
  else if (k === 'X') act(n, 'amount', 0); else if (k === 'Z') act(n, 'town', 0); else if (k === 'W') openPick();
  tellPhones();
}
function showJoin() {
  $('joinCode').innerHTML = [...roomCode].map(c => `<b>${c}</b>`).join('');
  if (window.hhQr) { const q = hhQr(SITE + 'controller.html#' + roomCode), svg = $('joinQr'); svg.setAttribute('viewBox', `0 0 ${q.s} ${q.s}`); svg.firstElementChild.setAttribute('d', q.d); }
  const who = [...seats.values()].filter(s => s.m >= 0).map(s => FAM[s.m]);
  $('who').innerHTML = who.map(f => `<li style="--me:${f.color}"><i>${f.face}</i><span>${esc(f.name)}</span><b class="pat-${f.pattern}" style="background:${f.color};width:1.2em;height:1.2em;border-radius:50%"></b></li>`).join('');
  $('joinHint').textContent = seats.size ? (settings.play === 'team' ? '🤝 Teamwork' : '🏁 Rivals') + ' · ' + seats.size + (seats.size > 1 ? ' phones' : ' phone') : 'Scan, or open the controller and type the code';
}
const link = {
  open: n => { seats.set(n, { m: -1 }); showJoin(); tellPhones(true); toast('📱 Phone connected'); },
  heard: (n, t) => heard(n, t),
  gone: n => { const s = seats.get(n); seats.delete(n); lastSent.delete(n); if (s && s.m >= 0) toast(FAM[s.m].name + ' left'); if (!seats.size) picked = false; showJoin(); },
};
if (!PLAY && window.hhHost && window.RTCPeerConnection && crypto.subtle) {
  hhHost({ code: roomCode, secret, name: T.name + ' TV', address: () => '', ...link }).then(h => { host = h; }).catch(e => console.log('phones off: ' + e.message));
}
showJoin();

// ---------- Rivals on the TV: a column per player ----------
let rivalsKey = '';
const leader = () => { let best = -1, bw = -1; for (const s of seats.values()) if (s.m >= 0) { const w = B.worth(rivalOf(s.m)); if (w > bw) { bw = w; best = s.m; } } return best; };
function drawRivals() {
  const box = $('rivals'), ms = [...new Set([...seats.values()].map(s => s.m).filter(m => m >= 0))].sort();
  const key = ms.join();
  if (key !== rivalsKey) {
    rivalsKey = key;
    box.innerHTML = ms.length ? ms.map(m => { const f = FAM[m]; return `<div class="rival" data-m="${m}" style="--me:${f.color}"><h3><i>${f.face}</i>${esc(f.name)}</h3><div class="rc"></div><div class="rr"></div><ul>${B.STATIONS.map(t => `<li><span>${t.icon}</span><b></b><div class="bar"><i></i></div></li>`).join('')}</ul></div>`; }).join('')
      : '<div class="rivalsEmpty">🏁 Rivals: everyone grows their own ' + W.market + ' on their phone.<br>Scan the code to join!</div>';
  }
  const lead = leader();
  for (const el of box.querySelectorAll('.rival')) {
    const m = +el.dataset.m, s = rivalOf(m), lis = el.querySelectorAll('li');
    el.classList.toggle('win', ms.length > 1 && m === lead);
    el.querySelector('.rc').textContent = B.money(s.cash);
    el.querySelector('.rr').textContent = B.money(B.rate(s)) + ' a second · ' + W.starIcon + ' ' + B.count(s.stars);
    lis.forEach((li, i) => { li.querySelector('b').textContent = s.n[i] ? B.count(s.n[i]) : '🔒'; li.querySelector('i').style.transform = 'scaleX(' + (s.n[i] ? Math.min(1, s.prog[i] / B.timeOf(s, i)) : 0).toFixed(2) + ')'; });
  }
}

// ---------- the loop ----------
let last = performance.now(), viewAt = 0, phoneAt = 0;
const done = [];
function refresh() {
  ui.update(VCUI.view(team));
  const md = MODES.find(m => m.id === settings.play); modeBtn.textContent = md.icon + ' ' + md.name;
  viewAt = performance.now(); tellPhones();
}
function frame(now) {
  requestAnimationFrame(frame);
  let dt = (now - last) / 1000; last = now;
  if (dt > 1) { // the page was asleep: count it as time away (helpers only)
    const r = B.away(team); team.at = Date.now();
    showAway(r, W.away);
    dt = 0;
  }
  dt = Math.min(dt, .25);
  B.tick(team, dt, done);
  for (const i of done) {
    const tapped = tapper[i] !== undefined; if (tapped && tapper[i] != null) hapt(tapper[i], 'sell'); delete tapper[i];
    if (!document.body.classList.contains('rivals') && now - (lastBurst[i] || 0) > 280) { lastBurst[i] = now; burst(i, tapped ? 4 : 1); if (tapped) blip(400 + i * 60, .06); }
  }
  team.at = Date.now();
  for (const seat of seats.values()) if (seat.m >= 0) {
    const s = rivalOf(seat.m); B.tick(s, dt, done); s.at = Date.now();
  }
  if (now - viewAt > 125) refresh();
  if (document.body.classList.contains('rivals') && now - phoneAt > 250) { phoneAt = now; drawRivals(); }
  ui.bars(now);
  drawFx(dt);
}
document.body.classList.toggle('rivals', settings.play === 'rivals' && !PLAY);
if (PLAY) settings.play = 'team';
refresh(); fit(); setTimeout(fit, 300);
showAway(B.away(team), W.away + ' while you were away');
try { if (!localStorage.getItem(T.id + '-seenHelp') && !layer) overlay('help'); } catch {}
focusFirst();
requestAnimationFrame(frame);

// tests: pretend phones and a fast clock (tools/bun.mjs)
window.vcDebug = { B, team, seats, link, settings, act, rivalOf, layer: () => layer && layer.id, sent: [], fakeHost() { const sent = this.sent; host = { send: (n, t) => sent.push([n, t]) }; } };
