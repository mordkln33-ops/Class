/* ============================================================
   Practice core: the parts of a practice set that know nothing
   about the subject and nothing about the page.
   Used by the Trig Ratio Explorer. Written so it can move into a
   shared framework later: see "Practice parts" in the README.

     1. Random numbers from a seed    the same key gives the same questions
     2. Set codes                     settings and seed, short enough to type
     3. Sets                          different questions, or fewer when they run out
     4. Session                       where the class is, what is revealed, Undo
     5. Answers                       reading and checking what a student typed
     6. Math text                     one way to write fractions, for screen, print and speech

   A question is a plain object. This file only looks at
     sig      text that is the same for two questions with the same content
     steps    a list; its length is all that matters here
     kind     what "Another like this" keeps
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
   * version is one character; change it when the fields change, so an old code is refused instead of misread.
   */
  function codec(version, fields) {
    const base = f => BigInt(f.options ? f.options.length : f.flags ? 2 ** f.flags.length : f.max);
    const total = fields.reduce((n, f) => n * base(f), 1n);
    let length = 0;
    for (let n = total - 1n; n > 0n; n /= 32n) length++;
    const check = text => DIGITS[hash(version + text) % 32];

    function encode(values, extras = []) {
      let n = 0n;
      for (const f of fields) {
        const v = values[f.key];
        const i = f.options ? f.options.indexOf(v) : f.flags ? f.flags.reduce((sum, k, b) => sum + (v.includes(k) ? 2 ** b : 0), 0) : v;
        if (!(i >= 0 && BigInt(i) < base(f))) throw new Error('No code for ' + f.key + ' = ' + v);
        n = n * base(f) + BigInt(i);
      }
      let text = '';
      for (let i = 0; i < length; i++) { text = DIGITS[Number(n % 32n)] + text; n /= 32n; }
      text += extras.map(e => DIGITS[e]).join('');
      return (version + text + check(text)).match(/.{1,4}/g).join('-');
    }

    /** The settings behind a code, or null when it isn't one. */
    function decode(code) {
      const text = String(code).toUpperCase().replace(/[^0-9A-Z]/g, '').replace(/O/g, '0').replace(/[IL]/g, '1');
      const body = text.slice(1, -1);
      if (text[0] !== version || body.length < length || /U/.test(text) || check(body) !== text.slice(-1)) return null;
      let n = 0n;
      for (const c of body.slice(0, length)) n = n * 32n + BigInt(DIGITS.indexOf(c));
      if (n >= total) return null;
      const values = {};
      for (const f of fields.slice().reverse()) {
        const i = Number(n % base(f));
        n /= base(f);
        values[f.key] = f.options ? f.options[i] : f.flags ? f.flags.filter((k, b) => i & 2 ** b) : i;
      }
      return { values, extras: [...body.slice(length)].map(c => DIGITS.indexOf(c)) };
    }

    return { encode, decode };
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

  /**
   * makers: one make(random) for each place in the set.
   * When a maker has no new question left, its place is dropped and `missing` says how many: nothing else takes its place.
   */
  function buildSet(makers, key) {
    const seen = new Set(), items = [];
    makers.forEach((make, i) => { const q = draw(make, key + '/' + i, seen); if (q) items.push(q); });
    return { items, missing: makers.length - items.length };
  }

  /* ------------------------------------------------------------
     4. Session
     ------------------------------------------------------------ */

  const freshWork = () => ({ steps: 0, hints: 0, tries: [], solved: false });

  /**
   * build(spec) → { items, missing }.   like(question, random, spec) → a question of the same kind, or null.
   * key(spec) → text that is the same for the same settings and seed.
   * spec is plain data (settings and seed). Everything the session keeps is plain data too, so Undo is a copy.
   */
  function session({ build, like, key, max = 31 }) {
    let state = null, items = [], missing = 0;
    const past = [];

    /** The questions a state stands for. "Another like this" is replayed in the order it was pressed. */
    function questions(s) {
      const set = build(s.spec), list = set.items.slice(), seen = new Set(list.map(q => q.sig));
      s.extras.forEach((at, n) => {
        if (at >= list.length) return;
        const q = draw(r => like(list[at], r, s.spec), key(s.spec) + '+' + n, seen);
        if (q) list.splice(at + 1, 0, q);
      });
      return { list, missing: set.missing };
    }

    function use(next) {
      state = next;
      const got = questions(state);
      items = got.list;
      missing = got.missing;
      while (state.work.length < items.length) state.work.push(freshWork());
      state.at = Math.max(0, Math.min(state.at, items.length - 1));
    }

    const remember = () => { if (state) past.push(JSON.stringify(state)); if (past.length > 50) past.shift(); };
    const work = () => state.work[state.at];

    const me = {
      get items() { return items; },
      get missing() { return missing; },
      get at() { return state.at; },
      get spec() { return state.spec; },
      get extras() { return state.extras; },
      get question() { return items[state.at]; },
      get work() { return work(); },
      get canUndo() { return past.length > 0; },

      /** Start a set. */
      open(spec, extras = []) { remember(); use({ spec, extras, at: 0, work: [] }); },

      /** Go to a question. What was revealed there is still revealed. */
      go(at) { if (at < 0 || at >= items.length) return false; state.at = at; return true; },

      /** Put a question of the same kind after this one. False when there isn't another. */
      another() {
        if (items.length >= max) return false;
        const at = state.at, was = items.length, next = { ...JSON.parse(JSON.stringify(state)), extras: [...state.extras, at], at: at + 1 };
        if (questions(next).list.length === was) return false;
        next.work.splice(at + 1, 0, freshWork());
        remember();
        use(next);
        return true;
      },

      /** The same questions, nothing answered and nothing revealed. */
      again() { remember(); use({ ...state, at: 0, work: [] }); },
      undo() { if (!past.length) return false; use(JSON.parse(past.pop())); return true; },

      /* one question: hints, steps, answers */
      hint() { const w = work(), n = (me.question.hints || []).length; if (w.hints >= n) return false; w.hints++; return true; },
      step() { const w = work(), n = me.question.steps.length; if (w.steps >= n) return false; w.steps++; if (w.steps === n) w.solved = true; return true; },
      back() { const w = work(); if (!w.steps) return false; w.steps--; w.solved = w.tries.some(t => t.ok); return true; },
      reveal() { const w = work(); w.steps = me.question.steps.length; w.solved = true; },
      answer(result) { const w = work(); w.tries.push(result); if (result.ok) w.solved = true; return result; }
    };
    return me;
  }

  /* ------------------------------------------------------------
     5. Answers
     ------------------------------------------------------------ */

  const PLACES = ['whole number', 'tenth', 'hundredth', 'thousandth'];

  /** Rounded once, half up. The tiny nudge undoes what binary fractions do to numbers like 1.005. */
  const roundTo = (v, dp) => Math.round(v * 10 ** dp + 1e-9 * Math.max(1, Math.abs(v))) / 10 ** dp;
  const isExact = (v, dp) => Math.abs(v - roundTo(v, dp)) < 1e-9 * Math.max(1, Math.abs(v));
  /** So close to halfway that two careful people could round it differently. */
  const isTie = (v, dp) => Math.abs(v * 10 ** dp - Math.floor(v * 10 ** dp) - 0.5) < 1e-4;

  /** "6.9", "x = 6.9 ft", "≈ 6.9", "3/5", "1 1/2" → { value, dp, fraction, rest }, or null. */
  function read(text) {
    let s = String(text).trim().replace(/[−–]/g, '-').replace(/^[a-z]+\s*\(?[a-z°\d]*\)?\s*(?=[=≈])/i, '').replace(/^[=≈~\s]+/, '').replace(/(\d),(?=\d{3}(\D|$))/g, '$1');
    const NUM = '\\d+(?:\\.\\d*)?|\\.\\d+';
    let m = s.match(new RegExp(`^(-?)(?:(\\d+)\\s+)?(${NUM})\\s*/\\s*(${NUM})(.*)$`));
    if (m) {
      const n = +m[3], d = +m[4], whole = m[2] ? +m[2] : 0;
      if (!d) return null;
      return { value: (m[1] ? -1 : 1) * (whole + n / d), dp: null, fraction: true, rest: m[5].trim() };
    }
    m = s.match(new RegExp(`^(-?(?:${NUM}))(.*)$`));
    if (!m) return null;
    return { value: +m[1], dp: (m[1].split('.')[1] || '').length, fraction: false, rest: m[2].trim() };
  }

  /**
   * want: { value, dp }            a number rounded to dp places
   *       { value, exact: true }   a fraction, or any number that is exactly equal
   *       units: ['ft', 'feet']    words that may follow the number
   *       wrongs: [{ value, say }] what to say when the answer is what a known mistake gives
   *       check: value => text     a sanity check, for example "x must be shorter than 12"
   * Gives { ok, form, say }. form is true when the number is right but not written the way the question asks.
   */
  function checkNumber(want, text) {
    const got = read(text), { value } = want;
    if (!String(text).trim()) return { ok: false, empty: true, say: 'Type an answer first.' };
    const units = (want.units || []).map(u => u.toLowerCase());
    if (!got || (got.rest && !units.includes(got.rest.toLowerCase().replace(/\.$/, '')))) return { ok: false, empty: true, say: want.exact ? 'Type a fraction like 3/5.' : 'Type only the number, like ' + want.sample + '.' };
    const v = got.value, near = (a, b) => Math.abs(a - b) < 1e-9 * Math.max(1, Math.abs(b));
    const roundsHere = got.dp !== null && near(v, roundTo(value, got.dp));     // value, correctly rounded to as many places as were typed

    if (want.exact) {
      if (near(v, value)) return { ok: true };
      if (roundsHere && got.dp >= 2) return { ok: false, form: true, say: 'That is the right number, but rounded. Write it as a fraction.' };
    } else {
      const target = roundTo(value, want.dp);
      if (near(v, target)) return { ok: true };
      const place = 'to the nearest ' + PLACES[want.dp];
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
     {inv:tan}        an inverse function
     ------------------------------------------------------------ */

  const escape = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const FULL = { sin: 'sine', cos: 'cosine', tan: 'tangent' };

  function words(m) {
    return m.replace(/\{inv:(\w+)\}/g, '$1⁻¹').replace(/\{\w+:([^{}]*)\}/g, '$1').replace(/\[\[(.*?)\|(.*?)\]\]/g, (all, a, b) => `${/[ ·]/.test(a) ? `(${a})` : a}/${/[ ·]/.test(b) ? `(${b})` : b}`);
  }

  /** For screen readers. */
  function speech(m) {
    return m.replace(/\{inv:(\w+)\}/g, (all, f) => 'inverse ' + FULL[f] + ' of ').replace(/\{\w+:([^{}]*)\}/g, '$1').replace(/\[\[(.*?)\|(.*?)\]\]/g, '$1 over $2')
      .replace(/∠/g, 'angle ').replace(/°/g, ' degrees').replace(/≈/g, ' is about ').replace(/=/g, ' equals ').replace(/·|×/g, ' times ').replace(/÷/g, ' divided by ').replace(/\b(sin|cos|tan)\b/g, (all, f) => FULL[f] + ' ').replace(/[()]/g, ' ').replace(/\s+/g, ' ').trim();
  }

  function html(m) {
    const color = s => s.replace(/\{inv:(\w+)\}/g, '$1<sup>−1</sup>').replace(/\{(\w+):([^{}]*)\}/g, '<span class="c-$1">$2</span>');
    return color(escape(m).replace(/\[\[(.*?)\|(.*?)\]\]/g, (all, a, b) => `<span class="stacked" role="img" aria-label="${speech(a)} over ${speech(b)}"><span>${a}</span><span>${b}</span></span>`));
  }

  return { hash, random, codec, draw, buildSet, session, PLACES, roundTo, isExact, isTie, read, checkNumber, escape, words, speech, html };
});
