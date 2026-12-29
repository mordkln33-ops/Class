/* ============================================================
   Circle Explorer — Geometry
   One circle and one question: how much of it have I swept out?

   The same part of a turn gives the arc and the sector:
     arc ....... (part of a turn) × 2πr
     sector .... (part of a turn) × πr²

   Show why opens three demonstrations beside the same circle:
     Wrap the radius ....... one radian, a whole turn, C = 2πr
     Convert ............... degrees, radians, and both formulas
     Why area has a half ... ½r²θ, one radian at a time and in slices

   Four rules hold everywhere:
   - the radius and the sweep are the only measurements that are stored;
     everything else is worked out from them in measure()
   - a sweep is kept exactly, as aπ + b with fractions a and b, so π/6
     twelve times is one turn and + 1 rad then − 1 rad changes nothing
   - rounding happens once, when a number is written, and gets ≈
   - nothing is dashed except the "before" outline of Compare
   ============================================================ */
'use strict';

/* ------------------------------------------------------------
   1. Exact numbers: a fraction is [top, bottom]
   ------------------------------------------------------------ */

const gcd = (a, b) => (b ? gcd(b, a % b) : Math.abs(a) || 1);
const fraction = (n, d = 1) => { const g = gcd(n, d) * (d < 0 ? -1 : 1); return [n / g + 0, d / g]; };
const plus = (x, y) => fraction(x[0] * y[1] + y[0] * x[1], x[1] * y[1]);
const by = (x, y) => fraction(x[0] * y[0], x[1] * y[1]);
const val = x => x[0] / x[1];
const sameFraction = (x, y) => x[0] === y[0] && x[1] === y[1];
const fromDecimal = v => fraction(Math.round(v * 1e4), 1e4);

/** The fraction as a decimal with at most four places, or null when it doesn't end by then. */
const decimal = x => { const v = x[0] * 1e4 / x[1]; return Number.isInteger(v) ? v / 1e4 : null; };

/* ------------------------------------------------------------
   2. The sweep, and everything measured from it
   ------------------------------------------------------------ */

const TAU = 2 * Math.PI;
const RADIUS = { min: 0.5, max: 100 };
const STANDARD = [0, 30, 45, 60, 90, 120, 135, 150, 180, 210, 225, 240, 270, 300, 315, 330, 360];

/** aπ + b radians. pi: typed as a multiple of π, so it stays written that way. */
const sweep = (a, b = [0, 1], pi = false) => ({ a, b, pi });
const degrees = d => sweep(by(fromDecimal(d), [1, 180]));
const radians = v => sweep([0, 1], fromDecimal(v));
const NONE = sweep([0, 1]), FULL = sweep([2, 1]);

const theta = t => val(t.a) * Math.PI + val(t.b);
const degOf = t => val(t.a) * 180 + val(t.b) * 180 / Math.PI;
const sameSweep = (s, t) => sameFraction(s.a, t.a) && sameFraction(s.b, t.b);
const isNone = t => sameSweep(t, NONE);
const isFull = t => sameSweep(t, FULL);
const kindOf = t => (!t.b[0] ? 'pi' : !t.a[0] ? 'rad' : 'mixed');

/** The sweep never leaves 0 to one full turn. */
const hold = t => (theta(t) >= TAU - 1e-12 ? FULL : theta(t) <= 1e-12 ? NONE : t);

/** Worth writing with π: a multiple of 15°, or typed that way. Any other angle would give a noisy fraction. */
const isNeat = t => !t.b[0] && (t.pi || 12 % t.a[1] === 0);

const STEPS = { deg: [1, 180], p6: [1, 6], p4: [1, 4], p2: [1, 2] };

/** One tap on − or +. */
function stepped(t, step, dir) {
  if (step === 'std') {
    const d = degOf(t), next = dir > 0 ? STANDARD.find(s => s > d + 1e-9) : STANDARD.slice().reverse().find(s => s < d - 1e-9);
    return next === undefined ? t : degrees(next);
  }
  if (step === 'rad') return hold(sweep(t.a, plus(t.b, [dir, 1])));
  return hold(sweep(plus(t.a, by(STEPS[step], [dir, 1])), t.b, t.pi && step !== 'deg'));
}

/* Math text is a list of pieces: plain text, or {n, d} for a fraction written the way it is on paper. */

const commas = v => v.toLocaleString('en-US', { maximumFractionDigits: 4 });
const piText = c => (c[0] === 1 ? '' : c[0]) + 'π';

/** c × π, or null when the fraction is too long to be worth reading. */
function piMath(c, longest = 48) {
  if (!c[0]) return ['0'];
  if (c[1] === 1) return [piText(c)];
  if (c[1] <= longest && c[0] < 10000) return [{ n: piText(c), d: String(c[1]) }];
  return null;
}

/** c × π for a whole circle: 6.25π, because the radius was typed as a decimal. */
const wholeMath = c => [(val(c) === 1 ? '' : commas(decimal(c))) + 'π'];
const fractionMath = x => (x[1] === 1 ? [String(x[0])] : [{ n: String(x[0]), d: String(x[1]) }]);

/** A rounded number: three decimals, fewer for long numbers, three digits for very small ones. */
function rounded(v) {
  const d = v > 0 && v < 0.1 ? 2 - Math.floor(Math.log10(v)) : v < 100 ? 3 : v < 1000 ? 2 : v < 10000 ? 1 : 0;
  return v.toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d });
}

/** Rounded, but never to a limit the number hasn't reached: 359.997° is not 360.0°. */
function shy(v, d, limit) {
  for (; d < 9; d++) { const s = v.toFixed(d); if (+s > 0 && +s < limit) return s; }
  return v.toFixed(9);
}

const exactly = M => ({ s: '=', M });
const about = text => ({ s: '≈', M: [text] });

function readDegrees(t) {
  const d = t.b[0] ? null : decimal(by(t.a, [180, 1]));
  return d === null ? about(shy(degOf(t), 1, 360)) : exactly([String(d)]);
}

function readRadians(t) {
  const M = kindOf(t) === 'rad' ? [String(decimal(t.b))] : isNeat(t) ? piMath(t.a, 360) : null;
  return M ? exactly(M) : about(shy(theta(t), 3, TAU));
}

/** The part of a turn. hide: names of answers that must not show through it. */
function readTurn(t, hide = []) {
  const kind = kindOf(t), d = kind === 'pi' ? decimal(by(t.a, [180, 1])) : null;
  if (isNeat(t)) return exactly(fractionMath(by(t.a, [1, 2])));
  if (d !== null && !hide.includes('deg')) return exactly([{ n: String(d), d: '360' }]);
  if (kind === 'rad' && !hide.includes('rad')) return exactly([{ n: String(decimal(t.b)), d: '2π' }]);
  return about(shy(theta(t) / TAU, 4, 1));
}

/** Everything about one radius and one sweep. C and A are multiples of π. */
function measure(r, t, hide = []) {
  const R = fromDecimal(r), C = by([2, 1], R), A = by(R, R), half = [1, 2], kind = kindOf(t), th = theta(t);
  const amount = (exact, v) => {
    const M = !exact ? null : kind === 'pi' ? (isNeat(t) ? piMath(exact) : null) : decimal(exact) === null ? null : [commas(decimal(exact))];
    return { v, ...(M ? exactly(M) : about(rounded(v))) };
  };
  const part = kind === 'pi' ? t.a : kind === 'rad' ? t.b : null;
  return {
    r, t, th, C, A, f: th / TAU,
    deg: readDegrees(t), rad: readRadians(t), turn: readTurn(t, hide),
    arc: amount(part && by(part, R), r * th),
    area: amount(part && by(by(part, A), half), r * r * th / 2)
  };
}

/** The sweep cut at every whole radian: [[0, 1], [1, 2], [2, 2.3]]. */
function radianPieces(th) {
  const out = [];
  for (let i = 0; i < th - 1e-9; i++) out.push([i, Math.min(i + 1, th)]);
  return out;
}

/* ------------------------------------------------------------
   3. Reading what was typed
   ------------------------------------------------------------ */

const NUMBER = '(\\d+(?:\\.\\d*)?|\\.\\d+)';
const placesOf = s => (s.split('.')[1] || '').length;

/** Each reader gives { value } or { error }. */
function parseDegrees(text) {
  const m = text.trim().match(new RegExp(`^${NUMBER}\\s*°?$`));
  if (!m) return { error: 'Type degrees as a number, like 60 or 22.5.' };
  if (+m[1] > 360) return { error: 'The most is one full turn, 360°.' };
  if (placesOf(m[1]) > 3) return { error: 'Use at most 3 decimal places.' };
  return { value: hold(degrees(+m[1])) };
}

function parseRadians(text) {
  const s = text.trim().toLowerCase().replace(/pi/g, 'π').replace(/\s*(radians?|rad)$/, '').replace(/\s+/g, '').replace(/[*×·]/g, '');
  const help = { error: 'Type radians, like 2 or 5π/6.' };
  const number = s.match(new RegExp(`^${NUMBER}(?:/${NUMBER})?$`));
  const multiple = s.match(new RegExp(`^${NUMBER}?π(?:/${NUMBER})?$`)) || s.match(new RegExp(`^\\(${NUMBER}/${NUMBER}\\)π$`));
  const m = number || multiple;
  if (!m) return help;
  if (m.slice(1).some(x => x && placesOf(x) > 4)) return { error: 'Use at most 4 decimal places.' };
  if (m[2] !== undefined && +m[2] === 0) return { error: 'The bottom of a fraction can’t be 0.' };
  const bottom = m[2] === undefined ? [1, 1] : fromDecimal(+m[2]), part = by(m[1] === undefined ? [1, 1] : fromDecimal(+m[1]), [bottom[1], bottom[0]]);
  const value = number ? sweep([0, 1], part) : sweep(part, [0, 1], true);
  if (number && decimal(part) === null) return { error: 'Type that as a decimal, or with π.' };
  if (theta(value) > TAU + 1e-12) return { error: 'The most is one full turn, 2π rad.' };
  return { value: hold(value) };
}

function parseRadius(text) {
  const m = text.trim().match(new RegExp(`^${NUMBER}$`)), v = m ? +m[1] : NaN;
  if (!m || v < RADIUS.min || v > RADIUS.max) return { error: `Type a radius from ${RADIUS.min} to ${RADIUS.max}.` };
  if (placesOf(m[1]) > 2) return { error: 'Use at most 2 decimal places.' };
  return { value: v };
}

/* ------------------------------------------------------------
   4. State
   ------------------------------------------------------------ */

const DEMOS = {
  wrap: { name: 'Wrap the radius', tabs: ['Bend', 'Build', 'Unroll', 'Resize'] },
  convert: { name: 'Convert', tabs: ['Angle', 'Arc', 'Sector'] },
  half: { name: 'Why area has a half', tabs: ['By radians', 'Rearrange', 'Full turn'] }
};

/* Everything Undo restores. */
let state = fresh();

function fresh() {
  return {
    r: 4,
    t: degrees(90),
    step: 'std',
    row: null,          // the reading that is open: 'arc' | 'area'
    pin: null,          // Compare: { r, t, hide }
    hide: [],           // answers to keep back: 'deg', 'rad', 'turn', 'arc', 'area'
    view: 'circle',     // 'circle' | 'strip' | 'slices': what shares the stage with the circle
    fit: 8,             // the radius that fills the stage; see settle()

    demo: null, tab: 0,
    back: null,         // the measurements before a demonstration: { r, t }
    bend: 0,            // Wrap: 0 a straight copy of the radius, 1 lying on the rim
    unroll: 0,          // Wrap: 0 the rim, 1 a straight strip
    pairs: false,       // Wrap: radius lengths grouped in pairs
    finished: null,     // Wrap: the sweep before Finish turn
    dir: 'rad',         // Convert: the unit to find
    ask: false,         // By radians: the last amounts are still a question
    cut: 0,             // Rearrange: 0 whole, 1 cut, 2 side by side
    slices: 16
  };
}

/* What is on screen; Undo leaves these alone. */
const ui = {
  snap: true,           // dragging catches on the standard angles
  ticks: false,
  cue: true,            // "Drag the dot…", until something has changed
  at: null,             // what to draw while something is on its way
  live: false           // a drag is going on
};

const past = [];
let geo = null;         // pixel sizes of the stage
let drag = null;
let gesture = null;     // one drag, one slide or a burst of arrow keys is one Undo

const hidden = k => state.hide.includes(k);

/** Change the state; Undo gets a copy of how things were, but only if something changed. */
function commit(change, reset = false) {
  endGesture();
  const was = JSON.stringify(state);
  change();
  tidyUp();
  if (JSON.stringify(state) !== was) { past.push({ was, reset }); ui.cue = false; }
  Object.values(BOXES).forEach(({ note }) => say(note, ''));
}

function tidyUp() {
  if (!isFull(state.t)) state.finished = null;
  if (state.demo === 'wrap' && state.tab === 0 && !isNone(state.t)) state.bend = 1;
  settle(state);
}

function startGesture(kind) {
  if (gesture && gesture.kind === kind) { clearTimeout(gesture.timer); return; }
  endGesture();
  gesture = { kind, was: JSON.stringify(state), timer: 0 };
}

function endGesture() {
  if (!gesture) return;
  clearTimeout(gesture.timer);
  const was = gesture.was;
  gesture = null;
  ui.live = false;
  if (JSON.stringify(state) !== was) past.push({ was, reset: false });
}

/** For the arrow keys: the gesture ends when nothing has come for a while. */
function endSoon() {
  clearTimeout(gesture.timer);
  gesture.timer = setTimeout(() => { endGesture(); render(); }, 900);
}

/* ------------------------------------------------------------
   5. The page
   ------------------------------------------------------------ */

const $ = id => document.getElementById(id);
const svg = $('fig'), stage = $('stage'), knob = $('knob'), liveEl = $('live');
const undoBtn = $('undoBtn'), stepBox = $('stepBox'), slider = $('slider'), demoBox = $('demo');
const setOff = (btn, off) => btn.setAttribute('aria-disabled', String(!!off));
const isOff = btn => btn.getAttribute('aria-disabled') === 'true';
const calm = window.matchMedia('(prefers-reduced-motion: reduce)');

/** Replace the inside of a box without losing the keyboard's place in it. Returns true when something changed. */
const written = new WeakMap();
function fill(el, markup) {
  if (written.get(el) === markup) return false;
  const f = document.activeElement, key = f && el.contains(f) ? f.dataset.key : null;
  el.innerHTML = markup;
  written.set(el, markup);
  if (key) { const again = el.querySelector(`[data-key="${key}"]`); if (again) again.focus({ preventScroll: true }); }
  return true;
}

/** Math the class reads stays on one line: when it is too long, it gets just small enough. */
function squeeze(el) {
  el.style.fontSize = '';
  const room = el.clientWidth, w = el.scrollWidth;
  if (room && w > room + 1) el.style.fontSize = (parseFloat(getComputedStyle(el).fontSize) * room / w * 0.985).toFixed(2) + 'px';
}

/* math text as markup, and read aloud */
const bare = h => String(h).replace(/<[^>]+>/g, '');
const aloud = s => bare(s).replace(/½/g, ' one half ').replace(/π/g, ' pi ').replace(/θ/g, ' theta ').replace(/²/g, ' squared ').replace(/×/g, ' times ').replace(/°/g, ' degrees ').replace(/−/g, ' minus ').replace(/\s+/g, ' ').trim();
const over = (n, d, cls = '') => `<span class="stacked ${cls}" role="img" aria-label="${aloud(n)} over ${aloud(d)}"><span>${n}</span><span>${d}</span></span>`;
const markup = M => M.map(p => (typeof p === 'string' ? p : over(p.n, p.d))).join('');
const inWords = M => M.map(p => (typeof p === 'string' ? aloud(p) : `${aloud(p.n)} over ${aloud(p.d)}`)).join(' ');

/* the four measurements look the same in a formula as they do on the drawing */
const V = {
  r: '<b class="v-r">r</b>', th: '<b class="v-th">θ</b>', s: '<b class="v-s">s</b>', A: '<b class="v-a">A<sub>s</sub></b>',
  D: '<b class="v-th">D</b>', r2: '<b class="v-r">r</b>²'
};

/* ------------------------------------------------------------
   6. The stage: scale and place
   ------------------------------------------------------------ */

function measureStage() {
  geo = { W: stage.clientWidth, H: stage.clientHeight, fs: parseFloat(getComputedStyle(stage).fontSize) };
  widths.clear();
}

/** The reading that is open, when the readings are what the panel shows. */
const openRow = () => (state.demo || state.pin ? null : state.row);

const viewOf = s => (s.demo === 'convert' || (s.demo === 'wrap' && s.tab === 2) ? 'strip' : s.demo === 'half' && s.tab > 0 ? 'slices' : 'circle');

/* Radii that can fill the stage. Every radius from 1 to 8 has the same scale, so twice as long looks twice as long. */
const FITS = { circle: [2, 8, 20, 40, 100], strip: [2, 4, 8, 20, 40, 100], slices: [2, 4, 8, 20, 40, 100] };

/** Pick the scale. It changes only when the circle would no longer fit, or has become very small. Compare and Resize keep one scale. */
function settle(s, growOnly = false) {
  const view = viewOf(s), list = FITS[view], pin = s.demo ? null : s.pin;
  const sizes = s.demo === 'wrap' && s.tab === 3;
  const need = Math.max(s.r, pin ? (2 * pin.r <= RADIUS.max ? 2 * pin.r : pin.r) : 0, sizes ? 8 : 0);
  const small = view === 'circle' && s.fit === 8 ? 1 : s.fit / 4;
  if (view !== s.view || need > s.fit || (!pin && !growOnly && s.r <= small)) s.fit = list.find(f => f >= need);
  s.view = view;
}

/** Where the circle is, how many pixels one unit has, and where the strip or the row of slices begins. */
function camera(s) {
  const { W, H, fs } = geo, view = viewOf(s);
  if (view === 'circle') return { cx: W / 2, cy: H / 2, u: (Math.min(W, H) / 2 - 0.5 * fs) / s.fit, x0: W / 2, y0: H - fs };
  if (view === 'strip') {
    const extra = (s.demo === 'wrap' ? 7.6 : 7.1) * fs, R = Math.min((W - 1.7 * fs) / TAU, (H - extra) / 2), lead = Math.max(0, H - extra - 2 * R) * 0.42;
    return { cx: W / 2, cy: lead + 1.45 * fs + R, u: R / s.fit, x0: W / 2 - Math.PI * R, y0: lead + 1.45 * fs + 2 * R + 2.75 * fs };
  }
  const R = Math.min((W - 4 * fs) / (Math.PI + 0.25), (H - 5.7 * fs) / 3), lead = Math.max(0, H - 5.7 * fs - 3 * R) / 2;
  return { cx: W / 2, cy: lead + 1.35 * fs + R, u: R / s.fit, x0: W / 2, y0: lead + 1.35 * fs + 2 * R + 1.95 * fs + R };
}

const shown = () => ({ ...state, cam: camera(state), move: state.cut === 2 ? 1 : 0, ...ui.at });

/* ------------------------------------------------------------
   7. Moving from one state to the next
   ------------------------------------------------------------ */

let motion = 0, way = null;
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const lerp = (a, b, k) => a + (b - a) * k;
const ease = k => 1 - (1 - clamp(k, 0, 1)) ** 3;
const smooth = k => { k = clamp(k, 0, 1); return k * k * (3 - 2 * k); };

function stopMotion() {
  cancelAnimationFrame(motion);
  motion = 0;
  way = ui.at = null;
}

const BENT = ['bend', 'unroll', 'move'];

/** One frame. The numbers in the panel are always the numbers of the drawing: whole degrees, tenths of a unit. */
function frame(now) {
  const { from, to, bends, late } = way, k = (now - way.t0) / way.ms;
  if (k >= 1 + late) { stopMotion(); render(); return; }
  const e = ease(k), c = ease(k - late), at = { cam: {} };
  for (const key of ['cx', 'cy', 'x0', 'y0']) at.cam[key] = lerp(from.cam[key], to.cam[key], c);
  at.cam.u = from.cam.u * (to.cam.u / from.cam.u) ** c;
  if (bends) {
    BENT.forEach(key => { at[key] = lerp(from[key], to[key], smooth(k)); });
    at.t = theta(from.t) < theta(to.t) ? from.t : to.t;
    at.r = to.r;
  } else {
    at.t = sameSweep(from.t, to.t) || k >= 1 ? to.t : degrees(Math.round(lerp(degOf(from.t), degOf(to.t), e)));
    at.r = from.r === to.r || k >= 1 ? to.r : Math.max(RADIUS.min, Math.round(lerp(from.r, to.r, e) * 10) / 10);
  }
  ui.at = at;
  motion = requestAnimationFrame(frame);
  render();
}

/** Let the class see the way from `from` to the state. */
function travel(from) {
  stopMotion();
  const to = shown(), a = from.cam, b = to.cam;
  const bends = from.demo === to.demo && from.tab === to.tab && BENT.some(k => from[k] !== to[k]);
  const moves = bends || !sameSweep(from.t, to.t) || from.r !== to.r || Math.abs(a.u / b.u - 1) > 0.002 || Math.abs(a.cx - b.cx) + Math.abs(a.cy - b.cy) > 0.5;
  if (calm.matches || !moves) { render(); return; }
  /* first the circle gets bigger, then the drawing zooms out to fit it */
  way = { from, to, bends, t0: performance.now(), ms: !bends ? 420 : from.move !== to.move ? 1600 : 1000, late: !bends && b.u < a.u && to.r > from.r ? 0.5 : 0 };
  frame(way.t0);
}

/** Change the state, and show how the circle gets there. */
function go(change, reset) {
  const from = shown();
  commit(change, reset);
  travel(from);
}

/** Start from where things are going, not from halfway. */
const arrive = () => { if (motion) { stopMotion(); render(); } };

const setSweep = t => go(() => { state.t = t; state.ask = false; });
const setRadius = r => go(() => { state.r = r; });

/* ------------------------------------------------------------
   8. Labels on the drawing: put each one where it covers nothing
   ------------------------------------------------------------ */

const ruler = document.createElement('canvas').getContext('2d');
const FONT = getComputedStyle(document.body).fontFamily;
const widths = new Map();

/* on the drawing every digit is as wide as a 0 */
function textWidth(text) {
  if (!widths.has(text)) { ruler.font = `700 ${geo.fs}px ${FONT}`; widths.set(text, ruler.measureText(text.replace(/\d/g, '0')).width); }
  return widths.get(text);
}

const LINE = 0.92, FRAC = 0.76;     // height of a line, and the size of numbers in a fraction, in em

/** Lines of math text, measured. */
function lay(lines, z = 1) {
  const fs = geo.fs;
  const rows = lines.map(M => {
    let x = 0;
    const bits = M.map(p => {
      const w = typeof p === 'string' ? textWidth(p) : Math.max(textWidth(p.n), textWidth(p.d)) * FRAC + 0.12 * fs, bit = { p, w, x: x + w / 2 };
      x += w;
      return bit;
    });
    return { w: x, h: (M.some(p => typeof p !== 'string') ? 1.62 : LINE) * fs, bits };
  });
  return { rows, z, w: z * Math.max(...rows.map(r => r.w)), h: z * rows.reduce((h, r) => h + r.h, 0) };
}

const n2 = v => v.toFixed(2);
const word = (text, x, y, cls = '') => `<text class="${cls}" x="${n2(x)}" y="${n2(y)}" xml:space="preserve">${text}</text>`;

function letter(L, x, y, cls) {
  const fs = geo.fs;
  let at = -L.h / L.z / 2, out = '';
  L.rows.forEach(row => {
    const mid = at + row.h / 2, left = -row.w / 2;
    at += row.h;
    row.bits.forEach(b => {
      if (typeof b.p === 'string') { out += word(b.p, left + b.x, mid); return; }
      out += word(b.p.n, left + b.x, mid - 0.41 * fs, 'small') + word(b.p.d, left + b.x, mid + 0.43 * fs, 'small') +
        `<path class="bar" d="M${n2(left + b.x - b.w / 2 + 0.04 * fs)} ${n2(mid)}H${n2(left + b.x + b.w / 2 - 0.04 * fs)}"/>`;
    });
  });
  return `<g class="lbl ${cls}" transform="translate(${n2(x)} ${n2(y)}) scale(${L.z})">${out}</g>`;
}

let walls = [];     // what labels should stay off

/** How much a w × h label at (x, y) would cover. 0 is free. */
function covers(x, y, w, h) {
  const { W, H } = geo, l = x - w / 2, r = x + w / 2, t = y - h / 2, b = y + h / 2;
  let cost = 9 * (Math.max(0, 3 - l) + Math.max(0, r - W + 3) + Math.max(0, 2 - t) + Math.max(0, b - H + 2));
  const near = (px, py) => Math.hypot(Math.max(l - px, 0, px - r), Math.max(t - py, 0, py - b));
  for (const q of walls) {
    if (q.kind === 'box') {
      const dx = (w + q.w) / 2 - Math.abs(x - q.x), dy = (h + q.h) / 2 - Math.abs(y - q.y);
      if (dx > 0 && dy > 0) cost += 2 * Math.min(dx, dy);
    } else if (q.kind === 'disc') cost += 2 * Math.max(0, q.R - near(q.x, q.y));
    else if (q.kind === 'ring') {
      const inner = near(q.x, q.y), outer = Math.hypot(Math.max(Math.abs(l - q.x), Math.abs(r - q.x)), Math.max(Math.abs(t - q.y), Math.abs(b - q.y)));
      cost += Math.max(0, Math.min(q.R + q.pad - inner, outer - q.R + q.pad));
    } else {
      const dx = q.x2 - q.x1, dy = q.y2 - q.y1, p = q.pad;
      let a = 0, z = 1;
      for (const [d, room] of [[-dx, q.x1 - l + p], [dx, r + p - q.x1], [-dy, q.y1 - t + p], [dy, b + p - q.y1]]) {
        if (!d) { if (room < 0) a = 2; } else if (d < 0) a = Math.max(a, room / d); else z = Math.min(z, room / d);
      }
      if (a < z) cost += Math.min(18, 3 + (z - a) * Math.hypot(dx, dy));
    }
  }
  return cost;
}

const wallLine = (p, q, pad = 0.12 * geo.fs) => walls.push({ kind: 'line', x1: p.x, y1: p.y, x2: q.x, y2: q.y, pad });

/**
 * A label in the first free place, or the one that covers least. places(L): list of { x, y } and, for a place
 * away from what it names, lead: the point its thin line goes to. most: leave it out when it would cover more.
 */
function tag(lines, places, cls, most = Infinity) {
  const L = lay(lines, cls === 'c-tick' ? 0.8 : 1), h = L.h * 0.86;
  let best = null, least = Infinity;
  for (const p of places(L)) {
    const cost = covers(p.x, p.y, L.w, h) + (p.lead ? 1.5 : 0);
    if (cost < least - 0.25) { best = p; least = cost; }
    if (least <= (p.lead ? 1.5 : 0.25)) break;
  }
  if (!best || least > most) return '';
  walls.push({ kind: 'box', x: best.x, y: best.y, w: L.w + 0.3 * geo.fs, h: h + 0.3 * geo.fs });
  let line = '';
  if (best.lead) {
    const q = best.lead, x = clamp(q.x, best.x - L.w / 2, best.x + L.w / 2), y = clamp(q.y, best.y - h / 2, best.y + h / 2);
    line = `<path class="lead ${cls}" d="M${n2(x)} ${n2(y)}L${n2(q.x)} ${n2(q.y)}"/><circle class="lead-dot ${cls}" cx="${n2(q.x)}" cy="${n2(q.y)}" r="${n2(0.09 * geo.fs)}"/>`;
  }
  return line + letter(L, best.x, best.y, cls);
}

/* places */
const ALONG = [0.5, 0.42, 0.58, 0.34, 0.66, 0.26, 0.74, 0.18, 0.82, 0.1, 0.9];
const at = (c, R, a) => ({ x: c.cx + R * Math.cos(a), y: c.cy - R * Math.sin(a) });

/** Inside a sector, best first near its middle. */
const within = (c, R, a0, a1) => () => [0.62, 0.55, 0.7, 0.48, 0.77, 0.4].flatMap(k => ALONG.map(f => at(c, k * R, lerp(a0, a1, f))));

/** Just outside the rim, or just inside when there is no room. */
const beside = (c, R, a0, a1, gap) => L => [1, 1.6, -1.2].flatMap(k => ALONG.map(f => {
  const a = lerp(a0, a1, f), reach = Math.abs(Math.cos(a)) * L.w / 2 + Math.abs(Math.sin(a)) * L.h * 0.43;
  return at(c, k > 0 ? R + k * gap + reach : R + k * gap - reach, a);
}));

/** Farther off, with a line back to the point it names. Turns away from angle a, the nearer places first. */
const offTo = (c, R, a, lead, turns, far) => () => far.flatMap(k => turns.map(d => ({ ...at(c, k * R, a + d * Math.PI / 180), lead })));

/** The radius: beside its line, or farther off with a line back to it. */
const alongRadius = (c, R) => L => {
  const { fs } = geo, xs = [0.5, 0.36, 0.66].map(k => Math.max(c.cx + k * R, c.cx + L.w / 2 + 0.15 * fs)), lead = { x: c.cx + 0.55 * R, y: c.cy };
  return [...[0.66, -0.66, 1.15].flatMap(k => xs.map(x => ({ x, y: c.cy + k * fs }))), { x: c.cx, y: c.cy + R + 0.9 * fs }, { x: c.cx, y: c.cy - R - 0.9 * fs }, ...offTo(c, R, 0, lead, [-35, -50, -65, -20, 35, 50, -80, -110, 70], [1.35, 1.6, 1.9, 2.4, 3])()];
};

/* ------------------------------------------------------------
   9. The drawing
   ------------------------------------------------------------ */

/* An arc is drawn in parts of less than half a turn, so a tiny one, a full turn and everything between come out right. */
function arcPath(c, R, a0, a1) {
  const parts = Math.max(1, Math.ceil((a1 - a0) / 2));
  let d = '';
  for (let i = 1; i <= parts; i++) { const p = at(c, R, lerp(a0, a1, i / parts)); d += `A${n2(R)} ${n2(R)} 0 0 0 ${n2(p.x)} ${n2(p.y)}`; }
  return d;
}

const pointText = p => `${n2(p.x)} ${n2(p.y)}`;
const arcLine = (c, R, a0, a1) => `M${pointText(at(c, R, a0))}${arcPath(c, R, a0, a1)}`;
const sector = (c, R, a0, a1) => (a1 - a0 >= TAU - 1e-9 ? `${arcLine(c, R, a0, a1)}Z` : `M${n2(c.cx)} ${n2(c.cy)}L${pointText(at(c, R, a0))}${arcPath(c, R, a0, a1)}Z`);
const path = (cls, d) => `<path class="${cls}" d="${d}"/>`;
const stroke = (cls, p, q) => path(cls, `M${pointText(p)}L${pointText(q)}`);

/** A line of length L that starts at p in direction h and bends by k per pixel; the part from s0 to s1 of it. */
function bendLine(p, h, k, s0, s1) {
  const n = Math.max(2, Math.ceil(Math.abs(s1 - s0) * Math.abs(k) / 0.05) + 1), pts = [];
  for (let i = 0; i < n; i++) {
    const s = lerp(s0, s1, i / (n - 1));
    pts.push(Math.abs(k) < 1e-7 ? { x: p.x + s * Math.cos(h), y: p.y - s * Math.sin(h) } : { x: p.x + (Math.sin(h + k * s) - Math.sin(h)) / k, y: p.y + (Math.cos(h + k * s) - Math.cos(h)) / k });
  }
  return pts;
}
const through = pts => 'M' + pts.map(pointText).join('L');

/* what one grid square is worth */
const SQUARE = { 2: 1, 4: 1, 8: 1, 20: 2, 40: 5, 100: 10 };

function grid(c, fit) {
  const { W, H } = geo, u = SQUARE[fit] * c.u;
  let d = '';
  for (let x = ((c.cx % u) + u) % u; x < W; x += u) d += `M${n2(x)} 0V${H}`;
  for (let y = ((c.cy % u) + u) % u; y < H; y += u) d += `M0 ${n2(y)}H${W}`;
  return path('grid', d);
}

/** The angle the way it was given: degrees, or radians when it was set in radians. */
function angleMath(m, prefer = 'deg') {
  const d = m.deg, r = m.rad, first = prefer === 'rad' || kindOf(m.t) === 'rad' ? 'rad' : 'deg';
  const use = !hidden(first) ? first : !hidden(first === 'deg' ? 'rad' : 'deg') ? (first === 'deg' ? 'rad' : 'deg') : null;
  if (!use) return ['?'];
  const q = use === 'deg' ? d : r;
  return [...(q.s === '≈' ? ['≈ '] : []), ...q.M, use === 'deg' ? '°' : ' rad'];
}

/** The parts every view has: the circle, its two radii and the walls labels keep off. */
function frameOf(c, R, th, full) {
  const O = { x: c.cx, y: c.cy }, S = at(c, R, 0), E = at(c, R, th), fs = geo.fs;
  walls.push({ kind: 'ring', x: O.x, y: O.y, R, pad: 0.24 * fs }, { kind: 'disc', x: E.x, y: E.y, R: 0.62 * fs });
  wallLine(O, { x: S.x + 0.7 * fs, y: S.y });
  if (!full && th > 0) wallLine(O, E);
  return { O, S, E };
}

const dot = (p, cls = 'dot', r = 0.14) => `<circle class="${cls}" cx="${n2(p.x)}" cy="${n2(p.y)}" r="${n2(r * geo.fs)}"/>`;

/** Which way the angle opens: a small arc with an arrow head, from the fixed ray to the moving one. */
function turnMark(c, R, th) {
  const fs = geo.fs, rho = Math.min(0.85 * fs, 0.42 * R), head = Math.min(0.42 * fs, rho * 0.6);
  if (rho * th < head * 1.25) return path('turn', arcLine(c, rho, 0, th));
  const end = th - 0.75 * head / rho, tip = at(c, rho, th), back = th - head / rho;
  walls.push({ kind: 'ring', x: c.cx, y: c.cy, R: rho, pad: 0.06 * fs });
  return path('turn', arcLine(c, rho, 0, end)) + path('turn-head', `M${pointText(tip)}L${pointText(at(c, rho + head * 0.52, back))}L${pointText(at(c, rho - head * 0.52, back))}Z`);
}

/** The circle by itself: the main screen, the radian marks, and Compare. */
function drawCircle(v, m) {
  const c = v.cam, R = v.r * c.u, th = m.th, { fs } = geo, full = isFull(v.t), out = [grid(c, v.fit)], labels = [];
  const { O, S, E } = frameOf(c, R, th, full);
  const bending = v.demo === 'wrap' && v.tab === 0, pieces = v.demo ? radianPieces(th) : null;
  const r = ['r = ', commas(v.r)].join('');
  out.push(`<circle class="rim" cx="${n2(O.x)}" cy="${n2(O.y)}" r="${n2(R)}"/>`);

  if (pieces) out.push(piecesOf(c, R, pieces, v));
  else if (th > 0) out.push(path('sector' + (openRow() === 'area' ? ' is-on' : openRow() === 'arc' ? ' is-off' : ''), sector(c, R, 0, th)), path('arc' + (openRow() === 'arc' ? ' is-on' : ''), arcLine(c, R, 0, th)));

  if (ui.ticks && !v.demo) out.push(STANDARD.slice(0, 16).map(d => { const a = d * Math.PI / 180, k = d % 90 ? 0.17 : 0.3; return stroke('tick', at(c, R - k * fs, a), at(c, R + k * fs, a)); }).join(''));

  /* the fixed ray goes on past the rim, so it can be told from the moving radius at 0 and at a full turn */
  out.push(stroke('ray', S, { x: S.x + 0.85 * fs, y: S.y }), stroke('radius', O, S));
  if (th > 0 && !full) out.push(stroke('radius', O, E));

  if (state.pin && !v.demo) {
    const R0 = state.pin.r * c.u, t0 = theta(state.pin.t), P = at(c, R0, t0);
    out.push(`<circle class="ghost ghost-rim" cx="${n2(O.x)}" cy="${n2(O.y)}" r="${n2(R0)}"/>`, path('ghost', sector(c, R0, 0, t0)), t0 > 0 ? dot(P, 'ghost-dot', 0.17) : '');
    if (Math.abs(R0 - R) > 2) walls.push({ kind: 'ring', x: O.x, y: O.y, R: R0, pad: 0.1 * fs });
    if (t0 > 0) wallLine(O, P, 0.06 * fs);
  }

  if (bending) {
    /* the copy swings up from the radius, keeps its length, and lies down on the rim */
    const copy = isNone(v.t) ? v.bend : 1, up = clamp(copy / 0.35, 0, 1), k = clamp((copy - 0.35) / 0.65, 0, 1);
    const pts = bendLine(S, Math.PI - up * Math.PI / 2, k / R, 0, R), mid = pts[Math.floor(pts.length / 2)], end = pts[pts.length - 1];
    out.push(stroke('copy', O, S));
    if (copy < 1) { out.push(path('copy', through(pts)), dot(end, 'copy-end', 0.22)); walls.push({ kind: 'disc', x: mid.x, y: mid.y, R: 0.2 * fs }); }
    else out.push(path('copy', arcLine(c, R, 0, Math.min(1, th))), dot(at(c, R, Math.min(1, th)), 'copy-end', 0.22));
    labels.push(tag([[r]], alongRadius(c, R), 'c-s'));
    if (copy === 1 && th > 0) labels.push(tag([[r]], beside(c, R, 0, Math.min(1, th), 0.4 * fs), 'c-s'), hidden('rad') ? '' : tag([['1 rad']], within(c, R, 0, Math.min(1, th)), 'c-th', 9));
    else if (up === 1) labels.push(tag([[r]], L => [{ x: Math.max(mid.x, end.x) + L.w / 2 + 0.5 * fs, y: mid.y }], 'c-s', 20));
  } else if (v.demo === 'wrap') labels.push(...wrapLabels(v, c, R, th, pieces, r));
  else if (v.demo === 'half') labels.push(...amountLabels(v, c, R, pieces, r));
  else {
    if (th > 0) out.push(turnMark(c, R, th));
    labels.push(...mainLabels(v, m, c, R, th, r));
  }
  return out.join('') + dot(O) + labels.join('');
}

function mainLabels(v, m, c, R, th, r) {
  const { fs, W } = geo, out = [], mid = th / 2;
  const measured = (name, k) => [name + (openRow() === k ? (hidden(k) ? ' = ?' : ` ${m[k].s} `) : ''), ...(openRow() === k && !hidden(k) ? m[k].M : [])];
  if (th > 0) {
    out.push(tag([angleMath(m)], L => {
      const near = [1.6, 1.8, 2, 2.2, 2.5, 2.9, 3.4].flatMap(k => [0.5, 0.42, 0.58, 0.34, 0.66].map(f => at(c, k * fs, th * f)));
      const reach = a => Math.abs(Math.cos(a)) * L.w / 2 + Math.abs(Math.sin(a)) * L.h / 2 + 0.35 * fs;
      return [...(th > 0.5 ? near : []), ...[180, 150, 210, 120, 240, 90].map(d => { const a = mid + d * Math.PI / 180; return at(c, reach(a), a); })];
    }, 'c-th'));
    const lead = at(c, 0.7 * R, mid);
    out.push((openRow() === 'area' && tag([['Sector'], measured('', 'area')], within(c, R, 0, th), 'c-a', 1)) || tag([measured('Sector', 'area')], L => [...(th * R > L.h ? within(c, R, 0, th)() : []),
      ...offTo(c, R, th, lead, [28, 40, 55, 70, 90, 110], [0.62, 0.5, 0.75])(), ...offTo(c, R, mid, lead, [40, 55, 70, 90, -40, -60, 110, 140], [1.35, 1.6, 1.9, 2.3, 2.8, 3.4])()], 'c-a'));
    out.push(tag([measured('Arc', 'arc')], L => [...beside(c, R, 0, th, 0.42 * fs)(L), ...offTo(c, R, mid, at(c, R, mid), [0, 15, -15, 25, -25, 35, -35, 50, -50], [1.4, 1.7, 2.1, 2.6, 1.15, 1.25])()], 'c-s'));
  }
  out.push(tag([[r]], alongRadius(c, R), 'c-r'));

  if (ui.ticks) {
    /* only the quarter turns and the angle itself; on a narrow stage only the angle itself */
    const now = !v.t.b[0] ? STANDARD.indexOf(decimal(by(v.t.a, [180, 1]))) : -1, wide = W > 520, names = new Set([...(wide ? [90, 180, 270] : []), ...(now > 0 && now < 16 ? [STANDARD[now]] : [])]);
    const name = d => { const t = degrees(d), M = [...(hidden('deg') ? [] : [d + '°']), ...(hidden('deg') || hidden('rad') ? [] : [' = ']), ...(hidden('rad') ? [] : readRadians(t).M)]; return M.length ? [M] : null; };
    names.forEach(d => { const a = d * Math.PI / 180, M = name(d); if (M) out.push(tag(M, beside(c, R, a - 0.05, a + 0.05, 0.55 * fs), 'c-tick', 5)); });
    if (wide && !hidden('deg')) out.push(tag([['0°']], L => [{ x: c.cx + R + 0.75 * fs + L.w / 2, y: c.cy - 0.62 * fs }], 'c-tick', 5));
    if (wide && name(360)) out.push(tag(name(360), L => [{ x: c.cx + R + 0.75 * fs + L.w / 2, y: c.cy + 0.62 * fs }], 'c-tick', 5));
  }
  return out;
}

/** One-radian sectors, each with its edge. The two shades alternate; the newest is the strongest. */
function piecesOf(c, R, pieces, v) {
  const newest = pieces.length - 1, fs = geo.fs, strong = v.demo === 'half' || (v.demo === 'wrap' && v.tab === 1);
  return pieces.map(([a, b], i) => path(`piece piece-${i % 2}${strong && i === newest ? ' is-new' : ''}`, sector(c, R, a, b))).join('') +
    pieces.map(([a, b], i) => path(`edge edge-${i % 2}${strong && i === newest ? ' is-new' : ''}`, arcLine(c, R, a, b))).join('') +
    pieces.filter(([, b]) => Number.isInteger(b)).map(([, b]) => stroke('split', { x: c.cx, y: c.cy }, at(c, R, b)) + stroke('mark', at(c, R - 0.3 * fs, b), at(c, R + 0.3 * fs, b))).join('');
}

function wrapLabels(v, c, R, th, pieces, r) {
  const { fs } = geo, out = [], full = isFull(v.t), left = TAU - th;
  out.push(tag([[r]], L => [{ x: c.cx + R / 2, y: c.cy - 0.66 * fs }, ...alongRadius(c, R)(L)], 'c-r', 30));
  if (!hidden('rad') && R > 2.2 * fs) pieces.forEach(([a, b], i) => { if (b - a > 0.999) out.push(tag([[String(i + 1)]], within(c, R, a, b), 'c-th', 6)); });
  if (v.tab === 1 && !full && left < 1) {
    out.push(path('gap', arcLine(c, R, th, TAU)), tag([['?']], beside(c, R, th, TAU, 0.7 * fs), 'c-th'));
  }
  if (v.tab === 1 && full && !hidden('rad')) {
    const a = (6 + TAU) / 2, lead = at(c, R, a);
    out.push(tag([['2π − 6'], ['≈ 0.283 rad']], L => [...[-26, -34, -42, -20, -50].map(d => { const p = at(c, R + 0.5 * fs, d * Math.PI / 180); return { x: p.x + L.w / 2, y: p.y + L.h / 3, lead }; }), ...offTo(c, R, a, lead, [-30, -45, -60], [0.6, 0.45])()], 'c-th'));
  }
  if (v.tab === 3) out.push(tag([[`${commas(v.r)} ${v.r === 1 ? 'unit' : 'units'}`]], beside(c, R, 0, 1, 0.5 * fs), 'c-s'));
  return out;
}

/** What each piece adds: its edge outside, its area inside. */
function amountLabels(v, c, R, pieces, r) {
  const { fs } = geo, out = [], write = x => (decimal(fromDecimal(x)) !== null && Math.abs(fromDecimal(x)[0] / fromDecimal(x)[1] - x) < 1e-9 ? commas(x) : '≈ ' + rounded(x));
  pieces.forEach(([, b]) => { if (Number.isInteger(b)) wallLine({ x: c.cx, y: c.cy }, at(c, R, b), 0.02 * fs); });
  pieces.forEach(([a, b], i) => {
    const q = state.ask && i === pieces.length - 1, size = b - a, lead = size < 0.5;
    const s = q || hidden('arc') ? '?' : write(v.r * size), area = q || hidden('area') ? '?' : write(v.r * v.r * size / 2);
    out.push(tag([[area]], lead ? offTo(c, R, (a + b) / 2, at(c, 0.7 * R, (a + b) / 2), [-20, -26, -32, -40, 20, 30, 42], [1.45, 1.32, 1.2, 1.6, 1.8, 2.1, 2.5]) : within(c, R, a, b), 'c-a', 14));
    out.push(tag([[s]], beside(c, R, a, b, 0.42 * fs), 'c-s', 14));
  });
  if (!pieces.length) out.push(tag([[r]], alongRadius(c, R), 'c-r'));
  return out;
}

/** The circle with its rim unrolled under it, at the same scale. */
function drawStrip(v, m) {
  const c = v.cam, R = v.r * c.u, th = m.th, { fs } = geo, full = isFull(v.t), long = TAU * R, out = [], labels = [], x0 = c.x0, y0 = c.y0;
  const { O, S, E } = frameOf(c, R, th, full);
  out.push(`<circle class="rim" cx="${n2(O.x)}" cy="${n2(O.y)}" r="${n2(R)}"/>`);
  const cell = (cls, a, b, y = y0, h = 0.8 * fs) => `<rect class="${cls}" x="${n2(x0 + a)}" y="${n2(y - h / 2)}" width="${n2(Math.max(0, b - a))}" height="${n2(h)}"/>`;

  if (v.demo === 'wrap') {
    /* a copy of the rim turns until its cut is on top, sits down on the strip's place, and opens out from the cut */
    const pieces = radianPieces(th), k = v.unroll, sit = clamp(k / 0.3, 0, 1), open = clamp((k - 0.3) / 0.7, 0, 1), low = Math.PI + sit * Math.PI / 2, half = Math.PI * R;
    const middle = at({ cx: O.x, cy: O.y + sit * (y0 - O.y - R) }, R, low);
    out.push(piecesOf(c, R, pieces, v), stroke('radius', O, S));
    if (!full && th > 0) out.push(stroke('radius', O, E));
    if (k > 0 && k < 1) out.push(pieces.map(([a, b], i) => path(`edge edge-${i % 2}`, through(bendLine(middle, low + Math.PI / 2, (1 - open) / R, a * R - half, b * R - half)))).join(''));
    if (k === 1) {
      out.push(cell('strip', 0, long), pieces.map(([a, b], i) => cell(`cell cell-${i % 2}`, a * R, b * R)).join(''));
      if (!hidden('rad')) pieces.forEach(([a, b], i) => { if (b - a > 0.999 && R > 0.8 * fs) out.push(`<g class="lbl c-cell">${word(String(i + 1), x0 + (a + b) / 2 * R, y0)}</g>`); });
      walls.push({ kind: 'box', x: x0 + long / 2, y: y0, w: long, h: 0.9 * fs });
      if (full) labels.push(tag([['≈ 0.283 r']], L => [1.15, 1.5].map(d => ({ x: Math.min(x0 + long - L.w / 2 + 0.3 * fs, geo.W - L.w / 2 - 4), y: y0 - d * fs, lead: { x: x0 + (6 + TAU) / 2 * R, y: y0 - 0.38 * fs } })), 'c-s'));
      if (v.pairs && full) {
        const y = y0 + 1.45 * fs;
        for (let i = 0; i < 3; i++) { out.push(cell('pair', 2 * i * R, (2 * i + 2) * R, y, 0.95 * fs)); const name = 2 * R > textWidth('diameter') + 0.4 * fs ? 'diameter' : 'd'; if (2 * R > fs) labels.push(`<g class="lbl c-r">${word(name, x0 + (2 * i + 1) * R, y)}</g>`); }
        out.push(cell('pair', 6 * R, long, y, 0.95 * fs));
        walls.push({ kind: 'box', x: x0 + long / 2, y, w: long, h: fs });
        labels.push(tag([['≈ 0.142 d']], L => [{ x: Math.min(x0 + long - L.w / 2 + 0.3 * fs, geo.W - L.w / 2 - 4), y: y + 1.15 * fs, lead: { x: x0 + (6 + TAU) / 2 * R, y: y + 0.45 * fs } }], 'c-r'));
      }
    }
    if (!hidden('rad')) pieces.forEach(([a, b], i) => { if (b - a > 0.999) labels.push(tag([[String(i + 1)]], within(c, R, a, b), 'c-th', 4)); });
    return out.join('') + dot(O) + labels.join('');
  }

  /* Convert: the same part of the disk and of the strip */
  const on = v.tab;     // 0 the angle, 1 the arc, 2 the sector
  if (th > 0) out.push(path('sector' + (on === 2 ? ' is-on' : on === 1 ? ' is-off' : ''), sector(c, R, 0, th)), path('arc' + (on === 1 ? ' is-on' : ''), arcLine(c, R, 0, th)));
  out.push(stroke('ray', S, { x: S.x + 0.85 * fs, y: S.y }), stroke('radius', O, S));
  if (th > 0 && !full) out.push(stroke('radius', O, E));
  if (th > 0) out.push(turnMark(c, R, th));
  out.push(cell('strip', 0, long), th > 0 ? cell('cell cell-0', 0, th * R) : '');
  const tick = (x, from, to) => stroke('mark', { x: x0 + x, y: y0 + from * fs }, { x: x0 + x, y: y0 + to * fs });
  out.push(tick(0, -0.4, 0.62), tick(long / 2, -0.4, 0.62), tick(long, -0.4, 0.62));
  walls.push({ kind: 'box', x: x0 + long / 2, y: y0, w: long, h: 0.9 * fs });
  const under = (M, x, cls) => tag([M], L => [1.12, 2.1, 3.05].map(d => ({ x: clamp(x0 + x, L.w / 2 + 4, geo.W - L.w / 2 - 4), y: y0 + d * fs })), cls);
  labels.push(under(['180° = π rad'], long / 2, 'c-tick'), under(['360° = 2π rad'], long, 'c-tick'), under(['0'], 0, 'c-tick'));
  if (th > 0) {
    out.push(tick(th * R, -0.72, 0.4));
    const d = hidden('deg') ? ['?°'] : [...m.deg.M, '°'], g = hidden('rad') ? ['? rad'] : [...m.rad.M, ' rad'], sign = m.deg.s === '=' && m.rad.s === '=' ? ' = ' : ' ≈ ';
    labels.push(tag([v.dir === 'rad' ? [...d, sign, ...g] : [...g, sign, ...d]], L => [{ x: clamp(x0 + th * R, L.w / 2 + 4, geo.W - L.w / 2 - 4), y: y0 - 0.8 * fs - L.h / 2 }], 'c-th'));
    const lead = at(c, 0.7 * R, th / 2);
    labels.push(tag([['Sector']], L => [...(th * R > L.h ? within(c, R, 0, th)() : []), ...offTo(c, R, th / 2, lead, [60, 80, 100, 120, 140], [1.7, 2, 2.4])()], 'c-a', 12));
    labels.push(tag([['Arc']], beside(c, R, 0, th, 0.4 * fs), 'c-s', 12));
  }
  labels.push(tag([['r = ' + commas(v.r)]], L => [{ x: O.x + R + 0.7 * fs + L.w / 2, y: O.y + 0.7 * fs }, ...alongRadius(c, R)(L)], 'c-r', 12));
  return out.join('') + dot(O) + labels.join('');
}

/**
 * Slice i of n in the row. Slices alternate up and down and share their straight edges, so each step to the
 * right is R sin(half a slice). Nothing is stretched: every slice keeps its two radii and its curved edge.
 */
function slicePlace(i, n, th, R, x0, y0) {
  const half = th / n / 2, up = i % 2 === 0, step = R * Math.sin(half);
  return { x: x0 + (i - (n - 1) / 2) * step, y: up ? y0 : y0 - R * Math.cos(half), dir: up ? Math.PI / 2 : -Math.PI / 2 };
}
const rowWidth = (n, th, R) => n * R * Math.sin(th / n / 2);

/** The circle, cut, and the same slices side by side under it. */
function drawSlices(v, m) {
  const c = v.cam, R = v.r * c.u, th = m.th, { fs } = geo, full = isFull(v.t), n = v.slices, out = [], labels = [], k = v.move;
  const { O, S, E } = frameOf(c, R, th, full);
  out.push(`<circle class="rim" cx="${n2(O.x)}" cy="${n2(O.y)}" r="${n2(R)}"/>`);
  if (th > 0) {
    const cut = v.cut > 0 || k > 0, wide = th / n * R, thin = `style="stroke-width:${n2(clamp(wide * 0.07, 0.4, 0.07 * fs))}"`;
    if (!cut) out.push(path('sector is-on', sector(c, R, 0, th)));
    else for (let i = 0; i < n; i++) out.push(`<path class="slice slice-${i % 2}${k > 0 ? ' is-left' : ''}" ${thin} d="${sector(c, R, th * i / n, th * (i + 1) / n)}"/>`);
    out.push(path('arc' + (k > 0 ? ' is-off' : ''), arcLine(c, R, 0, th)));
    if (k > 0) {
      const half = th / n / 2, curved = [];
      for (let i = 0; i < n; i++) {
        /* one after another, so the class can follow a slice */
        const go = smooth(k * 2.5 - 1.5 * i / (n - 1)), home = th * (i + 0.5) / n, p = slicePlace(i, n, th, R, c.x0, c.y0), turn = Math.atan2(Math.sin(p.dir - home), Math.cos(p.dir - home));
        const tip = { cx: lerp(O.x, p.x, go), cy: lerp(O.y, p.y, go) }, dir = home + turn * go;
        out.push(`<path class="slice slice-${i % 2}" ${thin} d="${sector(tip, R, dir - half, dir + half)}"/>`);
        curved.push(arcLine(tip, R, dir - half, dir + half));
      }
      out.push(`<path class="arc row-arc" style="stroke-width:${n2(clamp(wide * 0.3, 1.5, 0.2 * fs))}" d="${curved.join('')}"/>`);
      if (k === 1) {
        const w = rowWidth(n, th, R), step = R * Math.sin(half), left = c.x0 - (w - step) / 2 - step, top = c.y0 - R - 0.98 * fs, base = v.tab === 2 ? [{ n: 'C', d: '2' }, ' = πr'] : [{ n: 's', d: '2' }];
        walls.push({ kind: 'box', x: c.x0, y: c.y0 - R / 2, w: w + step, h: R });
        labels.push(tag([base], () => [{ x: c.x0, y: top }, { x: c.x0 + w / 2 + 2 * fs, y: top + 0.4 * fs }], 'c-s'), tag([base], () => [{ x: c.x0, y: c.y0 + 1.05 * fs }], 'c-s'), tag([['r']], () => [{ x: left - 0.5 * fs, y: c.y0 - R / 2 }], 'c-r'));
      }
    }
  }
  out.push(stroke('radius', O, S));
  if (th > 0 && !full) out.push(stroke('radius', O, E));
  labels.push(tag([['r = ' + commas(v.r)]], L => [{ x: O.x + R + 0.7 * fs + L.w / 2, y: O.y + 0.7 * fs }, ...alongRadius(c, R)(L)], 'c-r', 12));
  if (th > 0) labels.push(tag([[full ? 'C' : 's']], beside(c, R, 0, th, 0.35 * fs), 'c-s', 12));
  return out.join('') + dot(O) + labels.join('');
}

function draw(v, m) {
  walls = [];
  svg.setAttribute('viewBox', `0 0 ${geo.W} ${geo.H}`);
  svg.innerHTML = v.view === 'strip' ? drawStrip(v, m) : v.view === 'slices' ? drawSlices(v, m) : drawCircle(v, m);
  const p = at(v.cam, v.r * v.cam.u, m.th);
  knob.style.transform = `translate(${n2(p.x)}px, ${n2(p.y)}px)`;
  /* say so when a square is worth more, or when a small circle has been brought closer */
  $('scale').hidden = v.view !== 'circle' || v.fit === 8;
  $('scale').textContent = v.fit < 8 ? 'Zoomed in: 1 square = 1 unit' : `1 square = ${SQUARE[v.fit]} units`;
}

/* ------------------------------------------------------------
   10. The readings
   ------------------------------------------------------------ */

const ANSWERS = { deg: 'the degrees', rad: 'the radians', turn: 'the part of a turn', arc: 'the arc length', area: 'the sector area' };
const reveal = k => `<button type="button" class="reveal" data-key="show-${k}" data-reveal="${k}" aria-label="Show ${ANSWERS[k]}">?</button>`;
const mark = '<span class="q">?</span>';
const sign = s => `<span class="sign">${s}</span>`;
const UNITS = { arc: 'units', area: 'square units' };
const unitsOf = (k, q) => (q.M.length === 1 && q.M[0] === '1' ? UNITS[k].replace('units', 'unit') : UNITS[k]);

/** "= 2π units", or "= ?" while the answer is kept back. */
const answer = (k, q, button) => (hidden(k) ? `${sign('=')} ${button ? reveal(k) : mark}` : `${sign(q.s)} <b class="v-${k === 'arc' ? 's' : 'a'}">${markup(q.M)}</b>`) + ` <span class="units">${hidden(k) ? UNITS[k] : unitsOf(k, q)}</span>`;
const partOf = m => (hidden('turn') ? mark : markup(m.turn.M));
const wholeOf = (k, m) => markup(wholeMath(k === 'arc' ? m.C : m.A));

/** "≈ 6.283" after an exact answer with π in it. */
const alsoDecimal = q => (q.s === '=' && /π/.test(JSON.stringify(q.M)) ? ` ${sign('≈')} ${rounded(q.v)}` : '');

function renderAngle(m) {
  [['deg', m.deg], ['rad', m.rad]].forEach(([k, q]) => {
    const box = $(k + 'Box');
    if (!box.dataset.typing) { box.value = q.M.map(p => (typeof p === 'string' ? p : `${p.n}/${p.d}`)).join(''); fill($(k + 'Shown'), markup(q.M)); }
    box.parentNode.hidden = hidden(k);
    document.querySelector(`#reading [data-reveal="${k}"]`).hidden = !hidden(k);
    box.setAttribute('aria-label', `Angle in ${k === 'deg' ? 'degrees' : 'radians'}${q.s === '≈' ? ', rounded' : ''}`);
  });
  fill($('turnCell'), hidden('turn') ? reveal('turn') : markup(m.turn.M));
  $('sign1').textContent = m.deg.s === '=' && m.rad.s === '=' ? '=' : '≈';
  $('sign2').textContent = m.rad.s === '=' && m.turn.s === '=' ? '=' : '≈';
  squeeze($('reading'));

  if (stepBox.value !== state.step) stepBox.value = state.step;
  const names = { std: 'standard angle', deg: '1 degree', rad: '1 radian', p6: 'pi over 6', p4: 'pi over 4', p2: 'pi over 2' };
  for (const [id, dir] of [['lessBtn', -1], ['moreBtn', 1]]) {
    setOff($(id), dir < 0 ? isNone(state.t) : isFull(state.t));
    $(id).setAttribute('aria-label', state.step === 'std' ? (dir < 0 ? 'Previous standard angle' : 'Next standard angle') : `${dir < 0 ? 'Subtract' : 'Add'} ${names[state.step]}`);
  }
  setOff($('emptyBtn'), isNone(state.t));
  setOff($('fullBtn'), isFull(state.t));
}

function renderRadius(v) {
  const box = $('sizeBox');
  if (!box.dataset.typing) box.value = String(v.r);
  slider.value = v.r;
  slider.setAttribute('aria-valuetext', `${v.r} units`);
  setOff($('smallerBtn'), state.r - 1 < RADIUS.min);
  setOff($('biggerBtn'), state.r + 1 > RADIUS.max);
  $('unitBtn').setAttribute('aria-pressed', String(state.r === 1));
}

function renderRows(m) {
  for (const k of ['arc', 'area']) {
    const eq = $(k + 'Eq');
    if (fill(eq, `${partOf(m)} <span class="times">×</span> ${wholeOf(k, m)} ${answer(k, m[k], true)}`)) squeeze(eq);
    const open = state.row === k;
    $(k + 'Row').classList.toggle('is-on', open);
    document.querySelector(`.row-name[data-row="${k}"]`).setAttribute('aria-expanded', String(open));
  }
  if (fill($('work'), workHtml(m))) document.querySelectorAll('#work .line').forEach(squeeze);
}

const line = (...parts) => `<p class="line">${parts.filter(Boolean).map(p => `<span>${p}</span>`).join(' ')}</p>`;

function workHtml(m) {
  const k = state.row, r = commas(m.r), back = backButton();
  if (!k) return back ? `<p class="hint">${back}</p>` : '<p class="hint">Press Arc length or Sector area to see the work.</p>';
  const whole = k === 'arc' ? `<i>C</i> = 2π${V.r} ${sign('=')} 2π × ${r} ${sign('=')} ${wholeOf(k, m)} ${sign('≈')} ${rounded(TAU * m.r)}`
    : `<i>A</i> = π${V.r2} ${sign('=')} π × ${r}² ${sign('=')} ${wholeOf(k, m)} ${sign('≈')} ${rounded(Math.PI * m.r ** 2)}`;
  return `<h2 class="cap">Whole circle</h2>${line(whole)}<h2 class="cap">Your part</h2>${line(`${partOf(m)} × ${wholeOf(k, m)}`, answer(k, m[k]) + (hidden(k) ? '' : alsoDecimal(m[k])))}${back ? `<p class="hint">${back}</p>` : ''}`;
}

/** The way back to the measurements from before a demonstration. */
function backButton() {
  const b = state.back;
  if (!b || (b.r === state.r && sameSweep(b.t, state.t))) return '';
  const m = measure(b.r, b.t), q = kindOf(b.t) === 'rad' ? m.rad : m.deg;
  return `<button type="button" class="btn btn-ghost btn-sm" data-key="back" data-do="back">Back to ${q.s === '≈' ? '≈ ' : ''}${markup(q.M)}${q === m.deg ? '°' : ' rad'}, r = ${commas(b.r)}</button>`;
}

/* --- Compare: before (dashed) and now --- */

/** How many times as large, as a fraction when it is one. */
function ratioMath(now, then, exact) {
  if (!then) return now ? ['—'] : ['same'];
  if (exact && sameFraction(exact, [1, 1])) return ['same'];
  if (exact && exact[1] <= 48) return ['× ', ...fractionMath(exact)];
  return Math.abs(now / then - 1) < 1e-12 ? ['same'] : ['≈ × ', rounded(now / then)];
}

function compareHtml(m) {
  const p = state.pin, b = measure(p.r, p.t), flip = x => [x[1], x[0]];
  const rr = by(fromDecimal(m.r), flip(fromDecimal(p.r))), kind = kindOf(m.t);
  const tt = kind === kindOf(p.t) && kind !== 'mixed' && !isNone(p.t) ? (kind === 'pi' ? by(m.t.a, flip(p.t.a)) : by(m.t.b, flip(p.t.b))) : null;
  const keep = (k, same) => hidden(k) && (p.hide.includes(k) || same);
  const text = q => `${q.s === '≈' ? '<i class="ap">≈</i>' : ''}${markup(q.M)}`;
  const angle = x => markup(angleMath(x));
  const rows = [
    ['Radius', 'r', markup([commas(p.r)]), markup([commas(m.r)]), ratioMath(m.r, p.r, rr)],
    ['Angle', 'th', angle(b), angle(m), ratioMath(m.th, b.th, tt)],
    ['Arc length', 's', keep('arc', b.arc.v === m.arc.v) ? mark : text(b.arc), hidden('arc') ? reveal('arc') : text(m.arc), hidden('arc') ? null : ratioMath(m.arc.v, b.arc.v, tt && by(rr, tt))],
    ['Sector area', 'a', keep('area', b.area.v === m.area.v) ? mark : text(b.area), hidden('area') ? reveal('area') : text(m.area), hidden('area') ? null : ratioMath(m.area.v, b.area.v, tt && by(by(rr, rr), tt))]
  ];
  const canR = state.r * 2 <= RADIUS.max, canT = state.t && !isNone(state.t) && theta(state.t) <= Math.PI + 1e-12;
  return `<table class="compare"><thead><tr><td></td><th scope="col"><span class="is-dashed">Before</span></th><th scope="col"><span class="is-solid">Now</span></th><th scope="col">Change</th></tr></thead><tbody>` +
    rows.map(([name, cls, was, now, ratio]) => `<tr><th scope="row">${name}</th><td>${was}</td><td class="v-${cls}">${now}</td><td>${ratio ? markup(ratio) : mark}</td></tr>`).join('') + '</tbody></table>' +
    `<div class="acts"><button type="button" class="btn btn-ghost" data-key="dr" data-do="doubleR" aria-disabled="${!canR}">Double radius</button><button type="button" class="btn btn-ghost" data-key="dt" data-do="doubleT" aria-disabled="${!canT}">Double angle</button><button type="button" class="btn btn-ghost" data-key="unpin" data-do="unpin">Clear</button></div>`;
}

/* ------------------------------------------------------------
   11. Show why: three demonstrations
   ------------------------------------------------------------ */

const act = (what, text, o = {}) => `<button type="button" class="btn ${o.main ? 'btn-primary' : 'btn-ghost'}" data-key="${o.key || what}" data-do="${what}"${o.off ? ' aria-disabled="true"' : ''}>${text}</button>`;
const choice = (name, list, now) => `<div class="seg" role="group" aria-label="${name}">${list.map(([what, text]) => `<button type="button" data-key="${what}" data-do="${what}" aria-pressed="${what === now}">${text}</button>`).join('')}</div>`;
const scrub = (what, name, v) => `<input class="scrub" type="range" min="0" max="1" step="0.01" value="${v}" data-key="${what}" data-scrub="${what}" aria-label="${name}">`;
const cancel = t => `<s>${t}</s>`;
const big = (...parts) => line(...parts).replace('class="line"', 'class="line is-big"');
const small = text => `<p class="small">${text}</p>`;
const tell = text => `<p class="tell">${text}</p>`;

function demoHtml(v, m) {
  const d = DEMOS[state.demo], tabs = d.tabs.map((t, i) => ['tab:' + i, state.demo === 'wrap' ? `${i + 1} ${t}` : t]);
  const body = { wrap: [bendStep, buildStep, unrollStep, resizeStep], convert: [angleStep, arcStep, areaStep], half: [byRadians, rearrange, wholeDisk] }[state.demo][state.tab];
  return `<div class="demo-head"><h2 tabindex="-1" id="demoTitle" data-key="title">${d.name}</h2>${backButton()}${act('close', 'Close')}</div>${choice('Steps', tabs, 'tab:' + state.tab)}<div class="demo-body">${body(v, m)}</div>`;
}

/* --- Wrap the radius --- */

const count = th => (Math.abs(th - Math.round(th)) < 1e-9 ? String(Math.round(th)) : '≈ ' + rounded(th));
const ofUnits = v => `${count(v)} ${v === 1 ? 'unit' : 'units'}`;
const exactRad = m => (hidden('rad') ? mark : `${m.rad.s === '≈' ? '≈ ' : ''}${markup(m.rad.M)}`);

function bendStep(v, m) {
  const on = !isNone(v.t);
  return `<div class="acts">${on ? act('straight', 'Straighten it', { key: 'bend' }) : act('bend', 'Bend it', { main: true })}${scrub('bend', 'Bend the radius', on ? 1 : v.bend)}</div>` +
    (on ? big(`1 rad ${sign('≈')} 57.3°`) + tell('The arc is as long as the radius. That angle is 1 radian.') + line(`Straight ${V.r} = ${ofUnits(v.r)}`) + line(`Curved ${V.r} = ${ofUnits(v.r)}`)
    : tell('Copy the radius. Bend it along the rim. Its length stays the same.') + big(`${V.r} = ${ofUnits(v.r)}`));
}

function buildStep(v, m) {
  const full = isFull(v.t), left = TAU - m.th, last = !full && left < 1, n = Math.floor(m.th + 1e-9);
  const text = full ? tell('The last piece is less than 1 radian.') + line(`2π − 6 ${sign('≈')} 0.283 rad`)
    : last ? tell('Will one more fit?')
      : tell(isNone(v.t) ? 'Lay the radius along the rim, one length at a time.' : 'Each radius length along the rim adds 1 radian.');
  const main = full ? (state.finished ? act('unfinish', 'Undo finish', { key: 'next' }) : act('plus', '+1 rad', { key: 'next', off: true }))
    : last ? act('finish', 'Finish turn', { main: true, key: 'next' }) : act('plus', '+1 rad', { main: true, key: 'next' });
  return `<div class="acts">${act('minus', '−1 rad', { off: isNone(v.t) })}${main}${act('zero', 'Start from 0', { off: isNone(v.t) })}</div>` + big(`${exactRad(m)} rad`) + (n && !hidden('rad') && !full ? line(`${count(m.th)} × ${V.r}`, answer('arc', m.arc)) : full ? line(`Rim`, answer('arc', m.arc)) : '') + text;
}

function unrollStep(v, m) {
  const flat = v.unroll === 1;
  return `<div class="acts">${flat ? act('roll', 'Wrap it back', { key: 'unroll' }) : act('unroll', 'Unroll', { main: true })}${scrub('unroll', 'Unroll the rim', v.unroll)}${flat ? act('pairs', v.pairs ? 'Ungroup' : 'Group in pairs', { main: !v.pairs }) : ''}</div>` +
    (flat ? tell('6 radius lengths and a bit more, the same as around the rim.') + big(`${over('<i>C</i>', V.r)} ${sign('=')} 2π,`, `so <i>C</i> = 2π${V.r}`) +
      (v.pairs ? tell('Two radii make one diameter, so the same rim is π diameters.') + big(`<i>C</i> = π<b class="v-r">d</b>`) : '')
    : tell('Unroll the rim into a straight strip. The marks stay where they are.'));
}

function resizeStep(v, m) {
  const one = v.r === 1;
  return `<div class="acts">${choice('Radius', [1, 2, 4, 8].map(r => ['r:' + r, `r = ${r}`]), 'r:' + state.r)}</div>` + tell('How many radius lengths fit around?') + big(`${over('<i>C</i>', V.r)} ${sign('=')} 2π`, `at every size`) +
    line(`1 rad of angle`, `${sign('→')} <b class="v-s">${ofUnits(v.r)}</b> of arc`) + line(`2π rad of angle`, `${sign('→')} <b class="v-s">${markup(wholeMath(m.C))} units</b> of arc`) +
    (one ? tell('When r = 1, the arc has the same number as the angle. The units differ.') : '');
}

/* --- Convert --- */

const PART = () => line(`${over(V.D, '360')} ${sign('=')} ${over(V.th, '2π')}`, '<span class="note">the same part of a turn</span>');

function angleStep(v, m) {
  const toRad = state.dir === 'rad', t = v.t, exact = kindOf(t) === 'pi', d = `${m.deg.s === '≈' ? '≈ ' : ''}${m.deg.M[0]}`;
  let work, end;
  if (toRad) {
    const direct = exact ? `${m.deg.M[0]}π/180` : '', best = exact ? piMath(t.a, 360) : null, bestText = best ? best.map(p => (typeof p === 'string' ? p : `${p.n}/${p.d}`)).join('') : '';
    work = `${hidden('deg') ? '?' : d}${cancel('°')} × ${over('π rad', `180${cancel('°')}`)}`;
    end = hidden('rad') ? [`${sign('=')} ${mark} rad`]
      : !exact ? [`${sign(m.rad.s === '=' && m.deg.s === '=' ? '=' : '≈')} ${markup(m.rad.M)} rad`]
        : [...(isNone(t) ? [] : [`${sign('=')} ${over(m.deg.M[0] + 'π', '180')} rad`]), ...(best && bestText !== direct ? [`${sign('=')} <b class="v-th">${markup(best)} rad</b>`] : m.rad.s === '≈' ? [`${sign('≈')} <b class="v-th">${markup(m.rad.M)} rad</b>`] : [])];
  } else {
    const [n, k] = t.a, top = (n === 1 ? '' : n) + cancel('π'), unit = cancel('rad');
    const given = hidden('rad') ? `? ${unit}` : exact ? (isNone(t) ? `0 ${unit}` : `${k === 1 ? top : over(top, k)} ${unit}`) : `${m.rad.s === '≈' ? '≈ ' : ''}${markup(m.rad.M)} ${unit}`;
    work = `${given} × ${over('180°', `${exact && !hidden('rad') && !isNone(t) ? cancel('π') : 'π'} ${unit}`)}`;
    end = hidden('deg') ? [`${sign('=')} ${mark}°`]
      : exact ? [...(isNone(t) || hidden('rad') ? [] : [`${sign('=')} ${k === 1 ? `${n} × 180°` : over(`${n} × 180°`, k)}`]), `${sign(m.deg.s)} <b class="v-th">${m.deg.M[0]}°</b>`]
        : [...(kindOf(t) === 'rad' && !hidden('rad') ? [`${sign('=')} ${over(m.rad.M[0] === '1' ? '180°' : `${m.rad.M[0]} × 180°`, 'π')}`] : []), `${sign('≈')} <b class="v-th">${m.deg.M[0]}°</b>`];
  }
  return `<div class="acts">${choice('Find', [['dir:rad', 'Find radians'], ['dir:deg', 'Find degrees']], 'dir:' + state.dir)}${act('preset:120', '120°')}${act('preset:3pi4', `${over('3π', '4')} rad`)}</div>` + PART() +
    (toRad ? line(`${V.th} ${sign('=')} ${over(V.D, '360')} × 2π`, `${sign('=')} ${V.D} × ${over('π', '180')}`) : line(`${V.D} ${sign('=')} ${over(V.th, '2π')} × 360`, `${sign('=')} ${V.th} × ${over('180', 'π')}`)) +
    `<div class="answer">${line(work, ...end)}</div>`;
}

const inRadians = '<span class="note is-rad">θ in radians</span>';

/** One measurement, by both routes. */
function routes(k, m) {
  const arc = k === 'arc', r = commas(m.r), whole = arc ? `2π${V.r}` : `π${V.r2}`, name = arc ? V.s : V.A;
  const d = hidden('deg') ? mark : m.deg.M[0], rad = hidden('rad') ? mark : markup(m.rad.M), f = partOf(m), about = q => (q.s === '≈' ? '≈ ' : '');
  const simplified = !hidden('turn') && isNeat(m.t) && !isFull(m.t) && !isNone(m.t);
  const first = `${over(`${about(m.deg)}${d}`, '360')} × ${arc ? `2π × ${r}` : `π × ${r}²`}`, short = arc ? `${V.r}${V.th}` : `½${V.r2}${V.th}`;
  const second = arc ? `${over(V.th, cancel('2π'))} × ${cancel('2π')}${V.r}` : `${over(V.th, `2${cancel('π')}`)} × ${cancel('π')}${V.r2}`;
  return `<div class="route"><h3 class="cap">From degrees</h3>${line(`${name} ${sign('=')} ${over(V.D, '360')} × ${whole}`)}${line(first, simplified ? `${sign('=')} ${f} × ${wholeOf(k, m)}` : '', answer(k, m[k]))}</div>` +
    `<div class="route"><h3 class="cap">From radians</h3>${line(`${name} ${sign('=')} ${second}`, `${sign('=')} ${short} ${inRadians}`)}${line(arc ? `${r} × ${about(m.rad)}${rad}` : `½ × ${r}² × ${about(m.rad)}${rad}`, answer(k, m[k]))}</div>`;
}
const arcStep = (v, m) => routes('arc', m);
const areaStep = (v, m) => routes('area', m);

/* --- Why area has a half --- */

const halfSquare = r => decimal(by(by(fromDecimal(r), fromDecimal(r)), [1, 2]));
const halfText = r => { const h = halfSquare(r); return h === null ? '≈ ' + rounded(r * r / 2) : commas(h); };

function byRadians(v, m) {
  const pieces = radianPieces(m.th), full = isFull(v.t), left = TAU - m.th, last = !full && left < 1;
  const row = (th, t, isLast) => {
    const q = measure(v.r, t), ask = isLast && state.ask, show = (k, x) => (ask || hidden(k) ? mark : `${x.s === '≈' ? '≈ ' : ''}${markup(x.M)}`);
    return `<tr${isLast ? ' class="is-new"' : ''}><th scope="row">${hidden('rad') ? mark : `${q.rad.s === '≈' ? '≈ ' : ''}${markup(q.rad.M)}`} rad</th><td class="v-s">${show('arc', q.arc)}</td><td class="v-a">${show('area', q.area)}</td></tr>`;
  };
  const rows = pieces.map(([, b], i) => { const end = i === pieces.length - 1; return row(b, end ? v.t : radians(b), end); }).slice(-3);
  const main = state.ask ? act('show', 'Show the amounts', { main: true, key: 'next' }) : full ? act('plus', '+1 rad', { key: 'next', off: true }) : last ? act('finish', 'Finish turn', { main: true, key: 'next' }) : act('plus', '+1 rad', { main: true, key: 'next' });
  return `<div class="acts">${act('minus', '−1 rad', { off: isNone(v.t) })}${main}${act('zero', 'Start from 0', { off: isNone(v.t) })}</div>` + (state.ask ? tell('How much arc is added? How much area?') : tell(`Each radian adds ${V.r} = ${ofUnits(v.r)} of arc and ½${V.r2} = ${halfText(v.r)} square units.`)) +
    `<table class="sums"><thead><tr><th scope="col">Angle</th><th scope="col">Arc length</th><th scope="col">Sector area</th></tr></thead><tbody>${rows.join('') || `<tr><th scope="row">0 rad</th><td class="v-s">0</td><td class="v-a">0</td></tr>`}</tbody></table>` +
    (full && !state.ask ? small('The last piece: ≈ 0.283 rad, so ≈ 0.283 of each.') : '');
}

function rearrange(v, m) {
  const cuts = `<div class="acts">${choice('Slices', [['cut:0', 'Whole'], ['cut:1', 'Cut'], ['cut:2', 'Rearrange']], 'cut:' + state.cut)}${choice('How many slices', [8, 16, 32, 64].map(n => ['n:' + n, String(n)]), 'n:' + state.slices)}</div>`;
  if (isNone(v.t)) return cuts + big(`${V.A} = 0 square units`) + tell('No angle, no area. Press + or drag the dot.');
  const half = m.arc.v / 2, flat = rowWidth(v.slices, m.th, v.r), exact = kindOf(v.t) === 'pi' && isNeat(v.t) ? piMath(by(by(v.t.a, fromDecimal(v.r)), [1, 2])) : null;
  const rad = `${m.rad.s === '≈' ? '≈ ' : ''}${markup(m.rad.M)}`, plain = kindOf(v.t) === 'rad' ? decimal(by(by(v.t.b, fromDecimal(v.r)), [1, 2])) : null;
  if (state.cut < 2) return cuts + tell(state.cut ? `${v.slices} equal slices. Next, turn every other one upside down.` : 'Cut this sector into equal slices.') + line(`One radian: ${V.s} = ${V.r}`, `so it adds ½${V.r2} = ${halfText(v.r)} square units`);
  return cuts + line(`${V.A} ${sign('=')} ${over(V.s, '2')} × ${V.r}`, `${sign('=')} ${over(`${V.r}${V.th}`, '2')} × ${V.r}`, `${sign('=')} ½${V.r2}${V.th}`) + line(`½ × ${commas(v.r)}² × ${hidden('rad') ? mark : rad}`, answer('area', m.area)) +
    (hidden('arc') ? '' : `<table class="sums is-two"><tbody><tr><th scope="row">Curved edges on top</th><td class="v-s">${plain !== null ? commas(plain) : `${exact ? `${markup(exact)} ≈ ` : '≈ '}${rounded(half)}`}</td></tr><tr><th scope="row">Straight width, ${v.slices} slices</th><td>≈ ${closeTo(flat, half)}</td></tr></tbody></table>`) +
    small('More slices bring the straight width closer to half the arc.');
}

/** Enough decimals to show that two close numbers are different. */
function closeTo(v, other) {
  for (let d = 3; d < 7; d++) if (v.toFixed(d) !== other.toFixed(d)) return v.toFixed(d);
  return v.toFixed(7);
}

function wholeDisk(v, m) {
  if (!isFull(v.t)) return `<div class="acts">${act('full', 'Full turn', { main: true, key: 'next' })}</div>` + tell('Sweep one whole turn.');
  const r = commas(v.r);
  return tell('One full turn: θ = 2π.') +
    `<div class="route">${line(`<i>C</i> ${sign('=')} ${V.r} × 2π`, `${sign('=')} 2π${V.r}`)}${line(`2π × ${r}`, answer('arc', m.arc))}</div>` +
    `<div class="route">${line(`<i>A</i> ${sign('=')} ${cancel('½')}${V.r2} × ${cancel('2')}π`, `${sign('=')} π${V.r2}`)}${line(`π × ${r}²`, answer('area', m.area))}</div>` +
    line(`Base ${over('<i>C</i>', '2')} = π${V.r}`, `× height ${V.r}`, `${sign('=')} π${V.r2}`);
}

/* ------------------------------------------------------------
   12. Everything on screen
   ------------------------------------------------------------ */

function render() {
  if (!geo) return;
  const v = shown(), m = measure(v.r, v.t, state.hide), demo = !!state.demo, comparing = !demo && !!state.pin;
  renderAngle(m);
  renderRadius(v);
  $('rows').hidden = demo || comparing;
  $('compare').hidden = !comparing;
  demoBox.hidden = !demo;
  if (demo) { if (fill(demoBox, demoHtml(v, m))) demoBox.querySelectorAll('.line').forEach(squeeze); }
  else if (comparing) { if (fill($('compare'), compareHtml(m))) squeeze($('compare')); }
  else renderRows(m);

  $('whyBtn').classList.toggle('btn-primary', !demo);     // one solid button at a time
  $('whyBtn').classList.toggle('btn-ghost', demo);
  setOff(undoBtn, !past.length && !gesture);
  $('snapToggle').checked = ui.snap;
  $('tickToggle').checked = ui.ticks;
  $('pinBtn').setAttribute('aria-pressed', String(!!state.pin));
  $('hideBtn').setAttribute('aria-pressed', String(state.hide.length > 0));
  document.querySelectorAll('#hideMenu input').forEach(b => { b.checked = hidden(b.value); });
  setOff($('revealAll'), !state.hide.length);
  document.querySelectorAll('#whyMenu [data-demo]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.demo === state.demo)));
  $('cue').hidden = !ui.cue;
  draw(v, m);
  describeSoon();
}

/* --- one description for people who can't see the drawing, once things stop moving. Hidden answers stay hidden. --- */

function describe(m) {
  const say = q => (q.s === '≈' ? 'about ' : '') + inWords(q.M);
  const parts = [];
  if (!hidden('deg')) parts.push(`${say(m.deg)} degrees`);
  if (!hidden('rad')) parts.push(`${say(m.rad)} radians`);
  if (!hidden('turn')) parts.push(`${say(m.turn)} of a turn`);
  return `Radius ${m.r}. ${parts.length ? `Sweep ${parts.join(', ')}. ` : ''}` + (hidden('arc') ? '' : `Arc length ${say(m.arc)} ${unitsOf('arc', m.arc)}. `) + (hidden('area') ? '' : `Sector area ${say(m.area)} ${unitsOf('area', m.area)}.`);
}

let describeTimer = 0, described = '';

function describeSoon() {
  const m = measure(state.r, state.t, state.hide);
  knob.setAttribute('aria-valuenow', String(Math.round(degOf(state.t))));
  knob.setAttribute('aria-valuetext', bare(angleMath(m).map(p => (typeof p === 'string' ? aloud(p) : `${aloud(p.n)} over ${aloud(p.d)}`)).join(' ')).replace('?', 'hidden').replace(/≈/g, 'about').replace(/\brad\b/, 'radians'));
  if (hidden('deg')) knob.removeAttribute('aria-valuenow');
  const text = describe(m).trim();
  if (text === described) return;
  clearTimeout(describeTimer);
  describeTimer = setTimeout(() => {
    if (motion || drag) { described = ''; describeSoon(); return; }
    svg.setAttribute('aria-label', `Circle with a sector. ${text}`);
    if (described !== text && described) liveEl.textContent = text;
    described = text;
  }, 500);
}

/* ------------------------------------------------------------
   13. Typing an angle or a radius
   ------------------------------------------------------------ */

const BOXES = {
  deg: { box: $('degBox'), read: parseDegrees, set: setSweep, was: () => state.t, same: sameSweep, note: $('angleNote') },
  rad: { box: $('radBox'), read: parseRadians, set: setSweep, was: () => state.t, same: sameSweep, note: $('angleNote') },
  size: { box: $('sizeBox'), read: parseRadius, set: setRadius, was: () => state.r, same: (a, b) => a === b, note: $('sizeNote') }
};

function say(note, text) { note.textContent = text; note.hidden = !text; }

/* a message about a box that has been left goes away with the next press */
document.addEventListener('pointerdown', () => Object.values(BOXES).forEach(({ box, note }) => { if (document.activeElement !== box) say(note, ''); }));

/** Take what is in the box. A box that wasn't changed changes nothing, so a rounded number is never read back. */
function enter(key) {
  const { box, read, set, was, same, note } = BOXES[key];
  if (!box.dataset.typing) return true;
  const got = read(box.value);
  if (got.error) { say(note, got.error); box.setAttribute('aria-invalid', 'true'); return false; }
  leave(key);
  $('piKeys').hidden = true;
  if (!same(got.value, was())) set(got.value); else render();
  return true;
}

/** Back to the last number that was good. */
function leave(key) {
  const { box, note } = BOXES[key];
  delete box.dataset.typing;
  box.removeAttribute('aria-invalid');
  say(note, '');
}

Object.entries(BOXES).forEach(([key, { box, note }]) => {
  box.addEventListener('focus', () => { arrive(); box.select(); if (key === 'rad') $('piKeys').hidden = false; });
  box.addEventListener('input', () => { if (key === 'rad') $('piKeys').hidden = false; box.dataset.typing = '1'; box.removeAttribute('aria-invalid'); say(note, ''); });
  box.addEventListener('blur', () => {
    if (key === 'rad') $('piKeys').hidden = true;
    if (enter(key)) return;
    delete box.dataset.typing;           // the message stays for a moment, the last good number comes back
    box.removeAttribute('aria-invalid');
    render();
  });
  box.addEventListener('keydown', ev => {
    if (ev.key === 'Enter') { ev.preventDefault(); if (enter(key)) { arrive(); box.select(); } else box.select(); }
    else if (ev.key === 'Escape') { ev.stopPropagation(); leave(key); render(); box.select(); }
    else if (ev.key === 'ArrowUp' || ev.key === 'ArrowDown') {
      ev.preventDefault();
      leave(key);
      const dir = ev.key === 'ArrowUp' ? 1 : -1;
      if (key === 'size') resizeBy(dir); else setSweep(stepped(state.t, state.step, dir));
      arrive();
      box.select();
    }
  });
});

/* keys for a touch keyboard that has no π. They keep the cursor in the box. */
$('piKeys').addEventListener('pointerdown', ev => ev.preventDefault());
$('piKeys').addEventListener('mousedown', ev => ev.preventDefault());
$('piKeys').addEventListener('click', ev => {
  const b = ev.target.closest('button'), box = $('radBox');
  if (!b) return;
  if (b.dataset.set !== undefined) { if (enter('rad')) box.blur(); return; }
  box.setRangeText(b.dataset.type, box.selectionStart, box.selectionEnd, 'end');
  box.dispatchEvent(new Event('input'));
});

/* ------------------------------------------------------------
   14. The dot on the rim
   ------------------------------------------------------------ */

const NEAR = 3;     // degrees from a standard angle where dragging catches

/** The angle for a pointer that has turned `raw` degrees in all. Past either end, it waits there. */
function caught(raw) {
  const d = clamp(raw, 0, 360);
  if (!ui.snap) return Math.round(d * 10) / 10;
  const s = STANDARD.find(x => Math.abs(x - d) <= NEAR);
  return s === undefined ? Math.round(d) : s;
}

function pointerAngle(ev) {
  const r = svg.getBoundingClientRect(), c = camera(state), x = ev.clientX - r.left - c.cx, y = c.cy - (ev.clientY - r.top);
  return Math.hypot(x, y) < 6 ? null : Math.atan2(y, x) * 180 / Math.PI;
}

knob.addEventListener('pointerdown', ev => {
  if (ev.button || drag) return;
  if (document.activeElement && document.activeElement !== knob) document.activeElement.blur();     // a typed number counts before the drag starts
  arrive();
  knob.setPointerCapture(ev.pointerId);
  knob.focus({ preventScroll: true });
  knob.classList.add('is-held');
  drag = { id: ev.pointerId, last: pointerAngle(ev), raw: degOf(state.t), moved: false };
  ev.preventDefault();
});

knob.addEventListener('pointermove', ev => {
  if (!drag || ev.pointerId !== drag.id) return;
  const now = pointerAngle(ev);
  if (now === null) return;
  if (drag.last !== null) {
    /* the shorter way round since the last move, so crossing the starting ray keeps counting */
    let d = now - drag.last;
    d -= 360 * Math.round(d / 360);
    drag.raw += d;
    if (drag.raw > 720) drag.raw -= 360; else if (drag.raw < -360) drag.raw += 360;
  }
  drag.last = now;
  if (!drag.moved && Math.abs(drag.raw - degOf(state.t)) < 0.8) return;
  if (!drag.moved) { drag.moved = true; startGesture('turn'); ui.live = true; }
  const t = degrees(caught(drag.raw));
  if (sameSweep(t, state.t)) return;
  state.t = t;
  state.ask = false;
  ui.cue = false;
  tidyUp();
  render();
});

function drop(ev) {
  if (!drag || ev.pointerId !== drag.id) return;
  drag = null;
  knob.classList.remove('is-held');
  endGesture();
  render();
}
['pointerup', 'pointercancel', 'lostpointercapture'].forEach(t => knob.addEventListener(t, drop));

knob.addEventListener('keydown', ev => {
  const dir = { ArrowRight: 1, ArrowUp: 1, PageUp: 1, ArrowLeft: -1, ArrowDown: -1, PageDown: -1 }[ev.key], end = { Home: NONE, End: FULL }[ev.key];
  if ((!dir && !end) || ev.ctrlKey || ev.altKey || ev.metaKey) return;
  ev.preventDefault();
  arrive();
  startGesture('keys');
  state.t = end || stepped(state.t, state.step, dir);
  state.ask = false;
  ui.cue = false;
  tidyUp();
  endSoon();
  render();
});

/* ------------------------------------------------------------
   15. The controls
   ------------------------------------------------------------ */

const press = (id, what) => $(id).addEventListener('click', ev => { if (!isOff(ev.currentTarget)) what(); });

press('lessBtn', () => setSweep(stepped(state.t, state.step, -1)));
press('moreBtn', () => setSweep(stepped(state.t, state.step, 1)));
press('emptyBtn', () => setSweep(NONE));
press('fullBtn', () => setSweep(FULL));
stepBox.addEventListener('change', () => { commit(() => { state.step = stepBox.value; }); render(); });

function resizeBy(dir) {
  const r = Math.round((state.r + dir) * 100) / 100;
  if (r >= RADIUS.min && r <= RADIUS.max) setRadius(r);
}
press('smallerBtn', () => resizeBy(-1));
press('biggerBtn', () => resizeBy(1));
press('unitBtn', () => setRadius(1));

slider.addEventListener('input', () => {
  const r = +slider.value;
  arrive();
  startGesture('size');
  ui.live = true;
  ui.cue = false;
  state.r = r;
  settle(state, true);
  render();
});
slider.addEventListener('change', () => {
  const from = shown();
  settle(state);
  endGesture();
  travel(from);
});

$('rows').addEventListener('click', ev => {
  if (ev.target.closest('[data-reveal], [data-do]')) return;
  const row = ev.target.closest('[data-row]'), marked = window.getSelection();
  if (!row || (marked.type === 'Range' && !ev.target.closest('.row-name') && row.contains(marked.anchorNode) && !drag)) return;     // selecting text isn't a press
  commit(() => { state.row = state.row === row.dataset.row ? null : row.dataset.row; });
  render();
});

/* --- answers kept back: hiding isn't a step for Undo, so Undo never shows one by accident --- */

function setHidden(list) {
  state.hide = Object.keys(ANSWERS).filter(k => list.includes(k));
  render();
}
document.querySelectorAll('#hideMenu input').forEach(b => b.addEventListener('change', () => setHidden(b.checked ? [...state.hide, b.value] : state.hide.filter(k => k !== b.value))));
press('revealAll', () => setHidden([]));

const app = $('app');
app.addEventListener('click', ev => {
  const b = ev.target.closest('[data-reveal]');
  if (!b) return;
  setHidden(state.hide.filter(k => k !== b.dataset.reveal));
  const row = { arc: '.row-name[data-row="arc"]', area: '.row-name[data-row="area"]', deg: '#degBox', rad: '#radBox', turn: '#moreBtn' }[b.dataset.reveal], next = document.querySelector(row);
  if (next && next.offsetWidth && !b.isConnected && b.dataset.reveal !== 'deg' && b.dataset.reveal !== 'rad') next.focus({ preventScroll: true });
});

/* --- Compare --- */

const pinNow = () => ({ r: state.r, t: state.t, hide: state.hide.slice() });
press('pinBtn', () => go(() => { if (state.pin && !state.demo) state.pin = null; else { leaveDemo(); state.pin = pinNow(); } }));

/* --- everything a demonstration can do --- */

function leaveDemo() {
  if (!state.demo) return;
  state.demo = null;
  state.tab = 0;
  state.ask = false;
}

const wholeRadians = t => kindOf(t) === 'rad' && t.b[1] === 1;

/** Open a demonstration at one of its steps. Some steps need their own angle; the way back is kept. */
function openDemo(name, tab) {
  if (!state.back || !state.demo) state.back = { r: state.r, t: state.t };
  const same = state.demo === name, t = state.t;
  state.demo = name;
  state.tab = tab;
  state.ask = false;
  if (name === 'wrap') {
    if (tab === 0) { state.t = NONE; state.bend = 0; }
    if (tab === 1 && !wholeRadians(t)) { if (isFull(t) && same) state.finished = radians(6); else state.t = radians(1); }
    if (tab > 1) state.t = FULL;
    if (tab === 2) { state.unroll = 0; state.pairs = false; }
  } else if (name === 'half') {
    if (tab === 0 && !wholeRadians(t) && !isNone(t)) state.t = NONE;
    if (tab === 1) { if (!same) state.cut = 0; if (isNone(t) && same && !isNone(state.back.t)) state.t = state.back.t; }
    if (tab === 2) { state.t = FULL; state.cut = 2; }
  }
}

const ACTS = {
  back: () => { state.r = state.back.r; state.t = state.back.t; state.ask = false; if (state.demo === 'wrap' && state.tab === 0 && isNone(state.t)) state.bend = 0; },
  close: leaveDemo,
  tab: n => openDemo(state.demo, +n),
  bend: () => { state.bend = 1; state.t = radians(1); },
  straight: () => { state.bend = 0; state.t = NONE; },
  plus: () => { state.t = stepped(state.t, 'rad', 1); state.ask = state.demo === 'half'; },
  minus: () => { state.t = stepped(state.t, 'rad', -1); state.ask = false; },
  finish: () => { const t = state.t; state.t = FULL; state.finished = t; state.ask = state.demo === 'half'; },
  unfinish: () => { state.t = state.finished; },
  zero: () => { state.t = NONE; state.ask = false; },
  show: () => { state.ask = false; },
  unroll: () => { state.unroll = 1; },
  roll: () => { state.unroll = 0; state.pairs = false; },
  pairs: () => { state.pairs = !state.pairs; },
  r: r => { state.r = +r; },
  dir: d => { state.dir = d; },
  preset: p => { if (p === '120') { state.t = degrees(120); state.dir = 'rad'; } else { state.t = sweep([3, 4], [0, 1], true); state.dir = 'deg'; } },
  cut: n => { state.cut = +n; },
  n: n => { state.slices = +n; },
  full: () => { state.t = FULL; },
  doubleR: () => { state.r = Math.round(state.r * 200) / 100; },
  doubleT: () => { state.t = hold(sweep(by(state.t.a, [2, 1]), by(state.t.b, [2, 1]), state.t.pi)); },
  unpin: () => { state.pin = null; }
};

app.addEventListener('click', ev => {
  const b = ev.target.closest('[data-do]');
  if (!b || isOff(b)) return;
  const [what, value] = b.dataset.do.split(/:(.*)/), wasDemo = state.demo;
  go(() => ACTS[what](value));
  if (what === 'close' && wasDemo) $('whyBtn').focus({ preventScroll: true });
  if (what === 'unpin') $('pinBtn').focus({ preventScroll: true });
});

/* the scrubbers: bend the radius and unroll the rim by hand */
app.addEventListener('input', ev => {
  const what = ev.target.dataset.scrub;
  if (!what) return;
  const k = +ev.target.value;
  arrive();
  startGesture(what);
  ui.live = true;
  state[what] = k;
  if (what === 'bend') state.t = k === 1 ? radians(1) : NONE;
  else if (k < 1) state.pairs = false;
  render();
});
app.addEventListener('change', ev => { if (ev.target.dataset.scrub) { endGesture(); render(); } });

/* --- the two menus --- */

const MENUS = [['whyBtn', 'whyMenu'], ['hideBtn', 'hideMenu']];
function openMenu(btn, on) {
  MENUS.forEach(([b, m]) => { const open = on && b === btn; $(m).hidden = !open; $(b).setAttribute('aria-expanded', String(open)); });
}
MENUS.forEach(([b, m]) => {
  $(b).addEventListener('click', () => { const open = $(m).hidden; openMenu(b, open); if (open) $(m).querySelector('button, input').focus({ preventScroll: true }); });
  $(m).parentNode.addEventListener('focusout', ev => { if (ev.relatedTarget && !$(m).parentNode.contains(ev.relatedTarget)) openMenu(b, false); });
});
document.addEventListener('pointerdown', ev => { if (!ev.target.closest('.menu-wrap')) openMenu(null, false); });
$('whyMenu').addEventListener('click', ev => {
  const b = ev.target.closest('[data-demo]');
  if (!b) return;
  openMenu(null, false);
  go(() => openDemo(b.dataset.demo, 0));
  $('demoTitle').focus({ preventScroll: true });
  const top = demoBox.getBoundingClientRect().top;
  if (window.innerWidth <= 950 && top > window.innerHeight * 0.85) demoBox.scrollIntoView({ block: 'center' });
});

/* --- the bar --- */

$('snapToggle').addEventListener('change', ev => { ui.snap = ev.target.checked; });
$('tickToggle').addEventListener('change', ev => { ui.ticks = ev.target.checked; render(); });

press('undoBtn', () => {
  endGesture();
  const last = past.pop();
  if (!last) return;
  const from = shown(), hide = state.hide;
  state = JSON.parse(last.was);
  if (!last.reset) state.hide = hide;
  travel(from);
});

/* Snap and Tick marks stay as they are; everything else goes back, and Undo brings it back. */
press('resetBtn', () => { openMenu(null, false); go(() => { state = fresh(); }, true); });

const help = $('helpDialog');
$('helpBtn').addEventListener('click', () => help.showModal());
help.addEventListener('click', ev => { if (ev.target === help || ev.target.closest('[data-close]')) help.close(); });

document.addEventListener('keydown', ev => {
  if (ev.key !== 'Escape' || help.open) return;
  const open = MENUS.find(([, m]) => !$(m).hidden);
  if (open) { openMenu(null, false); $(open[0]).focus({ preventScroll: true }); }
});

/* ------------------------------------------------------------
   16. Start
   ------------------------------------------------------------ */

function resize() {
  const before = geo;
  measureStage();
  if (before && before.W === geo.W && before.H === geo.H && before.fs === geo.fs && ui.sized) return;
  stopMotion();
  render();
}

new ResizeObserver(resize).observe(stage);
if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => { ui.sized = false; resize(); ui.sized = true; });
resize();
