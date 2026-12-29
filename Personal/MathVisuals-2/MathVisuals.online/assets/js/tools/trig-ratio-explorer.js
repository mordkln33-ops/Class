/* ============================================================
   Trig Ratio Explorer — Geometry
   One right triangle ABC (C is the right angle) and one question:
   if the angles stay the same, do the side ratios stay the same?

   Size    changes AB, every angle locked. One square is 1, so twice as
           long looks twice as long, and a big triangle runs off the
           screen. With Auto zoom on, the drawing zooms until it fits,
           and a corner says what a square is worth.
   Angle   changes the two acute angles. The hypotenuse is locked,
           or unlocked with the padlock.
   The whole triangle can be dragged to another place.

   Practice (trig-practice.js) is the other half of the page. It draws with
   the label engine in section 7 and opens triangles here: see section 17.

   Three rules hold everywhere:
   - every number comes from the unrounded geometry in solve(); rounding
     happens once, in fmt(), and a rounded number gets ≈
   - everything on the drawing has the same scale, saved outlines too
   - nothing is dashed or dotted except the outlines Freeze leaves
   ============================================================ */
'use strict';

/* ------------------------------------------------------------
   1. Constants
   ------------------------------------------------------------ */

const LIMIT = { min: 0.001, max: 1000000 };       // AB; only so the numbers still fit on the screen
const FIT = { min: 4.8, max: 12 };                // AB in grid squares; outside this Auto zoom steps in
const ANGLE = { min: 15, max: 75 };               // whole degrees, the same range for A and for B
const SPAN = FIT.max * Math.cos(ANGLE.min * Math.PI / 180);   // the longest leg there can be, in squares
const MAX_SAVED = 5;

const RATIOS = [
  { fn: 'sin', name: 'sine', top: 'opp', bottom: 'hyp' },
  { fn: 'cos', name: 'cosine', top: 'adj', bottom: 'hyp' },
  { fn: 'tan', name: 'tangent', top: 'opp', bottom: 'adj' }
];
const ROLE = { opp: 'opposite', adj: 'adjacent', hyp: 'hypotenuse' };

/* Which side plays each part, seen from corner A and from corner B. */
const SIDES = { A: { opp: 'BC', adj: 'AC', hyp: 'AB' }, B: { opp: 'AC', adj: 'BC', hyp: 'AB' } };

/* ------------------------------------------------------------
   2. Math
   ------------------------------------------------------------ */

const rad = deg => deg * Math.PI / 180;
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const lerp = (a, b, t) => a + (b - a) * t;
const tidy = v => +v.toPrecision(12);             // 0.30000000000000004 → 0.3
const same = (a, b) => Math.abs(a - b) <= 1e-12 * Math.max(Math.abs(a), Math.abs(b));

/** Every length and ratio of one triangle. AB: length. A: angle A in degrees. corner: the angle being looked at. */
function solve({ AB, A, corner }) {
  const AC = AB * Math.cos(rad(A)), BC = AB * Math.sin(rad(A)), onA = corner === 'A';
  const opp = onA ? BC : AC, adj = onA ? AC : BC;
  return { AB, AC, BC, corner, angle: onA ? A : 90 - A, opp, adj, hyp: AB, q: [opp / AB, adj / AB, opp / adj] };
}

/**
 * A number as text. Three decimals, fewer for long numbers, three digits for very small ones.
 * s is the sign to write in front: "=" when nothing was rounded, "≈" when something was.
 */
function fmt(v) {
  const small = v > 0 && v < 0.1 ? 2 - Math.floor(Math.log10(v)) : 0;
  const cut = d => Math.round(v * 10 ** d) / 10 ** d;
  const text = (x, min, max) => x.toLocaleString('en-US', { minimumFractionDigits: min, maximumFractionDigits: max });
  const whole = Math.max(3, small);
  if (same(v, cut(whole))) return { t: text(cut(whole), 0, whole), exact: true, s: '=' };
  const d = small || (v < 100 ? 3 : v < 1000 ? 2 : v < 10000 ? 1 : 0);
  return { t: text(cut(d), d, d), exact: false, s: '≈' };
}

/** "10", or "≈ 8.660" for a rounded length. */
const lengthText = v => { const f = fmt(v); return f.exact ? f.t : '≈ ' + f.t; };

/* Angles are whole degrees here, but a triangle from a practice question can have any angle. */
const wholeAngle = a => Math.abs(a - Math.round(a)) < 1e-9;
const degrees = a => (wholeAngle(a) ? Math.round(a) + '°' : '≈ ' + a.toFixed(1) + '°');
const sayDegrees = a => (wholeAngle(a) ? Math.round(a) : 'about ' + a.toFixed(1)) + ' degrees';

/* What one square can be worth: … 0.5, 1, 2, 5, 10, 20, 50 … */
const lead = s => Math.round(s / 10 ** Math.floor(Math.log10(s) + 1e-9));
const coarser = s => tidy(s * (lead(s) === 2 ? 2.5 : 2));
const finer = s => tidy(s / (lead(s) === 5 ? 2.5 : 2));

/* ------------------------------------------------------------
   3. State
   ------------------------------------------------------------ */

/* Everything Undo restores. */
let state = fresh();

function fresh() {
  return {
    change: 'size',     // 'size' | 'angle'
    hyp: true,          // Angle: the hypotenuse is locked
    AB: 10,
    A: 30,
    corner: 'A',
    x: 0, y: 0,         // where A is, in units
    step: 1,            // what one grid square is worth
    vx: 0, vy: 0,       // the point of the plane shown at A's first place
    gx: 0, gy: 0,       // a point where grid lines cross
    main: 0,            // the ratio shown large
    saved: [],
    tag: 1              // number of the next saved example
  };
}

/* What is on screen; Undo leaves these alone. */
const ui = {
  names: true,          // Show sin, cos, tan; kept until the page closes
  zoom: false,          // Auto zoom; kept until the page closes
  table: false,         // the saved examples are open in the panel
  before: null,         // AB just before the last change of size, for "every side × 2"
  at: null,             // what to draw while something is on its way: some of AB, A, x, y, step, vx, vy
  live: false,          // a drag is going on
  note: '',
  hl: null              // saved example being pointed at in the table
};

const past = [];
let geo = null;         // pixel sizes of the stage
let cam = null;         // the scale and the place of the drawing on screen now
let drag = null;
let gesture = null;     // one slide of the slider, or a burst of arrow keys, is one Undo

/** Run a change; Undo gets a copy of how things were, but only if something changed. */
function commit(change) {
  endGesture();
  const was = JSON.stringify(state);
  change();
  if (JSON.stringify(state) !== was) past.push(was);
  ui.note = '';
}

function startGesture(kind) {
  if (gesture && gesture.kind === kind) { clearTimeout(gesture.timer); return; }
  endGesture();
  gesture = { kind, was: JSON.stringify(state), timer: 0 };
  ui.note = '';
  ui.before = kind === 'size' ? state.AB : null;
}

function endGesture() {
  if (!gesture) return;
  clearTimeout(gesture.timer);
  if (JSON.stringify(state) !== gesture.was) past.push(gesture.was);
  gesture = null;
}

/** For the slider and the arrow keys: the gesture ends when nothing has come for a while. */
function endSoon() {
  clearTimeout(gesture.timer);
  gesture.timer = setTimeout(() => { endGesture(); ui.live = false; render(); }, 900);
}

/* ------------------------------------------------------------
   4. The page
   ------------------------------------------------------------ */

const $ = id => document.getElementById(id);
const svg = $('fig'), stage = $('stage'), noteEl = $('note'), liveEl = $('live'), scaleEl = $('scale');
const slider = $('slider'), sizeBox = $('sizeBox'), hypLock = $('hypLock'), ratiosEl = $('ratios'), savedBox = $('savedBox');
const undoBtn = $('undoBtn'), freezeBtn = $('freezeBtn'), savedBtn = $('savedBtn');

const setOff = (btn, off) => btn.setAttribute('aria-disabled', String(!!off));
const calm = window.matchMedia('(prefers-reduced-motion: reduce)');

/** Replace the inside of a box without losing the keyboard's place in it. */
const written = new WeakMap();
function fill(el, html) {
  if (written.get(el) === html) return;
  const f = document.activeElement, key = f && el.contains(f) ? f.dataset.key : null;
  el.innerHTML = html;
  written.set(el, html);
  if (key) { const again = el.querySelector(`[data-key="${key}"]`); if (again) again.focus({ preventScroll: true }); }
}

/* a fraction the way it is on paper */
const stacked = (top, bottom, label, cls = '') => `<span class="stacked ${cls}" role="img" aria-label="${label}"><span class="c-${top.c}">${top.t}</span><span class="c-${bottom.c}">${bottom.t}</span></span>`;

/* ------------------------------------------------------------
   5. The stage: scale and place
   ------------------------------------------------------------ */

function measureStage() {
  const W = stage.clientWidth, H = stage.clientHeight, fs = parseFloat(getComputedStyle(stage).fontSize);
  const left = 2.3 * fs, right = 4.9 * fs, top = 1.6 * fs, bottom = 1.95 * fs;
  const base = Math.max(4, Math.min((W - left - right) / SPAN, (H - top - bottom) / SPAN));      // pixels in one grid square
  geo = { W, H, fs, base, ox: left + Math.max(0, W - left - right - SPAN * base) * 0.3, oy: H - bottom };
}

/**
 * Where A may be on screen so that the whole triangle can be seen, and each side has room for its name on its own side.
 * A triangle bigger than the stage may go as far as it takes to see either end of it.
 */
function room(s, u) {
  const { W, H, fs } = geo, m = solve(s), ac = m.AC * u, bc = m.BC * u, onA = s.corner === 'A';
  const under = ROLE[onA ? 'adj' : 'opp'] + ' ' + lengthText(m.AC), beside = [ROLE[onA ? 'opp' : 'adj'], lengthText(m.BC)];
  const bottom = H - 1.45 * fs, left = Math.max(1.95 * fs, 4.8 * fs - ac / 2);
  const right = Math.min(W - ac - 0.6 * fs - (isLow(bc) ? textWidth(beside.join(' ')) : Math.max(...beside.map(textWidth))), W + 0.3 * fs - textWidth(under));
  const top = Math.max(1.55 * fs + bc, 3.7 * fs + bc / 2, 9.8 * fs * Math.sin(rad(s.A)));
  if (ui.zoom) return { left, right: Math.max(left, right), top: Math.min(bottom, top), bottom };
  const x = Math.max(left, geo.ox), y = Math.min(bottom, geo.oy);
  return { ...(right < x ? { left: right, right: x } : { left, right }), ...(top > y ? { top: y, bottom: top } : { top, bottom }) };
}

/* an upright side this short gets its name on one line */
const isLow = px => px < 2.6 * geo.fs;

/** The scale and place for a triangle. Zooming keeps A where it is; then the drawing moves only as far as it must. */
function fit(s) {
  const u0 = geo.base / s.step, ax = geo.ox + (s.x - s.vx) * u0, ay = geo.oy - (s.y - s.vy) * u0;
  let step = ui.zoom ? s.step : 1;
  if (ui.zoom) {
    while (s.AB / step > FIT.max * (1 + 1e-9)) step = coarser(step);
    while (s.AB / step < FIT.min && s.AB / finer(step) <= FIT.max) step = finer(step);
  }
  const u = geo.base / step, r = room(s, u), x = clamp(ax, r.left, r.right), y = clamp(ay, r.top, r.bottom);
  if (step === s.step && Math.abs(x - ax) + Math.abs(y - ay) < 0.01) return {};
  return { step, vx: s.x - (x - geo.ox) / u, vy: s.y - (geo.oy - y) / u, ...(step === s.step ? {} : { gx: s.x, gy: s.y }) };
}

/** Put A at (x, y), as near as the stage allows. It catches on the grid lines when it is `pull` pixels away. */
function place(x, y, pull = 0) {
  const u = geo.base / state.step, r = room(state, u);
  const snap = (v, g) => { const n = g + Math.round((v - g) / state.step) * state.step; return Math.abs(v - n) * u <= pull ? n : v; };
  state.x = tidy(clamp(snap(x, state.gx), state.vx + (r.left - geo.ox) / u, state.vx + (r.right - geo.ox) / u));
  state.y = tidy(clamp(snap(y, state.gy), state.vy + (geo.oy - r.bottom) / u, state.vy + (geo.oy - r.top) / u));
}

const shown = () => ({ AB: state.AB, A: state.A, corner: state.corner, x: state.x, y: state.y, step: state.step, vx: state.vx, vy: state.vy, gx: state.gx, gy: state.gy, ...ui.at });

/** What one square is worth at u pixels for one unit, also halfway through a zoom. */
function squareFor(u) {
  const least = 0.6 * geo.base / u, ten = 10 ** Math.floor(Math.log10(least));
  return tidy([1, 2, 5, 10].map(n => n * ten).find(s => s >= least));
}

function look(v) {
  const u = geo.base / v.step;
  cam = { u, ax: geo.ox + (v.x - v.vx) * u, ay: geo.oy - (v.y - v.vy) * u, square: squareFor(u) };
}

/* a point, in units from A */
const pt = (x, y) => ({ x: cam.ax + x * cam.u, y: cam.ay - y * cam.u });

/* ------------------------------------------------------------
   6. Moving from one state to the next
   ------------------------------------------------------------ */

let motion = 0;
const way = { shape: null, view: null };     // what is on its way: the triangle, and the scale and place of the drawing

function stopMotion() {
  cancelAnimationFrame(motion);
  motion = 0;
  way.shape = way.view = null;
  ui.at = null;
}

const easeOut = t => 1 - (1 - t) ** 3;
const viewOf = v => { const u = geo.base / v.step; return { step: v.step, ax: geo.ox + (v.x - v.vx) * u, ay: geo.oy - (v.y - v.vy) * u }; };

/** One frame. Every frame shows a real triangle: whole degrees, and AB in tenths of a square. */
function frame(now) {
  const at = {}, how = (w, ms) => { const t = clamp((now - w.t0) / ms, 0, 1); return t === 1 ? null : easeOut(t); };
  const turn = way.shape && how(way.shape, 420), move = way.view && how(way.view, way.view.ms);
  if (turn === null) way.shape = null;
  if (move === null) way.view = null;
  if (way.view) at.step = way.view.from.step * (state.step / way.view.from.step) ** move;
  if (way.shape) {
    const { from, to } = way.shape, tenth = squareFor(geo.base / (at.step || state.step)) / 10;
    at.A = Math.round(lerp(from.A, to.A, turn));
    at.AB = from.AB === to.AB ? to.AB : same(from.AC, to.AC) ? to.AC / Math.cos(rad(at.A)) : tidy(Math.max(1, Math.round(from.AB * (to.AB / from.AB) ** turn / tenth)) * tenth);
    at.x = lerp(from.x, to.x, turn);
    at.y = lerp(from.y, to.y, turn);
  }
  if (way.view) {
    const { from } = way.view, to = viewOf(state), u = geo.base / at.step, { x, y } = { ...state, ...at };
    at.vx = x - (lerp(from.ax, to.ax, move) - geo.ox) / u;
    at.vy = y - (geo.oy - lerp(from.ay, to.ay, move)) / u;
  }
  const going = way.shape || way.view;
  ui.at = going ? at : null;
  motion = going ? requestAnimationFrame(frame) : 0;
  render();
}

const shapeOf = v => ({ AB: v.AB, A: v.A, AC: solve(v).AC, x: v.x, y: v.y });

/** Let the class see the way from `from` to the state. */
function travel(from, shape = true) {
  const a = shapeOf(from), b = shapeOf(state), c = viewOf(from), d = viewOf(state), t0 = performance.now();
  const turns = shape && ['AB', 'A', 'x', 'y'].some(k => a[k] !== b[k]);
  const moves = Math.abs(c.ax - d.ax) + Math.abs(c.ay - d.ay) > 0.5 || c.step !== d.step;
  stopMotion();
  if (calm.matches || !(turns || moves)) { render(); return; }
  if (turns) way.shape = { from: a, to: b, t0 };
  /* first it gets bigger, then the drawing zooms out to fit it */
  if (moves) way.view = { from: c, t0: t0 + (turns && d.step > c.step && d.step / c.step < 3 ? 240 : 0), ms: turns ? 420 : 300 };
  frame(t0);      // at once, so a key pressed now already finds the new state
}

/** Change the state, and show how the triangle gets there. */
function go(change) {
  const from = shown(), AB = state.AB, A = state.A;
  commit(() => { change(); Object.assign(state, fit(state)); });
  ui.before = state.A === A && state.AB !== AB ? AB : null;
  remind();
  travel(from);
}

/** Without Auto zoom a triangle can be too big or too small to see. Say what to do about it. */
function remind() {
  if (ui.zoom || ui.note) return;
  const { ax, ay } = viewOf(state), m = solve(state), u = geo.base / state.step;
  if (ax < 0 || ax + m.AC * u > geo.W || ay > geo.H || ay - m.BC * u < 0) ui.note = 'Part of the triangle is off the screen. Drag it, or turn on Auto zoom.';
  else if (m.AB * u < 1.5 * geo.fs) ui.note = 'This triangle is tiny. Turn on Auto zoom to see it better.';
}

/** After a slide or a drag: bring the triangle back into view. */
function refit() {
  const from = shown();
  Object.assign(state, fit(state));
  const c = viewOf(from), d = viewOf(state);
  if (c.step !== d.step || Math.abs(c.ax - d.ax) + Math.abs(c.ay - d.ay) > 0.5) travel(from, false);
  else { if (!way.view) ui.at = null; render(); }
}

/* ------------------------------------------------------------
   7. Labels: put each one where it covers nothing
   ------------------------------------------------------------ */

const ruler = document.createElement('canvas').getContext('2d');

const FONT = getComputedStyle(document.body).fontFamily;

/* on the drawing every digit is as wide as a 0 */
function textWidth(text) {
  ruler.font = `700 ${geo.fs}px ${FONT}`;
  return ruler.measureText(text.replace(/\d/g, '0')).width;
}

let placed = [];     // labels and handles; lines are in here too, with a higher price for being covered

/** A drawn line, as something labels should stay off. */
function wall(from, to, price = 4) {
  const [P, Q] = visible(from, to) || [from, from], L = Math.hypot(Q.x - P.x, Q.y - P.y);
  if (L > 1) placed.push({ ...box((P.x + Q.x) / 2, (P.y + Q.y) / 2, L, 0.16 * geo.fs, Math.atan2(Q.y - P.y, Q.x - P.x) * 180 / Math.PI), price });
}

function box(cx, cy, w, h, deg = 0) {
  const c = Math.cos(rad(deg)), s = Math.sin(rad(deg)), a = w / 2, b = h / 2;
  return { cx, cy, w, h, deg, hw: Math.abs(a * c) + Math.abs(b * s), hh: Math.abs(a * s) + Math.abs(b * c), pts: [[-a, -b], [a, -b], [a, b], [-a, b]].map(([x, y]) => ({ x: cx + x * c - y * s, y: cy + x * s + y * c })), axes: [{ x: c, y: s }, { x: -s, y: c }] };
}

/** How deep two boxes, tilted or not, run into each other; 0 when they don't. */
function overlap(p, q) {
  if (Math.abs(p.cx - q.cx) >= p.hw + q.hw || Math.abs(p.cy - q.cy) >= p.hh + q.hh) return 0;     // most pairs end here
  let depth = Infinity;
  for (const ax of [...p.axes, ...q.axes]) {
    const range = b => { const d = b.pts.map(v => v.x * ax.x + v.y * ax.y); return [Math.min(...d), Math.max(...d)]; };
    const [a0, a1] = range(p), [b0, b1] = range(q);
    depth = Math.min(depth, Math.min(a1, b1) - Math.max(a0, b0));
    if (depth <= 0) return 0;
  }
  return depth;
}

const outside = b => b.pts.reduce((t, p) => t + Math.max(0, 2 - p.x, p.x - geo.W + 2, 2 - p.y, p.y - geo.H + 2), 0);

/** Take the first free place from the list, or the one that covers the least. A place may bring its own lines of text. */
let covered = 0;     // what the last label had to cover

function put(places, spare) {
  let best = null, least = Infinity;
  const all = function* () { yield* places; if (spare) yield* spare(); };
  for (const b of all()) {
    let cost = outside(b) * 2 + placed.reduce((t, q) => t + overlap(b, q) * (q.price || 1), 0);
    if (b.lead && cost < least) {
      const { from: f, to } = b.lead, wire = box((f.x + to.x) / 2, (f.y + to.y) / 2, Math.hypot(to.x - f.x, to.y - f.y) || 1, 3, Math.atan2(to.y - f.y, to.x - f.x) * 180 / Math.PI);
      cost += placed.reduce((t, q) => t + (q.price ? 0 : overlap(wire, q)), 0);     // its line may cross a side, not another label
    }
    if (cost < least - 0.5) { best = b; least = cost; }
    if (least < 1) break;
  }
  placed.push(best);
  covered = least;
  return best;
}

/* In a small triangle it matters who goes first. Take the first order in which every label is clear and next to its side. */
const ORDERS = ['hyp ac bc C', 'hyp C ac bc', 'hyp bc C ac', 'ac bc hyp C', 'bc ac C hyp', 'C ac hyp bc'].map(o => o.split(' '));

function arrange(want) {
  const base = placed;
  let best = null, least = Infinity, kept = base;
  for (const order of ORDERS) {
    const got = {};
    let cost = 0;
    placed = base.slice();
    for (const key of order) {
      if (!want[key]) continue;
      got[key] = { ...put(want[key].places, want[key].spare), cost: covered };
      cost += (covered < 1 ? 0 : 10 + covered) + (got[key].lead ? 3 : 0);
    }
    if (cost < least) { best = got; least = cost; kept = placed; }
    if (!least) break;
  }
  placed = kept;
  return best;
}

const LINE = 0.98;    // height of a line of text on the drawing, in em
const PADLOCK = { shut: 'M-3.6 -1V-4.2a3.6 3.6 0 0 1 7.2 0V-1', open: 'M-3.6 -1V-5.4a3.6 3.6 0 0 1 7.2 0V-4.2' };
const padlock = shut => `<g class="lock"><rect x="-6" y="-1" width="12" height="9.5" rx="1.8"/><path d="${shut ? PADLOCK.shut : PADLOCK.open}"/></g>`;

/* The padlock after a quantity: 'shut' only says it is locked; 'press shut' and 'press open' are a button with a ring. */
const lockWidth = lock => (!lock ? 0 : lock.startsWith('press') ? 1.24 : 0.75) * geo.fs;

let lockAt = null;     // where the padlock ended up

/** Text at a box, one line or two, with a padlock after it when it has one. */
function textAt(b, text, cls, lock) {
  const lines = b.lines || text, fs = geo.fs, w = lockWidth(lock);
  const rows = lines.map((t, i) => `<text class="${cls}" x="${-w / 2}" y="${(i - (lines.length - 1) / 2) * LINE * fs}">${t}</text>`).join('');
  let lockG = '';
  if (lock) {
    const press = lock.startsWith('press'), x = b.w / 2 - (press ? 0.5 : 0.33) * fs, t = rad(b.deg);
    lockAt = { x: b.cx + x * Math.cos(t), y: b.cy + x * Math.sin(t) };
    lockG = `<g transform="translate(${x.toFixed(1)} 0)">${press ? `<circle class="lock-ring" r="${(0.5 * fs).toFixed(1)}"/>` : ''}<g transform="translate(0 ${(-0.03 * fs).toFixed(1)}) scale(${(fs * (press ? 0.046 : 0.052)).toFixed(3)})">${padlock(!lock.endsWith('open'))}</g></g>`;
  }
  return `<g transform="translate(${b.cx.toFixed(1)} ${b.cy.toFixed(1)}) rotate(${b.deg.toFixed(2)})">${rows}${lockG}</g>`;
}

const sizeOf = (lines, lock) => ({ w: Math.max(...lines.map(t => textWidth(t))) + lockWidth(lock), h: lines.length * LINE * geo.fs });

/** Places for a label along side PQ, away from point `off`. */
function along(P, Q, off, lines, lock) {
  const fs = geo.fs, { w, h } = sizeOf(lines, lock);
  const M = { x: (P.x + Q.x) / 2, y: (P.y + Q.y) / 2 }, L = Math.hypot(Q.x - P.x, Q.y - P.y) || 1;
  const d = { x: (Q.x - P.x) / L, y: (Q.y - P.y) / L };
  let n = { x: -d.y, y: d.x };
  if ((off.x - M.x) * n.x + (off.y - M.y) * n.y > 0) n = { x: -n.x, y: -n.y };
  let deg = Math.atan2(d.y, d.x) * 180 / Math.PI;
  if (deg > 90) deg -= 180; else if (deg <= -90) deg += 180;
  return [0.24, 0.6].flatMap(far => {
    const gap = h / 2 + far * fs;
    return [0, 0.6, -0.6, 1.2, -1.2, 1.8, -1.8, 2.4].map(s => box(M.x + n.x * gap + d.x * s * fs, M.y + n.y * gap + d.y * s * fs, w, h, deg));
  });
}

/* level text under a level side, or over it */
function level(P, Q, lines, up) {
  const fs = geo.fs, { w, h } = sizeOf(lines), y = P.y + (up ? -1 : 1) * (h / 2 + 0.38 * fs);
  const mid = (P.x + Q.x) / 2, fit = x => clamp(x, w / 2 + 3, geo.W - w / 2 - 3);
  return [0, -0.5, 0.5, -1, 1, -1.5, 1.5, -2, 2, -2.5, 2.5, -3, 3, 3.5].map(s => box(fit(mid + s * fs), y, w, h));
}

/* level text to the right of an upright side, or to the left */
function beside(P, Q, lines, left) {
  const fs = geo.fs, { w, h } = sizeOf(lines), mid = (P.y + Q.y) / 2;
  return [0, -0.4, 0.4, -0.8, 0.8, -1.3, 1.3, -1.9, 1.9].map(s => box(P.x + (left ? -1 : 1) * (w / 2 + 0.42 * fs), mid + s * fs, w, h));
}

/**
 * When a side is too short for its label: level text in the nearest free place out from the middle of the side,
 * never across the triangle. `out` is the direction away from it. It comes with a thin line to the side it belongs to.
 */
function* around(P, Q, out, lines, lock) {
  const fs = geo.fs, { w, h } = sizeOf(lines, lock), M = { x: (P.x + Q.x) / 2, y: (P.y + Q.y) / 2 };
  for (let r = 0.45; r < 7; r += 0.45) {
    for (const a of [0, 15, -15, 30, -30, 45, -45, 60, -60, 75, -75]) {
      const c = Math.cos(rad(out + a)), s = Math.sin(rad(out + a));
      const b = box(M.x + c * (r * fs + w / 2), M.y + s * (r * fs + h / 2), w, h);
      yield Object.assign(b, { lines, lead: { from: M, to: { x: clamp(M.x, b.cx - w / 2, b.cx + w / 2), y: clamp(M.y, b.cy - h / 2, b.cy + h / 2) } } });
    }
  }
}

/**
 * An angle's arc and its number. a1 and a2 are the directions of its sides, counterclockwise from "right".
 * The number goes inside the angle, past the arc and short of the opposite side; if it can't fit, next to the letter.
 */
function angleMark(V, a1, a2, text, lock, far, spare, cls) {
  const fs = geo.fs, mid = rad((a1 + a2) / 2), { w, h } = sizeOf([text], lock);
  const arc = r => {
    const p = a => `${(V.x + r * Math.cos(rad(a))).toFixed(1)} ${(V.y - r * Math.sin(rad(a))).toFixed(1)}`;
    return `<path class="wedge ${cls}" d="M${V.x.toFixed(1)} ${V.y.toFixed(1)}L${p(a1)}A${r} ${r} 0 0 0 ${p(a2)}Z"/><path class="arc ${cls}" d="M${p(a1)}A${r} ${r} 0 0 0 ${p(a2)}"/>`;
  };
  const [F, G] = far, side = p => (G.x - F.x) * (p.y - F.y) - (G.y - F.y) * (p.x - F.x), home = Math.sign(side(V)), len = Math.hypot(G.x - F.x, G.y - F.y) || 1;
  for (const r of [1.5 * fs, 1.05 * fs]) {
    for (let d = r; d < 9 * fs; d += 0.08 * fs) {
      const b = box(V.x + d * Math.cos(mid), V.y - d * Math.sin(mid), w, h * 0.82);
      const ok = b.pts.every(p => {
        const a = a1 + ((Math.atan2(V.y - p.y, p.x - V.x) * 180 / Math.PI - a1) % 360 + 360) % 360;
        const reach = Math.hypot(p.x - V.x, p.y - V.y), clear = Math.asin(Math.min(1, 0.13 * fs / reach)) * 180 / Math.PI;
        return a > a1 + clear && a < a2 - clear && reach > r + 0.08 * fs && side(p) * home / len > 0.12 * fs;
      });
      if (ok && placed.every(q => q.price || overlap(b, q) < 1)) { placed.push(b); return { arc: arc(r), label: textAt(b, [text], 'deg ' + cls, lock) }; }
    }
  }
  const s = sizeOf([text]), b = put(spare.map(([x, y]) => box(V.x + x * fs, V.y + y * fs, s.w, s.h * 0.82)));
  return { arc: arc(1.05 * fs), label: textAt(b, [text], 'deg ' + cls, false) };
}

/* ------------------------------------------------------------
   8. The drawing
   ------------------------------------------------------------ */

const path = (pts, close) => 'M' + pts.map(p => p.x.toFixed(1) + ' ' + p.y.toFixed(1)).join('L') + (close ? 'Z' : '');
const line = (cls, ...pts) => `<path class="${cls}" d="${path(pts)}"/>`;
const mainHas = role => RATIOS[state.main].top === role || RATIOS[state.main].bottom === role;

/** The little square at a right angle V, between the directions of P and Q. */
function square(V, P, Q) {
  const s = 0.5 * geo.fs, dir = p => { const L = Math.hypot(p.x - V.x, p.y - V.y) || 1; return { x: (p.x - V.x) / L * s, y: (p.y - V.y) / L * s }; };
  const a = dir(P), b = dir(Q);
  placed.push(box(V.x + (a.x + b.x) / 2, V.y + (a.y + b.y) / 2, s, s));
  return line('right-mark', { x: V.x + a.x, y: V.y + a.y }, { x: V.x + a.x + b.x, y: V.y + a.y + b.y }, { x: V.x + b.x, y: V.y + b.y });
}

function grid(v) {
  const { W, H } = geo, u = cam.square * cam.u, from = d => ((d % u) + u) % u;
  let d = '';
  for (let x = from(cam.ax + (v.gx - v.x) * cam.u); x < W; x += u) d += `M${x.toFixed(1)} 0V${H}`;
  for (let y = from(cam.ay - (v.gy - v.y) * cam.u); y < H; y += u) d += `M0 ${y.toFixed(1)}H${W}`;
  return `<path class="grid" d="${d}"/>`;
}

/** The part of PQ on the stage and m pixels around it, or null. A triangle can be thousands of times wider than the screen. */
function visible(P, Q, m = 40) {
  const dx = Q.x - P.x, dy = Q.y - P.y;
  let a = 0, b = 1;
  for (const [d, room] of [[-dx, P.x + m], [dx, geo.W + m - P.x], [-dy, P.y + m], [dy, geo.H + m - P.y]]) {
    if (!d) { if (room < 0) return null; } else if (d < 0) a = Math.max(a, room / d); else b = Math.min(b, room / d);
  }
  return a < b ? [{ x: P.x + a * dx, y: P.y + a * dy }, { x: P.x + b * dx, y: P.y + b * dy }] : null;
}

/** The same for a closed shape. */
function clip(pts) {
  const m = 40, inside = [p => p.x + m, p => geo.W + m - p.x, p => p.y + m, p => geo.H + m - p.y];
  return inside.reduce((shape, d) => shape.flatMap((p, i) => {
    const q = shape[(i + 1) % shape.length], a = d(p), b = d(q), t = a / (a - b);
    return [...(a >= 0 ? [p] : []), ...((a >= 0) !== (b >= 0) ? [{ x: lerp(p.x, q.x, t), y: lerp(p.y, q.y, t) }] : [])];
  }), pts);
}

const onStage = p => p.x >= 0 && p.x <= geo.W && p.y >= 0 && p.y <= geo.H;

let spots = {};    // where things are, for the pointer

function draw(v, m) {
  look(v);
  const { fs } = geo, onA = v.corner === 'A', turning = state.change === 'angle';
  const A = pt(0, 0), C = pt(m.AC, 0), B = pt(m.AC, m.BC);
  const back = [grid(v)], front = [], labels = [];
  placed = [];
  lockAt = null;
  svg.setAttribute('viewBox', `0 0 ${geo.W} ${geo.H}`);

  /* saved triangles, where they were when they were frozen */
  const tags = [];
  state.saved.forEach(r => {
    const x = r.x - v.x, y = r.y - v.y, P = pt(x, y), R = pt(x + r.AC, y), Q = pt(x + r.AC, y + r.BC), on = ui.hl === r.tag;
    const sides = [[R, Q], [P, Q], [P, R]].map(s => visible(...s)).filter(Boolean);
    back.push(`<path class="saved-line${on ? ' is-hl' : ''}" d="${sides.map(s => path(s)).join('')}"/>`);
    if (sides.length && r.AB * cam.u > 0.6 * fs) tags.push({ r, on, sides });
  });

  const shape = clip([A, B, C]);
  if (shape.length) back.push(`<path class="tri" d="${path(shape, true)}"/>`);

  /* angles */
  const chip = 0.7 * fs, chipA = { x: A.x - 1.18 * fs, y: A.y - 0.1 * fs }, chipB = { x: B.x + 1.15 * fs, y: B.y - 0.72 * fs };
  placed.push(box(chipA.x, chipA.y, 2 * chip, 2 * chip), box(chipB.x, chipB.y, 2 * chip, 2 * chip), box(B.x, B.y, 0.9 * fs, 0.9 * fs));
  const lock = on => (on && !turning ? 'shut' : ''), cls = on => (on ? 'is-on' : 'is-off');
  const marks = {
    A: on => angleMark(A, 0, v.A, degrees(v.A), lock(on), [B, C], [[-1.15, -1.35], [-1.1, 1.05]], cls(on)),
    B: on => angleMark(B, 180 + v.A, 270, degrees(90 - v.A), lock(on), [A, C], [[2.85, -0.72], [-1.3, -1]], cls(on))
  };
  const add = k => { back.push(k.arc); labels.push(k.label); };
  add(marks[v.corner](true));
  wall(A, B);
  wall(A, C);
  wall(B, C);
  add(marks[onA ? 'B' : 'A'](false));

  /* sides, each in the color of its place in the fraction */
  const role = seg => Object.keys(ROLE).find(r => SIDES[v.corner][r] === seg), ac = role('AC'), bc = role('BC');
  const side = (r, P, Q) => { const s = visible(P, Q); return s ? line(`side c-${r}${mainHas(r) ? ' is-main' : ''}`, ...s) : ''; };
  front.push(side(ac, A, C), side(bc, B, C), side('hyp', A, B));

  /* corners, and the handle at B */
  const dot = p => `<circle class="dot" cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="${(0.15 * fs).toFixed(1)}"/>`;
  front.push(dot(A), dot(C), `<circle class="handle-ring" cx="${B.x.toFixed(1)}" cy="${B.y.toFixed(1)}" r="${0.52 * fs}"/><circle class="handle" cx="${B.x.toFixed(1)}" cy="${B.y.toFixed(1)}" r="${0.32 * fs}"/>`, square(C, A, B));

  /*
   * Every label is a list of places, best first. arrange() then finds an order in which they all fit.
   * A side that runs off the stage has its name on the part you can see; the last places, inside the triangle, are for that.
   */
  const part = (P, Q) => { const s = visible(P, Q, 0); return s && (onStage(P) && onStage(Q) || Math.hypot(s[1].x - s[0].x, s[1].y - s[0].y) > 2 * fs) ? s : null; };
  const AB = part(A, B), AC = part(A, C), BC = part(B, C), over = { x: A.x + B.x - C.x, y: A.y + B.y - C.y };
  const as = lines => b => ({ ...b, lines });
  const one = (r, len) => [ROLE[r] + ' ' + lengthText(len)], two = (r, len) => [ROLE[r], lengthText(len)];
  const abLock = turning ? 'press ' + (state.hyp ? 'shut' : 'open') : '', ab1 = one('hyp', m.AB), ab2 = two('hyp', m.AB);
  const ac1 = one(ac, m.AC), ac2 = two(ac, m.AC), bc2 = two(bc, m.BC), bcFirst = isLow(C.y - B.y) ? one(bc, m.BC) : bc2;
  const want = {
    hyp: AB && {
      lines: ab1, role: 'hyp', lock: abLock,
      places: along(...AB, C, ab1, abLock),
      spare: function* () { yield* along(...AB, C, ab2, abLock).map(as(ab2)); yield* around(...AB, 270 - v.A, ab2, abLock); yield* along(...AB, over, ab1, abLock); }
    },
    ac: AC && { lines: ac1, role: ac, places: level(...AC, ac1), spare: function* () { yield* around(...AC, 90, ac1); yield* level(...AC, ac1, true); } },
    bc: BC && {
      lines: bcFirst, role: bc,
      places: [...beside(...BC, bcFirst), ...beside(...BC, bc2).map(as(bc2))],
      spare: function* () { yield* around(...BC, 0, bc2); yield* beside(...BC, bc2, true).map(as(bc2)); }
    }
  };
  const w = textWidth('C') + 0.12 * fs, dx = 0.26 * fs + w / 2, dy = 0.8 * fs;
  if (onStage(C)) want.C = { lines: ['C'], places: [[dx, -0.06 * fs], [dx * 0.8, dy * 0.8], [dx * 0.8, -dy * 0.8], [0, dy]].map(([x, y]) => box(C.x + x, C.y + y, w, 0.82 * fs)) };

  for (const [key, b] of Object.entries(arrange(want))) {
    const t = want[key];
    if (b.cost > 4 && !ui.zoom && v.AB > FIT.max) continue;       // so little of the side can be seen that its name has no place
    if (b.lead) front.push(line('lead c-' + t.role, b.lead.from, b.lead.to));
    labels.push(textAt(b, t.lines, key === 'C' ? 'pt-name' : 'side-name c-' + t.role, t.lock));
  }

  /* what one square is worth, when it isn't 1, in a corner that is free */
  scaleEl.hidden = cam.square === 1;
  if (!scaleEl.hidden) {
    scaleEl.textContent = `1 square = ${fmt(cam.square).t}`;
    const w = scaleEl.offsetWidth, h = scaleEl.offsetHeight, x = w / 2 + 8, y = h / 2 + 8;
    const b = put([box(x, y, w, h), box(geo.W - x, geo.H - y, w, h), box(geo.W - x, y, w, h), box(x, geo.H - y, w, h)]);
    scaleEl.style.transform = `translate(${Math.round(b.cx - w / 2)}px, ${Math.round(b.cy - h / 2)}px)`;
  }

  /* the number of each saved triangle, always on its own outline */
  const tr = 0.46 * fs;
  tags.sort((a, b) => a.on - b.on).forEach(t => {
    const b = put(t.sides.flatMap(([P, Q]) => [0.5, 0.36, 0.64, 0.22, 0.78, 0.1, 0.9].map(f => box(lerp(P.x, Q.x, f), lerp(P.y, Q.y, f), 2 * tr, 2 * tr))));
    front.push(`<g class="saved-no${t.on ? ' is-hl' : ''}" transform="translate(${b.cx.toFixed(1)} ${b.cy.toFixed(1)})"><circle r="${tr.toFixed(1)}"/><text>${t.r.tag}</text></g>`);
  });

  /* the two acute corners can be pressed */
  const corner = (t, p) => `<g class="corner${t === v.corner ? ' is-on' : ''}" transform="translate(${p.x.toFixed(1)} ${p.y.toFixed(1)})"><circle r="${chip.toFixed(1)}"/><text>${t}</text></g>`;
  svg.innerHTML = back.join('') + front.join('') + labels.join('') + corner('A', chipA) + corner('B', chipB);
  spots = { A: [A, chipA], B: [chipB], handle: B, C, lock: lockAt, tri: [A, B, C] };
}

/* ------------------------------------------------------------
   9. Fractions beside the drawing
   ------------------------------------------------------------ */

const call = (i, m) => (wholeAngle(m.angle) ? `${RATIOS[i].fn}(${Math.round(m.angle)}°)` : `${RATIOS[i].fn} ${m.corner}`);
const spoken = s => (s === '=' ? 'equals' : 'is about');

/** The numbers of ratio i in a triangle or a saved one. */
function parts(i, m) {
  const R = RATIOS[i], top = fmt(m[R.top]), bottom = fmt(m[R.bottom]), q = fmt(m.q[i]);
  return { R, top, bottom, q, s: top.exact && bottom.exact ? '=' : '≈', num: stacked({ c: R.top, t: top.t }, { c: R.bottom, t: bottom.t }, `${top.t} over ${bottom.t}`) };
}

/* "opposite over hypotenuse equals 5 over 10 equals 0.5" */
const inWords = p => `${ROLE[p.R.top]} over ${ROLE[p.R.bottom]} ${spoken(p.s)} ${p.top.t} over ${p.bottom.t} ${spoken(p.q.s)} ${p.q.t}`;

function ratios(m) {
  return RATIOS.map((R, i) => {
    const p = parts(i, m), big = i === state.main, long = Math.max(p.top.t.length, p.bottom.t.length);
    const words = stacked({ c: R.top, t: ROLE[R.top] }, { c: R.bottom, t: ROLE[R.bottom] }, ROLE[R.top] + ' over ' + ROLE[R.bottom], 'words');
    const math = `${words}<span class="sign">${p.s}</span><span class="num${long > 6 ? ' is-long-' + Math.min(9, long) : ''}">${p.num}</span><span class="sign">${p.q.s}</span><span class="val">${p.q.t}</span>`;
    const label = `${ui.names ? `${R.name} of ${sayDegrees(m.angle)}: ` : ''}${inWords(p)}`;
    const head = ui.names ? `<span class="fn-name">${R.name}</span> <span class="fn">${call(i, m)}</span> =` : `For the ${degrees(m.angle)} angle`;
    return `<button type="button" class="ratio${big ? ' is-main' : ''}" data-key="r${i}" data-main="${i}" aria-pressed="${big}" aria-label="${label}">` +
      (big ? `<span class="ratio-head">${head}</span><span class="ratio-line">${math}</span>`
        : `<span class="ratio-line">${ui.names ? `<span class="fn-cell"><span class="fn-name">${R.name}</span><span class="fn">${call(i, m)} =</span></span>` : ''}${math}</span>`) + '</button>';
  }).join('');
}

/** While a drag is going on, cells only get wider, so digits don't push each other around. */
function renderRatios(m) {
  const cells = () => [...ratiosEl.querySelectorAll('.num, .val')], before = ui.live ? cells().map(el => el.offsetWidth) : [];
  fill(ratiosEl, ratios(m));
  if (before.length) cells().forEach((el, i) => { el.style.minWidth = Math.max(before[i], el.offsetWidth) + 'px'; });
}

/* ------------------------------------------------------------
   10. Freeze and compare
   ------------------------------------------------------------ */

/** A copy of the triangle on screen. Nothing changes it afterwards. */
const snapshot = s => ({ tag: s.tag, corner: s.corner, A: s.A, x: s.x, y: s.y, ...solve(s) });

function freeze() {
  if (motion) stopMotion();
  const twin = state.saved.find(r => r.corner === state.corner && r.A === state.A && same(r.AB, state.AB));
  if (twin) { ui.note = `This one is already saved as ${twin.tag}.`; render(); return; }
  if (state.saved.length >= MAX_SAVED) { ui.note = `${MAX_SAVED} triangles are saved. Remove one to save another.`; ui.table = true; render(); return; }
  commit(() => { state.saved.push(snapshot(state)); state.tag++; });
  ui.note = `Saved as ${state.tag - 1}.` + (state.saved.length === 1 ? ' Now change the triangle, or drag it away.' : '');
  render();
}

function savedTable(m) {
  const row = (r, now) => {
    const cells = [0, 1, 2].map(i => { const p = parts(i, r); return `<td><b>${p.q.exact ? '' : '<i>≈</i>'}${p.q.t}</b><small>${p.top.t}/<wbr>${p.bottom.t}</small></td>`; }).join('');
    return `<tr class="${now ? 'is-now' : ''}"${now ? '' : ` data-tag="${r.tag}"`}><th scope="row">${now ? 'Now' : `<span class="tag-no">${r.tag}</span>`}<small>${r.corner} ${wholeAngle(r.angle) ? '= ' : ''}${degrees(r.angle)}</small></th>${cells}<td class="x">${now ? '' : `<button type="button" class="btn btn-ghost btn-icon" data-key="x${r.tag}" data-remove="${r.tag}" aria-label="Remove triangle ${r.tag}">×</button>`}</td></tr>`;
  };
  const heads = RATIOS.map(R => `<th scope="col">${ui.names ? `<span class="fn">${R.fn}</span>` : ''}${stacked({ c: R.top, t: ROLE[R.top] }, { c: R.bottom, t: ROLE[R.bottom] }, ROLE[R.top] + ' over ' + ROLE[R.bottom])}</th>`).join('');
  return `<table><caption class="sr-only">Saved triangles and the triangle on screen now. Each cell has the ratio and, under it, the two lengths.</caption>` +
    `<thead><tr class="group"><th scope="col">Angle</th>${heads}<td></td></tr></thead><tbody>${row({ ...m, corner: state.corner }, true)}${state.saved.map(r => row(r)).join('')}</tbody></table>` +
    `<div class="saved-actions"><button type="button" class="btn btn-ghost btn-sm" data-key="close" data-close>Close</button><button type="button" class="btn btn-ghost btn-sm" data-key="clear" data-clear>Remove all</button><span>≈ means rounded.</span></div>`;
}

savedBox.addEventListener('click', ev => {
  const b = ev.target.closest('button');
  if (!b) return;
  if (b.dataset.remove) commit(() => { state.saved = state.saved.filter(r => r.tag !== +b.dataset.remove); });
  else if ('clear' in b.dataset) commit(() => { state.saved = []; });
  if (!('close' in b.dataset)) ui.hl = null;
  if ('close' in b.dataset || !state.saved.length) { ui.table = false; render(); (state.saved.length ? savedBtn : freezeBtn).focus({ preventScroll: true }); return; }
  render();
  if (!savedBox.contains(document.activeElement)) savedBox.querySelector('[data-remove]').focus({ preventScroll: true });
});

/* point at a row to find its outline */
const pointAt = ev => {
  const r = ev.type === 'pointerleave' || ev.type === 'focusout' ? null : ev.target.closest('tr[data-tag]');
  const tag = r ? +r.dataset.tag : null;
  if (ui.hl !== tag) { ui.hl = tag; const v = shown(); draw(v, solve(v)); }
};
['pointerover', 'pointerleave', 'focusin', 'focusout'].forEach(t => savedBox.addEventListener(t, pointAt));

/* ------------------------------------------------------------
   11. Everything on screen
   ------------------------------------------------------------ */

document.querySelectorAll('.lock-icon').forEach(el => { el.innerHTML = `<svg viewBox="-8 -9 16 19" aria-hidden="true">${padlock(true)}</svg>`; });

const press = (sel, on) => document.querySelectorAll(sel).forEach(b => b.setAttribute('aria-pressed', String(on(b.dataset))));
let typing = false;      // in the box for AB, not entered yet

function renderControls(v, m) {
  const size = state.change === 'size', ab = fmt(v.AB);
  press('[data-change]', d => d.change === state.change);
  press('[data-corner]', d => d.corner === state.corner);
  press('[data-deg]', d => same(+d.deg, m.angle));
  $('namesToggle').checked = ui.names;
  $('zoomToggle').checked = ui.zoom;
  /* both sets of controls keep their room, so nothing below them jumps */
  $('sizeCtl').classList.toggle('is-empty', !size);
  $('angleCtl').classList.toggle('is-empty', size);

  if (!typing && sizeBox.value !== ab.t) {
    const all = document.activeElement === sizeBox && sizeBox.selectionEnd - sizeBox.selectionStart === sizeBox.value.length;
    sizeBox.value = ab.t;
    if (all) sizeBox.select();       // so the next number typed replaces this one
  }
  $('sizeSign').textContent = 'AB ' + ab.s;
  sizeBox.setAttribute('aria-label', 'Length of AB' + (ab.exact ? '' : ', rounded'));
  const times = ui.before && ui.before !== v.AB ? fmt(v.AB / ui.before) : null;
  $('times').textContent = times ? `every side ${times.exact ? '' : '≈ '}× ${times.t}` : '';

  $('angleName').textContent = `Angle ${v.corner} ${wholeAngle(m.angle) ? '= ' : ''}${degrees(m.angle)}`;
  if (slider.value !== String(m.angle)) slider.value = m.angle;
  slider.setAttribute('aria-label', 'Angle ' + v.corner);
  slider.setAttribute('aria-valuetext', sayDegrees(m.angle));
  hypLock.checked = state.hyp;
  $('hypNote').textContent = state.hyp ? `AB stays ${ab.exact ? '' : 'about '}${ab.t}.` : 'Drag B anywhere. The slider keeps AC the same.';

  setOff(undoBtn, !past.length && !gesture);
  savedBtn.classList.toggle('is-empty', !state.saved.length);     // keeps its place, so the row never jumps
  savedBtn.textContent = 'Saved ' + state.saved.length;
  savedBtn.setAttribute('aria-label', `Compare saved triangles: ${state.saved.length}`);
}

function render() {
  if (!geo) return;
  const v = shown(), m = solve(v);
  if (!state.saved.length) ui.table = false;
  renderControls(v, m);
  renderRatios(m);
  ratiosEl.hidden = ui.table;
  savedBox.hidden = !ui.table;
  savedBtn.setAttribute('aria-expanded', String(ui.table));
  if (ui.table) fill(savedBox, savedTable(m));
  noteEl.textContent = ui.note;
  noteEl.hidden = !ui.note;
  draw(v, m);
  describeSoon();
}

/* --- one description of the math for people who can't see the drawing, once things stop moving --- */

function describe(v, m) {
  const say = x => { const f = fmt(x); return (f.exact ? '' : 'about ') + f.t; }, S = SIDES[v.corner];
  return `Right triangle ABC with the right angle at C. Angle ${v.corner}, ${sayDegrees(m.angle)}, is selected. ` +
    `Opposite side ${S.opp} is ${say(m.opp)}, adjacent side ${S.adj} is ${say(m.adj)}, hypotenuse AB is ${say(m.AB)}. The arrow keys move the triangle.`;
}

let describeTimer = 0, described = '', about = '';
const capital = s => s[0].toUpperCase() + s.slice(1);

function describeSoon() {
  const { AB, A, corner } = shown(), now = JSON.stringify([AB, A, corner, state.main]);
  if (now === about) return;
  about = now;
  clearTimeout(describeTimer);
  describeTimer = setTimeout(() => {
    const v = shown(), m = solve(v), text = describe(v, m);
    svg.setAttribute('aria-label', text);
    if (described && described !== text) liveEl.textContent = `Angle ${v.corner} is ${sayDegrees(m.angle)}. ${capital(inWords(parts(state.main, m)))}.`;
    described = text;
  }, 500);
}

/* ------------------------------------------------------------
   12. Size
   ------------------------------------------------------------ */

/** Set AB from the panel. Outside the numbers this page can show, say so and leave the triangle alone. */
function resizeTo(AB) {
  if (!(AB >= LIMIT.min && AB <= LIMIT.max)) {
    ui.note = AB > LIMIT.max ? `AB can go up to ${fmt(LIMIT.max).t} here.` : AB > 0 ? `AB can go down to ${LIMIT.min} here.` : 'Type a number greater than 0.';
    render();
    return false;
  }
  go(() => { state.AB = tidy(AB); });
  return true;
}

/** The next round length: by 1 up to 100, then by tens, hundreds …; under 1 by tenths, hundredths … */
function nextLength(AB, dir) {
  const v = AB * (1 + dir * 1e-9), ten = 10 ** Math.floor(Math.log10(v)), unit = v >= 100 ? ten / 10 : v >= 1 ? 1 : ten;
  return tidy((dir > 0 ? Math.floor(AB / unit + 1e-9) + 1 : Math.ceil(AB / unit - 1e-9) - 1) * unit);
}

$('sizeCtl').addEventListener('click', ev => {
  const b = ev.target.closest('button');
  if (b) resizeTo(b.dataset.by ? nextLength(state.AB, +b.dataset.by) : state.AB * +b.dataset.times);
});

sizeBox.addEventListener('input', () => { typing = true; });
sizeBox.addEventListener('focus', () => sizeBox.select());
sizeBox.addEventListener('change', () => {
  if (!typing) return;
  typing = false;
  const text = sizeBox.value.replace(/[\s,]/g, '');
  resizeTo(text === '' ? NaN : Number(text));
});
sizeBox.addEventListener('keydown', ev => {
  if (ev.key === 'Enter') { sizeBox.select(); sizeBox.dispatchEvent(new Event('change')); }
  else if (ev.key === 'Escape') { typing = false; render(); sizeBox.select(); ev.stopPropagation(); }
  else if (ev.key === 'ArrowUp' || ev.key === 'ArrowDown') { ev.preventDefault(); typing = false; sizeBox.select(); resizeTo(nextLength(state.AB, ev.key === 'ArrowUp' ? 1 : -1)); }
});
sizeBox.addEventListener('blur', () => { if (typing) { typing = false; render(); } });

/* ------------------------------------------------------------
   13. Angle, and the lock on the hypotenuse
   ------------------------------------------------------------ */

/** Turn to deg degrees at the chosen corner. Locked, AB stays; unlocked, AC stays and AB follows. */
function turnTo(deg) {
  const { AC } = solve(state), d = clamp(deg, ANGLE.min, ANGLE.max), A = state.corner === 'A' ? d : 90 - d;
  if (A === state.A) return;
  state.A = A;
  if (!state.hyp) state.AB = clamp(AC / Math.cos(rad(A)), LIMIT.min, LIMIT.max);     // not rounded, or it would drift
}

let sliding = false;     // with a pointer
const settle = () => { if (motion) { stopMotion(); render(); } };     // start from where things are going, not from halfway
slider.addEventListener('keydown', settle);
slider.addEventListener('pointerdown', () => { settle(); sliding = true; });
slider.addEventListener('input', () => {
  const deg = Math.round(+slider.value);
  startGesture('angle');
  ui.live = true;
  turnTo(deg);
  endSoon();
  refit();
});
slider.addEventListener('change', () => {
  if (sliding) endGesture();
  sliding = false;
  ui.live = false;
  remind();
  render();
});

$('angleCtl').addEventListener('click', ev => {
  const b = ev.target.closest('[data-deg]');
  if (b) go(() => turnTo(+b.dataset.deg));
});

const setLock = on => { commit(() => { state.hyp = on; }); render(); };
hypLock.addEventListener('change', () => setLock(hypLock.checked));

document.querySelectorAll('[data-change]').forEach(b => b.addEventListener('click', () => { commit(() => { state.change = b.dataset.change; }); render(); }));

const pickCorner = c => { if (c !== state.corner) { commit(() => { state.corner = c; }); render(); } };
document.querySelectorAll('[data-corner]').forEach(b => b.addEventListener('click', () => pickCorner(b.dataset.corner)));

/* ------------------------------------------------------------
   14. Pointer and keyboard on the drawing
   ------------------------------------------------------------ */

const near = (p, q, r) => Math.hypot(p.x - q.x, p.y - q.y) <= r;

/** Inside the triangle, or close to a side. */
function onTriangle(p, [A, B, C]) {
  if (p.x >= A.x && p.x <= C.x && p.y <= A.y && (p.x - A.x) * (A.y - B.y) >= (A.y - p.y) * (B.x - A.x)) return true;
  return [[A, B], [B, C], [A, C]].some(([P, Q]) => {
    const dx = Q.x - P.x, dy = Q.y - P.y, t = clamp(((p.x - P.x) * dx + (p.y - P.y) * dy) / (dx * dx + dy * dy || 1), 0, 1);
    return near(p, { x: P.x + t * dx, y: P.y + t * dy }, 16);
  });
}

function under(p) {
  const r = Math.max(24, 0.75 * geo.fs);
  if (near(p, spots.handle, r)) return 'handle';
  for (const c of ['A', 'B']) if (spots[c].some(q => near(p, q, r))) return c;
  if (spots.lock && near(p, spots.lock, Math.max(22, 0.6 * geo.fs))) return 'lock';
  if (near(p, spots.C, 0.7 * geo.fs)) return 'C';
  return onTriangle(p, spots.tri) ? 'triangle' : null;
}

const at = ev => { const r = svg.getBoundingClientRect(); return { x: ev.clientX - r.left, y: ev.clientY - r.top }; };
const CURSOR = { handle: 'grab', A: 'pointer', B: 'pointer', lock: 'pointer', C: 'move', triangle: 'move' };

svg.addEventListener('pointerdown', ev => {
  if (ev.button || drag) return;
  if (document.activeElement === sizeBox) sizeBox.blur();      // a typed length counts before the drag starts
  settle();
  const p = at(ev), hit = under(p);
  if (!hit) return;
  svg.setPointerCapture(ev.pointerId);
  const B = spots.handle, pulls = hit === 'handle' || hit === 'B';
  drag = { id: ev.pointerId, hit, start: p, p, kind: pulls ? state.change : 'move', off: { x: B.x - p.x, y: B.y - p.y }, moved: false };
});

svg.addEventListener('pointermove', ev => {
  const p = at(ev);
  if (!drag) { svg.style.cursor = CURSOR[under(p)] || ''; return; }
  if (ev.pointerId !== drag.id || (!drag.moved && near(p, drag.start, 5))) return;
  if (!drag.moved) {
    startGesture(drag.kind);
    Object.assign(drag, { moved: true, x: state.x, y: state.y });
    ui.live = true;
    svg.style.cursor = 'grabbing';
  }
  drag.p = p;
  if (drag.kind === 'move') place(drag.x + (p.x - drag.start.x) / cam.u, drag.y - (p.y - drag.start.y) / cam.u, 8);
  else {
    follow();
    if (!motion && urge()) { drag.last = performance.now(); motion = requestAnimationFrame(zoomOn); }
  }
  render();
});

/** B goes to the pointer, as far as what is locked allows. */
function follow() {
  const x = (drag.p.x + drag.off.x - cam.ax) / cam.u, y = (cam.ay - drag.p.y - drag.off.y) / cam.u, q = cam.square;
  if (drag.kind === 'angle') state.A = clamp(Math.round(Math.atan2(y, x) * 180 / Math.PI), ANGLE.min, ANGLE.max);
  if (drag.kind === 'angle' && state.hyp) return;
  const c = Math.cos(rad(state.A)), s = Math.sin(rad(state.A)), edge = 0.6 * geo.fs;
  let n = Math.round((x * c + y * s) / q * 10) / 10;     // in tenths of a square
  if (Math.abs(n - Math.round(n)) < 0.11) n = Math.round(n);
  if (!ui.zoom) n = Math.min(n, Math.floor(Math.min((geo.W - edge - cam.ax) / c, (cam.ay - edge) / s) / cam.u / q * 10) / 10);     // B stays where you can get hold of it again
  n = Math.max(0.5, n);
  state.AB = tidy(clamp(n * q, LIMIT.min, LIMIT.max));
  ui.note = state.AB === LIMIT.max || state.AB === LIMIT.min ? `AB can go ${state.AB === LIMIT.max ? 'up' : 'down'} to ${fmt(state.AB).t} here.` : '';
}

/** How fast the drawing should zoom while B is held: out past 12 squares or at the edge of the stage, in when B is close to A. */
function urge() {
  if (!ui.zoom || !drag || !drag.moved || drag.kind === 'move' || (drag.kind === 'angle' && state.hyp)) return 0;
  const m = solve(state), B = pt(m.AC, m.BC), size = state.AB * cam.u / geo.base, edge = 0.6 * geo.fs;
  const out = Math.max((size - FIT.max - 0.5) / 3, (B.x - geo.W + edge) / (2 * geo.fs), (edge - B.y) / (2 * geo.fs)), inward = (2.4 - size) / 2.4;
  if (out > 0) return state.AB < LIMIT.max ? Math.min(1.5, 0.35 + out) : 0;
  return inward > 0 && state.AB > LIMIT.min ? -Math.min(1.2, 0.35 + inward) : 0;
}

/** One frame of zooming under a held pointer. A stays where it is on the screen. */
function zoomOn(now) {
  const rate = urge(), ms = now - drag.last;
  if (!rate) { motion = 0; return; }
  motion = requestAnimationFrame(zoomOn);
  if (calm.matches && ms < 450) return;       // reduced motion: a step now and then instead of a glide
  drag.last = now;
  const v = shown(), step = v.step * (calm.matches ? (rate > 0 ? 2 : 0.5) : Math.exp(rate * Math.min(ms, 50) * 0.0014)), u = geo.base / step;
  ui.at = { step, vx: state.x - (cam.ax - geo.ox) / u, vy: state.y - (geo.oy - cam.ay) / u, gx: state.x, gy: state.y };
  look(shown());
  follow();
  render();
}

function drop(ev) {
  if (!drag || ev.pointerId !== drag.id) return;
  const d = drag;
  drag = null;
  ui.live = false;
  svg.style.cursor = '';
  if (d.moved) {
    if (motion) { cancelAnimationFrame(motion); motion = 0; }
    refit();
    endGesture();
    if (d.kind !== 'move') remind();
    render();
  } else if (ev.type !== 'pointercancel') pressed(d.hit);
}
svg.addEventListener('pointerup', drop);
svg.addEventListener('pointercancel', drop);

/** A press, not a drag. */
function pressed(hit) {
  if (hit === 'A' || hit === 'B') pickCorner(hit);
  else if (hit === 'handle') pickCorner('B');
  else if (hit === 'lock' && state.change === 'angle') setLock(!state.hyp);
  else if (hit === 'lock') { ui.note = 'The angles are locked while the size changes. Press Angle to change them.'; render(); }
  else if (hit === 'C') { ui.note = 'C is the right angle. The side across from it is always the hypotenuse, so choose A or B.'; render(); }
}

/* the arrow keys move the triangle one square */
const ARROWS = { ArrowLeft: [-1, 0, 'left'], ArrowRight: [1, 0, 'right'], ArrowUp: [0, 1, 'up'], ArrowDown: [0, -1, 'down'] };
svg.addEventListener('keydown', ev => {
  const a = ARROWS[ev.key];
  if (!a || ev.ctrlKey || ev.altKey || ev.metaKey) return;
  ev.preventDefault();
  settle();
  startGesture('move');
  const { x, y } = state;
  place(x + a[0] * state.step, y + a[1] * state.step);
  liveEl.textContent = x === state.x && y === state.y ? 'The triangle is at the edge.' : `Triangle moved ${a[2]}.`;
  endSoon();
  render();
});

/* ------------------------------------------------------------
   15. The other buttons
   ------------------------------------------------------------ */

/* Labels only. The drawing, the angle and the saved triangles stay as they are. */
$('namesToggle').addEventListener('change', ev => { ui.names = ev.target.checked; render(); });

/* The same triangle at another scale. */
$('zoomToggle').addEventListener('change', ev => {
  endGesture();
  ui.zoom = ev.target.checked;
  ui.note = '';
  const from = shown();
  Object.assign(state, fit(state));
  remind();
  travel(from, false);
});

ratiosEl.addEventListener('click', ev => {
  const b = ev.target.closest('[data-main]');
  if (!b || +b.dataset.main === state.main) return;
  commit(() => { state.main = +b.dataset.main; });
  render();
});

freezeBtn.addEventListener('click', freeze);
savedBtn.addEventListener('click', () => { ui.table = !ui.table; render(); });

undoBtn.addEventListener('click', () => {
  endGesture();
  if (!past.length) return;
  const from = shown();
  state = JSON.parse(past.pop());
  Object.assign(ui, { before: null, note: '', hl: null });
  Object.assign(state, fit(state));      // the window may have another size now
  travel(from);
});

/* The two check boxes at the top stay as they are; everything else goes back, and Undo brings it back. */
$('resetBtn').addEventListener('click', () => { ui.table = false; ui.hl = null; go(() => { state = fresh(); }); ui.before = null; render(); });

const help = $('helpDialog');
$('helpBtn').addEventListener('click', () => help.showModal());
help.addEventListener('click', ev => { if (ev.target === help || ev.target.closest('[data-close]')) help.close(); });

document.addEventListener('keydown', ev => {
  if (ev.key !== 'Escape' || help.open) return;
  if (ui.table && savedBox.contains(document.activeElement)) { ui.table = false; render(); savedBtn.focus({ preventScroll: true }); }
});

/* ------------------------------------------------------------
   16. Start
   ------------------------------------------------------------ */

function resize() {
  if (!stage.clientWidth) return;        // Practice is on the screen instead
  measureStage();
  if (!motion) Object.assign(state, fit(state));
  render();
}

new ResizeObserver(resize).observe(stage);
if (document.fonts && document.fonts.ready) document.fonts.ready.then(resize);
resize();

/* ------------------------------------------------------------
   17. For Practice (trig-practice.js and trig-figure.js)
   ------------------------------------------------------------ */

/** Lend the label engine to another drawing. size: { W, H, fs } in pixels. Afterwards everything here is as it was. */
function lend(size, job) {
  const mine = [geo, placed, covered, lockAt];
  geo = size;
  placed = [];
  try { return job({ box, put, wall, square, angleMark, textAt, textWidth, line, path, LINE, taken: b => placed.push(b), labels: () => placed.filter(b => !b.price), last: () => covered }); } finally { [geo, placed, covered, lockAt] = mine; }
}

/**
 * Show a triangle from a practice question. What was here before is one Undo away.
 * Gives true when Auto zoom had to be turned on, because the triangle would have run off the screen.
 */
function openTriangle({ AB, A, corner }, note = '') {
  settle();
  resize();
  const { change, hyp, main, saved, tag } = state;
  commit(() => { state = { ...fresh(), change, hyp, main, saved, tag, AB, A: wholeAngle(A) ? Math.round(A) : A, corner }; });
  const zoomed = !ui.zoom && (AB > FIT.max || AB < FIT.min);
  if (zoomed) ui.zoom = true;
  Object.assign(state, fit(state));
  Object.assign(ui, { before: null, table: false, hl: null, note: note + (zoomed ? ' Auto zoom is on, so all of it fits.' : '') });
  render();
  return zoomed;
}

window.TrigExplorer = {
  lend, openTriangle, solve,
  get names() { return ui.names; },
  set names(on) { ui.names = on; render(); },
  get zoom() { return ui.zoom; },
  set zoom(on) { if (geo && ui.zoom !== on) { ui.zoom = on; ui.note = ''; Object.assign(state, fit(state)); render(); } }
};
