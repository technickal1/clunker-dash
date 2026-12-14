// Three.js settings test. Does nothing unless the page's address has ?three.
//
// It answers "could Clunker Dash draw with Three.js on the Chromecast, and at what look?" with the real game: the
// game's own drawing calls (gfx.js's begin, draw, shadow, end) are sent to a Three.js renderer instead, so the road,
// its scenery, the car and the camera are exactly the game's. Then it steps through looks, from the game's look today
// to a cartoon look with real shadows, and times each one:
//   baked    the game's look today (light baked into the colors, no lighting work per pixel), through Three.js
//   lambert  real lighting on every surface, per pixel (sun + sky), the game's own fake shadows
//   toon     cartoon shading in 3 bands, ink outline round the car
//   shadow1k toon + real shadows from the sun (1024 map, soft edges), trees and the car cast them
//   shadow2k toon + 2048 shadow map, film-like color (ACES)
// Results go to the log as "BENCH {json}" (tv/bench.sh three prints them from the TV):
//   index.html?three=auto             Meadow Hills and Desert Canyon, every look, ~8 s each, then "BENCH DONE"
//   index.html?three=toon&road=1      one look on one road, measured every 10 s until closed
//   &aa=1 smooth edges (antialiasing) for the whole test; &scale=.75 draws at 75% resolution
// Saves are never written during the test, so the family's games are left as they were.
(() => {
  if (typeof location === 'undefined' || !/[?&]three\b/.test(location.search || '') || !window.Gfx || !window.THREE) return;
  const T = window.THREE, Q = new URLSearchParams(location.search);
  try { Storage.prototype.setItem = function () {}; } catch {}
  window.rrFixedScale = +Q.get('scale') || 1;

  const LOOKS = ['baked', 'lambert', 'toon', 'shadow1k', 'shadow2k'];
  let look = LOOKS.includes(Q.get('three')) ? Q.get('three') : 'baked';

  window.Gfx = function (canvas, opts) {
    const R = new T.WebGLRenderer({ canvas, antialias: Q.get('aa') === '1', powerPreference: 'high-performance', alpha: false, stencil: false });
    T.ColorManagement.enabled = false; R.outputColorSpace = T.LinearSRGBColorSpace; // the game's colors are used as they are
    R.setPixelRatio(1); R.shadowMap.type = T.PCFSoftShadowMap; R.info.autoReset = true;
    const scene = new T.Scene(); scene.matrixWorldAutoUpdate = false;
    const fog = new T.Fog(0xc7e3f7, 70, 340); scene.fog = fog;
    const cam = new T.PerspectiveCamera(); cam.matrixAutoUpdate = false; cam.matrixWorldAutoUpdate = false;
    const hemi = new T.HemisphereLight(0x9ea1ab, 0x807a73, Math.PI), sun = new T.DirectionalLight(0x8c8578, Math.PI); // (Three.js divides by pi)
    hemi.updateMatrixWorld();
    sun.matrixAutoUpdate = true; scene.add(hemi, sun, sun.target);
    sun.shadow.camera.left = -35; sun.shadow.camera.right = 35; sun.shadow.camera.top = 35; sun.shadow.camera.bottom = -35; sun.shadow.camera.near = 1; sun.shadow.camera.far = 160; sun.shadow.bias = -.0006; sun.shadow.normalBias = .03;
    const grad = (() => { const c = new Uint8Array([90, 170, 255]); const t = new T.DataTexture(c, 3, 1, T.RedFormat); t.minFilter = t.magFilter = T.NearestFilter; t.needsUpdate = true; return t; })();
    // one material per kind of thing; a look change swaps them all
    const MAT = {};
    function materials() {
      for (const k in MAT) MAT[k].dispose();
      const lit = look === 'lambert' ? p => new T.MeshLambertMaterial(p) : look === 'baked' ? null : p => new T.MeshToonMaterial({ ...p, gradientMap: grad });
      MAT.scenery = look === 'baked' ? new T.MeshBasicMaterial({ vertexColors: true }) : lit({ vertexColors: true });
      MAT.live = look === 'baked' ? MAT.scenery : lit({ vertexColors: true });
      MAT.mul = new T.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, blending: T.CustomBlending, blendSrc: T.DstColorFactor, blendDst: T.ZeroFactor, fog: false });
      MAT.ink = new T.MeshBasicMaterial({ color: 0x1a1020, side: T.BackSide, fog: true });
      const shadows = look.startsWith('shadow'); R.shadowMap.enabled = shadows;
      sun.castShadow = shadows; const sz = look === 'shadow2k' ? 2048 : 1024;
      if (sun.shadow.mapSize.x !== sz) { sun.shadow.mapSize.set(sz, sz); sun.shadow.map?.dispose(); sun.shadow.map = null; }
      R.toneMapping = look === 'shadow2k' ? T.ACESFilmicToneMapping : T.NoToneMapping;
      for (const h of handles) h.refit();
    }
    const handles = new Set();
    const bakedColor = (t, j, k) => Math.min(255, t[j + 3 + k] * (t[j + 6] ? 1 : bake(t[j], t[j + 1], t[j + 2], k))) / 255;
    const realShadows = () => look.startsWith('shadow');
    let frameNo = 0, mul = false, ghost = null, lastW = 0, lastH = 0;
    const vp = M4.make(), proj = M4.make(), view = M4.make(), tmp = new T.Matrix4();
    let shadowGeo = null, shadowMesh = null;
    const g = {
      gl: R.getContext(), canvas, three: R,
      upload(mesh, live = false) {
        const n = mesh.count, f = mesh.f, t = mesh.t, pos = new Float32Array(f), col = new Float32Array(n * 3), base = new Float32Array(n * 3), nor = new Float32Array(n * 3);
        for (let i = 0; i < n; i++) {
          const j = (i / 3 | 0) * 7, flat = t[j + 6];
          for (let k = 0; k < 3; k++) { col[i * 3 + k] = bakedColor(t, j, k); base[i * 3 + k] = t[j + 3 + k] / 255; }
          if (flat) { nor[i * 3 + 1] = 1; } else { nor[i * 3] = t[j]; nor[i * 3 + 1] = t[j + 1]; nor[i * 3 + 2] = t[j + 2]; }
        }
        const geo = new T.BufferGeometry(); geo.setAttribute('position', new T.BufferAttribute(pos, 3)); geo.setAttribute('normal', new T.BufferAttribute(nor, 3)); geo.setAttribute('color', new T.BufferAttribute(col, 3));
        geo.computeBoundingSphere();
        const h = { n, live, geo, pool: [], mpool: [], used: 0, mused: 0,
          refit() { // baked colors for the baked look; the plain colors, lit by Three.js, otherwise
            geo.attributes.color.array.set(look === 'baked' ? col : base); geo.attributes.color.needsUpdate = true;
            for (const o of this.pool) { o.material = live ? MAT.live : MAT.scenery; o.castShadow = realShadows(); o.receiveShadow = realShadows(); if (o.ink) o.ink.visible = false; }
          },
          free() { for (const o of [...this.pool, ...this.mpool]) { scene.remove(o); if (o.ink) scene.remove(o.ink); } geo.dispose(); handles.delete(this); this.n = 0; } };
        handles.add(h); h.refit(); return h;
      },
      sky(top, fc, near, far) { scene.background = new T.Color(fc[0], fc[1], fc[2]); fog.color.setRGB(fc[0], fc[1], fc[2]); fog.near = near; fog.far = far; },
      light(r) { setRig(r); const s = RIG.sun, k = RIG.sky, gr = RIG.ground; sun.color.setRGB(s[0], s[1], s[2]); hemi.color.setRGB(k[0], k[1], k[2]); hemi.groundColor.setRGB(gr[0], gr[1], gr[2]); },
      get LIGHT() { return LIGHT; },
      begin(w, h, ex, ey, ez, ax, ay, az, fov = 1.0, shift = 0, x = 0, y = 0) {
        frameNo++; mul = false; ghost = null;
        for (const o of handles) { o.used = 0; o.mused = 0; }
        if (lastW !== canvas.width || lastH !== canvas.height) { lastW = canvas.width; lastH = canvas.height; R.setSize(lastW, lastH, false); }
        R.setViewport(x, y, w, h);
        M4.mul(vp, M4.persp(proj, fov, w / h, 1, 900, shift), M4.look(view, ex, ey, ez, ax, ay, az));
        cam.projectionMatrix.fromArray(proj); cam.projectionMatrixInverse.copy(cam.projectionMatrix).invert();
        cam.matrixWorldInverse.fromArray(view); cam.matrixWorld.copy(cam.matrixWorldInverse).invert();
        // the sun's shadow box follows what the camera looks at
        sun.target.position.set(ax, ay, az + 18); sun.position.set(ax + LIGHT[0] * 80, ay + LIGHT[1] * 80, az + 18 + LIGHT[2] * 80);
        sun.updateMatrixWorld(); sun.target.updateMatrixWorld();
      },
      fog() {}, lit() {},
      draw(o, m) {
        if (!o || !o.n || ghost === 'depth') return;
        if (mul && realShadows()) return; // the trees' baked shadows: real ones replace them
        const list = mul ? o.mpool : o.pool, i = mul ? o.mused++ : o.used++;
        let mesh = list[i];
        if (!mesh) {
          mesh = new T.Mesh(o.geo, mul ? MAT.mul : o.live ? MAT.live : MAT.scenery); mesh.matrixAutoUpdate = false; mesh.matrixWorldAutoUpdate = false;
          if (mul) mesh.renderOrder = 5; else { mesh.castShadow = mesh.receiveShadow = realShadows(); }
          if (o.live && !mul) { mesh.ink = new T.Mesh(o.geo, MAT.ink); mesh.ink.matrixAutoUpdate = false; mesh.ink.visible = false; scene.add(mesh.ink); }
          list.push(mesh); scene.add(mesh);
        }
        mesh.matrixWorld.fromArray(m); mesh.visible = true; mesh.frame = frameNo;
        if (mesh.ink) { const on = look !== 'baked' && look !== 'lambert'; mesh.ink.visible = on; if (on) mesh.ink.matrixWorld.fromArray(m).multiply(tmp.makeScale(1.06, 1.06, 1.06)); }
      },
      ghost(pass) { ghost = pass; },
      project(x, y, z, out = [0, 0]) {
        const w = vp[3] * x + vp[7] * y + vp[11] * z + vp[15]; if (w < .1) return null;
        out[0] = (vp[0] * x + vp[4] * y + vp[8] * z + vp[12]) / w; out[1] = (vp[1] * x + vp[5] * y + vp[9] * z + vp[13]) / w; return out;
      },
      multiply(on) { mul = on; },
      shadow(xyz, k, n, m) { // the car's own shadow; with real shadows the car casts one itself
        if (!n || realShadows()) { if (shadowMesh) shadowMesh.visible = false; return; }
        if (!shadowGeo || shadowGeo.attributes.position.count < n) {
          if (shadowMesh) scene.remove(shadowMesh);
          shadowGeo = new T.BufferGeometry(); shadowGeo.setAttribute('position', new T.BufferAttribute(new Float32Array(n * 6), 3)); shadowGeo.setAttribute('color', new T.BufferAttribute(new Float32Array(n * 6), 3));
          shadowMesh = new T.Mesh(shadowGeo, MAT.mul); shadowMesh.matrixAutoUpdate = false; shadowMesh.matrixWorldAutoUpdate = false; shadowMesh.frustumCulled = false; shadowMesh.renderOrder = 6; scene.add(shadowMesh);
        }
        const p = shadowGeo.attributes.position, c = shadowGeo.attributes.color;
        for (let i = 0; i < n * 3; i++) p.array[i] = xyz[i];
        for (let i = 0; i < n; i++) { const a = k[i]; c.array[i * 3] = a; c.array[i * 3 + 1] = a; c.array[i * 3 + 2] = Math.min(1, a * 1.06 + .02); }
        p.needsUpdate = c.needsUpdate = true; shadowGeo.setDrawRange(0, n); shadowMesh.material = MAT.mul; shadowMesh.matrixWorld.fromArray(m); shadowMesh.visible = true; shadowMesh.frame = frameNo;
      },
      end() {
        // anything not drawn this frame is hidden
        for (const o of handles) { for (const x of o.pool) if (x.frame !== frameNo) { x.visible = false; if (x.ink) x.ink.visible = false; } for (const x of o.mpool) if (x.frame !== frameNo) x.visible = false; }
        if (shadowMesh && shadowMesh.frame !== frameNo) shadowMesh.visible = false;
        R.render(scene, cam);
      },
      setLook(l) { look = l; materials(); },
      get calls() { return R.info.render.calls; }, get tris() { return R.info.render.triangles; },
    };
    materials();
    window.rrThree = g;
    return g;
  };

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
    const gl = G.gl; console.log('BENCH ' + JSON.stringify({ three: T.REVISION, webgl: gl instanceof WebGL2RenderingContext ? 2 : 1, gpu: (() => { const e = gl.getExtension('WEBGL_debug_renderer_info'); return e ? gl.getParameter(e.UNMASKED_RENDERER_WEBGL) : '?'; })(), aa: Q.get('aa') === '1' }));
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
