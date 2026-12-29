/* ============================================================
   Practice core: the parts of a practice set that know nothing
   about the subject and nothing about the page. Also loads in
   Node, for the tests. How a tool uses it: PRACTICE.md, beside
   the README.

     1. Random numbers from a seed    the same key gives the same questions
     2. Set codes                     settings and seed, short enough to type
     3. Sets                          checked, different questions, or fewer when they run out
     4. Session                       where the class is, what is revealed, Undo
     5. Answers                       reading and checking what a student typed
     6. Math text                     one way to write fractions, for screen, print and speech

   A question is a plain object. This file only looks at
     sig           text that is the same for two questions with the same content
     choices       [{ text, ok, id }], exactly one ok. id: a name that stays; without one, its text
     number        what a typed answer is checked against (section 5)
     build         anything: the tool checks this answer itself. A question needs choices, number or build
     steps, hints  lists; only their length matters here
   Everything else belongs to whoever makes the question.
   ============================================================ */
'use strict';

(function (root, make) {
  const api = make();
  if (typeof module === 'object' && module.exports) module.exports = api; else root.PracticeCore = api;
})(typeof globalThis === 'object' ? globalThis : this, function () {

  /* ------------------------------------------------------------
     1. Random numbers from a seed
     ------------------------------------------------------------ */

  function hash(text) {
    let h = 0x811c9dc5;
    for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 0x01000193);
    h = Math.imul(h ^ (h >>> 16), 0x85ebca6b);
    h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
    return (h ^ (h >>> 16)) >>> 0;
  }

  function random(key) {
    let a = hash(String(key));
    const next = () => {
      a = (a + 0x6D2B79F5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
    const int = (lo, hi) => lo + Math.floor(next() * (hi - lo + 1));
    return {
      next, int,
      pick: list => list[int(0, list.length - 1)],
      chance: p => next() < p,
      shuffle: list => {
        const out = list.slice();
        for (let i = out.length - 1; i > 0; i--) { const j = int(0, i); [out[i], out[j]] = [out[j], out[i]]; }
        return out;
      }
    };
  }

  /* ------------------------------------------------------------
     2. Set codes
     ------------------------------------------------------------ */

  /* no I, L, O or U: a code gets read off a board and typed again */
  const DIGITS = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';

  /**
   * fields: [{ key, options: [...] }]  one of these
   *         [{ key, flags: [...] }]    any of these
   *         [{ key, max: n }]          a whole number from 0 up to n, n not included
   * letter: the first character of every code. It stands for one version of one tool, so no two tools share one.
   *         Never I, L, O or U. Take a new letter when the fields or the questions change, and put the old one in
   *         `old`: a code from before is then refused with a reason instead of being read wrong.
   */
  function codec(letter, fields, { old = '' } = {}) {
    const base = f => BigInt(f.options ? f.options.length : f.flags ? 2 ** f.flags.length : f.max);
    const total = fields.reduce((n, f) => n * base(f), 1n);
    let length = 0;
    for (let n = total - 1n; n > 0n; n /= 32n) length++;
    const check = (text, first = letter) => DIGITS[hash(first + text) % 32];
    const REPEATS = 'Z';      // after the settings, in a set that may ask the same question twice

    function encode(values) {
      let n = 0n;
      for (const f of fields) {
        const v = values[f.key];
        const i = f.options ? f.options.indexOf(v) : f.flags ? f.flags.reduce((sum, k, b) => sum + (v.includes(k) ? 2 ** b : 0), 0) : v;
        if (!(i >= 0 && BigInt(i) < base(f))) throw new Error('No code for ' + f.key + ' = ' + v);
        n = n * base(f) + BigInt(i);
      }
      let text = '';
      for (let i = 0; i < length; i++) { text = DIGITS[Number(n % 32n)] + text; n /= 32n; }
      if (values.repeats) text += REPEATS;
      return (letter + text + check(text)).match(/.{1,4}/g).join('-');
    }

    /** What someone typed → { values }, or { why, say } when it opens nothing here. why: 'empty', 'typo', 'tool' or 'old'. */
    function open(code) {
      const text = String(code).toUpperCase().replace(/[^0-9A-Z]/g, '').replace(/O/g, '0').replace(/[IL]/g, '1');
      const typo = { why: 'typo', say: 'That isn’t a set code. Check each letter and number.' };
      const before = { why: 'old', say: 'That code is from an older version of this tool. It can’t bring back the same questions.' };
      if (!text) return { why: 'empty', say: 'Type a set code first.' };
      const first = text[0], body = text.slice(1, -1), more = body.slice(length);
      if (text.length < 4 || /U/.test(text) || check(body, first) !== text.slice(-1)) return typo;
      if (old.includes(first)) return before;
      if (first !== letter) return { why: 'tool', say: 'That code is from a different MathVisuals tool.' };
      if (body.length < length) return typo;
      if (more && more !== REPEATS) return before;
      let n = 0n;
      for (const c of body.slice(0, length)) n = n * 32n + BigInt(DIGITS.indexOf(c));
      if (n >= total) return typo;
      const values = {};
      for (const f of fields.slice().reverse()) {
        const i = Number(n % base(f));
        n /= base(f);
        values[f.key] = f.options ? f.options[i] : f.flags ? f.flags.filter((k, b) => i & 2 ** b) : i;
      }
      if (more) values.repeats = true;
      return { values };
    }

    return { encode, open };
  }

  /* ------------------------------------------------------------
     3. Sets
     ------------------------------------------------------------ */

  /** make(random) gives a question, or null when that draw didn't work out. Draw until there is one we don't have yet. */
  function draw(make, key, seen, tries = 400) {
    for (let t = 0; t < tries; t++) {
      const q = make(random(key + ':' + t));
      if (q && !seen.has(q.sig)) { seen.add(q.sig); return q; }
    }
    return null;
  }

  const idOf = c => c.id || (typeof c.text === 'object' ? c.text.on : c.text);
  /** What a choice is worth when it is a number, or null: 1/2, 0.5 and 50/100 are the same answer. */
  const worth = text => { const got = read(text); return got && got.value + '|' + got.rest; };

  /**
   * What is wrong with a question, or ''. words(text) gives the plain text of math text.
   * Two choices that are worth the same, or a wrong one that would be marked right, can't be asked.
   */
  function fault(q, words = plain.words) {
    const list = q.choices || [], text = c => words(typeof c.text === 'object' ? c.text.on : c.text);
    if (!q.sig) return 'it has no sig';
    if (!q.steps || !q.steps.length) return 'it has no steps';
    if (!list.length) return q.number || q.build ? '' : 'it has no choices and no number';
    const right = list.filter(c => c.ok).length;
    if (right !== 1) return right + ' choices are marked right';
    for (let i = 0; i < list.length; i++) {
      const b = text(list[i]);
      for (let j = 0; j < i; j++) {
        const a = text(list[j]);
        if (a === b || idOf(list[i]) === idOf(list[j]) || (worth(a) && worth(a) === worth(b))) return `two choices are equal: ${a} and ${b}`;
      }
      if (q.number && !list[i].ok && checkNumber(q.number, b).ok) return 'a wrong choice would be marked right: ' + b;
    }
    return '';
  }

  /**
   * makers: one make(random) for each place in the set.
   * When a maker has no new question left, its place is dropped and `missing` says how many: nothing else takes its place.
   * With repeats on, it may ask one again, but not twice in a row if there is another.
   * A question with a fault is never used; `faults` says which and why, for the tests.
   */
  function buildSet(makers, key, { words, repeats } = {}) {
    const seen = new Set(), items = [], faults = new Set();
    makers.forEach((make, i) => {
      const at = key + '/' + i, last = items.slice(-1).map(q => q.sig);
      const sound = r => { const q = make(r), bad = q && fault(q, words); if (bad) faults.add(`${q.sig}: ${bad}`); return bad ? null : q; };
      const q = draw(sound, at, seen) || (repeats && (draw(sound, at + ' again', new Set(last)) || draw(sound, at + ' again', new Set())));
      if (q) items.push(q);
    });
    return { items, missing: makers.length - items.length, faults: [...faults] };
  }

  /* ------------------------------------------------------------
     4. Session
     ------------------------------------------------------------ */

  const freshWork = () => ({ steps: 0, hints: 0, tries: [], solved: false });

  /**
   * build(spec) → { items, missing, faults }.   like(question, random, spec) → a question of the same kind, or null.
   * key(spec) → text that is the same for the same settings and seed.
   * spec is plain data (settings and seed). Everything the session keeps is plain data too, so Undo is a copy.
   * "Another like this" stands beside the set: the set keeps its numbers, its order and its paper copy.
   */
  function session({ build, like, key }) {
    let state = null, items = [], missing = 0, faults = [], extra = null;
    const past = [];

    /** The newest extra question. All of them are drawn again in the order they were pressed, so none comes twice. */
    function newest(s) {
      const seen = new Set(items.map(q => q.sig));
      let q = null;
      s.extras.forEach((at, n) => { q = draw(r => like(items[at], r, s.spec), key(s.spec) + '+' + n, seen); });
      return q;
    }

    function use(next) {
      if (!state || JSON.stringify(next.spec) !== JSON.stringify(state.spec)) ({ items, missing, faults = [] } = build(next.spec));
      state = next;
      while (state.work.length < items.length) state.work.push(freshWork());
      state.at = Math.max(0, Math.min(state.at, items.length - 1));
      extra = state.side ? newest(state) : null;
    }

    const remember = () => { if (state) past.push(JSON.stringify(state)); if (past.length > 50) past.shift(); };
    const work = () => state.side || state.work[state.at];
    /** All the steps are out. Unless it was answered before that, the answer was revealed, and it stays so. */
    const ended = w => { w.solved = true; w.how = w.how || 'revealed'; };

    const me = {
      get items() { return items; },
      get missing() { return missing; },
      get faults() { return faults; },
      get at() { return state.at; },
      get spec() { return state.spec; },
      get question() { return extra || items[state.at]; },
      /** True while an extra question is on, beside question `at` of the set. */
      get aside() { return !!extra; },
      get work() { return work(); },
      get canUndo() { return past.length > 0; },

      /** Start a set. */
      open(spec) { remember(); use({ spec, at: 0, work: [], extras: [], side: null }); },

      /** Go to a question of the set, also from an extra one. What was revealed there is still revealed. */
      go(at) { if (at < 0 || at >= items.length) return false; state.at = at; state.side = extra = null; return true; },

      /** Ask one more of the same kind, beside this one. go(at) leads back. False when there isn't another. */
      another() {
        const q = newest({ ...state, extras: [...state.extras, state.at] });
        if (!q) return false;
        remember();
        state.extras.push(state.at);
        state.side = freshWork();
        extra = q;
        return true;
      },

      /** The same questions, nothing answered and nothing revealed. */
      again() { remember(); use({ ...state, at: 0, work: [], extras: [], side: null }); },
      /** Take back the last press: a step, a hint, an answer, Another like this, Start over or a new set. */
      undo() { if (!past.length) return false; use(JSON.parse(past.pop())); return true; },

      /* one question: hints, steps, answers. After the last hint comes the first again */
      hint() { const w = work(), n = (me.question.hints || []).length; if (!n) return false; remember(); w.hints = w.hints % n + 1; w.helped = true; return true; },
      step() { const w = work(), n = me.question.steps.length; if (w.steps >= n) return false; remember(); w.steps++; w.helped = true; if (w.steps === n) ended(w); return true; },
      back() { const w = work(); if (!w.steps) return false; remember(); w.steps--; w.solved = w.tries.some(t => t.ok); return true; },
      reveal() { const w = work(), n = me.question.steps.length; if (w.steps >= n) return false; remember(); w.steps = n; ended(w); return true; },
      answer(result) {
        const w = work();
        remember();
        w.tries.push(result);
        if (result.ok) { w.solved = true; w.how = w.how || (w.helped || w.tries.length > 1 ? 'assisted' : 'independent'); }
        return result;
      },

      /** A half-made answer: a side put in its place, a part shaded. Each press of it can be taken back. */
      draft(value) { remember(); work().draft = value; },

      /** Each question of the set counted once, the way it was first solved. Extra questions aren't counted. */
      tally() {
        const n = { independent: 0, assisted: 0, revealed: 0, open: 0 };
        state.work.slice(0, items.length).forEach(w => { n[w.how || 'open']++; });
        return n;
      }
    };
    return me;
  }

  /* ------------------------------------------------------------
     5. Answers
     ------------------------------------------------------------ */

  const PLACES = ['whole number', 'tenth', 'hundredth', 'thousandth'];

  /** Rounded once, a half away from zero. The tiny nudge undoes what binary fractions do to numbers like 1.005. */
  const roundTo = (v, dp) => { const a = Math.abs(v), r = Math.round(a * 10 ** dp + 1e-9 * Math.max(1, a)) / 10 ** dp; return v < 0 && r ? -r : r; };
  const isExact = (v, dp) => Math.abs(v - roundTo(v, dp)) < 1e-9 * Math.max(1, Math.abs(v));
  /** So close to halfway that two careful people could round it differently. */
  const isTie = (v, dp) => Math.abs(v * 10 ** dp - Math.floor(v * 10 ** dp) - 0.5) < 1e-4;

  const gcd = (a, b) => (b ? gcd(b, a % b) : a);

  /** "6.9", "x = 6.9 ft", "≈ 6.9", "3/5", "1 1/2" → { value, dp, fraction, lowest, rest }, or null. */
  function read(text) {
    let s = String(text).trim().replace(/[−–]/g, '-').replace(/^[a-z]+\s*\(?[a-z°\d]*\)?\s*(?=[=≈])/i, '').replace(/^[=≈~\s]+/, '').replace(/(\d),(?=\d{3}(\D|$))/g, '$1');
    const NUM = '\\d+(?:\\.\\d*)?|\\.\\d+';
    let m = s.match(new RegExp(`^(-?)(?:(\\d+)\\s+)?(${NUM})\\s*/\\s*(${NUM})(.*)$`));
    if (m) {
      const n = +m[3], d = +m[4], whole = m[2] ? +m[2] : 0;
      if (!d) return null;
      const lowest = Number.isInteger(n) && Number.isInteger(d) && d > 1 && gcd(n, d) === 1 && !(whole && n > d);
      return { value: (m[1] ? -1 : 1) * (whole + n / d), dp: null, fraction: true, lowest, rest: m[5].trim() };
    }
    m = s.match(new RegExp(`^(-?(?:${NUM}))(.*)$`));
    if (!m) return null;
    return { value: +m[1], dp: (m[1].split('.')[1] || '').length, fraction: false, rest: m[2].trim() };
  }

  /**
   * want: { value, dp }            a number rounded to dp places
   *       { value, dp, places: true }   the same, and the zeros have to be there: 7.0, not 7
   *       { value, exact: true }   a fraction, or any number that is exactly equal
   *       { value, exact: true, lowest: true }   the same, but only in lowest terms
   *       units: ['ft', 'feet']    words that may follow the number
   *       wrongs: [{ value, say }] what to say when the answer is what a known mistake gives
   *       check: value => text     a sanity check, for example "x must be shorter than 12"
   * Gives { ok, form, say }. form is true when the number is right but not written the way the question asks.
   */
  function checkNumber(want, text) {
    const got = read(text), { value } = want, near = (a, b) => Math.abs(a - b) < 1e-9 * Math.max(1, Math.abs(b));
    const sample = list => list.find(x => x && !near(read(x).value, want.exact ? value : roundTo(value, want.dp)));     // never the answer itself
    if (!String(text).trim()) return { ok: false, empty: true, say: 'Type an answer first.' };
    const units = (want.units || []).map(u => u.toLowerCase());
    if (!got || (got.rest && !units.includes(got.rest.toLowerCase().replace(/\.$/, '')))) return { ok: false, empty: true, say: want.exact ? `Type a fraction like ${sample(['3/5', '2/7'])}.` : `Type only the number, like ${sample([want.sample, '7.5', '24'])}.` };
    const v = got.value;
    const roundsHere = got.dp !== null && near(v, roundTo(value, got.dp));     // value, correctly rounded to as many places as were typed

    if (want.exact) {
      if (near(v, value)) {
        if (!want.lowest || got.lowest || (!got.fraction && Number.isInteger(value))) return { ok: true };
        return { ok: false, form: true, say: got.fraction ? 'That is the right value. Now simplify the fraction.' : 'That is the right value. Now write it as a fraction in lowest terms.' };
      }
      if (roundsHere && got.dp >= 2) return { ok: false, form: true, say: 'That is the right number, but rounded. Write it as a fraction.' };
    } else {
      const target = roundTo(value, want.dp);
      const place = 'to the nearest ' + PLACES[want.dp];
      if (near(v, target)) {
        if (!want.places || got.dp === want.dp) return { ok: true };
        return { ok: false, form: true, say: `That is the right amount. When you round ${place}, write ${['no digits', 'one digit', 'two digits', 'three digits'][want.dp]} after the decimal point.` };
      }
      if (near(v, value)) return { ok: false, form: true, say: `That is the right number. Now write it ${want.dp ? 'as a decimal ' : ''}${place}.` };
      if (roundsHere && got.dp > want.dp) return { ok: false, form: true, say: `That is the right number. Now round it ${place}.` };
      if (roundsHere && got.dp < want.dp && Math.abs(v - value) < 0.06 * Math.abs(value)) return { ok: false, form: true, say: `That is rounded too far. Give it ${place}.` };
      if (Math.abs(v - target) < 1.5 * 10 ** -want.dp && Math.abs(v - target) < 0.04 * Math.abs(target)) return { ok: false, say: `Very close. Keep every digit on the calculator until the last line, then round ${place}.` };
    }

    /* a known mistake, but only when no other mistake gives the same number */
    const same = w => near(v, w.value) || (got.dp !== null && got.dp >= (want.exact ? 2 : Math.min(want.dp, 1)) && near(v, roundTo(w.value, got.dp)));
    const fits = [...new Set((want.wrongs || []).filter(same).map(w => w.say))];
    if (fits.length === 1) return { ok: false, say: fits[0] };
    const off = want.check && want.check(v);
    return { ok: false, say: off || '' };
  }

  /* ------------------------------------------------------------
     6. Math text

     [[top|bottom]]   a stacked fraction
     {name:text}      text in the color called name (class c-name)
     ------------------------------------------------------------ */

  const escape = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

  /**
   * words (plain text), speech (for screen readers) and html, for one subject.
   * aloud: { abbreviation: 'the whole word' }, for what is read another way than it is written
   * marks: { name: { words, speech, html } }, each a function of the text in {name:text}, for a mark that isn't a color
   */
  function math({ aloud = {}, marks = {} } = {}) {
    const either = o => Object.keys(o).join('|') || '(?!)', own = new RegExp(`\\{(${either(marks)}):([^{}]*)\\}`, 'g'), short = new RegExp(`\\b(${either(aloud)})\\b`, 'g');
    const mark = (m, how) => m.replace(own, (all, name, text) => marks[name][how](text));
    const COLOR = /\{\w+:([^{}]*)\}/g, FRACTION = /\[\[(.*?)\|(.*?)\]\]/g, group = t => (/[ ·]/.test(t) ? `(${t})` : t);

    const words = m => mark(m, 'words').replace(COLOR, '$1').replace(FRACTION, (all, a, b) => group(a) + '/' + group(b));

    const speech = m => mark(m, 'speech').replace(COLOR, '$1').replace(FRACTION, '$1 over $2')
      .replace(/∠/g, 'angle ').replace(/°/g, ' degrees').replace(/≈/g, ' is about ').replace(/=/g, ' equals ').replace(/·|×/g, ' times ').replace(/÷/g, ' divided by ')
      .replace(short, (all, w) => aloud[w] + ' ').replace(/[()]/g, ' ').replace(/\s+/g, ' ').trim();

    const html = m => mark(escape(m).replace(FRACTION, (all, a, b) => `<span class="stacked" role="img" aria-label="${speech(a)} over ${speech(b)}"><span>${a}</span><span>${b}</span></span>`), 'html')
      .replace(/\{(\w+):([^{}]*)\}/g, '<span class="c-$1">$2</span>');

    return { words, speech, html };
  }
  const plain = math();

  return { hash, random, codec, draw, idOf, fault, buildSet, session, PLACES, roundTo, isExact, isTie, read, checkNumber, escape, math, ...plain };
});
