(() => {
  'use strict';

  const X_MAX = 30;
  const Y_MAX = 20;
  const SVG_NS = 'http://www.w3.org/2000/svg';

  const $ = (id) => document.getElementById(id);

  const svg = $('graph');
  const scene = $('scene');
  const hoverLayer = $('hoverLayer');
  const wrap = $('graphWrap');
  const sayEl = $('rlSay');
  const askEl = $('rlAsk');

  const inputs = {
    yLabel: $('yLabel'),
    yUnits: $('yUnits'),
    xLabel: $('xLabel'),
    xUnits: $('xUnits'),
  };
  const coordsInput = $('coords');
  const coordsMsg = $('coordsMsg');

  const menu = $('pointMenu');
  const menuCoords = $('pointMenuCoords');

  const setup = $('rlSetup');
  const rocPanel = $('rocPanel');
  const rocWork = $('rocWork');
  const rocShow = $('rocShow');
  const undoBtn = $('undoBtn');
  const clearBtn = $('clearBtn');

  const state = {
    points: [],            // {x, y}, always sorted by x, x values unique
    mode: 'none',          // 'fit' | 'connect' | 'none'
    roc: { open: false, p1: null, p2: null, shown: false },
    menuPoint: null,
  };

  let geom = null;         // layout of the plot area, set by render()
  let taken = [];          // boxes already used by dots, lines and labels

  /* ---------- helpers ---------- */

  function el(tag, attrs, parent, text) {
    const node = document.createElementNS(SVG_NS, tag);
    for (const [k, v] of Object.entries(attrs || {})) node.setAttribute(k, v);
    if (text != null) node.textContent = text;
    if (parent) parent.appendChild(node);
    return node;
  }

  const round2 = (n) => {
    const r = Math.round(n * 100) / 100;
    return Object.is(r, -0) ? 0 : r;
  };

  // Plain number, safe to put back into the coordinates field.
  const num = (n) => String(round2(n));

  // Number for display, with a real minus sign.
  const mathNum = (n) => num(n).replace('-', '−');

  // "=" when the number is exact, "≈" when it had to be rounded.
  const eqSign = (n) => (Math.abs(n - round2(n)) < 1e-9 ? '=' : '≈');

  const pointText = (p) => `(${mathNum(p.x)}, ${mathNum(p.y)})`;

  const labelText = (k) => inputs[k].value.trim();

  function singular(word) {
    if (/ies$/i.test(word)) return word.slice(0, -3) + 'y';
    if (/[^s]s$/i.test(word)) return word.slice(0, -1);
    return word;
  }

  function rateUnits(rate) {
    let yU = labelText('yUnits');
    if (Math.abs(round2(rate)) === 1) yU = singular(yU);
    const xU = labelText('xUnits');
    if (yU && xU) return `${yU} per ${singular(xU)}`;
    if (yU) return yU;
    if (xU) return `per ${singular(xU)}`;
    return '';
  }

  const findPoint = (x) => state.points.find((p) => p.x === x) || null;
  const samePoint = (a, b) => a && b && a.x === b.x && a.y === b.y;

  /* One message above the graph. A passing one gives way to the standing one. */
  let passing = '';
  let sayTimer = null;
  function say(msg) {
    passing = msg;
    clearTimeout(sayTimer);
    if (msg) sayTimer = setTimeout(() => { passing = ''; renderSay(); }, 5000);
    renderSay();
  }

  function standingMessage() {
    const { open, p1, p2 } = state.roc;
    if (open) {
      if (state.points.length < 2) return 'Add at least 2 points first.';
      if (!p1) return 'Click a point on the graph.';
      if (!p2) return 'Now click another point.';
      return '';
    }
    if (!state.points.length) return 'Click the graph to add a point.';
    if (state.mode === 'fit') {
      const fit = bestFit();
      if (!fit) return 'A line of best fit needs at least 2 points.';
      if (fit.b < 0 || fit.b > Y_MAX) return `The y-intercept (${mathNum(fit.b)}) is off the graph.`;
    }
    return '';
  }

  function renderSay() { sayEl.textContent = passing || standingMessage(); }

  /* ---------- undo ---------- */

  const past = [];
  let before = [];                                    // the points as they were last drawn
  const samePoints = (a, b) => a.length === b.length && a.every((p, i) => samePoint(p, b[i]));

  /** Every change of the points is one step back, wherever it came from. */
  function track() {
    if (samePoints(before, state.points)) return;
    past.push(before);
    before = state.points.map((p) => ({ ...p }));
  }

  function undo() {
    if (!past.length) return;
    state.points = past.pop();
    before = state.points.map((p) => ({ ...p }));
    closeMenu(); closeAsk(); passing = '';
    syncCoordsField();
    update();
  }

  /* ---------- math ---------- */

  function bestFit() {
    const pts = state.points;
    const n = pts.length;
    if (n < 2) return null;
    let sx = 0, sy = 0, sxy = 0, sxx = 0;
    for (const p of pts) {
      sx += p.x; sy += p.y; sxy += p.x * p.y; sxx += p.x * p.x;
    }
    const denom = n * sxx - sx * sx;
    if (denom === 0) return null;
    const m = (n * sxy - sx * sy) / denom;
    const b = (sy - m * sx) / n;
    return { m, b };
  }

  /* ---------- rendering ---------- */

  function render() {
    const W = wrap.clientWidth;
    const H = wrap.clientHeight;
    if (!W || !H) return;

    // type sizes come from the stylesheet: labels on the graph's box, the equation on the svg
    const fs = parseFloat(getComputedStyle(document.documentElement).fontSize);
    const labelFs = parseFloat(getComputedStyle(wrap).fontSize);
    const ml = labelFs * 2.95;
    const mb = labelFs * 2.55;
    const mt = labelFs * 0.55;
    const mr = labelFs * 0.8;
    const pw = W - ml - mr;
    const ph = H - mt - mb;

    const sx = (x) => ml + (x / X_MAX) * pw;
    const sy = (y) => mt + ph - (y / Y_MAX) * ph;
    geom = { ml, mt, pw, ph, fs, sx, sy, labelFs, reach: Math.max(13, Math.min(22, (pw / X_MAX) * 0.85)) };
    const r = fs * 0.42;
    taken = state.points.map((p) => ({ x: sx(p.x) - r, y: sy(p.y) - r, w: 2 * r, h: 2 * r }));

    const active = document.activeElement && document.activeElement.closest('.pt');
    const focused = active ? Number(active.dataset.x) : null;
    svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
    scene.replaceChildren();

    const defs = el('defs', {}, scene);
    const clip = el('clipPath', { id: 'plotClip' }, defs);
    el('rect', { x: ml, y: mt, width: pw, height: ph }, clip);

    // Grid
    const grid = el('g', {}, scene);
    for (let x = 1; x <= X_MAX; x++) {
      el('line', {
        class: x % 5 === 0 ? 'grid-major' : 'grid-minor',
        x1: sx(x), y1: sy(0), x2: sx(x), y2: sy(Y_MAX),
      }, grid);
    }
    for (let y = 1; y <= Y_MAX; y++) {
      el('line', {
        class: y % 5 === 0 ? 'grid-major' : 'grid-minor',
        x1: sx(0), y1: sy(y), x2: sx(X_MAX), y2: sy(y),
      }, grid);
    }

    // Axes
    el('line', { class: 'axis', x1: sx(0), y1: sy(0), x2: sx(X_MAX), y2: sy(0) }, scene);
    el('line', { class: 'axis', x1: sx(0), y1: sy(0), x2: sx(0), y2: sy(Y_MAX) }, scene);

    // Tick numbers: every one if they fit, otherwise by fives, on the heavier lines
    const tickFs = labelFs;
    const xStep = [1, 5, 10].find((s) => s * (pw / X_MAX) >= tickFs * 1.6) || 10;
    const yStep = [1, 5, 10].find((s) => s * (ph / Y_MAX) >= tickFs * 1.15) || 10;
    for (let x = 0; x <= X_MAX; x += xStep) {
      el('text', {
        class: 'tick-label', x: sx(x), y: sy(0) + tickFs * 0.3,
        'font-size': tickFs, 'text-anchor': 'middle', 'dominant-baseline': 'hanging',
      }, scene, x);
    }
    for (let y = yStep; y <= Y_MAX; y += yStep) {
      el('text', {
        class: 'tick-label', x: sx(0) - tickFs * 0.35, y: sy(y),
        'font-size': tickFs, 'text-anchor': 'end', 'dominant-baseline': 'central',
      }, scene, y);
    }

    // Axis labels
    drawAxisLabel('x', ml + pw / 2, H - labelFs * 0.72, labelFs, 0);
    drawAxisLabel('y', labelFs * 0.72, mt + ph / 2, labelFs, -90);

    // Connect the dots / line of best fit
    const fit = state.mode === 'fit' ? bestFit() : null;
    const series = el('g', { 'clip-path': 'url(#plotClip)' }, scene);
    if (state.mode === 'connect' && state.points.length > 1) {
      el('polyline', {
        class: 'series-connect',
        points: state.points.map((p) => `${sx(p.x)},${sy(p.y)}`).join(' '),
      }, series);
    }
    if (fit) {
      el('line', {
        class: 'series-fit',
        x1: sx(0), y1: sy(fit.b), x2: sx(X_MAX), y2: sy(fit.m * X_MAX + fit.b),
      }, series);
    }

    drawRocOverlay();
    drawIntercepts(fit);
    if (fit) drawEquation(fit);

    // Points (drawn last so they stay clickable)
    for (const p of state.points) {
      const g = el('g', { class: 'pt', 'data-x': p.x, tabindex: 0, role: 'button', 'aria-label': `Point ${pointText(p)}` }, scene);
      el('title', {}, g, pointText(p));
      el('circle', { class: 'pt-hit', cx: sx(p.x), cy: sy(p.y), r: geom.reach }, g);
      el('circle', { class: 'pt-dot', cx: sx(p.x), cy: sy(p.y), r }, g);
      if (p.x === focused) g.focus({ preventScroll: true });
    }
  }

  function drawAxisLabel(axis, x, y, size, rotate) {
    const label = labelText(axis === 'x' ? 'xLabel' : 'yLabel');
    const units = labelText(axis === 'x' ? 'xUnits' : 'yUnits');
    let text = label || axis;
    if (units) text += ` (${units})`;
    el('text', {
      class: 'axis-label' + (label || units ? '' : ' placeholder'),
      x, y,
      'font-size': size,
      'text-anchor': 'middle',
      'dominant-baseline': 'central',
      transform: rotate ? `rotate(${rotate} ${x} ${y})` : '',
    }, scene, text);
  }

  function drawRocOverlay() {
    const { p1, p2, open } = state.roc;
    if (!open) return;
    const { sx, sy, fs } = geom;
    const g = el('g', { 'pointer-events': 'none' }, scene);

    if (p1 && p2) {
      const cx = sx(p2.x);
      const cy = sy(p1.y);
      const run = p2.x - p1.x;
      const rise = p2.y - p1.y;
      el('line', { class: 'roc-leg', x1: sx(p1.x), y1: cy, x2: cx, y2: cy }, g);
      el('line', { class: 'roc-leg', x1: cx, y1: cy, x2: cx, y2: sy(p2.y) }, g);

      // Dashed line joining the two points, on a white casing so it stays
      // visible even when it lies right on top of the best-fit / connect line
      const seg = { x1: sx(p1.x), y1: sy(p1.y), x2: cx, y2: sy(p2.y) };
      el('line', { class: 'roc-connect-casing', ...seg }, g);
      el('line', { class: 'roc-connect', ...seg }, g);

      const ring = fs * 0.95;
      taken.push(
        ...[p1, p2].map((p) => ({ x: sx(p.x) - ring, y: sy(p.y) - ring, w: 2 * ring, h: 2 * ring })),
        { x: Math.min(sx(p1.x), cx), y: cy - 4, w: Math.abs(cx - sx(p1.x)), h: 8 },
        { x: cx - 4, y: Math.min(cy, sy(p2.y)), w: 8, h: Math.abs(sy(p2.y) - cy) },
      );
      // the run goes on the far side of its leg from the triangle, and so does the rise
      const midX = (sx(p1.x) + cx) / 2, midY = (cy + sy(p2.y)) / 2, down = rise >= 0, right = run > 0;
      place(g, 'roc-leg-label', `run ${mathNum(run)}`, (w, h) => {
        const near = down ? cy + 8 : cy - h - 8, far = down ? cy + ring + 4 : cy - ring - h - 4;
        return [[midX - w / 2, near], [right ? sx(p1.x) + ring + 2 : sx(p1.x) - ring - 2 - w, near], [midX - w / 2, far], [right ? sx(p1.x) + 4 : sx(p1.x) - 4 - w, far], [midX - w / 2, down ? cy - h - 8 : cy + 8]];
      });
      place(g, 'roc-leg-label', `rise ${mathNum(rise)}`, (w, h) => [0, -0.5, 0.5, -1, 1].flatMap((k) => [[right ? cx + 12 : cx - 12 - w, midY - h / 2 + k * h], [right ? cx - 12 - w : cx + 12, midY - h / 2 + k * h]]));
    }

    [p1, p2].forEach((p, i) => {
      if (!p) return;
      el('circle', { class: 'roc-ring', cx: sx(p.x), cy: sy(p.y), r: fs * 0.8 }, g);
      const d = fs * 0.85;
      place(g, 'roc-num', String(i + 1), (w, h) => [[sx(p.x) - d - w, sy(p.y) - d - h], [sx(p.x) + d, sy(p.y) - d - h], [sx(p.x) - d - w, sy(p.y) + d], [sx(p.x) + d, sy(p.y) + d]]);
    });
  }

  /* ---- labels that keep out of each other's way ---- */

  const overlap = (a, b) => Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x)) * Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y));

  /** Does the straight piece from a to b pass through the box? */
  function hits(box, [ax, ay], [bx, by]) {
    for (let i = 0; i <= 60; i++) {
      const x = ax + ((bx - ax) * i) / 60, y = ay + ((by - ay) * i) / 60;
      if (x > box.x - 3 && x < box.x + box.w + 3 && y > box.y - 3 && y < box.y + box.h + 3) return true;
    }
    return false;
  }

  /** The lines on the graph right now, as pieces from point to point. */
  function pieces() {
    const { sx, sy } = geom;
    const list = [];
    const fit = state.mode === 'fit' ? bestFit() : null;
    if (fit) for (let x = 0; x < X_MAX; x++) list.push([[sx(x), sy(fit.m * x + fit.b)], [sx(x + 1), sy(fit.m * (x + 1) + fit.b)]]);
    if (state.mode === 'connect') state.points.slice(1).forEach((p, i) => list.push([[sx(state.points[i].x), sy(state.points[i].y)], [sx(p.x), sy(p.y)]]));
    return list;
  }

  /** Writes a label at the first clear spot, or at the least crowded one. */
  function place(parent, cls, html, spots, size) {
    const { ml, mt, pw, ph, labelFs } = geom;
    const fs = size || labelFs;
    const text = el('text', { class: cls + ' halo', 'font-size': fs }, parent);
    text.innerHTML = html;
    const w = text.getComputedTextLength() + 8, h = fs * 0.86;
    const lines = pieces();
    let best = null, bestCost = Infinity;
    for (const [x, y] of spots(w, h)) {
      const box = { x, y, w, h };
      if (x < ml + 3 || x + w > ml + pw + fs * 0.6 || y < mt - fs * 0.3 || y + h > mt + ph - 2) continue;
      const cost = taken.reduce((sum, t) => sum + overlap(box, t), 0) + (lines.some(([a, b]) => hits(box, a, b)) ? 400 : 0);
      if (cost < bestCost) { best = box; bestCost = cost; }
      if (!cost) break;
    }
    if (!best) { text.remove(); return null; }
    text.setAttribute('x', best.x + 4);
    text.setAttribute('y', best.y + h * 0.86);
    taken.push(best);
    return best;
  }

  function drawIntercepts(fit) {
    const { sx, sy, fs } = geom;
    const units = labelText('yUnits');
    const userZero = findPoint(0);
    const fitOnGraph = fit && fit.b >= -1e-9 && fit.b <= Y_MAX;
    const g = el('g', { 'pointer-events': 'none' }, scene);
    const label = (y) => {
      const py = sy(y), left = sx(0) + fs * 0.9;
      const unit = units && Math.abs(round2(y)) === 1 ? singular(units) : units;
      const sign = eqSign(y) === '=' ? ':' : ' ≈';
      place(g, 'intercept-text', `y-intercept${sign} ${mathNum(y)}${unit ? ' ' + esc(unit) : ''}`, (w, h) =>
        [[left, py - h / 2], [left, py - h - 8], [left, py + 8], [left, py - 2 * h - 8], [left, py + h + 8], [left, py - 3 * h], [left, py + 2 * h + 8], [left + fs * 3, py - h - 8], [left + fs * 3, py + 8]]);
    };
    if (fitOnGraph) {
      const r = fs * 0.5, px = sx(0), py = sy(fit.b);
      el('rect', { class: 'intercept-marker', x: px - r, y: py - r, width: r * 2, height: r * 2, transform: `rotate(45 ${px} ${py})` }, g);
      label(fit.b);
    } else if (userZero) {
      el('circle', { class: 'intercept-ring', cx: sx(0), cy: sy(userZero.y), r: fs * 0.75 }, g);
      label(userZero.y);
    }
  }

  const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;');

  /** The equation sits beside its own line. */
  function drawEquation(fit) {
    const { sx, sy } = geom;
    const m = round2(fit.m), b = round2(fit.b);
    const x = '<tspan class="var">x</tspan>';
    let rhs = m === 0 ? mathNum(b) : (m === 1 ? '' : m === -1 ? '−' : mathNum(m)) + x;
    if (m !== 0 && b > 0) rhs += ` + ${mathNum(b)}`;
    if (m !== 0 && b < 0) rhs += ` − ${mathNum(-b)}`;
    const exact = eqSign(fit.m) === '=' && eqSign(fit.b) === '=';
    const size = parseFloat(getComputedStyle(svg).fontSize);
    place(scene, 'fit-equation', `<tspan class="var">y</tspan> ${exact ? '=' : '≈'} ${rhs}`, (w, h) => {
      const list = [];
      for (let gx = X_MAX; gx >= 2; gx -= 0.5) {
        const gy = fit.m * gx + fit.b;
        if (gy < 0 || gy > Y_MAX) continue;
        // beside the line: its near corner just clears it
        const up = fit.m >= 0;
        list.push([sx(gx) - w - 10, up ? sy(gy) - h - 12 : sy(gy) + 12], [sx(gx) + 12, up ? sy(gy) + 12 : sy(gy) - h - 12]);
      }
      return list;
    }, size);
  }

  function renderRoc() {
    const { open, p1, p2, shown } = state.roc;
    rocPanel.hidden = !open;
    setup.hidden = open;
    rocShow.hidden = !(p1 && p2) || shown;
    rocWork.replaceChildren();
    if (!open || !p1) return;

    const line = document.createElement('p');
    line.className = 'roc-points';
    line.append(...[p1, p2].map((p, i) => {
      const s = document.createElement('span');
      s.innerHTML = `<b class="roc-badge">${i + 1}</b>${p ? pointText(p) : '?'}`;
      return s;
    }));
    rocWork.append(line);
    if (!p2) return;

    const rise = p2.y - p1.y;
    const run = p2.x - p1.x;
    const rate = rise / run;
    const first = calcLine('', 'change in y', 'change in x');
    rocWork.append(first);
    if (!shown) { first.append(' = ?'); return; }

    const part = (v) => (v < 0 ? `(${mathNum(v)})` : mathNum(v));
    rocWork.append(
      calcLine('=', `${mathNum(p2.y)} − ${part(p1.y)}`, `${mathNum(p2.x)} − ${part(p1.x)}`),
      calcLine('=', mathNum(rise), mathNum(run)),
    );
    const answer = document.createElement('p');
    answer.className = 'roc-answer';
    answer.textContent = `${eqSign(rate)} ${mathNum(rate)} `;
    const units = rateUnits(rate);
    if (units) {
      const u = document.createElement('span');
      u.className = 'units';
      u.textContent = units;
      answer.appendChild(u);
    }
    rocWork.appendChild(answer);
  }

  function calcLine(prefix, top, bottom) {
    const line = document.createElement('div');
    line.className = 'calc-line';
    if (prefix) line.append(prefix);
    const frac = document.createElement('span');
    frac.className = 'stacked';
    const t = document.createElement('span');
    const b = document.createElement('span');
    t.textContent = top;
    b.textContent = bottom;
    frac.append(t, b);
    line.appendChild(frac);
    return line;
  }

  function update() {
    // Drop rate-of-change selections whose points no longer exist
    const roc = state.roc;
    if (roc.p1 && !samePoint(findPoint(roc.p1.x), roc.p1)) { roc.p1 = null; roc.p2 = null; }
    if (roc.p2 && !samePoint(findPoint(roc.p2.x), roc.p2)) { roc.p2 = null; }
    track();
    render();
    renderRoc();
    renderSay();
    undoBtn.setAttribute('aria-disabled', !past.length);
    clearBtn.setAttribute('aria-disabled', !state.points.length);
  }

  /* ---------- points & coordinates field ---------- */

  function syncCoordsField() {
    coordsInput.value = state.points.map((p) => `(${num(p.x)}, ${num(p.y)})`).join(', ');
    setCoordsError('');
  }

  function setCoordsError(msg) {
    coordsMsg.textContent = msg;
    coordsInput.classList.toggle('has-error', !!msg);
    coordsInput.setAttribute('aria-invalid', !!msg);
  }

  function addPoint(x, y) {
    if (findPoint(x)) {
      say(`x = ${x} already has a point. Each x can be used once.`);
      return;
    }
    state.points.push({ x, y });
    state.points.sort((a, b) => a.x - b.x);
    syncCoordsField();
    update();
  }

  function deletePoint(p) {
    state.points = state.points.filter((q) => q.x !== p.x);
    syncCoordsField();
    update();
  }

  const FORMAT = 'Write points like (2, 5), (4, 9).';

  function parseCoords(text) {
    const re = /\(\s*([-−+]?\d*\.?\d+)\s*,\s*([-−+]?\d*\.?\d+)\s*\)/g;
    const pts = [];
    const errors = [];
    const seen = new Set();
    for (const m of text.matchAll(re)) {
      const [x, y] = [m[1], m[2]].map((s) => Number(s.replace('−', '-')));
      if (x < 0 || x > X_MAX || y < 0 || y > Y_MAX) {
        errors.push(`(${mathNum(x)}, ${mathNum(y)}) is off the graph. x goes from 0 to ${X_MAX}, y from 0 to ${Y_MAX}.`);
        continue;
      }
      if (seen.has(x)) {
        errors.push(`x = ${mathNum(x)} is there twice. Each x can be used once.`);
        continue;
      }
      seen.add(x);
      pts.push({ x, y });
    }
    pts.sort((a, b) => a.x - b.x);
    const unread = !!text.replace(re, '').replace(/[\s,;]/g, '');   // something that isn't a point
    return { pts, errors, unread };
  }

  coordsInput.addEventListener('input', () => {
    const { pts, errors } = parseCoords(coordsInput.value);
    state.points = pts;
    setCoordsError(errors[0] || '');
    closeMenu();
    update();
  });

  // The format is checked when the teacher is done typing, not in the middle of a point.
  coordsInput.addEventListener('change', () => {
    const { errors, unread } = parseCoords(coordsInput.value);
    if (unread) setCoordsError(FORMAT);
    else if (!errors.length) syncCoordsField();
  });

  coordsInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') { coordsInput.dispatchEvent(new Event('change')); }
  });

  /* ---------- graph interaction ---------- */

  function toData(e) {
    if (!geom) return null;
    const rect = svg.getBoundingClientRect();
    const px = e.clientX - rect.left;
    const py = e.clientY - rect.top;
    const x = ((px - geom.ml) / geom.pw) * X_MAX;
    const y = ((geom.mt + geom.ph - py) / geom.ph) * Y_MAX;
    if (x < -0.5 || x > X_MAX + 0.5 || y < -0.5 || y > Y_MAX + 0.5) return null;
    return {
      x: Math.min(X_MAX, Math.max(0, Math.round(x))),
      y: Math.min(Y_MAX, Math.max(0, Math.round(y))),
    };
  }

  /** The closest dot to the cursor, if it is close enough to be the one meant. */
  function pointNear(e) {
    if (!geom) return null;
    const rect = svg.getBoundingClientRect();
    let best = null, bestD = geom.reach;
    for (const p of state.points) {
      const d = Math.hypot(e.clientX - rect.left - geom.sx(p.x), e.clientY - rect.top - geom.sy(p.y));
      if (d <= bestD) { best = p; bestD = d; }
    }
    return best;
  }

  svg.addEventListener('click', (e) => {
    const hit = pointNear(e);
    if (hit) { onPointClick(hit); return; }
    if (!menu.hidden) { closeMenu(); return; }
    const d = toData(e);
    if (d) addPoint(d.x, d.y);
  });

  svg.addEventListener('pointermove', (e) => {
    hoverLayer.replaceChildren();
    if (e.pointerType === 'touch' || pointNear(e) || !menu.hidden) return;
    const d = toData(e);
    if (!d) return;
    const { sx, sy, fs } = geom;
    const blocked = !!findPoint(d.x);
    const cls = blocked ? ' blocked' : '';
    el('circle', { class: 'ghost-dot' + cls, cx: sx(d.x), cy: sy(d.y), r: fs * 0.42 }, hoverLayer);
    if (blocked) return;
    const { labelFs } = geom;
    const text = el('text', { class: 'ghost-text halo', 'font-size': labelFs }, hoverLayer, `(${d.x}, ${d.y})`);
    const w = text.getComputedTextLength(), flip = sx(d.x) + fs + w > geom.ml + geom.pw;
    text.setAttribute('x', flip ? sx(d.x) - fs - w : sx(d.x) + fs);
    text.setAttribute('y', d.y > Y_MAX - 3 ? sy(d.y) + labelFs : sy(d.y) - labelFs * 0.4);
  });

  svg.addEventListener('pointerleave', () => hoverLayer.replaceChildren());

  function onPointClick(p) {
    if (state.roc.open) {
      rocSelect(p);
      return;
    }
    openMenu(p);
  }

  /* ---------- point menu ---------- */

  function openMenu(p) {
    state.menuPoint = p;
    hoverLayer.replaceChildren();
    menuCoords.textContent = pointText(p);
    menu.hidden = false;
    const { sx, sy, fs } = geom;
    const mw = menu.offsetWidth;
    const mh = menu.offsetHeight;
    let left = sx(p.x) + fs * 1.2;
    if (left + mw > wrap.clientWidth - 8) left = sx(p.x) - fs * 1.2 - mw;
    let top = sy(p.y) - mh / 2;
    top = Math.max(8, Math.min(wrap.clientHeight - mh - 8, top));
    menu.style.left = `${Math.max(8, left)}px`;
    menu.style.top = `${top}px`;
    $('menuRoc').focus();
  }

  function closeMenu() {
    menu.hidden = true;
    state.menuPoint = null;
  }

  $('menuDelete').addEventListener('click', () => {
    const p = state.menuPoint;
    closeMenu();
    if (p) deletePoint(p);
  });

  $('menuRoc').addEventListener('click', () => {
    const p = state.menuPoint;
    closeMenu();
    openRoc(p);
  });

  $('menuCancel').addEventListener('click', closeMenu);

  document.addEventListener('pointerdown', (e) => {
    if (!menu.hidden && !menu.contains(e.target) && !svg.contains(e.target)) closeMenu();
  });

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      if (!menu.hidden) closeMenu();
      else if (state.roc.open) closeRoc();
    }
  });

  /* ---------- rate of change tool ---------- */

  function openRoc(p1) {
    state.roc = { open: true, p1: p1 || null, p2: null, shown: false };
    closeMenu(); closeAsk(); say('');
    update();
    $('rocClose').focus({ preventScroll: true });
    // on a phone the button is under the graph: bring the graph back into view
    if (window.innerWidth <= 950) wrap.scrollIntoView({ block: 'center' });
  }

  function closeRoc() {
    state.roc = { open: false, p1: null, p2: null, shown: false };
    say('');
    update();
  }

  function rocSelect(p) {
    const roc = state.roc;
    if (!roc.p1 || roc.p2) { roc.p1 = p; roc.p2 = null; }
    else if (samePoint(roc.p1, p)) return say('Pick a different point.');
    else roc.p2 = p;
    roc.shown = false;
    say('');
    update();
  }

  $('rocBtn').addEventListener('click', () => openRoc(null));
  $('rocClose').addEventListener('click', closeRoc);

  rocShow.addEventListener('click', () => { state.roc.shown = true; update(); $('rocClose').focus({ preventScroll: true }); });

  /* ---------- other controls ---------- */

  Object.values(inputs).forEach((input) => input.addEventListener('input', update));

  document.querySelectorAll('input[name="mode"]').forEach((radio) => {
    radio.addEventListener('change', () => {
      if (radio.checked) {
        state.mode = radio.value;
        update();
      }
    });
  });

  /* ---------- undo and start over ---------- */

  undoBtn.addEventListener('click', undo);

  function closeAsk() { askEl.hidden = true; sayEl.hidden = false; }

  clearBtn.addEventListener('click', () => {
    const n = state.points.length;
    if (!n) return;
    closeMenu();
    $('rlAskText').textContent = `Remove ${n === 1 ? 'the point' : `all ${n} points`}?`;
    askEl.hidden = false;
    sayEl.hidden = true;
    $('askYes').focus();
  });

  $('askYes').addEventListener('click', () => {
    state.points = [];
    closeAsk();
    syncCoordsField();
    update();
    undoBtn.focus();
  });
  $('askNo').addEventListener('click', () => { closeAsk(); clearBtn.focus(); });

  svg.addEventListener('keydown', (e) => {
    const g = e.target.closest('[data-x]');
    if (!g || (e.key !== 'Enter' && e.key !== ' ')) return;
    e.preventDefault();
    onPointClick(findPoint(Number(g.dataset.x)));
  });

  new ResizeObserver(() => {
    closeMenu();
    render();
  }).observe(wrap);

  if (document.fonts && document.fonts.ready) document.fonts.ready.then(render);

  state.mode = document.querySelector('input[name="mode"]:checked').value;
  update();
})();
