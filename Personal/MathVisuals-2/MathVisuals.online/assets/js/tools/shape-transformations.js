/* ============================================================
   Shape Transformations — Geometry
   Draw a segment, line, circle, triangle, quadrilateral or polygon
   on a four-quadrant plane, make images of it, and compare a shape
   with its image one corner at a time.

   Two rules hold everywhere:
   - every point of every shape sits on whole-number coordinates;
     dragging and the five moves only ever offer results that keep it
   - after a move, the shape before is dashed, the image is solid, and
     an arrow joins each corner to its image until the next move
   ============================================================ */
'use strict';

/* ------------------------------------------------------------
   1. Constants
   ------------------------------------------------------------ */

const LIM = 10;                     // the plane runs from -LIM to LIM on both axes
const NS = 'http://www.w3.org/2000/svg';
const MINUS = '−';

/* What each quadrant button shows. Quadrants are numbered counterclockwise from the top right. */
const VIEWS = {
  all: { x0: -LIM, x1: LIM, y0: -LIM, y1: LIM },
  q1: { x0: 0, x1: LIM, y0: 0, y1: LIM },
  q2: { x0: -LIM, x1: 0, y0: 0, y1: LIM },
  q3: { x0: -LIM, x1: 0, y0: -LIM, y1: 0 },
  q4: { x0: 0, x1: LIM, y0: -LIM, y1: 0 }
};

/* Shape colors are site tokens, so dark mode needs no script. Teal, never rose, for the image: rose looks like "wrong". */
const COLORS = ['--data-1', '--data-4', '--data-5', '--data-7', '--data-8', '--data-6', '--data-3', '--data-2'];
const colorOf = idx => `var(${COLORS[idx % COLORS.length]})`;

const LETTERS = 'ABCDEFGHIJ';
const POLY_NAMES = { 3: 'Triangle', 4: 'Quadrilateral', 5: 'Pentagon', 6: 'Hexagon', 7: 'Heptagon', 8: 'Octagon', 9: 'Nonagon', 10: 'Decagon' };
const TYPE_WORDS = { segment: 'segment', line: 'line', circle: 'circle', triangle: 'triangle', quad: 'quadrilateral', custom: 'polygon' };
const PRIMES = ['', '′', '″', '‴', '⁗'];
const SUBSCRIPTS = '₀₁₂₃₄₅₆₇₈₉';
const MIN_SIDES = 3;
const MAX_SIDES = 10;
const VULGAR = {
  '1/2': '½', '1/3': '⅓', '2/3': '⅔', '1/4': '¼', '3/4': '¾', '1/5': '⅕', '2/5': '⅖', '3/5': '⅗', '4/5': '⅘',
  '1/6': '⅙', '5/6': '⅚', '1/8': '⅛', '3/8': '⅜', '5/8': '⅝', '7/8': '⅞'
};
const MOVE_WORDS = { translate: 'translation', reflect: 'reflection', rotate: 'rotation', dilate: 'dilation', stretch: 'stretch' };
const MOVE_NAMES = { translate: 'Translate', reflect: 'Reflect', rotate: 'Rotate', dilate: 'Dilate', stretch: 'Stretch' };

/* What the box holds before anything is typed, so Draw always has something to draw. */
const EXAMPLES = {
  triangle: [[1, 1], [4, 1], [1, 3]],
  quad: [[1, 1], [5, 1], [6, 4], [2, 4]],
  circle: [[3, 4], [6, 4]],
  segment: [[1, 2], [5, 5]],
  line: [[1, 3], [2, 5]]
};
const TEN = [[3, 1], [5, 1], [7, 2], [8, 4], [8, 6], [7, 8], [5, 9], [3, 9], [1, 7], [1, 4]];   // a ten-sided shape; fewer corners use some of these

/* ------------------------------------------------------------
   2. State
   ------------------------------------------------------------ */

/* Everything Undo restores. */
let state = freshState();

function freshState() {
  return {
    mode: 'triangle',   // 'segment' | 'line' | 'circle' | 'triangle' | 'quad' | 'custom'
    sides: 5,           // number of points for 'custom'
    pts: [],            // the original; a circle is [center, point on the circle], a segment or line its two points
    complete: false,    // every point placed
    chain: []           // moves; each maps the previous shape to the next
  };
}

/* What is on screen; Undo leaves these alone. */
const ui = {
  view: 'all',
  tab: 'coords',        // 'coords' | 'lengths' | 'area'
  step: 0,              // which move is shown, 1 = the first; 0 = the newest
  corner: 0,            // the corner shown large
  form: null,           // the move being set up
  editing: false,       // Change shape is open on a finished shape
  preview: null,        // the move the open form describes
  hl: null              // highlighted item, e.g. 's0:p1' = original, point B
};

const past = [];
let shapes = [];        // derived on every render: the original, then each image
let drag = null;        // active drag on the plane
let newIdx = -1;        // image that just appeared (fades in once)
let geo = null;         // pixel geometry of the plane
let note = '';          // message shown on the plane until the next action
let selected = -1;      // shape showing its Delete button

const maxPts = () => ({ segment: 2, line: 2, circle: 2, triangle: 3, quad: 4 })[state.mode] || state.sides;

/* A segment or line: two points, nothing inside, no area. */
const isLinearKind = kind => kind === 'segment' || kind === 'line';
const isLinearMode = () => isLinearKind(state.mode);

/** The move on show and the two shapes it joins, or null before the first move. */
function shownPair() {
  if (!state.chain.length || shapes.length < 2) return null;
  const s = ui.step && ui.step <= state.chain.length ? ui.step : state.chain.length;
  return { step: s, prev: shapes[s - 1], img: shapes[s] };
}

/** Run a change; Undo gets a copy of how things were, but only if something changed. */
function commit(change) {
  const before = JSON.stringify(state);
  change();
  if (JSON.stringify(state) !== before) past.push(before);
  note = '';
}

/* ------------------------------------------------------------
   3. The page
   ------------------------------------------------------------ */

const $ = id => document.getElementById(id);
const svg = $('plane'), stage = $('stage'), tipEl = $('graphTip'), noteEl = $('planeNote');
const shapeAction = $('shapeAction'), sayEl = $('say'), liveEl = $('live');
const drawView = $('drawView'), workView = $('workView'), formView = $('formView'), factsView = $('factsView');
const factsBody = $('factsBody'), stepsEl = $('steps'), ptsIn = $('ptsIn'), drawMsg = $('drawMsg');
const undoBtn = $('undoBtn'), changeBtn = $('changeBtn');
const moveBtns = document.querySelectorAll('[data-move]');
const tabBtns = document.querySelectorAll('[data-tab]');
const viewBtns = document.querySelectorAll('[data-view]');
const shapeRadios = document.querySelectorAll('input[name="shapeType"]');

let planeLayer, contentLayer;

const setOff = (btn, off) => btn.setAttribute('aria-disabled', String(!!off));
const isOff = btn => btn.getAttribute('aria-disabled') === 'true';

/* ------------------------------------------------------------
   4. Numbers: fractions, radicals and formatting
   ------------------------------------------------------------ */

function gcd(a, b) { a = Math.abs(a); b = Math.abs(b); while (b) [a, b] = [b, a % b]; return a || 1; }

function frac(n, d = 1) {
  if (d < 0) { n = -n; d = -d; }
  const g = gcd(n, d);
  return { n: n / g, d: d / g };
}

/** A float that is really a small fraction (scale factors, rule coefficients). */
function toFrac(v) {
  for (let d = 1; d <= 360; d++) {
    const n = Math.round(v * d);
    if (Math.abs(n / d - v) < 1e-9) return frac(n, d);
  }
  return null;
}

const isInt = v => Math.abs(v - Math.round(v)) < 1e-9;
const fmtInt = n => (n < 0 ? MINUS + (-n) : String(n));
const fmtFrac = f => (f.d === 1 ? fmtInt(f.n) : fmtInt(f.n) + '/' + f.d);

/** 2 decimal places at most, with a real minus sign. */
function dec(v) {
  const r = Math.round(v * 100) / 100;
  return (r < 0 ? MINUS : '') + String(Math.abs(r));
}

function fmtNum(v) {
  const f = toFrac(v);
  return f ? fmtFrac(f) : dec(v);
}

const pair = P => `(${fmtNum(P.x)}, ${fmtNum(P.y)})`;
const areaFmt = S2 => (S2 % 2 ? (S2 / 2).toFixed(1) : String(S2 / 2));   // S2 = twice the area
const cap = s => s.charAt(0).toUpperCase() + s.slice(1);

/*
  Lengths are kept exact as c·√m (c a fraction, m square-free). Every distance
  between grid points is √N for a whole N, and every height and diagonal the
  tool needs turns out to share the radical of its base, so this one form is
  enough to show answers like 2√5 or 12/5 exactly.
*/
function lenSq(N) {
  let s = 1, m = N;
  for (let f = 2; f * f <= m; f++) {
    while (m % (f * f) === 0) { m /= f * f; s *= f; }
  }
  return { c: frac(s), m };
}

const lenVal = L => (L.c.n / L.c.d) * Math.sqrt(L.m);

function fmtLen(L) {
  if (L.m === 1) return fmtFrac(L.c);
  const head = L.c.n === 1 ? '' : fmtInt(L.c.n);
  return head + '√' + L.m + (L.c.d === 1 ? '' : '/' + L.c.d);
}

/** Exact form, plus a decimal when the exact form isn't a whole number. */
function fmtLenFull(L) {
  const s = fmtLen(L);
  if (L.m === 1 && L.c.d === 1) return s;
  const v = lenVal(L);
  return s + (isInt(v * 100) ? ' = ' : ' ≈ ') + dec(v);
}

/** How a distance between grid points is found: "√(3² + 4²) = √25", or nothing for a side that can be counted. */
function distWork(dx, dy) {
  dx = Math.abs(dx); dy = Math.abs(dy);
  if (dx === 0 || dy === 0) return '';
  const N = dx * dx + dy * dy, L = lenSq(N);
  return `√(${dx}² + ${dy}²)` + (L.m > 1 && L.c.n === 1 ? '' : ` = √${N}`);
}

/**
 * How to substitute lengths into a formula: exact when they are all whole
 * multiples of a radical (6, 2√2), otherwise rounded decimals.
 */
function showLens(lens) {
  if (lens.every(L => L.c.d === 1)) return { vals: lens.map(fmtLen), sign: '=' };
  const exact = lens.every(L => L.m === 1 && isInt(lenVal(L) * 100));
  return { vals: lens.map(L => dec(lenVal(L))), sign: exact ? '=' : '≈' };
}

/* ------------------------------------------------------------
   5. Geometry helpers
   ------------------------------------------------------------ */

const sub = (a, b) => ({ x: a.x - b.x, y: a.y - b.y });
const dot = (a, b) => a.x * b.x + a.y * b.y;
const cross = (a, b) => a.x * b.y - a.y * b.x;
const d2 = (a, b) => (a.x - b.x) ** 2 + (a.y - b.y) ** 2;
const same = (a, b) => a.x === b.x && a.y === b.y;
const near = (a, b) => Math.abs(a.x - b.x) < 1e-9 && Math.abs(a.y - b.y) < 1e-9;
const onBoard = P => Math.abs(P.x) <= LIM && Math.abs(P.y) <= LIM;
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

function shoelace2(P) {
  let s = 0;
  for (let i = 0; i < P.length; i++) {
    const a = P[i], b = P[(i + 1) % P.length];
    s += a.x * b.y - b.x * a.y;
  }
  return s;
}

function centroid(P) {
  const c = P.reduce((acc, q) => ({ x: acc.x + q.x, y: acc.y + q.y }), { x: 0, y: 0 });
  return { x: c.x / P.length, y: c.y / P.length };
}

/** Closest grid point to a shape's middle: rotations and dilations turn about it. */
const latticeCenter = P => { const c = centroid(P); return { x: Math.round(c.x), y: Math.round(c.y) }; };

function segsCross(a, b, c, d) {
  const o = (p, q, r) => Math.sign(cross(sub(q, p), sub(r, p)));
  const onSeg = (p, q, r) => Math.min(p.x, q.x) <= r.x && r.x <= Math.max(p.x, q.x) &&
    Math.min(p.y, q.y) <= r.y && r.y <= Math.max(p.y, q.y);
  const o1 = o(a, b, c), o2 = o(a, b, d), o3 = o(c, d, a), o4 = o(c, d, b);
  if (o1 !== o2 && o3 !== o4) return true;
  return (o1 === 0 && onSeg(a, b, c)) || (o2 === 0 && onSeg(a, b, d)) ||
    (o3 === 0 && onSeg(c, d, a)) || (o4 === 0 && onSeg(c, d, b));
}

function selfIntersects(P) {
  const n = P.length;
  for (let i = 0; i < n; i++) {
    for (let j = i + 2; j < n; j++) {
      if (i === 0 && j === n - 1) continue;   // these two sides share point 0
      if (segsCross(P[i], P[(i + 1) % n], P[j], P[(j + 1) % n])) return true;
    }
  }
  return false;
}

/** Corners in order around their middle, which uncrosses a "bow-tie". */
function untangle(P) {
  const c = centroid(P);
  return P.slice().sort((a, b) => Math.atan2(b.y - c.y, b.x - c.x) - Math.atan2(a.y - c.y, a.x - c.x));
}

function insidePoly(w, P) {
  let inside = false;
  for (let i = 0, j = P.length - 1; i < P.length; j = i++) {
    const a = P[i], b = P[j];
    if ((a.y > w.y) !== (b.y > w.y) && w.x < (b.x - a.x) * (w.y - a.y) / (b.y - a.y) + a.x) inside = !inside;
  }
  return inside;
}

/** Slope of line AB as a fraction, or null when it is vertical. */
function slopeOf(A, B) { return A.x === B.x ? null : frac(B.y - A.y, B.x - A.x); }

const slopeText = m => (m ? fmtFrac(m) : 'undefined');

/** Rise over run before simplifying, as a stacked fraction (see math() in section 11). */
const slopeWork = (A, B) => `⟦${fmtInt(B.y - A.y)}|${fmtInt(B.x - A.x)}⟧`;

/** Line AB as an equation: "y = 2x + 1", "y = (3/4)x − 1/2", "y = 3", "x = −2". */
function lineEqText(A, B) {
  const m = slopeOf(A, B);
  if (!m) return `x = ${fmtInt(A.x)}`;
  const b = frac(A.y * m.d - m.n * A.x, m.d);
  if (m.n === 0) return `y = ${fmtFrac(b)}`;
  const mag = Math.abs(m.n);
  const co = (m.n < 0 ? MINUS : '') + (m.d === 1 ? (mag === 1 ? '' : mag) : `(${mag}/${m.d})`);
  const tail = b.n === 0 ? '' : ` ${b.n < 0 ? MINUS : '+'} ${fmtFrac(frac(Math.abs(b.n), b.d))}`;
  return `y = ${co}x${tail}`;
}

/** The two ends of the part of line AB that is in view, or null if it misses the view. */
function lineInView(A, B) {
  const v = view(), D = sub(B, A);
  let t0 = -Infinity, t1 = Infinity;
  for (const [a, d, lo, hi] of [[A.x, D.x, v.x0, v.x1], [A.y, D.y, v.y0, v.y1]]) {
    if (d === 0) {
      if (a < lo || a > hi) return null;
    } else {
      const s = (lo - a) / d, e = (hi - a) / d;
      t0 = Math.max(t0, Math.min(s, e));
      t1 = Math.min(t1, Math.max(s, e));
    }
  }
  if (t0 >= t1) return null;
  return [{ x: A.x + t0 * D.x, y: A.y + t0 * D.y }, { x: A.x + t1 * D.x, y: A.y + t1 * D.y }];
}

/** Foot of the perpendicular from Pt to line AB; t = 0 at A, 1 at B. */
function footOf(Pt, A, B) {
  const d = sub(B, A), t = dot(sub(Pt, A), d) / dot(d, d);
  return { x: A.x + t * d.x, y: A.y + t * d.y, t };
}

/** Prefer a horizontal side as the base, then a vertical one, so heights can be counted on the grid. */
function pickBase(P, edges) {
  let best = edges[0], bestScore = Infinity;
  edges.forEach(e => {
    const A = P[e], B = P[(e + 1) % P.length];
    const score = (A.y === B.y ? 0 : A.x === B.x ? 1 : 2) * 1e5 - d2(A, B);
    if (score < bestScore) { bestScore = score; best = e; }
  });
  return best;
}

/** Of several corners, the one whose height lands on the base itself (not its extension). */
function bestFoot(froms, A, B) {
  let best = null, bestOut = Infinity;
  froms.forEach(P => {
    const F = footOf(P, A, B), out = Math.max(0, -F.t, F.t - 1);
    if (out < bestOut - 1e-9) { bestOut = out; best = P; }
  });
  return best;
}

/* ------------------------------------------------------------
   6. Transformations
   Every one is an affine map  x' = a·x + b·y + e,  y' = c·x + d·y + f
   so one function applies them and one writes their rule.
   ------------------------------------------------------------ */

function centerText(cx, cy) { return cx === 0 && cy === 0 ? 'the origin' : `(${fmtInt(cx)}, ${fmtInt(cy)})`; }

function makeT(type, p) {
  let a = 1, b = 0, c = 0, d = 1, e = 0, f = 0, title = '';
  if (type === 'translate') {
    e = p.dx; f = p.dy;
    const parts = [];
    if (p.dx) parts.push(`${Math.abs(p.dx)} ${Math.abs(p.dx) === 1 ? 'unit' : 'units'} ${p.dx > 0 ? 'right' : 'left'}`);
    if (p.dy) parts.push(`${Math.abs(p.dy)} ${Math.abs(p.dy) === 1 ? 'unit' : 'units'} ${p.dy > 0 ? 'up' : 'down'}`);
    title = 'Translation ' + parts.join(' and ');
  } else if (type === 'reflect') {
    const L = p.line;
    if (L === 'x-axis') { d = -1; title = 'Reflection over the x-axis'; }
    else if (L === 'y-axis') { a = -1; title = 'Reflection over the y-axis'; }
    else if (L === 'y=x') { a = 0; d = 0; b = 1; c = 1; title = 'Reflection over the line y = x'; }
    else if (L === 'y=-x') { a = 0; d = 0; b = -1; c = -1; title = `Reflection over the line y = ${MINUS}x`; }
    else if (L === 'x=k') { a = -1; e = 2 * p.k; title = `Reflection over the line x = ${fmtInt(p.k)}`; }
    else if (L === 'mx+b') {
      // Slope 1: (x, y) → (y − b, x + b).  Slope −1: (x, y) → (−y + b, −x + b).  Slope 0: (x, y) → (x, 2b − y).
      if (p.m === 1) { a = 0; d = 0; b = 1; c = 1; e = -p.b; f = p.b; }
      else if (p.m === -1) { a = 0; d = 0; b = -1; c = -1; e = p.b; f = p.b; }
      else { d = -1; f = 2 * p.b; }
      title = `Reflection over the line ${lineText(p.m, p.b)}`;
    }
    else { d = -1; f = 2 * p.k; title = `Reflection over the line y = ${fmtInt(p.k)}`; }
  } else if (type === 'rotate') {
    const ccw = p.deg === 180 ? 180 : p.dir === 'cw' ? 360 - p.deg : p.deg;
    const { cx, cy } = p;
    if (ccw === 90) { a = 0; b = -1; c = 1; d = 0; e = cx + cy; f = cy - cx; }
    else if (ccw === 180) { a = -1; d = -1; e = 2 * cx; f = 2 * cy; }
    else { a = 0; b = 1; c = -1; d = 0; e = cx - cy; f = cx + cy; }
    title = `Rotation ${p.deg}°${p.deg === 180 ? '' : p.dir === 'cw' ? ' clockwise' : ' counterclockwise'} about ${centerText(cx, cy)}`;
  } else if (type === 'dilate') {
    const k = p.k.n / p.k.d;
    a = k; d = k; e = p.cx * (1 - k); f = p.cy * (1 - k);
    title = `Dilation by a scale factor of ${fmtFrac(p.k)}, centered at ${centerText(p.cx, p.cy)}`;
  } else if (type === 'stretch') {
    // Horizontal: x' = a + k(x − a), so the line x = a stays put. Vertical: the same in y about y = a.
    const k = p.k.n / p.k.d;
    if (p.dir === 'h') { a = k; e = p.a * (1 - k); } else { d = k; f = p.a * (1 - k); }
    title = `${p.dir === 'h' ? 'Horizontal' : 'Vertical'} ${k > 1 ? 'stretch' : 'compression'} by a factor of ${fmtFrac(p.k)} from ${stretchLineText(p)}`;
  }
  const T = { type, p, a, b, c, d, e, f, title };
  T.rule = ruleText(T);
  return T;
}

/** The line a stretch leaves in place: "the y-axis", "the line x = 2". */
function stretchLineText(p) {
  if (p.a === 0) return p.dir === 'h' ? 'the y-axis' : 'the x-axis';
  return `the line ${p.dir === 'h' ? 'x' : 'y'} = ${fmtInt(p.a)}`;
}

/** "y = x + 2", "y = −x − 1", "y = 3" */
function lineText(m, bb) {
  if (m === 0) return `y = ${fmtInt(bb)}`;
  const head = `y = ${m === 1 ? '' : m === -1 ? MINUS : fmtInt(m)}x`;
  return bb === 0 ? head : head + (bb > 0 ? ` + ${bb}` : ` ${MINUS} ${-bb}`);
}

/**
 * Read a typed slope-intercept equation. Only slopes 1, −1 and 0 with a whole
 * b keep reflected grid points on grid points, so anything else is explained.
 */
function readLine(raw) {
  const t = (raw || '').toLowerCase().replace(/[−–]/g, '-').replace(/\s+/g, '');
  if (!t) return { hint: 'Type a line such as y = x + 2 or y = -x - 1.' };
  const m = t.match(/^y=([+-]?(?:\d+(?:\.\d+)?(?:\/\d+)?)?)(x)?([+-]\d+(?:\.\d+)?(?:\/\d+)?)?$/);
  if (!m || (!m[2] && m[3])) return { error: 'Write the line in slope-intercept form, like y = x + 2.' };
  const num = str => { const [p, q] = str.split('/'); return q ? parseFloat(p) / parseFloat(q) : parseFloat(p); };
  let slope, b0;
  if (m[2]) {
    slope = m[1] === '' || m[1] === '+' ? 1 : m[1] === '-' ? -1 : num(m[1]);
    b0 = m[3] ? num(m[3]) : 0;
  } else {
    if (m[1] === '' || m[1] === '+' || m[1] === '-') return { error: 'Write the line in slope-intercept form, like y = x + 2.' };
    slope = 0; b0 = num(m[1]);
  }
  if (![1, -1, 0].includes(slope)) {
    return { error: 'Only slopes of 1, −1 or 0 keep every reflected point on whole coordinates. Try y = x + 2 or y = −x.' };
  }
  if (!isInt(b0)) return { error: 'Use a whole number for b, so every reflected point lands on the grid.' };
  if (Math.abs(b0) > 20) return { error: `Keep b between ${MINUS}20 and 20.` };
  return { m: slope, b: Math.round(b0) };
}

const mapPt = (T, P) => ({ x: T.a * P.x + T.b * P.y + T.e, y: T.c * P.x + T.d * P.y + T.f });
const applyT = (T, pts) => pts.map(P => mapPt(T, P));

/** The points rounded to the grid, or null if any of them misses it. */
function snapPts(pts) {
  if (!pts.every(P => isInt(P.x) && isInt(P.y))) return null;
  return pts.map(P => ({ x: Math.round(P.x) || 0, y: Math.round(P.y) || 0 }));
}

function coefText(v) {
  if (isInt(v)) return String(Math.round(v));
  const f = toFrac(v);
  if (!f) return dec(v);
  return `(${f.n}/${f.d})`;
}

/** One side of a rule: "−y + 5", "½x + 3/2". */
function linearText(cx, cy, k) {
  const parts = [];
  if (Math.abs(cx) > 1e-12) parts.push({ co: cx, v: 'x' });
  if (Math.abs(cy) > 1e-12) parts.push({ co: cy, v: 'y' });
  if (Math.abs(k) > 1e-12) parts.push({ co: k, v: '' });
  if (!parts.length) return '0';
  return parts.map((t, i) => {
    const neg = t.co < 0, mag = Math.abs(t.co);
    const body = t.v ? (Math.abs(mag - 1) < 1e-12 ? t.v : coefText(mag) + t.v) : fmtNum(mag);
    if (i === 0) return (neg ? MINUS : '') + body;
    return (neg ? ` ${MINUS} ` : ' + ') + body;
  }).join('');
}

const ruleText = T => `(x, y) → (${linearText(T.a, T.b, T.e)}, ${linearText(T.c, T.d, T.f)})`;

/** Every shape the chain produces from these base points, or null if one leaves the grid points. */
function chainFrom(basePts, chain = state.chain) {
  const out = [basePts];
  let cur = basePts;
  for (const T of chain) {
    cur = snapPts(applyT(T, cur));
    if (!cur) return null;
    out.push(cur);
  }
  return out;
}

/** Can the base shape take these points? */
function baseOK(pts, final) {
  if (!pts.every(onBoard)) return false;
  for (let i = 0; i < pts.length; i++) {
    for (let j = i + 1; j < pts.length; j++) if (same(pts[i], pts[j])) return false;
  }
  if ((state.complete || final) && state.mode !== 'circle' && !isLinearMode() &&
    shoelace2(selfIntersects(pts) ? untangle(pts) : pts) === 0) return false;
  return !state.chain.length || !!chainFrom(pts);
}

/* ------------------------------------------------------------
   7. Describing a shape: names, lengths, helper lines, area
   ------------------------------------------------------------ */

function mark(idx) {
  if (idx < PRIMES.length) return PRIMES[idx];
  return String(idx).split('').map(c => SUBSCRIPTS[c]).join('');
}

function labelsFor(n, idx) {
  const base = state.mode === 'circle' ? ['O', 'A'] : LETTERS.slice(0, n).split('');
  return base.map(l => l + mark(idx));
}

/** "△ABC", "A′B′C′D′", "Circle O", "AB": short enough for a button or a message. */
function shortName(labels) {
  if (state.mode === 'circle') return 'Circle ' + labels[0];
  return (labels.length === 3 ? '△' : isLinearMode() ? (state.mode === 'line' ? 'Line ' : 'Segment ') : '') + labels.join('');
}

function sideRec(sh, i, j) {
  const P = sh.pts[i], Q = sh.pts[j];
  const dx = Q.x - P.x, dy = Q.y - P.y;
  const label = sh.labels[i] + sh.labels[j];
  return { key: 'e' + i, i, j, label, L: lenSq(dx * dx + dy * dy), work: distWork(dx, dy) };
}

/** A dashed height from `from` to line AB, with a right-angle mark at its foot. */
function heightAux(label, from, A, B, L, note) {
  const F = footOf(from, A, B);
  const along = near(F, B) ? A : B;
  return {
    key: 'h', label, a: from, b: F, L, note,
    ext: F.t < -1e-9 ? [A, F] : F.t > 1 + 1e-9 ? [B, F] : null,
    mark: { at: F, u: along, w: from }
  };
}

function describe(pts, idx) {
  const kind = state.mode === 'circle' || isLinearMode() ? state.mode : 'poly';
  const complete = idx > 0 || state.complete;
  const sh = {
    idx, pts, kind, complete, color: colorOf(idx), T: state.chain[idx - 1] || null,
    labels: labelsFor(pts.length, idx),
    sides: [], aux: [], extras: [], marks: [], area: null, S2: 0
  };
  sh.short = shortName(sh.labels);
  if (!complete) {
    const word = TYPE_WORDS[state.mode];
    sh.name = `${cap(word)} in progress`;
    if (kind === 'poly' || kind === 'segment') for (let i = 0; i + 1 < pts.length; i++) sh.sides.push(sideRec(sh, i, i + 1));
    return sh;
  }
  if (kind === 'circle') analyzeCircle(sh);
  else if (isLinearKind(kind)) analyzeLinear(sh);
  else if (pts.length === 3) analyzeTriangle(sh);
  else if (pts.length === 4) analyzeQuad(sh);
  else analyzePolygon(sh);
  return sh;
}

/** A segment has a length and a midpoint; a line never ends, so it has an equation instead. Neither has an area. */
function analyzeLinear(sh) {
  const [A, B] = sh.pts, side = sideRec(sh, 0, 1);
  sh.sides = [side];
  sh.name = (sh.kind === 'line' ? 'Line ' : 'Segment ') + side.label;
  sh.eqText = lineEqText(A, B);
  const m = slopeOf(A, B);
  sh.extras = [{ key: 'm', big: m ? `m = ${fmtFrac(m)}` : 'Slope undefined', work: 'rise over run ' + slopeWork(A, B), note: m ? '' : 'can’t divide by 0' }];
  if (sh.kind === 'line') {
    side.note = `distance from ${sh.labels[0]} to ${sh.labels[1]}`;
    sh.extras.push({ key: 'q', big: sh.eqText, note: 'equation' });
  } else {
    sh.extras.push({ key: 'mid', big: `(${dec((A.x + B.x) / 2)}, ${dec((A.y + B.y) / 2)})`, note: 'midpoint' });
  }
}

function analyzeCircle(sh) {
  const [O, A] = sh.pts, Lb = sh.labels;
  const dx = A.x - O.x, dy = A.y - O.y, R2 = dx * dx + dy * dy, r = lenSq(R2);
  const d = { c: frac(r.c.n * 2), m: r.m };
  sh.name = 'Circle ' + Lb[0];
  sh.aux = [{ key: 'r', label: 'r', a: O, b: A, L: r, note: 'radius ' + Lb[0] + Lb[1], work: distWork(dx, dy) }];
  const dStr = fmtLen(d);
  sh.extras = [
    { key: 'd', big: `d = ${dStr}`, approx: fmtLenFull(d) === dStr ? '' : fmtLenFull(d).slice(dStr.length + 1), work: 'd = 2r', note: 'diameter' },
    { key: 'c', big: `C = ${dStr}π`, approx: `≈ ${dec(lenVal(d) * Math.PI)}`, work: 'C = 2πr', note: 'circumference', graph: true }
  ];
  const rSq = r.m === 1 && r.c.d === 1 ? `${r.c.n}²` : `(${fmtLen(r)})²`;
  sh.areaStr = `${R2}π`;
  sh.areaVal = R2 * Math.PI;
  sh.area = {
    formula: 'A = πr²',
    lines: [`= π × ${rSq}`],
    result: `${R2}π ≈ ${dec(R2 * Math.PI)}`
  };
}

function analyzeTriangle(sh) {
  const P = sh.pts, Lb = sh.labels;
  sh.sides = [0, 1, 2].map(i => sideRec(sh, i, (i + 1) % 3));
  const S2 = Math.abs(shoelace2(P));
  sh.S2 = S2;
  sh.name = '△' + Lb.join('');
  sh.areaStr = areaFmt(S2);
  sh.areaVal = S2 / 2;

  const e = pickBase(P, [0, 1, 2]);
  const i = e, j = (e + 1) % 3, k = (e + 2) % 3;
  const b = sh.sides[e].L, bName = sh.sides[e].label;
  const h = { c: frac(S2, b.c.n * b.m), m: b.m };     // h = 2A / b
  const F = footOf(P[k], P[i], P[j]);
  let hName = 'h';
  if (near(F, P[i]) || near(F, P[j])) {
    // A right angle on the base: the height is a side.
    const at = near(F, P[i]) ? i : j;
    hName = at === i ? Lb[k] + Lb[i] : Lb[j] + Lb[k];
    sh.marks.push({ at: P[at], u: P[at === i ? j : i], w: P[k] });
    sh.extras.push({ key: 'hs', big: `h = ${fmtLen(h)}`, approx: fmtLenFull(h) === fmtLen(h) ? '' : fmtLenFull(h).slice(fmtLen(h).length + 1), note: `height: ${hName} ⊥ ${bName}` });
  } else {
    sh.aux.push(heightAux('h', P[k], P[i], P[j], h, `height, ${Lb[k]} to ${bName}`));
  }
  const { vals, sign } = showLens([b, h]);
  sh.area = {
    formula: 'A = ½ × b × h',
    lines: [`= ½ × ${bName} × ${hName}`, `${sign} ½ × ${vals[0]} × ${vals[1]}`],
    result: sh.areaStr,
    note: sign === '≈' ? 'The lengths are rounded; the area is exact.' : ''
  };
}

function analyzeQuad(sh) {
  const P = sh.pts, Lb = sh.labels;
  sh.sides = [0, 1, 2, 3].map(i => sideRec(sh, i, (i + 1) % 4));
  const S2 = Math.abs(shoelace2(P));
  sh.S2 = S2;
  sh.areaStr = areaFmt(S2);
  sh.areaVal = S2 / 2;
  const v = i => sub(P[(i + 1) % 4], P[i]);
  const par = (i, j) => cross(v(i), v(j)) === 0;
  const len2 = i => dot(v(i), v(i));

  let type = 'quadrilateral';
  if (selfIntersects(P)) type = 'crossed';
  else if (par(0, 2) && par(1, 3)) {
    type = dot(v(0), v(1)) === 0 ? (len2(0) === len2(1) ? 'square' : 'rectangle')
      : (len2(0) === len2(1) ? 'rhombus' : 'parallelogram');
  } else if (par(0, 2) || par(1, 3)) type = 'trapezoid';
  else if ((len2(0) === len2(1) && len2(2) === len2(3)) || (len2(1) === len2(2) && len2(3) === len2(0))) type = 'kite';

  sh.name = (type === 'crossed' ? 'Quadrilateral' : cap(type)) + ' ' + Lb.join('');
  const side = i => sh.sides[i];
  const result = sh.areaStr;

  if (type === 'square') {
    const s = side(0);
    const shown = s.L.m === 1 ? `${s.L.c.n}²` : `(${fmtLen(s.L)})²`;
    sh.area = { formula: 'A = s²', lines: [`= ${s.label}²`, `= ${shown}`], result };
  } else if (type === 'rectangle') {
    const l = side(0), w = side(1);
    const { vals, sign } = showLens([l.L, w.L]);
    sh.area = { formula: 'A = l × w', lines: [`= ${l.label} × ${w.label}`, `${sign} ${vals[0]} × ${vals[1]}`], result };
  } else if (type === 'parallelogram') {
    const e = pickBase(P, [0, 1, 2, 3]);
    const A = P[e], B = P[(e + 1) % 4], b = side(e);
    const h = { c: frac(S2, 2 * b.L.c.n * b.L.m), m: b.L.m };      // h = A / b
    const from = bestFoot([P[(e + 2) % 4], P[(e + 3) % 4]], A, B);
    sh.aux.push(heightAux('h', from, A, B, h, `height to ${b.label}`));
    const { vals, sign } = showLens([b.L, h]);
    sh.area = {
      formula: 'A = b × h', lines: [`= ${b.label} × h`, `${sign} ${vals[0]} × ${vals[1]}`], result,
      note: sign === '≈' ? 'The lengths are rounded; the area is exact.' : ''
    };
  } else if (type === 'trapezoid') {
    const e = par(0, 2) ? 0 : 1;
    const b1 = side(e), b2 = side(e + 2);
    // Parallel grid segments share a radical, so b₁ + b₂ = (s₁ + s₂)√m.
    const m = b1.L.m, h = { c: frac(S2, (b1.L.c.n + b2.L.c.n) * m), m };
    const long = b1.L.c.n >= b2.L.c.n ? b1 : b2, short = long === b1 ? b2 : b1;
    const from = bestFoot([P[short.i], P[short.j]], P[long.i], P[long.j]);
    sh.aux.push(heightAux('h', from, P[long.i], P[long.j], h, `height between ${b1.label} and ${b2.label}`));
    const { vals, sign } = showLens([b1.L, b2.L, h]);
    sh.area = {
      formula: 'A = ½ × (b₁ + b₂) × h',
      lines: [`= ½ × (${b1.label} + ${b2.label}) × h`, `${sign} ½ × (${vals[0]} + ${vals[1]}) × ${vals[2]}`],
      result, note: sign === '≈' ? 'The lengths are rounded; the area is exact.' : ''
    };
  } else if (type === 'rhombus' || type === 'kite') {
    const diag = (i, j, key) => {
      const dx = P[j].x - P[i].x, dy = P[j].y - P[i].y;
      const label = Lb[i] + Lb[j];
      return { key, label, a: P[i], b: P[j], L: lenSq(dx * dx + dy * dy), note: 'diagonal', work: distWork(dx, dy) };
    };
    const d1 = diag(0, 2, 'd1'), d2_ = diag(1, 3, 'd2');
    sh.aux.push(d1, d2_);
    const { vals, sign } = showLens([d1.L, d2_.L]);
    sh.area = {
      formula: 'A = ½ × d₁ × d₂',
      lines: [`= ½ × ${d1.label} × ${d2_.label}`, `${sign} ½ × ${vals[0]} × ${vals[1]}`],
      result, note: sign === '≈' ? 'The lengths are rounded; the area is exact.' : ''
    };
  } else if (type === 'crossed') {
    sh.area = { formula: 'No area', lines: [], result: '', warn: 'Two sides cross, so this is not a simple quadrilateral.' };
  } else {
    shoelaceArea(sh);
  }
}

function analyzePolygon(sh) {
  sh.sides = sh.pts.map((_, i) => sideRec(sh, i, (i + 1) % sh.pts.length));
  sh.S2 = Math.abs(shoelace2(sh.pts));
  sh.areaStr = areaFmt(sh.S2);
  sh.areaVal = sh.S2 / 2;
  sh.name = POLY_NAMES[sh.pts.length] + ' ' + sh.labels.join('');
  shoelaceArea(sh);
}

/** Area from coordinates alone, every product shown. */
function shoelaceArea(sh) {
  const P = sh.pts, n = P.length;
  const par = v => (v < 0 ? `(${fmtInt(v)})` : String(v));
  const prods = P.map((a, i) => { const b = P[(i + 1) % n]; return `${par(a.x)}·${par(b.y)} ${MINUS} ${par(b.x)}·${par(a.y)}`; });
  const terms = P.map((a, i) => { const b = P[(i + 1) % n]; return a.x * b.y - b.x * a.y; });
  const sum = terms.reduce((s, t) => s + t, 0);
  const termStr = terms.map((t, i) => (i === 0 ? fmtInt(t) : t < 0 ? ` ${MINUS} ${-t}` : ` + ${t}`)).join('');
  sh.area = {
    method: 'Shoelace formula: multiply across the coordinates in order around the shape',
    formula: `A = ½ × |x₁y₂ ${MINUS} x₂y₁ + x₂y₃ ${MINUS} x₃y₂ + … + xₙy₁ ${MINUS} x₁yₙ|`,
    lines: [`= ½ × |(${prods.join(') + (')})|`, `= ½ × |${termStr}|`, `= ½ × |${fmtInt(sum)}|`],
    result: sh.areaStr,
    warn: selfIntersects(P) ? 'Two sides cross, so this area is not the space inside the shape.' : ''
  };
}

/** How a segment or line sits against the one it came from: same line, parallel, perpendicular or neither. */
function slopeRelation(sh, prev) {
  const u = sub(prev.pts[1], prev.pts[0]), v = sub(sh.pts[1], sh.pts[0]);
  if (cross(u, v) === 0) {
    if (cross(u, sub(sh.pts[0], prev.pts[0])) !== 0) return `Parallel to ${prev.name}: the same slope.`;
    return sh.kind === 'line' ? `The same line as ${prev.name}: this ${MOVE_WORDS[sh.T.type]} maps it onto itself.`
      : `On the same line as ${prev.name}.`;
  }
  if (dot(u, v) === 0) return `Perpendicular to ${prev.name}.`;
  return `The slope changes from ${slopeText(slopeOf(prev.pts[0], prev.pts[1]))} to ${slopeText(slopeOf(sh.pts[0], sh.pts[1]))}.`;
}

/** Notes that tie an image back to the shape it came from. */
function relate(sh, prev) {
  const T = sh.T;
  if (isLinearKind(sh.kind)) {
    let size = '';
    if (sh.kind === 'segment') {
      if (T.type === 'dilate') size = `Its length is ${fmtFrac(T.p.k)} times the length of ${prev.name}. `;
      else if (T.type === 'stretch') {
        const [along, across] = T.p.dir === 'h' ? ['Horizontal', 'vertical'] : ['Vertical', 'horizontal'];
        size = `${along} distances are ${fmtFrac(T.p.k)} times those in ${prev.name}; ${across} distances stay the same. `;
      } else size = `Same length as ${prev.name}: a ${MOVE_WORDS[T.type]} doesn't change size. `;
    }
    sh.lenNote = size + slopeRelation(sh, prev);
    return;
  }
  if (T.type === 'dilate') {
    const k = fmtFrac(T.p.k);
    sh.lenNote = `Every length is ${k} times the length in ${prev.name}.`;
    sh.check = `Check: ${T.p.k.d === 1 ? k + '²' : `(${k})²`} × ${prev.areaStr} = ${sh.areaStr}`;
    sh.areaNote = `k² × area of ${prev.name}`;
  } else if (T.type === 'stretch') {
    const k = fmtFrac(T.p.k), [along, across] = T.p.dir === 'h' ? ['Horizontal', 'vertical'] : ['Vertical', 'horizontal'];
    sh.lenNote = `${along} lengths are ${k} times those in ${prev.name}; ${across} lengths stay the same. Slanted sides change by other amounts.`;
    sh.check = `Check: ${k} × ${prev.areaStr} = ${sh.areaStr}`;
    sh.areaNote = `k × area of ${prev.name}`;
  } else {
    const word = MOVE_WORDS[T.type];
    sh.lenNote = `Same lengths as ${prev.name}: a ${word} doesn't change size.`;
    sh.areaNote = `Same area as ${prev.name}: a ${word} doesn't change size.`;
  }
}

function buildShapes() {
  if (!state.pts.length) return [];
  const lists = chainFrom(state.pts) || [state.pts];
  const out = lists.map((pts, idx) => describe(pts, idx));
  out.forEach((sh, i) => { if (i > 0) relate(sh, out[i - 1]); });
  return out;
}

/* ------------------------------------------------------------
   8. Sizing the plane
   The <svg> fills its box and its units are css pixels. Every size
   below comes from the box's own type size (--fs-board-label), so
   the labels stay readable from the back on a projector.
   ------------------------------------------------------------ */

function measure() {
  const W = Math.max(stage.clientWidth, 50), H = Math.max(stage.clientHeight, 50);
  const fs = parseFloat(getComputedStyle(stage).fontSize) || 18;
  const v = VIEWS[ui.view], all = ui.view === 'all';
  const padX = fs * (all ? .85 : 1.75), padY = fs * (all ? .5 : 1.25);
  const size = Math.max(40, Math.min(W - padX * 2, H - padY * 2));
  const unit = size / (v.x1 - v.x0);
  geo = {
    W, H, fs, unit, size,
    left: (W - size) / 2, top: (H - size) / 2,
    dot: clamp(fs * .27, 5, unit * .3),
    tol: clamp(unit * .38, 9, 18)
  };
  geo.hitR = Math.max(geo.dot + 4, unit * .45);

  svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
  const set = (name, px) => svg.style.setProperty(name, px.toFixed(2) + 'px');
  set('--sw-grid', Math.max(1, fs * .04));
  set('--sw-grid-five', Math.max(1.6, fs * .07));
  set('--sw-axis', Math.max(2.4, fs * .11));
  set('--sw-side', Math.max(3, fs * .14));
  set('--sw-aux', Math.max(2.2, fs * .1));
  set('--sw-halo', Math.max(2, fs * .08));
}

const view = () => VIEWS[ui.view];
const X = x => geo.left + (x - view().x0) * geo.unit;
const Y = y => geo.top + (view().y1 - y) * geo.unit;
const toPx = P => ({ x: X(P.x), y: Y(P.y) });

function eventPx(ev) {
  const r = svg.getBoundingClientRect();
  return { x: (ev.clientX - r.left) * (geo.W / r.width), y: (ev.clientY - r.top) * (geo.H / r.height) };
}

const toWorld = p => ({ x: view().x0 + (p.x - geo.left) / geo.unit, y: view().y1 - (p.y - geo.top) / geo.unit });

function inView(P) {
  const v = view();
  return P.x >= v.x0 && P.x <= v.x1 && P.y >= v.y0 && P.y <= v.y1;
}

/* ------------------------------------------------------------
   9. Drawing
   ------------------------------------------------------------ */

function el(tag, attrs, parent) {
  const node = document.createElementNS(NS, tag);
  for (const k in attrs) {
    if (attrs[k] === undefined || attrs[k] === null) continue;
    if (k === 'text') node.textContent = attrs[k];
    else if (k === 'c') node.style.setProperty('--c', attrs[k]);
    else node.setAttribute(k, attrs[k]);
  }
  if (parent) parent.appendChild(node);
  return node;
}

function initSvg() {
  svg.textContent = '';
  const defs = el('defs', {}, svg);
  // Shapes are clipped to the grid; points and labels get a margin so edge points stay whole.
  el('rect', { id: 'plotClipRect' }, el('clipPath', { id: 'plotClip' }, defs));
  el('rect', { id: 'pointClipRect' }, el('clipPath', { id: 'pointClip' }, defs));
  planeLayer = el('g', { class: 'plane-layer' }, svg);
  contentLayer = el('g', { class: 'content-layer' }, svg);
}

let numBoxes = [];      // where the axis numbers are, so point letters keep off them

const boxAround = (cx, cy, w, h) => ({ x0: cx - w / 2, x1: cx + w / 2, y0: cy - h / 2, y1: cy + h / 2 });
const textWidth = (t, fs) => [...t].reduce((s, ch) => s + (/[′″‴⁗.,()°]/.test(ch) ? .32 : /[WMmw%]/.test(ch) ? .9 : .63), 0) * fs;

function drawPlane() {
  planeLayer.textContent = '';
  numBoxes = [];
  const v = view(), g = planeLayer, fs = geo.fs, all = ui.view === 'all';
  const L = geo.left, T = geo.top, S = geo.size;
  const clipTo = (id, m) => {
    const r = $(id);
    r.setAttribute('x', L - m); r.setAttribute('y', T - m);
    r.setAttribute('width', S + 2 * m); r.setAttribute('height', S + 2 * m);
  };
  clipTo('plotClipRect', 0);
  clipTo('pointClipRect', fs * 1.6);

  el('rect', { class: 'plot-bg', x: L, y: T, width: S, height: S }, g);
  for (let x = v.x0; x <= v.x1; x++) {
    if (x) el('line', { class: 'grid-line' + (x % 5 === 0 ? ' five' : ''), x1: X(x), y1: T, x2: X(x), y2: T + S }, g);
  }
  for (let y = v.y0; y <= v.y1; y++) {
    if (y) el('line', { class: 'grid-line' + (y % 5 === 0 ? ' five' : ''), x1: L, y1: Y(y), x2: L + S, y2: Y(y) }, g);
  }
  el('line', { class: 'axis', x1: L, y1: Y(0), x2: L + S, y2: Y(0) }, g);
  el('line', { class: 'axis', x1: X(0), y1: T, x2: X(0), y2: T + S }, g);

  // Numbers by fives; by ones when a quadrant makes the squares big enough.
  const step = geo.unit >= fs * 1.6 ? 1 : 5;
  const above = v.y1 === 0, right = v.x1 === 0;       // the axis runs along the top (III, IV) or right edge (II, III)
  const xRow = Y(0) + (above ? -1 : 1) * fs * .68, yCol = X(0) + (right ? 1 : -1) * fs * .3;
  const num = (x, y, t, anchor) => {
    el('text', { class: 'axis-num', x, y, 'text-anchor': anchor, text: t }, g);
    const w = textWidth(t, fs);
    numBoxes.push(boxAround(anchor === 'middle' ? x : anchor === 'end' ? x - w / 2 : x + w / 2, y, w, fs * .8));
  };
  for (let x = v.x0; x <= v.x1; x++) if (x && x % step === 0) num(X(x), xRow, fmtInt(x), 'middle');
  for (let y = v.y0; y <= v.y1; y++) if (y && y % step === 0) num(yCol, Y(y), fmtInt(y), right ? 'start' : 'end');
  if (!all) num(yCol, xRow, '0', right ? 'start' : 'end');

  // Axis names, just inside the ends
  const xEnd = v.x1 > 0 ? L + S - fs * .45 : L + fs * .45, yEnd = v.y1 > 0 ? T + fs * .5 : T + S - fs * .5;
  el('text', { class: 'axis-name is-x', x: xEnd, y: Y(0) + (above ? 1 : -1) * fs * .55, 'text-anchor': 'middle', text: 'x' }, g);
  el('text', { class: 'axis-name is-y', x: X(0) + (right ? -1 : 1) * fs * .55, y: yEnd, 'text-anchor': 'middle', text: 'y' }, g);
}

function polyPoints(pts) { return pts.map(P => `${X(P.x)},${Y(P.y)}`).join(' '); }

function arrowHead(g, from, to, c, cls) {
  const a = toPx(from), b = toPx(to);
  const dx = b.x - a.x, dy = b.y - a.y, len = Math.hypot(dx, dy);
  if (len < 1) return;
  const ux = dx / len, uy = dy / len, s = Math.max(9, geo.fs * .42);
  el('polygon', {
    class: 'guide-head' + (cls || ''), c,
    points: `${b.x},${b.y} ${b.x - ux * s - uy * s * .55},${b.y - uy * s + ux * s * .55} ${b.x - ux * s + uy * s * .55},${b.y - uy * s - ux * s * .55}`
  }, g);
}

function centerMarker(g, C) {
  const p = toPx(C), r = geo.dot * 1.15;
  el('circle', { class: 'center-ring', cx: p.x, cy: p.y, r }, g);
  el('circle', { class: 'center-dot', cx: p.x, cy: p.y, r: r * .38 }, g);
}

/* What the labels must keep off: filled while the picture is drawn, used by placeLabels(). */
let busy = { segs: [], boxes: [], dots: [] };

const addSeg = (a, b, w) => busy.segs.push({ a: toPx(a), b: toPx(b), w });

/** An arrow from a point to its image, stopping short of the image's dot so the head shows. */
function arrowLine(g, from, to, c, cls) {
  if (same(from, to)) return;
  const p = toPx(from), q = toPx(to), len = Math.hypot(q.x - p.x, q.y - p.y);
  const cut = Math.min(geo.dot * 1.35, len / 2);
  const end = toWorld({ x: q.x - (q.x - p.x) / len * cut, y: q.y - (q.y - p.y) / len * cut });
  const stop = toWorld({ x: q.x - (q.x - p.x) / len * (cut + geo.fs * .2), y: q.y - (q.y - p.y) / len * (cut + geo.fs * .2) });
  el('line', { class: 'guide-arrow' + cls, c, x1: p.x, y1: p.y, x2: X(stop.x), y2: Y(stop.y) }, g);
  arrowHead(g, from, end, c, cls);
  addSeg(from, to, 1);
}

/** The mirror of a reflection, or the line a stretch leaves in place: a point on it, its direction and its name. */
function fixedLine(T) {
  const p = T.p, L = p.line;
  if (T.type === 'stretch') {
    const h = p.dir === 'h';
    return { A: h ? { x: p.a, y: 0 } : { x: 0, y: p.a }, D: h ? { x: 0, y: 1 } : { x: 1, y: 0 }, name: p.a ? `${h ? 'x' : 'y'} = ${fmtInt(p.a)}` : h ? 'y-axis' : 'x-axis' };
  }
  const O = { x: 0, y: 0 }, H = { x: 1, y: 0 }, V = { x: 0, y: 1 };
  if (L === 'x-axis') return { A: O, D: H, name: 'x-axis' };
  if (L === 'y-axis') return { A: O, D: V, name: 'y-axis' };
  if (L === 'y=x') return { A: O, D: { x: 1, y: 1 }, name: 'y = x' };
  if (L === 'y=-x') return { A: O, D: { x: 1, y: -1 }, name: `y = ${MINUS}x` };
  if (L === 'x=k') return { A: { x: p.k, y: 0 }, D: V, name: `x = ${fmtInt(p.k)}` };
  if (L === 'y=k') return { A: { x: 0, y: p.k }, D: H, name: `y = ${fmtInt(p.k)}` };
  return { A: { x: 0, y: p.b }, D: { x: 1, y: p.m }, name: lineText(p.m, p.b) };
}

const svgFrac = f => VULGAR[f.n + '/' + f.d] || fmtFrac(f);

/**
 * The picture that explains a move, for every corner of the shape:
 *   translation  an arrow from each point to its image
 *   reflection   the mirror, and arrows that cross it at right angles
 *   rotation     the center, and an arc from each point to its image
 *   dilation     the center, a ray through each point, and the arrows along them
 *   stretch      the line that stays put, and arrows straight away from it
 * The corner shown large in the panel (`loud`) gets the thick arrow.
 * Returns the names to write on the plane.
 */
function drawGuide(g, T, from, to, c, loud) {
  const names = [], cls = i => (i === loud ? ' is-loud' : '');
  if (T.type === 'reflect' || T.type === 'stretch') {
    const { A, D, name } = fixedLine(T), ends = lineInView(A, { x: A.x + D.x, y: A.y + D.y });
    if (ends) {
      el('line', { class: 'guide-mirror', c, x1: X(ends[0].x), y1: Y(ends[0].y), x2: X(ends[1].x), y2: Y(ends[1].y) }, g);
      addSeg(ends[0], ends[1], 1.4);
      names.push({ text: name, c, line: ends });
    }
    from.forEach((P, i) => {
      if (same(P, to[i])) return;        // a point on the line is its own image
      arrowLine(g, P, to[i], c, cls(i));
      if (T.type === 'stretch') return;
      const mid = { x: (P.x + to[i].x) / 2, y: (P.y + to[i].y) / 2 };
      drawRightMark(g, { at: mid, u: { x: mid.x + D.x, y: mid.y + D.y }, w: to[i] });
    });
  } else if (T.type === 'translate') {
    from.forEach((P, i) => arrowLine(g, P, to[i], c, cls(i)));
  } else if (T.type === 'rotate') {
    const C = { x: T.p.cx, y: T.p.cy }, pc = toPx(C);
    const ccw = T.p.deg === 180 || T.p.dir !== 'cw';      // counterclockwise on screen = negative svg angle
    const arm = same(from[loud] || C, C) ? from.findIndex(P => !same(P, C)) : loud;
    from.forEach((P, i) => {
      if (same(P, C)) return;
      const a = toPx(P), r = Math.hypot(a.x - pc.x, a.y - pc.y), a0 = Math.atan2(a.y - pc.y, a.x - pc.x);
      const turn = (ccw ? -1 : 1) * T.p.deg * Math.PI / 180, gap = (geo.dot * 1.35) / r * Math.sign(turn), tail = (geo.fs * .34) / r * Math.sign(turn);
      const at = t => ({ x: pc.x + r * Math.cos(t), y: pc.y + r * Math.sin(t) });
      if (i === arm) [P, to[i]].forEach(Q => {
        el('line', { class: 'guide-line', c, x1: pc.x, y1: pc.y, x2: X(Q.x), y2: Y(Q.y) }, g);
        addSeg(C, Q, .8);
      });
      const e = at(a0 + turn - gap - tail / 2), s = at(a0);
      el('path', { class: 'guide-arrow' + cls(i), c, d: `M${s.x},${s.y} A${r},${r} 0 ${T.p.deg > 180 ? 1 : 0} ${turn < 0 ? 0 : 1} ${e.x},${e.y}` }, g);
      arrowHead(g, toWorld(at(a0 + turn - gap - tail)), toWorld(at(a0 + turn - gap)), c, cls(i));
      for (let k = 0; k < 6; k++) busy.segs.push({ a: at(a0 + turn * k / 6), b: at(a0 + turn * (k + 1) / 6), w: .7 });
      if (i === arm) names.push({ text: T.p.deg + '°', c, spots: [.5, .4, .6, .3, .7].flatMap(t => [r + geo.fs * .9, r - geo.fs * .9].map(q => ({ x: pc.x + q * Math.cos(a0 + turn * t), y: pc.y + q * Math.sin(a0 + turn * t) }))) });
    });
    centerMarker(g, C);
    busy.dots.push(pc);
  } else if (T.type === 'dilate') {
    const C = { x: T.p.cx, y: T.p.cy }, p = toPx(C), f = geo.fs;
    from.forEach((P, i) => {
      const far = d2(C, to[i]) >= d2(C, P) ? to[i] : P;
      el('line', { class: 'guide-line', c, x1: X(C.x), y1: Y(C.y), x2: X(far.x), y2: Y(far.y) }, g);
      addSeg(C, far, .8);
      arrowLine(g, P, to[i], c, cls(i));
    });
    centerMarker(g, C);
    busy.dots.push(p);
    const t = '× ' + svgFrac(T.p.k), w = textWidth(t, f) / 2 + f * .4;
    names.push({ text: t, c, spots: [[-1, .8], [-1, -.8], [1, .8], [1, -.8], [0, 1.2], [0, -1.2]].map(([a, b]) => ({ x: p.x + a * w, y: p.y + b * f })) });
  }
  if (T.type === 'stretch' && names[0]) names[0].text += (T.p.dir === 'h' ? ' ↔ ' : ' ↕ ') + '× ' + svgFrac(T.p.k);
  return names;
}

function drawRightMark(g, mk) {
  const at = toPx(mk.at), u = toPx(mk.u), w = toPx(mk.w);
  const unit = p => { const dx = p.x - at.x, dy = p.y - at.y, l = Math.hypot(dx, dy) || 1; return { x: dx / l, y: dy / l }; };
  const a = unit(u), b = unit(w), s = Math.min(geo.fs * .42, geo.unit * .45);
  el('path', {
    class: 'right-mark',
    d: `M${at.x + a.x * s},${at.y + a.y * s} L${at.x + (a.x + b.x) * s},${at.y + (a.y + b.y) * s} L${at.x + b.x * s},${at.y + b.y * s}`
  }, g);
  busy.segs.push({ a: at, b: { x: at.x + (a.x + b.x) * s, y: at.y + (a.y + b.y) * s }, w: 1.6 });
}

/** A line runs across the whole view, with an arrowhead at each edge to show it keeps going. */
function drawLine(g, sh, cls) {
  const key = `s${sh.idx}:e0`, ends = lineInView(sh.pts[0], sh.pts[1]);
  if (!ends) return;
  const [a, b] = ends;
  el('line', { class: 'side-glow', 'data-key': key, x1: X(a.x), y1: Y(a.y), x2: X(b.x), y2: Y(b.y) }, g);
  el('line', { class: 'side' + cls, c: sh.color, 'data-key': key, x1: X(a.x), y1: Y(a.y), x2: X(b.x), y2: Y(b.y) }, g);
  arrowHead(g, a, b, sh.color);
  arrowHead(g, b, a, sh.color);
  addSeg(a, b, 1.6);
}

/** How a shape is drawn: the one before a move is dashed, shapes outside the move on show fade back. */
function drawClass(sh) {
  const pair = shownPair();
  let cls = sh.idx === newIdx ? ' is-new' : '';
  if (sh.idx === selected) cls += ' is-selected';
  if (pair && !ui.form) cls += sh === pair.prev ? ' is-before' : sh === pair.img ? '' : ' is-far';
  if (ui.form && sh.idx !== shapes.length - 1) cls += ' is-far';
  return cls;
}

function drawShapeBody(g, sh) {
  const c = sh.color, k = 's' + sh.idx, P = sh.pts, cls = drawClass(sh);
  if (sh.kind === 'line') {
    if (P.length === 2) drawLine(g, sh, cls);
    return;
  }
  if (sh.kind === 'circle') {
    if (P.length === 2) {
      const r = Math.sqrt(d2(P[0], P[1])) * geo.unit;
      el('circle', { class: 'shape-fill' + cls, c, 'data-key': k, cx: X(P[0].x), cy: Y(P[0].y), r }, g);
      el('circle', { class: 'side-glow', 'data-key': k + ':c', cx: X(P[0].x), cy: Y(P[0].y), r }, g);
      el('circle', { class: 'side' + cls, c, 'data-key': k + ':c', cx: X(P[0].x), cy: Y(P[0].y), r }, g);
    }
    return;
  }
  if (sh.complete && sh.kind !== 'segment') el('polygon', { class: 'shape-fill' + cls, c, 'data-key': k, points: polyPoints(P) }, g);
  sh.sides.forEach(s => {
    const a = P[s.i], b = P[s.j], key = `${k}:${s.key}`;
    el('line', { class: 'side-glow', 'data-key': key, x1: X(a.x), y1: Y(a.y), x2: X(b.x), y2: Y(b.y) }, g);
    el('line', { class: 'side' + cls, c, 'data-key': key, x1: X(a.x), y1: Y(a.y), x2: X(b.x), y2: Y(b.y) }, g);
    addSeg(a, b, 1.6);
  });
}

/** Heights, diagonals and the radius: dashed orange, on the Lengths and Area views only. */
function drawAux(g, sh) {
  const c = sh.color, k = 's' + sh.idx, names = [];
  sh.aux.forEach(ax => {
    const key = `${k}:x${ax.key}`;
    if (ax.ext) el('line', { class: 'aux is-ext', x1: X(ax.ext[0].x), y1: Y(ax.ext[0].y), x2: X(ax.ext[1].x), y2: Y(ax.ext[1].y) }, g);
    el('line', { class: 'aux-halo', x1: X(ax.a.x), y1: Y(ax.a.y), x2: X(ax.b.x), y2: Y(ax.b.y) }, g);
    el('line', { class: 'aux', c, 'data-key': key, x1: X(ax.a.x), y1: Y(ax.a.y), x2: X(ax.b.x), y2: Y(ax.b.y) }, g);
    addSeg(ax.a, ax.b, 1);
    if (ax.mark) drawRightMark(g, ax.mark);
    if (ax.key === 'h' || ax.key === 'r') {
      const a = toPx(ax.a), b = toPx(ax.b), l = Math.hypot(b.x - a.x, b.y - a.y) || 1, q = geo.fs * .62;
      const nx = -(b.y - a.y) / l * q, ny = (b.x - a.x) / l * q;
      names.push({ text: ax.label, cls: ' is-measure', spots: [.5, .35, .65].flatMap(t => [1, -1].map(s => ({ x: a.x + (b.x - a.x) * t + nx * s, y: a.y + (b.y - a.y) * t + ny * s }))) });
    }
  });
  sh.marks.forEach(mk => drawRightMark(g, mk));
  return names;
}

function drawDots(g, sh) {
  const c = sh.color, k = 's' + sh.idx, cls = drawClass(sh);
  sh.pts.forEach((P, i) => {
    const key = `${k}:p${i}`, p = toPx(P);
    el('circle', { class: 'pt-ring', c, 'data-key': key, cx: p.x, cy: p.y, r: geo.dot * 1.8 }, g);
    el('circle', { class: 'pt-dot' + cls, c, 'data-key': key, cx: p.x, cy: p.y, r: geo.dot }, g);
    if (inView(P)) busy.dots.push(p);
  });
}

function drawGhost(g, pts, sh) {
  const c = sh.color;
  if (sh.kind === 'circle') {
    el('circle', { class: 'ghost', c, cx: X(pts[0].x), cy: Y(pts[0].y), r: Math.sqrt(d2(pts[0], pts[1])) * geo.unit }, g);
  } else if (isLinearKind(sh.kind)) {
    const ends = sh.kind === 'line' ? lineInView(pts[0], pts[1]) : pts;
    if (ends) el('line', { class: 'ghost', c, x1: X(ends[0].x), y1: Y(ends[0].y), x2: X(ends[1].x), y2: Y(ends[1].y) }, g);
  } else {
    el('polygon', { class: 'ghost', c, points: polyPoints(pts) }, g);
  }
}

/** Does the segment pass through the box? */
function segHits({ a, b }, bx) {
  let t0 = 0, t1 = 1;
  for (const [p, d, lo, hi] of [[a.x, b.x - a.x, bx.x0, bx.x1], [a.y, b.y - a.y, bx.y0, bx.y1]]) {
    if (Math.abs(d) < 1e-9) { if (p < lo || p > hi) return false; continue; }
    const s = (lo - p) / d, e = (hi - p) / d;
    t0 = Math.max(t0, Math.min(s, e));
    t1 = Math.min(t1, Math.max(s, e));
  }
  return t0 < t1;
}

const overlap = (a, b) => Math.max(0, Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0)) * Math.max(0, Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0));

/** How badly a label in this box would cover, or be covered by, something else. */
function clutter(bx) {
  const area = (bx.x1 - bx.x0) * (bx.y1 - bx.y0);
  let s = 0;
  busy.boxes.forEach(b => { const o = overlap(bx, b); if (o) s += 8 + 20 * o / area; });
  numBoxes.forEach(b => { if (overlap(bx, b)) s += 3; });
  busy.dots.forEach(d => { const r = geo.dot; if (d.x + r > bx.x0 && d.x - r < bx.x1 && d.y + r > bx.y0 && d.y - r < bx.y1) s += 5; });
  busy.segs.forEach(g => { if (segHits(g, bx)) s += g.w; });
  const ax = [{ a: { x: geo.left, y: Y(0) }, b: { x: geo.left + geo.size, y: Y(0) } }, { a: { x: X(0), y: geo.top }, b: { x: X(0), y: geo.top + geo.size } }];
  ax.forEach(g => { if (segHits(g, bx)) s += 1.2; });
  if (bx.x0 < 0 || bx.x1 > geo.W || bx.y0 < 0 || bx.y1 > geo.H) s += 30;
  return s;
}

/** The direction that points away from the shape at one of its corners. */
function outward(pts, i, kind) {
  const P = toPx(pts[i]);
  if (pts.length < 2) return -Math.PI / 4;
  if (kind === 'circle') { const o = toPx(pts[0]), a = toPx(pts[1]); return Math.atan2(a.y - o.y, a.x - o.x) + (i ? 0 : Math.PI); }
  if (isLinearKind(kind)) {                       // beside the line: above it, or to the right of a vertical one
    const a = toPx(pts[0]), b = toPx(pts[1]);
    let dx = b.y - a.y, dy = a.x - b.x;
    if (dy > 0 || (dy === 0 && dx < 0)) { dx = -dx; dy = -dy; }
    return Math.atan2(dy, dx);
  }
  const c = toPx(centroid(pts));
  return Math.atan2(P.y - c.y, P.x - c.x);
}

/** Letters go beside their points, on the clearest side; names of mirrors and turns go in the clearest of their spots. */
function placeLabels(g, points, names) {
  const fs = geo.fs, h = fs * .82;
  names.forEach(n => {
    const w = textWidth(n.text, fs);
    let spots = n.spots;
    if (n.line) {                                 // beside the line, nearest its top right end
      const [a, b] = n.line.map(toPx), l = Math.hypot(b.x - a.x, b.y - a.y) || 1, ux = (b.x - a.x) / l, uy = (b.y - a.y) / l;
      const off = Math.abs(uy) * w / 2 + Math.abs(ux) * h / 2 + fs * .3;
      spots = [];
      for (let t = .04; t < 1; t += .06) [1, -1].forEach(s => {
        const x = a.x + (b.x - a.x) * t - uy * s * off, y = a.y + (b.y - a.y) * t + ux * s * off;
        if (x - w / 2 > geo.left && x + w / 2 < geo.left + geo.size && y - h / 2 > geo.top && y + h / 2 < geo.top + geo.size) spots.push({ x, y, cost: (y - x) / (geo.W + geo.H) });
      });
    }
    let best = null, bestCost = Infinity;
    (spots || []).forEach((p, i) => {
      const cost = clutter(boxAround(p.x, p.y, w, h)) + (p.cost === undefined ? i * .15 : p.cost * 3);
      if (cost < bestCost) { bestCost = cost; best = p; }
    });
    if (!best) return;
    busy.boxes.push(boxAround(best.x, best.y, w, h));
    el('text', { class: 'guide-label' + (n.cls || ''), c: n.c, x: best.x, y: best.y, 'text-anchor': 'middle', text: n.text }, g);
  });

  points.forEach(({ pts, i, label, c, kind, cls, key }) => {
    if (!inView(pts[i])) return;
    const P = toPx(pts[i]), w = textWidth(label, fs), out = outward(pts, i, kind);
    let best = null, bestCost = Infinity;
    for (let k = 0; k < 16; k++) for (const gap of [.14, .42]) {
      const a = k * Math.PI / 8, r = geo.dot + fs * gap;
      const x = P.x + Math.cos(a) * (r + w / 2), y = P.y + Math.sin(a) * (r + h / 2);
      const cost = clutter(boxAround(x, y, w, h)) + .9 * (1 - Math.cos(a - out)) + gap;
      if (cost < bestCost) { bestCost = cost; best = { x, y }; }
    }
    busy.boxes.push(boxAround(best.x, best.y, w, h));
    el('text', { class: 'pt-label' + cls, c, 'data-key': key, x: best.x, y: best.y, text: label }, g);
  });
}

function drawContent() {
  contentLayer.textContent = '';
  busy = { segs: [], boxes: [], dots: [] };
  const g = el('g', { 'clip-path': 'url(#plotClip)' }, contentLayer);
  const top = el('g', { 'clip-path': 'url(#pointClip)' }, contentLayer);
  const last = shapes.length - 1, pair = shownPair();
  const names = [], points = [];
  let mirror = '';

  // Images under the original, so the original is always on top to drag.
  for (let i = last; i >= 0; i--) drawShapeBody(g, shapes[i]);

  if (!ui.form && ui.tab !== 'coords' && state.complete && !ui.editing) {
    (pair ? [pair.prev, pair.img] : shapes).forEach(sh => names.push(...drawAux(g, sh)));
  }

  const guide = (T, from, to, c) => {
    if (T.type === 'reflect') mirror = T.p.line;
    if (T.type === 'stretch' && !T.p.a) mirror = T.p.dir === 'h' ? 'y-axis' : 'x-axis';
    names.push(...drawGuide(g, T, from, to, c, Math.min(ui.corner, from.length - 1)));
  };
  let ghost = null;
  if (ui.form && ui.preview && last >= 0) {
    // the move being set up in the panel
    const src = shapes[last], img = applyT(ui.preview, src.pts);
    ghost = { idx: last + 1, kind: src.kind, color: colorOf(last + 1), labels: labelsFor(img.length, last + 1), pts: img };
    drawGhost(g, img, ghost);
    guide(ui.preview, src.pts, img, ghost.color);
  } else if (pair && ui.tab === 'coords' && !ui.editing) {
    guide(pair.img.T, pair.prev.pts, pair.img.pts, pair.img.color);
  }
  svg.classList.toggle('names-x-axis', mirror === 'x-axis');
  svg.classList.toggle('names-y-axis', mirror === 'y-axis');

  // Live feedback while turning or resizing.
  if (drag && drag.moved && drag.type === 'rotate') {
    drawGhost(g, drag.free, shapes[0]);
    centerMarker(g, drag.C);
  } else if (drag && drag.moved && drag.type === 'dilate') {
    state.pts.forEach(P => el('line', { class: 'guide-line', c: shapes[0].color, x1: X(drag.C.x), y1: Y(drag.C.y), x2: X(P.x), y2: Y(P.y) }, g));
    centerMarker(g, drag.C);
  }

  for (let i = last; i >= 0; i--) drawDots(top, shapes[i]);
  if (ghost) ghost.pts.forEach(P => { if (inView(P)) busy.dots.push(toPx(P)); });

  // Letters for the shapes on show; the ones faded back go without.
  const lettered = ghost ? [shapes[last], ghost] : pair && !ui.editing && !ui.form ? [pair.prev, pair.img] : shapes;
  lettered.forEach(sh => sh.pts.forEach((P, i) => points.push({
    pts: sh.pts, i, label: sh.labels[i], c: sh.color, kind: sh.kind, cls: sh === ghost ? ' is-ghost' : sh.idx === newIdx ? ' is-new' : '', key: sh === ghost ? null : `s${sh.idx}:p${i}`
  })));
  placeLabels(top, points, names);
  newIdx = -1;                                   // the fade-in plays once
  paintHighlight();
}

/* ------------------------------------------------------------
   10. Highlighting (plane ⇄ panel)
   ------------------------------------------------------------ */

function setHL(key) {
  if (ui.hl === key) return;
  ui.hl = key;
  paintHighlight();
}

function paintHighlight() {
  document.querySelectorAll('#tool .is-hl').forEach(n => n.classList.remove('is-hl'));
  if (!ui.hl) return;
  document.querySelectorAll(`#tool [data-key~="${ui.hl}"]`).forEach(n => {
    n.classList.add('is-hl');
    if (n.dataset.key.includes(' ')) n.dataset.key.split(' ').forEach(k => svg.querySelectorAll(`[data-key="${k}"]`).forEach(m => m.classList.add('is-hl')));
  });
}

/* ------------------------------------------------------------
   11. The panel: what the shapes measure
   ------------------------------------------------------------ */

function esc(s) { return String(s).replace(/[&<>"]/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[ch]); }

const stack = (a, b) => `<span class="stacked"><span>${a}</span><span>${b}</span></span>`;

/** Text to HTML with real stacked fractions: 2/3, (3/2)x, 2√5/5, and ⟦−4|−6⟧ for a slope not yet simplified. */
function math(s) {
  return esc(s)
    .replace(/⟦(.+?)\|(.+?)⟧/g, (_, a, b) => stack(a, b))
    .replace(/\((\d+)\/(\d+)\)(?=[xy])/g, (_, a, b) => stack(a, b))
    .replace(/(\d*√\d+|\d+)\/(\d+)/g, (_, a, b) => stack(a, b));
}

const tint = sh => `style="--c: ${sh.color}"`;
const nameOf = sh => `<b class="sh" ${tint(sh)}>${esc(sh.short)}</b>`;
const xy = P => `<span class="xy"><span>(${fmtInt(P.x)},</span> <span>${fmtInt(P.y)})</span></span>`;

function coordsHtml(pair) {
  if (!pair) {
    const sh = shapes[0], many = sh.pts.length > 5;
    return `<ul class="points${many ? ' is-many' : ''}" ${tint(sh)}>` +
      sh.pts.map((P, i) => `<li class="big-pt" data-key="s0:p${i}"><b>${sh.labels[i]}</b> ${xy(P)}</li>`).join('') + '</ul>';
  }
  const { prev, img, step } = pair, n = prev.pts.length, k = Math.min(ui.corner, n - 1);
  const big = (sh, i) => `<div class="big-pt" ${tint(sh)} data-key="s${sh.idx}:p${i}"><b>${sh.labels[i]}</b>${xy(sh.pts[i])}</div>`;
  const rest = prev.pts.map((P, i) => (i === k ? '' :
    `<li><button type="button" class="pt-row" data-corner="${i}" data-key="s${step - 1}:p${i} s${step}:p${i}">` +
    `<span ${tint(prev)}><b>${prev.labels[i]}</b> ${xy(P)}</span> → <span ${tint(img)}><b>${img.labels[i]}</b> ${xy(img.pts[i])}</span></button></li>`)).join('');
  return `<p class="move-title">${math(img.T.title)}</p>
    <p class="rule">${ruleHtml(img.T.rule)}</p>
    <div class="pair">${big(prev, k)}${big(img, k)}</div>
    <ul class="rest">${rest}</ul>`;
}

/** The rule may break after the arrow, never inside a pair. */
const ruleHtml = rule => rule.split(' → ').map(part => `<span class="nb">${math(part)}</span>`).join(' → ');

function lengthRows(sh, wide) {
  const k = 's' + sh.idx, rows = [];
  const row = (key, big, approx, small, aux) => rows.push(
    `<li class="len${aux ? ' is-aux' : ''}"${key ? ` data-key="${k}:${key}"` : ''}><span class="len-big">${math(big)}${wide && approx ? ` <span class="nb">${approx}</span>` : ''}</span>` +
    `<small>${[wide ? '' : approx, small].filter(Boolean).map(math).join(' · ')}</small></li>`);
  const approx = L => { const s = fmtLen(L), full = fmtLenFull(L); return full === s ? '' : full.slice(s.length + 1); };
  sh.sides.forEach(s => row(s.key, `${s.label} = ${fmtLen(s.L)}`, approx(s.L), s.note || s.work));
  sh.aux.forEach(ax => row('x' + ax.key, `${ax.label} = ${fmtLen(ax.L)}`, approx(ax.L), [ax.note, ax.work].filter(Boolean).join(' · '), true));
  sh.extras.forEach(x => row(x.graph ? x.key : '', x.big, x.approx, [x.work, x.note].filter(Boolean).join(' · ')));
  return `<ul class="lens" ${tint(sh)}><li class="col-head">${nameOf(sh)}</li>${rows.join('')}</ul>`;
}

function lengthsHtml(pair) {
  if (!pair) return lengthRows(shapes[0], true);
  return `<div class="cols">${lengthRows(pair.prev)}${lengthRows(pair.img)}</div>` +
    (pair.img.lenNote ? `<p class="fact-note">${math(pair.img.lenNote)}</p>` : '');
}

function areaHtml(pair) {
  const one = sh => {
    const a = sh.area;
    if (!a) return '';
    const work = [a.formula].concat(a.lines).join(' ').replace(/^A = /, 'A = ');
    return `<div class="area" ${tint(sh)} data-key="s${sh.idx}">${nameOf(sh)}` +
      (a.result ? `<p class="area-big${a.result.length > 4 ? ' is-long' : ''}">${math(a.result)} <span class="nb">square units</span></p>` : '') +
      `<p class="work-line">${a.method ? esc(a.method) + '.<br>' : ''}${math(work)}</p>` +
      (a.warn ? `<p class="fact-note is-warn">${esc(a.warn)}</p>` : '') + (a.note ? `<p class="fact-note">${esc(a.note)}</p>` : '') + '</div>';
  };
  if (!pair) return one(shapes[0]);
  const { prev, img } = pair;
  return one(prev) + one(img) + (img.check ? `<p class="check">${math(img.check)}</p>` : '') + (img.areaNote ? `<p class="fact-note">${math(img.areaNote)}</p>` : '');
}

function renderFacts() {
  const pair = shownPair(), noArea = isLinearMode();
  if (noArea && ui.tab === 'area') ui.tab = 'coords';
  tabBtns.forEach(b => {
    b.setAttribute('aria-pressed', String(b.dataset.tab === ui.tab));
    if (b.dataset.tab === 'area') b.hidden = noArea;
    if (b.dataset.tab === 'lengths') b.textContent = state.mode === 'line' ? 'Slope and equation' : state.mode === 'segment' ? 'Length and slope' : 'Lengths';
  });
  stepsEl.hidden = state.chain.length < 2;
  stepsEl.innerHTML = state.chain.map((T, i) =>
    `<button type="button" data-step="${i + 1}" aria-pressed="${!!pair && pair.step === i + 1}" aria-label="Move ${i + 1}: ${esc(T.title)}">${i + 1} ${MOVE_NAMES[T.type]}</button>`).join('');
  factsBody.innerHTML = ui.tab === 'coords' ? coordsHtml(pair) : ui.tab === 'lengths' ? lengthsHtml(pair) : areaHtml(pair);
}

factsBody.addEventListener('mouseover', ev => {
  const row = ev.target.closest('[data-key]');
  setHL(row ? row.dataset.key.split(' ')[0] : null);
});
factsBody.addEventListener('mouseleave', () => setHL(null));

factsBody.addEventListener('click', ev => {
  const b = ev.target.closest('[data-corner]');
  if (!b) return;
  ui.corner = +b.dataset.corner;
  render();
  const next = factsBody.querySelector('.pt-row');
  if (next) next.focus({ preventScroll: true });
});

tabBtns.forEach(b => b.addEventListener('click', () => { ui.tab = b.dataset.tab; note = ''; render(); }));

stepsEl.addEventListener('click', ev => {
  const b = ev.target.closest('[data-step]');
  if (!b) return;
  const n = +b.dataset.step;
  ui.step = n === state.chain.length ? 0 : n;
  render();
  stepsEl.querySelector(`[data-step="${n}"]`).focus();
});

/* ------------------------------------------------------------
   12. Controls and messages
   ------------------------------------------------------------ */

const example = () => (state.mode === 'custom' ? TEN.filter((_, i) => Math.floor((i + 1) * state.sides / 10) > Math.floor(i * state.sides / 10)) : EXAMPLES[state.mode])
  .map(([x, y]) => ({ x, y }));
const pointsText = pts => pts.map(P => `(${fmtInt(P.x)}, ${fmtInt(P.y)})`).join(' ');

/** What is wrong with where the shapes are, if anything: an image out of the quadrant or off the grid. */
function whereNote() {
  if (!state.complete || drag) return '';
  const last = shapes.length - 1, pair = shownPair();
  let pts, name;
  if (ui.form) {
    if (!ui.preview) return '';
    pts = applyT(ui.preview, shapes[last].pts); name = shortName(labelsFor(pts.length, last + 1));
  } else if (pair) { pts = pair.img.pts; name = pair.img.short; } else { pts = shapes[0].pts; name = shapes[0].short; }
  const bad = pts.filter(P => !inView(P)).length;
  if (!bad) return '';
  const part = bad < pts.length ? `Part of ${name}` : name;
  return ui.view === 'all' ? `${part} is off the grid.` : `${part} is outside this quadrant. Press All to see it.`;
}

function renderControls() {
  const working = state.complete && !ui.editing, last = shapes[shapes.length - 1];
  drawView.hidden = working;
  workView.hidden = !working;
  changeBtn.hidden = !working;
  $('backBtn').hidden = !ui.editing;
  sayEl.className = 'say' + (working ? '' : ' is-big');
  if (working) {
    sayEl.innerHTML = '<b>Drag</b> = change the original. <b>Buttons</b> = make an image.';
    $('movesNote').innerHTML = `Make an image of ${nameOf(last)}`;
  } else if (ui.editing) sayEl.textContent = 'Fix a point, or pick another shape.';
  else {
    const left = maxPts() - state.pts.length, word = TYPE_WORDS[state.mode];
    sayEl.textContent = state.mode === 'circle' ? (left === 2 ? 'Click the center of the circle.' : 'Click a point on the circle.')
      : !state.pts.length ? `Click ${left} grid points to make a ${word}.`
        : `${left} more ${left === 1 ? 'point' : 'points'} to go.`;
  }

  moveBtns.forEach(b => {
    const off = b.dataset.move === 'stretch' && state.mode === 'circle';
    setOff(b, off);
    b.title = off ? 'A stretched circle is an oval, and this tool can’t measure ovals' : '';
    b.setAttribute('aria-pressed', String(ui.form === b.dataset.move));
  });
  formView.hidden = !ui.form;
  factsView.hidden = !!ui.form;

  shapeRadios.forEach(r => { r.checked = r.value === state.mode; });
  $('sidesBox').hidden = state.mode !== 'custom';
  $('sidesOut').textContent = state.sides;
  setOff($('sidesDown'), state.sides <= MIN_SIDES);
  setOff($('sidesUp'), state.sides >= MAX_SIDES);
  if (document.activeElement !== ptsIn) ptsIn.value = pointsText(state.pts.length ? state.pts : example());
  $('placed').innerHTML = state.complete ? '' : (shapes[0] ? shapes[0].pts.map((P, i) => `<li ${tint(shapes[0])}><b>${shapes[0].labels[i]}</b> ${xy(P)}</li>`).join('') : '');

  setOff(undoBtn, !past.length && !ui.form && !ui.editing);
  viewBtns.forEach(b => b.setAttribute('aria-pressed', String(b.dataset.view === ui.view)));

  const msg = note || whereNote();
  noteEl.hidden = !msg;
  noteEl.textContent = msg;
  svg.setAttribute('aria-label', !shapes.length ? 'Coordinate plane from negative 10 to 10, empty'
    : 'Coordinate plane. ' + shapes.map(sh => `${sh.name}: ${sh.pts.map((P, i) => `${sh.labels[i]} (${P.x}, ${P.y})`).join(', ')}`).join('. '));
}

function flash(msg) {
  note = msg;
  renderControls();
}

function render() {
  shapes = buildShapes();
  if (selected >= shapes.length || !state.complete) { selected = -1; shapeAction.hidden = true; }
  drawContent();
  if (state.complete) renderFacts();
  renderControls();
}

/* ------------------------------------------------------------
   13. Pointer: placing, dragging, moving, turning, resizing
   ------------------------------------------------------------ */

/** What is under a pixel position. Points beat sides, sides beat helper lines, lines beat insides. */
function hitTest(p, baseOnly) {
  if (!shapes.length) return null;
  const order = baseOnly ? [shapes[0]] : [shapes[0], ...shapes.slice(1).reverse()];
  for (const sh of order) {
    for (let i = 0; i < sh.pts.length; i++) {
      const q = toPx(sh.pts[i]);
      if (Math.hypot(q.x - p.x, q.y - p.y) <= geo.hitR) return { sh, kind: 'p', i };
    }
  }
  const segDist = (a, b) => {
    const A = toPx(a), B = toPx(b), dx = B.x - A.x, dy = B.y - A.y, l2 = dx * dx + dy * dy || 1;
    const t = clamp(((p.x - A.x) * dx + (p.y - A.y) * dy) / l2, 0, 1);
    return Math.hypot(A.x + t * dx - p.x, A.y + t * dy - p.y);
  };
  for (const sh of order) {
    if (sh.kind === 'circle' && sh.pts.length === 2) {
      const o = toPx(sh.pts[0]), r = Math.sqrt(d2(sh.pts[0], sh.pts[1])) * geo.unit;
      if (Math.abs(Math.hypot(o.x - p.x, o.y - p.y) - r) <= geo.tol) return { sh, kind: 'c' };
    }
    if (sh.kind === 'line') {
      if (!sh.sides.length || !inView(toWorld(p))) continue;
      const A = toPx(sh.pts[0]), B = toPx(sh.pts[1]);
      const off = Math.abs((B.x - A.x) * (p.y - A.y) - (B.y - A.y) * (p.x - A.x)) / Math.hypot(B.x - A.x, B.y - A.y);
      if (off <= geo.tol) return { sh, kind: 'e', s: sh.sides[0] };
      continue;
    }
    for (const s of sh.sides) if (segDist(sh.pts[s.i], sh.pts[s.j]) <= geo.tol) return { sh, kind: 'e', s };
  }
  if (!baseOnly && ui.tab !== 'coords') {
    for (const sh of order) for (const ax of sh.aux) if (segDist(ax.a, ax.b) <= geo.tol * .8) return { sh, kind: 'x', ax };
  }
  const w = toWorld(p);
  for (const sh of order) {
    if (!sh.complete || isLinearKind(sh.kind)) continue;
    const inside = sh.kind === 'circle' ? d2(w, sh.pts[0]) <= d2(sh.pts[0], sh.pts[1]) : insidePoly(w, sh.pts);
    if (inside) return { sh, kind: 'in' };
  }
  return null;
}

function keyOf(h) {
  const k = 's' + h.sh.idx;
  if (h.kind === 'p') return `${k}:p${h.i}`;
  if (h.kind === 'e') return `${k}:${h.s.key}`;
  if (h.kind === 'c') return `${k}:c`;
  if (h.kind === 'x') return `${k}:x${h.ax.key}`;
  return k;
}

/** Grid points near a position, nearest first. */
function latticeNear(w, radius = 3) {
  const out = [], cx = Math.round(w.x), cy = Math.round(w.y);
  for (let dx = -radius; dx <= radius; dx++) {
    for (let dy = -radius; dy <= radius; dy++) out.push({ x: cx + dx, y: cy + dy });
  }
  return out.sort((a, b) => d2(a, w) - d2(b, w));
}

function setCursor(name) {
  svg.classList.remove('cur-add', 'cur-grab', 'cur-move', 'cur-resize', 'cur-rotate', 'cur-pick', 'is-dragging');
  if (name) svg.classList.add(name);
}

function showTip(p, html) {
  if (!html) { tipEl.hidden = true; return; }
  tipEl.innerHTML = html;
  tipEl.hidden = false;
  tipEl.style.left = p.x + 'px';
  tipEl.style.top = p.y + 'px';
  tipEl.classList.toggle('flip', p.x > geo.W * .5);
  tipEl.classList.toggle('below', p.y < geo.fs * 2.4);
}

function onHover(p) {
  const h = hitTest(p, false);
  let cursor = !state.complete && inView(toWorld(p)) ? 'cur-add' : '', tip = '';
  if (h) {
    const sh = h.sh, isBase = sh.idx === 0;
    if (h.kind === 'p') {
      tip = `<span class="tip-math">${esc(sh.labels[h.i])} ${pair(sh.pts[h.i])}</span>`;
      if (isBase && !state.complete) { cursor = 'cur-grab'; tip += ' · drag to move'; }
      else if (isBase && sh.kind === 'circle') {
        cursor = h.i === 1 ? 'cur-resize' : 'cur-move';
        tip += h.i === 1 ? ' · drag to change the size' : ' · drag to move';
      } else if (isBase && isLinearKind(sh.kind)) {
        cursor = 'cur-grab'; tip += ' · drag to move this point';
      } else if (isBase) { cursor = 'cur-resize'; tip += ' · drag to grow or shrink'; }
    } else if (h.kind === 'e') {
      tip = `<span class="tip-math">${math(sh.kind === 'line' ? sh.eqText : h.s.label + ' = ' + fmtLenFull(h.s.L))}</span>`;
      if (isBase && state.complete && isLinearKind(sh.kind)) { cursor = 'cur-move'; tip += ' · drag to slide it'; }
      else if (isBase && state.complete) { cursor = 'cur-rotate'; tip += ' · drag to turn it'; }
    } else if (h.kind === 'c') {
      tip = `<span class="tip-math">${math(sh.extras[1].big + ' ' + sh.extras[1].approx)}</span>`;
      if (isBase) { cursor = 'cur-move'; tip += ' · drag to move'; }
    } else if (h.kind === 'x') {
      tip = `<span class="tip-math">${esc(h.ax.label)} = ${math(fmtLenFull(h.ax.L))}</span> (${esc(h.ax.note)})`;
      if (isBase && state.complete) cursor = 'cur-move';
    } else {
      tip = esc(sh.name);
      if (isBase) { cursor = 'cur-move'; tip += ' · drag to slide it'; }
      else { cursor = 'cur-pick'; tip += ' · click to delete'; }
    }
  }
  setCursor(cursor);
  showTip(p, tip);
  setHL(h ? keyOf(h) : null);
}

function onDown(ev) {
  if (ev.button !== 0 || !geo) return;
  const p = eventPx(ev), w = toWorld(p);
  let d = null;
  const before = JSON.stringify(state);
  if (selected >= 0) select(-1);
  if (note) flash('');
  if (ui.form) return;                 // the plane shows the preview while a form is open
  if (!state.complete) {
    const h = shapes.length ? hitTest(p, true) : null;
    if (h && h.kind === 'p') d = { type: 'point', i: h.i };
    else {
      const L = { x: Math.round(w.x), y: Math.round(w.y) };
      if (!onBoard(L) || !inView(L)) return;
      const at = state.pts.findIndex(P => same(P, L));
      if (at >= 0) d = { type: 'point', i: at };
      else {
        const next = state.pts.concat([L]);
        if (next.length === maxPts() && !baseOK(next, true)) {
          flash('Those points are on one line. Pick a point off the line.');
          return;
        }
        state.pts.push(L);
        d = { type: 'point', i: state.pts.length - 1 };
      }
    }
  } else {
    const h = hitTest(p, true);
    // Not the original: maybe an image, which a click selects for deleting.
    const img = h ? null : hitTest(p, false);
    if (!h && !(img && img.sh.idx > 0)) {
      if (inView(w)) flash('For another shape, press Change shape or Start over.');
      return;
    }
    const P0 = state.pts.map(q => ({ x: q.x, y: q.y }));
    if (!h) d = { type: 'pick', idx: img.sh.idx };
    else
    if (state.mode === 'circle') {
      d = h.kind === 'p' && h.i === 1 ? { type: 'point', i: 1 } : { type: 'move', P0, start: w };
    } else if (isLinearMode()) {
      d = h.kind === 'p' ? { type: 'point', i: h.i } : { type: 'move', P0, start: w };
    } else if (h.kind === 'p') d = startDilate(h.i, P0);
    else if (h.kind === 'e') d = startRotate(P0, w);
    else d = { type: 'move', P0, start: w };
  }
  if (!d) return;
  drag = d;
  drag.id = ev.pointerId;
  drag.down = p;
  drag.moved = false;
  drag.before = before;
  try { svg.setPointerCapture(ev.pointerId); } catch (e) { /* pointer already gone */ }
  ev.preventDefault();
  setCursor('is-dragging');
  newIdx = -1;
  render();
  dragFeedback(p);
}

function startRotate(P0, w) {
  const C = latticeCenter(P0);
  return { type: 'rotate', P0, C, a0: Math.atan2(w.y - C.y, w.x - C.x), q: 0, free: P0 };
}

function startDilate(i, P0) {
  // Grow from the grid point nearest the middle; if that is the corner being dragged, the next nearest.
  const mid = centroid(P0);
  const C = latticeNear(mid, 2).find(c => !same(c, P0[i]));
  const v = sub(P0[i], C);
  // Every scale factor (as n/d) that keeps all the corners on grid points.
  const ks = [];
  const seen = new Set();
  for (let den = 1; den <= 12; den++) {
    for (let num = 1; num <= den * 6; num++) {
      const f = frac(num, den), key = f.n + '/' + f.d;
      if (seen.has(key)) continue;
      seen.add(key);
      const pts = P0.map(P => ({ x: C.x + (P.x - C.x) * num / den, y: C.y + (P.y - C.y) * num / den }));
      const snapped = snapPts(pts);
      if (snapped && snapped.every(onBoard)) ks.push({ f, pts: snapped, v: num / den });
    }
  }
  return { type: 'dilate', i, P0, C, v, ks, k: { n: 1, d: 1 } };
}

function onMove(ev) {
  if (!geo) return;
  const p = eventPx(ev);
  if (!drag) { if (ev.pointerType === 'mouse') onHover(p); return; }
  if (ev.pointerId !== drag.id) return;
  if (Math.hypot(p.x - drag.down.x, p.y - drag.down.y) > 5) drag.moved = true;
  if (drag.type === 'pick' || !drag.moved) return;
  const w = toWorld(p);
  let changed = false;
  const tryPts = pts => {
    if (!baseOK(pts, drag.type === 'point' && state.pts.length === maxPts())) return false;
    if (!pts.every((P, i) => same(P, state.pts[i]))) { state.pts = pts; changed = true; }
    return true;
  };

  if (drag.type === 'point') {
    for (const L of latticeNear(w)) {
      const pts = state.pts.map((P, i) => (i === drag.i ? L : P));
      if (tryPts(pts)) break;
    }
  } else if (drag.type === 'move') {
    const raw = sub(w, drag.start);
    for (const D of latticeNear(raw)) {
      if (tryPts(drag.P0.map(P => ({ x: P.x + D.x, y: P.y + D.y })))) { drag.D = D; break; }
    }
  } else if (drag.type === 'rotate') {
    const C = drag.C;
    let delta = Math.atan2(w.y - C.y, w.x - C.x) - drag.a0;
    while (delta <= -Math.PI) delta += Math.PI * 2;
    while (delta > Math.PI) delta -= Math.PI * 2;
    drag.free = drag.P0.map(P => ({
      x: C.x + (P.x - C.x) * Math.cos(delta) - (P.y - C.y) * Math.sin(delta),
      y: C.y + (P.x - C.x) * Math.sin(delta) + (P.y - C.y) * Math.cos(delta)
    }));
    const dist = q => { let a = Math.abs(delta - q * Math.PI / 2) % (Math.PI * 2); return Math.min(a, Math.PI * 2 - a); };
    const turns = [0, 1, 2, 3].sort((a, b) => dist(a) - dist(b));
    for (const q of turns) {
      const T = makeT('rotate', { deg: q === 0 ? 0 : q === 3 ? 90 : q * 90, dir: q === 3 ? 'cw' : 'ccw', cx: C.x, cy: C.y });
      const pts = q === 0 ? drag.P0 : snapPts(applyT(T, drag.P0));
      if (pts && tryPts(pts)) { drag.q = q; break; }
    }
    changed = true;   // the free ghost moves on every event
  } else if (drag.type === 'dilate') {
    const rawK = Math.max(.05, dot(sub(w, drag.C), drag.v) / dot(drag.v, drag.v));
    const ranked = drag.ks.slice().sort((a, b) => Math.abs(a.v - rawK) - Math.abs(b.v - rawK));
    for (const cand of ranked) if (tryPts(cand.pts)) { drag.k = cand.f; break; }
  }
  if (changed) render();
  dragFeedback(p);
}

/** The read-out next to the pointer while dragging. */
function dragFeedback(p) {
  if (!drag) return;
  let tip = '';
  if (drag.type === 'point') {
    const P = state.pts[drag.i];
    tip = `<span class="tip-math">${esc(labelsFor(state.pts.length, 0)[drag.i])} ${pair(P)}</span>`;
    if (state.mode === 'circle' && state.complete) tip += ` · r = ${math(fmtLenFull(lenSq(d2(state.pts[0], state.pts[1]))))}`;
    if (state.mode === 'segment' && state.complete) tip += ` · length ${math(fmtLenFull(lenSq(d2(state.pts[0], state.pts[1]))))}`;
    if (state.mode === 'line' && state.complete) tip += ` · ${math(lineEqText(state.pts[0], state.pts[1]))}`;
    setHL(`s0:p${drag.i}`);
  } else if (drag.type === 'move') {
    const D = drag.D || { x: 0, y: 0 };
    const parts = [];
    if (D.x) parts.push(`${Math.abs(D.x)} ${D.x > 0 ? 'right' : 'left'}`);
    if (D.y) parts.push(`${Math.abs(D.y)} ${D.y > 0 ? 'up' : 'down'}`);
    tip = parts.length ? 'Moved ' + parts.join(', ') : 'Drag to move';
  } else if (drag.type === 'rotate') {
    tip = drag.q === 0 ? 'Turn to a quarter turn' : drag.q === 2 ? 'Turned 180°' : `Turned 90° ${drag.q === 1 ? 'counterclockwise' : 'clockwise'}`;
    tip += ` about <span class="tip-math">${pair(drag.C)}</span>`;
  } else if (drag.type === 'dilate') {
    tip = `Scale factor <span class="tip-math">${math(fmtFrac(drag.k))}</span> from <span class="tip-math">${pair(drag.C)}</span>`;
  }
  showTip(p, tip);
}

function onUp(ev) {
  if (!drag || (ev.pointerId !== undefined && ev.pointerId !== drag.id)) return;
  try { svg.releasePointerCapture(drag.id); } catch (e) { /* already released */ }
  const done = drag;
  drag = null;
  // A click (no drag) on a finished shape selects it for deleting.
  const click = !done.moved && state.complete;
  if (click) {
    render();
    select(done.type === 'pick' ? done.idx : 0, done.down);
    return;
  }
  if (!state.complete && state.pts.length === maxPts() && completeBase()) note = UNCROSSED;
  if (JSON.stringify(state) !== done.before) past.push(done.before);
  render();
  setCursor('');
  if (ev.pointerType === 'mouse' && ev.type === 'pointerup') onHover(eventPx(ev));
  else { showTip(null, ''); setHL(null); }
}

/** The last point is in: close the shape. True if its sides crossed and the corners had to be put in order. */
function completeBase() {
  const crossed = state.mode !== 'circle' && selfIntersects(state.pts);
  if (crossed) state.pts = untangle(state.pts);
  state.complete = true;
  return crossed;
}

svg.addEventListener('pointerdown', onDown);
svg.addEventListener('pointermove', onMove);
svg.addEventListener('pointerup', onUp);
svg.addEventListener('pointercancel', onUp);
svg.addEventListener('pointerleave', () => {
  if (drag) return;
  showTip(null, '');
  setHL(null);
});

/* ------------------------------------------------------------
   14. Selecting and deleting a shape
   Deleting an image also deletes every image made from it; deleting
   the original clears the plane. Undo brings them back.
   ------------------------------------------------------------ */

function select(idx, p) {
  selected = idx;
  if (idx < 0 || !shapes[idx]) {
    selected = -1;
    shapeAction.hidden = true;
  } else {
    const later = shapes.length - 1 - idx;
    shapeAction.innerHTML = `Delete ${esc(shapes[idx].short)}` +
      (later ? `<small>and ${later === 1 ? 'the image' : 'the ' + later + ' images'} made from it</small>` : '');
    shapeAction.hidden = false;
    const w = shapeAction.offsetWidth / 2 + 4, h = shapeAction.offsetHeight + 20;
    shapeAction.style.left = clamp(p.x, w, geo.W - w) + 'px';
    shapeAction.style.top = Math.max(p.y, h) + 'px';
    showTip(null, '');
    setCursor('');
  }
  drawContent();
}

function deleteShape(idx) {
  commit(() => {
    if (idx === 0) { state.pts = []; state.complete = false; state.chain = []; } else state.chain.length = idx - 1;
  });
  selected = -1;
  shapeAction.hidden = true;
  newIdx = -1;
  ui.step = 0;
  render();
}

shapeAction.addEventListener('click', () => { if (selected >= 0) deleteShape(selected); });
document.addEventListener('keydown', ev => {
  if (selected >= 0 && ev.key === 'Escape') { select(-1); return; }
  if (selected >= 0 && (ev.key === 'Delete' || ev.key === 'Backspace') && !/INPUT|TEXTAREA/.test(document.activeElement.tagName)) {
    ev.preventDefault();
    deleteShape(selected);
  } else if (ev.key === 'Escape' && ui.form && !$('helpDialog').open) closeForm(true);
});

/* ------------------------------------------------------------
   15. Drawing by typing, kinds of shape, quadrants, Undo, Start over
   ------------------------------------------------------------ */

/** Read "(1, 1) (4, 1) (1, 3)". Commas, parentheses and the letters A, B, C may be typed or left out. */
function readPoints(raw) {
  const t = raw.replace(/[−–—]/g, '-').replace(/[A-JO]\s*=?\s*(?=\()/gi, ' ');
  const need = state.mode === 'custom' || state.mode === 'triangle' || state.mode === 'quad' ? 0 : 2;
  const like = pointsText(example());
  if (/[^\d\s,;()\-.+]/.test(t)) return { error: `Type only points, like ${like}.` };
  const nums = t.match(/-?\d+(?:\.\d+)?/g) || [];
  if (nums.some(n => n.includes('.'))) return { error: 'Use whole numbers.' };
  if (!nums.length) return { error: `Type the points, like ${like}.` };
  if (nums.length % 2) return { error: 'One number has no partner. Each point needs an x and a y.' };
  const pts = [];
  for (let i = 0; i < nums.length; i += 2) pts.push({ x: +nums[i] || 0, y: +nums[i + 1] || 0 });
  if (!pts.every(onBoard)) return { error: `Use numbers from ${MINUS}10 to 10.` };
  if (need && pts.length !== need) return { error: `A ${TYPE_WORDS[state.mode]} needs 2 points${state.mode === 'circle' ? ': its center, then a point on it' : ''}.` };
  if (!need && (pts.length < MIN_SIDES || pts.length > MAX_SIDES)) {
    return { error: pts.length < MIN_SIDES ? `Type at least 3 points. This has ${pts.length}.` : 'Type 10 points or fewer.' };
  }
  if (pts.some((P, i) => pts.some((Q, j) => j < i && same(P, Q)))) return { error: 'Two of those points are the same.' };
  if (!need) {
    const mode = pts.length === 3 ? 'triangle' : pts.length === 4 ? 'quad' : 'custom';
    const flat = shoelace2(selfIntersects(pts) ? untangle(pts) : pts) === 0;
    if (flat) return { error: 'Those points are on one line. Move one off the line.' };
    return { pts, mode };
  }
  return { pts, mode: state.mode };
}

const UNCROSSED = 'The sides crossed, so the corners were put in order around the shape.';

drawView.addEventListener('submit', ev => {
  ev.preventDefault();
  const r = readPoints(ptsIn.value);
  drawMsg.textContent = r.error || '';
  if (r.error) { ptsIn.focus(); return; }
  if (state.complete && state.chain.length && r.mode === state.mode && !chainFrom(r.pts)) {
    drawMsg.textContent = 'With those points an image would land between grid points.';
    return;
  }
  let crossed = false;
  commit(() => {
    if (r.mode !== state.mode) state.chain = [];
    state.mode = r.mode;
    if (r.mode === 'custom') state.sides = r.pts.length;
    state.pts = r.pts;
    crossed = completeBase();
  });
  note = crossed ? UNCROSSED : '';
  ui.editing = false;
  newIdx = -1;
  ptsIn.blur();
  render();
  moveBtns[0].focus({ preventScroll: true });
});

ptsIn.addEventListener('input', () => { drawMsg.textContent = ''; });

/** Switch the kind of shape. Points already clicked carry over; a finished shape is cleared (Undo restores it). */
function changeShape(mode, sides) {
  let crossed = false;
  commit(() => {
    if (state.complete) { state.pts = []; state.chain = []; state.complete = false; }
    state.mode = mode;
    state.sides = sides;
    const max = maxPts();
    if (state.pts.length > max) state.pts.length = max;
    if (state.pts.length === max) {
      if (baseOK(state.pts, true)) crossed = completeBase();
      else state.pts.pop();
    }
  });
  if (crossed) note = UNCROSSED;
  drawMsg.textContent = '';
  ui.editing = false;
  render();
}

shapeRadios.forEach(r => r.addEventListener('change', () => { if (r.checked) changeShape(r.value, state.sides); }));
[['sidesDown', -1], ['sidesUp', 1]].forEach(([id, by]) => $(id).addEventListener('click', () => {
  if (!isOff($(id))) changeShape('custom', state.sides + by);
}));

changeBtn.addEventListener('click', () => {
  closeForm();
  if (selected >= 0) select(-1);
  ui.editing = true;
  note = drawMsg.textContent = '';
  render();
  ptsIn.focus();
});

function stopEditing() {
  ui.editing = false;
  drawMsg.textContent = '';
  render();
}

$('backBtn').addEventListener('click', () => { stopEditing(); changeBtn.focus(); });

viewBtns.forEach(b => b.addEventListener('click', () => {
  ui.view = b.dataset.view;
  note = '';
  refreshPlane();
}));

undoBtn.addEventListener('click', () => {
  if (isOff(undoBtn)) return;
  note = drawMsg.textContent = '';
  if (ui.form) { closeForm(); return; }
  if (ui.editing) { stopEditing(); return; }
  state = JSON.parse(past.pop());
  newIdx = -1;
  ui.step = 0;
  render();
});

$('resetBtn').addEventListener('click', () => {
  closeForm();
  commit(() => { state = freshState(); });
  Object.assign(ui, { view: 'all', tab: 'coords', step: 0, corner: 0, editing: false, hl: null });
  drawMsg.textContent = '';
  newIdx = -1;
  refreshPlane();
});

const help = $('helpDialog');
$('helpBtn').addEventListener('click', () => help.showModal());
help.addEventListener('click', ev => { if (ev.target === help || ev.target.closest('[data-close]')) help.close(); });

/* ------------------------------------------------------------
   16. The form for a move, in the panel beside the plane
   ------------------------------------------------------------ */

/* --- shared pieces --- */

function stepperHtml(id, label, value, hintId) {
  return `<div class="num-field"><label class="form-label" for="${id}">${label}</label>
    <div class="stepper">
      <button class="btn btn-sm btn-icon" type="button" data-step-by="-1" data-for="${id}" aria-label="One less">−</button>
      <input class="num-input" id="${id}" type="text" inputmode="numeric" value="${value}" autocomplete="off"${hintId ? ` aria-describedby="${hintId}"` : ''}>
      <button class="btn btn-sm btn-icon" type="button" data-step-by="1" data-for="${id}" aria-label="One more">+</button>
    </div>${hintId ? `<p class="field-hint" id="${hintId}"></p>` : ''}</div>`;
}

function centerHtml(name) {
  return `<fieldset class="form-block"><legend>Center</legend>
    <div class="choice-grid">
      <label class="choice"><input type="radio" name="${name}" value="origin" checked> the origin</label>
      <label class="choice"><input type="radio" name="${name}" value="point"> <span class="nb">(<input class="num-input is-small" id="${name}X" type="text" inputmode="numeric" value="0" aria-label="Center x">,
        <input class="num-input is-small" id="${name}Y" type="text" inputmode="numeric" value="0" aria-label="Center y">)</span></label>
    </div></fieldset>`;
}

/** A whole number from a text box, or null. Accepts a typed "−". */
function readInt(box, id) {
  const raw = (box.querySelector('#' + id).value || '').trim().replace(/[−–]/g, '-');
  return /^-?\d{1,3}$/.test(raw) ? parseInt(raw, 10) : null;
}

function readCenter(box, name) {
  const pick = box.querySelector(`input[name="${name}"]:checked`).value;
  if (pick === 'origin') return { cx: 0, cy: 0 };
  const cx = readInt(box, name + 'X'), cy = readInt(box, name + 'Y');
  if (cx === null || cy === null) return { error: 'Type whole numbers for the center.' };
  if (!onBoard({ x: cx, y: cy })) return { error: `Keep the center between ${MINUS}10 and 10.` };
  return { cx, cy };
}

/** Buttons for the scale factors that keep every corner on a grid point. */
function fillKChips(box, chips, inputId, mk, pts, none) {
  const opts = [[1, 4], [1, 3], [1, 2], [2, 3], [3, 4], [3, 2], [2, 1], [5, 2], [3, 1], [4, 1]].filter(([n, d]) =>
    snapPts(applyT(mk(frac(n, d)), pts)));
  opts.forEach(([n, d]) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'k-chip';
    b.dataset.for = inputId;
    b.dataset.k = fmtFrac(frac(n, d));
    b.setAttribute('aria-label', b.dataset.k);
    b.innerHTML = math(b.dataset.k);
    chips.appendChild(b);
  });
  if (!opts.length) chips.innerHTML = `<span class="field-hint">${none}</span>`;
}

/** A scale factor typed as 2, 1/2, 0.5 or 1.5. */
function readK(raw) {
  const s = (raw || '').trim().replace(/[−–]/g, '-').replace(/\s+/g, '');
  let v = null;
  const m = s.match(/^(\d+(?:\.\d+)?)(?:\/(\d+(?:\.\d+)?))?$/);
  if (m) v = m[2] ? parseFloat(m[1]) / parseFloat(m[2]) : parseFloat(m[1]);
  if (v === null || !isFinite(v)) return { error: 'Type a positive number such as 2, 1/2 or 1.5.' };
  if (v <= 0) return { error: 'The scale factor has to be greater than 0.' };
  if (v > 10) return { error: 'Keep the scale factor at 10 or less.' };
  const f = toFrac(v);
  if (!f) return { error: 'Use a fraction with a small denominator, such as 1/3.' };
  if (f.n === f.d) return { hint: 'A scale factor of 1 leaves the shape the same size.' };
  return { k: f };
}

const FORMS = {
  translate: {
    title: 'Translate',
    submit: 'Translate',
    html: () => `<div class="num-grid">${stepperHtml('tx', 'Left / right (x)', 0, 'txHint')}${stepperHtml('ty', 'Down / up (y)', 0, 'tyHint')}</div>`,
    read(box) {
      const dx = readInt(box, 'tx'), dy = readInt(box, 'ty');
      const hint = (n, pos, neg) => (n === null ? '' : n === 0 ? 'no change' : `${Math.abs(n)} ${n > 0 ? pos : neg}`);
      box.querySelector('#txHint').textContent = hint(dx, 'right', 'left');
      box.querySelector('#tyHint').textContent = hint(dy, 'up', 'down');
      if (dx === null || dy === null) return { error: 'Type whole numbers, like 3 or −2.' };
      if (Math.abs(dx) > 20 || Math.abs(dy) > 20) return { error: `Keep each move between ${MINUS}20 and 20.` };
      if (!dx && !dy) return { hint: 'Choose how far to slide: positive is right or up, negative is left or down.' };
      return { T: makeT('translate', { dx, dy }) };
    }
  },
  reflect: {
    title: 'Reflect',
    submit: 'Reflect',
    html: () => `<fieldset class="form-block"><legend class="sr-only">Reflect over</legend><div class="choice-grid">
      <label class="choice"><input type="radio" name="line" value="x-axis" checked> the x-axis</label>
      <label class="choice"><input type="radio" name="line" value="y-axis"> the y-axis</label>
      <label class="choice"><input type="radio" name="line" value="y=x"> the line <span class="math">y = x</span></label>
      <label class="choice"><input type="radio" name="line" value="y=-x"> the line <span class="math">y = ${MINUS}x</span></label>
      <label class="choice"><input type="radio" name="line" value="x=k"> the line <span class="math">x =</span> <input class="num-input is-small" id="lineX" type="text" inputmode="numeric" value="1" aria-label="x value of the vertical line"></label>
      <label class="choice"><input type="radio" name="line" value="y=k"> the line <span class="math">y =</span> <input class="num-input is-small" id="lineY" type="text" inputmode="numeric" value="1" aria-label="y value of the horizontal line"></label>
      <label class="choice is-wide"><input type="radio" name="line" value="mx+b"> the line <input class="num-input is-eq" id="lineEq" type="text" value="y = x + 2" autocomplete="off" spellcheck="false" aria-label="Line in slope-intercept form, y = mx + b"></label>
    </div></fieldset>`,
    read(box) {
      const line = box.querySelector('input[name="line"]:checked').value;
      const p = { line };
      if (line === 'mx+b') {
        const r = readLine(box.querySelector('#lineEq').value);
        if (r.error || r.hint) return r;
        p.m = r.m; p.b = r.b;
      } else if (line === 'x=k' || line === 'y=k') {
        const k = readInt(box, line === 'x=k' ? 'lineX' : 'lineY');
        if (k === null) return { error: 'Type a whole number for the line.' };
        if (Math.abs(k) > LIM) return { error: `Keep the line between ${MINUS}10 and 10.` };
        p.k = k;
      }
      return { T: makeT('reflect', p) };
    }
  },
  rotate: {
    title: 'Rotate',
    submit: 'Rotate',
    html: () => `<fieldset class="form-block"><legend class="sr-only">Angle</legend><div class="choice-grid is-row">
        <label class="choice"><input type="radio" name="deg" value="90" checked> 90°</label>
        <label class="choice"><input type="radio" name="deg" value="180"> 180°</label>
        <label class="choice"><input type="radio" name="deg" value="270"> 270°</label>
      </div></fieldset>
      <fieldset class="form-block"><legend class="sr-only">Direction</legend><div class="choice-grid">
        <label class="choice"><input type="radio" name="dir" value="ccw" checked> ⟲ Counterclockwise</label>
        <label class="choice"><input type="radio" name="dir" value="cw"> ⟳ Clockwise</label>
      </div></fieldset>${centerHtml('rc')}`,
    read(box) {
      const deg = +box.querySelector('input[name="deg"]:checked').value;
      box.querySelectorAll('input[name="dir"]').forEach(r => { r.disabled = deg === 180; });
      const dir = box.querySelector('input[name="dir"]:checked').value;
      const c = readCenter(box, 'rc');
      if (c.error) return c;
      return { T: makeT('rotate', { deg, dir, cx: c.cx, cy: c.cy }) };
    }
  },
  dilate: {
    title: 'Dilate',
    submit: 'Dilate',
    html: () => `<div class="k-row"><label class="form-label" for="kIn">Scale factor</label>
      <input class="num-input is-small" id="kIn" type="text" inputmode="decimal" value="2" autocomplete="off" aria-describedby="formMsg"></div>
      <div class="k-chips" id="kChips" role="group" aria-label="Scale factors that keep every point on the grid"></div>
      ${centerHtml('dc')}`,
    read(box, src) {
      const c = readCenter(box, 'dc');
      // Offer only the scale factors that keep every corner on a grid point.
      const chips = box.querySelector('#kChips');
      const key = c.error ? '' : c.cx + ',' + c.cy;
      if (chips.dataset.key !== key) {
        chips.dataset.key = key;
        chips.innerHTML = '';
        if (!c.error) {
          fillKChips(box, chips, 'kIn', k => makeT('dilate', { k, cx: c.cx, cy: c.cy }), src.pts,
            'No simple scale factor keeps every point on the grid from this center. Try another center.');
        }
      }
      if (c.error) return c;
      const k = readK(box.querySelector('#kIn').value);
      if (!k.k) return k;
      return { T: makeT('dilate', { k: k.k, cx: c.cx, cy: c.cy }) };
    }
  },
  stretch: {
    title: 'Stretch',
    submit: 'Stretch',
    html: () => `<fieldset class="form-block"><legend class="sr-only">Direction</legend><div class="choice-grid">
        <label class="choice"><input type="radio" name="sdir" value="h" checked> ↔ Horizontal</label>
        <label class="choice"><input type="radio" name="sdir" value="v"> ↕ Vertical</label>
      </div></fieldset>
      <div class="k-row"><label class="form-label" for="skIn">Scale factor</label>
      <input class="num-input is-small" id="skIn" type="text" inputmode="decimal" value="2" autocomplete="off" aria-describedby="formMsg"></div>
      <div class="k-chips" id="skChips" role="group" aria-label="Scale factors that keep every point on the grid"></div>
      <fieldset class="form-block"><legend>Stretch from</legend><div class="choice-grid">
        <label class="choice"><input type="radio" name="sline" value="axis" checked> <span id="slAxis">the y-axis</span></label>
        <label class="choice"><input type="radio" name="sline" value="line"> the line <span class="math" id="slVar">x =</span> <input class="num-input is-small" id="slK" type="text" inputmode="numeric" value="1" aria-label="Value of the line that stays in place"></label>
      </div></fieldset>`,
    read(box, src) {
      const dir = box.querySelector('input[name="sdir"]:checked').value;
      box.querySelector('#slAxis').textContent = dir === 'h' ? 'the y-axis' : 'the x-axis';
      box.querySelector('#slVar').textContent = dir === 'h' ? 'x =' : 'y =';
      let a = 0, err = null;
      if (box.querySelector('input[name="sline"]:checked').value === 'line') {
        a = readInt(box, 'slK');
        if (a === null) err = { error: 'Type a whole number for the line.' };
        else if (Math.abs(a) > LIM) err = { error: `Keep the line between ${MINUS}10 and 10.` };
      }
      // Offer only the scale factors that keep every corner on a grid point.
      const chips = box.querySelector('#skChips');
      const key = err ? '' : dir + ',' + a;
      if (chips.dataset.key !== key) {
        chips.dataset.key = key;
        chips.innerHTML = '';
        if (!err) {
          fillKChips(box, chips, 'skIn', k => makeT('stretch', { dir, k, a }), src.pts,
            'No simple scale factor keeps every point on the grid from this line. Try another line.');
        }
      }
      if (err) return err;
      const k = readK(box.querySelector('#skIn').value);
      if (!k.k) return k.hint ? { hint: 'A scale factor of 1 leaves the shape unchanged.' } : k;
      return { T: makeT('stretch', { dir, k: k.k, a }) };
    }
  }
};

function openTransform(type) {
  if (!state.complete || (type === 'stretch' && state.mode === 'circle')) return;
  if (selected >= 0) select(-1);
  note = '';
  ui.form = type;
  ui.step = 0;
  shapes = buildShapes();
  const form = FORMS[type], src = shapes[shapes.length - 1];
  const next = { short: shortName(labelsFor(src.pts.length, src.idx + 1)), color: colorOf(src.idx + 1) };
  formView.setAttribute('aria-label', `${form.title} ${src.name}`);
  formView.innerHTML = `<p class="lead">${nameOf(src)} → ${nameOf(next)}</p>
    <div class="form-body">${form.html()}</div>
    <p class="rule" id="ruleOut" aria-label="Rule"></p>
    <p class="msg" id="formMsg" role="status"></p>
    <div class="form-actions">
      <button type="button" class="btn btn-ghost" data-cancel>Cancel</button>
      <button type="submit" class="btn btn-primary">${form.submit}</button>
    </div>`;
  updateForm();
  renderControls();
  (formView.querySelector('input:checked') || formView.querySelector('input')).focus({ preventScroll: true });
}

/** Read the form, show its rule and message, and preview it on the plane. */
function updateForm() {
  const src = shapes[shapes.length - 1], labels = labelsFor(src.pts.length, src.idx + 1);
  const r = FORMS[ui.form].read(formView, src);
  let text = r.error || r.hint || '', bad = !!r.error;
  ui.preview = null;
  if (r.T) {
    const raw = applyT(r.T, src.pts);
    if (snapPts(raw)) ui.preview = r.T;
    else {
      const i = raw.findIndex(P => !isInt(P.x) || !isInt(P.y));
      text = `${labels[i]} would land at ${pair(raw[i])}, between grid points. Pick a number from the list.`;
      bad = true;
    }
  }
  $('ruleOut').innerHTML = r.T ? ruleHtml(r.T.rule) : '';
  const msg = $('formMsg');
  msg.textContent = text;
  msg.classList.toggle('is-error', bad);
  drawContent();
  renderControls();
}

function closeForm(refocus) {
  if (!ui.form) return;
  const type = ui.form;
  ui.form = null;
  ui.preview = null;
  formView.innerHTML = '';
  render();
  if (refocus) document.querySelector(`[data-move="${type}"]`).focus({ preventScroll: true });
}

formView.addEventListener('submit', ev => {
  ev.preventDefault();
  if (!ui.preview) { (formView.querySelector('.num-input') || formView).focus(); return; }
  const T = ui.preview;
  commit(() => state.chain.push(T));
  newIdx = state.chain.length;
  ui.step = 0;
  ui.tab = 'coords';
  closeForm(true);
  const img = shapes[shapes.length - 1];
  liveEl.textContent = `${T.title}. ${img.pts.map((P, i) => `${img.labels[i]} ${pair(P)}`).join(', ')}.`;
  showResult();
});

/** One column: scroll so the plane and the new coordinates under it are both on screen. */
function showResult() {
  if (!matchMedia('(max-width: 950px)').matches) return;
  if (getComputedStyle(stage).position !== 'sticky') { stage.scrollIntoView({ block: 'nearest' }); return; }
  const roof = stage.offsetHeight, box = factsView.getBoundingClientRect();
  if (box.top < roof + 8 || box.bottom > innerHeight) scrollBy(0, box.top - roof - 8);
}

formView.addEventListener('input', () => updateForm());
formView.addEventListener('change', () => updateForm());
formView.addEventListener('click', ev => {
  if (ev.target.closest('[data-cancel]')) { closeForm(true); return; }
  const step = ev.target.closest('[data-step-by]'), chip = ev.target.closest('.k-chip');
  if (step) {
    const input = $(step.dataset.for), v = parseInt((input.value || '0').replace(/[−–]/g, '-'), 10) || 0;
    input.value = fmtInt(v + +step.dataset.stepBy);
    updateForm();
  } else if (chip) {
    $(chip.dataset.for).value = chip.dataset.k;
    updateForm();
  }
});
// Typing into a "the line x = _" or center box picks its option.
formView.addEventListener('focusin', ev => {
  const row = ev.target.matches('.choice .num-input') && ev.target.closest('.choice');
  const radio = row && row.querySelector('input[type="radio"]');
  if (radio && !radio.checked) { radio.checked = true; updateForm(); }
});

moveBtns.forEach(b => b.addEventListener('click', () => {
  if (isOff(b)) return;
  if (ui.form === b.dataset.move) closeForm(true);
  else { ui.form = null; openTransform(b.dataset.move); }
}));

/* ------------------------------------------------------------
   17. Start
   ------------------------------------------------------------ */

function refreshPlane() {
  if (selected >= 0) { selected = -1; shapeAction.hidden = true; }
  measure();
  drawPlane();
  render();
}

initSvg();
refreshPlane();
new ResizeObserver(() => {
  const w = stage.clientWidth, h = stage.clientHeight, fs = parseFloat(getComputedStyle(stage).fontSize);
  if (geo && Math.abs(w - geo.W) < 1 && Math.abs(h - geo.H) < 1 && fs === geo.fs) return;
  refreshPlane();
}).observe(stage);
