// The idle kit's phone controller (controller.html of each game): join the TV with its code, pick who you are, then the
// family's shared market (Teamwork) or your own (Rivals) to tap, exactly as the TV has it. It buzzes for what you do
// (Android; iPhones glow instead).
'use strict';
const $ = i => document.getElementById(i), B = window.VC, T = window.THEME, W = T.w;
for (const k in T.vars) document.body.style.setProperty('--' + k, T.vars[k]);
const store = (k, v) => { try { return v === undefined ? localStorage.getItem(T.id + '-c-' + k) : localStorage.setItem(T.id + '-c-' + k, v); } catch { return null; } };
const id = store('id') || (() => { const v = Array.from(crypto.getRandomValues(new Uint8Array(8)), b => b.toString(36).padStart(2, '0')).join('').slice(0, 14).replace(/[^a-z0-9]/g, 'x'); store('id', v); return v; })();
let tv = null; try { tv = JSON.parse(store('tv')); } catch {}
let ws = null, typed = '', tries = 0, retry = 0, last = null;
const screen = which => { for (const s of ['connect', 'who', 'playing']) $(s).hidden = s !== which; };

// ---- the code keypad ----
for (const k of ['1', '2', '3', '4', '5', '6', '7', '8', '9', '', '0', '⌫']) { const b = document.createElement('button'); b.textContent = k; if (!k) b.style.visibility = 'hidden'; $('keys').append(b); }
$('keys').addEventListener('pointerdown', e => { const b = e.target.closest('button'); if (!b) return; buzz([8]); const k = b.textContent; typed = k === '⌫' ? typed.slice(0, -1) : (typed + k).slice(0, 4); showTyped(); if (typed.length === 4 && k !== '⌫') dial(typed, true); });
function showTyped() { [...$('digits').children].forEach((b, i) => b.textContent = typed[i] || ''); }
function showConnect(note) { screen('connect'); $('note').textContent = note || ''; $('saved').hidden = !tv; if (tv) $('saved').textContent = '📺 Connect to ' + tv.name; }
$('saved').onclick = () => tv && dial(tv.secret, false);

// ---- the link ----
function dial(words, isCode) {
  clearTimeout(retry); if (ws) { ws.onclose = null; ws.close(); }
  $('note').textContent = 'Connecting…';
  ws = hhDial(words, id, s => { if (s && s.secret) { tv = { secret: s.secret, name: s.name || 'TV' }; store('tv', JSON.stringify(tv)); } });
  const me = ws;
  ws.onopen = () => { tries = 0; typed = ''; showTyped(); history.replaceState(null, '', location.pathname); buzz([30]); screen('who'); };
  ws.onmessage = e => { if (e.data.startsWith('P ')) return; if (e.data.startsWith('H ')) return feel(e.data.slice(2)); try { show(JSON.parse(e.data)); } catch {} };
  ws.onclose = () => {
    ws = null;
    const why = { start: "Can't reach the pairing service. Is this phone online?", relay: 'No TV answered that code. Is ' + T.name + ' open on the TV?', answered: "The TV answered, but the link didn't connect. Try again." }[me.stage] || "Couldn't find that TV. Check the code.";
    if (isCode && !last) { typed = ''; showTyped(); return showConnect(why); }
    if (tv && tries < 8) { tries++; retry = setTimeout(() => dial(tv.secret, false), Math.min(8000, 800 * tries)); $('note').textContent = 'Reconnecting…'; }
    else { last = null; showConnect(why); }
  };
}
const send = t => ws && ws.readyState === 1 && ws.send(t);

// ---- what the TV says ----
const ui = VCUI.build($('game'), (kind, i) => {
  if (kind === 'tap') { send('T ' + i); buzz([6]); const b = ui.cards[i].sell; b.classList.add('press'); setTimeout(() => b.classList.remove('press'), 90); }
  else if (kind === 'help') $('help').hidden = false; else if (kind === 'helpClose') $('help').hidden = true;
  else if (kind === 'buy') send('B ' + i); else if (kind === 'hire') send('R ' + i); else if (kind === 'amount') send('X');
  else if (kind === 'town') { if (last && last.b && last.b.gain >= 1) { $('confirmGain').textContent = '+' + B.count(last.b.gain) + ' ' + W.starIcon; $('confirm').hidden = false; } else buzz([8, 30, 8]); }
});
$('townYes').onclick = () => { $('confirm').hidden = true; send('Z'); };
$('townNo').onclick = () => { $('confirm').hidden = true; };
$('modeBtn').onclick = () => send('W');
function show(o) {
  last = o;
  // who's playing: pick, until this phone is someone
  if (o.me < 0) {
    $('fam').innerHTML = o.fam.map((f, m) => `<button data-m="${m}" style="--me:${f.color}" ${f.taken ? 'disabled' : ''}><i>${f.face}</i>${f.name}${f.taken ? '<small>playing</small>' : ''}</button>`).join('');
    const mine = +store('me'); // the same person as last time, if they're free
    if (Number.isInteger(mine) && o.fam[mine] && !o.fam[mine].taken && !show.auto) { show.auto = true; send('F ' + mine); }
    screen('who'); return;
  }
  screen('playing');
  const f = o.fam[o.me]; $('meName').innerHTML = `<i>${f.face}</i>${f.name}`;
  const md = o.modes.find(m => m.id === o.play) || o.modes[0]; $('modeBtn').textContent = md.icon + ' ' + md.name;
  document.body.classList.toggle('crowned', !!o.crown);
  $('pick').hidden = !o.pick;
  if (o.pick) $('modes').innerHTML = o.modes.map(m => `<button data-mode="${m.id}" class="${m.id === o.play ? 'on' : ''}"><i>${m.icon}</i><b>${m.name}</b><span>${m.line}</span></button>`).join('');
  if (o.b) { ui.update(o.b); fitNow(); }
}
$('fam').addEventListener('click', e => { const b = e.target.closest('button'); if (!b || b.disabled) return; store('me', b.dataset.m); send('F ' + b.dataset.m); buzz([20]); });
$('modes').addEventListener('click', e => { const b = e.target.closest('button'); if (b) { send('M ' + b.dataset.mode); buzz([20]); } });

// ---- buzzes: the TV says what happened, the phone says it how (and glows: iPhones can't vibrate from a page) ----
function buzz(p) { if (navigator.vibrate && !document.hidden) try { navigator.vibrate(p); } catch {} }
const FEEL = { sell: [[14], ''], buy: [[20, 40, 40], '#7ae86a'], gold: [[25, 40, 25, 40, 60], '#ffc83d'], finish: [[60, 50, 60, 50, 180], '#ffc83d'], no: [[8, 40, 8], '#ff5a4a'] };
function feel(k) {
  const f = FEEL[k]; if (!f) return; buzz(f[0]);
  if (f[1]) { document.body.style.setProperty('--fx', f[1]); document.body.classList.remove('fx'); void document.body.offsetWidth; document.body.classList.add('fx'); }
}

// ---- fit, and the bars every frame ----
let fitted = false;
function fitNow() { if (fitted) return; fitted = true; const b = document.body, app = $('app'); b.style.removeProperty('--u'); const base = parseFloat(getComputedStyle(b).getPropertyValue('--u')) || 1; for (let u = base; u > base * .5 && (app.scrollHeight > app.clientHeight + 1 || [...document.querySelectorAll('.card')].some(c => c.scrollHeight > c.clientHeight + 2)); ) b.style.setProperty('--u', (u *= .96) + 'px'); }
addEventListener('resize', () => { fitted = false; fitNow(); });
(function frame(now) { requestAnimationFrame(frame); ui.bars(now); })(performance.now());

// ---- start: the code in the link (the TV's QR), else the TV from last time, else the keypad ----
const code = location.hash.slice(1);
if (/^\d{4}$/.test(code)) { typed = code; showTyped(); showConnect(); dial(code, true); }
else if (tv) { showConnect(); dial(tv.secret, false); }
else showConnect();
setInterval(() => send('P ' + Date.now()), 2000); // keep the link alive
