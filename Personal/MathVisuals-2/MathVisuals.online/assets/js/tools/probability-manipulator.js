/* ============================================================
   Probability Manipulator
   Two separate experiments (A and B), a grid of equally likely
   squares for each, and one big grid that pairs every result of
   A with every result of B. The answer to "or" and "and" is the
   number of squares that count.

   Everything on screen is drawn from `S` by render(). Undo keeps
   copies of S.
   ============================================================ */

(function () {
  'use strict';

  var DEN_MAX = 20;
  var NAME_MAX = 18;

  var $ = function (id) { return document.getElementById(id); };
  var copy = function (o) { return JSON.parse(JSON.stringify(o)); };

  /* A side is what its form says (d, n, names) plus `built`, the grid
     made from it: { den, outcomes: [{ num, label }, { num, label }] }.
     While `editing` is on, the grid is out of date and can't be used. */
  function blank() {
    return {
      A: { d: '2', n: ['1', '1'], names: ['', ''], built: null, editing: false },
      B: { d: '4', n: ['1', '3'], names: ['', ''], built: null, editing: false },
      view: 'pair',              /* 'pair' = two grids, 'combo' = one big grid */
      pick: { A: 0, B: 0 },
      op: 'or',
      counted: false,            /* the answer is showing */
      rule: false                /* the rule is showing in place of the squares */
    };
  }

  var S = blank();
  var past = [];

  function remember() {
    readForms();
    past.push(copy(S));
    if (past.length > 60) past.shift();
  }

  /* ==========================================================
     Colors
     Always pale, so dark names stay readable on them in both
     themes. An outcome named after a color gets that color;
     the rest take the first free one from the list.
     ========================================================== */

  var WORDS = {
    red: [352, 85, 86], pink: [330, 85, 88], orange: [28, 92, 84], yellow: [52, 92, 82],
    gold: [46, 80, 80], green: [135, 60, 82], blue: [214, 88, 86], purple: [270, 80, 88],
    violet: [270, 80, 88], teal: [178, 60, 80], brown: [28, 38, 76], black: [220, 8, 74],
    gray: [220, 8, 84], grey: [220, 8, 84], white: [220, 20, 97]
  };
  var FREE = [[50, 88, 82], [262, 85, 90], [166, 60, 82], [330, 80, 90], [24, 90, 86], [205, 85, 86]];

  function css(c) { return 'hsl(' + c[0].toFixed(0) + ' ' + c[1].toFixed(0) + '% ' + c[2].toFixed(0) + '%)'; }

  function colors() {
    var used = [], out = { A: [], B: [] };
    var apart = function (a, b) { var d = Math.abs(a - b) % 360; return Math.min(d, 360 - d); };
    ['A', 'B'].forEach(function (side) {
      if (S[side].built) S[side].built.outcomes.forEach(function (o, i) {
        var c = WORDS[o.label.toLowerCase()];
        if (c) { out[side][i] = c; used.push(c[0]); }
      });
    });
    ['A', 'B'].forEach(function (side) {
      [0, 1].forEach(function (i) {
        if (out[side][i]) return;
        var c = FREE.filter(function (f) { return used.every(function (h) { return apart(h, f[0]) >= 30; }); })[0] ||
          FREE.filter(function (f) { return used.indexOf(f[0]) < 0; })[0] || FREE[0];
        out[side][i] = c;
        used.push(c[0]);
      });
    });
    return out;
  }

  /* The color of "both": halfway between the two, and deeper than either. */
  function blend(c1, c2) {
    var x = c1[1] * Math.cos(c1[0] * Math.PI / 180) + c2[1] * Math.cos(c2[0] * Math.PI / 180);
    var y = c1[1] * Math.sin(c1[0] * Math.PI / 180) + c2[1] * Math.sin(c2[0] * Math.PI / 180);
    var h = (Math.atan2(y, x) * 180 / Math.PI + 360) % 360;
    return [h, Math.max(58, Math.min(90, Math.hypot(x, y) / 2)), 68];
  }

  /* ==========================================================
     Fractions and words
     ========================================================== */

  function gcd(a, b) { while (b) { var t = b; b = a % b; a = t; } return a || 1; }

  function el(tag, cls, text) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  }

  /* 3 and 8 as a stacked fraction */
  function stacked(n, d) {
    var f = el('span', 'stacked');
    f.append(el('span', '', n), el('span', '', d));
    f.setAttribute('role', 'img');
    f.setAttribute('aria-label', n + '/' + d);
    return f;
  }

  /* the same, but none is 0 and all of them is 1 */
  function chance(n, d) {
    return n === 0 ? document.createTextNode('0') : n === d ? document.createTextNode('1') : stacked(n, d);
  }

  function percent(n, d) {
    var p = n / d * 100, r = Math.round(p * 100) / 100;
    return (Math.abs(p - r) < 1e-9 ? '= ' : '≈ ') + r + '%';
  }

  function squares(n) { return n + (n === 1 ? ' square' : ' squares'); }

  /* ==========================================================
     Grids
     ========================================================== */

  /* Only exact divisors, so every place in the grid is a square
     that counts as one result. Closest to square cells wins.   */
  function bestCols(n, w, h) {
    var best = 1, score = Infinity;
    for (var c = 1; c <= n; c++) {
      if (n % c) continue;
      var s = Math.abs(Math.log((w / c) / (h / (n / c))));
      if (s < score) { score = s; best = c; }
    }
    return best;
  }

  var pen = document.createElement('canvas').getContext('2d');

  /* The biggest type (up to max) at which every name fits its square,
     or 0 when that would be too small to read.                      */
  function fitNames(host, names, w, h, max) {
    pen.font = '700 100px ' + getComputedStyle(host).fontFamily;
    var words = names.map(function (t) { return t.split(' ').map(function (x) { return pen.measureText(x).width / 100; }); });
    var space = pen.measureText(' ').width / 100;
    for (var fs = Math.floor(max); fs >= 13; fs--) {
      var ok = words.every(function (ws) {
        var lines = 1, x = 0;
        for (var i = 0; i < ws.length; i++) {
          if (ws[i] * fs > w - 10) return false;
          var next = x ? x + space + ws[i] : ws[i];
          if (next * fs > w - 10) { lines++; x = ws[i]; } else x = next;
        }
        return lines * fs * 1.12 <= h - 8;
      });
      if (ok) return fs;
    }
    return 0;
  }

  /* cells: [{ name, fill, out }], in rows. cols is optional. */
  function drawGrid(host, cells, cols, still) {
    host._draw = function () { drawGrid(host, cells, cols, true); };
    var W = host.clientWidth, H = host.clientHeight;
    if (W < 10 || H < 10) return;
    var gap = 3;
    cols = cols || bestCols(cells.length, W, H);
    var rows = cells.length / cols;
    var w = (W - gap * (cols + 1)) / cols, h = (H - gap * (rows + 1)) / rows;
    var names = cells.map(function (c) { return c.name; }).filter(function (t, i, all) { return all.indexOf(t) === i; });
    var fs = fitNames(host, names, w, h, parseFloat(getComputedStyle(host).getPropertyValue('font-size')));

    var grid = el('div', 'grid' + (still ? ' is-still' : '') + (fs ? '' : ' no-names'));
    grid.style.gridTemplateColumns = 'repeat(' + cols + ', minmax(0, 1fr))';
    grid.style.gridTemplateRows = 'repeat(' + rows + ', minmax(0, 1fr))';
    if (fs) grid.style.fontSize = fs + 'px';
    grid.setAttribute('role', 'img');
    grid.setAttribute('aria-label', squares(cells.length) + ', ' + cols + ' across and ' + rows + ' down: ' + names.map(function (t) {
      var same = cells.filter(function (c) { return c.name === t; });
      return same.length + ' × ' + t + (same[0].out ? ' (crossed out)' : '');
    }).join('; '));
    cells.forEach(function (c, i) {
      var e = el('div', 'cell' + (c.out ? ' is-out' : ''), fs ? c.name : '');
      if (c.fill) e.style.background = c.fill;
      if (!still) e.style.animationDelay = Math.min(i * 6, 320) + 'ms';
      e.title = c.name + (c.out ? ' (does not count)' : '');
      grid.appendChild(e);
    });
    host.replaceChildren(grid);
  }

  /* ==========================================================
     The two set-up forms
     ========================================================== */

  var halves = {};

  document.querySelectorAll('.half').forEach(function (section) {
    var side = section.dataset.side;
    var all = function (sel) { return Array.prototype.slice.call(section.querySelectorAll(sel)); };
    var h = halves[side] = {
      form: section.querySelector('.setup'), summary: section.querySelector('.summary'),
      chips: section.querySelector('.chips'), error: section.querySelector('.form-error'),
      build: section.querySelector('.btn-build'), edit: section.querySelector('.btn-edit'),
      grid: section.querySelector('.grid-area'), empty: section.querySelector('.grid-empty'),
      num: all('.f-num'), den: all('.f-den'), name: all('.f-label')
    };

    /* The bottoms match and the tops add up to the bottom, so typing
       one fraction fills in the other. Nothing typed is ever changed. */
    function fillOther(i) {
      var o = 1 - i, d = whole(h.den[i].value), n = whole(h.num[i].value);
      h.den[o].value = h.den[i].value;
      h.num[o].value = d == null || n == null || n > d ? '' : d - n;
      say(side, '');
    }
    h.den.forEach(function (f, i) { f.addEventListener('input', function () { fillOther(i); }); });
    h.num.forEach(function (f, i) { f.addEventListener('input', function () { fillOther(i); }); });
    h.name.forEach(function (f) { f.addEventListener('input', function () { say(side, ''); }); });

    /* a number that can't work is named as soon as the box is left */
    h.den.concat(h.num).forEach(function (f) {
      f.addEventListener('change', function () { var p = numberProblem(side); if (p) say(side, p.text, p.boxes); });
    });

    h.form.addEventListener('submit', function (e) { e.preventDefault(); build(side); });
    h.edit.addEventListener('click', function () {
      remember();
      S[side].editing = true;
      render();
      h.num[0].focus();
      h.num[0].select();
    });
  });

  function whole(v) { return /^\s*\d+\s*$/.test(v) ? parseInt(v, 10) : null; }

  function say(side, text, boxes) {
    var h = halves[side];
    h.error.textContent = text;
    h.error.hidden = !text;
    h.num.concat(h.den, h.name).forEach(function (f) {
      if (text && (boxes || []).indexOf(f) >= 0) f.setAttribute('aria-invalid', 'true');
      else f.removeAttribute('aria-invalid');
    });
  }

  function numberProblem(side) {
    var h = halves[side], d = whole(h.den[0].value), n = whole(h.num[0].value);
    if (d != null && d > DEN_MAX) return { text: 'The largest denominator here is ' + DEN_MAX + '.', boxes: h.den };
    if (!d) return { text: 'The denominator has to be a whole number from 1 to ' + DEN_MAX + '.', boxes: h.den };
    var i = n == null && whole(h.num[1].value) != null ? 1 : 0;
    n = whole(h.num[i].value);
    if (n == null || n > d) return { text: 'The top number has to be a whole number from 0 to ' + d + '.', boxes: [h.num[i]] };
    return null;
  }

  function nameProblem(side) {
    var h = halves[side], a = h.name[0].value.trim(), b = h.name[1].value.trim();
    var none = h.name.filter(function (f) { return !f.value.trim(); });
    var long = h.name.filter(function (f) { return f.value.trim().length > NAME_MAX; });
    if (none.length) return { text: none.length === 2 ? 'Name both outcomes, like Heads and Tails.' : 'Name the other outcome too.', boxes: none };
    if (long.length) return { text: 'Keep each name to ' + NAME_MAX + ' letters, so it fits in a square.', boxes: long };
    if (a.toLowerCase() === b.toLowerCase()) return { text: 'The two outcomes need different names.', boxes: h.name };
    return null;
  }

  function build(side) {
    var h = halves[side], p = numberProblem(side) || nameProblem(side);
    if (p) { say(side, p.text, p.boxes); p.boxes[0].focus(); return; }
    remember();
    var d = whole(h.den[0].value), n = whole(h.num[0].value);
    S[side].built = { den: d, outcomes: [
      { num: n, label: h.name[0].value.trim() }, { num: d - n, label: h.name[1].value.trim() }] };
    S[side].editing = false;
    render(side);
    var other = side === 'A' ? 'B' : 'A';
    if (ready(other)) $('combineBtn').focus();
    else if (matchMedia('(pointer: fine)').matches) halves[other].num[0].focus();
  }

  function readForms() {
    ['A', 'B'].forEach(function (side) {
      var h = halves[side], s = S[side];
      s.d = h.den[0].value;
      s.n = h.num.map(function (f) { return f.value; });
      s.names = h.name.map(function (f) { return f.value; });
    });
  }

  function writeForms() {
    ['A', 'B'].forEach(function (side) {
      var h = halves[side], s = S[side];
      h.den.forEach(function (f) { f.value = s.d; });
      h.num.forEach(function (f, i) { f.value = s.n[i]; });
      h.name.forEach(function (f, i) { f.value = s.names[i]; });
      say(side, '');
    });
  }

  function ready(side) { return !!S[side].built && !S[side].editing; }

  /* ==========================================================
     Counting
     One result of A across, one result of B down: dA × dB equally
     likely squares. That holds because the two experiments don't
     affect each other.
         and = the squares with both
         or  = only the first + only the second + both, each once
     ========================================================== */

  function result() {
    var A = S.A.built, B = S.B.built, c = colors();
    var a = A.outcomes[S.pick.A], b = B.outcomes[S.pick.B];
    var r = {
      dA: A.den, dB: B.den, den: A.den * B.den, a: a, b: b,
      aNot: A.outcomes[1 - S.pick.A], bNot: B.outcomes[1 - S.pick.B],
      ca: c.A[S.pick.A], cb: c.B[S.pick.B], caNot: c.A[1 - S.pick.A], cbNot: c.B[1 - S.pick.B]
    };
    r.mix = blend(r.ca, r.cb);
    r.both = a.num * b.num;
    r.onlyA = a.num * (r.dB - b.num);
    r.onlyB = b.num * (r.dA - a.num);
    r.neither = r.den - r.both - r.onlyA - r.onlyB;
    r.num = S.op === 'or' ? r.onlyA + r.onlyB + r.both : r.both;
    /* the same name on both sides (two bags with red marbles) needs its letter */
    var same = a.label.toLowerCase() === b.label.toLowerCase();
    r.nameA = a.label + (same ? ' (A)' : '');
    r.nameB = b.label + (same ? ' (B)' : '');
    r.name = r.nameA + ' ' + S.op + ' ' + r.nameB;
    return r;
  }

  function countNote(r) {
    var total = r.dA + ' × ' + r.dB + ' = ' + squares(r.den) + '. ';
    if (!S.counted) {
      return total + (S.op === 'or'
        ? 'How many have ' + r.nameA + ', or ' + r.nameB + ', or both?'
        : 'How many have both ' + r.nameA + ' and ' + r.nameB + '?');
    }
    if (S.op === 'and') return total + (r.num === 0 ? 'None have both.' : r.num === 1 ? '1 has both.' : r.num + ' have both.');
    return total + (r.num === 0 ? 'None count.' : r.num === 1 ? '1 counts.' : r.num + ' count.') + ' ' +
      (r.both === 0 ? 'No square has both.' : r.both === 1 ? 'The square with both is counted once.'
        : 'The ' + r.both + ' squares with both are counted once.');
  }

  function bigCells(r) {
    var cells = [], or = S.op === 'or';
    for (var j = 0; j < r.dB; j++) {
      for (var i = 0; i < r.dA; i++) {
        var inA = i < r.a.num, inB = j < r.b.num;
        var cell = { name: (inA ? r.a : r.aNot).label + ', ' + (inB ? r.b : r.bNot).label };
        var ca = css(inA ? r.ca : r.caNot), cb = css(inB ? r.cb : r.cbNot);
        /* before counting: half the color of its A result, half of its B result */
        if (!S.counted) cell.fill = 'linear-gradient(90deg, ' + ca + ' 50%, ' + cb + ' 50%)';
        else if (inA && inB) cell.fill = css(r.mix);
        else if (or && inA) cell.fill = ca;
        else if (or && inB) cell.fill = cb;
        else cell.out = true;
        cells.push(cell);
      }
    }
    return cells;
  }

  /* The answer in pieces that don't overlap, or the rule. Same rows,
     same place, so the two can be compared.                         */
  function whyRows(r) {
    var rows = [];
    function row(sign, name, value, fill, out) {
      var tr = el('div', 'why-row' + (out ? ' is-out' : '')), v = el('span', 'why-value');
      var n = el('span', fill || out ? 'chip' : 'why-name', name);
      if (fill) n.style.background = fill;
      v.append.apply(v, value);
      tr.append(el('span', 'why-sign', sign), n, v);
      rows.push(tr);
    }
    /* 1/2 of 8 squares is 4/8 */
    function part(o, d) {
      var all = [chance(o.num, d)];
      if (d !== r.den && o.num !== 0 && o.num !== d) all.push(' = ', stacked(o.num * r.den / d, r.den));
      return all;
    }
    if (S.rule) {
      var or = S.op === 'or';
      row('', 'P(' + r.nameA + ')', or ? part(r.a, r.dA) : [chance(r.a.num, r.dA)]);
      row(or ? '+' : '×', 'P(' + r.nameB + ')', or ? part(r.b, r.dB) : [chance(r.b.num, r.dB)]);
      if (or) row('−', 'P(both)', [chance(r.both, r.den)]);
      row('=', 'P(' + r.name + ')', [chance(r.num, r.den)]);
      rows.splice(-1, 0, el('div', 'why-line'));
      return rows;
    }
    var pieces = S.op === 'or' ? [
      [r.onlyA, r.a.label + ', ' + r.bNot.label, css(r.ca)],
      [r.onlyB, r.aNot.label + ', ' + r.b.label, css(r.cb)],
      [r.both, r.a.label + ', ' + r.b.label, css(r.mix)]
    ] : [[r.both, r.a.label + ', ' + r.b.label, css(r.mix)]];
    pieces.filter(function (p) { return p[0]; }).forEach(function (p, i) { row(i ? '+' : '', p[1], [stacked(p[0], r.den)], p[2]); });
    if (r.num < r.den) row('', 'Crossed out', [stacked(r.den - r.num, r.den)], '', true);
    return rows;
  }

  /* ==========================================================
     Drawing the screen
     ========================================================== */

  function solid(btn, on) { btn.classList.toggle('btn-primary', on); btn.classList.toggle('btn-ghost', !on); }
  function off(btn, on) { btn.setAttribute('aria-disabled', String(on)); }

  /* fresh: the side whose squares should pop in ('big' for the big grid) */
  function render(fresh) {
    var combo = S.view === 'combo', c = colors();
    $('pairView').hidden = combo;
    $('comboView').hidden = !combo;
    $('backBtn').hidden = !combo;

    ['A', 'B'].forEach(function (side) {
      var h = halves[side], s = S[side], open = !ready(side);
      h.form.hidden = !open;
      h.summary.hidden = open;
      h.grid.classList.toggle('is-old', s.editing);
      if (!s.built) { h.grid._draw = null; h.grid.replaceChildren(h.empty); return; }
      h.chips.replaceChildren.apply(h.chips, s.built.outcomes.map(function (o, i) {
        var chip = el('span', 'chip', o.label + ' ');
        chip.style.background = css(c[side][i]);
        chip.appendChild(stacked(o.num, s.built.den));
        return chip;
      }));
      h.summary.classList.toggle('is-long', (s.built.outcomes[0].label + s.built.outcomes[1].label).length > 17);
      if (combo) return;
      var cells = [];
      s.built.outcomes.forEach(function (o, i) {
        for (var k = 0; k < o.num; k++) cells.push({ name: o.label, fill: css(c[side][i]) });
      });
      drawGrid(h.grid, cells, 0, fresh !== side);
    });

    var a = ready('A'), b = ready('B');
    solid(halves.A.build, !a);
    solid(halves.B.build, a && !b);
    solid($('combineBtn'), a && b);
    off($('combineBtn'), !(a && b));
    $('combineHint').textContent = a && b ? '' : 'Build ' + (!a && !b ? 'both grids' : 'grid ' + (a ? 'B' : 'A')) + ' first.';
    $('exampleBtn').hidden = !!(S.A.built || S.B.built);
    off($('undoBtn'), !past.length);

    if (combo) renderCombo(fresh === 'big');
  }

  function renderCombo(fresh) {
    var r = result();
    ['A', 'B'].forEach(function (side) {
      var select = $('pick' + side);
      select.replaceChildren.apply(select, S[side].built.outcomes.map(function (o, i) {
        var opt = el('option', '', o.label);
        opt.value = i;
        return opt;
      }));
      select.value = S.pick[side];
    });
    document.querySelectorAll('.op-btn').forEach(function (btn) { btn.setAttribute('aria-pressed', String(btn.dataset.op === S.op)); });

    var answer = $('answer');
    answer.replaceChildren(r.name + ' = ', S.counted ? chance(r.num, r.den) : '?');
    answer.classList.toggle('is-long', r.name.length > 15);

    var more = [];
    if (S.counted && r.num) {
      var g = gcd(r.num, r.den);
      if (g > 1 && r.num < r.den) more.push('= ', stacked(r.num / g, r.den / g), ' ');
      more.push(percent(r.num, r.den));
    }
    $('answerMore').replaceChildren.apply($('answerMore'), more);
    $('countNote').textContent = countNote(r);

    var why = $('why'), rows = S.counted ? whyRows(r) : [];
    why.replaceChildren.apply(why, rows);
    why.classList.toggle('is-long', rows.some(function (x) { return x.children[1] && x.children[1].textContent.length > (S.rule ? 17 : 13); }));

    var next = $('nextBtn');
    next.textContent = !S.counted ? 'Count the squares' : S.rule ? 'Show the squares' : 'Show the rule';
    solid(next, !S.rule);

    drawGrid($('bigGrid'), bigCells(r), r.dA, !fresh);
  }

  /* ==========================================================
     Buttons
     ========================================================== */

  $('combineBtn').addEventListener('click', function () {
    if (this.getAttribute('aria-disabled') === 'true') return;
    remember();
    S.view = 'combo';
    S.counted = S.rule = false;
    render('big');
    $('nextBtn').focus({ preventScroll: true });
    if (matchMedia('(max-width: 950px)').matches) $('tool').scrollIntoView({ block: 'start' });
  });

  $('backBtn').addEventListener('click', function () {
    remember();
    S.view = 'pair';
    render();
    $('combineBtn').focus({ preventScroll: true });
  });

  /* a new question hides the old answer */
  function ask(change) {
    remember();
    change();
    S.counted = S.rule = false;
    render();
  }
  ['A', 'B'].forEach(function (side) {
    $('pick' + side).addEventListener('change', function () { var v = +this.value; ask(function () { S.pick[side] = v; }); });
  });
  document.querySelectorAll('.op-btn').forEach(function (btn) {
    btn.addEventListener('click', function () { if (S.op !== btn.dataset.op) ask(function () { S.op = btn.dataset.op; }); });
  });

  $('nextBtn').addEventListener('click', function () {
    remember();
    if (S.counted) S.rule = !S.rule; else S.counted = true;
    render();
  });

  $('exampleBtn').addEventListener('click', function () {
    remember();
    S = blank();
    [['A', 'Heads', 'Tails'], ['B', 'Red', 'Blue']].forEach(function (x) {
      var s = S[x[0]];
      s.names = [x[1], x[2]];
      s.built = { den: +s.d, outcomes: [{ num: +s.n[0], label: x[1] }, { num: +s.n[1], label: x[2] }] };
    });
    writeForms();
    render();
    $('combineBtn').focus({ preventScroll: true });
  });

  $('undoBtn').addEventListener('click', function () {
    if (!past.length) return;
    S = past.pop();
    writeForms();
    render();
  });

  $('resetBtn').addEventListener('click', function () {
    readForms();
    if (JSON.stringify(S) === JSON.stringify(blank())) return;
    remember();
    S = blank();
    writeForms();
    render();
  });

  var help = $('helpDialog');
  $('helpBtn').addEventListener('click', function () { help.showModal(); });
  help.addEventListener('click', function (e) { if (e.target === help || e.target.closest('[data-close]')) help.close(); });

  /* ==========================================================
     Keep every grid the size of its box
     ========================================================== */

  var waiting = 0;
  var watch = new ResizeObserver(function () {
    cancelAnimationFrame(waiting);
    waiting = requestAnimationFrame(function () {
      [halves.A.grid, halves.B.grid, $('bigGrid')].forEach(function (g) { if (g._draw && g.clientWidth) g._draw(); });
    });
  });
  [halves.A.grid, halves.B.grid, $('bigGrid')].forEach(function (g) { watch.observe(g); });
  document.fonts.ready.then(function () { render(); });

  writeForms();
  render();
})();
