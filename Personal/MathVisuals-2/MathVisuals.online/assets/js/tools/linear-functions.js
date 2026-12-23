/* =====================================================================
   Linear Functions — tool script
   ---------------------------------------------------------------------
   1. Set-up ............. elements, state, number formatting, units
   2. Situations ......... the words of each situation (trip, cost,
                           growth, any line) and the colors to choose from
   3. Intervals .......... [0, 2], (2, 5], [0, ∞), 0 ≤ t ≤ 2 …
   4. Typed equations .... a small parser that reads d = 60t or
                           C = 3.50 + 2.25m into a start and a rate
   5. Function cards ..... the set-up cards: add, remove, link, fill in
   6. The model .......... the form as functions and chains; the rows
   7. Typesetting ........ equations, and the compare bar under the graph
   8. The graph .......... window, grid, lines, the change each step,
                           open and closed ends, rates of change, hover;
                           zoom (Ctrl + wheel, pinch, buttons), pan (drag)
   9. The table .......... rows never run out: row k sits at x = from + k·step
                           for any whole k. One value row and one change row
                           per chain, rebuilt around the view as it moves
  10. Points ............. click a point to see its work; a second click on the
                           same line gives the average rate of change
  11. The work ........... beside the graph (on a phone, at the bottom of the
                           screen), with arrows to step through the rows
  12. Undo, Start over, the message line, examples and start

   A function is y = start + rate·(x − x0) on an interval, where x0 is the
   left end of the interval (or 0 when there is none). Functions linked by
   "Starts where the one before ends" form one chain (a trip in parts): a
   chain is drawn, listed and compared as one function.

   Every color is a CSS class or a --fc variable that points at a site
   palette color (see linear-functions.css), so the light and dark themes
   need no code here.
   ===================================================================== */
(() => {
  'use strict';

  /* ------------------------------------------------------------------
     1. Set-up
     ------------------------------------------------------------------ */

  const SVG_NS = 'http://www.w3.org/2000/svg';
  const TABLE_MAX = 600;    // columns in the table at one time (it is rebuilt as the graph moves)
  const MAX_FNS = 6;
  const DEFAULT_VIEW = { xmin: 0, xmax: 10, ymin: 0, ymax: 10 };
  const reduceMotion = !!(window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches);

  const $ = (id) => document.getElementById(id);

  const stage = $('stage');
  const svg = $('graph');
  const scene = $('scene');
  const hoverLayer = $('hoverLayer');
  const graphWrap = $('graphWrap');
  const bubblesEl = $('bubbles');
  const toastEl = $('graphToast');
  const boxSize = $('boxSize');
  const pairsEl = $('pairs');
  const pairsScroll = $('pairsScroll');
  const panel = $('fgPanel');
  const sayEl = $('fgSay');
  const startBox = $('startBox');
  const undoBtn = $('undoBtn');
  const overBtn = $('overBtn');
  const eqDisplay = $('eqDisplay');
  const work = $('work');
  const workTitle = $('workTitle');
  const workBody = $('workBody');
  const form = $('setupForm');
  const sitSel = $('sit');
  const fnList = $('fnList');
  const addFnBtn = $('addFn');
  const formMsg = $('formMsg');
  const pendingNote = $('pendingNote');
  const wholeBox = $('showWhole');
  const winInputs = { xmin: $('xMin'), xmax: $('xMax'), ymin: $('yMin'), ymax: $('yMax') };
  const winLabels = document.querySelectorAll('.win-label');
  const axisIn = {
    xName: $('xName'), xLetter: $('xLetter'), xUnits: $('xUnits'),
    yName: $('yName'), yLetter: $('yLetter'), yUnits: $('yUnits'),
  };

  const state = {
    model: null,          // the graphed functions (see readForm)
    view: { ...DEFAULT_VIEW },
    homeView: { ...DEFAULT_VIEW }, // the view right after Graph it (Recenter)
    sel: null,            // a chosen point { x, k, c } waiting for a second one (k: row or null; c: chain)
    hot: null,            // the point under the pointer { x, k, c }
    hotFrom: '',          // 'graph', 'table' or 'work'
    arcs: [],             // average rates of change shown as bubbles
    work: null,           // what the work window shows
    showSteps: true,
    showWhole: false,     // a whole-trip average for each chain of parts
    animate: false,       // draw the lines in once, after Graph it
    graphed: null,        // the form as it was when this graph was drawn (for Undo)
  };

  let geom = null;        // plot-area layout, set by render()
  let tableK = null;      // the rows in the table now: { k0, k1, left }
  let arcCount = 0;
  let fnSeq = 0;

  /* ---------- numbers ---------- */

  const SUPS = { 0: '⁰', 1: '¹', 2: '²', 3: '³', 4: '⁴', 5: '⁵', 6: '⁶', 7: '⁷', 8: '⁸', 9: '⁹', '-': '⁻' };
  const minus = (s) => String(s).replace(/-/g, '−');
  const trimZeros = (s) => (s.includes('.') ? s.replace(/0+$/, '').replace(/\.$/, '') : s);
  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
  const roundTo = (v, d) => { const f = 10 ** d; return (Math.sign(v) * Math.round(Math.abs(v) * f + 1e-7)) / f; };
  const near = (a, b) => Math.abs(a - b) <= 1e-9 * Math.max(1, Math.abs(a), Math.abs(b));

  function sci(v, sig) {
    const [m, e] = v.toExponential(sig - 1).split('e');
    return minus(`${trimZeros(m)} × 10${[...String(Number(e))].map((c) => SUPS[c]).join('')}`);
  }

  /** A value for display: thousands separators, up to d decimals, real minus sign. */
  function fmt(v, d, fixed) {
    if (!Number.isFinite(v)) return '—';
    const a = Math.abs(v);
    if (a >= 1e15) return sci(v, 4);
    if (v !== 0 && a < 0.5 * 10 ** -d) return a < 1e-6 ? sci(v, 3) : minus(String(Number(v.toPrecision(3))));
    let s = v.toLocaleString('en-US', { minimumFractionDigits: fixed ? d : 0, maximumFractionDigits: d });
    if (/^-0(\.0*)?$/.test(s)) s = s.slice(1);
    return minus(s);
  }

  const fmtX = (v) => fmt(v, 4);                 // an x value
  const signed = (s, v) => (v > 0 ? '+' : '') + s;

  /** A value to put back into a field: plain digits, no separators. */
  const plain = (v) => String(Number(v.toPrecision(10)));

  /** A number for a field or a typed equation; money keeps two decimals (3.50). */
  const numPlain = (v, money) => minus(money && near(roundTo(v, 2), v) ? v.toFixed(2) : plain(v));

  /** Read a field: 1,000 · 1/3 · −2 · .05 · $3.50 → number (NaN when empty or invalid). */
  function parseNum(text) {
    const s = String(text).trim().replace(/[−–]/g, '-').replace(/[,\s$€£¥₪₹%]/g, '');
    if (!s) return NaN;
    const m = s.match(/^([-+]?(?:\d+\.?\d*|\.\d+))\/((?:\d+\.?\d*|\.\d+))$/);
    if (m) return Number(m[2]) === 0 ? NaN : Number(m[1]) / Number(m[2]);
    return /^[-+]?(?:\d+\.?\d*|\.\d+)$/.test(s) ? Number(s) : NaN;
  }

  /* ---------- units ---------- */

  const CURRENCY = /^[$€£¥₪₹]$/;
  const isMoneyU = (u) => CURRENCY.test(u) || /^(dollars?|euros?|pounds?|shekels?|rupees?)$/i.test(u);
  const lc = (s) => s.toLowerCase();

  function singular(word) {
    if (/ies$/i.test(word)) return word.slice(0, -3) + 'y';
    if (/[^s]s$/i.test(word)) return word.slice(0, -1);
    return word;
  }

  /** "hour" / "hours", or "unit of x" / "units of x" when no unit was given. */
  function xu(count) {
    const m = state.model;
    if (!m.xUnits) return count === 1 ? `unit of ${m.vx}` : `units of ${m.vx}`;
    return count === 1 ? singular(m.xUnits) : m.xUnits;
  }

  /** A formatted y value with its unit: "$12.50" or "160 miles". */
  function yu(s) {
    const u = state.model.yUnits;
    if (!u) return s;
    if (CURRENCY.test(u)) return s.startsWith('−') || s.startsWith('+') ? s[0] + u + s.slice(1) : u + s;
    return `${s} ${u}`;
  }

  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

  let toastTimer = null;
  function toast(msg, ms = 2600) {
    toastEl.textContent = msg;
    toastEl.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { toastEl.hidden = true; }, ms);
  }

  function fail(msg, field) {
    const e = new Error(msg);
    e.field = field;
    throw e;
  }

  /* ------------------------------------------------------------------
     2. Situations and colors
     ------------------------------------------------------------------ */

  /* Each situation names the axes and the two numbers of a line in its own
     words. x and y are [name, letter, units]; the rest are worded from the
     names and units the teacher can still change. */
  const SITS = {
    trip: {
      x: ['Time', 't', 'hours'], y: ['Distance', 'd', 'miles'], noun: 'Part', dom: '[0, ∞)',
      start: (w) => `Starting ${lc(w.yName)}`,
      rate: () => 'Speed',
      rateNoun: () => 'speed', ratesNoun: () => 'speeds',
      avg: () => 'Average speed',
      whole: 'Whole trip', wholeCheck: 'Whole-trip average',
    },
    cost: {
      x: ['Miles', 'm', 'miles'], y: ['Cost', 'C', '$'], noun: 'Option', dom: '[0, ∞)',
      start: () => 'Starting fee',
      rate: (w) => `Cost per ${w.x1}`,
      rateNoun: (w) => `cost per ${w.x1}`, ratesNoun: (w) => `costs per ${w.x1}`,
      avg: (w) => `Average cost per ${w.x1}`,
      whole: 'Overall', wholeCheck: 'Overall average',
    },
    growth: {
      x: ['Time', 't', 'weeks'], y: ['Height', 'h', 'cm'], noun: 'Plant', dom: '[0, ∞)',
      start: (w) => `Starting ${lc(w.yName)}`,
      rate: (w) => `Growth per ${w.x1}`,
      rateNoun: () => 'growth rate', ratesNoun: () => 'growth rates',
      avg: (w) => `Average growth per ${w.x1}`,
      whole: 'Overall', wholeCheck: 'Overall average',
    },
    general: {
      x: ['x', 'x', ''], y: ['y', 'y', ''], noun: 'Line', dom: '(−∞, ∞)',
      start: () => 'Starting value',
      rate: () => 'Rate of change',
      rateNoun: () => 'rate of change', ratesNoun: () => 'rates of change',
      avg: () => 'Average rate of change',
      whole: 'Overall', wholeCheck: 'Overall average',
    },
  };

  /** All the words for one set of names and units. */
  function wordsFor(o) {
    const S = SITS[o.sit];
    const w = { ...o, S };
    w.x1 = o.xUnits ? singular(o.xUnits) : `unit of ${o.vx}`;
    w.startBase = S.start(w);
    w.rateBase = S.rate(w);
    w.startLabel = w.startBase + (o.yUnits ? ` (${o.yUnits})` : '');
    const per = o.yUnits && o.xUnits ? `${o.yUnits} per ${w.x1}` : '';
    w.rateLabel = w.rateBase + (/ per /.test(w.rateBase) ? (o.yUnits ? ` (${o.yUnits})` : '') : (per ? ` (${per})` : ''));
    w.rateNoun = S.rateNoun(w);
    w.ratesNoun = S.ratesNoun(w);
    w.avg = S.avg(w);
    return w;
  }

  const oneLetter = (inp, fallback) => (/^[A-Za-z]$/.test(inp.value.trim()) ? inp.value.trim() : fallback);

  /** The words for what the form says now. */
  function formWords() {
    const vx = oneLetter(axisIn.xLetter, 'x');
    let vy = oneLetter(axisIn.yLetter, 'y');
    if (vy === vx) vy = vx === 'y' ? 'x' : 'y';
    return wordsFor({
      sit: sitSel.value, vx, vy,
      xName: axisIn.xName.value.trim() || vx, yName: axisIn.yName.value.trim() || vy,
      xUnits: axisIn.xUnits.value.trim(), yUnits: axisIn.yUnits.value.trim(),
    });
  }

  /* The colors a function can have. Blue (--data-1) is kept for the dotted
     rate-of-change lines and red for what is wrong, so neither is one of them. */
  const COLORS = [
    { n: 6, name: 'Green' },
    { n: 3, name: 'Orange' },
    { n: 5, name: 'Purple' },
    { n: 4, name: 'Teal' },
    { n: 7, name: 'Pink' },
    { n: 8, name: 'Cyan' },
  ];
  const colorVar = (n) => `var(--data-${n})`;

  /* ------------------------------------------------------------------
     3. Intervals
     ------------------------------------------------------------------ */

  function parseEnd(s) {
    const t = s.trim().replace(/\s+/g, '');
    const m = t.match(/^([+-]?)(∞|inf|infinity|infty|oo)$/i);
    if (m) return m[1] === '-' ? -Infinity : Infinity;
    return parseNum(t);
  }

  const INTERVAL_HELP = 'Write the interval like [0, 2], (2, 5], [0, ∞) or 0 ≤ t ≤ 2.';

  /** "[0, 2]", "(2, 5]", "[0, ∞)", "0 ≤ t ≤ 2", "t ≥ 0", "0 to 2" or nothing (all x) → { lo, hi, loC, hiC }. */
  function parseInterval(text) {
    let s = String(text).trim()
      .replace(/[−–—]/g, '-').replace(/≤|=</g, '<=').replace(/≥|=>/g, '>=')
      .replace(/^[A-Za-z]\s*(?:in|∈|is in)\s*/i, '');
    if (!s || /^(all|all real numbers|any|everywhere|ℝ|R|\(\s*-\s*(∞|inf)\s*,\s*\+?(∞|inf)\s*\))$/i.test(s)) {
      return { lo: -Infinity, hi: Infinity, loC: false, hiC: false };
    }
    let m;
    let d;
    if ((m = s.match(/^([[(])\s*([^,;]+?)\s*[,;]\s*([^,;]+?)\s*([\])])$/))) {
      d = { lo: parseEnd(m[2]), hi: parseEnd(m[3]), loC: m[1] === '[', hiC: m[4] === ']' };
      if (Number.isNaN(d.lo) || Number.isNaN(d.hi)) fail('Write the interval with two numbers, like [0, 2] or (2, 5].');
      if (d.lo === -Infinity && d.loC) fail('−∞ always takes a round bracket, like (−∞, 5].');
      if (d.hi === Infinity && d.hiC) fail('∞ always takes a round bracket, like [0, ∞).');
    } else if ((m = s.match(/^(.+?)(<=|<)\s*[A-Za-z]\s*(<=|<)(.+)$/))) {
      d = { lo: parseEnd(m[1]), hi: parseEnd(m[4]), loC: m[2] === '<=', hiC: m[3] === '<=' };
    } else if ((m = s.match(/^(.+?)(>=|>)\s*[A-Za-z]\s*(>=|>)(.+)$/))) {
      d = { lo: parseEnd(m[4]), hi: parseEnd(m[1]), loC: m[3] === '>=', hiC: m[2] === '>=' };
    } else if ((m = s.match(/^[A-Za-z]\s*(>=|>|<=|<)(.+)$/))) {
      const v = parseEnd(m[2]);
      d = m[1][0] === '>' ? { lo: v, hi: Infinity, loC: m[1] === '>=', hiC: false } : { lo: -Infinity, hi: v, loC: false, hiC: m[1] === '<=' };
    } else if ((m = s.match(/^(.+?)(>=|>|<=|<)\s*[A-Za-z]$/))) {
      const v = parseEnd(m[1]);
      d = m[2][0] === '<' ? { lo: v, hi: Infinity, loC: m[2] === '<=', hiC: false } : { lo: -Infinity, hi: v, loC: false, hiC: m[2] === '>=' };
    } else if ((m = s.match(/^(.+?)\s+to\s+(.+)$/i))) {
      d = { lo: parseEnd(m[1]), hi: parseEnd(m[2]), loC: true, hiC: true };
    } else {
      fail(INTERVAL_HELP);
    }
    if (Number.isNaN(d.lo) || Number.isNaN(d.hi)) fail(INTERVAL_HELP);
    if (d.lo === Infinity || d.hi === -Infinity || !(d.lo < d.hi)) fail('The smaller number goes first, like [0, 2].');
    if (d.lo === -Infinity) d.loC = false;
    if (d.hi === Infinity) d.hiC = false;
    return d;
  }

  const endText = (v) => (v === Infinity ? '∞' : v === -Infinity ? '−∞' : minus(plain(v)));
  const intervalText = (d) => `${d.loC ? '[' : '('}${endText(d.lo)}, ${endText(d.hi)}${d.hiC ? ']' : ')'}`;

  /** The interval as inequalities, in HTML: 2 < t ≤ 5. */
  function ineqHTML(d, vx) {
    const X = vi(vx);
    const lo = Number.isFinite(d.lo);
    const hi = Number.isFinite(d.hi);
    if (!lo && !hi) return `every ${X} (all real numbers)`;
    if (!lo) return `${X} ${d.hiC ? '≤' : '<'} ${endText(d.hi)}`;
    if (!hi) return `${X} ${d.loC ? '≥' : '>'} ${endText(d.lo)}`;
    return `${endText(d.lo)} ${d.loC ? '≤' : '<'} ${X} ${d.hiC ? '≤' : '<'} ${endText(d.hi)}`;
  }

  /* ------------------------------------------------------------------
     4. Typed equations
     ------------------------------------------------------------------ */

  function tokenize(src) {
    const s = src
      .replace(/\*\*/g, '^')
      .replace(/[×·∙⋅]/g, '*')
      .replace(/÷/g, '/')
      .replace(/[−–—]/g, '-')
      .replace(/[[{]/g, '(').replace(/[\]}]/g, ')')
      .replace(/[$€£¥₪₹]/g, '')
      .replace(/(\d),(?=\d{3}(?!\d))/g, '$1');
    const out = [];
    let i = 0;
    while (i < s.length) {
      const c = s[i];
      if (/\s/.test(c)) { i++; continue; }
      let m = s.slice(i).match(/^(\d+\.?\d*|\.\d+)/);
      if (m) {
        out.push({ type: 'num', v: Number(m[1]) });
        i += m[0].length;
        continue;
      }
      if (/[A-Za-z]/.test(c)) { out.push({ type: 'id', v: c }); i++; continue; }
      if ('+-*/^()'.includes(c)) { out.push({ type: 'op', v: c }); i++; continue; }
      fail(`The tool can’t read “${c}”. Use numbers, one letter, + − * / and parentheses.`);
    }
    return out;
  }

  function parseTree(tokens) {
    let i = 0;
    const peek = () => tokens[i];
    const next = () => tokens[i++];
    const isOp = (t, v) => t && t.type === 'op' && t.v === v;
    const startsFactor = (t) => t && (t.type === 'num' || t.type === 'id' || isOp(t, '('));
    const expect = (v) => { if (!isOp(next(), v)) fail(`A “${v}” is missing.`); };

    function expr() {
      let n = term();
      while (isOp(peek(), '+') || isOp(peek(), '-')) {
        const op = next().v;
        n = { t: op === '+' ? 'add' : 'sub', a: n, b: term() };
      }
      return n;
    }
    function term() {
      let n = unary();
      for (;;) {
        const t = peek();
        if (isOp(t, '*') || isOp(t, '/')) { next(); n = { t: t.v === '*' ? 'mul' : 'div', a: n, b: unary() }; }
        else if (startsFactor(t)) n = { t: 'mul', a: n, b: power() };   // 40(t − 2), 2.25m
        else return n;
      }
    }
    function unary() {
      if (isOp(peek(), '-')) { next(); return { t: 'neg', a: unary() }; }
      if (isOp(peek(), '+')) { next(); return unary(); }
      return power();
    }
    function power() {
      const base = primary();
      if (isOp(peek(), '^')) { next(); return { t: 'pow', a: base, b: unary() }; }
      return base;
    }
    function primary() {
      const t = next();
      if (!t) fail('The equation ends too soon.');
      if (t.type === 'num') return { t: 'num', v: t.v };
      if (t.type === 'id') return { t: 'var', name: t.v };
      if (isOp(t, '(')) { const a = expr(); expect(')'); return a; }
      fail(`“${t.v}” is in an unexpected place.`);
    }

    if (!tokens.length) fail('Type an equation first.');
    const tree = expr();
    if (i < tokens.length) fail(`“${tokens[i].v}” is in an unexpected place.`);
    return tree;
  }

  function varsIn(n, out = new Set()) {
    if (n.t === 'var') out.add(n.name);
    if (n.a) varsIn(n.a, out);
    if (n.b) varsIn(n.b, out);
    return out;
  }

  function constVal(n) {
    switch (n.t) {
      case 'num': return n.v;
      case 'neg': return -constVal(n.a);
      case 'add': return constVal(n.a) + constVal(n.b);
      case 'sub': return constVal(n.a) - constVal(n.b);
      case 'mul': return constVal(n.a) * constVal(n.b);
      case 'div': return constVal(n.a) / constVal(n.b);
      case 'pow': return Math.pow(constVal(n.a), constVal(n.b));
      default: return NaN;
    }
  }

  /** n as c·x + d, or null when it isn't linear in x. */
  function linear(n) {
    if (!varsIn(n).size) return { c: 0, d: constVal(n) };
    switch (n.t) {
      case 'var': return { c: 1, d: 0 };
      case 'neg': { const l = linear(n.a); return l && { c: -l.c, d: -l.d }; }
      case 'add':
      case 'sub': {
        const p = linear(n.a), q = linear(n.b);
        if (!p || !q) return null;
        const s = n.t === 'add' ? 1 : -1;
        return { c: p.c + s * q.c, d: p.d + s * q.d };
      }
      case 'mul': {
        const p = linear(n.a), q = linear(n.b);
        if (!p || !q || (p.c && q.c)) return null;
        return p.c ? { c: p.c * q.d, d: p.d * q.d } : { c: q.c * p.d, d: q.d * p.d };
      }
      case 'div': {
        const p = linear(n.a);
        if (!p || varsIn(n.b).size) return null;
        const q = constVal(n.b);
        return { c: p.c / q, d: p.d / q };
      }
      default: return null;
    }
  }

  /**
   * "d = 120 + 40(t − 2)" → { rate: 40, b: 40 }, meaning y = rate·x + b.
   * vx and vy are the letters of the form: the equation has to be solved for
   * vy, or the line on the graph would not be the one that was typed.
   * mx: was the x part typed first (y = 2x + 1)? Then it is shown that way.
   */
  function parseLinearEq(text, vx, vy) {
    const eg = `like ${vy} = 5 + 2${vx}`;
    const parts = text.split('=');
    if (parts.length > 2) fail('Use only one = sign.');
    if (parts.length === 2) {
      const lhs = parts[0].replace(/\s+/g, '');
      const fn = lhs.match(/^[A-Za-z]\(([A-Za-z])\)$/);            // f(x) = …
      if (fn ? lc(fn[1]) !== lc(vx) : lc(lhs) !== lc(vy)) fail(`Start with “${vy} =”, ${eg}.`);
    }
    const tree = parseTree(tokenize(parts[parts.length - 1]));
    const names = [...varsIn(tree)];
    if (names.some((n) => lc(n) === lc(vy)) && lc(vx) !== lc(vy)) fail(`Keep ${vy} on the left side only, ${eg}.`);
    if (names.length > 1) fail(`Use one letter for the input (${names.join(' or ')}?) and numbers for everything else.`);
    if (names.length && lc(names[0]) !== lc(vx)) fail(`Use ${vx}, not ${names[0]}, ${eg}.`);
    const l = linear(tree);
    if (!l || !Number.isFinite(l.c) || !Number.isFinite(l.d)) {
      fail(`That isn’t a line. Write a number plus a number times ${vx}, ${eg}.`);
    }
    const sum = tree.t === 'add' || tree.t === 'sub';
    return { rate: l.c, b: l.d, mx: sum && varsIn(tree.a).size > 0 && !varsIn(tree.b).size };
  }

  /** The right side of a line, from its parts already written out: x part first when it was typed that way. */
  function lineText(o, start, rt) {
    if (o.start === 0) return (o.rate < 0 ? '−' : '') + rt;
    if (o.mx && near(o.x0, 0)) return `${o.rate < 0 ? '−' : ''}${rt} ${o.start < 0 ? '−' : '+'} ${start.replace('−', '')}`;
    return `${start} ${o.rate < 0 ? '−' : '+'} ${rt}`;
  }

  /** A line as text for a card's equation field: d = 120 + 40(t − 2). */
  function eqPlain(o, vx, vy, money) {
    const n = (v) => numPlain(v, money);
    const xs = near(o.x0, 0) ? vx : `(${vx} ${o.x0 > 0 ? '−' : '+'} ${minus(plain(Math.abs(o.x0)))})`;
    if (o.rate === 0) return `${vy} = ${n(o.start)}`;
    const r = Math.abs(o.rate);
    return `${vy} = ${lineText(o, n(o.start), (near(r, 1) ? '' : n(r)) + xs)}`;
  }

  /* ------------------------------------------------------------------
     5. Function cards (the set-up form)
     ------------------------------------------------------------------ */

  const cards = () => [...fnList.querySelectorAll('.fn-card')];
  const q = (card, sel) => card.querySelector(sel);
  const cardColor = (card) => Number((q(card, '.fn-color input:checked') || {}).value) || COLORS[0].n;

  function setCardMsg(card, text, kind) {
    const p = q(card, '.fn-msg');
    p.textContent = text;
    p.className = 'fn-msg fld-wide' + (kind ? ` is-${kind}` : '');
  }

  /** Add a function card; o can give name, color, dom, start, rate and cont. */
  function addCard(o = {}) {
    if (cards().length >= MAX_FNS) return null;
    const id = ++fnSeq;
    const used = cards().map(cardColor);
    const color = o.color || (COLORS.find((c) => !used.includes(c.n)) || COLORS[0]).n;
    const card = document.createElement('div');
    card.className = 'fn-card';
    card.setAttribute('role', 'group');
    card.setAttribute('aria-labelledby', `fnName${id}`);
    card.innerHTML = `
      <div class="fn-top">
        <span class="fn-dot" aria-hidden="true"></span>
        <label class="sr-only" for="fnName${id}">Name of this function</label>
        <input type="text" id="fnName${id}" class="form-control fn-name" maxlength="40" autocomplete="off">
        <button type="button" class="fn-remove" title="Remove this function">✕</button>
      </div>
      <div class="fn-colors" role="radiogroup" aria-label="Color">
        ${COLORS.map((c) => `<label class="fn-color" style="--sw:${colorVar(c.n)}" title="${c.name}"><input type="radio" name="fnColor${id}" value="${c.n}"><span class="sr-only">${c.name}</span></label>`).join('')}
      </div>
      <label class="check fn-cont"><input type="checkbox" class="fn-cont-in">Starts where the one before ends</label>
      <div class="fn-fields">
        <div class="fld fld-wide">
          <label class="fld-label" for="fnDom${id}">Interval: where it starts and stops</label>
          <div class="fn-dom-row">
            <input type="text" id="fnDom${id}" class="form-control fn-dom" spellcheck="false" autocomplete="off" placeholder="e.g. [0, 2] or [0, ∞)">
            <button type="button" class="btn btn-ghost fn-inf" aria-label="Type ∞ (infinity)" title="Type ∞ (or type inf)">∞</button>
          </div>
          <p class="fn-dom-note" aria-live="polite"></p>
        </div>
        <label class="fld"><span class="fld-label fn-start-label"></span>
          <input type="text" inputmode="decimal" class="form-control fn-start" autocomplete="off"></label>
        <label class="fld"><span class="fld-label fn-rate-label"></span>
          <input type="text" inputmode="decimal" class="form-control fn-rate" autocomplete="off"></label>
        <label class="fld fld-wide"><span class="fld-label">Equation <span class="fld-opt">(or type one to fill in the two boxes above)</span></span>
          <input type="text" class="form-control fn-eq" spellcheck="false" autocomplete="off"></label>
        <p class="fn-msg fld-wide" role="status"></p>
      </div>`;
    fnList.appendChild(card);
    q(card, `.fn-color input[value="${color}"]`).checked = true;
    q(card, '.fn-name').value = o.name || '';
    card.dataset.autoName = o.name ? '' : '1';
    q(card, '.fn-dom').value = o.dom != null ? o.dom : SITS[sitSel.value].dom;
    card.dataset.autoDom = o.dom != null ? '' : '1';
    q(card, '.fn-start').value = o.start != null ? String(o.start) : '';
    q(card, '.fn-rate').value = o.rate != null ? String(o.rate) : '';
    q(card, '.fn-cont-in').checked = !!o.cont;
    card.dataset.eqText = '';
    card.dataset.mx = o.mx ? '1' : '';
    refreshCards();
    return card;
  }

  /** What a card says now, without complaining about anything (for the live hints). */
  function liveCard(card, prev) {
    let dom = null;
    let domErr = '';
    try { dom = parseInterval(q(card, '.fn-dom').value); } catch (e) { domErr = e.message; }
    const x0 = dom && Number.isFinite(dom.lo) ? dom.lo : 0;
    const cont = !!prev && q(card, '.fn-cont-in').checked;
    const rate = parseNum(q(card, '.fn-rate').value);
    let start;
    if (cont) {
      start = prev.dom && Number.isFinite(prev.dom.hi) && Number.isFinite(prev.start) && Number.isFinite(prev.rate)
        ? prev.start + prev.rate * (prev.dom.hi - prev.x0) : NaN;
    } else {
      start = parseNum(q(card, '.fn-start').value);
    }
    return { dom, domErr, x0, cont, start, rate };
  }

  /** Bring every card up to date: names, labels, linked starts, interval hints, equations. */
  function refreshCards() {
    const w = formWords();
    const money = isMoneyU(w.yUnits);
    const list = cards();
    let prev = null;
    list.forEach((card, i) => {
      card.style.setProperty('--fc', colorVar(cardColor(card)));
      if (card.dataset.autoName === '1') q(card, '.fn-name').value = `${w.S.noun} ${i + 1}`;
      const name = q(card, '.fn-name').value.trim() || `${w.S.noun} ${i + 1}`;
      const rm = q(card, '.fn-remove');
      rm.disabled = list.length === 1;
      rm.setAttribute('aria-label', `Remove ${name}`);
      q(card, '.fn-cont').hidden = i === 0;
      if (i === 0) q(card, '.fn-cont-in').checked = false;
      q(card, '.fn-start-label').textContent = w.startLabel;
      q(card, '.fn-rate-label').textContent = w.rateLabel;

      const st = liveCard(card, prev);
      const startIn = q(card, '.fn-start');
      startIn.disabled = st.cont;
      startIn.placeholder = st.cont ? 'where the one before ends' : 'e.g. 0';
      if (st.cont) startIn.value = Number.isFinite(st.start) ? numPlain(st.start, money) : '';

      const note = q(card, '.fn-dom-note');
      const domText = q(card, '.fn-dom').value.trim();
      note.classList.toggle('is-error', !st.dom);
      note.innerHTML = st.dom
        ? (domText ? `Means ${ineqHTML(st.dom, w.vx)}` : `Empty: ${ineqHTML(st.dom, w.vx)}`)
        : esc(st.domErr);

      const eqIn = q(card, '.fn-eq');
      eqIn.placeholder = `e.g. ${w.vy} = 5 + 2${w.vx}`;
      if (document.activeElement !== eqIn) {
        if (st.dom && Number.isFinite(st.start) && Number.isFinite(st.rate)) {
          eqIn.value = eqPlain({ start: st.start, rate: st.rate, x0: st.x0, mx: card.dataset.mx === '1' }, w.vx, w.vy, money);
          card.dataset.eqText = eqIn.value;
          eqIn.removeAttribute('aria-invalid');
        } else if (eqIn.value === card.dataset.eqText) {
          eqIn.value = '';
          card.dataset.eqText = '';
        }
      }
      prev = st;
    });
    addFnBtn.disabled = list.length >= MAX_FNS;
    $('formula').innerHTML = `${esc(w.yName)} = ${esc(lc(w.startBase))} + ${esc(lc(w.rateBase))} × ${esc(lc(w.xName))}`;
  }

  /** Read a card's equation into its start and rate. Returns false when it can't. */
  function fillCardFromEq(card) {
    const eqIn = q(card, '.fn-eq');
    const text = eqIn.value.trim();
    if (!text) return true;
    try {
      const w = formWords();
      const r = parseLinearEq(text, w.vx, w.vy);
      const money = isMoneyU(w.yUnits);
      let dom = null;
      try { dom = parseInterval(q(card, '.fn-dom').value); } catch (e) { /* the interval gets its own message */ }
      const x0 = dom && Number.isFinite(dom.lo) ? dom.lo : 0;
      const cont = cards().indexOf(card) > 0 && q(card, '.fn-cont-in').checked;
      q(card, '.fn-rate').value = numPlain(r.rate, money);
      card.dataset.mx = r.mx ? '1' : '';
      let msg;
      if (cont) {
        msg = `The ${lc(w.rateBase)} is filled in. The start comes from where the one before ends.`;
      } else {
        const start = r.rate * x0 + r.b;
        q(card, '.fn-start').value = numPlain(start, money);
        msg = `The ${lc(w.startBase)} and the ${lc(w.rateBase)} are filled in.`;
        if (!near(x0, 0)) msg += ` The start is the value at ${w.vx} = ${endText(x0)}, where the interval starts.`;
      }
      eqIn.removeAttribute('aria-invalid');
      card.dataset.eqText = text;
      setCardMsg(card, msg, 'ok');
      refreshCards();
      setPending(true);
      return true;
    } catch (e) {
      eqIn.setAttribute('aria-invalid', 'true');
      setCardMsg(card, e.message, 'error');
      return false;
    }
  }

  /** "Starts where the one before ends" was ticked: begin the interval where the one before ends. */
  function linkCard(card) {
    const list = cards();
    const i = list.indexOf(card);
    if (i < 1 || !q(card, '.fn-cont-in').checked) return;
    card.dataset.autoDom = '';
    let pd = null;
    try { pd = parseInterval(q(list[i - 1], '.fn-dom').value); } catch (e) { /* message below */ }
    if (!pd || !Number.isFinite(pd.hi)) {
      setCardMsg(card, 'The one before never ends. Give it an interval with an end first, like [0, 2].', 'error');
      return;
    }
    let cur = null;
    try { cur = parseInterval(q(card, '.fn-dom').value); } catch (e) { /* replaced below */ }
    const keep = cur && cur.hi > pd.hi;
    q(card, '.fn-dom').value = intervalText({ lo: pd.hi, hi: keep ? cur.hi : Infinity, loC: !pd.hiC, hiC: keep ? cur.hiC : false });
    setCardMsg(card, '');
  }

  function removeCard(card) {
    const list = cards();
    if (list.length < 2) return;
    const i = list.indexOf(card);
    card.remove();
    refreshCards();
    setPending(true);
    const left = cards();
    q(left[Math.min(i, left.length - 1)], '.fn-name').focus();
  }

  /** The ∞ button: type ∞ where the cursor is in the interval. */
  function typeInfinity(card) {
    const inp = q(card, '.fn-dom');
    const a = inp.selectionStart ?? inp.value.length;
    const b = inp.selectionEnd ?? a;
    inp.value = inp.value.slice(0, a) + '∞' + inp.value.slice(b);
    inp.focus();
    inp.setSelectionRange(a + 1, a + 1);
    card.dataset.autoDom = '';
    refreshCards();
    setPending(true);
  }

  fnList.addEventListener('input', (e) => {
    const card = e.target.closest('.fn-card');
    if (!card) return;
    const t = e.target;
    if (t.classList.contains('fn-name')) card.dataset.autoName = '';
    if (t.classList.contains('fn-dom')) card.dataset.autoDom = '';
    setCardMsg(card, '');      // an old message no longer fits
    if (t.classList.contains('fn-eq')) return;
    refreshCards();
  });

  fnList.addEventListener('change', (e) => {
    const card = e.target.closest('.fn-card');
    if (!card) return;
    const t = e.target;
    if (t.classList.contains('fn-eq')) {
      if (t.value.trim() && t.value.trim() !== card.dataset.eqText) fillCardFromEq(card);
      return;
    }
    if (t.classList.contains('fn-cont-in')) linkCard(card);
    if (t.classList.contains('fn-name') && !t.value.trim()) card.dataset.autoName = '1';
    refreshCards();
  });

  fnList.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && e.target.classList.contains('fn-eq')) {
      e.preventDefault();     // Enter fills in the boxes instead of graphing
      fillCardFromEq(e.target.closest('.fn-card'));
    }
  });

  fnList.addEventListener('click', (e) => {
    const card = e.target.closest('.fn-card');
    if (!card) return;
    if (e.target.closest('.fn-remove')) removeCard(card);
    else if (e.target.closest('.fn-inf')) typeInfinity(card);
  });

  addFnBtn.addEventListener('click', () => {
    const card = addCard();
    if (!card) return;
    setPending(true);
    const name = q(card, '.fn-name');
    name.focus();
    name.select();
  });

  /* the situation fills in the names, letters and units (all still editable) */
  sitSel.addEventListener('change', () => {
    const S = SITS[sitSel.value];
    [axisIn.xName.value, axisIn.xLetter.value, axisIn.xUnits.value] = S.x;
    [axisIn.yName.value, axisIn.yLetter.value, axisIn.yUnits.value] = S.y;
    cards().forEach((card) => { if (card.dataset.autoDom === '1') q(card, '.fn-dom').value = S.dom; });
    refreshCards();
    if (!state.model) render();   // the empty graph shows the new axis names right away
  });

  Object.values(axisIn).forEach((inp) => inp.addEventListener('input', () => {
    refreshCards();
    if (!state.model) render();
  }));

  /* ------------------------------------------------------------------
     6. The model
     ------------------------------------------------------------------ */

  /** y on function f (its own formula, even outside its interval). */
  const fv = (f, x) => f.start + f.rate * (x - f.x0);

  function need(id, test, msg) {
    const v = parseNum($(id).value);
    if (!Number.isFinite(v) || !test(v)) fail(msg, $(id));
    return v;
  }

  /** How many decimals the first rows of f really need (up to the chosen number), so 5.5 isn't written 5.50. */
  function decimalsOf(f, m) {
    let d = 0;
    for (let k = 0; k <= 20; k++) {
      const y = fv(f, m.table.from + k * m.table.step);
      while (d < m.dec && !near(roundTo(y, d), y)) d++;
    }
    return d;
  }

  function readCard(card, i, prev, w) {
    const name = q(card, '.fn-name').value.trim() || `${w.S.noun} ${i + 1}`;
    const domIn = q(card, '.fn-dom');
    let dom;
    try { dom = parseInterval(domIn.value); } catch (e) { fail(`${name}: ${e.message}`, domIn); }
    const cont = i > 0 && q(card, '.fn-cont-in').checked;
    const f = { i, name, card, color: cardColor(card), cont, mx: card.dataset.mx === '1', lo: dom.lo, hi: dom.hi, loC: dom.loC, hiC: dom.hiC };
    f.x0 = Number.isFinite(f.lo) ? f.lo : 0;
    if (cont) {
      if (!Number.isFinite(prev.hi)) {
        fail(`${name} starts where ${prev.name} ends, but ${prev.name} never ends. Give ${prev.name} an interval with an end, like [0, 2].`, q(prev.card, '.fn-dom'));
      }
      if (!near(f.lo, prev.hi)) {
        fail(`${name} starts where ${prev.name} ends, so its interval has to start at ${endText(prev.hi)}, like ${prev.hiC ? '(' : '['}${endText(prev.hi)}, …].`, domIn);
      }
      if (!prev.hiC && !f.loC) {
        fail(`Both intervals leave out ${prev.vx} = ${endText(prev.hi)}, so there is a hole there. Close one end: start ${name} with “[”.`, domIn);
      }
      f.start = fv(prev, prev.hi);
    } else {
      const startIn = q(card, '.fn-start');
      f.start = parseNum(startIn.value);
      if (!Number.isFinite(f.start)) fail(`Type the ${lc(w.startBase)} for ${name} (0 is fine).`, startIn);
    }
    const rateIn = q(card, '.fn-rate');
    f.rate = parseNum(rateIn.value);
    if (!Number.isFinite(f.rate)) fail(`Type the ${lc(w.rateBase)} for ${name}.`, rateIn);
    f.vx = w.vx;
    return f;
  }

  /** The form as functions, grouped into chains of linked parts. */
  function readForm() {
    const letter = (inp, what) => {
      const s = inp.value.trim();
      if (!/^[A-Za-z]$/.test(s)) fail(`Use one letter for ${what}, like ${inp === axisIn.xLetter ? 't or x' : 'd or y'}.`, inp);
      return s;
    };
    letter(axisIn.xLetter, 'across (x)');
    letter(axisIn.yLetter, 'up (y)');
    if (axisIn.xLetter.value.trim() === axisIn.yLetter.value.trim()) fail('Use two different letters for across and up.', axisIn.yLetter);
    const w = formWords();
    const m = {
      sit: w.sit, w, S: w.S, vx: w.vx, vy: w.vy, xName: w.xName, yName: w.yName,
      xUnits: w.xUnits, yUnits: w.yUnits, money: isMoneyU(w.yUnits), funcs: [], chains: [],
    };
    cards().forEach((card, i) => {
      const f = readCard(card, i, m.funcs[i - 1], w);
      m.funcs.push(f);
      if (f.cont) { f.chain = m.chains.length - 1; m.chains[f.chain].push(f); }
      else { f.chain = m.chains.length; m.chains.push([f]); }
    });
    const from = need('tFrom', () => true, 'Type the first x to show.');
    const to = need('tTo', (v) => v > from, 'The last x to show has to be bigger than the first.');
    const step = need('tStep', (v) => v > 0, 'The table step has to be more than 0.');
    m.table = { from, to, step };
    m.dec = Number($('tDec').value);
    m.show = Math.max(...m.funcs.map((f) => decimalsOf(f, m)));
    return m;
  }

  /* Rows: row k is at x = from + k·step for any whole k, negative too, so
     the table never runs out. Rows are worked out when they are needed. */
  const xOfK = (k) => Number((state.model.table.from + k * state.model.table.step).toPrecision(12));
  const isRow = (p) => Number.isInteger(p.k);

  /** The row at x, or null when x falls between rows. */
  function kOfX(x) {
    const { from, step } = state.model.table;
    const k = Math.round((x - from) / step);
    return near(xOfK(k), x) ? k : null;
  }

  /** The rows inside window v: k from ka to kb (kb < ka when none are). */
  function visibleK(v = state.view) {
    const { from, step } = state.model.table;
    return [Math.ceil((v.xmin - from) / step - 1e-9), Math.floor((v.xmax - from) / step + 1e-9)];
  }

  /**
   * Where the rows begin on the left: the start (row 0), or the first row on
   * the graph once it is dragged left past the start. Nothing before it is
   * listed, and a row at or before the start shows its change only when the
   * row before it is on the graph.
   */
  const leftK = () => Math.min(0, visibleK()[0]);
  const changeShown = (k) => k > 0 || k - 1 >= leftK();

  /** The first and last rows with a value (infinite for a line that never stops): the table leaves out empty rows. */
  function rowLimits() {
    const { funcs, table: { from, step } } = state.model;
    const a = Math.ceil((Math.min(...funcs.map((f) => f.lo)) - from) / step - 1e-9);
    const b = Math.floor((Math.max(...funcs.map((f) => f.hi)) - from) / step + 1e-9);
    return a <= b ? [a, b] : [-Infinity, Infinity];
  }

  /* ---------- chains: which part of a chain gives y at x ---------- */

  const atEnd = (x, e) => Number.isFinite(e) && near(x, e);
  const inDom = (f, x) => (atEnd(x, f.lo) ? f.loC : x > f.lo) && (atEnd(x, f.hi) ? f.hiC : x < f.hi);
  const inClosure = (f, x) => (atEnd(x, f.lo) || x > f.lo) && (atEnd(x, f.hi) || x < f.hi);

  /** The part of chain c that holds x (or, leniently, the one that ends at an open end there). */
  function partAt(c, x, lenient) {
    const ch = state.model.chains[c];
    return ch.find((f) => inDom(f, x)) || (lenient && ch.find((f) => inClosure(f, x))) || null;
  }

  function chainY(c, x, lenient) {
    const f = partAt(c, x, lenient);
    return f ? fv(f, x) : NaN;
  }

  const yAt = (p) => chainY(p.c, p.x, true);
  const partOf = (p) => partAt(p.c, p.x, true);
  const rowPoint = (k, c) => ({ x: xOfK(k), k, c });

  const isMoney = () => state.model.money;

  /** A y value: money with its cents, whole numbers whole, and the same number of decimals for the rest. */
  function fy(v) {
    const m = state.model;
    const r = roundTo(v, m.dec);
    if (!Number.isFinite(v) || (r === 0 && v !== 0)) return fmt(v, m.dec);
    if (m.money) return fmt(r, m.dec, true);
    if (near(Math.round(v), v)) return fmt(Math.round(v), 0);
    return fmt(r, near(roundTo(v, m.show), v) ? m.show : m.dec, true);
  }

  const rounded = (v) => roundTo(v, state.model.dec);
  const eqSign = (v) => (near(rounded(v), v) ? '=' : '≈');

  /** A number in an equation: money keeps two decimals (3.50), else up to 6. */
  const fc = (v) => (isMoney() && near(roundTo(v, 2), v) ? fmt(v, 2, true) : fmt(v, 6));

  /** Chains of two or more parts with two ends: they get a whole-trip average. */
  function wholeChains() {
    const m = state.model;
    if (!m) return [];
    return m.chains.map((ch, c) => ({ ch, c }))
      .filter(({ ch }) => ch.length > 1 && Number.isFinite(ch[0].lo) && Number.isFinite(ch[ch.length - 1].hi));
  }

  /** The name over a chain's rows in the table. */
  function chainLabel(c) {
    const m = state.model;
    const ch = m.chains[c];
    if (m.chains.length === 1) return m.yName;
    if (ch.length === 1) return ch[0].name;
    return `${ch[0].name} + ${ch.length - 1} more`;
  }

  /* ------------------------------------------------------------------
     7. Typesetting
     ------------------------------------------------------------------ */

  const vi = (name) => `<i>${esc(name)}</i>`;
  const frac = (top, bottom) => `<span class="stacked"><span>${top}</span><span>${bottom}</span></span>`;
  const paren = (s) => (s.startsWith('−') ? `(${s})` : s);

  /** y = start + rate·(x − x0), or the x part first when it was typed that way. */
  function eqHTML(f) {
    const m = state.model;
    const X = vi(m.vx);
    if (f.rate === 0) return `${vi(m.vy)} = ${fc(f.start)}`;
    const xs = near(f.x0, 0) ? X : `(${X} ${f.x0 > 0 ? '−' : '+'} ${fmt(Math.abs(f.x0), 6)})`;
    const r = Math.abs(f.rate);
    return `${vi(m.vy)} = ${lineText(f, fc(f.start), (near(r, 1) ? '' : fc(r)) + xs)}`;
  }

  /** The same line as rate·x + b, when it was written from a start other than 0. */
  function slopeHTML(f) {
    if (near(f.x0, 0) || f.rate === 0) return '';
    const b = f.start - f.rate * f.x0;
    const r = Math.abs(f.rate);
    const mx = `${f.rate < 0 ? '−' : ''}${near(r, 1) ? '' : fc(r)}${vi(state.model.vx)}`;
    return `= ${near(b, 0) ? mx : `${mx} ${b < 0 ? '−' : '+'} ${fc(Math.abs(b))}`}`;
  }

  const rateText = (rate) => `${yu(fy(rate))} per ${xu(1)}`;

  const signOf = (v) => (near(roundTo(v, state.model.dec), v) ? '=' : '≈');

  /** A chain's whole-trip average: total change ÷ total time. */
  function wholeOf(ch) {
    const y1 = rounded(fv(ch[0], ch[0].lo));
    const y2 = rounded(fv(ch[ch.length - 1], ch[ch.length - 1].hi));
    const dx = ch[ch.length - 1].hi - ch[0].lo;
    return { dy: y2 - y1, dx, avg: (y2 - y1) / dx };
  }

  /** The work for the whole trip: total ÷ total, next to the plain average of the rates. */
  function wholeWorkHTML() {
    const m = state.model;
    const many = wholeChains().length > 1;
    return wholeChains().map(({ ch, c }) => {
      const { dy, dx, avg } = wholeOf(ch);
      const mean = ch.reduce((s, f) => s + f.rate, 0) / ch.length;
      const len = (f) => f.hi - f.lo;
      const sameLength = ch.every((f) => near(len(f), len(ch[0])));
      const most = Math.max(...ch.map(len));
      const longest = ch.filter((f) => near(len(f), most));
      let note = '';
      if (near(roundTo(avg, m.dec), roundTo(mean, m.dec))) {
        if (sameLength) note = 'The same, because each part lasted equally long.';
      } else if (!sameLength) {
        note = longest.length === 1
          ? `Not the same: ${longest[0].name} lasted longest, so its ${m.w.rateNoun} counts the most.`
          : `Not the same: each ${m.w.rateNoun} counts for as long as it lasted.`;
      }
      return `<div class="whole-work"><span class="w-lab">${many ? `${esc(chainLabel(c))}: t` : 'T'}otal ${esc(lc(m.yName))} ÷ total ${esc(lc(m.xName))}</span>`
        + `<p class="w-line">${piece(`${esc(yu(fy(dy)))} ÷ ${esc(fmtX(dx))} ${esc(xu(dx))}`)} ${piece(`${signOf(avg)} <b class="w-result">${esc(rateText(avg))}</b>`)}</p>`
        + `<span class="w-lab">Average of the ${ch.length} ${esc(m.w.ratesNoun)}</span>`
        + `<p class="w-line">${piece(`(${ch.map((f) => paren(fc(f.rate))).join(' + ')}) ÷ ${ch.length}`)} ${piece(`${signOf(mean)} ${esc(rateText(mean))}`)}</p>`
        + (note ? `<p class="w-note">${esc(note)}</p>` : '') + '</div>';
    }).join('');
  }

  /** Beside the graph: each function with its equation. Its interval is named only where it stops. */
  function renderEquationBar() {
    const m = state.model;
    if (!m) { eqDisplay.innerHTML = ''; return; }
    const one = m.funcs.length === 1;
    const rates = m.funcs.length <= 2 && m.chains.length === m.funcs.length;   // linked parts already say their rate in the picture
    eqDisplay.innerHTML = `<ul class="fn-chips${one ? ' is-one' : ''}">${m.funcs.map((f) => {
      const stops = Number.isFinite(f.lo) && Number.isFinite(f.hi);
      const more = [slopeHTML(f), rates ? esc(rateText(f.rate)) : '', stops ? `on ${esc(intervalText(f))}` : ''].filter(Boolean);
      return `<li class="fn-chip" style="--fc:${colorVar(f.color)}"><span class="fn-chip-name">${esc(f.name)}</span>`
        + `<span class="fn-chip-eq math">${eqHTML(f)}</span>`
        + (more.length ? `<span class="fn-chip-more">${more.map(piece).join(' ')}</span>` : '') + '</li>';
    }).join('')}</ul>`;
  }

  /* ---------- the form ---------- */

  function setPending(on) { pendingNote.hidden = !on || !state.model; }

  function clearFieldErrors() {
    form.querySelectorAll('[aria-invalid="true"]').forEach((el) => { if (!el.classList.contains('fn-eq')) el.removeAttribute('aria-invalid'); });
    formMsg.textContent = '';
  }

  /** Graph it: read the form, draw it, scroll back up to the graph. */
  function submit() {
    if (form.contains(document.activeElement)) document.activeElement.blur();   // a box still being typed in is read now
    for (const card of cards()) {
      const eqIn = q(card, '.fn-eq');
      if (eqIn.value.trim() && eqIn.value.trim() !== card.dataset.eqText && !fillCardFromEq(card)) {
        eqIn.focus();
        return;
      }
    }
    clearFieldErrors();
    let m;
    try {
      m = readForm();
    } catch (e) {
      formMsg.textContent = e.message;
      if (e.field) { e.field.setAttribute('aria-invalid', 'true'); e.field.focus(); }
      return;
    }
    remember();
    state.animate = !reduceMotion;
    graph(m);
    window.scrollTo({ top: 0, behavior: reduceMotion ? 'auto' : 'smooth' });
  }

  /** Draw model m (null: the empty graph) in its first view. */
  function graph(m) {
    stopPlay();
    state.sel = null;
    state.hot = null;
    closeWork();
    clearArcs();
    state.model = m;
    state.graphed = m ? formNow() : null;
    if (!m) state.showWhole = false;
    refreshCards();
    setPending(false);
    renderEquationBar();
    startBox.hidden = !!m;
    pairsScroll.hidden = !m;
    tableK = null;
    pairsEl.innerHTML = '';
    $('wholeWrap').hidden = !wholeChains().length;   // only for linked parts with two ends
    wholeBox.checked = state.showWhole = state.showWhole && wholeChains().length > 0;
    if (m) {
      $('wholeLabel').textContent = m.S.wholeCheck;
      pairsEl.style.setProperty('--cols', String(1 + 2 * m.chains.length));
      state.homeView = homeView(m);
    } else {
      state.homeView = { ...DEFAULT_VIEW };
    }
    state.view = { ...state.homeView };
    fitPanel();
    if (!setView(state.homeView)) { state.homeView = { ...DEFAULT_VIEW }; setView(state.homeView); }
    render();
    if (state.showWhole) { addWholeArcs(); render(); }
    say();
  }

  /* pressing Graph it must not take the cursor out of a box first: the box's
     message would move the button away from under the pointer */
  $('submitBtn').addEventListener('mousedown', (e) => e.preventDefault());

  form.addEventListener('submit', (e) => { e.preventDefault(); submit(); });

  form.addEventListener('input', (e) => {
    if (!e.target.classList.contains('fn-eq')) setPending(true);
    if (e.target.getAttribute('aria-invalid') === 'true' && !e.target.classList.contains('fn-eq')) e.target.removeAttribute('aria-invalid');
  });
  form.addEventListener('change', (e) => { if (!e.target.classList.contains('fn-eq')) setPending(true); });

  /* ------------------------------------------------------------------
     8. The graph
     ------------------------------------------------------------------ */

  function el(tag, attrs, parent, text) {
    const node = document.createElementNS(SVG_NS, tag);
    for (const [k, v] of Object.entries(attrs || {})) node.setAttribute(k, v);
    if (text != null) node.textContent = text;
    if (parent) parent.appendChild(node);
    return node;
  }

  /** A 1, 2 or 5 × 10ⁿ step that cuts range into about target boxes. */
  function niceStep(range, target) {
    const raw = range / Math.max(1, target);
    const mag = 10 ** Math.floor(Math.log10(raw));
    const n = raw / mag;
    return (n < 1.5 ? 1 : n < 3.5 ? 2 : n < 7.5 ? 5 : 10) * mag;
  }

  const stepDecimals = (step) => Math.max(0, Math.ceil(-Math.log10(step) - 1e-9));

  function tickText(v, step, big) {
    if (Math.abs(v) < step * 1e-6) return '0';
    return big ? sci(v, 3) : fmt(v, stepDecimals(step));
  }

  const fontSize = () => parseFloat(getComputedStyle(graphWrap).fontSize) || 20;

  let renderQueued = false;
  function requestRender() {
    if (renderQueued) return;
    renderQueued = true;
    requestAnimationFrame(() => { renderQueued = false; render(); });
  }

  /** The visible part of the line through two points, or null (Liang–Barsky). */
  function clipLine(x1, y1, x2, y2, v) {
    let t0 = 0, t1 = 1;
    const dx = x2 - x1, dy = y2 - y1;
    const checks = [[-dx, x1 - v.xmin], [dx, v.xmax - x1], [-dy, y1 - v.ymin], [dy, v.ymax - y1]];
    for (const [p, q2] of checks) {
      if (p === 0) { if (q2 < 0) return null; continue; }
      const t = q2 / p;
      if (p < 0) { if (t > t1) return null; if (t > t0) t0 = t; } else { if (t < t0) return null; if (t < t1) t1 = t; }
    }
    return [x1 + t0 * dx, y1 + t0 * dy, x1 + t1 * dx, y1 + t1 * dy];
  }

  /** An axis title: Time, t (hours). */
  function axisTitle(parent, attrs, name, letter, units) {
    const t = el('text', attrs, parent);
    if (lc(name) === lc(letter)) {
      el('tspan', { 'font-style': 'italic' }, t, name);
    } else {
      t.appendChild(document.createTextNode(name));
      t.appendChild(document.createTextNode(', '));
      el('tspan', { 'font-style': 'italic' }, t, letter);
    }
    if (units && lc(units) !== lc(name)) t.appendChild(document.createTextNode(` (${units})`));
    return t;
  }

  /* ---------- labels that keep clear of the lines and of each other ----------
     Boxes are [left, top, right, bottom] in pixels: the lines as short
     pieces, and every label already placed. */
  let lineBoxes = [];
  let labelBoxes = [];
  const overlap = (b, list) => list.reduce((s, o) => s
    + Math.max(0, Math.min(b[2], o[2]) - Math.max(b[0], o[0])) * Math.max(0, Math.min(b[3], o[3]) - Math.max(b[1], o[1])), 0);

  function noteLine(x1, y1, x2, y2) {
    const n = Math.min(300, Math.max(1, Math.ceil(Math.hypot(x2 - x1, y2 - y1) / 8)));
    for (let i = 0; i <= n; i++) {
      const x = x1 + ((x2 - x1) * i) / n, y = y1 + ((y2 - y1) * i) / n;
      lineBoxes.push([x - 4, y - 4, x + 4, y + 4]);
    }
  }

  const pen = document.createElement('canvas').getContext('2d');
  function textWidth(s, size) {
    pen.font = `700 ${size}px ${getComputedStyle(graphWrap).fontFamily}`;
    return pen.measureText(s).width;
  }

  /** "+2.25" beside a step, on the open side of its line; with several lines, on
      the other side when a line is in the way. A label with no room is left out. */
  function labelStep(s, both) {
    const { ml, mt, pw, ph, fs } = geom;
    const text = signed(fy(s.d), s.d);
    const w = textWidth(text, fs), h = fs * 0.8, gap = fs * 0.22;
    const mid = (clamp(s.Y1, mt, mt + ph) + clamp(s.Y2, mt, mt + ph)) / 2;
    const up = s.d > 0;
    const spots = [[s.X + gap, up ? Math.max(mid, s.Y2 + h / 2 + gap) : Math.min(mid, s.Y2 - h / 2 - gap)]];
    if (both) spots.push([s.X - gap - w, up ? s.Y2 - h / 2 - gap : s.Y2 + h / 2 + gap]);
    for (const [x, cy] of spots) {
      const box = [x, cy - h / 2, x + w, cy + h / 2];
      if (box[0] < ml || box[2] > ml + pw || box[1] < mt || box[3] > mt + ph) continue;
      if (overlap(box, lineBoxes) > w * h * 0.03) continue;
      if (overlap([box[0] - gap, box[1], box[2] + gap, box[3]], labelBoxes) > 0) continue;
      labelBoxes.push(box);
      el('text', {
        class: 'step-label halo', style: `--fc:${s.color}`, x, y: cy, 'font-size': fs, 'dominant-baseline': 'central',
      }, scene, text);
      return;
    }
  }

  let animStart = 0;

  function render() {
    const W = graphWrap.clientWidth;
    const H = graphWrap.clientHeight;
    if (!W || !H) return;
    const m = state.model;
    const v = state.view;
    const xr = v.xmax - v.xmin;
    const yr = v.ymax - v.ymin;

    const fs = fontSize();
    const u = clamp(fs / 33, 1, 1.4);
    svg.style.setProperty('--u', `${u}px`);
    svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
    const tickFs = fs;
    const titleFs = fs;
    const charW = tickFs * 0.62;

    /* margins: the y labels set the left margin, so pick the y step first */
    const mt = fs * 0.8;
    const mb = tickFs * 1.35 + titleFs * 1.3;
    const mr = fs * 1.2;
    let ph = H - mt - mb;
    const yStep = niceStep(yr, clamp(Math.floor(ph / (fs * 1.6)), 2, 10));
    const bigY = Math.max(Math.abs(v.ymin), Math.abs(v.ymax)) >= 1e7;
    const yTicks = [];
    for (let k = Math.ceil(v.ymin / yStep - 1e-9); k * yStep <= v.ymax + yStep * 1e-9; k++) yTicks.push(k * yStep);
    const yLabelW = Math.max(1, ...yTicks.map((t) => tickText(t, yStep, bigY).length)) * charW;
    const ml = yLabelW + tickFs * 0.6 + titleFs * 1.3;
    const pw = W - ml - mr;
    ph = H - mt - mb;
    scene.replaceChildren();
    if (pw < 40 || ph < 40) { geom = null; return; }

    const xStep = niceStep(xr, clamp(Math.floor(pw / (fs * 2.4)), 2, 10));
    const bigX = Math.max(Math.abs(v.xmin), Math.abs(v.xmax)) >= 1e7;
    const xTicks = [];
    for (let k = Math.ceil(v.xmin / xStep - 1e-9); k * xStep <= v.xmax + xStep * 1e-9; k++) xTicks.push(k * xStep);

    const sx = (x) => ml + ((x - v.xmin) / xr) * pw;
    const sy = (y) => mt + ph - ((y - v.ymin) / yr) * ph;
    geom = { W, H, ml, mt, pw, ph, fs, sx, sy, xStep, yStep };

    const defs = el('defs', {}, scene);
    const clip = el('clipPath', { id: 'lfClip' }, defs);
    el('rect', { x: ml, y: mt, width: pw, height: ph }, clip);

    /* grid: one line per box */
    const grid = el('g', {}, scene);
    xTicks.forEach((t) => el('line', { class: 'grid-line', x1: sx(t), y1: mt, x2: sx(t), y2: mt + ph }, grid));
    yTicks.forEach((t) => el('line', { class: 'grid-line', x1: ml, y1: sy(t), x2: ml + pw, y2: sy(t) }, grid));
    el('rect', { class: 'frame-line', x: ml, y: mt, width: pw, height: ph }, scene);
    if (v.xmin <= 0 && v.xmax >= 0) el('line', { class: 'axis-line', x1: sx(0), y1: mt, x2: sx(0), y2: mt + ph }, scene);
    if (v.ymin <= 0 && v.ymax >= 0) el('line', { class: 'axis-line', x1: ml, y1: sy(0), x2: ml + pw, y2: sy(0) }, scene);

    /* numbers on the axes: every box when they fit, else every 2nd or 5th */
    const xLabelW = Math.max(1, ...xTicks.map((t) => tickText(t, xStep, bigX).length)) * charW + fs * 0.7;
    const xEvery = [1, 2, 5, 10].find((n) => n * (pw / xr) * xStep >= xLabelW) || 10;
    const yEvery = [1, 2, 5, 10].find((n) => n * (ph / yr) * yStep >= tickFs * 1.25) || 10;
    xTicks.forEach((t) => {
      if (Math.round(t / xStep) % xEvery) return;
      el('text', {
        class: 'tick-label', x: sx(t), y: mt + ph + tickFs * 0.4, 'font-size': tickFs,
        'text-anchor': 'middle', 'dominant-baseline': 'hanging',
      }, scene, tickText(t, xStep, bigX));
    });
    yTicks.forEach((t) => {
      if (Math.round(t / yStep) % yEvery) return;
      el('text', {
        class: 'tick-label', x: ml - tickFs * 0.45, y: sy(t), 'font-size': tickFs,
        'text-anchor': 'end', 'dominant-baseline': 'central',
      }, scene, tickText(t, yStep, bigY));
    });

    /* axis titles */
    const w = m ? m.w : formWords();
    axisTitle(scene, {
      class: 'axis-title', x: ml + pw / 2, y: H - titleFs * 0.65, 'font-size': titleFs,
      'text-anchor': 'middle', 'dominant-baseline': 'central',
    }, w.xName, w.vx, w.xUnits);
    const ty = mt + ph / 2;
    axisTitle(scene, {
      class: 'axis-title', x: titleFs * 0.65, y: ty, 'font-size': titleFs,
      'text-anchor': 'middle', 'dominant-baseline': 'central', transform: `rotate(-90 ${titleFs * 0.65} ${ty})`,
    }, w.yName, w.vy, w.yUnits);

    boxSize.innerHTML = `Each box: <b>${tickText(xStep, xStep, bigX)}</b> across, <b>${tickText(yStep, yStep, bigY)}</b> up`;
    winLabels[0].innerHTML = vi(w.vx);
    winLabels[1].innerHTML = vi(w.vy);

    lineBoxes = [];
    labelBoxes = [];
    if (m) {
      const plot = el('g', { 'clip-path': 'url(#lfClip)' }, scene);
      const lo = mt - 4 * ph;
      const hi = mt + 5 * ph;
      const pyOf = (y) => clamp(sy(y), lo, hi);
      const ev = { xmin: v.xmin - xr * 0.1, xmax: v.xmax + xr * 0.1, ymin: v.ymin - yr * 0.1, ymax: v.ymax + yr * 0.1 };
      if (state.animate) { animStart = performance.now(); state.animate = false; }
      const since = performance.now() - animStart;

      /* each function: its line, over its interval only */
      for (const f of m.funcs) {
        const xa = Math.max(f.lo, ev.xmin);
        const xb = Math.min(f.hi, ev.xmax);
        if (!(xa < xb)) continue;
        const seg = clipLine(xa, fv(f, xa), xb, fv(f, xb), ev);
        if (!seg) continue;
        const path = el('path', {
          class: 'fn-line', style: `--fc:${colorVar(f.color)}`,
          d: `M${sx(seg[0]).toFixed(1)},${sy(seg[1]).toFixed(1)}L${sx(seg[2]).toFixed(1)},${sy(seg[3]).toFixed(1)}`,
        }, plot);
        noteLine(sx(seg[0]), sy(seg[1]), sx(seg[2]), sy(seg[3]));
        if (since < 1000) {
          const len = path.getTotalLength();
          path.style.setProperty('--len', len);
          path.style.strokeDasharray = len;
          path.style.animationDelay = `${-since}ms`;
          path.classList.add('is-drawing');
        }
      }

      /* the change each step, for every row in view (rows never run out):
         a dashed run, then a rise up (or down) in the color of the part */
      const { step } = m.table;
      const stepPx = (pw / xr) * step;
      const [ka, kb] = visibleK();
      const steps = [];
      if (state.showSteps && stepPx >= 6) {
        m.chains.forEach((ch, c) => {
          for (let k = ka; k <= kb + 1; k++) {
            if (!changeShown(k)) continue;
            const x = xOfK(k);
            const px = xOfK(k - 1);
            const f = partAt(c, x);
            const y = f ? fv(f, x) : NaN;
            const py = chainY(c, px);
            if (!Number.isFinite(y) || !Number.isFinite(py)) continue;
            const g = el('g', { style: `--fc:${colorVar(f.color)}` }, plot);
            el('line', { class: 'step-run', x1: sx(px), y1: pyOf(py), x2: sx(x), y2: pyOf(py) }, g);
            el('line', { class: 'step-rise', x1: sx(x), y1: pyOf(py), x2: sx(x), y2: pyOf(y) }, g);
            lineBoxes.push([sx(x) - 3, Math.min(pyOf(py), pyOf(y)), sx(x) + 3, Math.max(pyOf(py), pyOf(y))]);
            steps.push({ X: sx(x), Y1: pyOf(py), Y2: pyOf(y), d: y - py, color: colorVar(f.color) });
          }
        });
      }

      /* the rows' points, when they don't crowd each other */
      if (stepPx >= fs * 0.7) {
        m.chains.forEach((ch, c) => {
          for (let k = ka; k <= kb; k++) {
            const x = xOfK(k);
            const f = partAt(c, x);
            if (f) el('circle', { class: 'pt-mark', style: `--fc:${colorVar(f.color)}`, cx: sx(x), cy: pyOf(fv(f, x)), r: fs * 0.22 }, plot);
          }
        });
      }

      /* where each function starts and stops: a filled dot for [ ], an open ring for ( ) */
      const ends = [];
      for (const f of m.funcs) {
        if (Number.isFinite(f.lo)) ends.push({ x: f.lo, y: fv(f, f.lo), closed: f.loC, f });
        if (Number.isFinite(f.hi)) ends.push({ x: f.hi, y: fv(f, f.hi), closed: f.hiC, f });
      }
      ends.sort((a, b) => a.closed - b.closed);   // rings first, so a closed end on the same spot covers them
      for (const e of ends) {
        el('circle', {
          class: e.closed ? 'end-dot' : 'end-ring', style: `--fc:${colorVar(e.f.color)}`,
          cx: sx(e.x), cy: pyOf(e.y), r: fs * 0.32,
        }, plot);
      }
      if (steps.length <= 80) steps.forEach((s) => labelStep(s, m.chains.length > 1));

      drawArcs();

      if (state.sel) {
        el('circle', { class: 'sel-ring', cx: sx(state.sel.x), cy: pyOf(yAt(state.sel)), r: fs * 0.6 }, plot);
      }

      svg.setAttribute('aria-label', `Graph of ${m.funcs.map((f) => `${f.name}: ${eqPlain(f, m.vx, m.vy, m.money)} on ${intervalText(f)}`).join('; ')}. `
        + `${m.vx} from ${fmt(v.xmin, 4)} to ${fmt(v.xmax, 4)}, ${m.vy} from ${fmt(v.ymin, 4)} to ${fmt(v.ymax, 4)}`);
    } else {
      svg.setAttribute('aria-label', `Empty graph, x from ${fmt(v.xmin, 4)} to ${fmt(v.xmax, 4)}, y from ${fmt(v.ymin, 4)} to ${fmt(v.ymax, 4)}`);
    }
    drawHover();
  }

  /* average rates of change: a blue dotted line (nothing behind it, so the
     lines stay in sight), open end rings, and a leader to the bubble */
  function drawArcs() {
    renderBubbles();
    const { sx, sy, fs } = geom;
    const plot = el('g', { 'clip-path': 'url(#lfClip)' }, scene);
    for (const a of state.arcs) {
      const g = el('g', {}, plot);
      const x1 = sx(a.p1.x), y1 = sy(yAt(a.p1)), x2 = sx(a.p2.x), y2 = sy(yAt(a.p2));
      if (a.box) {
        el('line', { class: 'arc-leader', x1: (x1 + x2) / 2, y1: (y1 + y2) / 2, x2: a.box.left + a.box.w / 2, y2: a.box.top + a.box.h / 2 }, g);
      }
      el('line', { class: 'arc-line', x1, y1, x2, y2 }, g);
      el('circle', { class: 'arc-end', cx: x1, cy: y1, r: fs * 0.42 }, g);
      el('circle', { class: 'arc-end', cx: x2, cy: y2, r: fs * 0.42 }, g);
      noteLine(x1, y1, x2, y2);
    }
  }

  /* the hover dot and its coordinates, in the color of the line */
  function drawHover() {
    hoverLayer.replaceChildren();
    const p = state.hot;
    const m = state.model;
    if (!p || !m || !geom) return;
    const { sx, sy, fs, ml, mt, pw, ph } = geom;
    const f = partOf(p);
    const y = yAt(p);
    if (!f || !Number.isFinite(y)) return;
    const X = sx(p.x), Y = sy(y);
    if (X < ml - 1 || X > ml + pw + 1 || Y < mt - 1 || Y > mt + ph + 1) return;
    const g = el('g', { style: `--fc:${colorVar(f.color)}` }, hoverLayer);
    el('circle', { class: 'hover-dot' + (isRow(p) ? '' : ' is-trace'), cx: X, cy: Y, r: fs * 0.4 }, g);
    const box = el('rect', { class: 'hover-box', rx: fs * 0.3 }, g);
    const t = el('text', { class: 'hover-text', x: 0, y: 0, 'font-size': fs, 'dominant-baseline': 'central' }, g,
      `(${fmtX(p.x)}, ${fy(y)})`);
    const bb = t.getBBox();
    const pad = fs * 0.4;
    const w = bb.width + pad * 2;
    const h = bb.height + pad;
    let lx = X + fs * 0.8;
    if (lx + w > ml + pw) lx = X - fs * 0.8 - w;
    let ly = Y - fs * 1.3;
    if (ly - h / 2 < mt) ly = Y + fs * 1.3;
    box.setAttribute('x', lx);
    box.setAttribute('y', ly - h / 2);
    box.setAttribute('width', w);
    box.setAttribute('height', h);
    t.setAttribute('x', lx + pad);
    t.setAttribute('y', ly);
  }

  /** The point under the pointer: the nearest row of any line, else an end
      of a part, else where a line crosses a grid line. */
  function pickAt(px, py) {
    const m = state.model;
    if (!m || !geom) return null;
    const { sx, sy, fs, ml, mt, pw, ph, xStep } = geom;
    const v = state.view;
    const thr = Math.max(fs * 1.4, 22);
    let best = null;
    const consider = (c, x, k, bias) => {
      const y = chainY(c, x);
      if (!Number.isFinite(y)) return;
      const X = sx(x), Y = sy(y);
      if (X < ml - 2 || X > ml + pw + 2 || Y < mt - 2 || Y > mt + ph + 2) return;
      const dist = Math.hypot(X - px, Y - py) * bias;
      if (dist <= thr && (!best || dist < best.dist)) best = { c, x, k, dist };
    };
    const xData = v.xmin + ((px - ml) / pw) * (v.xmax - v.xmin);
    const { from, step } = m.table;
    const kc = Math.round((xData - from) / step);
    const span = Math.min(60, Math.ceil(thr / Math.max(1e-9, (pw / (v.xmax - v.xmin)) * step)) + 1);
    const xg = Number((Math.round(xData / xStep) * xStep).toPrecision(12));
    m.chains.forEach((ch, c) => {
      for (let k = kc - span; k <= kc + span; k++) consider(c, xOfK(k), k, 0.75);
      for (const f of ch) {
        if (Number.isFinite(f.lo)) consider(c, f.lo, null, 0.75);
        if (Number.isFinite(f.hi)) consider(c, f.hi, null, 0.75);
      }
      consider(c, xg, null, 1);
    });
    if (!best) return null;
    const k = best.k !== null ? best.k : kOfX(best.x);   // an end or a grid junction can be a row too
    return { x: k === null ? best.x : xOfK(k), k, c: best.c };
  }

  /* ---------- the window: zoom and pan ---------- */

  /**
   * Show window nv. A change that starts in the graph (drag, zoom, the
   * fields, Recenter) scrolls the table to match; one that starts in the
   * table (clicking a box whose point is off the graph) keeps that box
   * (anchorK) where it is in the table.
   */
  function setView(nv, from, anchorK) {
    const xr = nv.xmax - nv.xmin;
    const yr = nv.ymax - nv.ymin;
    if (![nv.xmin, nv.xmax, nv.ymin, nv.ymax].every(Number.isFinite)) return false;
    if (!(xr > 1e-9 && xr < 1e12 && yr > 1e-9 && yr < 1e18)) return false;
    state.view = { ...nv };
    syncWinFields();
    if (from === 'table') keepBoxPlace(anchorK, coverView);
    else syncTable();
    refreshWorkRow();
    requestRender();
    return true;
  }

  /** Move the graph (no zoom) just enough that point p is in view; true if it moved. */
  function showPoint(p, from) {
    const y = yAt(p);
    if (!Number.isFinite(y)) return false;
    const v = state.view;
    const mx = (v.xmax - v.xmin) * 0.08;
    const my = (v.ymax - v.ymin) * 0.08;
    const dx = p.x < v.xmin ? p.x - mx - v.xmin : p.x > v.xmax ? p.x + mx - v.xmax : 0;
    const dy = y < v.ymin ? y - my - v.ymin : y > v.ymax ? y + my - v.ymax : 0;
    if (!dx && !dy) return false;
    return setView({ xmin: v.xmin + dx, xmax: v.xmax + dx, ymin: v.ymin + dy, ymax: v.ymax + dy }, from, p.k);
  }

  function syncWinFields(force) {
    const v = state.view;
    const dx = stepDecimals(niceStep(v.xmax - v.xmin, 10)) + 1;
    const dy = stepDecimals(niceStep(v.ymax - v.ymin, 10)) + 1;
    const put = (inp, val, dec) => {
      if (!force && document.activeElement === inp) return;
      inp.value = plain(roundTo(val, dec));
      inp.removeAttribute('aria-invalid');
    };
    put(winInputs.xmin, v.xmin, dx);
    put(winInputs.xmax, v.xmax, dx);
    put(winInputs.ymin, v.ymin, dy);
    put(winInputs.ymax, v.ymax, dy);
  }

  function applyWinFields() {
    const nv = {};
    let ok = true;
    for (const [k, inp] of Object.entries(winInputs)) {
      nv[k] = parseNum(inp.value);
      const bad = !Number.isFinite(nv[k]);
      if (bad) inp.setAttribute('aria-invalid', 'true');
      else inp.removeAttribute('aria-invalid');
      ok = ok && !bad;
    }
    if (!ok) { toast('Type a number in each box.'); return; }
    if (nv.xmin >= nv.xmax || nv.ymin >= nv.ymax) {
      toast('The smallest value has to be less than the largest.');
      if (nv.xmin >= nv.xmax) { winInputs.xmin.setAttribute('aria-invalid', 'true'); winInputs.xmax.setAttribute('aria-invalid', 'true'); }
      if (nv.ymin >= nv.ymax) { winInputs.ymin.setAttribute('aria-invalid', 'true'); winInputs.ymax.setAttribute('aria-invalid', 'true'); }
      return;
    }
    if (!setView(nv)) toast('That window is too big or too small to draw.');
  }

  /* the Axes button opens the smallest and largest numbers of each axis */
  const axesBtn = $('axesBtn');
  const axesBox = $('axesBox');
  function openAxes(on) {
    axesBox.hidden = !on;
    axesBtn.setAttribute('aria-expanded', on ? 'true' : 'false');
    if (on) { syncWinFields(true); winInputs.xmin.focus(); winInputs.xmin.select(); }
  }
  axesBtn.addEventListener('click', () => openAxes(axesBox.hidden));
  document.addEventListener('pointerdown', (e) => { if (!axesBox.hidden && !axesBox.contains(e.target) && !axesBtn.contains(e.target)) openAxes(false); });

  Object.values(winInputs).forEach((inp) => {
    inp.addEventListener('change', applyWinFields);
    inp.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') { e.preventDefault(); applyWinFields(); inp.select(); }
      if (e.key === 'Escape') { syncWinFields(true); openAxes(false); axesBtn.focus(); e.stopPropagation(); }   // put back the numbers in use
    });
  });

  /** Zoom by f around a point of the graph (in SVG pixels), from window v0. */
  function zoomFrom(v0, px, py, f) {
    if (!geom) return;
    const { ml, mt, pw, ph } = geom;
    const x = v0.xmin + ((px - ml) / pw) * (v0.xmax - v0.xmin);
    const y = v0.ymin + ((mt + ph - py) / ph) * (v0.ymax - v0.ymin);
    setView({ xmin: x - (x - v0.xmin) / f, xmax: x + (v0.xmax - x) / f, ymin: y - (y - v0.ymin) / f, ymax: y + (v0.ymax - y) / f });
  }

  const zoomCenter = (f) => geom && zoomFrom(state.view, geom.ml + geom.pw / 2, geom.mt + geom.ph / 2, f);

  /** The view right after Graph it: the x range set up below, every y the lines
      reach in it (a line's highest and lowest are at the ends of its piece), and 0. */
  function homeView(m) {
    const { from, to } = m.table;
    const xs = niceStep(to - from, 10);
    const xmin = Math.floor(from / xs + 1e-9) * xs;
    const xmax = Math.ceil((to + (to - from) * 0.04) / xs - 1e-9) * xs;
    const ys = [];
    for (const f of m.funcs) {
      const a = Math.max(f.lo, from);
      const b = Math.min(f.hi, to);
      if (a <= b) ys.push(fv(f, a), fv(f, b));
    }
    const lo = Math.min(0, ...ys.filter(Number.isFinite));
    let hi = Math.max(0, ...ys.filter(Number.isFinite));
    if (hi - lo < 1e-9) hi = lo + 10;
    hi += (hi - lo) * 0.08;
    const yst = niceStep(hi - lo, 10);
    return { xmin, xmax, ymin: Math.floor(lo / yst + 1e-9) * yst, ymax: Math.ceil(hi / yst - 1e-9) * yst };
  }

  $('zoomIn').addEventListener('click', () => zoomCenter(1.5));
  $('zoomOut').addEventListener('click', () => zoomCenter(1 / 1.5));
  $('recenter').addEventListener('click', () => setView(state.homeView));   // undo every zoom and move

  /* Ctrl/⌘ + wheel or a trackpad pinch zooms; a plain wheel scrolls the page
     (so the set-up form below stays reachable). */
  let hinted = false;
  svg.addEventListener('wheel', (e) => {
    if (!(e.ctrlKey || e.metaKey)) {
      if (!hinted) { hinted = true; toast('To zoom, hold Ctrl (or ⌘) while you scroll, or press + and −.'); }
      return;
    }
    e.preventDefault();
    const r = svg.getBoundingClientRect();
    const f = Math.exp(-e.deltaY * (e.deltaMode === 1 ? 0.06 : 0.002));
    zoomFrom(state.view, e.clientX - r.left, e.clientY - r.top, clamp(f, 0.5, 2));
  }, { passive: false });

  /* drag to pan, pinch to zoom, hover for a dot, click to choose a point */
  const pointers = new Map();
  let drag = null;
  let pinch = null;

  const local = (e) => { const r = svg.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };

  function pinchState() {
    const [a, b] = [...pointers.values()];
    const r = svg.getBoundingClientRect();
    return { dist: Math.hypot(a.x - b.x, a.y - b.y), cx: (a.x + b.x) / 2 - r.left, cy: (a.y + b.y) / 2 - r.top };
  }

  svg.addEventListener('pointerdown', (e) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    svg.setPointerCapture(e.pointerId);
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointers.size === 2) {
      const p = pinchState();
      pinch = { ...p, view0: { ...state.view } };
      drag = null;
    } else if (pointers.size === 1) {
      drag = { x0: e.clientX, y0: e.clientY, view0: { ...state.view }, moved: false };
    }
  });

  svg.addEventListener('pointermove', (e) => {
    if (pointers.has(e.pointerId)) pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pinch && pointers.size >= 2) {
      const p = pinchState();
      if (pinch.dist > 0) zoomFrom(pinch.view0, pinch.cx, pinch.cy, p.dist / pinch.dist);
      return;
    }
    if (drag && pointers.has(e.pointerId)) {
      const dx = e.clientX - drag.x0;
      const dy = e.clientY - drag.y0;
      if (!drag.moved && Math.hypot(dx, dy) < 5) return;
      if (!drag.moved) { drag.moved = true; svg.classList.add('is-panning'); setHot(null); }
      if (!geom) return;
      const v0 = drag.view0;
      const kx = (v0.xmax - v0.xmin) / geom.pw;
      const ky = (v0.ymax - v0.ymin) / geom.ph;
      setView({ xmin: v0.xmin - dx * kx, xmax: v0.xmax - dx * kx, ymin: v0.ymin + dy * ky, ymax: v0.ymax + dy * ky });
      return;
    }
    if (e.pointerType === 'touch') return;
    const p = pickAt(...local(e));
    svg.classList.toggle('is-over-point', !!p);
    setHot(p, 'graph');
  });

  function endPointer(e) {
    pointers.delete(e.pointerId);
    if (pinch) {
      if (!pointers.size) pinch = null;
      drag = null;
      return;
    }
    if (drag && !drag.moved && e.type === 'pointerup') {
      const p = pickAt(...local(e));
      if (p) clickPoint(p);
    }
    drag = null;
    svg.classList.remove('is-panning');
  }

  svg.addEventListener('pointerup', endPointer);
  svg.addEventListener('pointercancel', endPointer);
  svg.addEventListener('pointerleave', () => {
    if (!drag && state.hotFrom === 'graph') setHot(null);
    svg.classList.remove('is-over-point');
  });

  $('showSteps').addEventListener('change', (e) => { state.showSteps = e.target.checked; render(); });

  wholeBox.addEventListener('change', () => {
    state.showWhole = wholeBox.checked;
    if (state.showWhole) {
      state.sel = null;
      markSelected();
      addWholeArcs();
      openWork({ type: 'whole' });
    } else {
      state.arcs.filter((a) => a.auto).forEach((a) => removeArc(a, true));
      if (state.work && state.work.type === 'whole') closeWork();
    }
    render();
    say();
  });

  /* ------------------------------------------------------------------
     9. The table
     ------------------------------------------------------------------ */

  /** Row k, if it is in the table now; and its box for chain c. */
  const pairCol = (k) => (tableK && k >= tableK.k0 && k <= tableK.k1 ? pairsEl.children[k - tableK.k0 + 1] : null);
  const cellAt = (k, c) => { const col = pairCol(k); return col ? col.children[1 + c] : null; };

  /** Fill the table with rows k0 to k1: a head, then one line per row, with
      a value and a change for each chain. */
  function renderTable(k0, k1) {
    const m = state.model;
    tableK = { k0, k1, left: leftK() };
    let html = `<div class="pair pair--head" aria-hidden="true"><span class="c-x">${vi(m.vx)}</span>`;
    m.chains.forEach((ch, c) => {
      html += `<span class="c-name"${ch.length === 1 ? ` style="--fc:${colorVar(ch[0].color)}"` : ''}>${ch.length > 1 ? ch.map((f) => `<i class="c-dot" style="--fc:${colorVar(f.color)}"></i>`).join('') : ''}<span class="c-text">${chainLabel(c) === m.vy ? vi(m.vy) : esc(chainLabel(c))}</span></span>`
        + `<span class="c-dh">${m.chains.length > 1 ? 'each\nstep' : 'Change\neach step'}</span>`;
    });
    html += '</div>';
    for (let k = k0; k <= k1; k++) {
      const x = xOfK(k);
      const xs = fmtX(x);
      const px = xOfK(k - 1);
      html += `<div class="pair" data-k="${k}"><span class="c-x">${xs}</span>`;
      m.chains.forEach((ch, c) => {
        const f = partAt(c, x);
        if (!f) {
          html += `<span class="cell is-out" data-c="${c}"><span class="c-y none">—</span><span class="c-d none">—</span></span>`;
          return;
        }
        const y = fv(f, x);
        const py = chainY(c, px);
        const ok = changeShown(k) && Number.isFinite(py);
        const d = y - py;
        const ys = fy(y);
        const ds = ok ? signed(fy(d), d) : '—';
        html += `<button type="button" class="cell" data-c="${c}" style="--fc:${colorVar(f.color)}" `
          + `aria-label="${esc(`${f.name}: ${m.vx} = ${xs}, ${m.vy} = ${ys}${ok ? `, change ${ds}` : ''}. See the work.`)}">`
          + `<span class="c-y">${ys}</span><span class="c-d${ok ? '' : ' none'}">${ds}</span></button>`;
      });
      html += '</div>';
    }
    pairsEl.innerHTML = html;
    if (state.hot && isRow(state.hot)) markCell(state.hot, 'is-hot');
    markSelected();
  }

  /** Make sure rows ka to kb are in the table, with rows to spare on both sides
      so a drag rebuilds it only now and then. Zoomed far out, only the first
      rows in view are needed (the table shows a dozen or so at a time). */
  function ensureTable(ka, kb) {
    const [first, last] = rowLimits();
    const left = Math.min(last, Math.max(first, leftK()));   // no rows before this one
    ka = clamp(ka, left, last);
    kb = Math.max(ka, Math.min(kb, last, ka + TABLE_MAX / 5 - 1));
    if (tableK && tableK.left === left && ka >= tableK.k0 && kb <= tableK.k1) return;
    const n = kb - ka + 1;
    const spare = Math.min(Math.max(n, 30), Math.floor((TABLE_MAX - n) / 2));
    renderTable(Math.max(left, ka - spare), Math.min(last, kb + spare));
  }

  /** The table holds the rows on the graph. */
  function coverView() {
    const [ka, kb] = visibleK();
    ensureTable(ka, Math.max(ka, kb));
  }

  /** Run fn (which may rebuild the table) without moving row k on the screen. */
  function keepBoxPlace(k, fn) {
    if (!state.model) return;
    const pos = (b) => b.offsetTop - pairsScroll.scrollTop;
    const b0 = Number.isInteger(k) ? pairCol(k) : null;
    const before = b0 ? pos(b0) : null;
    fn();
    const b1 = Number.isInteger(k) ? pairCol(k) : null;
    if (before === null || !b1) return;
    pairsScroll.scrollTop += pos(b1) - before;
  }

  /**
   * The panel is as wide as the rows of the first view need, and stays that
   * wide: the graph must not change size while it is dragged or zoomed.
   */
  function fitPanel() {
    stage.style.removeProperty('--fg-panel');
    if (!state.model) return;
    const v = state.view;
    state.view = state.homeView;
    const [first, last] = rowLimits();
    const [ka, kb] = visibleK();
    const a = clamp(ka, first, last);
    renderTable(a, clamp(kb, a, Math.min(last, a + 60)));
    stage.style.setProperty('--fg-panel', `${Math.ceil(panel.getBoundingClientRect().width)}px`);
    state.view = v;
    tableK = null;
  }

  /** Only the rows on the screen decide how wide the columns are: a row far below
      may hold a number in the billions. */
  function sizeColumns() {
    const top = pairsScroll.scrollTop, bottom = top + pairsScroll.clientHeight;
    const off = [...pairsEl.children].map((row) => row.offsetTop + row.offsetHeight < top || row.offsetTop > bottom);
    [...pairsEl.children].forEach((row, i) => { if (i) row.classList.toggle('is-far', off[i]); });
  }
  let sizing = false;
  pairsScroll.addEventListener('scroll', () => {
    if (sizing) return;
    sizing = true;
    requestAnimationFrame(() => { sizing = false; sizeColumns(); });
  });

  /** Scroll the table so row k comes first (just after the sticky head). */
  function scrollTableTo(k) {
    const b = pairCol(k);
    const head = pairsEl.firstElementChild;
    if (!b || !head) return;
    pairsScroll.scrollTop = b.offsetTop - head.offsetHeight;
  }

  /** Dragging or zooming the graph scrolls the table to match: the first row in view comes first. */
  function syncTable() {
    if (!state.model) return;
    coverView();
    scrollTableTo(clamp(visibleK()[0], tableK.k0, tableK.k1));
    sizeColumns();
  }

  /** Scroll the table (only the table, never the page) so row b shows. */
  function revealPair(b) {
    const head = pairsEl.firstElementChild;
    const r = b.getBoundingClientRect();
    const s = pairsScroll.getBoundingClientRect();
    const h = head.getBoundingClientRect();
    const top = s.top + h.height;
    if (r.top < top) pairsScroll.scrollTop -= top - r.top;
    else if (r.bottom > s.bottom) pairsScroll.scrollTop += r.bottom - s.bottom;
  }

  /** Light up point p's box (and its x) in the table. */
  function markCell(p, cls) {
    const col = pairCol(p.k);
    const cell = cellAt(p.k, p.c);
    if (col) col.classList.add(cls);
    if (cell) cell.classList.add(cls);
    return col;
  }

  /**
   * The highlighted point: a dot on the graph and a lit box in the table.
   * from: 'graph', 'table' or 'work'. With pan, a point off the graph moves
   * the graph to it; a point from the graph or the work window scrolls the
   * table to its box.
   */
  function setHot(p, from, pan) {
    const prev = state.hot;
    state.hotFrom = p ? from : '';
    if (prev && p && prev.k === p.k && prev.c === p.c && near(prev.x, p.x)) return;
    state.hot = p;
    if (p && pan) showPoint(p, from);
    pairsEl.querySelectorAll('.is-hot').forEach((b) => b.classList.remove('is-hot'));
    if (p && isRow(p)) {
      if (from !== 'table') ensureTable(p.k, p.k);
      const col = markCell(p, 'is-hot');
      if (col && from !== 'table') revealPair(col);
    }
    drawHover();
  }

  /** The point for a box in the table (the x box means the first line with a value there). */
  function cellPoint(e) {
    const col = e.target.closest('.pair[data-k]');
    if (!col) return null;
    const k = Number(col.dataset.k);
    const cell = e.target.closest('.cell');
    let c;
    if (cell) c = Number(cell.dataset.c);
    else c = state.model.chains.findIndex((ch, i) => !!partAt(i, xOfK(k)));
    if (c < 0 || !partAt(c, xOfK(k))) return null;
    return rowPoint(k, c);
  }

  /* Pointing at a box lights it and shows its dot when the dot is on the
     graph; the graph never moves on a hover. A box that only slides under
     a still pointer (the table scrolled, by the wheel or along with the
     graph) changes nothing. Clicking a box whose point is off the graph
     moves the graph to it. */
  let tablePtr = null;
  pairsEl.addEventListener('pointermove', (e) => { tablePtr = [e.clientX, e.clientY]; });
  pairsEl.addEventListener('pointerover', (e) => {
    const p = cellPoint(e);
    if (!p) return;
    if (tablePtr && tablePtr[0] === e.clientX && tablePtr[1] === e.clientY) return;
    setHot(p, 'table');
  });
  pairsEl.addEventListener('click', (e) => {
    const p = cellPoint(e);
    if (!p) return;
    if (showPoint(p, 'table')) render();   // draw the new window now, so the bubble lands in the right place
    clickPoint(p);
  });
  pairsEl.addEventListener('focusin', (e) => { const p = cellPoint(e); if (p) setHot(p, 'table'); });
  pairsEl.addEventListener('pointerleave', () => { tablePtr = null; if (state.hotFrom === 'table') setHot(null); });
  pairsEl.addEventListener('focusout', () => { if (state.hotFrom === 'table') setHot(null); });

  /* ------------------------------------------------------------------
     10. Points: the math for one, the average rate of change for two
     ------------------------------------------------------------------ */

  function markSelected() {
    pairsEl.querySelectorAll('.is-selected').forEach((b) => b.classList.remove('is-selected'));
    if (state.sel && isRow(state.sel)) markCell(state.sel, 'is-selected');
  }

  /** A second point on the same line (or chain) gives a rate of change; anything else is a new first point. */
  function clickPoint(p) {
    stopPlay();
    if (state.sel && state.sel.c === p.c && !near(state.sel.x, p.x)) {
      remember();
      const a = addArc(state.sel, p);
      state.sel = null;
      openWork({ type: 'arc', arc: a });
    } else {
      state.sel = p;
      openWork({ type: 'point', p });
    }
    markSelected();
    render();
  }

  /** A number put in for a letter: boxed in the color of the line. */
  const subv = (val, was) => `<span class="w-sub" title="${esc(was)}">${val}</span>`;

  /** One piece of a line: a long line wraps only between pieces. */
  const piece = (html) => `<span class="w-piece">${html}</span>`;

  /** From the start: y = start + rate·(x − x0) = start + (rate × time) = y. */
  function fromStartHTML(p) {
    const m = state.model;
    const f = partOf(p);
    const y = yAt(p);
    const X = subv(paren(fmtX(p.x)), m.vx);
    const inner = near(f.x0, 0) ? X : `(${X} ${f.x0 > 0 ? '−' : '+'} ${fmt(Math.abs(f.x0), 6)})`;
    const rateTerm = `${fc(Math.abs(f.rate))}·${inner}`;
    const prod = f.rate * (p.x - f.x0);
    const parts = [];
    if (f.rate === 0) return piece(`${vi(m.vy)} = <b>${fy(y)}</b>`) + ' ' + piece(`for every ${vi(m.vx)}`);
    parts.push(piece(`${vi(m.vy)} = ${lineText(f, fc(f.start), rateTerm)}`));
    if (f.start !== 0 && prod !== 0) {
      parts.push(piece(`${near(roundTo(prod, 6), prod) ? '=' : '≈'} ${lineText({ ...f, rate: prod }, fc(f.start), fc(Math.abs(prod)))}`));
    }
    parts.push(piece(`${eqSign(y)} <b>${fy(y)}</b>`));
    return parts.join(' ');
  }

  /** From the row before: y = (the y before) + rate × step = y. */
  function fromPrevHTML(p) {
    const m = state.model;
    const f = partOf(p);
    const px = xOfK(p.k - 1);
    const y = yAt(p);
    const py = chainY(p.c, px);
    const d = y - py;
    const step = m.table.step;
    const prev = subv(fy(py), `${m.vx} = ${fmtX(px)}`);
    const parts = [];
    if (inClosure(f, px)) {
      // the whole step is on this part: the change is the rate times the step
      const op = f.rate < 0 ? '−' : '+';
      if (near(step, 1)) {
        parts.push(piece(`${vi(m.vy)} = ${prev} ${op} ${fc(Math.abs(f.rate))}`));
      } else {
        parts.push(piece(`${vi(m.vy)} = ${prev} ${op} ${fc(Math.abs(f.rate))} × ${fmtX(step)}`));
        parts.push(piece(`= ${fy(py)} ${d < 0 ? '−' : '+'} ${fy(Math.abs(d))}`));
      }
    } else {
      // the step crosses from one part into the next: the change is what it is
      parts.push(piece(`${vi(m.vy)} = ${prev} ${d < 0 ? '−' : '+'} ${fy(Math.abs(d))}`));
    }
    parts.push(piece(`${eqSign(y)} <b>${fy(y)}</b>`));
    return parts.join(' ');
  }

  /** Does point p show "From the row before"? */
  const prevShown = (p) => isRow(p) && changeShown(p.k) && Number.isFinite(chainY(p.c, xOfK(p.k - 1)));

  function pointWorkHTML(p) {
    let html = `<span class="w-lab">From the start</span><p class="w-line math">${fromStartHTML(p)}</p>`;
    if (prevShown(p)) html += `<span class="w-lab">From the row before</span><p class="w-line math">${fromPrevHTML(p)}</p>`;
    return html;
  }

  /* ---------- average rate of change ---------- */

  /** Uses the rounded y values shown in the table, so students can check it by hand. */
  function arcRate(a) {
    const y1 = rounded(yAt(a.p1));
    const y2 = rounded(yAt(a.p2));
    const dx = a.p2.x - a.p1.x;
    return { y1, y2, dy: y2 - y1, dx, rate: (y2 - y1) / dx };
  }

  /** Change in y ÷ change in x, on one line. */
  function arcWorkHTML(a) {
    const m = state.model;
    const { y1, y2, dy, dx, rate } = arcRate(a);
    return `<p class="w-line math">${[
      piece(frac(`${fy(y2)} − ${paren(fy(y1))}`, `${fmtX(a.p2.x)} − ${paren(fmtX(a.p1.x))}`)),
      piece(`= ${frac(fy(dy), fmtX(dx))}`),
      piece(`${near(roundTo(rate, m.dec), rate) ? '=' : '≈'} <b class="w-result">${esc(rateText(rate))}</b>`),
    ].join(' ')}</p>`;
  }

  const arcTitle = (a) => (a.auto ? `${state.model.S.whole}: ${lc(state.model.w.avg)}` : state.model.w.avg);

  function addArc(p, q2, auto) {
    const [p1, p2] = p.x < q2.x ? [p, q2] : [q2, p];
    arcCount += 1;
    const a = { id: arcCount, p1, p2, fx: 0.05, fy: 0.05, auto: !!auto };
    makeBubble(a);
    state.arcs.push(a);
    if (geom) placeBubble(a);
    return a;
  }

  /** Put a new bubble near the middle of its dotted line, where it covers the
      least: other bubbles count most, then lines, then labels. */
  function placeBubble(a) {
    const W = graphWrap.clientWidth, H = graphWrap.clientHeight;
    const w = a.el.offsetWidth, h = a.el.offsetHeight;
    const { fs, ml, mt, pw, ph } = geom;
    const mx = (geom.sx(a.p1.x) + geom.sx(a.p2.x)) / 2;
    const my = (geom.sy(yAt(a.p1)) + geom.sy(yAt(a.p2))) / 2;
    const others = state.arcs.filter((b) => b !== a && b.box).map(({ box: b }) => [b.left - 6, b.top - 6, b.left + b.w + 6, b.top + b.h + 6]);
    let best = null;
    [1, 2.5, 4, 6, 8].forEach((gap, i) => {
      const g = fs * gap;
      for (const [l, t] of [[mx + g, my + g], [mx - w - g, my - h - g], [mx - w / 2, my + g * 1.4], [mx - w / 2, my - h - g * 1.4], [mx - w - g, my + g], [mx + g, my - h - g]]) {
        const L = clamp(l, ml + 4, Math.max(ml + 4, ml + pw - w - 4)), T = clamp(t, mt + 4, Math.max(mt + 4, mt + ph - h - 4));
        const box = [L, T, L + w, T + h];
        const cost = overlap(box, others) * 20 + overlap(box, lineBoxes) * 6 + overlap(box, labelBoxes) * 2 + i * 60;
        if (!best || cost < best.cost) best = { L, T, cost };
      }
    });
    a.fx = clamp(best.L, 0, Math.max(0, W - w)) / W;
    a.fy = clamp(best.T, 0, Math.max(0, H - h)) / H;
    a.box = { left: best.L, top: best.T, w, h };
  }

  /** The whole-trip average of each chain of parts: from its first start to its last end. */
  function addWholeArcs() {
    state.arcs.filter((a) => a.auto).forEach((a) => removeArc(a, true));
    for (const { ch, c } of wholeChains()) {
      const a = ch[0].lo;
      const b = ch[ch.length - 1].hi;
      addArc({ x: a, k: kOfX(a), c }, { x: b, k: kOfX(b), c }, true);
    }
  }

  function makeBubble(a) {
    const m = state.model;
    const { rate } = arcRate(a);
    const b = document.createElement('div');
    b.className = 'bubble';
    b.tabIndex = 0;
    b.setAttribute('role', 'button');
    b.title = 'Click to see the work. Drag to move.';
    b.setAttribute('aria-label', `${arcTitle(a)} from ${m.vx} = ${fmtX(a.p1.x)} to ${fmtX(a.p2.x)}: ${rateText(rate)}. Press Enter to see the work.`);
    b.innerHTML = `<span class="bubble-value">${near(roundTo(rate, m.dec), rate) ? '' : '≈ '}${esc(rateText(rate))}</span>`
      + '<button type="button" class="bubble-x" aria-label="Remove this rate of change and its dotted line" title="Remove">✕</button>';
    bubblesEl.appendChild(b);
    a.el = b;

    b.querySelector('.bubble-x').addEventListener('click', (e) => { e.stopPropagation(); removeArc(a); });
    b.addEventListener('keydown', (e) => {
      if ((e.key === 'Enter' || e.key === ' ') && e.target === b) { e.preventDefault(); openArc(a); }
      if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); removeArc(a); }
    });
    b.addEventListener('pointerdown', (e) => {
      if (e.target.closest('.bubble-x')) return;
      e.preventDefault();
      b.setPointerCapture(e.pointerId);
      a.drag = { x0: e.clientX, y0: e.clientY, l0: b.offsetLeft, t0: b.offsetTop, moved: false };
    });
    b.addEventListener('pointermove', (e) => {
      const d = a.drag;
      if (!d) return;
      const dx = e.clientX - d.x0, dy = e.clientY - d.y0;
      if (!d.moved && Math.hypot(dx, dy) < 4) return;
      d.moved = true;
      b.classList.add('is-dragging');
      const W = graphWrap.clientWidth, H = graphWrap.clientHeight;
      a.fx = clamp(d.l0 + dx, 0, Math.max(0, W - b.offsetWidth)) / W;
      a.fy = clamp(d.t0 + dy, 0, Math.max(0, H - b.offsetHeight)) / H;
      requestRender();
    });
    const end = (e) => {
      const d = a.drag;
      a.drag = null;
      b.classList.remove('is-dragging');
      if (d && !d.moved && e.type === 'pointerup') openArc(a);
    };
    b.addEventListener('pointerup', end);
    b.addEventListener('pointercancel', end);
  }

  const openArc = (a) => openWork(a.auto ? { type: 'whole' } : { type: 'arc', arc: a });

  function renderBubbles() {
    const W = graphWrap.clientWidth, H = graphWrap.clientHeight;
    for (const a of state.arcs) {
      const w = a.el.offsetWidth, h = a.el.offsetHeight;
      const left = clamp(a.fx * W, 0, Math.max(0, W - w));
      const top = clamp(a.fy * H, 0, Math.max(0, H - h));
      a.el.style.left = `${left}px`;
      a.el.style.top = `${top}px`;
      a.box = { left, top, w, h };
    }
  }

  /** Remove a rate of change. Taking away the last whole-trip average unticks its box. */
  function removeArc(a, quiet) {
    if (!quiet) remember();
    a.el.remove();
    state.arcs = state.arcs.filter((x) => x !== a);
    if (state.work && state.work.type === 'arc' && state.work.arc === a) closeWork();
    if (a.auto && !quiet && !state.arcs.some((x) => x.auto)) {
      wholeBox.checked = state.showWhole = false;
      if (state.work && state.work.type === 'whole') closeWork();
    }
    if (!quiet) { render(); say(); }
  }

  function clearArcs() {
    state.arcs.forEach((a) => a.el.remove());
    state.arcs = [];
    arcCount = 0;
  }

  /* ------------------------------------------------------------------
     11. The work, beside the graph
     ------------------------------------------------------------------ */

  let workPrevShown = false;   // does it show "from the row before"?
  let playTimer = null;
  const playBtn = $('workPlay');

  function openWork(w) {
    state.work = w;
    work.hidden = false;
    fillWork();
    roomForWork();
    if (state.sel && isRow(state.sel)) { const row = pairCol(state.sel.k); if (row) revealPair(row); }   // the table just got shorter
    say();
  }

  /** With no room for everything, the work comes first: the equations give up their second
      lines, and for a whole trip (which is about the totals) they step aside. */
  function roomForWork() {
    const w = state.work;
    panel.classList.toggle('is-whole', !!w && w.type === 'whole');
    panel.classList.remove('is-tight');
    if (w && panel.scrollHeight > panel.clientHeight + 1) panel.classList.add('is-tight');
  }

  function closeWork() {
    stopPlay();
    state.work = null;
    work.hidden = true;
    roomForWork();
    if (state.sel) {
      state.sel = null;
      markSelected();
      render();
    }
    say();
  }

  function fillWork() {
    const w = state.work;
    if (!w || !state.model) return;
    const m = state.model;
    const isArc = w.type !== 'point';
    work.classList.toggle('is-arc', isArc);   // blue like the dotted line, else the line's own color
    const rowNav = !isArc && isRow(w.p);
    $('workPrev').hidden = !rowNav;
    $('workNext').hidden = !rowNav;
    playBtn.hidden = !rowNav;
    if (w.type === 'whole') {
      work.style.removeProperty('--work-c');
      workTitle.textContent = `${m.S.whole}: ${lc(m.w.avg)}`;
      workBody.innerHTML = wholeWorkHTML();
    } else if (isArc) {
      work.style.removeProperty('--work-c');
      workTitle.textContent = `${arcTitle(w.arc)}, ${m.vx} = ${fmtX(w.arc.p1.x)} to ${fmtX(w.arc.p2.x)}`;
      workBody.innerHTML = arcWorkHTML(w.arc);
    } else {
      const p = w.p;
      const f = partOf(p);
      work.style.setProperty('--work-c', colorVar(f.color));
      // the same x and y as the table box
      workTitle.textContent = `${f.name}: ${isRow(p) ? '' : 'on the line '}(${fmtX(p.x)}, ${fy(yAt(p))})`;
      workBody.innerHTML = pointWorkHTML(p);
      workPrevShown = prevShown(p);
    }
  }

  /** The graph moved: a row at or before the start may gain (or lose) its "from the row before" line. */
  function refreshWorkRow() {
    const w = state.work;
    if (!w || w.type !== 'point' || !isRow(w.p) || w.p.k > 0) return;
    if (prevShown(w.p) !== workPrevShown) fillWork();
  }

  /** Show the math for row k of the same line (the rows never run out; the graph follows). */
  function showRow(k, c) {
    if (!partAt(c, xOfK(k))) return false;
    const p = rowPoint(k, c);
    state.sel = p;
    state.work = { type: 'point', p };
    setHot(p, 'work', true);   // first, so the graph is where the row is
    fillWork();
    markSelected();
    render();
    return true;
  }

  function stepWork(dir) {
    const w = state.work;
    if (!w || w.type !== 'point' || !isRow(w.p)) return false;
    return showRow(w.p.k + dir, w.p.c);
  }

  function stopPlay() {
    if (!playTimer) return;
    clearInterval(playTimer);
    playTimer = null;
    playBtn.textContent = '▶';
    playBtn.setAttribute('aria-pressed', 'false');
    playBtn.setAttribute('aria-label', 'Play through the rows');
    playBtn.title = 'Play through the rows';
  }

  function startPlay() {
    const w = state.work;
    if (!w || w.type !== 'point' || !isRow(w.p)) return;
    playBtn.textContent = '❚❚';
    playBtn.setAttribute('aria-pressed', 'true');
    playBtn.setAttribute('aria-label', 'Pause');
    playBtn.title = 'Pause';
    playTimer = setInterval(() => { if (!stepWork(1)) stopPlay(); }, 1800);
  }

  $('workPrev').addEventListener('click', () => { stopPlay(); if (!stepWork(-1)) toast('That is where this line starts.'); });
  $('workNext').addEventListener('click', () => { stopPlay(); if (!stepWork(1)) toast('That is where this line stops.'); });
  playBtn.addEventListener('click', () => { if (playTimer) stopPlay(); else startPlay(); });
  $('workClose').addEventListener('click', closeWork);

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && !axesBox.hidden) { openAxes(false); return; }
    if (e.key === 'Escape' && !work.hidden) { closeWork(); return; }
    const typing = e.target.closest && e.target.closest('input, select, textarea, [contenteditable]');
    if (typing || work.hidden) return;
    if (e.key === 'ArrowRight' && stepWork(1)) { stopPlay(); e.preventDefault(); }
    if (e.key === 'ArrowLeft' && stepWork(-1)) { stopPlay(); e.preventDefault(); }
  });

  /* ------------------------------------------------------------------
     12. Undo, Start over, the message line, examples and start
     ------------------------------------------------------------------ */

  /** The one line over the graph: what to do next, or the whole-trip average as a question. */
  function say(text) {
    const m = state.model;
    const whole = wholeChains();
    if (text) { sayEl.textContent = text; return; }
    if (!m) { sayEl.textContent = 'Pick an example, or press Set up.'; return; }
    if (state.work && state.work.type === 'point') {
      const linked = m.chains[state.work.p.c].length > 1;
      sayEl.textContent = `Click a second point on ${linked ? 'this trip' : 'this line'} for the ${lc(m.w.avg)}.`.replace('this trip', m.sit === 'trip' ? 'this trip' : 'these linked parts');
      return;
    }
    if (whole.length) {
      sayEl.innerHTML = `<span class="for-class">${esc(m.S.whole)}: ${whole.map(({ ch }) => {
        const { avg } = wholeOf(ch);
        return esc(state.showWhole ? (signOf(avg) === '=' ? '' : '≈ ') + rateText(avg) : `${yu('?')} per ${xu(1)}`);
      }).join(', ')}</span>`;
      return;
    }
    sayEl.textContent = 'Click a point or a row to see the work.';
  }

  /* Undo goes back one graph, or one average rate of change. A step holds
     the form as it was graphed, the window, and the averages on the graph. */
  const past = [];
  const FIELDS = [sitSel, ...Object.values(axisIn), $('tFrom'), $('tTo'), $('tStep'), $('tDec')];

  const formNow = () => JSON.stringify({
    fields: FIELDS.map((el) => el.value),
    cards: cards().map((card) => ({
      name: q(card, '.fn-name').value, color: cardColor(card), dom: q(card, '.fn-dom').value,
      start: q(card, '.fn-start').value, rate: q(card, '.fn-rate').value, cont: q(card, '.fn-cont-in').checked,
      mx: card.dataset.mx === '1', autoName: card.dataset.autoName, autoDom: card.dataset.autoDom,
    })),
  });

  function putForm(text) {
    const o = JSON.parse(text);
    FIELDS.forEach((el, i) => { el.value = o.fields[i]; });
    fnList.replaceChildren();
    o.cards.forEach((c) => {
      const card = addCard(c);
      card.dataset.autoName = c.autoName;
      card.dataset.autoDom = c.autoDom;
    });
    clearFieldErrors();
    refreshCards();
  }

  function remember() {
    past.push({
      form: state.graphed, view: { ...state.view }, showWhole: state.showWhole,
      arcs: state.arcs.filter((a) => !a.auto).map(({ p1, p2, fx, fy: top }) => ({ p1, p2, fx, fy: top })),
    });
    if (past.length > 60) past.shift();
    syncActions();
  }

  function syncActions() {
    undoBtn.setAttribute('aria-disabled', past.length ? 'false' : 'true');
    overBtn.setAttribute('aria-disabled', past.length || state.model ? 'false' : 'true');
  }

  undoBtn.addEventListener('click', () => {
    const s = past.pop();
    if (!s) { say('Nothing to undo yet.'); return; }
    if (s.form !== state.graphed) putForm(s.form || BLANK);   // the form changes only when the graph does
    state.showWhole = s.showWhole;
    graph(s.form ? readForm() : null);
    if (state.model) {
      setView(s.view);
      render();
      s.arcs.forEach((o) => { const a = addArc(o.p1, o.p2); a.fx = o.fx; a.fy = o.fy; });
      render();
    }
    syncActions();
  });

  overBtn.addEventListener('click', () => {
    if (!state.model) { say('This is already a fresh start.'); return; }
    remember();
    putForm(BLANK);
    graph(null);
    syncActions();
  });

  const EXAMPLES = [
    {
      label: 'Average speed — equal distance', sit: 'trip', table: [0, 5, 1], dec: 2,
      fns: [
        { name: '120 miles at 60 mph', color: 6, dom: '[0, 2]', start: 0, rate: 60 },
        { name: '120 miles at 40 mph', color: 3, dom: '(2, 5]', cont: true, rate: 40 },
      ],
    },
    {
      label: 'Average speed — equal time', sit: 'trip', table: [0, 4, 1], dec: 2,
      fns: [
        { name: '2 hours at 60 mph', color: 6, dom: '[0, 2]', start: 0, rate: 60 },
        { name: '2 hours at 40 mph', color: 3, dom: '(2, 4]', cont: true, rate: 40 },
      ],
    },
    {
      label: 'Taxi fare — initial fee and mileage', sit: 'cost', table: [0, 10, 1], dec: 2,
      fns: [
        { name: 'Taxi A', color: 3, dom: '[0, ∞)', start: '3.50', rate: '2.25' },
        { name: 'Taxi B', color: 5, dom: '[0, ∞)', start: '6.00', rate: '1.75' },
      ],
    },
    {
      label: 'Plant growth over time', sit: 'growth', table: [0, 12, 1], dec: 1,
      fns: [
        { name: 'Bean plant', color: 6, dom: '[0, 12]', start: 4, rate: 1.5 },
      ],
    },
    {
      label: 'Traveling with a rest stop', sit: 'trip', table: [0, 4.5, 0.5], dec: 2,
      fns: [
        { name: 'Driving', color: 6, dom: '[0, 2]', start: 0, rate: 60 },
        { name: 'Rest stop', color: 4, dom: '(2, 2.5]', cont: true, rate: 0 },
        { name: 'Driving again', color: 5, dom: '(2.5, 4.5]', cont: true, rate: 50 },
      ],
    },
  ];

  function loadExample(ex) {
    sitSel.value = ex.sit;
    sitSel.dispatchEvent(new Event('change'));
    fnList.replaceChildren();
    ex.fns.forEach((o) => addCard(o));
    [$('tFrom').value, $('tTo').value, $('tStep').value] = ex.table.map(String);
    $('tDec').value = String(ex.dec);
    state.showWhole = false;     // the whole-trip average starts as a question
    submit();
  }

  document.querySelectorAll('[data-examples]').forEach((box) => {
    EXAMPLES.forEach((ex) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'example-btn';
      b.textContent = ex.label;
      b.addEventListener('click', () => loadExample(ex));
      box.appendChild(b);
    });
  });

  /* on a phone the work covers the bottom of the screen: it steps aside for the form */
  document.querySelector('.fg-head a').addEventListener('click', closeWork);
  form.addEventListener('focusin', () => { if (!work.hidden && getComputedStyle(work).position === 'fixed') closeWork(); });

  new ResizeObserver(() => render()).observe(graphWrap);
  window.addEventListener('resize', () => { fitPanel(); syncTable(); });
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => { fitPanel(); syncTable(); render(); });

  addCard();            // one function to fill in (no example pops up on its own)
  const BLANK = formNow();
  syncWinFields();
  syncActions();
  say();
  render();
})();
