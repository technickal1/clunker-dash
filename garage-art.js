// Clunker Dash's garage card pictures: one flat, original SVG for each upgrade, drawn for the level the next buy gives,
// so the picture changes as you upgrade: the spring grows and turns gold, the next car fills in part by part, the coin
// stacks get taller, and the glider's parts show up as you find them on the road.
// RRArt.launcher(L, look), RRArt.car(tier, part, done), RRArt.income(I), RRArt.glider(G, found[]) and
// RRArt.extra(kind, X, found[]) (the glider or any road extra) each return SVG text.
'use strict';
const RRArt = (() => {
  let uid = 0; // clip-path ids must be unique on the page
  const svg = body => `<svg viewBox="0 0 200 110" aria-hidden="true">${body}</svg>`;
  const rgb = c => `rgb(${c.map(v => Math.round(Math.max(0, Math.min(255, v)))).join()})`;
  const shade = (c, k) => c.map(v => v * k);
  const ground = '<rect x="6" y="94" width="188" height="8" rx="4" fill="#ffffff22"/>';
  // Low-poly shading for the extras' parts: each part gets a light facet and a dark facet (a hard diagonal split) and a
  // thin dark edge, so they read as solid pieces rather than flat stickers. One gradient for the whole page.
  if (typeof document !== 'undefined' && document.body && document.body.insertAdjacentHTML && !document.getElementById('rrFacet')) document.body.insertAdjacentHTML('beforeend',
    '<svg width="0" height="0" style="position:absolute" aria-hidden="true"><defs><linearGradient id="rrFacet" x1="0" y1="0" x2="1" y2="1">' +
    '<stop offset="0" stop-color="#fff" stop-opacity=".34"/><stop offset=".46" stop-color="#fff" stop-opacity=".1"/><stop offset=".46" stop-color="#000" stop-opacity=".12"/><stop offset="1" stop-color="#000" stop-opacity=".3"/></linearGradient></defs></svg>');
  const facet = d => `<path d="${d}" fill="url(#rrFacet)" stroke="#1d2b4a" stroke-opacity=".55" stroke-width="2.5" stroke-linejoin="round"/>`;

  // A coil spring on its peg, pushing a hazard-striped plate. look = springLook(L) from game.js: r, t, col.
  function launcher(L, look) {
    const coils = 6 + Math.round(L / 6), R = 16 + 34 * (look.r - .3), T = 5 + 70 * (look.t - .05);
    const x0 = 34, x1 = 150, cy = 92 - R - T / 2, dx = (x1 - x0) / coils, col = look.col;
    let back = '', front = '';
    for (let i = 0; i < coils; i++) {
      const a = x0 + i * dx;
      back += `M${a},${cy + R}Q${a + dx * .1},${cy} ${a + dx * .5},${cy - R}`;
      front += `M${a + dx * .5},${cy - R}Q${a + dx * 1.1},${cy} ${a + dx},${cy + R}`;
    }
    const ph = Math.max(46, R * 2 + 18), py = 94 - ph;
    let stripes = '', id = 'rrPlate' + ++uid;
    for (let y = py - 14; y < 94; y += 14) stripes += `<path d="M${x1},${y + 14}L${x1 + 22},${y - 8}L${x1 + 22},${y - 1}L${x1},${y + 21}Z" fill="#2a2a30"/>`;
    return svg(ground +
      `<rect x="14" y="${94 - ph}" width="20" height="${ph}" rx="4" fill="#59606e"/><rect x="10" y="88" width="28" height="8" rx="3" fill="#3d434f"/>` +
      `<path d="${back}" fill="none" stroke="${rgb(shade(col, .62))}" stroke-width="${T}" stroke-linecap="round"/>` +
      `<path d="${front}" fill="none" stroke="${rgb(col)}" stroke-width="${T}" stroke-linecap="round"/>` +
      `<defs><clipPath id="${id}"><rect x="${x1}" y="${py}" width="22" height="${ph}" rx="4"/></clipPath></defs>` +
      `<rect x="${x1}" y="${py}" width="22" height="${ph}" rx="4" fill="#ffc83d"/><g clip-path="url(#${id})">${stripes}</g>` +
      `<rect x="${x1 + 22}" y="${90}" width="26" height="6" rx="3" fill="#59606e"/>`);
  }

  // Side views of the six cars, facing right, wheels on y = 84. Each is [paint shapes, wheel radius, wheel xs].
  const W = (x, r, y = 84) => `<circle cx="${x}" cy="${y}" r="${r}" fill="#26262c"/><circle cx="${x}" cy="${y}" r="${r * .45}" fill="#c8ccd4"/>`;
  const glass = '#3e5c7a';
  const CARS = [
    () => `<path d="M28,82V58l10-2 14-20h58l18 20h32l8 6v20z" fill="#d66834"/><path d="M58,40h20v16H48zM84,40h22l14 16H84z" fill="${glass}"/>` +
      `<rect x="82" y="58" width="34" height="20" rx="2" fill="#3caaaa"/><rect x="40" y="62" width="14" height="10" fill="#aaa6a0"/><rect x="154" y="62" width="8" height="6" fill="#ffee96"/>` + W(56, 12) + W(140, 12),
    () => `<path d="M20,82V54l14-4 12-16h92l14 16h16l10 8v24z" fill="#6cace2"/><path d="M50,38h26v14H40zM82,38h26v14H82zM114,38h22l12 14h-34z" fill="${glass}"/>` +
      `<rect x="30" y="60" width="132" height="12" fill="#9c6236"/><rect x="48" y="24" width="80" height="6" rx="2" fill="#ecd6a8"/><rect x="58" y="12" width="26" height="12" rx="3" fill="#e2302a"/><rect x="88" y="14" width="22" height="10" rx="3" fill="#f6f6f0"/>` + W(52, 12) + W(144, 12),
    () => `<path d="M22,74V50h68l8-18h34l14 18h28l6 6v18z" fill="#de3c30"/><path d="M104,36h24l10 14h-38z" fill="${glass}"/>` +
      `<rect x="100" y="26" width="40" height="5" rx="2" fill="#26262c"/><circle cx="108" cy="28" r="3" fill="#ffee96"/><circle cx="120" cy="28" r="3" fill="#ffee96"/><circle cx="132" cy="28" r="3" fill="#ffee96"/>` +
      `<rect x="144" y="24" width="5" height="30" rx="2" fill="#3c3c42"/><rect x="22" y="70" width="158" height="6" fill="#a82822"/>` + W(52, 17, 80) + W(150, 17, 80),
    () => `<path d="M34,82V56l8-4 20-20h50l26 18 26 6 6 8v18z" fill="#fcce2c"/><path d="M66,36h22v16H52zM94,36h20l20 16H94z" fill="${glass}"/>` +
      `<path d="M34,64h134v8H34z" fill="#222228"/><rect x="28" y="48" width="12" height="6" rx="2" fill="#222228"/>` + W(62, 13) + W(140, 13),
    () => `<path d="M14,80V64l20-6 34-18h44l40 16 30 6 4 8v10z" fill="#5446d6"/><path d="M72,44h40l26 12H58z" fill="${glass}"/>` +
      `<path d="M86,62l-10 10h10l-6 10 18-14h-10l6-6z" fill="#ffd62c"/><path d="M10,50h26v4H10z" fill="#2c2c34"/><rect x="18" y="52" width="4" height="10" fill="#2c2c34"/>` + W(48, 13) + W(152, 13),
    () => `<path d="M20,64h10l-12-20h14l20 16h100q24 0 34 12-10 12-34 12H52L32 100H18l12-20H20z" fill="#f6f6fa"/><path d="M96,61q18-20 36 0z" fill="#8fd0f0"/>` +
      `<path d="M52,70h112v6H52z" fill="#e4342e"/><path d="M18,66l-16 6 16 6z" fill="#ffcc2c"/><path d="M18,69l-9 3 9 3z" fill="#e4342e"/>` + W(70, 10, 88) + W(140, 10, 88),
  ];
  // The next car, filled in from the back as its parts go on: part of done (out of 5). done = 5 shows it whole.
  function car(tier, done, whole) {
    const draw = CARS[Math.max(0, Math.min(CARS.length - 1, tier))]();
    const w = whole ? 200 : 8 + 184 * done / 5, id = 'rrCar' + ++uid;
    return svg(ground + `<g opacity=".28" style="filter:brightness(0) invert(1)">${draw}</g>` +
      `<defs><clipPath id="${id}"><rect x="0" y="0" width="${w}" height="110"/></clipPath></defs><g clip-path="url(#${id})">${draw}</g>` +
      (whole || done >= 5 ? '' : `<rect x="${w - 1.5}" y="14" width="3" height="80" rx="1.5" fill="#7ae86a"/>`));
  }

  // Coin stacks: two coins a level, in up to three stacks.
  function income(I) {
    const n = Math.min(24, 3 + I * 1.2 | 0), stacks = n > 16 ? 3 : n > 8 ? 2 : 1, per = Math.ceil(n / stacks);
    let s = ground;
    for (let k = 0; k < stacks; k++) {
      const cx = 100 + (k - (stacks - 1) / 2) * 50, count = Math.min(per, n - k * per);
      for (let i = 0; i < count; i++) {
        const y = 88 - i * 8;
        s += `<ellipse cx="${cx}" cy="${y + 3}" rx="24" ry="8" fill="#c98a16"/><ellipse cx="${cx}" cy="${y}" rx="24" ry="8" fill="#ffc83d"/>`;
      }
    }
    s += `<circle cx="46" cy="40" r="20" fill="#ffc83d" stroke="#c98a16" stroke-width="4"/><path d="M46,30v20M40,34h9a4,4 0 0 1 0,6h-6a4,4 0 0 0 0,6h9" stroke="#c98a16" stroke-width="3.5" fill="none" stroke-linecap="round"/>` +
      `<path d="M160,22l3,7 7,3-7,3-3,7-3-7-7-3 7-3z" fill="#fff"/>`;
    return svg(s);
  }

  // The hang glider seen from the front and below: left wing, right wing, frame. Parts not found are dashed outlines.
  function glider(G, found) {
    const span = 150 + 8 * Math.max(0, G - 1), l = 100 - span / 2, r = 100 + span / 2;
    const part = (have, d, fill) => have ? `<path d="${d}" fill="${fill}"/>` + facet(d) : `<path d="${d}" fill="none" stroke="#cfe0ff" stroke-width="2.5" stroke-dasharray="6 5"/>`;
    const L = `M100,18L${l},64L100,52z`, R = `M100,18L${r},64L100,52z`;
    let s = part(found[0], L, '#5fd3e8') + part(found[1], R, '#5fd3e8');
    if (found[0]) s += `<path d="M100,18L${l + 30},58L${l + 48},56z" fill="#f06046"/><path d="M100,18L${l + 60},55L${l + 70},54z" fill="#fff"/>`;
    if (found[1]) s += `<path d="M100,18L${r - 30},58L${r - 48},56z" fill="#f06046"/><path d="M100,18L${r - 60},55L${r - 70},54z" fill="#fff"/>`;
    s += found[2] ? `<path d="M100,52L80,96M100,52L120,96M76,96h48" stroke="#59606e" stroke-width="5" stroke-linecap="round" fill="none"/>`
      : `<path d="M100,52L80,96M100,52L120,96M76,96h48" stroke="#cfe0ff" stroke-width="2.5" stroke-dasharray="6 5" fill="none"/>`;
    return svg(s);
  }
  // The road extras, three parts each; parts not found yet are dashed outlines. X is the level the picture is drawn for.
  const dash = d => `<path d="${d}" fill="none" stroke="#cfe0ff" stroke-width="2.5" stroke-dasharray="6 5" stroke-linejoin="round"/>`;
  const piece = (have, d, fill, extra = '') => have ? `<path d="${d}" fill="${fill}"/>${facet(d)}${extra}` : dash(d);
  const ART = {
    // a tank, its nozzle and the spark plug; the flame grows with each level
    turbo(X, f) {
      const flame = 30 + 12 * X;
      return piece(f[1], 'M70,40h70a12,12 0 0 1 0,40h-70a12,12 0 0 1 0,-40z', '#9aa4b4', '<path d="M78,48h56M78,72h56" stroke="#6c7686" stroke-width="4"/>') +
        piece(f[0], 'M70,46L46,36v48l24,-10z', '#59606e', f[0] && X ? `<path d="M46,44L${46 - flame},60L46,76z" fill="#ff9a2c"/><path d="M46,50L${46 - flame * .55},60L46,70z" fill="#ffe36a"/>` : '') +
        piece(f[2], 'M146,22h12v18h-12zM149,12h6v10h-6z', '#e8683a');
    },
    // a curved yellow blade on two arms; it widens with each level
    plow(X, f) {
      const w = 120 + 8 * X, l = 100 - w / 2, r = 100 + w / 2;
      return piece(f[0], `M${l},40Q100,26 ${r},40L${r - 6},82Q100,70 ${l + 6},82z`, '#ffc83d', `<path d="M${l + 14},70Q100,58 ${r - 14},70" stroke="#2a2a30" stroke-width="5" fill="none" stroke-dasharray="12 8"/>`) +
        piece(f[1], 'M70,74L54,96h12l16,-20z', '#59606e') + piece(f[2], 'M130,74L146,96h-12l-16,-20z', '#59606e');
    },
    // two coil springs under a plate, and the pump between them; taller with each level
    bounce(X, f) {
      const h = 34 + 5 * X, top = 94 - h;
      const coil = x => { let d = ''; for (let y = 94; y > top + 4; y -= 8) d += `M${x - 16},${y}L${x + 16},${y - 4}`; return d; };
      const spring = (have, x) => have ? `<path d="${coil(x)}" stroke="#7ae86a" stroke-width="5" stroke-linecap="round"/>` : dash(`M${x - 16},${top}h32v${h}h-32z`);
      return `<rect x="36" y="${top - 10}" width="128" height="10" rx="4" fill="#59606e"/>` + spring(f[0], 60) + spring(f[1], 140) +
        piece(f[2], `M90,${top + 6}h20v${h - 6}h-20z`, '#e8683a');
    },
    // a striped canopy on its lines, over the pack; wider with each level
    chute(X, f) {
      const w = 120 + 10 * X, l = 100 - w / 2, r = 100 + w / 2;
      return piece(f[0], `M${l},50Q100,-4 ${r},50z`, '#f06046', `<path d="M100,50Q${100 - w * .18},10 100,${8 + 0}Q${100 + w * .18},10 100,50z" fill="#fff"/>`) +
        (f[1] ? `<path d="M${l},50L92,82M100,50L100,82M${r},50L108,82" stroke="#cfe0ff" stroke-width="2.5"/>` : dash(`M${l},50L92,82M${r},50L108,82`)) +
        piece(f[2], 'M86,82h28v16h-28z', '#59606e');
    },
    // a shield of three plates with a cooler; it glows warmer with each level
    shield(X, f) {
      const glow = ['#ff9a2c', '#ffb23c', '#ffc83d', '#ffdc5e', '#fff07a'][Math.max(0, Math.min(4, X - 1))];
      return piece(f[1], 'M48,20h104v34q0,34 -52,50q-52,-16 -52,-50z', '#c45a2a') +
        piece(f[0], 'M100,26l30,0v28q0,24 -30,38q-30,-14 -30,-38v-28z', glow) +
        (f[2] ? '<path d="M86,44h28M86,54h28M86,64h28" stroke="#5fd3e8" stroke-width="5" stroke-linecap="round"/>' : dash('M86,44h28M86,54h28M86,64h28'));
    },
  };
  // RRArt.extra(kind, X, found[]): the glider or any road extra.
  const extra = (kind, X, found) => kind === 'glider' ? glider(X, found) : svg(ground + (ART[kind] ? ART[kind](X, found) : ''));
  return { launcher, car, income, glider, extra };
})();
