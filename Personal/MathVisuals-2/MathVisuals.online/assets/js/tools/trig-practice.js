/* ============================================================
   Trig practice: the screen
   Puts the parts together. The questions come from trig-problems.js,
   the drawing from trig-figure.js, history and answer checking from
   practice-core.js, the settings form from practice-controls.js, the
   worksheet from practice-sheet.js.

     1. What is on
     2. Explore or Practice
     3. The question and its answer
     4. Hints and steps
     5. The drawing
     6. Moving through the set
     7. Settings and set codes
     8. Worksheet and answer key
     9. Start
   ============================================================ */
'use strict';

(function () {
  const C = window.PracticeCore, P = window.TrigProblems, X = window.TrigExplorer, F = window.TrigFigure;
  const $ = id => document.getElementById(id);
  const app = document.querySelector('.tr-app'), practice = $('practice'), stage = $('tpStage'), svg = $('tpFig');

  /* ------------------------------------------------------------
     1. What is on
     ------------------------------------------------------------ */

  const set = C.session({ build: P.build, like: P.like, key: P.key });

  /* like the explorer, all of this is kept until the page closes */
  const ui = {
    mode: 'explore',
    style: 'reveal',      // reveal: the teacher shows steps. choice, type: students answer. mix: some of each
    chosen: false,        // the teacher picked a style, so it stays
    look: null,           // the step whose sides are heavy; null is the newest
    hover: null,          // a side under the pointer
    settings: false,      // the settings are open
    zoomed: false,        // "Explore this triangle" had to turn Auto zoom on
    flash: ''             // a message about the set, until the next press
  };

  const names = () => X.names;
  const say = t => (t && typeof t === 'object' ? (names() ? t.on : t.off) : t || '');
  const setOff = (b, off) => b.setAttribute('aria-disabled', String(!!off));
  const isOff = b => b.getAttribute('aria-disabled') === 'true';
  const speak = text => { const live = $('tpLive'); live.textContent = ''; requestAnimationFrame(() => { live.textContent = text; }); };

  /** Replace the inside of a box only when it changed, without losing the keyboard's place in it. */
  const written = new WeakMap();
  function fill(el, html) {
    if (written.get(el) === html) return false;
    const f = document.activeElement, key = f && el.contains(f) ? f.dataset.key : null;
    el.innerHTML = html;
    written.set(el, html);
    if (key) { const again = el.querySelector(`[data-key="${key}"]`); if (again) again.focus({ preventScroll: true }); }
    return true;
  }

  /* ------------------------------------------------------------
     2. Explore or Practice
     ------------------------------------------------------------ */

  function show(mode) {
    if (mode === ui.mode) return;
    ui.mode = mode;
    const on = mode === 'practice';
    app.classList.toggle('is-practice', on);
    practice.hidden = !on;
    document.querySelectorAll('[data-explore]').forEach(el => { el.hidden = on; });
    document.querySelectorAll('[data-mode]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.mode === mode)));
    if (!on) return;
    if (ui.zoomed) { X.zoom = false; ui.zoomed = false; }
    if (!set.items.length) start({ ...P.DEFAULTS });
    render();
  }

  document.querySelectorAll('[data-mode]').forEach(b => b.addEventListener('click', () => show(b.dataset.mode)));

  /** The same triangle in the explorer. The question waits here as it is. */
  function explore() {
    const q = set.question, n = set.at + 1;
    show('explore');
    ui.zoomed = X.openTriangle(q.explore, `This is the triangle from question ${n}. Press Practice to go back.`);
    document.querySelector('[data-mode="practice"]').focus({ preventScroll: true });
  }

  /* ------------------------------------------------------------
     3. The question and its answer
     ------------------------------------------------------------ */

  /** How this question is answered: reveal, choice or type. */
  function styleOf(q, style = ui.style) {
    const s = style === 'mix' ? (C.hash(q.sig) % 2 ? 'type' : 'choice') : style;
    return s === 'type' && !q.number && !q.build ? 'choice' : s;
  }

  const skillOf = q => P.SKILL[q.skill];
  const letters = m => C.words(m).length;

  function question(q) {
    const text = say(q.ask);
    $('tpAsk').innerHTML = (q.story ? `<span class="tp-story">${C.html(q.story)} </span>` : '') + C.html(text);
    $('tpAsk').classList.toggle('is-long', letters(text) > 44);
    const lines = [say(q.note)];
    if (!names() && skillOf(q).names === 'needs') lines.push('This skill can’t be done without sin, cos and tan, so they stay.');
    const note = lines.filter(Boolean).join(' ');
    $('tpNote').innerHTML = C.html(note);
    $('tpNote').hidden = !note;
  }

  /** Where a student answers. Which choice is right is not in the page, only in the check. */
  function reply(q, w) {
    const style = styleOf(q), done = w.solved, last = w.tries[w.tries.length - 1];
    if (style === 'type' && q.number) {
      const n = q.number;
      return `<form class="tp-type"><label for="tpBox">${C.html(n.before)}</label><input id="tpBox" data-key="box" class="size-box" type="text" inputmode="${n.exact ? 'text' : 'decimal'}" autocomplete="off" value="${last ? C.escape(last.text || '') : ''}"${done ? ' readonly' : ''}>` +
        `${n.after ? `<span>${n.after}</span>` : ''}<button class="btn btn-primary" data-key="check"${done ? ' aria-disabled="true"' : ''}>Check</button></form>`;
    }
    if (style === 'type' && q.build) return builder(q, w);
    if (style !== 'choice' && !q.tap) return '';
    const wide = Math.max(...q.choices.map(c => letters(say(c.text)))), mark = i => (w.tries.some(t => t.pick === i) ? (q.choices[i].ok ? ' is-right' : ' is-wrong') : done && w.steps === q.steps.length && q.choices[i].ok ? ' is-right' : '');
    return `<div class="tp-choices${wide > 11 ? ' is-list' : ''}" style="--n:${q.choices.length}" role="group" aria-label="Choices">` + q.choices.map((c, i) => {
      const m = mark(i);
      return `<button type="button" class="tp-choice${m}" data-key="c${i}" data-choice="${i}"${done ? ' aria-disabled="true"' : ''}>${C.html(say(c.text))}${m ? `<i aria-hidden="true">${m === ' is-right' ? '✓' : '✕'}</i><span class="sr-only">${m === ' is-right' ? ', right' : ', not right'}</span>` : ''}</button>`;
    }).join('') + '</div>';
  }

  /* A fraction to build: press sides here or on the drawing. Top first, then bottom; press a place to change it. */
  const draftOf = w => w.draft || { sides: ['', ''], at: 0 };

  function builder(q, w) {
    const { sides, at } = draftOf(w), done = w.solved, before = say(q.build.before), off = done ? ' aria-disabled="true"' : '';
    const place = i => `<button type="button" class="tp-slot" data-key="p${i}" data-place="${i}" aria-pressed="${!done && at === i}" aria-label="${i ? 'Bottom' : 'Top'}: ${sides[i] || 'empty'}"${off}>${sides[i] || '?'}</button>`;
    return `<div class="tp-build">${before ? `<span>${C.html(before)}</span>` : ''}<span class="tp-frac">${place(0)}${place(1)}</span>` +
      `<span class="tp-sides" role="group" aria-label="Sides">${q.fig.sides.map(k => `<button type="button" class="tp-choice" data-key="b${k}" data-side="${k}"${off}>${k}</button>`).join('')}</span>` +
      `<button type="button" class="btn btn-primary" data-key="check" data-check${done || !sides[0] || !sides[1] ? ' aria-disabled="true"' : ''}>Check</button></div>`;
  }

  /** Put a side in the marked place, and mark the one that is still empty. */
  function place(side) {
    const w = set.work, d = draftOf(w), sides = d.sides.slice();
    if (w.solved) return;
    sides[d.at] = side;
    w.draft = { sides, at: sides[1 - d.at] ? d.at : 1 - d.at };
    w.msg = null;
    ui.flash = '';
    render();
    speak(`${d.at ? 'Bottom' : 'Top'}: ${side}`);
  }

  /** What to say about the last thing that happened to this question. */
  function message(w) {
    const m = w.msg;
    if (ui.flash) return ['info', C.escape(ui.flash)];
    return m ? [m.kind, C.html(m.text)] : ['', ''];
  }

  const ending = q => { const s = q.steps[q.steps.length - 1]; return say(s.math) || say(s.say); };

  function judge(result, more) {
    const q = set.question, w = set.work;
    ui.flash = '';
    if (result.empty) { w.msg = { kind: 'info', text: result.say }; render(); speak(C.speech(result.say)); return; }
    set.answer({ ok: result.ok, ...more });
    w.msg = result.ok ? { kind: 'right', text: 'Right. ' + ending(q) } : result.form ? { kind: 'form', text: result.say } : { kind: 'wrong', text: 'Not yet. ' + (result.say || 'Check it again, or press Hint.') };
    render();
    speak(C.speech(w.msg.text));
  }

  const pick = i => { const c = set.question.choices[i]; if (!set.work.solved) judge({ ok: c.ok, say: say(c.say) }, { pick: i }); };

  $('tpReply').addEventListener('click', ev => {
    const b = ev.target.closest('button'), w = set.work;
    if (!b || isOff(b)) return;
    if (b.dataset.choice) pick(+b.dataset.choice);
    else if (b.dataset.side) place(b.dataset.side);
    else if (b.dataset.place) { w.draft = { ...draftOf(w), at: +b.dataset.place }; render(); }
    else if ('check' in b.dataset) { const { sides } = draftOf(w); judge(P.judgeRatio(set.question.build, ...sides), { text: sides.join('/') }); }
  });

  $('tpReply').addEventListener('submit', ev => {
    ev.preventDefault();
    const q = set.question, text = $('tpBox').value;
    if (!set.work.solved) judge(C.checkNumber(q.number, text), { text });
    if (!set.work.solved) $('tpBox').select();
  });

  /* ------------------------------------------------------------
     4. Hints and steps
     ------------------------------------------------------------ */

  function steps(q, w) {
    const at = ui.look === null ? w.steps - 1 : ui.look;
    return q.steps.slice(0, w.steps).map((s, i) =>
      `<li><button type="button" class="tp-step${s.end ? ' is-end' : ''}" data-key="s${i}" data-step="${i}" aria-pressed="${i === at}">${s.say ? `<span class="tp-say">${C.html(say(s.say))}</span>` : ''}${s.math ? `<span class="tp-math">${C.html(say(s.math))}</span>` : ''}${s.why ? `<span class="tp-why">${C.html(say(s.why))}</span>` : ''}</button></li>`).join('');
  }

  function revealed() {
    const q = set.question, w = set.work, s = q.steps[w.steps - 1];
    w.msg = null;
    ui.look = null;
    ui.flash = '';
    render();
    if (s) speak(C.speech([say(s.say), say(s.why), say(s.math)].filter(Boolean).join(' ')));
  }

  const act = (id, go) => $(id).addEventListener('click', ev => { if (!isOff(ev.currentTarget)) go(); });

  act('tpHint', () => {
    const w = set.work, q = set.question;
    if (!set.hint()) w.hints = 1;       // after the last one, the first again
    ui.flash = '';
    w.msg = { kind: 'hint', text: say(q.hints[w.hints - 1]) };
    render();
    speak(C.speech(w.msg.text));
  });
  act('tpStep', () => { if (set.step()) revealed(); });
  act('tpAll', () => { set.reveal(); revealed(); });
  act('tpBack', () => { if (set.back()) revealed(); });
  act('tpExplore', explore);

  $('tpSteps').addEventListener('click', ev => {
    const b = ev.target.closest('[data-step]');
    if (!b) return;
    ui.look = +b.dataset.step;
    render();
  });

  /* ------------------------------------------------------------
     5. The drawing
     ------------------------------------------------------------ */

  /** What the class may see once `count` steps are out, with step `focus` heavy. */
  function lookAt(q, count, focus = count - 1) {
    const look = { roles: {}, names: [], labels: {}, angles: {}, add: [], hl: [] };
    if (set.spec.level === 'supported' && q.fig.support) { Object.assign(look.roles, q.fig.support); look.names.push(...Object.keys(q.fig.support)); }
    q.steps.slice(0, count).forEach(({ show: s }) => {
      ['roles', 'labels', 'angles'].forEach(k => Object.assign(look[k], s[k]));
      ['names', 'add'].forEach(k => look[k].push(...(s[k] || [])));
      if (s.after) look.after = true;
    });
    if (q.steps[focus] && focus < count) look.hl = q.steps[focus].show.hl;
    return look;
  }

  let planned = { key: '', at: null }, segs = {};

  /** Sides can be pressed on the drawing: to name one, or to build a fraction. */
  const building = q => !!q.build && styleOf(q) === 'type', taps = (q, w) => !w.solved && (!!q.tap || building(q));

  function figure(q, w) {
    const W = stage.clientWidth, fs = parseFloat(getComputedStyle(stage).fontSize), strip = q.explore ? 1.7 * parseFloat(getComputedStyle(document.documentElement).fontSize) + 34 : 0, H = stage.clientHeight - strip;
    if (!W || H <= 0) return;
    const size = { W, H, fs }, key = JSON.stringify([q.fig, q.steps.length, set.spec.level, W, H, fs]);
    /* one scale for all the steps, so the triangle holds still while they come out */
    if (planned.key !== key) planned = { key, at: F.plan(q.fig, Array.from({ length: q.steps.length + 1 }, (_, i) => lookAt(q, i)), size) };
    const look = lookAt(q, w.steps, ui.look === null ? w.steps - 1 : ui.look);
    look.picked = ui.hover && taps(q, w) ? [ui.hover] : [];
    const out = F.draw(q.fig, look, size, planned.at);
    segs = out.segs;
    svg.setAttribute('viewBox', `0 0 ${W} ${H + strip}`);
    svg.innerHTML = out.svg;
    svg.setAttribute('aria-label', P.describe(q.fig));
    stage.classList.toggle('is-tap', taps(q, w));
  }

  /** The side nearest to a point, if one is within reach of a finger. */
  function sideAt(ev) {
    const r = svg.getBoundingClientRect(), x = ev.clientX - r.left, y = ev.clientY - r.top;
    let best = null, least = 34;
    for (const [k, [a, b]] of Object.entries(segs)) {
      const dx = b.x - a.x, dy = b.y - a.y, t = Math.max(0, Math.min(1, ((x - a.x) * dx + (y - a.y) * dy) / (dx * dx + dy * dy || 1))), d = Math.hypot(x - a.x - t * dx, y - a.y - t * dy);
      if (d < least) { best = k; least = d; }
    }
    return best;
  }

  const point = k => { if (ui.hover !== k) { ui.hover = k; figure(set.question, set.work); } };
  svg.addEventListener('pointermove', ev => { if (taps(set.question, set.work) && ev.pointerType === 'mouse') point(sideAt(ev)); });
  svg.addEventListener('pointerleave', () => point(null));
  svg.addEventListener('click', ev => {
    const q = set.question, k = taps(q, set.work) && sideAt(ev);
    if (!k) return;
    ui.hover = null;
    if (building(q)) { place(k); return; }
    const i = q.choices.findIndex(c => c.text === k);
    if (i >= 0) pick(i);
  });

  /* ------------------------------------------------------------
     6. Moving through the set
     ------------------------------------------------------------ */

  function render() {
    if (ui.mode !== 'practice') return;
    const q = set.question, w = set.work, n = set.items.length, end = set.at === n - 1, all = w.steps === q.steps.length;
    $('tpNames').checked = names();
    fillSkills();
    $('tpPanel').hidden = ui.settings;
    $('tpSettings').hidden = !ui.settings;
    $('tpSettingsBtn').setAttribute('aria-expanded', String(ui.settings));

    $('tpCount').textContent = `${set.at + 1} of ${n}`;
    $('tpCount').setAttribute('aria-label', `Question ${set.at + 1} of ${n}`);
    setOff($('tpPrev'), set.at === 0);
    $('tpNext').textContent = end ? 'New set' : 'Next ›';
    $('tpNext').setAttribute('aria-label', end ? 'New set' : 'Next question');
    setOff($('tpUndo'), !set.canUndo);

    question(q);
    fill($('tpReply'), reply(q, w));
    const [kind, text] = message(w);
    $('tpMsg').className = 'tp-msg' + (kind ? ' is-' + kind : '');
    fill($('tpMsg'), text);
    $('tpMsg').hidden = !text;
    const added = fill($('tpSteps'), steps(q, w));

    setOff($('tpHint'), all);
    setOff($('tpBack'), !w.steps);
    setOff($('tpAll'), all);
    setOff($('tpStep'), all);
    $('tpExplore').hidden = !w.solved || !q.explore;

    /* one solid button: the next thing to press */
    const answering = styleOf(q) === 'type' && !w.solved;
    $('tpStep').classList.toggle('btn-primary', !all && !answering && !(w.solved && !w.steps));
    $('tpNext').classList.toggle('btn-primary', all || (w.solved && !w.steps));

    figure(q, w);
    if (added && w.steps) {
      const box = $('tpScroll'), last = $('tpSteps').lastElementChild;
      box.scrollTop = box.scrollHeight;
      if (last) last.scrollIntoView({ block: 'nearest' });       // in one column the page scrolls, not the box
    }
  }

  /** Something new on the screen: nothing left over from before. */
  function fresh(text = '') {
    ui.look = null;
    ui.hover = null;
    ui.flash = text;
    ui.settings = false;
    render();
    $('tpScroll').scrollTop = 0;
    speak((text ? text + ' ' : '') + `Question ${set.at + 1} of ${set.items.length}. ${C.speech([set.question.story, say(set.question.ask)].filter(Boolean).join(' '))} ${P.describe(set.question.fig)}`);
  }

  const few = () => (set.missing ? `Only ${set.items.length} different question${set.items.length === 1 ? ' fits' : 's fit'} these settings.` : '');

  /** Open a set, unless nothing fits. */
  function start(spec, extras = []) {
    if (!P.build(spec).items.length) return false;
    set.open(spec, extras);
    fresh(few());
    return true;
  }

  const newSet = () => start({ ...set.spec, seed: 1 + Math.floor(Math.random() * (2 ** 20 - 1)) });

  act('tpPrev', () => { set.go(set.at - 1); fresh(); });
  act('tpNext', () => { if (set.at === set.items.length - 1) newSet(); else { set.go(set.at + 1); fresh(); } });
  act('tpLike', () => { const got = set.another(); fresh(got ? '' : 'There are no more questions like this one with these settings.'); });
  act('tpUndo', () => { set.undo(); fresh(); });
  act('tpReset', () => { set.again(); fresh(); });

  $('tpNames').addEventListener('change', ev => { X.names = ev.target.checked; planned.key = ''; render(); });

  /* ------------------------------------------------------------
     7. Settings and set codes
     ------------------------------------------------------------ */

  const EVERY = P.SKILLS.map(s => s.id), sameList = (a, b) => a.length === b.length && a.every(x => b.includes(x));

  function fillSkills() {
    const now = set.spec.skills, value = now.length === 1 ? now[0] : sameList(now, EVERY) ? 'all' : 'own';
    fill($('tpSkill'), P.SKILLS.map(s => `<option value="${s.id}">${s.title}</option>`).join('') + `<option value="all">Mixed review</option><option value="own">${value === 'own' ? `My mix of ${now.length} skills` : 'My own mix…'}</option>`);
    if ($('tpSkill').value !== value) $('tpSkill').value = value;
  }

  $('tpSkill').addEventListener('change', ev => {
    const v = ev.target.value;
    if (v === 'own') { openSettings(true); return; }
    if (!ui.chosen) ui.style = v === 'all' ? 'mix' : 'reveal';
    start({ ...set.spec, skills: v === 'all' ? EVERY : [v], seed: 0 });
  });

  const uses = f => v => P.filtersFor(v.skills).includes(f);
  const LEVEL = {
    supported: 'The sides you use have their names on the drawing. Angles are 20°, 25°, 30° and so on.',
    standard: 'Whole numbers, and the right angle at the bottom.',
    challenge: 'Decimals, turned and flipped triangles, and an extra step where a skill has one.'
  };
  const form = window.PracticeControls.controls($('tpForm'), [
    { key: 'level', title: 'Level', kind: 'one', options: [{ v: 'supported', text: 'Supported' }, { v: 'standard', text: 'Standard' }, { v: 'challenge', text: 'Challenge' }], note: v => LEVEL[v.level] },
    { key: 'style', title: 'Answers', kind: 'one', options: [{ v: 'reveal', text: 'I show the steps' }, { v: 'choice', text: 'Multiple choice' }, { v: 'type', text: 'Students type' }, { v: 'mix', text: 'Some of each' }] },
    { key: 'fn', title: 'Functions', kind: 'many', options: P.FNS.map(f => ({ v: f, text: f })), when: uses('fn') },
    { key: 'place', title: 'x in the fraction', kind: 'one', options: [{ v: 'top', text: 'On the top' }, { v: 'bottom', text: 'On the bottom' }, { v: 'either', text: 'Either' }], when: uses('place') },
    { key: 'as', title: 'Write the ratio as', kind: 'one', options: [{ v: 'fraction', text: 'A fraction' }, { v: 'decimal', text: 'A decimal' }], when: uses('as') },
    { key: 'round', title: 'Round to the nearest', kind: 'one', options: [{ v: 0, text: 'Whole number' }, { v: 1, text: 'Tenth' }, { v: 2, text: 'Hundredth' }], when: uses('round') },
    { key: 'nums', title: 'Numbers', kind: 'one', more: true, options: [{ v: 'whole', text: 'Whole numbers' }, { v: 'decimal', text: 'Decimals' }, { v: 'special', text: '30°, 45°, 60°' }], when: uses('nums') },
    { key: 'corner', title: 'Look from', kind: 'one', more: true, options: [{ v: 'A', text: '∠A', say: 'Angle A' }, { v: 'B', text: '∠B', say: 'Angle B' }, { v: 'either', text: 'Either' }], when: uses('corner') },
    { key: 'view', title: 'Drawing', kind: 'one', more: true, options: [{ v: 'standard', text: 'Standard' }, { v: 'turned', text: 'Turned' }, { v: 'flipped', text: 'Flipped' }, { v: 'any', text: 'All kinds' }], when: uses('view') },
    { key: 'count', title: 'Questions in a set', kind: 'one', more: true, options: [5, 10, 15, 20].map(n => ({ v: n, text: String(n) })) },
    { key: 'skills', title: 'Skills in this set', kind: 'many', more: true, options: P.SKILLS.map(s => ({ v: s.id, text: s.title })) }
  ], (v, key) => {
    if (key === 'level') v = { ...v, ...P.LEVELS[v.level] };
    applyLabel(v);
    return v;
  });

  /** Does this make other questions, or only change how they are answered? */
  const differs = v => P.FIELDS.some(f => f.key !== 'seed' && JSON.stringify([].concat(v[f.key]).sort()) !== JSON.stringify([].concat(set.spec[f.key]).sort()));
  const applyLabel = v => { $('tpApply').textContent = !differs(v) && v.style !== ui.style ? 'Done' : 'Make a new set'; $('tpFormSay').textContent = ''; };

  function openSettings(unfold) {
    ui.settings = true;
    form.set({ ...set.spec, style: ui.style });
    if (unfold) form.unfold();
    applyLabel(form.get());
    $('tpCode').value = P.codes.encode(set.spec, set.extras);
    render();
    const first = $('tpForm').querySelector(unfold ? '[name="pc-skills"]' : 'input:checked');
    first.focus({ preventScroll: !unfold });
  }

  function closeSettings() { ui.settings = false; render(); $('tpSettingsBtn').focus({ preventScroll: true }); }

  act('tpSettingsBtn', () => (ui.settings ? closeSettings() : openSettings()));
  act('tpCancel', closeSettings);
  act('tpApply', () => {
    const { style, ...spec } = form.get(), other = differs(spec);
    if (style !== ui.style) { ui.style = style; ui.chosen = true; if (!other) { closeSettings(); return; } }
    if (!(other ? start({ ...spec, seed: 0 }) : newSet())) { $('tpFormSay').textContent = 'No question fits these settings. Change one and try again.'; return; }
    $('tpSettingsBtn').focus({ preventScroll: true });
  });

  /** A code gives back the same questions, with every "Another like this". */
  function openCode(text) {
    const got = P.codes.decode(text);
    return !!got && start(got.values, got.extras);
  }

  $('tpCodeForm').addEventListener('submit', ev => {
    ev.preventDefault();
    if (openCode($('tpCode').value)) $('tpSettingsBtn').focus({ preventScroll: true });
    else { $('tpFormSay').textContent = 'That isn’t a set code. Check each letter and number.'; $('tpCode').select(); }
  });

  practice.addEventListener('keydown', ev => { if (ev.key === 'Escape' && ui.settings) { ev.preventDefault(); closeSettings(); } });

  /* ------------------------------------------------------------
     8. Worksheet and answer key
     Both are made from the set on the screen, in its order.
     ------------------------------------------------------------ */

  const printBox = $('tpPrint'), PAPER = { W: 300, H: 138, fs: 14.5 };
  const paper = window.PracticeControls.controls($('tpPrintForm'), [
    { key: 'style', title: 'Answers', kind: 'one', options: [{ v: 'write', text: 'Students write' }, { v: 'choice', text: 'Multiple choice' }] },
    { key: 'room', title: 'Room to work', kind: 'one', options: [{ v: 0.35, text: 'A little' }, { v: 0.8, text: 'Some' }, { v: 1.7, text: 'A lot' }] }
  ]);
  paper.set({ style: 'write', room: 0.8 });

  function figureOnPaper(q, steps) {
    const look = { ...lookAt(q, steps), hl: [] }, size = { ...PAPER, H: q.story ? 165 : PAPER.H }, at = F.plan(q.fig, [look], size);
    return `<svg class="tp-fig" viewBox="0 0 ${size.W} ${size.H}" width="${size.W}" height="${size.H}" style="font-size:${size.fs}px" role="img" aria-label="${C.escape(P.describe(q.fig))}">${F.draw(q.fig, look, size, at).svg}</svg>`;
  }

  /** What to write on. The steps and the answer are only made for a key. */
  function onPaper(q, kind, { style, room }) {
    const choice = style === 'choice', n = q.number, right = q.choices.findIndex(c => c.ok), texts = q.choices.map(c => C.html(say(c.text)));
    const line = n ? `${C.html(say(n.before))} ____ ${n.after || ''}` : q.build ? `${C.html(say(q.build.before))} ____` : 'Answer: ____';
    const out = {
      ask: (q.story ? `<span class="tp-story">${C.html(q.story)} </span>` : '') + C.html(say(q.ask)), note: C.html(say(q.note)),
      figure: figureOnPaper(q, kind === 'key' ? q.steps.length : 0), choices: choice ? texts : null, room: n ? room : Math.min(room, 0.35), reply: choice ? 'Answer: ____' : line
    };
    if (kind !== 'key') return out;
    const last = !choice && (n || q.build);       // the last step is the answer itself
    return {
      ...out, answer: last ? C.html(ending(q)) : (choice ? `(${right + 1}) ` : '') + texts[right],
      steps: q.steps.slice(0, last ? -1 : undefined).map(s => [s.say && C.html(say(s.say)), s.math && `<b>${C.html(say(s.math))}</b>`].filter(Boolean).join(' '))
    };
  }

  const titleOf = () => { const now = set.spec.skills; return now.length === 1 ? P.SKILL[now[0]].title : 'Right triangles: mixed review'; };

  function print(kind) {
    window.PracticeSheet.print({ kind, title: titleOf(), code: P.codes.encode(set.spec, set.extras), source: 'MathVisuals Trig Ratio Explorer', items: set.items.map(q => onPaper(q, kind, paper.get())) });
  }

  act('tpPrintBtn', () => {
    paper.set({ ...paper.get(), style: ui.style === 'choice' ? 'choice' : 'write' });
    $('tpPrintSay').textContent = `${titleOf()}, ${set.items.length} question${set.items.length === 1 ? '' : 's'}. The worksheet has no answers on it.`;
    printBox.showModal();
  });
  act('tpPrintSheet', () => print('worksheet'));
  act('tpPrintKey', () => print('key'));

  /* ------------------------------------------------------------
     9. Start
     ------------------------------------------------------------ */

  const help = $('tpHelp');
  $('tpHelpBtn').addEventListener('click', () => help.showModal());
  [help, printBox].forEach(box => box.addEventListener('click', ev => { if (ev.target === box || ev.target.closest('[data-close]')) box.close(); }));

  new ResizeObserver(() => { if (ui.mode === 'practice' && set.items.length) figure(set.question, set.work); }).observe(stage);
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => { planned.key = ''; if (ui.mode === 'practice') figure(set.question, set.work); });

  /* …/trig-ratio-explorer/#practice opens here, and #T0ZM-7900-004 opens that set */
  function fromLink() {
    const hash = decodeURIComponent(location.hash.slice(1));
    if (hash === 'practice') show('practice');
    else if (P.codes.decode(hash)) { show('practice'); openCode(hash); }
  }
  window.addEventListener('hashchange', fromLink);
  fromLink();

  window.TrigPractice = { set, ui, show, openCode };
})();
