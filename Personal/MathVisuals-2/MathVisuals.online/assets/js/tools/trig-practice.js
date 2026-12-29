/* ============================================================
   Trig practice: what the shared practice screen can't know
   The questions come from trig-problems.js, the drawing from
   trig-figure.js, the screen itself from practice-screen.js.

     1. The drawing
     2. A fraction to build out of two sides
     3. The settings
     4. Start
   ============================================================ */
'use strict';

(function () {
  const M = window.TrigProblems.math, P = window.TrigProblems, X = window.TrigExplorer, F = window.TrigFigure;
  const $ = id => document.getElementById(id);

  /* some texts are { on, off }: with and without the words sin, cos and tan */
  const text = t => (t && typeof t === 'object' ? (X.names ? t.on : t.off) : t);

  /* ------------------------------------------------------------
     1. The drawing
     ------------------------------------------------------------ */

  /** What the class may see once `count` steps are out, with step `focus` heavy. */
  function lookAt(q, spec, count, focus = count - 1) {
    const look = { roles: {}, names: [], labels: {}, angles: {}, add: [], hl: [] };
    if (spec.level === 'supported' && q.fig.support) { Object.assign(look.roles, q.fig.support); look.names.push(...Object.keys(q.fig.support)); }
    q.steps.slice(0, count).forEach(({ show: s }) => {
      ['roles', 'labels', 'angles'].forEach(k => Object.assign(look[k], s[k]));
      ['names', 'add'].forEach(k => look[k].push(...(s[k] || [])));
      if (s.after) look.after = true;
    });
    if (q.steps[focus] && focus < count) look.hl = q.steps[focus].show.hl;
    return look;
  }

  let planned = { key: '', at: null };

  function figure(q, { shown, focus, lit, spec, paper }, size) {
    const look = lookAt(q, spec, shown, focus);
    if (paper) return F.draw(q.fig, look, size, F.plan(q.fig, [look], size));
    /* one scale for all the steps, so the triangle holds still while they come out */
    const key = JSON.stringify([q.fig, q.steps.length, spec.level, size, X.names]);
    if (planned.key !== key) planned = { key, at: F.plan(q.fig, Array.from({ length: q.steps.length + 1 }, (_, i) => lookAt(q, spec, i)), size) };
    look.picked = lit ? [lit] : [];
    const out = F.draw(q.fig, look, size, planned.at);
    return { svg: out.svg, at: (x, y) => sideAt(out.segs, x, y) };
  }

  /** The side nearest to a point, if one is within reach of a finger. */
  function sideAt(segs, x, y) {
    let best = null, least = 34;
    for (const [k, [a, b]] of Object.entries(segs)) {
      const dx = b.x - a.x, dy = b.y - a.y, t = Math.max(0, Math.min(1, ((x - a.x) * dx + (y - a.y) * dy) / (dx * dx + dy * dy || 1))), d = Math.hypot(x - a.x - t * dx, y - a.y - t * dy);
      if (d < least) { best = k; least = d; }
    }
    return best;
  }

  /* ------------------------------------------------------------
     2. A fraction to build out of two sides
     Press sides here or on the drawing. Top first, then bottom;
     press a place to change it.
     ------------------------------------------------------------ */

  const draftOf = w => w.draft || { sides: ['', ''], at: 0 };

  /** Put a side in the marked place, and mark the one that is still empty. */
  function put(side, w) {
    const { sides: [...sides], at } = draftOf(w);
    sides[at] = side;
    return { draft: { sides, at: sides[1 - at] ? at : 1 - at }, speak: `${at ? 'Bottom' : 'Top'}: ${side}` };
  }

  const builder = {
    when: q => !!q.build,
    before: q => q.build.before,
    html(q, w) {
      const { sides, at } = draftOf(w), done = w.solved, before = text(q.build.before), off = done ? ' aria-disabled="true"' : '';
      const place = i => `<button type="button" class="tp-slot" data-key="p${i}" data-place="${i}" aria-pressed="${!done && at === i}" aria-label="${i ? 'Bottom' : 'Top'}: ${sides[i] || 'empty'}"${off}>${sides[i] || '?'}</button>`;
      return `<div class="tp-build">${before ? `<span>${M.html(before)}</span>` : ''}<span class="tp-frac">${place(0)}${place(1)}</span>` +
        `<span class="tp-sides" role="group" aria-label="Sides">${q.fig.sides.map(k => `<button type="button" class="pr-choice" data-key="b${k}" data-side="${k}"${off}>${k}</button>`).join('')}</span>` +
        `<button type="button" class="btn btn-primary" data-key="check" data-check${done || !sides[0] || !sides[1] ? ' aria-disabled="true"' : ''}>Check</button></div>`;
    },
    press(data, q, w) {
      if (data.side) return put(data.side, w);
      if (data.place) return { draft: { ...draftOf(w), at: +data.place } };
      const { sides } = draftOf(w);
      return 'check' in data ? { result: P.judgeRatio(q.build, ...sides), more: { text: sides.join('/') } } : null;
    },
    tap: (side, q, w) => put(side, w)
  };

  /* ------------------------------------------------------------
     3. The settings
     ------------------------------------------------------------ */

  const uses = f => v => P.filtersFor(v.skills).includes(f);
  const LEVEL = {
    supported: 'The sides you use have their names on the drawing. Angles are 20°, 25°, 30° and so on.',
    standard: 'Whole numbers, and the right angle at the bottom.',
    challenge: 'Decimals, turned and flipped triangles, and an extra step where a skill has one.'
  };
  const settings = [
    { key: 'level', title: 'Level', kind: 'one', options: [{ v: 'supported', text: 'Supported' }, { v: 'standard', text: 'Standard' }, { v: 'challenge', text: 'Challenge' }], note: v => LEVEL[v.level] },
    'style',
    { key: 'fn', title: 'Functions', kind: 'many', options: P.FNS.map(f => ({ v: f, text: f })), when: uses('fn') },
    { key: 'place', title: 'x in the fraction', kind: 'one', options: [{ v: 'top', text: 'On the top' }, { v: 'bottom', text: 'On the bottom' }, { v: 'either', text: 'Either' }], when: uses('place') },
    { key: 'as', title: 'Write the ratio as', kind: 'one', options: [{ v: 'fraction', text: 'A fraction' }, { v: 'decimal', text: 'A decimal' }], when: uses('as') },
    { key: 'round', title: 'Round to the nearest', kind: 'one', options: [{ v: 0, text: 'Whole number' }, { v: 1, text: 'Tenth' }, { v: 2, text: 'Hundredth' }], when: uses('round') },
    { key: 'nums', title: 'Numbers', kind: 'one', more: true, options: [{ v: 'whole', text: 'Whole numbers' }, { v: 'decimal', text: 'Decimals' }, { v: 'special', text: '30°, 45°, 60°' }], when: uses('nums') },
    { key: 'corner', title: 'Look from', kind: 'one', more: true, options: [{ v: 'A', text: '∠A', say: 'Angle A' }, { v: 'B', text: '∠B', say: 'Angle B' }, { v: 'either', text: 'Either' }], when: uses('corner') },
    { key: 'view', title: 'Drawing', kind: 'one', more: true, options: [{ v: 'standard', text: 'Standard' }, { v: 'turned', text: 'Turned' }, { v: 'flipped', text: 'Flipped' }, { v: 'any', text: 'All kinds' }], when: uses('view') },
    'count', 'skills'
  ];

  /* ------------------------------------------------------------
     4. Start
     ------------------------------------------------------------ */

  /* the explorer has the same check box. Both change the one setting */
  const names = document.createElement('label');
  names.className = 'names';
  names.innerHTML = '<input type="checkbox" id="tpNames">Show sin, cos, tan';
  names.firstElementChild.addEventListener('change', ev => { X.names = ev.target.checked; practice.render(); });

  let zoomed = false;      // "Explore this triangle" had to turn Auto zoom on

  const practice = window.TrigPractice = window.PracticeScreen.mount({
    into: $('practiceBox'), app: document.querySelector('.tr-app'), modes: $('modes'), extra: names,
    name: 'Trig Ratio Explorer', mixed: 'Right triangles: mixed review',
    problems: { ...P, describe: q => P.describe(q.fig) },
    settings, onSetting: (v, key) => (key === 'level' ? { ...v, ...P.LEVELS[v.level] } : v),
    help: [
      '<strong>Ask the class,</strong> then press <em>Next step</em>. Press an earlier step to light up its sides again.',
      '<strong>Another like this</strong> asks one more of the same kind, with other numbers. The set stays as it is.',
      '<strong>Settings</strong> chooses the numbers, where x goes, and whether students pick or type an answer.'
    ],
    text, own: builder, figure, figureClass: 'tp-fig',
    note: q => (!X.names && P.SKILL[q.skill].names === 'needs' ? 'This skill can’t be done without sin, cos and tan, so they stay.' : ''),
    explore: { label: 'Explore this triangle', open: (q, name) => { zoomed = X.openTriangle(q.explore, `This is the triangle from ${name}. Press Practice to go back.`); } },
    enter() { if (zoomed) X.zoom = zoomed = false; },
    sync() { names.firstElementChild.checked = X.names; }
  });
})();
