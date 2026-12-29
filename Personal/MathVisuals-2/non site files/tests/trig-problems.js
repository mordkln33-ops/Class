/* Trig practice: the questions themselves. No browser, so it takes seconds.
   node trig-problems.js            everything
   node trig-problems.js sweep,codes any part of the names at the bottom
   node trig-problems.js save       after a change to the questions that you meant: records them again (see golden)

   The sweep solves every question again from nothing but the words and numbers a student sees, with its own
   trigonometry, and compares. It never looks at the model the question was made from. */
'use strict';
const path = require('path'), fs = require('fs'), crypto = require('crypto');
const SITE = path.resolve(__dirname, '../../MathVisuals.online/assets/js/tools');
const C = require(path.join(SITE, 'practice-core.js')), P = require(path.join(SITE, 'trig-problems.js'));
const SEEDS = 120, D = Math.PI / 180;

const lab = () => { const bad = {}; let checks = 0; const t = { ok: (what, pass, got) => { checks++; if (!pass) { const b = bad[what] = bad[what] || { times: 0, got }; b.times++; } }, is: (what, got, want) => t.ok(what + ', want ' + JSON.stringify(want), JSON.stringify(got) === JSON.stringify(want), got), near: (what, got, want, d = 1e-9) => t.ok(what + ', want ' + want, Math.abs(got - want) <= d, got), out: () => ({ checks, bad }) }; return t; };
const S = (o) => ({ ...P.DEFAULTS, ...o }), W = P.math.words;
const flat = (x, names = true) => (x && typeof x === 'object' ? (names ? x.on : x.off) : x);
/* every word a student can see before anything is revealed */
const whole = (q) => [q.story, flat(q.ask)].filter(Boolean).join(' ');
const seen = (q, names) => W([q.story || '', flat(q.ask, names), flat(q.note, names) || '', P.describe(q.fig), ...Object.values(q.fig.labels), ...q.fig.angles.map((a) => a.text)].join(' | '));

/* round half up on the decimal text, a different way from the site's */
const rnd = (v, dp) => { const [a, b = ''] = v.toFixed(9).split('.'); const n = BigInt(a + b), k = 10n ** BigInt(9 - dp); return Number((n + k / 2n) / k) / 10 ** dp; };
const NUM = /^\d+(\.\d+)?$/;
const dist = (p, q) => Math.hypot(p[0] - q[0], p[1] - q[1]);
const angleAt = (v, p, q) => { const a = Math.atan2(p[1] - v[1], p[0] - v[0]), b = Math.atan2(q[1] - v[1], q[0] - v[0]); let d = Math.abs(a - b); if (d > Math.PI) d = 2 * Math.PI - d; return d / D; };

/** The drawing is a real picture of the printed numbers: every labeled side and angle, to scale. */
function drawn(t, q, tag) {
  const { pts, labels, angles } = q.fig, unit = (s) => parseFloat(s), k = [];
  for (const [side, text] of Object.entries(labels)) if (/^\d/.test(text)) k.push(dist(pts[side[0]], pts[side[1]]) / unit(text));
  k.forEach((x) => t.ok(tag + ': sides are drawn to scale', Math.abs(x / k[0] - 1) < 1e-9, [q.sig, k]));
  t.ok(tag + ': lengths are the printed ones', k.every((x) => Math.abs(x - 1) < 1e-9), [q.sig, k]);
  if (pts.C && q.fig.right.includes('CAB')) t.ok(tag + ': C is a right angle', Math.abs(angleAt(pts.C, pts.A, pts.B) - 90) < 1e-9, q.sig);
  for (const a of angles) { if (!/^\d/.test(a.text)) continue; const ends = a.arms || ['A', 'B', 'C'].filter((x) => x !== a.at); t.ok(tag + ': angles are the printed ones', Math.abs(angleAt(pts[a.at], pts[ends[0]], pts[ends[1]]) - unit(a.text)) < 1e-9, [q.sig, a.text]); }
  const all = Object.values(pts).flat(); t.ok(tag + ': no broken points', all.every(Number.isFinite), q.sig);
}

/** From the marked angle, the part a side plays: by its letters only. */
const roleOf = (side, at) => (!side.includes('C') ? 'hyp' : side.includes(at) ? 'adj' : 'opp');
const USES = { sin: ['opp', 'hyp'], cos: ['adj', 'hyp'], tan: ['opp', 'adj'] };
const fnFor = (a, b) => Object.keys(USES).find((f) => USES[f].includes(a) && USES[f].includes(b));

/** Right triangle, one angle, one side, x on another side. */
function solveSide(q) {
  const a = q.fig.angles[0], th = parseFloat(a.text) * D, L = Object.entries(q.fig.labels), g = L.find(([, x]) => /^\d/.test(x)), x = L.find(([, v]) => v === 'x');
  const len = parseFloat(g[1]), rg = roleOf(g[0], a.at), rx = roleOf(x[0], a.at), hyp = rg === 'hyp' ? len : rg === 'opp' ? len / Math.sin(th) : len / Math.cos(th);
  return { v: rx === 'hyp' ? hyp : rx === 'opp' ? hyp * Math.sin(th) : hyp * Math.cos(th), fn: fnFor(rg, rx), place: USES[fnFor(rg, rx)][0] === rx ? 'top' : 'bottom' };
}
function solveAngle(q) {
  const at = q.fig.angles[0].at, [a, b] = Object.entries(q.fig.labels).map(([s, x]) => [roleOf(s, at), parseFloat(x)]), m = Object.fromEntries([a, b]);
  return { v: (m.hyp === undefined ? Math.atan2(m.opp, m.adj) : m.opp !== undefined ? Math.asin(m.opp / m.hyp) : Math.acos(m.adj / m.hyp)) / D, fn: fnFor(a[0], b[0]) };
}

const nums = (text) => (String(text).match(/\d+(\.\d+)?/g) || []).map(Number);
const low = (a, b) => { let [x, y] = [a, b]; while (y) [x, y] = [y, x % y]; return a / x + '/' + b / x; };
const TOP = { sin: 'opp', cos: 'adj', tan: 'opp' }, BOTTOM = { sin: 'hyp', cos: 'hyp', tan: 'adj' }, FULL = { opposite: 'opp', adjacent: 'adj', hypotenuse: 'hyp' };
const sideOf = (role, at) => ['AB', 'BC', 'AC'].find((x) => roleOf(x, at) === role);
/* "sin A" and "From ∠A, … opposite over hypotenuse" ask for the same two sides */
const pairOf = (q, t) => { const on = flat(q.ask).match(/(sin|cos|tan) ([AB])/), off = flat(q.ask, false).match(/From ∠([AB]), .*?(opposite|adjacent|hypotenuse) over (opposite|adjacent|hypotenuse)/); t.is(q.skill + ': the same with the names off', [off[1], FULL[off[2]], FULL[off[3]]], [on[2], TOP[on[1]], BOTTOM[on[1]]]); return { at: on[2], fn: on[1], top: sideOf(TOP[on[1]], on[2]), bottom: sideOf(BOTTOM[on[1]], on[2]) }; };
/* all three sides of a right triangle when two are printed */
const three = (labels) => { const L = Object.fromEntries(Object.entries(labels).map(([k, v]) => [k, parseFloat(v)])); if (L.AB === undefined) L.AB = Math.hypot(L.BC, L.AC); if (L.BC === undefined) L.BC = Math.sqrt(L.AB ** 2 - L.AC ** 2); if (L.AC === undefined) L.AC = Math.sqrt(L.AB ** 2 - L.BC ** 2); return L; };
/* what each story asks for and which numbers it gives, read from its own words */
const STORY = [
  [/ladder leans.*How high up the wall/, 'AB', 'BC'], [/ladder leans.*How far is its bottom end from the wall/, 'AB', 'AC'], [/zip line is .* long\. .*How far apart are its ends/, 'AB', 'AC'], [/ramp is .* long\. .*How high is its top end/, 'AB', 'BC'],
  [/from the top of an? [\d.]+-foot pole to the ground.*How long is the wire/, 'BC', 'AB'], [/top end of a skateboard ramp is .* high.*How long is the ramp/, 'BC', 'AB'], [/feet from the pole\..*How long is the wire/, 'AC', 'AB'], [/shed is .* wide.*How long is the slanted roof/, 'AC', 'AB'],
  [/shadow is .* long.*How tall is the tree/, 'AC', 'BC'], [/tree is .* tall.*How long is the tree’s shadow/, 'BC', 'AC'], [/-meter building is .*How far is the point from the building/, 'BC', 'AC'], [/You stand .* from a flagpole.*How tall is the flagpole/, 'AC', 'BC'], [/kite flies on .* of string.*How high is the kite above the ground/, 'AB', 'BC'],
  [/ladder reaches .* up a wall\. What angle/, 'AB', 'BC', 'ang'], [/ladder leans.*bottom end is .* from the wall\. What angle/, 'AB', 'AC', 'ang'], [/ramp is .* long\. Its top end is .* high\. What angle/, 'AB', 'BC', 'ang'], [/zip line is .* long\..*its ends are .* apart\. What angle/, 'AB', 'AC', 'ang'], [/-foot tree has an? [\d.]+-foot shadow\. What angle/, 'BC', 'AC', 'ang'],
];

/* what the answer must be, from what is printed. Each skill returns { number } or { text } of the right choice. */
const SOLVE = {
  side: (q, s, t) => { const r = solveSide(q); t.ok('side: the function filter holds', s.fn.includes(r.fn), q.sig); t.ok('side: the top or bottom filter holds', s.place === 'either' || s.place === r.place, [s.place, q.sig]); return { number: r.v }; },
  angle: (q, s, t) => { const r = solveAngle(q); t.ok('angle: the function filter holds', s.fn.includes(r.fn), q.sig); return { number: r.v }; },
  pick: (q, s, t) => { const r = solveSide(q); t.ok('pick: the function filter holds', s.fn.includes(r.fn), q.sig); t.is('pick: two sides are marked', Object.keys(q.fig.labels).length, 2); return { text: r.fn }; },
  ratio: (q, s, t) => { const { at, fn, top, bottom } = pairOf(q, t); t.ok('ratio: the function filter holds', s.fn.includes(fn), q.sig); t.is('ratio: it asks about the marked angle', q.fig.angles[0].at, at); t.is('ratio: building it', q.build.answer, [top, bottom]);
    for (const a of ['AB', 'BC', 'AC']) for (const b of ['AB', 'BC', 'AC']) { const j = P.judgeRatio(q.build, a, b); t.ok('ratio: only the right two, the right way up', j.ok === (a === top && b === bottom), [q.sig, a, b]); if (!j.ok) t.ok('ratio: names the part that is off', (a === bottom && b === top && /upside down/.test(j.say)) || (a === b && /always 1/.test(j.say)) || (a === top && a !== b && /The top is right/.test(j.say)) || (b === bottom && a !== b && /The bottom is right/.test(j.say)) || (a !== top && b !== bottom && a !== b && !(a === bottom && b === top) && /Start with the top/.test(j.say)), [q.sig, a, b, j.say]); } return { text: top + '/' + bottom }; },
  value: (q, s, t) => { const { at, fn, top, bottom } = pairOf(q, t), L = three(q.fig.labels), v = L[top] / L[bottom]; t.ok('value: the function filter holds', s.fn.includes(fn), q.sig); t.is('value: it asks about the marked angle', q.fig.angles[0].at, at); t.is('value: a side is missing only at the challenge level', Object.keys(q.fig.labels).length, s.level === 'challenge' ? 2 : 3); t.is('value: fraction or decimal, as asked', [!!q.number.exact, /as a fraction/.test(flat(q.ask))], [s.as === 'fraction', s.as === 'fraction']);
    if (s.as !== 'fraction') return { number: v }; const a = Math.round(L[top]), b = Math.round(L[bottom]); for (const x of [a + '/' + b, 3 * a + '/' + 3 * b, low(a, b), 'x = ' + low(a, b)]) t.ok('value: any equal fraction is right', C.checkNumber(q.number, x).ok, [q.sig, x]); t.ok('value: upside down is wrong', !C.checkNumber(q.number, b + '/' + a).ok && /upside down/.test(C.checkNumber(q.number, b + '/' + a).say), [q.sig, C.checkNumber(q.number, b + '/' + a)]); q.choices.forEach((c) => t.ok('value: no wrong choice is accepted', c.ok || !C.checkNumber(q.number, W(c.text)).ok, q.sig)); t.ok('value: it ends with the answer', W(flat(q.steps.at(-1).math)).endsWith(low(a, b)), q.steps.at(-1)); t.near('value: the number behind it', q.number.value, v); return { text: low(a, b) }; },
  predict: (q, s, t) => { const on = flat(q.ask), off = flat(q.ask, false); let m;
    if ((m = on.match(/^Every side becomes (twice|3 times|half) as long\. What happens to (sin|cos|tan)\((\d+)°\)\?$/))) { const k = { twice: 2, '3 times': 3, half: 0.5 }[m[1]], A = q.fig.pts, B = q.fig.after.pts; for (const x of ['AB', 'BC', 'AC']) t.near('predict: every side changes by the same number', dist(B[x[0]], B[x[1]]) / dist(A[x[0]], A[x[1]]), k); t.is('predict: the new label', parseFloat(q.fig.after.labels.AB), k * parseFloat(q.fig.labels.AB)); t.ok('predict: the function filter holds', s.fn.includes(m[2]), q.sig); t.is('predict: the angle', q.fig.angles[0].text, m[3] + '°'); return { text: 'It stays the same' }; }
    if ((m = on.match(/^AB stays (\d+)\. ∠(.) grows from (\d+)° to (\d+)°\. What happens to (sin|cos|tan) (.)\?$/))) { const [, L, at, from, to, fn, at2] = m, B = q.fig.after.pts, f = (d) => Math[fn](d * D); t.is('predict: one corner', [at2, q.fig.angles[0].at, q.fig.after.angles[at]], [at, at, to + '°']); t.near('predict: AB keeps its length', dist(B.A, B.B), +L); t.near('predict: the new angle', angleAt(B[at], B.C, B[at === 'A' ? 'B' : 'A']), +to); t.near('predict: the corner stays where it was', dist(B[at], q.fig.pts[at]), 0); t.ok('predict: the function filter holds', s.fn.includes(fn), q.sig); return { text: f(to) > f(from) ? 'It gets bigger' : 'It gets smaller' }; }
    m = on.match(/^(sin|cos|tan) (.) = \[\[(\d+)\|(\d+)\]\]\. What is (sin|cos|tan) (.)\?$/); if (!m) return { text: 'cannot read ' + on }; const L = three(q.fig.labels), now = m[6]; t.ok('predict: the other corner', m[2] !== now && q.fig.angles[0].at === now, q.sig); t.is('predict: what it says is true', low(L[sideOf(TOP[m[1]], m[2])], L[sideOf(BOTTOM[m[1]], m[2])]), m[3] + '/' + m[4]); t.ok('predict: with the names off', off.includes('From ∠' + now), off); return { text: low(L[sideOf(TOP[m[5]], now)], L[sideOf(BOTTOM[m[5]], now)]) }; },
  height: (q, s, t) => { const p = q.fig.pts, ask = flat(q.ask), A = angleAt(p.A, p.B, p.D), AB = dist(p.A, p.B), h = AB * Math.sin(A * D); t.near('height: C is straight below B', p.B[0], p.C[0]); t.near('height: C is on the line AD', p.C[1], 0); t.ok('height: there is no right angle in the triangle', Math.abs(angleAt(p.D, p.A, p.B) - 90) > 10 && Math.abs(angleAt(p.B, p.A, p.D) - 90) > 5, q.sig); t.past = (t.past || 0) + (p.C[0] > p.D[0]); t.all = (t.all || 0) + 1;
    if (/^Which segment is the height/.test(ask)) return { text: 'BC' };
    if (/^Is \[\[/.test(ask)) { const [, top, bottom, deg] = ask.match(/\[\[(..)\|(..)\]\] equal to sin\((\d+)°\)/); t.near('height: the angle in the question', +deg, A); return { text: Math.abs(dist(p[top[0]], p[top[1]]) / dist(p[bottom[0]], p[bottom[1]]) - Math.sin(A * D)) < 1e-9 ? 'Yes' : 'No' }; }
    if (/^Find the height h/.test(ask)) return { number: parseFloat(q.fig.labels.AB) * Math.sin(parseFloat(q.fig.angles[0].text) * D) };
    if (/^Find the area/.test(ask)) { t.ok('height: the height isn’t drawn yet', q.fig.hidden.BC && q.fig.hidden.C && !/\bC\b/.test(P.describe(q.fig)), P.describe(q.fig)); t.near('height: both sides are printed', parseFloat(q.fig.labels.AB), AB); return { number: (parseFloat(q.fig.labels.AD) * parseFloat(q.fig.labels.AB) * Math.sin(parseFloat(q.fig.angles[0].text) * D)) / 2 }; } return { text: 'cannot read ' + ask }; },
  word: (q, s, t) => { const ask = whole(q); t.ok('word: the question is one sentence, then how to round', /^[^?.]+\? Round to the nearest [a-z ]+\.$/.test(q.ask), q.ask); const found = STORY.filter(([re]) => re.test(ask)); t.is('word: one story', found.length, 1); if (found.length !== 1) return; const [, given, want, ang] = found[0], L = q.fig.labels, up = L.AG ? parseFloat(L.AG) : 0;
    t.ok('word: “an 8”, “a 9”', !/\ba (8|11|18)\b|\ban (?!8|11\D|18\D)\d|\ba 8\d/i.test(ask), ask); const printed = nums(Object.values(L).join(' ')).concat(nums(q.fig.angles[0].text)).sort(), told = nums(ask.replace(/ Round .*/, '')).sort(); t.is('word: the drawing has the numbers of the story', printed, told); t.ok('word: it says what to assume', flat(q.note).length > 15); t.ok('word: and how to round', /Round to the nearest/.test(ask));
    if (ang) { t.is('word: the numbers are on the right sides', [parseFloat(L[given]) > 0, parseFloat(L[want]) > 0], [true, true]); const [a, b] = /shadow/.test(ask) ? nums(ask) : /ladder/.test(ask) ? nums(ask).slice(0, 2).reverse() : nums(ask).slice(0, 2).reverse(); t.is('word: each number on its own side', [parseFloat(L[want]), parseFloat(L[given])], /shadow/.test(ask) ? [b, a] : [a, b]); const r = solveAngle(q); t.ok('word: the function filter holds', s.fn.includes(r.fn), q.sig); t.ok('word: a likely angle', r.v >= 15 && r.v <= 76, r.v); return { number: r.v }; }
    t.is('word: x is what is asked', [L[want], parseFloat(L[given]) > 0], ['x', true]); const r = solveSide(q); t.ok('word: the function filter holds', s.fn.includes(r.fn), q.sig); t.ok('word: the top or bottom filter holds', s.place === 'either' || s.place === r.place, [s.place, q.sig]); t.ok('word: a height above the ground is added', !up || /eyes|hand|string/.test(ask), ask); t.two = (t.two || 0) + (up > 0); t.ok('word: a likely size', r.v + up > 1 && r.v + up < 160, [q.sig, r.v + up]); return { number: r.v + up }; },
  name: (q) => { const at = q.fig.angles[0].at, side = (k) => ['AB', 'BC', 'AC'].find((x) => roleOf(x, at) === k), ask = flat(q.ask), LEG = { opp: 'The opposite leg', adj: 'The adjacent leg', hyp: 'The hypotenuse' };
    if (/hypotenuse\?/.test(ask)) return { text: 'AB' }; if (/^Which leg is opposite/.test(ask)) return { text: side('opp') }; if (/^Which leg is adjacent/.test(ask)) return { text: side('adj') };
    const [, from, seg, was, to] = ask.match(/^From ∠(.), (..) is (.+)\. Now look from ∠(.)\./); if (LEG[roleOf(seg, from)].toLowerCase() !== was || to !== at) return { text: 'the question itself is wrong: ' + ask }; return { text: LEG[roleOf(seg, to)] }; },
};

/** Everything that has to be true of any question. */
function question(t, q, s) {
  const id = q.skill, right = q.choices.filter((c) => c.ok), texts = q.choices.map((c) => W(c.text));
  drawn(t, q, id);
  t.is(id + ': one right choice', right.length, 1); t.is(id + ': no choice twice', new Set(texts).size, texts.length); t.ok(id + ': enough choices', texts.length >= (id === 'height' || id === 'predict' ? 2 : 3), texts);
  const vals = texts.map((x) => { const m = x.match(/^(\d+(?:\.\d+)?)(?:\/(\d+))?/); return m ? m[1] / (m[2] || 1) : NaN; }); if (vals.every(Number.isFinite)) t.is(id + ': no two choices worth the same', new Set(vals.map((v) => v.toFixed(6))).size, vals.length);
  t.ok(id + ': every wrong choice has something to say', q.choices.every((c) => c.ok || (flat(c.say) || '').length > 20), [q.sig, q.choices]);
  const want = SOLVE[id](q, s, t); if (!want) return;
  if (want.text !== undefined) t.ok(id + ': the right choice', W(right[0].text) === want.text, [q.sig, W(right[0].text), want.text]);
  if (want.number !== undefined) {
    const n = q.number, dp = n.exact ? null : n.dp;
    t.ok(id + ': value', Math.abs(n.value - want.number) < 1e-9 * want.number, [q.sig, n.value, want.number]);
    if (dp !== null) {
      const r = rnd(want.number, dp); t.ok(id + ': rounding', C.roundTo(n.value, dp) === r, [q.sig, n.value, r]); t.is(id + ': rounded as the settings say', dp, n.fixed ? 3 : s.round);
      t.ok(id + ': the choice is that number', parseFloat(right[0].text) === r, [q.sig, right[0].text, r]); t.ok(id + ': choices have the same number of places', new Set(texts.map((x) => (parseFloat(x).toString(), x.match(/^[\d.]+/)[0].split('.')[1] || '').length)).size === 1, texts);
      t.ok(id + ': typing it is right', C.checkNumber(n, r.toFixed(dp)).ok && C.checkNumber(n, String(r)).ok, q.sig); t.ok(id + ': one step away is wrong', !C.checkNumber(n, (r + 10 ** -dp).toFixed(dp)).ok && !C.checkNumber(n, (r - 10 ** -dp).toFixed(dp)).ok, q.sig);
      t.ok(id + ': no wrong choice is accepted', q.choices.every((c) => c.ok || !C.checkNumber(n, c.text.replace(/[^\d.]/g, '')).ok), q.sig); const exact = Math.abs(want.number - r) < 1e-9; if (!exact) t.ok(id + ': more digits get “now round it”', C.checkNumber(n, want.number.toFixed(dp + 2)).form === true || rnd(want.number, dp + 2) === r, [q.sig, want.number.toFixed(dp + 2)]);
      const end = W(flat(q.steps.at(-1).math)); t.ok(id + ': = only when nothing was rounded', end.includes('≈') === !exact, [q.sig, end]); t.ok(id + ': the last step is the answer', end.includes(exact ? String(r) : r.toFixed(dp)), [q.sig, end, r]);
    }
    t.ok(id + ': the answer isn’t printed on the question', (dp !== null && Math.abs(want.number - rnd(want.number, dp)) < 1e-9) || !(want.number.toString().length > 3 && seen(q).split(/[^\d.]+/).includes(right[0].text.replace(/[^\d.]/g, ''))) || Math.abs(want.number - Math.round(want.number)) < 1e-9, [q.sig, seen(q), right[0].text]);
  }
  t.ok(id + ': steps end once', q.steps.filter((x) => x.end).length === 1 && q.steps.at(-1).end, q.sig); t.ok(id + ': steps light something up', q.steps.every((x) => x.show && x.show.hl.length), q.sig); t.ok(id + ': hints', q.hints.length >= 1 && q.hints.every((h) => flat(h).endsWith('?') || /[.]$/.test(flat(h))), q.sig);
  const names = [...q.fig.sides, ...(q.fig.thin || []), ...Object.keys(q.fig.pts), ...Object.keys(q.fig.hidden || {})]; t.ok(id + ': steps only light up what is there', q.steps.every((x) => x.show.hl.every((k) => names.includes(k) || (q.fig.later || []).includes(k))), [q.sig, q.steps.map((x) => x.show.hl)]);
  const all = [W(flat(q.ask)), W(flat(q.ask, false)), flat(q.note) || '', ...q.hints.map((x) => W(flat(x))), ...q.choices.map((x) => W(x.text) + ' ' + W(flat(x.say) || '')), ...q.steps.map((x) => W((flat(x.say) || '') + ' ' + (flat(x.math) || '')))].join(' ');
  t.ok(id + ': no NaN, undefined, stray braces or hyphens for minus', !/NaN|undefined|Infinity|[{}|]|\[\[|\]\]| -\d/.test(all), [q.sig, all.match(/.{0,30}(NaN|undefined|Infinity|[{}|]| -\d).{0,20}/)]); t.ok(id + ': no 0.30000000004', !/\d\.\d{5,}/.test(all), [q.sig, all.match(/\d+\.\d{5,}/)]);
  /* nothing before the first step tells which side is which, or which function */
  const before = seen(q); t.ok(id + ': the drawing in words doesn’t name parts', !/opposite|adjacent|hypotenuse|sine|cosine|tangent/i.test(P.describe(q.fig)), P.describe(q.fig)); if (id === 'side' || id === 'angle' || id === 'pick') t.ok(id + ': nothing given away', !/opposite|adjacent|hypotenuse|\bsin\b|\bcos\b|\btan\b/i.test(before), before);
  if (q.explore) t.ok(id + ': can be opened in the explorer', q.explore.A >= 15 - 1e-9 && q.explore.A <= 75 + 1e-9 && q.explore.AB >= 0.001 && q.explore.AB <= 1e6 && /^[AB]$/.test(q.explore.corner), [q.sig, q.explore]);
}

/* one question in a few letters: what it is, and a fingerprint of everything in it */
const GOLDEN = path.join(__dirname, 'trig-golden.json'), print = (q) => q && q.sig + ' ' + crypto.createHash('sha1').update(JSON.stringify(q)).digest('hex').slice(0, 10);
function recorded() {
  const out = {}, ids = P.SKILLS.map((k) => k.id);
  for (const seed of [0, 1, 77, 4242, 1048575]) for (const level of ['supported', 'standard', 'challenge']) for (const skills of [...ids.map((k) => [k]), ids]) { const s = S({ ...P.LEVELS[level], level, skills, seed }), { items } = P.build(s); out[`${seed} ${level} ${skills.length > 1 ? 'all' : skills[0]}`] = { code: P.codes.encode(s), items: items.map(print), like: print(P.like(items[0], C.random('like' + seed), s)) }; }
  return out;
}
if (process.argv[2] === 'save') { fs.writeFileSync(GOLDEN, '{\n' + Object.entries(recorded()).map(([k, v]) => JSON.stringify(k) + ': ' + JSON.stringify(v)).join(',\n') + '\n}\n'); console.log('recorded. If codes from before now open other questions, change the letter in core.codec() too.'); process.exit(0); }

const JOBS = {
  /* a printed worksheet has a set code on it. The same code must give the same questions next year: five seeds against a recording */
  golden: (t) => { const want = JSON.parse(fs.readFileSync(GOLDEN, 'utf8')), got = recorded(); t.is('the same sets', Object.keys(got), Object.keys(want)); for (const k of Object.keys(want)) { t.is(k + ': the code', got[k].code, want[k].code); want[k].items.concat(want[k].like).forEach((w, i) => { const g = got[k].items.concat(got[k].like)[i]; t.ok('the same questions as when they were recorded', g === w, [k, i + 1, g, w]); }); } },
  /* the exact numbers the brief asks for */
  examples: (t) => {
    const T = P.triangle(30, 'A', 'hyp', 10), B = P.triangle(60, 'B', 'hyp', 10); t.near('BC', T.BC, 5); t.near('AC', T.AC, 5 * Math.sqrt(3)); t.near('B: BC', B.BC, 5); t.near('B: AC', B.AC, 5 * Math.sqrt(3)); t.near('sin A = cos B', T.opp / T.hyp, B.adj / B.hyp); t.near('cos A = sin B', T.adj / T.hyp, B.opp / B.hyp); t.near('tan A · tan B', (T.opp / T.adj) * (B.opp / B.adj), 1);
    const E = P.triangle(45, 'A', 'hyp', 10); t.near('45°: equal legs', E.AC, E.BC); t.near('45°: tan', E.opp / E.adj, 1);
    const set = P.build(S({})); t.is('it opens with 35° and 12', [set.items[0].ask, set.items[0].fig.labels, set.items[0].fig.angles[0].text, set.items[0].fig.angles[0].at], ['Find x to the nearest tenth.', { AB: '12', BC: 'x' }, '35°', 'A']);
    t.is('6.9', C.roundTo(set.items[0].number.value, 1), 6.9); t.is('then 12 is opposite', [set.items[1].fig.labels, C.roundTo(set.items[1].number.value, 1)], [{ BC: '12', AB: 'x' }, 20.9]);
    t.is('steps of x/12', set.items[0].steps.map((x) => W(x.math || x.say)), ['x is opposite the 35° angle. 12 is the hypotenuse.', 'sin = opposite/hypotenuse', 'sin(35°) = x/12', 'x = 12 sin(35°)', 'x ≈ 6.9']); t.is('steps of 12/x', set.items[1].steps.slice(2).map((x) => W(x.math)), ['sin(35°) = 12/x', 'x sin(35°) = 12', 'x = 12/sin(35°)', 'x ≈ 20.9']);
    const only = (place) => P.build(S({ place, seed: 5, count: 20 })).items; t.ok('a whole set of x on the top', only('top').every((q) => q.kind.place === 'top')); t.ok('and on the bottom', only('bottom').every((q) => q.kind.place === 'bottom')); for (const fn of P.FNS) for (const place of ['top', 'bottom']) t.is(`${fn} ${place}: a full set`, P.build(S({ fn: [fn], place, seed: 9, count: 20 })).items.length, 20);
    const a = P.build(S({ skills: ['angle'] })).items[0]; t.is('3 and 4 give 36.9°', [a.fig.labels, C.roundTo(a.number.value, 1), W(a.steps.at(-1).math)], [{ BC: '3', AC: '4' }, 36.9, 'x ≈ 36.9°']);
  },
  /* the examples the brief gives for the other skills */
  more: (t) => {
    const first = (skill, o = {}) => P.build(S({ skills: [skill], ...o })).items, has = (l, f, what) => { const q = l.find(f); t.ok(what, !!q, l.map((x) => flat(x.ask))); return q; };
    const r = first('ratio'); t.is('sin A, then sin B in the same triangle', r.slice(0, 2).map((q) => [flat(q.ask), W(q.choices.find((c) => c.ok).text), q.explore.A]), [['Write sin A as a fraction of two sides.', 'BC/AB', 35], ['Write sin B as a fraction of two sides.', 'AC/AB', 35]]); t.is('all six before any comes again', new Set(P.build(S({ skills: ['ratio'], seed: 8 })).items.slice(0, 6).map((q) => flat(q.ask))).size, 6);
    const v = first('value')[0]; for (const x of ['3/5', '6/10', '0.6']) t.ok('6-8-10: ' + x + ' is right', C.checkNumber(v.number, x).ok, v.fig.labels);
    const h = first('height'), claim = has(h, (q) => /BD/.test(flat(q.ask)) && /30°/.test(flat(q.ask)), 'is BD/AB equal to sin 30°?'); if (claim) { const p = claim.fig.pts; t.near('D is halfway from A to C', p.D[0], p.C[0] / 2); t.near('BD/AB', dist(p.B, p.D) / dist(p.A, p.B), 0.661, 5e-4); t.near('the height is 5', dist(p.B, p.C), 5); t.is('no, they differ', W(claim.choices.find((c) => c.ok).text), 'No'); t.ok('the steps say 0.5 and 0.661', /0\.5/.test(claim.steps.map((x) => W(flat(x.math) || '')).join()) && /0\.661/.test(W(claim.steps.at(-1).math)), claim.steps); }
    const a = has(h, (q) => q.fig.labels.AD === '10' && q.fig.labels.AB === '8', 'sides 8 and 10 around 30°'); if (a) { t.near('area 20', a.number.value, 20); for (const x of ['20', '20.0', '20 square units', 'Area = 20']) t.ok('20 as ' + x, C.checkNumber(a.number, x).ok); t.is('40 comes from two mistakes, so it names neither', C.checkNumber(a.number, '40').say, ''); }
    const w = first('word'), e = has(w, (q) => /45°/.test(whole(q)) && /12 meters/.test(whole(q)), 'eye height'); if (e) { t.near('13.5 m', e.number.value, 13.5); for (const x of ['13.5', '13.5 m', '13.5 meters', 'Height = 13.5 m']) t.ok('13.5 as ' + x, C.checkNumber(e.number, x).ok, C.checkNumber(e.number, x)); t.ok('12 forgets the eyes', /above your eyes/.test(C.checkNumber(e.number, '12').say), C.checkNumber(e.number, '12')); }
    const p = first('predict'); t.is('one of each to start', p.slice(0, 3).map((q) => W(q.choices.find((c) => c.ok).text)), ['It stays the same', 'It gets smaller', '3/5']);
    const mix = P.build(S({ skills: P.SKILLS.map((k) => k.id), count: 20, seed: 6 })).items; t.ok('mixed review has every skill', new Set(mix.map((q) => q.skill)).size === P.SKILLS.length && mix.length === 20, mix.map((q) => q.skill));
  },
  /* reading and judging typed answers */
  answers: (t) => {
    const q = P.build(S({})).items, n = q[0].number, c = (x, w = n) => C.checkNumber(w, x), say = (x, w) => W(c(x, w).say || '');
    for (const x of ['6.9', '6.90', ' 6.9 ', 'x = 6.9', 'x=6.9', '≈ 6.9', 'x ≈ 6.9', '69/10', '6 9/10']) t.ok('6.9 written as ' + x, c(x).ok, c(x)); for (const x of ['', '  ', 'abc', 'x', '6.9 m', '1/0', '--3', '6,9,1 8']) t.ok('not an answer: ' + x, c(x).empty === true, c(x));
    t.ok('6.883', /Now round it to the nearest tenth/.test(say('6.883')), say('6.883')); t.ok('7 is too far', /rounded too far/.test(say('7')), say('7')); t.ok('6.8', /Very close/.test(say('6.8')), say('6.8'));
    t.ok('cosine', /matches 12 cos\(35°\).*Which two sides/.test(say('9.8')), say('9.8')); t.ok('upside down', /matches 12 ÷ sin\(35°\).*top or on the bottom/.test(say('20.9')), say('20.9')); t.ok('radians', /radians/.test(say('-5.1')), say('-5.1')); t.ok('longer than the hypotenuse', /longest side/.test(say('15')), say('15')); t.ok('no guess about the cause', say('5.2') === '', say('5.2')); t.ok('nothing gives the answer away', ['7', '6.8', '9.8', '20.9', '-5.1', '15', '5.2', '6.883'].every((x) => !/6\.9/.test(say(x))));
    const m = q[1].number; t.ok('12/x: 6.9 is upside down', /matches 12 sin\(35°\).*top or on the bottom/.test(say('6.9', m)), say('6.9', m)); t.ok('shorter than a leg', /more than 12/.test(say('9', m)), say('9', m)); t.ok('and never “radians” by accident', !/radians/.test(say('9', m)));
    const a = P.build(S({ skills: ['angle'] })).items[0].number; for (const x of ['36.9', '36.9°', 'x = 36.9 degrees']) t.ok('36.9° as ' + x, c(x, a).ok); t.ok('the other angle', /other acute angle/.test(say('53.1', a))); t.ok('0.75 is the ratio', /ratio 3\/4/.test(say('0.75', a)), say('0.75', a)); t.ok('1 ÷ tan', /not 1 ÷ tan/.test(say('76.4', a)), say('76.4', a)); t.ok('0.64 is in radians', /radians/.test(say('0.64', a)), say('0.64', a)); t.ok('120°', /between 0° and 90°/.test(say('120', a)));
    const f = { value: 3 / 5, exact: true, wrongs: [] }; for (const x of ['3/5', '6/10', '9/15', '0.6', '.6']) t.ok(x + ' is 3/5', c(x, f).ok); t.ok('5/3 isn’t', !c('5/3', f).ok); const g = { value: 5 / 13, exact: true, wrongs: [] }; t.ok('10/26', c('10/26', g).ok); t.is('0.385 is rounded', c('0.385', g).form, true); t.ok('0.38 too', c('0.38', g).form); t.ok('0.4 is not 5/13', !c('0.4', g).form && !c('0.4', g).ok); const h = { value: 6, dp: 1, sample: '7.5' }; for (const x of ['6', '6.0', '12/2']) t.ok('6 as ' + x, c(x, h).ok);
  },
  /* set codes */
  codes: (t) => {
    const r = C.random('codes'), some = (l) => l.filter(() => r.chance(0.5)), one = (l) => (l.length ? l : null);
    for (let i = 0; i < 400; i++) { const v = {}; for (const f of P.FIELDS) v[f.key] = f.options ? r.pick(f.options) : f.flags ? one(some(f.flags)) || [f.flags[0]] : r.int(0, f.max - 1); const code = P.codes.encode(v), back = P.codes.open(code).values; t.ok('there and back', back && P.FIELDS.every((f) => JSON.stringify(back[f.key]) === JSON.stringify(v[f.key])), [code, v, back]); t.ok('short', code.replace(/-/g, '').length <= 17, code); t.ok('any way of typing it', JSON.stringify(P.codes.open(' ' + code.toLowerCase().replace(/-/g, ' ').replace(/0/g, 'o').replace(/1/g, 'l')).values) === JSON.stringify(back), code);
      const at = r.int(1, code.length - 1); if (code[at] !== '-') { const wrong = code.slice(0, at) + (code[at] === '7' ? '8' : '7') + code.slice(at + 1), got = P.codes.open(wrong).values; t.typos = (t.typos || 0) + 1; if (got) t.missed = (t.missed || 0) + 1; } }
    t.ok('nearly every typing mistake is caught', t.missed / t.typos < 0.07, [t.missed, t.typos]); for (const x of ['', 'T', 'hello', 'T0ZM', 'X0ZM-7900-004', '0000-0000-0000']) t.ok('not a code: ' + x, !P.codes.open(x).values, P.codes.open(x));
    const s = S({ seed: 4242, level: 'challenge', view: 'any', nums: 'decimal' }), a = P.build(s), b = P.build(P.codes.open(P.codes.encode(s)).values); t.is('the same code gives the same questions', JSON.stringify(b), JSON.stringify(a));
  },
  /* history, reveals, Another like this, Undo */
  session: (t) => {
    const mk = () => C.session(P), x = mk(); x.open(S({})); t.is('ten questions', [x.items.length, x.at], [10, 0]); t.ok('step', x.step() && x.step()); t.is('two steps', x.work.steps, 2); x.back(); t.is('one back', x.work.steps, 1); x.back(); t.is('nothing left to take back', x.back(), false); x.reveal(); t.is('all', [x.work.steps, x.work.solved], [5, true]); x.back(); t.is('back again hides the answer', [x.work.steps, x.work.solved], [4, false]);
    x.go(1); t.is('the next one is untouched', x.work.steps, 0); x.hint(); x.go(0); t.is('and the first is as it was', x.work.steps, 4); x.go(1); t.is('hints too', x.work.hints, 1); const second = x.question.sig, third = x.items[2].sig;
    const set = x.items.map((q) => q.sig); t.ok('another', x.another()); t.is('it stands beside question 2', [x.items.length, x.at, x.aside, x.items[1].sig, x.items[2].sig, x.work.steps], [10, 1, true, second, third, 0]); t.is('same function and arrangement', x.question.kind, x.items[1].kind); t.ok('other numbers', !set.includes(x.question.sig)); x.step(); x.go(4); x.step(); t.is('the set is as it was', x.items.map((q) => q.sig), set); x.go(1); t.is('and so is question 2', [x.question.sig, x.work.hints, x.work.steps], [second, 1, 0]);
    x.undo(); t.is('Undo takes back the step in question 5', [x.at, x.work.steps], [4, 0]); x.undo(); t.is('then the one in the extra question', [x.at, x.aside, x.work.steps], [1, true, 0]); x.undo(); t.is('then the extra question', [x.at, x.aside, x.question.sig], [1, false, second]);
    x.go(0); x.again(); t.is('Start over', [x.items.length, x.at, x.work.steps], [10, 0, 0]); x.undo(); t.is('Undo', x.work.steps, 4); x.open(S({ seed: 77 })); t.ok('a new set', x.items[0].sig !== set[0] && x.canUndo); x.undo(); t.is('Undo brings the old one back', [x.work.steps, x.items[0].sig], [4, 'side,sin,top,35,12']); t.is('at the ends', [x.go(-1), x.go(99)], [false, false]);
    /* an answer */
    const z = mk(); z.open(S({})); z.answer({ ok: false }); t.is('wrong', z.work.solved, false); z.answer({ ok: true }); t.is('right', z.work.solved, true); z.step(); z.back(); t.is('taking a step back doesn’t undo a right answer', z.work.solved, true);
  },
  /* few questions fit: a shorter set, never a different skill */
  small: (t) => {
    const s = S({ skills: ['angle'], nums: 'special', fn: ['tan'], count: 20, seed: 3 }), a = P.build(s); t.ok('some, all different', a.items.length > 4 && new Set(a.items.map((q) => q.sig)).size === a.items.length, a.items.length); t.ok('all find an angle with tan, 45°', a.items.every((q) => q.skill === 'angle' && Math.abs(q.number.value - 45) < 1e-9)); t.is('and the rest are counted', a.missing + a.items.length, 20); const x = C.session(P); x.open(s); let n = 0; while (x.another() && n < 60) n++; t.ok('Another like this ends too', n < 60, n); const r = P.build({ ...s, repeats: true }); t.is('with repeats it is full', [r.items.length, r.missing], [20, 0]);
  },
  /* the numbers are spread out, not the same few */
  spread: (t) => { const a = [], L = []; for (let seed = 1; seed <= 60; seed++) for (const q of P.build(S({ seed })).items) { a.push(q.fig.angles[0].text); L.push(Object.values(q.fig.labels).find((v) => v !== 'x')); } const top = (l) => Math.max(...Object.values(l.reduce((m, k) => ({ ...m, [k]: (m[k] || 0) + 1 }), {}))) / l.length; t.ok('no angle more than 5% of the time', top(a) < 0.05, top(a)); t.ok('no length more than 9%', top(L) < 0.09, top(L)); t.ok('many of each', new Set(a).size > 45 && new Set(L).size > 20, [new Set(a).size, new Set(L).size]); },
};

/* every skill, many seeds, settings that change with the seed */
for (const { id, filters } of P.SKILLS) JOBS['sweep-' + id] = (t) => {
  const r = C.random('sweep ' + id), subsets = [['sin'], ['cos'], ['tan'], ['sin', 'cos'], ['sin', 'tan'], ['cos', 'tan'], P.FNS]; let n = 0, short = 0;
  for (let seed = 1; seed <= SEEDS; seed++) {
    const s = S({ skills: [id], seed, count: 5, level: r.pick(['supported', 'standard', 'challenge']), fn: r.pick(subsets), place: r.pick(['top', 'bottom', 'either']), corner: r.pick(['A', 'B', 'either']), view: r.pick(['standard', 'turned', 'flipped', 'any']), nums: r.pick(['whole', 'decimal', 'special']), round: r.pick([0, 1, 2]), as: r.pick(['fraction', 'decimal']) });
    const { items, missing, faults } = P.build(s); short += missing; t.is(id + ': no question had to be thrown away', faults, []); t.ok(id + ': there is a question for these settings', items.length > 0, s); t.ok(id + ': no question twice', new Set(items.map((q) => q.sig)).size === items.length); t.ok(id + ': the same again', JSON.stringify(P.build(s).items) === JSON.stringify(items));
    for (const q of items) { n++; t.is(id + ': the skill that was asked for', q.skill, id); question(t, q, s); const V = q.fig.view, at = q.fig.angles[0] && q.fig.angles[0].at; if (filters.includes('corner') && s.corner !== 'either') t.is(id + ': the corner that was asked for', at, s.corner); if (filters.includes('view')) t.ok(id + ': turned the way it was asked', s.view === 'any' || ((V.turn !== 0) === (s.view === 'turned') && V.flip === (s.view === 'flipped')), [s.view, V]);
      if (filters.includes('nums')) { const g = Object.values(q.fig.labels).concat(q.fig.angles.map((a) => a.text)).filter((x) => /^\d/.test(x) && !/°/.test(x)).map(parseFloat); if (s.nums !== 'decimal') t.ok(id + ': whole numbers', g.every((x) => Number.isInteger(x)), [q.sig, g]); if (s.nums === 'special' && q.fig.angles.length) { const a = q.skill === 'angle' || q.solvesAngle ? q.number.value : parseFloat(q.fig.angles[0].text); t.ok(id + ': 30, 45 or 60', [30, 45, 60].some((x) => Math.abs(x - a) < 1e-9), [q.sig, a]); } } }
    const like = P.like(items[0], C.random('like' + seed), s); if (like) { t.is(id + ': one like it has the same skill', like.skill, id); question(t, like, s); }
  }
  t.questions = n; if (id === 'height') t.ok('height: some heights are outside, some inside', t.past / t.all > 0.15 && t.past / t.all < 0.6, t.past / t.all); if (id === 'word') t.ok('word: some take two steps', t.two / n > 0.08, t.two / n); t.ok(id + ': few sets come up short', short < SEEDS * 5 * 0.12, short);
};

const only = process.argv[2], t0 = Date.now(); let failed = 0, checks = 0;
for (const [name, go] of Object.entries(JOBS)) { if (only && !only.split(',').some((o) => name.includes(o))) continue; const t = lab(); try { go(t); } catch (e) { t.ok('ran to the end', false, String(e.stack).slice(0, 500)); } const r = t.out(); checks += r.checks; failed += Object.keys(r.bad).length; console.log(`${name}: ${r.checks} checks${t.questions ? ', ' + t.questions + ' questions' : ''}${Object.keys(r.bad).length ? '\n' + Object.entries(r.bad).map(([k, v]) => `   FAILED ${v.times} × ${k} → ${String(JSON.stringify(v.got)).slice(0, 420)}`).join('\n') : ''}`); }
console.log(`${checks} checks, ${failed} kinds of failure, ${((Date.now() - t0) / 1000).toFixed(1)} s`); process.exitCode = failed ? 1 : 0;
