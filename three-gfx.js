// Showcase graphics: Clunker Dash drawn with Three.js. Loaded only when Settings > Graphics is Showcase (or for the
// Three.js test, three-bench.js). It replaces gfx.js's renderer with one that has the same calls (upload, begin, draw,
// shadow, end...), so game.js doesn't change: the road, its scenery, the car and the camera are the game's own.
// What it adds over Classic:
//   - real lighting per pixel in cartoon bands (toon shading), with an ink outline round the car
//   - on phones, tablets and computers, real shadows from the sun (the car, trees and rocks cast them, also onto the
//     car itself). Not on the TV: they cost the Chromecast 40 of its 60 fps (tv/bench.sh three), so it keeps the painted ones
//   - a sky with a sun glow and drifting clouds
//   - on Meadow Hills (the showcase road): grass that sways in the wind, wildflowers, butterflies (the floating pollen went: Nick, 2026-12-15, it read as white blobs)
// The look can be changed while playing (three-bench.js steps through them): baked = Classic's look through Three.js.
'use strict';
(() => {
  const T = window.THREE, real = window.Gfx;
  if (!T || !real) return;
  const Q = new URLSearchParams(location.search);
  // looks: baked (Classic's look), lambert (lit per pixel), toon (cartoon bands + outline), rich (toon + shadows + sky),
  // showcase (rich + Meadow's grass, flowers and butterflies). shadow: the shadow map's size (0 = none).
  const LOOKS = {
    baked: { lit: 0, ink: 0, shadow: 0, sky: 0, show: 0 },
    lambert: { lit: 1, ink: 0, shadow: 0, sky: 0, show: 0 },
    toon: { lit: 2, ink: 1, shadow: 0, sky: 1, show: 0 },
    // the TV's: the scenery's cartoon bands are worked out once when it's built (band), not for every pixel every frame,
    // and no real sun shadows (they cost the Chromecast 40 of its 60 fps); the car is still lit live
    showcase: { lit: 3, ink: 0, shadow: 0, sky: 1, show: 1 },
    'showcase-live': { lit: 2, ink: 0, shadow: 0, sky: 1, show: 1 }, // the same with the scenery lit per pixel
    'showcase-hd': { lit: 2, ink: 0, shadow: 2048, sky: 1, show: 1 }, // phones, tablets and computers: real sun shadows too
  };
  // (Nick, 2026-12-14: no ink outline on the car and glider in Showcase. ?ink=1 or g.setInk(true) brings it back.)
  window.rrLooks = Object.keys(LOOKS);

  window.Gfx = function (canvas, opts = {}) {
    const DEF = window.rrTV ? 'showcase' : 'showcase-hd';
    let R;
    try { R = new T.WebGLRenderer({ canvas, antialias: !!opts.aa || Q.get('aa') === '1', powerPreference: 'high-performance', alpha: false, stencil: false }); }
    catch (e) { console.log('Three.js failed (' + e.message + '), using Classic'); window.rrRichFailed = true; return real(canvas, opts); }
    let L = LOOKS[Q.get('look')] || LOOKS[window.rrLook] || LOOKS[DEF], lookName = LOOKS[Q.get('look')] ? Q.get('look') : LOOKS[window.rrLook] ? window.rrLook : DEF;
    T.ColorManagement.enabled = false; R.outputColorSpace = T.LinearSRGBColorSpace; // the game's colors, as they are
    R.setPixelRatio(1); R.shadowMap.type = T.PCFShadowMap;
    const scene = new T.Scene(); scene.matrixWorldAutoUpdate = false;
    const fog = new T.Fog(0xc7e3f7, 70, 340); scene.fog = fog;
    const cam = new T.PerspectiveCamera(); cam.matrixAutoUpdate = false; cam.matrixWorldAutoUpdate = false;
    const hemi = new T.HemisphereLight(0x9ea1ab, 0x807a73, Math.PI), sun = new T.DirectionalLight(0x8c8578, Math.PI); // (Three.js divides light by pi)
    hemi.updateMatrixWorld(); scene.add(hemi, sun, sun.target);
    const sc = sun.shadow.camera; sc.left = -26; sc.right = 26; sc.top = 30; sc.bottom = -22; sc.near = 1; sc.far = 140;
    sun.shadow.bias = -.0008; sun.shadow.normalBias = .04;
    const grad = (() => { const t = new T.DataTexture(new Uint8Array([105, 185, 255]), 3, 1, T.RedFormat); t.minFilter = t.magFilter = T.NearestFilter; t.needsUpdate = true; return t; })();
    const clock = { t: 0, last: performance.now() };

    // ---- materials, one per kind of thing; a look change swaps them all ----
    const MAT = {};
    function materials() {
      for (const k in MAT) MAT[k].dispose?.();
      const lit = L.lit === 1 ? p => new T.MeshLambertMaterial(p) : L.lit >= 2 ? p => new T.MeshToonMaterial({ ...p, gradientMap: grad }) : p => new T.MeshBasicMaterial(p);
      MAT.scenery = L.lit === 3 ? new T.MeshBasicMaterial({ vertexColors: true }) : lit({ vertexColors: true }); MAT.live = L.lit ? lit({ vertexColors: true }) : MAT.scenery;
      MAT.mul = new T.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, blending: T.CustomBlending, blendSrc: T.DstColorFactor, blendDst: T.ZeroFactor, fog: false, side: T.DoubleSide });
      MAT.ink = inkMaterial();
      R.shadowMap.enabled = !!L.shadow; sun.castShadow = !!L.shadow;
      if (L.shadow && sun.shadow.mapSize.x !== L.shadow) { sun.shadow.mapSize.set(L.shadow, L.shadow); sun.shadow.map?.dispose(); sun.shadow.map = null; }
      for (const h of handles) h.refit();
      sky.visible = !!L.sky; cloudMesh.visible = !!L.sky;
      show.group.visible = false; show.cheap(L.lit === 3);
    }
    // The ink outline: each live mesh's solid parts drawn again in ink, pushed out along their corners' smoothed
    // normals by a fixed width and showing only their far side (the "inverted hull"). The outline is the same width all
    // round and hugs every part. (It used to be a copy scaled up 6% from the model's origin, which slid off thin or
    // far-out parts: the glider's sail turned black and the car's back end got a doubled, offset edge.)
    const INK_W = .045; // meters
    function inkMaterial() {
      const m = new T.MeshBasicMaterial({ color: 0x140c1a, side: T.BackSide });
      m.onBeforeCompile = sh => { sh.vertexShader = sh.vertexShader.replace('#include <begin_vertex>', 'vec3 transformed = position + normal * ' + INK_W.toFixed(4) + ';'); };
      m.customProgramCacheKey = () => 'ink';
      return m;
    }
    /** The ink's geometry for a mesh: its solid faces only (not glowing flat ones, nor paper-thin two-sided ones, which
     * have no inside to outline), each corner moved along the average of the normals of the faces that meet there. */
    function inkGeometry(f, t, n) {
      const faces = n / 3, keep = [], key = (i) => Math.round(f[i] * 1e4) + ',' + Math.round(f[i + 1] * 1e4) + ',' + Math.round(f[i + 2] * 1e4);
      const same = (a, b) => { for (let k = 0; k < 3; k++) if (Math.abs(f[a + k] - f[b + k]) > 1e-6) return false; return true; };
      for (let q = 0; q < faces; q++) {
        if (t[q * 7 + 6]) continue; // flat: glows, no outline
        const a = q * 9, nx = q + 1 < faces ? a + 9 : -1, pv = q > 0 ? a - 9 : -1;
        // a two-sided face is stored as the face then its twin, wound the other way (a, c, b)
        const twin = o => o >= 0 && same(a, o) && same(a + 3, o + 6) && same(a + 6, o + 3);
        if (twin(nx) || twin(pv)) continue;
        keep.push(q);
      }
      const sum = new Map(); // corner -> its faces' different normals
      for (const q of keep) for (let c = 0; c < 3; c++) {
        const k = key(q * 9 + c * 3), N = [t[q * 7], t[q * 7 + 1], t[q * 7 + 2]]; let l = sum.get(k); if (!l) sum.set(k, l = []);
        if (!l.some(o => o[0] * N[0] + o[1] * N[1] + o[2] * N[2] > .999)) l.push(N);
      }
      const avg = new Map(); for (const [k, l] of sum) { let x = 0, y = 0, z = 0; for (const N of l) { x += N[0]; y += N[1]; z += N[2]; } const d = Math.hypot(x, y, z); avg.set(k, d < 1e-4 ? l[0] : [x / d, y / d, z / d]); }
      const pos = new Float32Array(keep.length * 9), nor = new Float32Array(keep.length * 9);
      keep.forEach((q, i) => { for (let c = 0; c < 9; c++) pos[i * 9 + c] = f[q * 9 + c]; for (let c = 0; c < 3; c++) nor.set(avg.get(key(q * 9 + c * 3)), i * 9 + c * 3); });
      const g = new T.BufferGeometry(); g.setAttribute('position', new T.BufferAttribute(pos, 3)); g.setAttribute('normal', new T.BufferAttribute(nor, 3)); g.computeBoundingSphere();
      return g;
    }
    const handles = new Set();
    let ink = Q.get('ink') === '1' ? true : Q.get('ink') === '0' ? false : null; // null: the look decides
    let frameNo = 0, mul = false, ghost = null, lastW = 0, lastH = 0;
    const vp = M4.make(), proj = M4.make(), view = M4.make();
    let shadowGeo = null, shadowMesh = null;
    let contactGeo = null, contactMesh = null; // the car's contact shadow (under its tires): drawn in every look

    // ---- the sky: a dome from the fog's color at the horizon to the sky's at the top, glowing toward the sun ----
    const skyU = { top: { value: new T.Color(.4, .66, .96) }, bot: { value: new T.Color(.8, .9, .97) }, sunDir: { value: new T.Vector3(-.45, .82, -.36) } };
    const sky = new T.Mesh(new T.SphereGeometry(800, 24, 12), new T.ShaderMaterial({
      uniforms: skyU, side: T.BackSide, depthWrite: false, fog: false,
      vertexShader: 'varying vec3 vd;void main(){vd=normalize(position);gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);gl_Position.z=gl_Position.w*.9999;}',
      fragmentShader: 'uniform vec3 top,bot,sunDir;varying vec3 vd;void main(){float h=clamp(vd.y*2.2,0.,1.);vec3 c=mix(bot,top,pow(h,.7));float s=max(dot(vd,normalize(sunDir)),0.);c+=vec3(1.,.93,.75)*(pow(s,220.)*1.6+pow(s,14.)*.28);gl_FragColor=vec4(c,1.);}',
    }));
    sky.renderOrder = 10; // drawn after the ground and scenery, so it only colors what's left (the TV is short of pixel work) sky.frustumCulled = false; sky.matrixAutoUpdate = false; scene.add(sky);
    // clouds: soft puffs painted once, far away, drifting slowly across
    const cloudTex = (() => {
      const c = document.createElement('canvas'); c.width = 256; c.height = 128; const x = c.getContext('2d');
      for (let i = 0; i < 14; i++) { const px = 66 + Math.random() * 124, py = 70 + Math.random() * 16 - (Math.abs(px - 128) < 40 ? 18 : 0), r = 20 + Math.random() * 22; // (every puff stays inside the picture, so no straight edges)
        const g = x.createRadialGradient(px, py, 0, px, py, r); g.addColorStop(0, 'rgba(255,255,255,.95)'); g.addColorStop(.6, 'rgba(255,255,255,.7)'); g.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = g; x.fillRect(0, 0, 256, 128); }
      const g = x.createLinearGradient(0, 40, 0, 128); g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(1, 'rgba(120,140,170,.25)'); x.globalCompositeOperation = 'source-atop'; x.fillStyle = g; x.fillRect(0, 0, 256, 128);
      const t = new T.CanvasTexture(c); return t;
    })();
    // all clouds in one draw: flat cards turned to face the camera each frame
    const clouds = [], cloudMesh = new T.InstancedMesh(new T.PlaneGeometry(1, .5), new T.MeshBasicMaterial({ map: cloudTex, fog: false, depthWrite: false, transparent: true, opacity: .9 }), 12), cdum = new T.Object3D();
    cloudMesh.frustumCulled = false; cloudMesh.renderOrder = 11; cloudMesh.matrixAutoUpdate = false; scene.add(cloudMesh);
    for (let i = 0; i < 12; i++) { const a = (i / 12) * Math.PI * 1.2 - .1 + Math.random() * .2; clouds.push({ a, r: 520 + Math.random() * 160, y: 95 + Math.random() * 90, w: 120 + Math.random() * 110 }); }

    // ---- Meadow Hills' showcase: swaying grass, wildflowers, butterflies ----
    const show = (() => {
      const group = new T.Group(); group.visible = false; scene.add(group);
      const wind = { value: 0 };
      const sway = (m, k) => { m.onBeforeCompile = s => { s.uniforms.wind = wind; s.vertexShader = 'uniform float wind;\n' + s.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
        float ph = instanceMatrix[3].x * .21 + instanceMatrix[3].z * .13; float h = max(position.y, 0.);
        transformed.x += (sin(wind * 1.7 + ph) * .7 + sin(wind * 3.1 + ph * 2.3) * .3) * ${k} * h * h; transformed.z += sin(wind * 1.3 + ph * 1.7) * ${k} * .6 * h * h;`); }; m.customProgramCacheKey = () => 'sway' + k; };
      // a grass tuft: five tapering blades fanned out (both sides seen), ~0.45 m tall
      const tuft = (() => { const p = [], n = 5; for (let i = 0; i < n; i++) { const a = i / n * Math.PI * 2 + .3, c = Math.cos(a), s = Math.sin(a), w = .06, h = .32 + (i % 3) * .09, lean = .12;
        p.push(-w * s, 0, w * c, w * s, 0, -w * c, c * lean, h, s * lean); } const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(p, 3)); g.computeVertexNormals();
        const nn = g.attributes.normal; for (let i = 0; i < nn.count; i++) nn.setXYZ(i, nn.getX(i) * .3, 1, nn.getZ(i) * .3); nn.needsUpdate = true; return g; })();
      const grassM = new T.MeshToonMaterial({ gradientMap: grad, side: T.DoubleSide, vertexColors: false }); sway(grassM, '.9');
      const grassB = new T.MeshBasicMaterial({ side: T.DoubleSide, color: new T.Color(1.2, 1.2, 1.2) }); sway(grassB, '.9'); // (unlit, for the TV)
      const NG = 2400, grass = new T.InstancedMesh(tuft, grassM, NG); grass.frustumCulled = false; grass.receiveShadow = true;
      // a flower: a stem and five petals round a middle, ~0.4 m tall
      const flower = (() => { const p = [], c = [], col = (r, g, b, k) => { for (let i = 0; i < k; i++) c.push(r, g, b); };
        p.push(-.015, 0, 0, .015, 0, 0, 0, .38, 0); col(.3, .6, .25, 3);
        for (let i = 0; i < 5; i++) { const a = i / 5 * Math.PI * 2, b = a + .55, r = .11; p.push(0, .38, 0, Math.cos(a) * r, .40, Math.sin(a) * r, Math.cos(b) * r, .40, Math.sin(b) * r); col(1, 1, 1, 3); }
        for (let i = 0; i < 5; i++) { const a = i / 5 * Math.PI * 2, b = a + 1.25, r = .035; p.push(0, .405, 0, Math.cos(a) * r, .405, Math.sin(a) * r, Math.cos(b) * r, .405, Math.sin(b) * r); col(1.4, 1.1, .3, 3); }
        const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(p, 3)); g.setAttribute('color', new T.Float32BufferAttribute(c, 3)); g.computeVertexNormals();
        const nn = g.attributes.normal; for (let i = 0; i < nn.count; i++) nn.setXYZ(i, 0, 1, 0); return g; })();
      const flowerM = new T.MeshToonMaterial({ gradientMap: grad, side: T.DoubleSide, vertexColors: true }); sway(flowerM, '.6');
      const flowerB = new T.MeshBasicMaterial({ side: T.DoubleSide, vertexColors: true, color: new T.Color(1.1, 1.1, 1.1) }); sway(flowerB, '.6');
      const NF = 700, flowers = new T.InstancedMesh(flower, flowerM, NF); flowers.frustumCulled = false;
      const PETALS = [[1.3, 1.25, 1.28], [1.35, 1.1, .3], [1.3, .55, .9], [.95, .65, 1.35], [1.35, .6, .4], [.6, .9, 1.35]];
      // the TV draws half as many (it has a sixth of a phone's GPU); ?grass=1 draws them all
      if (window.rrTV && new URLSearchParams(location.search).get('grass') !== '1') { grass.count = NG / 2; flowers.count = NF / 2; }
      group.add(grass, flowers);
      // butterflies: two wings that flap, each fluttering round its own spot by the road. Only a few (Nick, 2026-12-15: fewer, and real-looking)
      const wingG = (() => { const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute([0, 0, .07, 0, 0, -.06, .17, 0, .1, 0, 0, -.06, .14, 0, -.12, .17, 0, .1], 3)); g.computeVertexNormals(); return g; })();
      const BCOL = [0xffa531, 0x5fb6ff, 0xffe14d, 0xff6fb5, 0x7ad36a, 0xb47cff]; // (no white ones: they read as the old pollen blobs)
      const NB = 6, flies = [], wings = new T.InstancedMesh(wingG, new T.MeshBasicMaterial({ side: T.DoubleSide }), NB * 2), cw = new T.Color(); // all wings in one draw (the TV is short of draw calls)
      wings.frustumCulled = false; group.add(wings);
      for (let i = 0; i < NB; i++) {
        const b = new T.Group(), l = new T.Object3D(), r = new T.Object3D(); // (not in the scene: they only work out each wing's place)
        r.scale.x = -1; b.add(l, r); b.userData = { l, r, ph: Math.random() * 9, sp: .7 + Math.random() * .6, d0: Math.random() * 160, u0: (Math.random() < .5 ? -1 : 1) * (8 + Math.random() * 10) };
        b.scale.setScalar(1.3); flies.push(b); cw.setHex(BCOL[i % BCOL.length]); wings.setColorAt(i * 2, cw); wings.setColorAt(i * 2 + 1, cw);
      }
      // Each blade, flower and butterfly has a fixed place in a strip of road SPAN m that slides along under the camera:
      // when one falls behind, it moves SPAN ahead (its matrix is only worked out then).
      const SPAN = 150, BACK = 14, gd = new Float32Array(NG).fill(-1e9), fd = new Float32Array(NF).fill(-1e9);
      const rnd = (i, k) => hash(i * 7 + k, 911 + k * 13);
      const gPh = Float32Array.from({ length: NG }, (_, i) => rnd(i, 1) * SPAN), gU = Float32Array.from({ length: NG }, (_, i) => (rnd(i, 2) < .5 ? -1 : 1) * (6 + 1.6 + Math.pow(rnd(i, 3), 2.2) * 24));
      // flowers grow in 18 patches, one color each, on either side
      const patch = i => Math.floor(rnd(i, 4) * 18);
      const fPh = Float32Array.from({ length: NF }, (_, i) => (patch(i) / 18 + rnd(i, 14) * .025) * SPAN), fU = Float32Array.from({ length: NF }, (_, i) => (patch(i) % 2 ? -1 : 1) * (6 + 2.2 + (patch(i) % 5) * 2.6 + rnd(i, 6) * 2.6));
      const m4 = new T.Matrix4(), q = new T.Quaternion(), e = new T.Euler(), v = new T.Vector3(), s3 = new T.Vector3(), cc = new T.Color();
      for (let i = 0; i < NG; i++) { cc.setRGB(.36 + rnd(i, 7) * .16, .66 + rnd(i, 8) * .14, .22 + rnd(i, 9) * .08); grass.setColorAt(i, cc); }
      for (let i = 0; i < NF; i++) { const p = PETALS[patch(i) % PETALS.length]; flowers.setColorAt(i, cc.setRGB(p[0], p[1], p[2])); }
      const place = (mesh, i, d, u, sc) => {
        const W = window.rrWorld, x = W.surf(W.curveX, d) + u, y = W.groundAt(u, d) - .03;
        e.set(0, rnd(i, 11) * 6.28, 0); q.setFromEuler(e); v.set(x, y, d); s3.setScalar(sc); m4.compose(v, q, s3); mesh.setMatrixAt(i, m4);
      };
      return {
        group,
        cheap(on) { grass.material = on ? grassB : grassM; flowers.material = on ? flowerB : flowerM; },
        update(cx, cz, dt, t) {
          wind.value = t;
          const lo = cz - BACK; let gc = false, fc = false;
          for (let i = 0; i < NG; i++) { const d = lo + ((gPh[i] - lo) % SPAN + SPAN) % SPAN; if (d !== gd[i] && Math.abs(d - gd[i]) > .01) { gd[i] = d; place(grass, i, d, gU[i], 1.1 + rnd(i, 12) * 1.1); gc = true; } }
          for (let i = 0; i < NF; i++) { const d = lo + ((fPh[i] - lo) % SPAN + SPAN) % SPAN; if (Math.abs(d - fd[i]) > .01) { fd[i] = d; place(flowers, i, d, fU[i], 1.3 + rnd(i, 13) * .8); fc = true; } }
          if (gc) { grass.instanceMatrix.needsUpdate = true; } if (fc) flowers.instanceMatrix.needsUpdate = true;
          for (const b of flies) {
            const u = b.userData, d = lo + ((u.d0 - lo) % SPAN + SPAN) % SPAN, k = t * u.sp + u.ph;
            const uu = u.u0 + Math.sin(k * .9) * 2.5, dd = d + Math.cos(k * .7) * 2.5;
            const W = window.rrWorld; b.position.set(W.surf(W.curveX, dd) + uu, W.groundAt(uu, dd) + 1.1 + Math.sin(k * 2.3) * .45, dd);
            b.rotation.set(0, k * .8, 0); const f = Math.sin(t * 22 * u.sp + u.ph) * 1.1; u.l.rotation.z = f; u.r.rotation.z = -f;
            b.updateMatrixWorld(true); const n = flies.indexOf(b); wings.setMatrixAt(n * 2, u.l.matrixWorld); wings.setMatrixAt(n * 2 + 1, u.r.matrixWorld);
          }
          wings.instanceMatrix.needsUpdate = true;
          grass.castShadow = false;
        },
      };
    })();

    // ---- glows: a warm halo and twinkling sparkles round each floating part (game.js drawPart calls g.glow) ----
    // Camera-facing cards, added onto what's behind (no fog: they shine through the haze). A small pool, reused each view.
    const glowTex = (star) => {
      const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d');
      if (star) { // a four-pointed twinkle with a bright core
        x.translate(32, 32); x.fillStyle = '#fff';
        for (let k = 0; k < 2; k++) { x.beginPath(); x.moveTo(-31, 0); x.quadraticCurveTo(0, 0, 0, -31); x.quadraticCurveTo(0, 0, 31, 0); x.quadraticCurveTo(0, 0, 0, 31); x.quadraticCurveTo(0, 0, -31, 0); x.fill(); x.rotate(Math.PI / 4); x.scale(.55, .55); }
        const g = x.createRadialGradient(0, 0, 0, 0, 0, 14); g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = g; x.fillRect(-32, -32, 64, 64);
      } else {
        const g = x.createRadialGradient(32, 32, 0, 32, 32, 32); g.addColorStop(0, 'rgba(255,255,255,.9)'); g.addColorStop(.25, 'rgba(255,255,255,.45)'); g.addColorStop(.6, 'rgba(255,255,255,.12)'); g.addColorStop(1, 'rgba(255,255,255,0)');
        x.fillStyle = g; x.fillRect(0, 0, 64, 64);
      }
      return new T.CanvasTexture(c);
    };
    const glowMat = k => new T.SpriteMaterial({ map: glowTex(k === 'spark'), color: k === 'spark' ? 0xfff2c0 : 0xffb830, blending: T.AdditiveBlending, transparent: true, depthWrite: false, fog: false });
    const GLOW = { halo: glowMat('halo'), spark: glowMat('spark'), pool: [], used: 0 };
    function glowCard(mat, x, y, z, size) {
      let o = GLOW.pool[GLOW.used++];
      if (!o) { o = new T.Sprite(mat); o.matrixAutoUpdate = false; o.matrixWorldAutoUpdate = false; o.renderOrder = 7; GLOW.pool.push(o); scene.add(o); }
      o.material = mat; o.matrixWorld.makeScale(size, size, 1).setPosition(x, y, z); o.visible = true;
    }
    const realShadows = () => !!L.shadow;
    // the toon material's sum, done once: the sun in three steps (as the gradient map's 105, 185, 255), sky and ground light
    const toonBake = (nx, ny, nz, i) => { const d = Math.max(0, nx * LIGHT[0] + ny * LIGHT[1] + nz * LIGHT[2]), s = d < .2 ? 105 / 255 * d * 2.5 : d < .6 ? 185 / 255 : 1, h = ny * .5 + .5;
      return RIG.sun[i] * s * 1.0 + RIG.ground[i] + (RIG.sky[i] - RIG.ground[i]) * h; };
    const g = {
      gl: R.getContext(), canvas, three: R, isThree: true,
      upload(mesh, live = false) {
        const n = mesh.count, f = mesh.f, t = mesh.t, pos = new Float32Array(f), col = new Float32Array(n * 3), band = new Float32Array(n * 3), base = new Float32Array(n * 3), nor = new Float32Array(n * 3);
        for (let i = 0; i < n; i++) {
          const j = (i / 3 | 0) * 7, flat = t[j + 6];
          for (let k = 0; k < 3; k++) { col[i * 3 + k] = Math.min(255, t[j + 3 + k] * (flat ? 1 : bake(t[j], t[j + 1], t[j + 2], k))) / 255; base[i * 3 + k] = t[j + 3 + k] / 255; band[i * 3 + k] = flat ? base[i * 3 + k] : Math.min(1, base[i * 3 + k] * toonBake(t[j], t[j + 1], t[j + 2], k)); }
          if (flat) nor[i * 3 + 1] = 1; else { nor[i * 3] = t[j]; nor[i * 3 + 1] = t[j + 1]; nor[i * 3 + 2] = t[j + 2]; }
        }
        const geo = new T.BufferGeometry(); geo.setAttribute('position', new T.BufferAttribute(pos, 3)); geo.setAttribute('normal', new T.BufferAttribute(nor, 3)); geo.setAttribute('color', new T.BufferAttribute(col.slice(), 3));
        geo.computeBoundingSphere();
        const ink = live ? inkGeometry(f, t, n) : null;
        const h = { n, live, geo, ink, pool: [], mpool: [], used: 0, mused: 0,
          refit() { // baked colors for Classic's look; the plain colors, lit by Three.js, otherwise
            geo.attributes.color.array.set(L.lit === 3 && !live ? band : L.lit ? base : col); geo.attributes.color.needsUpdate = true;
            for (const o of this.pool) { o.material = live ? MAT.live : MAT.scenery; o.castShadow = realShadows(); o.receiveShadow = realShadows(); if (o.ink) o.ink.visible = false; }
            for (const o of this.mpool) o.material = MAT.mul;
          },
          free() { for (const o of [...this.pool, ...this.mpool]) { scene.remove(o); if (o.ink) scene.remove(o.ink); } geo.dispose(); ink?.dispose(); handles.delete(this); this.n = 0; } };
        handles.add(h); h.refit(); return h;
      },
      sky(top, fc, near, far) { scene.background = new T.Color(fc[0], fc[1], fc[2]); fog.color.setRGB(fc[0], fc[1], fc[2]); fog.near = near; fog.far = far; skyU.top.value.setRGB(top[0], top[1], top[2]); skyU.bot.value.setRGB(fc[0], fc[1], fc[2]); },
      light(r) { setRig(r); const s = RIG.sun, k = RIG.sky, gr = RIG.ground; sun.color.setRGB(s[0], s[1], s[2]); hemi.color.setRGB(k[0], k[1], k[2]); hemi.groundColor.setRGB(gr[0], gr[1], gr[2]); skyU.sunDir.value.set(LIGHT[0], LIGHT[1], LIGHT[2]); },
      get LIGHT() { return LIGHT; },
      begin(w, h, ex, ey, ez, ax, ay, az, fov = 1.0, shift = 0, x = 0, y = 0) {
        frameNo++; mul = false; ghost = null;
        GLOW.used = 0;
        for (const o of handles) { o.used = 0; o.mused = 0; } // each view reuses last view's objects (each view is rendered in its end(), before the next begins)
        const now = performance.now(), dt = Math.min(.1, (now - clock.last) / 1000); clock.last = now; clock.t += dt;
        if (lastW !== canvas.width || lastH !== canvas.height) { lastW = canvas.width; lastH = canvas.height; R.setSize(lastW, lastH, false); }
        R.setViewport(x, y, w, h); const part = x || y || w !== lastW || h !== lastH; R.setScissorTest(part); if (part) R.setScissor(x, y, w, h); // a split screen's view clears only its own part
        M4.mul(vp, M4.persp(proj, fov, w / h, 1, 900, shift), M4.look(view, ex, ey, ez, ax, ay, az));
        cam.projectionMatrix.fromArray(proj); cam.projectionMatrixInverse.copy(cam.projectionMatrix).invert();
        cam.matrixWorldInverse.fromArray(view); cam.matrixWorld.copy(cam.matrixWorldInverse).invert();
        // the sun's shadow box sits round what the camera looks at, a little ahead
        const tz = az + 8; sun.target.position.set(ax, ay, tz); sun.position.set(ax + LIGHT[0] * 70, ay + LIGHT[1] * 70, tz + LIGHT[2] * 70);
        sun.updateMatrixWorld(); sun.target.updateMatrixWorld();
        if (L.sky) {
          sky.matrixWorld.makeTranslation(ex, ey, ez);
          clouds.forEach((u, i) => { const a = u.a + clock.t * .004; cdum.position.set(ex + Math.sin(a) * u.r, ey + u.y, ez + Math.cos(a) * u.r); cdum.lookAt(ex, ey + u.y, ez); cdum.scale.set(u.w, u.w, 1); cdum.updateMatrix(); cloudMesh.setMatrixAt(i, cdum.matrix); }); cloudMesh.instanceMatrix.needsUpdate = true;
        }
        const showing = !!L.show && window.rrWorld?.road.id === 'meadow';
        show.group.visible = showing; if (showing) show.update(ex, ez, dt, clock.t);
      },
      fog() {}, lit() {},
      draw(o, m) {
        if (!o || !o.n || ghost === 'depth') return;
        if (mul && realShadows()) return; // the trees' painted shadows: real ones replace them
        const list = mul ? o.mpool : o.pool, i = mul ? o.mused++ : o.used++;
        let mesh = list[i];
        if (!mesh) {
          mesh = new T.Mesh(o.geo, mul ? MAT.mul : o.live ? MAT.live : MAT.scenery); mesh.matrixAutoUpdate = false; mesh.matrixWorldAutoUpdate = false;
          if (mul) mesh.renderOrder = 5; else mesh.castShadow = mesh.receiveShadow = realShadows();
          if (o.ink && !mul) { mesh.ink = new T.Mesh(o.ink, MAT.ink); mesh.ink.matrixAutoUpdate = false; mesh.ink.visible = false; scene.add(mesh.ink); }
          list.push(mesh); scene.add(mesh);
        }
        if (mesh.ink) mesh.ink.material = MAT.ink;
        mesh.matrixWorld.fromArray(m); mesh.visible = true; mesh.frame = frameNo;
        if (mesh.ink) { const on = ink ?? !!L.ink; mesh.ink.visible = on; if (on) mesh.ink.matrixWorld.fromArray(m); }
      },
      ghost(pass) { ghost = pass; },
      /** A floating part's shine: a soft halo that breathes, and five sparkles circling it and twinkling. */
      glow(x, y, z, now, seed = 0) {
        if (ghost === 'depth') return;
        const t = now * .001 + seed * 1.7;
        glowCard(GLOW.halo, x, y, z, 3.1 + Math.sin(t * 3.1) * .35);
        for (let i = 0; i < 5; i++) {
          const a = t * (.9 + i * .13) + i * 1.2566, r = 1.35 + .25 * Math.sin(t * 1.7 + i * 2.1), tw = Math.max(0, Math.sin(t * 4.3 + i * 2.7));
          if (tw > .05) glowCard(GLOW.spark, x + Math.cos(a) * r, y + Math.sin(a * 1.3 + i) * .9, z + Math.sin(a) * r, .2 + tw * .38);
        }
      },

      project(x, y, z, out = [0, 0]) {
        const w = vp[3] * x + vp[7] * y + vp[11] * z + vp[15]; if (w < .1) return null;
        out[0] = (vp[0] * x + vp[4] * y + vp[8] * z + vp[12]) / w; out[1] = (vp[1] * x + vp[5] * y + vp[9] * z + vp[13]) / w; return out;
      },
      multiply(on) { mul = on; },
      shadow(xyz, k, n, m) { // the car's painted shadow; with real shadows the car casts its own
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
      contact(xyz, k, n, m) { // the car's contact shadow (game.js contactShadow), real sun shadows or not
        if (!n) { if (contactMesh) contactMesh.visible = false; return; }
        if (!contactGeo || contactGeo.attributes.position.count < n) {
          if (contactMesh) scene.remove(contactMesh);
          contactGeo = new T.BufferGeometry(); contactGeo.setAttribute('position', new T.BufferAttribute(new Float32Array(n * 6), 3)); contactGeo.setAttribute('color', new T.BufferAttribute(new Float32Array(n * 6), 3));
          contactMesh = new T.Mesh(contactGeo, MAT.mul); contactMesh.matrixAutoUpdate = false; contactMesh.matrixWorldAutoUpdate = false; contactMesh.frustumCulled = false; contactMesh.renderOrder = 6; scene.add(contactMesh);
        }
        const p = contactGeo.attributes.position, c = contactGeo.attributes.color;
        for (let i = 0; i < n * 3; i++) p.array[i] = xyz[i];
        for (let i = 0; i < n; i++) { const a = k[i]; c.array[i * 3] = a; c.array[i * 3 + 1] = a; c.array[i * 3 + 2] = Math.min(1, a * 1.06 + .02); }
        p.needsUpdate = c.needsUpdate = true; contactGeo.setDrawRange(0, n); contactMesh.material = MAT.mul; contactMesh.matrixWorld.fromArray(m); contactMesh.visible = true; contactMesh.frame = frameNo;
      },
      end() {
        for (const o of handles) { for (const x of o.pool) if (x.frame !== frameNo) { x.visible = false; if (x.ink) x.ink.visible = false; } for (const x of o.mpool) if (x.frame !== frameNo) x.visible = false; }
        for (let i = GLOW.used; i < GLOW.pool.length; i++) GLOW.pool[i].visible = false;
        if (shadowMesh && shadowMesh.frame !== frameNo) shadowMesh.visible = false;
        if (contactMesh && contactMesh.frame !== frameNo) contactMesh.visible = false;
        R.render(scene, cam);
      },
      setInk(on) { ink = on; },
      setLook(name) { if (!LOOKS[name]) return; L = LOOKS[name]; lookName = name; materials(); },
      get look() { return lookName; },
      get objects() { return scene.children.length; },
      get calls() { return R.info.render.calls; }, get tris() { return R.info.render.triangles; },
    };
    materials();
    window.rrThree = g;
    console.log('Graphics: Showcase (Three.js ' + T.REVISION + ', look ' + lookName + ')');
    return g;
  };
})();
