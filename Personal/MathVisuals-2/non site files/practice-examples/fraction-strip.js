/* ============================================================
   Example 1: a strip of equal parts
   A tool with a picture and two skills. One is answered with a choice
   or by typing, the other by pressing the picture. It is not on the
   site: tests/practice-screen.js uses it to prove that the parts work
   without a triangle anywhere. See it with  node tests/server.js  at
   http://127.0.0.1:8137/practice-examples/fraction-strip.html
   How it all fits together: PRACTICE.md.

     1. The questions   only math, no page
     2. The picture
     3. Shading the picture
     4. Start
   ============================================================ */
'use strict';

(function () {
  const C = window.PracticeCore;

  /* ------------------------------------------------------------
     1. The questions
     ------------------------------------------------------------ */

  const FIELDS = [
    { key: 'skills', flags: ['name', 'shade'] },
    { key: 'parts', options: [6, 12] },       // at most this many
    { key: 'side', options: ['together', 'apart'] },
    { key: 'count', options: [5, 10, 20] },
    { key: 'seed', max: 2 ** 16 }
  ];
  const codes = C.codec('F', FIELDS);         // F stands for this tool and this version of it
  const key = s => codes.encode(s), frac = (a, b) => `[[${a}|${b}]]`;

  /** Which fraction is shaded? Worked out from what is seen: the list of parts. */
  function name(r, s) {
    const d = r.int(3, s.parts), n = r.int(1, d - 1), rest = d - n;
    if (n === rest) return null;                                            // the shaded and the plain part would be the same fraction
    const all = Array.from({ length: d }, (_, i) => i), shaded = s.side === 'apart' ? r.shuffle(all).slice(0, n).sort((a, b) => a - b) : all.slice(0, n);
    const wrongs = [
      { text: frac(rest, d), say: 'That is the part that isn’t shaded.' },
      { text: frac(n, rest), say: 'That compares shaded parts with plain ones. How many parts are there in all?' },
      { text: frac(d, n), say: 'That is more than the whole strip. Which number counts all the parts?' }
    ].map(w => ({ ...w, ok: false }));
    return {
      skill: 'name', sig: ['name', n, d].join(),
      ask: 'Which fraction of this strip is shaded?', note: 'All the parts are the same size.',
      d, shaded,                                                            // for the picture
      choices: r.shuffle([{ text: frac(n, d), ok: true }, ...wrongs]),
      number: { value: n / d, exact: true },
      hints: ['How many equal parts does the whole strip have?', 'Which of those parts are shaded? Count only them.'],
      steps: [
        { say: 'Count all the equal parts. That number goes on the bottom.', math: `${d} parts`, show: 'all' },
        { say: 'Count the shaded parts. That number goes on the top.', math: `{shaded:${n} shaded}`, show: 'shaded' },
        { math: `${frac(`{shaded:${n}}`, d)} of the strip`, end: true, show: 'shaded' }
      ]
    };
  }

  /** Shade this fraction. Any n of the parts are right, so there is nothing to choose from. */
  function shade(r, s) {
    const d = r.int(3, s.parts), n = r.int(1, d - 1);
    return {
      skill: 'shade', sig: ['shade', n, d].join(),
      ask: `Shade ${frac(n, d)} of this strip.`, note: 'All the parts are the same size.',
      d, shaded: [],
      build: { n },                                                         // the tool checks this itself: see judge
      hints: ['What does the bottom number count?', 'What does the top number tell you to do?'],
      steps: [
        { say: 'The bottom number counts all the equal parts.', math: `${d} parts`, show: 'all' },
        { say: 'The top number says how many of them to shade.', math: `shade {shaded:${n}}` },
        { math: `{shaded:${n} of ${d}} parts shaded`, end: true, show: 'answer' }
      ]
    };
  }

  const judge = (q, parts) => (!parts.length ? { empty: true, say: 'Shade a part first.' } : { ok: parts.length === q.build.n, say: `You shaded ${parts.length} of ${q.d} parts. Which number says how many to shade?` });

  const MAKE = { name, shade };

  const problems = {
    FIELDS, codes, key,
    DEFAULTS: { skills: ['name'], parts: 12, side: 'together', count: 10, seed: 1 },
    SKILLS: [{ id: 'name', title: 'Name the fraction' }, { id: 'shade', title: 'Shade a fraction' }],
    build: s => C.buildSet(Array.from({ length: s.count }, (_, i) => r => MAKE[s.skills[i % s.skills.length]](r, s)), key(s), { repeats: s.repeats }),
    like: (q, r, s) => MAKE[q.skill](r, s),
    /* what is on the picture, part by part. Never how many: that is the question */
    describe: q => `A strip cut into equal parts. From left to right: ${Array.from({ length: q.d }, (_, i) => (q.shaded.includes(i) ? 'shaded' : 'plain')).join(', ')}.`
  };

  /* ------------------------------------------------------------
     2. The picture
     ------------------------------------------------------------ */

  function figure(q, { shown, focus, lit: under, draft }, { W, H, fs }) {
    const pad = 1.2 * fs, w = (W - 2 * pad) / q.d, h = Math.min(3.4 * fs, H * 0.45), y = (H - h) / 2, step = focus >= 0 && focus < shown ? q.steps[focus].show : '';
    const done = q.steps.slice(0, shown).some(x => x.show === 'answer'), mine = done ? Array.from({ length: q.build.n }, (_, i) => i) : draft || [];     // shaded by the class, or in the answer
    let count = 0;
    const parts = Array.from({ length: q.d }, (_, i) => {
      const on = q.shaded.includes(i), put = mine.includes(i), lit = step === 'all' || (step === 'shaded' && on) || (step === 'answer' && put), x = pad + i * w;
      return `<rect class="part${on ? ' is-shaded' : ''}${put ? ' is-put' : ''}${lit || under === String(i) ? ' is-lit' : ''}" x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${w.toFixed(1)}" height="${h.toFixed(1)}"/>` +
        (lit ? `<text x="${(x + w / 2).toFixed(1)}" y="${(y + h + 0.8 * fs).toFixed(1)}">${++count}</text>` : '');
    });
    /* which part is at a point. A finger may land a little above or below the strip */
    const at = (px, py) => { const i = Math.floor((px - pad) / w); return i >= 0 && i < q.d && py > y - fs && py < y + h + fs ? String(i) : null; };
    return { svg: parts.join(''), at };
  }

  /* ------------------------------------------------------------
     3. Shading the picture
     Press a part, or its button: not everyone can press a picture.
     The draft is the list of shaded parts.
     ------------------------------------------------------------ */

  const toggle = (i, w) => {
    const now = w.draft || [], next = now.includes(i) ? now.filter(x => x !== i) : [...now, i];
    return { draft: next, speak: `Part ${i + 1} ${next.includes(i) ? 'shaded' : 'plain'}` };
  };

  const own = {
    when: q => !!q.build,
    html: (q, w) => `<div class="strip-parts" role="group" aria-label="Parts of the strip">${Array.from({ length: q.d }, (_, i) => `<button type="button" class="btn btn-ghost" data-key="p${i}" data-part="${i}" aria-pressed="${(w.draft || []).includes(i)}" aria-label="Part ${i + 1}"${w.solved ? ' aria-disabled="true"' : ''}>${i + 1}</button>`).join('')}</div>` +
      `<button type="button" class="btn btn-primary strip-check" data-key="check" data-check${w.solved ? ' aria-disabled="true"' : ''}>Check</button>`,
    press: (data, q, w) => (data.part ? toggle(+data.part, w) : 'check' in data ? { result: judge(q, w.draft || []), more: { text: (w.draft || []).join() } } : null),
    tap: (part, q, w) => toggle(+part, w)
  };

  /* ------------------------------------------------------------
     4. Start
     ------------------------------------------------------------ */

  window.StripPractice = window.PracticeScreen.mount({
    into: document.getElementById('practiceBox'),
    name: 'Fraction Strip',
    problems, figure, figureClass: 'strip', own,
    settings: [
      { key: 'parts', title: 'Parts', kind: 'one', options: [{ v: 6, text: 'Up to 6' }, { v: 12, text: 'Up to 12' }] },
      { key: 'side', title: 'Shaded parts', kind: 'one', options: [{ v: 'together', text: 'Side by side' }, { v: 'apart', text: 'Mixed up' }], when: v => v.skills.includes('name') },
      'style', 'count', 'skills'
    ]
  });
})();
