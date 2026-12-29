/* ============================================================
   Example 2: rounding
   A tool with one skill and no picture. The answer is a rounded
   number, so 7.0 is not the same as 7, and some settings don't go
   together (clash). Not on the site: tests/practice-screen.js uses it.
   See it with  node tests/server.js  at
   http://127.0.0.1:8137/practice-examples/rounding.html
   How it all fits together: PRACTICE.md.
   ============================================================ */
'use strict';

(function () {
  const C = window.PracticeCore, PLACE = ['ones', 'tenths', 'hundredths'];

  const FIELDS = [
    { key: 'place', options: [0, 1, 2] },     // round to this many decimal places
    { key: 'digits', options: [1, 2, 3] },    // the number is printed with this many
    { key: 'count', options: [5, 10, 20] },
    { key: 'seed', max: 2 ** 16 }
  ];
  const codes = C.codec('R', FIELDS), key = s => codes.encode(s);

  /* whole numbers of the last printed digit: 6.949 is 6949, so nothing is lost on the way */
  const text = (n, dp) => (n / 10 ** dp).toFixed(dp);
  const round = (n, from, to) => Math.floor(n / 10 ** (from - to) + 0.5);

  function make(r, { place, digits }) {
    const n = r.int(10 ** digits + 1, 10 ** (digits + 1) - 1), given = text(n, digits), unit = 10 ** (digits - place);
    if (n % 10 === 0) return null;                                          // 6.940 would be printed with a digit nobody needs
    const ans = round(n, digits, place), next = Math.floor(n / (unit / 10)) % 10, up = next >= 5, other = up ? ans - 1 : ans + 1;
    let twice = n;                                                          // rounded one place at a time: 6.949, 6.95, 7.0
    for (let d = digits; d > place; d--) twice = round(twice, d, d - 1);

    const known = [
      { n: other, dp: place, say: 'Look at the digit right after the ' + PLACE[place] + ' place. Is it 5 or more?' },
      { n: twice, dp: place, say: 'Round once, straight from the number in the question.' },
      place + 1 < digits && { n: round(n, digits, place + 1), dp: place + 1, say: 'That has one digit too many. Which place does the question ask for?' },
      place > 0 && { n: round(n, digits, place - 1), dp: place - 1, say: 'That goes one place too far. Which place does the question ask for?' },
      { n: ans + (up ? 1 : -1), dp: place, say: 'That is too far away. The answer is one of the two nearest ' + PLACE[place] + '.' }
    ].filter(Boolean);
    const taken = new Set([ans / 10 ** place]), wrongs = known.filter(w => { const v = w.n / 10 ** w.dp; return !taken.has(v) && taken.add(v); }).slice(0, 3);

    /* the number with two of its digits in color */
    const at = given.indexOf('.') + place + (place ? 0 : -1), after = at + (place ? 1 : 2), end = up ? 'It is 5 or more, so round up.' : 'It is less than 5, so round down.';
    const mark = both => given.slice(0, at) + '{place:' + given[at] + '}' + given.slice(at + 1, after) + (both ? '{next:' + given[after] + '}' : given[after]) + given.slice(after + 1);
    return {
      sig: [given, place].join(),
      ask: 'Round ' + given + ' to the nearest ' + C.PLACES[place] + '.',
      choices: r.shuffle([{ text: text(ans, place), ok: true }, ...wrongs.map(w => ({ text: text(w.n, w.dp), say: w.say, ok: false }))]),
      number: { value: n / 10 ** digits, dp: place, places: true, wrongs: wrongs.map(w => ({ value: w.n / 10 ** w.dp, say: w.say })) },
      hints: ['Which digit is in the ' + PLACE[place] + ' place?', 'Look at the next digit. Is it 5 or more?'],
      steps: [
        { say: 'Find the ' + PLACE[place] + ' place.', math: mark(false) },
        { say: 'Look at the next digit. ' + end, math: mark(true) },
        { math: given + ' ≈ ' + text(ans, place), end: true }
      ]
    };
  }

  window.RoundPractice = window.PracticeScreen.mount({
    into: document.getElementById('practiceBox'),
    name: 'Rounding',
    problems: {
      FIELDS, codes, key,
      DEFAULTS: { place: 1, digits: 3, count: 10, seed: 1 },
      SKILLS: [{ id: 'round', title: 'Round a decimal' }],
      build: s => C.buildSet(Array.from({ length: s.count }, () => r => make(r, s)), key(s), { repeats: s.repeats }),
      like: (q, r, s) => make(r, s),
      describe: () => '',
      clash: s => (s.digits > s.place ? '' : 'A number with ' + ['', 'one decimal place', 'two decimal places'][s.digits] + ' can’t be rounded to the ' + C.PLACES[s.place] + '. Choose more decimal places.')
    },
    settings: [
      { key: 'place', title: 'Round to the nearest', kind: 'one', options: [{ v: 0, text: 'Whole number' }, { v: 1, text: 'Tenth' }, { v: 2, text: 'Hundredth' }] },
      { key: 'digits', title: 'Decimal places in the number', kind: 'one', options: [{ v: 1, text: '1' }, { v: 2, text: '2' }, { v: 3, text: '3' }] },
      'style', 'count'
    ]
  });
})();
