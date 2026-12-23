/* =====================================================================
   Equation Balance — tool script (needs balance-core.js first)
   ---------------------------------------------------------------------
   Two tabs share one set of controls, each with its own equation:
     Solve for x ........ undo an equation one inverse operation at a time
     Literal equations .. the same moves with any letters typed on the
                          keyboard (ax + b = c, A = lw, y = mx + b …).
                          Every letter gets a hidden value, so the scale
                          can still weigh both sides and tip.

   1. Terms .............. like terms are terms with the same letters
                           (3x and −x, 2ab and ab, numbers with numbers)
   2. Equation moves ..... write + − × ÷ onto a side; Simplify's tidy-up
                           rules (3x + 4 − 4 → 3x, ax ÷ a → x)
   3. Random equations ... numbers, letters, or real formulas
   4. The tool ........... state per tab, moves, Simplify, Combine like
                           terms, Hint, Check, the build-up / undo chain
   5. Tabs, keyboard, start-up
   ===================================================================== */
(function () {
  'use strict';

  var B = window.MVBalance;
  var MINUS = B.MINUS, TIMES = B.TIMES, DIVIDE = B.DIVIDE, $ = B.$;
  var MathError = B.MathError, MATH_MESSAGES = B.MATH_MESSAGES;
  var rat = B.rat, ONE = B.ONE, add = B.add, sub = B.sub, mul = B.mul, div = B.div, neg = B.neg;
  var powR = B.powR, eqR = B.eqR, isInt = B.isInt, opApply = B.opApply, round3 = B.round3, cmpVal = B.cmpVal, fmt = B.fmt;
  var mkNum = B.mkNum, mkVar = B.mkVar, mkBin = B.mkBin, mkParen = B.mkParen, mkPow = B.mkPow, mkRoot = B.mkRoot;
  var isFnAtom = B.isFnAtom, copyNode = B.copyNode, unwrap = B.unwrap, isNum = B.isNum, valOf = B.valOf;
  var isAddSub = B.isAddSub, sumTerms = B.sumTerms, termsOf = B.termsOf, findById = B.findById;
  var hasVar = B.hasVar, countVar = B.countVar, varsOf = B.varsOf, evaluate = B.evaluate;
  var substitute = B.substitute, sameTree = B.sameTree, cmpName = B.cmpName;
  var numHtml = B.numHtml, paren = B.paren, isNegTerm = B.isNegTerm, render = B.render;
  var reject = B.reject, shake = B.shake, say = B.say, radioVal = B.radioVal, setRadio = B.setRadio;
  var randInt = B.randInt, pick = B.pick, replaceNode = B.replaceNode, buildSteps = B.buildSteps;

  /* ===================================================================
     STATE — one per tab
     =================================================================== */

  function newState(literal) {
    return {
      literal: literal, source: 'random', frac: true, ready: false, everShown: false,
      target: 'x', env: null,                 /* the letter to find, and every letter's hidden value */
      origLeft: null, origRight: null, left: null, right: null,
      history: [], log: [], solved: false, revealed: false,
      simp: null, picking: null, newMark: null, checking: null, subView: null, fnEval: null,
      banner: { html: '', kind: '' }, hinted: '',
      inputs: null                            /* what was typed, kept while the other tab is open */
    };
  }

  var states = { x: newState(false), lit: newState(true) };
  var alg = states.x;
  var mode = 'x';

  /* the typesetting context: in a literal equation the letter being
     solved for keeps x's color and the others get their own */
  function pctx() { return B.plainCtx(alg.frac, alg.literal ? alg.target : undefined); }
  function ev(n) { return evaluate(n, alg.env); }
  function tv() { return '<i class="m-var">' + alg.target + '</i>'; }

  function setBanner(html, kind) {
    alg.banner = { html: html, kind: kind || '' };
    B.showBanner(html, kind);
  }

  /* a tree as plain text, for messages */
  function textOf(n) {
    var d = document.createElement('div');
    d.innerHTML = render(n, pctx());
    d.querySelectorAll('.sr-only').forEach(function (s) { s.remove(); });
    return d.textContent;
  }

  /* a fresh copy (new ids), so a value put in twice can be worked out twice */
  function cloneTree(n) {
    switch (n.t) {
      case 'num': return mkNum(n.v);
      case 'var': return mkVar(n.name);
      case 'paren': return mkParen(cloneTree(n.inner));
      case 'pow': return mkPow(cloneTree(n.base), n.e);
      case 'epow': return B.mkEPow(cloneTree(n.base), cloneTree(n.ex));
      case 'root': return mkRoot(n.k, cloneTree(n.arg));
      default: return mkBin(n.op, cloneTree(n.l), cloneTree(n.r), n.implicit);
    }
  }

  /* ===================================================================
     1. TERMS
     A monomial is a number times letters: { c: 3, vars: { a: 1, x: 2 } }.
     Its key (the letters) decides what it can be combined with.
     =================================================================== */

  /* noDiv: only plain products (3x, 2ab), not x ÷ 2 */
  function mono(n, noDiv) {
    n = unwrap(n);
    var v = {};
    if (n.t === 'num') { return { c: n.v, vars: v }; }
    if (n.t === 'var') { v[n.name] = 1; return { c: ONE, vars: v }; }
    if (n.t === 'pow' && unwrap(n.base).t === 'var') { v[unwrap(n.base).name] = n.e; return { c: ONE, vars: v }; }
    if (n.t === 'bin' && n.op === TIMES) {
      var a = mono(n.l, noDiv), b = a && mono(n.r, noDiv);
      return b ? monoMul(a, b) : null;
    }
    if (!noDiv && n.t === 'bin' && n.op === DIVIDE && isNum(n.r) && valOf(n.r).n !== 0) {
      var q = mono(n.l);
      return q ? { c: div(q.c, valOf(n.r)), vars: q.vars } : null;
    }
    return null;
  }

  function monoMul(a, b) {
    var vars = {}, k;
    for (k in a.vars) { if (a.vars[k]) { vars[k] = a.vars[k]; } }
    for (k in b.vars) { if (b.vars[k]) { vars[k] = (vars[k] || 0) + b.vars[k]; } }
    return { c: mul(a.c, b.c), vars: vars };
  }

  /* a ÷ b when it comes out as a monomial with a whole-number coefficient */
  function monoDiv(a, b) {
    if (b.c.n === 0) { return null; }
    var vars = {}, k;
    for (k in a.vars) { if (a.vars[k]) { vars[k] = a.vars[k]; } }
    for (k in b.vars) {
      if (!b.vars[k]) { continue; }
      if ((vars[k] || 0) < b.vars[k]) { return null; }
      vars[k] -= b.vars[k];
      if (!vars[k]) { delete vars[k]; }
    }
    var c = div(a.c, b.c);
    return isInt(c) ? { c: c, vars: vars } : null;
  }

  function letterNames(vars) { return Object.keys(vars).filter(function (k) { return vars[k]; }).sort(cmpName); }

  function monoKey(m) {
    return letterNames(m.vars).map(function (k) { return m.vars[k] === 1 ? k : k + '^' + m.vars[k]; }).join('·');
  }

  function keyVars(key) {
    var vars = {};
    key.split('·').forEach(function (p) {
      var bits = p.split('^');
      vars[bits[0]] = bits[1] ? parseInt(bits[1], 10) : 1;
    });
    return vars;
  }

  /* the tree for c × letters, built left-nested ((2a)b) so it reads 2ab */
  function monoNode(c, vars) {
    var node = null;
    letterNames(vars).forEach(function (nm) {
      var f = vars[nm] === 1 ? mkVar(nm) : mkPow(mkVar(nm), vars[nm]);
      if (!node) { node = eqR(c, ONE) ? f : mkBin(TIMES, mkNum(c), f, true); }
      else { node = mkBin(TIMES, node, f, true); }
    });
    return node || mkNum(c);
  }

  /* m × rest, written as a coefficient: 3x, 3(x + 4), a(x + b), −x */
  function coefNode(m, rest) {
    var o = unwrap(rest), mr = mono(o, true);
    if (mr) { var pm = monoMul(m, mr); return monoNode(pm.c, pm.vars); }
    if (eqR(m.c, ONE) && !letterNames(m.vars).length) { return o; }
    var atom = o.t === 'var' || isFnAtom(o);
    return mkBin(TIMES, monoNode(m.c, m.vars), atom ? o : mkParen(o), true);
  }

  function coef(c, other) { return coefNode({ c: c, vars: {} }, other); }

  /* the number in front, and the rest: 3(x + 1) → 3 and (x + 1) */
  function splitCoef(a) {
    a = unwrap(a);
    var m;
    if (a.t === 'bin' && a.op === TIMES) {
      if ((m = mono(a.l, true))) { return { m: m, rest: a.r }; }
      if (!a.implicit && (m = mono(a.r, true))) { return { m: m, rest: a.l }; }
    }
    return { m: { c: ONE, vars: {} }, rest: a };
  }

  function divBy(other, dNode) {
    var o = unwrap(other);
    if (isNum(dNode) && eqR(valOf(dNode), ONE)) { return o; }
    return mkBin(DIVIDE, isAddSub(o) ? mkParen(o) : o, dNode);
  }

  /* 'num', the letters of a letter term ('x', 'a·b', 'x^2'), or null for
     a term that can't be combined (√x, 3(x + 1), 2 × 3 …) */
  function termKind(n) {
    if (isNum(n)) { return 'num'; }
    var m = mono(n);
    var k = m && monoKey(m);
    return k || null;
  }

  /* what a term is worth, sign included: − 4 → −4, − 2x → −2 */
  function termVal(e) {
    var v = isNum(e.node) ? valOf(e.node) : mono(e.node).c;
    return e.op === MINUS ? neg(v) : v;
  }

  function kindName(kind) {
    if (kind === 'num') { return 'a number'; }
    var shown = kind.replace(/·/g, '').replace(/\^2/g, '²').replace(/\^3/g, '³');
    return 'a' + (/^[aefhilmnorsxAEFHILMNORSX]/.test(shown) ? 'n ' : ' ') + shown + ' term';
  }

  /* a term worth v; first in a sum it carries its own sign, later on the
     sign is the + or − in front of it */
  function makeTerm(kind, v, first) {
    var pos = first || v.n >= 0, w = pos ? v : neg(v);
    return { op: pos ? '+' : MINUS, node: kind === 'num' ? mkNum(w) : monoNode(w, keyVars(kind)), opHl: false };
  }

  function negTerm(n) {
    if (isNum(n)) { return mkNum(neg(valOf(n))); }
    var m = mono(n);
    return m && letterNames(m.vars).length ? monoNode(neg(m.c), m.vars) : coef(rat(-1), n);
  }

  /* a sum from a list of terms; a − in front of the first one moves onto it */
  function joinTerms(list) {
    if (!list.length) { return mkNum(rat(0)); }
    var n = list[0].op === MINUS ? negTerm(list[0].node) : list[0].node;
    for (var i = 1; i < list.length; i++) {
      n = mkBin(list[i].op, n, list[i].node);
      if (list[i].opHl) { n.opHl = true; }
    }
    return n;
  }

  function without(list, idx) {
    return list.filter(function (e, i) { return idx.indexOf(i) < 0; });
  }

  /* a term as written, sign included (for the banner and the Work list) */
  function termText(e, i) {
    var h = render(e.node, pctx());
    if (i === 0) { return (e.op === MINUS ? '<span class="m-num">' + MINUS + '</span>' : '') + h; }
    return '<span class="m-op">' + e.op + '</span>' + (isNegTerm(e.node) ? paren(h) : h);
  }

  /* add up the chosen terms of a sum (idx, in order), into the place of the first */
  function combineTerms(sumNode, list, idx, kind) {
    var total = rat(0), out = [], made = null;
    idx.forEach(function (i) { total = add(total, termVal(list[i])); });
    list.forEach(function (e, i) {
      if (i === idx[0]) {
        if (total.n !== 0) { made = makeTerm(kind, total, !out.length); out.push(made); }
      } else if (idx.indexOf(i) < 0) {
        out.push(e);
      }
    });
    var label = idx.map(function (i, k) { return termText(list[i], k); }).join('') +
      '<span class="m-op">=</span>' + (total.n === 0 || kind === 'num' ? numHtml(total) : render(monoNode(total, keyVars(kind)), pctx()));
    return {
      target: sumNode, repl: joinTerms(out), cls: 'm-next', label: label,
      terms: idx.map(function (i) { return list[i].node.id; }),
      newId: made ? made.node.id : null
    };
  }

  /* ===================================================================
     2. EQUATION MOVES
     =================================================================== */

  var INVERSE = {};
  INVERSE['+'] = MINUS; INVERSE[MINUS] = '+'; INVERSE[TIMES] = DIVIDE; INVERSE[DIVIDE] = TIMES;

  /* the amount of a move: { c, vars } — a number, or a letter term like 2x or 3ab */
  function amtNode(m) { return monoNode(m.c, m.vars); }
  function fmtAmt(m) { return render(amtNode(m), pctx()); }
  function isLetterAmt(m) { return letterNames(m.vars).length > 0; }

  /* the amount as it is typed in the field: 2ab, −b, 3 */
  function amtFieldText(m) {
    var names = letterNames(m.vars), a = Math.abs(m.c.n), s = m.c.n < 0 ? '-' : '';
    var letters = names.map(function (k) { return new Array(m.vars[k] + 1).join(k); }).join('');
    return s + (a === 1 && letters ? '' : String(a)) + letters;
  }

  /* The side with "op amount" written on. It stays written on, marked as
     waiting, until Simplify tidies it away. */
  function showOp(E, op, m) {
    var e = unwrap(E), amt = amtNode(m);
    var node = (op === '+' || op === MINUS)
      ? mkBin(op, E, amt)
      : mkBin(op, isAddSub(e) ? mkParen(e) : E, amt);
    node.opHl = true;
    return node;
  }

  /* ---------- Simplify: tidy-ups, stage by stage ----------
     Each rule looks at one node and returns null, or
     { target, repl, cls, label, nodes / terms / ops / groups: what to mark,
       newId, keep: the parts that stay }.
     Rules 1–3 are done all at once, every match on both sides (findAllCancels);
     after that, the first rule that finds something anywhere on a side wins:
       1. terms that cancel out ........ 3x + 4 − 4 → 3x,  ax + b − b → ax
       2. operations that do nothing ... + 0, × 1, ÷ 1, an exponent of 1
       3. × and ÷ that undo each other . 3x ÷ 3 → x,  ax ÷ a → x,  x ÷ 2 × 2 → x
          a root undoing a power ....... √(x²) → x
       4. arithmetic on two numbers .... 19 − 4 → 15,  √2 ≈ 1.414
       5. adding a negative ............ x + (−2) → x − 2
       6. numbers in a sum, combined ... 3x + 4 − 1 → 3x + 3
       7. a number put next to x ....... x × 3 → 3x,  3x × 2 → 6x,  x × a → ax
     Letter terms are not combined here: that's Combine like terms. */

  /* every pair in the sum that cancels, each pair its own group (own color) */
  function ruleCancel(n) {
    if (!isAddSub(n)) { return null; }
    var list = sumTerms(n), used = [], groups = [], labels = [];
    for (var i = 0; i < list.length; i++) {
      if (used.indexOf(i) >= 0) { continue; }
      var ki = termKind(list[i].node);
      if (!ki) { continue; }
      var vi = termVal(list[i]);
      if (vi.n === 0) { continue; }
      for (var j = i + 1; j < list.length; j++) {
        if (used.indexOf(j) < 0 && termKind(list[j].node) === ki && eqR(termVal(list[j]), neg(vi))) {
          used.push(i, j);
          groups.push([list[i].node.id, list[j].node.id]);
          labels.push(termText(list[i], i) + ' and ' + termText(list[j], j) + ' cancel out');
          break;
        }
      }
    }
    if (!groups.length) { return null; }
    var kept = without(list, used);
    return {
      target: n, repl: joinTerms(kept), cls: 'm-redundant', groups: groups, labels: labels,
      label: labels.join(' · '), keep: kept.map(function (e) { return e.node; })
    };
  }

  function ruleNothing(n) {
    var i;
    if (isAddSub(n)) {
      var list = sumTerms(n);
      for (i = 0; i < list.length; i++) {
        if (termKind(list[i].node) && termVal(list[i]).n === 0) {
          var rest = without(list, [i]);
          return {
            target: n, repl: joinTerms(rest), cls: 'm-redundant',
            terms: [list[i].node.id], label: termText(list[i], i) + ' changes nothing',
            keep: rest.map(function (e) { return e.node; })
          };
        }
      }
      return null;
    }
    if (n.t === 'pow' && n.e === 1) {
      return { target: n, repl: n.base, cls: 'm-redundant', nodes: [n.id], label: 'An exponent of 1 changes nothing', keep: [n.base] };
    }
    if (n.t !== 'bin' || (n.op !== TIMES && n.op !== DIVIDE)) { return null; }
    if (isNum(n.r) && eqR(valOf(n.r), ONE) && !isNum(n.l)) {
      return {
        target: n, repl: n.l, cls: 'm-redundant', ops: [{ id: n.id, side: 'r' }],
        label: '<span class="m-op">' + n.op + '</span>1 changes nothing', keep: [n.l]
      };
    }
    if (n.op === TIMES && isNum(n.l) && eqR(valOf(n.l), ONE) && !isNum(n.r)) {
      var m = n.implicit ? { nodes: [n.l.id] } : { ops: [{ id: n.id, side: 'l' }] };
      m.target = n; m.repl = n.r; m.cls = 'm-redundant'; m.label = '1<span class="m-op">' + TIMES + '</span> changes nothing';
      m.keep = [n.r];
      return m;
    }
    return null;
  }

  function mulDivResult(n, repl, cls, side, extra, keep) {
    var ctx = pctx();
    return {
      target: n, repl: repl, cls: cls, nodes: extra || [], ops: [{ id: n.id, side: side }],
      label: render(n, ctx) + '<span class="m-op">=</span>' + render(repl, ctx), newId: repl.id, keep: keep
    };
  }

  /* short banner text for × and ÷ that undo each other: "× a and ÷ a cancel out" */
  function opNode(op, k) { return '<span class="m-op">' + op + '</span>' + render(k, pctx()); }

  /* A ÷ K where K takes something back out of A:
     3x ÷ 3 → x, ax ÷ a → x, a(x + b) ÷ a → x + b, 6x ÷ 3 → 2x, 6ab ÷ 2a → 3b */
  function divOut(A, K) {
    A = unwrap(A);
    if (A.t === 'bin' && A.op === TIMES) {
      var hit = sameTree(A.l, K) ? 'l' : sameTree(A.r, K) ? 'r' : null;
      if (hit) {
        var kept = hit === 'l' ? A.r : A.l, mark = hit === 'l' ? A.l : A.r;
        return {
          repl: unwrap(kept), keep: [kept],
          nodes: A.implicit ? [mark.id] : [], ops: A.implicit ? [] : [{ id: A.id, side: hit }],
          label: opNode(TIMES, K) + ' and ' + opNode(DIVIDE, K) + ' cancel out'
        };
      }
    }
    var ma = mono(A, true), mk = mono(K, true);
    if (ma && mk && letterNames(ma.vars).length) {
      var q = monoDiv(ma, mk);
      if (q && !(eqR(q.c, ma.c) && monoKey(q) === monoKey(ma))) {
        var r = monoNode(q.c, q.vars);
        return { repl: r, keep: [], nodes: [A.id], ops: [], whole: true,
          label: render(A, pctx()) + '<span class="m-op">' + DIVIDE + '</span>' + render(K, pctx()) + '<span class="m-op">=</span>' + render(r, pctx()) };
      }
    }
    return null;
  }

  function ruleUndo(n) {
    if (n.t !== 'bin' || n.implicit) { return null; }
    var r, q;
    if (n.op === DIVIDE && (q = divOut(n.l, n.r))) {
      r = { target: n, repl: q.repl, cls: q.whole ? 'm-next' : 'm-redundant', nodes: q.nodes,
        ops: [{ id: n.id, side: 'r' }].concat(q.ops), label: q.label, newId: q.repl.id, keep: q.keep };
      return r;
    }
    if (n.op !== TIMES) { return null; }
    /* × K undoing a ÷ K:  x ÷ 2 × 2 → x,  x/a × a → x */
    var tries = [['r', n.l, n.r], ['l', n.r, n.l]];
    for (var i = 0; i < tries.length; i++) {
      var side = tries[i][0], A = unwrap(tries[i][1]), K = tries[i][2];
      if (A.t !== 'bin' || A.op !== DIVIDE || A.implicit) { continue; }
      if (sameTree(A.r, K)) {
        r = mulDivResult(n, unwrap(A.l), 'm-redundant', side, [], [A.l]);
        r.ops.push({ id: A.id, side: 'r' });
        r.label = opNode(DIVIDE, A.r) + ' and ' + opNode(TIMES, K) + ' cancel out';
        return r;
      }
      if (isNum(A.r) && isNum(K)) {
        var d = valOf(A.r), k = valOf(K), q2 = div(d, k), inv = div(k, d);
        if (isInt(q2)) {                                    /* x ÷ 6 × 2 → x ÷ 3 */
          r = mulDivResult(n, divBy(A.l, mkNum(q2)), 'm-redundant', side, [], [A.l]);
          r.ops.push({ id: A.id, side: 'r' });
          r.label = opNode(DIVIDE, A.r) + opNode(TIMES, K) + '<span class="m-op">=</span>' + opNode(DIVIDE, mkNum(q2));
          return r;
        }
        if (isInt(inv)) {                                   /* x ÷ 2 × 6 → 3x */
          r = mulDivResult(n, coef(inv, A.l), 'm-redundant', side, [], [A.l]);
          r.ops.push({ id: A.id, side: 'r' });
          r.label = opNode(DIVIDE, A.r) + opNode(TIMES, K) + '<span class="m-op">=</span>' + opNode(TIMES, mkNum(inv));
          return r;
        }
      }
    }
    return null;
  }

  function ruleArith(n) {
    var v;
    if (n.t === 'bin' && isNum(n.l) && isNum(n.r)) { v = opApply(n.op, valOf(n.l), valOf(n.r)); }
    else if (n.t === 'pow' && isNum(n.base)) { v = powR(valOf(n.base), n.e); }
    else if ((n.t === 'epow' && isNum(n.base) && isNum(n.ex)) || (n.t === 'root' && isNum(n.arg))) { v = evaluate(n); }
    else { return null; }
    var approx = !!v.approx;
    if (approx) { v = round3(v); }
    var repl = mkNum(v);
    return {
      target: n, repl: repl, cls: 'm-next', nodes: [n.id], newId: repl.id,
      label: render(n, pctx()) + '<span class="m-op">' + (approx ? '≈' : '=') + '</span>' + numHtml(v)
    };
  }

  /* the root that undoes a power: ∛(x³) → x.
     An even root gives the positive one: √(x²) is x, or −x when x is negative. */
  function undoPow(n) {
    var a = unwrap(n.arg);
    if (a.t === 'pow' && a.e === n.k) {
      var base = tidyTree(a.base, true), negative = false;
      if (n.k % 2 === 0 && alg.env) {
        try { negative = ev(base).n < 0; } catch (e) { if (!(e instanceof MathError)) { throw e; } }
      }
      return negative ? coef(rat(-1), base) : base;
    }
    return null;
  }

  function ruleUndoPow(n) {
    var p = n.t === 'root' ? undoPow(n) : null;
    if (!p) { return null; }
    var ctx = pctx();
    return {
      target: n, repl: p, cls: 'm-redundant', nodes: [n.id], keep: [p],
      label: render(n, ctx) + '<span class="m-op">=</span>' + render(p, ctx)
    };
  }

  function ruleSigns(n) {
    if (!isAddSub(n)) { return null; }
    var list = sumTerms(n);
    for (var i = 1; i < list.length; i++) {
      if (termKind(list[i].node) && isNegTerm(unwrap(list[i].node))) {
        var e = list[i], flip = { op: e.op === '+' ? MINUS : '+', node: negTerm(e.node), opHl: false };
        var out = list.slice();
        out[i] = flip;
        return {
          target: n, repl: joinTerms(out), cls: 'm-next', terms: [e.node.id], newId: flip.node.id,
          label: termText(e, i) + ' is the same as ' + termText(flip, i)
        };
      }
    }
    return null;
  }

  function ruleNumbers(n) {
    if (!isAddSub(n)) { return null; }
    var list = sumTerms(n), idx = [];
    list.forEach(function (e, i) { if (isNum(e.node)) { idx.push(i); } });
    return idx.length < 2 ? null : combineTerms(n, list, idx, 'num');
  }

  /* x × 3 → 3x,  3x × 2 → 6x,  x × a → ax,  (x + 1) × 3 → 3(x + 1),  x ÷ 2 ÷ 3 → x ÷ 6 */
  function ruleCoef(n) {
    if (n.t !== 'bin' || n.implicit) { return null; }
    var repl = null, side = 'r';
    if (n.op === TIMES) {
      if (isNum(n.l) && isNum(n.r)) { return null; }
      var K = n.r, A = n.l;
      if (!mono(K, true) || (isNum(n.l) && !isNum(n.r))) { K = n.l; A = n.r; side = 'l'; }
      var mk = mono(K, true), a = unwrap(A);
      if (!mk) { return null; }
      if (a.t === 'var' || a.t === 'pow' || isAddSub(a) || (a.t === 'bin' && a.op === TIMES)) {
        var sp = splitCoef(a);
        repl = coefNode(monoMul(sp.m, mk), sp.rest);
      }
    } else if (n.op === DIVIDE) {
      var L = unwrap(n.l);
      if (L.t === 'bin' && L.op === DIVIDE && !L.implicit) {
        var d1 = mono(L.r, true), d2 = mono(n.r, true);
        if (d1 && d2) { var dm = monoMul(d1, d2); repl = divBy(L.l, monoNode(dm.c, dm.vars)); }
      }
    }
    return repl ? mulDivResult(n, repl, 'm-next', side) : null;
  }

  var TIDY_RULES = [ruleCancel, ruleNothing, ruleUndo, ruleUndoPow, ruleArith, ruleSigns, ruleNumbers, ruleCoef];

  /* the parts of a node to look inside: a sum's terms, or its pieces */
  function kidsOf(n) {
    switch (n.t) {
      case 'paren': return [n.inner];
      case 'pow': return [n.base];
      case 'epow': return [n.base, n.ex];
      case 'root': return [n.arg];
      case 'bin': return isAddSub(n) ? sumTerms(n).map(function (e) { return e.node; }) : [n.l, n.r];
      default: return [];
    }
  }

  /* the first node (reading order) a rule applies to; a sum is visited
     once, as a whole, then its terms */
  function walkFind(n, fn) {
    var r = fn(n);
    if (r) { return r; }
    var kids = kidsOf(n);
    for (var i = 0; i < kids.length; i++) {
      r = walkFind(kids[i], fn);
      if (r) { return r; }
    }
    return null;
  }

  function findTidy(tree) {
    for (var i = 0; i < TIDY_RULES.length; i++) {
      var r = walkFind(tree, TIDY_RULES[i]);
      if (r) { return r; }
    }
    return null;
  }

  /* rules 1–3 (what cancels or changes nothing) are cleared away all at
     once: every match on a side, in reading order. After a match only the
     parts that stay (r.keep) are searched, so no two matches overlap. */
  var CANCEL_RULES = [ruleCancel, ruleNothing, ruleUndo, ruleUndoPow];

  function findAllCancels(tree) {
    var out = [];
    (function walk(n) {
      for (var i = 0; i < CANCEL_RULES.length; i++) {
        var r = CANCEL_RULES[i](n);
        if (r) {
          r.rule = CANCEL_RULES[i];
          out.push(r);
          (r.keep || []).forEach(walk);
          return;
        }
      }
      kidsOf(n).forEach(walk);
    })(tree);
    return out;
  }

  function needsTidy(tree) { return findAllCancels(tree).length > 0 || !!findTidy(tree); }

  /* after a change: ( ) where a sum needs them, none around a lone
     number, letter or power, and none around a whole side */
  function tidyTree(n, top) {
    var c, l, r;
    if (n.t === 'paren') {
      c = tidyTree(n.inner, false);
      if (top) { return tidyTree(c, true); }
      if (c.t === 'num' || c.t === 'var' || isFnAtom(c) || c.t === 'paren') { return c; }
      return c === n.inner ? n : copyNode(n, { inner: c });
    }
    if (n.t === 'pow' || n.t === 'epow') {
      c = tidyTree(n.base, false);
      if (isAddSub(c)) { c = mkParen(c); }
      var ex = n.t === 'epow' ? tidyTree(n.ex, true) : n.ex;
      return (c === n.base && ex === n.ex) ? n : copyNode(n, { base: c, ex: ex });
    }
    /* a root's bar already groups what's inside */
    if (n.t === 'root') {
      c = tidyTree(n.arg, true);
      return c === n.arg ? n : copyNode(n, { arg: c });
    }
    if (n.t !== 'bin') { return n; }
    l = tidyTree(n.l, false);
    r = tidyTree(n.r, false);
    if (isAddSub(r) || (n.op === DIVIDE && r.t === 'bin')) { r = mkParen(r); }
    if (!isAddSub(n) && isAddSub(l)) { l = mkParen(l); }
    return (l === n.l && r === n.r) ? n : copyNode(n, { l: l, r: r });
  }

  /* the outermost thing done to the letter being solved for,
     e.g. 3x + 4 → { op: +, k: 4, inner: 3x }, ax → { op: ×, k: a, inner: x } */
  function topStep(n) {
    var e = unwrap(n), t = alg.target;
    if (e.t !== 'bin') { return null; }
    var lx = hasVar(e.l, t), rx = hasVar(e.r, t);
    if (lx === rx) { return null; }
    if (e.op === '+') { return { op: '+', k: lx ? e.r : e.l, inner: lx ? e.l : e.r }; }
    if (e.op === MINUS && lx) { return { op: MINUS, k: e.r, inner: e.l }; }
    if (e.op === TIMES) { return { op: TIMES, k: lx ? e.r : e.l, inner: lx ? e.l : e.r }; }
    if (e.op === DIVIDE && lx) { return { op: DIVIDE, k: e.r, inner: e.l }; }
    return null;
  }

  function isTargetVar(n) { n = unwrap(n); return n.t === 'var' && n.name === alg.target; }

  /* everything done to the letter, in the order it was done (letter first) */
  function peel(n) {
    var chain = [];
    for (var guard = 0; guard < 20; guard++) {
      if (isTargetVar(n)) { return chain.reverse(); }
      var s = topStep(n);
      if (!s) { return null; }
      chain.push(s);
      n = s.inner;
    }
    return null;
  }

  /* ===================================================================
     3. RANDOM EQUATIONS
     =================================================================== */

  /* how a generated equation writes each operation onto x (k: a node) */
  function buildOp(node, op, k) {
    if (op === '+' || op === MINUS) { return mkBin(op, node, k); }
    if (op === TIMES) {
      return mkBin(TIMES, isAddSub(unwrap(k)) ? mkParen(unwrap(k)) : k,
        (node.t === 'var' || isFnAtom(node)) ? node : mkParen(node), true);
    }
    return mkBin(DIVIDE, isAddSub(node) ? mkParen(node) : node, k);
  }

  /* 1 step: any operation. 2 steps: one of + − and one of × ÷, in
     either order. 3 steps: the two kinds alternate. Every value along
     the way is a whole number, positive unless negatives are allowed. */
  function generate(steps, negOk) {
    for (var tries = 0; tries < 5000; tries++) {
      var kinds = steps === 1 ? [pick(['as', 'md'])]
        : steps === 2 ? (Math.random() < 0.5 ? ['as', 'md'] : ['md', 'as'])
        : (Math.random() < 0.5 ? ['md', 'as', 'md'] : ['as', 'md', 'as']);
      var x = negOk ? randInt(-15, 15) : randInt(1, 15);
      if (x === 0) { continue; }
      var node = mkVar('x'), val = rat(x), ok = true;
      for (var i = 0; i < kinds.length && ok; i++) {
        var op, k;
        if (kinds[i] === 'as') {
          op = pick(['+', MINUS]);
          k = randInt(1, 15);
        } else {
          op = pick([TIMES, DIVIDE]);
          k = randInt(2, 9);
          if (negOk && Math.random() < 0.25) { k = -k; }
        }
        val = opApply(op, val, rat(k));
        if (!isInt(val) || (!negOk && val.n <= 0) || Math.abs(val.n) > 150) { ok = false; }
        node = buildOp(node, op, mkNum(rat(k)));
      }
      if (ok) { return { x: rat(x), left: node, right: val }; }
    }
    return { x: rat(5), left: buildOp(buildOp(mkVar('x'), TIMES, mkNum(rat(3))), '+', mkNum(rat(4))), right: rat(19) };
  }

  /* With exponents: x² or x³, undone by a root. 1 step: the power alone
     (x² = 49). 2 steps: one more operation around it (3x² = 75). 3 steps: one
     inside it as well ((x + 2)² − 4 = 45). Every value is whole; x is positive
     under an even power. */
  function generatePow(steps, negOk) {
    for (var tries = 0; tries < 5000; tries++) {
      var e = pick([2, 2, 3]);
      var x = e === 2 ? randInt(1, 12) : randInt(negOk ? -5 : 1, 5);
      if (x === 0) { continue; }
      var node = mkVar('x'), val = rat(x), op, k;
      if (steps === 3) {
        op = pick(['+', MINUS]);
        k = randInt(1, 6);
        val = opApply(op, val, rat(k));
        node = mkBin(op, node, mkNum(rat(k)));
      }
      if ((e === 2 && val.n <= 0) || val.n === 0 || Math.abs(val.n) > (e === 2 ? 15 : 6)) { continue; }
      node = mkPow(steps === 3 ? mkParen(node) : node, e);
      val = powR(val, e);
      if (steps >= 2) {
        op = pick(['+', MINUS, TIMES]);
        k = op === TIMES ? randInt(2, 5) : randInt(1, 20);
        val = opApply(op, val, rat(k));
        node = buildOp(node, op, mkNum(rat(k)));
      }
      if (!isInt(val) || (!negOk && val.n <= 0) || Math.abs(val.n) > 2000) { continue; }
      return { x: rat(x), left: node, right: val };
    }
    return { x: rat(7), left: mkPow(mkVar('x'), 2), right: rat(49) };
  }

  /* Literal: a number equation with its numbers swapped for letters,
     a, b, c … in reading order (3x + 4 = 19 → ax + b = c). Each letter's
     hidden value is the number it replaced, so the scale still weighs it.
     mix: some numbers stay numbers (2x + a = b). */
  var LETTERS = ['a', 'b', 'c', 'd', 'm', 'n', 'p', 'q', 'r', 'k'];

  function letterize(g, mix) {
    var env = { x: g.x }, used = 0;
    function letter(v) {
      var nm = LETTERS[used++];
      env[nm] = v;
      return mkVar(nm);
    }
    function keep() { return mix && Math.random() < 0.4; }
    function walk(n) {
      switch (n.t) {
        case 'num': return keep() ? n : letter(n.v);
        case 'paren': return copyNode(n, { inner: walk(n.inner) });
        case 'pow': return copyNode(n, { base: walk(n.base) });
        case 'bin': return copyNode(n, { l: walk(n.l), r: walk(n.r) });
        default: return n;
      }
    }
    var left = walk(g.left);
    var right = (used && keep()) ? mkNum(g.right) : letter(g.right);
    return { left: tidyTree(left, true), right: right, env: env, target: 'x' };
  }

  /* real formulas; solve: the letters it makes sense to solve for */
  var FORMULAS = [
    { f: 'A=lw', solve: ['l', 'w'] },
    { f: 'P=2l+2w', solve: ['l', 'w'] },
    { f: 'P=2(l+w)', solve: ['l', 'w'] },
    { f: 'd=rt', solve: ['r', 't'] },
    { f: 'I=Prt', solve: ['P', 'r', 't'] },
    { f: 'V=lwh', solve: ['l', 'w', 'h'] },
    { f: 'y=mx+b', solve: ['x', 'b', 'm'] },
    { f: 'A=bh/2', solve: ['b', 'h'] },
    { f: 'v=u+at', solve: ['u', 'a', 't'] },
    { f: 'F=ma', solve: ['m', 'a'] },
    { f: 'ax+by=c', solve: ['x', 'y'] },
    { f: 'A=(a+b)h/2', solve: ['h', 'a'] },
    { f: 'E=mc^2', solve: ['m', 'c'] },
    { f: 'A=s^2', solve: ['s'] },
    { f: 'K=mv^2/2', solve: ['m', 'v'] },
    { f: 'C=5(F-32)/9', solve: ['F'] },
    { f: 'S=180(n-2)', solve: ['n'] }
  ];

  /* hidden values: different whole numbers from 2 up for every letter but
     one side's lone letter, which is worked out from the rest */
  function distinctValues(names) {
    var pool = [], env = {};
    for (var i = 2; i <= Math.max(9, names.length + 3); i++) { pool.push(i); }
    names.forEach(function (nm) {
      var j = randInt(0, pool.length - 1);
      env[nm] = rat(pool[j]);
      pool.splice(j, 1);
    });
    return env;
  }

  var lastFormula = -1;

  function generateFormula() {
    var i;
    do { i = randInt(0, FORMULAS.length - 1); } while (i === lastFormula && FORMULAS.length > 1);
    lastFormula = i;
    var F = FORMULAS[i], p = B.parseText(F.f, true);
    var L = p.tree, R = p.right;
    var subject = unwrap(L).t === 'var' ? L : R, other = subject === L ? R : L;
    var names = varsOf(other);
    for (var tries = 0; tries < 40; tries++) {
      var env = distinctValues(names);
      try {
        env[unwrap(subject).name] = evaluate(other, env);
        return { left: L, right: R, env: env, target: pick(F.solve) };
      } catch (e) { if (!(e instanceof MathError)) { throw e; } }
    }
    return null;
  }

  /* ===================================================================
     4. THE TOOL
     =================================================================== */

  var algLog = $('algLog');
  var xChip = $('xChip');
  var chainEl = $('chain');
  var combineBtn = $('algCombine');

  var scale = new B.Scale($('scaleBox'), $('scaleArea'));
  var pace = new B.Pace({ input: 'pace', output: 'paceOut', bar: 'paceBar', storeKey: 'mv-pace-equation-balance',
    /* the slowest pace: the button that started it becomes “Next step” */
    onGate: function (name) {
      [[$('algCheck'), 'Check the answer step by step', !!alg.checking], [$('algSimplify'), 'Simplify', !alg.checking]].forEach(function (b) {
        var on = !!name && b[2];
        b[0].textContent = on ? name : b[1];
        b[0].classList.toggle('is-waiting', on);
        if (on) { setOff(b[0], false); }
      });
    } });

  /* grayed out, but it keeps the keyboard focus */
  function setOff(btn, off) { btn.setAttribute('aria-disabled', off ? 'true' : 'false'); }

  /* the set-up folds away once the work starts */
  function foldSetup() { $('algSetup').open = false; }

  var xField = new B.KeyField($('xField'), {
    masked: true, maxLen: 3, placeholder: 'e.g. 5',
    onEnter: function () { algBuilder.el.focus(); },
    onChange: function () { algDirty(); }
  });

  var solveField = new B.KeyField($('solveField'), {
    letters: 'one', placeholder: 'x',
    onEnter: function () { algBuilder.el.focus(); },
    onChange: function () { algDirty(); }
  });

  var amtField = new B.KeyField($('amtField'), {
    maxLen: 4, placeholder: 'number',
    onEnter: function () { algApply(); }
  });

  function setAmtX(on) {
    amtField.suffix = on;
    amtField.render();
    $('amtX').setAttribute('aria-pressed', on ? 'true' : 'false');
  }

  var algBuilder = new B.Builder($('algBuilder'), {
    allowX: true,
    allowEq: true,
    placeholder: 'Build the equation',
    expBtn: document.querySelector('.keys[data-target="algBuilder"] .key-exp'),
    onChange: function () { algDirty(); },
    onEnter: function () { algPlace(); }
  });

  function balanced() { return cmpVal(ev(alg.left), ev(alg.right)) === 0; }

  function relOf(l, r) { return cmpVal(ev(l), ev(r)) === 0 ? '=' : '≠'; }

  /* the side x is alone on, or null */
  function aloneSide() {
    var t = alg.target;
    if (isTargetVar(alg.left) && !hasVar(alg.right, t)) { return 'L'; }
    if (isTargetVar(alg.right) && !hasVar(alg.left, t)) { return 'R'; }
    return null;
  }

  /* x alone on one side, and the other side as simple as it gets */
  function isSolved() {
    var s = aloneSide();
    if (!s) { return false; }
    var other = s === 'L' ? alg.right : alg.left;
    if (!alg.literal && !isNum(other)) { return false; }
    if (alg.literal && needsTidy(other)) { return false; }
    return balanced();
  }

  /* what x turned out to be (the other side, once solved) */
  function solution() { return aloneSide() === 'L' ? alg.right : alg.left; }

  function eqEntry() {
    return { type: 'eq', left: alg.left, right: alg.right, rel: relOf(alg.left, alg.right), solved: isSolved() };
  }

  function snapshot() { return { left: alg.left, right: alg.right, logLen: alg.log.length, env: alg.env, root: null }; }

  function stopCheck() {
    if (!alg.checking) { return; }
    pace.clear(alg.checking.timer);
    alg.checking = null;
    setOff($('algCheck'), false);
  }

  function algStopAll() { finishFnEval(); finishSimplify(); stopCheck(); endPicking(); alg.subView = null; alg.newMark = null; }

  function algCanAct() {
    if (alg.ready) { return true; }
    say('Set up an equation first: press New equation or Put it on the scale.');
    return false;
  }

  /* right: a tree. env: every letter's hidden value. target: the letter to find */
  function algSetEquation(left, right, env, target) {
    algStopAll();
    alg.env = env;
    alg.target = target || 'x';
    alg.origLeft = left;
    alg.origRight = right;
    alg.left = left;
    alg.right = right;
    alg.history = [];
    alg.solved = false;
    alg.revealed = false;
    alg.hinted = '';
    alg.ready = true;
    alg.log = [eqEntry()];
    $('algReveal').setAttribute('aria-pressed', 'false');
    amtField.set('');
    setAmtX(false);
    algRender(true);
    algAfterMove(null);
    refreshTargets();
  }

  /* typing a new equation takes the old one off the scale */
  function algDirty() {
    if (alg.source !== 'build') { return; }
    if (alg.ready) {
      algStopAll();
      alg.ready = false;
      alg.log = [];
      alg.history = [];
      alg.solved = false;
    }
    algRender();
    refreshTargets();
  }

  function algNew() {
    say('');
    var steps = parseInt(radioVal('algSteps'), 10);
    if (!alg.literal) {
      var g = ($('algPow').checked ? generatePow : generate)(steps, $('algNeg').checked);
      algSetEquation(g.left, mkNum(g.right), { x: g.x }, 'x');
      return;
    }
    var q = radioVal('litKind') === 'formula' ? generateFormula()
      : letterize(($('algPow').checked ? generatePow : generate)(steps, false), $('litMix').checked);
    if (!q) { say('That one didn’t work out. Press New equation again.'); return; }
    algSetEquation(q.left, q.right, q.env, q.target);
  }

  /* the value of t that makes L = R, when both sides are straight lines in t */
  function solveFor(L, R, t, env) {
    function f(v) { var e = Object.assign({}, env); e[t] = v; return sub(evaluate(L, e), evaluate(R, e)); }
    try {
      var f0 = f(rat(0)), a = sub(f(ONE), f0);
      if (a.n === 0) { return null; }
      var x = div(neg(f0), a);
      if (!eqR(f(rat(2)), add(f0, mul(a, rat(2)))) || f(x).n !== 0) { return null; }
      return x;
    } catch (e) {
      if (e instanceof MathError) { return null; }
      throw e;
    }
  }

  /* otherwise (x², x³ …): the whole number from −50 to 50 that makes L = R
     exactly, trying 1, 2, 3 … first, then 0 and the negatives */
  function searchFor(L, R, t, env) {
    for (var i = 1; i <= 101; i++) {
      var e = Object.assign({}, env);
      e[t] = rat(i <= 50 ? i : 50 - i);
      try {
        var l = evaluate(L, e), r = evaluate(R, e);
        if (!l.approx && !r.approx && eqR(l, r)) { return e[t]; }
      } catch (err) {
        if (!(err instanceof MathError)) { throw err; }
      }
    }
    return null;
  }

  function algPlace() {
    var p = algBuilder.parse(false);
    if (p.msg) { reject(algBuilder, p.msg); return; }
    if (alg.literal) { placeLiteral(p); return; }
    if (!hasVar(p.tree) && !(p.right && hasVar(p.right))) { reject(algBuilder, 'Put an x in it: use the x button.'); return; }
    var xv = xField.number(), X = xv === null ? null : rat(xv), right = p.right, worked = false;
    try {
      if (!right) {
        if (!X) { reject(xField, 'Type a value for x first (it stays hidden), or press = and type the right side too.'); xField.el.focus(); return; }
        right = mkNum(evaluate(p.tree, { x: X }));
      } else if (X) {
        if (cmpVal(evaluate(p.tree, { x: X }), evaluate(right, { x: X })) !== 0) {
          reject(algBuilder, 'With that value of x the two sides aren’t equal. Change x or the equation, or clear x to have it worked out.');
          return;
        }
      } else {
        X = solveFor(p.tree, right, 'x', {}) || searchFor(p.tree, right, 'x', {});
        if (!X) { reject(xField, 'x can’t be worked out from this equation. Type the value x should have.'); xField.el.focus(); return; }
        worked = true;
      }
    } catch (e) {
      if (e instanceof MathError) { reject(algBuilder, MATH_MESSAGES[e.code] + ' Try another value for x.'); return; }
      throw e;
    }
    foldSetup();
    say(worked ? 'x was worked out from your equation. It stays hidden until it’s found.' : '', 'info');
    xField.masked = true;
    xField.render();
    $('xFieldEye').setAttribute('aria-pressed', 'false');
    $('xFieldEye').textContent = 'Show';
    algSetEquation(p.tree, right, { x: X }, 'x');
  }

  /* a literal equation: both sides typed, a letter to solve for, and a
     hidden value for every letter so the scale can weigh it */
  function placeLiteral(p) {
    if (!p.right) { reject(algBuilder, 'Type the whole equation: press = and type the right side too.'); return; }
    var letters = varsOf(p.right, varsOf(p.tree));
    if (!letters.length) { reject(algBuilder, 'Put some letters in it: type them on the keyboard.'); return; }
    var t = solveField.value || (letters.indexOf('x') >= 0 ? 'x' : letters.length === 1 ? letters[0] : null);
    if (!t) { reject(solveField, 'Type the letter to solve for.'); solveField.el.focus(); return; }
    if (letters.indexOf(t) < 0) { reject(solveField, t + ' isn’t in the equation. Type a letter that is.'); solveField.el.focus(); return; }
    var others = letters.filter(function (nm) { return nm !== t; });
    for (var tries = 0; tries < 60; tries++) {
      var env = distinctValues(others);
      var X = solveFor(p.tree, p.right, t, env) || searchFor(p.tree, p.right, t, env);
      if (!X) { continue; }
      env[t] = X;
      try {
        if (cmpVal(evaluate(p.tree, env), evaluate(p.right, env)) !== 0) { continue; }
      } catch (e) {
        if (e instanceof MathError) { continue; }
        throw e;
      }
      foldSetup();
      say('Each letter got a hidden value, so the scale can weigh both sides.', 'info');
      algSetEquation(p.tree, p.right, env, t);
      return;
    }
    reject(algBuilder, t + ' can’t be worked out from this equation, so the scale can’t weigh it. Try solving for another letter.');
  }

  /* a move in the lines of work: '− 4 both sides', '− 4 left side only' */
  function sideText(side) { return side === 'both' ? ' both sides' : ' ' + side + ' side only'; }

  /* Apply: write the operation onto the chosen side(s) */
  function algApply() {
    if (!algCanAct()) { return; }
    algStopAll();
    foldSetup();
    var op = radioVal('algOp'), side = radioVal('algSide'), m, t = alg.target;
    if (op === 'root') {
      var kr = amtField.number();
      if (kr === null || /[a-zA-Z]/.test(amtField.value) || amtField.suffix) {
        reject(amtField, kr === null && !amtField.value ? 'Type which root first: 2 for a square root, 3 for a cube root.'
          : 'Which root to take is a plain number: 2 for a square root, 3 for a cube root.');
        amtField.el.focus();
        return;
      }
      algApplyFn(side, kr);
      return;
    }
    if (alg.literal) {
      m = amtField.mono();
      if (!m) { reject(amtField, 'Type the number or letters to use first (like 3, b or 2a).'); amtField.el.focus(); return; }
      if ((op === TIMES || op === DIVIDE) && m.vars[t]) {
        reject(amtField, 'Multiplying or dividing by ' + t + ' won’t get ' + t + ' alone. Use the other letters and numbers.');
        return;
      }
    } else {
      var kv = amtField.number(), isX = !!amtField.suffix;
      if (kv === null && isX) { kv = amtField.value === '-' ? -1 : 1; }
      if (kv === null) { reject(amtField, 'Type the number to use first.'); amtField.el.focus(); return; }
      if (isX && (op === TIMES || op === DIVIDE)) {
        reject(amtField, 'x terms can only be added or subtracted. Choose + or −, or turn x off.');
        return;
      }
      m = { c: rat(kv), vars: isX ? { x: 1 } : {} };
    }
    if (isLetterAmt(m) && m.c.n === 0) { reject(amtField, 'That term is 0, so it changes nothing. Try another number.'); return; }
    if (op === DIVIDE && m.c.n === 0) { reject(amtField, MATH_MESSAGES.zero); return; }
    if (op === TIMES && m.c.n === 0) { reject(amtField, 'Multiplying by 0 turns both sides into 0, and ' + t + ' disappears. Try another number.'); return; }

    var L = alg.left, R = alg.right, nl = L, nr = R;
    try {
      if (side !== 'right') { nl = showOp(L, op, m); }
      if (side !== 'left') { nr = showOp(R, op, m); }
      ev(nl);
      ev(nr);
    } catch (e) {
      if (e instanceof MathError) { reject(amtField, MATH_MESSAGES[e.code]); return; }
      throw e;
    }
    say('');
    var wasBalanced = balanced();
    alg.history.push(snapshot());
    alg.left = nl;
    alg.right = nr;
    alg.log.push({ type: 'move', html: '<b>' + op + ' ' + fmtAmt(m) + '</b>' + sideText(side), warn: side !== 'both' });
    alg.log.push(eqEntry());
    algRender(true);
    algAfterMove({ side: side, wasBalanced: wasBalanced, op: op, amt: m });
  }

  /* ---------- roots ----------
     Apply takes the root of the side(s). Where it undoes a power, the
     power goes straight away (√(x²) → x); a side that is just a number
     shows it written out (√49) for a while (2 × the pace), then its value,
     to the nearest thousandth if it isn't whole. */

  function rootName(k) {
    return k === 2 ? 'square root' : k === 3 ? 'cube root' : k + 'th root';
  }

  function fnSign(k) {
    return k === 2 ? '√' : k === 3 ? '∛' : '<sup>' + k + '</sup>√';
  }

  function fnSide(S, k) {
    var w = mkRoot(k, S);
    return tidyTree(undoPow(w) || w, true);
  }

  /* the x that makes base^k = number when the base is the positive (sign 1) or
     the negative (sign −1) root; null when it can't be worked out here */
  function rootTimes(r, sign) {
    var inL = hasVar(r.left), xs = unwrap(inL ? r.left : r.right), ns = inL ? r.right : r.left;
    if (hasVar(ns) || xs.t !== 'pow' || xs.e !== r.k) { return null; }
    var v = evaluate(ns);
    if (v.n <= 0) { return null; }
    v = B.rootR(v, r.k);
    if (isTargetVar(xs.base)) { return sign < 0 ? minus(v) : v; }
    return v.approx ? null : solveFor(xs.base, mkNum(sign < 0 ? minus(v) : v), 'x', {});
  }

  function minus(v) { var m = neg(v); if (v.approx) { m.approx = true; } return m; }

  /* does this x fit the original equation? */
  function fits(x) { return cmpVal(evaluate(alg.origLeft, { x: x }), evaluate(alg.origRight, { x: x })) === 0; }

  function algApplyFn(side, k) {
    if (k < 2 || k > 9) { reject(amtField, 'Take a root from 2 to 9: 2 is a square root, 3 a cube root.'); return; }
    var L = alg.left, R = alg.right, nl = L, nr = R, wasBalanced = balanced(), snap = snapshot();
    if (k % 2 === 0 && side === 'both' && !alg.literal && wasBalanced) {
      snap.root = { k: k, left: L, right: R };
      /* x was typed as the negative one (x = −7 in x² = 49). The root on the
         scale is the positive one, so from here on the scale holds that x. */
      var up = rootTimes(snap.root, 1);
      if (up && fits(up)) { alg.env = { x: up }; }
    }
    try {
      if (side !== 'right') { nl = fnSide(L, k); }
      if (side !== 'left') { nr = fnSide(R, k); }
      ev(nl);
      ev(nr);
    } catch (e) {
      alg.env = snap.env;
      if (e instanceof MathError) { reject(amtField, MATH_MESSAGES[e.code]); return; }
      throw e;
    }
    say('');
    alg.history.push(snap);
    alg.left = nl;
    alg.right = nr;
    alg.log.push({ type: 'move', html: '<b>' + fnSign(k) + '</b>' + sideText(side), root: k % 2 === 0, warn: side !== 'both' });
    alg.log.push(eqEntry());
    algRender(true);
    algAfterMove({ side: side, wasBalanced: wasBalanced });
    startFnEval();
  }

  /* roots of a plain number (no letters inside), outermost first */
  function fnNums(tree) {
    var out = [];
    (function walk(n) {
      if (n.t === 'root' && !hasVar(n.arg)) { out.push(n); return; }
      kidsOf(n).forEach(walk);
    })(tree);
    return out;
  }

  function startFnEval() {
    var list = fnNums(alg.left).concat(fnNums(alg.right));
    if (!list.length) { return; }
    alg.fnEval = { timer: pace.wait(finishFnEval, 2, 'Next step') };
    if (balanced()) {
      var ctx = pctx();
      setBanner('<span class="b-tag">Work it out</span> ' + list.map(function (n) { return render(n, ctx); }).join(' <span class="b-small">and</span> ') +
        ' <span class="b-small">is next</span>', 'step');
    }
  }

  /* the number side(s) of the root: written out → its value */
  function evalFns(tree, side, labels, marks) {
    var ctx = pctx();
    fnNums(tree).forEach(function (n) {
      var v = evaluate(n), approx = !!v.approx;
      if (approx) { v = round3(v); }
      var repl = mkNum(v);
      labels.push(render(n, ctx) + '<span class="m-op">' + (approx ? '≈' : '=') + '</span>' + numHtml(v));
      marks.push({ side: side, id: repl.id });
      tree = replaceNode(tree, n, repl);
    });
    return tidyTree(tree, true);
  }

  function finishFnEval() {
    var f = alg.fnEval;
    if (!f) { return; }
    pace.clear(f.timer);
    alg.fnEval = null;
    var labels = [], marks = [];
    try {
      alg.left = evalFns(alg.left, 'L', labels, marks);
      alg.right = evalFns(alg.right, 'R', labels, marks);
    } catch (e) {
      if (e instanceof MathError) { say(MATH_MESSAGES[e.code]); return; }
      throw e;
    }
    var label = labels.join(' <span class="b-small">·</span> ');
    alg.newMark = marks;
    alg.log.push({ type: 'move', html: label });
    alg.log.push(eqEntry());
    algRender(true);
    algAfterMove({ side: 'fneval', wasBalanced: true, label: label });
  }

  /* ---------- Simplify: mark, pause, tidy, pause, … (paced by the timer) ---------- */

  /* one stage = a list of tidy-ups per side: everything that cancels, all
     at once (each pair numbered for its own color), or else the first
     other tidy-up on each side */
  function tidyStage() {
    var L = findAllCancels(alg.left), R = findAllCancels(alg.right);
    if (L.length || R.length) {
      var k = 0;
      L.concat(R).forEach(function (r) { r.pair = k; k += r.groups ? r.groups.length : 1; });
      return { L: L, R: R };
    }
    var l = findTidy(alg.left), r = findTidy(alg.right);
    return (l || r) ? { L: l ? [l] : [], R: r ? [r] : [] } : null;
  }

  /* outer tidy-ups come first in the list; an inner one is found again by
     id in the changed side and its rule run again there */
  function applySide(tree, items) {
    items.forEach(function (it) {
      var node = findById(tree, it.target.id);
      var fresh = node && (it.rule ? it.rule(node) : it);
      if (!fresh) { return; }
      tree = replaceNode(tree, node, fresh.repl);
      it.newId = fresh.newId;
    });
    return tidyTree(tree, true);
  }

  function applyStage(st) {
    if (st.L.length) { alg.left = applySide(alg.left, st.L); }
    if (st.R.length) { alg.right = applySide(alg.right, st.R); }
  }

  function pairCls(r, k) { return r.pair == null ? r.cls : r.cls + ' pair-' + ((r.pair + k) % 6); }

  function stageLabel(items) {
    return items.map(function (r) {
      if (r.pair == null) { return r.label; }
      var ls = r.labels || [r.label];
      return ls.map(function (l, g) {
        return '<span class="pair-tag ' + pairCls(r, g) + '">' + l + '</span>';
      }).join(' <span class="b-small">·</span> ');
    }).join(' <span class="b-small">·</span> ');
  }

  function algSimplify() {
    if (!algCanAct()) { return; }
    if (pace.release() || alg.simp) { return; }
    algStopAll();
    foldSetup();
    var st = tidyStage();
    if (!st) {
      alg.left = clearPending(alg.left);
      alg.right = clearPending(alg.right);
      algRender();
      say('Nothing is left to simplify.', 'info');
      return;
    }
    say('');
    alg.history.push(snapshot());
    alg.simp = { stage: st, phase: 'mark', timer: null, count: 0 };
    setOff($('algSimplify'), true);
    simpShow();
  }

  function simpShow() {
    var s = alg.simp, st = s.stage, marking = s.phase === 'mark';
    algRender(!marking);
    var parts = [];
    if (st.L.length) { parts.push('<span class="b-small">Left:</span> ' + stageLabel(st.L)); }
    if (st.R.length) { parts.push('<span class="b-small">Right:</span> ' + stageLabel(st.R)); }
    setBanner('<span class="b-tag">Simplify</span> ' + parts.join(' <span class="b-small">·</span> '), 'step');
    setOff($('algSimplify'), true);
    s.timer = pace.wait(simpStep, marking ? 1 : 0.667, 'Next step');
  }

  function simpStep() {
    var s = alg.simp;
    if (s.phase === 'mark') {
      applyStage(s.stage);
      s.count++;
      s.phase = 'new';
      simpShow();
      return;
    }
    var st = s.count < 60 ? tidyStage() : null;
    if (!st) { simpDone(); return; }
    s.stage = st;
    s.phase = 'mark';
    simpShow();
  }

  /* once Simplify has run, what it couldn't tidy is simply part of the
     equation now ((c − b) ÷ a), so it is no longer marked as waiting */
  function clearPending(n) {
    var c = null;
    switch (n.t) {
      case 'paren': c = { inner: clearPending(n.inner) }; break;
      case 'pow': c = { base: clearPending(n.base) }; break;
      case 'epow': c = { base: clearPending(n.base), ex: clearPending(n.ex) }; break;
      case 'root': c = { arg: clearPending(n.arg) }; break;
      case 'bin': c = { l: clearPending(n.l), r: clearPending(n.r) }; break;
      default: return n;
    }
    var same = !n.opHl;
    for (var k in c) { if (c[k] !== n[k]) { same = false; } }
    if (same) { return n; }
    c.opHl = false;
    return copyNode(n, c);
  }

  function simpDone() {
    pace.clear(alg.simp.timer);
    alg.simp = null;
    alg.left = clearPending(alg.left);
    alg.right = clearPending(alg.right);
    setOff($('algSimplify'), false);
    alg.log.push({ type: 'move', html: '<b>Simplify</b>' });
    alg.log.push(eqEntry());
    algRender(true);
    algAfterMove({ side: 'simplify', wasBalanced: true });
  }

  /* skip to the end (anything else pressed part way through) */
  function finishSimplify() {
    var s = alg.simp;
    if (!s) { return; }
    pace.clear(s.timer);
    if (s.phase === 'mark') { applyStage(s.stage); }
    for (var guard = 0, st; guard < 60 && (st = tidyStage()); guard++) { applyStage(st); }
    simpDone();
  }

  /* ---------- Combine like terms: press, pick terms on the scale, press again ---------- */

  function endPicking() {
    alg.picking = null;
    combineBtn.setAttribute('aria-pressed', 'false');
    combineBtn.textContent = 'Combine like terms';
    $('algCombineCancel').hidden = true;
    $('scaleBox').classList.remove('is-picking');
  }

  function pickLabel() {
    var n = alg.picking.ids.length;
    combineBtn.textContent = n ? 'Combine ' + n + ' term' + (n > 1 ? 's' : '') : 'Pick the terms…';
  }

  function cancelPicking() {
    endPicking();
    say('');
    algRender();
    algAfterMove({ side: 'none', wasBalanced: true });
  }

  function algCombine() {
    if (!algCanAct()) { return; }
    foldSetup();
    var p = alg.picking;
    if (!p) {
      algStopAll();
      say('');
      alg.picking = { side: null, chain: null, kind: null, ids: [] };
      combineBtn.setAttribute('aria-pressed', 'true');
      pickLabel();
      $('algCombineCancel').hidden = false;
      $('scaleBox').classList.add('is-picking');
      setBanner('<span class="b-tag">Combine like terms</span> Click the terms.' +
        small(alg.literal ? 'Same letters go together, numbers with numbers.' : 'x terms go with x terms, numbers with numbers.'), 'step');
      algRender();
      return;
    }
    if (p.ids.length < 2) { say('Click at least two like terms on the scale, then press this again.', 'info'); return; }

    var tree = p.side === 'L' ? alg.left : alg.right;
    var sumNode = findById(tree, p.chain), list = sumTerms(sumNode), idx = [];
    list.forEach(function (e, i) { if (p.ids.indexOf(e.node.id) >= 0) { idx.push(i); } });
    var res = combineTerms(sumNode, list, idx, p.kind);
    var side = p.side;
    endPicking();
    say('');
    alg.history.push(snapshot());
    var nt = tidyTree(replaceNode(tree, sumNode, res.repl), true);
    if (side === 'L') { alg.left = nt; } else { alg.right = nt; }
    alg.newMark = res.newId ? { side: side, id: res.newId } : null;
    alg.log.push({ type: 'move', html: '<b>Combine</b> ' + res.label });
    alg.log.push(eqEntry());
    algRender(true);
    algAfterMove({ side: 'combine', wasBalanced: true, label: res.label });
  }

  /* a click on a term on the scale while picking */
  function algPick(side, id, chainId) {
    var p = alg.picking, tree = side === 'L' ? alg.left : alg.right;
    var sumNode = findById(tree, chainId);
    if (!sumNode || !isAddSub(sumNode)) { return; }
    var e = sumTerms(sumNode).filter(function (t) { return t.node.id === id; })[0];
    var kind = e ? termKind(e.node) : null;
    if (!kind) {
      say(alg.literal ? 'Only numbers and letter terms (like 3x or 2ab) can be combined.' : 'Only numbers and x terms (like 3x) can be combined.');
      return;
    }
    var at = p.ids.indexOf(id);
    if (at >= 0) {
      p.ids.splice(at, 1);
      say('');
    } else {
      if (p.ids.length && (p.side !== side || p.chain !== chainId)) {
        say('Like terms are combined on the same side of the scale, inside the same sum. That one starts a new pick.', 'info');
        p.ids = [];
      } else if (p.ids.length && p.kind !== kind) {
        say('That’s ' + kindName(kind) + ', and the terms picked so far are each ' + kindName(p.kind) +
          '. Like terms have exactly the same letters (numbers go with numbers).');
        return;
      } else {
        say('');
      }
      p.side = side;
      p.chain = chainId;
      p.kind = kind;
      p.ids.push(id);
    }
    pickLabel();
    algRender();
  }

  ['L', 'R'].forEach(function (side) {
    $('card' + side).addEventListener('click', function (e) {
      if (!alg.picking) { return; }
      var t = e.target.closest('[data-term]');
      if (t) { algPick(side, parseInt(t.getAttribute('data-term'), 10), parseInt(t.getAttribute('data-chain'), 10)); }
    });
  });

  function small(s) { return ' <span class="b-small">' + s + '</span>'; }

  /* after an even root (x² = 49 → x = 7): the other x that fits the original
     equation, or null */
  function otherRoot() {
    for (var i = alg.history.length - 1; i >= 0; i--) {
      var r = alg.history[i].root;
      if (r) { return rootTimes(r, -1); }
    }
    return null;
  }

  /* 'This scale holds x = 7. −7 works too: (−7)² = 49.' */
  function solvedHtml(ctx) {
    var xs = tv() + '<span class="m-op">=</span>' + render(solution(), ctx);
    var o = alg.literal ? null : otherRoot();
    if (!o) {
      return xs + small(alg.target + ' is alone and the scale is level.' +
        (alg.literal && alg.log.some(function (e) { return e.root; }) ? ' The scale shows the positive root.' : ''));
    }
    var n = numHtml(o.approx ? round3(o) : o), check = '';
    if (!o.approx && fits(o)) { check = ': ' + render(putIn(alg.origLeft, o), ctx) + '<span class="m-op">=</span>' + render(putIn(alg.origRight, o), ctx); }
    return 'This scale holds ' + xs + '. ' + n + ' works too' + check + '.';
  }

  /* a number written in for x, with ( ) only where they are needed */
  function putIn(tree, v) {
    var n;
    while ((n = walkFind(tree, function (m) { return m.t === 'var' && m.name === 'x' ? m : null; }))) { tree = replaceNode(tree, n, mkNum(v)); }
    return tree;
  }

  /* how far a one-sided + or − moved that side: '4 less'. (Not for × ÷ √ or
     an x term: the difference would give x away.) */
  function changeText(move) {
    if (!move.amt || !(move.op === '+' || move.op === MINUS) || isLetterAmt(move.amt)) { return null; }
    var d = move.op === '+' ? move.amt.c : neg(move.amt.c);
    return numHtml(d.n < 0 ? neg(d) : d) + (d.n < 0 ? ' less' : ' more');
  }

  /* narrate the move on the banner */
  function algAfterMove(move) {
    var ctx = pctx();
    var eq = render(alg.left, ctx) + '<span class="m-op">' + relOf(alg.left, alg.right) + '</span>' + render(alg.right, ctx);
    var tidy = tidyStage() ? 'Press Simplify to tidy up.' : '';
    alg.solved = isSolved();
    if (alg.solved) {
      setBanner(solvedHtml(ctx), 'success');
    } else if (!move) {
      setBanner('Find ' + tv() + '.' + small('Undo what was done to ' + alg.target + ', and keep the scale level.'));
    } else if (!balanced()) {
      if ((move.side === 'left' || move.side === 'right') && move.wasBalanced) {
        var other = move.side === 'left' ? 'right' : 'left', ch = changeText(move);
        setBanner('Tipped. ' + (ch ? 'The ' + move.side + ' side is now ' + ch + '.' : 'Only the ' + move.side + ' side changed.') +
          small('Do the same to the ' + other + ' side, or take the move back.'), 'warn');
      } else {
        setBanner('Still tipped.' + small('One side has had something done to it that the other has not.'), 'warn');
      }
    } else if (!move.wasBalanced) {
      setBanner('Level again: the same move on both sides.' + small(tidy), 'success');
    } else if (move.side === 'both') {
      setBanner('Still level: the same move on both sides.' + small(tidy));
    } else {
      setBanner(eq + small(move.side === 'fneval' ? tidy : ''));
    }
    algRender();
    if (alg.solved && (document.activeElement === document.body || !B.isShown(document.activeElement))) { $('algCheck').focus({ preventScroll: true }); }
  }

  /* the term with the letter being solved for in a side (2x in 2x + 3,
     cx in cx + d), sign included, as { c, vars } */
  function targetTermOf(tree) {
    var list = termsOf(unwrap(tree));
    for (var i = 0; i < list.length; i++) {
      var m = hasVar(list[i].node, alg.target) && mono(list[i].node);
      if (m) { return { c: list[i].op === MINUS ? neg(m.c) : m.c, vars: m.vars }; }
    }
    return null;
  }

  /* two terms with the same letters in one sum */
  function hasLikeTerms(tree) {
    return !!walkFind(tree, function (n) {
      if (!isAddSub(n)) { return false; }
      var seen = {};
      return sumTerms(n).some(function (e) {
        var k = termKind(e.node);
        if (!k || k === 'num') { return false; }
        if (seen[k]) { return true; }
        seen[k] = true;
        return false;
      });
    });
  }

  /* put a move in the controls */
  function setUpMove(op, m) {
    setRadio('algOp', op);
    opChanged();
    setRadio('algSide', 'both');
    if (alg.literal || op === 'root') {
      amtField.set(op === 'root' ? String(m.c.n) : amtFieldText(m));
    } else {
      amtField.set(String(m.c.n));
      setAmtX(isLetterAmt(m));
    }
  }

  function algHint() {
    if (!algCanAct()) { return; }
    algStopAll();
    var t = alg.target;
    if (!balanced()) {
      say('The scale is tipped. Do the same move to the other side, or take the move back.', 'info');
      return;
    }
    if (isSolved()) { say(t + ' is already alone. You’re done!', 'info'); return; }
    foldSetup();
    if (tidyStage()) { say('First press Simplify.', 'info'); return; }
    if (hasLikeTerms(alg.left) || hasLikeTerms(alg.right)) {
      say('One side has like terms. Press Combine like terms, click them, then press it again.', 'info');
      return;
    }
    /* first press: the question to ask the class. Second press: the move */
    var now = alg.left.id + ':' + alg.right.id, first = alg.hinted !== now;
    alg.hinted = now;
    var op, m = null, why;
    var lx = hasVar(alg.left, t), rx = hasVar(alg.right, t);
    if (lx && rx) {
      var c = targetTermOf(alg.right), cl = targetTermOf(alg.left);
      if (c && cl && monoKey(c) !== monoKey(cl)) {
        say(t + ' is on both sides with different letters in front of it (' + textOf(amtNode(cl)) + ' and ' + textOf(amtNode(c)) +
          '). Getting ' + t + ' alone would mean factoring it out, like ' + t + '(a − c), which isn’t one of these moves.', 'info');
        return;
      }
      if (!c || !cl) {
        say(t + ' is on both sides here in a way these moves can’t untangle.', 'info');
        return;
      }
      if (first) { say('Which side do you want ' + t + ' on? Press Hint again for the move.', 'info'); return; }
      op = c.c.n > 0 ? MINUS : '+';
      m = { c: c.c.n > 0 ? c.c : neg(c.c), vars: c.vars };
      why = t + ' is on both sides. Move it off the right: ' + op + ' ' + textOf(amtNode(m)) + ' on both sides.';
    } else {
      var xs = lx ? alg.left : alg.right, e = unwrap(xs), s = topStep(xs);
      if (first && (s || (e.t === 'pow' && hasVar(e.base, t)))) {
        say('What was done to ' + t + ' last? Press Hint again for the move.', 'info');
        return;
      }
      if (s) {
        op = INVERSE[s.op];
        m = mono(s.k, true);
        var kt = textOf(s.k);
        why = 'The last thing done to ' + t + ' was ' + s.op + ' ' + kt + '. Undo it with ' + op + ' ' + kt + ' on both sides.';
      } else if (e.t === 'bin' && e.op === MINUS && !hasVar(e.l, t)) {
        op = MINUS;
        m = mono(e.l, true);
        var lt = textOf(e.l);
        why = 'Here ' + t + ' is being taken away from ' + lt + '. Subtract ' + lt +
          ' from both sides first, then divide by −1.';
      } else if (e.t === 'pow' && hasVar(e.base, t) && e.e >= 2 && e.e <= 9) {
        op = 'root';
        m = { c: rat(e.e), vars: {} };
        why = 'The last thing done to ' + t + ' was the power ' + e.e + '. Undo it with the ' + rootName(e.e) + ' of both sides.';
      } else if (e.t === 'root' && hasVar(e.arg, t)) {
        say('That root doesn’t undo anything yet. Take back the move: undo the + − × ÷ around the power first, then take the root that matches the power.', 'info');
        return;
      } else if (countVar(xs, t) > 1) {
        say(t + ' shows up more than once, in a way Combine like terms can’t reach.', 'info');
        return;
      } else {
        say('This one needs more than these moves to undo.', 'info');
        return;
      }
    }
    if (m && isInt(m.c) && (alg.literal || !isLetterAmt(m) || (letterNames(m.vars).join() === 'x' && m.vars.x === 1))) {
      setUpMove(op, m);
      why += ' It’s set up. Press Apply.';
    }
    say(why, 'info');
  }

  function algUndo() {
    algStopAll();
    var h = alg.history.pop();
    if (!h) { say('There is no move to take back.', 'info'); return; }
    say('');
    alg.left = h.left;
    alg.right = h.right;
    alg.env = h.env;
    alg.log.length = h.logLen;
    algRender(true);
    algAfterMove(alg.history.length ? { side: 'undo', wasBalanced: true } : null);
  }

  function algRestart() {
    if (!alg.ready) { return; }
    say('');
    algSetEquation(alg.origLeft, alg.origRight, alg.env, alg.target);
  }

  /* what goes in for the letter: its value (Solve for x), or what it was
     found to be (a literal equation) — a fresh copy each time */
  function putTarget(nm) {
    if (nm !== alg.target) { return null; }
    return alg.literal ? cloneTree(solution()) : mkNum(alg.env[nm]);
  }

  function targetHtml() {
    return alg.literal ? render(solution(), pctx()) : numHtml(alg.env[alg.target]);
  }

  /* toggle: the original equation with x replaced by its value, or back */
  function algPlug() {
    if (!alg.solved) { return; }
    if (alg.subView) {
      algStopAll();
      algRender(true);
      algAfterMove({ side: 'both', wasBalanced: true });
      return;
    }
    var xs = targetHtml();
    algStopAll();
    say('');
    var ids = [];
    alg.subView = { left: substitute(alg.origLeft, putTarget, ids), right: substitute(alg.origRight, putTarget, ids), ids: ids };
    algRender(true);
    setBanner('The original equation, with ' + (ids.length > 1 ? 'each' : 'the') + ' ' + tv() + ' replaced by ' + xs +
      small('Still level.'), 'success');
  }

  /* ---------- Check: put x back in and work out both sides, left then
     right, step by step. A literal equation first puts in what x was
     found to be, then every letter's hidden value. ---------- */

  function hlOf(ids, cls) { var h = {}; ids.forEach(function (id) { h[id] = cls; }); return h; }

  function algCheck() {
    if (!alg.solved) { return; }
    if (pace.release() || (alg.checking && !alg.checking.done)) { return; }
    var xs = tv() + '<span class="m-op">=</span>' + targetHtml();
    algStopAll();
    say('');
    var frames = [], subIds = [];
    var L = substitute(alg.origLeft, putTarget, subIds), R = substitute(alg.origRight, putTarget, subIds);
    frames.push({ L: L, R: R, lhl: hlOf(subIds, 'm-sub'), rhl: hlOf(subIds, 'm-sub'), wait: 1.5,
      banner: '<span class="b-tag">Check</span> Put ' + xs + ' back into the original equation.' });
    if (alg.literal) {
      var valIds = [], env = alg.env;
      L = substitute(L, function (nm) { return env[nm] ? mkNum(env[nm]) : null; }, valIds);
      R = substitute(R, function (nm) { return env[nm] ? mkNum(env[nm]) : null; }, valIds);
      var names = varsOf(alg.origRight, varsOf(alg.origLeft)).filter(function (nm) { return nm !== alg.target; });
      frames.push({ L: L, R: R, lhl: hlOf(valIds, 'm-sub is-val'), rhl: hlOf(valIds, 'm-sub is-val'), wait: 1.5,
        banner: '<span class="b-tag">Check</span> Give each letter its hidden value: ' +
          names.map(function (nm) { return B.varHtml(nm, alg.target) + '<span class="m-op">=</span>' + numHtml(env[nm]); }).join(', ') });
    }
    var c, sl, sr;
    try {
      sl = buildSteps(L); sr = buildSteps(R);
      c = { frames: frames, idx: 0, timer: null, done: false, value: evaluate(L) };
    } catch (e) {
      if (e instanceof MathError) { say(MATH_MESSAGES[e.code]); return; }
      throw e;
    }
    /* the first step is marked on the last setup frame */
    var nL = sl.length, n = nL + sr.length, last = frames[frames.length - 1];
    if (nL) { last.lhl[sl[0].node.id] = 'm-next'; } else if (n) { last.rhl[sr[0].node.id] = 'm-next'; }
    for (var i = 1; i <= n; i++) {
      var li = Math.min(i, nL), ri = Math.max(0, i - nL), s = i <= nL ? sl[i - 1] : sr[i - nL - 1];
      var f = { L: li === 0 ? L : sl[li - 1].after, R: ri === 0 ? R : sr[ri - 1].after, lhl: {}, rhl: {},
        flashL: i <= nL, flashR: i > nL, wait: i < n ? 1.2 : 2 };
      if (i <= nL) { f.lhl[s.newId] = 'm-new'; } else { f.rhl[s.newId] = 'm-new'; }
      if (i < nL) { f.lhl[sl[i].node.id] = 'm-next'; } else if (i < n) { f.rhl[sr[i - nL].node.id] = 'm-next'; }
      f.banner = i < n
        ? '<span class="b-tag">Check ' + i + ' of ' + n + '</span> ' + s.verb + ': ' +
          render(s.node, pctx()) + '<span class="m-op">=</span>' + numHtml(s.value)
        : '✓ ' + numHtml(c.value) + '<span class="m-op">=</span>' + numHtml(c.value) +
          ' <span class="b-small">It balances, so</span> ' + xs + ' <span class="b-small">is right.</span>';
      f.kind = i < n ? 'step' : 'success';
      frames.push(f);
    }
    if (!n) { last.wait = 2; }
    c.xs = xs;
    alg.checking = c;
    setOff($('algCheck'), true);
    checkRender();
    (function tick() {
      if (alg.checking !== c) { return; }
      var w = c.frames[c.idx].wait;
      if (c.idx < c.frames.length - 1) {
        c.timer = pace.wait(function () { c.idx++; checkRender(); tick(); }, w, 'Next step');
        if (!pace.manual) { setOff($('algCheck'), true); }
      } else {
        c.timer = pace.wait(function () { c.done = true; checkRender(); setOff($('algCheck'), false); }, w);
      }
    })();
  }

  function checkRender() {
    var c = alg.checking;
    if (c.done) {
      var ctx = pctx();
      scale.setSide('L', render(alg.origLeft, ctx), '', false, true);
      scale.setSide('R', render(alg.origRight, ctx), '', false, true);
      setBanner(render(alg.origLeft, ctx) + '<span class="m-op">=</span>' + render(alg.origRight, ctx) +
        ' <span class="b-small">is true when</span> ' + c.xs, 'success');
    } else {
      var f = c.frames[c.idx], lctx = pctx(), rctx = pctx();
      lctx.hl = f.lhl; rctx.hl = f.rhl;
      scale.setSide('L', render(f.L, lctx), '', false, !!f.flashL);
      scale.setSide('R', render(f.R, rctx), '', false, !!f.flashR);
      setBanner(f.banner, f.kind || 'step');
    }
    scale.setBalance(c.value, c.value);
  }

  /* the forward chain (how x was built) above the backward one (how it was undone) */
  function chainHtml() {
    var t = alg.target;
    if (hasVar(alg.origRight, t)) { return ''; }
    var ch = peel(alg.origLeft);
    if (!ch || !ch.length) { return ''; }
    var cols = 1 + 2 * ch.length, i;
    var row1 = '<span class="chain-label">Built</span>', row2 = '<span class="chain-label">Undone</span>';
    var built = [], undone = [], ctx = pctx();
    if (!alg.literal) {
      if (!isNum(alg.origRight) || ch.some(function (s) { return !isNum(s.k); })) { return ''; }
      var vals = [alg.env.x];
      try {
        ch.forEach(function (s) { vals.push(opApply(s.op, vals[vals.length - 1], valOf(s.k))); });
      } catch (e) { return ''; }
      built = vals.map(function (v) { return numHtml(v); });
      undone = built;
    } else {
      var node = mkVar(t), u = alg.origRight, bt = [node], ut = [];
      ch.forEach(function (s) { node = tidyTree(buildOp(node, s.op, s.k), true); bt.push(node); });
      ut[ch.length] = u;
      for (i = ch.length - 1; i >= 0; i--) { u = undoOne(u, INVERSE[ch[i].op], ch[i].k); ut[i] = u; }
      built = bt.map(function (n) { return render(n, ctx); });
      undone = ut.map(function (n) { return render(n, ctx); });
    }
    for (i = 0; i <= ch.length; i++) {
      row1 += i === 0 ? '<span class="chain-val is-x">' + (alg.literal ? built[0] : tv() + ' = ' + built[0]) + '</span>'
        : '<span class="chain-val">' + built[i] + '</span>';
      row2 += i === 0 ? '<span class="chain-val is-x">' + tv() + ' = ' + undone[0] + '</span>'
        : '<span class="chain-val">' + undone[i] + '</span>';
      if (i < ch.length) {
        row1 += '<span class="chain-arrow">' + ch[i].op + ' ' + render(ch[i].k, ctx) + '</span>';
        row2 += '<span class="chain-arrow is-back">' + INVERSE[ch[i].op] + ' ' + render(ch[i].k, ctx) + '</span>';
      }
    }
    return '<div class="chain-grid" style="grid-template-columns: auto repeat(' + cols + ', auto)">' + row1 + row2 + '</div>' +
      '<p class="chain-note">' + (alg.literal ? 'Each column is the same amount, built up and undone. ' : '') +
      'Same ' + (alg.literal ? 'amounts' : 'numbers') + ', opposite operations, opposite order: the last thing done to ' + t +
      ' is the first thing undone.</p>';
  }

  /* one undo, written the tidy way: (c − b) ÷ a, ab, c − b */
  function undoOne(u, op, k) {
    var r;
    if (op === '+' || op === MINUS) { r = mkBin(op, u, k); }
    else if (op === TIMES) {
      var mu = mono(u, true), mk = mono(k, true), pm;
      if (mu && mk) { pm = monoMul(mk, mu); r = monoNode(pm.c, pm.vars); }
      else if (mk) { r = coefNode(mk, u); }
      else { r = mkBin(TIMES, mkParen(unwrap(k)), mkParen(unwrap(u)), true); }
    } else {
      var q = divOut(u, k);
      r = q ? q.repl : divBy(u, k);
    }
    return tidyTree(r, true);
  }

  function algLogHtml() {
    var ctx = pctx(), h = '';
    alg.log.forEach(function (e) {
      if (e.type === 'eq') {
        h += '<li class="w-eq' + (e.rel !== '=' ? ' is-off' : '') + (e.solved ? ' is-solved' : '') + '">' +
          render(e.left, ctx) + '<span class="m-op">' + e.rel + '</span>' + render(e.right, ctx) + '</li>';
      } else {
        h += '<li class="w-move' + (e.warn ? ' is-warn' : '') + '">' + e.html + '</li>';
      }
    });
    algLog.innerHTML = h;
    B.fitLines(algLog);
  }

  /* highlights for one side of the scale: operations waiting for
     Simplify, what Simplify is about to tidy, terms being picked */
  function sideCtx(side) {
    var ctx = pctx(), s = alg.simp, items = (s && s.stage[side]) || [];
    ctx.pending = true;
    ctx.terms = {};
    ctx.marks = {};
    items.forEach(function (r) {
      if (s.phase !== 'mark') {
        if (r.newId) { ctx.hl[r.newId] = 'm-new'; }
        return;
      }
      var cls = pairCls(r, 0);
      (r.nodes || []).forEach(function (id) { ctx.hl[id] = cls; });
      (r.terms || []).forEach(function (id) { ctx.terms[id] = cls; });
      (r.ops || []).forEach(function (o) { ctx.marks[o.id] = { side: o.side, cls: cls }; });
      (r.groups || []).forEach(function (g, gi) {
        g.forEach(function (id) { ctx.terms[id] = pairCls(r, gi); });
      });
    });
    if (alg.picking && alg.picking.side === side) {
      alg.picking.ids.forEach(function (id) { ctx.terms[id] = 'm-picked'; });
    }
    [].concat(alg.newMark || []).forEach(function (m) {
      if (m.side === side) { ctx.hl[m.id] = 'm-new'; }
    });
    return ctx;
  }

  /* the x chip (x = ?), and in a literal equation the hidden values on Peek */
  function chipRender() {
    var known = alg.solved || alg.revealed;
    xChip.hidden = false;
    $('xChipVar').textContent = alg.target;
    $('scaleBox').style.setProperty('--sub-tag', '"' + alg.target + '"');
    xChip.classList.toggle('is-known', alg.solved);
    var vals = $('xVals');
    if (!alg.ready) {
      $('xChipVal').textContent = '?';
      xChip.classList.remove('is-known');
      vals.hidden = true;
      return;
    }
    if (alg.literal) {
      $('xChipVal').innerHTML = alg.solved ? render(solution(), pctx()) : '?';
      var names = varsOf(alg.origRight, varsOf(alg.origLeft)).filter(function (nm) { return nm !== alg.target; });
      names.push(alg.target);
      vals.innerHTML = names.map(function (nm) {
        return B.varHtml(nm, alg.target) + ' = ' + numHtml(alg.env[nm]);
      }).join('<span class="x-vals__sep">·</span>');
      vals.hidden = !alg.revealed;
    } else {
      $('xChipVal').innerHTML = known ? numHtml(alg.env.x) : '?';
      vals.hidden = true;
    }
  }

  /* under the scale: the moves, or (once x is alone) the two ways to check it */
  function showMoves() {
    var done = alg.ready && alg.solved;
    $('movesRow').hidden = done;
    $('tidyRow').hidden = done;
    $('solvedRow').hidden = !done;
    setOff($('algUndo'), !alg.history.length);
    setOff($('algRestart'), !alg.history.length);
  }

  function algRender(flash) {
    if (alg.checking) { checkRender(); }

    if (!alg.ready) {
      var building = alg.source === 'build' && algBuilder.items.length;
      scale.setSide('L', building ? algBuilder.html() : '?', '', !building);
      scale.setSide('R', '?', '', true);
      scale.setBalance(building ? 'some' : null, null);
      setBanner(alg.source === 'build'
        ? 'Build the equation, then press Put it on the scale.' : 'Press New equation.');
      chipRender();
      chainEl.hidden = true;
      showMoves();
      algLogHtml();
      return;
    }

    if (alg.subView && !alg.checking) {
      /* the original equation, with each x replaced by (its value) */
      var sctx = pctx();
      alg.subView.ids.forEach(function (id) { sctx.hl[id] = 'm-sub'; });
      var v = ev(alg.origLeft);
      scale.setSide('L', render(alg.subView.left, sctx), '', false, flash);
      scale.setSide('R', render(alg.subView.right, sctx), '', false, flash);
      scale.setBalance(v, v);
    } else if (!alg.checking) {
      scale.setSide('L', render(alg.left, sideCtx('L')), '', false, flash);
      scale.setSide('R', render(alg.right, sideCtx('R')), '', false, flash);
      scale.setBalance(ev(alg.left), ev(alg.right));
    }

    chipRender();
    var ch = alg.solved ? chainHtml() : '';
    chainEl.innerHTML = ch;
    chainEl.hidden = !ch;
    showMoves();
    if (alg.solved) {
      var plug = $('algPlug');
      plug.setAttribute('aria-pressed', alg.subView ? 'true' : 'false');
      plug.innerHTML = alg.subView ? 'Back to ' + tv() + ' = ' + targetHtml()
        : 'Show the original with ' + tv() + ' = ' + targetHtml();
    }
    algLogHtml();
    requestAnimationFrame(function () { scale.resize(); });
  }

  $('algNew').addEventListener('click', algNew);
  $('algPlace').addEventListener('click', algPlace);
  $('algApply').addEventListener('click', algApply);
  $('algSimplify').addEventListener('click', algSimplify);
  $('algCombine').addEventListener('click', algCombine);
  $('algCombineCancel').addEventListener('click', cancelPicking);
  $('algHint').addEventListener('click', algHint);
  $('algUndo').addEventListener('click', algUndo);
  $('algRestart').addEventListener('click', algRestart);
  $('algCheck').addEventListener('click', algCheck);
  $('algPlug').addEventListener('click', algPlug);

  $('amtX').addEventListener('click', function () {
    setAmtX(!amtField.suffix);
    if (amtField.suffix && !/^[+−]$/.test(radioVal('algOp'))) { setRadio('algOp', MINUS); opChanged(); }
  });

  /* √: the number is which root, with quick picks for the common ones.
     × ÷ √ don't go with x terms (Solve for x). */
  var fnRow = $('fnRow');

  function opChanged() {
    var op = radioVal('algOp'), fn = op === 'root', was = fnRow.getAttribute('data-op');
    if (amtField.suffix && !/^[+−]$/.test(op)) { setAmtX(false); }
    fnRow.hidden = !fn;
    fnRow.setAttribute('data-op', fn ? op : '');
    amtField.placeholder = fn ? 'root' : alg.literal ? '3, b, 2a' : 'number';
    if (fn) {
      if (was !== op) { amtField.set('2'); }
    } else if (was) {
      amtField.set('');
    }
    amtField.render();
  }

  document.querySelectorAll('input[name="algOp"]').forEach(function (r) {
    r.addEventListener('change', opChanged);
  });

  fnRow.addEventListener('click', function (e) {
    var b = e.target.closest('[data-fn-k]');
    if (b) { amtField.set(b.getAttribute('data-fn-k')); }
  });

  $('algReveal').addEventListener('click', function () {
    alg.revealed = !alg.revealed;
    this.setAttribute('aria-pressed', alg.revealed ? 'true' : 'false');
    algRender();
  });

  $('xFieldEye').addEventListener('click', function () {
    xField.masked = !xField.masked;
    xField.render();
    this.setAttribute('aria-pressed', xField.masked ? 'false' : 'true');
    this.textContent = xField.masked ? 'Show' : 'Hide';
  });

  function sourceChanged() {
    $('algRandom').hidden = alg.source !== 'random';
    $('algBuild').hidden = alg.source !== 'build';
    $('algNew').hidden = alg.source !== 'random';
  }

  document.querySelectorAll('input[name="algSource"]').forEach(function (r) {
    r.addEventListener('change', function () {
      alg.source = radioVal('algSource');
      sourceChanged();
      if (!alg.ready) { algRender(); }
      refreshTargets();
    });
  });

  /* controls that belong to one tab (data-tab), and the random options
     that only go with letters, not formulas (data-kind) */
  function updateVisibility() {
    var cur = alg.literal ? 'lit' : 'x', formula = alg.literal && radioVal('litKind') === 'formula';
    document.querySelectorAll('[data-tab], [data-kind]').forEach(function (el) {
      var tab = el.getAttribute('data-tab'), kind = el.getAttribute('data-kind');
      el.hidden = (!!tab && tab !== cur) || (kind === 'letters' && formula) || (kind === 'formula' && !formula);
    });
  }

  document.querySelectorAll('input[name="litKind"]').forEach(function (r) {
    r.addEventListener('change', updateVisibility);
  });

  document.querySelectorAll('input[name="algDiv"]').forEach(function (r) {
    r.addEventListener('change', function () {
      states.x.frac = states.lit.frac = radioVal('algDiv') === 'frac';
      if (alg.ready || alg.source === 'build') { algRender(); }
    });
  });

  /* ===================================================================
     5. TABS, KEYBOARD, START-UP
     =================================================================== */

  /* where typed keys go: the focused field, or the obvious one */
  function currentTarget() {
    var a = document.activeElement;
    if (a && a.__ebField && B.isShown(a)) { return a.__ebField; }
    if (alg.source === 'build' && !alg.ready) {
      return (alg.literal || xField.value !== '') ? algBuilder : xField;
    }
    return amtField;
  }

  var refreshTargets = B.installInput({
    fields: function () { return [algBuilder, xField, solveField, amtField]; },
    target: currentTarget,
    onEscape: function () {
      if (!alg.picking) { return false; }
      cancelPicking();
      return true;
    }
  });

  /* each tab keeps what was typed in it */
  function saveInputs(s) {
    s.inputs = {
      items: algBuilder.items.slice(), pos: algBuilder.pos, amt: amtField.value, amtX: !!amtField.suffix,
      x: xField.value, solve: solveField.value
    };
  }

  function restoreInputs(s) {
    var i = s.inputs || { items: [], pos: 0, amt: '', amtX: false, x: '', solve: '' };
    algBuilder.items = i.items.slice();
    algBuilder.pos = i.pos;
    algBuilder.expOpen = false;
    algBuilder.render();
    amtField.set(i.amt);
    setAmtX(i.amtX && !s.literal);
    xField.set(i.x);
    solveField.set(i.solve);
  }

  /* show the controls that belong to this tab */
  function applyTabUI() {
    var lit = alg.literal;
    updateVisibility();
    algBuilder.letters = lit;
    algBuilder.placeholder = lit ? 'Type the equation (letters on the keyboard)' : 'Build the equation';
    amtField.letters = lit;
    amtField.maxLen = lit ? 3 : 4;
    $('algReveal').textContent = lit ? 'Peek at the values' : 'Peek at x';
    $('algReveal').setAttribute('aria-pressed', alg.revealed ? 'true' : 'false');
    $('panel-alg').setAttribute('aria-labelledby', lit ? 'tab-lit' : 'tab-x');
    setRadio('algSource', alg.source);
    sourceChanged();
    opChanged();
  }

  var tabs = document.querySelectorAll('.eb-tab');

  function setMode(m) {
    if (m === mode) { return; }
    var hadSub = !!alg.subView;
    algStopAll();
    if (hadSub) { algAfterMove({ side: 'both', wasBalanced: true }); }   /* restore the solved banner */
    saveInputs(alg);
    mode = m;
    alg = states[m];
    tabs.forEach(function (t) {
      var on = t.getAttribute('data-mode') === m;
      t.setAttribute('aria-selected', on ? 'true' : 'false');
      t.tabIndex = on ? 0 : -1;
    });
    restoreInputs(alg);
    applyTabUI();
    say('');
    if (!alg.everShown) {
      alg.everShown = true;
      algNew();
    } else {
      algRender();
      B.showBanner(alg.banner.html, alg.banner.kind);
    }
    requestAnimationFrame(function () { scale.resize(); });
    refreshTargets();
  }

  window.addEventListener('resize', function () { B.fitLines(algLog); });

  tabs.forEach(function (t, i) {
    t.addEventListener('click', function () { setMode(t.getAttribute('data-mode')); });
    t.addEventListener('keydown', function (e) {
      if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') { return; }
      e.preventDefault();
      var next = tabs[(i + (e.key === 'ArrowRight' ? 1 : tabs.length - 1)) % tabs.length];
      next.focus();
      setMode(next.getAttribute('data-mode'));
    });
  });

  /* ---------- start ---------- */
  applyTabUI();
  alg.everShown = true;
  algNew();
  scale.angle = scale.target;
  scale.place();
  refreshTargets();
})();
