// Rust to Rocket's six cars, one for each rebuild of the Car upgrade, all our own designs:
// Rust Bucket, Family Wagon, Trail Truck, Hot Hatch, Thunder GT and Rocket.
// Each is a few side profiles pushed out sideways (hulls), with paint, glass and lights laid on them as thin decals,
// which costs two triangles each. That keeps the look simple and toy-like while staying cheap for the Chromecast.
// Load after gfx.js. Sets window.RR_CARS = [{ name, look, make }] in rebuild order. make() returns
//   body:  Mesh, the car facing +z with its wheels on the ground at y = 0
//   wheel: { r, w, at } radius, width and the four wheel centers
//   tire:  Mesh, this car's own wheel (round tire, colored rim, spokes so you can see it roll), turning around x
//   flame: { mesh, at } the Rocket only: a flame to draw at 'at' with the body's matrix, flickering in length (z)
//   len:   body length in meters, for the shadow
'use strict';
(() => {
const TAU = Math.PI * 2;

// ---------- Shape helpers ----------
/** Cuts a simple polygon ([[u, v], ...], either winding, convex or not) into triangles. */
function earcut(pts) {
  const idx = pts.map((_, i) => i), out = [];
  let area = 0; for (let i = 0; i < pts.length; i++) { const a = pts[i], b = pts[(i + 1) % pts.length]; area += a[0] * b[1] - b[0] * a[1]; }
  const s = area > 0 ? 1 : -1, cross = (a, b, c) => ((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])) * s;
  const inside = (p, a, b, c) => cross(a, b, p) >= 0 && cross(b, c, p) >= 0 && cross(c, a, p) >= 0;
  while (idx.length > 3) {
    let cut = -1;
    for (let i = 0; i < idx.length && cut < 0; i++) {
      const ia = idx[(i + idx.length - 1) % idx.length], ib = idx[i], ic = idx[(i + 1) % idx.length], a = pts[ia], b = pts[ib], c = pts[ic];
      const k = cross(a, b, c);
      if (Math.abs(k) < 1e-9) { cut = i; continue; } // a point on a straight line: drop it
      if (k < 0) continue;
      if (idx.some(j => j !== ia && j !== ib && j !== ic && inside(pts[j], a, b, c))) continue;
      out.push([ia, ib, ic]); cut = i;
    }
    if (cut < 0) break; // not a simple polygon; give up on the rest
    idx.splice(cut, 1);
  }
  if (idx.length === 3) out.push(idx.slice());
  return out;
}
const lerp3 = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const norm = v => { const l = Math.hypot(v[0], v[1], v[2]) || 1; return [v[0] / l, v[1] / l, v[2] / l]; };

/**
 * A side profile pushed out to both sides: pts are [z, y] (or [z, y, color] to paint the strip from that point to the
 * next) going round the shape. Half-width w at height y0 and wt at y1 (in between and beyond it changes evenly, so a
 * cabin can lean in at the top). Returns helpers for laying decals on its strips and sides.
 */
function hull(m, pts, o) {
  const col = o.col, sideCol = o.side || col, x0 = o.x || 0, n = pts.length, b = o.bev == null ? .05 : o.bev;
  const hw = o.wt == null ? () => o.w : y => o.w + (o.wt - o.w) * (y - o.y0) / (o.y1 - o.y0);
  let area = 0; for (let i = 0; i < n; i++) { const a = pts[i], q = pts[(i + 1) % n]; area += a[0] * q[1] - q[0] * a[1]; }
  const s = area > 0 ? 1 : -1;
  // each strip's inward normal in the profile's plane
  const nin = pts.map((p, i) => { const q = pts[(i + 1) % n], dz = q[0] - p[0], dy = q[1] - p[1], l = Math.hypot(dz, dy) || 1; return [-s * dy / l, s * dz / l]; });
  // the sides are the outline pulled in by the bevel, so every edge is cut at 45 degrees and catches the light
  const cap = pts.map((p, i) => {
    const a = nin[(i + n - 1) % n], c = nin[i], k = Math.min(2.5, 1 / Math.max(.4, 1 + a[0] * c[0] + a[1] * c[1]));
    return [p[0] + (a[0] + c[0]) * b * k, p[1] + (a[1] + c[1]) * b * k];
  });
  const sides = o.sides || [-1, 1];
  for (const [a, c, d] of earcut(cap)) for (const sd of sides) {
    const v = i => [x0 + sd * hw(cap[i][1]), cap[i][1], cap[i][0]];
    m.tri(v(a), v(c), v(d), sideCol, [x0, cap[a][1], cap[a][0]]);
  }
  const edges = [];
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n, p = pts[i], q = pts[j], [inZ, inY] = nin[i], c = p[2] || col;
    const A = [x0 - hw(p[1]) + b, p[1], p[0]], B = [x0 + hw(p[1]) - b, p[1], p[0]], C = [x0 + hw(q[1]) - b, q[1], q[0]], D = [x0 - hw(q[1]) + b, q[1], q[0]];
    const from = [x0, (p[1] + q[1]) / 2 + inY * .05, (p[0] + q[0]) / 2 + inZ * .05];
    m.quad(A, B, C, D, c, from);
    if (b > 0) for (const sd of sides) { // the bevel between the strip and the side
      const E = [x0 + sd * hw(cap[i][1]), cap[i][1], cap[i][0]], F = [x0 + sd * hw(cap[j][1]), cap[j][1], cap[j][0]];
      m.quad(sd > 0 ? B : A, sd > 0 ? C : D, F, E, c, [x0, from[1], from[2]]);
    }
    edges.push({ A, B, C, D, out: [0, -inY, -inZ] });
  }
  return {
    hw,
    /** A decal on strip i: across from fx0 to fx1 (-1 is the left edge, 1 the right), along from t0 to t1. */
    on(i, fx0, fx1, t0, t1, c, lift = .012) {
      const e = edges[i], P = (fx, t) => { const u = (fx + 1) / 2, a = lerp3(lerp3(e.A, e.B, u), lerp3(e.D, e.C, u), t); return [a[0] + e.out[0] * lift, a[1] + e.out[1] * lift, a[2] + e.out[2] * lift]; };
      const mid = P((fx0 + fx1) / 2, (t0 + t1) / 2);
      m.quad(P(fx0, t0), P(fx1, t0), P(fx1, t1), P(fx0, t1), c, [mid[0] - e.out[0], mid[1] - e.out[1], mid[2] - e.out[2]]);
    },
    /** The same decal on both sides of the middle, for pairs of lights. */
    pair(i, fx0, fx1, t0, t1, c, lift) { this.on(i, fx0, fx1, t0, t1, c, lift); this.on(i, -fx1, -fx0, t0, t1, c, lift); },
    /** A flat decal on the sides ([[z, y], ...]): sd is -1, 1, or 0 for both. */
    side(poly, c, sd = 0, lift = .012) {
      for (const k of sd ? [sd] : [-1, 1]) for (const [a, b, d] of earcut(poly)) {
        const v = i => [x0 + k * (hw(poly[i][1]) + lift), poly[i][1], poly[i][0]];
        m.tri(v(a), v(b), v(d), c, [x0, poly[a][1], poly[a][0]]);
      }
    },
  };
}

/** A flat plate with thickness t, from a flat outline of 3D points (fins, wings, mud flaps). */
function slab(m, pts, t, col) {
  let nx = 0, ny = 0, nz = 0; const n = pts.length;
  for (let i = 0; i < n; i++) { const a = pts[i], b = pts[(i + 1) % n]; nx += (a[1] - b[1]) * (a[2] + b[2]); ny += (a[2] - b[2]) * (a[0] + b[0]); nz += (a[0] - b[0]) * (a[1] + b[1]); }
  const N = norm([nx, ny, nz]), U = norm([pts[1][0] - pts[0][0], pts[1][1] - pts[0][1], pts[1][2] - pts[0][2]]);
  const V = [N[1] * U[2] - N[2] * U[1], N[2] * U[0] - N[0] * U[2], N[0] * U[1] - N[1] * U[0]];
  const c = pts.reduce((s, p) => [s[0] + p[0] / n, s[1] + p[1] / n, s[2] + p[2] / n], [0, 0, 0]);
  const flat = pts.map(p => { const d = [p[0] - c[0], p[1] - c[1], p[2] - c[2]]; return [d[0] * U[0] + d[1] * U[1] + d[2] * U[2], d[0] * V[0] + d[1] * V[1] + d[2] * V[2]]; });
  const off = (p, k) => [p[0] + N[0] * k, p[1] + N[1] * k, p[2] + N[2] * k], top = pts.map(p => off(p, t / 2)), bot = pts.map(p => off(p, -t / 2));
  for (const [a, b, d] of earcut(flat)) { m.tri(top[a], top[b], top[d], col, c); m.tri(bot[a], bot[b], bot[d], col, c); }
  for (let i = 0; i < n; i++) { const j = (i + 1) % n; m.quad(top[i], top[j], bot[j], bot[i], col, c); }
}

/**
 * A round solid along z: prof is [[z, r], ...] (or [z, r, color] for the band from that ring to the next), n sides,
 * centered on (x, y), stretched by sx and sy. Ends with r > 0 are closed, in capA (back) and capB (front) colors.
 */
function lathe(m, prof, n, o) {
  const x = o.x || 0, y = o.y || 0, sx = o.sx || 1, sy = o.sy || 1, a0 = o.a0 == null ? Math.PI / n : o.a0, col = o.col;
  const P = (i, r, z) => { const a = a0 + i / n * TAU; return [x + Math.cos(a) * r * sx, y + Math.sin(a) * r * sy, z]; };
  for (let k = 0; k < prof.length - 1; k++) {
    const [z0, r0, c] = prof[k], [z1, r1] = prof[k + 1], from = [x, y, (z0 + z1) / 2], cc = c || col;
    for (let i = 0; i < n; i++) {
      if (r0 > 0 && r1 > 0) m.quad(P(i, r0, z0), P(i + 1, r0, z0), P(i + 1, r1, z1), P(i, r1, z1), cc, from);
      else if (r0 > 0) m.tri(P(i, r0, z0), P(i + 1, r0, z0), [x, y, z1], cc, from);
      else m.tri([x, y, z0], P(i + 1, r1, z1), P(i, r1, z1), cc, from);
    }
  }
  const ends = [[prof[0], o.capA, 1], [prof[prof.length - 1], o.capB, -1]];
  for (const [[z, r], c, dir] of ends) if (r > 0) for (let i = 0; i < n; i++) m.tri(P(i, r, z), P(i + 1, r, z), [x, y, z], c || col, [x, y, z + dir]);
}

/**
 * A wheel turning around x: a round tire with rounded shoulders (so it reads round as it rolls), a sidewall ring and
 * a domed rim on both faces, painted in 'spokes' light and dark slices so the turning shows. n must be a multiple of
 * 2 * spokes. 12 * n triangles.
 */
function tire(r, w, n, o) {
  const m = new Mesh(), rubber = o.rubber || [40, 40, 46], tread = rubber.map(v => v * 1.3), wall = o.wall || rubber, rim = o.rim, dark = o.spoke || rim.map(v => v * .45), k = o.spokes || 4;
  const P = (a, rad, x) => [x, Math.cos(a) * rad, Math.sin(a) * rad], O = [0, 0, 0];
  const ring = [[w / 2, r * .62], [w / 2, r * .86], [w * .36, r], [-w * .36, r], [-w / 2, r * .86], [-w / 2, r * .62]];
  const bandCol = [wall, rubber, null, rubber, wall];
  for (let i = 0; i < n; i++) {
    const a = i / n * TAU, b = (i + 1) / n * TAU;
    for (let j = 0; j < 5; j++) {
      const [x0, r0] = ring[j], [x1, r1] = ring[j + 1];
      m.quad(P(a, r0, x0), P(b, r0, x0), P(b, r1, x1), P(a, r1, x1), bandCol[j] || (i & 1 ? rubber : tread), O);
    }
    const c = Math.floor(i * 2 * k / n) % 2 ? rim : dark;
    for (const s of [-1, 1]) m.tri(P(a, r * .62, s * w / 2), P(b, r * .62, s * w / 2), [s * w * .6, 0, 0], c, O);
  }
  return m;
}

// ---------- Colors ----------
const GLASS = [62, 92, 122], CHROME = [208, 212, 220], BLACK = [38, 38, 44], LAMP = [255, 238, 150], RED = [226, 48, 40], PLATE = [240, 236, 220], AMBER = [255, 160, 40];
const wheelsAt = (x, y, zf, zb) => [[-x, y, zf], [x, y, zf], [-x, y, zb], [x, y, zb]];
/** A dark arch over each wheel, on both sides of a hull: the wheel well. */
function arches(h, wheel, bottom, col, pad = .1) {
  for (const [, , z] of wheel.at.filter(p => p[0] > 0)) {
    const R = wheel.r + pad, poly = [];
    for (let i = 0; i <= 8; i++) { const a = Math.PI * i / 8; poly.push([z + Math.cos(a) * R, Math.max(bottom + .05, wheel.at[0][1] + Math.sin(a) * R)]); }
    h.side(poly, col, 0, .014);
  }
}
const exhaust = (m, x, y, z, r = .07, len = .35, col = [110, 110, 118]) => lathe(m, [[z - len, r], [z, r]], 6, { x, y, col, capA: [25, 25, 28] });

// ---------- 1. Rust Bucket: boxy, patched, one door from another car ----------
function rustBucket() {
  const m = new Mesh(), rust = [214, 104, 52], dark = [150, 70, 40], cream = [236, 210, 160], teal = [60, 170, 170], grey = [150, 150, 158], primer = [170, 166, 160];
  const wheel = { r: .42, w: .32, at: wheelsAt(.95, .42, 1.3, -1.3) };
  const body = hull(m, [[-2.0, .36], [2.0, .36], [2.08, .55], [2.04, .92], [1.0, 1.02], [-1.3, 1.06], [-1.95, 1.0], [-2.06, .6]], { w: .95, wt: .9, y0: .36, y1: 1.06, col: rust });
  arches(body, wheel, .36, [52, 40, 36]);
  const cab = hull(m, [[-1.36, 1.0], [.85, 1.0], [.45, 1.68], [-1.05, 1.72]], { w: .86, wt: .7, y0: 1.0, y1: 1.72, col: cream });
  cab.on(1, -.82, .82, .1, .92, GLASS); cab.on(3, -.8, .8, .1, .88, GLASS);            // windscreen, back window
  cab.side([[.72, 1.1], [.4, 1.6], [-.18, 1.62], [-.18, 1.1]], GLASS); cab.side([[-.3, 1.1], [-.3, 1.62], [-.98, 1.64], [-1.2, 1.1]], GLASS);
  cab.on(2, -.55, -.05, .2, .6, primer);                                                // a primer patch on the roof
  body.side([[.78, .44], [.78, 1.0], [-.25, 1.02], [-.25, .44]], teal, -1);             // the door from another car
  body.side([[.78, .44], [.78, 1.0], [.76, 1.0], [.76, .44]], BLACK, 1);                // door seams
  body.side([[-.25, .44], [-.25, 1.0], [-.27, 1.0], [-.27, .44]], BLACK, 0, .016);
  body.side([[-1.45, .5], [-1.15, .46], [-1.0, .62], [-1.2, .74], [-1.5, .7]], dark, 1); // rust holes
  body.side([[1.55, .82], [1.8, .8], [1.85, .9], [1.6, .94]], dark, -1);
  body.on(3, .15, .7, .25, .7, dark); body.on(3, -.6, -.35, .5, .8, dark);               // rust on the bonnet
  body.on(5, -.75, -.2, .2, .8, dark);                                                   // and the boot
  body.on(2, -.86, -.5, .35, .8, LAMP); body.on(2, .5, .86, .35, .8, [170, 160, 120]);   // headlights, one dim
  body.on(2, -.38, .38, .25, .75, BLACK); for (let i = 0; i < 3; i++) body.on(2, -.3 + i * .25, -.2 + i * .25, .3, .7, CHROME, .02); // grille
  body.on(6, -.9, -.62, .15, .5, RED); body.on(6, .62, .9, .15, .5, AMBER);              // tail lights: one taped over
  body.on(6, .72, .8, .1, .55, [235, 225, 200], .02);                                    // the tape
  body.on(6, -.25, .25, .4, .75, PLATE);
  m.box(-1.02, .3, 1.98, 1.02, .5, 2.14, grey); m.box(-1.0, .3, -2.14, .7, .48, -2.0, grey); // bumpers, the back one short
  exhaust(m, .55, .3, -2.06, .07, .3);
  for (const s of [-1, 1]) m.box(s * .9 - .12, 1.14, .5, s * .9 + .12, 1.32, .64, rust); // mirrors
  m.box(-.98, 1.0, .5, -1.06, 1.1, .6, cream);                                            // one held on with tape
  for (const x of [-.55, .55]) m.box(x - .04, 1.72, -.95, x + .04, 1.82, .4, BLACK);     // roof rack
  m.box(-.36, 1.82, -.6, .36, 2.08, .1, [140, 100, 60], .04, .04);                         // a crate on it
  m.box(-.4, 1.9, -.3, .4, 1.94, -.24, [200, 60, 40]);                                     // tied down with a strap
  m.box(.7, 1.0, -1.85, .74, 1.65, -1.81, BLACK);                                           // a bent aerial
  return { body: m, wheel, tire: tire(wheel.r, wheel.w, 16, { rim: [180, 176, 168], spokes: 4 }), len: 4.3 };
}

// ---------- 2. Family Wagon: long roof, wood side panels, luggage on the rack, whitewall tires ----------
function familyWagon() {
  const m = new Mesh(), blue = [108, 172, 226], white = [246, 246, 240], wood = [156, 98, 54], trim = [236, 214, 168];
  const wheel = { r: .4, w: .3, at: wheelsAt(.97, .4, 1.4, -1.45) };
  const body = hull(m, [[-2.22, .34], [2.16, .34], [2.26, .54], [2.2, .88], [1.15, .99], [-2.18, 1.0], [-2.3, .6]], { w: .97, wt: .93, y0: .34, y1: 1.0, col: blue });
  body.side([[1.95, .46], [1.95, .9], [-2.05, .92], [-2.05, .46]], trim);                 // wood panels in a cream frame
  body.side([[1.88, .5], [1.88, .86], [-1.98, .88], [-1.98, .5]], wood, 0, .02);
  body.side([[.25, .5], [.25, .86], [.22, .86], [.22, .5]], trim, 0, .026); body.side([[-.95, .5], [-.95, .86], [-.98, .86], [-.98, .5]], trim, 0, .026);
  arches(body, wheel, .34, [44, 44, 52]);
  const cab = hull(m, [[-2.16, .98], [1.12, .98], [.62, 1.64], [-1.98, 1.68]], { w: .9, wt: .76, y0: .98, y1: 1.68, col: white });
  cab.on(1, -.84, .84, .1, .92, GLASS); cab.on(3, -.82, .82, .1, .9, GLASS);
  cab.side([[.95, 1.08], [.52, 1.58], [.05, 1.6], [.05, 1.08]], GLASS); cab.side([[-.08, 1.08], [-.08, 1.6], [-1.0, 1.61], [-1.0, 1.08]], GLASS);
  cab.side([[-1.12, 1.08], [-1.12, 1.61], [-1.88, 1.62], [-2.05, 1.08]], GLASS);
  body.on(2, -.88, -.55, .35, .8, LAMP); body.on(2, .55, .88, .35, .8, LAMP); body.on(2, -.48, .48, .3, .75, CHROME);
  for (let i = 0; i < 4; i++) body.on(2, -.44, .44, .38 + i * .1, .42 + i * .1, BLACK, .02);
  body.on(5, -.94, -.72, .2, .95, RED); body.on(5, .72, .94, .2, .95, RED); body.on(5, -.3, .3, .2, .6, PLATE);
  body.on(5, -.6, .6, .7, .78, CHROME, .016);                                                // tailgate handle
  m.box(-1.02, .3, 2.14, 1.02, .46, 2.3, CHROME); m.box(-1.02, .3, -2.36, 1.02, .46, -2.2, CHROME);
  exhaust(m, -.55, .3, -2.2, .07, .2);
  for (const s of [-1, 1]) m.box(s * .92 - .1, 1.1, .7, s * .92 + .1, 1.26, .82, white);
  for (const x of [-.62, .62]) m.box(x - .04, 1.68, -1.8, x + .04, 1.78, .45, BLACK);         // roof rails and bars
  for (const z of [-1.5, .1]) m.box(-.66, 1.76, z - .04, .66, 1.8, z + .04, BLACK);
  m.box(-.5, 1.8, -1.35, .3, 2.16, -.55, [228, 80, 70], .03, .03);                            // a red suitcase
  m.box(-.48, 2.0, -1.36, .28, 2.03, -.54, [250, 210, 80]);                                   // with a yellow band
  lathe(m, [[-.4, .2], [.35, .2]], 8, { x: .35, y: 2.0, col: [80, 160, 90] });                // a rolled-up tent
  m.box(.2, 2.0, -.15, .5, 2.22, .38, [120, 90, 160], .02, .02);                              // and a bag
  return { body: m, wheel, tire: tire(wheel.r, wheel.w, 16, { rim: CHROME, wall: [236, 236, 230], spokes: 8 }), len: 4.6 };
}

// ---------- 3. Trail Truck: a lifted pickup with big tires, a light bar and a snorkel ----------
function trailTruck() {
  const m = new Mesh(), red = [222, 60, 48], darkRed = [168, 40, 34], flare = [44, 44, 50], frame = [60, 60, 66];
  const wheel = { r: .58, w: .44, at: wheelsAt(1.0, .58, 1.45, -1.4) };
  m.box(-.6, .5, -2.1, .6, .86, 2.1, frame);                                                  // the chassis under it all
  for (const [x, , z] of wheel.at) m.box(Math.sign(x) * .5 - .08, .45, z - .08, Math.sign(x) * .5 + .08, .9, z + .08, [255, 200, 40]); // springs
  const body = hull(m, [[-2.32, .86], [2.24, .86], [2.34, 1.12], [2.26, 1.46], [.95, 1.56], [-.62, 1.56], [-.62, 1.2], [-2.32, 1.2]], { w: .96, col: red });
  arches(body, wheel, .86, flare, .14);
  const cab = hull(m, [[-.62, 1.5], [.95, 1.5], [.6, 2.14], [-.55, 2.16]], { w: .92, wt: .82, y0: 1.5, y1: 2.16, col: red });
  cab.on(1, -.86, .86, .1, .9, GLASS); cab.on(3, -.82, .82, .12, .85, GLASS);
  cab.side([[.78, 1.6], [.5, 2.06], [-.42, 2.08], [-.42, 1.6]], GLASS);
  for (const s of [-1, 1]) {                                                                   // the bed's walls and tailgate
    m.box(s > 0 ? .84 : -.96, 1.2, -2.32, s > 0 ? .96 : -.84, 1.62, -.62, red);
    m.box(s > 0 ? .82 : -.98, 1.62, -2.34, s > 0 ? .98 : -.82, 1.68, -.62, darkRed);
  }
  m.box(-.96, 1.2, -2.34, .96, 1.64, -2.22, red);
  m.box(-.8, 1.4, -2.36, .8, 1.5, -2.34, BLACK);                                                // tailgate handle
  for (const s of [-1, 1]) m.box(s * .78 - .14, 1.26, -2.37, s * .78 + .14, 1.56, -2.33, RED);  // tail lights
  m.cyl(-.3, 1.2, -1.5, .46, 1.42, .46, 10, BLACK); m.cyl(-.3, 1.42, -1.5, .2, 1.45, .2, 6, [180, 180, 186]); // spare tire in the bed
  m.box(.15, 1.2, -1.15, .85, 1.5, -.75, [60, 120, 200]);                                       // a toolbox
  for (const s of [-1, 1]) m.box(s * .7 - .06, 1.66, -.78, s * .7 + .06, 2.45, -.66, BLACK);    // roll bar
  m.box(-.76, 2.35, -.8, .76, 2.47, -.64, BLACK);
  m.box(-.62, 2.16, .2, .62, 2.3, .4, BLACK);                                                    // light bar
  for (let i = 0; i < 4; i++) m.box(-.55 + i * .29, 2.18, .4, -.35 + i * .29, 2.28, .42, LAMP);
  body.on(2, -.88, -.58, .35, .8, LAMP); body.on(2, .58, .88, .35, .8, LAMP); body.on(2, -.5, .5, .25, .8, BLACK);
  for (let i = 0; i < 3; i++) body.on(2, -.45, .45, .34 + i * .17, .4 + i * .17, [110, 110, 118], .02);
  m.box(-1.0, .9, 2.3, 1.0, 1.0, 2.42, BLACK); for (const x of [-.6, .6]) m.box(x - .06, .9, 2.3, x + .06, 1.5, 2.42, BLACK); // bull bar
  m.box(-.66, 1.36, 2.36, .66, 1.44, 2.44, BLACK);
  for (const [x, , z] of wheel.at) m.box(x > 0 ? .9 : -1.24, 1.1, z - .74, x > 0 ? 1.24 : -.9, 1.22, z + .74, flare, 0, .22); // fender flares
  for (const s of [-1, 1]) slab(m, [[s * 1.0, .45, -2.05], [s * 1.0, 1.0, -2.05], [s * 1.0, 1.0, -2.15], [s * 1.0, .45, -2.15]], .3, BLACK); // mud flaps
  m.cyl(.98, 1.3, .8, .08, 2.12, .08, 6, BLACK); m.box(.92, 2.08, .74, 1.04, 2.18, .95, BLACK); // snorkel
  return { body: m, wheel, tire: tire(wheel.r, wheel.w, 16, { rim: [240, 240, 236], spoke: [70, 70, 78], spokes: 8, rubber: [36, 36, 40] }), len: 4.8 };
}

// ---------- 4. Hot Hatch: short and sporty, racing stripes, a roof spoiler ----------
function hotHatch() {
  const m = new Mesh(), yellow = [252, 206, 44], stripe = [34, 34, 40];
  const wheel = { r: .4, w: .34, at: wheelsAt(.96, .4, 1.22, -1.2) };
  const body = hull(m, [[-1.86, .3], [1.9, .3], [1.99, .48], [1.93, .76], [.95, .9], [-1.6, .96], [-1.86, .9], [-1.92, .52]], { w: .96, wt: .92, y0: .3, y1: .96, col: yellow });
  arches(body, wheel, .3, [40, 40, 46]);
  const cab = hull(m, [[-1.7, .92], [.86, .9], [.28, 1.48], [-1.2, 1.5]], { w: .88, wt: .7, y0: .9, y1: 1.5, col: yellow });
  cab.on(1, -.84, .84, .1, .92, GLASS); cab.on(3, -.8, .8, .12, .88, GLASS);
  cab.side([[.72, .98], [.24, 1.42], [-.32, 1.43], [-.32, .98]], GLASS); cab.side([[-.44, .98], [-.44, 1.43], [-1.12, 1.44], [-1.5, .98]], GLASS);
  for (const [h, i] of [[body, 3], [cab, 2], [body, 5]]) h.pair(i, .1, .34, 0, 1, stripe); // the stripes run nose to tail
  body.pair(2, .1, .34, 0, 1, stripe);
  body.side([[1.6, .36], [-1.55, .36], [-1.55, .44], [1.6, .44]], stripe);                    // side skirts
  body.side([[1.85, .68], [.1, .7], [-.2, .86], [-.3, .86], [0, .66], [1.85, .62]], stripe);   // a swoosh along the side
  body.on(2, -.92, -.6, .45, .82, LAMP); body.on(2, .6, .92, .45, .82, LAMP); body.on(2, -.46, .46, .4, .7, BLACK);
  body.on(1, -.96, .96, 0, .5, BLACK);                                                          // splitter
  body.on(6, -.92, -.62, .05, .45, RED); body.on(6, .62, .92, .05, .45, RED); body.on(6, -.3, .3, .5, .85, PLATE); body.pair(6, .1, .34, 0, .4, stripe);
  body.on(7, -.6, .6, .1, .9, BLACK);                                                           // diffuser
  slab(m, [[-.84, 1.5, -1.12], [.84, 1.5, -1.12], [.86, 1.52, -1.45], [-.86, 1.52, -1.45]], .05, BLACK); // roof spoiler
  for (const x of [-.22, .22]) exhaust(m, x, .32, -1.86, .085, .25, CHROME);
  for (const s of [-1, 1]) m.box(s * .9 - .1, 1.0, .62, s * .9 + .1, 1.14, .74, stripe);
  m.box(-.22, .9, .4, .22, .94, .8, BLACK);                                                     // bonnet scoop
  return { body: m, wheel, tire: tire(wheel.r, wheel.w, 16, { rim: [245, 245, 245], spoke: [40, 40, 46], spokes: 4 }), len: 3.9 };
}

// ---------- 5. Thunder GT: long and low, a lightning bolt down each side, a big rear wing ----------
function thunderGT() {
  const m = new Mesh(), paint = [84, 70, 214], bolt = [255, 214, 44], carbon = [44, 44, 52], gold = [236, 186, 56];
  const wheel = { r: .4, w: .38, at: wheelsAt(1.0, .4, 1.5, -1.45) };
  const body = hull(m, [[-2.36, .28], [2.3, .28], [2.44, .4], [2.28, .6], [1.0, .82], [-1.4, .9], [-2.3, .88], [-2.42, .5]], { w: 1.0, wt: .94, y0: .28, y1: .9, col: paint });
  arches(body, wheel, .28, [30, 30, 36]);
  const cab = hull(m, [[-1.62, .86], [.72, .82], [-.1, 1.26], [-.92, 1.26]], { w: .9, wt: .64, y0: .82, y1: 1.26, col: paint });
  cab.on(1, -.82, .82, .08, .95, GLASS); cab.on(3, -.78, .78, .1, .9, GLASS); cab.on(2, -.8, .8, 0, 1, carbon, .008);
  cab.side([[.55, .9], [-.12, 1.2], [-.88, 1.2], [-1.3, .9]], GLASS);
  body.side([[1.7, .62], [.8, .7], [.95, .52], [-.1, .6], [.05, .4], [-1.2, .56], [-.2, .5], [-.35, .68], [.55, .62], [.45, .75]], bolt); // the bolt
  body.side([[-.95, .45], [-1.45, .48], [-1.45, .78], [-1.15, .78]], BLACK);                     // side intakes
  body.pair(3, .2, .45, .3, .7, carbon);                                                         // bonnet vents
  body.on(2, -.9, -.45, .25, .6, LAMP); body.on(2, .45, .9, .25, .6, LAMP); body.on(2, -.35, .35, .5, .9, BLACK);
  for (const x of [-.85, -.55, .35, .65]) body.on(6, x, x + .2, .08, .4, RED);                   // four tail lights
  body.on(6, -.22, .22, .45, .8, PLATE);
  body.on(7, -.9, .9, .05, .95, carbon); for (let i = 0; i < 5; i++) body.on(7, -.6 + i * .3, -.56 + i * .3, .1, .9, [80, 80, 90], .02); // diffuser
  for (const x of [-.36, .36]) exhaust(m, x, .34, -2.38, .09, .25, CHROME);
  for (const s of [-1, 1]) m.box(s * .55 - .04, .88, -2.2, s * .55 + .04, 1.25, -2.0, carbon);   // the wing on its stands
  slab(m, [[-1.0, 1.28, -1.95], [1.0, 1.28, -1.95], [1.0, 1.34, -2.45], [-1.0, 1.34, -2.45]], .07, carbon);
  for (const s of [-1, 1]) slab(m, [[s * 1.02, 1.12, -1.95], [s * 1.02, 1.44, -2.05], [s * 1.02, 1.44, -2.5], [s * 1.02, 1.12, -2.45]], .04, bolt);
  for (const s of [-1, 1]) m.box(s * .88 - .1, .92, .5, s * .88 + .1, 1.04, .62, paint);
  return { body: m, wheel, tire: tire(wheel.r, wheel.w, 16, { rim: gold, spoke: [40, 40, 46], spokes: 8 }), len: 4.9 };
}

// ---------- 6. Rocket: fins, a cockpit bubble and a flame ----------
function rocket() {
  const m = new Mesh(), white = [246, 246, 250], red = [228, 52, 46], yellow = [255, 204, 44], steel = [96, 98, 110];
  const wheel = { r: .36, w: .3, at: wheelsAt(.98, .36, 1.35, -1.5) }, Y = .82;
  lathe(m, [[-2.2, .5, white], [-1.95, .64, red], [-1.7, .66, white], [.6, .64, red], [.85, .6, white], [1.75, .44, red], [2.35, .2, red], [2.62, 0]], 12, { y: Y, sy: .86, col: white, capA: steel });
  lathe(m, [[-2.72, .44], [-2.45, .34], [-2.2, .3]], 12, { y: Y, sy: .86, col: steel, capA: [255, 170, 60] }); // the nozzle, glowing inside
  lathe(m, [[-.55, 0], [-.42, .26], [-.1, .38], [.35, .36], [.75, .22], [.92, 0]], 10, { y: Y + .5, sx: 1.2, sy: .9, col: [120, 200, 240] }); // cockpit bubble
  m.box(-.05, Y + .52, .15, .05, Y + .86, .45, [210, 236, 250]);                              // a shine on the glass
  slab(m, [[0, Y + .45, -1.2], [0, Y + 1.45, -2.25], [0, Y + 1.5, -2.6], [0, Y + .4, -2.3]], .08, yellow); // fins
  for (const s of [-1, 1]) slab(m, [[s * .5, Y - .1, -1.2], [s * 1.35, Y - .45, -2.3], [s * 1.38, Y - .45, -2.62], [s * .5, Y - .15, -2.3]], .08, yellow);
  for (const s of [-1, 1]) lathe(m, [[-2.15, .13], [-2.0, .16, red], [-.6, .16], [-.35, 0]], 8, { x: s * .64, y: Y + .18, col: white, capA: [255, 170, 60] }); // booster pods
  for (const [x, , z] of wheel.at) {                                                         // struts and wheel covers
    const s = Math.sign(x);
    m.box(s * .4, .3, z - .08, s * .86, .42, z + .08, steel);
    m.box(s * .8 - .17, .7, z - .46, s * .8 + .17, .8, z + .46, red, 0, .12);
  }
  lathe(m, [[2.5, .07], [2.66, .05]], 6, { y: Y, col: LAMP });                                // nose light
  const flame = new Mesh();                                                                    // flat colors: it glows
  const cone = (len, r, col) => { for (let i = 0; i < 8; i++) { const a = i / 8 * TAU, b = (i + 1) / 8 * TAU; flame.tri([Math.cos(a) * r, Math.sin(a) * r, 0], [Math.cos(b) * r, Math.sin(b) * r, 0], [0, 0, -len], col, 'flat'); } };
  cone(1.1, .32, [255, 214, 70]); cone(1.9, .2, [255, 120, 40]);
  return { body: m, wheel, tire: tire(wheel.r, wheel.w, 16, { rim: white, spoke: red, spokes: 4 }), flame: { mesh: flame, at: [0, Y, -2.72] }, len: 5.3 };
}

window.RR_CARS = [
  { name: 'Rust Bucket', look: 'Boxy, patched, one door from another car', make: rustBucket },
  { name: 'Family Wagon', look: 'Long roof, wood side panels, luggage on the rack', make: familyWagon },
  { name: 'Trail Truck', look: 'Lifted pickup, big tires, light bar and snorkel', make: trailTruck },
  { name: 'Hot Hatch', look: 'Short and sporty, racing stripes nose to tail', make: hotHatch },
  { name: 'Thunder GT', look: 'Long and low, a lightning bolt and a big wing', make: thunderGT },
  { name: 'Rocket', look: 'Fins, a cockpit bubble and a flame', make: rocket },
];
})();
