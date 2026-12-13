// Rust to Rocket's drawing: a very small WebGL renderer for low-poly, flat-shaded scenery.
// Light is baked into each vertex's color when a mesh is built, so the GPU only transforms and fogs: cheap enough for
// the Chromecast's Mali-G31. 16 bytes a vertex (3 floats, 4 color bytes). Matrices are column-major Float32Arrays
// made once and reused, so drawing a frame allocates nothing.
'use strict';
const M4 = {
  make: () => new Float32Array(16),
  persp(o, fov, aspect, near, far) {
    const t = 1 / Math.tan(fov / 2); o.fill(0);
    o[0] = t / aspect; o[5] = t; o[10] = (far + near) / (near - far); o[11] = -1; o[14] = 2 * far * near / (near - far);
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

const LIGHT = (() => { const l = [-.45, .82, -.36], n = Math.hypot(...l); return l.map(v => v / n); })();

/** Collects triangles. col is [r, g, b] 0..255. */
class Mesh {
  // two: every triangle is seen from both sides (thin things like a spring); otherwise back faces are skipped.
  constructor(two = false) { this.f = []; this.c = []; this.two = two; }
  // up: the face's normal is turned to point up (ground). from: turned to point away from this point (solids).
  tri(a, b, c, col, from) {
    // (a, b, c may be swapped below)
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx; const l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l;
    // the face is turned to point up (ground) or away from the point 'from' (solids), and wound to match, so the GPU can skip its back
    if (from === 'up' ? ny < 0 : from && from !== 'flat' ? (nx * (a[0] - from[0]) + ny * (a[1] - from[1]) + nz * (a[2] - from[2])) < 0 : false) { nx = -nx; ny = -ny; nz = -nz; const t = b; b = c; c = t; }
    const k = from === 'flat' ? 1 : .6 + .52 * Math.max(0, nx * LIGHT[0] + ny * LIGHT[1] + nz * LIGHT[2]);
    const r = Math.min(255, col[0] * k), g = Math.min(255, col[1] * k), bl = Math.min(255, col[2] * k);
    this.f.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]); this.c.push(r, g, bl, r, g, bl, r, g, bl);
    if (this.two || from === 'flat' || !from) { this.f.push(a[0], a[1], a[2], c[0], c[1], c[2], b[0], b[1], b[2]); this.c.push(r, g, bl, r, g, bl, r, g, bl); }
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

/** The renderer. Returns null where WebGL is missing. */
function Gfx(canvas) {
  const gl = canvas.getContext('webgl', { antialias: false, alpha: false, depth: true, stencil: false, powerPreference: 'high-performance', preserveDrawingBuffer: false });
  if (!gl) return null;
  const sh = (t, s) => { const o = gl.createShader(t); gl.shaderSource(o, s); gl.compileShader(o); if (!gl.getShaderParameter(o, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(o)); return o; };
  const prog = (v, f) => { const p = gl.createProgram(); gl.attachShader(p, sh(gl.VERTEX_SHADER, v)); gl.attachShader(p, sh(gl.FRAGMENT_SHADER, f)); gl.linkProgram(p); if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p)); return p; };
  const P = prog(`attribute vec3 p;attribute vec4 c;uniform mat4 vp,m;uniform vec3 eye;uniform vec2 fog;varying vec3 vc;varying float f;
void main(){vec4 w=m*vec4(p,1.);gl_Position=vp*w;vc=c.rgb;f=clamp((distance(w.xyz,eye)-fog.x)/(fog.y-fog.x),0.,1.);}`,
  `precision mediump float;uniform vec3 fc;uniform float lit;varying vec3 vc;varying float f;void main(){gl_FragColor=vec4(mix(vc*lit,fc,f*f),1.);}`);
  const S = prog(`attribute vec2 q;varying float y;void main(){y=q.y;gl_Position=vec4(q,1.,1.);}`,
    `precision mediump float;varying float y;uniform vec3 top,bot;void main(){gl_FragColor=vec4(mix(bot,top,clamp(y*1.5,0.,1.)),1.);}`);
  const U = n => gl.getUniformLocation(P, n);
  const u = { vp: U('vp'), m: U('m'), eye: U('eye'), fog: U('fog'), fc: U('fc'), lit: U('lit'), top: gl.getUniformLocation(S, 'top'), bot: gl.getUniformLocation(S, 'bot') };
  const aP = gl.getAttribLocation(P, 'p'), aC = gl.getAttribLocation(P, 'c'), aQ = gl.getAttribLocation(S, 'q');
  const quad = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, quad); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
  const vp = M4.make(), proj = M4.make(), view = M4.make();
  let fogNear = 60, fogFar = 330, fogColor = [.78, .89, .97], skyTop = [.42, .68, .96], current = null;
  const g = {
    gl, canvas,
    upload(mesh) {
      const n = mesh.count, buf = new ArrayBuffer(n * 16), fv = new Float32Array(buf), bv = new Uint8Array(buf), f = mesh.f, c = mesh.c;
      for (let i = 0; i < n; i++) { fv[i * 4] = f[i * 3]; fv[i * 4 + 1] = f[i * 3 + 1]; fv[i * 4 + 2] = f[i * 3 + 2]; bv[i * 16 + 12] = c[i * 3]; bv[i * 16 + 13] = c[i * 3 + 1]; bv[i * 16 + 14] = c[i * 3 + 2]; bv[i * 16 + 15] = 255; }
      const b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, buf, gl.STATIC_DRAW); current = null;
      return { b, n, free() { gl.deleteBuffer(b); this.n = 0; } };
    },
    sky(top, fog, near, far) { skyTop = top; fogColor = fog; fogNear = near; fogFar = far; },
    /** Starts a frame seen from eye towards at. */
    begin(w, h, ex, ey, ez, ax, ay, az, fov = 1.0) {
      gl.viewport(0, 0, w, h);
      gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL); gl.disable(gl.BLEND); gl.enable(gl.CULL_FACE); gl.cullFace(gl.BACK); gl.frontFace(gl.CCW);
      gl.clear(gl.DEPTH_BUFFER_BIT | gl.COLOR_BUFFER_BIT);
      M4.mul(vp, M4.persp(proj, fov, w / h, 1, 900), M4.look(view, ex, ey, ez, ax, ay, az));
      gl.useProgram(P); gl.enableVertexAttribArray(aP); gl.enableVertexAttribArray(aC);
      gl.uniformMatrix4fv(u.vp, false, vp); gl.uniform3f(u.eye, ex, ey, ez); gl.uniform2f(u.fog, fogNear, fogFar); gl.uniform3fv(u.fc, fogColor); gl.uniform1f(u.lit, 1);
      current = null;
    },
    fog(near, far) { gl.uniform2f(u.fog, near, far); },
    lit(k) { gl.uniform1f(u.lit, k); },
    draw(o, m) {
      if (!o || !o.n) return;
      gl.uniformMatrix4fv(u.m, false, m);
      if (current !== o.b) { gl.bindBuffer(gl.ARRAY_BUFFER, o.b); gl.vertexAttribPointer(aP, 3, gl.FLOAT, false, 16, 0); gl.vertexAttribPointer(aC, 4, gl.UNSIGNED_BYTE, true, 16, 12); current = o.b; }
      gl.drawArrays(gl.TRIANGLES, 0, o.n);
    },
    /** The sky goes last, behind everything, so it only colors what nothing else covered. */
    end() {
      gl.disableVertexAttribArray(aC);
      gl.useProgram(S); gl.uniform3fv(u.top, skyTop); gl.uniform3fv(u.bot, fogColor);
      gl.bindBuffer(gl.ARRAY_BUFFER, quad); gl.vertexAttribPointer(aQ, 2, gl.FLOAT, false, 0, 0); gl.enableVertexAttribArray(aQ);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4); gl.disableVertexAttribArray(aQ); current = null;
    },
  };
  return g;
}
