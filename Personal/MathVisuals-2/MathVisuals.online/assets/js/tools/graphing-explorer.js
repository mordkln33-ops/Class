/* ============================================================
   Graphing Explorer — Algebra 1
   Interactive coordinate plane, point plotting, line building,
   slope-intercept equations and tables of values.
   ============================================================ */
'use strict';

/* ------------------------------------------------------------
   1. Constants & coordinate conversion
   ------------------------------------------------------------ */

const MIN = -10;              // smallest x / y shown
const MAX = 10;               // largest x / y shown
const UNIT = 30;              // svg units per 1 graph unit
const PAD = 36;               // room around the plot for the arrows and axis names
const SIZE = (MAX - MIN) * UNIT + PAD * 2;
const OX = PAD + (0 - MIN) * UNIT;   // svg x of the origin
const OY = PAD + (MAX - 0) * UNIT;   // svg y of the origin
const NS = 'http://www.w3.org/2000/svg';
const CARD_GAP = 14;          // must match --card-gap in the stylesheet
const HOVER_TOL = 14;         // px (svg units) tolerance for hovering a line
const FIRST_ROW = -1;         // the table opens with this x at the top, so x = 0 is in view

/*
  Line colours, in the order they are handed out. Every one is a dark shade
  measuring at least 6.5:1 against the white plane, because a projector lifts
  the whole image toward grey and mid-tones stop reading as distinct lines.
  Teal comes second; the rose, which looks like "wrong", comes last. Orange
  is kept for the rise and the run.
*/
const COLORS = [
  '#1d4ed8', '#115e59', '#5b21b6', '#3f6212',
  '#86198f', '#155e75', '#9a3412', '#9f1239'
];

const INK = '#0b1220';        // colour of a point that belongs to no line
const MEASURE = '#b93a0a';    // rise and run

/*
  Dark mode: each colour has a lighter partner. Lines keep their original
  colour in state; paint() swaps in the partner at draw time, and the plane is
  redrawn on the 'themechange' event that site.js sends.
*/
const DARK_PARTNER = {
  '#1d4ed8': '#60a5fa', '#9f1239': '#fb7185', '#9a3412': '#fdba74', '#115e59': '#2dd4bf',
  '#5b21b6': '#a78bfa', '#3f6212': '#a3e635', '#86198f': '#e879f9', '#155e75': '#22d3ee',
  '#b45309': '#fbbf24', '#0b1220': '#f1f5f9', '#b93a0a': '#fb923c'
};
const isDark = () => document.documentElement.getAttribute('data-theme') === 'dark';
const paint = c => (isDark() && DARK_PARTNER[c]) || c;

const toPx = x => OX + x * UNIT;          // graph x -> svg x
const toPy = y => OY - y * UNIT;          // graph y -> svg y
const toUx = p => (p - OX) / UNIT;        // svg x -> graph x
const toUy = p => (OY - p) / UNIT;        // svg y -> graph y
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const near = (a, b) => Math.abs(a - b) < 1e-9;
const inside = v => v >= MIN - 1e-9 && v <= MAX + 1e-9;

/* ------------------------------------------------------------
   2. Application state
   ------------------------------------------------------------ */

/** points: { id, x, y, lineId }  — lineId is null when the point is "free" */
let points = [];
/** lines: { id, color, kind:'points'|'equation', p1, p2, vertical, m, b, xVal, dec, bFirst } */
let lines = [];

let nextPointId = 1;
let nextLineId = 1;
let colorCursor = 0;

let selectedPointId = null;   // point showing its Delete button
let justLandedId = null;      // point that just finished the plotting animation
let travel = null;            // active "walk to the point" animation
let drag = null;              // active drag session
let hover = null;             // { lineId, x, y }
let page = 0;                 // carousel page
let focusLineId = null;       // the line whose rise and run are drawn
let showRise = true;
let suppressNextClick = false;// stops a drag/point-click from also plotting a point
let declinedPairs = new Set();

/* ---- undo ---- */

const undoStack = [];
let lastPush = '';            // several arrow-key moves of one point undo together

const snapshot = () => structuredClone({
  points, lines, nextPointId, nextLineId, colorCursor, focusLineId, declinedPairs
});

/** Remember the plane as it is now. Call before every change. */
function remember(tag, state) {
  if (tag && tag === lastPush) return;
  lastPush = tag || '';
  undoStack.push(state || snapshot());
  if (undoStack.length > 100) undoStack.shift();
}

function undo() {
  if (!undoStack.length || drag) return;
  cancelTravel();
  ({ points, lines, nextPointId, nextLineId, colorCursor, focusLineId, declinedPairs } = undoStack.pop());
  lastPush = '';
  selectedPointId = null; justLandedId = null; hover = null;
  say('');
  update();
}

/* ------------------------------------------------------------
   3. DOM references
   ------------------------------------------------------------ */

const $ = id => document.getElementById(id);
const svg = $('graph');
const frame = $('tool');
const graphStage = $('graphStage');
const overlay = $('overlay');
const linesPanel = $('linesPanel');
const cardsViewport = $('cardsViewport');
const cardsTrack = $('cardsTrack');
const carouselNav = $('carouselNav');
const pageOut = $('pageOut');
const prevPageBtn = $('prevPage');
const nextPageBtn = $('nextPage');
const linesEmpty = $('linesEmpty');
const pointsBtn = $('pointsBtn');
const pointsField = $('pointsField');
const riseBtn = $('riseBtn');
const eqForm = $('eqForm');
const eqInput = $('eqInput');
const ptForm = $('ptForm');
const ptInput = $('ptInput');
const ptBtn = $('ptBtn');
const sayEl = $('gxSay');
const askEl = $('gxAsk');
const undoBtn = $('undoBtn');
const clearBtn = $('clearBtn');
const modalRoot = $('modalRoot');

let linesLayer, hoverLayer, riseLayer, pointsLayer, animLayer;   // svg groups
let tagLayer, actionLayer, tipLayer;       // html overlay layers
let actionKey = '';                        // what the action layer currently shows

/* ------------------------------------------------------------
   4. Number formatting helpers
   ------------------------------------------------------------ */

function gcd(a, b) { a = Math.abs(a); b = Math.abs(b); while (b) { [a, b] = [b, a % b]; } return a || 1; }

/** A number as { neg, n, d } when it is a friendly fraction, else null. */
function asFraction(v, maxD = 32) {
  const a = Math.abs(v);
  for (let d = 1; d <= maxD; d++) {
    const n = Math.round(a * d);
    if (Math.abs(n / d - a) < 1e-9) { const g = gcd(n, d); return { neg: v < -1e-12, n: n / g, d: d / g }; }
  }
  return null;
}

/**
 * The parts of a number: { neg, whole } or { neg, n, d }, plus approx when it
 * had to be rounded. `dec` keeps the decimals a teacher typed as decimals.
 */
function numParts(v, dec) {
  if (!isFinite(v)) return { neg: false, whole: '?' };
  const neg = v < -1e-9, a = Math.abs(v);
  if (near(a, Math.round(a))) return { neg, whole: String(Math.round(a)) };
  const f = dec ? null : asFraction(a);
  if (f) return { neg, n: f.n, d: f.d };
  const exact = Math.round(a * 1e4) / 1e4;
  if (near(a, exact)) return { neg, whole: String(exact) };
  return { neg, whole: String(Math.round(a * 100) / 100), approx: true };
}

const numText = (v, dec) => { const p = numParts(v, dec); return (p.neg ? '−' : '') + (p.whole || p.n + '/' + p.d); };
const numHTML = (v, dec) => {
  const p = numParts(v, dec);
  return (p.neg ? '−' : '') + (p.whole || `<span class="stacked"><span>${p.n}</span><span>${p.d}</span></span>`);
};
const isRounded = (v, dec) => !!numParts(v, dec).approx;
const equals = (v, dec) => (isRounded(v, dec) ? '≈' : '=');

/** "y = 2x + 1", "y = −x", "y = 3", "x = −4", with num() writing each number. */
function writeEquation(line, num) {
  const n = v => num(v, line.dec);
  if (line.vertical) return 'x = ' + n(line.xVal);
  const { m, b } = line;
  if (near(m, 0)) return 'y = ' + n(b);
  const coef = near(m, 1) ? 'x' : near(m, -1) ? '−x' : n(m) + 'x';
  if (near(b, 0)) return 'y = ' + coef;
  if (line.bFirst) return `y = ${n(b)} ${m > 0 ? '+' : '−'} ${near(Math.abs(m), 1) ? '' : n(Math.abs(m))}x`;
  return `y = ${coef} ${b > 0 ? '+' : '−'} ${n(Math.abs(b))}`;
}
const eqText = line => writeEquation(line, numText);
const eqHTML = line => writeEquation(line, numHTML);
const pair = (x, y) => `(${numText(x)}, ${numText(y)})`;

const pairKey = (a, b) => {
  const k1 = a.x + ',' + a.y, k2 = b.x + ',' + b.y;
  return k1 < k2 ? k1 + '|' + k2 : k2 + '|' + k1;
};

/* ------------------------------------------------------------
   5. Build the static graph (grid, axes, numbers)
   ------------------------------------------------------------ */

function svgEl(tag, attrs, parent) {
  const el = document.createElementNS(NS, tag);
  for (const k in attrs) el.setAttribute(k, attrs[k]);
  if (parent) parent.appendChild(el);
  return el;
}

/*
  Everything inside the <svg> is measured in user units, so it scales with the
  plane. The type has to be a set size on SCREEN (the board label size from
  site.css), so the sizes below are worked out from the plane's measured width.
*/

/** Wanted size on screen, in css pixels, for everything but the type. */
const TARGET = { dot: 8, line: 4.5, guide: 2.5, grid: 1.2, gridFive: 1.9, axis: 3.2, frame: 1.8, halo: 2.3 };

/** The same sizes in svg user units. */
const gfx = { k: 1, step: 5, num: 32, label: 32, dot: 9, ring: 17, hit: 23, hover: 8 };

/** Returns true when something baked into the static plane changed. */
function measureGraph() {
  const w = graphStage.clientWidth;
  const k = w > 20 ? SIZE / w : 1;              // user units per css pixel
  const type = parseFloat(getComputedStyle(graphStage).fontSize) || 16;
  const u = (px, lo, hi) => Math.round(clamp(px * k, lo, hi) * 10) / 10;
  gfx.k = k;

  const num = u(type, 14, 40);
  // every number while they fit, then every second one, then by fives
  const step = num * 1.73 <= UNIT ? 1 : num * 2 <= UNIT * 2 ? 2 : 5;
  const changed = step !== gfx.step || num !== gfx.num;
  gfx.step = step;
  gfx.num = gfx.label = num;

  gfx.dot = u(TARGET.dot, 9, 16);
  gfx.ring = gfx.dot * 1.9;
  gfx.hit = Math.max(gfx.dot * 2, 22 * k);      // 44 px across, so a finger can grab it
  gfx.hover = gfx.dot * 0.9;

  const set = (name, v) => svg.style.setProperty(name, v + 'px');
  set('--fs-plane', num);
  set('--sw-line', u(TARGET.line, 5, 9));
  set('--sw-guide', u(TARGET.guide, 3, 6));
  set('--sw-grid', u(TARGET.grid, 1.2, 3));
  set('--sw-grid-five', u(TARGET.gridFive, 2, 4.5));
  set('--sw-axis', u(TARGET.axis, 3.4, 7));
  set('--sw-frame', u(TARGET.frame, 2, 4));
  set('--sw-dot', u(TARGET.halo, 3, 6));
  set('--dot-r', gfx.dot);
  set('--dot-pop', gfx.dot * 2.1);
  set('--dot-dip', gfx.dot * 0.67);
  return changed;
}

/** Re-measure after a resize, rebuilding the plane if needed. */
function syncGraph() {
  if (measureGraph()) buildGraph();
  renderGraph(true);
}

function buildGraph() {
  svg.setAttribute('viewBox', `0 0 ${SIZE} ${SIZE}`);
  svg.innerHTML = '';

  const defs = svgEl('defs', {}, svg);

  // clip so lines stop exactly at the edge of the plot
  const clip = svgEl('clipPath', { id: 'plotClip' }, defs);
  svgEl('rect', {
    x: toPx(MIN), y: toPy(MAX),
    width: (MAX - MIN) * UNIT, height: (MAX - MIN) * UNIT
  }, clip);

  const marker = svgEl('marker', {
    id: 'arrowHead', viewBox: '0 0 10 10', refX: 9, refY: 5,
    markerWidth: 5, markerHeight: 5, orient: 'auto-start-reverse'
  }, defs);
  svgEl('path', { d: 'M0,0 L10,5 L0,10 Z', fill: paint(INK) }, marker);

  // --- grid ---
  const grid = svgEl('g', {}, svg);
  for (let i = MIN; i <= MAX; i++) {
    const cls = 'grid-line' + (i % 5 === 0 ? ' five' : '');
    svgEl('line', { class: cls, x1: toPx(i), y1: toPy(MAX), x2: toPx(i), y2: toPy(MIN) }, grid);
    svgEl('line', { class: cls, x1: toPx(MIN), y1: toPy(i), x2: toPx(MAX), y2: toPy(i) }, grid);
  }
  svgEl('rect', {
    class: 'plot-frame', x: toPx(MIN), y: toPy(MAX),
    width: (MAX - MIN) * UNIT, height: (MAX - MIN) * UNIT
  }, svg);

  // --- axes with arrows on both ends ---
  const ends = { 'marker-start': 'url(#arrowHead)', 'marker-end': 'url(#arrowHead)' };
  svgEl('line', { class: 'axis', x1: toPx(MIN) - 14, y1: OY, x2: toPx(MAX) + 14, y2: OY, ...ends }, svg);
  svgEl('line', { class: 'axis', x1: OX, y1: toPy(MAX) - 14, x2: OX, y2: toPy(MIN) + 14, ...ends }, svg);

  // --- axis numbers: under the x-axis, left of the y-axis ---
  const nums = svgEl('g', { class: 'axis-nums' }, svg);
  const put = (text, x, y, anchor) => {
    const t = svgEl('text', { class: 'axis-num', x, y, 'text-anchor': anchor }, nums);
    t.textContent = text;
  };
  for (let i = MIN; i <= MAX; i++) {
    if (i === 0 || i % gfx.step !== 0) continue;
    put(numText(i), toPx(i), OY + gfx.num * 1.06, 'middle');
    put(numText(i), OX - gfx.num * 0.35, toPy(i) + gfx.num * 0.36, 'end');
  }
  // the 0 sits just above the x-axis, clear of x = −1 and y = −1
  if (gfx.step < 5) put('0', OX - gfx.num * 0.35, OY - gfx.num * 0.3, 'end');

  const name = (text, x, y, anchor) => {
    const t = svgEl('text', { class: 'axis-name', x, y, 'text-anchor': anchor }, nums);
    t.textContent = text;
  };
  name('x', SIZE - 3, OY - gfx.num * 0.55, 'end');
  name('y', OX + gfx.num * 0.5, gfx.num * 0.72, 'start');

  // --- dynamic layers (order matters: lines under points) ---
  linesLayer = svgEl('g', { 'clip-path': 'url(#plotClip)' }, svg);
  riseLayer = svgEl('g', { 'pointer-events': 'none' }, svg);
  hoverLayer = svgEl('g', { 'clip-path': 'url(#plotClip)', 'pointer-events': 'none' }, svg);
  pointsLayer = svgEl('g', {}, svg);
  animLayer = svgEl('g', { 'pointer-events': 'none' }, svg);  // always on top
}

/* ------------------------------------------------------------
   6. Line maths
   ------------------------------------------------------------ */

/** Recalculate slope / intercept for a line that is defined by two points. */
function recomputeLine(line) {
  if (line.kind !== 'points') return;
  const a = points.find(p => p.id === line.p1);
  const b = points.find(p => p.id === line.p2);
  if (!a || !b) return;
  if (a.x === b.x) {
    line.vertical = true;
    line.xVal = a.x;
    line.m = Infinity;
    line.b = NaN;
  } else {
    line.vertical = false;
    line.m = (b.y - a.y) / (b.x - a.x);
    line.b = a.y - line.m * a.x;
  }
}

function yAt(line, x) { return line.m * x + line.b; }

/** True when no part of the line falls inside the visible window. */
function isOffGrid(line) {
  if (line.vertical) return Math.abs(line.xVal) > MAX;
  const a = yAt(line, MIN), b = yAt(line, MAX);
  return (a > MAX && b > MAX) || (a < MIN && b < MIN);
}

/** Distance in svg units from an svg point to an (infinite) line. */
function distanceToLine(line, sx, sy) {
  if (line.vertical) return Math.abs(sx - toPx(line.xVal));
  const x1 = toPx(MIN), y1 = toPy(yAt(line, MIN));
  const x2 = toPx(MAX), y2 = toPy(yAt(line, MAX));
  const dx = x2 - x1, dy = y2 - y1;
  return Math.abs(dy * sx - dx * sy + x2 * y1 - y2 * x1) / Math.hypot(dx, dy);
}

/**
 * The step to draw for a line's slope: across first, then up or down.
 * A line built from two points steps from one to the other. A typed line
 * steps from its y-intercept, or from the closest grid corner that fits.
 */
function slopeStep(line) {
  if (line.vertical || near(line.m, 0)) return null;
  if (line.kind === 'points') {
    const ends = [line.p1, line.p2].map(id => points.find(p => p.id === id));
    if (ends.some(p => !p)) return null;
    const [a, b] = ends.sort((p, q) => p.x - q.x);
    return { x: a.x, y: a.y, run: b.x - a.x, rise: b.y - a.y };
  }
  const f = asFraction(line.m, 10);
  const run = f ? f.d : 1, rise = line.m * run;
  const starts = [0]; for (let i = 1; i <= MAX; i++) starts.push(i, -i);
  const fits = x => inside(x) && inside(x + run) && inside(yAt(line, x)) && inside(yAt(line, x) + rise);
  const x = starts.find(s => fits(s) && near(yAt(line, s), Math.round(yAt(line, s)))) ?? starts.find(fits);
  return x === undefined ? null : { x, y: yAt(line, x), run, rise };
}

/** The line being talked about: the newest one, or the last one touched. */
const focusLine = () => lines.find(l => l.id === focusLineId) || lines[lines.length - 1] || null;

/* ------------------------------------------------------------
   7. Rendering — graph
   ------------------------------------------------------------ */

/* Boxes already used by a label, so the next one can keep clear of them. */
let taken = [];
const overlaps = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
const isFree = box => !taken.some(t => overlaps(box, t));
const fitsPlane = box => box.x >= 2 && box.y >= 2 && box.x + box.w <= SIZE - 2 && box.y + box.h <= SIZE - 2;

const onAxis = b => overlaps(b, { x: OX - 3, y: 0, w: 6, h: SIZE }) || overlaps(b, { x: 0, y: OY - 3, w: SIZE, h: 6 });

function renderGraph(force) {
  taken = points.map(p => ({ x: toPx(p.x) - gfx.dot, y: toPy(p.y) - gfx.dot, w: gfx.dot * 2, h: gfx.dot * 2 }));
  renderLinesOnGraph();
  renderRise();
  renderPointsOnGraph();
  renderOverlay(force);
  renderTags();
  hideCoveredNumbers();
}

function renderLinesOnGraph() {
  linesLayer.innerHTML = '';
  lines.forEach(line => {
    let x1, y1, x2, y2;
    if (line.vertical) {
      x1 = x2 = toPx(line.xVal);
      y1 = toPy(MAX + 2); y2 = toPy(MIN - 2);
    } else {
      x1 = toPx(MIN - 3); y1 = toPy(yAt(line, MIN - 3));
      x2 = toPx(MAX + 3); y2 = toPy(yAt(line, MAX + 3));
    }
    svgEl('line', { class: 'line-path', x1, y1, x2, y2, stroke: paint(line.color) }, linesLayer);
  });
}

/** Rise and run, drawn as one step along the line in focus. */
function renderRise() {
  riseLayer.innerHTML = '';
  const line = focusLine();
  const s = showRise && line && slopeStep(line);
  if (!s) return;
  const x1 = toPx(s.x), y1 = toPy(s.y), x2 = toPx(s.x + s.run), y2 = toPy(s.y + s.rise);
  const color = paint(MEASURE), up = s.rise > 0;
  svgEl('path', { class: 'rise', d: `M${x1} ${y1}H${x2}V${y2}`, stroke: color }, riseLayer);
  taken.push({ x: x1, y: y1 - 4, w: x2 - x1, h: 8 }, { x: x2 - 4, y: Math.min(y1, y2), w: 8, h: Math.abs(y2 - y1) });

  const ink = gfx.label * 0.72, h = ink + 10;                   // height of the digits, and of a label
  const label = (text, xs, ys) => {
    const el = svgEl('text', { class: 'rise-num', fill: color }, riseLayer);
    el.textContent = text;
    const w = el.getComputedTextLength() + 8;
    const boxes = ys.flatMap(y => xs(w).map(x => ({ x, y, w, h }))).filter(fitsPlane);
    const open = boxes.filter(isFree);
    const best = open.find(b => !onAxis(b) && !lines.some(l => crosses(l, b))) || open.find(b => !onAxis(b)) || open[0] || boxes[0];
    if (!best) { el.remove(); return; }
    el.setAttribute('x', best.x + 4);
    el.setAttribute('y', best.y + ink + 5);
    taken.push(best);
  };
  // the run goes on the far side of the line, the rise beside its own leg
  const near1 = up ? y1 + 7 : y1 - h - 7, far1 = up ? OY + 5 : OY - h - 5;
  const runY = [near1]; if (Math.abs(far1 - near1) < UNIT * 1.6 && (up ? far1 > near1 : far1 < near1)) runY.push(far1);
  runY.push(up ? y1 - h - 7 : y1 + 7);
  label('run ' + numText(s.run), w => [(x1 + x2 - w) / 2, x1 + 4, x2 - w, x2 + 4], runY);
  const mid = (y1 + y2 - h) / 2;
  label('rise ' + numText(s.rise, line.dec), w => [x2 + 10, x2 - 10 - w], [mid, OY - h - 4, OY + 4, mid - h / 2, mid + h / 2]
    .filter(y => y + h > Math.min(y1, y2) - 6 && y < Math.max(y1, y2) + 6));
}

function renderPointsOnGraph() {
  const active = document.activeElement;
  const focusedId = active && active.closest && active.closest('.point') ? Number(active.closest('.point').dataset.id) : null;
  pointsLayer.innerHTML = '';
  points.forEach(p => {
    const line = lines.find(l => l.id === p.lineId);
    const color = paint(line ? line.color : INK);
    const cls = 'point' + (p.id === selectedPointId ? ' selected' : '')
      + (drag && drag.id === p.id ? ' dragging' : '')
      + (p.id === justLandedId ? ' just-landed' : '');

    const g = svgEl('g', {
      class: cls, 'data-id': p.id, tabindex: 0, role: 'button',
      'aria-label': `Point ${pair(p.x, p.y)}. Arrow keys move it. Delete removes it.`
    }, pointsLayer);
    svgEl('circle', { class: 'point-ring', cx: toPx(p.x), cy: toPy(p.y), r: gfx.ring, stroke: color }, g);
    // transparent disc so the whole area around the dot is grabbable
    svgEl('circle', { class: 'point-hit', cx: toPx(p.x), cy: toPy(p.y), r: gfx.hit }, g);
    svgEl('circle', { class: 'point-dot', cx: toPx(p.x), cy: toPy(p.y), r: gfx.dot, fill: color }, g);

    /* The label goes beside the dot, on the side away from the rise and run,
       and moves to another corner if something is already there. */
    const label = svgEl('text', { class: 'point-label', fill: color }, g);
    label.textContent = pair(p.x, p.y);
    const w = label.getComputedTextLength() + 6, ink = gfx.label * 0.74, h = ink + 8;
    const cx = toPx(p.x), cy = toPy(p.y), dx = gfx.dot * 1.3, dy = gfx.dot * 0.7;
    const at = { ne: [cx + dx, cy - dy - h], nw: [cx - dx - w, cy - dy - h], se: [cx + dx, cy + dy], sw: [cx - dx - w, cy + dy] };
    const order = line && !line.vertical && line.m > 0 ? ['nw', 'sw', 'ne', 'se']
      : line && !line.vertical && line.m < 0 ? ['sw', 'nw', 'se', 'ne'] : ['ne', 'nw', 'se', 'sw'];
    const boxes = order.map(k => ({ x: at[k][0], y: at[k][1], w, h }));
    const box = boxes.find(b => fitsPlane(b) && isFree(b)) || boxes.find(fitsPlane) || boxes[0];
    label.setAttribute('x', box.x + 3);
    label.setAttribute('y', box.y + ink + 2);
    taken.push(box);

    g.addEventListener('pointerdown', onPointPointerDown);
    g.addEventListener('keydown', onPointKey);
    if (p.id === focusedId) g.focus({ preventScroll: true });
  });
}

/** With two or more lines on the plane, each one carries its own equation. */
function renderTags() {
  tagLayer.innerHTML = '';
  if (lines.length < 2) return;
  const k = gfx.k;
  lines.forEach(line => {
    if (isOffGrid(line)) return;
    const el = document.createElement('div');
    el.className = 'line-tag';
    el.style.color = paint(line.color);
    el.innerHTML = eqHTML(line);
    tagLayer.appendChild(el);
    const w = el.offsetWidth * k, h = el.offsetHeight * k;
    const box = tagSpot(line, w, h);
    if (!box) { el.remove(); return; }
    taken.push(box);
    el.style.left = box.x / k + 'px';
    el.style.top = box.y / k + 'px';
  });
}

/** A place beside the line, near one end, that touches no label and no line. */
function tagSpot(line, w, h) {
  const lo = toPx(MIN) + 3, hi = toPx(MAX) - 3, top = toPy(MAX) + 3, bottom = toPy(MIN) - 3;
  const spots = [];
  const push = (px, py, nx, ny) => {
    const off = Math.abs(nx) * w / 2 + Math.abs(ny) * h / 2 + 9;
    spots.push({ x: px + nx * off - w / 2, y: py + ny * off - h / 2, w, h });
  };
  if (line.vertical) {
    for (let y = MAX - 1; y >= MIN + 1; y -= 0.5) { push(toPx(line.xVal), toPy(y), 1, 0); push(toPx(line.xVal), toPy(y), -1, 0); }
  } else {
    const len = Math.hypot(1, line.m), nx = line.m / len, ny = 1 / len;       // points down and to the right of the line
    for (let x = MAX; x >= MIN; x -= 0.25) {
      if (!inside(yAt(line, x))) continue;
      push(toPx(x), toPy(yAt(line, x)), nx, ny);
      push(toPx(x), toPy(yAt(line, x)), -nx, -ny);
    }
  }
  const ok = spots.filter(b => b.x >= lo && b.x + b.w <= hi && b.y >= top && b.y + b.h <= bottom);
  const onAxisNumber = b => gfx.step === 5 && [-10, -5, 5, 10].some(v =>
    overlaps(b, { x: toPx(v) - 24, y: OY, w: 48, h: gfx.num * 1.2 }) || overlaps(b, { x: OX - 54, y: toPy(v) - 16, w: 54, h: 32 }));
  const clear = b => isFree(b) && !lines.some(l => crosses(l, b));
  return ok.find(b => clear(b) && !onAxisNumber(b) && !onAxis(b)) || ok.find(b => clear(b) && !onAxisNumber(b)) || ok.find(clear) || ok.find(isFree) || ok[0];
}

/** Does a line run through a box? True when its corners are on both sides. */
function crosses(line, b) {
  const side = (sx, sy) => (line.vertical ? sx - toPx(line.xVal) : sy - toPy(yAt(line, toUx(sx))));
  const s = [side(b.x, b.y), side(b.x + b.w, b.y), side(b.x, b.y + b.h), side(b.x + b.w, b.y + b.h)];
  return Math.min(...s) < 4 && Math.max(...s) > -4;
}

/** An axis number steps aside when a label lands on it. */
function hideCoveredNumbers() {
  svg.querySelectorAll('.axis-num').forEach(t => {
    const b = t.getBBox();
    const box = { x: b.x + 3, y: b.y + b.height * 0.24, w: b.width - 6, h: b.height * 0.5 };
    t.style.visibility = isFree(box) ? '' : 'hidden';
  });
}

/* ------------------------------------------------------------
   8. Rendering — HTML overlay (delete button + hover read-out)
   ------------------------------------------------------------ */

function svgToOverlay(sx, sy) { return { x: sx / gfx.k, y: sy / gfx.k }; }

function initOverlay() {
  overlay.innerHTML = '';
  const layer = cls => { const d = document.createElement('div'); d.className = 'overlay-layer ' + cls; overlay.append(d); return d; };
  tagLayer = layer('tips');
  actionLayer = layer('');
  tipLayer = layer('tips');
}

/**
 * The delete button is only rebuilt when the selection actually changes, so it
 * does not flicker while the mouse moves around the graph.
 */
function renderOverlay(force) {
  const sel = points.find(p => p.id === selectedPointId);
  const showAction = sel && !drag;
  const key = showAction ? `${sel.id}:${sel.x},${sel.y}` : '';

  if (key !== actionKey || force) {
    actionKey = key;
    actionLayer.innerHTML = '';
    if (showAction) {
      const below = sel.y > MAX - 3;
      const pos = svgToOverlay(clamp(toPx(sel.x), 90 * gfx.k, SIZE - 90 * gfx.k), toPy(sel.y) + (below ? 1 : -1) * (gfx.dot + 12 + gfx.label));
      const btn = document.createElement('button');
      btn.className = 'btn point-action' + (below ? ' is-below' : '');
      btn.type = 'button';
      btn.textContent = 'Delete point';
      btn.style.left = pos.x + 'px';
      btn.style.top = pos.y + 'px';
      // The button lives outside the <svg>, so its click never reaches the graph.
      btn.addEventListener('click', ev => { ev.stopPropagation(); deletePoint(sel.id); });
      actionLayer.appendChild(btn);
    }
  }

  // Hover read-out beside the cursor
  tipLayer.innerHTML = '';
  const line = hover && lines.find(l => l.id === hover.lineId);
  if (line) {
    const tip = document.createElement('div');
    tip.className = 'hover-tip' + (hover.cursorX > overlay.clientWidth * 0.62 ? ' flip' : '');
    tip.style.left = hover.cursorX + 'px';
    tip.style.top = hover.cursorY + 'px';
    tip.style.background = paint(line.color);
    tip.innerHTML = `(${numHTML(hover.x, line.dec)}, ${numHTML(hover.y, line.dec)})`;
    tipLayer.appendChild(tip);
  }
}

function renderHoverMarker() {
  hoverLayer.innerHTML = '';
  if (!hover) return;
  const line = lines.find(l => l.id === hover.lineId);
  if (!line) return;
  const cx = toPx(hover.x), cy = toPy(hover.y);
  svgEl('line', { class: 'hover-guide', x1: cx, y1: cy, x2: cx, y2: OY, stroke: paint(line.color) }, hoverLayer);
  svgEl('line', { class: 'hover-guide', x1: cx, y1: cy, x2: OX, y2: cy, stroke: paint(line.color) }, hoverLayer);
  svgEl('circle', { class: 'hover-dot', cx, cy, r: gfx.hover, stroke: paint(line.color) }, hoverLayer);
}

/* ------------------------------------------------------------
   9. Rendering — equation cards, tables, carousel
   ------------------------------------------------------------ */

/*
  Two cards side by side where there is room, one on a phone. A card is built
  once and then only its words change, so the table holds still while a point
  is dragged.
*/
const cards = new Map();      // line id -> { el, eq, facts, body }
const cardsPerPage = () => (lines.length > 1 && cardsViewport.clientWidth > 420 ? 2 : 1);
const pageCount = () => Math.max(1, Math.ceil(lines.length / cardsPerPage()));

function renderCards() {
  const has = lines.length > 0;
  linesEmpty.hidden = has;
  cardsViewport.hidden = !has;
  cardsTrack.style.setProperty('--per-page', cardsPerPage());
  linesPanel.classList.toggle('has-pair', cardsPerPage() === 2);

  for (const [id, card] of cards) if (!lines.some(l => l.id === id)) { card.el.remove(); cards.delete(id); }
  lines.forEach((line, i) => {
    let card = cards.get(line.id);
    const fresh = !card;
    if (fresh) { card = buildCard(line); cards.set(line.id, card); }
    if (cardsTrack.children[i] !== card.el) cardsTrack.insertBefore(card.el, cardsTrack.children[i] || null);
    fillCard(line, card);
    if (fresh) openAtZero(card);
  });
  setPage(page);
}

function buildCard(line) {
  const el = document.createElement('article');
  el.className = 'line-card';
  el.dataset.lineId = line.id;
  el.innerHTML = `<div class="card-top"><h2 class="card-eq"></h2>
      <button class="card-close" type="button">×</button></div>
    <div class="card-facts"></div>
    <div class="table-wrap" tabindex="0" role="region" aria-label="Table of values">
      <table class="vt"><thead><tr><th scope="col"><i>x</i></th><th scope="col"><i>y</i></th></tr></thead><tbody></tbody></table>
    </div>`;
  const body = el.querySelector('tbody');
  for (let i = MIN; i <= MAX; i++) {
    const tr = document.createElement('tr');
    tr.dataset.step = i;
    tr.innerHTML = '<td></td><td></td>';
    body.appendChild(tr);
  }
  el.querySelector('.card-close').addEventListener('click', () => deleteLine(line.id));
  return { el, eq: el.querySelector('.card-eq'), facts: el.querySelector('.card-facts'), close: el.querySelector('.card-close'), body, wrap: el.querySelector('.table-wrap') };
}

function fillCard(line, card) {
  const set = (node, html) => { if (node.innerHTML !== html) node.innerHTML = html; };
  card.el.style.setProperty('--card-color', paint(line.color));
  set(card.eq, eqHTML(line));
  card.close.setAttribute('aria-label', 'Remove ' + eqText(line));
  card.close.title = 'Remove this line';

  const two = cardsPerPage() === 2;
  if (line.vertical) {
    set(card.facts, `<span class="fact">slope <b>undefined</b></span><span class="fact">${near(line.xVal, 0) ? 'every point is on the <i>y</i>-axis' : 'no <i>y</i>-intercept'}</span>`);
  } else {
    set(card.facts, `<span class="fact">${two ? '' : 'slope '}<i>m</i> ${equals(line.m, line.dec)} <b>${numHTML(line.m, line.dec)}</b></span>`
      + `<span class="fact">${two ? '' : '<i>y</i>-intercept '}<i>b</i> ${equals(line.b, line.dec)} <b>${numHTML(line.b, line.dec)}</b></span>`);
  }

  [...card.body.children].forEach(tr => {
    const i = +tr.dataset.step;
    const x = line.vertical ? line.xVal : i;
    const y = line.vertical ? i : yAt(line, i);
    tr.classList.toggle('off', !inside(y) || !inside(x));
    set(tr.children[0], numHTML(x, line.dec));
    set(tr.children[1], (isRounded(y, line.dec) ? '≈ ' : '') + numHTML(y, line.dec));
  });
  fitText(card.eq);
}

/** Shrink one line of text only when it is wider than its box. */
function fitText(el) {
  el.style.fontSize = '';
  let size = parseFloat(getComputedStyle(el).fontSize);
  for (let i = 0; i < 14 && el.scrollWidth > el.clientWidth + 1; i++) { size *= 0.94; el.style.fontSize = size + 'px'; }
}

/** The table opens around x = 0, where the y-intercept is. */
function openAtZero(card) {
  const row = card.body.querySelector(`tr[data-step="${FIRST_ROW}"]`);
  const head = card.el.querySelector('thead');
  card.wrap.scrollTop = row.offsetTop - head.offsetHeight;
}

function setPage(p) {
  page = clamp(p, 0, pageCount() - 1);
  // the last page is always full, so a third line sits beside the second
  const per = cardsPerPage(), first = firstCard() + 1, last = Math.min(lines.length, first + per - 1);
  carouselNav.hidden = pageCount() < 2;
  pageOut.textContent = (first === last ? `Line ${first}` : `Lines ${first} and ${last}`) + ` of ${lines.length}`;
  prevPageBtn.setAttribute('aria-disabled', page === 0);
  nextPageBtn.setAttribute('aria-disabled', page >= pageCount() - 1);
  lines.forEach((l, i) => { cards.get(l.id).el.inert = i + 1 < first || i + 1 > last; });
  applyPageOffset();
}

const firstCard = () => Math.max(0, Math.min(page * cardsPerPage(), lines.length - cardsPerPage()));

function applyPageOffset() {
  cardsTrack.style.transform = `translateX(${-firstCard() * (cardsViewport.clientWidth + CARD_GAP) / cardsPerPage()}px)`;
}

/** Make sure a given line's card is on the visible page. */
function ensureCardVisible(lineId) {
  const idx = lines.findIndex(l => l.id === lineId);
  if (idx < 0) return;
  if (idx >= firstCard() && idx < firstCard() + cardsPerPage()) return;
  setPage(Math.floor(idx / cardsPerPage()));
}

/* ------------------------------------------------------------
   10. Rendering — the list of points, the message and the buttons
   ------------------------------------------------------------ */

function renderPointsField() {
  pointsBtn.hidden = !points.length;
  pointsBtn.textContent = `Points (${points.length})`;
  if (!points.length) { pointsBtn.setAttribute('aria-expanded', 'false'); }
  pointsField.hidden = pointsBtn.getAttribute('aria-expanded') !== 'true';
  pointsField.innerHTML = '';
  points.slice().sort((a, b) => a.x - b.x || a.y - b.y).forEach(p => {
    const line = lines.find(l => l.id === p.lineId);
    const chip = document.createElement('span');
    chip.className = 'pt-chip';
    chip.style.setProperty('--chip-color', paint(line ? line.color : INK));
    chip.innerHTML = `<span class="pt-dot"></span>${pair(p.x, p.y)}<button type="button" aria-label="Delete point ${pair(p.x, p.y)}">×</button>`;
    chip.querySelector('button').addEventListener('click', () => { deletePoint(p.id); (pointsField.querySelector('button') || clearBtn).focus(); });
    pointsField.appendChild(chip);
  });
}

/** One message, right under the boxes. kind: 'ok' | 'busy' | undefined (error) */
function say(text, kind) {
  const html = text ? String(text) : '';
  sayEl.className = 'gx-say' + (html && kind ? ' ' + kind : '');
  sayEl.innerHTML = html;
  if (!html || kind) [eqInput, ptInput].forEach(i => { i.classList.remove('invalid'); i.removeAttribute('aria-invalid'); });
}

/** Whenever exactly two points are not yet part of a line, offer to draw one. */
function renderAsk() {
  const free = points.filter(p => p.lineId === null);
  const on = free.length === 2 && !drag && !travel;
  const [a, b] = free.slice().sort((p, q) => p.x - q.x || p.y - q.y);
  const key = on ? pairKey(a, b) : '';
  const waiting = on && !declinedPairs.has(key);
  frame.classList.toggle('is-asking', waiting);
  const show = !on ? '' : (waiting ? 'ask' : 'later') + key;
  if (askEl.dataset.show === show) return;
  askEl.dataset.show = show;
  askEl.innerHTML = '';
  askEl.hidden = !on;
  if (!on) return;
  const button = (label, cls, fn) => { const x = document.createElement('button'); x.type = 'button'; x.className = 'btn ' + cls; x.textContent = label; x.addEventListener('click', fn); askEl.append(x); };
  if (waiting) {
    const q = document.createElement('span');
    q.textContent = `Draw the line through ${pair(a.x, a.y)} and ${pair(b.x, b.y)}?`;
    askEl.append(q);
    button('Yes', 'btn-primary', () => createLineFromPoints(a.id, b.id));
    button('Not now', '', () => { declinedPairs.add(key); renderAsk(); const back = askEl.querySelector('button'); if (back) back.focus(); });
  } else {
    button(`Draw the line through ${pair(a.x, a.y)} and ${pair(b.x, b.y)}`, '', () => createLineFromPoints(a.id, b.id));
  }
}

function renderButtons() {
  undoBtn.setAttribute('aria-disabled', !undoStack.length);
  clearBtn.setAttribute('aria-disabled', !points.length && !lines.length);
  const line = focusLine();
  riseBtn.hidden = !line || !slopeStep(line);
  riseBtn.textContent = showRise ? 'Hide rise and run' : 'Show rise and run';
}

/* ------------------------------------------------------------
   11. Master update
   ------------------------------------------------------------ */

function update() {
  lines.forEach(recomputeLine);
  renderGraph();
  renderHoverMarker();
  renderCards();
  renderPointsField();
  renderAsk();
  renderButtons();
}

/* ------------------------------------------------------------
   12. Help window
   ------------------------------------------------------------ */

const isModalOpen = () => modalRoot.classList.contains('open');
let modalOpener = null;

function closeModal() {
  modalRoot.classList.remove('open');
  modalRoot.setAttribute('aria-hidden', 'true');
  modalRoot.innerHTML = '';
  if (modalOpener) modalOpener.focus();
}

function openHelp() {
  modalOpener = document.activeElement;
  modalRoot.innerHTML = `<div class="modal-backdrop"><div class="modal" role="dialog" aria-modal="true" aria-labelledby="gxHelpTitle">
    <h2 class="modal-title" id="gxHelpTitle">How it works</h2>
    <ul class="help-list">
      <li><strong>Click a corner</strong> to plot a point. Drag a point to move it.</li>
      <li><strong>Two points</strong> can make a line. Press <strong>Yes</strong> under the boxes.</li>
      <li><strong>Type</strong> a point like (3, 4) or a line like y = 2x + 1.</li>
      <li><strong>Point at a line</strong> to light up its row in the table.</li>
      <li><strong>Click a point</strong> once to get its Delete button.</li>
    </ul>
    <div class="modal-actions"><button class="btn btn-primary" type="button">Got it</button></div></div></div>`;
  modalRoot.classList.add('open');
  modalRoot.setAttribute('aria-hidden', 'false');
  const ok = modalRoot.querySelector('.btn');
  ok.addEventListener('click', closeModal);
  modalRoot.firstElementChild.addEventListener('mousedown', ev => { if (ev.target === ev.currentTarget) closeModal(); });
  ok.focus({ preventScroll: true });
}

document.addEventListener('keydown', ev => {
  if (!isModalOpen()) return;
  if (ev.key === 'Escape') closeModal();
  else if (ev.key === 'Tab') ev.preventDefault();      // "Got it" is the only stop
});

/* ------------------------------------------------------------
   13. Points: create, delete, drag, move with the keyboard
   ------------------------------------------------------------ */

const pointAt = (x, y) => points.find(p => p.x === x && p.y === y);

/** "left 3, down 4": how to walk to a point from the origin. */
function directions(x, y) {
  const parts = [];
  if (x) parts.push((x < 0 ? 'left ' : 'right ') + Math.abs(x));
  if (y) parts.push((y < 0 ? 'down ' : 'up ') + Math.abs(y));
  return parts.join(', ') || 'the origin';
}

function addPoint(x, y) {
  if (pointAt(x, y)) return null;
  remember();
  const p = { id: nextPointId++, x, y, lineId: null };
  points.push(p);
  selectedPointId = null;
  say(`Plotted ${pair(x, y)}: ${directions(x, y)}.`, 'ok');
  update();
  return p;
}

function deletePoint(id) {
  const p = points.find(pt => pt.id === id);
  if (!p) return;
  remember();
  // Removing a point that defines a line removes that line too.
  const line = lines.find(l => l.id === p.lineId);
  if (line) removeLineRecord(line.id, id);
  points = points.filter(pt => pt.id !== id);
  if (selectedPointId === id) selectedPointId = null;
  hover = null; clearTableHighlight();
  say(line ? `Deleted ${pair(p.x, p.y)} and its line.` : `Deleted ${pair(p.x, p.y)}.`, 'ok');
  update();
}

function movePoint(id, x, y) {
  const p = points.find(pt => pt.id === id);
  if (!p) return false;
  const blocker = pointAt(x, y);
  if (blocker && blocker.id !== id) return false;
  p.x = x; p.y = y;
  if (p.lineId) focusLineId = p.lineId;
  return true;
}

const ARROWS = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] };

function onPointKey(ev) {
  const id = Number(ev.currentTarget.dataset.id);
  const p = points.find(pt => pt.id === id);
  if (!p) return;
  if (ev.key === 'Delete' || ev.key === 'Backspace') { ev.preventDefault(); deletePoint(id); (pointsLayer.querySelector('.point') || ptInput).focus({ preventScroll: true }); return; }
  if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); selectedPointId = selectedPointId === id ? null : id; update(); return; }
  const step = ARROWS[ev.key];
  if (!step) return;
  ev.preventDefault();
  const nx = p.x + step[0], ny = p.y + step[1];
  if (!inside(nx) || !inside(ny) || pointAt(nx, ny)) return;
  remember('move' + id);
  selectedPointId = null;
  movePoint(id, nx, ny);
  say('');
  update();
}

/* ---- dragging ---- */

function eventToGraph(ev) {
  const pt = svg.createSVGPoint();
  pt.x = ev.clientX; pt.y = ev.clientY;
  const loc = pt.matrixTransform(svg.getScreenCTM().inverse());
  return { x: toUx(loc.x), y: toUy(loc.y), sx: loc.x, sy: loc.y };
}

function onPointPointerDown(ev) {
  if (ev.button) return;
  ev.preventDefault();
  ev.stopPropagation();
  const id = Number(ev.currentTarget.dataset.id);
  if (!points.some(pt => pt.id === id)) return;
  drag = { id, startX: ev.clientX, startY: ev.clientY, moved: false, before: snapshot() };
  hover = null;
  clearTableHighlight();
  renderHoverMarker();
  window.addEventListener('pointermove', onDragMove);
  window.addEventListener('pointerup', onDragEnd);
  window.addEventListener('pointercancel', onDragEnd);
}

function onDragMove(ev) {
  if (!drag) return;
  if (Math.hypot(ev.clientX - drag.startX, ev.clientY - drag.startY) > 4) drag.moved = true;
  if (!drag.moved) return;
  const g = eventToGraph(ev);
  const nx = clamp(Math.round(g.x), MIN, MAX);
  const ny = clamp(Math.round(g.y), MIN, MAX);
  const p = points.find(pt => pt.id === drag.id);
  if (!p || (p.x === nx && p.y === ny)) return;
  // snap to the nearest corner; ignore corners already taken
  if (movePoint(drag.id, nx, ny)) { if (sayEl.textContent) say(''); update(); }
}

function onDragEnd() {
  window.removeEventListener('pointermove', onDragMove);
  window.removeEventListener('pointerup', onDragEnd);
  window.removeEventListener('pointercancel', onDragEnd);
  if (!drag) return;
  const { id, moved, before } = drag;
  const p = points.find(pt => pt.id === id), was = before.points.find(pt => pt.id === id);
  drag = null;
  suppressNextClick = true;                  // the click that follows must not plot a point
  setTimeout(() => { suppressNextClick = false; }, 0);
  if (moved) {
    if (p && (p.x !== was.x || p.y !== was.y)) remember('', before);
    selectedPointId = null;                  // a dragged point never shows the delete button
  } else {
    selectedPointId = (selectedPointId === id) ? null : id;
    if (p && p.lineId) focusLineId = p.lineId;
  }
  update();
}

/* ------------------------------------------------------------
   14. Graph pointer events: click to plot, hover to read a line
   ------------------------------------------------------------ */

svg.addEventListener('click', ev => {
  if (suppressNextClick) { suppressNextClick = false; return; }
  if (ev.target.closest && ev.target.closest('.point')) return;  // the point handles itself
  if (isModalOpen() || travel) return;

  const g = eventToGraph(ev);
  const x = Math.round(g.x) + 0, y = Math.round(g.y) + 0;
  if (!inside(x) || !inside(y)) return;

  // Clicking the corner an existing point sits on selects it instead of stacking.
  const existing = pointAt(x, y);
  if (existing) {
    selectedPointId = (selectedPointId === existing.id) ? null : existing.id;
    update();
    return;
  }
  addPoint(x, y);
});

function endHover() {
  if (!hover) return;
  hover = null; clearTableHighlight(); renderHoverMarker(); renderOverlay();
}

svg.addEventListener('pointermove', ev => {
  if (drag || travel || ev.pointerType === 'touch') return;
  const g = eventToGraph(ev);

  let best = null;
  lines.forEach(line => {
    const d = distanceToLine(line, g.sx, g.sy);
    if (d <= HOVER_TOL && (!best || d < best.d)) best = { line, d };
  });
  if (!best || Math.abs(g.x) > MAX + 0.5 || Math.abs(g.y) > MAX + 0.5) return endHover();

  const line = best.line;
  const step = clamp(Math.round(line.vertical ? g.y : g.x), MIN, MAX) + 0;
  const hx = line.vertical ? line.xVal : step, hy = line.vertical ? step : yAt(line, step);
  if (!inside(hy) || !inside(hx)) return endHover();

  const box = overlay.getBoundingClientRect();
  const changed = !hover || hover.lineId !== line.id || hover.step !== step;
  if (!hover || hover.lineId !== line.id) ensureCardVisible(line.id);
  hover = { lineId: line.id, x: hx, y: hy, step, cursorX: ev.clientX - box.left, cursorY: ev.clientY - box.top };
  if (changed) { highlightTableRow(line.id, step); renderHoverMarker(); }
  renderOverlay();
});

svg.addEventListener('pointerleave', () => { if (!drag) endHover(); });

function clearTableHighlight() {
  cardsTrack.querySelectorAll('tr.hl').forEach(tr => tr.classList.remove('hl'));
}

function highlightTableRow(lineId, step) {
  clearTableHighlight();
  const card = cards.get(lineId);
  const row = card && card.body.querySelector(`tr[data-step="${step}"]`);
  if (!row) return;
  row.classList.add('hl');
  // scroll only the table body, never the page or the carousel
  const { wrap } = card, headH = card.el.querySelector('thead').offsetHeight;
  const top = row.offsetTop, h = row.offsetHeight;
  if (top - headH < wrap.scrollTop) wrap.scrollTop = Math.max(0, top - headH);
  else if (top + h > wrap.scrollTop + wrap.clientHeight) wrap.scrollTop = top + h - wrap.clientHeight;
}

/* ------------------------------------------------------------
   15. Lines: create, delete
   ------------------------------------------------------------ */

function nextColor() {
  const used = lines.map(l => l.color);
  const free = COLORS.find(c => !used.includes(c));
  return free || COLORS[colorCursor++ % COLORS.length];
}

function addLine(fields) {
  const line = { id: nextLineId++, color: nextColor(), vertical: false, m: 0, b: 0, xVal: 0, dec: false, bFirst: false, p1: null, p2: null, ...fields };
  recomputeLine(line);
  lines.push(line);
  focusLineId = line.id;
  selectedPointId = null;
  return line;
}

function createLineFromPoints(id1, id2) {
  const a = points.find(p => p.id === id1), b = points.find(p => p.id === id2);
  if (!a || !b) return;
  remember();
  const line = addLine({ kind: 'points', p1: id1, p2: id2 });
  a.lineId = b.lineId = line.id;
  say('');
  update();
  setPage(pageCount() - 1);
  svg.querySelector(`.point[data-id="${id2}"]`).focus({ preventScroll: true });
}

function createLineFromEquation(parsed) {
  remember();
  const line = addLine({ kind: 'equation', ...parsed });
  update();
  setPage(pageCount() - 1);
  return line;
}

/** Remove a line. `skipPointId` is a point being deleted anyway. */
function removeLineRecord(lineId, skipPointId) {
  const survivors = points.filter(p => p.lineId === lineId && p.id !== skipPointId);
  survivors.forEach(p => { p.lineId = null; });
  // Don't immediately re-ask about the very pair the user just took apart.
  if (survivors.length === 2) declinedPairs.add(pairKey(survivors[0], survivors[1]));
  lines = lines.filter(l => l.id !== lineId);
  if (focusLineId === lineId) focusLineId = null;
  if (hover && hover.lineId === lineId) { hover = null; clearTableHighlight(); }
}

function deleteLine(lineId) {
  const line = lines.find(l => l.id === lineId);
  if (!line) return;
  remember();
  const kept = points.some(p => p.lineId === lineId);
  removeLineRecord(lineId, null);
  say(`Removed ${eqHTML(line)}.${kept ? ' Its points stay.' : ''}`, 'ok');
  update();
  undoBtn.focus();
}

/* ------------------------------------------------------------
   16. Typing a line
   ------------------------------------------------------------ */

function parseNumber(token) {
  if (/^[+-]?(\d+\.?\d*|\.\d+)$/.test(token)) return parseFloat(token);
  const frac = token.match(/^([+-]?(?:\d+\.?\d*|\.\d+))\/(\d+\.?\d*|\.\d+)$/);
  if (frac) {
    const d = parseFloat(frac[2]);
    if (d === 0) return null;
    return parseFloat(frac[1]) / d;
  }
  return null;
}

/**
 * Accepts: y = 2x + 1 | y=-x+4 | y = 1/2x - 3 | y = 5 | 3x-2 | x = -4
 * Returns { m, b, dec, bFirst } or { vertical:true, xVal } or { error }
 */
function parseEquation(raw) {
  let s = (raw || '').toLowerCase()
    .replace(/[−–]/g, '-')      // typographic minus signs
    .replace(/[·×*()]/g, '')
    .replace(/\s+/g, '');

  if (!s) return { error: 'Type an equation first, like y = 2x + 1.' };
  const dec = s.includes('.');

  if (/^x=/.test(s)) {
    const v = parseNumber(s.slice(2));
    if (v === null) return { error: 'After “x =” type one number, like x = 3.' };
    if (!inside(v)) return { error: `This plane shows x from ${numText(MIN)} to ${MAX}.` };
    return { vertical: true, xVal: v, m: Infinity, b: NaN, dec };
  }

  if (/^y=/.test(s)) s = s.slice(2);
  else if (s.includes('=')) return { error: 'Start with “y =”, or “x =” for a vertical line.' };

  if (s === '') return { error: 'What does y equal? Try y = 2x + 1.' };
  if (/[^0-9x+\-./]/.test(s)) return { error: 'Use only numbers, x, +, −, / and a decimal point.' };

  const terms = s.replace(/-/g, '+-').split('+').filter(t => t !== '');
  if (!terms.length || /[+-]$/.test(s)) return { error: 'The equation stops early. Try y = 2x + 1.' };

  let m = 0, b = 0;
  for (const t of terms) {
    const shown = t.replace('-', '−');
    if (t.includes('x')) {
      const parts = t.split('x');
      if (parts.length !== 2) return { error: 'Use one x in a term, like 2x or 1/2x.' };
      let coef = parts[0];
      const after = parts[1];                  // supports "x/2"
      if (coef === '') coef = '1';
      else if (coef === '-') coef = '-1';
      let value = parseNumber(coef);
      if (value === null) return { error: `“${shown}” isn’t a term this tool can read.` };
      if (after !== '') {
        const div = after.startsWith('/') ? parseNumber(after.slice(1)) : null;
        if (div === null || div === 0) return { error: `“${shown}” isn’t a term this tool can read.` };
        value /= div;
      }
      m += value;
    } else {
      const value = parseNumber(t);
      if (value === null) return { error: `“${shown}” isn’t a number this tool can read.` };
      b += value;
    }
  }
  // a teacher who types y = 1 + 2x sees y = 1 + 2x
  const bFirst = terms.length === 2 && !terms[0].includes('x') && terms[1].includes('x');
  return { vertical: false, m, b, xVal: 0, dec, bFirst };
}

function markBad(input, text) {
  say(text);
  input.classList.add('invalid');
  input.setAttribute('aria-invalid', 'true');
  input.focus();
}

[eqInput, ptInput].forEach(input => input.addEventListener('input', () => {
  if (input.classList.contains('invalid')) say('');
}));

const sameLine = (a, b) => (a.vertical || b.vertical
  ? !!a.vertical && !!b.vertical && near(a.xVal, b.xVal)
  : near(a.m, b.m) && near(a.b, b.b));

eqForm.addEventListener('submit', ev => {
  ev.preventDefault();
  const parsed = parseEquation(eqInput.value);
  if (parsed.error) return markBad(eqInput, parsed.error);
  const twin = lines.find(l => sameLine(l, parsed));
  if (twin) { focusLineId = twin.id; ensureCardVisible(twin.id); update(); return markBad(eqInput, `${eqHTML(twin)} is already on the plane.`); }

  const line = createLineFromEquation(parsed);
  if (isOffGrid(line)) say(`${eqHTML(line)} doesn’t cross this part of the plane. Its table still works.`, 'ok');
  else say('');
  eqInput.value = '';
  eqInput.focus();
});

/* ------------------------------------------------------------
   16b. Typing a point + the "walk to the point" animation
   ------------------------------------------------------------ */

/** Accepts "(3, 4)", "3,4", "3 4", "-2, 5" — whole numbers only. */
function parsePair(raw) {
  const s = (raw || '').replace(/[−–]/g, '-').replace(/-\s+/g, '-').replace(/[()[\]{}]/g, '').trim();
  if (!s) return { error: 'Type a point first, like (3, 4).' };

  const parts = s.split(/[,;\s]+/).filter(Boolean);
  if (parts.length !== 2) return { error: 'A point needs two numbers, x then y, like (3, 4).' };
  if (!parts.every(p => /^[+-]?\d+(\.\d+)?$/.test(p))) return { error: 'Use two numbers, like (3, −4).' };
  if (!parts.every(p => Number.isInteger(+p))) return { error: 'This plane plots whole numbers only.' };
  const [x, y] = parts.map(p => +p + 0);
  if (!inside(x) || !inside(y)) return { error: `Both numbers have to be from ${numText(MIN)} to ${MAX}.` };
  return { x, y };
}

const easeInOut = p => (p < 0.5 ? 2 * p * p : 1 - Math.pow(-2 * p + 2, 2) / 2);
const easeOut = p => 1 - Math.pow(1 - p, 3);
const reducedMotion = () =>
  window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

function cancelTravel() {
  if (!travel) return;
  cancelAnimationFrame(travel.frame);
  travel = null;
  animLayer.innerHTML = '';
  ptBtn.setAttribute('aria-disabled', 'false');
}

/**
 * Random spark particles thrown off when the point lands. The old pale ambers
 * and white were invisible against the white plane once projected, so these are
 * deep shades and each particle is a little larger.
 */
function makeSparks() {
  const colors = ['#b45309', '#1d4ed8', '#5b21b6', '#115e59', '#86198f'];
  const s = gfx.dot / 9;            // follow the dot, so they read on a small plane
  const list = [];
  for (let i = 0; i < 18; i++) {
    const spread = (i / 18) * Math.PI * 2 + (Math.random() - 0.5) * 0.35;
    list.push({
      angle: spread,
      reach: (34 + Math.random() * 48) * s,
      size: (3.2 + Math.random() * 3.4) * s,
      color: colors[i % colors.length],
      lag: Math.random() * 0.16
    });
  }
  return list;
}

/**
 * Walk a pulsing dot from the origin: first ALONG the x-axis to the x-value,
 * then straight up/down to the y-value, then let off sparks and settle in.
 */
function plotWithAnimation(tx, ty) {
  if (travel) return;

  if (reducedMotion()) {              // respect the OS "reduce motion" setting
    landPoint(tx, ty);
    return;
  }

  const legs = [
    { x1: 0, y1: 0, x2: tx, y2: 0, caption: `across to x = ${numText(tx)}` },
    { x1: tx, y1: 0, x2: tx, y2: ty, caption: `${ty >= 0 ? 'up' : 'down'} to y = ${numText(ty)}` }
  ].filter(l => l.x1 !== l.x2 || l.y1 !== l.y2);

  const PAUSE = 160;      // beat at the corner, so the turn is obvious
  const SPARK = 720;
  let clock = 0;
  legs.forEach(l => {
    const dist = Math.hypot(l.x2 - l.x1, l.y2 - l.y1);
    l.dur = 280 + dist * 95;          // ~10 units/sec: visible, not sluggish
    l.start = clock;
    l.end = clock + l.dur;
    clock = l.end + PAUSE;
  });

  const travelEnd = legs.length ? legs[legs.length - 1].end : 0;
  const sparkStart = travelEnd + 70;
  const total = sparkStart + SPARK;

  ptBtn.setAttribute('aria-disabled', 'true');
  say('');

  travel = { tx, ty, sparks: makeSparks(), t0: performance.now(), frame: 0 };
  travel.frame = requestAnimationFrame(step);

  function step(now) {
    if (!travel) return;
    const t = now - travel.t0;
    animLayer.innerHTML = '';

    // ---- where is the dot right now? ----
    let px = tx, py = ty, caption = '';
    const done = [];
    for (const l of legs) {
      if (t >= l.end) { done.push(l); continue; }
      if (t >= l.start) {                       // mid-leg
        const p = easeInOut((t - l.start) / l.dur);
        px = l.x1 + (l.x2 - l.x1) * p;
        py = l.y1 + (l.y2 - l.y1) * p;
      } else {                                  // resting at the corner
        px = l.x1; py = l.y1;
      }
      caption = l.caption;
      break;
    }

    const cx = toPx(px), cy = toPy(py);

    // ---- dashed trail showing the path walked so far ----
    const path = [[0, 0]];
    done.forEach(l => path.push([l.x2, l.y2]));
    const tail = path[path.length - 1];
    if (tail[0] !== px || tail[1] !== py) path.push([px, py]);
    if (path.length > 1) {
      svgEl('polyline', {
        class: 'travel-trail',
        points: path.map(p => `${toPx(p[0])},${toPy(p[1])}`).join(' ')
      }, animLayer);
    }

    // ---- the pulsing traveller ----
    const beat = 0.5 + 0.5 * Math.sin(t / 115);
    if (t < sparkStart) {
      svgEl('circle', {
        class: 'travel-ring', cx, cy,
        r: gfx.dot * (1.65 + beat * 0.9), opacity: 0.75 - beat * 0.35
      }, animLayer);
    }
    svgEl('circle', { class: 'travel-dot', cx, cy, r: gfx.dot * (1 + beat * 0.33) }, animLayer);

    if (caption) {
      const cap = svgEl('text', {
        class: 'travel-caption', x: cx, y: cy - gfx.dot * 3 - beat * 3
      }, animLayer);
      cap.textContent = caption;
      const half = cap.getComputedTextLength() / 2 + 6;          // keep it on the plane
      cap.setAttribute('x', clamp(cx, half, SIZE - half));
    }

    // ---- landing: sparks + shockwave ----
    if (t >= sparkStart) {
      const sp = Math.min(1, (t - sparkStart) / SPARK);

      if (sp < 0.2) {
        svgEl('circle', {
          class: 'flash', cx, cy, r: 10 + sp * 60, opacity: 0.45 * (1 - sp / 0.2)
        }, animLayer);
      }
      [0, 0.13].forEach((offset, i) => {
        const rp = (sp - offset) / (1 - offset);
        if (rp <= 0) return;
        svgEl('circle', {
          class: 'shock', cx, cy,
          r: 8 + easeOut(rp) * (48 - i * 12),
          stroke: paint(i ? '#5b21b6' : '#b45309'),
          'stroke-width': 5 * (1 - rp),
          opacity: 0.9 * (1 - rp)
        }, animLayer);
      });

      travel.sparks.forEach(s => {
        const sp2 = Math.min(1, Math.max(0, (sp - s.lag) / (1 - s.lag)));
        if (sp2 <= 0) return;
        const dist = easeOut(sp2) * s.reach;
        svgEl('circle', {
          class: 'spark',
          cx: cx + Math.cos(s.angle) * dist,
          cy: cy + Math.sin(s.angle) * dist + sp2 * sp2 * 14,   // a little gravity
          r: Math.max(0.2, s.size * (1 - sp2 * 0.85)),
          fill: paint(s.color),
          opacity: 1 - sp2
        }, animLayer);
      });
    }

    if (t >= total) {
      animLayer.innerHTML = '';
      travel = null;
      ptBtn.setAttribute('aria-disabled', 'false');
      landPoint(tx, ty);
      if (document.activeElement === document.body) ptInput.focus();
      return;
    }
    travel.frame = requestAnimationFrame(step);
  }
}

/** Add the point for real and give it a one-off bounce. */
function landPoint(x, y) {
  const created = addPoint(x, y);
  if (!created) return;
  justLandedId = created.id;
  renderGraph();                  // drawn again so the bounce class is applied
  setTimeout(() => {
    if (justLandedId === created.id) { justLandedId = null; renderGraph(); }
  }, 520);
  ptInput.value = '';
}

ptForm.addEventListener('submit', ev => {
  ev.preventDefault();
  if (travel) return;
  const parsed = parsePair(ptInput.value);
  if (parsed.error) return markBad(ptInput, parsed.error);
  if (pointAt(parsed.x, parsed.y)) return markBad(ptInput, `${pair(parsed.x, parsed.y)} is already plotted.`);
  plotWithAnimation(parsed.x, parsed.y);
});

/* ------------------------------------------------------------
   17. Buttons + resize
   ------------------------------------------------------------ */

const off = btn => btn.getAttribute('aria-disabled') === 'true';

prevPageBtn.addEventListener('click', () => { if (!off(prevPageBtn)) setPage(page - 1); });
nextPageBtn.addEventListener('click', () => { if (!off(nextPageBtn)) setPage(page + 1); });
undoBtn.addEventListener('click', undo);
$('helpBtn').addEventListener('click', openHelp);

riseBtn.addEventListener('click', () => { showRise = !showRise; renderGraph(); renderButtons(); });

pointsBtn.addEventListener('click', () => {
  pointsBtn.setAttribute('aria-expanded', pointsBtn.getAttribute('aria-expanded') !== 'true');
  renderPointsField();
});

clearBtn.addEventListener('click', () => {
  if (off(clearBtn)) return;
  remember();
  cancelTravel();
  points = []; lines = [];
  selectedPointId = null; justLandedId = null; hover = null; focusLineId = null; page = 0;
  nextPointId = nextLineId = 1; colorCursor = 0;
  declinedPairs = new Set();
  eqInput.value = ptInput.value = '';
  say('');
  update();
});

let resizeTimer = null;
window.addEventListener('resize', () => {
  placeZoom();
  clearTimeout(resizeTimer);
  resizeTimer = setTimeout(() => { syncGraph(); renderCards(); }, 90);
});

if (window.ResizeObserver) {
  new ResizeObserver(() => { if (lines.length) applyPageOffset(); }).observe(cardsViewport);
  new ResizeObserver(() => { if (tagLayer) syncGraph(); }).observe(graphStage);
}

/* ------------------------------------------------------------
   18. Enlarge the equation and table into a movable window
   ------------------------------------------------------------ */

const ZOOM_FACTOR = 2;     // must match transform: scale() in the stylesheet
const ZOOM_MARGIN = 12;    // keep this much clear of the screen edges
const ZOOM_KEEP = 110;     // px of the window that must stay on screen
const zoomBtn = $('zoomBtn');
let zoom = null;           // { ghost, left, top, visW, visH }

/** Twice the size it has in the page, or as much as the screen allows. */
function placeZoom(center) {
  if (!zoom) return;
  const base = zoom.ghost.getBoundingClientRect();
  const vw = document.documentElement.clientWidth, vh = window.innerHeight;
  const maxW = Math.max(160, vw - ZOOM_MARGIN * 2), maxH = Math.max(120, vh - ZOOM_MARGIN * 2);
  zoom.visW = Math.min(base.width * ZOOM_FACTOR, maxW);
  zoom.visH = Math.min(base.height * ZOOM_FACTOR, maxH);
  linesPanel.style.width = zoom.visW / ZOOM_FACTOR + 'px';
  linesPanel.style.height = zoom.visH / ZOOM_FACTOR + 'px';
  if (center) { zoom.left = base.left; zoom.top = base.top; }
  zoom.left = clamp(zoom.left, ZOOM_MARGIN, Math.max(ZOOM_MARGIN, vw - zoom.visW - ZOOM_MARGIN));
  zoom.top = clamp(zoom.top, ZOOM_MARGIN, Math.max(ZOOM_MARGIN, vh - zoom.visH - ZOOM_MARGIN));
  linesPanel.style.left = zoom.left + 'px';
  linesPanel.style.top = zoom.top + 'px';
}

zoomBtn.addEventListener('click', () => {
  if (!zoom) {
    const ghost = document.createElement('div');
    ghost.className = 'panel-ghost';
    ghost.textContent = 'Enlarged. Drag the window by its top edge.';
    linesPanel.before(ghost);
    zoom = { ghost, left: 0, top: 0, visW: 0, visH: 0 };
    linesPanel.classList.add('is-zoomed');
    placeZoom(true);
  } else {
    zoom.ghost.remove();
    zoom = null;
    linesPanel.classList.remove('is-zoomed', 'is-dragging');
    linesPanel.removeAttribute('style');
  }
  zoomBtn.setAttribute('aria-pressed', !!zoom);
  zoomBtn.textContent = zoom ? 'Put back' : 'Enlarge';
  renderCards();
  cards.forEach(openAtZero);
});

$('zoomHandle').addEventListener('pointerdown', ev => {
  if (!zoom || ev.button !== 0) return;
  ev.preventDefault();
  const startX = ev.clientX - zoom.left, startY = ev.clientY - zoom.top;
  linesPanel.classList.add('is-dragging');
  const move = e => {
    zoom.left = clamp(e.clientX - startX, ZOOM_KEEP - zoom.visW, window.innerWidth - ZOOM_KEEP);
    zoom.top = clamp(e.clientY - startY, 0, window.innerHeight - 40);
    linesPanel.style.left = zoom.left + 'px';
    linesPanel.style.top = zoom.top + 'px';
  };
  const end = () => {
    ['pointerup', 'pointercancel'].forEach(t => window.removeEventListener(t, end));
    window.removeEventListener('pointermove', move);
    linesPanel.classList.remove('is-dragging');
  };
  window.addEventListener('pointermove', move);
  ['pointerup', 'pointercancel'].forEach(t => window.addEventListener(t, end));
});

/* ------------------------------------------------------------
   19. Start
   ------------------------------------------------------------ */

/* Redraw in the new colours when the site's dark-mode button is pressed. */
document.addEventListener('themechange', () => { buildGraph(); update(); renderOverlay(true); });

measureGraph();   // size the plane's type before it is drawn
buildGraph();
initOverlay();
update();
if (document.fonts) document.fonts.ready.then(() => syncGraph());   // label widths depend on the font
