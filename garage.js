// Clunker Dash's garage: the screen between runs with the upgrade cards (Launcher, Car, Coins, and the road's own extra:
// the Glider on Meadow Hills, the Turbo on Desert Canyon and so on, locked until its parts are found) and Go.
// Extras built on other roads keep working everywhere; they are upgraded in the garage of their own road.
// game.js makes one with RRGarage({...}) and hands it the remote's keys while it is open. Prices come from economy.js.
// Remote: Left and Right pick a card, OK buys, Down goes to Go, Up comes back. Touch: tap a card to buy, tap Go.
'use strict';
function RRGarage(o) {
  // o: save, store(), pop(text, kind), speed(m/s) -> '41 mph', carName(tier), roadName(road)?, springLook(L), onBuy(result), onGo(),
  // onBack(), onNope() (too dear), onMove() (another card picked), extra() -> the road's extra ('glider' when left out)
  const E = RREcon, $ = id => document.getElementById(id);
  const root = $('garage'), cardsEl = $('cards'), goBtn = $('garageGo');
  const CARDS = [
    { kind: 'launcher', name: 'Launcher' },
    { kind: 'car', name: 'Car' },
    { kind: 'income', name: 'Coins' },
    { kind: 'glider', name: E.EXTRAS.glider.name, extra: true }, // the road's extra: set in open()
  ];
  const slot = CARDS[CARDS.length - 1];
  for (const c of CARDS) {
    const el = document.createElement('div');
    el.className = 'up panel' + (c.extra ? ' extra' : ''); el.dataset.kind = c.kind;
    el.innerHTML = `<div class="upBand"></div><div class="upHead"><b>${c.name}</b><span class="upLv"></span></div>
      <div class="upArt"><div class="upPic"></div><i class="sp"></i><i class="sp"></i><i class="sp"></i><i class="sp"></i></div><div class="upBar"><i></i></div><div class="upStat"></div><div class="upSub"></div><div class="upBuy"></div>`;
    c.el = el; c.q = s => el.querySelector(s);
    el.addEventListener('click', e => { e.stopPropagation(); at = CARDS.indexOf(c); focus(); ok(); });
    cardsEl.append(el);
  }
  goBtn.addEventListener('click', e => { e.stopPropagation(); at = CARDS.length; focus(); ok(); });
  root.addEventListener('click', e => e.stopPropagation());
  let at = 0, lastCard = 0, openedAt = 0;

  // What a card says: the stat now and after the next buy (shown as "now ▸ next", the next one big and green), a short
  // line under it, and its picture drawn for the next level.
  const num = t => { const i = t.lastIndexOf(' '); return [t.slice(0, i), t.slice(i + 1)]; }; // '41 mph' -> ['41', 'mph']
  function describe(kind, s) {
    const lv = s[kind] | 0, now = E.stats(s), nx = { ...s, [kind]: Math.min(lv + 1, E.MAX[kind]) }, next = E.stats(nx), max = lv >= E.MAX[kind];
    // Launcher and Coins have a share of levels on each road: past it, they wait for the next road
    const later = !max && kind !== 'car' && E.price(kind, lv, s) === Infinity && !(kind in E.EXTRAS);
    if (kind === 'launcher') {
      const [a, u] = num(o.speed(now.launch)), [b] = num(o.speed(next.launch));
      return { icon: 'launch', was: a, will: max || later ? null : b, unit: u, sub: later ? 'More on the next road' : '', art: RRArt.launcher(nx.launcher, o.springLook(nx.launcher)) };
    }
    if (kind in E.EXTRAS) {
      const of = E.EXTRAS[kind].parts, f = E.found(s, kind), have = [...Array(of)].map((_, i) => E.hasPart(s, kind, i));
      // not built yet: its picture with the parts found drawn in, and the bar is one slot a part
      if (!lv) return { icon: 'part', was: f + '/' + of, will: null, unit: '', sub: '', parts: [f, of], art: RRArt.extra(kind, 1, have) };
      const [a, b, unit, icon] = EXTRA_STAT[kind](now, next);
      return { icon, was: a, will: max ? null : b, unit, sub: '', art: RRArt.extra(kind, nx[kind], have.map(() => true)) };
    }
    if (kind === 'income') return { icon: 'coin', was: '×' + fmt(now.income), will: max || later ? null : '×' + fmt(next.income), unit: '', sub: later ? 'More on the next road' : '', art: RRArt.income(nx.income) };
    // the Car: 10 parts a road. The car on screen fills in part by part; when it's built, the road's finish opens the
    // next road and its bare new car.
    // Its number is the same launch speed the Launcher card shows (each part adds 11%), so the two cards always start
    // from the same number and only the gain differs. (stats().top isn't a real limit since the hills, so it isn't shown.)
    const [a, u] = num(o.speed(now.launch)), [b] = num(o.speed(next.launch)), car = E.carOf(s);
    const cost = E.price('car', lv, s), road = o.roadName || (r => 'the next road');
    if (cost === Infinity) {
      const need = E.toUnlock(s), nextHere = need && need.road - 1 === (s.road | 0); // only this road's finish opens the next one
      // built: the one line kept, because it says what to do next (the finish opens the next road)
      return { icon: 'launch', was: a, will: null, unit: u, gold: !!nextHere, art: RRArt.car(car.tier, 5, true),
        sub: !nextHere ? '' : need.finished ? road(need.road) + ' is open!' : '🏁 Finish to open ' + road(need.road) };
    }
    // the road is finished but its car isn't built yet: say that the car is what still stands between you and the next road
    const need = E.toUnlock(s), waits = need && need.road - 1 === (s.road | 0) && need.finished;
    return { icon: 'launch', was: a, will: b, unit: u, gold: !!waits, sub: waits ? '🔧 Build it to open ' + road(need.road) : '', art: RRArt.car(car.tier, (car.stage + 1) / 2) };
  }
  // Each extra's card: [now, next, unit, the stat's icon]
  const pct = v => Math.round(v * 100) + '%', mph = v => num(o.speed(v));
  const EXTRA_STAT = {
    glider: (a, b) => [a.glide.time.toFixed(1).replace(/\.0$/, ''), b.glide.time.toFixed(1).replace(/\.0$/, ''), 's', 'time'],
    turbo: (a, b) => ['+' + mph(a.turbo.push * a.turbo.time)[0], '+' + mph(b.turbo.push * b.turbo.time)[0], mph(1)[1], 'boost'],
    plow: (a, b) => [pct(1 - a.plow.drag), pct(1 - b.plow.drag), '', 'launch'],
    bounce: (a, b) => [(2 * a.bounce.hop / 9.8).toFixed(1), (2 * b.bounce.hop / 9.8).toFixed(1), 's', 'time'],
    chute: (a, b) => ['+' + mph(a.chute.boost)[0], '+' + mph(b.chute.boost)[0], mph(1)[1], 'boost'],
    shield: (a, b) => [pct(a.shield.keep), pct(b.shield.keep), '', 'shield'],
  };
  const fmt = v => (Math.round(v * 100) / 100).toString();
  const coinsText = n => n >= 100000 ? Math.round(n / 1000) + 'k' : n.toLocaleString('en-US');
  const COIN = '<i class="coin"></i>';

  function show() {
    const s = o.save;
    $('garageCoins').innerHTML = COIN + coinsText(s.coins | 0);
    for (const c of CARDS) {
      const lv = s[c.kind] | 0, cost = E.price(c.kind, lv, s), d = describe(c.kind, s), can = s.coins >= cost;
      c.q('.upLv').textContent = c.extra && !lv ? '🔒' : c.kind === 'car' ? E.carOf(s).stage + '/' + E.PER_ROAD : 'Lv ' + lv;
      // one block a level: the road's own levels for the Launcher, Coins and Car (8, 5 and 10), 5 for an extra
      let per = E.perRoad ? E.perRoad(c.kind) : 5, got = E.perRoad ? Math.min(per, c.kind === 'car' ? E.carOf(s).stage : lv) : lv >= E.MAX[c.kind] ? per : lv % per;
      if (d.parts) [got, per] = d.parts; // an extra not built yet: one slot a part
      c.q('.upBar i').style.transform = `scaleX(${got / per})`;
      c.q('.upBar').style.setProperty('--n', per);
      c.q('.upBar').classList.add('pips');
      if (c.art !== d.art) c.q('.upPic').innerHTML = c.art = d.art;
      const ic = `<i class="ic ic-${d.icon}"></i>`; // what the number is, as a picture: gauge = top speed, chevrons = launch, coin = coins a meter...
      c.q('.upStat').innerHTML = d.will == null ? `${ic}<b class="will">${d.was}</b><small>${d.unit}</small>`
        : `${ic}<span class="was">${d.was}</span><i class="arrow"></i><b class="will">${d.will}</b><small>${d.unit}</small>`;
      const n = c.q('.upSub'); n.textContent = d.sub; n.classList.toggle('gold', !!d.gold);
      const b = c.q('.upBuy');
      const locked = !!c.extra && !lv;
      c.el.classList.toggle('locked', locked);
      // Fully upgraded: the whole card turns gold, with a sheen that sweeps across it and sparkles on the picture
      const done = !locked && cost === Infinity && lv >= E.MAX[c.kind];
      // the button: Buy and the price; too dear: the price greyed with a lock, filled as far as the coins reach;
      // an extra still to find: just a lock
      const short = !locked && !done && cost < Infinity && !can;
      b.innerHTML = locked ? '<i class="lock"></i>' : done ? '<i class="star"></i>Maxed out<i class="star"></i>' : cost === Infinity ? 'Next road' : can ? 'Buy &nbsp;' + COIN + ' ' + coinsText(cost) : '<i class="lock"></i>' + COIN + ' ' + coinsText(cost);
      b.classList.toggle('short', short); if (short) b.style.setProperty('--f', Math.max(.04, (s.coins | 0) / cost).toFixed(3));
      c.el.classList.toggle('can', can); c.el.classList.toggle('max', cost === Infinity && !locked); c.el.classList.toggle('done', done);
      // the same card for the phone (game.js sends it): plain words and numbers, no pictures
      c.info = { k: c.kind, name: c.name, lv: c.q('.upLv').textContent, got, per, was: String(d.was), will: d.will == null ? '' : String(d.will), unit: d.unit, icon: d.icon, sub: d.sub,
        buy: locked ? 'Find parts' : done ? '★ Maxed' : cost === Infinity ? 'Next road' : coinsText(cost), can, locked, done, short, f: short ? Math.max(.04, (s.coins | 0) / cost) : 1 };
    }
  }
  function focus() {
    CARDS.forEach((c, i) => c.el.classList.toggle('on', i === at));
    goBtn.classList.toggle('on', at === CARDS.length);
    if (at < CARDS.length) lastCard = at;
    if (o.onFocus) o.onFocus();
  }
  const affordable = () => CARDS.findIndex(c => E.canBuy(o.save, c.kind));
  // Start on Go, so a quick second OK never buys by accident; Up goes to the cheapest card that can be bought.
  function open() {
    const k = o.extra ? o.extra() : 'glider'; // this road's extra on the last card; none on Sky Hop (no card then)
    const has = CARDS.includes(slot);
    if (!(k in E.EXTRAS)) { if (has) CARDS.splice(CARDS.indexOf(slot), 1); slot.el.style.display = 'none'; return finishOpen(); }
    if (!has) CARDS.push(slot); slot.el.style.display = '';
    if (slot.kind !== k && k in E.EXTRAS) { slot.kind = k; slot.name = E.EXTRAS[k].name; slot.el.dataset.kind = k; slot.q('.upHead b').textContent = slot.name; slot.art = null; }
    finishOpen();
  }
  function finishOpen() {
    const n = E.next(o.save, CARDS.map(c => c.kind));
    lastCard = n && !n.short ? CARDS.findIndex(c => c.kind === n.kind) : 0;
    at = CARDS.length;
    openedAt = performance.now();
    show(); focus();
  }
  function ok() {
    if (performance.now() - openedAt < 350) return; // an OK still bouncing from the last screen
    if (at === CARDS.length) { o.onGo(); return; }
    const c = CARDS[at], r = E.buy(o.save, c.kind);
    if (!r) { c.el.classList.remove('nope'); void c.el.offsetWidth; c.el.classList.add('nope'); o.onNope?.(); return; }
    o.store();
    c.el.classList.remove('bought'); void c.el.offsetWidth; c.el.classList.add('bought');
    if (r.built) o.pop('The ' + o.carName(E.carOf(o.save).tier) + ' is built!', 'gold');
    else o.pop(c.name + (E.price(c.kind, r.level, o.save) === Infinity && r.level >= E.MAX[c.kind] ? ' maxed out!' : ' Lv ' + r.level + '!'), 'gold');
    o.onBuy(r);
    // can't buy this one again: move on to one that can be bought, or to Go
    if (!E.canBuy(o.save, c.kind)) { const a = affordable(); at = a >= 0 ? a : CARDS.length; }
    show(); focus();
  }
  function key(k) {
    const n = CARDS.length, was = at;
    if (k === 'Enter') ok();
    else if (k === 'Back') o.onBack();
    else if (k === 'ArrowLeft' || k === 'ArrowRight') { const step = k === 'ArrowRight' ? 1 : n - 1; at = at === n ? (k === 'ArrowRight' ? 0 : n - 1) : (at + step) % n; focus(); }
    else if (k === 'ArrowDown') { at = n; focus(); }
    else if (k === 'ArrowUp') { if (at === n) at = lastCard; focus(); }
    if (at !== was) o.onMove?.();
  }
  // a phone's tap on a card (or Go, past the last card): focus it and press OK, as the remote would
  function pick(i) { if (!(i >= 0 && i <= CARDS.length)) return; at = i; focus(); ok(); }
  const cards = () => CARDS.map(c => c.info).filter(Boolean);
  return { open, show, key, ok, pick, cards, get at() { return at; } };
}
