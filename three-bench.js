// Three.js settings test. Does nothing unless the page's address has ?three.
//
// It answers "what can the Chromecast draw with Three.js?" with the real game: three-gfx.js draws the game's own road,
// scenery, car and camera with Three.js, and this steps through its looks and times each one:
//   baked              Classic's look (light baked into the colors), drawn by Three.js: what Three.js itself costs
//   toon               cartoon shading per pixel, ink outline round the car, sky dome and clouds
//   showcase           toon + Meadow's swaying grass, flowers, butterflies and pollen, painted shadows (the TV's Showcase)
//   showcase-hd        the same with real sun shadows, 2048 map (Showcase on phones, tablets and computers)
// Results go to the log as "BENCH {json}" (tv/bench.sh three prints them from the TV):
//   index.html?three=auto              Meadow Hills and Desert Canyon, every look, ~8 s each, then "BENCH DONE"
//   index.html?three=showcase&road=0   one look on one road, measured every 10 s until closed
//   &looks=a,b  only those looks; &aa=1 smooth edges; &scale=.75 draws at 75% resolution
// Saves are never written during the test, so the family's games are left as they were.
(() => {
  if (typeof location === 'undefined' || !/[?&]three\b/.test(location.search || '') || !window.rrLooks) return;
  const Q = new URLSearchParams(location.search);
  try { Storage.prototype.setItem = function () {}; } catch {}
  window.rrFixedScale = +Q.get('scale') || 1;

  const LOOKS = Q.get('looks') ? Q.get('looks').split(',') : ['baked', 'toon', 'showcase', 'showcase-live', 'showcase-hd'];
  let look = window.rrLooks?.includes(Q.get('three')) ? Q.get('three') : 'showcase';
  window.rrLook = look;

  // ---------- Driving the test (as split-bench.js does) ----------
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
    const D = window.rrDebug, G = window.rrThree; if (!D || !G) return console.log('BENCH no game ' + (G ? '' : '(Three.js did not start)'));
    const gl = G.gl; console.log('BENCH ' + JSON.stringify({ three: THREE.REVISION, webgl: gl instanceof WebGL2RenderingContext ? 2 : 1, gpu: (() => { const e = gl.getExtension('WEBGL_debug_renderer_info'); return e ? gl.getParameter(e.UNMASKED_RENDERER_WEBGL) : '?'; })(), aa: Q.get('aa') === '1' }));
    const auto = Q.get('three') === 'auto', roads = Q.has('road') ? [+Q.get('road')] : auto ? [0, 1] : [0], looks = auto ? LOOKS : [look], ms = +(Q.get('ms') || 7000);
    for (const road of roads) for (const l of looks) {
      G.setLook(l); await launch(road); await wait(1500);
      const r = await measure(ms);
      console.log('BENCH ' + JSON.stringify({ road: D.roads[road].name, look: l, ...r, calls: G.calls, tris: G.tris, px: G.canvas.width + 'x' + G.canvas.height, aa: Q.get('aa') === '1' }));
      if (!auto) { while (true) { await wait(10000); console.log('BENCH ' + JSON.stringify({ road: D.roads[road].name, look: l, ...(await measure(5000)) })); } }
    }
    console.log('BENCH DONE');
  }
  run();
})();
