/* =====================================================================
   PEMDAS Balance — tool script (needs balance-core.js first)
   ---------------------------------------------------------------------
   The question sits on the left pan. The right pan starts as a copy of
   it and is worked out one operation at a time: the operation is lifted
   onto the work station on the scale's post, worked out there, and its
   answer drops back onto the right pan. If a step is right, the scale
   stays level. If it is done out of order (3 + 4 before 4 × 2), or the
   answer typed is wrong, the right side changes value and the scale tips.
   Type an = sign to put your own right side on the scale instead: then
   each side is worked out on its own pan.

   1. Tokens ........... the expression as a flat row (numbers, + − × ÷,
                         ( ), exponents), so ANY operation between two
                         plain numbers can be picked, even the wrong one
   2. Random questions . whole-number steps, picked so order matters
   3. Drawing .......... tokens → HTML, the work station, the flying
                         operation and answer
   4. Steps ............ Work it out (your pick), Step (the app's pick), Go
                         (every step, paced by the timer), Back a step
                         (the same animation in reverse)
   5. Set-up, keyboard, start-up
   ===================================================================== */
(function () {
  'use strict';

  var B = window.MVBalance;
  var MINUS = B.MINUS, TIMES = B.TIMES, DIVIDE = B.DIVIDE, $ = B.$;
  var MathError = B.MathError, MATH_MESSAGES = B.MATH_MESSAGES;
  var rat = B.rat, isInt = B.isInt, toFloat = B.toFloat, opApply = B.opApply, powR = B.powR, cmpVal = B.cmpVal;
  var mkNum = B.mkNum, mkBin = B.mkBin, mkParen = B.mkParen, mkPow = B.mkPow;
  var numHtml = B.numHtml, isRounded = B.isRounded, paren = B.paren, say = B.say, radioVal = B.radioVal, randInt = B.randInt, pick = B.pick;

  /* ===================================================================
     1. TOKENS
     { t: 'n', v }  { t: 'op', v, implicit }  { t: '(' }  { t: ')' }  { t: 'pow', e }
     Every token has an id. A step makes a new row; untouched tokens keep
     their ids, so the left pan and its working copy can be matched up.
     =================================================================== */

  function tok(o) { o.id = B.nextId(); return o; }

  /* builder tokens → our row; 3( becomes 3 × ( with a × that isn't written */
  function flatFrom(btoks) {
    var out = [];
    btoks.forEach(function (t) {
      if (t.t === 'num') { out.push(tok({ t: 'n', v: rat(parseInt(t.s, 10)) })); }
      else if (t.t === 'op') { out.push(tok({ t: 'op', v: t.v })); }
      else if (t.t === '(') {
        if (t.implicit) { out.push(tok({ t: 'op', v: TIMES, implicit: true })); }
        out.push(tok({ t: '(' }));
      }
      else if (t.t === ')') { out.push(tok({ t: ')' })); }
      else if (t.t === 'pow') { out.push(tok({ t: 'pow', e: parseInt(t.s, 10) })); }
    });
    return out;
  }

  /* our row → builder items (a random question goes into the builder too) */
  function itemsFrom(T) {
    var items = [];
    T.forEach(function (t) {
      if (t.t === 'n') {
        if (t.v.n < 0) { items.push({ t: 'neg' }); }
        String(Math.abs(t.v.n)).split('').forEach(function (c) { items.push({ t: 'd', c: c }); });
      } else if (t.t === 'op') {
        if (!t.implicit) { items.push({ t: 'op', v: t.v }); }
      } else if (t.t === 'pow') {
        String(t.e).split('').forEach(function (c) { items.push({ t: 'sup', c: c }); });
      } else {
        items.push({ t: t.t });
      }
    });
    return items;
  }

  /* the row as a tree (each operation remembers its token), for its value
     and for which step comes next. ltr: + − × ÷ all on one level */
  function treeOf(T, ltr) {
    var i = 0;
    function fail() { throw new Error('parse'); }
    function expr() {
      var n = term();
      while (T[i] && T[i].t === 'op' && !T[i].implicit && (ltr || T[i].v === '+' || T[i].v === MINUS)) {
        var o = T[i++];
        n = mkBin(o.v, n, term());
        n.tok = o.id;
      }
      return n;
    }
    function term() {
      var n = factor();
      for (;;) {
        var t = T[i];
        if (!t || t.t !== 'op' || !(t.implicit || (!ltr && (t.v === TIMES || t.v === DIVIDE)))) { break; }
        i++;
        n = mkBin(t.v, n, factor(), t.implicit);
        n.tok = t.id;
      }
      return n;
    }
    function factor() {
      var n = primary();
      while (T[i] && T[i].t === 'pow') {
        var p = T[i++];
        n = mkPow(n, p.e);
        n.tok = p.id;
      }
      return n;
    }
    function primary() {
      var t = T[i++];
      if (!t) { fail(); }
      if (t.t === 'n') { var m = mkNum(t.v); m.tok = t.id; return m; }
      if (t.t === '(') {
        var n = expr();
        if (!T[i] || T[i].t !== ')') { fail(); }
        i++;
        return mkParen(n);
      }
      return fail();
    }
    var root = expr();
    if (i < T.length) { fail(); }
    return root;
  }

  function valueOf(T) { return B.evaluate(treeOf(T, false)); }

  function indexOfId(T, id) {
    for (var i = 0; i < T.length; i++) { if (T[i].id === id) { return i; } }
    return -1;
  }

  /* the step the order of operations (or left to right) does next:
     { i: token index, depth, cat } or null when it is one number */
  function nextStep(T, ltr) {
    var nx = B.findNext(treeOf(T, ltr), ltr);
    if (!nx) { return null; }
    var n = nx.node;
    return { i: indexOfId(T, n.tok), depth: nx.depth, cat: catOf(n.t === 'pow' ? 'pow' : n.op) };
  }

  function catOf(op) { return op === 'pow' ? 'E' : (op === TIMES || op === DIVIDE) ? 'MD' : 'AS'; }

  /* the number on one side of an operation: a plain number, or a lone
     number in parentheses: (5). Returns [start, end] or null */
  function leftOperand(T, i) {
    var a = T[i - 1];
    if (!a) { return null; }
    if (a.t === 'n') { return [i - 1, i - 1]; }
    if (a.t === ')' && T[i - 2] && T[i - 2].t === 'n' && T[i - 3] && T[i - 3].t === '(') { return [i - 3, i - 1]; }
    return null;
  }

  function rightOperand(T, i) {
    var b = T[i + 1];
    if (!b) { return null; }
    if (b.t === 'n') { return [i + 1, i + 1]; }
    if (b.t === '(' && T[i + 2] && T[i + 2].t === 'n' && T[i + 3] && T[i + 3].t === ')') { return [i + 1, i + 3]; }
    return null;
  }

  function loneVal(T, r) { return T[r[0]].t === 'n' ? T[r[0]].v : T[r[0] + 1].v; }

  /* how deep in ( ) a token sits */
  function depthAt(T, i) {
    var d = 0;
    for (var k = 0; k < i; k++) { if (T[k].t === '(') { d++; } else if (T[k].t === ')') { d--; } }
    return d;
  }

  /* can this operation be done now? { s, e: the tokens it uses, op, a, b } or { why } */
  function pickInfo(T, i) {
    var t = T[i];
    if (!t) { return null; }
    if (t.t === 'pow') {
      var base = leftOperand(T, i);
      if (!base) { return { why: 'Work out what’s inside the ( ) first. Then its exponent can be worked out.' }; }
      return { kind: 'pow', s: base[0], e: i, a: loneVal(T, base), exp: t.e, op: 'pow', depth: depthAt(T, i) };
    }
    if (t.t !== 'op') { return null; }
    var l = leftOperand(T, i), r = rightOperand(T, i);
    if (!l || !r) {
      var why = 'That operation needs a number on each side of it first.';
      if (!l && T[i - 1] && T[i - 1].t === 'pow') { why = 'The number before it still has an exponent. Work that out first.'; }
      else if ((!l && T[i - 1] && T[i - 1].t === ')') || (!r && T[i + 1] && T[i + 1].t === '(')) { why = 'Work out what’s inside the ( ) first.'; }
      return { why: why };
    }
    return { kind: 'op', s: l[0], e: r[1], op: t.v, a: loneVal(T, l), b: loneVal(T, r), depth: depthAt(T, i) };
  }

  function compute(info) {
    if (info.kind === 'pow') {
      if (info.exp > 30) { throw new MathError('big'); }
      return powR(info.a, info.exp);
    }
    return opApply(info.op, info.a, info.b);
  }

  /* do a step: the tokens s..e become one number. A ( ) left around a lone
     number goes, and a hidden × (3(5)) shows up once it has no ( ) after it */
  function applyPick(T, info, value) {
    var nt = tok({ t: 'n', v: value });
    var out = T.slice(0, info.s).concat([nt], T.slice(info.e + 1));
    var k = info.s;
    while (out[k - 1] && out[k - 1].t === '(' && out[k + 1] && out[k + 1].t === ')') {
      out.splice(k + 1, 1);
      out.splice(k - 1, 1);
      k--;
    }
    out = out.map(function (t, j) {
      return (t.t === 'op' && t.implicit && (!out[j + 1] || out[j + 1].t !== '('))
        ? { t: 'op', v: TIMES, id: t.id } : t;
    });
    return { tokens: out, newId: nt.id };
  }

  function isOneNumber(T) { return T.length === 1 && T[0].t === 'n'; }

  /* ===================================================================
     2. RANDOM QUESTIONS
     nOps operations (an exponent counts as one). Every step on the way,
     done with PEMDAS, is a whole number, and positive unless negatives
     are allowed. Most questions come out differently left to right, so
     the order matters.
     =================================================================== */

  function isAS(o) { return o === '+' || o === MINUS; }
  function isMD(o) { return o === TIMES || o === DIVIDE; }

  /* work the row out to the end; null if a step isn't a whole number in range */
  function runOut(T, ltr, negOk) {
    for (var g = 0; g < 40; g++) {
      var nx = nextStep(T, ltr);
      if (!nx) { return valueOf(T); }
      var info = pickInfo(T, nx.i), v;
      try { v = compute(info); } catch (e) { if (e instanceof MathError) { return null; } throw e; }
      if (!ltr && (!isInt(v) || Math.abs(v.n) > 500 || (!negOk && v.n < 0))) { return null; }
      T = applyPick(T, info, v).tokens;
    }
    return null;
  }

  function generate(nOps, wantParen, wantExp, negOk) {
    for (var tries = 0; tries < 8000; tries++) {
      var strict = tries < 6000;
      var exp = wantExp && nOps >= 1;
      var nBin = exp ? Math.max(1, nOps - 1) : nOps;
      var nums = [], ops = [], i;
      for (i = 0; i < nBin; i++) { ops.push(pick(['+', MINUS, TIMES, DIVIDE])); }
      if (nBin >= 2 && (!ops.some(isAS) || !ops.some(isMD))) { continue; }
      for (i = 0; i <= nBin; i++) {
        var md = (i > 0 && isMD(ops[i - 1])) || (i < nBin && ops[i] === TIMES);
        nums.push(md ? randInt(2, 9) : randInt(1, 15));
        if (negOk && Math.random() < 0.3) { nums[i] = -nums[i]; }
      }
      /* parentheses around 2 (or 3) numbers, never the whole thing */
      var pa = -1, pb = -1;
      if (wantParen && nBin >= 2) {
        var len = (nBin >= 3 && Math.random() < 0.3) ? 3 : 2;
        pa = randInt(0, nBin + 1 - len);
        pb = pa + len - 1;
        if (pa === 0 && pb === nBin) { continue; }
      }
      /* the exponent: on a small number, or on the ( ) group */
      var powAt = -1, powGroup = false, pe = 2;
      if (exp) {
        if (pa >= 0 && Math.random() < 0.4) { powGroup = true; }
        else {
          powAt = randInt(0, nBin);
          nums[powAt] = Math.abs(nums[powAt]) > 5 ? randInt(2, 5) : Math.abs(nums[powAt]) < 2 ? 2 : Math.abs(nums[powAt]);
          if (nums[powAt] <= 3 && Math.random() < 0.35) { pe = 3; }
        }
      }
      var T = [];
      for (i = 0; i <= nBin; i++) {
        if (i === pa) { T.push(tok({ t: '(' })); }
        T.push(tok({ t: 'n', v: rat(nums[i]) }));
        if (i === powAt) { T.push(tok({ t: 'pow', e: pe })); }
        if (i === pb) {
          T.push(tok({ t: ')' }));
          if (powGroup) { T.push(tok({ t: 'pow', e: 2 })); }
        }
        if (i < nBin) { T.push(tok({ t: 'op', v: ops[i] })); }
      }
      var pv = runOut(T, false, negOk);
      if (!pv || (powGroup && Math.abs(pv.n) > 500)) { continue; }
      if (strict) {
        var lv = runOut(T, true, true);
        var noParen = pa >= 0 ? runOut(T.filter(function (t) { return t.t !== '(' && t.t !== ')'; }), false, true) : null;
        /* the ( ) change the answer, or (with none) left to right does */
        var matters = pa >= 0 ? (!noParen || cmpVal(noParen, pv) !== 0) : (lv && cmpVal(lv, pv) !== 0);
        if (!matters && nBin >= 2) { continue; }
      }
      return T;
    }
    return flatFrom(B.toTokens(B.textToItems('3+4*2'), false));
  }

  /* ===================================================================
     3. DRAWING
     =================================================================== */

  var scale = new B.Scale($('scaleBox'), $('scaleArea'));
  var pace = new B.Pace({ input: 'pace', output: 'paceOut', bar: 'paceBar', storeKey: 'mv-pace-pemdas-balance',
    /* the slowest pace: Step becomes the button that goes on */
    onGate: function (name) {
      $('pmStep').textContent = name || 'Step';
      $('pmStep').classList.toggle('is-waiting', !!name);
    } });
  scale.wrap = true;
  var scaleBox = $('scaleBox');
  var pemdasEl = $('pemdas');
  var logEl = $('pmLog');
  var EQ = '<span class="m-op">=</span>', APPROX = '<span class="m-op">≈</span>', NEQ = '<span class="m-op">≠</span>';

  /* = or, when the number had to be rounded to show it, ≈ */
  function eqFor(v) { return isRounded(v) ? APPROX : EQ; }

  /* an operation on a pan is a button, so it works from the keyboard too */
  function opBtn(cls, T, i, o, text) {
    if (!o.pick) { return '<' + (cls === 'm-sup tk-pow' ? 'sup' : 'span') + ' class="' + cls + '">' + text + '</' + (cls === 'm-sup tk-pow' ? 'sup' : 'span') + '>'; }
    var info = pickInfo(T, i);
    var say1 = info && !info.why ? 'Work out ' + tokText(T.slice(info.s, info.e + 1)) : (T[i].t === 'pow' ? 'Exponent ' + T[i].e : T[i].v) + ', not ready yet';
    return '<button type="button" class="' + cls + ' is-pick" data-i="' + i + '"' + (o.noTab ? ' tabindex="-1"' : '') +
      ' aria-label="' + say1 + '">' + text + '</button>';
  }

  /* one token. o: { pick: operations can be clicked, noTab: with the mouse
     only, newId: the number just dropped in } */
  function tokHtml1(T, i, o) {
    var t = T[i], prev = T[i - 1], next = T[i + 1];
    if (t.t === 'n') {
      var h = numHtml(t.v, true);
      if ((t.v.n < 0 && prev && prev.t === 'op') || (next && next.t === 'pow' && (t.v.n < 0 || !isInt(t.v)))) { h = paren(h); }
      return '<span class="tk tk-n' + (o.newId === t.id ? ' tk-new' : '') + '">' + h + '</span>';
    }
    if (t.t === 'op') {
      if (t.implicit) { return ''; }
      return opBtn('m-op tk-op', T, i, o, t.v);
    }
    if (t.t === 'pow') {
      return opBtn('m-sup tk-pow', T, i, o, t.e);
    }
    /* 3(5): the hidden × is picked by clicking its ( */
    if (t.t === '(' && prev && prev.t === 'op' && prev.implicit && o.pick) {
      return opBtn('m-paren tk-op', T, i - 1, o, '(');
    }
    return '<span class="m-paren">' + t.t + '</span>';
  }

  /* a row; o.range = [s, e] wrapped in a span of class o.rangeCls */
  function tokHtml(T, o) {
    o = o || {};
    var h = '';
    for (var i = 0; i < T.length; i++) {
      if (o.range && i === o.range[0]) { h += '<span class="tk-range ' + (o.rangeCls || '') + '">'; }
      h += tokHtml1(T, i, o);
      if (o.range && i === o.range[1]) { h += '</span>'; }
    }
    return h;
  }

  function sliceHtml(T, s, e) { return tokHtml(T.slice(s, e + 1)); }

  /* the operation as it is worked out: "4 × 2", "3²" */
  function opHtml(rec) { return sliceHtml(rec.before, rec.s, rec.e); }

  /* the work station: { op, res, cap, eq, back (answer first), hideOp, hideRes, pending } */
  function bench(o) {
    if (!o) {
      scale.setSide('M', '<span class="bench-empty">' + (pm.ready && !workingSide() ? 'Done' : 'Click an operation') + '</span>', 'Work station', true);
      return;
    }
    var op = '<span class="bench-op' + (o.hideOp ? ' is-landing' : '') + '">' + o.op + '</span>';
    var res = '<span class="bench-res' + (o.hideRes ? ' is-landing' : '') + (o.pending ? ' is-pending' : '') + (o.pop ? ' tk-new' : '') + '">' + o.res + '</span>';
    var eq = o.eq || EQ;
    scale.setSide('M', o.back ? res + eq + op : op + eq + res, o.cap || 'Work station', false);
  }

  /* the typed answer (or ?) waiting on the work station */
  function answerSlot() {
    var v = ansField.value;
    if (!v) { return '?'; }
    return '<span class="m-num">' + v.replace('-', MINUS) + '</span>';
  }

  function sideTokens(side) { return side === 'L' ? pm.L : pm.R; }

  /* both pans, as they stand; o.side/o.range/o.rangeCls/o.tokens: a change in progress */
  function paintPans(o) {
    o = o || {};
    ['L', 'R'].forEach(function (side) {
      var T = (o.side === side && o.tokens) ? o.tokens : sideTokens(side);
      /* one keyboard stop per operation: the right pan's (the left one copies it) */
      var opts = { pick: pm.ready && !pm.anim, noTab: pm.linked && side === 'L' };
      if (o.side === side && o.range) { opts.range = o.range; opts.rangeCls = o.rangeCls; }
      else if (!o.side && pm.sel && pm.sel.side === side) {
        opts.range = [pm.sel.info.s, pm.sel.info.e];
        opts.rangeCls = 'tk-picked';
      } else if (!o.side && pm.hint && pm.hint.side === side) {
        opts.range = [pm.hint.s, pm.hint.e];
        opts.rangeCls = 'tk-hint';
      }
      if (pm.lastNew && pm.lastNew.side === side && !o.side) { opts.newId = pm.lastNew.id; }
      scale.setSide(side, tokHtml(T, opts), '', false, o.flash === side);
    });
  }

  /* fly a copy of `from` onto `to` (both elements on the scale), growing or
     shrinking to its size. Resolves when it lands. */
  function fly(from, to, html, A) {
    return new Promise(function (res) {
      if (B.reduceMotion || !from || !to || document.hidden) { res(); return; }
      var box = scaleBox.getBoundingClientRect(), a = from.getBoundingClientRect(), b = to.getBoundingClientRect();
      var f = document.createElement('div');
      f.className = 'flyer';
      f.innerHTML = html;
      var fs = parseFloat(getComputedStyle(from).fontSize) || 16, ts = parseFloat(getComputedStyle(to).fontSize) || fs;
      f.style.fontSize = fs + 'px';
      f.style.left = (a.left - box.left) + 'px';
      f.style.top = (a.top - box.top) + 'px';
      scaleBox.appendChild(f);
      var fr = f.getBoundingClientRect();
      var dx = (b.left + b.width / 2) - (fr.left + fr.width / 2), dy = (b.top + b.height / 2) - (fr.top + fr.height / 2);
      var ms = Math.min(1100, Math.max(260, pace.ms(0.45)));
      var an = f.animate([
        { transform: 'translate(0, 0) scale(1)' },
        { transform: 'translate(' + dx + 'px, ' + (dy - 0) + 'px) scale(' + (ts / fs) + ')' }
      ], { duration: ms, easing: 'cubic-bezier(.45, 0, .25, 1)', fill: 'forwards' });
      if (A) { A.flyers.push(f); }
      an.onfinish = function () { f.remove(); res(); };
    });
  }

  function q(sel) { return scaleBox.querySelector(sel); }

  /* ---------- the PEMDAS strip and the Steps list ---------- */

  function stripRender() {
    var used = {}, next = null;
    if (pm.ready) {
      try {
        B.buildSteps(treeOf(pm.orig.L, false)).forEach(function (s) { used[s.cat] = true; if (s.inParens) { used.P = true; } });
        if (pm.orig.R) {
          B.buildSteps(treeOf(pm.orig.R, false)).forEach(function (s) { used[s.cat] = true; if (s.inParens) { used.P = true; } });
        }
      } catch (e) { if (!(e instanceof MathError)) { throw e; } }
      var side = workingSide();
      if (side) { next = nextStep(sideTokens(side), false); }
    }
    Array.prototype.forEach.call(pemdasEl.children, function (li) {
      var c = li.getAttribute('data-cat');
      li.classList.toggle('is-on', !!used[c]);
      li.classList.toggle('is-next', !!next && (c === next.cat || (c === 'P' && next.depth > 0)));
    });
  }

  function anyRounded(T) { return T.some(function (t) { return t.t === 'n' && isRounded(t.v); }); }

  function relOf(a, b) { try { return cmpVal(valueOf(a), valueOf(b)) === 0; } catch (e) { if (e instanceof MathError) { return false; } throw e; } }

  /* the lines of work, the way they look on paper: the question, then = and
     what is left after each step. The part a step worked out is underlined.
     A right side typed with = keeps both sides on every line. */
  function logRender() {
    if (!pm.ready) { logEl.innerHTML = ''; return; }
    var L = pm.orig.L, Rt = pm.linked ? null : pm.orig.R, h = '';
    for (var k = 0; k <= pm.history.length; k++) {
      var prev = pm.history[k - 1], next = pm.history[k];
      if (prev) { if (pm.linked) { L = prev.after; } else if (prev.side === 'L') { L = prev.after; } else { Rt = prev.after; } }
      var mark = next ? { range: [next.s, next.e], rangeCls: 'tk-done' } : {};
      var line, off = false;
      if (pm.linked) {
        off = !!prev && !relOf(L, pm.orig.L);
        line = (prev ? (off ? NEQ : anyRounded(L) ? APPROX : EQ) : '') + tokHtml(L, mark);
      } else {
        off = !relOf(L, Rt);
        line = tokHtml(L, next && next.side === 'L' ? mark : {}) + (off ? NEQ : EQ) + tokHtml(Rt, next && next.side === 'R' ? mark : {});
      }
      var note = !prev ? '' : prev.wrongAnswer ? 'Wrong answer' : prev.tipped ? 'Out of order' : prev.offOrder ? 'Out of order, same value' : '';
      h += '<li class="' + (off ? 'is-off' : '') + '">' + line + (note ? '<span class="line-note">' + note + '</span>' : '') + '</li>';
    }
    logEl.innerHTML = h;
    B.fitLines(logEl);
  }

  /* ===================================================================
     4. STEPS
     =================================================================== */

  var pm = {
    ready: false, linked: true, ltr: false, source: 'random',
    orig: null, L: [], R: [],
    history: [], sel: null, hint: null, lastNew: null,
    anim: null, going: false, goTimer: 0
  };

  /* the side the next step is on: the right side (the working copy, or the
     right side typed); then the left side, if it was typed with an = */
  function workingSide() {
    if (!pm.ready) { return null; }
    if (nextStep(pm.R, false)) { return 'R'; }
    if (!pm.linked && nextStep(pm.L, false)) { return 'L'; }
    return null;
  }

  function vals() {
    try { return { l: valueOf(pm.L), r: valueOf(pm.R) }; } catch (e) { if (e instanceof MathError) { return null; } throw e; }
  }

  function balance() {
    var v = vals();
    if (v) { scale.setBalance(v.l, v.r); } else { scale.setBalance('some', null); }
    /* tipped by a step: show what each side is worth. (With a right side typed
       in, the two values are the question, so they stay hidden.) */
    var tag = v && pm.linked && cmpVal(v.l, v.r) !== 0;
    scale.setValues(tag ? valText(v.l) : null, tag ? valText(v.r) : null);
  }

  /* a value as plain text, rounded the way the pans show it: '= 11', '≈ 0.67' */
  function numText(v) { var d = document.createElement('div'); d.innerHTML = numHtml(v, true); return d.textContent; }
  function valText(v) { return (isRounded(v) ? '≈ ' : '= ') + numText(v); }

  function ansReset() { ansField.set(''); }

  /* draw everything as it stands (no step in progress) */
  function paint(flash) {
    paintPans({ flash: flash });
    if (pm.sel) { bench({ op: sliceHtml(sideTokens(pm.sel.side), pm.sel.info.s, pm.sel.info.e), res: answerSlot(), pending: !ansField.value }); }
    else { bench(null); }
    balance();
    stripRender();
    logRender();
    $('pmGo').setAttribute('aria-pressed', pm.going ? 'true' : 'false');
    $('pmGo').textContent = pm.going ? 'Pause' : 'Go';
    $('pmBack').setAttribute('aria-disabled', pm.history.length ? 'false' : 'true');
    $('pmRestart').setAttribute('aria-disabled', pm.history.length || pm.sel ? 'false' : 'true');
  }

  /* the set-up folds away once the work starts */
  function foldSetup() { $('pmSetup').open = false; }

  function canAct() {
    if (pm.ready) { return true; }
    say(pm.source === 'build' ? 'Type a question first.' : 'Press New question first.', 'error');
    return false;
  }

  /* ---------- picking an operation on the scale ---------- */

  function choose(side, i) {
    if (!canAct()) { return; }
    if (pace.release()) { return; }          /* a click that was being waited for */
    stopGo();
    finishAnim();
    foldSetup();
    var target = side, T = sideTokens(side), j = i;
    /* the left pan is the question: its operations are worked out on the right pan */
    if (pm.linked && side === 'L') {
      j = indexOfId(pm.R, pm.L[i].id);
      target = 'R';
      if (j < 0) { say('That part is already worked out on the right side.', 'info'); return; }
      T = pm.R;
    }
    var info = pickInfo(T, j);
    if (!info) { return; }
    if (info.why) { say(info.why, 'info'); return; }
    if (pm.sel && pm.sel.side === target && pm.sel.i === j) {       /* click it again to put it back */
      pm.sel = null;
      say('');
      paint();
      focusOp(target, j);
      return;
    }
    say('');
    pm.hint = null;
    pm.sel = { side: target, i: j, info: info };
    ansReset();
    lift(target, info, T);
    $('pmAnswer').focus({ preventScroll: true });      /* type the answer, then Enter */
  }

  function focusOp(side, i) {
    var b = q('#card' + side + ' [data-i="' + i + '"]');
    if (b) { b.focus({ preventScroll: true }); }
  }

  /* the chosen operation rises onto the work station */
  function lift(side, info, T) {
    paintPans();
    var html = sliceHtml(T, info.s, info.e);
    bench({ op: html, res: answerSlot(), pending: true, hideOp: true });
    balance();
    stripRender();
    var from = q('#card' + side + ' .tk-range'), to = q('#cardM .bench-op');
    return fly(from, to, html, null).then(function () {
      var op = q('#cardM .bench-op');
      if (op) { op.classList.remove('is-landing'); }
    });
  }

  ['L', 'R'].forEach(function (side) {
    $('card' + side).addEventListener('click', function (e) {
      var t = e.target.closest('[data-i]');
      if (t) { choose(side, parseInt(t.getAttribute('data-i'), 10)); }
    });
  });

  /* ---------- a step, animated: lift → work out → drop ---------- */

  function makeRecord(side, i, typed) {
    var T = sideTokens(side), info = pickInfo(T, i), correct;
    if (!info || info.why) { return null; }
    try { correct = compute(info); } catch (e) {
      if (e instanceof MathError) { say(MATH_MESSAGES[e.code], 'error'); return null; }
      throw e;
    }
    var value = correct, wrongAnswer = false;
    if (typed) {
      /* an answer rounded to the hundredth, the way the scale shows it, counts */
      if (Math.abs(toFloat(typed) - toFloat(correct)) <= 0.005) { value = correct; }
      else { value = typed; wrongAnswer = true; }
    }
    var applied = applyPick(T, info, value), before, after;
    try { before = valueOf(T); after = valueOf(applied.tokens); } catch (e) {
      if (e instanceof MathError) { say(MATH_MESSAGES[e.code], 'error'); return null; }
      throw e;
    }
    var nx = nextStep(T, false), ltrNx = nextStep(T, true);
    return {
      side: side, i: i, info: info, before: T, after: applied.tokens, newId: applied.newId,
      s: info.s, e: info.e, value: value, correct: correct, wrongAnswer: wrongAnswer,
      tipped: !wrongAnswer && cmpVal(before, after) !== 0,
      offOrder: !!nx && nx.i !== i, pemdas: nx, ltrMatch: !!ltrNx && ltrNx.i === i
    };
  }

  function startAnim(rec, back) {
    finishAnim();
    var A = { rec: rec, back: !!back, flyers: [], timer: 0, done: false };
    pm.anim = A;
    return A;
  }

  /* jump to the end of whatever is moving (another button was pressed) */
  function finishAnim(discard) {
    var A = pm.anim;
    if (!A) { return; }
    pace.clear(A.timer);
    A.flyers.forEach(function (f) { f.remove(); });
    pm.anim = null;
    if (!discard) { (A.back ? commitBack : commit)(A); }
  }

  function alive(A) { return pm.anim === A; }

  function runStep(side, i, typed, lifted) {
    var rec = makeRecord(side, i, typed);
    if (!rec) { stopGo(); return; }
    foldSetup();
    var A = startAnim(rec);
    var html = opHtml(rec), resHtml = numHtml(rec.value, true), eq = eqFor(rec.value);
    pm.sel = null;
    pm.hint = null;
    pm.lastNew = null;
    say('');
    $('pmGo').textContent = pm.going ? 'Pause' : 'Go';

    var p = Promise.resolve();
    if (!lifted) {
      /* 1. mark it on the pan, then lift it onto the work station */
      p = p.then(function () {
        paintPans({ side: side, range: [rec.s, rec.e], rangeCls: 'tk-picked' });
        bench({ op: html, res: '?', pending: true, hideOp: true });
        return pace.sleep(0.3, A);
      }).then(function () {
        if (!alive(A)) { return; }
        return fly(q('#card' + side + ' .tk-range'), q('#cardM .bench-op'), html, A);
      });
    }
    p.then(function () {
      if (!alive(A)) { return; }
      paintPans({ side: side, range: [rec.s, rec.e], rangeCls: 'tk-lifted' });
      bench({ op: html, res: '?', pending: true });
      if (!lifted && pace.manual) { ask(rec); }
      return pace.sleep(0.35, A, lifted ? null : 'Show the answer');
    }).then(function () {
      /* 2. work it out */
      if (!alive(A)) { return; }
      bench({ op: html, res: resHtml, eq: eq, pop: true, cap: rec.wrongAnswer ? 'Your answer' : 'Worked out' });
      return pace.sleep(0.5, A);
    }).then(function () {
      /* 3. the answer drops onto the pan, into the operation's place */
      if (!alive(A)) { return; }
      var k = indexOfId(rec.after, rec.newId);
      paintPans({ side: side, tokens: rec.after, range: [k, k], rangeCls: 'is-landing' });
      return fly(q('#cardM .bench-res'), q('#card' + side + ' .tk-range'), resHtml, A);
    }).then(function () {
      if (!alive(A)) { return; }
      pm.anim = null;
      commit(A);
    });
  }

  function commit(A) {
    if (A.done) { return; }
    A.done = true;
    var r = A.rec;
    if (r.side === 'L') { pm.L = r.after; } else { pm.R = r.after; }
    pm.history.push(r);
    pm.lastNew = { side: r.side, id: r.newId };
    ansReset();
    paint(r.side);
    narrate(r);
    if (pm.going) {
      if (workingSide()) { pm.goTimer = pace.wait(goNext, 1, 'Next step'); }
      else { stopGo(); }
    }
  }

  /* ---------- Back a step: the answer lifts off, the operation drops back ---------- */

  function back() {
    stopGo();
    finishAnim();
    var r = pm.history[pm.history.length - 1];
    if (!r) { say('There is no step to back up.', 'info'); return; }
    say('');
    pm.sel = null;
    pm.hint = null;
    pm.lastNew = null;
    var A = startAnim(r, true);
    var html = opHtml(r), resHtml = numHtml(r.value, true), eq = eqFor(r.value), k = indexOfId(r.after, r.newId);
    paintPans({ side: r.side, tokens: r.after, range: [k, k], rangeCls: 'tk-back' });
    bench({ op: html, res: resHtml, eq: eq, back: true, hideOp: true, hideRes: true, cap: 'Back a step' });
    pace.sleep(0.3, A).then(function () {
      if (!alive(A)) { return; }
      paintPans({ side: r.side, tokens: r.after, range: [k, k], rangeCls: 'tk-lifted' });
      return fly(q('#card' + r.side + ' .tk-range'), q('#cardM .bench-res'), resHtml, A);
    }).then(function () {
      if (!alive(A)) { return; }
      bench({ op: html, res: resHtml, eq: eq, back: true, hideOp: true, cap: 'Back a step' });
      return pace.sleep(0.35, A);
    }).then(function () {
      /* the operation, written after its answer: 8 = 4 × 2 */
      if (!alive(A)) { return; }
      bench({ op: html, res: resHtml, eq: eq, back: true, cap: 'Back a step' });
      return pace.sleep(0.5, A);
    }).then(function () {
      if (!alive(A)) { return; }
      paintPans({ side: r.side, tokens: r.before, range: [r.s, r.e], rangeCls: 'is-landing' });
      return fly(q('#cardM .bench-op'), q('#card' + r.side + ' .tk-range'), html, A);
    }).then(function () {
      if (!alive(A)) { return; }
      pm.anim = null;
      commitBack(A);
    });
  }

  function commitBack(A) {
    if (A.done) { return; }
    A.done = true;
    var r = A.rec;
    if (r.side === 'L') { pm.L = r.before; } else { pm.R = r.before; }
    pm.history.pop();
    pm.lastNew = null;
    paint(r.side);
    var v = vals(), level = v && cmpVal(v.l, v.r) === 0;
    B.showBanner(level ? 'Back a step. Level again.' : 'Back a step. Still tipped, so go back again.', level ? '' : 'warn');
  }

  /* ---------- Step, Go ---------- */

  function stepOnce() {
    if (!canAct()) { return false; }
    finishAnim();
    var side = workingSide();
    if (!side) { stopGo(); narrateDone(); return false; }
    var nx = nextStep(sideTokens(side), pm.ltr);
    runStep(side, nx.i, null, false);
    return true;
  }

  function goNext() {
    pm.goTimer = 0;
    if (pm.going) { stepOnce(); }
  }

  function stopGo() {
    pace.clear(pm.goTimer);
    pm.goTimer = 0;
    if (!pm.going) { return; }
    pm.going = false;
    $('pmGo').setAttribute('aria-pressed', 'false');
    $('pmGo').textContent = 'Go';
  }

  function go() {
    if (pm.going) { stopGo(); return; }
    if (!canAct()) { return; }
    if (!workingSide()) { narrateDone(); return; }
    pm.going = true;
    $('pmGo').setAttribute('aria-pressed', 'true');
    $('pmGo').textContent = 'Pause';
    if (!pm.anim) { stepOnce(); }
  }

  function submit() {
    if (!canAct()) { return; }
    if (pace.release()) { return; }
    stopGo();
    if (pm.anim) { finishAnim(); return; }
    if (!pm.sel) {
      say('Click an operation on the scale first, or press Step.', 'info');
      return;
    }
    var typed = ansField.value ? ansField.rational() : null;
    if (ansField.value && !typed) { B.reject(ansField, 'Type the answer as a number, like 12 or 3.5.'); return; }
    runStep(pm.sel.side, pm.sel.i, typed, true);
  }

  function hint() {
    if (!canAct()) { return; }
    stopGo();
    finishAnim();
    var side = workingSide(), v = vals();
    if (pm.linked && !pm.ltr && v && cmpVal(v.l, v.r) !== 0) { say('The scale is tipped. Press Back a step first.', 'info'); return; }
    if (!side) { narrateDone(); return; }
    foldSetup();
    var T = sideTokens(side), nx = nextStep(T, pm.ltr), info = pickInfo(T, nx.i);
    pm.sel = { side: side, i: nx.i, info: info };
    ansReset();
    lift(side, info, T);
    $('pmAnswer').focus({ preventScroll: true });
    say((pm.ltr ? 'Left to right, ' : reason(nx) + ' Next: ') + tokText(T.slice(info.s, info.e + 1)) + (pm.ltr ? ' is next.' : '.') + ' What is it?', 'info');
  }

  function restart() {
    if (!pm.ready) { return; }
    stopGo();
    finishAnim(true);
    pm.L = pm.orig.L;
    pm.R = pm.orig.R || pm.orig.L.slice();
    pm.history = [];
    pm.sel = null;
    pm.hint = null;
    pm.lastNew = null;
    say('');
    paint();
    narrateStart();
  }

  /* ---------- the banner ---------- */

  /* a row as plain text, for the message line: 3 + 2², 4 × (−2) */
  var SUP = '⁰¹²³⁴⁵⁶⁷⁸⁹';

  function tokText(T) {
    return T.map(function (t, i) {
      if (t.t === 'n') {
        var s = B.fmt(t.v);
        return (t.v.n < 0 && T[i - 1] && T[i - 1].t === 'op') ? '(' + s + ')' : s;
      }
      if (t.t === 'op') { return t.implicit ? '' : ' ' + t.v + ' '; }
      if (t.t === 'pow') { return String(t.e).split('').map(function (d) { return SUP.charAt(+d); }).join(''); }
      return t.t;
    }).join('');
  }

  /* why the order of operations does that step next */
  function reason(nx) {
    if (nx.depth > 0) { return 'Parentheses come first.'; }
    if (nx.cat === 'E') { return 'Exponents come before × ÷ + −.'; }
    if (nx.cat === 'MD') { return '× and ÷ come before + and −, left to right.'; }
    return 'Only + and − are left, so go left to right.';
  }

  /* why a step tipped the scale: what should have come first, in a few words */
  function whyTipped(r) {
    var nx = r.pemdas;
    if (!nx) { return ''; }
    var first = pickInfo(r.before, nx.i).op, mine = r.info.op;
    if (nx.depth > r.info.depth) { return 'Parentheses come first.'; }
    if (nx.cat === 'E') { return 'Exponents come first.'; }
    if (nx.cat === catOf(mine)) { return (nx.cat === 'MD' ? '× and ÷' : '+ and −') + ' go left to right.'; }
    return first + ' comes before ' + mine + '.';
  }

  function sideName(side) { return side === 'L' ? 'left' : 'right'; }

  function small(s) { return ' <span class="b-small">' + s + '</span>'; }

  function stepHtml(r) { return opHtml(r) + eqFor(r.value) + numHtml(r.value, true); }

  /* 'Left is 11. Right is now 14.' */
  function bothValues(v) {
    return 'Left is ' + numHtml(v.l, true) + '. Right is now ' + numHtml(v.r, true) + '.';
  }

  /* the slowest pace: the class answers before the number shows */
  function ask(r) {
    var nx = r.pemdas;
    B.showBanner('What is ' + opHtml(r) + '?' + small(pm.ltr ? 'Left to right, it is next.' : nx ? reason(nx) : ''), 'step');
  }

  function narrate(r) {
    var v = vals(), level = v && cmpVal(v.l, v.r) === 0;
    var exact = isRounded(r.value) ? small('The scale keeps the exact value.') : '';
    if (!pm.linked) {
      if (!workingSide()) { narrateDone(); return; }
      if (r.wrongAnswer || r.tipped) {
        B.showBanner(stepHtml(r) + ' changed the ' + sideName(r.side) + ' side. ' + (r.wrongAnswer ? 'Go back a step.' : whyTipped(r) + ' Go back a step.'), 'warn');
      } else {
        B.showBanner(stepHtml(r) + '. ' + (level ? 'Still level.' : 'The ' + sideName(r.side) + ' side is worth the same.') + exact, level ? 'success' : 'warn');
      }
    } else if (r.wrongAnswer) {
      B.showBanner('Tipped. ' + bothValues(v) + ' ' + opHtml(r) + ' isn’t ' + numHtml(r.value, true) + '. Go back a step.', 'warn');
    } else if (r.tipped) {
      B.showBanner('Tipped. ' + bothValues(v) + ' ' + whyTipped(r) + (pm.ltr ? '' : ' Go back a step.'), 'warn');
    } else if (!workingSide()) {
      narrateDone();
    } else if (!level) {
      B.showBanner(stepHtml(r) + ' is right, but the scale had already tipped.' + small(pm.ltr ? 'Left to right tipped it.' : 'Go back to the step that tipped it.'), 'warn');
    } else if (r.offOrder) {
      var ni = pickInfo(r.before, r.pemdas.i);
      B.showBanner(stepHtml(r) + '. Still level.' + small('PEMDAS does ' + sliceHtml(r.before, ni.s, ni.e) + ' first, but here the order doesn’t change the value.'));
    } else {
      B.showBanner(stepHtml(r) + '. Still level.' + exact, 'success');
    }
  }

  function narrateStart() {
    var v = vals();
    if (!v) { return; }
    var c = cmpVal(v.l, v.r);
    if (pm.linked) {
      B.showBanner('Both pans hold ' + tokHtml(pm.L) + '.' + small('Click an operation, or press Step. Right steps keep the scale level.'));
    } else if (c === 0) {
      B.showBanner('Level: the two sides are worth the same.' + small('Work them out to see why.'), 'success');
    } else {
      B.showBanner('Tipped. The ' + (c > 0 ? 'left' : 'right') + ' side is worth more.' + small('Work out each side to see by how much.'), 'warn');
    }
  }

  function narrateDone() {
    var v = vals();
    if (!v) { return; }
    var level = cmpVal(v.l, v.r) === 0;
    if (pm.linked) {
      var q2 = tokHtml(pm.orig.L);
      if (level) {
        B.showBanner(q2 + eqFor(v.r) + numHtml(v.r, true) + ' ✓' + small(pm.history.length ? 'Level the whole way.' : 'It is already one number.'), 'success');
      } else {
        B.showBanner(q2 + NEQ + numHtml(v.r, true) + '. It is ' + numHtml(v.l, true) + '.' +
          small(pm.ltr ? 'Left to right gives a different answer, so the order matters.' : 'Go back to the step that tipped it.'), 'warn');
      }
    } else {
      B.showBanner(numHtml(v.l, true) + (level ? EQ : NEQ) + numHtml(v.r, true) +
        small(level ? 'Both sides are worth the same.' : 'The two sides are not equal, so the scale stays tipped.'), level ? 'success' : 'warn');
    }
  }

  /* ===================================================================
     5. SET-UP, KEYBOARD, START-UP
     =================================================================== */

  var builder = new B.Builder($('pmBuilder'), {
    allowEq: true,
    placeholder: 'Type a number to start',
    expBtn: document.querySelector('.keys[data-target="pmBuilder"] .key-exp'),
    onChange: function () { load(); },
    onEnter: function () {}
  });

  var ansField = new B.KeyField($('pmAnswer'), {
    maxLen: 7, decimal: true, placeholder: '?',
    onEnter: function () { submit(); },
    onChange: function () {
      if (pm.sel && !pm.anim) { bench({ op: sliceHtml(sideTokens(pm.sel.side), pm.sel.info.s, pm.sel.info.e), res: answerSlot(), pending: !ansField.value }); }
    }
  });

  /* the question in the builder → the scale */
  function load() {
    stopGo();
    finishAnim(true);
    pm.history = [];
    pm.sel = null;
    pm.hint = null;
    pm.lastNew = null;
    ansReset();
    var p = builder.items.length ? builder.parse(false) : null, msg = p ? p.msg : null, L, R;
    if (p && !msg) {
      L = flatFrom(p.tokens[0]);
      R = p.tokens[1] ? flatFrom(p.tokens[1]) : null;
      try { valueOf(L); if (R) { valueOf(R); } } catch (e) {
        if (!(e instanceof MathError)) { throw e; }
        msg = MATH_MESSAGES[e.code];
      }
    }
    if (!p || msg) {
      pm.ready = false;
      pm.L = []; pm.R = [];
      scale.setSide('L', p ? builder.html() : '?', '', !p);
      scale.setSide('R', '?', '', true);
      bench(null);
      scale.setBalance(p ? 'some' : null, null);
      scale.setValues(null, null);
      stripRender();
      logRender();
      B.showBanner(p ? 'Keep going…' + small(msg) : pm.source === 'build' ? 'Type a question.' : 'Press New question.');
      return;
    }
    pm.ready = true;
    pm.linked = !R;
    pm.orig = { L: L, R: R };
    pm.L = L;
    pm.R = R || L.slice();
    say('');
    paint();
    narrateStart();
  }

  window.addEventListener('resize', function () { B.fitLines(logEl); });

  function newQuestion() {
    var T = generate(parseInt(radioVal('pmOps'), 10), $('pmParen').checked, $('pmExp').checked, $('pmNeg').checked);
    builder.setItems(itemsFrom(T));
    load();
  }

  function sourceChanged() {
    pm.source = radioVal('pmSource');
    $('pmRandom').hidden = pm.source !== 'random';
    $('pmBuild').hidden = pm.source !== 'build';
    $('pmNew').hidden = pm.source !== 'random';
    /* Type my own starts empty; Random starts with a question */
    if (pm.source === 'build') { builder.setItems([]); load(); } else { newQuestion(); }
    refreshTargets();
  }

  document.querySelectorAll('input[name="pmSource"]').forEach(function (r) {
    r.addEventListener('change', function () {
      sourceChanged();
      if (pm.source === 'build') { builder.el.focus({ preventScroll: true }); }
    });
  });

  document.querySelectorAll('input[name="pmOrder"]').forEach(function (r) {
    r.addEventListener('change', function () {
      pm.ltr = radioVal('pmOrder') === 'ltr';
      pemdasEl.hidden = pm.ltr;
      $('ltrNote').hidden = !pm.ltr;
      stopGo();
      finishAnim();
      if (pm.sel) { pm.sel = null; paint(); }
    });
  });

  $('pmNew').addEventListener('click', newQuestion);
  $('pmSubmit').addEventListener('click', submit);
  $('pmStep').addEventListener('click', function () {
    if (pace.release()) { return; }
    stopGo();
    stepOnce();
  });
  $('pmGo').addEventListener('click', go);
  $('pmBack').addEventListener('click', back);
  $('pmRestart').addEventListener('click', restart);
  $('pmHint').addEventListener('click', hint);

  /* where typed keys go: the focused field; the answer once an operation is
     on the work station; otherwise the question (Type my own) */
  function currentTarget() {
    var a = document.activeElement;
    if (a && a.__ebField && B.isShown(a)) { return a.__ebField; }
    if (pm.sel || pm.source !== 'build') { return ansField; }
    return builder;
  }

  var refreshTargets = B.installInput({
    fields: function () { return [builder, ansField]; },
    target: currentTarget,
    onEscape: function () {
      if (pm.going || pm.anim) { stopGo(); finishAnim(); return true; }
      if (!pm.sel) { return false; }
      var was = pm.sel;
      pm.sel = null;
      say('');
      paint();
      focusOp(was.side, was.i);
      return true;
    }
  });

  /* ---------- start ---------- */
  sourceChanged();
  scale.angle = scale.target;
  scale.place();
  refreshTargets();
})();
