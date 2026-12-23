/* ============================================================
   Line Constructions (Geometry)
   Build line segments: a whole number of units long, joining two
   points (a line's midpoint counts as a point), as a perpendicular
   from a point to a line, or parallel to another line. Drag a
   line's middle to move it and an end to turn it. Ends that meet
   join into one point, so lines build into shapes. Measure any
   length or angle: the number shows on the figure, and the full
   name ("m∠DHF = 60°") in the list beside it.

   Units: world coordinates are grid units, with the origin in the
   middle of the canvas and y pointing up. The size of a unit
   follows the canvas, so a figure keeps its shape on every screen.

   Joined lines behave like one rigid shape. Moving a line moves
   its whole shape; turning an end swings everything beyond that
   end about the other end, one whole degree at a time. Nothing
   changes length unless the teacher changes it (or a perpendicular
   snap does, as its message says).
   ============================================================ */
'use strict';

/* ------------------------------------------------------------
   1. Constants
   ------------------------------------------------------------ */

const NS = 'http://www.w3.org/2000/svg';
const DEG = Math.PI / 180;

/* Line colors are site tokens, so dark mode needs no script. Orange, the color of angles, comes last. */
const COLORS = ['--data-1', '--data-4', '--data-5', '--data-7', '--data-6', '--data-8', '--data-2', '--data-3'];
const COLOR_NAMES = ['Blue', 'Teal', 'Violet', 'Magenta', 'Green', 'Cyan', 'Rose', 'Orange'];
const colorOf = i => `var(${COLORS[i % COLORS.length]})`;

/* Point names: A to Z, then A′ to Z′, then A″ to Z″. */
const LETTERS = ['', '′', '″'].flatMap(mark => [...'ABCDEFGHIJKLMNOPQRSTUVWXYZ'].map(c => c + mark));
const byLetter = (a, b) => LETTERS.indexOf(a) - LETTERS.indexOf(b);

const VIEWS = [9, 12, 16, 20];  // grid squares from top to bottom, for the − and + buttons
const WIDE = 1.375;             // ...and this many times as many across
const MAX_LEN = 20;             // the longest line By length and Parallel offer
const PAR_GAP = 3;              // a new parallel line goes this far from the line it copies (units)

const PERP_TOL = 7 * DEG;       // how near a right angle a turning line has to be to snap to one
const PAR_TOL = 5 * DEG;        // ...and how near parallel
const PAR_NEAR = 2.5;           // a line only snaps parallel to a line this close to it (units)
const ON_EPS = 1e-3;            // a point this close to a line is on it (units)
const SAME_EPS = 5e-3;          // two points this close are the same point (units)
const RIGHT_EPS = 1e-4 * DEG;   // angles this close to 90° get a right-angle mark

/* ------------------------------------------------------------
   2. State
   ------------------------------------------------------------ */

/*
  The model is everything Undo restores.
    dots      { id, x, y, letter, on, mid }   on: a line the point sits on (a perpendicular's foot,
                                              or a midpoint); mid: it is that line's midpoint
    lines     { id, a, b, color, ext }   a, b: point ids; ext: { a, b } continue as a dotted line
    measures  { id, kind: 'len', line } or { id, kind: 'ang', v, r: [ray, ray] }
    cross     { 'lineId_lineId': letter }  names given to crossings that hold a measured angle
    par       [[lineId, ...], ...]        lines made or snapped parallel (drawn with arrow marks)
*/
function emptyModel() { return { dots: [], lines: [], measures: [], cross: {}, par: [], seq: 1 }; }
let model = emptyModel();

const ui = {
  mode: null,       // the open form: 'length' | 'connect' | 'parallel' | 'mlen' | 'mang'
  len: 5,           // the length in By length and Parallel
  lenText: '5',     // ...and what is typed in the box (it may not be a number yet)
  color: 0,         // the next line's color
  sel: [],          // Connect: the picked dots, midpoints and line, [{ t: 'd' | 'mp' | 'l', id }]
  ref: null,        // Parallel: the line to copy
  pick: null,       // the clicked line, whose options are open: { line, end } (end: the point that moves when the length changes)
  pickText: null,   // what is typed in its length box, when it isn't a length yet
  grid: false,      // the grid starts hidden; the Grid button shows it
  view: 1,          // index into VIEWS
  hover: null,      // what the pointer is over on the canvas
  hoverOpt: null,   // a button or measure pointed at beside it: { t: 'l' | 'd' | 'mp' | 'a' | 'm', id }
  hl: null,         // a measure that was clicked, so it stays lit
  preview: null,    // the dotted line a form is about to make
  note: '',         // a message on the canvas; it stays until the next move
  err: ''           // a message in the panel
};

let fig = null;           // the derived figure (section 5)
let geo = null;           // pixel geometry of the canvas (section 6)
let drag = null;          // a line being moved or turned
let press = null;         // a pointer that is down but hasn't moved yet
let history = [];         // earlier models, for Undo
const fresh = new Map();  // lines that just appeared → when (they fade in once)

/* ------------------------------------------------------------
   3. DOM references
   ------------------------------------------------------------ */

const $ = id => document.getElementById(id);
const svg = $('canvas');
const stage = $('stage');
const tagsEl = $('tags');
const tipEl = $('canvasTip');
const noteEl = $('canvasNote');
const emptyEl = $('emptyMsg');
const side = $('side');
const liveEl = $('live');
const toolBtns = document.querySelectorAll('[data-tool]');
const undoBtn = $('undoBtn');
const gridBtn = $('gridBtn');
const helpDialog = $('helpDialog');

let gridLayer, mainLayer;

/** Tell a screen reader what just happened. */
function say(html) {
  const t = document.createElement('div');
  t.innerHTML = html;
  liveEl.textContent = t.textContent;
}

/* ------------------------------------------------------------
   4. Numbers, names and vectors
   ------------------------------------------------------------ */

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const round2 = v => Math.round(v * 100) / 100;
const near = (a, b) => Math.abs(a - b) < 1e-6;
const units = n => `${n} ${n === 1 ? 'unit' : 'units'}`;

/** "5" or "4.8" when that is exact, "≈ 3.61" when it is rounded. */
const lenStr = v => (near(v, round2(v)) ? '' : '≈ ') + round2(v);

/** "90°" or "22.5°" when that is exact, "≈ 36.9°" when it is rounded. */
function angStr(th) {
  const d = th / DEG, r = Math.round(d * 10) / 10;
  return (near(d, r) ? '' : '≈ ') + r + '°';
}

/** "= 5", but "≈ 3.61" */
const eq = s => (s[0] === '≈' ? s : '= ' + s);

function esc(s) { return String(s).replace(/[&<>"]/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[ch]); }

const dotById = id => model.dots.find(d => d.id === id) || null;
const lineById = id => model.lines.find(L => L.id === id) || null;
const letterOf = id => { const d = dotById(id); return d ? d.letter : '?'; };
const otherEnd = (L, id) => (L.a === id ? L.b : L.a);
const linesAt = id => model.lines.filter(L => L.a === id || L.b === id);

/** A point with no lines of its own: a midpoint added to a line. */
const isLone = id => !model.lines.some(L => L.a === id || L.b === id);

/** The middle of a line, from the model (so it is right even mid-change). */
function midOf(L) {
  const A = dotById(L.a), B = dotById(L.b);
  return { x: (A.x + B.x) / 2, y: (A.y + B.y) / 2 };
}

/** The point at a line's middle, if there is one. */
const dotAtMid = L => { const P = midOf(L); return model.dots.find(d => dist(d, P) < SAME_EPS) || null; };

/** Lines whose middle has no point yet: Connect offers those midpoints. */
const freeMids = () => model.lines.filter(L => !dotAtMid(L));

/** A segment's name, its letters in alphabetical order: "AB". */
const lineLetters = L => [letterOf(L.a), letterOf(L.b)].sort(byLetter).join('');

/** Segment notation: the name with a bar over it. */
const segHtml = L => `<span class="seg"><span class="sr-only">segment </span>${esc(lineLetters(L))}</span>`;

function usedLetters() {
  const used = new Set(model.dots.map(d => d.letter));
  Object.values(model.cross).forEach(l => used.add(l));
  return used;
}

/** The first n letters no point is using. */
function freeLetters(n) {
  const used = usedLetters(), out = [];
  for (const l of LETTERS) { if (!used.has(l)) out.push(l); if (out.length === n) break; }
  while (out.length < n) out.push('?');
  return out;
}

const sub = (a, b) => ({ x: a.x - b.x, y: a.y - b.y });
const add = (a, b) => ({ x: a.x + b.x, y: a.y + b.y });
const mul = (a, k) => ({ x: a.x * k, y: a.y * k });
const dot = (a, b) => a.x * b.x + a.y * b.y;
const cross = (a, b) => a.x * b.y - a.y * b.x;
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const unitV = a => { const l = Math.hypot(a.x, a.y) || 1; return { x: a.x / l, y: a.y / l }; };
const angOf = v => Math.atan2(v.y, v.x);

function normAng(a) {
  while (a <= -Math.PI) a += 2 * Math.PI;
  while (a > Math.PI) a -= 2 * Math.PI;
  return a;
}

/** The angle between two directions, 0 to π. */
const angGap = (a, b) => Math.abs(normAng(a - b));

/** P turned by th about C. */
function rot(P, C, th) {
  const c = Math.cos(th), s = Math.sin(th), dx = P.x - C.x, dy = P.y - C.y;
  return { x: C.x + dx * c - dy * s, y: C.y + dx * s + dy * c };
}

/** Foot of the perpendicular from P to line AB; t = 0 at A, 1 at B. */
function proj(P, A, B) {
  const d = sub(B, A), L2 = dot(d, d) || 1, t = dot(sub(P, A), d) / L2;
  return { x: A.x + t * d.x, y: A.y + t * d.y, t };
}

function segDist(P, A, B) {
  const t = clamp(proj(P, A, B).t, 0, 1);
  return dist(P, { x: A.x + t * (B.x - A.x), y: A.y + t * (B.y - A.y) });
}

function segsCross(a, b, c, d) {
  const o = (p, q, r) => Math.sign(cross(sub(q, p), sub(r, p)));
  return o(a, b, c) !== o(a, b, d) && o(c, d, a) !== o(c, d, b);
}

function segSegDist(A, B, C, D) {
  if (segsCross(A, B, C, D)) return 0;
  return Math.min(segDist(A, C, D), segDist(B, C, D), segDist(C, A, B), segDist(D, A, B));
}

/** Where the line A + t·d enters and leaves a box: [t0, t1]. */
function edgeParams(A, d, bx) {
  let t0 = -Infinity, t1 = Infinity;
  for (const [a, dd, lo, hi] of [[A.x, d.x, bx.x0, bx.x1], [A.y, d.y, bx.y0, bx.y1]]) {
    if (Math.abs(dd) < 1e-12) { if (a < lo || a > hi) return [0, 1]; continue; }
    const s = (lo - a) / dd, e = (hi - a) / dd;
    t0 = Math.max(t0, Math.min(s, e));
    t1 = Math.min(t1, Math.max(s, e));
  }
  return t0 < t1 ? [t0, t1] : [0, 1];
}

/* ------------------------------------------------------------
   5. The derived figure
   Worked out from the model on every render: each line's ends,
   direction and dotted parts; the points where lines cross; and,
   for every corner, the rays that leave it, which is what angles
   are made of.
   ------------------------------------------------------------ */

const paramOn = (P, I) => (I.len > 1e-12 ? dot(sub(P, I.A), I.d) / (I.len * I.len) : 0);
const pointAt = (I, t) => ({ x: I.A.x + t * I.d.x, y: I.A.y + t * I.d.y });
const crossKey = (a, b) => (a < b ? a + '_' + b : b + '_' + a);

/** The point that names a ray along a line: its end in that direction, or the nearest point on the dotted part. */
function rayName(I, t, s) {
  const ahead = c => (c.t - t) * s > 1e-6;
  const ends = [{ id: I.L.a, t: 0 }, { id: I.L.b, t: 1 }].filter(ahead);
  const pool = ends.length ? ends : I.att.filter(ahead);
  if (!pool.length) return null;
  pool.sort((p, q) => Math.abs(p.t - t) - Math.abs(q.t - t));
  return pool[0].id;
}

/** A ray from the point at t along line I, toward B (s = 1) or toward A (s = −1). */
function addRay(list, I, t, s) {
  const room = s > 0 ? I.t1 - t : t - I.t0;
  if (room * I.len < 1e-6) return;
  const dir = s > 0 ? I.u : mul(I.u, -1);
  list.push({ key: I.L.id + (s > 0 ? '+' : '-'), line: I.L.id, ang: angOf(dir), dir, reach: room * I.len, name: rayName(I, t, s) });
}

function derive() {
  const dots = new Map(model.dots.map(d => [d.id, d]));
  const info = new Map();
  model.lines.forEach(L => {
    const A = dots.get(L.a), B = dots.get(L.b), d = sub(B, A), len = Math.hypot(d.x, d.y);
    info.set(L.id, { L, A, B, d, len, u: len > 1e-12 ? mul(d, 1 / len) : { x: 1, y: 0 }, att: [], t0: 0, t1: 1 });
  });
  model.dots.forEach(dt => {
    const I = dt.on && info.get(dt.on);
    if (I) I.att.push({ id: dt.id, t: paramOn(dt, I) });
  });

  // Dotted parts: out to a foot that is past an end, or to the edge when the line is continued.
  const bx = bounds(0.4);
  info.forEach(I => {
    I.att.forEach(a => { I.t0 = Math.min(I.t0, a.t); I.t1 = Math.max(I.t1, a.t); });
    if ((I.L.ext.a || I.L.ext.b) && I.len > 1e-9) {
      const [e0, e1] = edgeParams(I.A, I.d, bx);
      if (I.L.ext.a) I.t0 = Math.min(I.t0, e0);
      if (I.L.ext.b) I.t1 = Math.max(I.t1, e1);
    }
  });

  const vertices = [], vmap = new Map();
  const ends = new Map();
  model.lines.forEach(L => {
    (ends.get(L.a) || ends.set(L.a, []).get(L.a)).push(L.id);
    (ends.get(L.b) || ends.set(L.b, []).get(L.b)).push(L.id);
  });
  model.dots.forEach(dt => {
    const rays = [];
    (ends.get(dt.id) || []).forEach(lid => {
      const I = info.get(lid), t = I.L.a === dt.id ? 0 : 1;
      addRay(rays, I, t, 1);
      addRay(rays, I, t, -1);
    });
    const I = dt.on && info.get(dt.on);
    if (I) { const t = paramOn(dt, I); addRay(rays, I, t, 1); addRay(rays, I, t, -1); }
    const v = { key: 'd' + dt.id, kind: 'dot', id: dt.id, x: dt.x, y: dt.y, rays, letter: dt.letter, named: true };
    vertices.push(v);
    vmap.set(v.key, v);
  });

  // Crossings: where two lines (or their dotted parts) cross away from any point.
  const crossings = [];
  const used = usedLetters();
  const spare = LETTERS.filter(l => !used.has(l));
  let next = 0;
  const lines = model.lines;
  for (let i = 0; i < lines.length; i++) {
    for (let j = i + 1; j < lines.length; j++) {
      const I = info.get(lines[i].id), J = info.get(lines[j].id);
      const den = cross(I.d, J.d);
      if (Math.abs(den) < 1e-9 * (I.len * J.len || 1)) continue;
      const w = sub(J.A, I.A), t = cross(w, J.d) / den, s = cross(w, I.d) / den;
      if (t < I.t0 - 1e-9 || t > I.t1 + 1e-9 || s < J.t0 - 1e-9 || s > J.t1 + 1e-9) continue;
      const P = pointAt(I, t);
      if (model.dots.some(dt => dist(dt, P) < SAME_EPS * 4)) continue;
      const key = crossKey(lines[i].id, lines[j].id);
      const named = !!model.cross[key];
      const rays = [];
      addRay(rays, I, t, 1); addRay(rays, I, t, -1);
      addRay(rays, J, s, 1); addRay(rays, J, s, -1);
      const v = { key: 'x' + key, kind: 'cross', ck: key, l1: lines[i].id, l2: lines[j].id, x: P.x, y: P.y, rays, named, letter: named ? model.cross[key] : (spare[next++] || '?') };
      crossings.push(v);
      vertices.push(v);
      vmap.set(v.key, v);
    }
  }
  return { info, vertices, vmap, crossings };
}

/** Every angle at a corner (between two named rays, less than a straight angle). */
function anglesAt(v) {
  const rays = [];
  v.rays.forEach(r => { if (r.name !== null && !rays.some(q => angGap(q.ang, r.ang) < 1e-6)) rays.push(r); });
  const out = [];
  for (let i = 0; i < rays.length; i++) {
    for (let j = i + 1; j < rays.length; j++) {
      const th = angGap(rays[i].ang, rays[j].ang);
      if (th < 0.5 * DEG || th > 179.5 * DEG) continue;
      let r1 = rays[i], r2 = rays[j];
      if (byLetter(letterOf(r2.name), letterOf(r1.name)) < 0) [r1, r2] = [r2, r1];
      out.push({ key: v.key + '|' + [r1.key, r2.key].sort().join(','), v, r1, r2, th, name: '∠' + letterOf(r1.name) + v.letter + letterOf(r2.name) });
    }
  }
  return out;
}

const allAngles = () => fig.vertices.flatMap(anglesAt);

/** What a measure shows, or null when what it measured is gone. num is the number alone, text has the full name. */
function measureInfo(m) {
  if (m.kind === 'len') {
    const I = fig.info.get(m.line);
    if (!I) return null;
    const name = lineLetters(I.L), num = lenStr(I.len);
    return { kind: 'len', I, name, num, text: `${name} ${eq(num)}`, label: `Segment ${name} measures ${units(round2(I.len))}` };
  }
  const v = fig.vmap.get(m.v);
  if (!v || !v.named) return null;
  const r1 = v.rays.find(r => r.key === m.r[0]), r2 = v.rays.find(r => r.key === m.r[1]);
  if (!r1 || !r2 || r1.name === null || r2.name === null) return null;
  const th = angGap(r1.ang, r2.ang);
  if (th < 0.5 * DEG || th > 179.5 * DEG) return null;
  let n1 = letterOf(r1.name), n2 = letterOf(r2.name);
  if (byLetter(n2, n1) < 0) [n1, n2] = [n2, n1];
  const name = '∠' + n1 + v.letter + n2, num = angStr(th);
  return { kind: 'ang', v, r1, r2, th, name, num, text: `m${name} ${eq(num)}`, label: `Angle ${n1} ${v.letter} ${n2} measures ${num}` };
}

/* ------------------------------------------------------------
   6. Sizing the canvas
   The <svg> viewBox is the stage's size in css pixels, so every
   size below is simply pixels. Letters and measures take the
   stage's own type size (the board label size); marks are smaller.
   ------------------------------------------------------------ */

function measure() {
  const W = Math.max(stage.clientWidth, 60), H = Math.max(stage.clientHeight, 60);
  const fs = parseFloat(getComputedStyle(stage).fontSize) || 18;
  const m = clamp(fs * 0.62, 15, 44);
  geo = { W, H };
  const unit = unitFor(ui.view);
  geo = {
    W, H, fs, m, unit,
    dot: clamp(m * 0.34, 5, 16),
    hitR: Math.min(Math.max(m * 0.95, 20), Math.max(unit * 0.42, 12)),
    tol: Math.max(m * 0.7, 14),
    snap: Math.max(m, 18)
  };
  svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
  const set = (name, v) => svg.style.setProperty(name, v + 'px');
  set('--sw-grid', Math.max(1, m * 0.06));
  set('--sw-grid-five', Math.max(1.5, m * 0.1));
  set('--sw-line', Math.max(3.5, m * 0.24));
  set('--sw-mark', Math.max(2, m * 0.12));
  set('--sw-halo', Math.max(2.4, m * 0.13));
}

/** Pixels in one grid square, at a size from VIEWS. */
const unitFor = view => Math.max(10, Math.min(geo.H / VIEWS[view], geo.W / (VIEWS[view] * WIDE)));

const X = x => geo.W / 2 + x * geo.unit;
const Y = y => geo.H / 2 - y * geo.unit;
const px = P => ({ x: X(P.x), y: Y(P.y) });
const toWorld = p => ({ x: (p.x - geo.W / 2) / geo.unit, y: (geo.H / 2 - p.y) / geo.unit });

/** The canvas in world units, grown by a margin. */
function bounds(m = 0) {
  const hw = geo.W / 2 / geo.unit, hh = geo.H / 2 / geo.unit;
  return { x0: -hw - m, x1: hw + m, y0: -hh - m, y1: hh + m };
}

/** The longest whole-unit line that fits across the canvas, drawn as small as it gets. */
const maxLen = () => clamp(Math.floor(geo.W / unitFor(VIEWS.length - 1) - 2), 1, MAX_LEN);

function eventPx(ev) {
  const r = svg.getBoundingClientRect();
  return { x: (ev.clientX - r.left) * (geo.W / r.width), y: (ev.clientY - r.top) * (geo.H / r.height) };
}

/** Pixel distance from p to the segment ab (all in pixels). */
function pxSegDist(p, a, b) {
  const dx = b.x - a.x, dy = b.y - a.y, l2 = dx * dx + dy * dy || 1;
  const t = clamp(((p.x - a.x) * dx + (p.y - a.y) * dy) / l2, 0, 1);
  return Math.hypot(a.x + t * dx - p.x, a.y + t * dy - p.y);
}

/* ------------------------------------------------------------
   7. How the figure hangs together
   Points are joined by lines, and a perpendicular's foot is held
   by the line it sits on. Moving a line moves everything joined to
   it; turning an end moves everything beyond that end.
   ------------------------------------------------------------ */

function adjacency(skipLine) {
  const adj = new Map(model.dots.map(d => [d.id, []]));
  const link = (a, b) => {
    if (a === b || !adj.has(a) || !adj.has(b)) return;
    adj.get(a).push(b);
    adj.get(b).push(a);
  };
  model.lines.forEach(L => { if (L.id !== skipLine) link(L.a, L.b); });
  model.dots.forEach(d => {
    if (!d.on || d.on === skipLine) return;
    const L = lineById(d.on);
    if (L) { link(d.id, L.a); link(d.id, L.b); }
  });
  return adj;
}

/** Every point reachable from start without passing through blocked. */
function reach(start, blocked, adj) {
  const seen = new Set([start]), queue = [start];
  while (queue.length) {
    const id = queue.shift();
    (adj.get(id) || []).forEach(n => {
      if (n === blocked || seen.has(n)) return;
      seen.add(n);
      queue.push(n);
    });
  }
  return [...seen];
}

/** Is the line joined to other lines (a point of its own, like a midpoint, doesn't count)? */
const isShape = L => reach(L.a, null, adjacency()).some(id => id !== L.a && id !== L.b && !(isLone(id) && dotById(id).on === L.id));

/** The line a point belongs to under the pointer: one of its own, or (a midpoint) the line it sits on. */
const lineFor = (dt, p) => pickLine(dt, p) || lineById(dt.on);

/** Of the lines that end at a point, the one the pointer is on: the nearest in direction, or the newest. */
function pickLine(dt, p) {
  const ls = linesAt(dt.id);
  if (ls.length <= 1) return ls[0] || null;
  const q = px(dt), off = { x: p.x - q.x, y: p.y - q.y };
  if (Math.hypot(off.x, off.y) < geo.dot * 0.6) return ls.reduce((a, b) => (b.id > a.id ? b : a));
  const want = Math.atan2(off.y, off.x);
  let best = ls[0], bestGap = Infinity;
  ls.forEach(L => {
    const o = px(dotById(otherEnd(L, dt.id))), gap = angGap(Math.atan2(o.y - q.y, o.x - q.x), want);
    if (gap < bestGap) { bestGap = gap; best = L; }
  });
  return best;
}

/** Is the point on the line (an end of it, held by it, or simply lying on it)? */
function onLine(dotId, lineId) {
  const L = lineById(lineId), dt = dotById(dotId);
  if (!L || !dt) return false;
  if (L.a === dotId || L.b === dotId || dt.on === lineId) return true;
  const A = dotById(L.a), B = dotById(L.b);
  return Math.abs(cross(sub(B, A), sub(dt, A))) / (dist(A, B) || 1) < ON_EPS;
}

const joined = (a, b) => model.lines.some(L => (L.a === a && L.b === b) || (L.a === b && L.b === a));

/* ------------------------------------------------------------
   8. Changing the model
   ------------------------------------------------------------ */

function newDot(x, y, letter) {
  const d = { id: model.seq++, x, y, letter, on: null, mid: false };
  model.dots.push(d);
  return d;
}

function newLine(a, b, color) {
  const L = { id: model.seq++, a, b, color, ext: { a: false, b: false } };
  model.lines.push(L);
  return L;
}

function pushHistory() {
  history.push(JSON.stringify(model));
  if (history.length > 150) history.shift();
  ui.note = '';
  ui.err = '';
}


/** The color used least, so each new line stands out from the others. */
function leastUsedColor() {
  const n = COLORS.map(() => 0);
  model.lines.forEach(L => { n[L.color % COLORS.length]++; });
  return n.indexOf(Math.min(...n));
}

/**
 * Two points become one. The point named second goes (its letter is
 * freed), and its lines and measures move to the one that stays.
 */
function mergeDots(aId, bId) {
  if (aId === bId) return null;
  const keep = dotById(Math.min(aId, bId)), drop = dotById(Math.max(aId, bId));
  if (!keep || !drop) return null;
  model.lines.forEach(L => {
    if (L.a === drop.id) L.a = keep.id;
    if (L.b === drop.id) L.b = keep.id;
  });
  if (!keep.on && drop.on) { keep.on = drop.on; keep.mid = !!drop.mid; }
  model.measures.forEach(m => { if (m.kind === 'ang' && m.v === 'd' + drop.id) m.v = 'd' + keep.id; });
  model.dots = model.dots.filter(d => d.id !== drop.id);
  return { kept: keep.letter, gone: drop.letter };
}

function addParallel(a, b) {
  const ga = model.par.find(g => g.includes(a)), gb = model.par.find(g => g.includes(b));
  if (ga && gb && ga === gb) return;
  if (ga && gb) { ga.push(...gb); model.par = model.par.filter(g => g !== gb); }
  else if (ga) ga.push(b);
  else if (gb) gb.push(a);
  else model.par.push([a, b]);
}

/** Tidy up after any change, then drop measures and marks that no longer apply. */
function cleanup() {
  // Two lines joining the same two points become one; what was on the second moves to the first.
  const seen = new Map(), alias = new Map();
  model.lines = model.lines.filter(L => {
    if (L.a === L.b) return false;
    const k = Math.min(L.a, L.b) + '-' + Math.max(L.a, L.b);
    if (seen.has(k)) { alias.set(L.id, seen.get(k)); return false; }
    seen.set(k, L.id);
    return true;
  });
  if (alias.size) {
    model.dots.forEach(d => { if (alias.has(d.on)) d.on = alias.get(d.on); });
    model.measures.forEach(m => { if (m.kind === 'len' && alias.has(m.line)) m.line = alias.get(m.line); });
    const measured = new Set();
    model.measures = model.measures.filter(m => m.kind !== 'len' || (!measured.has(m.line) && !!measured.add(m.line)));
  }
  model.dots.forEach(d => {
    if (!d.on) { d.mid = false; return; }
    const L = lineById(d.on);
    if (!L || L.a === d.id || L.b === d.id) { d.on = null; d.mid = false; return; }
    const A = dotById(L.a), B = dotById(L.b);
    if (Math.abs(cross(sub(B, A), sub(d, A))) / (dist(A, B) || 1) > ON_EPS) { d.on = null; d.mid = false; return; }
    // A midpoint that is no longer at the middle is just a point on the line.
    if (d.mid && dist(d, midOf(L)) > SAME_EPS) d.mid = false;
  });
  // A point goes with its last line, except a midpoint, which stays as long as its line does.
  const used = new Set();
  model.lines.forEach(L => { used.add(L.a); used.add(L.b); });
  model.dots = model.dots.filter(d => used.has(d.id) || (d.mid && d.on));
  // Parallel groups keep only the lines that are still parallel to the first.
  model.par = model.par.map(g => {
    const ls = g.map(lineById).filter(Boolean);
    if (!ls.length) return [];
    const u0 = unitV(sub(dotById(ls[0].b), dotById(ls[0].a)));
    return ls.filter(L => Math.abs(cross(u0, unitV(sub(dotById(L.b), dotById(L.a))))) < 1e-6).map(L => L.id);
  }).filter(g => g.length > 1);
  fig = derive();
  model.measures = model.measures.filter(m => measureInfo(m));
  Object.keys(model.cross).forEach(k => {
    if (!model.measures.some(m => m.v === 'x' + k)) delete model.cross[k];
  });
  fig = derive();
}

function deleteLine(id) {
  const L = lineById(id);
  if (!L) return;
  const name = segHtml(L);
  pushHistory();
  model.lines = model.lines.filter(M => M.id !== id);
  cleanup();
  renderAll();
  say(`${name} deleted.`);
}

function setColor(lineId, c) {
  const L = lineById(lineId);
  if (!L || L.color === c) return;
  pushHistory();
  L.color = c;
  renderAll();
}

function renameDot(id, letter) {
  const d = dotById(id);
  if (!d || d.letter === letter || usedLetters().has(letter)) return;
  pushHistory();
  d.letter = letter;
  renderAll();
}

function setExt(lineId, end, on) {
  const L = lineById(lineId);
  if (!L) return;
  pushHistory();
  L.ext[end] = on;
  cleanup();
  renderAll();
}

/**
 * How a line can change length: the points on one end's side slide
 * along the line. That works when they don't also connect back to
 * the other end (a closed shape); otherwise try the other end.
 */
function lengthPlan(L, endId) {
  const adj = adjacency(L.id);
  const tryEnd = (mover, fixed) => {
    const S = reach(mover, fixed, adj);
    if (S.some(id => (adj.get(id) || []).includes(fixed))) return null;
    return { S, mover, fixed };
  };
  return tryEnd(endId, otherEnd(L, endId)) || tryEnd(otherEnd(L, endId), endId);
}

function setLength(lineId, endId, n) {
  const L = lineById(lineId);
  if (!L) return false;
  n = clamp(Math.round(n), 1, MAX_LEN);
  const plan = lengthPlan(L, endId);
  if (!plan) return false;
  const M = dotById(plan.mover), F = dotById(plan.fixed), cur = dist(M, F);
  if (Math.abs(cur - n) < 1e-9) return true;
  const delta = mul(unitV(sub(M, F)), n - cur);
  pushHistory();
  plan.S.forEach(id => { const d = dotById(id); d.x += delta.x; d.y += delta.y; });
  // A midpoint stays at the middle: it slides half as far, with whatever is joined to it,
  // unless that is also joined to the line's ends (then it stays put, and is no longer the midpoint).
  const adj = adjacency(L.id), moved = new Set(plan.S);
  model.dots.filter(d => d.mid && d.on === L.id && !moved.has(d.id)).forEach(d => {
    const part = reach(d.id, null, adj);
    if (part.some(id => moved.has(id) || id === plan.fixed)) return;
    part.forEach(id => { const q = dotById(id); q.x += delta.x / 2; q.y += delta.y / 2; moved.add(id); });
  });
  cleanup();
  renderAll();
  return true;
}

/** Give a line its midpoint: a new point (or the point already there) that stays at its middle. */
function addMidpoint(lineId) {
  const L = lineById(lineId);
  if (!L || !canAddMid(L)) return;
  pushHistory();
  let M = dotAtMid(L);
  if (M) M.mid = true;
  else {
    const P = midOf(L);
    M = newDot(P.x, P.y, freeLetters(1)[0]);
    M.on = L.id;
    M.mid = true;
  }
  cleanup();
  renderAll();
  say(`${esc(M.letter)} is the midpoint of ${segHtml(L)}.`);
}

/** A line can be given a midpoint unless a point not on it already sits at its middle. */
function canAddMid(L) {
  const M = dotAtMid(L);
  return !M || (M.on === L.id && !M.mid);
}

/** Remove a point that has no lines of its own (a midpoint). */
function removeDot(id) {
  const d = dotById(id);
  if (!d || !isLone(id)) return;
  pushHistory();
  model.dots = model.dots.filter(x => x.id !== id);
  cleanup();
  renderAll();
  say(`${esc(d.letter)} removed.`);
}

/**
 * Open a shape at a point: the line's end becomes a point of its own
 * (with a new letter), turned a little so the two points are apart.
 */
function openShape(dotId, lineId) {
  const dt = dotById(dotId), L = lineById(lineId);
  if (!dt || !L) return;
  pushHistory();
  let end = dt;
  const rest = linesAt(dt.id).filter(M => M.id !== L.id);
  const heldBy = dt.on;
  if (rest.length) {
    end = newDot(dt.x, dt.y, freeLetters(1)[0]);
    if (L.a === dt.id) L.a = end.id; else L.b = end.id;
  } else dt.on = null;
  // Which way to turn: away from the lines it was joined to.
  const piv = dotById(otherEnd(L, end.id));
  const S = reach(end.id, piv.id, adjacency());
  const start = new Map(S.map(id => { const d = dotById(id); return [id, { x: d.x, y: d.y }]; }));
  const away = rest.slice();
  if (heldBy && lineById(heldBy)) away.push(lineById(heldBy));
  const r = dist(end, piv), th0 = Math.min(0.45, 0.9 / Math.max(r, 0.1));
  const score = th => {
    const q = rot(start.get(end.id), piv, th);
    return Math.min(Infinity, ...away.map(M => segDist(q, dotById(M.a), dotById(M.b))));
  };
  const th = score(th0) >= score(-th0) ? th0 : -th0;
  S.forEach(id => { const q = rot(start.get(id), piv, th), d = dotById(id); d.x = q.x; d.y = q.y; });
  cleanup();
  renderAll();
  say(end === dt
    ? `${esc(dt.letter)} is no longer held on ${segHtml(lineById(heldBy) || L)}.`
    : `Taken apart at ${esc(dt.letter)}. ${segHtml(L)} now ends at ${esc(end.letter)}.`);
}

/* ------------------------------------------------------------
   9. Where a new line goes
   By length: level, in the middle of the canvas, or as near to it
   as there is room. Parallel: 3 units from the line it copies.
   Crossing a line is fine; lying on top of one, or on a point, is not.
   ------------------------------------------------------------ */

function isFree(A, B, clear) {
  const u = unitV(sub(B, A));
  if (model.dots.some(d => segDist(d, A, B) < clear)) return false;
  for (const I of fig.info.values()) {
    if (segDist(A, I.A, I.B) < clear || segDist(B, I.A, I.B) < clear) return false;
    if (Math.abs(cross(u, I.u)) < Math.sin(20 * DEG) && segSegDist(A, B, I.A, I.B) < clear) return false;
  }
  return true;
}

/** The first spot with plenty of room, or with a little, or simply the first that fits on the canvas. */
function firstSpot(spots) {
  const bx = bounds(-0.6);
  const ok = spots.filter(s => s.every(Q => Q.x > bx.x0 && Q.x < bx.x1 && Q.y > bx.y0 && Q.y < bx.y1));
  const least = Math.max(0.75, 1.3 * geo.fs / geo.unit);
  return ok.find(s => isFree(s[0], s[1], 1.9)) || ok.find(s => isFree(s[0], s[1], least)) || ok[0] || spots[0];
}

/** A level line, on grid lines with its ends on grid points, so the units can be counted. */
function placeLevel(len) {
  const x0 = -Math.floor(len / 2), out = [];
  for (let k = 0; k <= 12; k++) (k ? [k, -k] : [0]).forEach(y => out.push([{ x: x0, y }, { x: x0 + len, y }]));
  return firstSpot(out);
}

function placeParallel(I, len) {
  let n = { x: -I.u.y, y: I.u.x };
  if (n.y < -1e-9 || (Math.abs(n.y) <= 1e-9 && n.x < 0)) n = mul(n, -1);
  const mid = pointAt(I, 0.5), level = Math.abs(I.u.y) < 1e-9;
  const gaps = [PAR_GAP, PAR_GAP + 1, PAR_GAP - 1, PAR_GAP + 2, PAR_GAP + 3, 1.5, 1];
  return firstSpot(gaps.flatMap(k => [k, -k]).map(k => {
    const C = add(mid, mul(n, k));
    if (level) { const x0 = Math.round(C.x - len / 2 + 1e-9); return [{ x: x0, y: C.y }, { x: x0 + len, y: C.y }]; }
    return [sub(C, mul(I.u, len / 2)), add(C, mul(I.u, len / 2))];
  }));
}

/* ------------------------------------------------------------
   10. The line a form is about to make
   ------------------------------------------------------------ */

function computePreview() {
  if (ui.mode === 'length') {
    const [A, B] = placeLevel(ui.len);
    return { kind: 'new', A, B };
  }
  if (ui.mode === 'parallel') {
    const I = ui.ref !== null && fig.info.get(ui.ref);
    if (!I) return null;
    const [A, B] = placeParallel(I, ui.len);
    return { kind: 'new', A, B };
  }
  if (ui.mode === 'connect') return connectPreview();
  return null;
}

/** The letters Connect will give new points: each picked midpoint in turn, then a perpendicular's foot. */
function pickLetters() {
  const mids = ui.sel.filter(s => s.t === 'mp');
  const ls = freeLetters(mids.length + 1);
  return { mid: new Map(mids.map((s, i) => [s.id, ls[i]])), foot: ls[mids.length] };
}

/** A pick as a point: a dot, or a line's midpoint that doesn't exist yet (id null). */
function pickPoint(s, letters) {
  if (s.t === 'd') { const d = dotById(s.id); return d && { x: d.x, y: d.y, id: d.id, letter: d.letter, mid: null }; }
  const L = lineById(s.id);
  return L && { ...midOf(L), id: null, letter: letters.mid.get(s.id), mid: L.id };
}

/** "C", or "G (the midpoint of AB)" for a midpoint that is still to be made. */
const ptDesc = P => (P.id ? esc(P.letter) : `${esc(P.letter)} (the midpoint of ${segHtml(lineById(P.mid))})`);

/** Is the point on the line, or on the dotted line through it? */
function ptOnLine(P, L) {
  const A = dotById(L.a), B = dotById(L.b);
  return Math.abs(cross(sub(B, A), sub(P, A))) / (dist(A, B) || 1) < ON_EPS;
}

function connectPreview() {
  const letters = pickLetters();
  const pts = ui.sel.filter(s => s.t !== 'l').map(s => pickPoint(s, letters)).filter(Boolean);
  const lines = ui.sel.filter(s => s.t === 'l').map(s => fig.info.get(s.id)).filter(Boolean);
  if (pts.length === 2) {
    const [A, B] = pts;
    if (A.id && B.id && joined(A.id, B.id)) {
      const L = model.lines.find(M => (M.a === A.id && M.b === B.id) || (M.a === B.id && M.b === A.id));
      return { error: `${esc(A.letter)} and ${esc(B.letter)} are already joined by ${segHtml(L)}.` };
    }
    if (dist(A, B) < SAME_EPS) return { error: 'Those two points are in the same place.' };
    const under = model.lines.find(L => ptOnLine(A, L) && ptOnLine(B, L));
    if (under) return { error: `${ptDesc(A)} and ${ptDesc(B)} are both on ${segHtml(under)}, so a line joining them would lie on top of it.` };
    return { kind: 'join', A, B };
  }
  if (pts.length === 1 && lines.length === 1) {
    const Q = pts[0], I = lines[0];
    const F = proj(Q, I.A, I.B);
    if (dist(Q, F) < 0.05) return { error: `${ptDesc(Q)} is on ${segHtml(I.L)}, so there is no perpendicular to draw.` };
    const existing = [I.L.a, I.L.b, ...I.att.map(a => a.id)].find(id => dist(dotById(id), F) < SAME_EPS) || null;
    if (existing && Q.id && joined(existing, Q.id)) {
      const L = model.lines.find(M => (M.a === Q.id && M.b === existing) || (M.b === Q.id && M.a === existing));
      return { error: `${segHtml(L)} is already the perpendicular from ${esc(Q.letter)}.` };
    }
    return { kind: 'perp', line: I.L.id, A: Q, B: { x: F.x, y: F.y }, t: F.t, existing, foot: existing ? letterOf(existing) : letters.foot };
  }
  return null;
}

/** What a pick is called in a message: "C", "the midpoint of AB", "AB". */
function pickName(s) {
  if (s.t === 'd') return esc(letterOf(s.id));
  const L = lineById(s.id);
  return s.t === 'mp' ? `the midpoint of ${segHtml(L)}` : segHtml(L);
}

const capFirst = html => html.replace(/^the /, 'The ');

/** Is the picked dot or midpoint on the line? */
function pickOnLine(s, lineId) {
  if (s.t === 'd') return onLine(s.id, lineId);
  return s.id === lineId || ptOnLine(midOf(lineById(s.id)), lineById(lineId));
}

/** Why a dot, midpoint or line can't be picked in Connect right now ('' when it can). */
function whyNotPick(item) {
  if (ui.sel.some(s => s.t === item.t && s.id === item.id)) return '';
  if (ui.sel.length >= 2) return 'Two are picked already. Click one of them to unpick it.';
  const other = ui.sel[0];
  if (!other) return '';
  if (item.t === 'l' && other.t === 'l') return 'A perpendicular runs from a dot to one line. Pick a dot to go with it.';
  if (item.t === 'l' && pickOnLine(other, item.id)) return `${capFirst(pickName(other))} is on ${segHtml(lineById(item.id))}, so it can't have a perpendicular to it.`;
  if (other.t === 'l' && item.t !== 'l' && pickOnLine(item, other.id)) return `${capFirst(pickName(item))} is on ${segHtml(lineById(other.id))}. Pick a dot that isn't on the line.`;
  // A line's midpoint and a point on that line: the new line would lie on top of it.
  const [mp, pt] = item.t === 'mp' ? [item, other] : other.t === 'mp' ? [other, item] : [null, null];
  if (mp && pt.t !== 'l' && pickOnLine(pt, mp.id)) {
    return `${capFirst(pickName(pt))} is on ${segHtml(lineById(mp.id))}, so a line to its midpoint would lie on top of it.`;
  }
  return '';
}

const isPicked = (t, id) => ui.sel.some(s => s.t === t && s.id === id);

/* ------------------------------------------------------------
   11. Drawing
   ------------------------------------------------------------ */

function el(tag, attrs, parent) {
  const node = document.createElementNS(NS, tag);
  for (const k in attrs) {
    if (attrs[k] === undefined || attrs[k] === null) continue;
    if (k === 'text') node.textContent = attrs[k];
    else if (k === 'c') node.style.setProperty('--c', attrs[k]);
    else if (k === 'style') node.style.cssText += ';' + attrs[k];   // keeps --c
    else node.setAttribute(k, attrs[k]);
  }
  if (parent) parent.appendChild(node);
  return node;
}

function initSvg() {
  svg.textContent = '';
  gridLayer = el('g', { class: 'grid-layer' }, svg);
  mainLayer = el('g', { class: 'main-layer' }, svg);
}

function drawGrid() {
  gridLayer.textContent = '';
  el('rect', { class: 'canvas-bg', x: 0, y: 0, width: geo.W, height: geo.H }, gridLayer);
  if (!ui.grid) return;
  const b = bounds();
  for (let x = Math.ceil(b.x0); x <= b.x1; x++) {
    el('line', { class: 'grid-line' + (x % 5 === 0 ? ' five' : ''), x1: X(x), y1: 0, x2: X(x), y2: geo.H }, gridLayer);
  }
  for (let y = Math.ceil(b.y0); y <= b.y1; y++) {
    el('line', { class: 'grid-line' + (y % 5 === 0 ? ' five' : ''), x1: 0, y1: Y(y), x2: geo.W, y2: Y(y) }, gridLayer);
  }
}

/** Where a point's letter goes: in the widest gap between the rays leaving it. */
function labelSpot(q, rays) {
  const off = geo.dot + geo.fs * 0.6;
  let dir = -Math.PI / 4;
  if (rays.length) {
    const a = rays.map(r => normAng(-r.ang)).sort((p, r) => p - r);
    let bestGap = -1;
    for (let i = 0; i < a.length; i++) {
      const nextA = i + 1 < a.length ? a[i + 1] : a[0] + 2 * Math.PI;
      const gap = nextA - a[i], mid = a[i] + gap / 2;
      // Equal gaps (a point in the middle of a straight line): prefer above.
      if (gap > bestGap + 1e-6 || (Math.abs(gap - bestGap) <= 1e-6 && Math.sin(mid) < Math.sin(dir))) { bestGap = gap; dir = mid; }
    }
  }
  return { x: q.x + Math.cos(dir) * off, y: q.y + Math.sin(dir) * off };
}

/** Is this line lit up (pointed at, picked, open in the panel)? */
function lineLit(L) {
  const h = ui.hover, o = ui.hoverOpt, m = litMeasure();
  if (drag) return drag.line === L.id || (drag.snap && drag.snap.line === L.id);
  if (h && (h.kind === 'line' || h.kind === 'mid') && h.id === L.id) return true;
  if (h && h.kind === 'dot' && h.line === L.id && !ui.mode) return true;
  if (o && (o.t === 'l' || o.t === 'mp') && o.id === L.id) return true;
  if (m && m.kind === 'len' && m.line === L.id) return true;
  if (ui.pick && ui.pick.line === L.id) return true;
  if (ui.mode === 'connect' && isPicked('l', L.id)) return true;
  if (ui.mode === 'parallel' && ui.ref === L.id) return true;
  return false;
}

/** In Connect, the dots and lines that can't be picked are greyed out. */
function dimmed(t, id) {
  return ui.mode === 'connect' && !isPicked(t, id) && !!whyNotPick({ t, id });
}

/** Is the whole figure, letters included, on the canvas at this size (an index into VIEWS)? */
function fits(view) {
  const u = unitFor(view), x = geo.W / 2 - geo.fs * 1.05, y = geo.H / 2 - geo.fs * 1.05;
  if ((ui.mode === 'length' || ui.mode === 'parallel') && ui.len * u > geo.W - 2 * u) return false;
  return model.dots.every(d => Math.abs(d.x) * u <= x && Math.abs(d.y) * u <= y);
}

/** A figure that has outgrown the canvas is drawn smaller, so there is never a point out of reach. */
function fitView() {
  if (drag || fits(ui.view) || ui.view === VIEWS.length - 1) return;
  while (ui.view < VIEWS.length - 1 && !fits(ui.view)) ui.view++;
  measure();
  drawGrid();
}

function renderCanvas() {
  if (!geo) return;
  fitView();
  fig = derive();
  ui.preview = computePreview();
  mainLayer.textContent = '';
  const gExt = el('g', {}, mainLayer), gGlow = el('g', {}, mainLayer), gMarks = el('g', {}, mainLayer);
  const gLines = el('g', {}, mainLayer), gPrev = el('g', {}, mainLayer), gTop = el('g', {}, mainLayer);

  model.lines.forEach(L => {
    const I = fig.info.get(L.id), c = colorOf(L.color), a = px(I.A), b = px(I.B);
    const dim = dimmed('l', L.id) ? ' is-dim' : '';
    if (I.t0 < -1e-9) { const e = px(pointAt(I, I.t0)); el('line', { class: 'ln-ext' + dim, c, x1: e.x, y1: e.y, x2: a.x, y2: a.y }, gExt); }
    if (I.t1 > 1 + 1e-9) { const e = px(pointAt(I, I.t1)); el('line', { class: 'ln-ext' + dim, c, x1: b.x, y1: b.y, x2: e.x, y2: e.y }, gExt); }
    if (lineLit(L)) el('line', { class: 'ln-glow', c, x1: a.x, y1: a.y, x2: b.x, y2: b.y }, gGlow);
    // A new line fades in; redraws during that time pick the animation up where it is.
    const born = fresh.get(L.id);
    el('line', {
      class: 'ln' + dim + (born ? ' is-new' : ''), c, x1: a.x, y1: a.y, x2: b.x, y2: b.y,
      style: born ? `animation-delay:-${Date.now() - born}ms` : null
    }, gLines);
  });

  drawRightMarks(gMarks);
  drawParMarks(gMarks);
  drawMidMarks(gMarks);
  drawAngleMeasures(gMarks);
  drawAngleHover(gMarks);
  drawPreview(gPrev, gTop);
  if (drag && drag.type === 'rotate') drawPivot(gPrev);
  // A held perpendicular snap shows its right angle before the foot is joined to the line.
  if (drag && drag.snap && drag.snap.kind === 'perpFoot') {
    const I = fig.info.get(drag.snap.line), P = dotById(drag.piv), F = drag.snap.F, up = unitV(sub(P, F));
    const along = paramOn(F, I) <= 0.5 ? I.u : mul(I.u, -1);
    squareMark(gMarks, F, { dir: up, reach: dist(P, F) }, { dir: along, reach: 1 }, 'ra-mark');
  }
  drawDots(gTop);
  placeTags(el('g', {}, gMarks));
  renderNote();
  emptyEl.hidden = model.lines.length > 0 || !!ui.mode;
}

function drawDots(g) {
  fig.labels = [];    // where the letters went, so measure labels can keep clear of them
  drawMidChoices(g);
  model.dots.forEach(dt => {
    const q = px(dt), v = fig.vmap.get('d' + dt.id);
    const dim = dimmed('d', dt.id) ? ' is-dim' : '';
    const h = ui.hover, o = ui.hoverOpt;
    const picked = ui.mode === 'connect' && isPicked('d', dt.id);
    const lit = (h && h.kind === 'dot' && h.id === dt.id) || (o && o.t === 'd' && o.id === dt.id) ||
      (drag && drag.snap && drag.snap.t === dt.id) ||
      (ui.mode === 'connect' && !dim);
    const hovered = h && h.kind === 'dot' && h.id === dt.id;
    if (picked) el('circle', { class: 'dot-ring is-picked', cx: q.x, cy: q.y, r: geo.dot * 2.1 }, g);
    else if (lit) el('circle', { class: 'dot-ring' + (ui.mode === 'connect' && !hovered ? ' is-faint' : ''), cx: q.x, cy: q.y, r: geo.dot * 2.1 }, g);
    el('circle', { class: 'dot' + dim + (picked ? ' is-picked' : ''), cx: q.x, cy: q.y, r: geo.dot }, g);
    const lp = labelSpot(q, v ? v.rays : []);
    el('text', { class: 'dot-label' + dim, x: lp.x, y: lp.y, text: dt.letter }, g);
    fig.labels.push(lp);
  });
  // Crossings that hold a measured angle are named; while measuring angles, the others show their names faintly.
  fig.crossings.forEach(v => {
    if (!v.named && ui.mode !== 'mang') return;
    const q = px(v), cls = v.named ? '' : ' is-faint';
    el('circle', { class: 'cross-pt' + cls, cx: q.x, cy: q.y, r: geo.dot * 0.75 }, g);
    const lp = labelSpot(q, v.rays);
    el('text', { class: 'dot-label' + cls, x: lp.x, y: lp.y, text: v.letter }, g);
    fig.labels.push(lp);
  });
}

/** Connect: each line's midpoint that isn't a point yet, as a hollow dot that can be picked. */
function drawMidChoices(g) {
  if (ui.mode !== 'connect') return;
  const letters = pickLetters();
  freeMids().forEach(L => {
    const I = fig.info.get(L.id), q = px(midOf(L));
    const picked = isPicked('mp', L.id), dim = dimmed('mp', L.id);
    const hov = (ui.hover && ui.hover.kind === 'mid' && ui.hover.id === L.id) || (ui.hoverOpt && ui.hoverOpt.t === 'mp' && ui.hoverOpt.id === L.id);
    if (picked) el('circle', { class: 'dot-ring is-picked', cx: q.x, cy: q.y, r: geo.dot * 2.1 }, g);
    else if (!dim) el('circle', { class: 'dot-ring' + (hov ? '' : ' is-faint'), cx: q.x, cy: q.y, r: geo.dot * 2.1 }, g);
    el('circle', { class: 'dot is-ghost' + (dim ? ' is-dim' : ''), cx: q.x, cy: q.y, r: geo.dot }, g);
    if (picked) {
      const lp = labelSpot(q, [{ ang: angOf(I.u) }, { ang: angOf(mul(I.u, -1)) }]);
      el('text', { class: 'dot-label is-ghost', x: lp.x, y: lp.y, text: letters.mid.get(L.id) }, g);
      fig.labels.push(lp);
    }
  });
}

/**
 * Tick marks on the two halves of a line that has a midpoint: | on the
 * first such line, || on the second, ||| after that. While Connect is
 * open, a midpoint that is picked or pointed at shows them faintly.
 */
function drawMidMarks(g) {
  const list = [];
  model.dots.forEach(d => { if (d.mid && d.on && !list.some(x => x.id === d.on)) list.push({ id: d.on, pv: false }); });
  list.sort((a, b) => a.id - b.id);
  if (ui.mode === 'connect') {
    const show = ui.sel.filter(s => s.t === 'mp').map(s => s.id);
    if (ui.hover && ui.hover.kind === 'mid') show.push(ui.hover.id);
    if (ui.hoverOpt && ui.hoverOpt.t === 'mp') show.push(ui.hoverOpt.id);
    show.forEach(id => { if (!list.some(x => x.id === id)) list.push({ id, pv: true }); });
  }
  list.forEach((x, i) => {
    const I = fig.info.get(x.id);
    if (!I || I.len * geo.unit * 0.5 < geo.m * 1.6) return;
    const n = Math.min(i + 1, 3), hl = geo.m * 0.42, gap = geo.m * 0.3;
    const e = { x: I.u.x, y: -I.u.y }, nrm = { x: -e.y, y: e.x };
    [0.25, 0.75].forEach(t => {
      const c = px(pointAt(I, t));
      let d = '';
      for (let k = 0; k < n; k++) {
        const o = (k - (n - 1) / 2) * gap, cx = c.x + e.x * o, cy = c.y + e.y * o;
        d += `M${cx + nrm.x * hl},${cy + nrm.y * hl} L${cx - nrm.x * hl},${cy - nrm.y * hl}`;
      }
      el('path', { class: 'mid-mark' + (x.pv ? ' is-preview' : ''), c: colorOf(I.L.color), d }, g);
    });
  });
}

/** A right-angle mark wherever two lines meet at 90°. */
function drawRightMarks(g) {
  fig.vertices.forEach(v => {
    if (!v.named) return;
    const done = new Set();
    for (let i = 0; i < v.rays.length; i++) {
      for (let j = i + 1; j < v.rays.length; j++) {
        const r1 = v.rays[i], r2 = v.rays[j];
        if (r1.line === r2.line) continue;
        const pairKey = Math.min(r1.line, r2.line) + '-' + Math.max(r1.line, r2.line);
        if (done.has(pairKey) || Math.abs(angGap(r1.ang, r2.ang) - Math.PI / 2) > RIGHT_EPS) continue;
        done.add(pairKey);
        squareMark(g, v, r1, r2, 'ra-mark');
      }
    }
  });
}

function squareMark(g, v, r1, r2, cls) {
  // Bigger than a point's hover ring, so the mark still shows around a picked point.
  const q = px(v), s = Math.min(geo.m * 0.95, Math.min(r1.reach, r2.reach) * geo.unit * 0.42);
  const e1 = { x: r1.dir.x, y: -r1.dir.y }, e2 = { x: r2.dir.x, y: -r2.dir.y };
  el('path', {
    class: cls,
    d: `M${q.x + e1.x * s},${q.y + e1.y * s} L${q.x + (e1.x + e2.x) * s},${q.y + (e1.y + e2.y) * s} L${q.x + e2.x * s},${q.y + e2.y * s}`
  }, g);
}

/** Arrow marks on parallel lines: > on the first set, >> on the second, and so on. */
function drawParMarks(g) {
  model.par.forEach((grp, gi) => {
    const I0 = fig.info.get(grp[0]);
    if (!I0) return;
    const n = Math.min(gi + 1, 3), s = geo.m * 0.34, gap = geo.m * 0.42;
    grp.forEach(id => {
      const I = fig.info.get(id);
      if (!I || I.len * geo.unit < geo.m * 2.4) return;
      const u = dot(I.u, I0.u) >= 0 ? I.u : mul(I.u, -1);
      const e = { x: u.x, y: -u.y }, nrm = { x: -e.y, y: e.x };
      // At the middle, or beside a point or a crossing that is there.
      const busy = fig.vertices.map(px), clear = t => { const c = px(pointAt(I, t)); return busy.every(b => dist(b, c) > geo.m * 2.6); };
      const m = px(pointAt(I, [0.5, 0.38, 0.62, 0.28, 0.72, 0.18, 0.82].find(clear) || 0.5));
      for (let k = 0; k < n; k++) {
        const o = (k - (n - 1) / 2) * gap, tip = { x: m.x + e.x * (o + s / 2), y: m.y + e.y * (o + s / 2) };
        el('path', {
          class: 'par-mark', c: colorOf(I.L.color),
          d: `M${tip.x - e.x * s + nrm.x * s},${tip.y - e.y * s + nrm.y * s} L${tip.x},${tip.y} L${tip.x - e.x * s - nrm.x * s},${tip.y - e.y * s - nrm.y * s}`
        }, g);
      }
    });
  });
}

/** How big an angle's arc is: in proportion to its arms, within limits. */
const arcRadius = (r1, r2) => clamp(Math.min(r1.reach, r2.reach) * geo.unit * 0.42, geo.m * 1.2, geo.m * 1.9);

const isRight = th => Math.abs(th - Math.PI / 2) < RIGHT_EPS;

/** The mark of an angle at a corner: a shaded wedge with n arcs, or a square for 90°. */
function angleArc(g, v, r1, r2, cls, n = 1) {
  const q = px(v), R = arcRadius(r1, r2);
  if (isRight(angGap(r1.ang, r2.ang))) {
    const s = R * 0.62, e1 = { x: r1.dir.x, y: -r1.dir.y }, e2 = { x: r2.dir.x, y: -r2.dir.y };
    el('path', { class: cls + ' is-square', d: `M${q.x},${q.y} L${q.x + e1.x * s},${q.y + e1.y * s} L${q.x + (e1.x + e2.x) * s},${q.y + (e1.y + e2.y) * s} L${q.x + e2.x * s},${q.y + e2.y * s} Z` }, g);
    return;
  }
  const flag = normAng(r2.ang - r1.ang) > 0 ? 0 : 1;
  const arc = r => `${q.x + r * Math.cos(r1.ang)},${q.y - r * Math.sin(r1.ang)} A${r},${r} 0 0 ${flag} ${q.x + r * Math.cos(r2.ang)},${q.y - r * Math.sin(r2.ang)}`;
  el('path', { class: cls, d: `M${q.x},${q.y} L${arc(R)} Z` }, g);
  for (let k = 1; k < n; k++) el('path', { class: 'ang-line', d: `M${arc(R - k * geo.m * 0.32)}` }, g);
}

/** Equal angles are marked alike: one arc for the first size measured, two for the second, three after that. */
function arcCounts() {
  const sizes = [], out = new Map();
  model.measures.forEach(m => {
    const mi = m.kind === 'ang' && measureInfo(m);
    if (!mi || isRight(mi.th)) return;
    let i = sizes.findIndex(t => Math.abs(t - mi.th) < 1e-6);
    if (i < 0) i = sizes.push(mi.th) - 1;
    out.set(m.id, Math.min(i + 1, 3));
  });
  return out;
}

/** The measure that is pointed at, or was clicked. */
function litMeasure() {
  const o = ui.hoverOpt, id = o && o.t === 'm' ? o.id : ui.hl;
  return id === null ? null : model.measures.find(m => m.id === id) || null;
}

function drawAngleMeasures(g) {
  const lit = litMeasure(), n = arcCounts();
  model.measures.forEach(m => {
    const mi = m.kind === 'ang' && measureInfo(m);
    if (mi) angleArc(g, mi.v, mi.r1, mi.r2, 'ang-arc' + (m === lit ? ' is-hl' : ''), n.get(m.id));
  });
}

/** While measuring angles: the angle under the pointer, or the option being hovered. */
function drawAngleHover(g) {
  if (ui.mode !== 'mang') return;
  let a = ui.hover && ui.hover.kind === 'ang' ? ui.hover.a : null;
  if (ui.hoverOpt && ui.hoverOpt.t === 'a') a = allAngles().find(x => x.key === ui.hoverOpt.id) || a;
  if (a) angleArc(g, a.v, a.r1, a.r2, 'ang-arc is-preview');
}

function drawPivot(g) {
  const P = dotById(drag.piv), D0 = dotById(drag.d);
  if (!P || !D0) return;
  const q = px(P), r = dist(P, D0) * geo.unit;
  el('circle', { class: 'turn-path', cx: q.x, cy: q.y, r }, g);
  el('circle', { class: 'pivot-ring', cx: q.x, cy: q.y, r: geo.dot * 2.1 }, g);
}

function drawPreview(g, top) {
  const pv = ui.preview;
  if (!pv || pv.error) return;
  const c = colorOf(ui.color), a = px(pv.A), b = px(pv.B);
  el('line', { class: 'ln is-preview', c, x1: a.x, y1: a.y, x2: b.x, y2: b.y }, g);
  const ghost = (P, letter, rays) => {
    const q = px(P);
    el('circle', { class: 'dot is-ghost', cx: q.x, cy: q.y, r: geo.dot }, top);
    const lp = labelSpot(q, rays);
    el('text', { class: 'dot-label is-ghost', x: lp.x, y: lp.y, text: letter }, top);
  };
  const ray = (from, to) => ({ ang: angOf(sub(to, from)) });
  if (pv.kind === 'new') {
    const [la, lb] = freeLetters(2);
    ghost(pv.A, la, [ray(pv.A, pv.B)]);
    ghost(pv.B, lb, [ray(pv.B, pv.A)]);
  } else if (pv.kind === 'perp') {
    const I = fig.info.get(pv.line);
    // The foot can land past an end: the line is shown continuing to it.
    if (pv.t < I.t0 - 1e-9 || pv.t > I.t1 + 1e-9) {
      const from = px(pv.t < 0 ? (I.t0 < 0 ? pointAt(I, I.t0) : I.A) : (I.t1 > 1 ? pointAt(I, I.t1) : I.B));
      el('line', { class: 'ln-ext', c: colorOf(I.L.color), x1: from.x, y1: from.y, x2: b.x, y2: b.y }, g);
    }
    const toQ = unitV(sub(pv.A, pv.B));
    const rays = [{ ang: angOf(toQ), dir: toQ, reach: dist(pv.A, pv.B) }, { ang: angOf(I.u), dir: I.u, reach: 1 }, { ang: angOf(mul(I.u, -1)), dir: mul(I.u, -1), reach: 1 }];
    // The right-angle mark goes on the side where the line is (toward its middle).
    squareMark(g, { x: pv.B.x, y: pv.B.y }, rays[0], pv.t <= 0.5 ? rays[1] : rays[2], 'ra-mark');
    if (!pv.existing) ghost(pv.B, pv.foot, rays);
  }
}

/* ------------------------------------------------------------
   12. The measures on the figure
   Only the number: "60°" inside its angle, "10" beside its line.
   The full name is in the list, which also lights it up and removes
   it, so these are plain labels and never catch a click meant for a line. Each number goes in the first spot
   that is clear of every line, point, letter and other number.
   ------------------------------------------------------------ */

const tagEls = new Map();

/** Does the segment ab (pixels) pass through the box? (Liang–Barsky) */
function segHitsBox(a, b, x0, y0, x1, y1) {
  let t0 = 0, t1 = 1;
  const dx = b.x - a.x, dy = b.y - a.y;
  const p = [-dx, dx, -dy, dy], q = [a.x - x0, x1 - a.x, a.y - y0, y1 - a.y];
  for (let i = 0; i < 4; i++) {
    if (Math.abs(p[i]) < 1e-12) { if (q[i] < 0) return false; continue; }
    const r = q[i] / p[i];
    if (p[i] < 0) { if (r > t1) return false; if (r > t0) t0 = r; } else { if (r < t0) return false; if (r < t1) t1 = r; }
  }
  return true;
}

function obstacles() {
  const segs = [];
  fig.info.forEach(I => segs.push([px(pointAt(I, I.t0)), px(pointAt(I, I.t1))]));
  const pts = model.dots.map(d => ({ ...px(d), r: geo.dot * 1.5 }));
  (fig.labels || []).forEach(l => pts.push({ x: l.x, y: l.y, r: geo.fs * 0.46 }));
  return { segs, pts };
}

function boxClear(c, w, h, obs, placed) {
  const m = geo.fs * 0.08, x0 = c.x - w / 2 - m, x1 = c.x + w / 2 + m, y0 = c.y - h / 2 - m, y1 = c.y + h / 2 + m;
  if (x0 < 2 || y0 < 2 || x1 > geo.W - 2 || y1 > geo.H - 2) return false;
  if (obs.segs.some(s => segHitsBox(s[0], s[1], x0, y0, x1, y1))) return false;
  if (obs.pts.some(p => { const dx = Math.max(x0 - p.x, 0, p.x - x1), dy = Math.max(y0 - p.y, 0, p.y - y1); return dx * dx + dy * dy < p.r * p.r; })) return false;
  return !placed.some(r => !(x1 < r.x0 || x0 > r.x1 || y1 < r.y0 || y0 > r.y1));
}

/** Beside a line: at its middle on the outside of its shape, then further along, then further out. */
function lengthSpots(I, w, h) {
  let n = { x: -I.u.y, y: I.u.x };
  const comp = reach(I.L.a, null, adjacency()).filter(id => id !== I.L.a && id !== I.L.b).map(dotById).filter(d => d && d.on !== I.L.id);
  if (comp.length) {
    const c = comp.reduce((s, d) => ({ x: s.x + d.x / comp.length, y: s.y + d.y / comp.length }), { x: 0, y: 0 });
    if (dot(n, sub(c, pointAt(I, 0.5))) > 0) n = mul(n, -1);
  } else if (n.y < -1e-9 || (Math.abs(n.y) <= 1e-9 && n.x > 0)) n = mul(n, -1);
  const sn = { x: n.x, y: -n.y };     // on screen
  const off = (w / 2) * Math.abs(sn.x) + (h / 2) * Math.abs(sn.y) + geo.m * 0.45;
  const out = [];
  [0, 1, 2].forEach(k => [0.5, 0.42, 0.58, 0.34, 0.66, 0.26, 0.74, 0.18, 0.82].forEach(t => {
    const q = px(pointAt(I, t));
    [1, -1].forEach(s => out.push({ x: q.x + sn.x * s * (off + k * geo.m), y: q.y + sn.y * s * (off + k * geo.m) }));
  }));
  return out;
}

/** Inside the angle, between its two arms, as near its arc as there is room; only then around the corner. */
function angleSpots(mi, w, h, obs) {
  const q = px(mi.v), R = arcRadius(mi.r1, mi.r2), half = mi.th / 2;
  const bis = mi.r1.ang + normAng(mi.r2.ang - mi.r1.ang) / 2;
  const inside = [], around = [], arcMid = { x: q.x + R * Math.cos(bis), y: q.y - R * Math.sin(bis) };
  const apart = c => obs.segs.some(s => segsCross(arcMid, c, s[0], s[1]));
  const between = (x, y) => Math.abs(normAng(Math.atan2(q.y - y, x - q.x) - bis)) < half;
  const at = (a, r) => {
    const c = Math.cos(a), s = Math.sin(a), e = Math.min(w / 2 / Math.max(Math.abs(c), 1e-6), h / 2 / Math.max(Math.abs(s), 1e-6));
    return { x: q.x + c * (r + e), y: q.y - s * (r + e) };
  };
  const far = Math.max(mi.r1.reach, mi.r2.reach) * geo.unit;
  for (let r = R + geo.m * 0.2; r < Math.max(far, R + geo.fs * 2); r += geo.m * 0.2) {
    [0, 0.1, -0.1, 0.2, -0.2, 0.3, -0.3, 0.4, -0.4, 0.5, -0.5, 0.6, -0.6, 0.7, -0.7, 0.8, -0.8, 0.9, -0.9].forEach(k => {
      const c = at(bis + k * half, r);
      if ([[-1, -1], [1, -1], [1, 1], [-1, 1]].every(([i, j]) => between(c.x + i * w / 2, c.y + j * h / 2)) && !apart(c)) inside.push({ ...c, cost: r + Math.abs(k) * geo.m * 1.2 });
    });
  }
  inside.sort((a, b) => a.cost - b.cost);
  for (let k = 0; k < 5; k++) {
    for (let i = 0; i <= 12; i++) (i ? [i, -i] : [0]).forEach(j => around.push({ ...at(bis + j * 15 * DEG, R + geo.m * (0.6 + k)), cost: k * 2 + Math.abs(j) }));
  }
  around.sort((a, b) => a.cost - b.cost);
  return [...inside, ...around];
}

function placeTags(gLead) {
  const obs = obstacles(), placed = [], lit = litMeasure(), keep = new Set();
  const list = model.measures.map(m => ({ m, mi: measureInfo(m) })).filter(x => x.mi);
  list.forEach(({ m, mi }) => {
    keep.add(m.id);
    let b = tagEls.get(m.id);
    if (!b) {
      b = document.createElement('span');
      b.dataset.mid = m.id;
      tagsEl.appendChild(b);
      tagEls.set(m.id, b);
    }
    b.className = 'm-tag' + (mi.kind === 'ang' ? ' is-ang' : '') + (m === lit ? ' is-hl' : '');
    if (mi.kind === 'len') b.style.setProperty('--c', colorOf(mi.I.L.color));
    if (b.textContent !== mi.num) b.textContent = mi.num;
  });
  tagEls.forEach((b, id) => { if (!keep.has(id)) { b.remove(); tagEls.delete(id); } });
  // The narrowest angles have the fewest spots, so they choose first. Lengths can go almost anywhere.
  list.sort((a, b) => (a.mi.kind === b.mi.kind ? (a.mi.th || 0) - (b.mi.th || 0) || a.m.id - b.m.id : a.mi.kind === 'ang' ? -1 : 1));
  list.forEach(({ m, mi }) => {
    const b = tagEls.get(m.id), w = b.offsetWidth, h = b.offsetHeight * 0.78;
    const spots = mi.kind === 'len' ? lengthSpots(mi.I, w, h) : angleSpots(mi, w, h, obs);
    const at = spots.find(c => boxClear(c, w, h, obs, placed)) || spots[0];
    placed.push({ x0: at.x - w / 2, x1: at.x + w / 2, y0: at.y - h / 2, y1: at.y + h / 2 });
    b.style.left = at.x + 'px';
    b.style.top = at.y + 'px';
    // A number that found no room inside its angle gets a thin line back to the arc.
    if (mi.kind === 'ang' && at.cost !== undefined) {
      const q = px(mi.v), R = arcRadius(mi.r1, mi.r2), mid = mi.r1.ang + normAng(mi.r2.ang - mi.r1.ang) / 2;
      const from = { x: q.x + R * Math.cos(mid), y: q.y - R * Math.sin(mid) };
      const dx = at.x - from.x, dy = at.y - from.y, len = Math.hypot(dx, dy) || 1;
      const edge = Math.min(w / 2 / (Math.abs(dx / len) || 1e-9), h / 2 / (Math.abs(dy / len) || 1e-9));
      if (len - edge > geo.m * 0.9) el('line', { class: 'tag-lead', x1: from.x, y1: from.y, x2: at.x - dx / len * edge, y2: at.y - dy / len * edge }, gLead);
    }
  });
}

function removeMeasure(id) {
  if (!model.measures.some(m => m.id === id)) return;
  pushHistory();
  model.measures = model.measures.filter(m => m.id !== id);
  cleanup();
  renderAll();
}

function toggleLen(lineId) {
  pushHistory();
  const i = model.measures.findIndex(m => m.kind === 'len' && m.line === lineId);
  if (i >= 0) model.measures.splice(i, 1);
  else model.measures.push({ id: model.seq++, kind: 'len', line: lineId });
  measured(i < 0);
}

function toggleAng(a) {
  pushHistory();
  const i = model.measures.findIndex(m => m.kind === 'ang' && m.v === a.v.key && [a.r1.key, a.r2.key].every(k => m.r.includes(k)));
  if (i >= 0) model.measures.splice(i, 1);
  else {
    if (a.v.kind === 'cross' && !model.cross[a.v.ck]) model.cross[a.v.ck] = a.v.letter;
    model.measures.push({ id: model.seq++, kind: 'ang', v: a.v.key, r: [a.r1.key, a.r2.key] });
  }
  measured(i < 0);
}

function measured(added) {
  ui.hl = null;
  cleanup();
  renderAll();
  const m = model.measures[model.measures.length - 1], mi = added && m && measureInfo(m);
  say(mi ? mi.label : 'Measure removed.');
}

const isMeasuredLen = id => model.measures.some(m => m.kind === 'len' && m.line === id);
const isMeasuredAng = a => model.measures.some(m => m.kind === 'ang' && m.v === a.v.key && [a.r1.key, a.r2.key].every(k => m.r.includes(k)));

/** The angle whose opening holds a click near its corner (the smallest, when several do). */
function angleAtPoint(p) {
  const R = Math.max(geo.m * 3.4, geo.unit * 1.6);
  let best = null, bestD = Infinity;
  fig.vertices.forEach(v => {
    const q = px(v), d = Math.hypot(p.x - q.x, p.y - q.y);
    if (d > R || d >= bestD || d < 2) return;
    const phi = Math.atan2(q.y - p.y, p.x - q.x);
    let pick = null;
    anglesAt(v).forEach(a => {
      const span = normAng(a.r2.ang - a.r1.ang), at = normAng(phi - a.r1.ang);
      const inside = span > 0 ? at >= 0 && at <= span : at <= 0 && at >= span;
      if (inside && (!pick || a.th < pick.th)) pick = a;
    });
    if (pick) { best = pick; bestD = d; }
  });
  return best;
}

/* ------------------------------------------------------------
   13. Pointer: hover, click, move, turn, snap
   ------------------------------------------------------------ */

function hitTest(p, type) {
  if (!fig) return null;
  const big = type && type !== 'mouse' ? 1.35 : 1;
  let best = null, bd = geo.hitR * big;
  model.dots.forEach(dt => {
    const q = px(dt), d = Math.hypot(q.x - p.x, q.y - p.y);
    if (d <= bd) { bd = d; best = dt; }
  });
  if (best) return { kind: 'dot', dot: best };
  // Connect: a line's midpoint (one that can't be picked lets the click go to the line).
  if (ui.mode === 'connect') {
    let bm = null;
    bd = geo.hitR * 0.8 * big;
    freeMids().forEach(L => {
      if (dimmed('mp', L.id)) return;
      const q = px(midOf(L)), d = Math.hypot(q.x - p.x, q.y - p.y);
      if (d <= bd) { bd = d; bm = L; }
    });
    if (bm) return { kind: 'mid', line: bm };
  }
  let bl = null;
  bd = geo.tol * big;
  model.lines.forEach(L => {
    const I = fig.info.get(L.id), d = pxSegDist(p, px(I.A), px(I.B));
    if (d <= bd) { bd = d; bl = L; }
  });
  return bl ? { kind: 'line', line: bl } : null;
}

function setCursor(name) {
  svg.classList.remove('cur-move', 'cur-rotate', 'cur-pick', 'cur-no', 'is-dragging');
  if (name) svg.classList.add(name);
}

function showTip(p, html) {
  if (!html || !p) { tipEl.hidden = true; return; }
  tipEl.innerHTML = html;
  tipEl.hidden = false;
  tipEl.style.left = p.x + 'px';
  tipEl.style.top = p.y + 'px';
  tipEl.classList.toggle('flip', p.x > geo.W * 0.6);
}

function sameHover(a, b) {
  if (!a || !b) return a === b;
  return a.kind === b.kind && a.id === b.id && a.line === b.line && a.key === b.key;
}

/** Point at something: only the lights change, so nothing on the canvas moves. */
function setHover(h) {
  if (sameHover(ui.hover, h)) return;
  ui.hover = h;
  renderCanvas();
}

function setHoverOpt(o) {
  const a = ui.hoverOpt;
  if ((!a && !o) || (a && o && a.t === o.t && a.id === o.id)) return;
  ui.hoverOpt = o;
  renderCanvas();
}

function onHover(p, type) {
  let h = null, tip = '', cursor = '';
  const mode = ui.mode;
  if (mode === 'mang') {
    const a = angleAtPoint(p);
    if (a) { h = { kind: 'ang', key: a.key, a }; cursor = 'cur-pick'; tip = `<b>${esc(a.name)}</b> · click to ${isMeasuredAng(a) ? 'remove its measure' : 'measure it'}`; }
  } else {
    const hit = hitTest(p, type);
    if (hit) {
      const L = hit.kind === 'dot' ? lineFor(hit.dot, p) : hit.line;
      const isEnd = hit.kind === 'dot' && (L.a === hit.dot.id || L.b === hit.dot.id);
      h = hit.kind === 'dot' ? { kind: 'dot', id: hit.dot.id, line: L.id } : { kind: hit.kind, id: L.id };
      if (mode === 'connect') {
        const item = hit.kind === 'dot' ? { t: 'd', id: hit.dot.id } : { t: hit.kind === 'mid' ? 'mp' : 'l', id: L.id };
        const why = whyNotPick(item), act = isPicked(item.t, item.id) ? 'unpick' : 'pick';
        cursor = why ? 'cur-no' : 'cur-pick';
        tip = why || (item.t === 'mp' ? `The midpoint of ${segHtml(L)} · click to ${act} it` : `Click to ${act}`);
      } else if (mode === 'parallel' || mode === 'mlen') {
        h = { kind: 'line', id: L.id };
        cursor = 'cur-pick';
        tip = mode === 'parallel' ? `Copy ${segHtml(L)}` : `${segHtml(L)} · click to ${isMeasuredLen(L.id) ? 'remove its measure' : 'measure it'}`;
      } else if (isEnd) {
        cursor = 'cur-rotate';
        const piv = otherEnd(L, hit.dot.id);
        const more = reach(hit.dot.id, piv, adjacency()).some(id => id !== hit.dot.id && dotById(id).on !== L.id);
        tip = `Drag to turn ${segHtml(L)}${more ? ', and what is joined to it,' : ''} about ${esc(letterOf(piv))}`;
      } else {
        cursor = 'cur-move';
        tip = `Drag to move ${isShape(L) ? 'the shape' : segHtml(L)}`;
      }
    }
  }
  setCursor(cursor);
  showTip(p, tip);
  setHover(h);
}

svg.addEventListener('pointerdown', ev => {
  if (!geo || ev.button !== 0 || drag) return;
  if (ui.note) { ui.note = ''; renderNote(); }
  const p = eventPx(ev), hit = hitTest(p, ev.pointerType);
  press = { id: ev.pointerId, p, hit, line: hit && hit.kind === 'dot' ? lineFor(hit.dot, p) : null };
  try { svg.setPointerCapture(ev.pointerId); } catch (e) { /* pointer already gone */ }
  ev.preventDefault();
});

svg.addEventListener('pointermove', ev => {
  if (!geo) return;
  const p = eventPx(ev);
  if (drag) { if (ev.pointerId === drag.id) dragTo(p); return; }
  if (press && ev.pointerId === press.id) {
    if (Math.hypot(p.x - press.p.x, p.y - press.p.y) > 6) {
      const pr = press;
      press = null;
      if (pr.hit) { startDrag(pr); dragTo(p); }
    }
    return;
  }
  if (ev.pointerType === 'mouse') onHover(p, 'mouse');
});

function endPress(ev) {
  if (drag && ev.pointerId === drag.id) {
    endDrag();
    if (ev.pointerType === 'mouse' && ev.type === 'pointerup') onHover(eventPx(ev), 'mouse');
    return;
  }
  if (press && ev.pointerId === press.id) {
    const pr = press;
    press = null;
    if (ev.type === 'pointerup') onClick(pr);
  }
}

svg.addEventListener('pointerup', endPress);
svg.addEventListener('pointercancel', endPress);
svg.addEventListener('pointerleave', () => {
  if (drag || press) return;
  showTip(null);
  setCursor('');
  setHover(null);
});

/* A right-click, or a long press, does what a click does. */
svg.addEventListener('contextmenu', ev => {
  ev.preventDefault();
  if (ev.pointerType === 'touch' || drag || ui.mode) return;
  const p = eventPx(ev), hit = hitTest(p, 'mouse');
  if (hit) pickLineAt(hit.kind === 'dot' ? lineFor(hit.dot, p) : hit.line, p);
});

function onClick(pr) {
  const hit = pr.hit, line = hit ? (hit.kind === 'dot' ? pr.line : hit.line) : null;
  switch (ui.mode) {
    case 'connect':
      if (hit) connectPick(hit.kind === 'dot' ? { t: 'd', id: hit.dot.id } : { t: hit.kind === 'mid' ? 'mp' : 'l', id: line.id });
      return;
    case 'parallel':
      if (line) copyLine(line.id);
      return;
    case 'mlen':
      if (line) toggleLen(line.id); else setErr('Click a line.');
      return;
    case 'mang': {
      const a = angleAtPoint(pr.p);
      if (a) toggleAng(a); else setErr('Click inside an angle, close to its corner.');
      return;
    }
    case 'length':
      return;
    default:
      if (line) pickLineAt(line, pr.p); else { ui.pick = null; ui.hl = null; renderAll(); }
  }
}

/** Open a line's options in the panel. The end nearer the click is the one that moves when its length changes. */
function pickLineAt(L, p) {
  const w = toWorld(p);
  openLine(L.id, dist(dotById(L.a), w) <= dist(dotById(L.b), w) ? L.a : L.b);
}

function openLine(id, end) {
  ui.pick = { line: id, end };
  ui.hl = null;
  ui.err = '';
  ui.note = '';
  showTip(null);
  renderAll();
  say(`${segHtml(lineById(id))} chosen. Its options are in the panel.`);
}

/* --- moving and turning --- */

function startDrag(pr) {
  pushHistory();
  showTip(null);
  const adj = adjacency();
  const save = ids => new Map(ids.map(id => { const d = dotById(id); return [id, { x: d.x, y: d.y }]; }));
  const D0 = pr.hit.kind === 'dot' ? pr.hit.dot : null;
  if (D0 && (pr.line.a === D0.id || pr.line.b === D0.id)) {
    const L = pr.line, P = dotById(otherEnd(L, D0.id));
    const S = reach(D0.id, P.id, adj);
    const links = S.reduce((n, id) => n + (adj.get(id) || []).filter(x => x === P.id).length, 0);
    drag = { type: 'rotate', line: L.id, d: D0.id, piv: P.id, S, start: save(S), links, all: save(model.dots.map(d => d.id)), swung: null };
  } else {
    // The middle of a line, or a midpoint on it: move the line and what is joined to it.
    const L = D0 ? pr.line : pr.hit.line, S = reach(L.a, null, adj);
    // The end nearer the pointer comes first: it is the one that joins when both could.
    const w0 = toWorld(pr.p);
    S.sort((a, b) => dist(dotById(a), w0) - dist(dotById(b), w0));
    drag = { type: 'move', line: L.id, S, start: save(S), w0, loose: isLoose(L, [L.a, L.b]) };
  }
  drag.id = pr.id;
  drag.snap = null;
  setCursor('is-dragging');
  ui.hover = null;
}

function dragTo(p) {
  const w = toWorld(p);
  if (drag.type === 'move') moveTo(w); else turnTo(w);
  renderCanvas();
}

/** A line joined to nothing at these ends. Laid exactly on an equal line it would become part of it, and a stick would be gone. */
const isLoose = (L, ends) => ends.every(id => linesAt(id).length === 1);

/** Would joining these pairs of points lay one line exactly on another? */
function wouldDouble(pairs) {
  const to = new Map(pairs), at = id => (to.has(id) ? to.get(id) : id), seen = new Set();
  return model.lines.some(L => {
    const k = crossKey(at(L.a), at(L.b));
    return seen.has(k) || !seen.add(k);
  });
}

/** Two equal lines joined at one end and lying on each other: turn the loose one a little, so both can be seen. */
function swingClear(lineId) {
  const L = lineById(lineId);
  if (!L) return false;
  for (const id of [L.a, L.b]) {
    const d = dotById(id), P = dotById(otherEnd(L, id));
    const under = model.lines.find(M => M.id !== L.id && (M.a === P.id || M.b === P.id) && dist(dotById(otherEnd(M, P.id)), d) < SAME_EPS);
    if (!under || !isLoose(L, [id])) continue;
    const S = reach(id, P.id, adjacency()), start = new Map(S.map(x => [x, { x: dotById(x).x, y: dotById(x).y }]));
    const th0 = Math.min(0.6, 1.5 / dist(d, P)), rest = model.lines.filter(M => M.id !== L.id);
    const room = th => { const q = rot(start.get(id), P, th); return Math.min(...rest.map(M => segDist(q, dotById(M.a), dotById(M.b)))); };
    const th = room(th0) >= room(-th0) - 1e-6 ? th0 : -th0;
    S.forEach(x => { const q = rot(start.get(x), P, th), s = dotById(x); s.x = q.x; s.y = q.y; });
    return true;
  }
  return false;
}

/** Every pair of a moving point and a still point that are now in the same place. */
function meetingPairs(inS) {
  const out = [];
  drag.S.forEach(id => {
    const m = dotById(id);
    model.dots.forEach(t => { if (!inS.has(t.id) && dist(m, t) < SAME_EPS) out.push([id, t.id]); });
  });
  return out;
}

function moveTo(w) {
  let delta = sub(w, drag.w0);
  const inS = new Set(drag.S);
  drag.snap = null;
  // Snap: the moving point that comes nearest to a still point lands on it. A slide never changes a length.
  let best = null, bd = geo.snap;
  drag.S.forEach(id => {
    const q = px(add(drag.start.get(id), delta));
    model.dots.forEach(t => {
      if (inS.has(t.id)) return;
      const tq = px(t), d = Math.hypot(tq.x - q.x, tq.y - q.y);
      if (d < bd - 0.01) { bd = d; best = { m: id, t: t.id }; }
    });
  });
  if (best) delta = sub(dotById(best.t), drag.start.get(best.m));
  drag.S.forEach(id => { const s = drag.start.get(id), d = dotById(id); d.x = s.x + delta.x; d.y = s.y + delta.y; });
  if (!best) return;
  const pairs = meetingPairs(inS);
  drag.snap = { kind: 'dot', t: best.t, pairs: drag.loose && wouldDouble(pairs) ? [[best.m, best.t]] : pairs };
}

function turnTo(w) {
  // A line that swung to meet this one goes back first.
  if (drag.swung) {
    drag.swung.forEach(id => { const s = drag.all.get(id), d = dotById(id); d.x = s.x; d.y = s.y; });
    drag.swung = null;
    fig = derive();
  }
  const P = dotById(drag.piv), D0 = drag.start.get(drag.d);
  const base = angOf(sub(D0, P));
  let th = angOf(sub(w, P)) - base;
  const cand = turnSnap(th, P, D0, base);
  drag.snap = cand;
  th = cand ? cand.th : wholeDegrees(th, base, P);
  let shift = null;
  if (cand && cand.kind === 'perpFoot') shift = sub(cand.F, rot(D0, P, th));
  drag.S.forEach(id => {
    let q = rot(drag.start.get(id), P, th);
    if (shift) q = add(q, shift);
    const d = dotById(id);
    d.x = q.x;
    d.y = q.y;
  });
  if (cand && cand.kind === 'meet') {
    const Q = dotById(cand.piv);
    cand.S.forEach(id => { const q = rot(drag.all.get(id), Q, cand.turn), d = dotById(id); d.x = q.x; d.y = q.y; });
    drag.swung = cand.S;
  }
}

/** Turn in whole degrees, counted from a line at the pivot, or from the nearest other line. */
function wholeDegrees(th, base, P) {
  const inS = new Set(drag.S), D = rot(drag.start.get(drag.d), P, th);
  let from = 0, best = Infinity;
  model.lines.forEach(L => {
    if (L.id === drag.line || inS.has(L.a) || inS.has(L.b)) return;
    const I = fig.info.get(L.id), at = L.a === drag.piv || L.b === drag.piv || P.on === L.id;
    const d = at ? -1 : segSegDist(P, D, I.A, I.B);
    if (d < best - 1e-9) { best = d; from = angOf(I.u); }
  });
  const deg = (base + th - from) / DEG;
  return th + (Math.round(deg) - deg) * DEG;
}

/**
 * The end comes close to another line's end that is not quite as far from the
 * pivot: that line can swing about its own other end until the two meet, and no
 * length changes. This is how sticks of 4, 5 and 7 close into a triangle.
 */
function meetSnap(th, P) {
  if (drag.links !== 1) return null;
  const inS = new Set(drag.S), adj = adjacency(), d0 = drag.start.get(drag.d), r = dist(d0, P), at = rot(d0, P, th);
  let best = null, bd = closeBy();
  model.lines.forEach(L => [L.a, L.b].forEach(tid => {
    const t = dotById(tid), Q = dotById(otherEnd(L, tid)), d = dist(at, t);
    if (inS.has(tid) || inS.has(Q.id) || tid === drag.piv || Q.id === drag.piv || d >= bd) return;
    const S = reach(tid, Q.id, adj);
    if (S.includes(drag.piv) || S.some(id => inS.has(id)) || S.some(id => id !== tid && dotById(id).on !== L.id && adj.get(id).includes(Q.id))) return;
    // Where the two circles cross: the pivot's, and the other line's about Q.
    const R = dist(t, Q), c = sub(Q, P), D = Math.hypot(c.x, c.y);
    if (D < 1e-6) return;
    const a = (r * r - R * R + D * D) / (2 * D), h2 = r * r - a * a;
    if (h2 < 0) return;
    const u = mul(c, 1 / D), h = Math.sqrt(h2), foot = add(P, mul(u, a));
    const X = [h, -h].map(k => add(foot, { x: -u.y * k, y: u.x * k })).sort((p, q) => dist(p, t) - dist(q, t))[0];
    if (dist(X, t) > 2.5 * bd || dist(X, at) > 2.5 * bd) return;
    bd = d;
    best = {
      kind: 'meet', m: drag.d, t: tid, piv: Q.id, line: L.id, S,
      th: normAng(angOf(sub(X, P)) - angOf(sub(d0, P))),
      turn: normAng(angOf(sub(X, Q)) - angOf(sub(t, Q)))
    };
  }));
  return best;
}

/**
 * Snaps while turning, strongest first:
 *   dot       a moving point lands on a point just as far from the pivot (no length changes)
 *   meet      the end and another line's end can both turn to the same spot (no length changes)
 *   perpAt    the line makes a right angle with a line through the pivot
 *   perpFoot  the end comes to a line nearly at a right angle: it lands on it (the length changes)
 *   par       the line comes close to a nearly parallel line: it turns parallel
 *   straight  the line nearly continues a line that ends at the pivot: it makes a straight line
 */
function turnSnap(th, P, D0, base) {
  const inS = new Set(drag.S), loose = isLoose(lineById(drag.line), [drag.d]);
  let best = null, bd = geo.snap;
  drag.S.forEach(id => {
    const s0 = drag.start.get(id), r = dist(s0, P);
    if (r < 1e-9) return;
    const q = px(rot(s0, P, th));
    model.dots.forEach(t => {
      if (inS.has(t.id) || t.id === drag.piv || Math.abs(dist(t, P) - r) > SAME_EPS) return;
      if (loose && joined(drag.piv, t.id)) return;     // an equal line is there: they would become one
      const tq = px(t), d = Math.hypot(tq.x - q.x, tq.y - q.y);
      if (d < bd) { bd = d; best = { kind: 'dot', m: id, t: t.id, th: normAng(angOf(sub(t, P)) - angOf(sub(s0, P))) }; }
    });
  });
  if (best) return best;
  const meet = meetSnap(th, P);
  if (meet) return meet;

  const u = { x: Math.cos(base + th), y: Math.sin(base + th) };
  const Dq = rot(D0, P, th);
  const others = model.lines.filter(L => L.id !== drag.line && !inS.has(L.a) && !inS.has(L.b));
  const pivotOn = L => L.a === drag.piv || L.b === drag.piv || P.on === L.id;
  const fit = target => normAng(angOf(target) - base);

  let perp = null, dev = PERP_TOL;
  others.forEach(L => {
    const I = fig.info.get(L.id), off = Math.PI / 2 - Math.acos(Math.min(1, Math.abs(dot(u, I.u))));
    if (off >= dev) return;
    if (pivotOn(L)) {
      const n = { x: -I.u.y, y: I.u.x };
      perp = { kind: 'perpAt', line: L.id, th: fit(dot(n, u) >= 0 ? n : mul(n, -1)) };
      dev = off;
      return;
    }
    if (drag.links !== 1) return;     // the turning part is a closed shape: its lengths can't change
    // The turning line points at L; its end has to be near L: just short of it, or a little past it.
    const den = cross(u, I.u);
    if (Math.abs(den) < 1e-9) return;
    const s = cross(sub(I.A, P), I.u) / den, r = dist(D0, P);
    if (s < 0.25 || Math.abs(s - r) > Math.max(geo.snap / geo.unit, Math.min(1.5, 0.4 * r))) return;
    const F = proj(P, I.A, I.B);
    if (F.t < I.t0 - 1e-9 || F.t > I.t1 + 1e-9 || dist(F, P) < 0.25) return;
    perp = { kind: 'perpFoot', line: L.id, F: { x: F.x, y: F.y }, th: fit(sub(F, P)) };
    dev = off;
  });
  if (perp) return perp;

  let par = null, pdev = PAR_TOL;
  others.forEach(L => {
    const I = fig.info.get(L.id), off = Math.acos(Math.min(1, Math.abs(dot(u, I.u))));
    if (off >= pdev) return;
    if (pivotOn(L)) {
      if (P.on === L.id) return;   // along the line it sits on: it would lie on top of it
      const away = unitV(sub(P, dotById(otherEnd(L, drag.piv))));
      if (dot(away, u) <= 0) return;
      par = { kind: 'straight', line: L.id, th: fit(away) };
    } else {
      if (segSegDist(P, Dq, I.A, I.B) > PAR_NEAR) return;
      par = { kind: 'par', line: L.id, th: fit(dot(u, I.u) >= 0 ? I.u : mul(I.u, -1)) };
    }
    pdev = off;
  });
  return par;
}

/** What a held snap says. */
function snapHtml() {
  const s = drag.snap, L = lineById(drag.line), T = s.line && lineById(s.line);
  const joins = pairs => pairs.map(([a, b]) => `<b>${esc(letterOf(Math.max(a, b)))}</b> joins <b>${esc(letterOf(Math.min(a, b)))}</b>`).join(' · ');
  switch (s.kind) {
    case 'dot': return joins(drag.type === 'move' ? s.pairs : [[s.m, s.t]]);
    case 'meet': return joins([[s.m, s.t]]) + ` · ${segHtml(T)} turns to meet it`;
    case 'perpFoot': return `${segHtml(L)} ⊥ ${segHtml(T)} · its length becomes ${lenStr(fig.info.get(L.id).len)}`;
    case 'perpAt': return `${segHtml(L)} ⊥ ${segHtml(T)} · a right angle at <b>${esc(letterOf(drag.piv))}</b>`;
    case 'par': return `${segHtml(L)} ∥ ${segHtml(T)}`;
    default: return `${segHtml(L)} and ${segHtml(T)} make a straight line`;
  }
}

/** The message on the canvas: a held snap, then what just happened, then a figure that doesn't fit. */
function renderNote() {
  let html = '';
  if (drag) html = drag.snap ? snapHtml() : '';
  else if (ui.note) html = ui.note;
  else if (!ui.mode && !fits(ui.view)) html = 'Part of the figure is off the canvas.';
  if (noteEl._html !== html) { noteEl._html = html; noteEl.innerHTML = html; }
  noteEl.hidden = !html;
}

function endDrag() {
  const dr = drag;
  drag = null;
  setCursor('');
  const s = dr.snap;
  let msg = '';
  if (s && (s.kind === 'dot' || s.kind === 'meet')) {
    const pairs = dr.type === 'move' ? s.pairs : [[s.m, s.t]];
    msg = pairs.map(([a, b]) => mergeDots(a, b)).filter(Boolean).map(r => `${esc(r.gone)} joined ${esc(r.kept)}`).join(', ');
  } else if (s && s.kind === 'perpFoot') {
    const dt = dotById(dr.d), L = lineById(s.line);
    const there = [L.a, L.b, ...model.dots.filter(d => d.on === L.id).map(d => d.id)].find(id => id !== dt.id && dist(dotById(id), dt) < SAME_EPS);
    if (there) mergeDots(dt.id, there); else dt.on = L.id;
    msg = `${segHtml(lineById(dr.line))} is perpendicular to ${segHtml(L)}`;
  } else if (s && s.kind === 'par') {
    addParallel(dr.line, s.line);
    msg = `${segHtml(lineById(dr.line))} is parallel to ${segHtml(lineById(s.line))}`;
  }
  cleanup();
  const swung = swingClear(dr.line);
  if (swung) {
    cleanup();
    if (s && s.kind === 'par') msg = '';   // it has turned since
  }
  ui.note = swung ? `${segHtml(lineById(dr.line))} turned a little, so both lines can be seen.` : s ? '' : closeButApart(dr);
  renderAll();
  say([msg, ui.note].filter(Boolean).join('. '));
}

/** How near two ends have to be, in units, to meet or to get the "close but not joined" message: ends that can meet never get it. */
const closeBy = () => geo.snap * 1.3 / geo.unit;

/** Two ends that look joined but aren't, after a turn. */
function closeButApart(dr) {
  if (dr.type !== 'rotate') return '';
  const inS = new Set(dr.S);
  let best = null, bd = closeBy();
  dr.S.forEach(id => {
    const m = dotById(id);
    model.dots.forEach(t => {
      if (!m || inS.has(t.id) || t.id === dr.piv || dist(m, t) < SAME_EPS || dist(m, t) >= bd) return;
      if (joined(dr.piv, t.id) && Math.abs(dist(t, dotById(dr.piv)) - dist(m, dotById(dr.piv))) < SAME_EPS) return;   // two equal lines from one point
      bd = dist(m, t);
      best = [m, t];
    });
  });
  if (!best) return '';
  const names = best.sort((a, b) => byLetter(a.letter, b.letter)).map(d => `<b>${esc(d.letter)}</b>`).join(' and ');
  return `${names} are close but not joined. ` + (reach(best[0].id, null, adjacency()).includes(best[1].id)
    ? 'To meet, a line would have to stretch or shrink.'
    : 'Drag the middle of a line to bring them together.');
}

function connectPick(item) {
  const i = ui.sel.findIndex(s => s.t === item.t && s.id === item.id);
  ui.err = '';
  if (i >= 0) ui.sel.splice(i, 1);
  else {
    const why = whyNotPick(item);
    if (why) { setErr(why); return; }
    ui.sel.push(item);
  }
  renderAll();
}

function copyLine(id) {
  ui.ref = id;
  ui.err = '';
  setLen(clamp(Math.round(fig.info.get(id).len) || 1, 1, maxLen()));
}

/* ------------------------------------------------------------
   14. The panel: an open form, a line's options, or the measures
   Everything opens here, beside the canvas, never on top of it.
   The panel is written again on every change; the control in use
   keeps the keyboard (each one has a data-key).
   ------------------------------------------------------------ */

const isError = html => `<p id="toolMsg" class="msg${ui.err ? ' is-error' : ''}" role="${ui.err ? 'alert' : 'status'}">${ui.err || html}</p>`;

function stepper(id, label, value, off = false) {
  const dis = off ? ' aria-disabled="true"' : '';
  return `<div class="field"><label class="form-label" for="${id}">${label}</label>
    <div class="stepper">
      <button class="btn btn-sm btn-icon" type="button" data-key="${id}-" data-step="-1" aria-label="Shorter"${dis}>−</button>
      <input class="num-input" id="${id}" data-key="${id}" type="text" inputmode="numeric" autocomplete="off" aria-describedby="toolMsg" value="${esc(value)}"${off ? ' readonly' : ''}>
      <button class="btn btn-sm btn-icon" type="button" data-key="${id}+" data-step="1" aria-label="Longer"${dis}>+</button>
    </div></div>`;
}

const chip = (kind, id, inner, on, off) =>
  `<button type="button" class="opt" data-kind="${kind}" data-key="${esc(kind + id)}" data-id="${esc(id)}" aria-pressed="${!!on}"${off ? ' aria-disabled="true"' : ''}>${inner}</button>`;

const lineChip = (L, on, off) => chip('l', L.id, `<span class="opt-sw" style="--c:${colorOf(L.color)}" aria-hidden="true"></span>${segHtml(L)}`, on, off);

const chips = (label, list) => (list.length ? `<div class="field"><span class="form-label">${label}</span><div class="opts" role="group" aria-label="${label}">${list.join('')}</div></div>` : '');

const linesSorted = () => model.lines.slice().sort((a, b) => byLetter(lineLetters(a)[0], lineLetters(b)[0]) || lineLetters(a).localeCompare(lineLetters(b)));
const dotsSorted = () => model.dots.slice().sort((a, b) => byLetter(a.letter, b.letter));

function makeActions() {
  const ready = ui.preview && !ui.preview.error && !ui.err;
  return `<div class="form-actions"><button class="btn btn-primary" type="submit" data-key="create" aria-disabled="${!ready}">Create line</button><button class="btn btn-ghost" type="button" data-key="cancel" data-act="cancel">Cancel</button></div>`;
}

const doneAction = '<div class="form-actions"><button class="btn btn-primary" type="button" data-key="cancel" data-act="cancel">Done</button></div>';

/** A new segment's name from two points (one may not exist yet). */
const segName = (A, B) => `<span class="seg">${esc([A.letter, B.letter].sort(byLetter).join(''))}</span>`;

const FORMS = {
  length: () => stepper('lenIn', 'Length', ui.lenText) + isError(`Whole units, 1 to ${maxLen()}`) + makeActions(),

  parallel: () => chips('Parallel to', linesSorted().map(L => lineChip(L, ui.ref === L.id))) +
    stepper('lenIn', 'Length', ui.lenText) + isError(`Whole units, 1 to ${maxLen()}`) + makeActions(),

  connect() {
    const slot = s => (!s ? '<span class="slot">?</span>'
      : s.t === 'd' ? `<span class="slot is-on">${esc(letterOf(s.id))}</span>`
      : s.t === 'mp' ? `<span class="slot is-on is-mid"><small>midpoint of</small>${segHtml(lineById(s.id))}</span>`
      : `<span class="slot is-on">${segHtml(lineById(s.id))}</span>`);
    const pv = ui.preview;
    let msg = '';
    if (pv && pv.error) ui.err = ui.err || pv.error;
    else if (pv && pv.kind === 'join') msg = `Makes ${segName(pv.A, pv.B)}.`;
    else if (pv && pv.kind === 'perp') {
      const I = fig.info.get(pv.line);
      msg = `Makes ${segName(pv.A, { letter: pv.foot })} ⊥ ${segHtml(I.L)}` + (pv.t < -1e-9 || pv.t > 1 + 1e-9 ? `, where ${segHtml(I.L)} continues as a dotted line.` : '.');
    }
    const mids = linesSorted().filter(L => !dotAtMid(L));
    return `<p class="lead">Click two dots, or a dot and a line.</p>
      <p class="slots">${slot(ui.sel[0])}<span>and</span>${slot(ui.sel[1])}</p>` + isError(msg) + makeActions() +
      chips('Dots', dotsSorted().map(d => chip('d', d.id, esc(d.letter), isPicked('d', d.id), dimmed('d', d.id)))) +
      chips('Lines', linesSorted().map(L => lineChip(L, isPicked('l', L.id), dimmed('l', L.id)))) +
      chips('Midpoint of', mids.map(L => chip('mp', L.id, `<span class="sr-only">Midpoint of </span><span class="opt-sw" style="--c:${colorOf(L.color)}" aria-hidden="true"></span>${segHtml(L)}`, isPicked('mp', L.id), dimmed('mp', L.id))));
  },

  mlen: () => '<p class="lead">Click a line, or press its name.</p>' + isError('') +
    chips('Lines', linesSorted().map(L => lineChip(L, isMeasuredLen(L.id)))) + doneAction,

  mang() {
    const groups = fig.vertices.map(v => ({ v, list: anglesAt(v) })).filter(g => g.list.length)
      .sort((a, b) => (a.v.kind === b.v.kind ? byLetter(a.v.letter, b.v.letter) : a.v.kind === 'dot' ? -1 : 1));
    return '<p class="lead">Click inside an angle, or press its name.</p>' + isError('') + doneAction +
      groups.map(({ v, list }) => chips(v.kind === 'dot' ? `At ${esc(v.letter)}` : `At ${esc(v.letter)}, where ${lineLetters(lineById(v.l1))} crosses ${lineLetters(lineById(v.l2))}`,
        list.sort((a, b) => a.name.localeCompare(b.name)).map(a => chip('a', a.key, esc(a.name), isMeasuredAng(a))))).join('');
  }
};

/** A clicked line: delete it, or change its length, color, letters, dotted parts or midpoint. */
function lineOptions() {
  const L = lineById(ui.pick.line), I = fig.info.get(L.id), plan = lengthPlan(L, ui.pick.end), name = segHtml(L);
  const ends = [['a', L.a], ['b', L.b]].sort((p, q) => byLetter(letterOf(p[1]), letterOf(q[1])));
  const free = freeLetters(LETTERS.length), M = dotAtMid(L);
  const letterBox = id => `<select class="letter-box" data-key="letter${id}" data-letter="${id}" aria-label="Letter of point ${esc(letterOf(id))}">` +
    LETTERS.filter(l => l === letterOf(id) || free.includes(l)).map(l => `<option${l === letterOf(id) ? ' selected' : ''}>${esc(l)}</option>`).join('') + '</select>';
  const act = (key, label, on) => `<button type="button" class="opt" data-key="${key}" data-act="${key}"${on === undefined ? '' : ` aria-pressed="${on}"`}>${label}</button>`;
  const cuts = ends.filter(([, id]) => linesAt(id).length > 1 || dotById(id).on);
  let mid = '';
  if (canAddMid(L)) mid = act('mid', 'Add midpoint');
  else if (M && isLone(M.id)) mid = act('unmid', `Remove midpoint ${esc(M.letter)}`);
  return `<div class="pick-head"><h2>Line ${name}</h2><button type="button" class="btn btn-ghost btn-sm" data-key="delete" data-act="delete">Delete ${name}</button><button type="button" class="btn btn-ghost btn-sm" data-key="close" data-act="close">Done</button></div>` +
    (plan
      ? stepper('pickLen', 'Length', ui.pickText === null ? String(round2(I.len)) : ui.pickText) + isError(`Whole units. <b>${esc(letterOf(plan.mover))}</b> moves.`)
      : isError('Its length is fixed: both ends are in a closed shape.')) +
    `<div class="field"><span class="form-label">Color</span><div class="swatches" role="group" aria-label="Color">` + COLORS.map((_, i) =>
      `<button type="button" class="swatch" data-color="${i}" data-key="color${i}" style="--c:${colorOf(i)}" aria-pressed="${i === L.color}" aria-label="${COLOR_NAMES[i]}"></button>`).join('') + '</div></div>' +
    `<div class="field"><span class="form-label">Letters</span><div class="opts">${ends.map(([, id]) => letterBox(id)).join('')}${M && M.on === L.id ? letterBox(M.id) : ''}</div></div>` +
    `<div class="field"><span class="form-label">Dotted line past</span><div class="opts" role="group" aria-label="Continue as a dotted line past">${ends.map(([k, id]) => act('ext-' + k, esc(letterOf(id)), L.ext[k])).join('')}</div></div>` +
    `<div class="opts">${mid}${cuts.map(([, id]) => act('open-' + id, `Take apart at ${esc(letterOf(id))}`)).join('')}</div>`;
}

/** Nothing open: the measures, newest first and largest, or how to move a line. */
function measureList() {
  const lit = litMeasure(), items = model.measures.map(m => ({ m, mi: measureInfo(m) })).filter(x => x.mi).reverse();
  if (items.length) {
    return '<ul class="m-list" aria-label="Measures">' + items.map(({ m, mi }) =>
      `<li class="${m === lit ? 'is-hl' : ''}" data-mid="${m.id}"><span>${esc(mi.text)}</span><button type="button" class="m-x" data-key="m${m.id}" data-act="unmeasure" aria-label="Remove ${esc(mi.name)}">×</button></li>`).join('') + '</ul>';
  }
  return model.lines.length ? '<p class="say">Drag the middle of a line to move it. Drag an end to turn it. Click it to change or delete it.</p>' : '';
}

let painted = null;
function renderSide() {
  const html = ui.mode ? `<form id="toolForm" class="lc-form" novalidate>${FORMS[ui.mode]()}</form>`
    : ui.pick ? `<div class="lc-form">${lineOptions()}</div>` : measureList();
  if (html === painted) return;
  const f = side.contains(document.activeElement) ? document.activeElement : null, key = f && f.dataset.key;
  const caret = f && f.tagName === 'INPUT' ? f.selectionStart : null;
  painted = html;
  side.innerHTML = html;
  if (!key) return;
  const again = side.querySelector(`[data-key="${CSS.escape(key)}"]`);
  if (!again) { svg.focus({ preventScroll: true }); return; }
  again.focus({ preventScroll: true });
  if (caret !== null) again.setSelectionRange(caret, caret);
}

function setErr(html) {
  ui.err = html;
  renderSide();
}

/** Why a button can't be used yet ('' when it can). */
function whyNot(tool) {
  const n = model.lines.length;
  switch (tool) {
    case 'connect': return n >= 2 ? '' : 'Connect needs two lines. Make them By length first.';
    case 'parallel': return n ? '' : 'Parallel needs a line to copy. Make one By length first.';
    case 'mlen': return n ? '' : 'There is no line to measure yet.';
    case 'mang': return n && allAngles().length ? '' : 'There is no angle yet. Join two lines at an end, or cross them.';
    default: return '';
  }
}

function openTool(mode) {
  if (ui.mode === mode) { closeTool(); return; }
  const why = whyNot(mode);
  if (why) { ui.note = why; renderNote(); say(why); return; }
  Object.assign(ui, { mode, sel: [], pick: null, hover: null, hoverOpt: null, hl: null, note: '', err: '' });
  ui.color = leastUsedColor();
  if (mode === 'parallel') {
    ui.ref = model.lines.reduce((a, b) => (b.id > a.id ? b : a)).id;
    ui.len = clamp(Math.round(fig.info.get(ui.ref).len) || 1, 1, maxLen());
  }
  ui.len = clamp(ui.len, 1, maxLen());
  ui.lenText = String(ui.len);
  renderAll();
  // With a mouse or a keyboard, typing can start at once. (On a tablet that would open the on-screen keyboard.)
  const box = $('lenIn'), first = box && matchMedia('(pointer: fine)').matches ? box : side.querySelector('.opt:not([aria-disabled="true"]), button');
  if (first) { first.focus({ preventScroll: true }); if (first === box) box.select(); }
}

function closeTool() {
  if (!ui.mode) return;
  const was = ui.mode, inside = side.contains(document.activeElement);
  if (inside) document.querySelector(`[data-tool="${was}"]`).focus({ preventScroll: true });
  Object.assign(ui, { mode: null, sel: [], hoverOpt: null, preview: null, err: '' });
  renderAll();
}

function createLine() {
  const pv = ui.preview;
  if (ui.err) return;
  if (!pv || pv.error) { setErr(ui.mode === 'connect' ? 'Pick two first.' : 'Pick a line to copy.'); return; }
  pushHistory();
  let L;
  if (pv.kind === 'new') {
    const [la, lb] = freeLetters(2);
    const A = newDot(pv.A.x, pv.A.y, la), B = newDot(pv.B.x, pv.B.y, lb);
    L = newLine(A.id, B.id, ui.color);
    if (ui.mode === 'parallel' && ui.ref !== null) addParallel(ui.ref, L.id);
  } else {
    // A picked midpoint becomes a point now, held at the middle of its line.
    const realize = P => {
      if (P.id) return P.id;
      const M = newDot(P.x, P.y, P.letter);
      M.on = P.mid;
      M.mid = true;
      return M.id;
    };
    if (pv.kind === 'join') L = newLine(realize(pv.A), realize(pv.B), ui.color);
    else {
      const from = realize(pv.A);
      let end = pv.existing;
      if (!end) { const F = newDot(pv.B.x, pv.B.y, pv.foot); F.on = pv.line; end = F.id; }
      L = newLine(from, end, ui.color);
    }
  }
  fresh.set(L.id, Date.now());
  setTimeout(() => fresh.delete(L.id), 900);
  cleanup();
  closeTool();
  say(`${segHtml(L)} made, ${units(round2(fig.info.get(L.id).len))} long.`);
}

/** The length in By length and Parallel, from the buttons or a click. */
function setLen(n) {
  ui.len = clamp(n, 1, maxLen());
  ui.lenText = String(ui.len);
  ui.err = '';
  renderCanvas();
  renderSide();
}

const wholeOf = text => (/^\s*\d{1,3}\s*$/.test(text) ? +text : NaN);
const lenError = () => `Type a whole number from 1 to ${maxLen()}.`;

function typeLen(text) {
  const n = wholeOf(text), ok = n >= 1 && n <= maxLen();
  ui.lenText = text;
  ui.err = ok ? '' : lenError();
  if (ok) { ui.len = n; renderCanvas(); }
  renderSide();
}

/** The length of the line whose options are open. */
function typePick(text, step) {
  const n = step ? Math.round(fig.info.get(ui.pick.line).len) + step : wholeOf(text);
  if (!(n >= 1 && n <= maxLen())) { ui.pickText = step ? null : text; if (!step) setErr(lenError()); return; }
  ui.pickText = null;
  ui.err = '';
  setLength(ui.pick.line, ui.pick.end, n);
  renderAll();
}

side.addEventListener('submit', ev => { ev.preventDefault(); createLine(); });

side.addEventListener('click', ev => {
  const t = ev.target, b = t.closest('button');
  if (!b) {
    const row = t.closest('.m-list li');
    if (row) { ui.hl = ui.hl === +row.dataset.mid ? null : +row.dataset.mid; renderAll(); }
    return;
  }
  const step = +b.dataset.step, act = b.dataset.act;
  if (b.dataset.kind) {
    const id = +b.dataset.id;
    if (b.dataset.kind === 'a') { const a = allAngles().find(x => x.key === b.dataset.id); if (a) { ui.err = ''; toggleAng(a); } }
    else if (ui.mode === 'connect') connectPick({ t: b.dataset.kind, id });
    else if (ui.mode === 'parallel') copyLine(id);
    else { ui.err = ''; toggleLen(id); }
  } else if (step) {
    if (ui.mode) setLen(ui.len + step); else if (b.getAttribute('aria-disabled') !== 'true') typePick('', step);
  } else if (b.dataset.color) setColor(ui.pick.line, +b.dataset.color);
  else if (act === 'cancel') closeTool();
  else if (act === 'close') { ui.pick = null; renderAll(); }
  else if (act === 'delete') deleteLine(ui.pick.line);
  else if (act === 'unmeasure') { ui.hoverOpt = null; removeMeasure(+b.closest('li').dataset.mid); }
  else if (act === 'mid') addMidpoint(ui.pick.line);
  else if (act === 'unmid') removeDot(dotAtMid(lineById(ui.pick.line)).id);
  else if (act && act.startsWith('ext-')) setExt(ui.pick.line, act.slice(4), !lineById(ui.pick.line).ext[act.slice(4)]);
  else if (act && act.startsWith('open-')) openShape(+act.slice(5), ui.pick.line);
});

side.addEventListener('input', ev => { if (ev.target.id === 'lenIn') typeLen(ev.target.value); });
side.addEventListener('change', ev => {
  if (ev.target.id === 'pickLen') typePick(ev.target.value);
  else if (ev.target.dataset.letter) renameDot(+ev.target.dataset.letter, ev.target.value);
});
side.addEventListener('keydown', ev => { if (ev.key === 'Enter' && ev.target.id === 'pickLen') { ev.preventDefault(); typePick(ev.target.value); } });

side.addEventListener('mouseover', ev => {
  const o = ev.target.closest('.opt[data-kind], .m-list li');
  if (!o) setHoverOpt(null);
  else if (o.dataset.mid) setHoverOpt({ t: 'm', id: +o.dataset.mid });
  else setHoverOpt({ t: o.dataset.kind, id: o.dataset.kind === 'a' ? o.dataset.id : +o.dataset.id });
});
side.addEventListener('mouseleave', () => setHoverOpt(null));

toolBtns.forEach(b => b.addEventListener('click', () => openTool(b.dataset.tool)));

/* ------------------------------------------------------------
   15. Undo, start over, grid, zoom, help, keyboard
   ------------------------------------------------------------ */

function renderControls() {
  toolBtns.forEach(b => {
    const t = b.dataset.tool;
    b.setAttribute('aria-pressed', String(ui.mode === t));
    b.setAttribute('aria-disabled', String(!!whyNot(t)));
  });
  document.querySelector('[data-tool="length"]').classList.toggle('is-next', !model.lines.length && !ui.mode);
  undoBtn.setAttribute('aria-disabled', String(!history.length));
  gridBtn.setAttribute('aria-pressed', String(ui.grid));
  $('zoomOut').setAttribute('aria-disabled', String(ui.view === VIEWS.length - 1));
  $('zoomIn').setAttribute('aria-disabled', String(ui.view === 0 || !fits(ui.view - 1)));
}

/** Drop picks that point at things that are gone. */
function validateUi() {
  // A picked midpoint goes when its line does, or when a point now sits at the middle.
  ui.sel = ui.sel.filter(s => (s.t === 'd' ? dotById(s.id) : s.t === 'mp' ? lineById(s.id) && !dotAtMid(lineById(s.id)) : lineById(s.id)));
  if (ui.ref !== null && !lineById(ui.ref)) ui.ref = null;
  if (ui.pick && !lineById(ui.pick.line)) ui.pick = null;
  if (ui.pick) { const L = lineById(ui.pick.line); if (ui.pick.end !== L.a && ui.pick.end !== L.b) ui.pick.end = L.b; }
  if (!ui.pick) ui.pickText = null;
  if (ui.hl !== null && !model.measures.some(m => m.id === ui.hl)) ui.hl = null;
  if (ui.hover && ((ui.hover.kind === 'dot' && !dotById(ui.hover.id)) || (ui.hover.kind !== 'dot' && ui.hover.kind !== 'ang' && !lineById(ui.hover.id)))) ui.hover = null;
}

function renderAll() {
  validateUi();
  if (!drag) showTip(null);    // a hover tip from before the change may no longer be true
  renderCanvas();
  renderSide();
  renderControls();
}

function undo() {
  if (!history.length) return;
  model = JSON.parse(history.pop());
  ui.note = '';
  ui.err = '';
  ui.pickText = null;
  fig = derive();
  renderAll();
  say('Undone.');
}

undoBtn.addEventListener('click', undo);

$('resetBtn').addEventListener('click', () => {
  if (model.lines.length) { pushHistory(); model = emptyModel(); }
  Object.assign(ui, { mode: null, pick: null, hl: null, note: '', err: '', view: 1 });
  refresh();
  say('The canvas is empty. Undo brings the figure back.');
});

gridBtn.addEventListener('click', () => {
  ui.grid = !ui.grid;
  drawGrid();
  renderControls();
});

const zoom = step => {
  const to = clamp(ui.view + step, 0, VIEWS.length - 1);
  if (to === ui.view) return;
  if (step < 0 && !fits(to)) { ui.note = 'The whole figure would not fit any larger.'; renderNote(); return; }
  ui.note = '';
  ui.view = to;
  refresh();
};
$('zoomOut').addEventListener('click', () => zoom(1));
$('zoomIn').addEventListener('click', () => zoom(-1));

$('helpBtn').addEventListener('click', () => helpDialog.showModal());
helpDialog.addEventListener('click', ev => { if (ev.target === helpDialog || ev.target.closest('[data-close]')) helpDialog.close(); });

/* With the keyboard on the canvas: Enter chooses the next line, the arrows slide it, + and − turn it. */
const KEY_NOTE = '<b>Enter</b> chooses a line, the <b>arrows</b> slide it, <b>+</b> and <b>−</b> turn it';
const MOVES = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] };

svg.addEventListener('focus', () => {
  if (!model.lines.length || ui.mode || !svg.matches(':focus-visible')) return;
  ui.note = KEY_NOTE;
  renderNote();
});
svg.addEventListener('blur', () => { if (ui.note === KEY_NOTE) { ui.note = ''; renderNote(); } });

svg.addEventListener('keydown', ev => {
  if (ui.mode || !model.lines.length || ev.ctrlKey || ev.metaKey) return;
  if (ev.key === 'Enter' || ev.key === ' ') {
    ev.preventDefault();
    const list = linesSorted(), i = ui.pick ? list.findIndex(L => L.id === ui.pick.line) : -1, L = list[(i + 1) % list.length];
    openLine(L.id, L.b);
    return;
  }
  const L = ui.pick && lineById(ui.pick.line), step = MOVES[ev.key], turn = { '+': 1, '=': 1, '-': -1 }[ev.key];
  if (!L || !(step || turn)) return;
  ev.preventDefault();
  pushHistory();
  if (step) reach(L.a, null, adjacency()).forEach(id => { const d = dotById(id); d.x += step[0]; d.y += step[1]; });
  else {
    const P = dotById(otherEnd(L, ui.pick.end));
    reach(ui.pick.end, P.id, adjacency()).forEach(id => { const d = dotById(id), q = rot(d, P, turn * DEG); d.x = q.x; d.y = q.y; });
  }
  cleanup();
  renderAll();
});

document.addEventListener('keydown', ev => {
  if (helpDialog.open) return;
  const typing = /INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName);
  if (ev.key === 'Escape') {
    if (ui.mode) closeTool();
    else if (ui.pick) { ui.pick = null; renderAll(); }
  } else if ((ev.ctrlKey || ev.metaKey) && !ev.shiftKey && ev.key.toLowerCase() === 'z' && !typing) {
    ev.preventDefault();
    undo();
  } else if ((ev.key === 'Delete' || ev.key === 'Backspace') && ui.pick && !typing) {
    ev.preventDefault();
    deleteLine(ui.pick.line);
  }
});

/* ------------------------------------------------------------
   16. Start
   ------------------------------------------------------------ */

function refresh() {
  measure();
  drawGrid();
  renderAll();
}

initSvg();
refresh();
if (document.fonts) {
  document.fonts.load('italic 700 1rem "Atkinson Hyperlegible"').catch(() => {});   // fetch it now, not in the middle of a lesson
  document.fonts.ready.then(refresh);
}
new ResizeObserver(() => {
  if (geo && Math.abs(stage.clientWidth - geo.W) < 1 && Math.abs(stage.clientHeight - geo.H) < 1) return;
  refresh();
}).observe(stage);
