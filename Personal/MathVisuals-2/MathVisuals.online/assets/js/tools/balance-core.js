/* =====================================================================
   Balance core — shared by Equation Balance and PEMDAS Balance
   ---------------------------------------------------------------------
   1. Exact fractions ....... every value is a fraction, so 7 ÷ 2 and
                              1 ÷ 3 stay exact
   2. Expression trees ...... numbers, letters, + − × ÷, exponents, roots,
                              ( )
   3. Typesetting ........... trees → HTML (fractions, exponents,
                              highlights)
   4. Input fields .......... the expression builder (with a caret that
                              can go anywhere) and the number fields:
                              digits (and, for literal equations, letters)
                              from the keyboard only
   5. Step engine ........... one order-of-operations step at a time,
                              or straight left to right
   6. The scale ............. SVG frame + HTML cards on the pans (and an
                              optional work station on the post), tilted
                              by a small spring animation
   7. Shared UI ............. the message line, the banner, the pace timer,
                              keyboard + number pad routing

   Everything is published on window.MVBalance for the tool scripts.
   ===================================================================== */
(function () {
  'use strict';

  var MINUS = '−';
  var TIMES = '×';
  var DIVIDE = '÷';

  var $ = function (id) { return document.getElementById(id); };
  var reduceMotion = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);

  /* ===================================================================
     1. EXACT FRACTIONS  { n: numerator, d: denominator > 0 }
     =================================================================== */

  function MathError(code) { this.code = code; }

  var MATH_MESSAGES = {
    zero: 'You can’t divide by zero.',
    big: 'That number is too big to show on the scale.',
    root: 'An even root (like a square root) needs a number that isn’t negative.',
    exp: 'A negative number can’t be raised to a power that isn’t a whole number.',
    letter: 'Every letter needs a value before the scale can weigh it.'
  };

  function gcd(a, b) {
    a = Math.abs(a); b = Math.abs(b);
    while (b) { var t = a % b; a = b; b = t; }
    return a;
  }

  function rat(n, d) {
    if (d === undefined) { d = 1; }
    if (d === 0) { throw new MathError('zero'); }
    if (!Number.isSafeInteger(n) || !Number.isSafeInteger(d) ||
        Math.abs(n) > 1e15 || Math.abs(d) > 1e15) { throw new MathError('big'); }
    if (n === 0) { return { n: 0, d: 1 }; }
    if (d < 0) { n = -n; d = -d; }
    var g = gcd(n, d);
    return { n: n / g, d: d / g };
  }

  var ONE = rat(1);

  function add(a, b) { return rat(a.n * b.d + b.n * a.d, a.d * b.d); }
  function sub(a, b) { return rat(a.n * b.d - b.n * a.d, a.d * b.d); }
  function mul(a, b) { return rat(a.n * b.n, a.d * b.d); }
  function div(a, b) {
    if (b.n === 0) { throw new MathError('zero'); }
    return rat(a.n * b.d, a.d * b.n);
  }
  function neg(a) { return rat(-a.n, a.d); }
  function powR(a, e) {
    var r = ONE;
    for (var i = 0; i < e; i++) { r = mul(r, a); }
    return r;
  }
  function cmpR(a, b) {
    var x = a.n * b.d - b.n * a.d;
    return x > 0 ? 1 : x < 0 ? -1 : 0;
  }
  function eqR(a, b) { return a.n === b.n && a.d === b.d; }
  function isInt(a) { return a.d === 1; }
  function toFloat(a) { return a.n / a.d; }

  function opApply(op, a, b) {
    if (op === '+') { return add(a, b); }
    if (op === MINUS) { return sub(a, b); }
    if (op === TIMES) { return mul(a, b); }
    return div(a, b);
  }

  /* any whole-number power, negative ones too: 2^−3 = 1/8 */
  function powInt(a, e) {
    if (e >= 0) { return powR(a, e); }
    if (a.n === 0) { throw new MathError('zero'); }
    return div(ONE, powR(a, -e));
  }

  /* ---------- values that can't be exact: roots ----------
     They are kept to 6 decimal places and flagged approx; anything worked
     out from an approx value is approx too. Two values count as equal when
     both are exact and the same, or (if either is approx) when they agree
     to about 3 decimal places, the rounding shown on the scale. */

  function approxRat(f) {
    if (!isFinite(f) || Math.abs(f) > 1e9) { throw new MathError('big'); }
    var r = rat(Math.round(f * 1e6), 1e6);
    r.approx = true;
    return r;
  }

  /* to the nearest thousandth, as an exact fraction (1.414 = 707/500) */
  function round3(a) { return rat(Math.round(toFloat(a) * 1000), 1000); }

  function sameVal(a, b) {
    if (!a.approx && !b.approx) { return eqR(a, b); }
    var fa = toFloat(a), fb = toFloat(b);
    return Math.abs(fa - fb) <= 6e-4 * Math.max(1, Math.abs(fa), Math.abs(fb));
  }

  function cmpVal(a, b) { return sameVal(a, b) ? 0 : cmpR(a, b); }

  function opVal(op, a, b) {
    if (!a.approx && !b.approx) { return opApply(op, a, b); }
    if (op === DIVIDE && b.n === 0) { throw new MathError('zero'); }
    var fa = toFloat(a), fb = toFloat(b);
    return approxRat(op === '+' ? fa + fb : op === MINUS ? fa - fb : op === TIMES ? fa * fb : fa / fb);
  }

  function powVal(a, e) { return a.approx ? approxRat(Math.pow(toFloat(a), e)) : powR(a, e); }

  /* b to a whole-number power that can be negative (2^−3, x^−2) */
  function epowVal(b, p) {
    if (isInt(p) && !p.approx && !b.approx) { return powInt(b, p.n); }
    if (b.n < 0 || (b.n === 0 && p.n <= 0)) { throw new MathError(b.n < 0 ? 'exp' : 'zero'); }
    return approxRat(Math.pow(toFloat(b), toFloat(p)));
  }

  /* the k-th root of a: exact for a perfect power (∛−8 = −2, √(9/4) = 3/2), the positive one for even k */
  function rootR(a, k) {
    if (a.n < 0 && k % 2 === 0) { throw new MathError('root'); }
    var s = a.n < 0 ? -1 : 1;
    if (!a.approx) {
      var n = Math.round(Math.pow(Math.abs(a.n), 1 / k)), d = Math.round(Math.pow(a.d, 1 / k));
      if (eqR(powR(rat(n, d), k), rat(Math.abs(a.n), a.d))) { return rat(s * n, d); }
    }
    return approxRat(s * Math.pow(Math.abs(toFloat(a)), 1 / k));
  }

  /* decimal places needed, or -1 if the decimal never ends */
  function decimalPlaces(d) {
    var twos = 0, fives = 0;
    while (d % 2 === 0) { d /= 2; twos++; }
    while (d % 5 === 0) { d /= 5; fives++; }
    return d === 1 ? Math.max(twos, fives) : -1;
  }

  function showsAsDecimal(a) {
    if (a.d === 1) { return true; }
    var p = decimalPlaces(a.d);
    return p >= 0 && p <= 4;
  }

  /* plain-text form, used in messages and the number fields */
  function fmt(a) {
    var sign = a.n < 0 ? MINUS : '';
    var n = Math.abs(a.n);
    if (a.d === 1) { return sign + n; }
    if (showsAsDecimal(a)) { return sign + (n / a.d).toFixed(decimalPlaces(a.d)); }
    return sign + n + '/' + a.d;
  }

  /* ===================================================================
     2. EXPRESSION TREES
     Nodes: num {v}, var {name} (x, or any letter in a literal equation),
     bin {op, l, r, implicit}, pow {base, e} (e a whole number),
     epow {base, ex} (a negative exponent: 2^−3), root {k, arg}
     (k-th root), paren {inner}.
     Trees are never changed in place; a step builds a new tree that
     shares the untouched branches (and their ids, so highlights can
     follow a node from one step to the next).
     =================================================================== */

  var uid = 0;
  function mkNum(v) { return { t: 'num', v: v, id: ++uid }; }
  function mkVar(name) { return { t: 'var', name: name || 'x', id: ++uid }; }
  function mkBin(op, l, r, implicit) { return { t: 'bin', op: op, l: l, r: r, implicit: !!implicit, id: ++uid }; }
  function mkParen(inner) { return { t: 'paren', inner: inner, id: ++uid }; }
  function mkPow(base, e) { return { t: 'pow', base: base, e: e, id: ++uid }; }
  function mkEPow(base, ex) { return { t: 'epow', base: base, ex: ex, id: ++uid }; }
  function mkRoot(k, arg) { return { t: 'root', k: k, arg: arg, id: ++uid }; }
  function nextId() { return ++uid; }

  /* a power or root: written as one piece, so it needs no ( ) of its own */
  function isFnAtom(n) { return n.t === 'pow' || n.t === 'epow' || n.t === 'root'; }

  function copyNode(n, changes) {
    var o = {}, k;
    for (k in n) { if (Object.prototype.hasOwnProperty.call(n, k)) { o[k] = n[k]; } }
    for (k in changes) { if (Object.prototype.hasOwnProperty.call(changes, k)) { o[k] = changes[k]; } }
    return o;
  }

  function unwrap(n) { while (n.t === 'paren') { n = n.inner; } return n; }
  function isNum(n) { return unwrap(n).t === 'num'; }
  function valOf(n) { return unwrap(n).v; }
  function isAddSub(n) { return n.t === 'bin' && (n.op === '+' || n.op === MINUS); }

  /* a sum as a list of terms, each with the sign in front of it:
     3x + 4 − 2x → [+ 3x, + 4, − 2x]. stop: ids of inner sums to keep whole */
  function sumTerms(n, stop) {
    var list = (isAddSub(n.l) && !(stop && stop[n.l.id])) ? sumTerms(n.l, stop)
      : [{ op: '+', node: n.l, opHl: false }];
    list.push({ op: n.op, node: n.r, opHl: !!n.opHl });
    return list;
  }

  function termsOf(n) { return isAddSub(n) ? sumTerms(n) : [{ op: '+', node: n, opHl: false }]; }

  function kidsRaw(n) {
    switch (n.t) {
      case 'paren': return [n.inner];
      case 'pow': return [n.base];
      case 'epow': return [n.base, n.ex];
      case 'root': return [n.arg];
      case 'bin': return [n.l, n.r];
      default: return [];
    }
  }

  function findById(n, id) {
    if (n.id === id) { return n; }
    var k = kidsRaw(n);
    for (var i = 0; i < k.length; i++) {
      var f = findById(k[i], id);
      if (f) { return f; }
    }
    return null;
  }

  /* name: one letter to look for; leave it out for "any letter at all" */
  function hasVar(n, name) {
    if (n.t === 'var') { return name === undefined || n.name === name; }
    return kidsRaw(n).some(function (k) { return hasVar(k, name); });
  }

  function countVar(n, name) {
    if (n.t === 'var') { return (name === undefined || n.name === name) ? 1 : 0; }
    return kidsRaw(n).reduce(function (s, k) { return s + countVar(k, name); }, 0);
  }

  /* every letter in a tree, in the order they first appear */
  function varsOf(n, out) {
    out = out || [];
    if (n.t === 'var') { if (out.indexOf(n.name) < 0) { out.push(n.name); } }
    kidsRaw(n).forEach(function (k) { varsOf(k, out); });
    return out;
  }

  /* env: { letter: value } */
  function evaluate(n, env) {
    switch (n.t) {
      case 'num': return n.v;
      case 'var':
        var v = env && env[n.name];
        if (!v) { throw new MathError('letter'); }
        return v;
      case 'paren': return evaluate(n.inner, env);
      case 'pow': return powVal(evaluate(n.base, env), n.e);
      case 'epow': return epowVal(evaluate(n.base, env), evaluate(n.ex, env));
      case 'root': return rootR(evaluate(n.arg, env), n.k);
      default: return opVal(n.op, evaluate(n.l, env), evaluate(n.r, env));
    }
  }

  /* put something in for a letter, wrapped in parentheses: 3x → 3(5).
     what(name): the node to put in, or null to leave that letter alone */
  function substitute(n, what, ids) {
    switch (n.t) {
      case 'var':
        var w = what(n.name);
        if (!w) { return n; }
        var p = mkParen(w);
        ids.push(p.id);
        return p;
      case 'num': return n;
      case 'paren': return copyNode(n, { inner: substitute(n.inner, what, ids) });
      case 'pow': return copyNode(n, { base: substitute(n.base, what, ids) });
      case 'epow': return copyNode(n, { base: substitute(n.base, what, ids), ex: substitute(n.ex, what, ids) });
      case 'root': return copyNode(n, { arg: substitute(n.arg, what, ids) });
      default: return copyNode(n, { l: substitute(n.l, what, ids), r: substitute(n.r, what, ids) });
    }
  }

  /* the same expression, written the same way (ids and extra ( ) aside) */
  function sameTree(a, b) {
    a = unwrap(a); b = unwrap(b);
    if (a.t !== b.t) { return false; }
    switch (a.t) {
      case 'num': return eqR(a.v, b.v);
      case 'var': return a.name === b.name;
      case 'pow': return a.e === b.e && sameTree(a.base, b.base);
      case 'epow': return sameTree(a.base, b.base) && sameTree(a.ex, b.ex);
      case 'root': return a.k === b.k && sameTree(a.arg, b.arg);
      default: return a.op === b.op && sameTree(a.l, b.l) && sameTree(a.r, b.r);
    }
  }

  /* letters sort a, b, c … with a capital just before its small letter */
  function cmpName(a, b) {
    var la = a.toLowerCase(), lb = b.toLowerCase();
    if (la !== lb) { return la < lb ? -1 : 1; }
    return a < b ? -1 : a > b ? 1 : 0;
  }

  /* ===================================================================
     3. TYPESETTING
     ctx = { frac: show ÷ as a stacked fraction, hl: { nodeId: class },
             terms: { termNodeId: class } (a term together with its sign),
             marks: { binId: { side, cls } } (an operation with its number),
             pending: show operations waiting for Simplify,
             target: the letter being solved for (other letters get
             their own color), dec: show decimals to the hundredth }
     =================================================================== */

  /* would dec (below) have to round this one? Then it is written with ≈ */
  function isRounded(a) { return !isInt(a) && (a.d !== 1) && (decimalPlaces(a.d) < 0 || decimalPlaces(a.d) > 2); }

  /* dec: any non-whole number shows as a decimal rounded to the nearest
     hundredth (the value itself stays exact) */
  function numHtml(a, dec) {
    if (dec && !isInt(a)) {
      var r = Math.round(toFloat(a) * 100) / 100;
      var s = Math.abs(r).toFixed(2).replace(/\.?0+$/, '');
      return '<span class="m-num">' + (r < 0 && s !== '0' ? MINUS : '') + s + '</span>';
    }
    if (showsAsDecimal(a)) { return '<span class="m-num">' + fmt(a) + '</span>'; }
    return (a.n < 0 ? '<span class="m-num">' + MINUS + '</span>' : '') +
      '<span class="m-frac"><span class="m-top">' + Math.abs(a.n) + '</span><span class="m-bot">' + a.d + '</span></span>';
  }

  function paren(html) {
    return '<span class="m-paren">(</span>' + html + '<span class="m-paren">)</span>';
  }

  function varHtml(name, target) {
    var other = target !== undefined && name !== target;
    return '<i class="m-var' + (other ? ' m-letter' : '') + '">' + name + '</i>';
  }

  /* a negative number or −3x after an operation gets ( ): 5 − (−2) */
  function isNegTerm(n) {
    return (n.t === 'num' && n.v.n < 0) ||
      (n.t === 'bin' && n.implicit && isNegTerm(n.l) && (n.l.t === 'num' || n.l.t === 'bin'));
  }

  function wrapCls(cls, html) { return '<span class="' + cls + '">' + html + '</span>'; }

  /* the highlight on an operation and its number (× 1, ÷ 3 …) */
  function markOf(n, ctx) {
    if (ctx.marks && ctx.marks[n.id]) { return ctx.marks[n.id]; }
    return n.opHl && ctx.pending ? { side: 'r', cls: 'm-pending' } : null;
  }

  function render(n, ctx, dropParens) {
    var h;
    if (n.t === 'num') {
      h = numHtml(n.v, ctx.dec);
    } else if (n.t === 'var') {
      h = varHtml(n.name, ctx.target);
    } else if (n.t === 'paren') {
      /* a value put in for x keeps its parentheses, even inside a fraction */
      h = (dropParens && !/\bm-sub\b/.test(ctx.hl[n.id] || '')) ? render(n.inner, ctx) : paren(render(n.inner, ctx));
    } else if (n.t === 'pow' || n.t === 'epow') {
      var b = n.base, bh = render(b, ctx);
      if ((b.t === 'num' && (b.v.n < 0 || !showsAsDecimal(b.v) || b.v.d !== 1)) || b.t === 'bin' || isFnAtom(b)) { bh = paren(bh); }
      h = bh + '<sup class="m-sup">' + (n.t === 'pow' ? n.e : render(n.ex, ctx, true)) + '</sup>';
    } else if (n.t === 'root') {
      /* the sign is drawn, so it stretches to the height of what's under the
         bar and meets it; the index sits in its crook */
      h = '<span class="m-root' + (n.k !== 2 ? ' has-k' : '') + '">' +
        (n.k !== 2 ? '<span class="m-root-k" aria-hidden="true">' + n.k + '</span>' : '') +
        '<span class="sr-only">' + (n.k === 2 ? 'square root of' : n.k === 3 ? 'cube root of' : n.k + 'th root of') + '</span>' +
        '<svg class="m-root-sign" viewBox="0 0 12 24" preserveAspectRatio="none" aria-hidden="true" focusable="false">' +
        '<path d="M0.5 14.5 L3.5 12.5 L7 23.5 L12 0.5"/></svg>' +
        '<span class="m-root-arg">' + render(n.arg, ctx, true) + '</span></span>';
    } else if (isAddSub(n)) {
      /* a sum is written term by term, each term wrapped with the sign in
         front of it, so a term can be marked or picked along with its sign */
      var terms = ctx.terms || {};
      h = '';
      sumTerms(n, ctx.hl).forEach(function (e, i) {
        var th = render(e.node, ctx);
        if (i > 0) {
          th = '<span class="m-op">' + e.op + '</span>' + (isNegTerm(e.node) ? paren(th) : th);
        }
        var tc = terms[e.node.id] || (e.opHl && ctx.pending ? 'm-pending' : '');
        h += '<span class="m-term' + (tc ? ' ' + tc : '') + '" data-term="' + e.node.id + '" data-chain="' + n.id + '">' + th + '</span>';
      });
    } else if (n.op === DIVIDE && ctx.frac) {
      var bot = render(n.r, ctx, true), fm = markOf(n, ctx);
      if (fm) { bot = wrapCls(fm.cls, bot); }
      h = '<span class="m-frac"><span class="m-top">' + render(n.l, ctx, true) +
        '</span><span class="m-bot">' + bot + '</span></span>';
    } else if (n.implicit) {
      /* a coefficient written next to what it multiplies: 3x, 3(x + 4), −x, 2ab */
      var L = n.l, lh;
      if (L.t === 'num' && eqR(L.v, rat(-1)) && !ctx.hl[L.id]) { lh = '<span class="m-num">' + MINUS + '</span>'; }
      else if (L.t === 'num' && eqR(L.v, ONE) && !ctx.hl[L.id]) { lh = ''; }
      else { lh = render(L, ctx); }
      var rh = render(n.r, ctx);
      /* 3(2⁻¹), not 32⁻¹; 3(4), not 34. A product of letters (2ab) is built
         left-nested, ((2a)b), so its right part is never a product itself */
      if (n.r.t === 'num' || n.r.t === 'bin' || (n.r.t === 'epow' && isNum(n.r.base))) { rh = paren(rh); }
      h = lh + rh;
    } else {
      var lh2 = render(n.l, ctx), rh2 = render(n.r, ctx), oh = '<span class="m-op">' + n.op + '</span>';
      if (isNegTerm(n.r)) { rh2 = paren(rh2); }
      var mk = markOf(n, ctx);
      if (mk && mk.side === 'l') { h = wrapCls(mk.cls, lh2 + oh) + rh2; }
      else if (mk) { h = lh2 + wrapCls(mk.cls, oh + rh2); }
      else { h = lh2 + oh + rh2; }
    }
    var cls = ctx.hl && ctx.hl[n.id];
    return cls ? '<span class="' + cls + '">' + h + '</span>' : h;
  }

  function plainCtx(frac, target) { return { frac: !!frac, hl: {}, target: target }; }

  /* ===================================================================
     4. INPUT FIELDS
     Only digits come from the keyboard (and letters, in a literal
     equation). Everything else is a button.
     =================================================================== */

  var CARET = '<span class="caret" aria-hidden="true"></span>';

  function shake(el) {
    el.classList.remove('is-shaking');
    void el.offsetWidth;            /* restart the animation */
    el.classList.add('is-shaking');
    setTimeout(function () { el.classList.remove('is-shaking'); }, 360);
  }

  /* the message line nearest a field: the one in its own card, or the main one */
  function msgLine(field) {
    var c = field && field.el.closest('.card');
    return (c && c.querySelector('.eb-message')) || $('ebMessage');
  }

  function reject(field, msg) {
    if (msg) { say(msg, 'error', msgLine(field)); }
    shake(field.el);
  }

  function isLetter(k) { return /^[a-zA-Z]$/.test(k); }

  /* ---------- 4a. The expression builder ----------
     The expression is a list of single items, and the caret can sit
     anywhere in it, so it can be changed in the middle, not just at the
     end. Items: a digit (d), a negative sign (neg), + − × ÷ (op), ( ),
     a letter (x, with c = which letter), =, and an exponent digit (sup).
     They are grouped into tokens (whole numbers, exponents) only to be
     parsed. */

  var VALUE_END = { d: true, x: true, ')': true, sup: true };

  /* why item b can't come right after item a (null: it can).
     lit: letters can sit side by side, and after ( ) or an exponent (2ab, a(b + c)) */
  function pairMsg(a, b, lit) {
    if (!b) { return null; }
    var A = a ? a.t : '', B = b.t;
    if (B === 'sup') { return VALUE_END[A] ? null : 'Type a number (or close a parenthesis) first, then add its exponent.'; }
    if (A === '' || A === '(' || A === 'op' || A === '=') {
      if (B === 'op' || B === '=') {
        return A === '' ? 'Start with a number.' : A === 'op' ? 'Two operations can’t sit side by side.' : 'Type a number first.';
      }
      if (B === ')') { return 'Put something inside the parentheses first.'; }
      return null;
    }
    if (A === 'neg') { return B === 'd' || B === 'x' ? null : 'Type the number after the negative sign.'; }
    /* a is the end of a value: a digit, a letter, ) or an exponent */
    if (B === 'neg') { return 'Choose an operation before the next number.'; }
    if (B === 'd') { return A === 'd' ? null : 'Choose an operation before the next number.'; }
    if (B === 'x') { return (A === 'd' || lit) ? null : 'Choose an operation before x.'; }
    return null;
  }

  function endsValue(t) {
    return (t.t === 'num' && t.s !== '-') || t.t === 'x' || t.t === ')' || t.t === 'pow';
  }

  /* items → tokens: { num s }, { op v }, { x c }, { ( }, { ) }, { pow s }, { = } */
  function toTokens(items, lit) {
    var T = [];
    items.forEach(function (it, i) {
      var last = T[T.length - 1], before = items[i - 1];
      if (it.t === 'd') {
        if (before && (before.t === 'd' || before.t === 'neg')) { last.s += it.c; }
        else { T.push({ t: 'num', s: it.c }); }
      } else if (it.t === 'neg') {
        T.push({ t: 'num', s: '-' });
      } else if (it.t === 'sup') {
        if (before && before.t === 'sup') { last.s += it.c; }
        else { T.push({ t: 'pow', s: it.c }); }
      } else if (it.t === 'op') {
        T.push({ t: 'op', v: it.v });
      } else if (it.t === 'x') {
        /* 3x, −x, and in a literal equation ab, a²b, (a + b)c */
        T.push({ t: 'x', c: it.c || 'x', implicit: !!last && (last.t === 'num' || (lit && endsValue(last))) });
      } else if (it.t === '(') {
        T.push({ t: '(', implicit: !!last && endsValue(last) });           /* 3( means 3 × ( */
      } else {
        T.push({ t: it.t });
      }
    });
    return T;
  }

  /* an exponent item: a digit, or (Solve for x) a − in front of it */
  function isSupDigit(it) { return !!it && it.t === 'sup' && /^[0-9]$/.test(it.c); }

  function itemHtml(it, i) {
    var a = ' data-i="' + i + '"';
    if (it.t === 'sup' && it.c === MINUS) { return '<span class="m-op"' + a + '>' + it.c + '</span>'; }
    if (it.t === 'd' || it.t === 'sup') { return '<span' + a + '>' + it.c + '</span>'; }
    if (it.t === 'neg') { return '<span' + a + '>' + MINUS + '</span>'; }
    if (it.t === 'op') { return '<span class="m-op"' + a + '>' + it.v + '</span>'; }
    if (it.t === '=') { return '<span class="m-op"' + a + '>=</span>'; }
    if (it.t === 'x') { return '<i class="m-var"' + a + '>' + (it.c || 'x') + '</i>'; }
    return '<span class="m-paren"' + a + '>' + it.t + '</span>';
  }

  /* the items as typeset math; caret: index to show the caret at, or -1 */
  function itemsHtml(items, caret, expOpen) {
    var h = '', group = '';
    function shut() {
      if (group) { h += group === 'num' ? '</span>' : '</sup>'; group = ''; }
    }
    function open(g) {
      if (group === g) { return; }
      shut();
      if (g) { h += g === 'num' ? '<span class="m-num">' : '<sup class="m-sup">'; group = g; }
    }
    for (var i = 0; i <= items.length; i++) {
      var it = items[i];
      var g = !it ? '' : (it.t === 'd' || it.t === 'neg') ? 'num' : it.t === 'sup' ? 'sup' : '';
      if (i === caret) {
        if (expOpen && (group === 'sup' || g === 'sup')) { open('sup'); h += CARET; }
        else if (expOpen) { shut(); h += '<sup class="m-sup is-open">&#8203;' + CARET + '</sup>'; }
        else { if (group === 'sup' || (group === 'num' && g !== 'num')) { shut(); } h += CARET; }
      }
      if (!it) { break; }
      open(g);
      h += itemHtml(it, i);
    }
    shut();
    return h;
  }

  /* text → builder items, for generated questions and formulas:
     "3+4*2", "A=lw", "(x+2)^2", "-3+5", "bh/2". ^ takes the digits after it. */
  function textToItems(s) {
    var out = [], i = 0;
    while (i < s.length) {
      var c = s.charAt(i);
      if (/[0-9]/.test(c)) { out.push({ t: 'd', c: c }); }
      else if (isLetter(c)) { out.push({ t: 'x', c: c }); }
      else if (c === '^') {
        while (/[0-9−-]/.test(s.charAt(i + 1))) { i++; out.push({ t: 'sup', c: s.charAt(i) === '-' ? MINUS : s.charAt(i) }); }
      }
      else if (c === '+') { out.push({ t: 'op', v: '+' }); }
      else if (c === '-' || c === MINUS) {
        var p = out[out.length - 1];
        out.push((!p || p.t === 'op' || p.t === '(' || p.t === '=') ? { t: 'neg' } : { t: 'op', v: MINUS });
      }
      else if (c === '*' || c === TIMES) { out.push({ t: 'op', v: TIMES }); }
      else if (c === '/' || c === DIVIDE) { out.push({ t: 'op', v: DIVIDE }); }
      else if (c === '(' || c === ')' || c === '=') { out.push({ t: c }); }
      i++;
    }
    return out;
  }

  /* items → { tree, right } or { msg }. right: the side after the = sign, if any.
     ltr: + − × ÷ all go left to right, with no order of operations */
  function parseItems(I, ltr, lit) {
    var i;
    if (!I.length) { return { msg: 'Type an expression first.' }; }
    for (i = 0; i < I.length; i++) {
      var m = pairMsg(I[i - 1] || null, I[i], lit);
      if (m) { return { msg: m }; }
    }
    var t = I[I.length - 1].t;
    if (t === 'op' || t === 'neg') { return { msg: 'The expression can’t end with an operation.' }; }
    if (t === '(') { return { msg: 'Put something inside the parentheses.' }; }
    if (t === '=') { return { msg: 'Type the right side after the = sign.' }; }
    var T = toTokens(I, lit), eq = -1;
    T.forEach(function (tk, j) { if (tk.t === '=') { eq = j; } });
    if (eq === 0) { return { msg: 'Type the left side before the = sign.' }; }
    var sides = eq < 0 ? [T] : [T.slice(0, eq), T.slice(eq + 1)];
    for (i = 0; i < sides.length; i++) {
      var d = 0;
      sides[i].forEach(function (tk) { if (tk.t === '(') { d++; } else if (tk.t === ')') { d--; } });
      if (d > 0) { return { msg: 'Close every parenthesis first.' }; }
    }
    try {
      return { tree: parseTokens(sides[0], ltr), right: sides[1] ? parseTokens(sides[1], ltr) : null, tokens: sides };
    } catch (e) {
      return { msg: 'Part of the expression is unfinished.' };
    }
  }

  function Builder(el, opts) {
    var self = this;
    this.el = el;
    this.allowX = !!opts.allowX;
    this.allowEq = !!opts.allowEq;
    this.letters = !!opts.letters;    /* literal equations: any letter from the keyboard */
    this.allowMinus = false;          /* the keyboard "-" is not accepted here */
    this.onChange = opts.onChange;
    this.onEnter = opts.onEnter;
    this.expBtn = opts.expBtn;
    this.placeholder = opts.placeholder;
    this.items = [];
    this.pos = 0;                     /* the caret sits just before items[pos] */
    this.expOpen = false;             /* digits typed now go into the exponent */
    el.__ebField = this;
    el.addEventListener('click', function (e) { self.clickAt(e); });
    this.render();
  }

  Builder.prototype.prev = function () { return this.items[this.pos - 1] || null; };
  Builder.prototype.next = function () { return this.items[this.pos] || null; };

  /* open parentheses before the caret (counted from the = sign) */
  Builder.prototype.depthAt = function (p) {
    var d = 0;
    for (var i = 0; i < p; i++) {
      var t = this.items[i].t;
      if (t === '(') { d++; } else if (t === ')') { d--; } else if (t === '=') { d = 0; }
    }
    return d;
  };

  /* leave the exponent: the caret drops down after it */
  Builder.prototype.leaveExp = function () {
    if (!this.expOpen) { return; }
    this.expOpen = false;
    while (this.next() && this.next().t === 'sup') { this.pos++; }
  };

  Builder.prototype.insert = function (it) {
    var I = this.items;
    if (I.length >= 60) { return 'That expression is long enough to fit on the scale.'; }
    var m = pairMsg(this.prev(), it, this.letters) || pairMsg(it, this.next(), this.letters);
    if (m) { return m; }
    I.splice(this.pos, 0, it);
    this.pos++;
    return true;
  };

  /* set the whole expression at once (a generated question) */
  Builder.prototype.setItems = function (items) {
    this.items = items.slice();
    this.pos = this.items.length;
    this.expOpen = false;
    this.render();
  };

  /* returns true, or a message saying why the key can't go here */
  Builder.prototype.apply = function (k) {
    var I = this.items, a = this.prev(), b = this.next();

    if (/^[0-9]$/.test(k)) {
      if (this.expOpen) {
        var n = 0, j;
        for (j = this.pos - 1; j >= 0 && isSupDigit(I[j]); j--) { n++; }
        for (j = this.pos; j < I.length && isSupDigit(I[j]); j++) { n++; }
        if (n >= 2) { return 'Exponents can have up to 2 digits.'; }
        return this.insert({ t: 'sup', c: k });
      }
      var s = this.pos, e = this.pos;
      while (s > 0 && I[s - 1].t === 'd') { s--; }
      while (e < I.length && I[e].t === 'd') { e++; }
      if (e - s >= 6) { return 'Numbers can have up to 6 digits.'; }
      if (e - s === 1 && I[s].c === '0' && this.pos === e) { I[s] = { t: 'd', c: k }; return true; }   /* no leading zeros */
      if (k === '0' && this.pos === s && e > s) { return 'A number can’t start with 0.'; }
      return this.insert({ t: 'd', c: k });
    }

    if (k === 'back') {
      if (this.expOpen && !(a && a.t === 'sup')) { this.expOpen = false; return true; }
      if (!a) { return true; }
      I.splice(this.pos - 1, 1);
      this.pos--;
      this.expOpen = a.t === 'sup';
      return true;
    }

    if (k === 'del') {
      if (b) { I.splice(this.pos, 1); }
      return true;
    }

    if (k === 'clear') { this.items = []; this.pos = 0; this.expOpen = false; return true; }

    if (k === '^') {
      if (this.expOpen) { this.leaveExp(); return true; }
      if ((a && a.t === 'sup') || (b && b.t === 'sup')) { this.expOpen = true; return true; }
      if (!a || !VALUE_END[a.t]) { return 'Type a number (or close a parenthesis) first, then add its exponent.'; }
      if (b && b.t === 'd') { return 'Put the exponent after the whole number.'; }
      this.expOpen = true;
      return true;
    }

    if (this.expOpen && this.allowX) {
      var r = this.supKey(k);
      if (r !== null) { return r; }
    }

    this.leaveExp();
    a = this.prev();
    b = this.next();

    if (k === '+' || k === MINUS || k === TIMES || k === DIVIDE) {
      /* − at the start, after ( or = or after an operation starts a negative number */
      if (k === MINUS && (!a || a.t === '(' || a.t === 'op' || a.t === '=')) { return this.insert({ t: 'neg' }); }
      if (a && a.t === 'op') { a.v = k; return true; }                              /* swap the operation */
      if (b && b.t === 'op' && a && VALUE_END[a.t]) { b.v = k; this.pos++; return true; }
      return this.insert({ t: 'op', v: k });
    }

    if (k === '(') { return this.insert({ t: '(' }); }

    if (k === ')') {
      if (this.depthAt(this.pos) <= 0) { return 'There is no open parenthesis to close.'; }
      return this.insert({ t: ')' });
    }

    if (isLetter(k) && ((k === 'x' && this.allowX) || this.letters)) { return this.insert({ t: 'x', c: k }); }

    if (k === '=' && this.allowEq) {
      if (I.some(function (t) { return t.t === '='; })) { return 'An equation has only one = sign.'; }
      if (this.depthAt(this.pos) > 0) { return 'Close the parentheses before the = sign.'; }
      return this.insert({ t: '=' });
    }

    return this.letters ? 'Only numbers and letters come from the keyboard.' : 'Only numbers come from the keyboard.';
  };

  /* the exponent the caret is in: its items, in order */
  Builder.prototype.supRun = function () {
    var I = this.items, s = this.pos, e = this.pos;
    while (s > 0 && I[s - 1].t === 'sup') { s--; }
    while (e < I.length && I[e].t === 'sup') { e++; }
    return I.slice(s, e);
  };

  /* Solve for x: an exponent is a whole number, which can start with − (2^−3).
     null: the key isn't for the exponent, so the caret comes back down */
  Builder.prototype.supKey = function (k) {
    if (isLetter(k)) { return 'An exponent can only be a number, so a letter can’t go up there.'; }
    if (k !== MINUS || this.supRun().length) { return null; }
    return this.insert({ t: 'sup', c: MINUS });
  };

  Builder.prototype.key = function (k) {
    if (k === 'left' || k === 'right') { this.move(k === 'left' ? 'ArrowLeft' : 'ArrowRight'); return; }
    var ok = this.apply(k);
    if (ok === true) {
      this.render();
      this.onChange(this);
    } else {
      reject(this, ok);
    }
  };

  /* arrow keys step through the exponent too: in, across, then out */
  Builder.prototype.move = function (key) {
    var p = this.pos, n = this.items.length;
    var prevSup = !!this.prev() && this.prev().t === 'sup', nextSup = !!this.next() && this.next().t === 'sup';
    if (key === 'Home') { this.pos = 0; this.expOpen = false; }
    else if (key === 'End') { this.pos = n; this.expOpen = false; }
    else if (key === 'ArrowRight') {
      if (!this.expOpen && nextSup) { this.expOpen = true; }
      else if (this.expOpen && !nextSup) { this.expOpen = false; }
      else if (p < n) { this.pos++; }
    } else {
      if (this.expOpen && !prevSup) { this.expOpen = false; }
      else if (!this.expOpen && prevSup) { this.expOpen = true; }
      else if (p > 0) { this.pos--; }
    }
    this.render();
  };

  /* a click puts the caret before or after the item clicked */
  Builder.prototype.clickAt = function (e) {
    var t = e.target.closest('[data-i]');
    if (!t || !this.el.contains(t)) {
      this.pos = this.items.length;
      this.expOpen = false;
    } else {
      var i = parseInt(t.getAttribute('data-i'), 10), r = t.getBoundingClientRect();
      this.pos = i + (e.clientX > r.left + r.width / 2 ? 1 : 0);
      this.expOpen = this.items[i].t === 'sup';
    }
    this.render();
  };

  Builder.prototype.enter = function () { this.onEnter(); };

  Builder.prototype.render = function () {
    this.el.innerHTML = (this.items.length || this.expOpen)
      ? itemsHtml(this.items, this.pos, this.expOpen)
      : '<span class="placeholder">' + this.placeholder + '</span>' + CARET;
    if (this.expBtn) { this.expBtn.setAttribute('aria-pressed', this.expOpen ? 'true' : 'false'); }
  };

  /* what goes on the pan while typing (no caret) */
  Builder.prototype.html = function () { return itemsHtml(this.items, -1, false); };

  Builder.prototype.parse = function (ltr) { return parseItems(this.items, ltr, this.letters); };

  /* Precedence parser: + − below × ÷ (and implied ×) below exponents.
     ltr: one level for + − × ÷, so they simply go left to right */
  function parseTokens(tokens, ltr) {
    var i = 0;
    function peek() { return tokens[i]; }
    function fail() { throw new Error('parse'); }

    function expr() {
      var n = term();
      while (peek() && peek().t === 'op' && (ltr || peek().v === '+' || peek().v === MINUS)) {
        var op = tokens[i++].v;
        n = mkBin(op, n, term());
      }
      return n;
    }
    function term() {
      var n = factor();
      for (;;) {
        var t = peek();
        if (!t) { break; }
        if (!ltr && t.t === 'op' && (t.v === TIMES || t.v === DIVIDE)) { i++; n = mkBin(t.v, n, factor()); }
        else if ((t.t === '(' || t.t === 'x') && t.implicit) { n = mkBin(TIMES, n, factor(), true); }
        else { break; }
      }
      return n;
    }
    function powOf(n) {
      var t = peek();
      if (t && t.t === 'pow') {
        i++;
        return /^[0-9]+$/.test(t.s) ? mkPow(n, parseInt(t.s, 10)) : mkEPow(n, parseExponent(t.s));
      }
      return n;
    }
    function factor() { return powOf(primary()); }
    function primary() {
      var t = tokens[i++];
      if (!t) { fail(); }
      if (t.t === 'num') {
        if (t.s === '-') {
          var nx = peek();
          if (nx && nx.t === 'x') {          /* −x, and −x² means −(x²) */
            i++;
            return mkBin(TIMES, mkNum(rat(-1)), powOf(mkVar(nx.c)), true);
          }
          fail();
        }
        return mkNum(rat(parseInt(t.s, 10)));
      }
      if (t.t === 'x') { return mkVar(t.c); }
      if (t.t === '(') {
        var n = expr();
        var c = tokens[i++];
        if (!c || c.t !== ')') { fail(); }
        return mkParen(n);
      }
      fail();
    }

    var root = expr();
    if (i < tokens.length) { fail(); }
    return root;
  }

  /* a negative exponent, from its characters ("−3") */
  function parseExponent(s) {
    if (!/^−[0-9]+$/.test(s)) { throw new Error('parse'); }
    return mkNum(rat(-parseInt(s.slice(1), 10)));
  }

  /* text straight to trees: { tree, right } (formulas, generated questions) */
  function parseText(s, lit) { return parseItems(textToItems(s), false, lit); }

  /* ---------- 4b. A short field (value of x, the Undo amount, an answer) ----------
     opts.letters: also letters, after the number (2ab) — or 'one' for a
     single letter (which letter to solve for). opts.decimal: allow a point. */

  function KeyField(el, opts) {
    this.el = el;
    this.allowMinus = opts.letters !== 'one';
    this.maxLen = opts.maxLen || 4;
    this.masked = !!opts.masked;
    this.letters = opts.letters || false;
    this.decimal = !!opts.decimal;
    this.placeholder = opts.placeholder || '';
    this.onEnter = opts.onEnter || function () {};
    this.onChange = opts.onChange || function () {};
    this.value = '';
    el.__ebField = this;
    this.render();
  }

  KeyField.prototype.key = function (k) {
    var v = this.value;
    var body = v.replace('-', ''), hasLetter = /[a-zA-Z]/.test(v);
    if (this.letters === 'one') {
      if (isLetter(k)) { this.value = k; }
      else if (k === 'back' || k === 'clear') { this.value = ''; }
      else { reject(this, 'Type one letter here.'); return; }
    } else if (/^[0-9]$/.test(k)) {
      if (hasLetter) { reject(this, 'Put the number before the letters, like 2a.'); return; }
      if (body.replace('.', '').length >= this.maxLen) { reject(this, 'Up to ' + this.maxLen + ' digits here.'); return; }
      this.value = body === '0' ? v.replace('0', k) : v + k;
    } else if (k === '.' && this.decimal) {
      if (v.indexOf('.') >= 0) { return; }
      this.value = (body === '' ? v + '0' : v) + '.';
    } else if (isLetter(k) && this.letters) {
      if (body.length >= this.maxLen + 2) { reject(this, 'That’s as long as it can be.'); return; }
      this.value = v + k;
    } else if (k === '-') {
      this.value = v.charAt(0) === '-' ? v.slice(1) : '-' + v;     /* toggle the sign */
    } else if (k === 'back') {
      this.value = v.slice(0, -1);
    } else if (k === 'clear') {
      this.value = '';
    } else {
      reject(this, this.letters ? 'Only numbers and letters can be typed here.' : 'Only numbers can be typed here.');
      return;
    }
    this.render();
    this.onChange(this);
  };

  KeyField.prototype.set = function (v) { this.value = v; this.render(); };
  KeyField.prototype.enter = function () { this.onEnter(); };

  KeyField.prototype.number = function () {
    if (this.value === '' || this.value === '-') { return null; }
    return parseInt(this.value, 10);
  };

  /* the value as an exact fraction (3.25 → 13/4), or null */
  KeyField.prototype.rational = function () {
    var m = /^(-?)(\d*)(?:\.(\d*))?$/.exec(this.value);
    if (!m || (m[2] === '' && !m[3])) { return null; }
    var fr = m[3] || '', n = parseInt((m[2] || '0') + fr, 10);
    return rat((m[1] ? -1 : 1) * n, Math.pow(10, fr.length));
  };

  /* number then letters → { c, vars } (2ab → 2, {a:1, b:1}; −b → −1, {b:1}); null if empty */
  KeyField.prototype.mono = function () {
    var m = /^(-?)(\d*)([a-zA-Z]*)$/.exec(this.value);
    if (!m || (m[2] === '' && m[3] === '')) { return null; }
    var c = rat((m[1] ? -1 : 1) * (m[2] === '' ? 1 : parseInt(m[2], 10))), vars = {};
    m[3].split('').forEach(function (ch) { vars[ch] = (vars[ch] || 0) + 1; });
    return { c: c, vars: vars };
  };

  /* suffix: the Undo number is an x term (2x), so x is shown after it */
  KeyField.prototype.render = function () {
    var v = this.value;
    var shown = this.masked ? v.replace(/./g, '•')
      : v.replace('-', MINUS).replace(/[a-zA-Z]/g, function (ch) { return '<i class="m-var">' + ch + '</i>'; });
    this.el.innerHTML = (v ? '<span class="kf-val">' + shown + '</span>'
      : this.suffix ? '' : '<span class="placeholder">' + this.placeholder + '</span>') +
      CARET + (this.suffix ? '<i class="m-var">x</i>' : '');
    this.el.classList.toggle('is-masked', this.masked);
  };

  /* ===================================================================
     5. STEP ENGINE — the order of operations
     The next step is the operation whose two inputs are both plain
     numbers, chosen by: deepest inside parentheses first, then
     exponents, then × ÷, then + −, and leftmost on a tie.
     Left to right (ltr): simply the first one in reading order.
     =================================================================== */

  var LEVEL = {};
  LEVEL['+'] = 1; LEVEL[MINUS] = 1; LEVEL[TIMES] = 2; LEVEL[DIVIDE] = 2;

  var VERB = {};
  VERB['+'] = 'Add'; VERB[MINUS] = 'Subtract'; VERB[TIMES] = 'Multiply'; VERB[DIVIDE] = 'Divide';

  function findNext(root, ltr) {
    var best = null, order = 0;
    function consider(n, depth, level, ord) {
      if (ltr) {
        if (!best) { best = { node: n, depth: depth, level: level }; }
        return;
      }
      if (!best || depth > best.depth ||
          (depth === best.depth && (level > best.level || (level === best.level && ord < best.ord)))) {
        best = { node: n, depth: depth, level: level, ord: ord };
      }
    }
    (function walk(n, depth) {
      var ord = ++order;
      if (n.t === 'paren') { walk(n.inner, depth + 1); return; }
      if (n.t === 'pow') {
        if (isNum(n.base)) { consider(n, depth, 3, ord); } else { walk(n.base, depth); }
        return;
      }
      /* an exponent, or what's under a root, is worked out first, like ( ) */
      if (n.t === 'epow') {
        if (isNum(n.base) && isNum(n.ex)) { consider(n, depth, 3, ord); } else { walk(n.base, depth); walk(n.ex, depth + 1); }
        return;
      }
      if (n.t === 'root') {
        if (isNum(n.arg)) { consider(n, depth, 3, ord); } else { walk(n.arg, depth + 1); }
        return;
      }
      if (n.t === 'bin') {
        if (isNum(n.l) && isNum(n.r)) { consider(n, depth, LEVEL[n.op], ord); }
        else { walk(n.l, depth); walk(n.r, depth); }
      }
    })(root, 0);
    return best;
  }

  /* swap one node for another; a ( ) left around a lone number goes too */
  function replaceNode(n, target, repl) {
    if (n === target) { return repl; }
    var c;
    if (n.t === 'paren') {
      c = replaceNode(n.inner, target, repl);
      if (c === n.inner) { return n; }
      return c.t === 'num' ? c : copyNode(n, { inner: c });
    }
    if (n.t === 'pow') {
      c = replaceNode(n.base, target, repl);
      return c === n.base ? n : copyNode(n, { base: c });
    }
    if (n.t === 'epow') {
      var bs = replaceNode(n.base, target, repl), ex = replaceNode(n.ex, target, repl);
      return (bs === n.base && ex === n.ex) ? n : copyNode(n, { base: bs, ex: ex });
    }
    if (n.t === 'root') {
      c = replaceNode(n.arg, target, repl);
      return c === n.arg ? n : copyNode(n, { arg: c });
    }
    if (n.t === 'bin') {
      var l = replaceNode(n.l, target, repl), r = replaceNode(n.r, target, repl);
      return (l === n.l && r === n.r) ? n : copyNode(n, { l: l, r: r });
    }
    return n;
  }

  function buildSteps(root, ltr) {
    var steps = [], cur = root;
    for (var guard = 0; guard < 80; guard++) {
      var nx = findNext(cur, ltr);
      if (!nx) { break; }
      var n = nx.node, value, verb, cat;
      if (n.t !== 'bin') {
        value = evaluate(n);
        verb = n.t === 'root' ? 'Root' : 'Exponent';
        cat = 'E';
      } else {
        value = opApply(n.op, valOf(n.l), valOf(n.r));
        verb = VERB[n.op];
        cat = LEVEL[n.op] === 2 ? 'MD' : 'AS';
      }
      var repl = mkNum(value);
      var after = replaceNode(cur, n, repl);
      steps.push({ node: n, after: after, value: value, verb: verb, cat: cat, inParens: nx.depth > 0, newId: repl.id });
      cur = after;
    }
    return steps;
  }

  /* ===================================================================
     6. THE SCALE
     The frame is SVG in a 1000 × 640 box. The cards on the pans are
     HTML (so fractions and exponents typeset properly), positioned
     from the same geometry on every animation frame. An optional third
     card, the work station, sits on the post below the = badge.
     =================================================================== */

  var VB_W = 1000, VB_H = 640, VB_Y = 50;   /* VB_Y: the empty strip above the dial is cut off */
  var PX = 500, PY = 190;          /* pivot */
  var ARM = 340;                   /* pivot → hook */
  var HANG = 285;                  /* hook → pan rim */
  var CARD_W = 400, CARD_H = 225;  /* largest card, in box units */
  var FONT = 67;                   /* card font size, in box units (50 px on a 768-tall screen) */
  var MAX_TILT = 14;               /* degrees */
  var BENCH_Y = 556, BENCH_W = 320, BENCH_H = 160, BENCH_FONT = 60;   /* the work station on the post */

  function f1(v) { return v.toFixed(1); }

  function svgMarkup() {
    var ticks = '', i, a, r1, R2 = 126;
    for (i = -20; i <= 20; i += 5) {
      a = i * Math.PI / 180;
      r1 = i === 0 ? 102 : (i % 10 === 0 ? 110 : 116);
      ticks += '<line class="' + (i === 0 ? 'gauge-zero' : 'gauge-tick') + '" x1="' + f1(PX + r1 * Math.sin(a)) +
        '" y1="' + f1(PY - r1 * Math.cos(a)) + '" x2="' + f1(PX + R2 * Math.sin(a)) + '" y2="' + f1(PY - R2 * Math.cos(a)) + '"/>';
    }
    var a0 = 25 * Math.PI / 180;
    var arc = '<path class="gauge-arc" d="M ' + f1(PX - R2 * Math.sin(a0)) + ' ' + f1(PY - R2 * Math.cos(a0)) +
      ' A ' + R2 + ' ' + R2 + ' 0 0 1 ' + f1(PX + R2 * Math.sin(a0)) + ' ' + f1(PY - R2 * Math.cos(a0)) + '"/>';

    function pan(id, label) {
      var H = HANG;
      return '<g class="pan" id="' + id + '">' +
        '<line class="string" x1="0" y1="6" x2="-152" y2="' + H + '"/>' +
        '<line class="string" x1="0" y1="6" x2="152" y2="' + H + '"/>' +
        '<path class="bowl" d="M -170 ' + H + ' L 170 ' + H + ' Q 132 ' + (H + 46) + ' 0 ' + (H + 46) +
          ' Q -132 ' + (H + 46) + ' -170 ' + H + ' Z"/>' +
        '<text class="pan-label" x="0" y="' + (H + 24) + '">' + label + '</text>' +
        /* what this side is worth, shown only when the tool asks for it */
        '<g class="pan-val" visibility="hidden"><rect x="-60" y="' + (H + 54) + '" width="120" height="52" rx="14"/>' +
          '<text x="0" y="' + (H + 82) + '"></text></g>' +
        '<circle class="hook" cx="0" cy="0" r="10"/>' +
        '</g>';
    }

    return '<svg class="scale-svg is-empty" viewBox="0 ' + VB_Y + ' ' + VB_W + ' ' + VB_H + '" aria-hidden="true" focusable="false">' +
      '<defs>' +
        '<linearGradient id="ebMetal" x1="0" y1="0" x2="0" y2="1"><stop offset="0" class="st-metal-1"/><stop offset="1" class="st-metal-2"/></linearGradient>' +
        '<linearGradient id="ebPost" x1="0" y1="0" x2="1" y2="0"><stop offset="0" class="st-post-1"/><stop offset="1" class="st-post-2"/></linearGradient>' +
        '<linearGradient id="ebPan" x1="0" y1="0" x2="0" y2="1"><stop offset="0" class="st-pan-1"/><stop offset="1" class="st-pan-2"/></linearGradient>' +
      '</defs>' +
      '<g class="gauge">' + arc + ticks + '</g>' +
      '<rect class="post" x="' + (PX - 15) + '" y="' + PY + '" width="30" height="' + (645 - PY) + '" rx="6"/>' +
      '<path class="base" d="M 395 645 H 605 L 650 688 H 350 Z"/>' +
      '<g class="badge"><circle cx="' + PX + '" cy="390" r="46"/><text x="' + PX + '" y="392" id="ebRel">=</text></g>' +
      '<line class="needle" id="ebNeedle" x1="' + PX + '" y1="' + PY + '" x2="' + PX + '" y2="' + (PY - 118) + '"/>' +
      '<g id="ebBeam">' +
        '<rect class="beam" x="' + (PX - ARM - 28) + '" y="' + (PY - 13) + '" width="' + (2 * ARM + 56) + '" height="26" rx="13"/>' +
        '<circle class="beam-end" cx="' + (PX - ARM) + '" cy="' + PY + '" r="8"/>' +
        '<circle class="beam-end" cx="' + (PX + ARM) + '" cy="' + PY + '" r="8"/>' +
      '</g>' +
      '<circle class="pivot" cx="' + PX + '" cy="' + PY + '" r="20"/>' +
      pan('ebPanL', 'LEFT') + pan('ebPanR', 'RIGHT') +
      '</svg>';
  }

  function card(id) {
    var el = $(id);
    return el ? { el: el, body: el.querySelector('.pan-card__body'), cap: el.querySelector('.pan-card__cap') } : null;
  }

  function Scale(box, area) {
    var self = this;
    this.box = box;
    this.area = area;
    box.insertAdjacentHTML('afterbegin', svgMarkup());
    this.svg = box.querySelector('svg');
    this.beam = this.svg.querySelector('#ebBeam');
    this.needle = this.svg.querySelector('#ebNeedle');
    this.panL = this.svg.querySelector('#ebPanL');
    this.panR = this.svg.querySelector('#ebPanR');
    this.rel = this.svg.querySelector('#ebRel');
    this.cards = { L: card('cardL'), R: card('cardR') };
    var m = card('cardM');               /* the work station (PEMDAS Balance) */
    if (m) { this.cards.M = m; }
    this.angle = 0;
    this.vel = 0;
    this.target = 0;
    this.unit = 1;
    this.raf = 0;
    this.lastTs = 0;
    this.wrap = false;

    if (window.ResizeObserver) {
      new ResizeObserver(function () { self.resize(); }).observe(area);
    }
    window.addEventListener('resize', function () { self.resize(); });
    if (document.fonts && document.fonts.ready) {
      document.fonts.ready.then(function () { self.fitAll(); self.place(); });
    }
    this.resize();
  }

  /* largest 1000 × 640 box that fits the free space */
  Scale.prototype.resize = function () {
    var cs = getComputedStyle(this.area);
    var w = this.area.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
    var h = this.area.clientHeight - parseFloat(cs.paddingTop) - parseFloat(cs.paddingBottom);
    if (w <= 0 || h <= 0) { return; }
    var s = Math.min(w / VB_W, h / VB_H);
    this.unit = s;
    this.box.style.width = (VB_W * s) + 'px';
    this.box.style.height = (VB_H * s) + 'px';
    this.fitAll();
    this.place();
  };

  Scale.prototype.fitAll = function () {
    for (var k in this.cards) { if (Object.prototype.hasOwnProperty.call(this.cards, k)) { this.fit(k); } }
  };

  Scale.prototype.setSide = function (side, html, cap, empty, flash) {
    var c = this.cards[side];
    c.body.innerHTML = html;
    c.cap.innerHTML = cap || '';
    c.el.classList.toggle('is-empty', !!empty);
    if (flash) {
      c.el.classList.remove('is-changed');
      void c.el.offsetWidth;
      c.el.classList.add('is-changed');
    }
    this.fit(side);
    this.place();
  };

  /* shrink the text until the card fits (on its pan, or on the post). With
     this.wrap, a long expression goes onto two lines before it gets small. */
  Scale.prototype.fit = function (side) {
    var c = this.cards[side], u = this.unit, M = side === 'M';
    /* beside the panel (not stacked on a phone), never under the board size */
    var board = !M && window.innerWidth > 950 ? Math.min(window.innerHeight * 0.065, window.innerWidth * 0.037) : 0;
    var base = Math.max((M ? BENCH_FONT : FONT) * u, board);
    c.el.classList.remove('is-two-lines');
    c.el.style.maxWidth = '';
    c.el.style.fontSize = base + 'px';
    var w = c.el.offsetWidth, h = c.el.offsetHeight;
    if (this.wrap && !M && w * 0.8 > CARD_W * u) {
      c.el.classList.add('is-two-lines');
      c.el.style.maxWidth = (CARD_W * u) + 'px';
      w = Math.max(c.el.offsetWidth, c.el.scrollWidth); h = c.el.offsetHeight;
    }
    if (!w || !h) { return; }
    var s = Math.min(1, ((M ? BENCH_W : CARD_W) * u) / w, ((M ? BENCH_H : CARD_H) * u) / h);
    if (s < 1) { c.el.style.fontSize = Math.max(11, base * s * 0.97) + 'px'; }
  };

  /* l, r: a fraction, 'some' (unknown but present) or null (empty pan) */
  Scale.prototype.setBalance = function (l, r) {
    var rel = '=', level = false, empty = false, target;
    if (l === null && r === null) {
      target = 0; rel = '?'; empty = true;
    } else if (r === null || l === 'some') {
      target = -8; rel = '?'; empty = true;
    } else {
      var c = cmpVal(l, r);
      if (c === 0) {
        target = 0; level = true;
      } else {
        var lf = Math.abs(toFloat(l)), rf = Math.abs(toFloat(r));
        var ratio = Math.min(1, Math.abs(toFloat(l) - toFloat(r)) / Math.max(lf + rf, 1e-9));
        var mag = 3 + (MAX_TILT - 3) * ratio;
        target = c > 0 ? -mag : mag;           /* the side worth more goes down */
        rel = c > 0 ? '>' : '<';
      }
    }
    this.rel.textContent = rel;
    this.svg.classList.toggle('is-level', level);
    this.svg.classList.toggle('is-empty', empty);
    this.target = target;
    this.animate();
  };

  /* a small tag under each pan with what it is worth ('= 11'); null hides it */
  Scale.prototype.setValues = function (l, r) {
    [[this.panL, l], [this.panR, r]].forEach(function (p) {
      var g = p[0].querySelector('.pan-val'), t = p[1], w;
      g.setAttribute('visibility', t ? 'visible' : 'hidden');
      if (!t) { return; }
      w = Math.max(96, 26 * t.length + 24);
      g.querySelector('text').textContent = t;
      g.querySelector('rect').setAttribute('width', w);
      g.querySelector('rect').setAttribute('x', -w / 2);
    });
  };

  Scale.prototype.animate = function () {
    var self = this;
    if (reduceMotion || document.hidden) {
      this.angle = this.target; this.vel = 0; this.place();
      return;
    }
    if (this.raf) { return; }
    this.lastTs = 0;
    function tick(ts) {
      var dt = self.lastTs ? Math.min(3, (ts - self.lastTs) / 16.67) : 1;
      self.lastTs = ts;
      var acc = (self.target - self.angle) * 0.035;   /* a soft spring: a little sway, then still */
      self.vel = (self.vel + acc * dt) * Math.pow(0.86, dt);
      self.angle += self.vel * dt;
      if (Math.abs(self.target - self.angle) < 0.01 && Math.abs(self.vel) < 0.01) {
        self.angle = self.target; self.vel = 0; self.raf = 0;
        self.place();
        return;
      }
      self.place();
      self.raf = requestAnimationFrame(tick);
    }
    this.raf = requestAnimationFrame(tick);
  };

  Scale.prototype.place = function () {
    var a = this.angle * Math.PI / 180, cos = Math.cos(a), sin = Math.sin(a);
    var lx = PX - ARM * cos, ly = PY - ARM * sin;
    var rx = PX + ARM * cos, ry = PY + ARM * sin;
    var rot = 'rotate(' + this.angle.toFixed(3) + ' ' + PX + ' ' + PY + ')';
    this.beam.setAttribute('transform', rot);
    this.needle.setAttribute('transform', rot);
    this.panL.setAttribute('transform', 'translate(' + f1(lx) + ' ' + f1(ly) + ')');
    this.panR.setAttribute('transform', 'translate(' + f1(rx) + ' ' + f1(ry) + ')');
    var u = this.unit;
    this.cards.L.el.style.transform = 'translate(' + (lx * u) + 'px,' + ((ly + HANG + 6 - VB_Y) * u) + 'px) translate(-50%, -100%)';
    this.cards.R.el.style.transform = 'translate(' + (rx * u) + 'px,' + ((ry + HANG + 6 - VB_Y) * u) + 'px) translate(-50%, -100%)';
    if (this.cards.M) {
      this.cards.M.el.style.transform = 'translate(' + (PX * u) + 'px,' + ((BENCH_Y - VB_Y) * u) + 'px) translate(-50%, -50%)';
    }
  };

  /* is the beam still swinging? */
  Scale.prototype.moving = function () { return !!this.raf; };

  /* ===================================================================
     7. SHARED UI
     =================================================================== */

  var msgTimer = null;

  /* one message at a time, on the line nearest the control it is about. An
     explanation stays until the next move; an error clears itself. */
  function say(text, kind, line) {
    clearTimeout(msgTimer);
    document.querySelectorAll('.eb-message').forEach(function (el) {
      var on = !!text && el === (line || $('ebMessage'));
      el.textContent = on ? text : '';
      el.className = 'eb-message' + (on ? (kind === 'info' ? ' is-info' : ' is-error') : '');
    });
    if (text && kind !== 'info') { msgTimer = setTimeout(function () { say(''); }, 8000); }
  }

  function showBanner(html, kind) {
    var b = $('banner');
    b.innerHTML = html ? '<div>' + html + '</div>' : '';
    b.className = 'banner' + (kind ? ' is-' + kind : '');
  }

  function radioVal(name) {
    var el = document.querySelector('input[name="' + name + '"]:checked');
    return el ? el.value : null;
  }

  function setRadio(name, value) {
    var el = document.querySelector('input[name="' + name + '"][value="' + value + '"]');
    if (el) { el.checked = true; }
  }

  function randInt(a, b) { return a + Math.floor(Math.random() * (b - a + 1)); }
  function pick(arr) { return arr[Math.floor(Math.random() * arr.length)]; }

  /* lines of work: shrink a line that is too wide, then show the last ones */
  function fitLines(list, keepTop) {
    Array.prototype.forEach.call(list.children, function (li) {
      li.style.fontSize = '';
      var over = li.scrollWidth / Math.max(1, li.clientWidth);
      if (over > 1.005) { li.style.fontSize = Math.max(13, parseFloat(getComputedStyle(li).fontSize) / over * 0.97) + 'px'; }
    });
    if (!keepTop) { list.scrollTop = list.scrollHeight; }
  }

  /* ---------- the pace timer ----------
     One slider sets the pause the animations wait for (in seconds); every
     timed wait is a multiple of it. While a wait runs, a thin bar at the top of
     the scale fills up, so the class can see when the next step comes.
     The slowest position is “wait for my click”: a wait given a gate name
     (“Show the answer”) then stays until release(). opts.onGate(name or null)
     is told, so the tool can name the button that goes on. */

  function Pace(opts) {
    var self = this;
    this.input = $(opts.input);
    this.out = $(opts.output);
    this.bar = $(opts.bar);
    this.key = opts.storeKey;
    this.onGate = opts.onGate || function () {};
    this.gate = null;
    this.timers = {};
    this.seq = 0;
    this.barId = 0;
    var saved = null;
    try { saved = parseFloat(window.localStorage.getItem(this.key)); } catch (e) { /* storage blocked */ }
    if (saved && saved >= parseFloat(this.input.min) && saved <= parseFloat(this.input.max)) { this.input.value = String(saved); }
    this.input.addEventListener('input', function () { self.update(true); });
    this.update(false);
  }

  Pace.prototype.update = function (save) {
    var v = parseFloat(this.input.value) || 1.5;
    this.manual = v >= parseFloat(this.input.max) - 0.001;
    this.sec = this.manual ? 1 : v;
    var t = this.manual ? 'Wait for my click' : v.toFixed(1) + ' s';
    this.out.textContent = t;
    this.input.setAttribute('aria-valuetext', this.manual ? t : t + ' per step');
    if (!this.manual) { this.release(); }
    if (save) { try { window.localStorage.setItem(this.key, String(v)); } catch (e) { /* storage blocked */ } }
  };

  Pace.prototype.ms = function (factor) { return Math.max(60, Math.round(this.sec * 1000 * (factor === undefined ? 1 : factor))); };

  /* call fn after factor × the pace; returns a handle for clear().
     gate: the name of the button to wait for on the slowest pace */
  Pace.prototype.wait = function (fn, factor, gate) {
    var self = this, ms = this.ms(factor), id = ++this.seq;
    if (gate && this.manual) {
      this.gate = { id: id, fn: fn };
      this.onGate(gate);
      return id;
    }
    this.showBar(id, ms);
    this.timers[id] = setTimeout(function () {
      delete self.timers[id];
      self.hideBar(id);
      fn();
    }, ms);
    return id;
  };

  /* go on, if something is waiting for a click. Returns true if it was */
  Pace.prototype.release = function () {
    var g = this.gate;
    if (!g) { return false; }
    this.gate = null;
    this.onGate(null);
    g.fn();
    return true;
  };

  Pace.prototype.clear = function (id) {
    if (this.gate && this.gate.id === id) { this.gate = null; this.onGate(null); return; }
    if (!id || !this.timers[id]) { return; }
    clearTimeout(this.timers[id]);
    delete this.timers[id];
    this.hideBar(id);
  };

  /* a promise version, for animations written as a sequence */
  Pace.prototype.sleep = function (factor, holder, gate) {
    var self = this;
    return new Promise(function (res) {
      var id = self.wait(res, factor, gate);
      if (holder) { holder.timer = id; }
    });
  };

  Pace.prototype.showBar = function (id, ms) {
    if (!this.bar || ms < 250) { return; }
    var fill = this.bar.firstElementChild;
    this.barId = id;
    this.bar.hidden = false;
    fill.style.transition = 'none';
    fill.style.transform = 'scaleX(0)';
    void fill.offsetWidth;
    fill.style.transition = 'transform ' + ms + 'ms linear';
    fill.style.transform = 'scaleX(1)';
  };

  Pace.prototype.hideBar = function (id) {
    if (!this.bar || id !== this.barId) { return; }
    this.barId = 0;
    this.bar.hidden = true;
  };

  /* ---------- keyboard, on-screen keys and the number pad ----------
     o.fields(): every field; o.target(): where typed keys go now;
     o.onEscape(): true if it used the Escape key */

  function isShown(el) { return !!(el.offsetParent || el.getClientRects().length); }

  function installInput(o) {
    function refresh() {
      var t = o.target();
      o.fields().forEach(function (f) { f.el.classList.toggle('is-target', f === t); });
    }

    document.addEventListener('focusin', refresh);
    document.addEventListener('focusout', function () { setTimeout(refresh, 0); });

    document.addEventListener('keydown', function (e) {
      if (e.ctrlKey || e.metaKey || e.altKey) { return; }
      var a = document.activeElement;
      if (a && (a.isContentEditable || a.tagName === 'TEXTAREA' || a.tagName === 'SELECT' ||
          (a.tagName === 'INPUT' && /^(text|number|email|search|tel|url|password)$/.test(a.type)))) { return; }
      if (e.key === 'Escape' && o.onEscape && o.onEscape()) { return; }
      var inField = !!(a && a.__ebField);
      var t = o.target();
      if (!t) { return; }

      if (inField && t instanceof Builder && /^(ArrowLeft|ArrowRight|Home|End)$/.test(e.key)) { e.preventDefault(); t.move(e.key); return; }
      if (/^[0-9]$/.test(e.key)) { e.preventDefault(); t.key(e.key); return; }
      if (isLetter(e.key) && t.letters) { e.preventDefault(); t.key(e.key); return; }
      if (e.key === '.' && t.decimal) { e.preventDefault(); t.key('.'); return; }
      if (e.key === 'Backspace' || e.key === 'Delete') {
        e.preventDefault();
        t.key(e.key === 'Delete' && t instanceof Builder ? 'del' : 'back');
        return;
      }
      if (e.key === '-' && t.allowMinus) { e.preventDefault(); t.key('-'); return; }
      if (e.key === 'Enter' && (inField || a === document.body)) { e.preventDefault(); t.enter(); return; }
      if (inField && e.key.length === 1 && e.key !== ' ') {
        e.preventDefault();
        reject(t, t instanceof Builder
          ? (t.letters ? 'Numbers and letters come from the keyboard. Use the buttons for + − × ÷, ( ) and exponents.'
            : 'Only numbers come from the keyboard. Use the buttons for + − × ÷, ( ) and exponents.')
          : (t.letters ? 'Only numbers and letters can be typed here.' : 'Only numbers can be typed here.'));
      }
    });

    /* on-screen keys keep the keyboard focus where it was */
    document.querySelectorAll('.keys .key, .numpad .key').forEach(function (b) {
      b.addEventListener('pointerdown', function (e) { e.preventDefault(); });
    });

    document.querySelectorAll('.keys').forEach(function (group) {
      var builder = $(group.getAttribute('data-target')).__ebField;
      group.addEventListener('click', function (e) {
        var b = e.target.closest('[data-key]');
        if (!b) { return; }
        builder.key(b.getAttribute('data-key'));
        if (document.activeElement !== builder.el) { builder.el.focus({ preventScroll: true }); }
      });
    });

    var pad = $('numpad');
    if (pad) {
      pad.addEventListener('click', function (e) {
        var b = e.target.closest('[data-num]');
        if (!b) { return; }
        var k = b.getAttribute('data-num'), t = o.target();
        if (!t) { return; }
        if (k === '-' && !t.allowMinus) {
          reject(t, 'In an expression, press the − button before a number to make it negative.');
          return;
        }
        if (k === '.' && !t.decimal) { reject(t, 'Only whole numbers go here.'); return; }
        t.key(k);
      });
    }
    return refresh;
  }

  /* ===================================================================
     PUBLIC
     =================================================================== */

  window.MVBalance = {
    MINUS: MINUS, TIMES: TIMES, DIVIDE: DIVIDE, $: $, reduceMotion: reduceMotion,
    /* fractions */
    MathError: MathError, MATH_MESSAGES: MATH_MESSAGES, rat: rat, ONE: ONE,
    add: add, sub: sub, mul: mul, div: div, neg: neg, powR: powR, cmpR: cmpR, eqR: eqR,
    isInt: isInt, toFloat: toFloat, opApply: opApply, approxRat: approxRat, round3: round3,
    sameVal: sameVal, cmpVal: cmpVal, rootR: rootR, showsAsDecimal: showsAsDecimal, fmt: fmt,
    /* trees */
    mkNum: mkNum, mkVar: mkVar, mkBin: mkBin, mkParen: mkParen, mkPow: mkPow, mkEPow: mkEPow,
    mkRoot: mkRoot, nextId: nextId, isFnAtom: isFnAtom, copyNode: copyNode, unwrap: unwrap,
    isNum: isNum, valOf: valOf, isAddSub: isAddSub, sumTerms: sumTerms, termsOf: termsOf,
    findById: findById, hasVar: hasVar, countVar: countVar, varsOf: varsOf, evaluate: evaluate,
    substitute: substitute, sameTree: sameTree, cmpName: cmpName,
    /* typesetting */
    numHtml: numHtml, isRounded: isRounded, paren: paren, varHtml: varHtml, isNegTerm: isNegTerm, render: render, plainCtx: plainCtx,
    /* input */
    CARET: CARET, shake: shake, reject: reject, isLetter: isLetter, Builder: Builder, KeyField: KeyField,
    toTokens: toTokens, textToItems: textToItems, parseItems: parseItems, parseText: parseText,
    /* steps */
    LEVEL: LEVEL, VERB: VERB, findNext: findNext, replaceNode: replaceNode, buildSteps: buildSteps,
    /* scale + UI */
    Scale: Scale, say: say, showBanner: showBanner, radioVal: radioVal, setRadio: setRadio,
    randInt: randInt, pick: pick, fitLines: fitLines, Pace: Pace, installInput: installInput, isShown: isShown
  };
})();
