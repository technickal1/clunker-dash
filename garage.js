// Clunker Dash's garage: the screen between runs with the upgrade cards (Launcher, Car, Coins, and the extras such as
// the Glider, locked until earned on the road) and Go.
// game.js makes one with RRGarage({...}) and hands it the remote's keys while it is open. Prices come from economy.js.
// Remote: Left and Right pick a card, OK buys, Down goes to Go, Up comes back. Touch: tap a card to buy, tap Go.
'use strict';
function RRGarage(o) {
  // o: save, store(), pop(text, kind), speed(m/s) -> '41 mph', carName(tier), onBuy(result), onGo(), onBack()
  const E = RREcon, $ = id => document.getElementById(id);
  const root = $('garage'), cardsEl = $('cards'), goBtn = $('garageGo');
  const CARDS = [
    { kind: 'launcher', name: 'Launcher' },
    { kind: 'car', name: 'Car' },
    { kind: 'income', name: 'Coins' },
    ...Object.keys(E.EXTRAS).map(k => ({ kind: k, name: E.EXTRAS[k].name, extra: true })),
  ];
  for (const c of CARDS) {
    const el = document.createElement('div');
    el.className = 'up panel'; el.dataset.kind = c.kind;
    el.innerHTML = `<div class="upBand"></div><div class="upHead"><b>${c.name}</b><span class="upLv"></span></div>
      <div class="upBar"><i></i></div><div class="upNow"></div><div class="upNext"></div><div class="upBuy"></div>`;
    c.el = el; c.q = s => el.querySelector(s);
    el.addEventListener('click', e => { e.stopPropagation(); at = CARDS.indexOf(c); focus(); ok(); });
    cardsEl.append(el);
  }
  goBtn.addEventListener('click', e => { e.stopPropagation(); at = CARDS.length; focus(); ok(); });
  root.addEventListener('click', e => e.stopPropagation());
  let at = 0, lastCard = 0, openedAt = 0;

  // What a card says about the level it is at and the next one.
  function describe(kind, s) {
    const lv = s[kind] | 0, now = E.stats(s), next = E.stats({ ...s, [kind]: lv + 1 }), max = lv >= E.MAX[kind];
    if (kind === 'launcher') return { now: 'Launch ' + o.speed(now.launch), next: max ? 'As strong as it gets' : 'Next ' + o.speed(next.launch) };
    if (kind in E.EXTRAS) {
      const of = E.EXTRAS[kind].parts, f = E.found(s, kind);
      if (!lv) return { now: 'Find its ' + of + ' parts on the road', next: f + ' of ' + of + ' found so far', gold: f > 0 };
      const secs = g => g.time.toFixed(1).replace(/\.0$/, '') + ' s';
      return { now: 'Glides ' + secs(now.glide), next: max ? 'As floaty as it gets' : 'Next ' + secs(next.glide) };
    }
    if (kind === 'income') return { now: '×' + fmt(now.income) + ' coins', next: max ? 'As rich as it gets' : 'Next ×' + fmt(next.income) };
    const left = E.CAR_EVERY - lv % E.CAR_EVERY;
    if (max) return { now: o.carName(now.tier), next: 'The last rebuild!' };
    if (left === 1) return { now: 'Top ' + o.speed(now.top), next: 'Next: rebuild into the ' + o.carName(now.tier + 1) + '!', gold: true };
    return { now: 'Top ' + o.speed(now.top), next: left + ' more to the ' + o.carName(now.tier + 1) };
  }
  const fmt = v => (Math.round(v * 100) / 100).toString();
  const coinsText = n => n >= 100000 ? Math.round(n / 1000) + 'k' : n.toLocaleString('en-US');
  const COIN = '<i class="coin"></i>';

  function show() {
    const s = o.save;
    $('garageCoins').innerHTML = COIN + coinsText(s.coins | 0);
    for (const c of CARDS) {
      const lv = s[c.kind] | 0, cost = E.price(c.kind, lv), d = describe(c.kind, s), can = s.coins >= cost;
      c.q('.upLv').textContent = c.extra && !lv ? '🔒' : 'Lv ' + lv;
      // the Car's bar fills towards its next rebuild; the others towards their last level
      const fill = c.kind === 'car' ? (lv >= E.MAX.car ? 1 : (lv % E.CAR_EVERY) / E.CAR_EVERY) : lv / E.MAX[c.kind];
      c.q('.upBar i').style.transform = `scaleX(${fill})`;
      c.q('.upBar').classList.toggle('pips', c.kind === 'car');
      c.q('.upNow').textContent = d.now;
      const n = c.q('.upNext'); n.textContent = d.next; n.classList.toggle('gold', !!d.gold);
      const b = c.q('.upBuy');
      const locked = !!c.extra && !lv;
      c.el.classList.toggle('locked', locked);
      b.innerHTML = locked ? 'Not found yet' : cost === Infinity ? 'All done' : can ? 'Buy &nbsp;' + COIN + ' ' + coinsText(cost) : 'Need ' + coinsText(cost - s.coins) + ' more';
      c.el.classList.toggle('can', can); c.el.classList.toggle('max', cost === Infinity && !locked);
    }
  }
  function focus() {
    CARDS.forEach((c, i) => c.el.classList.toggle('on', i === at));
    goBtn.classList.toggle('on', at === CARDS.length);
    if (at < CARDS.length) lastCard = at;
  }
  const affordable = () => CARDS.findIndex(c => E.canBuy(o.save, c.kind));
  // Start on Go, so a quick second OK never buys by accident; Up goes to the cheapest card that can be bought.
  function open() {
    const n = E.next(o.save);
    lastCard = n && !n.short ? CARDS.findIndex(c => c.kind === n.kind) : 0;
    at = CARDS.length;
    openedAt = performance.now();
    show(); focus();
  }
  function ok() {
    if (performance.now() - openedAt < 350) return; // an OK still bouncing from the last screen
    if (at === CARDS.length) { o.onGo(); return; }
    const c = CARDS[at], r = E.buy(o.save, c.kind);
    if (!r) { c.el.classList.remove('nope'); void c.el.offsetWidth; c.el.classList.add('nope'); return; }
    o.store();
    c.el.classList.remove('bought'); void c.el.offsetWidth; c.el.classList.add('bought');
    if (r.rebuilt >= 0) o.pop('Rebuilt: ' + o.carName(r.rebuilt) + '!', 'gold');
    else o.pop(c.name + ' Lv ' + r.level + '!', 'gold');
    o.onBuy(r);
    // can't buy this one again: move on to one that can be bought, or to Go
    if (!E.canBuy(o.save, c.kind)) { const a = affordable(); at = a >= 0 ? a : CARDS.length; }
    show(); focus();
  }
  function key(k) {
    const n = CARDS.length;
    if (k === 'Enter') ok();
    else if (k === 'Back') o.onBack();
    else if (k === 'ArrowLeft' || k === 'ArrowRight') { const step = k === 'ArrowRight' ? 1 : n - 1; at = at === n ? (k === 'ArrowRight' ? 0 : n - 1) : (at + step) % n; focus(); }
    else if (k === 'ArrowDown') { at = n; focus(); }
    else if (k === 'ArrowUp') { if (at === n) at = lastCard; focus(); }
  }
  return { open, show, key, ok };
}
