// Split-screen frame-rate test (multiplayer plan, phase 0). Does nothing unless the page's address has ?split.
//
// It measures what 2 to 4 players on one TV would cost before any multiplayer is built: the game draws its frame as
// usual, this records every drawing call, then plays the frame back once per player into that player's part of the
// screen (four tall lanes side by side, or four quadrants). Each view gets the same scenery as the one real view, which
// is what each player's own camera would cost. Cuts that might be needed are switchable, so one run shows which ones
// reach a steady 30 fps on the Chromecast:
//   reach   share of the road ahead that is drawn (1 = all, .6 = the nearest 60%, with the fog brought in to match)
//   shade   0 = no tree and rock shadows (the car keeps its own)
//   ghosts  extra cars drawn in each view (other players' cars near you), as full cars: the worst case
// Results go to the log as "BENCH {json}" (tv/bench.sh prints them from the TV):
//   index.html?split=auto            every road, every layout below, ~9 s each, then "BENCH DONE"
//   index.html?split=lanes&n=4&reach=.6&shade=0&ghosts=3&road=2    one setting, shown until closed
// Saves are never written during the test, so the family's games are left as they were.
(() => {
  if (typeof location === 'undefined' || !/[?&]split\b/.test(location.search || '') || !window.Gfx) return; // (the bots' sim loads the page without an address)
  const Q = new URLSearchParams(location.search);
  try { Storage.prototype.setItem = function () {}; } catch {}
  window.rrFixedScale = +Q.get('scale') || 1; // game.js draws at this resolution and doesn't step it down

  const LAYOUTS = [ // what auto runs, on every road
    { name: 'one', views: 1, layout: 'full', reach: 1, shade: 1, ghosts: 0 },
    { name: 'lanes4', views: 4, layout: 'lanes', reach: 1, shade: 1, ghosts: 3 },
    { name: 'lanes4-cut', views: 4, layout: 'lanes', reach: .6, shade: 0, ghosts: 3 },
    { name: 'quads4', views: 4, layout: 'quads', reach: 1, shade: 1, ghosts: 3 },
    { name: 'quads4-cut', views: 4, layout: 'quads', reach: .6, shade: 0, ghosts: 3 },
    { name: 'lanes2', views: 2, layout: 'lanes', reach: 1, shade: 1, ghosts: 1 },
  ];
  const one = { name: 'custom', views: +Q.get('n') || 4, layout: Q.get('split') === 'quads' ? 'quads' : 'lanes', reach: +(Q.get('reach') || 1), shade: +(Q.get('shade') ?? 1), ghosts: +(Q.get('ghosts') ?? 3) };
  let cfg = Q.get('split') === 'auto' ? LAYOUTS[0] : one;

  // where view i of n sits, in pixels from the bottom left (WebGL's way round)
  function rect(i, n, W, H) {
    if (n === 1) return [0, 0, W, H];
    if (cfg.layout === 'quads' && n === 4) { const w = W >> 1, h = H >> 1; return [(i & 1) * w, (i < 2 ? 1 : 0) * h, w, h]; }
    const w = Math.floor(W / n); return [i * w, 0, w, H];
  }

  const real = window.Gfx;
  window.Gfx = function (canvas, opts) {
    const g = real(canvas, opts), gl = canvas.getContext('webgl'), I = [];
    let frame = null, skyArgs = [0, 0, 70, 340], pool = [], used = 0, shadows = [];
    const keep = m => { const c = pool[used] || (pool[used] = new Float32Array(16)); used++; c.set(m); return c; };
    const isI = m => m[0] === 1 && m[5] === 1 && m[10] === 1 && m[15] === 1 && !m[1] && !m[2] && !m[4] && !m[6] && !m[8] && !m[9] && !m[12] && !m[13] && !m[14];
    const w = Object.create(g);
    w.sky = (...a) => { skyArgs = a; return g.sky(...a); };
    w.begin = (...a) => { frame = { begin: a, list: [] }; used = 0; };
    w.fog = (...a) => frame ? frame.list.push(['fog', a]) : g.fog(...a);
    w.lit = k => frame ? frame.list.push(['lit', k]) : g.lit(k);
    w.multiply = on => frame ? frame.list.push(['mul', on]) : g.multiply(on);
    w.draw = (o, m) => { if (!o || !o.n) return; if (!frame) return g.draw(o, m); frame.list.push(['draw', o, keep(m), isI(m)]); };
    w.shadow = (xyz, k, n, m) => {
      if (!frame) return g.shadow(xyz, k, n, m);
      const s = shadows[frame.list.length] || (shadows[frame.list.length] = { xyz: new Float32Array(0), k: new Float32Array(0) });
      if (s.xyz.length < n * 3) { s.xyz = new Float32Array(n * 6); s.k = new Float32Array(n * 2); }
      s.xyz.set(xyz.subarray ? xyz.subarray(0, n * 3) : xyz.slice(0, n * 3)); s.k.set(k.subarray ? k.subarray(0, n) : k.slice(0, n));
      frame.list.push(['shadow', s, n, keep(m)]);
    };
    w.end = () => { const f = frame; frame = null; if (f) replay(f); };
    const mG = new Float32Array(16), mT = M4.make();
    function replay(f) {
      const W = gl.drawingBufferWidth, H = gl.drawingBufferHeight, n = cfg.views, [, , ex, ey, ez, ax, ay, az, fov = 1, ...rest] = f.begin;
      // the road's pieces come first, in order from behind the car to far ahead, then their shadows
      const L = f.list, nPieces = Math.max(0, L.findIndex(c => c[0] !== 'draw' || !c[3]));
      // then the trees' and rocks' shadows, between a multiply on and off
      const shadeOn = L[nPieces] && L[nPieces][0] === 'mul' && L[nPieces][1] ? nPieces : -1;
      const shadeOff = shadeOn < 0 ? -1 : L.findIndex((c, i) => i > shadeOn && c[0] === 'mul' && !c[1]);
      const keepPieces = Math.ceil(nPieces * cfg.reach), keepShades = Math.ceil((shadeOff - shadeOn - 1) * cfg.reach);
      const carFrom = L.findIndex(c => c[0] === 'shadow');
      for (let v = 0; v < n; v++) {
        const [x, y, vw, vh] = rect(v, n, W, H);
        // a tall lane opens its view taller, as the portrait camera does, to see the road's width
        const vfov = vh > vw * 1.05 ? Math.min(1.6, Math.max(1, 2 * Math.atan(.48 * vh / vw))) + (fov - 1) * .6 : fov;
        gl.enable(gl.SCISSOR_TEST); gl.scissor(x, y, vw, vh);
        g.begin(vw, vh, ex, ey, ez, ax, ay, az, vfov, ...rest);
        gl.viewport(x, y, vw, vh);
        if (cfg.reach < 1) g.fog(skyArgs[2] * cfg.reach, skyArgs[3] * cfg.reach);
        for (let i = 0; i < L.length; i++) {
          const c = L[i];
          if (i < nPieces) { if (i < keepPieces) g.draw(c[1], c[2]); continue; }
          if (shadeOn >= 0 && i >= shadeOn && i <= shadeOff) {
            if (!cfg.shade) continue;
            if (c[0] === 'draw' && i - shadeOn - 1 >= keepShades) continue;
          }
          if (c[0] === 'fog') { const k = c[1][0] < 300 ? cfg.reach : 1; g.fog(c[1][0] * k, c[1][1] * k); }
          else if (c[0] === 'lit') g.lit(c[1]);
          else if (c[0] === 'mul') g.multiply(c[1]);
          else if (c[0] === 'shadow') g.shadow(c[1].xyz, c[1].k, c[2], c[3]);
          else if (c[0] === 'draw') {
            g.draw(c[1], c[2]);
            // other players' cars near this one: the car's own parts again, a little to the side and ahead
            if (carFrom >= 0 && i > carFrom && c[1].live) for (let j = 1; j <= cfg.ghosts; j++) {
              M4.place(mT, j & 1 ? 3.2 : -3.2, 0, 7 * j); M4.mul(mG, mT, c[2]); g.draw(c[1], mG);
            }
          }
        }
        g.end();
      }
      gl.disable(gl.SCISSOR_TEST); gl.viewport(0, 0, W, H);
    }
    return w;
  };

  // ---------- Driving the test ----------
  const wait = ms => new Promise(r => setTimeout(r, ms));
  let hold = false;
  (function keepGoing() { requestAnimationFrame(keepGoing); const S = window.rrDebug?.S; if (hold && S && (S.mode === 'run' || S.mode === 'stop')) { S.mode = 'run'; S.v = 32; S.u = 0; S.vu = 0; S.drift = 0; } })();
  async function launch(road) {
    const D = window.rrDebug; hold = false;
    D.setRoad(road); D.setMode('ready'); await wait(400);
    D.press('Enter', true); await wait(700); D.press('Enter', false); await wait(300);
    const end = D.roads[road].flags.at(-1); D.S.d = Math.max(60, Math.min(end * .3, end - 400)); hold = true;
  }
  async function measure(ms) {
    const t = []; let last = 0, on = true;
    (function tick(now) { if (!on) return; if (last) t.push(now - last); last = now; requestAnimationFrame(tick); })(0);
    await wait(ms); on = false;
    const s = t.slice().sort((a, b) => a - b), sum = t.reduce((a, b) => a + b, 0);
    return { fps: +(1000 * t.length / sum).toFixed(1), p95ms: +(s[Math.floor(s.length * .95)] || 0).toFixed(1), worstMs: +(s.at(-1) || 0).toFixed(1) };
  }
  async function run() {
    for (let i = 0; i < 300 && !window.rrDebug; i++) await wait(100);
    const D = window.rrDebug; if (!D) return console.log('BENCH no game');
    const roads = Q.has('road') ? [+Q.get('road')] : D.roads.map((_, i) => i);
    const auto = Q.get('split') === 'auto', list = auto ? LAYOUTS : [one], ms = +(Q.get('ms') || 7000);
    for (const road of roads) for (const c of list) {
      cfg = c; await launch(road); await wait(1500);
      const r = await measure(ms);
      console.log('BENCH ' + JSON.stringify({ road: D.roads[road].name, set: c.name, views: c.views, layout: c.layout, reach: c.reach, shade: c.shade, ghosts: c.ghosts, ...r, trisPerView: D.visTris(), px: innerWidth + 'x' + innerHeight, scale: window.rrFixedScale }));
      if (!auto) { while (true) { await wait(10000); console.log('BENCH ' + JSON.stringify({ road: D.roads[road].name, set: c.name, ...(await measure(5000)) })); } }
    }
    console.log('BENCH DONE');
  }
  run();
})();
