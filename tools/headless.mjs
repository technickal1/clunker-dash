// Loads the real game.js in Node, with a fake page, a fake clock and no drawing, so bots can play it fast.
// Nothing in game.js is copied or changed: every run goes through its own step(), letGo() and finish().
// The game is driven only through what a player has (keys) plus window.rrDebug for reading state.
import vm from 'node:vm';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

// A forgiving stand-in for a DOM element: enough for game.js's HUD, cards and menus.
class FakeEl {
  constructor(id = '', tag = 'div') {
    this.id = id; this.tagName = tag.toUpperCase(); this.textContent = ''; this.innerHTML = ''; this.hidden = false; this.className = '';
    this.style = { setProperty(k, v) { this[k] = v; }, removeProperty(k) { delete this[k]; } }; this.dataset = {}; this.children = []; this.listeners = {}; this.attrs = {}; this.parentNode = null;
    const cls = new Set();
    this.classList = { add: (...c) => c.forEach(x => cls.add(x)), remove: (...c) => c.forEach(x => cls.delete(x)), toggle: (c, on) => { on = on === undefined ? !cls.has(c) : !!on; on ? cls.add(c) : cls.delete(c); return on; }, contains: c => cls.has(c) };
    this.clientWidth = 1280; this.clientHeight = 720; this.offsetWidth = 1280; this.offsetHeight = 720; this.width = 1280; this.height = 720;
  }
  get firstElementChild() { return this.children[0] || (this.children[0] = new FakeEl()); }
  get lastElementChild() { return this.children[this.children.length - 1] || null; }
  append(...c) { for (const x of c) if (typeof x === 'object') { x.parentNode = this; this.children.push(x); } }
  appendChild(c) { this.append(c); return c; }
  prepend(...c) { this.children.unshift(...c.filter(x => typeof x === 'object')); }
  remove() { if (this.parentNode) this.parentNode.children = this.parentNode.children.filter(x => x !== this); }
  replaceChildren(...c) { this.children = []; this.append(...c); }
  insertAdjacentHTML() {}
  addEventListener(t, f) { (this.listeners[t] ||= []).push(f); }
  removeEventListener(t, f) { this.listeners[t] = (this.listeners[t] || []).filter(x => x !== f); }
  dispatchEvent(e) { for (const f of this.listeners[e.type] || []) f(e); return true; }
  click() { this.dispatchEvent({ type: 'click', target: this, stopPropagation() {}, preventDefault() {} }); }
  // a child for each selector, made on first ask and kept, so code like el.querySelector('.upHead b').textContent = x works
  querySelector(sel) { return (this._q ||= {})[sel] ||= new FakeEl('', 'div'); }
  querySelectorAll() { return []; }
  getElementsByTagName() { return []; }
  closest() { return null; }
  matches() { return false; }
  contains(x) { return x === this; }
  setAttribute(k, v) { this.attrs[k] = String(v); }
  getAttribute(k) { return k in this.attrs ? this.attrs[k] : null; }
  removeAttribute(k) { delete this.attrs[k]; }
  toggleAttribute(k, on) { on = on === undefined ? !(k in this.attrs) : on; if (on) this.attrs[k] = ''; else delete this.attrs[k]; return on; }
  focus() {} blur() {} scrollIntoView() {} animate() { return { finished: Promise.resolve(), cancel() {} }; }
  setPointerCapture() {} releasePointerCapture() {}
  getBoundingClientRect() { return { left: 0, top: 0, right: 1280, bottom: 720, width: 1280, height: 720, x: 0, y: 0 }; }
  getContext() { return null; }
}

// A renderer that draws nothing: the game builds and places every mesh, but no GPU is touched.
const STUB_GFX = `
var Gfx = function (canvas) {
  const none = () => {};
  return { gl: null, canvas, upload: m => ({ n: m.count, free: none }), sky: none, light: none, LIGHT: [-.45, .82, -.36], begin: none, fog: none, lit: none, draw: none, shadow: none, multiply: none, end: none, ghost: none, project: () => null };
};`;
// Building scenery meshes is the slow part and doesn't change the physics, so by default meshes collect nothing.
const STUB_MESH = `
Mesh = class { constructor() { this.f = []; this.t = []; } tri() {} quad() {} box() {} cyl() {} wheel() {} blob() {} get count() { return 0; } };`;

/** The game's own scripts, in the order index.html loads them. */
export function gameScripts() {
  const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  return [...html.matchAll(/<script[^>]*\ssrc="([^"]+)"/g)].map(m => m[1]).filter(f => !/^https?:/.test(f));
}

/**
 * Starts a fresh copy of the game. Returns a controller that advances a fake clock one frame (1/60 s) at a time.
 * opts.save seeds localStorage's save; opts.realMeshes builds real geometry (slower, catches mesh errors);
 * opts.log receives console output.
 */
export function loadGame(opts = {}) {
  const els = new Map(), store = new Map(), errors = [], logs = [];
  if (opts.save) store.set('rr-save', JSON.stringify(opts.save));
  store.set('rr-settings', JSON.stringify({ units: 'mph', music: false }));
  const getEl = id => { if (!els.has(id)) els.set(id, new FakeEl(id, id === 'view' ? 'canvas' : 'div')); return els.get(id); };
  let now = 0, rafQ = [];
  const winListeners = {}, docListeners = {};
  const document = {
    getElementById: getEl, querySelector: (() => { const q = {}; return sel => q[sel] ||= new FakeEl(); })(), querySelectorAll: () => [],
    createElement: t => new FakeEl('', t), createElementNS: (_, t) => new FakeEl('', t), createTextNode: t => ({ textContent: t }),
    body: getEl('__body'), documentElement: getEl('__html'), head: getEl('__head'), hidden: false, visibilityState: 'visible',
    addEventListener: (t, f) => (docListeners[t] ||= []).push(f), removeEventListener() {},
    fonts: { ready: Promise.resolve(), load: () => Promise.resolve() },
  };
  const localStorage = {
    getItem: k => store.has(k) ? store.get(k) : null, setItem: (k, v) => store.set(k, String(v)),
    removeItem: k => store.delete(k), clear: () => store.clear(),
  };
  const say = (kind) => (...a) => { const s = a.map(x => typeof x === 'string' ? x : JSON.stringify(x)).join(' '); logs.push(s); if (kind === 'error') errors.push(s); opts.log?.(kind, s); };
  const win = {
    document, localStorage, location: { protocol: 'file:', hostname: 'localhost', href: 'file:///game/index.html', search: '', hash: '' },
    navigator: { userAgent: 'rr-headless', maxTouchPoints: 0 },
    console: { log: say('log'), info: say('log'), warn: say('warn'), error: say('error'), debug: () => {} },
    performance: { now: () => now },
    requestAnimationFrame: f => { rafQ.push(f); return rafQ.length; }, cancelAnimationFrame() {},
    setTimeout: (f, ms) => { timers.push({ at: now + (ms || 0), f }); return timers.length; }, clearTimeout() {}, setInterval: () => 0, clearInterval() {},
    addEventListener: (t, f) => (winListeners[t] ||= []).push(f), removeEventListener() {},
    matchMedia: () => ({ matches: false, addEventListener() {}, addListener() {} }),
    crypto: { getRandomValues: a => { for (let i = 0; i < a.length; i++) a[i] = (Math.random() * 65536) | 0; return a; } },
    innerWidth: 1280, innerHeight: 720, devicePixelRatio: 1,
    URL, Math, JSON, Date, Promise, Map, Set, WeakMap, Array, Object, Number, String, Symbol, Error, TypeError,
    Float32Array, Uint8Array, Uint16Array, Uint32Array, Int32Array, ArrayBuffer, DataView, isFinite, isNaN, parseFloat, parseInt,
    fetch: () => Promise.reject(new Error('no network in headless')),
  };
  const timers = [];
  // opts.standInRoads: until every road is built, fill the economy's six with copies of the last real road,
  // stretched to the economy's lengths (flags, bonuses, ramps and parts scaled), so whole careers can be played.
  const STAND_IN_ROADS = `(() => { const R = window.RR_ROADS, E = window.RREcon, L = E ? E.LENGTH : [1000, 1500, 2000, 2600, 3300, 4000];
    const src = R[R.length - 1], n0 = src.flags[src.flags.length - 1];
    for (let i = R.length; i < L.length; i++) { const k = L[i] / n0;
      R.push({ ...src, id: 'standin' + i, name: 'Stand-in road ' + (i + 1), flags: src.flags.map(f => Math.round(f * k)),
        bonus: src.bonus.map(b => Math.round(b * k)), ramps: (src.ramps || []).map(r => ({ ...r, d: r.d * k })),
        parts: (src.parts || []).map(p => ({ ...p, d: p.d * k })), extra: 'none' + i }); } })();`;
  win.window = win; win.self = win; win.globalThis = win;
  const ctx = vm.createContext(win);
  const run = (file, src) => vm.runInContext(src ?? fs.readFileSync(path.join(ROOT, file), 'utf8'), ctx, { filename: file });
  // The scripts index.html loads, in its order (so new files such as economy.js come along by themselves). The phone
  // link and QR code need a network, so they are left out. After gfx.js, the stubs replace the parts that need a GPU.
  for (const file of gameScripts()) {
    if (file === 'link.js' || file === 'qr.js' || file.startsWith('three')) continue; // (three*.js: Showcase graphics, only loaded when picked; the bots need no GPU)
    if (!fs.existsSync(path.join(ROOT, file))) { errors.push('index.html loads ' + file + ' but the file is missing'); continue; }
    try { run(file); } catch (e) { errors.push(file + ' threw on load: ' + (e.stack || e)); throw e; }
    if (file === 'gfx.js') { run('stub-gfx', STUB_GFX); if (!opts.realMeshes) run('stub-mesh', STUB_MESH); }
    if (file === 'roads.js' && opts.standInRoads) run('stand-in-roads', STAND_IN_ROADS);
  }
  run('expose', "if (typeof RREcon !== 'undefined') window.RREcon = RREcon;"); // a top-level const is not on window
  const dbg = win.rrDebug;
  if (!dbg) throw new Error('game.js did not set window.rrDebug');

  const key = (k, down) => {
    const t = down ? 'keydown' : 'keyup';
    for (const f of winListeners[t] || []) f({ type: t, key: k, repeat: false, preventDefault() {} });
  };
  // One frame of 1/60 s: timers due, then the game's requestAnimationFrame callback.
  const frame = (ms = 1000 / 60) => {
    now += ms;
    for (let i = 0; i < timers.length; i++) if (timers[i] && timers[i].at <= now) { const t = timers[i]; timers[i] = null; try { t.f(); } catch (e) { errors.push('timer: ' + (e.stack || e)); } }
    if (timers.length > 200 && timers.every(t => !t)) timers.length = 0;
    const q = rafQ; rafQ = [];
    for (const f of q) { try { f(now); } catch (e) { errors.push('frame: ' + (e.stack || e)); throw e; } }
  };
  return { win, dbg, key, frame, errors, logs, els, store, get now() { return now; } };
}
