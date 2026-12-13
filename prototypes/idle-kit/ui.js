// Vendor Cart: the market's screen, shared by the TV (index.html) and the phones (controller.html).
// Both draw from the same small "view" of a market (VCUI.view), which is also what the TV sends to each phone, so a
// phone always shows exactly what the TV shows. Text is only written when it changes, and the bars move with a
// transform, so a frame costs almost nothing (the Chromecast keeps 60 fps).
'use strict';
(function () {
  const B = window.VC, S = B.STATIONS, W = window.THEME.w;
  // What a market looks like right now. st[i] = [machines, buy amount, its price, affordable, helper, helper's price,
  // helper affordable, progress 0..1, sale time, sale pay, next milestone, selling]
  function view(s) {
    return {
      cash: s.cash, rate: B.rate(s), stars: s.stars, gain: B.starsToGain(s), mult: B.mult(s), buy: s.buy, life: s.life,
      st: S.map((t, i) => {
        const k = B.amountOf(s, i), c = B.costOf(s, i, k), T = B.timeOf(s, i);
        return [s.n[i], k, c, c <= s.cash ? 1 : 0, s.helper[i], t.helper.cost, s.cash >= t.helper.cost ? 1 : 0, Math.min(1, s.prog[i] / T), T, B.payOf(s, i), B.nextMilestone(s.n[i]), s.run[i] || s.helper[i] ? 1 : 0];
      }),
    };
  }
  const set = (el, k, v) => { if (el[k] !== v) el[k] = v; };
  const flag = (el, c, on) => { if (el.classList.contains(c) !== !!on) el.classList.toggle(c, !!on); };
  const buyWord = b => b === 'max' ? 'Max' : '×' + b;

  /** Builds the header and the six cards in root. act(kind, i) is called for a press: tap, buy, hire, amount, town. */
  function build(root, act) {
    root.innerHTML = `<header class="top"><div class="cashBox"><b class="cash">$0</b><span class="rate"></span></div>
      <button class="amount" data-nav data-act="amount">Buy <b>×1</b></button>
      <button class="town" data-nav data-act="town"><span>${W.starIcon} ${W.prestige}</span><small></small></button></header>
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
    const head = { cash: q('.cash'), rate: q('.rate'), amount: q('.amount b'), town: q('.town'), rgain: q('.town small') };
    root.addEventListener('click', e => { const b = e.target.closest('[data-act]'); if (b && !b.disabled) act(b.dataset.act, +b.dataset.i || 0, b); });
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
        v.st.forEach((st, i) => {
          const c = cards[i], [n, k, cost, can, helper, hcost, hcan, , T, pay, next] = st, open = n > 0;
          flag(c.el, 'locked', !open); flag(c.el, 'staffed', helper);
          set(c.cnt, 'textContent', open ? B.count(n) : '🔒');
          set(c.pay, 'textContent', open ? B.money(pay) + (T < .25 ? ' · ' + B.money(pay / T) + '/s' : '') : '');
          set(c.ms, 'textContent', !open ? 'Opens for ' + B.money(cost) : next ? `⚡ ${n} / ${next}: ${W.sells} 2× faster` : '⚡ Fastest it goes');
          set(c.bw, 'textContent', open ? 'Buy ' + B.count(k) : 'Open');
          set(c.price, 'textContent', B.money(cost));
          flag(c.buy, 'can', can);
          set(c.hire, 'hidden', !open);
          set(c.hw, 'textContent', helper ? S[i].helper.name + ' ' + W.sells : 'Hire ' + S[i].helper.name);
          set(c.hprice, 'textContent', helper ? '✓' : B.money(hcost));
          flag(c.hire, 'can', hcan && !helper);
          // a hired helper's button is only a label: the remote skips it
          if (!!helper === c.hire.hasAttribute('data-nav')) c.hire.toggleAttribute('data-nav', !helper);
          flag(c.barBox, 'fast', T < .25 && (helper || st[11]));
        });
      },
      /** Every frame: the bars, moved on from the last view by the time since. */
      bars(now) {
        if (!v) return;
        const dt = (now - at) / 1000;
        for (let i = 0; i < 6; i++) {
          const st = v.st[i], T = st[8];
          let p = st[7];
          if (st[11]) p = st[4] ? (p + dt / T) % 1 : Math.min(1, p + dt / T);
          if (T < .25 && st[11]) p = 1;
          const w = 'scaleX(' + (Math.round(p * 200) / 200) + ')';
          if (cards[i].w !== w) { cards[i].w = w; cards[i].bar.style.transform = w; }
          flag(cards[i].sell, 'busy', st[11] && !st[4]);
        }
      },
    };
  }
  window.VCUI = { view, build, buyWord };
})();
