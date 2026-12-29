/* ============================================================
   Example 1: Which fraction of this strip is shaded?
   The smallest tool that uses the practice parts. It is not on the
   site: tests/practice-screen.js uses it to prove that the parts work
   without a triangle anywhere. See it with  node tests/server.js  at
   http://127.0.0.1:8137/practice-examples/fraction-strip.html

     1. The questions   only math, no page
     2. The picture
     3. Start
   ============================================================ */
'use strict';

(function () {
  const C = window.PracticeCore;

  /* ------------------------------------------------------------
     1. The questions
     ------------------------------------------------------------ */

  const FIELDS = [
    { key: 'parts', options: [6, 12] },       // at most this many
    { key: 'side', options: ['together', 'apart'] },
    { key: 'count', options: [5, 10, 20] },
    { key: 'seed', max: 2 ** 16 }
  ];
  const codes = C.codec('F', FIELDS);         // F stands for this tool and this version of it
  const key = s => codes.encode(s), frac = (a, b) => `[[${a}|${b}]]`;

  /** One question, worked out from what is seen: the list of parts. */
  function make(r, s) {
    const d = r.int(3, s.parts), n = r.int(1, d - 1), rest = d - n;
    if (n === rest) return null;                                            // the shaded and the plain part would be the same fraction
    const all = Array.from({ length: d }, (_, i) => i), shaded = s.side === 'apart' ? r.shuffle(all).slice(0, n).sort((a, b) => a - b) : all.slice(0, n);
    const wrongs = [
      { text: frac(rest, d), say: 'That is the part that isn’t shaded.' },
      { text: frac(n, rest), say: 'That compares shaded parts with plain ones. How many parts are there in all?' },
      { text: frac(d, n), say: 'That is more than the whole strip. Which number counts all the parts?' }
    ].map(w => ({ ...w, ok: false }));
    return {
      sig: ['strip', n, d].join(),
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

  const problems = {
    FIELDS, codes, key,
    DEFAULTS: { parts: 12, side: 'together', count: 10, seed: 1 },
    SKILLS: [{ id: 'strip', title: 'Name the fraction' }],
    build: s => C.buildSet(Array.from({ length: s.count }, () => r => make(r, s)), key(s), { repeats: s.repeats }),
    like: (q, r, s) => make(r, s),
    /* what is on the picture, part by part. Never how many: that is the question */
    describe: q => `A strip cut into equal parts. From left to right: ${Array.from({ length: q.d }, (_, i) => (q.shaded.includes(i) ? 'shaded' : 'plain')).join(', ')}.`
  };

  /* ------------------------------------------------------------
     2. The picture
     ------------------------------------------------------------ */

  function figure(q, { shown, focus }, { W, H, fs }) {
    const pad = 1.2 * fs, w = (W - 2 * pad) / q.d, h = Math.min(3.4 * fs, H * 0.45), y = (H - h) / 2, step = focus >= 0 && focus < shown ? q.steps[focus].show : '';
    let count = 0;
    const parts = Array.from({ length: q.d }, (_, i) => {
      const on = q.shaded.includes(i), lit = step === 'all' || (step === 'shaded' && on), x = pad + i * w;
      return `<rect class="part${on ? ' is-shaded' : ''}${lit ? ' is-lit' : ''}" x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${w.toFixed(1)}" height="${h.toFixed(1)}"/>` +
        (lit ? `<text x="${(x + w / 2).toFixed(1)}" y="${(y + h + 0.8 * fs).toFixed(1)}">${++count}</text>` : '');
    });
    return { svg: parts.join('') };
  }

  /* ------------------------------------------------------------
     3. Start
     ------------------------------------------------------------ */

  window.StripPractice = window.PracticeScreen.mount({
    into: document.getElementById('practiceBox'),
    name: 'Fraction Strip',
    problems, figure, figureClass: 'strip',
    settings: [
      { key: 'parts', title: 'Parts', kind: 'one', options: [{ v: 6, text: 'Up to 6' }, { v: 12, text: 'Up to 12' }] },
      { key: 'side', title: 'Shaded parts', kind: 'one', options: [{ v: 'together', text: 'Side by side' }, { v: 'apart', text: 'Mixed up' }] },
      'style', 'count'
    ]
  });
})();
