// Couch Castle's models: the living room floor (one baked mesh), the couch castle, the dust bunnies, the heroes and the
// pillow towers. All our own low-poly shapes, built from gfx.js's boxes, cylinders and blobs. x runs along the room
// (the bed on the left, the couch on the right), z toward the camera, y up; 1 unit is about a toy's step.
'use strict';
const CC_PATH = [[-21, -6], [-12, -6], [-12, 6], [-3, 6], [-3, -7], [6, -7], [6, 5], [13, 5], [13, 0], [15, 0]];
const CC_PADS = [[-16, 0.5], [-7.5, 0], [0, 0.5], [1.5, -10], [9.5, -1], [9.5, 8.6]];
// Each chapter is another room of the house, with its own floor colours (the 4X map: rooms to win back, one by one).
const CC_ROOMS = [
  { name: 'Living Room', icon: '🛋️', rug: [176, 70, 66], edge: [226, 184, 92], runner: [232, 214, 170], floor: [158, 110, 70] },
  { name: 'Kitchen', icon: '🍳', rug: [70, 120, 160], edge: [236, 236, 236], runner: [240, 230, 200], floor: [200, 200, 196] },
  { name: 'Backyard', icon: '🌳', rug: [92, 150, 70], edge: [120, 90, 60], runner: [205, 180, 130], floor: [110, 160, 80] },
  { name: 'Attic', icon: '📦', rug: [120, 90, 150], edge: [200, 170, 120], runner: [214, 196, 160], floor: [130, 100, 75] },
];

function ccRoom(ch) {
  const R = CC_ROOMS[ch % CC_ROOMS.length], m = new Mesh();
  m.box(-30, -1, -20, 30, 0, 22, R.floor);
  for (let i = -30; i < 30; i += 3) m.box(i, 0, -20, i + .08, .01, 22, R.floor.map(c => c * .8)); // floor boards
  m.box(-30, 0, -20, 30, 12, -18.5, [236, 222, 200]); // the back wall
  m.box(-30, 0, -18.5, 30, .8, -18.2, [255, 255, 255]); // skirting
  m.box(-22, 0, -13, 22, .05, 13, R.edge); m.box(-21, .05, -12, 21, .07, 12, R.rug);
  // the runner the bunnies follow
  for (let i = 0; i + 1 < CC_PATH.length; i++) {
    const [ax, az] = CC_PATH[i], [bx, bz] = CC_PATH[i + 1], w = 1.4;
    m.box(Math.min(ax, bx) - w, .07, Math.min(az, bz) - w, Math.max(ax, bx) + w, .1, Math.max(az, bz) + w, R.runner);
  }
  // build pads: a cross-stitched square where a pillow tower can go
  for (const [x, z] of CC_PADS) {
    m.box(x - 1.3, .07, z - 1.3, x + 1.3, .12, z + 1.3, [255, 236, 170]);
    m.box(x - 1, .12, z - .15, x + 1, .14, z + .15, [200, 150, 60]); m.box(x - .15, .12, z - 1, x + .15, .14, z + 1, [200, 150, 60]);
  }
  // the bed on the left, with the dark gap the bunnies come out of
  m.box(-30, 0, -14, -22, 3.4, 4, [80, 100, 168], 0, 0, [120, 150, 220]);
  m.box(-30, 3.4, -14, -24, 4.4, 4, [240, 240, 250]);
  m.box(-22.1, 0, -8, -21.9, 1.6, -4, [26, 22, 34]);
  m.box(-22.4, 1.6, -14, -21.8, 3.6, 4, [110, 136, 200]); // the bedspread hanging down
  // toys and furniture, off the path
  m.box(-17, 0, 8, -14, 2.2, 11, [130, 84, 50], .2, .2); // a toy chest
  m.box(-17.2, 2.2, 7.8, -13.8, 2.6, 11.2, [160, 104, 62]);
  m.cyl(-7.5, 0, 10, 1.1, .1, 1.1, 10, [60, 60, 70]); m.cyl(-7.5, .1, 10, .15, 6, .15, 6, [180, 180, 190]); m.cyl(-7.5, 6, 10, 1.6, 7.6, .9, 10, [255, 230, 160]); // a lamp
  const blocks = [[-9, -10.5, [230, 70, 70]], [-8, -10.8, [70, 140, 230]], [-8.5, -10.6, [250, 200, 60], 1], [17, 10, [90, 200, 120]], [18.4, 10.4, [230, 120, 200]], [4, 10.5, [250, 160, 60]]];
  for (const [x, z, c, up] of blocks) m.box(x - .6, up ? 1.2 : 0, z - .6, x + .6, up ? 2.4 : 1.2, z + .6, c);
  m.blob(19, .9, -11, 1.4, 1, [240, 120, 60], 3); m.box(18, 1.4, -11.2, 20, 1.6, -10.8, [255, 255, 255]); // a ball
  return m;
}

// The castle: a couch with pillow towers on its corners and a blanket flag.
function ccCastle() {
  const m = new Mesh(), c = [110, 92, 170], d = [86, 70, 140], p = [255, 248, 236];
  m.box(15, 0, -7, 22, 1.8, 7, c); m.box(15.3, 1.8, -6.5, 20, 2.6, 6.5, [140, 120, 200]); // seat and cushions
  m.box(20, 1.8, -7, 22, 5.2, 7, d, 0, 0, [130, 110, 196]); // the back
  m.box(15, 1.8, -7.6, 22, 3.6, -6.2, d, 0, 0, c); m.box(15, 1.8, 6.2, 22, 3.6, 7.6, d, 0, 0, c); // arms
  m.box(14.85, 0, -1.3, 15.05, 1.6, 1.3, [40, 30, 60]); // the gate
  for (const [x, z] of [[15.6, -7], [15.6, 7], [21, -7], [21, 7]]) {
    m.box(x - .9, 0, z - .9, x + .9, 6, z + .9, p);
    for (const [dx, dz] of [[-.9, -.9], [.3, -.9], [-.9, .3], [.3, .3]]) m.box(x + dx, 6, z + dz, x + dx + .6, 6.7, z + dz + .6, p);
  }
  m.box(16.4, 2.6, -2.2, 18.4, 4.2, -.2, p); m.box(16.4, 2.6, .2, 18.4, 4.2, 2.2, [255, 220, 120]); // two pillows on the seat
  m.cyl(21, 6, 0, .12, 10.5, .12, 6, [200, 200, 210]);
  m.tri([21, 10.4, 0], [21, 8.6, 0], [23.6, 9.5, 0], [232, 104, 58], [21, 9.5, -1]); m.tri([21, 10.4, 0], [23.6, 9.5, 0], [21, 8.6, 0], [232, 104, 58], [21, 9.5, 1]);
  return m;
}

// Enemies face +x (where they walk) at yaw 0... they are placed with a yaw that turns +z toward their heading.
function ccBunny() {
  const m = new Mesh(), g = [196, 196, 206];
  m.blob(0, .75, 0, .8, .7, g, 1); m.blob(0, 1.25, .55, .5, .45, g, 2);
  m.box(-.3, 1.5, .4, -.12, 2.5, .6, g); m.box(.12, 1.5, .4, .3, 2.5, .6, g);
  m.box(-.32, 1.25, .98, -.12, 1.45, 1.02, [30, 20, 40]); m.box(.12, 1.25, .98, .32, 1.45, 1.02, [30, 20, 40]);
  m.blob(0, .6, -.75, .25, .25, [255, 255, 255], 3, 6);
  return m;
}
function ccSock() {
  const m = new Mesh();
  for (let i = 0; i < 5; i++) m.cyl(0, i * .45, 0, .62, i * .45 + .45, .62, 8, i % 2 ? [240, 90, 90] : [250, 250, 250]);
  m.box(-.62, 0, 0, .62, .5, 1.3, [240, 90, 90]); // the foot
  m.box(-.35, 1.7, .58, -.12, 1.95, .66, [30, 20, 40]); m.box(.12, 1.7, .58, .35, 1.95, .66, [30, 20, 40]);
  m.box(-.3, 1.35, .58, .3, 1.45, .66, [30, 20, 40]); // a grumpy mouth
  return m;
}
function ccKing() {
  const m = new Mesh(), g = [150, 150, 164];
  m.blob(0, 1.2, 0, 1.3, 1.2, g, 5, 10);
  m.cyl(0, 2.2, 0, .8, 3, .9, 8, [255, 200, 60]);
  for (let i = 0; i < 5; i++) { const a = i / 5 * Math.PI * 2; m.cyl(Math.cos(a) * .7, 3, Math.sin(a) * .7, .16, 3.5, .02, 5, [255, 200, 60]); }
  m.box(-.55, 1.6, 1.2, -.2, 1.9, 1.3, [255, 60, 60]); m.box(.2, 1.6, 1.2, .55, 1.9, 1.3, [255, 60, 60]);
  return m;
}

// The heroes: three of our own toys. Each faces +z.
const CC_HERO_MESH = [
  () => { // Sir Teddy: a bear in a pot helmet with a wooden spoon
    const m = new Mesh(), b = [176, 120, 72];
    m.blob(0, .9, 0, .75, .8, b, 1); m.blob(0, 2, 0, .58, .55, b, 2);
    m.blob(-.45, 2.45, 0, .2, .2, b, 3, 6); m.blob(.45, 2.45, 0, .2, .2, b, 4, 6);
    m.cyl(0, 2.2, 0, .62, 2.85, .5, 8, [190, 196, 210]);
    m.box(.8, .6, .1, .95, 2.2, .3, [214, 170, 110]); m.blob(.88, 2.3, .2, .22, .28, [214, 170, 110], 5, 6);
    m.box(-.25, 1.95, .5, -.1, 2.1, .56, [30, 20, 30]); m.box(.1, 1.95, .5, .25, 2.1, .56, [30, 20, 30]);
    return m;
  },
  () => { // Archer Duck: a bath duck with a rubber-band bow
    const m = new Mesh(), y = [255, 214, 60];
    m.blob(0, .8, 0, .85, .7, y, 1); m.blob(0, 1.85, .25, .55, .5, y, 2);
    m.box(-.2, 1.7, .7, .2, 1.85, 1.15, [255, 140, 40]);
    m.box(-.3, 2, .62, -.12, 2.15, .7, [30, 20, 30]); m.box(.12, 2, .62, .3, 2.15, .7, [30, 20, 30]);
    m.box(-1, .7, .2, -.85, 2.1, .35, [120, 80, 50]);
    return m;
  },
  () => { // Wizard Whiskers: a cat in a starry robe and pointed hat
    const m = new Mesh(), r = [110, 80, 200];
    m.cyl(0, 0, 0, .8, 1.6, .35, 8, r); m.blob(0, 1.95, 0, .5, .45, [240, 240, 240], 2);
    m.tri([-.45, 2.2, 0], [-.2, 2.5, 0], [-.4, 2.75, .05], [240, 240, 240], [-.3, 2.4, -1]); m.tri([.45, 2.2, 0], [.4, 2.75, .05], [.2, 2.5, 0], [240, 240, 240], [.3, 2.4, -1]);
    m.cyl(0, 2.3, 0, .62, 3.6, .02, 8, [80, 56, 170]);
    m.box(-.25, 1.95, .44, -.1, 2.1, .5, [60, 160, 60]); m.box(.1, 1.95, .44, .25, 2.1, .5, [60, 160, 60]);
    m.box(.75, .5, .1, .85, 2, .2, [140, 90, 50]); m.blob(.8, 2.1, .15, .18, .18, [140, 230, 255], 3, 6);
    return m;
  },
];
// A pillow tower: a stack of pillows with a slingshot on top.
function ccTower() {
  const m = new Mesh();
  m.box(-1.1, 0, -1.1, 1.1, 1, 1.1, [255, 248, 236]); m.box(-1, 1, -1, 1, 1.9, 1, [140, 200, 255]); m.box(-.9, 1.9, -.9, .9, 2.7, .9, [255, 220, 120]);
  m.box(-.1, 2.7, -.1, .1, 3.7, .1, [130, 84, 50]); m.box(-.6, 3.6, -.1, .6, 3.8, .1, [130, 84, 50]);
  return m;
}
function ccPillow(col) { const m = new Mesh(); m.box(-.35, -.2, -.25, .35, .2, .25, col); return m; }
function ccRing(col) { const m = new Mesh(); m.cyl(0, .1, 0, 1.25, .2, 1.25, 16, col); return m; }
// A health bar: a unit box, scaled.
function ccUnit(col) { const m = new Mesh(); m.box(0, 0, 0, 1, 1, 1, col); return m; }
