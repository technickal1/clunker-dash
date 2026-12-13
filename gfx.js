// Clunker Dash's drawing: a very small WebGL renderer for low-poly, flat-shaded scenery.
// Scenery has its light baked into each vertex's color when it is uploaded, so the GPU only transforms and fogs: cheap
// enough for the Chromecast's Mali-G31 (16 bytes a vertex: 3 floats, 4 color bytes). The car and what it carries are
// "live" meshes, lit in the vertex shader from the road's light rig, so their light changes as they tip, bank and spin
// (20 bytes a vertex: the face's normal too). Both read the same rig (gfx.light), so the car and the scenery agree, and
// so does the car's shadow. Every corner of a triangle shares its face's normal, so the look stays flat-shaded.
// Matrices are column-major Float32Arrays made once and reused, so drawing a frame allocates nothing.
'use strict';
const M4 = {
  make: () => new Float32Array(16),
  // shift moves the picture up by that share of half the screen's height without turning the camera (a lens shift):
  // a portrait screen uses it to sit the car low, under the road ahead, or above the garage's cards.
  persp(o, fov, aspect, near, far, shift = 0) {
    const t = 1 / Math.tan(fov / 2); o.fill(0);
    o[0] = t / aspect; o[5] = t; o[9] = -shift; o[10] = (far + near) / (near - far); o[11] = -1; o[14] = 2 * far * near / (near - far);
    return o;
  },
  look(o, ex, ey, ez, cx, cy, cz) {
    let zx = ex - cx, zy = ey - cy, zz = ez - cz, l = Math.hypot(zx, zy, zz) || 1; zx /= l; zy /= l; zz /= l;
    let xx = zz, xy = 0, xz = -zx; l = Math.hypot(xx, xz) || 1; xx /= l; xz /= l; // up is +y
    const yx = zy * xz - zz * xy, yy = zz * xx - zx * xz, yz = zx * xy - zy * xx;
    o[0] = xx; o[1] = yx; o[2] = zx; o[3] = 0; o[4] = xy; o[5] = yy; o[6] = zy; o[7] = 0; o[8] = xz; o[9] = yz; o[10] = zz; o[11] = 0;
    o[12] = -(xx * ex + xy * ey + xz * ez); o[13] = -(yx * ex + yy * ey + yz * ez); o[14] = -(zx * ex + zy * ey + zz * ez); o[15] = 1;
    return o;
  },
  mul(o, a, b) { // o = a * b; o may not be a or b
    for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) o[i * 4 + j] = a[j] * b[i * 4] + a[4 + j] * b[i * 4 + 1] + a[8 + j] * b[i * 4 + 2] + a[12 + j] * b[i * 4 + 3];
    return o;
  },
  // Place a model: turned by yaw (around y, 0 faces +z), tipped by pitch (nose up > 0) and roll, scaled.
  place(o, x, y, z, yaw = 0, pitch = 0, roll = 0, sx = 1, sy = 1, sz = 1) {
    const c = Math.cos(yaw), s = Math.sin(yaw), cp = Math.cos(pitch), sp = Math.sin(pitch), cr = Math.cos(roll), sr = Math.sin(roll);
    // R = Ry(yaw) * Rx(pitch) * Rz(roll)
    const r00 = c * cr - s * sp * sr, r01 = cp * sr, r02 = -s * cr - c * sp * sr;
    const r10 = -c * sr - s * sp * cr, r11 = cp * cr, r12 = s * sr - c * sp * cr;
    const r20 = s * cp, r21 = sp, r22 = c * cp;
    o[0] = r00 * sx; o[1] = r01 * sx; o[2] = r02 * sx; o[3] = 0;
    o[4] = r10 * sy; o[5] = r11 * sy; o[6] = r12 * sy; o[7] = 0;
    o[8] = r20 * sz; o[9] = r21 * sz; o[10] = r22 * sz; o[11] = 0;
    o[12] = x; o[13] = y; o[14] = z; o[15] = 1;
    return o;
  },
};

// The light rig: where the sun is (dir points toward it), how strong and warm it is, and the light that falls from the sky
// (on faces looking up) and bounces off the ground (on faces looking down). Each road sets its own (gfx.light) before
// its scenery is built, since scenery bakes it in. This default is the look the game had before rigs.
const RIG0 = { dir: [-.45, .82, -.36], sun: [.55, .52, .47], sky: [.62, .63, .67], ground: [.50, .48, .45] };
const LIGHT = [0, 0, 0], RIG = { sun: RIG0.sun, sky: RIG0.sky, ground: RIG0.ground };
function setRig(r = RIG0) {
  const l = r.dir || RIG0.dir, n = Math.hypot(...l); LIGHT[0] = l[0] / n; LIGHT[1] = l[1] / n; LIGHT[2] = l[2] / n;
  RIG.sun = r.sun || RIG0.sun; RIG.sky = r.sky || RIG0.sky; RIG.ground = r.ground || RIG0.ground;
}
setRig();
// How much a face of color col (0..255) is lit, by its normal: the same sum the car's shader does, baked.
function bake(nx, ny, nz, i) {
  const s = Math.max(0, nx * LIGHT[0] + ny * LIGHT[1] + nz * LIGHT[2]), h = ny * .5 + .5;
  return RIG.sun[i] * s + RIG.ground[i] + (RIG.sky[i] - RIG.ground[i]) * h;
}

/** Collects triangles. col is [r, g, b] 0..255. Each triangle keeps its color and normal; the light is worked out when
 * it is uploaded (baked for scenery, or in the shader for live meshes). */
class Mesh {
  // two: every triangle is seen from both sides (thin things like a spring); otherwise back faces are skipped.
  constructor(two = false) { this.f = []; this.t = []; this.two = two; }
  // from: 'up' turns the face's normal to point up (ground); a point turns it to point away from there (solids);
  // 'flat' is unlit (decals, glowing things) and seen from both sides; nothing at all: seen from both sides and lit
  // on each by its own side's normal (a sail, a canopy).
  tri(a, b, c, col, from) {
    // (a, b, c may be swapped below)
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx; const l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l;
    // the face is turned to point up (ground) or away from the point 'from' (solids), and wound to match, so the GPU can skip its back
    if (from === 'up' ? ny < 0 : from && from !== 'flat' ? (nx * (a[0] - from[0]) + ny * (a[1] - from[1]) + nz * (a[2] - from[2])) < 0 : false) { nx = -nx; ny = -ny; nz = -nz; const t = b; b = c; c = t; }
    const flat = from === 'flat' ? 1 : 0;
    this.f.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]); this.t.push(nx, ny, nz, col[0], col[1], col[2], flat);
    if (this.two || flat || !from) { this.f.push(a[0], a[1], a[2], c[0], c[1], c[2], b[0], b[1], b[2]); this.t.push(-nx, -ny, -nz, col[0], col[1], col[2], flat); }
  }
  quad(a, b, c, d, col, from) { this.tri(a, b, c, col, from); this.tri(a, c, d, col, from); }
  /** A box from (x0,y0,z0) to (x1,y1,z1); the top can be narrower by tx (sides) and tz (front and back). */
  box(x0, y0, z0, x1, y1, z1, col, tx = 0, tz = 0, colTop) {
    const m = [(x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2];
    const t = [[x0 + tx, y1, z0 + tz], [x1 - tx, y1, z0 + tz], [x1 - tx, y1, z1 - tz], [x0 + tx, y1, z1 - tz]], b = [[x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1]];
    this.quad(t[0], t[1], t[2], t[3], colTop || col, m); this.quad(b[0], b[1], b[2], b[3], col, m);
    for (let i = 0; i < 4; i++) { const j = (i + 1) % 4; this.quad(b[i], b[j], t[j], t[i], col, m); }
  }
  /** A round-ish solid around y: n sides from y0 to y1, radius r0 at the bottom and r1 at the top. */
  cyl(x, y0, z, r0, y1, r1, n, col) {
    const p = (a, r, y) => [x + Math.cos(a) * r, y, z + Math.sin(a) * r], m = [x, (y0 + y1) / 2, z];
    for (let i = 0; i < n; i++) {
      const a = i / n * 6.2832, b = (i + 1) / n * 6.2832;
      this.quad(p(a, r0, y0), p(b, r0, y0), p(b, r1, y1), p(a, r1, y1), col, m);
      if (r1 > 0) this.tri(p(a, r1, y1), p(b, r1, y1), [x, y1, z], col, m);
    }
  }
  /** A wheel at the origin, turning around x: radius r, width w. */
  wheel(r, w, n, tire, hub) {
    const p = (a, rr, x) => [x, Math.cos(a) * rr, Math.sin(a) * rr], m = [0, 0, 0];
    for (let i = 0; i < n; i++) {
      const a = i / n * 6.2832, b = (i + 1) / n * 6.2832;
      this.quad(p(a, r, -w / 2), p(b, r, -w / 2), p(b, r, w / 2), p(a, r, w / 2), i & 1 ? tire : tire.map(v => v * 1.25), m);
      // the hubcap in six light and dark slices, so you can see the wheel roll
      const cap = Math.floor(i / (n / 6)) % 2 ? hub : hub.map(v => v * .5);
      for (const x of [-w / 2, w / 2]) { this.tri(p(a, r, x), p(b, r, x), [x, 0, 0], tire, m); this.tri(p(a, r * .6, x * 1.04), p(b, r * .6, x * 1.04), [x * 1.04, 0, 0], cap, m); }
    }
  }
  /** A lumpy ball, for treetops and bushes: two rings of n points, so it reads round. */
  blob(x, y, z, rx, ry, col, seed = 0, n = 8) {
    const top = [x, y + ry, z], bot = [x, y - ry * .75, z], up = [], low = [], m = [x, y, z];
    for (let i = 0; i < n; i++) {
      const a = i / n * 6.2832 + hash(seed, i) * .35, j = .88 + hash(i, seed) * .24;
      up.push([x + Math.cos(a + .3) * rx * .72 * j, y + ry * .55 + (hash(i + 7, seed) - .5) * ry * .15, z + Math.sin(a + .3) * rx * .72 * j]);
      low.push([x + Math.cos(a) * rx * j, y + (hash(i, seed + 3) - .5) * ry * .3, z + Math.sin(a) * rx * j]);
    }
    const lit = col.map(v => Math.min(255, v * 1.12)), dark = col.map(v => v * .78);
    for (let i = 0; i < n; i++) {
      const k = (i + 1) % n;
      this.tri(top, up[k], up[i], lit, m);
      this.tri(up[i], up[k], low[k], col, m); this.tri(up[i], low[k], low[i], col, m);
      this.tri(bot, low[i], low[k], dark, m);
    }
  }
  get count() { return this.f.length / 3; }
}

function hash(a, b) { let h = Math.imul(a | 0, 374761393) ^ Math.imul(b | 0, 668265263); h = Math.imul(h ^ h >>> 13, 1274126177); return ((h ^ h >>> 16) >>> 0) / 4294967296; }

/** The renderer. Returns null where WebGL is missing. opts.aa: smooth edges (antialiasing), for phones, tablets and
 * computers; the TV goes without, since it would cost it frames. */
function Gfx(canvas, opts = {}) {
  const gl = canvas.getContext('webgl', { antialias: !!opts.aa, alpha: false, depth: true, stencil: false, powerPreference: 'high-performance', preserveDrawingBuffer: false });
  if (!gl) return null;
  const sh = (t, s) => { const o = gl.createShader(t); gl.shaderSource(o, s); gl.compileShader(o); if (!gl.getShaderParameter(o, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(o)); return o; };
  // the attributes keep the same slots in every program (p 0, c 1, n 2), so switching programs needs no re-pointing
  const prog = (v, f, names) => { const p = gl.createProgram(); gl.attachShader(p, sh(gl.VERTEX_SHADER, v)); gl.attachShader(p, sh(gl.FRAGMENT_SHADER, f)); names.forEach((n, i) => gl.bindAttribLocation(p, i, n)); gl.linkProgram(p); if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p)); return p; };
  // gh: a see-through ghost's tint and how solid it is (a = 1: a normal, solid draw)
  const FRAG = `precision mediump float;uniform vec3 fc;uniform float lit;uniform vec4 gh;varying vec3 vc;varying float f;void main(){gl_FragColor=vec4(mix(mix(vc*lit,fc,f*f),gh.rgb,(1.-gh.a)*.7),gh.a);}`;
  const P = prog(`attribute vec3 p;attribute vec4 c;uniform mat4 vp,m;uniform vec3 eye;uniform vec2 fog;varying vec3 vc;varying float f;
void main(){vec4 w=m*vec4(p,1.);gl_Position=vp*w;vc=c.rgb;f=clamp((distance(w.xyz,eye)-fog.x)/(fog.y-fog.x),0.,1.);}`, FRAG, ['p', 'c']);
  // Live meshes: the face's normal turned with the model, then sun + sky (faces looking up) + ground bounce (faces
  // looking down). A normal of 0 is an unlit face (decals, flames). c.a < 1 marks a shiny face (glass, chrome, lamps):
  // it flashes white when it turns to bounce the sun at the camera.
  const L = prog(`attribute vec3 p;attribute vec4 c;attribute vec3 n;uniform mat4 vp,m;uniform vec3 eye,ld,sun,sky,gnd;uniform vec2 fog;varying vec3 vc;varying float f;
void main(){vec4 w=m*vec4(p,1.);gl_Position=vp*w;vec3 q=mat3(m)*n;float l=dot(q,q);
if(l<.01){vc=c.rgb;}else{q*=inversesqrt(l);vc=c.rgb*(sun*max(dot(q,ld),0.)+mix(gnd,sky,q.y*.5+.5));
if(c.a<.99){vec3 e=normalize(eye-w.xyz);float h=max(dot(reflect(-ld,q),e),0.);vc+=vec3(.9,.88,.8)*(1.-c.a)*pow(h,12.);}}
f=clamp((distance(w.xyz,eye)-fog.x)/(fog.y-fog.x),0.,1.);}`, FRAG, ['p', 'c', 'n']);
  const S = prog(`attribute vec2 q;varying float y;void main(){y=q.y;gl_Position=vec4(q,1.,1.);}`,
    `precision mediump float;varying float y;uniform vec3 top,bot;void main(){gl_FragColor=vec4(mix(bot,top,clamp(y*1.5,0.,1.)),1.);}`, ['q']);
  const uniforms = (pr, names) => Object.fromEntries(names.map(n => [n, gl.getUniformLocation(pr, n)]));
  const uP = uniforms(P, ['vp', 'm', 'eye', 'fog', 'fc', 'lit', 'gh']), uL = uniforms(L, ['vp', 'm', 'eye', 'fog', 'fc', 'lit', 'gh', 'ld', 'sun', 'sky', 'gnd']), uS = uniforms(S, ['top', 'bot']);
  const quad = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, quad); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
  const vp = M4.make(), proj = M4.make(), view = M4.make(), eye = [0, 0, 0], fogNow = [60, 330];
  const ghNow = [0, 0, 0, 1];
  let fogNear = 60, fogFar = 330, fogColor = [.78, .89, .97], skyTop = [.42, .68, .96], current = null, using = null, litNow = 1;
  // the frame's shared uniforms, for whichever program is in use (each program keeps its own copy)
  const shared = u => { gl.uniformMatrix4fv(u.vp, false, vp); gl.uniform3fv(u.eye, eye); gl.uniform2fv(u.fog, fogNow); gl.uniform3fv(u.fc, fogColor); gl.uniform1f(u.lit, litNow); gl.uniform4fv(u.gh, ghNow); };
  const use = live => {
    const pr = live ? L : P; if (using === pr) return; using = pr; gl.useProgram(pr); current = null;
    if (live) { gl.enableVertexAttribArray(2); shared(uL); gl.uniform3fv(uL.ld, LIGHT); gl.uniform3fv(uL.sun, RIG.sun); gl.uniform3fv(uL.sky, RIG.sky); gl.uniform3fv(uL.gnd, RIG.ground); }
    else { gl.disableVertexAttribArray(2); shared(uP); }
  };
  // the car's shadow: rewritten every frame (gfx.shadow), so it has its own buffer
  let shadowBuf = null, shadowCap = 0, shadowF = null, shadowB = null;
  const g = {
    gl, canvas,
    /** live: lit in the shader as it moves (the car and what it carries); otherwise the light is baked in now, from
     * the rig set at the time (so a road's scenery is built after its gfx.light). */
    upload(mesh, live = false) {
      const n = mesh.count, st = live ? 20 : 16, buf = new ArrayBuffer(n * st), fv = new Float32Array(buf), bv = new Uint8Array(buf), iv = new Int8Array(buf), f = mesh.f, t = mesh.t;
      for (let i = 0; i < n; i++) {
        const o = i * st, F = o / 4, j = (i / 3 | 0) * 7, flat = t[j + 6], nx = t[j], ny = t[j + 1], nz = t[j + 2];
        fv[F] = f[i * 3]; fv[F + 1] = f[i * 3 + 1]; fv[F + 2] = f[i * 3 + 2];
        if (live) {
          bv[o + 12] = t[j + 3]; bv[o + 13] = t[j + 4]; bv[o + 14] = t[j + 5]; bv[o + 15] = 255 - (mesh.shine?.(t[j + 3], t[j + 4], t[j + 5]) || 0) * 255;
          if (!flat) { iv[o + 16] = Math.round(nx * 127); iv[o + 17] = Math.round(ny * 127); iv[o + 18] = Math.round(nz * 127); }
        } else for (let k = 0; k < 3; k++) bv[o + 12 + k] = Math.min(255, t[j + 3 + k] * (flat ? 1 : bake(nx, ny, nz, k)));
        if (!live) bv[o + 15] = 255;
      }
      const b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, buf, gl.STATIC_DRAW); current = null;
      return { b, n, live, free() { gl.deleteBuffer(b); this.n = 0; } };
    },
    sky(top, fog, near, far) { skyTop = top; fogColor = fog; fogNear = near; fogFar = far; },
    /** The light rig (see RIG0): set it before building anything baked that should wear it. */
    light(r) { setRig(r); using = null; },
    get LIGHT() { return LIGHT; },
    /** Starts a frame seen from eye towards at. */
    /** x, y: where on the canvas this view sits (from the bottom left), for one player's part of a split screen. */
    begin(w, h, ex, ey, ez, ax, ay, az, fov = 1.0, shift = 0, x = 0, y = 0) {
      gl.viewport(x, y, w, h);
      // only this view's part is cleared (and drawn): the other players' views stay as they are
      if (x || y || w !== gl.drawingBufferWidth || h !== gl.drawingBufferHeight) { gl.enable(gl.SCISSOR_TEST); gl.scissor(x, y, w, h); } else gl.disable(gl.SCISSOR_TEST);
      gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL); gl.disable(gl.BLEND); gl.depthMask(true); gl.enable(gl.CULL_FACE); gl.cullFace(gl.BACK); gl.frontFace(gl.CCW);
      gl.clear(gl.DEPTH_BUFFER_BIT | gl.COLOR_BUFFER_BIT);
      M4.mul(vp, M4.persp(proj, fov, w / h, 1, 900, shift), M4.look(view, ex, ey, ez, ax, ay, az));
      eye[0] = ex; eye[1] = ey; eye[2] = ez; fogNow[0] = fogNear; fogNow[1] = fogFar; litNow = 1; ghNow[3] = 1; gl.colorMask(true, true, true, true);
      gl.enableVertexAttribArray(0); gl.enableVertexAttribArray(1);
      using = null; use(false);
    },
    // (the program not in use picks these up when it is switched to)
    fog(near, far) { fogNow[0] = near; fogNow[1] = far; if (using === L || using === P) gl.uniform2fv((using === L ? uL : uP).fog, fogNow); },
    lit(k) { litNow = k; if (using === L || using === P) gl.uniform1f((using === L ? uL : uP).lit, k); },
    draw(o, m) {
      if (!o || !o.n) return;
      if ((using === L) !== !!o.live) use(o.live);
      gl.uniformMatrix4fv(using === L ? uL.m : uP.m, false, m);
      if (current !== o.b) {
        gl.bindBuffer(gl.ARRAY_BUFFER, o.b); const st = o.live ? 20 : 16;
        gl.vertexAttribPointer(0, 3, gl.FLOAT, false, st, 0); gl.vertexAttribPointer(1, 4, gl.UNSIGNED_BYTE, true, st, 12);
        if (o.live) gl.vertexAttribPointer(2, 3, gl.BYTE, true, st, 16);
        current = o.b;
      }
      gl.drawArrays(gl.TRIANGLES, 0, o.n);
    },
    /** See-through ghost cars, drawn after end() (so the sky is already behind them) in two passes, so a ghost never
     * shows its own insides: pass 'depth' marks where its front faces are, pass 'color' paints only those, tinted
     * toward rgb (0..1) and a solid (0..1). pass null: back to normal drawing. */
    ghost(pass, rgb, a = .45) {
      gl.enableVertexAttribArray(0); gl.enableVertexAttribArray(1); gl.depthFunc(gl.LEQUAL);
      if (pass === 'depth') { gl.colorMask(false, false, false, false); gl.depthMask(true); gl.disable(gl.BLEND); }
      else if (pass === 'color') { gl.colorMask(true, true, true, true); gl.depthMask(false); gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA); ghNow[0] = rgb[0]; ghNow[1] = rgb[1]; ghNow[2] = rgb[2]; ghNow[3] = a; }
      else { gl.colorMask(true, true, true, true); gl.depthMask(true); gl.disable(gl.BLEND); ghNow[3] = 1; }
      if (using === L || using === P) gl.uniform4fv((using === L ? uL : uP).gh, ghNow); else using = null; // (the next draw picks a program and sets it)
    },
    /** Where a world place lands in the view begun last: [x, y] from -1 to 1 (left/bottom to right/top), or null behind the eye. */
    project(x, y, z, out = [0, 0]) {
      const w = vp[3] * x + vp[7] * y + vp[11] * z + vp[15]; if (w < .1) return null;
      out[0] = (vp[0] * x + vp[4] * y + vp[8] * z + vp[12]) / w; out[1] = (vp[1] * x + vp[5] * y + vp[9] * z + vp[13]) / w; return out;
    },
    /** on: what's drawn next darkens what's under it (multiply) instead of covering it, and fades out into the fog
     * rather than toward the fog's color. For shadows. */
    multiply(on) {
      if (on) { use(false); gl.enable(gl.BLEND); gl.blendFunc(gl.DST_COLOR, gl.ZERO); gl.depthMask(false); gl.uniform3f(uP.fc, 1, 1, 1); }
      else { gl.disable(gl.BLEND); gl.depthMask(true); gl.uniform3fv(uP.fc, fogColor); }
    },
    /** A shadow, darkening whatever is under it (multiply blending) rather than painting grey over it. xyz: world
     * places, 3 a corner; k: how much light is left at each corner, 0..1 (1 at a soft edge). n corners. */
    shadow(xyz, k, n, m) {
      if (!n) return;
      const st = 16, need = n * st;
      if (!shadowBuf || shadowCap < need) {
        if (shadowBuf) gl.deleteBuffer(shadowBuf); shadowBuf = gl.createBuffer(); shadowCap = need * 2;
        const d = new ArrayBuffer(shadowCap); shadowF = new Float32Array(d); shadowB = new Uint8Array(d);
        gl.bindBuffer(gl.ARRAY_BUFFER, shadowBuf); gl.bufferData(gl.ARRAY_BUFFER, shadowCap, gl.DYNAMIC_DRAW);
      }
      const fv = shadowF, bv = shadowB;
      for (let i = 0; i < n; i++) {
        fv[i * 4] = xyz[i * 3]; fv[i * 4 + 1] = xyz[i * 3 + 1]; fv[i * 4 + 2] = xyz[i * 3 + 2];
        const a = k[i]; bv[i * st + 12] = 255 * a; bv[i * st + 13] = 255 * a; bv[i * st + 14] = 255 * Math.min(1, a * 1.06 + .02); bv[i * st + 15] = 255; // a little blue in the shade
      }
      use(false); gl.bindBuffer(gl.ARRAY_BUFFER, shadowBuf); gl.bufferSubData(gl.ARRAY_BUFFER, 0, bv.subarray(0, need)); current = shadowBuf;
      gl.vertexAttribPointer(0, 3, gl.FLOAT, false, st, 0); gl.vertexAttribPointer(1, 4, gl.UNSIGNED_BYTE, true, st, 12);
      gl.uniformMatrix4fv(uP.m, false, m);
      g.multiply(true); gl.disable(gl.CULL_FACE);
      gl.drawArrays(gl.TRIANGLES, 0, n);
      g.multiply(false); gl.enable(gl.CULL_FACE);
    },
    /** The sky goes last, behind everything, so it only colors what nothing else covered. */
    end() {
      gl.disableVertexAttribArray(1); gl.disableVertexAttribArray(2);
      gl.useProgram(S); using = S; gl.uniform3fv(uS.top, skyTop); gl.uniform3fv(uS.bot, fogColor);
      gl.bindBuffer(gl.ARRAY_BUFFER, quad); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4); current = null; using = null;
    },
  };
  return g;
}
