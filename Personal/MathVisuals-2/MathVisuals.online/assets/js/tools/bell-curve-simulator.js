/* =========================================================
   Bell Curve Simulator
   Dots pile up one at a time. Then one press adds one layer:
   the mean, the bell curve, the SD lines. A number shows when
   its layer does. The Range Finder sets the share of the bell
   curve beside the share of the dots themselves.
   ========================================================= */
(() => {
  'use strict';

  const $ = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
  const SVGNS = 'http://www.w3.org/2000/svg';

  function svgEl(tag, attrs = {}, parent) {
    const e = document.createElementNS(SVGNS, tag);
    for (const k in attrs) e.setAttribute(k, attrs[k]);
    if (parent) parent.appendChild(e);
    return e;
  }

  // Up to `d` decimals, trailing zeros dropped, thousands separators, a real minus sign.
  function fmt(v, d = 2) {
    if (!isFinite(v)) return '—';
    const r = Math.round(v * 10 ** d) / 10 ** d;
    return (Object.is(r, -0) ? 0 : r).toLocaleString('en-US', { maximumFractionDigits: d }).replace('-', '−');
  }

  // z-score with an explicit sign: +1.25 / −0.50
  function fmtZ(z) {
    const r = Math.round(z * 100) / 100;
    return (r > 0 ? '+' : r < 0 ? '−' : '') + Math.abs(r).toFixed(2);
  }

  // Share → "68.27%" (always 2 decimals so 68.27, 95.45 and 99.73 line up)
  function fmtPct(p) { return `${(p * 100).toFixed(2)}%`; }

  // "= 74%", or "≈ 66.7%" when it had to be rounded
  function sharePct(part, all) {
    const p = (part / all) * 100, r = Math.round(p * 10) / 10;
    return `${Math.abs(p - r) < 1e-9 ? '=' : '≈'} ${fmt(r, 1)}%`;
  }

  function esc(s) {
    return String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }

  const MAX_EXACT_BINS = 81; // more possible values than this → group into bins
  const BIN_COUNT = 60;

  // ---------------- Elements ----------------
  const chart = $('#chart');
  const wrap = $('#chartWrap');
  const tooltip = $('#tooltip');
  const simBtn = $('#openSimBtn');
  const skipBtn = $('#skipBtn');
  const againBtn = $('#againBtn');
  const undoBtn = $('#undoBtn');

  // ---------------- State ----------------
  const NO_LAYERS = { mean: false, median: false, curve: false, sd: false };
  let sim = null;      // the current simulation (config + values + binning)
  let on = { ...NO_LAYERS };
  let sel = null;      // Range Finder: { a, b } in data units (±Infinity = no limit),
                       // plus k when it is "within k SDs of the mean"
  let stats = null;    // statistics, once every dot is on the graph
  let shown = 0;       // how many dots are on screen
  let inSel = null;    // per dot: 1 if it is inside the selection
  let animId = null;
  let L = null;        // pixel layout for the current chart size
  let layers = null;   // SVG groups

  // ---------------- Undo ----------------
  const past = [];
  function remember() {
    past.push({ sim, on: { ...on }, sel });
    if (past.length > 60) past.shift();
    undoBtn.setAttribute('aria-disabled', 'false');
  }
  undoBtn.addEventListener('click', () => {
    if (!past.length) return;
    stopAnimation();
    ({ sim, on, sel } = past.pop());
    undoBtn.setAttribute('aria-disabled', String(!past.length));
    shown = sim ? sim.values.length : 0;
    syncInputs();
    drawAll();
  });
  $('#resetBtn').addEventListener('click', () => {
    if (!sim) return;
    remember();
    stopAnimation();
    sim = sel = null;
    on = { ...NO_LAYERS };
    shown = 0;
    syncInputs();
    drawAll();
    simBtn.focus({ preventScroll: true });
  });

  // =========================================================
  //  Statistics
  // =========================================================
  function computeStats(vals) {
    const n = vals.length;
    if (!n) return null;
    let sum = 0;
    for (const v of vals) sum += v;
    const mean = sum / n;
    let ss = 0;
    for (const v of vals) ss += (v - mean) ** 2;
    const variance = ss / n;
    const sd = Math.sqrt(variance);
    const sorted = vals.slice().sort((a, b) => a - b);
    const median = n % 2 ? sorted[(n - 1) / 2] : (sorted[n / 2 - 1] + sorted[n / 2]) / 2;

    const freq = new Map();
    let best = 0;
    for (const v of sorted) {
      const k = Math.round(v * 1e6) / 1e6;
      const c = (freq.get(k) || 0) + 1;
      freq.set(k, c);
      if (c > best) best = c;
    }
    const modes = best > 1 ? [...freq].filter(([, c]) => c === best).map(([k]) => k) : [];
    const within = [1, 2, 3].map(z => {
      let c = 0;
      for (const v of vals) if (Math.abs(v - mean) <= z * sd + 1e-9) c++;
      return c / n;
    });
    return { n, sum, mean, ss, variance, sd, sorted, median, min: sorted[0], max: sorted[n - 1], modes, modeCount: best, within };
  }

  function normalPdf(x, mean, sd) {
    const z = (x - mean) / sd;
    return Math.exp(-0.5 * z * z) / (sd * Math.sqrt(2 * Math.PI));
  }

  // Share of a bell curve below z (Abramowitz & Stegun erf, error < 2e-7)
  function normalCdf(z) {
    if (z === Infinity) return 1;
    if (z === -Infinity) return 0;
    const x = Math.abs(z) / Math.SQRT2;
    const t = 1 / (1 + 0.3275911 * x);
    const erf = 1 - (((((1.061405429 * t - 1.453152027) * t) + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-x * x);
    return 0.5 * (1 + (z < 0 ? -erf : erf));
  }

  // z below which a share p of a bell curve lies (Acklam's approximation)
  function normalInv(p) {
    const a = [-3.969683028665376e+01, 2.209460984245205e+02, -2.759285104469687e+02, 1.383577518672690e+02, -3.066479806614716e+01, 2.506628277459239e+00];
    const b = [-5.447609879822406e+01, 1.615858368580409e+02, -1.556989798598866e+02, 6.680131188771972e+01, -1.328068155288572e+01];
    const c = [-7.784894002430293e-03, -3.223964580411365e-01, -2.400758277161838e+00, -2.549732539343734e+00, 4.374664141464968e+00, 2.938163982698783e+00];
    const d = [7.784695709041462e-03, 3.224671290700398e-01, 2.445134137142996e+00, 3.754408661907416e+00];
    const tail = q => (((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5]) / ((((d[0] * q + d[1]) * q + d[2]) * q + d[3]) * q + 1);
    if (p < 0.02425) return tail(Math.sqrt(-2 * Math.log(p)));
    if (p > 1 - 0.02425) return -tail(Math.sqrt(-2 * Math.log(1 - p)));
    const q = p - 0.5, r = q * q;
    return (((((a[0] * r + a[1]) * r + a[2]) * r + a[3]) * r + a[4]) * r + a[5]) * q /
      (((((b[0] * r + b[1]) * r + b[2]) * r + b[3]) * r + b[4]) * r + 1);
  }

  // =========================================================
  //  Building simulations
  // =========================================================
  function shuffle(arr) {
    for (let i = arr.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [arr[i], arr[j]] = [arr[j], arr[i]];
    }
    return arr;
  }

  // Mean = middle of the range, SD = range ÷ 6 (so the range covers ±3 SD).
  function bellParams(lo, hi) { return { mean: (lo + hi) / 2, sd: (hi - lo) / 6 }; }

  function buildSim(cfg) {
    const s = { cfg };
    if (cfg.type === 'single') {
      const { n, runs, p, groupLabel, percent, pText } = cfg;
      s.values = new Array(runs);
      for (let r = 0; r < runs; r++) {
        let c = 0;
        for (let t = 0; t < n; t++) if (Math.random() < p) c++;
        s.values[r] = percent ? (c / n) * 100 : c;
      }
      s.xMin = 0;
      s.xMax = percent ? 100 : n;
      s.step = percent ? 100 / n : 1;
      s.subtitle = `${fmt(runs, 0)} ${runs === 1 ? 'run' : 'runs'} of ${fmt(n, 0)} ${n === 1 ? 'try' : 'tries'}. P(${groupLabel}) = ${pText}.`;
      s.say = `One dot = one run of ${fmt(n, 0)} ${n === 1 ? 'try' : 'tries'}.`;
      s.xLabel = percent ? `Percent ${groupLabel} in one run` : `Number of ${groupLabel} in one run`;
      s.yLabel = 'Number of runs';
      s.countNoun = 'runs';
      s.suffix = percent ? '%' : '';
      s.tip = i => `${fmt(s.values[i])}${s.suffix} ${groupLabel}`;
    } else {
      // A perfect bell curve: each dot sits at an evenly spaced percentile of the
      // normal curve, rescaled so the mean and SD come out exactly as asked.
      const { title, lo, hi, unit, n, counted } = cfg;
      const { mean, sd } = bellParams(lo, hi);
      const z = Array.from({ length: n }, (_, i) => normalInv((i + 0.5) / n));
      const zsd = Math.sqrt(z.reduce((a, v) => a + v * v, 0) / n);
      s.values = shuffle(z.map(v => mean + (sd * v) / zsd));
      s.xMin = mean - 4 * sd;
      s.xMax = mean + 4 * sd;
      s.binWidth = sd / 5;          // 5 columns per SD, so SD lines fall on column edges
      s.bell = { mean, sd };
      s.subtitle = `A perfect bell: ${fmt(n, 0)} ${counted}, ${fmt(lo)} to ${fmt(hi)} ${unit}.`;
      s.say = `One dot = one of ${fmt(n, 0)} ${counted}.`;
      s.xLabel = `${title} (${unit})`;
      s.yLabel = `Number of ${counted}`;
      s.countNoun = counted;
      s.suffix = '';
      s.tip = i => `${fmt(s.values[i])} ${unit}`;
    }
    setupBins(s);
    return s;
  }

  // Decide the columns dots stack into, then work out every dot's spot.
  function setupBins(s) {
    const span = s.xMax - s.xMin;
    if (s.step && Math.round(span / s.step) + 1 <= MAX_EXACT_BINS) {
      s.perValue = true;
      s.binCount = Math.round(span / s.step) + 1;
      s.binWidth = s.step;
      s.binIndex = v => Math.round((v - s.xMin) / s.step);
      s.binCenter = b => s.xMin + b * s.step;
    } else {
      s.perValue = false;
      s.binCount = s.binWidth ? Math.round(span / s.binWidth) : BIN_COUNT;
      s.binWidth = span / s.binCount;
      s.binIndex = v => Math.min(s.binCount - 1, Math.max(0, Math.floor((v - s.xMin) / s.binWidth)));
      s.binCenter = b => s.xMin + (b + 0.5) * s.binWidth;
    }
    const counts = new Array(s.binCount).fill(0);
    s.grid = Array.from({ length: s.binCount }, () => []);
    s.pos = s.values.map((v, i) => {
      const b = s.binIndex(v);
      const lvl = counts[b]++;
      s.grid[b].push(i);
      return { b, lvl };
    });
    // room for the tallest column and for the top of the bell curve
    s.stats = computeStats(s.values);
    s.tallest = Math.max(10, ...counts, s.stats.sd > 0 ? (s.stats.n * s.binWidth * normalPdf(0, 0, s.stats.sd)) : 0);
  }

  // =========================================================
  //  Drawing
  //  Text sizes come from the chart box: 1em is the label size
  //  (--fs-board-label), and "Mean 25.14" is the board size.
  // =========================================================
  const pen = document.createElement('canvas').getContext('2d');
  function textWidth(text, size) {
    pen.font = `700 100px ${getComputedStyle(wrap).fontFamily}`;
    return (pen.measureText(text).width * size) / 100;
  }

  function computeLayout() {
    const w = wrap.clientWidth;
    const h = wrap.clientHeight;
    const em = parseFloat(getComputedStyle(wrap).fontSize);
    const big = parseFloat(getComputedStyle($('#meanSize')).fontSize);
    const m = { r: em * 0.9, t: big * 1.15 + em * 1.25, b: em * 2.3 + 14 };
    const ph = Math.max(50, h - m.t - m.b);
    // the smallest 1, 2, 5, 10, … step whose numbers fit up the side
    const yStep = [1, 2, 5, 10, 20, 50, 100, 200, 500, 1000, 2000, 5000]
      .find(s => (ph * s) / (Math.ceil(sim.tallest / s) * s) >= em * 1.25) || 10000;
    sim.yMax = Math.ceil(sim.tallest / yStep) * yStep;
    m.l = em * 1.45 + textWidth(fmt(sim.yMax), em) + 14;
    const pw = Math.max(50, w - m.l - m.r);
    const pad = sim.perValue ? sim.binWidth / 2 : 0;
    const d0 = sim.xMin - pad;
    const d1 = sim.xMax + pad;
    const x = v => m.l + ((v - d0) / (d1 - d0)) * pw;
    const xInv = px => d0 + ((px - m.l) / pw) * (d1 - d0);
    const countPx = ph / sim.yMax;
    const y = c => m.t + ph - c * countPx;
    const binPx = (pw * sim.binWidth) / (d1 - d0);
    const r = Math.max(1.2, Math.min(em * 0.5, (Math.min(binPx, countPx) / 2) * 0.88));
    return { w, h, m, pw, ph, em, big, yStep, x, xInv, y, countPx, binPx, r, d0, d1 };
  }

  // Numbers under the graph: every whole number if they fit, else by fives, tens, …
  // A perfect bell gets the numbers its SDs land on (57, 60, 63, …) when they are short enough.
  function xTicks() {
    const { pw, d0, d1, em } = L;
    const fits = values => {
      const widest = Math.max(...values.map(v => textWidth(fmt(v), em)));
      return values.length < 2 || ((values[1] - values[0]) * pw) / (d1 - d0) >= widest + em * 0.45;
    };
    const every = step => {
      const out = [];
      for (let v = Math.ceil(sim.xMin / step - 1e-9) * step; v <= sim.xMax + step * 1e-6; v += step) out.push(Math.round(v / step) * step);
      return out;
    };
    if (sim.bell) {
      const { mean, sd } = sim.bell;
      const atSds = [-4, -3, -2, -1, 0, 1, 2, 3, 4].map(k => mean + k * sd);
      if (atSds.every(v => fmt(v).length <= 5) && fits(atSds)) return atSds;
    }
    const base = sim.bell ? 10 ** Math.floor(Math.log10(sim.xMax - sim.xMin) - 2) : 1;
    for (let p = base; p < 1e9; p *= 10) {
      for (const f of sim.bell ? [1, 2, 5] : p === 1 ? [1, 5] : [1, 2, 5]) {
        const v = every(p * f);
        if (fits(v)) return v;
      }
    }
    return [sim.xMin, sim.xMax];
  }

  function drawStatic() {
    chart.innerHTML = '';
    layers = null;
    if (!sim) return;
    L = computeLayout();
    const { m, pw, ph, x, y, w, h, em } = L;
    chart.setAttribute('viewBox', `0 0 ${w} ${h}`);

    const defs = svgEl('defs', {}, chart);
    const clip = svgEl('clipPath', { id: 'plotClip' }, defs);
    svgEl('rect', { x: m.l, y: m.t - 2, width: pw, height: ph + 2 }, clip);

    layers = {
      grid: svgEl('g', {}, chart),
      band: svgEl('g', {}, chart),
      sel: svgEl('g', { 'clip-path': 'url(#plotClip)' }, chart),
      dots: svgEl('g', {}, chart),
      curve: svgEl('g', { 'clip-path': 'url(#plotClip)' }, chart),
      lines: svgEl('g', {}, chart),
      selTop: svgEl('g', {}, chart),
      axes: svgEl('g', {}, chart),
      hover: svgEl('g', {}, chart),
    };
    inSel = new Uint8Array(sim.values.length);

    for (let c = 0; c <= sim.yMax; c += L.yStep) {
      const py = y(c);
      if (c > 0) svgEl('line', { class: 'grid-line', x1: m.l, x2: m.l + pw, y1: py, y2: py }, layers.grid);
      const t = svgEl('text', { class: 'tick-label', x: m.l - 10, y: py, 'text-anchor': 'end', 'dominant-baseline': 'central' }, layers.axes);
      t.textContent = fmt(c);
    }

    const base = m.t + ph;
    if (sim.perValue && L.binPx >= 8) {
      for (let b = 0; b < sim.binCount; b++) {
        const px = x(sim.binCenter(b));
        svgEl('line', { class: 'tick-mark is-minor', x1: px, x2: px, y1: base, y2: base + 5 }, layers.axes);
      }
    }
    for (const v of xTicks()) {
      const px = x(v);
      svgEl('line', { class: 'tick-mark', x1: px, x2: px, y1: base, y2: base + 9 }, layers.axes);
      const t = svgEl('text', { class: 'tick-label', x: px, y: base + 9 + em, 'text-anchor': 'middle' }, layers.axes);
      t.textContent = fmt(v);
    }

    svgEl('line', { class: 'axis-line', x1: m.l, x2: m.l + pw, y1: base, y2: base }, layers.axes);
    svgEl('line', { class: 'axis-line', x1: m.l, x2: m.l, y1: m.t, y2: base }, layers.axes);

    const titleSize = (text, room) => Math.min(em, (em * room) / textWidth(text, em));
    const xt = svgEl('text', { class: 'axis-title', x: m.l + pw / 2, y: h - em * 0.35, 'text-anchor': 'middle' }, layers.axes);
    xt.textContent = sim.xLabel;
    xt.style.fontSize = `${titleSize(sim.xLabel, pw)}px`;
    const yt = svgEl('text', {
      class: 'axis-title', 'text-anchor': 'middle',
      transform: `translate(${em * 0.95}, ${m.t + ph / 2}) rotate(-90)`,
    }, layers.axes);
    yt.textContent = sim.yLabel;
    yt.style.fontSize = `${titleSize(sim.yLabel, ph)}px`;

    for (let i = 0; i < shown; i++) addDot(i, false);
  }

  function addDot(i, animate) {
    const { b, lvl } = sim.pos[i];
    return svgEl('circle', {
      cx: L.x(sim.binCenter(b)),
      cy: L.y(lvl + 0.5),
      r: L.r,
      class: 'dot' + (L.r < 3.5 ? ' small' : '') + (animate ? ' pop' : ''),
    }, layers.dots);
  }

  // The layers that are on: SD lines, bell curve, mean, median
  function drawOverlay() {
    [layers.band, layers.curve, layers.lines].forEach(g => { g.innerHTML = ''; });
    if (!stats) return;
    const st = stats;
    const { m, pw, ph, x, y, em, big } = L;
    const top = m.t, base = m.t + ph, right = m.l + pw;

    if (on.sd && st.sd > 0) {
      const gap = x(st.mean + st.sd) - x(st.mean);
      const used = sel && sel.k;
      const long = used || gap >= textWidth('+1 SD', em) + 10;
      for (const z of [-3, -2, -1, 1, 2, 3]) {
        const px = x(st.mean + z * st.sd);
        if (px < m.l || px > right) continue;
        svgEl('line', { class: 'sd-line', x1: px, x2: px, y1: top, y2: base }, layers.band);
        // with ±1 SD chosen, only −1 and +1 are named
        if (used ? Math.abs(z) !== used : gap < textWidth('+1', em) + 8) continue;
        // too close to stand over their lines? Then they stand outside them.
        const tight = used && 2 * used * gap < textWidth('+1 SD', em) + 10;
        const t = svgEl('text', { class: 'sd-label', x: px + (tight ? (z > 0 ? -4 : 4) : 0), y: top - em * 0.3, 'text-anchor': !tight ? 'middle' : z > 0 ? 'start' : 'end' }, layers.band);
        t.textContent = `${z > 0 ? '+' : '−'}${Math.abs(z)}${long ? ' SD' : ''}`;
        if (!long && z === 3) {
          const s = svgEl('text', { class: 'sd-label', x: px + textWidth('+3', em) / 2 + 6, y: top - em * 0.3 }, layers.band);
          s.textContent = 'SD';
        }
      }
    }

    // Bell curve: expected dots per column = N × column width × normal density
    if (on.curve && st.sd > 0) {
      const pts = [];
      const steps = 260;
      for (let k = 0; k <= steps; k++) {
        const v = L.d0 + ((L.d1 - L.d0) * k) / steps;
        const cnt = st.n * sim.binWidth * normalPdf(v, st.mean, st.sd);
        pts.push(`${x(v).toFixed(1)},${Math.max(top - 4, y(cnt)).toFixed(1)}`);
      }
      svgEl('polyline', { class: 'curve', points: pts.join(' ') }, layers.curve);
    }

    // Mean and median: a line each, and a name at the top. With both on, the names
    // stand on either side of the pair of lines.
    const names = [];
    if (on.median) names.push(['median', st.median, 'Median', em]);
    if (on.mean) names.push(['mean', st.mean, 'Mean', big]);
    names.forEach(([cls, v, word, size]) => {
      const px = x(v);
      const other = names.length === 2 ? (cls === 'mean' ? st.median : st.mean) : null;
      const leftSide = other !== null && (v < other || (v === other && cls === 'median'));
      svgEl('line', { class: `${cls}-line`, x1: px, x2: px, y1: other === null ? top : top - em * 1.1, y2: base }, layers.lines);
      const text = `${word} ${fmt(v)}${sim.suffix}`;
      const width = textWidth(text, size);
      const tx = other === null ? px - width / 2 : leftSide ? px - width - 8 : px + 8;
      const t = svgEl('text', { class: `line-label ${cls}`, x: Math.max(2, Math.min(L.w - width - 2, tx)), y: big * 0.9 }, layers.lines);
      t.textContent = text;
    });
  }

  function isDone() { return !!sim && shown > 0 && shown === sim.values.length; }

  // Everything that depends on the layers, the range, or the last dot landing
  function refresh(reveal = false) {
    stats = isDone() ? sim.stats : null;
    if (stats && sel && sel.k) sel = { k: sel.k, a: stats.mean - sel.k * stats.sd, b: stats.mean + sel.k * stats.sd };
    if (layers) {
      drawOverlay();
      drawSelection();
      if (reveal) [layers.band, layers.curve, layers.lines].forEach(g => g.classList.add('reveal'));
    }
    updatePanel();
  }

  function drawAll() {
    hideTooltip();
    drawStatic();
    refresh();
  }

  // A pile whose expected count of hits (or misses) is under 5 is lopsided:
  // the bell curve drawn from its mean and SD does not describe it.
  function lopsided() {
    const c = sim && sim.cfg;
    return !!c && c.type === 'single' && Math.min(c.n * c.p, c.n * (1 - c.p)) < 5;
  }

  function solid(btn, yes) { btn.classList.toggle('btn-primary', yes); btn.classList.toggle('btn-ghost', !yes); }

  function updatePanel() {
    const st = stats;
    const falling = !!sim && !st;
    $('#emptyState').hidden = !!sim;
    $('#setupLine').textContent = sim ? sim.subtitle : '';
    const warn = !!st && on.curve && lopsided();
    $('#say').textContent = !sim ? 'Press Simulate to start.'
      : warn ? 'This pile is lopsided, so the bell curve doesn’t fit it well.' : sim.say;
    $('#say').classList.toggle('is-long', $('#say').textContent.length > 32);

    solid(simBtn, !sim);
    skipBtn.hidden = !falling;
    againBtn.hidden = !st;
    $('#layerBar').hidden = !sim;

    // the next layer to show is the solid button
    const next = st ? ['mean', 'curve', 'sd'].find(k => !on[k]) : null;
    $$('.layer-btn').forEach(b => {
      const k = b.dataset.layer;
      b.setAttribute('aria-pressed', String(on[k]));
      b.setAttribute('aria-disabled', String(!st));
      solid(b, k === next);
    });

    // numbers: "?" until their layer is on
    const sfx = sim ? sim.suffix : '';
    const set = (id, layer, text) => {
      const ready = st && (!layer || on[layer]);
      $(id).textContent = ready ? text() : st ? '?' : '—';
      const how = $(`.how-btn[data-explain="${layer}"]`);
      if (how) how.setAttribute('aria-disabled', String(!ready));
    };
    set('#stMean', 'mean', () => fmt(st.mean) + sfx);
    set('#stMedian', 'median', () => fmt(st.median) + sfx);
    set('#stSD', 'sd', () => fmt(st.sd) + sfx);
    // Each dot of a repeated experiment is already a sample result, so its spread (SD) is the
    // standard error. In a perfect bell each dot is one individual, so the margin of error is
    // for their mean: SD ÷ √N.
    const bell = sim && sim.bell;
    $('#stMOE').textContent = st ? (on.sd ? `± ${fmt(2 * (bell ? st.sd / Math.sqrt(st.n) : st.sd))}${sfx}` : '?') : '—';
    $('#moeNote').textContent = bell ? `for the mean of all ${fmt(sim.values.length, 0)} ${sim.countNoun}` : 'About 95% of runs are this close to the mean.';
    $('#stRange').textContent = st ? `${fmt(st.max)} − ${st.min < 0 ? `(${fmt(st.min)})` : fmt(st.min)} = ${fmt(st.max - st.min)}${sfx}` : '—';
    $('#stRange').classList.toggle('is-long', $('#stRange').textContent.length > 19);

    updateRange();
  }

  $$('.layer-btn').forEach(b => b.addEventListener('click', () => {
    if (!stats) return;
    remember();
    on[b.dataset.layer] = !on[b.dataset.layer];
    if (sel && sel.k && !(on.sd && on.curve)) { sel = null; syncInputs(); }
    refresh();
  }));

  // =========================================================
  //  Range Finder: select any range and see what share is inside
  // =========================================================
  const rgFrom = $('#rgFrom');
  const rgTo = $('#rgTo');
  let selFrame = null;

  // Where the edges are drawn. When results are whole steps, each value owns a column one
  // step wide, so a range such as 22 to 28 reaches to the outside of its end columns, and the
  // shaded area matches the dots that are counted. An SD range is not widened: its edges are
  // places on the bell curve (mean ± k SD), not values that were counted.
  function drawnRange() {
    const h = sim.perValue && !sel.k ? sim.step / 2 : 0;
    return { a: sel.a - h, b: sel.b + h };
  }

  function bellShare(st) {
    const { a, b } = drawnRange();
    if (st.sd === 0) return st.mean >= a && st.mean <= b ? 1 : 0;
    return Math.max(0, normalCdf((b - st.mean) / st.sd) - normalCdf((a - st.mean) / st.sd));
  }

  function setSel(a, b, fromInputs = false) {
    let swapped = false;
    if (a > b) { [a, b] = [b, a]; swapped = true; }
    sel = { a, b };
    if (!fromInputs) syncInputs();
    scheduleSel();
    return swapped;
  }

  function syncInputs() {
    const show = v => (isFinite(v) ? String(Math.round(v * 100) / 100) : '');
    rgFrom.value = sel && !sel.k ? show(sel.a) : '';
    rgTo.value = sel && !sel.k ? show(sel.b) : '';
  }

  function scheduleSel() {
    if (selFrame) return;
    selFrame = requestAnimationFrame(() => { selFrame = null; refresh(); });
  }

  // A label with a rounded background, kept inside the graph
  function pill(px, py, text, anchor) {
    const g = svgEl('g', { class: 'pill' }, layers.selTop);
    const w = textWidth(text, L.em) + L.em * 0.5, h = L.em * 1.25;
    const left = Math.max(L.m.l, Math.min(L.m.l + L.pw - w, anchor === 'end' ? px - w : px));
    svgEl('rect', { x: left, y: py - h / 2, width: w, height: h, rx: 7 }, g);
    const t = svgEl('text', { x: left + w / 2, y: py, 'text-anchor': 'middle', 'dominant-baseline': 'central' }, g);
    t.textContent = text;
  }

  function drawSelection() {
    layers.sel.innerHTML = '';
    layers.selTop.innerHTML = '';
    const st = stats;
    const active = !!(st && sel);
    layers.dots.classList.toggle('has-sel', active);

    // Light up the dots inside the range
    const dots = layers.dots.children;
    for (let i = 0; i < shown; i++) {
      const v = sim.values[i];
      const inside = active && v >= sel.a - 1e-9 && v <= sel.b + 1e-9 ? 1 : 0;
      if (inSel[i] !== inside) {
        inSel[i] = inside;
        dots[i].classList.toggle('in', !!inside);
      }
    }
    if (!active) return;

    const { m, pw, ph, x, y, em } = L;
    const top = m.t, base = m.t + ph;
    const dr = drawnRange();
    const lo = Math.max(L.d0, dr.a);
    const hi = Math.min(L.d1, dr.b);
    if (hi < lo) return;
    const x1 = x(lo), x2 = x(hi);
    svgEl('rect', { class: 'sel-col', x: x1, y: top, width: Math.max(0, x2 - x1), height: ph }, layers.sel);

    // Shade the area under the bell curve
    if (on.curve && st.sd > 0) {
      const pts = [`${x1.toFixed(1)},${base}`];
      const steps = Math.max(2, Math.ceil(((x2 - x1) / pw) * 260));
      for (let k = 0; k <= steps; k++) {
        const v = lo + ((hi - lo) * k) / steps;
        const cnt = st.n * sim.binWidth * normalPdf(v, st.mean, st.sd);
        pts.push(`${x(v).toFixed(1)},${Math.max(top - 4, y(cnt)).toFixed(1)}`);
      }
      pts.push(`${x2.toFixed(1)},${base}`);
      svgEl('polygon', { class: 'sel-area', points: pts.join(' ') }, layers.sel);
    }

    // Edges with a grip and their value
    [[sel.a, dr.a, x1, 'end', -8], [sel.b, dr.b, x2, 'start', 8]].forEach(([v, dv, px, anchor, off]) => {
      if (!isFinite(v) || dv < L.d0 - 1e-9 || dv > L.d1 + 1e-9) return;
      svgEl('line', { class: 'sel-edge', x1: px, x2: px, y1: top, y2: base }, layers.selTop);
      if (!sel.k) svgEl('rect', { class: 'sel-grip', x: px - 5, y: top + ph / 2 - em * 0.6, width: 10, height: em * 1.2, rx: 5 }, layers.selTop);
      pill(px + off, top + em * 0.9, fmt(v) + sim.suffix, anchor);
    });
  }

  // "within 1 SD", "from 22 to 28", "35 or more"
  function describeRange() {
    if (sel.k) return `within ${sel.k} SD${sel.k > 1 ? 's' : ''}`;
    const { a, b } = sel, sfx = sim.suffix, exact = sim.perValue;
    if (!isFinite(a) && !isFinite(b)) return 'anywhere';
    if (!isFinite(a)) return exact ? `${fmt(b)}${sfx} or less` : `below ${fmt(b)}${sfx}`;
    if (!isFinite(b)) return exact ? `${fmt(a)}${sfx} or more` : `above ${fmt(a)}${sfx}`;
    return a === b ? `exactly ${fmt(a)}${sfx}` : `from ${fmt(a)}${sfx} to ${fmt(b)}${sfx}`;
  }

  function updateRange() {
    const st = stats;
    rgFrom.disabled = rgTo.disabled = !st;
    $$('.quick-btn').forEach(b => {
      const k = Number(b.dataset.sd);
      b.setAttribute('aria-disabled', String(!st || st.sd === 0));
      b.setAttribute('aria-pressed', String(!!(st && sel && sel.k === k)));
    });
    $('#rgClear').hidden = !(st && sel);
    $('#rgHint').hidden = !!(st && sel);
    $('#rgResults').hidden = !(st && sel);
    $('#rgHint').textContent = st ? 'Press ±1 SD, type two numbers, or drag across the graph.' : 'Ready when all the dots have landed.';
    if (!st || !sel) return;

    let dotsIn = 0;
    for (const v of sim.values) if (v >= sel.a - 1e-9 && v <= sel.b + 1e-9) dotsIn++;
    const count = `${fmt(dotsIn, 0)} of ${fmt(st.n, 0)}`;
    // the bell curve's share leads only when the curve is on the graph
    $('#rgPct').textContent = on.curve ? fmtPct(bellShare(st)) : sharePct(dotsIn, st.n).replace('= ', '');
    $('#rgWhat').textContent = `of the ${on.curve ? 'bell curve' : 'dots'} is ${describeRange()}`.replace('dots is', 'dots are');
    $('#rgDots').textContent = on.curve ? `Dots: ${count} ${sharePct(dotsIn, st.n)}` : `${count} dots`;
    $('#rgHow').hidden = !(on.sd && st.sd > 0) || !(isFinite(sel.a) || isFinite(sel.b));
  }

  // One undo step for each time somebody starts typing in the boxes
  [rgFrom, rgTo].forEach(box => {
    let fresh = true;
    box.addEventListener('focus', () => { fresh = true; });
    box.addEventListener('input', () => {
      if (!stats) return;
      if (fresh) { remember(); fresh = false; }
      const f = rgFrom.value.trim(), t = rgTo.value.trim();
      if (f === '' && t === '') { sel = null; scheduleSel(); return; }
      setSel(f === '' ? -Infinity : Number(f), t === '' ? Infinity : Number(t), true);
    });
  });

  $$('.quick-btn').forEach(btn => btn.addEventListener('click', () => {
    if (!stats || stats.sd === 0) return;
    remember();
    sel = { k: Number(btn.dataset.sd), a: 0, b: 0 };   // refresh() works out the edges
    on.mean = on.curve = on.sd = true;
    syncInputs();
    refresh();
  }));

  $('#rgClear').addEventListener('click', () => {
    remember();
    sel = null;
    syncInputs();
    refresh();
  });

  // =========================================================
  //  Running a simulation (dots appear one by one)
  // =========================================================
  function startSimulation(cfg, again = false) {
    remember();
    stopAnimation();
    sim = buildSim(cfg);
    shown = 0;
    // "Run again" keeps the layers and the range, so runs can be compared
    if (!again) { on = { ...NO_LAYERS }; sel = null; }
    syncInputs();
    drawAll();

    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return finishAnimation();
    const total = sim.values.length;
    const duration = Math.min(7000, Math.max(1800, total * 25));
    const start = performance.now();
    const frame = now => {
      const target = Math.min(total, Math.ceil(((now - start) / duration) * total));
      while (shown < target) addDot(shown++, true);
      if (shown < total) animId = requestAnimationFrame(frame);
      else finishAnimation();
    };
    animId = requestAnimationFrame(frame);
  }

  function stopAnimation() {
    if (animId) cancelAnimationFrame(animId);
    animId = null;
  }

  function finishAnimation() {
    stopAnimation();
    if (!sim) return;
    while (shown < sim.values.length) addDot(shown++, false);
    refresh(true);
  }

  skipBtn.addEventListener('click', () => {
    finishAnimation();
    againBtn.focus({ preventScroll: true });
  });
  againBtn.addEventListener('click', () => { if (sim) startSimulation(sim.cfg, true); });

  new ResizeObserver(() => { if (sim) drawAll(); }).observe(wrap);
  document.fonts.ready.then(() => { if (sim) drawAll(); });

  // =========================================================
  //  Hover: find the dot under the pointer from its column + level
  // =========================================================
  let hoverRing = null;

  function hideTooltip() {
    tooltip.hidden = true;
    if (hoverRing) { hoverRing.remove(); hoverRing = null; }
  }

  // ---------------- Dragging a range ----------------
  let drag = null; // { mode: 'new' | 'a' | 'b', startPx, anchor, moved }

  function localPoint(e) {
    const rect = chart.getBoundingClientRect();
    return { px: e.clientX - rect.left, py: e.clientY - rect.top };
  }

  // Pixel → value, rounded to a sensible step. Past the plot edge = no limit.
  function pxToValue(px) {
    if (px <= L.m.l) return -Infinity;
    if (px >= L.m.l + L.pw) return Infinity;
    const raw = (L.d1 - L.d0) / 400, p = 10 ** Math.floor(Math.log10(raw)), f = raw / p;
    const step = sim.perValue ? sim.step : (f < 1.5 ? 1 : f < 3 ? 2 : f < 7 ? 5 : 10) * p;
    return Math.round(L.xInv(px) / step) * step;
  }

  function edgeAt(px) {
    if (!sel || sel.k) return null;
    const near = v => {
      const ex = isFinite(v) ? L.x(v) : v < 0 ? L.m.l : L.m.l + L.pw;
      return Math.abs(ex - px) <= 12;
    };
    const dr = drawnRange();
    return near(dr.a) ? 'a' : near(dr.b) ? 'b' : null;
  }

  chart.addEventListener('pointerdown', e => {
    if (!stats || !L || e.button !== 0) return;
    const { px, py } = localPoint(e);
    const { m, pw, ph } = L;
    if (px < m.l - 10 || px > m.l + pw + 10 || py < m.t - 10 || py > m.t + ph + 10) return;
    const edge = edgeAt(px);
    drag = { mode: edge || 'new', startPx: px, anchor: edge ? null : pxToValue(px), moved: false };
    try { chart.setPointerCapture(e.pointerId); } catch { /* pointer already gone */ }
    hideTooltip();
    e.preventDefault();
  });

  function endDrag() { drag = null; }
  chart.addEventListener('pointerup', endDrag);
  chart.addEventListener('pointercancel', endDrag);

  chart.addEventListener('pointermove', e => {
    if (drag) {
      const { px } = localPoint(e);
      if (!drag.moved) {
        if (Math.abs(px - drag.startPx) < 5) return;
        drag.moved = true;
        remember();
      }
      if (drag.mode === 'new') {
        setSel(drag.anchor, pxToValue(px));
      } else {
        const v = pxToValue(px);
        const swapped = drag.mode === 'a' ? setSel(v, sel.b) : setSel(sel.a, v);
        if (swapped) drag.mode = drag.mode === 'a' ? 'b' : 'a';
      }
      return;
    }
    if (!sim || !L || !shown) return hideTooltip();
    const { px, py } = localPoint(e);
    const { m, pw, ph } = L;
    const inPlot = px >= m.l && px <= m.l + pw && py >= m.t - 10 && py <= m.t + ph;
    chart.style.cursor = !stats || !inPlot ? '' : edgeAt(px) ? 'ew-resize' : 'crosshair';
    if (px < m.l || px > m.l + pw || py < m.t - L.r || py > m.t + ph) return hideTooltip();

    const v = L.xInv(px);
    let b = sim.perValue ? Math.round((v - sim.xMin) / sim.step) : Math.floor((v - sim.xMin) / sim.binWidth);
    b = Math.max(0, Math.min(sim.binCount - 1, b));
    // ignore if pointer is far from the column center
    if (Math.abs(L.x(sim.binCenter(b)) - px) > Math.max(L.r + 4, L.binPx / 2)) return hideTooltip();
    const lvl = Math.floor((m.t + ph - py) / L.countPx);
    const col = sim.grid[b];
    let idx = col[Math.max(0, lvl)];
    if (idx === undefined || idx >= shown) {
      // forgive pointer slightly above the top dot of the column
      const topIdx = col.filter(i => i < shown).length - 1;
      if (topIdx < 0 || lvl - topIdx > 1) return hideTooltip();
      idx = col[topIdx];
    }

    const pos = sim.pos[idx];
    const cx = L.x(sim.binCenter(pos.b));
    const cy = L.y(pos.lvl + 0.5);
    if (!hoverRing) hoverRing = svgEl('circle', { class: 'hover-ring' }, layers.hover);
    hoverRing.setAttribute('cx', cx);
    hoverRing.setAttribute('cy', cy);
    hoverRing.setAttribute('r', Math.max(L.r + 3, 7));

    tooltip.textContent = sim.tip(idx);
    if (stats && on.sd && stats.sd > 0) {
      const small = document.createElement('small');
      small.textContent = `${fmtZ((sim.values[idx] - stats.mean) / stats.sd)} SD from the mean`;
      tooltip.appendChild(small);
    }
    tooltip.hidden = false;
    const tw = tooltip.offsetWidth;
    const left = Math.max(tw / 2 + 4, Math.min(wrap.clientWidth - tw / 2 - 4, cx));
    tooltip.style.left = `${left}px`;
    tooltip.style.top = `${cy - Math.max(L.r, 6)}px`;
  });
  chart.addEventListener('pointerleave', hideTooltip);

  // =========================================================
  //  Windows: how it works, new simulation, "How?"
  // =========================================================
  $$('dialog').forEach(d => d.addEventListener('click', e => {
    if (e.target === d || e.target.closest('[data-close]')) d.close();
  }));
  $('#helpBtn').addEventListener('click', () => $('#helpDialog').showModal());

  const simModal = $('#simModal');
  const simGo = $('#simGo');
  simBtn.addEventListener('click', () => {
    simModal.showModal();
    simGo.focus();     // Enter runs it as it is; Tab or a click reaches the boxes
  });

  $$('.tab').forEach(tab => tab.addEventListener('click', () => {
    $$('.tab').forEach(t => t.setAttribute('aria-selected', String(t === tab)));
    $$('.tab-panel').forEach(p => { p.hidden = p.dataset.panel !== tab.dataset.tab; });
    simGo.setAttribute('form', tab.dataset.tab === 'bell' ? 'formBell' : 'formSingle');
    say('');
  }));

  const formError = $('#formError');
  function say(text) { formError.textContent = text; }

  // =========================================================
  //  Repeat an experiment: outcomes with shared-denominator fractions
  // =========================================================
  const groupsEl = $('#groups');
  const probStatus = $('#probStatus');

  function addGroupRow(name = '', num = '', checked = false) {
    const existingDen = groupsEl.querySelector('.g-den');
    const row = document.createElement('div');
    row.className = 'group-row';
    row.innerHTML = `
      <label class="g-check"><input type="checkbox" class="g-show"></label>
      <input type="text" class="g-name" maxlength="30">
      <div class="fraction">
        <input type="number" class="g-num" min="0" step="1" inputmode="numeric">
        <span class="frac-bar" aria-hidden="true"></span>
        <input type="number" class="g-den" min="1" step="1" inputmode="numeric">
      </div>
      <button type="button" class="btn btn-icon g-remove">✕</button>`;
    $('.g-name', row).value = name;
    $('.g-num', row).value = num;
    $('.g-den', row).value = existingDen ? existingDen.value : '';
    $('.g-show', row).checked = checked;
    groupsEl.appendChild(row);
    renumberGroups();
    return row;
  }

  function renumberGroups() {
    const rows = $$('.group-row', groupsEl);
    rows.forEach((row, i) => {
      const k = i + 1;
      $('.g-name', row).placeholder = `Outcome ${k}`;
      $('.g-show', row).setAttribute('aria-label', `Count outcome ${k}`);
      $('.g-name', row).setAttribute('aria-label', `Name of outcome ${k}`);
      $('.g-num', row).setAttribute('aria-label', `Top number, chance of outcome ${k}`);
      $('.g-den', row).setAttribute('aria-label', `Bottom number, chance of outcome ${k}`);
      $('.g-remove', row).setAttribute('aria-label', `Remove outcome ${k}`);
      $('.g-remove', row).hidden = rows.length <= 2;
    });
    updateProbStatus();
  }

  function updateProbStatus() {
    const nums = $$('.g-num', groupsEl).map(i => i.value.trim());
    const den = ($('.g-den', groupsEl) || {}).value || '';
    if (!den || nums.some(n => n === '')) {
      probStatus.className = 'prob-status';
      probStatus.textContent = 'Fill in every fraction. They must add up to 1.';
      return false;
    }
    const sum = nums.reduce((a, n) => a + Number(n), 0);
    const ok = Number(den) > 0 && sum === Number(den);
    probStatus.className = 'prob-status ' + (ok ? 'ok' : 'bad');
    probStatus.textContent = ok ? `Total: ${sum}/${den} = 1 ✓` : `Total: ${sum}/${den}. It must be ${den}/${den}.`;
    return ok;
  }

  groupsEl.addEventListener('input', e => {
    const t = e.target;
    // one shared denominator: changing one changes them all
    if (t.classList.contains('g-den')) $$('.g-den', groupsEl).forEach(d => { if (d !== t) d.value = t.value; });
    updateProbStatus();
  });
  groupsEl.addEventListener('click', e => {
    const btn = e.target.closest('.g-remove');
    if (!btn) return;
    btn.closest('.group-row').remove();
    renumberGroups();
  });
  $('#addGroupBtn').addEventListener('click', () => $('.g-name', addGroupRow()).focus());

  // Defaults: a fair coin
  addGroupRow('Heads', '1', true);
  addGroupRow('Tails', '1', false);
  $$('.g-den', groupsEl).forEach(d => { d.value = '2'; });
  updateProbStatus();

  // ---------------- Checking the boxes ----------------
  function mark(input, bad) {
    if (bad) input.setAttribute('aria-invalid', 'true'); else input.removeAttribute('aria-invalid');
    return bad;
  }
  const isInt = s => s.trim() !== '' && Number.isInteger(Number(s));
  const isNum = s => s.trim() !== '' && isFinite(Number(s));
  function intField(input, min, max) {
    const v = input.value;
    return mark(input, !(isInt(v) && Number(v) >= min && Number(v) <= max));
  }
  function textField(input) { input.value = input.value.trim(); return mark(input, input.value === ''); }

  simModal.addEventListener('input', e => { mark(e.target, false); say(''); });

  // the first problem is named, and its box gets the cursor
  function failed(errors) {
    say(errors[0] || '');
    if (errors.length) { const bad = $('.tab-panel:not([hidden]) [aria-invalid]'); if (bad) bad.focus(); }
    return errors.length > 0;
  }

  function joinNames(names) {
    if (names.length <= 1) return names[0] || '';
    return names.slice(0, -1).join(', ') + ' or ' + names[names.length - 1];
  }

  $('#formSingle').addEventListener('submit', e => {
    e.preventDefault();
    const errors = [];
    const rows = $$('.group-row', groupsEl);
    let missing = false;
    rows.forEach(row => {
      if (textField($('.g-name', row))) missing = true;
      if (mark($('.g-num', row), !(isInt($('.g-num', row).value) && Number($('.g-num', row).value) >= 0))) missing = true;
      if (mark($('.g-den', row), !(isInt($('.g-den', row).value) && Number($('.g-den', row).value) >= 1))) missing = true;
    });
    if (intField($('#sSample'), 1, 10000)) errors.push('Sample size must be a whole number from 1 to 10,000.');
    if (intField($('#sRuns'), 1, 5000)) errors.push('Number of runs must be a whole number from 1 to 5,000.');
    if (missing) errors.unshift('Fill in every outcome and its chance.');
    else if (!updateProbStatus()) errors.unshift('The chances must add up to exactly 1.');

    const checked = rows.filter(r => $('.g-show', r).checked);
    if (!checked.length) errors.push('Tick the outcome to count.');
    const names = rows.map(r => $('.g-name', r).value.toLowerCase());
    if (!missing && new Set(names).size !== names.length) errors.push('Each outcome needs a different name.');
    if (failed(errors)) return;

    const den = Number($('.g-den', groupsEl).value);
    const num = checked.reduce((a, r) => a + Number($('.g-num', r).value), 0);
    simModal.close();
    startSimulation({
      type: 'single',
      n: Number($('#sSample').value),
      runs: Number($('#sRuns').value),
      p: num / den,
      pText: `${num}/${den}`,
      groupLabel: joinNames(checked.map(r => $('.g-name', r).value)),
      percent: e.currentTarget.elements.sDisplay.value === 'percent',
    });
  });

  // =========================================================
  //  Draw a perfect bell
  // =========================================================
  const bellPreview = $('#bellPreview');

  function updateBellPreview() {
    const lo = Number($('#bLow').value);
    const hi = Number($('#bHigh').value);
    const unit = esc($('#bUnit').value.trim());
    if (!isNum($('#bLow').value) || !isNum($('#bHigh').value) || hi <= lo) {
      bellPreview.innerHTML = '';
      return;
    }
    const { mean, sd } = bellParams(lo, hi);
    bellPreview.innerHTML = `Mean = <b>${fmt(mean)} ${unit}</b> (the middle). &nbsp; 1 SD = <b>${fmt(sd)} ${unit}</b> (${fmt(hi - lo)} ÷ 6).`;
  }
  ['#bLow', '#bHigh', '#bUnit'].forEach(id => $(id).addEventListener('input', updateBellPreview));
  updateBellPreview();

  $('#formBell').addEventListener('submit', e => {
    e.preventDefault();
    const errors = [];
    const lo = $('#bLow'), hi = $('#bHigh');
    const blank = [textField($('#bTitle')), textField($('#bUnit')), textField($('#bCounted')),
      mark(lo, !isNum(lo.value)), mark(hi, !isNum(hi.value))].some(Boolean);
    if (blank) errors.push('Fill in every box.');
    else if (Number(hi.value) <= Number(lo.value)) { mark(hi, true); errors.push('The high end must be bigger than the low end.'); }
    if (intField($('#bSample'), 2, 10000)) errors.push('The number of dots must be a whole number from 2 to 10,000.');
    if (failed(errors)) return;
    simModal.close();
    startSimulation({
      type: 'bell',
      title: $('#bTitle').value,
      unit: $('#bUnit').value,
      counted: $('#bCounted').value,
      lo: Number(lo.value),
      hi: Number(hi.value),
      n: Number($('#bSample').value),
    });
  });

  // =========================================================
  //  "How?" explanations, built from the actual data
  // =========================================================
  function chipList(values, { highlight = new Set(), positions = null, sfx = '' } = {}) {
    return values.map((v, k) => {
      if (v === null) return '<span class="op">…</span>';
      const pos = positions ? `<small>#${fmt(positions[k], 0)}</small>` : '';
      return `<span class="chip${highlight.has(k) ? ' hl' : ''}">${fmt(v)}${sfx}${pos}</span>`;
    }).join(' ');
  }

  function explainMean(st, vals, sfx) {
    const n = st.n;
    let shownVals;
    if (n <= 14) shownVals = vals.slice();
    else shownVals = [...vals.slice(0, 10), null, ...vals.slice(-2)];
    const parts = shownVals.map(v => (v === null ? '<span class="op">…</span>' : `<span class="chip">${fmt(v)}${sfx}</span>`));
    return `
      <p class="lead">The mean is the <strong>fair share</strong>: if every result were made equal, this is what each would be.</p>
      <ol class="steps">
        <li><span class="step-title">Add up all ${fmt(n, 0)} results</span>
          <div class="chips">${parts.join(' <span class="op">+</span> ')}</div>
          <div class="eq">Sum = <b>${fmt(st.sum)}</b></div></li>
        <li><span class="step-title">Divide the sum by how many results there are</span>
          <div class="eq">${fmt(st.sum)} ÷ ${fmt(n, 0)} = <b>${fmt(st.mean, 3)}${sfx}</b></div></li>
      </ol>
      <p class="rule-box">On the graph, the mean is the solid dark line. The dots balance there.</p>`;
  }

  const par = v => (v < 0 ? `(${fmt(v)})` : fmt(v));   // 5 − (−2)

  function explainMedian(st, sfx) {
    const n = st.n;
    const s = st.sorted;
    const odd = n % 2 === 1;
    const midLo = odd ? (n - 1) / 2 : n / 2 - 1;  // 0-based
    const midHi = odd ? midLo : n / 2;
    const from = Math.max(0, midLo - 4);
    const to = Math.min(n - 1, midHi + 4);
    const vals = [], positions = [], hl = new Set();
    if (from > 0) { vals.push(s[0]); positions.push(1); if (from > 1) { vals.push(null); positions.push(0); } }
    for (let i = from; i <= to; i++) {
      if (i === midLo || i === midHi) hl.add(vals.length);
      vals.push(s[i]); positions.push(i + 1);
    }
    if (to < n - 1) { if (to < n - 2) { vals.push(null); positions.push(0); } vals.push(s[n - 1]); positions.push(n); }

    const step3 = odd
      ? `<li><span class="step-title">There is an odd number of results, so one result is in the middle: position #${fmt(midLo + 1, 0)}</span>
          <div class="eq">Median = <b>${fmt(st.median, 3)}${sfx}</b></div></li>`
      : `<li><span class="step-title">There is an even number of results, so two share the middle: positions #${fmt(midLo + 1, 0)} and #${fmt(midHi + 1, 0)}. Take their average.</span>
          <div class="eq">(${fmt(s[midLo])} + ${par(s[midHi])}) ÷ 2 = <b>${fmt(st.median, 3)}${sfx}</b></div></li>`;

    const diff = st.mean - st.median;
    // a gap smaller than one step of the data (one flip) says nothing about the shape
    const shape = Math.abs(diff) < Math.max(sim.step || 0, st.sd * 0.1) || st.sd === 0
      ? 'Mean and median are about the same.'
      : diff > 0
        ? 'The mean is bigger than the median, so a few high results are pulling the mean to the right.'
        : 'The mean is smaller than the median, so a few low results are pulling the mean to the left.';

    return `
      <p class="lead">The median is the <strong>middle</strong> result once everything is lined up in order.</p>
      <ol class="steps">
        <li><span class="step-title">Line up all ${fmt(n, 0)} results from smallest to largest</span>
          <div class="chips">${chipList(vals, { highlight: hl, positions, sfx })}</div></li>
        <li><span class="step-title">Find the middle position</span>
          <div class="eq">(${fmt(n, 0)} + 1) ÷ 2 = position <b>#${fmt((n + 1) / 2, 1)}</b></div></li>
        ${step3}
      </ol>
      <p class="rule-box">${shape}</p>`;
  }

  function explainSD(st, vals, sfx) {
    const n = st.n;
    const rows = vals.slice(0, Math.min(n, 6)).map(v => {
      const d = v - st.mean;
      return `<tr><td>${fmt(v)}${sfx}</td><td>${fmt(v)} − ${par(st.mean)} = ${fmt(d)}</td><td>${fmt(d * d)}</td></tr>`;
    }).join('');
    const more = n > 6 ? `<tr class="more"><td colspan="3">… and ${fmt(n - 6, 0)} more rows</td></tr>` : '';
    const pct = v => `${fmt(v * 100, 1)}%`;
    return `
      <p class="lead">The standard deviation is about how far a typical result is from the mean.</p>
      <ol class="steps">
        <li><span class="step-title">Find the mean</span>
          <div class="eq">Mean = <b>${fmt(st.mean, 3)}${sfx}</b></div></li>
        <li><span class="step-title">For every result, find its distance from the mean, then square it (multiply it by itself) so negatives don't cancel out positives</span>
          <div class="table-scroll"><table class="calc-table">
            <thead><tr><th>Result</th><th>Distance from mean</th><th>Distance squared</th></tr></thead>
            <tbody>${rows}${more}</tbody>
          </table></div></li>
        <li><span class="step-title">Add up all ${fmt(n, 0)} squared distances</span>
          <div class="eq">Total = <b>${fmt(st.ss)}</b></div></li>
        <li><span class="step-title">Divide by how many results there are. This is called the <em>variance</em>.</span>
          <div class="eq">${fmt(st.ss)} ÷ ${fmt(n, 0)} = <b>${fmt(st.variance, 3)}</b></div></li>
        <li><span class="step-title">Take the square root to get back to the original units</span>
          <div class="eq">√${fmt(st.variance, 3)} = <b>${fmt(st.sd, 3)}${sfx}</b></div></li>
      </ol>
      <div class="rule-box">
        <h3>The bell curve rule: 68, 95, 99.7</h3>
        <table>
          <thead><tr><th>Distance from the mean</th><th>Perfect bell curve</th><th>This simulation</th></tr></thead>
          <tbody>
            <tr><td>Within 1 SD (${fmt(st.mean - st.sd)} to ${fmt(st.mean + st.sd)})</td><td>about 68%</td><td><strong>${pct(st.within[0])}</strong></td></tr>
            <tr><td>Within 2 SD (${fmt(st.mean - 2 * st.sd)} to ${fmt(st.mean + 2 * st.sd)})</td><td>about 95%</td><td><strong>${pct(st.within[1])}</strong></td></tr>
            <tr><td>Within 3 SD (${fmt(st.mean - 3 * st.sd)} to ${fmt(st.mean + 3 * st.sd)})</td><td>about 99.7%</td><td><strong>${pct(st.within[2])}</strong></td></tr>
          </tbody>
        </table>
      </div>`;
  }


  // z-score of each edge of the chosen range
  function explainRange(st, sfx) {
    const z = v => (v - st.mean) / st.sd;
    const row = v => `<div class="eq">(${fmt(v)}${sfx} − ${par(st.mean)}${sfx}) ÷ ${fmt(st.sd)}${sfx} ${Math.abs(z(v) * 100 - Math.round(z(v) * 100)) < 1e-9 ? '=' : '≈'} <b>${fmtZ(z(v))}</b></div>`;
    return `
      <p class="lead">A z-score says how many SDs a value is from the mean. Below the mean is negative.</p>
      <p class="step-title">z-score = (value − mean) ÷ SD</p>
      ${[...new Set([sel.a, sel.b])].filter(isFinite).map(row).join('<br>')}
      <p class="rule-box">On a perfect bell curve, 68.27% is within 1 SD of the mean, 95.45% within 2, and 99.73% within 3.</p>`;
  }

  const TITLES = { mean: 'How the mean was found', median: 'How the median was found', sd: 'How the standard deviation was found', range: 'z-scores' };
  $$('.how-btn').forEach(btn => btn.addEventListener('click', () => {
    if (!stats || btn.getAttribute('aria-disabled') === 'true') return;
    const kind = btn.dataset.explain;
    $('#explainTitle').textContent = TITLES[kind];
    $('#explainBody').innerHTML =
      kind === 'mean' ? explainMean(stats, sim.values, sim.suffix) :
      kind === 'median' ? explainMedian(stats, sim.suffix) :
      kind === 'sd' ? explainSD(stats, sim.values, sim.suffix) : explainRange(stats, sim.suffix);
    $('#explainModal').showModal();
    $('#explainModal').scrollTop = 0;
  }));

  updatePanel();
})();
