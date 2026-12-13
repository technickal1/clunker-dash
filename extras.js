// Clunker Dash's road extras in play: what the Turbo, Snowplow, Bounce springs, Parachute and Heat shield do during a
// run, and how they look on the car. (The Glider is in game.js, which had it first.) Each works by itself once built
// (or, with the "Boosters: on the button" setting, the turbo and parachute wait for a press). Their numbers come from RREcon.stats() (economy.js), so the garage and the sim see the same ones.
// game.js calls these from its game step; they only change S (the car's state) and say what happened.
'use strict';
const RRPlay = (() => {
  // what the snowplow shoves aside without losing speed: kinds of road things and scenery
  const PLOWABLE = new Set(['cone', 'bush', 'snowbank', 'snow', 'tumbleweed', 'sand']);
  // what the heat shield makes harmless: crashes into these dent nothing
  const SHIELDED = new Set(['tree', 'rock', 'lava', 'cactus', 'stump', 'pillar']);

  function reset(S) { S.turbos = 0; S.turboT = 0; S.bounced = false; S.chute = false; S.boing = 0; }
  // Manual boosters (a setting, Nick's trial): the turbo and the parachute wait for the player's button (Down on a
  // remote, the phone's action button) instead of firing by themselves. The rest work by themselves either way.
  let manual = false;
  const setManual = on => { manual = !!on; };
  // the turbo once the launch has worn off a bit, so the only charge isn't spent while the car is still flying along
  const canTurbo = (S, st) => !!st.turbo && !S.air && S.mode === 'run' && S.turboT <= 0 && S.turbos < st.turbo.charges && S.runT > 1.5 && S.v > 1 && S.v < st.top * .75;
  // the parachute only on the way down and fairly near the ground, so it softens a landing rather than floating on
  const canChute = (S, st) => !!st.chute && S.air && !S.gliding && !S.chute && !S.net && S.vy < -2 && (S.high ?? 0) < 6;
  // What the button would do right now ('' when nothing): the phone shows it on its action button.
  function ready(S, st) {
    if (!manual) return '';
    if (canTurbo(S, st)) { const left = st.turbo.charges - S.turbos; return 'Turbo' + (left > 1 ? ' ×' + left : ''); }
    if (canChute(S, st)) return 'Parachute';
    return '';
  }
  // The player pressed the button: fire whatever is ready. True if something fired.
  function fire(S, st, pop) {
    if (!manual) return false;
    if (canTurbo(S, st)) { S.turbos++; S.turboT = st.turbo.time; pop('Turbo!', 'gold'); return true; }
    if (canChute(S, st)) { S.chute = true; pop('Parachute!', 'gold'); return true; }
    return false;
  }

  // Turbo: extra push (m/s²) this step, on the ground. It fires by itself when a climb has slowed the car to under half
  // its top speed, up to charges times a run.
  function push(S, st, slope, DT, pop) {
    if (!st.turbo || S.air || S.mode !== 'run') { S.turboT = 0; return 0; }
    if (S.turboT > 0) { S.turboT -= DT; return st.turbo.push; }
    if (!manual && S.turbos < st.turbo.charges && S.runT > 1.5 && slope > .012 && S.v > 2 && S.v < st.top * .5) {
      S.turbos++; S.turboT = st.turbo.time; pop('Turbo!', 'gold');
      return st.turbo.push;
    }
    return 0;
  }

  // Snowplow: how much of the grass's (or snow's) drag is left, and whether it shoves a thing of this kind aside.
  const drag = st => st.plow ? st.plow.drag : 1;
  // soft: the road says this kind only slows the car (a bush, a tumbleweed, a snowbank), so the blade can shove it.
  function plowed(kind, st, pop, soft) { if (!st.plow || !(soft || PLOWABLE.has(kind))) return false; pop('Plowed!', ''); return true; }

  // Heat shield: the share of speed a crash into this kind keeps, with no dent; null when the shield doesn't cover it.
  // hard: the road says this kind crashes the car, so the shield covers it (nothing can crash a shielded car).
  function shield(kind, st, pop, hard) { if (!st.shield || !(hard || SHIELDED.has(kind))) return null; pop('Shield!', 'gold'); return st.shield.keep; }

  // Parachute, each step in the air: it opens by itself once the car falls fast and is nearly down (not while the glider
  // holds it up), so it softens the landing rather than floating on. It catches the wind: drag (m/s²) while open.
  // Returns the drag, to take off the car's speed.
  function air(S, st, DT, pop, high) {
    S.high = high;
    if (!st.chute || S.gliding) return 0;
    if (!manual && !S.chute && S.vy < -4.5 && high < 3.5) { S.chute = true; pop('Parachute!', 'gold'); }
    if (!S.chute) return 0;
    if (S.vy < -st.chute.sink) S.vy += (-st.chute.sink - S.vy) * Math.min(1, DT * 6);
    return 1.5;
  }

  // Touching down. Returns 'bounce' if the springs sent it back up (it stays in the air), 'hard' for a landing hard
  // enough to cost speed, or '' for a soft one. The parachute lands soft and pushes the car on.
  function land(S, st, pop) {
    if (st.bounce && !S.bounced && S.vy < -1.5) {
      S.vy = st.bounce.hop; S.bounced = true; S.chute = false; S.boing = .3; pop('Boing!', 'gold');
      return 'bounce';
    }
    const soft = S.chute;
    if (soft) S.v += st.chute.boost;
    const hard = !soft && (S.vn ?? S.vy) < -6; // vn: how fast it meets the ground (landing on a downslope is softer)
    S.bounced = false; S.chute = false;
    return hard ? 'hard' : '';
  }

  // ---------- How they look ----------
  // Built once (and again after the TV loses the GPU). Origin at the car's middle on the ground, +z forward.
  let M = null;
  function meshes(gfx) {
    M = {};
    { // the turbo's flame, out of the back; stretched along z by how hard it pushes
      const m = new Mesh(true);
      for (let i = 0; i < 6; i++) {
        const a = i / 6 * 6.2832, b = (i + 1) / 6 * 6.2832, r = .28, p = (t, rr) => [Math.cos(t) * rr, Math.sin(t) * rr, 0];
        m.tri(p(a, r), p(b, r), [0, 0, -1], i & 1 ? [255, 150, 40] : [255, 210, 80], 'flat');
      }
      M.flame = gfx.upload(m, true); // (flat: it glows)
    }
    { // the snowplow's blade, across the front on two arms
      const m = new Mesh(), y = [255, 200, 60], dark = [42, 42, 48], arm = [90, 94, 104];
      m.box(-1.25, .12, 0, 1.25, .95, .16, y, 0, .06);
      for (let i = 0; i < 4; i++) m.box(-1.1 + i * .6, .4, .165, -.85 + i * .6, .65, .18, dark); // hazard stripes
      for (const s of [-1, 1]) m.box(s * .55 - .07, .35, -.5, s * .55 + .07, .5, .05, arm);
      M.blade = gfx.upload(m, true); // live: lit as the car tips, like the car
    }
    { // the parachute: a striped canopy on four lines, above the car
      const m = new Mesh(true), N = 10, R = 2.6, H = 4.4, cols = [[240, 96, 70], [255, 255, 255]];
      for (let i = 0; i < N; i++) {
        const a = i / N * 6.2832, b = (i + 1) / N * 6.2832, rim = (t, r, h) => [Math.cos(t) * r, h, Math.sin(t) * r];
        m.tri(rim(a, R, H), rim(b, R, H), [0, H + 1.1, 0], cols[i & 1]); // (no 'from': lit on both sides)
        m.quad(rim(a, R, H), rim(b, R, H), rim(b, R * .92, H - .45), rim(a, R * .92, H - .45), cols[i & 1].map(v => v * .8));
      }
      for (const [x, z] of [[-1, 1], [1, 1], [-1, -1], [1, -1]]) m.tri([x * .7, 1.5, z * .9], [x * .72, 1.5, z * .9], [x * R * .7, H - .2, z * R * .7], [220, 225, 235], 'flat');
      M.canopy = gfx.upload(m, true);
    }
  }
  // Draws whatever is showing. place(x, y, z, yaw, pitch, roll, sx, sy, sz) gives a matrix in the car's frame.
  let chuteOpen = 0;
  function draw(gfx, S, st, save, place, dt) {
    if (!M) return;
    if (st ? st.plow : save.plow) gfx.draw(M.blade, place(0, 0, 2.15)); // only where the plow works (its own road)
    if (S.turboT > 0) gfx.draw(M.flame, place(0, .55, -2.2, 0, 0, 0, 1, 1, 1.6 + Math.random() * .8));
    chuteOpen += ((S.chute ? 1 : 0) - chuteOpen) * Math.min(1, dt * 6);
    if (chuteOpen > .03) gfx.draw(M.canopy, place(0, 0, -.3, 0, 0, 0, chuteOpen, .4 + .6 * chuteOpen, chuteOpen));
  }

  return { PLOWABLE, SHIELDED, reset, push, drag, plowed, shield, air, land, meshes, draw, setManual, ready, fire };
})();
if (typeof module !== 'undefined') module.exports = RRPlay;
