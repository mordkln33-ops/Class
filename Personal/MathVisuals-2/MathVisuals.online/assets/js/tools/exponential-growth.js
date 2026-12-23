/* =====================================================================
   Exponential Growth — tool script
   ---------------------------------------------------------------------
   1. Set-up ............. elements, state, number formatting
   2. The model .......... read the form into one equation; the rows
   3. Typesetting ........ the simplified equation and the formula hints
   4. Typed equations .... tokenizer, parser, and matching a tree to one of
                           the three situations, then filling the fields
   5. The graph .......... window, grid, curve, steps, rates of change,
                           hover dot; zoom (Ctrl + wheel, pinch, buttons)
                           and pan (drag)
   6. The table .......... one box per (x, y) pair, linked to the graph.
                           Rows never run out: row k sits at x = from + k·step
                           for any whole k, and the table holds the rows
                           around the view, rebuilt as the graph moves
   7. Points ............. click a point to see its work; a second click
                           gives the average rate of change (a bubble)
   8. The work ........... beside the graph (on a phone, at the bottom of
                           the screen), with arrows to step through rows
   9. Undo, Start over, the message line, and start

   Every color is a CSS class (see exponential-growth.css), so the light
   and dark themes need no code here.
   ===================================================================== */
(() => {
  'use strict';

  /* ------------------------------------------------------------------
     1. Set-up
     ------------------------------------------------------------------ */

  const SVG_NS = 'http://www.w3.org/2000/svg';
  const TABLE_MAX = 600;    // boxes in the table at one time (it is rebuilt as the graph moves)
  const DEFAULT_VIEW = { xmin: 0, xmax: 100, ymin: 0, ymax: 100 };
  const reduceMotion = !!(window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches);

  const $ = (id) => document.getElementById(id);

  const stage = $('stage');
  const svg = $('graph');
  const scene = $('scene');
  const hoverLayer = $('hoverLayer');
  const graphWrap = $('graphWrap');
  const bubblesEl = $('bubbles');
  const frame = $('tool');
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
  const modeSel = $('mode');
  const eqInput = $('eqInput');
  const eqMsg = $('eqMsg');
  const formMsg = $('formMsg');
  const pendingNote = $('pendingNote');
  const winInputs = { xmin: $('xMin'), xmax: $('xMax'), ymin: $('yMin'), ymax: $('yMax') };
  const winLabels = document.querySelectorAll('.win-label');

  const state = {
    model: null,          // the graphed equation (see readForm)
    view: { ...DEFAULT_VIEW },
    homeView: { ...DEFAULT_VIEW }, // the view right after Graph it (Recenter)
    sel: null,            // a chosen point { x, k } waiting for a second one (k: row, or null on the curve)
    hot: null,            // the point under the pointer { x, k }
    hotFrom: '',          // 'graph' or 'table'
    arcs: [],             // average rates of change shown as bubbles
    work: null,           // what the work window shows
    showSteps: true,
    showLinear: false,
    animate: false,       // draw the curve in once, after Graph it
    simpleSource: 'rate', // simple growth: was the rate or b typed last?
    parsedVars: null,     // letters from a typed equation { mode, vx, vy }
    eqParsedText: null,   // the equation text the fields were last filled from
    graphed: null,        // the form as it was when this graph was drawn (for Undo)
  };

  let geom = null;        // plot-area layout, set by render()
  let tableK = null;      // the rows in the table now: { k0, k1 }
  let arcCount = 0;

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

  const fmtF = (v) => fmt(v, 6);                 // a factor: up to 6 decimals
  const fmtX = (v) => fmt(v, 4);                 // an x value
  const signed = (s, v) => (v > 0 ? '+' : '') + s;

  /** A value to put back into a field: plain digits, no separators. */
  const plain = (v) => String(Number(v.toPrecision(10)));

  /** p/q close to v with a small q, or null. */
  function toFraction(v, maxDen = 1000) {
    for (let q = 1; q <= maxDen; q++) {
      const p = Math.round(v * q);
      if (p !== 0 && near(p / q, v)) return [p, q];
    }
    return null;
  }

  /** For a field: a short exact decimal (1.5), else a fraction (1/12), else 10 digits. */
  function niceText(v) {
    const r4 = Number(v.toFixed(4));
    if (near(r4, v)) return String(r4);
    const f = toFraction(v);
    return f ? `${f[0]}/${f[1]}` : plain(v);
  }

  /** Read a field: 1,000 · 5% · 1/3 · −2 · .05 → number (NaN when empty or invalid). */
  function parseNum(text) {
    const s = String(text).trim().replace(/[−–]/g, '-').replace(/[,\s$€£¥₪₹%]/g, '');
    if (!s) return NaN;
    const m = s.match(/^([-+]?(?:\d+\.?\d*|\.\d+))\/((?:\d+\.?\d*|\.\d+))$/);
    if (m) return Number(m[2]) === 0 ? NaN : Number(m[1]) / Number(m[2]);
    return /^[-+]?(?:\d+\.?\d*|\.\d+)$/.test(s) ? Number(s) : NaN;
  }

  /* ---------- units ---------- */

  const CURRENCY = /^[$€£¥₪₹]$/;

  function singular(word) {
    if (/ies$/i.test(word)) return word.slice(0, -3) + 'y';
    if (/[^s]s$/i.test(word)) return word.slice(0, -1);
    return word;
  }

  /** "year" / "years", or "unit of x" / "units of x" when no unit was given. */
  function xu(m, count) {
    const u = m.xUnits || (m.mode === 'compound' ? 'years' : '');
    if (!u) return count === 1 ? `unit of ${m.vx}` : `units of ${m.vx}`;
    return count === 1 ? singular(u) : u;
  }

  /** A formatted y value with its unit: "$1,196.68" or "1,196.68 grams". */
  function yu(m, s) {
    if (!m.yUnits) return s;
    if (CURRENCY.test(m.yUnits)) return s.startsWith('−') || s.startsWith('+') ? s[0] + m.yUnits + s.slice(1) : m.yUnits + s;
    return `${s} ${m.yUnits}`;
  }

  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

  let toastTimer = null;
  function toast(msg) {
    toastEl.textContent = msg;
    toastEl.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { toastEl.hidden = true; }, 2600);
  }

  /* ------------------------------------------------------------------
     2. The model
     ------------------------------------------------------------------ */

  const DEFAULT_VARS = { simple: ['x', 'y'], compound: ['t', 'A'], continuous: ['t', 'A'] };
  const radioVal = (name) => Number(form.querySelector(`input[name="${name}"]:checked`).value);
  const setRadio = (name, v) => { form.querySelector(`input[name="${name}"][value="${v}"]`).checked = true; };

  function fail(msg, field) {
    const e = new Error(msg);
    e.field = field;
    throw e;
  }

  function need(id, test, msg) {
    const v = parseNum($(id).value);
    if (!Number.isFinite(v) || !test(v)) fail(msg, $(id));
    return v;
  }

  /**
   * The form as one equation. Every situation becomes y = f(x), with
   * g = the growth factor for one unit of x (y = a·gˣ), so the graph and
   * table never need to know which situation it was; the typesetting and
   * the step-by-step math use the situation's own form.
   */
  function readForm() {
    const mode = modeSel.value;
    const m = { mode };
    const pv = state.parsedVars;
    [m.vx, m.vy] = pv && pv.mode === mode ? [pv.vx, pv.vy] : DEFAULT_VARS[mode];

    if (mode === 'simple') {
      m.a = need('sA', (v) => v > 0, 'Type a starting amount a that is more than 0.');
      if (state.simpleSource === 'b') {
        m.b = need('sB', (v) => v > 0, 'The growth factor b has to be more than 0.');
      } else {
        const dir = radioVal('sDir');
        const r = need('sR', (v) => v >= 0, 'Type the rate as a percent, like 5 for 5%.');
        if (dir < 0 && r >= 100) fail('A decay rate has to be less than 100%.', $('sR'));
        m.b = 1 + dir * r / 100;
      }
      m.k = need('sK', (v) => v > 0, 'The rate has to apply every k units, with k more than 0.');
      m.f = (x) => m.a * Math.pow(m.b, x / m.k);
      m.g = Math.pow(m.b, 1 / m.k);
    } else if (mode === 'compound') {
      m.a = need('cP', (v) => v > 0, 'Type a principal P that is more than 0.');
      m.dir = radioVal('cDir');
      m.r = need('cR', (v) => v >= 0, 'Type the yearly rate as a percent, like 6 for 6%.') / 100;
      m.n = $('cN').value === 'custom'
        ? need('cNCustom', (v) => v > 0, 'Type how many times a year it is compounded (more than 0).')
        : Number($('cN').value);
      m.base = 1 + m.dir * m.r / m.n;
      if (m.base <= 0) fail('With that rate, the amount would drop below 0 in one period. Use a smaller rate.', $('cR'));
      m.f = (x) => m.a * Math.pow(m.base, m.n * x);
      m.g = Math.pow(m.base, m.n);
    } else {
      m.a = need('kP', (v) => v > 0, 'Type a starting amount P that is more than 0.');
      m.dir = radioVal('kDir');
      m.r = need('kR', (v) => v >= 0, 'Type the rate as a percent, like 4 for 4%.') / 100;
      m.f = (x) => m.a * Math.exp(m.dir * m.r * x);
      m.g = Math.exp(m.dir * m.r);
    }

    const from = need('tFrom', () => true, 'Type the first x to show.');
    const to = need('tTo', (v) => v > from, 'The last x to show has to be bigger than the first.');
    const step = need('tStep', (v) => v > 0, 'The table step has to be more than 0.');
    m.table = { from, to, step };
    m.dec = Number($('tDec').value);
    m.xUnits = $('xUnits').value.trim();
    m.yUnits = $('yUnits').value.trim();
    /* the decimals the first rows really need (up to the number chosen), so 5.5 isn't written 5.50 */
    m.show = 0;
    for (let k = 0; k <= 20; k++) {
      const y = m.f(from + k * step);
      while (m.show < m.dec && !near(roundTo(y, m.show), y)) m.show++;
    }
    return m;
  }

  /* Rows: row k is at x = from + k·step for any whole k, negative too, so
     the table never runs out. Rows are worked out when they are needed. */
  const xOfK = (k) => Number((state.model.table.from + k * state.model.table.step).toPrecision(12));
  const isRow = (p) => Number.isInteger(p.k);
  const rowPoint = (k) => ({ x: xOfK(k), k });

  /** The row at x, or null when x falls between rows. */
  function kOfX(x) {
    const { from, step } = state.model.table;
    const k = Math.round((x - from) / step);
    return near(xOfK(k), x) ? k : null;
  }

  /** Row k with its change and ratio from row k − 1. The change is worked out from the
      rounded values in the table, so that subtracting two rows by hand gives it exactly. */
  function rowK(k) {
    const m = state.model;
    const x = xOfK(k);
    const y = m.f(x);
    const py = m.f(xOfK(k - 1));
    return { k, x, y, py, d: shownY(y) - shownY(py), ratio: y / py };
  }

  /** The rows inside window v: k from ka to kb (kb < ka when none are). */
  function visibleK(v = state.view) {
    const { from, step } = state.model.table;
    return [Math.ceil((v.xmin - from) / step - 1e-9), Math.floor((v.xmax - from) / step + 1e-9)];
  }

  /**
   * Where the rows begin on the left: the start (row 0), or the first row on
   * the graph once it is dragged left past the start. Nothing before it is
   * listed, and a row at or before the start shows its change (and ratio)
   * only when the row before it is on the graph: the change at the start
   * waits until the row one step before it has been dragged into view.
   */
  const leftK = () => Math.min(0, visibleK()[0]);
  const changeShown = (k) => k > 0 || k - 1 >= leftK();

  /** y for a point (a row or a traced point on the curve). */
  const yAt = (p) => state.model.f(p.x);
  const rounded = (v) => roundTo(v, state.model.dec);
  const shownY = (v) => rounded(v) || v;   // a value too small to round keeps its digits
  const eqSign = (v) => (near(rounded(v), v) ? '=' : '≈');

  /* ------------------------------------------------------------------
     3. Typesetting
     ------------------------------------------------------------------ */

  const vi = (name) => `<i>${esc(name)}</i>`;
  const sup = (html) => `<sup>${html}</sup>`;
  const frac = (top, bottom) => `<span class="stacked"><span>${top}</span><span>${bottom}</span></span>`;

  /** Text for a number that may be an exact fraction: 0.5, 1/3 (as a stacked fraction in HTML). */
  function numHTML(v) {
    const t = niceText(v);
    if (t.includes('/')) {
      const [p, q] = t.split('/');
      return frac(minus(p), q);
    }
    return fmt(v, 6);
  }

  /** The exponent c·x of a simple equation, c = 1/k: x, x/3, 2x/3, 4x. */
  function expoParts(k) {
    const c = 1 / k;
    const f = toFraction(c, 10000);
    if (!f) return { p: Number(c.toPrecision(6)), q: 1 };
    return { p: f[0], q: f[1] };
  }

  function expoHTML(k, x) {
    const { p, q } = expoParts(k);
    const top = (p === 1 ? '' : fmt(p, 6)) + vi(x);
    return q === 1 ? top : `${top}/${q}`;
  }

  function expoPlain(k, x) {
    const { p, q } = expoParts(k);
    const top = (p === 1 ? '' : plain(p)) + x;
    if (q === 1) return p === 1 ? top : `(${top})`;
    return `(${top}/${q})`;
  }

  const lead = (a) => (near(a, 1) ? '' : fmt(a, 6));

  /** A factor near 1 (or a small percent) keeps enough digits to show how far from 1 (or 0) it is. */
  const fmtG = (g) => fmt(g, clamp(2 - Math.floor(Math.log10(Math.abs(g - 1) || 1)), 4, 10));
  const fmtPct = (p) => fmt(p, clamp(2 - Math.floor(Math.log10(Math.abs(p) || 1)), 2, 8));

  /** The simplified equation as HTML: { main (as entered), same (its base worked out), approx, caption }. */
  function equationHTML(m) {
    const y = vi(m.vy);
    const x = vi(m.vx);
    let main;
    let same = '';
    let approx = '';
    let caption;
    const perUnit = (g) => {
      const pct = (g - 1) * 100;
      return `about ${signed(fmtPct(pct), pct)}% per ${xu(m, 1)}`;
    };

    if (m.mode === 'simple') {
      main = `${y} = ${lead(m.a)}(${numHTML(m.b)})${sup(expoHTML(m.k, m.vx))}`;
      if (!near(m.k, 1)) approx = `${lead(m.a)}(${fmtG(m.g)})${sup(x)}`;
      const r = Math.abs(m.b - 1);
      const every = near(m.k, 1) ? `each ${xu(m, 1)}` : `every ${fmt(m.k, 4)} ${xu(m, m.k)}`;
      if (near(m.b, 1)) caption = 'A factor of 1: the amount never changes.';
      else if (m.b > 1) caption = near(r, 1) ? `Doubles ${every}` : `Grows by ${fmt(r * 100, 4)}% ${every}`;
      else caption = near(r, 0.5) ? `Halves ${every}` : `Shrinks by ${fmt(r * 100, 4)}% ${every}`;
      if (!near(m.k, 1) && !near(m.b, 1)) caption += `: ${perUnit(m.g)}`;
    } else if (m.mode === 'compound') {
      const op = m.dir > 0 ? '+' : '−';
      const rate = fmt(m.r, 6);
      if (m.n === 1) {
        main = `${y} = ${lead(m.a)}(1 ${op} ${rate})${sup(x)}`;
        same = `${lead(m.a)}(${fmtF(m.base)})${sup(x)}`;
      } else {
        main = `${y} = ${lead(m.a)}(1 ${op} ${frac(rate, fmt(m.n, 6))})${sup(fmt(m.n, 6) + x)}`;
        same = `${lead(m.a)}(${fmtF(m.base)})${sup(fmt(m.n, 6) + x)}`;
        approx = `${lead(m.a)}(${fmtG(m.g)})${sup(x)}`;
      }
      caption = `${m.dir > 0 ? 'Grows' : 'Decreases'} ${fmt(m.r * 100, 4)}% a year, compounded `
        + `${m.n === 1 ? 'once a year' : `${fmt(m.n, 4)} times a year`}: ${perUnit(m.g)}`;
    } else {
      const k = (m.dir < 0 ? '−' : '') + fmt(m.r, 6);
      main = `${y} = ${lead(m.a)}<i>e</i>${sup(k + x)}`;
      approx = `${lead(m.a)}(${fmtG(m.g)})${sup(x)}`;
      caption = `${m.dir > 0 ? 'Grows' : 'Decays'} continuously at ${fmt(m.r * 100, 4)}% per ${xu(m, 1)}: ${perUnit(m.g)}`;
    }
    return { main, same, approx, caption };
  }

  /** The equation as text for the equation field: y = 50(2)^(x/3). */
  function equationPlain(m) {
    const a = near(m.a, 1) ? '' : plain(m.a);
    if (m.mode === 'simple') return `${m.vy} = ${a}(${niceText(m.b)})^${expoPlain(m.k, m.vx)}`;
    if (m.mode === 'compound') {
      const op = m.dir > 0 ? '+' : '-';
      return m.n === 1
        ? `${m.vy} = ${a}(1 ${op} ${plain(m.r)})^${m.vx}`
        : `${m.vy} = ${a}(1 ${op} ${plain(m.r)}/${plain(m.n)})^(${plain(m.n)}${m.vx})`;
    }
    return `${m.vy} = ${a}e^(${m.dir < 0 ? '-' : ''}${plain(m.r)}${m.vx})`;
  }

  /** Beside the graph: the equation, the same rule with one factor per unit, and what it says in words. */
  function renderEquationBar() {
    const m = state.model;
    if (!m) { eqDisplay.innerHTML = ''; return; }
    const { main, same, approx, caption } = equationHTML(m);
    const more = [same && `= ${same}`, approx && `≈ ${approx}`].filter(Boolean);
    eqDisplay.innerHTML = `<p class="eq-main math">${main}</p>`
      + (more.length ? `<p class="eq-more math">${more.map((s) => `<span class="w-piece">${s}</span>`).join(' ')}</p>` : '')
      + `<p class="eq-caption">${esc(caption)}</p>`;
    fitEquation();
  }

  /** A long equation is drawn a little smaller, so it stays on one line. */
  function fitEquation() {
    const p = eqDisplay.querySelector('.eq-main');
    if (!p) return;
    p.style.fontSize = '';
    const room = p.clientWidth;
    if (room && p.scrollWidth > room) p.style.fontSize = `${(parseFloat(getComputedStyle(p).fontSize) * room) / p.scrollWidth - 0.5}px`;
  }

  const FORMULAS = {
    simple: `<span class="math"><i>y</i> = <i>a</i>(<i>b</i>)${sup('<i>x</i>/<i>k</i>')}</span>, with <i>b</i> = 1 + <i>r</i> (growth) or 1 − <i>r</i> (decay)`,
    compound: `<span class="math"><i>A</i> = <i>P</i>(1 ± ${frac('<i>r</i>', '<i>n</i>')})${sup('<i>nt</i>')}</span>`,
    continuous: `<span class="math"><i>A</i> = <i>Pe</i>${sup('±<i>rt</i>')}</span>`,
  };

  function showModeFields() {
    const mode = modeSel.value;
    form.querySelectorAll('.fields').forEach((f) => { f.hidden = f.dataset.mode !== mode; });
    $('formula').innerHTML = FORMULAS[mode];
    $('xUnits').placeholder = mode === 'compound' ? 'years' : 'e.g. years';
  }

  /* ------------------------------------------------------------------
     4. Typed equations
     ------------------------------------------------------------------ */

  const SUPER_IN = { '⁰': '0', '¹': '1', '²': '2', '³': '3', '⁴': '4', '⁵': '5', '⁶': '6', '⁷': '7', '⁸': '8', '⁹': '9', '⁻': '-', 'ˣ': 'x', 'ᵗ': 't', '⁄': '/' };

  function tokenize(src) {
    const s = src
      .replace(/[⁰¹²³⁴⁵⁶⁷⁸⁹⁻ˣᵗ⁄]+/g, (run) => `^(${[...run].map((c) => SUPER_IN[c]).join('')})`)
      .replace(/\*\*/g, '^')
      .replace(/[×·∙⋅]/g, '*')
      .replace(/÷/g, '/')
      .replace(/[−–—]/g, '-')
      .replace(/[[{]/g, '(').replace(/[\]}]/g, ')')
      .replace(/(\d),(?=\d{3}(?!\d))/g, '$1');
    const out = [];
    let i = 0;
    while (i < s.length) {
      const c = s[i];
      if (/\s/.test(c)) { i++; continue; }
      let m = s.slice(i).match(/^(\d+\.?\d*|\.\d+)(%?)/);
      if (m) {
        out.push({ type: 'num', v: Number(m[1]) / (m[2] ? 100 : 1) });
        i += m[0].length;
        continue;
      }
      m = s.slice(i).match(/^[A-Za-z]+/);
      if (m) {
        const word = m[0];
        if (word.toLowerCase() === 'exp') out.push({ type: 'fn', v: 'exp' });
        else [...word].forEach((ch) => out.push({ type: 'id', v: ch }));   // nt = n·t
        i += word.length;
        continue;
      }
      if ('+-*/^()'.includes(c)) { out.push({ type: 'op', v: c }); i++; continue; }
      fail(`The tool can’t read “${c}”. Use numbers, one letter for x, e, + − * / ^ and parentheses.`);
    }
    return out;
  }

  function parseTree(tokens) {
    let i = 0;
    const peek = () => tokens[i];
    const next = () => tokens[i++];
    const isOp = (t, v) => t && t.type === 'op' && t.v === v;
    const startsFactor = (t) => t && (t.type === 'num' || t.type === 'id' || t.type === 'fn' || isOp(t, '('));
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
        else if (startsFactor(t)) n = { t: 'mul', a: n, b: power() };   // 100(1.05)^x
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
      if (isOp(peek(), '^')) { next(); return { t: 'pow', a: base, b: exponent() }; }
      return base;
    }
    /* What students write after ^ without parentheses: 12t, -0.05t, 2x.
       A number and the letters written right after it stay together. */
    function exponent() {
      let negative = false;
      while (isOp(peek(), '-') || isOp(peek(), '+')) { if (next().v === '-') negative = !negative; }
      let n = power();
      while (startsFactor(peek())) n = { t: 'mul', a: n, b: power() };
      return negative ? { t: 'neg', a: n } : n;
    }
    function primary() {
      const t = next();
      if (!t) fail('The equation ends too soon.');
      if (t.type === 'num') return { t: 'num', v: t.v };
      if (t.type === 'id') return t.v === 'e' ? { t: 'e' } : { t: 'var', name: t.v };
      if (t.type === 'fn') { expect('('); const a = expr(); expect(')'); return { t: 'pow', a: { t: 'e' }, b: a }; }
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
      case 'e': return Math.E;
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

  /** Split a product/quotient into its factors, each with power +1 or −1. */
  function factorsOf(n, inv, out) {
    if (n.t === 'mul') { factorsOf(n.a, inv, out); factorsOf(n.b, inv, out); }
    else if (n.t === 'div') { factorsOf(n.a, inv, out); factorsOf(n.b, !inv, out); }
    else if (n.t === 'neg') { out.push({ n: { t: 'num', v: -1 }, inv: false }); factorsOf(n.a, inv, out); }
    else out.push({ n, inv });
    return out;
  }

  /* 1 + r/n, or 1 − r/n, written out: the base of compound interest */
  function compoundBase(n) {
    if ((n.t !== 'add' && n.t !== 'sub') || n.a.t !== 'num' || n.a.v !== 1) return null;
    const q = n.b;
    if (q.t !== 'div' || varsIn(q).size) return null;
    return { dir: n.t === 'add' ? 1 : -1, r: constVal(q.a), n: constVal(q.b) };
  }

  /**
   * Read an equation into one of the three situations. Throws with a
   * message students can act on when it can't.
   */
  function parseEquation(text) {
    const parts = text.split('=');
    if (parts.length > 2) fail('Use only one = sign.');
    const rhs = parts[parts.length - 1];
    const lhs = parts.length === 2 ? parts[0].trim() : '';

    const tree = parseTree(tokenize(rhs));
    const names = [...varsIn(tree)];
    if (!names.length) fail('There is no variable such as x or t in the equation.');
    if (names.length > 1) {
      const keep = ['x', 't'].find((v) => names.includes(v)) || names[names.length - 1];
      const others = names.filter((v) => v !== keep);
      const list = others.length > 1 ? `${others.slice(0, -1).join(', ')} and ${others[others.length - 1]}` : others[0];
      fail(`Put numbers in for ${list}, keeping only ${keep} as a letter (or fill in the fields under “Choose a situation”).`);
    }
    const vx = names[0];
    let vy = '';
    if (lhs) {
      const m = lhs.match(/^([A-Za-z])$/) || lhs.match(/^([A-Za-z]\s*\(\s*[A-Za-z]\s*\))$/);
      if (!m) fail('The left side should be one letter, like y or A (or f(x)).');
      vy = m[1].replace(/\s+/g, '');
      if (vy === vx) fail(`${vx} can’t be on both sides of the equation.`);
    }

    let a = 1;
    const powers = [];
    for (const f of factorsOf(tree, false, [])) {
      if (!varsIn(f.n).size) {
        const v = constVal(f.n);
        a = f.inv ? a / v : a * v;
        continue;
      }
      if (f.n.t !== 'pow' || varsIn(f.n.a).size) {
        fail(`This isn’t an exponential equation: ${vx} has to be in the exponent, like y = 100(1.05)^${vx}, with nothing added outside the power.`);
      }
      const l = linear(f.n.b);
      if (!l) fail(`The exponent should be a number times ${vx}, like ${vx}, ${vx}/3 or 12${vx}.`);
      if (!l.c) fail(`The exponent should be a number times ${vx}, like ${vx}, ${vx}/3 or 12${vx}.`);
      powers.push({ base: f.n.a, c: f.inv ? -l.c : l.c, d: f.inv ? -l.d : l.d });
    }
    if (!powers.length) fail(`This isn’t an exponential equation: ${vx} has to be in the exponent.`);

    let res;
    if (powers.length === 1 && powers[0].base.t === 'e') {
      const p = powers[0];
      a *= Math.exp(p.d);
      res = { mode: 'continuous', dir: p.c < 0 ? -1 : 1, r: Math.abs(p.c) };
    } else if (powers.length === 1 && compoundBase(powers[0].base) && !powers[0].d
      && near(powers[0].c, compoundBase(powers[0].base).n) && compoundBase(powers[0].base).n > 0) {
      const cb = compoundBase(powers[0].base);
      if (cb.r < 0) fail('Write a decrease as 1 − r/n with a positive rate.');
      res = { mode: 'compound', dir: cb.dir, r: cb.r, n: cb.n };
    } else {
      let g = 1;
      for (const p of powers) {
        const b = constVal(p.base);
        if (!(b > 0)) fail('The base of the power (the number being raised) has to be more than 0.');
        a *= Math.pow(b, p.d);
        g *= Math.pow(b, p.c);
      }
      if (powers.length === 1) {
        const p = powers[0];
        let b = constVal(p.base);
        let c = p.c;
        if (c < 0) { b = 1 / b; c = -c; }
        res = { mode: 'simple', b, k: 1 / c };
      } else {
        res = { mode: 'simple', b: g, k: 1 };
      }
    }
    if (!(a > 0) || !Number.isFinite(a)) fail('The starting amount (the number in front) has to be more than 0.');
    if (res.mode === 'compound' && 1 + res.dir * res.r / res.n <= 0) fail('With that rate, the amount would drop below 0 in one period.');
    res.a = a;
    res.vx = vx;
    res.vy = vy || DEFAULT_VARS[res.mode][1];
    return res;
  }

  /** Put a parsed equation into the fields. */
  function fillFields(p) {
    modeSel.value = p.mode;
    showModeFields();
    if (p.mode === 'simple') {
      $('sA').value = niceText(p.a);
      $('sB').value = niceText(p.b);
      setRadio('sDir', p.b >= 1 ? 1 : -1);
      $('sR').value = String(Number((Math.abs(p.b - 1) * 100).toFixed(4)));
      $('sK').value = niceText(p.k);
      state.simpleSource = 'b';
    } else if (p.mode === 'compound') {
      $('cP').value = niceText(p.a);
      setRadio('cDir', p.dir);
      $('cR').value = plain(p.r * 100);
      const opt = [...$('cN').options].find((o) => Number(o.value) === p.n);
      $('cN').value = opt ? opt.value : 'custom';
      $('cNCustom').value = opt ? '' : plain(p.n);
      $('cNCustomWrap').hidden = !!opt;
    } else {
      $('kP').value = niceText(p.a);
      setRadio('kDir', p.dir);
      $('kR').value = plain(p.r * 100);
    }
    state.parsedVars = { mode: p.mode, vx: p.vx, vy: p.vy };
  }

  const MODE_NAMES = { simple: 'simple growth or decay', compound: 'compound interest', continuous: 'continuous growth or decay' };

  /** Read the equation field into the fields. Returns false when it can't. */
  function fillFromEquation() {
    const text = eqInput.value.trim();
    if (!text) return true;
    try {
      const p = parseEquation(text);
      fillFields(p);
      state.eqParsedText = text;
      eqInput.removeAttribute('aria-invalid');
      let msg = `Read as ${MODE_NAMES[p.mode]}. The fields are filled in.`;
      if (/\^\s*[-+]?[\w.]+\s*\/\s*[\d.]/.test(text)) msg += ' Tip: put an exponent with a fraction in parentheses, like (2)^(x/3).';
      setEqMsg(msg, 'ok');
      return true;
    } catch (e) {
      eqInput.setAttribute('aria-invalid', 'true');
      setEqMsg(e.message, 'error');
      return false;
    }
  }

  function setEqMsg(text, kind) {
    eqMsg.textContent = text;
    eqMsg.className = 'eq-msg' + (kind ? ` is-${kind}` : '');
  }

  /* ---------- the form ---------- */

  function setPending(on) { pendingNote.hidden = !on || !state.model; }

  function clearFieldErrors() {
    form.querySelectorAll('[aria-invalid="true"]').forEach((el) => { if (el !== eqInput) el.removeAttribute('aria-invalid'); });
    formMsg.textContent = '';
  }

  /** Graph it: read the form, rebuild everything, scroll back up to the graph. */
  function submit() {
    if (form.contains(document.activeElement)) document.activeElement.blur();   // a box still being typed in is read now
    if (eqInput.value.trim() && eqInput.value.trim() !== state.eqParsedText && !fillFromEquation()) {
      eqInput.focus();
      return;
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
    frame.classList.toggle('is-decay', !!m && m.g < 1);   // green for growth, red for decay
    if (m) {
      eqInput.value = equationPlain(m);
      state.eqParsedText = eqInput.value;
    }
    state.graphed = m ? formNow() : null;
    setPending(false);
    startBox.hidden = !!m;
    pairsScroll.hidden = !m;
    tableK = null;
    pairsEl.innerHTML = '';
    state.homeView = m ? homeView(m) : { ...DEFAULT_VIEW };
    state.view = { ...state.homeView };
    fitPanel();
    renderEquationBar();
    if (!setView(state.homeView)) { state.homeView = { ...DEFAULT_VIEW }; setView(state.homeView); }
    render();
    say();
  }

  /* pressing Graph it must not take the cursor out of a box first: the box's
     message would move the button away from under the pointer */
  $('submitBtn').addEventListener('mousedown', (e) => e.preventDefault());

  form.addEventListener('submit', (e) => { e.preventDefault(); submit(); });

  form.addEventListener('input', (e) => {
    if (e.target !== eqInput) setPending(true);
    if (e.target.getAttribute('aria-invalid') === 'true' && e.target !== eqInput) e.target.removeAttribute('aria-invalid');
  });
  form.addEventListener('change', (e) => { if (e.target !== eqInput) setPending(true); });

  modeSel.addEventListener('change', () => {
    state.parsedVars = null;
    showModeFields();
  });

  $('cN').addEventListener('change', () => { $('cNCustomWrap').hidden = $('cN').value !== 'custom'; });

  /* simple growth: the rate and b stay in step (b = 1 + r or 1 − r) */
  function syncBFromRate() {
    const r = parseNum($('sR').value);
    if (Number.isFinite(r) && r >= 0) $('sB').value = plain(1 + radioVal('sDir') * r / 100);
  }
  $('sR').addEventListener('input', () => { state.simpleSource = 'rate'; syncBFromRate(); });
  form.querySelectorAll('input[name="sDir"]').forEach((r) => r.addEventListener('change', () => { state.simpleSource = 'rate'; syncBFromRate(); }));
  $('sB').addEventListener('input', () => {
    state.simpleSource = 'b';
    const b = parseNum($('sB').value);
    if (Number.isFinite(b) && b > 0) {
      setRadio('sDir', b >= 1 ? 1 : -1);
      $('sR').value = String(Number((Math.abs(b - 1) * 100).toFixed(4)));
    }
  });

  /* the equation field fills the fields on the button, or on clicking away */
  $('eqFill').addEventListener('click', fillFromEquation);
  eqInput.addEventListener('blur', () => {
    if (eqInput.value.trim() && eqInput.value.trim() !== state.eqParsedText) fillFromEquation();
  });
  eqInput.addEventListener('input', () => setEqMsg('', ''));

  /* ---------- examples ---------- */

  const EXAMPLES = [
    { label: 'Bacteria doubling every 3 hours', eq: 'y = 50(2)^(x/3)', table: [0, 24, 3], units: ['hours', 'cells'], dec: 0 },
    { label: '$1,000 at 6% compounded monthly', eq: 'A = 1000(1 + 0.06/12)^(12t)', table: [0, 20, 1], units: ['years', '$'], dec: 2 },
    { label: 'A $25,000 car losing 15% a year', eq: 'y = 25000(0.85)^x', table: [0, 10, 1], units: ['years', '$'], dec: 2 },
    { label: 'Carbon-14: half-life of 5,730 years', eq: 'y = 100(0.5)^(t/5730)', table: [0, 34380, 5730], units: ['years', 'grams'], dec: 2 },
    { label: '$500 growing continuously at 4%', eq: 'A = 500e^(0.04t)', table: [0, 20, 1], units: ['years', '$'], dec: 2 },
  ];

  function loadExample(ex) {
    eqInput.value = ex.eq;
    if (!fillFromEquation()) return;
    [$('tFrom').value, $('tTo').value, $('tStep').value] = ex.table.map(String);
    [$('xUnits').value, $('yUnits').value] = ex.units;
    $('tDec').value = String(ex.dec);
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

  /* ------------------------------------------------------------------
     5. The graph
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
    for (const [p, q] of checks) {
      if (p === 0) { if (q < 0) return null; continue; }
      const t = q / p;
      if (p < 0) { if (t > t1) return null; if (t > t0) t0 = t; } else { if (t < t0) return null; if (t < t1) t1 = t; }
    }
    return [x1 + t0 * dx, y1 + t0 * dy, x1 + t1 * dx, y1 + t1 * dy];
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

  /** "+12.10" beside a step, on the open side of the curve (side 0), or on the other side
      (side 1) where the first has no room. Returns why it could not be placed, if it couldn't. */
  function labelStep(s, side) {
    const { ml, mt, pw, ph, fs } = geom;
    const text = signed(fy(s.d), s.d);
    const w = textWidth(text, fs), h = fs * 0.8, gap = fs * 0.22;
    const mid = (clamp(s.Y1, mt, mt + ph) + clamp(s.Y2, mt, mt + ph)) / 2;
    const up = s.d > 0;
    const [x, cy] = side
      ? [s.X - gap - w, up ? s.Y2 - h / 2 - gap : s.Y2 + h / 2 + gap]
      : [s.X + gap, up ? Math.max(mid, s.Y2 + h / 2 + gap) : Math.min(mid, s.Y2 - h / 2 - gap)];
    const box = [x, cy - h / 2, x + w, cy + h / 2];
    if (box[0] < ml || box[2] > ml + pw || box[1] < mt || box[3] > mt + ph) return 'edge';
    if (overlap(box, lineBoxes) > w * h * 0.03) return 'line';
    if (overlap([box[0] - gap, box[1], box[2] + gap, box[3]], labelBoxes) > 0) return 'label';
    labelBoxes.push(box);
    el('text', { class: 'step-label halo', x, y: cy, 'font-size': fs, 'dominant-baseline': 'central' }, scene, text);
    return '';
  }

  /** "Linear: +10 each step" at the right-hand end of the dashed line, where it covers the least. */
  function labelLinear(seg, d1) {
    const { ml, mt, pw, ph, fs, sx, sy } = geom;
    const text = `Linear: ${signed(fy(d1), d1)} each step`;
    const w = textWidth(text, fs), h = fs * 0.85;
    let best = null;
    for (let i = 0; i <= 12; i++) {
      const at = 1 - i * 0.05;                         // from the right-hand end, back along the line
      const X = sx(seg[0] + (seg[2] - seg[0]) * at), Y = sy(seg[1] + (seg[3] - seg[1]) * at);
      for (const off of [0.9, -0.9, 1.5, -1.5, 2.2, 3, 4]) {
        const right = clamp(X, ml + w + 6, ml + pw - 6), cy = Y + off * fs;
        const box = [right - w, cy - h / 2, right, cy + h / 2];
        if (box[1] < mt || box[3] > mt + ph) continue;
        const cost = overlap(box, lineBoxes) * 5 + i * 40 + Math.abs(off) * 20;
        if (!best || cost < best.cost) best = { box, right, cy, cost };
      }
    }
    if (!best) return;
    labelBoxes.push(best.box);
    el('text', { class: 'linear-label halo', x: best.right, y: best.cy, 'font-size': fs, 'text-anchor': 'end', 'dominant-baseline': 'central' }, scene, text);
  }

  let animStart = 0;

  /** An axis title: x (hours), with the letter in italics. */
  function axisTitle(attrs, letter, units) {
    const node = el('text', attrs, scene);
    el('tspan', { 'font-style': 'italic' }, node, letter);
    if (units) node.appendChild(document.createTextNode(` (${units})`));
  }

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
    const clip = el('clipPath', { id: 'egClip' }, defs);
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
    const xName = m ? m.vx : 'x';
    const yName = m ? m.vy : 'y';
    const xUnits = m ? m.xUnits || (m.mode === 'compound' ? 'years' : '') : '';
    const yUnits = m ? m.yUnits : '';
    axisTitle({
      class: 'axis-title', x: ml + pw / 2, y: H - titleFs * 0.65, 'font-size': titleFs,
      'text-anchor': 'middle', 'dominant-baseline': 'central',
    }, xName, xUnits);
    const ty = mt + ph / 2;
    axisTitle({
      class: 'axis-title', x: titleFs * 0.65, y: ty, 'font-size': titleFs,
      'text-anchor': 'middle', 'dominant-baseline': 'central', transform: `rotate(-90 ${titleFs * 0.65} ${ty})`,
    }, yName, yUnits);

    boxSize.innerHTML = `Each box: <b>${tickText(xStep, xStep, bigX)}</b> across, <b>${tickText(yStep, yStep, bigY)}</b> up`;
    winLabels[0].innerHTML = vi(xName);
    winLabels[1].innerHTML = vi(yName);

    lineBoxes = [];
    labelBoxes = [];
    if (m) {
      const plot = el('g', { 'clip-path': 'url(#egClip)' }, scene);
      const lo = mt - 4 * ph;
      const hi = mt + 5 * ph;
      const pyOf = (y) => clamp(sy(y), lo, hi);
      const { from, step } = m.table;

      /* compare with linear: the first step's change, added every step */
      let linear = null;
      if (state.showLinear) {
        const y0 = m.f(from);
        const d1 = m.f(from + step) - y0;
        const line = (x) => y0 + (d1 / step) * (x - from);
        el('line', { class: 'linear-line', x1: sx(v.xmin), y1: pyOf(line(v.xmin)), x2: sx(v.xmax), y2: pyOf(line(v.xmax)) }, plot);
        const seg = clipLine(v.xmin, line(v.xmin), v.xmax, line(v.xmax), v);
        if (seg) {
          noteLine(sx(seg[0]), sy(seg[1]), sx(seg[2]), sy(seg[3]));
          linear = [seg, d1];
        }
      }

      /* the curve, one sample every 2px */
      const N = Math.max(2, Math.ceil(pw / 2));
      let d = '';
      let down = false;
      let last = null;
      for (let i = 0; i <= N; i++) {
        const x = v.xmin + (i / N) * xr;
        const y = m.f(x);
        if (!Number.isFinite(y)) { down = false; continue; }
        d += `${down ? 'L' : 'M'}${sx(x).toFixed(1)},${pyOf(y).toFixed(1)}`;
        down = true;
        if (i % 4 === 0) {
          const now = [sx(x), pyOf(y)];
          if (last && y < v.ymax && y > v.ymin) noteLine(...last, ...now);
          last = now;
        }
      }
      const path = el('path', { class: 'fn-line', d }, plot);
      if (state.animate) { animStart = performance.now(); state.animate = false; }
      const since = performance.now() - animStart;
      if (since < 1000) {
        const len = path.getTotalLength();
        path.style.setProperty('--len', len);
        path.style.strokeDasharray = len;
        path.style.animationDelay = `${-since}ms`;
        path.classList.add('is-drawing');
      }

      /* the change each step, for every row in view (rows never run out):
         a dashed run, then a rise up (or down) */
      const stepPx = (pw / xr) * step;
      const [ka, kb] = visibleK();
      if (state.showSteps && stepPx >= 6) {
        const steps = [];
        for (let k = ka; k <= kb + 1; k++) {
          if (!changeShown(k)) continue;
          const b = rowK(k);
          if (!Number.isFinite(b.y) || !Number.isFinite(b.py)) continue;
          const ax = xOfK(k - 1);
          el('line', { class: 'step-run', x1: sx(ax), y1: pyOf(b.py), x2: sx(b.x), y2: pyOf(b.py) }, plot);
          el('line', { class: 'step-rise', x1: sx(b.x), y1: pyOf(b.py), x2: sx(b.x), y2: pyOf(b.y) }, plot);
          lineBoxes.push([sx(b.x) - 3, Math.min(pyOf(b.py), pyOf(b.y)), sx(b.x) + 3, Math.max(pyOf(b.py), pyOf(b.y))]);
          steps.push({ X: sx(b.x), Y1: pyOf(b.py), Y2: pyOf(b.y), d: b.d });
        }
        if (linear) labelLinear(...linear);      // first, so the step labels keep clear of it
        if (steps.length <= 80) {                 // the last steps get their label first
          const left = steps.reverse().filter((s) => /edge|line/.test(labelStep(s, 0)));
          left.forEach((s) => labelStep(s, 1));
        }
      } else if (linear) {
        labelLinear(...linear);
      }

      /* the rows' points, when they don't crowd each other */
      if (stepPx >= fs * 0.7) {
        for (let k = ka; k <= kb; k++) {
          const x = xOfK(k);
          const y = m.f(x);
          if (Number.isFinite(y)) el('circle', { class: 'pt-mark', cx: sx(x), cy: pyOf(y), r: fs * 0.24 }, plot);
        }
      }

      drawArcs();

      if (state.sel) {
        const y = yAt(state.sel);
        el('circle', { class: 'sel-ring', cx: sx(state.sel.x), cy: pyOf(y), r: fs * 0.6 }, plot);
      }

      svg.setAttribute('aria-label', `Graph of ${equationPlain(m)} for ${m.vx} from ${fmt(v.xmin, 4)} to ${fmt(v.xmax, 4)} and ${m.vy} from ${fmt(v.ymin, 4)} to ${fmt(v.ymax, 4)}`);
    } else {
      svg.setAttribute('aria-label', `Empty graph, x from ${fmt(v.xmin, 4)} to ${fmt(v.xmax, 4)}, y from ${fmt(v.ymin, 4)} to ${fmt(v.ymax, 4)}`);
    }
    drawHover();
  }

  /* average rates of change: a blue dotted line (nothing behind it, so the
     curve stays in sight), open end rings, and a leader to the bubble */
  function drawArcs() {
    renderBubbles();
    const { sx, sy, fs } = geom;
    const plot = el('g', { 'clip-path': 'url(#egClip)' }, scene);
    for (const a of state.arcs) {
      const g = el('g', {}, plot);
      const x1 = sx(a.p1.x), y1 = sy(yAt(a.p1)), x2 = sx(a.p2.x), y2 = sy(yAt(a.p2));
      if (a.box) {
        el('line', { class: 'arc-leader', x1: (x1 + x2) / 2, y1: (y1 + y2) / 2, x2: a.box.left + a.box.w / 2, y2: a.box.top + a.box.h / 2 }, g);
      }
      el('line', { class: 'arc-line', x1, y1, x2, y2 }, g);
      el('circle', { class: 'arc-end', cx: x1, cy: y1, r: fs * 0.38 }, g);
      el('circle', { class: 'arc-end', cx: x2, cy: y2, r: fs * 0.38 }, g);
      noteLine(x1, y1, x2, y2);
    }
  }

  /* the hover dot and its coordinates */
  function drawHover() {
    hoverLayer.replaceChildren();
    const p = state.hot;
    const m = state.model;
    if (!p || !m || !geom) return;
    const { sx, sy, fs, ml, mt, pw, ph } = geom;
    const y = yAt(p);
    const X = sx(p.x), Y = sy(y);
    if (X < ml - 1 || X > ml + pw + 1 || Y < mt - 1 || Y > mt + ph + 1) return;
    el('circle', { class: 'hover-dot' + (isRow(p) ? '' : ' is-trace'), cx: X, cy: Y, r: fs * 0.4 }, hoverLayer);

    const g = el('g', {}, hoverLayer);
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

  /** The point under the pointer: the nearest row, else where the curve crosses a grid line. */
  function pickAt(px, py) {
    const m = state.model;
    if (!m || !geom) return null;
    const { sx, sy, fs, ml, mt, pw, ph, xStep } = geom;
    const v = state.view;
    const thr = Math.max(fs * 1.4, 22);
    let best = null;
    const consider = (x, k, bias) => {
      const X = sx(x), Y = sy(m.f(x));
      if (X < ml - 2 || X > ml + pw + 2 || Y < mt - 2 || Y > mt + ph + 2) return;
      const dist = Math.hypot(X - px, Y - py) * bias;
      if (dist <= thr && (!best || dist < best.dist)) best = { x, k, dist };
    };
    const xData = v.xmin + ((px - ml) / pw) * (v.xmax - v.xmin);
    const { from, step } = m.table;
    const kc = Math.round((xData - from) / step);
    const span = Math.min(60, Math.ceil(thr / Math.max(1e-9, (pw / (v.xmax - v.xmin)) * step)) + 1);
    for (let k = kc - span; k <= kc + span; k++) consider(xOfK(k), k, 0.75);
    const xg = Number((Math.round(xData / xStep) * xStep).toPrecision(12));
    consider(xg, null, 1);
    if (!best) return null;
    const k = best.k !== null ? best.k : kOfX(best.x);   // a grid junction can be a row too
    return k === null ? { x: best.x, k: null } : rowPoint(k);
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
      if (bad) inp.setAttribute('aria-invalid', 'true');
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

  /** The view right after Graph it: the x range set up below, every y in it (the
      ends are the smallest and largest, since a·bˣ only rises or only falls), and 0. */
  function homeView(m) {
    const { from, to } = m.table;
    const xs = niceStep(to - from, 10);
    const xmin = Math.floor(from / xs + 1e-9) * xs;
    const xmax = Math.ceil((to + (to - from) * 0.04) / xs - 1e-9) * xs;
    const ys = [m.f(from), m.f(to)].filter(Number.isFinite);
    const lo = Math.min(0, ...ys);
    let hi = Math.max(0, ...ys);
    if (hi - lo < 1e-9) hi = lo + 1;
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
  $('showLinear').addEventListener('change', (e) => { state.showLinear = e.target.checked; render(); });

  /* ------------------------------------------------------------------
     6. The table
     ------------------------------------------------------------------ */

  const isMoney = (m) => CURRENCY.test(m.yUnits) || /^(dollars?|euros?|pounds?|shekels?|rupees?)$/i.test(m.yUnits);

  /** A y value: money with its cents, whole numbers whole, and the same number of decimals for the rest. */
  function fy(v) {
    const m = state.model;
    const r = roundTo(v, m.dec);
    if (!Number.isFinite(v) || (r === 0 && v !== 0)) return fmt(v, m.dec);
    if (isMoney(m)) return fmt(r, m.dec, true);
    if (near(Math.round(v), v)) return fmt(Math.round(v), 0);
    return fmt(r, near(roundTo(v, m.show), v) ? m.show : m.dec, true);
  }

  /** The box for row k, if it is in the table now. */
  const pairBtn = (k) => (tableK && k >= tableK.k0 && k <= tableK.k1 ? pairsEl.children[k - tableK.k0 + 1] : null);

  /** Fill the table with rows k0 to k1 (a head, then one box per row). */
  function renderTable(k0, k1) {
    const m = state.model;
    tableK = { k0, k1, left: leftK() };
    let html = `<div class="pair pair--head" aria-hidden="true"><span>${vi(m.vx)}</span><span>${vi(m.vy)}</span><span class="c-dh">Change\neach step</span><span>Ratio</span></div>`;
    for (let k = k0; k <= k1; k++) {
      const r = rowK(k);
      const xs = fmtX(r.x);
      const ys = fy(r.y);
      const shown = changeShown(k);
      const ok = shown && Number.isFinite(r.d);
      const ds = ok ? signed(fy(r.d), r.d) : '—';
      const rs = shown && Number.isFinite(r.ratio) ? fmt(r.ratio, 4) : '';
      html += `<button type="button" class="pair" data-k="${k}" aria-label="${esc(`${m.vx} = ${xs}, ${m.vy} = ${ys}${ok ? `, change ${ds}` : ''}${rs ? `, ratio ${rs}` : ''}. See the work.`)}">`
        + `<span class="c-x">${xs}</span><span class="c-y">${ys}</span>`
        + `<span class="c-d${ok ? '' : ' none'}">${ds}</span>`
        + `<span class="c-r${rs ? '' : ' none'}">${rs ? `× ${rs}` : '—'}</span></button>`;
    }
    pairsEl.innerHTML = html;
    if (state.hot && isRow(state.hot)) { const b = pairBtn(state.hot.k); if (b) b.classList.add('is-hot'); }
    markSelected();
  }

  /** Make sure rows ka to kb are in the table, with rows to spare on both sides
      so a drag rebuilds it only now and then. Zoomed far out, only the first
      rows in view are needed (the table shows a dozen or so at a time). */
  function ensureTable(ka, kb) {
    const left = leftK();               // no rows before this one
    ka = Math.max(ka, left);
    kb = Math.max(ka, Math.min(kb, ka + TABLE_MAX / 5 - 1));
    if (tableK && tableK.left === left && ka >= tableK.k0 && kb <= tableK.k1) return;
    const n = kb - ka + 1;
    const spare = Math.min(Math.max(n, 30), Math.floor((TABLE_MAX - n) / 2));
    renderTable(Math.max(left, ka - spare), kb + spare);
  }

  /** The table holds the rows on the graph. */
  function coverView() {
    const [ka, kb] = visibleK();
    ensureTable(ka, Math.max(ka, kb));
  }

  /** Run fn (which may rebuild the table) without moving box k on the screen. */
  function keepBoxPlace(k, fn) {
    if (!state.model) return;
    const pos = (b) => b.offsetTop - pairsScroll.scrollTop;
    const b0 = Number.isInteger(k) ? pairBtn(k) : null;
    const before = b0 ? pos(b0) : null;
    fn();
    const b1 = Number.isInteger(k) ? pairBtn(k) : null;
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
    const [ka, kb] = visibleK();
    renderTable(ka, clamp(kb, ka, ka + 60));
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
    const b = pairBtn(k);
    const head = pairsEl.firstElementChild;
    if (!b || !head) return;
    pairsScroll.scrollTop = b.offsetTop - head.offsetHeight;
  }

  /** Dragging or zooming the graph scrolls the table to match: the first row in view comes first. */
  function syncTable() {
    if (!state.model) return;
    coverView();
    scrollTableTo(Math.max(visibleK()[0], leftK()));
    sizeColumns();
  }

  /** Scroll the table (only the table, never the page) so box b shows. */
  function revealPair(b) {
    const head = pairsEl.firstElementChild;
    const r = b.getBoundingClientRect();
    const s = pairsScroll.getBoundingClientRect();
    const h = head.getBoundingClientRect();
    const top = s.top + h.height;
    if (r.top < top) pairsScroll.scrollTop -= top - r.top;
    else if (r.bottom > s.bottom) pairsScroll.scrollTop += r.bottom - s.bottom;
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
    if (prev && p && prev.k === p.k && near(prev.x, p.x)) return;
    state.hot = p;
    if (p && pan) showPoint(p, from);
    pairsEl.querySelectorAll('.pair.is-hot').forEach((b) => b.classList.remove('is-hot'));
    if (p && isRow(p)) {
      if (from !== 'table') ensureTable(p.k, p.k);
      const b = pairBtn(p.k);
      if (b) {
        b.classList.add('is-hot');
        if (from !== 'table') revealPair(b);
      }
    }
    drawHover();
  }

  const pairFrom = (e) => {
    const b = e.target.closest('button.pair');
    return b ? rowPoint(Number(b.dataset.k)) : null;
  };

  /* Pointing at a box lights it and shows its dot when the dot is on the
     graph; the graph never moves on a hover. A box that only slides under
     a still pointer (the table scrolled, by the wheel or along with the
     graph) changes nothing. Clicking a box whose point is off the graph
     moves the graph to it. */
  let tablePtr = null;
  pairsEl.addEventListener('pointermove', (e) => { tablePtr = [e.clientX, e.clientY]; });
  pairsEl.addEventListener('pointerover', (e) => {
    const p = pairFrom(e);
    if (!p) return;
    if (tablePtr && tablePtr[0] === e.clientX && tablePtr[1] === e.clientY) return;
    setHot(p, 'table');
  });
  pairsEl.addEventListener('click', (e) => {
    const p = pairFrom(e);
    if (!p) return;
    if (showPoint(p, 'table')) render();   // draw the new window now, so the bubble lands in the right place
    clickPoint(p);
  });
  pairsEl.addEventListener('focusin', (e) => { const p = pairFrom(e); if (p) setHot(p, 'table'); });
  pairsEl.addEventListener('pointerleave', () => { tablePtr = null; if (state.hotFrom === 'table') setHot(null); });
  pairsEl.addEventListener('focusout', () => { if (state.hotFrom === 'table') setHot(null); });

  /* ------------------------------------------------------------------
     7. Points: the math for one, the average rate of change for two
     ------------------------------------------------------------------ */

  function markSelected() {
    pairsEl.querySelectorAll('.pair.is-selected').forEach((b) => b.classList.remove('is-selected'));
    if (state.sel && isRow(state.sel)) {
      const b = pairBtn(state.sel.k);
      if (b) b.classList.add('is-selected');
    }
  }

  function clickPoint(p) {
    stopPlay();
    if (state.sel && !near(state.sel.x, p.x)) {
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

  const approx6 = (v) => (near(roundTo(v, 6), v) ? '=' : '≈');
  const paren = (s) => (s.startsWith('−') ? `(${s})` : s);

  /** A number put in for a letter: boxed in the color of the curve. */
  const subv = (val, was) => `<span class="w-sub" title="${esc(was)}">${val}</span>`;

  /** One piece of a line: a long line wraps only between pieces. */
  const piece = (html) => `<span class="w-piece">${html}</span>`;

  /** From the start: y = a(b)^(…x…) = a × (the factor so far) = y. */
  function fromStartHTML(p) {
    const m = state.model;
    const y = yAt(p);
    const X = subv(paren(fmtX(p.x)), m.vx);
    let power;
    let factor;
    let s1 = '=';
    if (m.mode === 'simple') {
      const { p: cp, q: cq } = expoParts(m.k);
      const top = cp === 1 ? X : `${fmt(cp, 6)}·${X}`;
      power = `(${numHTML(m.b)})${sup(cq === 1 ? top : `${top}/${cq}`)}`;
      factor = Math.pow(m.b, p.x / m.k);
    } else if (m.mode === 'compound') {
      power = `(${fmtF(m.base)})${sup(m.n === 1 ? X : `${fmt(m.n, 6)}·${X}`)}`;
      factor = Math.pow(m.base, m.n * p.x);
      s1 = approx6(m.base);
    } else {
      power = `<i>e</i>${sup(`${m.dir < 0 ? '−' : ''}${fmt(m.r, 6)}·${X}`)}`;
      factor = Math.exp(m.dir * m.r * p.x);
    }
    const parts = [piece(`${vi(m.vy)} ${s1} ${lead(m.a)}${power}`)];
    if (!near(m.a, 1)) parts.push(piece(`${approx6(factor)} ${fmt(m.a, 6)} × ${fmtF(factor)}`));
    parts.push(piece(`${eqSign(y)} <b>${fy(y)}</b>`));
    return parts.join(' ');
  }

  /** From the row before: y = (the y before) × (the factor for one step) = y, and the change. */
  function fromPrevHTML(p) {
    const m = state.model;
    const r = rowK(p.k);
    const exact = near(rounded(r.py), r.py) && near(roundTo(r.ratio, 6), r.ratio) && near(rounded(r.y), r.y);
    return [
      piece(`${vi(m.vy)} = ${subv(fy(r.py), `${m.vx} = ${fmtX(xOfK(p.k - 1))}`)} × ${fmtF(r.ratio)}`),
      piece(`${exact ? '=' : '≈'} <b>${fy(r.y)}</b>`),
      piece(`<span class="w-chg" title="Change from the row before">${signed(fy(r.d), r.d)}</span>`),
    ].join(' ');
  }

  function pointWorkHTML(p) {
    let html = `<span class="w-lab">From the start</span><p class="w-line math">${fromStartHTML(p)}</p>`;
    if (isRow(p) && changeShown(p.k)) html += `<span class="w-lab">From the row before</span><p class="w-line math">${fromPrevHTML(p)}</p>`;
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

  const rateText = (rate) => `${yu(state.model, fy(rate))} per ${xu(state.model, 1)}`;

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

  function addArc(p, q) {
    const [p1, p2] = p.x < q.x ? [p, q] : [q, p];
    arcCount += 1;
    const a = { id: arcCount, p1, p2, fx: 0.05, fy: 0.05 };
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

  function makeBubble(a) {
    const m = state.model;
    const { rate } = arcRate(a);
    const b = document.createElement('div');
    b.className = 'bubble';
    b.tabIndex = 0;
    b.setAttribute('role', 'button');
    b.setAttribute('aria-label', `Average rate of change from ${m.vx} = ${fmtX(a.p1.x)} to ${fmtX(a.p2.x)}: ${rateText(rate)}. Press Enter to see the work.`);
    b.title = 'Click to see the work. Drag to move.';
    b.innerHTML = `<span class="bubble-value">${near(roundTo(rate, m.dec), rate) ? '' : '≈ '}${esc(rateText(rate))}</span>`
      + '<button type="button" class="bubble-x" aria-label="Remove this rate of change and its dotted line" title="Remove">✕</button>';
    bubblesEl.appendChild(b);
    a.el = b;

    b.querySelector('.bubble-x').addEventListener('click', (e) => { e.stopPropagation(); removeArc(a); });
    b.addEventListener('keydown', (e) => {
      if ((e.key === 'Enter' || e.key === ' ') && e.target === b) { e.preventDefault(); openWork({ type: 'arc', arc: a }); }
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
      if (d && !d.moved && e.type === 'pointerup') openWork({ type: 'arc', arc: a });
    };
    b.addEventListener('pointerup', end);
    b.addEventListener('pointercancel', end);
  }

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

  function removeArc(a) {
    remember();
    a.el.remove();
    state.arcs = state.arcs.filter((x) => x !== a);
    if (state.work && state.work.type === 'arc' && state.work.arc === a) closeWork();
    render();
  }

  function clearArcs() {
    state.arcs.forEach((a) => a.el.remove());
    state.arcs = [];
    arcCount = 0;
  }

  /* ------------------------------------------------------------------
     8. The work, beside the graph
     ------------------------------------------------------------------ */

  let workPrevShown = false;   // does it show "from the row before"?
  let playTimer = null;
  const playBtn = $('workPlay');

  function openWork(w) {
    state.work = w;
    work.hidden = false;
    fillWork();
    roomForWork();
    if (state.sel && isRow(state.sel)) { const row = pairBtn(state.sel.k); if (row) revealPair(row); }   // the table just got shorter
    say();
  }

  /** With no room for everything, the work comes first: the equation gives up its other lines. */
  function roomForWork() {
    panel.classList.remove('is-tight');
    if (state.work && panel.scrollHeight > panel.clientHeight + 1) panel.classList.add('is-tight');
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
    const isArc = w.type === 'arc';
    work.classList.toggle('is-arc', isArc);   // blue like the dotted line, else the curve's green or red
    const rowNav = !isArc && isRow(w.p);
    $('workPrev').hidden = !rowNav;
    $('workNext').hidden = !rowNav;
    playBtn.hidden = !rowNav;
    if (isArc) {
      workTitle.textContent = `Average rate of change, ${m.vx} = ${fmtX(w.arc.p1.x)} to ${fmtX(w.arc.p2.x)}`;
      workBody.innerHTML = arcWorkHTML(w.arc);
    } else {
      const p = w.p;
      // the same x and y as the table box (never a row number, which could disagree with it)
      workTitle.textContent = `${isRow(p) ? 'Point' : 'On the curve'} (${fmtX(p.x)}, ${fy(yAt(p))})`;
      workBody.innerHTML = pointWorkHTML(p);
      workPrevShown = isRow(p) && changeShown(p.k);
    }
  }

  /** The graph moved: a row at or before the start may gain (or lose) its "from the row before" line. */
  function refreshWorkRow() {
    const w = state.work;
    if (!w || w.type !== 'point' || !isRow(w.p) || w.p.k > 0) return;
    if (changeShown(w.p.k) !== workPrevShown) fillWork();
  }

  /** Show the math for row k (the rows never run out; the graph follows). */
  function showRow(k) {
    if (!Number.isFinite(state.model.f(xOfK(k)))) return false;
    const p = rowPoint(k);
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
    return showRow(w.p.k + dir);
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

  $('workPrev').addEventListener('click', () => { stopPlay(); stepWork(-1); });
  $('workNext').addEventListener('click', () => { stopPlay(); stepWork(1); });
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
     9. Undo, Start over, the message line, and start
     ------------------------------------------------------------------ */

  /** The one line over the graph: what to do next. */
  function say(text) {
    sayEl.textContent = text || (!state.model ? 'Pick an example, or press Set up.'
      : state.work && state.work.type === 'point' ? 'Click a second point for the average rate of change.'
        : 'Click a point or a row to see the work.');
  }

  /* Undo goes back one graph, or one average rate of change. A step holds
     the form as it was graphed, the window, and the averages on the graph. */
  const past = [];
  const FIELDS = [...form.elements].filter((el) => /^(INPUT|SELECT)$/.test(el.tagName));

  const formNow = () => JSON.stringify({
    fields: FIELDS.map((el) => (el.type === 'radio' ? el.checked : el.value)),
    source: state.simpleSource, vars: state.parsedVars, parsed: state.eqParsedText,
  });

  function putForm(text) {
    const o = JSON.parse(text);
    FIELDS.forEach((el, i) => { if (el.type === 'radio') el.checked = o.fields[i]; else el.value = o.fields[i]; });
    state.simpleSource = o.source;
    state.parsedVars = o.vars;
    state.eqParsedText = o.parsed;
    eqInput.removeAttribute('aria-invalid');
    setEqMsg('', '');
    clearFieldErrors();
    $('cNCustomWrap').hidden = $('cN').value !== 'custom';
    showModeFields();
  }

  function remember() {
    past.push({ form: state.graphed, view: { ...state.view }, arcs: state.arcs.map(({ p1, p2, fx, fy: top }) => ({ p1, p2, fx, fy: top })) });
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

  /* on a phone the work covers the bottom of the screen: it steps aside for the form */
  document.querySelector('.fg-head a').addEventListener('click', closeWork);
  form.addEventListener('focusin', () => { if (!work.hidden && getComputedStyle(work).position === 'fixed') closeWork(); });

  new ResizeObserver(() => render()).observe(graphWrap);
  window.addEventListener('resize', () => { fitPanel(); fitEquation(); syncTable(); });
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => { fitPanel(); fitEquation(); syncTable(); render(); });

  showModeFields();
  const BLANK = formNow();
  syncWinFields();
  syncActions();
  say();
  render();
})();
