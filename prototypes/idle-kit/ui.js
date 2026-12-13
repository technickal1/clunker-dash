// Vendor Cart: the market's screen, shared by the TV (index.html) and the phones (controller.html).
// Both draw from the same small "view" of a market (VCUI.view), which is also what the TV sends to each phone, so a
// phone always shows exactly what the TV shows. Text is only written when it changes, and the bars move with a
// transform, so a frame costs almost nothing (the Chromecast keeps 60 fps).
'use strict';
(function () {
  const B = window.VC, S = B.STATIONS, W = window.THEME.w;
  // What a market looks like right now. st[i] = [machines, buy amount, its price, affordable, helper, helper's price,
  // helper affordable, progress 0..1, seconds a sale takes now, sale pay, next milestone, open]
  function view(s) {
    return {
      cash: s.cash, rate: B.rate(s), stars: s.stars, gain: B.starsToGain(s), mult: B.mult(s), buy: s.buy, life: s.life,
      st: S.map((t, i) => {
        const k = B.amountOf(s, i), c = B.costOf(s, i, k), T = B.timeOf(s, i);
        return [s.n[i], k, c, c <= s.cash ? 1 : 0, s.helper[i], t.helper.cost, s.cash >= t.helper.cost ? 1 : 0, Math.min(1, s.prog[i] / T), B.waitOf(s, i), B.payOf(s, i), B.nextMilestone(s.n[i]), s.n[i] ? 1 : 0];
      }),
    };
  }
  const set = (el, k, v) => { if (el[k] !== v) el[k] = v; };
  const flag = (el, c, on) => { if (el.classList.contains(c) !== !!on) el.classList.toggle(c, !!on); };
  // What to do next, in one line, and which button it's about: [text, kind, stall]. Read top down: the first that fits.
  function tipOf(v) {
    const st = v.st, open = st.map(x => x[0] > 0), name = i => S[i].name;
    if (v.gain >= 10) return [`${W.starIcon} Ready for a ${W.prestige}! Start over with +${B.count(v.gain)} ${W.stars}: everything pays more, for good.`, 'town'];
    const h = st.findIndex(x => x[0] && !x[4] && x[6]);
    if (h >= 0) return [`${S[h].helper.face} Hire ${S[h].helper.name}: the ${name(h)} ${W.sells} 4× faster, even while you're away.`, 'hire', h];
    const o = st.findIndex((x, i) => !open[i] && x[3]);
    if (o >= 0) return [`${S[o].icon} Open the ${name(o)}: something new to ${W.sell}, with bigger sales!`, 'buy', o];
    if (v.life < 30) return [`👆 Your first ${W.stall} works by itself, slowly. Tap the ${S[0].icon} to hurry it along!`, 'tap', 0];
    if (v.life < 3000 && st[0][3]) return [`➕ Buy more for your first ${W.stall}: each one adds to every sale.`, 'buy', 0];
    // saving up: the cheapest next helper or stall
    let goal = null;
    st.forEach((x, i) => { if (x[0] && !x[4] && (!goal || x[5] < goal[1])) goal = [`hire ${S[i].helper.name}`, x[5]]; if (!x[0] && (i === 0 || open[i - 1]) && (!goal || x[2] < goal[1])) goal = [`the ${name(i)}`, x[2]]; });
    if (goal) return [`🪙 Saving up for ${goal[0]} (${B.money(goal[1])}). Buying more and tapping get you there faster.`];
    return [`⚡ Every 25, 50, 100... makes a ${W.stall} ${W.sell} twice as fast.`];
  }
  const buyWord = b => b === 'max' ? 'Max' : '×' + b;

  /** Builds the header and the six cards in root. act(kind, i) is called for a press: tap, buy, hire, amount, town. */
  function build(root, act) {
    root.innerHTML = `<header class="top"><div class="cashBox"><b class="cash">$0</b><span class="rate"></span></div>
      <button class="amount" data-nav data-act="amount">Buy <b>×1</b></button>
      <button class="town" data-nav data-act="town"><span>${W.starIcon} ${W.prestige}</span><small></small></button>
      <button class="helpBtn" data-nav data-act="help" aria-label="How to play">?</button><div class="tip"></div></header>
      <main class="board">${S.map((t, i) => `<section class="card" data-i="${i}">
        <button class="sell" data-nav data-act="tap" data-i="${i}"><span class="ico">${t.icon}</span><span class="cnt">0</span></button>
        <div class="info"><h3>${t.name}</h3><div class="bar"><i></i><span class="pay"></span></div><div class="ms"></div></div>
        <button class="buy" data-nav data-act="buy" data-i="${i}"><span class="bw">Buy ×1</span><b class="price"></b></button>
        <button class="hire" data-nav data-act="hire" data-i="${i}"><span class="face">${t.helper.face}</span><span class="hw">Hire ${t.helper.name}</span><b class="hprice"></b></button>
      </section>`).join('')}</main>`;
    const q = s => root.querySelector(s);
    const cards = [...root.querySelectorAll('.card')].map(el => ({
      el, sell: el.querySelector('.sell'), cnt: el.querySelector('.cnt'), bar: el.querySelector('.bar i'), barBox: el.querySelector('.bar'), pay: el.querySelector('.pay'), ms: el.querySelector('.ms'),
      buy: el.querySelector('.buy'), bw: el.querySelector('.bw'), price: el.querySelector('.price'), hire: el.querySelector('.hire'), hw: el.querySelector('.hw'), hprice: el.querySelector('.hprice'),
    }));
    const head = { cash: q('.cash'), rate: q('.rate'), amount: q('.amount b'), town: q('.town'), rgain: q('.town small'), tip: q('.tip') };
    // How to play: a card over the game (game.js and controller.js open it, as the 'help' press)
    if (!document.getElementById('help')) document.body.insertAdjacentHTML('beforeend', `<div class="over" id="help" hidden><div class="sheet howto"><h2>How to play</h2><ol>
      <li><b>👆</b>Every ${W.stall} ${W.sells} by itself, slowly. Tap it to hurry it along.</li>
      <li><b>➕</b>Buy more: each one adds to every sale. At 25, 50, 100... it ${W.sells} twice as fast.</li>
      <li><b>${S[0].helper.face}</b>Hire a ${W.helper}: that ${W.stall} ${W.sells} 4× faster, even while the game is closed.</li>
      <li><b>🔓</b>Open new ${W.stalls} for bigger sales: ${S.map(t => t.icon).join(' ')}</li>
      <li><b>${W.starIcon}</b>${W.prestige}: once you've earned $1 M, start over for ${W.stars}. Each one makes everything pay 2% more, for good.</li></ol>
      <button data-nav data-act="helpClose">Got it!</button></div></div>`);
    let hinted = null;
    const press = e => { const b = e.target.closest('[data-act]'); if (b && !b.disabled) act(b.dataset.act, +b.dataset.i || 0, b); };
    root.addEventListener('click', press); document.getElementById('help').addEventListener('click', press);
    let v = null, at = 0;
    return {
      cards, head,
      /** A new view (the TV: a few times a second; a phone: whenever the TV sends one). */
      update(nv) {
        v = nv; at = performance.now();
        set(head.cash, 'textContent', B.money(v.cash));
        set(head.rate, 'textContent', v.rate > 0 ? B.money(v.rate) + ' a second' : W.tapHint);
        set(head.amount, 'textContent', buyWord(v.buy));
        set(head.rgain, 'textContent', v.gain >= 1 ? '+' + B.count(v.gain) + ' ' + W.stars : v.stars ? B.count(v.stars) + ' kept · +' + Math.round((v.mult - 1) * 100) + '%' : W.stars + ' at $1 M');
        flag(head.town, 'ready', v.gain >= 1);
        const [tip, kind, ti] = tipOf(v);
        set(head.tip, 'textContent', tip);
        const target = kind === 'town' ? head.town : kind ? cards[ti][kind === 'tap' ? 'sell' : kind] : null;
        if (target !== hinted) { if (hinted) hinted.classList.remove('hint'); hinted = target; if (target) target.classList.add('hint'); }
        v.st.forEach((st, i) => {
          const c = cards[i], [n, k, cost, can, helper, hcost, hcan, , T, pay, next] = st, open = n > 0;
          flag(c.el, 'locked', !open); flag(c.el, 'staffed', helper);
          set(c.cnt, 'textContent', open ? B.count(n) : '🔒');
          set(c.pay, 'textContent', open ? B.money(pay) + (T < .25 ? ' · ' + B.money(pay / T) + '/s' : T >= 10 ? ' · ' + Math.round(T) + 's' : '') : '');
          set(c.ms, 'textContent', !open ? 'Opens for ' + B.money(cost) : next ? `⚡ ${n} / ${next}: ${W.sells} 2× faster` : '⚡ Fastest it goes');
          set(c.bw, 'textContent', open ? 'Buy ' + B.count(k) : 'Open');
          set(c.price, 'textContent', B.money(cost));
          flag(c.buy, 'can', can);
          set(c.hire, 'hidden', !open);
          set(c.hw, 'textContent', helper ? S[i].helper.name + ' · 4× faster' : 'Hire ' + S[i].helper.name + ' · 4×');
          set(c.hprice, 'textContent', helper ? '✓' : B.money(hcost));
          flag(c.hire, 'can', hcan && !helper);
          // a hired helper's button is only a label: the remote skips it
          if (!!helper === c.hire.hasAttribute('data-nav')) c.hire.toggleAttribute('data-nav', !helper);
          flag(c.barBox, 'fast', T < .25 && open);
        });
      },
      /** Every frame: the bars, moved on from the last view by the time since. */
      bars(now) {
        if (!v) return;
        const dt = (now - at) / 1000;
        for (let i = 0; i < 6; i++) {
          const st = v.st[i], T = st[8];
          let p = st[7];
          if (st[11]) p = (p + dt / T) % 1;
          if (T < .25 && st[11]) p = 1;
          const w = 'scaleX(' + (Math.round(p * 200) / 200) + ')';
          if (cards[i].w !== w) { cards[i].w = w; cards[i].bar.style.transform = w; }
        }
      },
    };
  }
  window.VCUI = { view, build, buyWord };
})();
