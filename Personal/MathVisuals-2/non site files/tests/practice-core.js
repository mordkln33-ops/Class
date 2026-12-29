/* The shared practice core, with a small made-up subject (adding) and no browser.
   node practice-core.js            everything
   node practice-core.js codes,sets any part of the names below */
'use strict';
const path = require('path'), fs = require('fs');
const FILE = path.resolve(__dirname, '../../MathVisuals.online/assets/js/tools/practice-core.js'), C = require(FILE);

/* a subject: a + b, with a choice of how big the numbers are */
const FIELDS = [{ key: 'size', options: ['small', 'big'] }, { key: 'kinds', flags: ['plus', 'twice'] }, { key: 'count', options: [5, 10, 20] }, { key: 'seed', max: 1000 }];
const codes = C.codec('A', FIELDS, { old: 'B' }), BASE = { size: 'big', kinds: ['plus', 'twice'], count: 10, seed: 1 };
const ask = (a, b, kind) => ({ sig: [kind, a, b].join(), kind, choices: [{ text: String(a + b), ok: true }, { text: String(a + b + 1), ok: false }], steps: [{}, {}, {}], hints: ['one', 'two'] });
const maker = (s, kind) => (r) => { const top = s.size === 'small' ? 1 : 40, a = r.int(1, top); return ask(a, kind === 'twice' ? a : r.int(1, s.size === 'small' ? 3 : top), kind); };
const subject = {
  key: (s) => codes.encode(s), like: (q, r, s) => maker(s, q.kind)(r),
  build: (s) => C.buildSet(Array.from({ length: s.count }, (_, i) => maker(s, s.kinds[i % s.kinds.length])), codes.encode(s), { repeats: s.repeats }),
};
const open = (o = {}) => { const x = C.session(subject); x.open({ ...BASE, ...o }); return x; }, sigs = (x) => x.items.map((q) => q.sig);

const JOBS = {
  subject: (t) => {
    const text = fs.readFileSync(FILE, 'utf8'); t.is('no word of any one subject in the file', text.match(/\b(sin|cos|tan|sine|cosine|tangent|trig\w*|triangles?|hypotenuse|circles?|radians?|slope)\b/gi), null); t.is('and nothing of the page', text.match(/\b(document|window|Math\.random|localStorage|fetch|Date)\b/g), null);
  },
  random: (t) => {
    const two = (k) => { const r = C.random(k); return Array.from({ length: 50 }, () => r.next()); }; t.is('the same key, the same numbers', two('a'), two('a')); t.ok('another key, other numbers', two('a').join() !== two('b').join()); const r = C.random('range'), l = Array.from({ length: 3000 }, () => r.int(2, 5)); t.is('int reaches both ends', [...new Set(l)].sort(), [2, 3, 4, 5]); const m = [1, 2, 3, 4]; t.is('shuffle keeps everything', [r.shuffle(m).sort(), m], [[1, 2, 3, 4], [1, 2, 3, 4]]);
    const saw = [0, 0, 0]; for (let i = 0; i < 3000; i++) saw[r.pick([0, 1, 2])]++; t.ok('pick is even', saw.every((n) => n > 850 && n < 1150), saw);
  },
  sets: (t) => {
    for (let seed = 0; seed < 60; seed++) { const a = open({ seed }), b = open({ seed }); t.is('the same settings and seed, the same set', a.items, b.items); t.is('nothing twice', new Set(sigs(a)).size, 10); t.is('every kind is in it', new Set(a.items.map((q) => q.kind)).size, 2); }
    /* a pool of 3 asked for 10: it ends, and it says so */
    const few = open({ size: 'small', kinds: ['plus'] }); t.is('a pool of 3 gives 3, and 7 are missing', [few.items.length, few.missing], [3, 7]); const again = open({ size: 'small', kinds: ['plus'], repeats: true }); t.is('with repeats it is full', [again.items.length, again.missing], [10, 0]); t.is('and starts with the same three', sigs(again).slice(0, 3), sigs(few)); t.ok('never the same twice in a row', sigs(again).every((s, i) => s !== sigs(again)[i - 1]), sigs(again));
    const one = open({ size: 'small', kinds: ['twice'], repeats: true }); t.is('a pool of 1, repeated', [one.items.length, new Set(sigs(one)).size], [10, 1]); const none = C.buildSet([() => null, () => null], 'k', { repeats: true }); t.is('a pool of 0 is an empty set', [none.items.length, none.missing], [0, 2]);
  },
  choices: (t) => {
    const q = (o) => ({ sig: 'q1', steps: [{}], ...o }), ch = (...l) => l.map((x, i) => ({ text: x, ok: i === 0 })), bad = (o) => C.fault(q(o)); t.is('a sound question', bad({ choices: ch('1', '2') }), '');
    t.ok('nothing right', /0 choices/.test(bad({ choices: ch('1', '2').map((c) => ({ ...c, ok: false })) }))); t.ok('two right', /2 choices/.test(bad({ choices: ch('1', '2').map((c) => ({ ...c, ok: true })) }))); for (const [a, b] of [['1', '1'], ['[[1|2]]', '[[2|4]]'], ['[[1|2]]', '0.5'], ['3', '3.0'], ['2 ft', '2.0 ft'], ['{red:5}', '5']]) t.ok(`${a} and ${b} are the same answer`, /two choices are equal/.test(bad({ choices: ch(a, b) })), bad({ choices: ch(a, b) })); for (const [a, b] of [['2 ft', '2 m'], ['−3', '3'], ['Yes', 'No'], ['[[a|b]]', '[[b|a]]']]) t.is(`${a} and ${b} are not`, bad({ choices: ch(a, b) }), '');
    t.ok('the same name twice', /equal/.test(bad({ choices: [{ text: 'a', ok: true, id: 'n' }, { text: 'b', id: 'n' }] }))); t.ok('a wrong choice that typing would mark right', /would be marked right/.test(bad({ choices: ch('0.67', '0.7'), number: { value: 2 / 3, dp: 1 } }))); t.ok('no steps', /steps/.test(C.fault({ sig: 'x', steps: [], choices: ch('1', '2') }))); t.is('a name, or else the text', [C.idOf({ text: 'AB', id: 'x' }), C.idOf({ text: 'AB' }), C.idOf({ text: { on: 'y', off: 'z' } })], ['x', 'AB', 'y']);
    /* a set never uses one, and names it */
    let n = 0; const set = C.buildSet([() => (n++ % 2 ? { sig: 'good', steps: [{}], choices: ch('1', '2') } : { sig: 'half,3,6', steps: [{}], choices: ch('[[1|2]]', '[[3|6]]') })], 'k'); t.is('the good one is used', set.items.map((x) => x.sig), ['good']); t.is('the other is named, with the reason', set.faults, ['half,3,6: two choices are equal: 1/2 and 3/6']);
  },
  codes: (t) => {
    const r = C.random('codes'); for (let i = 0; i < 300; i++) { const v = { size: r.pick(['small', 'big']), kinds: r.pick([['plus'], ['twice'], ['plus', 'twice']]), count: r.pick([5, 10, 20]), seed: r.int(0, 999), ...(r.chance(0.3) ? { repeats: true } : {}) }, code = codes.encode(v); t.is('there and back', codes.open(code).values && { ...codes.open(code).values }, Object.fromEntries(['seed', 'count', 'kinds', 'size', 'repeats'].filter((k) => k in v).map((k) => [k, v[k]]))); t.is('however it is typed', codes.open(' ' + code.toLowerCase().replace(/-/g, ' ').replace(/0/g, 'o').replace(/1/g, 'l')), codes.open(code)); }
    const good = codes.encode(BASE), other = C.codec('Q', FIELDS).encode(BASE), older = C.codec('B', FIELDS).encode(BASE), wrong = good.slice(0, 2) + (good[2] === '7' ? '8' : '7') + good.slice(3), say = [' ', wrong, other, older].map((x) => codes.open(x)); t.is('four bad codes', say.map((x) => x.why), ['empty', 'typo', 'tool', 'old']); t.is('four messages', new Set(say.map((x) => x.say)).size, 4); t.ok('none of them opens anything', say.every((x) => !x.values));
    for (const x of ['A', 'hello', '0000-0000', '🙂', good.slice(0, -1), good + good]) t.ok('not a code: ' + x, !codes.open(x).values, codes.open(x)); let threw = ''; try { codes.encode({ ...BASE, count: 7 }); } catch (e) { threw = e.message; } t.is('settings that don’t exist are refused', threw, 'No code for count = 7');
  },
  /* Next step, Back, Show answer, Hint, Undo, Start over, in every order: the set never changes and Undo is exact */
  session: (t) => {
    const r = C.random('walk'), acts = ['step', 'back', 'reveal', 'hint', 'undo', 'again', 'another', 'right', 'wrong', 'next', 'prev']; for (let w = 0; w < 60; w++) {
      const x = open({ seed: w }), first = sigs(x), log = [], snap = () => JSON.stringify([x.at, x.aside, x.question.sig, x.work]); for (let i = 0; i < 40; i++) {
        const a = r.pick(acts), was = snap(); let did; log.push(a); if (a === 'next' || a === 'prev') x.go(x.at + (a === 'next' ? 1 : -1)); else if (a === 'right' || a === 'wrong') { did = x.answer({ ok: a === 'right' }); } else did = x[a]();
        if (did && a !== 'undo') { x.undo(); if (snap() !== was) { t.is(`Undo after ${a} puts everything back`, snap(), was); break; } if (a === 'right' || a === 'wrong') x.answer({ ok: a === 'right' }); else x[a](); }
        const k = x.work; if (sigs(x).join() !== first.join() || k.steps < 0 || k.steps > 3 || k.hints > 2) { t.ok('the set and the counts hold', false, log); break; } t.ok('the set and the counts hold', true); } }
    const x = open(); t.ok('a hint', x.hint() && x.work.hints === 1); x.hint(); x.hint(); t.is('after the last one, the first again', x.work.hints, 1); x.go(3); x.step(); x.step(); x.go(0); x.go(3); t.is('what was shown is still shown', x.work.steps, 2); x.step(); t.is('no fourth step', [x.step(), x.reveal()], [false, false]); x.again(); t.is('Start over', [x.at, x.items.length, x.tally().open], [0, 10, 10]); x.undo(); t.is('and back', [x.at, x.work.steps], [3, 3]);
  },
  /* a half-made answer: every press of it can be taken back, and it is no try */
  draft: (t) => { const x = open(); x.draft([1]); x.draft([1, 2]); x.hint(); t.is('three presses', [x.work.draft, x.work.hints, x.work.tries.length], [[1, 2], 1, 0]); x.undo(); x.undo(); t.is('two taken back', [x.work.draft, x.work.hints], [[1], 0]); x.go(1); t.is('one for each question', x.work.draft, undefined); x.go(0); x.again(); t.is('Start over', x.work.draft, undefined); },
  /* no two tools share the letter their set codes begin with, the examples included */
  letters: (t) => { const root = path.resolve(__dirname, '../..'), dirs = ['MathVisuals.online/assets/js/tools', 'non site files/practice-examples'], all = dirs.flatMap((d) => fs.readdirSync(path.join(root, d)).filter((f) => /\.js$/.test(f)).flatMap((f) => [...fs.readFileSync(path.join(root, d, f), 'utf8').matchAll(/\.codec\('(.)'[^;]*?(?:old: '([^']*)')?[^;]*;/g)].map((m) => [f, m[1] + (m[2] || '')]))), used = all.map((x) => x[1]).join(''); t.ok('found them', all.length >= 3, all); t.is('each letter once', new Set(used).size, used.length); t.ok('none that looks like a number', !/[ILOU]/.test(used), used); },
  /* an extra question stands beside the set */
  another: (t) => {
    const x = open(), set = sigs(x); x.go(3); x.step(); const q4 = x.question.sig; t.ok('one more', x.another()); t.is('beside question 4', [x.at, x.aside, x.items.length, x.work.steps], [3, true, 10, 0]); t.ok('the same kind, not from the set', x.question.kind === x.items[3].kind && !set.includes(x.question.sig)); const e1 = x.question.sig; x.step(); x.another(); t.ok('a second one, different', ![...set, e1].includes(x.question.sig)); t.is('nothing in the set moved', sigs(x), set); x.go(3); t.is('question 4 is as it was', [x.question.sig, x.aside, x.work.steps], [q4, false, 1]); t.is('the code is the same', codes.encode(x.spec), codes.encode(BASE));
    const y = open(); for (const at of [3, 3, 7]) { y.go(at); y.another(); } const z = open(); for (const at of [3, 3, 7]) { z.go(at); z.another(); } t.is('the same presses give the same extras', y.question, z.question); const few = open({ size: 'small', kinds: ['plus'] }); t.is('none left', [few.another(), few.aside], [false, false]);
  },
  /* each question once, by how it was first solved */
  tally: (t) => {
    const x = open(), right = { ok: true }, wrong = { ok: false }; x.answer(right); x.go(1); x.hint(); x.answer(right); x.go(2); x.answer(wrong); x.answer(wrong); x.answer(wrong); x.answer(right); x.go(3); x.reveal(); x.go(4); x.step(); x.back(); x.answer(right); x.go(5); x.reveal(); x.back(); x.answer(right); x.go(6); x.answer(wrong); x.go(7); x.answer(right); x.reveal(); t.is('counted', x.tally(), { independent: 2, assisted: 3, revealed: 2, open: 3 }); x.go(8); x.another(); x.answer(right); t.is('an extra question isn’t counted', x.tally().independent, 2); x.again(); t.is('Start over', x.tally().open, 10);
  },
  /* two tools, or two copies, side by side */
  apart: (t) => { const a = open(), b = open({ seed: 2 }), was = sigs(b); a.step(); a.hint(); a.go(5); a.another(); t.is('the other one is untouched', [b.at, b.work.steps, b.canUndo, sigs(b)], [0, 0, false, was]); const m = C.math({ aloud: { sq: 'square' } }), plain = C.math(); t.is('words of one subject stay in it', [m.speech('sq 3'), plain.speech('sq 3'), C.speech('sq 3')], ['square 3', 'sq 3', 'sq 3']); },
  rounding: (t) => {
    for (const [v, dp, want] of [[6.95, 1, 7], [6.949, 1, 6.9], [6.949999, 1, 6.9], [1.005, 2, 1.01], [2.675, 2, 2.68], [0.5, 0, 1], [1.5, 0, 2], [2.5, 0, 3], [-2.5, 0, -3], [-0.25, 1, -0.3], [-0.04, 1, 0], [99.95, 1, 100], [0, 1, 0]]) t.ok(`${v} to ${dp} places is ${want}`, Object.is(C.roundTo(v, dp), want), C.roundTo(v, dp));
    const seven = { value: 6.95, dp: 1 }, c = (x, w = seven) => C.checkNumber(w, x); for (const x of ['7.0', '7', '7.00', ' 7.0 ', 'x = 7.0', '≈ 7.0']) t.ok('7.0 as “' + x + '”', c(x).ok, c(x)); t.is('6.95 still has to be rounded', [c('6.95').ok, c('6.95').form], [false, true]); t.ok('6.9 is wrong', !c('6.9').ok); const six = { value: 6.949, dp: 1 }; t.is('6.949 lands on the other side', [c('6.9', six).ok, c('7.0', six).ok], [true, false]); const full = { ...seven, places: true }; t.is('7.0 has to be 7.0 when places count', ['7.0', '7', '7.00', '−7.0'].map((x) => [c(x, full).ok, !!c(x, full).form]), [[true, false], [false, true], [false, true], [false, false]]); t.ok('and it says how', /one digit after the decimal point/.test(c('7', full).say) && !/7/.test(c('7', full).say), c('7', full)); t.is('a whole number', ['7', '7.0'].map((x) => c(x, { value: 6.95, dp: 0, places: true }).ok), [true, false]); const neg = { value: -4.26, dp: 1 }; for (const x of ['-4.3', '−4.3', '–4.3']) t.ok('minus as ' + x, c(x, neg).ok, c(x, neg)); t.ok('4.3 isn’t −4.3', !c('4.3', neg).ok); t.ok('commas', c('1,250', { value: 1250, dp: 0 }).ok);
  },
  fractions: (t) => {
    const f = { value: 3 / 5, exact: true }, low = { ...f, lowest: true }, c = (x, w = f) => C.checkNumber(w, x); for (const x of ['3/5', '6/10', '9 / 15', '0.6']) t.ok(x + ' is 3/5', c(x).ok); t.ok('5/3 isn’t', !c('5/3').ok && !c('5/3').empty); t.ok('3/5 in lowest terms', c('3/5', low).ok); for (const x of ['6/10', '30/50']) t.ok(x + ': simplify', c(x, low).form && /simplify/.test(c(x, low).say), c(x, low)); t.ok('0.6: write it as a fraction', c('0.6', low).form && /as a fraction/.test(c('0.6', low).say), c('0.6', low));
    const mix = { value: 1.5, exact: true, lowest: true }; t.is('1 1/2, 3/2, 1 2/4, 6/4', ['1 1/2', '3/2', '1 2/4', '6/4'].map((x) => c(x, mix).ok), [true, true, false, false]); t.is('a whole number', ['2', '2/1', '4/2'].map((x) => c(x, { value: 2, exact: true, lowest: true }).ok), [true, false, false]); const neg = { value: -1 / 4, exact: true }; t.ok('−1/4', c('-1/4', neg).ok && c('−1/4', neg).ok && !c('1/4', neg).ok);
    for (const x of ['', '   ', '3/0', '0/0', 'abc', '1/2/3', '3/', '/5', '3//5', '--1/2', '<b>']) t.ok('not counted: “' + x + '”', c(x).empty === true && c(x).say, c(x)); t.ok('the example is never the answer', !/3\/5/.test(c('abc').say) && /3\/5/.test(c('abc', { value: 1 / 2, exact: true }).say), c('abc').say); t.ok('nor for a number', !/7\.5/.test(c('abc', { value: 7.5, dp: 1, sample: '7.5' }).say), c('abc', { value: 7.5, dp: 1, sample: '7.5' }).say);
  },
};

const only = process.argv[2]; let failed = 0, checks = 0;
for (const [name, go] of Object.entries(JOBS)) {
  if (only && !only.split(',').some((o) => name.includes(o))) continue; const bad = {}; let n = 0;
  const t = { ok: (what, pass, got) => { n++; if (!pass) (bad[what] = bad[what] || { times: 0, got }).times++; }, is: (what, got, want) => t.ok(what + ', want ' + JSON.stringify(want), JSON.stringify(got) === JSON.stringify(want), got) };
  try { go(t); } catch (e) { t.ok('ran to the end', false, String(e.stack).slice(0, 500)); } checks += n; failed += Object.keys(bad).length;
  console.log(`${name}: ${n} checks${Object.entries(bad).map(([k, v]) => `\n   FAILED ${v.times} × ${k.slice(0, 300)} → ${String(JSON.stringify(v.got)).slice(0, 400)}`).join('')}`);
}
console.log(`${checks} checks, ${failed} kinds of failure`); process.exitCode = failed ? 1 : 0;
