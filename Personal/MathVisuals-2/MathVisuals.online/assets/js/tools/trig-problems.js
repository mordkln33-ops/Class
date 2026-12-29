/* ============================================================
   Trig practice: the questions
   Only math in here. No page, no pixels, no Math.random.

   Every question starts from the numbers a student will read. The
   triangle, the answer, the wrong choices, the hints and the steps
   are all worked out from those numbers, so nothing is ever graded
   against a length nobody can see.

     1. Triangles
     2. Settings, and what each skill can use
     3. Pieces every skill shares
     4. The skills, one after another
     5. Sets: from settings and a seed to questions

   A question:
     skill, kind        which skill; what "Another like this" keeps
     sig                the content as text; two questions never share one
     ask                the question. story: what comes before it, in a word problem. note: a line under it (what to assume)
     fig                the drawing: points, sides, labels, which way it is turned. after: how it looks once it has changed
     choices            [{ text, ok, say }], say: what to answer when it is picked
     number             for typing: value, places, known mistakes
     tap                for pressing a side on the drawing: { answer: ['BC'] }
     build              for making a fraction out of two sides: { answer: [top, bottom] }
     hints, steps       steps: [{ say, math, why, show }]. say: a sentence for the class. why: the reason, small, beside
                        its math. show: what lights up on the drawing
     explore            the same triangle for the explorer: { AB, A, corner }
   A text can be { on, off }: with and without the words sin, cos and tan.
   ============================================================ */
'use strict';

(function (root, make) {
  if (typeof module === 'object' && module.exports) module.exports = make(require('./practice-core.js')); else root.TrigProblems = make(root.PracticeCore);
})(typeof globalThis === 'object' ? globalThis : this, function (core) {

  const { roundTo, isExact, isTie, PLACES } = core;

  /* ------------------------------------------------------------
     1. Triangles
     C is always the right angle. Which way the drawing is turned
     never changes a side's part: parts come from the letters.
     ------------------------------------------------------------ */

  const FN = {
    sin: { name: 'sine', top: 'opp', bottom: 'hyp', of: Math.sin, back: Math.asin },
    cos: { name: 'cosine', top: 'adj', bottom: 'hyp', of: Math.cos, back: Math.acos },
    tan: { name: 'tangent', top: 'opp', bottom: 'adj', of: Math.tan, back: Math.atan }
  };
  const FNS = Object.keys(FN);
  const ROLE = { opp: 'opposite', adj: 'adjacent', hyp: 'hypotenuse' };
  const SIDES = { A: { opp: 'BC', adj: 'AC', hyp: 'AB' }, B: { opp: 'AC', adj: 'BC', hyp: 'AB' } };
  const LIMIT = { min: 15, max: 75 };        // thinner than this can't be labeled at a size the class can read

  /* how the names of the functions are written and read aloud. {inv:tan} is an inverse function */
  const math = core.math({
    aloud: Object.fromEntries(FNS.map(f => [f, FN[f].name])),
    marks: { inv: { words: f => f + '⁻¹', html: f => f + '<sup>−1</sup>', speech: f => `inverse ${FN[f].name} of ` } }
  });

  const rad = d => d * Math.PI / 180, deg = r => r * 180 / Math.PI;
  const trig = (fn, d) => FN[fn].of(rad(d));
  const angleOf = (fn, ratio) => deg(FN[fn].back(ratio));
  const other = corner => (corner === 'A' ? 'B' : 'A');
  const cap = s => s[0].toUpperCase() + s.slice(1);

  /** The right triangle in which the side playing `role` for angle t at `corner` is `length` long. */
  function triangle(t, corner, role, length) {
    const hyp = role === 'hyp' ? length : role === 'opp' ? length / Math.sin(rad(t)) : length / Math.cos(rad(t));
    const opp = role === 'opp' ? length : hyp * Math.sin(rad(t)), adj = role === 'adj' ? length : hyp * Math.cos(rad(t));
    const [BC, AC] = corner === 'A' ? [opp, adj] : [adj, opp];
    return { t, corner, opp, adj, hyp, AB: hyp, BC, AC, A: corner === 'A' ? t : 90 - t };
  }

  const inReach = t => t >= LIMIT.min && t <= LIMIT.max;

  /* ------------------------------------------------------------
     2. Settings
     ------------------------------------------------------------ */

  /* names: 'needs' the words sin, cos and tan; 'can' do without; 'none' has no use for them */
  const SKILLS = [
    { id: 'name', title: 'Name the sides', filters: ['corner', 'view'], names: 'none' },
    { id: 'pick', title: 'Choose sin, cos or tan', filters: ['fn', 'corner', 'view', 'nums'], names: 'needs' },
    { id: 'ratio', title: 'Write the ratio', filters: ['fn', 'corner', 'view'], names: 'can' },
    { id: 'value', title: 'Find the value of a ratio', filters: ['fn', 'as', 'corner', 'view'], names: 'can' },
    { id: 'side', title: 'Find a side', filters: ['fn', 'place', 'corner', 'view', 'nums', 'round'], names: 'needs' },
    { id: 'angle', title: 'Find an angle', filters: ['fn', 'corner', 'view', 'nums', 'round'], names: 'needs' },
    { id: 'predict', title: 'Predict and compare', filters: ['fn', 'corner'], names: 'can' },
    { id: 'height', title: 'Heights and area', filters: ['view', 'nums', 'round'], names: 'can' },
    { id: 'word', title: 'Word problems', filters: ['fn', 'place', 'nums', 'round'], names: 'needs' }
  ];
  const SKILL = Object.fromEntries(SKILLS.map(s => [s.id, s]));

  const DEFAULTS = { skills: ['side'], level: 'standard', fn: FNS.slice(), place: 'either', corner: 'either', view: 'standard', nums: 'whole', round: 1, as: 'fraction', count: 10, seed: 0 };

  const FIELDS = [
    { key: 'skills', flags: ['name', 'pick', 'ratio', 'value', 'side', 'angle', 'predict', 'height', 'word'] },
    { key: 'level', options: ['supported', 'standard', 'challenge'] },
    { key: 'fn', flags: FNS },
    { key: 'place', options: ['top', 'bottom', 'either'] },
    { key: 'corner', options: ['A', 'B', 'either'] },
    { key: 'view', options: ['standard', 'turned', 'flipped', 'any'] },
    { key: 'nums', options: ['whole', 'decimal', 'special'] },
    { key: 'round', options: [0, 1, 2] },
    { key: 'as', options: ['fraction', 'decimal'] },
    { key: 'count', options: [5, 10, 15, 20] },
    { key: 'seed', max: 2 ** 20 }
  ];
  const codes = core.codec('T', FIELDS);      // its letter stands for these fields and these questions

  /* what a level sets; each of these can still be changed by itself */
  const LEVELS = {
    supported: { view: 'standard', nums: 'whole', round: 1 },
    standard: { view: 'standard', nums: 'whole', round: 1 },
    challenge: { view: 'any', nums: 'decimal', round: 2 }
  };

  /* ------------------------------------------------------------
     3. Pieces every skill shares
     ------------------------------------------------------------ */

  /** A number the way it is printed: 7, 7.5, or 7.0 when it was rounded to tenths. */
  const show = (v, dp) => (isExact(v, dp) ? String(roundTo(v, dp)) : roundTo(v, dp).toFixed(dp));
  const equals = (v, dp) => (isExact(v, dp) ? '=' : '≈');
  const nearest = dp => 'to the nearest ' + PLACES[dp];
  const c = (role, text) => `{${role}:${text}}`;
  const thatSide = role => (role === 'hyp' ? 'the {hyp:hypotenuse}' : `the ${c(role, ROLE[role])} side`);

  /** "x is opposite the 35° angle", "12 is the hypotenuse" */
  const part = (what, role, angle) => (role === 'hyp' ? `${what} is the {hyp:hypotenuse}.` : role === 'opp' ? `${what} is {opp:opposite} ${angle}.` : `${what} is {adj:adjacent} to ${angle}.`);

  const TURNS = [40, 65, 90, 120, 155, 180, 205, 245, 270, 300, 335];
  function view(r, s) {
    const how = s.view === 'any' ? r.pick(['standard', 'turned', 'flipped', 'both']) : s.view;
    return { turn: how === 'turned' || how === 'both' ? r.pick(TURNS) : 0, flip: how === 'flipped' || how === 'both' };
  }

  const corners = s => (s.corner === 'either' ? ['A', 'B'] : [s.corner]);
  const places = s => (s.place === 'either' ? ['top', 'bottom'] : [s.place]);

  function someAngle(r, s) {
    if (s.nums === 'special') return r.pick([30, 45, 60]);
    if (s.level === 'supported') return 5 * r.int(4, 14);
    return s.level === 'challenge' ? r.int(LIMIT.min, LIMIT.max) : r.int(20, 70);
  }

  /** A length to print. With decimals on it has one, and it isn't .0 */
  function someLength(r, s, lo, hi) {
    if (s.nums !== 'decimal') return r.int(lo, hi);
    const v = r.int(lo * 10, hi * 10);
    return (v % 10 ? v : v + r.int(1, 9)) / 10;
  }

  /** The drawing of a right triangle. labels: { AB: '12' }. marks: { A: '35°' }, the first one is the angle being used. */
  function drawing(tri, turned, labels, marks) {
    return {
      pts: { A: [0, 0], B: [tri.AC, tri.BC], C: [tri.AC, 0] }, view: turned,
      sides: ['AB', 'BC', 'AC'], fill: 'ABC', right: ['CAB'],
      labels, angles: Object.entries(marks).map(([at, text], i) => ({ at, text, on: i === 0 }))
    };
  }

  /** The drawing in words, for people who can't see it. Only what is printed on it, never which side is which. */
  function describe(fig) {
    if (fig.words) return fig.words;
    const say = t => t.replace('≈', 'about').replace('°', ' degrees'), out = [];
    out.push(fig.fill === 'ABC' ? 'Right triangle ABC. The right angle is at C.' : `Triangle ${fig.fill}.` + (fig.extra ? ' ' + fig.extra : ''));
    fig.angles.forEach(a => out.push(a.text ? `Angle ${a.at} is ${say(a.text)}.` : `Angle ${a.at} is marked.`));
    Object.entries(fig.labels).forEach(([side, text]) => out.push(`Side ${side} is ${say(text)}.`));
    return out.join(' ');
  }

  /**
   * The right answer and up to three wrong ones, as text, smallest first. The wrong ones are what known mistakes give.
   * Two that look alike, or nearly alike, are never offered together.
   */
  function numberChoices(value, dp, wrongs, unit = '') {
    const text = v => roundTo(v, dp).toFixed(dp), far = (a, b) => Math.abs(a - b) > 0.04 * Math.max(a, b) && text(a) !== text(b);
    const list = [{ v: value, ok: true }];
    for (const w of wrongs) {
      if (list.length === 4) break;
      if (w.value > 0 && !w.typed && Number.isFinite(w.value) && +text(w.value) > 0 && list.every(x => far(x.v, w.value))) list.push({ v: w.value, ok: false, say: w.say });
    }
    return list.length < 4 ? null : list.sort((a, b) => a.v - b.v).map(x => ({ text: text(x.v) + unit, ok: x.ok, say: x.say || '' }));
  }

  /* ------------------------------------------------------------
     4a. Find a side: sin, cos or tan, x on the top or on the bottom
     ------------------------------------------------------------ */

  /** What goes wrong when x is found from a side `L` and an angle, and what to ask about it. `x` is what the side is called in the question. */
  function sideMistakes(fn, place, t, L, x = 'x') {
    const top = place === 'top', times = f => L * trig(f, t), over = f => L / trig(f, t), F = FN[fn];
    const expr = (f, up) => (up ? `${L} ${f}(${t}°)` : `${L} ÷ ${f}(${t}°)`);
    const wrongFn = (f, up) => ({ value: up ? times(f) : over(f), say: `That matches ${expr(f, up)}. ${cap(FN[f].name)} uses ${thatSide(FN[f].top)} and ${thatSide(FN[f].bottom)}. Which two sides are marked here?` });
    const co = fn === 'sin' ? 'cos' : fn === 'cos' ? 'sin' : 'sin', last = FNS.find(f => f !== fn && f !== co);
    const list = [
      wrongFn(co, top),
      { value: top ? over(fn) : times(fn), say: `That matches ${expr(fn, !top)}. Write ${fn}(${t}°) as a fraction first. Is ${x} on the top or on the bottom?` },
      wrongFn(last, top), wrongFn(co, !top), wrongFn(last, !top),
      { value: L * t / 90, say: `That matches ${L} × ${t}/90. Sides don’t grow in step with the angle. Which function uses ${thatSide(F.top)} and ${thatSide(F.bottom)}?` },
      { value: L / 2, say: 'That is half of ' + L + '. It would only be true for a 30° angle and the right pair of sides.' },
      { value: L * 2, say: 'That is twice ' + L + '. It would only be true for a 30° angle and the right pair of sides.' },
      { value: top ? L * F.of(t) : L / F.of(t), typed: true, say: 'That is what a calculator gives in radians. Set it to degrees and try again.' }
    ];
    return list;
  }

  /** x can't be just anything: a leg is shorter than the hypotenuse. */
  const sizeCheck = (roleX, roleG, L, x) => v => (v <= 0 ? 'A length is greater than 0.'
    : roleX === 'hyp' && v <= L ? `${cap(x)} is the hypotenuse, the longest side. It has to be more than ${L}.`
      : roleG === 'hyp' && v >= L ? `The hypotenuse is ${L}, and it is the longest side. ${cap(x)} has to be less.` : '');

  /** Steps from "which sides are these" to x. Also used by word problems. */
  function sideSteps({ fn, place, t, L, segX, segG, corner, value, dp, unit = '', x = 'x' }) {
    const F = FN[fn], roleX = place === 'top' ? F.top : F.bottom, roleG = place === 'top' ? F.bottom : F.top, f = `${fn}(${t}°)`;
    const ratio = place === 'top' ? `[[{${roleX}:${x}}|{${roleG}:${L}}]]` : `[[{${roleG}:${L}}|{${roleX}:${x}}]]`;
    const both = [segX, segG, corner], roles = { [segX]: roleX, [segG]: roleG };
    const steps = [
      { say: roleX === 'hyp' ? `${part(L, roleG, `the ${t}° angle`)} ${part(x, roleX)}` : `${part(x, roleX, `the ${t}° angle`)} ${part(L, roleG, 'it')}`, show: { hl: both, roles, names: [segX, segG] } },
      { say: `${cap(ROLE[F.top])} and ${ROLE[F.bottom]}: use ${F.name}.`, math: `${fn} = [[{${F.top}:${ROLE[F.top]}}|{${F.bottom}:${ROLE[F.bottom]}}]]`, show: { hl: [segX, segG] } },
      { math: `${f} = ${ratio}`, show: { hl: both } }
    ];
    if (place === 'top') steps.push({ why: `Multiply both sides by ${L}.`, math: `${x} = ${L} ${f}`, show: { hl: [segG, corner] } });
    else steps.push({ why: 'Multiply both sides by x.', math: `x ${f} = ${L}`, show: { hl: both } }, { why: `Divide both sides by ${f}.`, math: `x = [[${L}|${f}]]`, show: { hl: [segG, corner] } });
    steps.push({ math: `${x} ${equals(value, dp)} ${show(value, dp)}${unit}`, end: true, show: { hl: [segX], labels: { [segX]: `${equals(value, dp) === '=' ? '' : '≈ '}${show(value, dp)}${unit}` } } });
    return steps;
  }

  const sideHints = ({ fn, place, t, L }) => [
    `Find the right-angle square. Which side is across from it? Then look from the ${t}° angle.`,
    `What do you know, and what do you want? Which function uses ${thatSide(FN[fn].top)} and ${thatSide(FN[fn].bottom)}?`,
    `Write ${fn}(${t}°) as a fraction. Does x go on the ${place === 'top' ? 'top or on the bottom' : 'bottom or on the top'}?`
  ];

  function buildSide({ fn, place, corner, t, L, turned }, s) {
    const F = FN[fn], roleX = place === 'top' ? F.top : F.bottom, roleG = place === 'top' ? F.bottom : F.top;
    const value = place === 'top' ? L * trig(fn, t) : L / trig(fn, t), dp = s.round;
    if (value < [8, 2, 1][dp] || value > 250 || isTie(value, dp) || (!isExact(value, dp) && [L, t].includes(roundTo(value, dp)))) return null;
    const tri = triangle(t, corner, roleG, L), segX = SIDES[corner][roleX], segG = SIDES[corner][roleG];
    const wrongs = sideMistakes(fn, place, t, L), choices = numberChoices(value, dp, wrongs);
    if (!choices) return null;
    return {
      skill: 'side', kind: { fn: [fn], place }, sig: ['side', fn, place, t, L].join(),
      ask: `Find x ${nearest(dp)}.`,
      fig: { ...drawing(tri, turned, { [segG]: String(L), [segX]: 'x' }, { [corner]: t + '°' }), support: { [segX]: roleX, [segG]: roleG } },
      choices, number: { value, dp, before: 'x =', sample: '7.5', wrongs, check: sizeCheck(roleX, roleG, L, 'x') },
      hints: sideHints({ fn, place, t, L }),
      steps: sideSteps({ fn, place, t, L, segX, segG, corner, value, dp }),
      explore: { AB: tri.AB, A: tri.A, corner }
    };
  }

  SKILL.side.make = (r, s) => buildSide({ fn: r.pick(s.fn), place: r.pick(places(s)), corner: r.pick(corners(s)), t: someAngle(r, s), L: someLength(r, s, s.round ? 5 : 12, s.round ? 30 : 60), turned: view(r, s) }, s);
  /* the two examples to teach first: x/12, then 12/x */
  SKILL.side.first = [
    { fn: 'sin', place: 'top', corner: 'A', t: 35, L: 12 },
    { fn: 'sin', place: 'bottom', corner: 'A', t: 35, L: 12 }
  ];
  SKILL.side.build = buildSide;

  /* ------------------------------------------------------------
     4b. Find an angle from two sides
     ------------------------------------------------------------ */

  const ofDegree = dp => (dp ? `${nearest(dp)} of a degree` : 'to the nearest degree');

  function angleMistakes(fn, n, d) {
    const F = FN[fn], q = n / d, list = [
      { value: 90 - angleOf(fn, q), say: 'That is the other acute angle. Which side is across from x?' }
    ];
    FNS.filter(f => f !== fn).forEach(f => {
      [[q, n, d], [1 / q, d, n]].forEach(([v, a, b]) => { if (f === 'tan' || v < 1) list.push({ value: angleOf(f, v), say: `That matches {inv:${f}}(${a}/${b}). ${cap(FN[f].name)} uses ${thatSide(FN[f].top)} and ${thatSide(FN[f].bottom)}. Which two sides are marked here?` }); });
    });
    list.push(
      { value: 90 * q, say: 'Angles don’t grow in step with the sides. Which function uses the two sides you have?' },
      ...[45, 30, 60, 20, 70].map(a => ({ value: a, say: `Try it: ${fn}(${a}°) is about ${roundTo(trig(fn, a), 2)}, and ${n}/${d} is about ${roundTo(q, 2)}.` })),
      { value: q, typed: true, say: `That is the ratio ${n}/${d}. Which angle has that ${F.name}? Use {inv:${fn}}.` },
      { value: 1 / trig(fn, q), typed: true, say: `{inv:${fn}} is not 1 ÷ ${fn}. It finds the angle whose ${F.name} is ${n}/${d}.` },
      { value: F.back(q), typed: true, say: 'That is the angle in radians. Set the calculator to degrees and try again.' }
    );
    return list.map(w => ({ ...w, value: w.value >= 90 ? NaN : w.value })).filter(w => w.typed || w.value > 0);
  }

  function angleSteps({ fn, n, d, segN, segD, corner, value, dp }) {
    const F = FN[fn], both = [segN, segD, corner];
    return [
      { say: `${part(n, F.top, 'x')} ${part(d, F.bottom, 'x')}`, show: { hl: both, roles: { [segN]: F.top, [segD]: F.bottom }, names: [segN, segD] } },
      { say: `${cap(ROLE[F.top])} and ${ROLE[F.bottom]}: use ${F.name}.`, math: `${fn} = [[{${F.top}:${ROLE[F.top]}}|{${F.bottom}:${ROLE[F.bottom]}}]]`, show: { hl: [segN, segD] } },
      { math: `${fn}(x) = [[{${F.top}:${n}}|{${F.bottom}:${d}}]]`, show: { hl: both } },
      { say: `{inv:${fn}} finds the angle whose ${F.name} is ${n}/${d}. It is not 1/${fn}.`, math: `x = {inv:${fn}}([[${n}|${d}]])`, show: { hl: [corner] } },
      { math: `x ${equals(value, dp)} ${show(value, dp)}°`, end: true, show: { hl: [corner], angles: { [corner]: `${equals(value, dp) === '=' ? '' : '≈ '}${show(value, dp)}°` } } }
    ];
  }

  const angleHints = ({ fn, n, d }) => [
    'Look from x. Which marked side is across from it, which one touches it, and which one is across from the right angle?',
    `Which function uses ${thatSide(FN[fn].top)} and ${thatSide(FN[fn].bottom)}?`,
    `You know that ${fn}(x) = ${n}/${d}. Which calculator button goes from the ratio back to the angle?`
  ];

  const angleNumber = (fn, n, d, value, dp) => ({ value, dp, before: 'x =', after: '°', units: ['°', 'deg', 'degrees', 'degree'], sample: '36.9', wrongs: angleMistakes(fn, n, d), check: v => (v <= 0 || v >= 90 ? 'x is an acute angle, so it is between 0° and 90°.' : '') });

  function buildAngle({ fn, corner, n, d, turned }, s) {
    const F = FN[fn];
    if (fn !== 'tan' && n >= d) return null;
    const value = angleOf(fn, n / d), dp = s.round;
    if (!inReach(value) || isTie(value, dp) || (!isExact(value, dp) && [n, d].includes(roundTo(value, dp))) || (s.nums === 'special' && ![30, 45, 60].some(a => Math.abs(a - value) < 1e-9))) return null;
    const tri = triangle(value, corner, F.bottom, d), segN = SIDES[corner][F.top], segD = SIDES[corner][F.bottom];
    const number = angleNumber(fn, n, d, value, dp), choices = numberChoices(value, dp, number.wrongs, '°');
    if (!choices) return null;
    return {
      skill: 'angle', kind: { fn: [fn] }, sig: ['angle', fn, n, d].join(),
      ask: `Find x ${ofDegree(dp)}.`,
      fig: { ...drawing(tri, turned, { [segN]: String(n), [segD]: String(d) }, { [corner]: 'x' }), support: { [segN]: F.top, [segD]: F.bottom } },
      choices, number,
      hints: angleHints({ fn, n, d }),
      steps: angleSteps({ fn, n, d, segN, segD, corner, value, dp }),
      explore: { AB: tri.AB, A: tri.A, corner }
    };
  }

  SKILL.angle.make = (r, s) => {
    const fn = r.pick(s.fn), n = someLength(r, s, 3, 20), d = s.nums === 'special' ? (fn === 'tan' ? n : 2 * n) : someLength(r, s, 4, 25);
    return buildAngle({ fn, corner: r.pick(corners(s)), n, d, turned: view(r, s) }, s);
  };
  SKILL.angle.first = [{ fn: 'tan', corner: 'A', n: 3, d: 4 }];
  SKILL.angle.build = buildAngle;

  /* ------------------------------------------------------------
     4c. Name the sides
     ------------------------------------------------------------ */

  const LEG = { opp: 'the opposite leg', adj: 'the adjacent leg', hyp: 'the hypotenuse' };

  function buildName({ variant, corner, t, turned, seg }) {
    const tri = triangle(t, corner, 'hyp', 10), S = SIDES[corner], me = '∠' + corner, fig = drawing(tri, turned, {}, { [corner]: '' });
    const roleOf = side => Object.keys(S).find(k => S[k] === side), base = { skill: 'name', kind: { variant }, sig: ['name', variant, corner, t, seg || '', turned.turn, turned.flip].join(), fig, explore: { AB: tri.AB, A: tri.A, corner } };
    const hypStep = { say: `C is the right angle. Across from it is AB, {hyp:the hypotenuse}.`, show: { hl: ['AB', 'C'], roles: { AB: 'hyp' }, names: ['AB'] } };

    if (variant === 'switch') {
      const was = roleOf(seg), from = other(corner), before = Object.keys(S).find(k => SIDES[from][k] === seg);
      return {
        ...base, ask: `From ∠${from}, ${seg} is ${LEG[before]}. Now look from ${me}. What is ${seg}?`,
        choices: ['opp', 'adj', 'hyp'].map(k => ({ text: cap(LEG[k]), ok: k === was, say: k === was ? '' : was === 'hyp' ? `Is ${seg} across from the right angle? Does that change when you look from ${me}?` : k === 'hyp' ? `Find the right-angle square. Is ${seg} across from it?` : `Does ${seg} touch ${me}, or is it across from it?` })),
        hints: [`Put a finger on ${me}. Does ${seg} touch it?`, 'Find the right-angle square. Which side is across from it?'],
        steps: was === 'hyp'
          ? [hypStep, { say: `The right angle didn’t move. AB is {hyp:the hypotenuse} from both corners.`, end: true, show: { hl: ['AB'] } }]
          : [hypStep, { say: was === 'opp' ? `${seg} doesn’t touch ${me}. From here it is {opp:the opposite leg}.` : `${seg} touches ${me}. From here it is {adj:the adjacent leg}.`, end: true, show: { hl: [seg, corner], roles: { [seg]: was }, names: [seg] } }]
      };
    }

    const right = S[variant], choices = ['AB', 'BC', 'AC'].map(side => {
      const k = roleOf(side);
      return { text: side, ok: side === right, say: side === right ? '' : variant === 'hyp' ? `${side} is a side of the right angle. Find the little square. Which side is across from it?` : k === 'hyp' ? `${side} is across from the right angle, so it is the hypotenuse. You need a leg.` : variant === 'opp' ? `${side} touches ${me}. Which leg doesn’t?` : `${side} is across from ${me}. Which leg touches it?` };
    });
    const last = {
      opp: { say: `${right} doesn’t touch ${me}. It is {opp:the opposite leg}.`, end: true, show: { hl: [right, corner], roles: { [right]: 'opp' }, names: [right] } },
      adj: { say: `Of the two legs, ${right} touches ${me}. It is {adj:the adjacent leg}.`, end: true, show: { hl: [right, corner], roles: { [right]: 'adj' }, names: [right] } }
    };
    return {
      ...base, choices, tap: { answer: [right] },
      ask: variant === 'hyp' ? 'Which side is the hypotenuse?' : `Which leg is ${variant === 'opp' ? 'opposite' : 'adjacent to'} ${me}?`,
      hints: variant === 'hyp' ? ['Find the right-angle square. It can be in any corner of the picture.', 'Which side doesn’t touch the right angle?'] : ['Find the right-angle square. The side across from it is the hypotenuse, so it isn’t that one.', `Put a finger on ${me}. Which leg does it touch?`],
      steps: variant === 'hyp'
        ? [{ say: 'The little square marks the right angle, at C.', show: { hl: ['C'] } }, { say: 'Across from it is AB, {hyp:the hypotenuse}. It is the longest side.', end: true, show: { hl: ['AB'], roles: { AB: 'hyp' }, names: ['AB'] } }]
        : [hypStep, last[variant]]
    };
  }

  SKILL.name.make = (r, s) => buildName({ variant: s.variant || r.pick(['opp', 'adj', 'hyp', 'opp', 'adj', 'switch', 'switch']), corner: r.pick(corners(s)), t: 5 * r.int(5, 13), turned: view(r, s), seg: r.pick(['BC', 'AC', 'BC', 'AC', 'AB']) }, s);
  SKILL.name.first = [{ variant: 'opp', corner: 'A', t: 35 }, { variant: 'opp', corner: 'B', t: 55 }];
  SKILL.name.build = m => buildName(m.variant === 'switch' ? m : { ...m, seg: null });

  /* ------------------------------------------------------------
     4d. Choose sin, cos or tan
     ------------------------------------------------------------ */

  function buildPick({ fn, place, corner, t, L, turned }) {
    const F = FN[fn], roleX = place === 'top' ? F.top : F.bottom, roleG = place === 'top' ? F.bottom : F.top, S = SIDES[corner];
    const tri = triangle(t, corner, roleG, L), segX = S[roleX], segG = S[roleG], steps = sideSteps({ fn, place, t, L, segX, segG, corner, value: 1, dp: 0 });
    return {
      skill: 'pick', kind: {}, sig: ['pick', fn, place, t, L].join(),
      ask: `Which function connects ${t}°, ${L} and x?`,
      fig: { ...drawing(tri, turned, { [segG]: String(L), [segX]: 'x' }, { [corner]: t + '°' }), support: { [segX]: roleX, [segG]: roleG } },
      choices: FNS.map(f => ({ text: f, ok: f === fn, say: f === fn ? '' : `${cap(FN[f].name)} uses ${thatSide(FN[f].top)} and ${thatSide(FN[f].bottom)}. From the ${t}° angle, which sides are ${L} and x?` })),
      hints: [`Find the right-angle square. Is ${L} or x across from it?`, `Now look from the ${t}° angle. Which marked side is across from it, and which one touches it?`],
      steps: [steps[0], { ...steps[1], show: { hl: [segX, segG] } }, { ...steps[2], end: true }],
      explore: { AB: tri.AB, A: tri.A, corner }
    };
  }

  SKILL.pick.make = (r, s) => buildPick({ fn: r.pick(s.fn), place: r.pick(['top', 'bottom']), corner: r.pick(corners(s)), t: someAngle(r, s), L: someLength(r, s, 4, 30), turned: view(r, s) });
  SKILL.pick.first = [{ fn: 'cos', place: 'top', corner: 'A', t: 40, L: 9 }];
  SKILL.pick.build = buildPick;

  /* ------------------------------------------------------------
     4e. Write the ratio, with the names of the sides
     ------------------------------------------------------------ */

  const frac = (a, b) => `[[${a}|${b}]]`;
  const roleFrac = fn => frac(c(FN[fn].top, ROLE[FN[fn].top]), c(FN[fn].bottom, ROLE[FN[fn].bottom]));
  const inWords = fn => `${ROLE[FN[fn].top]} over ${ROLE[FN[fn].bottom]}`;

  /** A question that leads to a side with this part. */
  const leadTo = (role, me) => (role === 'hyp' ? 'Which side is across from the right angle?' : role === 'opp' ? `Which leg doesn’t touch ${me}?` : `Which leg touches ${me}?`);

  /** Is top/bottom the ratio, and if it isn't, which of the two needs another look? */
  function judgeRatio({ fn, corner }, top, bottom) {
    const F = FN[fn], S = SIDES[corner], me = '∠' + corner, want = [S[F.top], S[F.bottom]];
    if (top === want[0] && bottom === want[1]) return { ok: true };
    if (top === bottom) return { ok: false, say: 'A side over itself is always 1. Use two different sides.' };
    if (top === want[1] && bottom === want[0]) return { ok: false, say: `Those are the right two sides, upside down. The top is ${thatSide(F.top)}. ${leadTo(F.top, me)}` };
    if (top === want[0]) return { ok: false, say: `The top is right. The bottom is ${thatSide(F.bottom)}. ${leadTo(F.bottom, me)}` };
    if (bottom === want[1]) return { ok: false, say: `The bottom is right. The top is ${thatSide(F.top)}. ${leadTo(F.top, me)}` };
    return { ok: false, say: `Start with the top. It is ${thatSide(F.top)}. ${leadTo(F.top, me)}` };
  }

  function buildRatio({ fn, corner, t, turned, order }) {
    const F = FN[fn], S = SIDES[corner], me = '∠' + corner, tri = triangle(t, corner, 'hyp', 10), top = S[F.top], bottom = S[F.bottom], third = S[['opp', 'adj', 'hyp'].find(k => k !== F.top && k !== F.bottom)];
    const pairs = [[top, bottom], [bottom, top], fn === 'tan' ? [top, third] : [third, bottom], fn === 'tan' ? [bottom, third] : [top, third]];
    const said = role => (role === 'hyp' ? 'the {hyp:hypotenuse}' : role === 'opp' ? '{opp:opposite}' : '{adj:adjacent}');
    return {
      skill: 'ratio', kind: { fn: [fn] }, sig: ['ratio', fn, corner, t, turned.turn, turned.flip].join(),
      ask: { on: `Write ${fn} ${corner} as a fraction of two sides.`, off: `From ${me}, write ${inWords(fn)} as a fraction of two sides.` },
      fig: { ...drawing(tri, turned, {}, { [corner]: '' }), support: Object.fromEntries(Object.entries(S).map(([k, v]) => [v, k])) },
      choices: (order || [2, 0, 3, 1]).map(i => pairs[i]).map(([a, b]) => ({ text: frac(a, b), ...judgeRatio({ fn, corner }, a, b) })).map(x => ({ say: '', ...x })),
      build: { fn, corner, answer: [top, bottom], before: { on: `${fn} ${corner} =`, off: '' } },
      hints: ['Find the right-angle square. Which side is across from it?', `Put a finger on ${me}. Which leg does it touch?`, { on: `${cap(F.name)} is ${inWords(fn)}. Which side goes on the top?`, off: `Which side goes on the top, ${ROLE[F.top]} or ${ROLE[F.bottom]}?` }],
      steps: [
        { say: `From ${me}, ${top} is ${said(F.top)} and ${bottom} is ${said(F.bottom)}.`, show: { hl: [top, bottom, corner], roles: { [top]: F.top, [bottom]: F.bottom }, names: [top, bottom] } },
        { say: { on: `${cap(F.name)} is ${inWords(fn)}.`, off: `${cap(ROLE[F.top])} goes on the top.` }, math: { on: `${fn} = ${roleFrac(fn)}`, off: roleFrac(fn) }, show: { hl: [top, bottom] } },
        { math: { on: `${fn} ${corner} = ${frac(c(F.top, top), c(F.bottom, bottom))}`, off: `${roleFrac(fn)} = ${frac(c(F.top, top), c(F.bottom, bottom))}` }, end: true, show: { hl: [top, bottom] } }
      ],
      explore: { AB: tri.AB, A: tri.A, corner }
    };
  }

  /* the pairs of function and corner take turns, so a set doesn't ask for sin A three times in a row */
  SKILL.ratio.make = (r, s, n) => {
    const all = s.fn.flatMap(fn => corners(s).map(corner => ({ fn, corner }))), order = s.seed ? core.random('ratio' + s.seed).shuffle(all) : all;
    return buildRatio({ ...(n === undefined ? r.pick(all) : order[n % order.length]), t: 5 * r.int(5, 13), turned: view(r, s), order: r.shuffle([0, 1, 2, 3]) });
  };
  /* one triangle, both corners */
  SKILL.ratio.first = [{ fn: 'sin', corner: 'A', t: 35 }, { fn: 'sin', corner: 'B', t: 55 }];
  SKILL.ratio.build = buildRatio;

  /* ------------------------------------------------------------
     4f. Find the value of a ratio
     ------------------------------------------------------------ */

  const TRIPLES = [[3, 4, 5], [5, 12, 13], [8, 15, 17], [7, 24, 25], [20, 21, 29]];
  const gcd = (a, b) => (b ? gcd(b, a % b) : a);
  const lowest = (n, d) => { const g = gcd(n, d); return [n / g, d / g]; };
  const lowFrac = (n, d) => frac(...lowest(n, d));

  /** A right triangle with whole sides. opp and adj are for the angle at `corner`. */
  const whole = (opp, adj, hyp, corner) => triangle(angleOf('sin', opp / hyp), corner, 'hyp', hyp);

  function buildValue({ fn, corner, opp, adj, hyp, hide, turned, order }, s) {
    const F = FN[fn], S = SIDES[corner], me = '∠' + corner, len = { opp, adj, hyp }, tri = whole(opp, adj, hyp, corner), n = len[F.top], d = len[F.bottom], value = n / d, exact = s.as === 'fraction', dp = 3;
    const third = ['opp', 'adj', 'hyp'].find(k => k !== F.top && k !== F.bottom), gone = hide ? (hide === 'bottom' ? F.bottom : F.top) : null;
    if (!exact && isTie(value, dp)) return null;
    const labels = Object.fromEntries(['hyp', 'opp', 'adj'].filter(k => k !== gone).map(k => [S[k], String(len[k])]));
    const mistakes = [[d, n], fn === 'tan' ? [opp, hyp] : [len[third], d], fn === 'tan' ? [adj, hyp] : [n, len[third]], fn === 'tan' ? [hyp, opp] : [len[third], n]].map(([a, b], i) => ({
      a, b, value: a / b,
      say: i === 0 ? `Those are the right two sides, upside down. The top is ${thatSide(F.top)}. ${leadTo(F.top, me)}` : `That is ${a}/${b}. This ratio is ${thatSide(F.top)} over ${thatSide(F.bottom)}. ${leadTo(a === n ? F.bottom : F.top, me)}`
    }));
    const choices = exact ? order.map(i => (i ? { text: lowFrac(mistakes[i - 1].a, mistakes[i - 1].b), ok: false, say: mistakes[i - 1].say } : { text: lowFrac(n, d), ok: true, say: '' })) : numberChoices(value, dp, mistakes);
    if (!choices) return null;
    const f = `${fn} ${corner}`, half = frac(c(F.top, n), c(F.bottom, d)), low = lowest(n, d), result = exact ? (low[0] === n ? '' : ' = ' + frac(...low)) : ` ${equals(value, dp)} ${show(value, dp)}`;
    const [p, q] = ['opp', 'adj', 'hyp'].filter(k => k !== gone), missing = gone && (gone === 'hyp'
      ? { say: `Find ${S.hyp} first. The two legs are ${opp} and ${adj}.`, math: `${opp}² + ${adj}² = ${hyp}²`, show: { hl: [S.hyp], labels: { [S.hyp]: String(hyp) } } }
      : { say: `Find ${S[gone]} first. It is a leg.`, math: `${hyp}² − ${len[p === 'hyp' ? q : p]}² = ${len[gone]}²`, show: { hl: [S[gone]], labels: { [S[gone]]: String(len[gone]) } } });
    const want = exact ? 'as a fraction' : nearest(dp);
    return {
      skill: 'value', kind: { fn: [fn] }, sig: ['value', fn, opp, adj, hyp, hide || ''].join(),
      ask: { on: `Find ${f} ${want}.`, off: `From ${me}, find ${inWords(fn)} ${want}.` },
      fig: { ...drawing(tri, turned, labels, { [corner]: '' }), support: Object.fromEntries(Object.entries(S).map(([k, v]) => [v, k])) },
      choices, number: { value, dp, exact, fixed: !exact, before: { on: `${f} =`, off: '' }, sample: '0.385', wrongs: mistakes },
      hints: [...(gone ? [`One side isn’t marked. How can you find it from the other two?`] : []), `Put a finger on ${me}. Which side is across from it, and which leg touches it?`, { on: `${cap(F.name)} is ${inWords(fn)}. Which number is on the top?`, off: `Which number is ${ROLE[F.top]}, and which is ${ROLE[F.bottom]}?` }],
      steps: [
        ...(missing ? [missing] : []),
        { say: `${part(n, F.top, me)} ${part(d, F.bottom, me)}`, show: { hl: [S[F.top], S[F.bottom], corner], roles: { [S[F.top]]: F.top, [S[F.bottom]]: F.bottom }, names: [S[F.top], S[F.bottom]] } },
        { math: { on: `${f} = ${roleFrac(fn)}`, off: roleFrac(fn) }, show: { hl: [S[F.top], S[F.bottom]] } },
        { math: { on: `${f} = ${half}${result}`, off: `${half}${result}` }, end: true, show: { hl: [S[F.top], S[F.bottom]] } }
      ],
      explore: { AB: tri.AB, A: tri.A, corner }
    };
  }

  SKILL.value.make = (r, s) => {
    const easy = s.level === 'supported', [a, b, h] = r.pick(easy ? TRIPLES.slice(0, 3) : TRIPLES), k = r.int(1, easy ? 2 : Math.max(1, Math.floor(60 / h))), swap = r.chance(0.5);
    return buildValue({ fn: r.pick(s.fn), corner: r.pick(corners(s)), opp: k * (swap ? b : a), adj: k * (swap ? a : b), hyp: k * h, hide: s.level === 'challenge' ? r.pick(['top', 'bottom']) : null, turned: view(r, s), order: r.shuffle([0, 1, 2, 3]) }, s);
  };
  SKILL.value.first = [{ fn: 'sin', corner: 'A', opp: 6, adj: 8, hyp: 10, hide: null, order: [2, 0, 3, 1], level: ['supported', 'standard'] }];
  SKILL.value.build = buildValue;

  /* ------------------------------------------------------------
     4g. Predict and compare
     ------------------------------------------------------------ */

  const TIMES = { 2: ['twice as long', 'It doubles', 'It is cut in half'], 3: ['3 times as long', 'It is 3 times as big', 'It is one third as big'], 0.5: ['half as long', 'It doubles', 'It is cut in half'] };
  const STRAIGHT = { turn: 0, flip: false };
  const points = tri => ({ A: [0, 0], B: [tri.AC, tri.BC], C: [tri.AC, 0] });

  /** The points after a change. `corner` stays where it is. */
  function moved(tri, next, corner) {
    const a = points(tri)[corner], to = points(next), b = to[corner];
    return Object.fromEntries(Object.entries(to).map(([k, [x, y]]) => [k, [x + a[0] - b[0], y + a[1] - b[1]]]));
  }

  function resizeQuestion({ fn, corner, t, L, k }) {
    const F = FN[fn], tri = triangle(t, corner, 'hyp', L), big = triangle(t, corner, 'hyp', L * k), [how, up, down] = TIMES[k], top = SIDES[corner][F.top], bottom = SIDES[corner][F.bottom];
    const wrong = 'Look at the top and the bottom of the fraction. What happens to each one?';
    return {
      kind: { variant: 'resize' }, sig: ['predict', 'resize', fn, corner, t, L, k].join(),
      ask: { on: `Every side becomes ${how}. What happens to ${fn}(${t}°)?`, off: `Every side becomes ${how}. What happens to ${inWords(fn)}?` },
      fig: { ...drawing(tri, STRAIGHT, { AB: String(L) }, { [corner]: t + '°' }), after: { pts: moved(tri, big, corner), labels: { AB: String(L * k) } } },
      choices: [{ text: up, ok: false, say: wrong }, { text: down, ok: false, say: wrong }, { text: 'It stays the same', ok: true, say: '' }],
      hints: ['Do the angles change?', `If AB goes from ${L} to ${L * k}, what happens to the other two sides?`],
      steps: [
        { say: 'Dashed is before. The angles didn’t change, so it is the same shape.', show: { hl: ['A', 'B', 'C'], after: true } },
        { say: `Top and bottom are both multiplied by ${k === 0.5 ? '½' : k}.`, math: `${frac(`${k === 0.5 ? '½' : k} · ${ROLE[F.top]}`, `${k === 0.5 ? '½' : k} · ${ROLE[F.bottom]}`)} = ${roleFrac(fn)}`, show: { hl: [top, bottom], roles: { [top]: F.top, [bottom]: F.bottom } } },
        { math: { on: `${fn}(${t}°) stays the same.`, off: 'It stays the same.' }, end: true, show: { hl: [corner] } }
      ],
      explore: { AB: tri.AB, A: tri.A, corner }
    };
  }

  function growQuestion({ fn, corner, t, to, L }) {
    const F = FN[fn], S = SIDES[corner], tri = triangle(t, corner, 'hyp', L), next = triangle(to, corner, 'hyp', L), up = fn !== 'cos', v = d => trig(fn, d);
    const wrong = `AB stays ${L}. As ∠${corner} opens, does ${S[F.top]} get longer or shorter?`;
    return {
      kind: { variant: 'grow' }, sig: ['predict', 'grow', fn, corner, t, to, L].join(),
      ask: { on: `AB stays ${L}. ∠${corner} grows from ${t}° to ${to}°. What happens to ${fn} ${corner}?`, off: `AB stays ${L}. ∠${corner} grows from ${t}° to ${to}°. What happens to ${inWords(fn)}?` },
      fig: { ...drawing(tri, STRAIGHT, { AB: String(L) }, { [corner]: t + '°' }), after: { pts: moved(tri, next, corner), labels: { AB: String(L) }, angles: { [corner]: to + '°' } } },
      choices: [{ text: 'It gets bigger', ok: up, say: up ? '' : wrong }, { text: 'It gets smaller', ok: !up, say: up ? wrong : '' }, { text: 'It stays the same', ok: false, say: `The angle changed, so this isn’t the same shape. Does ${S[F.top]} keep its length?` }],
      hints: [`Which side can’t change?`, `As ∠${corner} opens, which leg gets longer?`],
      steps: [
        { say: `Dashed is before. ${S.opp} got longer and ${S.adj} got shorter.`, show: { hl: [S.opp, S.adj], after: true, roles: { [S.opp]: 'opp', [S.adj]: 'adj' } } },
        { say: fn === 'tan' ? 'The top grows and the bottom shrinks.' : fn === 'sin' ? 'The top grows and the bottom stays.' : 'The top shrinks and the bottom stays.', math: roleFrac(fn), show: { hl: [S[F.top], S[F.bottom]] } },
        { say: { on: `Work out ${fn}(${t}°), then ${fn}(${to}°).`, off: `Work it out for ${t}°, then for ${to}°.` }, math: `From ${show(v(t), 3)} to ${show(v(to), 3)}`, show: { hl: [corner] } },
        { math: up ? 'It gets bigger.' : 'It gets smaller.', end: true, show: { hl: [S[F.top], S[F.bottom]] } }
      ],
      explore: { AB: tri.AB, A: tri.A, corner }
    };
  }

  /** fn from one corner is known. What is fn2 from the other? */
  function switchQuestion({ fn, fn2, corner, opp, adj, hyp, order }) {
    const from = other(corner), F = FN[fn], G = FN[fn2], now = { opp, adj, hyp }, was = { opp: adj, adj: opp, hyp }, tri = whole(opp, adj, hyp, corner), S = SIDES[corner];
    const n = now[G.top], d = now[G.bottom], start = lowFrac(was[F.top], was[F.bottom]), all = [[opp, hyp], [adj, hyp], [opp, adj], [adj, opp], [hyp, adj], [hyp, opp]].filter(([a, b]) => a * d !== b * n);
    const near = all.sort((x, y) => ([x[0], x[1]].includes(n) || [x[0], x[1]].includes(d) ? 0 : 1) - ([y[0], y[1]].includes(n) || [y[0], y[1]].includes(d) ? 0 : 1)).slice(0, 3);
    return {
      kind: { variant: 'switch' }, sig: ['predict', 'switch', fn, fn2, corner, opp, adj, hyp].join(),
      ask: { on: `${fn} ${from} = ${start}. What is ${fn2} ${corner}?`, off: `From ∠${from}, ${inWords(fn)} is ${start}. From ∠${corner}, what is ${inWords(fn2)}?` },
      fig: drawing(tri, STRAIGHT, { AB: String(hyp), [S.opp]: String(opp), [S.adj]: String(adj) }, { [corner]: '' }),
      choices: order.map(i => (i ? { text: lowFrac(...near[i - 1]), ok: false, say: `Look from ∠${corner}. This ratio is ${thatSide(G.top)} over ${thatSide(G.bottom)}. ${leadTo(G.top, '∠' + corner)}` } : { text: lowFrac(n, d), ok: true, say: '' })),
      hints: [`Look from ∠${corner} now. Which leg touches it?`, `Which two legs trade places when you move from ∠${from} to ∠${corner}?`],
      steps: [
        { say: 'The triangle didn’t move. The two legs trade names.', show: { hl: [S.opp, S.adj, corner], roles: { [S.opp]: 'opp', [S.adj]: 'adj' }, names: [S.opp, S.adj] } },
        { math: { on: `${fn2} ${corner} = ${roleFrac(fn2)}`, off: roleFrac(fn2) }, show: { hl: [S[G.top], S[G.bottom]], roles: { [S[G.top]]: G.top, [S[G.bottom]]: G.bottom } } },
        { math: { on: `${fn2} ${corner} = ${lowFrac(n, d)}`, off: lowFrac(n, d) }, end: true, show: { hl: [S[G.top], S[G.bottom]] } }
      ],
      explore: { AB: tri.AB, A: tri.A, corner }
    };
  }

  const PREDICT = { resize: resizeQuestion, grow: growQuestion, switch: switchQuestion };
  const buildPredict = m => ({ skill: 'predict', ...PREDICT[m.variant](m) });

  SKILL.predict.make = (r, s) => {
    const variant = s.variant || r.pick(['resize', 'grow', 'switch']), fn = r.pick(s.fn), corner = r.pick(corners(s));
    if (variant === 'switch') { const [a, b, hyp] = r.pick(TRIPLES), k = r.int(1, Math.max(1, Math.floor(40 / hyp))), flip = r.chance(0.5); return buildPredict({ variant, fn, fn2: r.pick(s.fn), corner, opp: k * (flip ? b : a), adj: k * (flip ? a : b), hyp: k * hyp, order: r.shuffle([0, 1, 2, 3]) }); }
    if (variant === 'grow') { const t = 5 * r.int(4, 11); return buildPredict({ variant, fn, corner, t, to: t + 5 * r.int(3, Math.min(6, 15 - t / 5)), L: r.int(5, 20) }); }
    return buildPredict({ variant, fn, corner, t: 5 * r.int(5, 13), L: 2 * r.int(2, 10), k: r.pick([2, 3, 0.5]) });
  };
  SKILL.predict.first = [{ variant: 'resize', fn: 'sin', corner: 'A', t: 30, L: 10, k: 2 }, { variant: 'grow', fn: 'cos', corner: 'A', t: 30, to: 50, L: 10 }, { variant: 'switch', fn: 'sin', fn2: 'cos', corner: 'B', opp: 4, adj: 3, hyp: 5, order: [1, 0, 2, 3] }];
  SKILL.predict.build = buildPredict;

  /* ------------------------------------------------------------
     4h. Heights and area, in a triangle with no right angle
     The triangle is A, B, D. C is the foot of the height from B:
     on AD, or past D on the same line.
     ------------------------------------------------------------ */

  function slanted({ A, AB, AD, turned }, open) {
    const AC = AB * Math.cos(rad(A)), h = AB * Math.sin(rad(A)), past = AC > AD;
    return {
      AC, h, past,
      fig: {
        pts: { A: [0, 0], B: [AC, h], C: [AC, 0], D: [AD, 0] }, view: turned, fill: 'ABD', sides: ['AB', 'BD', 'AD', 'BC'], thin: past ? ['DC'] : [], right: ['CBA'], inside: ['BC'],
        hidden: open ? {} : { BC: 1, DC: 1, CBA: 1, C: 1 }, labels: {}, angles: [{ at: 'A', text: A + '°', on: true, arms: ['B', past ? 'D' : 'C'] }],       // its number stays clear of the height, drawn or not
        extra: open ? `BC meets the line through A and D at a right angle, at C.${past ? ' C is outside the triangle, past D.' : ''}` : ''
      }
    };
  }

  /** No right angle hiding in it, and nothing close enough to one to be taken for it. */
  function isSlanted(A, AB, AD) {
    const AC = AB * Math.cos(rad(A)), h = AB * Math.sin(rad(A)), D = deg(Math.atan2(h, AD - AC)), B = 180 - A - D;
    return Math.abs(D - 90) > 14 && Math.abs(B - 90) > 6 && B > 14 && D > 20 && D < 148;
  }

  const HEIGHT = {
    which(m) {
      const { fig, past } = slanted(m, true), say = { AB: 'AB leans. A height meets the base at a right angle. Where is the little square?', BD: 'BD leans. A height meets the base at a right angle. Where is the little square?', AD: 'AD is the base. The height goes up from its line to B.' };
      fig.angles = [];
      return {
        ask: 'Which segment is the height from B to the line AD?', fig, tap: { answer: ['BC'] },
        choices: ['AB', 'BC', 'BD', 'AD'].map(x => ({ text: x, ok: x === 'BC', say: say[x] || '' })),
        hints: ['A height meets the base at a right angle. Where is the right-angle square?', 'A height can be outside the triangle.'],
        steps: [{ say: 'A height makes a right angle with the line of the base. The little square is at C.', show: { hl: ['C'] } }, { say: `BC is the height.${past ? ' It is outside the triangle, and that is fine.' : ''}`, end: true, show: { hl: ['BC', 'C'] } }]
      };
    },
    claim(m) {
      const { fig, h } = slanted(m, true), { A, AB, AD, claim } = m, seg = claim ? 'BC' : 'BD', BD = Math.hypot(h, AD - AB * Math.cos(rad(A))), q = (claim ? h : BD) / AB, sin = trig('sin', A), num = v => `${equals(v, 3)} ${show(v, 3)}`;
      fig.labels = { AB: String(AB) };
      return {
        ask: { on: `Is ${frac(seg, 'AB')} equal to sin(${A}°)?`, off: `Is ${frac(seg, 'AB')} opposite over hypotenuse for ∠A?` }, fig,
        choices: [{ text: 'Yes', ok: !!claim, say: claim ? '' : 'Opposite and hypotenuse are sides of a right triangle. Is BD a side of one?' }, { text: 'No', ok: !claim, say: claim ? 'Look at triangle ABC. Where is its right angle?' : '' }],
        hints: ['Which triangle in the picture has a right angle?', 'In that triangle, which side is across from ∠A?'],
        steps: [
          { say: 'Opposite and hypotenuse belong to a right triangle. Here that is ABC.', show: { hl: ['AB', 'BC', 'C'] } },
          { say: 'In ABC, BC is {opp:opposite} ∠A and AB is the {hyp:hypotenuse}.', math: { on: `sin(${A}°) = [[{opp:BC}|{hyp:AB}]] ${num(sin)}`, off: `[[{opp:BC}|{hyp:AB}]] ${num(sin)}` }, show: { hl: ['BC', 'AB'], roles: { BC: 'opp', AB: 'hyp' } } },
          claim ? { math: 'Yes, they are equal.', end: true, show: { hl: ['BC', 'AB'] } } : { say: 'BD leans, so it is longer than BC.', math: `No. ${frac('BD', 'AB')} ${num(q)}`, end: true, show: { hl: ['BD'] } }
        ]
      };
    },
    find(m, s) {
      const { fig, h } = slanted(m, true), { A, AB } = m, dp = s.round, wrongs = sideMistakes('sin', 'top', A, AB, 'h');
      if (isTie(h, dp) || h < [8, 2, 1][dp] || (!isExact(h, dp) && [A, AB].includes(roundTo(h, dp)))) return null;
      fig.labels = { AB: String(AB), BC: 'h' };
      return {
        ask: `Find the height h ${nearest(dp)}.`, fig, choices: numberChoices(h, dp, wrongs), number: { value: h, dp, before: 'h =', sample: '7.5', wrongs, check: sizeCheck('opp', 'hyp', AB, 'h') },
        hints: ['Which triangle in the picture has a right angle?', `In that triangle, look from ${A}°. What is h, and what is ${AB}?`],
        steps: [{ say: 'The height makes a right triangle, ABC.', show: { hl: ['BC', 'AB', 'C'] } }, ...sideSteps({ fn: 'sin', place: 'top', t: A, L: AB, segX: 'BC', segG: 'AB', corner: 'A', value: h, dp, x: 'h' }).map(x => ({ ...x, show: { ...x.show, names: [] } }))]       // no room for the words on both sides of a height
      };
    },
    area(m, s) {
      const { fig, h } = slanted(m, false), { A, AB, AD } = m, dp = s.round, value = AD * h / 2, f = `sin(${A}°)`;
      if (isTie(value, dp) || value < [8, 2, 1][dp] || (!isExact(value, dp) && [A, AB, AD].includes(roundTo(value, dp)))) return null;
      fig.labels = { AB: String(AB), AD: String(AD) };
      const wrongs = [
        { value: AD * h, say: 'That is base times height. What part of that rectangle does the triangle fill?' },
        { value: AB * AD / 2, say: `That uses ${AB} as the height. That side leans. How far is B from the line AD, straight down?` },
        { value: AD * AB * trig('cos', A) / 2, say: `That matches cos(${A}°). Is the height across from the ${A}° angle, or next to it?` },
        { value: AB * AD, say: 'That is two sides multiplied. A triangle needs a base and a height, and half of that.' },
        { value: AD * AB * Math.tan(rad(A)) / 2, say: `That matches tan(${A}°). In the right triangle the height makes, which side is ${AB}?` },
        { value: AD * AB * Math.sin(A) / 2, typed: true, say: 'That is what a calculator gives in radians. Set it to degrees and try again.' }
      ];
      return {
        ask: `Find the area ${nearest(dp)}.`, fig, choices: numberChoices(value, dp, wrongs), number: { value, dp, before: 'Area =', units: ['square units', 'sq units', 'units²', 'sq. units'], sample: '24.5', wrongs },
        hints: ['What do you need for the area, besides the base?', 'Draw the height from B. Which right triangle does it make?', `In that right triangle, ${AB} is the longest side. What is across from ${A}°?`],
        steps: [
          { say: 'Draw the height from B to the line AD.', show: { hl: ['BC', 'C'], add: ['BC', 'DC', 'CBA', 'C'], labels: { BC: 'h' } } },
          { say: `h is {opp:opposite} ${A}°. ${AB} is the {hyp:hypotenuse}.`, math: `${f} = [[{opp:h}|{hyp:${AB}}]]`, show: { hl: ['BC', 'AB', 'A'], roles: { BC: 'opp', AB: 'hyp' } } },
          { math: `h = ${AB} ${f}`, why: `Multiply both sides by ${AB}.`, show: { hl: ['BC'] } },
          { say: 'Area is half of base times height.', math: `Area = [[1|2]] · ${AD} · ${AB} ${f}`, show: { hl: ['AD', 'BC'] } },
          { math: `Area ${equals(value, dp)} ${show(value, dp)}`, end: true, show: { hl: ['AD', 'BC'] } }
        ]
      };
    }
  };

  function buildHeight(m, s) {
    if (!isSlanted(m.A, m.AB, m.AD)) return null;
    const q = HEIGHT[m.variant](m, s);
    if (!q || !q.choices) return null;
    return { skill: 'height', kind: { variant: m.variant }, sig: ['height', m.variant, m.A, m.AB, m.variant === 'find' ? '' : m.AD, m.claim || ''].join(), ...q, explore: { AB: m.AB, A: m.A, corner: 'A' } };
  }

  SKILL.height.make = (r, s) => {
    const variant = s.variant || r.pick(['which', 'claim', 'find', 'find', 'area', 'area']), t = someAngle(r, s), A = Math.max(25, Math.min(65, t)), AB = someLength(r, s, s.round ? 5 : 10, 24);
    const past = s.level === 'supported' ? false : r.chance(s.level === 'challenge' ? 0.75 : 0.45), wish = AB * Math.cos(rad(A)) * (past ? 0.45 + 0.35 * r.next() : 1.3 + 0.6 * r.next());
    const AD = s.nums === 'decimal' ? Math.round(wish * 10) / 10 : Math.max(2, Math.round(wish));
    return buildHeight({ variant, A, AB, AD, claim: r.chance(0.35), turned: view(r, s) }, s);
  };
  SKILL.height.first = [{ variant: 'which', A: 40, AB: 10, AD: 11 }, { variant: 'claim', A: 30, AB: 10, AD: 5 * Math.sqrt(3) / 2, claim: false }, { variant: 'find', A: 40, AB: 12, AD: 14 }, { variant: 'area', A: 30, AB: 8, AD: 10 }];
  SKILL.height.build = buildHeight;

  /* ------------------------------------------------------------
     4i. Word problems
     The angle at the ground is at A, the top is at B, and C is
     straight below B.
     ------------------------------------------------------------ */

  const UNITS = { ft: { one: 'foot', many: 'feet', also: ['ft', 'feet', 'foot'] }, m: { one: 'meter', many: 'meters', also: ['m', 'meters', 'meter'] } };
  const LEVEL_GROUND = 'The ground is level.', WALL = 'The ground is level and the wall goes straight up.', POLE = 'The ground is level and the pole stands straight up.', TREE = 'The ground is level and the tree stands straight up.';

  /* t and L: the angles and lengths that are true to life. special: which of 30, 45 and 60 are. up: added to the height, for two-step problems */
  const STORIES = [
    { id: 'ladder-up', fn: 'sin', place: 'top', unit: 'ft', t: [62, 75], special: [60], L: [8, 24], note: WALL, wall: true, what: { AB: 'ladder' }, text: (t, L) => `A ${L}-foot ladder leans against a wall. It makes a ${t}° angle with the ground. How high up the wall does it reach?` },
    { id: 'ladder-out', fn: 'cos', place: 'top', unit: 'ft', t: [62, 75], special: [60], L: [10, 30], note: WALL, wall: true, what: { AB: 'ladder' }, text: (t, L) => `A ${L}-foot ladder leans against a wall. It makes a ${t}° angle with the ground. How far is its bottom end from the wall?` },
    { id: 'zip-out', fn: 'cos', place: 'top', unit: 'm', t: [15, 28], special: [30], L: [20, 60], note: LEVEL_GROUND, what: { AB: 'zip line' }, text: (t, L) => `A straight zip line is ${L} meters long. It makes a ${t}° angle with the ground. How far apart are its ends, measured along the ground?` },
    { id: 'ramp-up', fn: 'sin', place: 'top', unit: 'ft', t: [16, 30], special: [30], L: [8, 24], note: LEVEL_GROUND, what: { AB: 'ramp' }, text: (t, L) => `A skateboard ramp is ${L} feet long. It makes a ${t}° angle with the ground. How high is its top end?` },
    { id: 'wire-up', fn: 'sin', place: 'bottom', unit: 'ft', t: [40, 65], special: [45, 60], L: [15, 50], note: POLE, what: { AB: 'wire', BC: 'pole' }, text: (t, L) => `A straight wire runs from the top of a ${L}-foot pole to the ground. It makes a ${t}° angle with the ground. How long is the wire?` },
    { id: 'ramp-long', fn: 'sin', place: 'bottom', unit: 'ft', t: [16, 30], special: [30], L: [3, 9], note: LEVEL_GROUND, what: { AB: 'ramp' }, text: (t, L) => `The top end of a skateboard ramp is ${L} feet high. The ramp makes a ${t}° angle with the ground. How long is the ramp?` },
    { id: 'wire-out', fn: 'cos', place: 'bottom', unit: 'ft', t: [40, 65], special: [45, 60], L: [10, 40], note: POLE, what: { AB: 'wire', BC: 'pole' }, text: (t, L) => `A straight wire runs from the top of a pole to a point on the ground ${L} feet from the pole. It makes a ${t}° angle with the ground. How long is the wire?` },
    { id: 'roof', fn: 'cos', place: 'bottom', unit: 'ft', t: [16, 35], special: [30], L: [8, 24], note: 'The roof is one straight slope over the whole width.', what: { AB: 'roof', AC: 'width' }, text: (t, L) => `A shed is ${L} feet wide. Its roof rises at a ${t}° angle from one side to the other. How long is the slanted roof?` },
    { id: 'shadow-up', fn: 'tan', place: 'top', unit: 'ft', t: [25, 65], special: [30, 45, 60], L: [10, 60], note: TREE, what: { AC: 'shadow', BC: 'tree' }, text: (t, L) => `A tree’s shadow is ${L} feet long. The sun’s rays make a ${t}° angle with the ground. How tall is the tree?` },
    { id: 'shadow-out', fn: 'tan', place: 'bottom', unit: 'ft', t: [25, 65], special: [30, 45, 60], L: [10, 60], note: TREE, what: { AC: 'shadow', BC: 'tree' }, text: (t, L) => `A tree is ${L} feet tall. The sun’s rays make a ${t}° angle with the ground. How long is the tree’s shadow?` },
    { id: 'building-out', fn: 'tan', place: 'bottom', unit: 'm', t: [25, 65], special: [30, 45, 60], L: [15, 60], note: 'The ground is level and the building goes straight up.', wall: true, what: { BC: 'building' }, text: (t, L) => `From a point on the ground, the angle of elevation to the top of a ${L}-meter building is ${t}°. How far is the point from the building?` },
    { id: 'eye', fn: 'tan', place: 'top', unit: 'm', t: [30, 60], special: [30, 45, 60], L: [8, 20], up: { whole: 2, decimal: [1.4, 1.5, 1.6, 1.7] }, note: POLE, what: {}, total: 'flagpole', forgot: 'That is the height above your eyes. How far are your eyes from the ground?', text: (t, L, e) => `You stand ${L} meters from a flagpole. Your eyes are ${e} meters above the ground. The angle of elevation from your eyes to the top is ${t}°. How tall is the flagpole?` },
    { id: 'eye-feet', fn: 'tan', place: 'top', unit: 'ft', t: [30, 60], special: [30, 45, 60], L: [20, 50], up: { whole: 5, decimal: [4.5, 4.8, 5.2, 5.5] }, note: POLE, what: {}, total: 'flagpole', forgot: 'That is the height above your eyes. How far are your eyes from the ground?', text: (t, L, e) => `You stand ${L} feet from a flagpole. Your eyes are ${e} feet above the ground. The angle of elevation from your eyes to the top is ${t}°. How tall is the flagpole?` },
    { id: 'kite', fn: 'sin', place: 'top', unit: 'ft', t: [35, 65], special: [45, 60], L: [30, 80], up: { whole: 4, decimal: [3.5, 3.8, 4.2] }, note: 'The ground is level and the string is straight.', what: { AB: 'string' }, total: 'kite', forgot: 'That is the height above your hand. How far is your hand from the ground?', text: (t, L, e) => `A kite flies on ${L} feet of string. You hold the string ${e} feet above the ground. It makes a ${t}° angle with a level line. How high is the kite above the ground?` },
    { id: 'ladder-angle', fn: 'sin', unit: 'ft', t: [60, 76], n: [8, 24], d: [10, 26], note: WALL, wall: true, what: { AB: 'ladder' }, text: (n, d) => `A ${d}-foot ladder reaches ${n} feet up a wall. What angle does it make with the ground?` },
    { id: 'ladder-foot', fn: 'cos', unit: 'ft', t: [59, 76], n: [3, 12], d: [10, 26], note: WALL, wall: true, what: { AB: 'ladder' }, text: (n, d) => `A ${d}-foot ladder leans against a wall. Its bottom end is ${n} feet from the wall. What angle does it make with the ground?` },
    { id: 'ramp-angle', fn: 'sin', unit: 'ft', t: [15, 31], n: [3, 9], d: [6, 30], note: LEVEL_GROUND, what: { AB: 'ramp' }, text: (n, d) => `A skateboard ramp is ${d} feet long. Its top end is ${n} feet high. What angle does it make with the ground?` },
    { id: 'zip-angle', fn: 'cos', unit: 'm', t: [15, 35], n: [15, 50], d: [18, 60], note: LEVEL_GROUND, what: { AB: 'zip line' }, text: (n, d) => `A straight zip line is ${d} meters long. Measured along the ground, its ends are ${n} meters apart. What angle does it make with the ground?` },
    { id: 'sun', fn: 'tan', unit: 'ft', t: [20, 70], n: [8, 50], d: [8, 50], note: TREE, what: { AC: 'shadow', BC: 'tree' }, text: (n, d) => `A ${n}-foot tree has a ${d}-foot shadow. What angle do the sun’s rays make with the ground?` }
  ];

  /** "A 8-foot" is wrong out loud: an 8, an 11, an 18, an 85. */
  const article = text => text.replace(/\b([Aa]) (?=(8|11|18)(\D|$)|8\d)/g, '$1n ');

  /** The last sentence is the question. The ones before it are the story. */
  function told(text, round) {
    const all = article(text), cut = all.lastIndexOf('. ') + 1;
    return { story: all.slice(0, cut), ask: `${all.slice(cut).trim()} Round ${round}.` };
  }

  const spot = (dp, unit) => (dp ? `${nearest(dp)} of a ${UNITS[unit].one}` : `to the nearest ${UNITS[unit].one}`);

  function storyFigure(st, tri, labels, text, turned, e) {
    const pts = points(tri), mark = v => (v === 'x' ? v : `${v} ${st.unit}`), fig = {
      pts, view: turned, fill: 'ABC', sides: ['AB', 'BC', 'AC'], right: ['CAB'], letters: '', plain: 'ABCGH', what: st.what, wall: st.wall ? 'CB' : '', ground: 'AC',
      labels: Object.fromEntries(Object.entries(labels).map(([k, v]) => [k, mark(v)])), angles: [{ at: 'A', text, on: true }]
    };
    if (e) { Object.assign(pts, { G: [0, -e], H: [tri.AC, -e] }); Object.assign(fig, { thin: ['AG', 'CH'], ground: 'GH', inside: ['AC'] }); fig.labels.AG = mark(e); }
    const name = { AB: 'The slanted side', BC: 'The side that goes straight up', AC: 'The level side', AG: 'The ground below the level side' };
    fig.words = `A right triangle. The angle at the bottom end of the slanted side is ${text === 'x' ? 'x' : parseFloat(text) + ' degrees'}. ` + Object.entries(labels).map(([k, v]) => `${name[k]}${st.what[k] ? `, the ${st.what[k]},` : ''} is ${v === 'x' ? 'x' : `${v} ${UNITS[st.unit].many}`}.`).join(' ') + (e ? ` The ground is ${e} ${UNITS[st.unit].many} below the level side.` : '');
    return fig;
  }

  function buildStory({ story, t, L, e, n, d, flip }, s) {
    const st = STORIES.find(x => x.id === story), F = FN[st.fn], S = SIDES.A, dp = s.round, U = UNITS[st.unit], turned = { turn: 0, flip: !!flip }, base = { skill: 'word', kind: { story }, note: st.note };
    if (st.place) {
      const rise = st.place === 'top' ? L * trig(st.fn, t) : L / trig(st.fn, t), value = rise + (e || 0), roleX = st.place === 'top' ? F.top : F.bottom, roleG = st.place === 'top' ? F.bottom : F.top;
      if (isTie(value, dp) || value < [3, 2, 1][dp] || (!isExact(value, dp) && [L, t].includes(roundTo(value, dp)))) return null;
      const tri = triangle(t, 'A', roleG, L), segX = S[roleX], segG = S[roleG], one = sideMistakes(st.fn, st.place, t, L), unit = ' ' + st.unit;
      const wrongs = e ? [{ value: rise, say: st.forgot }, ...one.map(w => ({ ...w, value: w.value + e }))] : one, choices = numberChoices(value, dp, wrongs, unit);
      if (!choices) return null;
      const steps = sideSteps({ fn: st.fn, place: st.place, t, L, segX, segG, corner: 'A', value, dp, unit });
      steps.forEach(x => { x.show.names = []; });
      if (e) {
        const f = `${L} ${st.fn}(${t}°)`;
        steps.splice(-1, 1, { say: `Now add the ${e} ${U.many} below.`, math: `Height = ${f} + ${e}`, show: { hl: [segX, 'AG', 'CH'] } }, { math: `Height ${equals(value, dp)} ${show(value, dp)}${unit}`, end: true, show: { hl: [segX, 'CH'] } });
      }
      return {
        ...base, sig: ['word', story, t, L, e || ''].join(), ...told(st.text(t, L, e), spot(dp, st.unit)),
        fig: storyFigure(st, tri, { [segG]: L, [segX]: 'x' }, t + '°', turned, e), choices,
        number: { value, dp, before: e ? 'Height =' : 'x =', after: st.unit, units: U.also, sample: '7.5', wrongs, check: e ? v => (v <= e ? `The ${st.total} is higher than ${e} ${U.many}.` : '') : sizeCheck(roleX, roleG, L, 'x') },
        hints: ['Match each number in the story to a side or an angle in the drawing.', ...sideHints({ fn: st.fn, place: st.place, t, L }).slice(1), ...(e ? [`x starts ${e} ${U.many} above the ground. What does the question ask for?`] : [])],
        steps, explore: { AB: tri.AB, A: tri.A, corner: 'A' }
      };
    }
    if (st.fn !== 'tan' && n >= d) return null;
    const value = angleOf(st.fn, n / d);
    if (value < st.t[0] || value > st.t[1] || isTie(value, dp) || (!isExact(value, dp) && [n, d].includes(roundTo(value, dp))) || (s.nums === 'special' && ![30, 45, 60].some(a => Math.abs(a - value) < 1e-9))) return null;
    const tri = triangle(value, 'A', F.bottom, d), number = angleNumber(st.fn, n, d, value, dp), choices = numberChoices(value, dp, number.wrongs, '°'), segN = S[F.top], segD = S[F.bottom];
    if (!choices) return null;
    const steps = angleSteps({ fn: st.fn, n, d, segN, segD, corner: 'A', value, dp });
    steps.forEach(x => { x.show.names = []; });
    return {
      ...base, sig: ['word', story, n, d].join(), ...told(st.text(n, d), ofDegree(dp)), fig: storyFigure(st, tri, { [segN]: n, [segD]: d }, 'x', turned), choices, number,
      hints: ['Match each number in the story to a side in the drawing.', ...angleHints({ fn: st.fn, n, d }).slice(1)], steps, solvesAngle: true, explore: { AB: tri.AB, A: tri.A, corner: 'A' }
    };
  }

  SKILL.word.make = (r, s) => {
    const fits = STORIES.filter(st => (s.story ? st.id === s.story : s.fn.includes(st.fn) && (s.place === 'either' || st.place === s.place) && (!st.up || s.level !== 'supported') && (s.nums !== 'special' || !st.special || st.special.length)));
    const two = fits.filter(st => st.up), st = r.pick(s.level === 'challenge' && two.length && r.chance(0.7) ? two : fits), flip = s.level !== 'supported' && r.chance(0.5);
    if (st.place) return buildStory({ story: st.id, t: s.nums === 'special' ? r.pick(st.special) : r.int(...st.t), L: someLength(r, s, ...st.L), e: st.up && (s.nums === 'decimal' ? r.pick(st.up.decimal) : st.up.whole), flip }, s);
    const n = someLength(r, s, ...st.n), d = s.nums === 'special' ? (st.fn === 'tan' ? n : 2 * n) : someLength(r, s, ...st.d);
    return buildStory({ story: st.id, n, d, flip }, s);
  };
  SKILL.word.first = [{ story: 'ladder-up', fn: 'sin', place: 'top', t: 70, L: 12 }, { story: 'eye', fn: 'tan', place: 'top', t: 45, L: 12, e: 1.5, level: ['standard', 'challenge'] }];
  SKILL.word.build = buildStory;

  /* ------------------------------------------------------------
     5. Sets
     ------------------------------------------------------------ */

  /** Does an example to teach first agree with what the teacher asked for? */
  function allowed(m, s, id) {
    return (!m.fn || s.fn.includes(m.fn)) && (!m.place || s.place === 'either' || s.place === m.place) && (!m.corner || s.corner === 'either' || s.corner === m.corner)
      && ['standard', 'any'].includes(s.view) && (s.nums === 'whole' || !SKILL[id].filters.includes('nums')) && (!m.level || m.level.includes(s.level));
  }

  function firsts(id, s) {
    if (s.seed !== 0) return [];
    return (SKILL[id].first || []).filter(m => allowed(m, s, id)).map(m => SKILL[id].build({ turned: STRAIGHT, ...m }, s)).filter(Boolean);
  }

  /** One question of a skill. n: how many of this skill come before it in the set. */
  const make = (id, s, n) => r => SKILL[id].make(r, s, n);

  /** Settings in, questions out. The same settings and seed always give the same set. */
  function build(s) {
    const ids = FIELDS[0].flags.filter(id => s.skills.includes(id) && SKILL[id]), key = codes.encode(s), queue = Object.fromEntries(ids.map(id => [id, firsts(id, s)]));
    const order = ids.length > 1 ? core.random(key + 'order').shuffle(ids) : ids;
    return core.buildSet(Array.from({ length: s.count }, (_, i) => {
      const id = order[i % order.length], n = Math.floor(i / order.length);
      let ready = queue[id].shift();
      return r => { const q = ready || make(id, s, n)(r); ready = null; return q; };
    }), key, { words: math.words, repeats: s.repeats });
  }

  /** Another question with the same skill, function and arrangement, and other numbers. */
  const like = (q, r, s) => make(q.skill, { ...s, ...q.kind })(r);

  /** The filters that do something for these skills. */
  const filtersFor = skills => [...new Set(skills.flatMap(id => SKILL[id].filters))];

  /** The same text for the same settings and seed. */
  const key = s => codes.encode(s);

  return { key, math, FN, FNS, ROLE, SIDES, SKILLS, SKILL, FIELDS, DEFAULTS, LEVELS, codes, rad, triangle, trig, angleOf, describe, show, build, like, filtersFor, make, judgeRatio };
});
