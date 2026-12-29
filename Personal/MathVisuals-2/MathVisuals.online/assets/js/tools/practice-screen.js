/* ============================================================
   Practice screen: one question at a time, beside a tool
   Knows nothing about the subject. It makes its own page parts and
   connects the others: history and checking (practice-core.js), the
   settings form (practice-controls.js), the paper (practice-sheet.js).
   How a tool uses it, with the smallest one that works: PRACTICE.md,
   beside the README.

     PracticeScreen.mount(tool) → { set, ui, show, openCode, render, problems }

   What a tool hands in. Only the first four are needed.
     into       the empty <section> that practice goes in, inside .tool-frame. Its id can't be "practice": a link that
                ends in #practice would scroll to it
     name       'Trig Ratio Explorer'
     problems   { build, like, key, codes, FIELDS, DEFAULTS, SKILLS, describe, math, clash }
                  clash(spec) → '' or why these settings don't go together. Asked before any question is made
     settings   fields for practice-controls.js. 'style', 'count' and 'skills' stand for the shared ones

     app        the tool's own screen. It is hidden, not changed, while Practice is on
     modes      the Explore | Practice buttons ([data-mode]). They go along to whichever screen is on
     extra      an element of the tool's own, beside those buttons
     help       the lines of "How it works", as html
     mixed      what to call a set of several skills on paper
     onSetting  (values, key) → values, when one setting changes others
     text       t => the text to show now, when the questions carry more than one version of it
     note       q => one more line under the question
     figure     (q, view, size) → { svg, at }. Draws the picture for the screen and for paper; without it there is none
                  view   { shown: steps that are out, focus: the lit one or −1, lit: part under the pointer,
                           draft: what own has half done, spec, paper }
                  size   { W, H, fs }, in pixels. font changes when the page's font has arrived
                  at     (x, y) → the part of the picture there, or null. Only for answers given by pressing it
     figureClass   a class for the svg
     own        the tool's own way to answer: { when(q), html(q, work), press(data, q, work), tap(part, q, work), before(q) }
                  press and tap give { draft, speak } to keep something half done, or { result: { ok, say }, more } to check it
                  html has a button for all that tap can do: not everyone can press a picture
                  before: what stands before the line to write on, on paper. Without it there is no line: the picture is the answer
     explore    { label, open(q, name) }: the same example on the tool's own screen
     enter      runs when Practice comes on.   sync   runs before every drawing

   Nothing here moves on by itself, and nothing about the answer is on the page before it is time.
   ============================================================ */
'use strict';

(function () {
  const C = window.PracticeCore, esc = C.escape;

  /* ------------------------------------------------------------
     1. The page parts
     ------------------------------------------------------------ */

  const btn = (id, text, more = '') => `<button id="${id}" class="btn btn-ghost" type="button"${more}>${text}</button>`;

  const PARTS = tool => `
    <h1 class="sr-only">${esc(tool.name)}: practice</h1>
    <div class="pr-modes" id="prModes"></div>
    <div class="pr-head">
      <label class="sr-only" for="prSkill">Skill</label>
      <select id="prSkill" class="form-control"></select>
      <p id="prTitle" class="pr-title" hidden></p>
      ${btn('prSettingsBtn', 'Settings', ' aria-expanded="false" aria-controls="prSettings"')}
      ${btn('prPrintBtn', 'Print', ' aria-haspopup="dialog"')}
    </div>
    <div class="pr-bar">
      <div class="pr-nav">
        <button id="prPrev" class="btn btn-ghost btn-icon" type="button" aria-label="Previous question">‹</button>
        <p id="prCount" class="pr-count"></p>
        <button id="prNext" class="btn" type="button">Next ›</button>
      </div>
      ${btn('prLike', 'Another like this')}
      <div class="tool-actions">${btn('prHelpBtn', 'How it works')}${btn('prUndo', 'Undo')}${btn('prReset', 'Start over')}</div>
    </div>
    <div class="pr-stage" id="prStage"><svg id="prFig" class="${tool.figureClass || ''}" role="img"></svg>${btn('prExplore', tool.explore ? esc(tool.explore.label) : '', ' hidden')}</div>
    <div class="pr-panel" id="prPanel">
      <div class="pr-ask"><p id="prAsk" class="pr-question"></p><p id="prNote" class="pr-note" hidden></p></div>
      <div class="pr-work" id="prScroll"><div id="prReply"></div><p id="prMsg" class="pr-msg" hidden></p><ol id="prSteps" class="pr-steps"></ol></div>
      <div class="pr-acts">${btn('prHint', 'Hint')}${btn('prBack', 'Back')}<button id="prStep" class="btn" type="button">Next step</button>${btn('prAll', 'Show answer')}</div>
    </div>
    <div class="pr-panel pr-settings" id="prSettings" role="region" aria-label="Settings" hidden>
      <div class="pr-work">
        <form id="prForm" onsubmit="return false"></form>
        <form id="prCodeForm" class="pr-code">
          <label for="prCode">Set code</label>
          <input id="prCode" class="pr-box" type="text" autocomplete="off" autocapitalize="characters" spellcheck="false">
          <button class="btn btn-ghost" type="submit">Open</button>
          ${btn('prLink', 'Copy link')}
          <p>The code and the link bring back these questions, with nothing shown. Type another code to open its set.</p>
        </form>
      </div>
      <p id="prFormSay" class="pr-msg is-wrong" role="alert"></p>
      <div class="pr-acts"><button id="prApply" class="btn btn-primary" type="button">Make a new set</button>${btn('prCancel', 'Cancel')}</div>
    </div>
    <p id="prLive" class="sr-only" aria-live="polite"></p>`;

  const DIALOGS = tool => `
    <dialog class="help-dialog pr-dialog" id="prHelp" aria-labelledby="prHelpTitle">
      <h2 id="prHelpTitle">Practice</h2>
      <ol>${(tool.help || HELP).map(line => `<li>${line}</li>`).join('')}</ol>
      <button class="btn btn-primary" type="button" data-close>Got it</button>
    </dialog>
    <dialog class="help-dialog pr-dialog pr-settings" id="prPrint" aria-labelledby="prPrintTitle">
      <h2 id="prPrintTitle">Print this set</h2>
      <p id="prPrintSay"></p>
      <form id="prPrintForm" onsubmit="return false"></form>
      <div class="pr-print">
        <button id="prPrintSheet" class="btn btn-primary" type="button">Print worksheet</button>
        ${btn('prPrintKey', 'Print answer key')}
        <button class="btn btn-ghost" type="button" data-close>Close</button>
      </div>
      <p class="pc-note">The print preview of the key shows the answers on this screen.</p>
    </dialog>`;

  const HELP = [
    '<strong>Ask the class,</strong> then press <em>Next step</em>. Press an earlier step to light it up again.',
    '<strong>Another like this</strong> asks one more of the same kind. The set stays as it is.',
    '<strong>Settings</strong> chooses the questions, and whether students pick or type an answer.'
  ];

  function mount(tool) {
    const P = tool.problems, M = P.math || C, { into } = tool, $ = id => document.getElementById(id);
    into.classList.add('pr');
    into.innerHTML = PARTS(tool);
    into.insertAdjacentHTML('afterend', DIALOGS(tool));
    const stage = $('prStage'), svg = $('prFig');
    if (tool.extra) $('prModes').append(tool.extra);
    if (!tool.figure) into.classList.add('has-no-figure');

    /* ------------------------------------------------------------
       2. What is on
       ------------------------------------------------------------ */

    const set = C.session(P);

    /* all of this is kept until the page closes */
    const ui = {
      mode: 'explore',
      style: 'reveal',      // reveal: the teacher shows steps. choice, type: students answer. mix: some of each
      chosen: false,        // the teacher picked a style, so it stays
      look: null,           // the step that is lit; null is the newest
      hover: null,          // a part of the picture under the pointer
      settings: false,      // the settings are open
      flash: '',            // html: a message about the set, until the next press
      font: 0
    };

    const say = t => (tool.text ? tool.text(t) : t) || '';
    const setOff = (b, off) => b.setAttribute('aria-disabled', String(!!off));
    const isOff = b => b.getAttribute('aria-disabled') === 'true';
    const speak = text => { const live = $('prLive'); live.textContent = ''; requestAnimationFrame(() => { live.textContent = text; }); };
    const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;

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
       3. Explore or Practice
       ------------------------------------------------------------ */

    const { app, modes } = tool, home = modes && { box: modes.parentElement, next: modes.nextSibling };

    function show(mode) {
      if (mode === ui.mode) return;
      ui.mode = mode;
      const on = mode === 'practice', held = modes && modes.contains(document.activeElement) ? document.activeElement : null;
      if (modes) {
        if (on) $('prModes').prepend(modes); else home.box.insertBefore(modes, home.next);
        modes.querySelectorAll('[data-mode]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.mode === mode)));
      }
      if (app) app.hidden = on;
      into.hidden = !on;
      if (held) held.focus({ preventScroll: true });
      if (!on) return;
      if (tool.enter) tool.enter();
      if (!set.items.length) start({ ...P.DEFAULTS });
      render();
    }

    if (modes) modes.addEventListener('click', ev => { const b = ev.target.closest('[data-mode]'); if (b) show(b.dataset.mode); });

    /* ------------------------------------------------------------
       4. The question and its answer
       ------------------------------------------------------------ */

    const own = q => !!tool.own && tool.own.when(q);

    /** How this question is answered: reveal, choice or type. */
    function styleOf(q, style = ui.style) {
      const s = style === 'mix' ? (C.hash(q.sig) % 2 ? 'type' : 'choice') : style, typed = !!q.number || own(q);
      return s === 'type' && !typed ? 'choice' : s === 'choice' && !q.choices ? 'type' : s;       // a question that can't be asked this way is asked the other way
    }

    const letters = m => M.words(m).length;

    function question(q) {
      const text = say(q.ask);
      $('prAsk').innerHTML = (q.story ? `<span class="pr-story">${M.html(q.story)} </span>` : '') + M.html(text);
      $('prAsk').classList.toggle('is-long', letters(text) > 44);
      const note = [say(q.note), tool.note && tool.note(q)].filter(Boolean).join(' ');
      $('prNote').innerHTML = M.html(note);
      $('prNote').hidden = !note;
    }

    /** Where a student answers. Which choice is right is not in the page, only in the check. */
    function reply(q, w) {
      const style = styleOf(q), done = w.solved, last = w.tries[w.tries.length - 1];
      if (style === 'type' && q.number) {
        const n = q.number;
        return `<form class="pr-type"><label for="prBox">${M.html(say(n.before)) || '<span class="sr-only">Answer</span>'}</label><input id="prBox" data-key="box" class="pr-box" type="text" inputmode="${n.exact ? 'text' : 'decimal'}" autocomplete="off" value="${last ? esc(last.text || '') : ''}"${done ? ' readonly' : ''}>` +
          `${n.after ? `<span>${n.after}</span>` : ''}<button class="btn btn-primary" data-key="check"${done ? ' aria-disabled="true"' : ''}>Check</button></form>`;
      }
      if (style === 'type') return tool.own.html(q, w);
      if (style !== 'choice' && !q.tap) return '';
      const wide = Math.max(...q.choices.map(c => letters(say(c.text)))), all = done && w.steps === q.steps.length;
      const mark = c => (w.tries.some(t => t.pick === C.idOf(c)) ? (c.ok ? ' is-right' : ' is-wrong') : all && c.ok ? ' is-right' : '');
      return `<div class="pr-choices${wide > 11 ? ' is-list' : ''}" style="--n:${q.choices.length}" role="group" aria-label="Choices">` + q.choices.map((c, i) => {
        const m = mark(c);
        return `<button type="button" class="pr-choice${m}" data-key="c${i}" data-choice="${i}"${done ? ' aria-disabled="true"' : ''}>${M.html(say(c.text))}${m ? `<i aria-hidden="true">${m === ' is-right' ? '✓' : '✕'}</i><span class="sr-only">${m === ' is-right' ? ', right' : ', not right'}</span>` : ''}</button>`;
      }).join('') + '</div>';
    }

    const ending = q => { const s = q.steps[q.steps.length - 1]; return say(s.math) || say(s.say); };

    /** result: { ok, say, form, empty }, as checkNumber gives it. An empty or unreadable answer isn't counted. */
    function judge(result, more) {
      ui.flash = '';
      if (result.empty) { set.work.msg = { kind: 'info', text: result.say }; render(); speak(M.speech(result.say)); return; }
      set.answer({ ok: result.ok, ...more });
      const w = set.work;
      w.msg = result.ok ? { kind: 'right', text: 'Right. ' + ending(set.question) } : result.form ? { kind: 'form', text: result.say } : { kind: 'wrong', text: 'Not yet. ' + (result.say || 'Check it again, or press Hint.') };
      render();
      speak(M.speech(w.msg.text));
    }

    const pick = c => { if (!set.work.solved) judge({ ok: c.ok, say: say(c.say) }, { pick: C.idOf(c) }); };

    /** What the tool's own way of answering gave back. */
    function owned(out) {
      if (!out) return;
      if (out.result) { judge(out.result, out.more); return; }
      set.draft(out.draft);
      if (out.speak) { set.work.msg = null; ui.flash = ''; }
      render();
      if (out.speak) speak(out.speak);
    }

    $('prReply').addEventListener('click', ev => {
      const b = ev.target.closest('button'), q = set.question;
      if (!b || isOff(b)) return;
      if (b.dataset.choice) pick(q.choices[+b.dataset.choice]);
      else if (own(q) && !b.closest('form')) owned(tool.own.press(b.dataset, q, set.work));
    });

    $('prReply').addEventListener('submit', ev => {
      ev.preventDefault();
      const text = $('prBox').value;
      if (!set.work.solved) judge(C.checkNumber(set.question.number, text), { text });
      if (!set.work.solved) $('prBox').select();
    });

    /* ------------------------------------------------------------
       5. Hints and steps
       ------------------------------------------------------------ */

    function steps(q, w) {
      const at = ui.look === null ? w.steps - 1 : ui.look, line = (cls, t) => (t ? `<span class="${cls}">${M.html(say(t))}</span>` : '');
      return q.steps.slice(0, w.steps).map((s, i) =>
        `<li><button type="button" class="pr-step${s.end ? ' is-end' : ''}" data-key="s${i}" data-step="${i}" aria-pressed="${i === at}">${line('pr-say', s.say)}${line('pr-math', s.math)}${line('pr-why', s.why)}</button></li>`).join('');
    }

    function revealed() {
      const s = set.question.steps[set.work.steps - 1];
      set.work.msg = null;
      ui.look = null;
      ui.flash = '';
      render();
      if (s) speak(M.speech([say(s.say), say(s.why), say(s.math)].filter(Boolean).join(' ')));
    }

    const act = (id, go) => $(id).addEventListener('click', ev => { if (!isOff(ev.currentTarget)) go(); });

    act('prHint', () => {
      if (!set.hint()) return;
      const w = set.work;
      ui.flash = '';
      w.msg = { kind: 'hint', text: say(set.question.hints[w.hints - 1]) };
      render();
      speak(M.speech(w.msg.text));
    });
    act('prStep', () => { if (set.step()) revealed(); });
    act('prAll', () => { if (set.reveal()) revealed(); });
    act('prBack', () => { if (set.back()) revealed(); });
    act('prExplore', () => {
      const q = set.question, name = set.aside ? 'the extra question' : `question ${set.at + 1}`;
      show('explore');
      tool.explore.open(q, name);
      if (modes) modes.querySelector('[data-mode="practice"]').focus({ preventScroll: true });
    });

    $('prSteps').addEventListener('click', ev => {
      const b = ev.target.closest('[data-step]');
      if (!b) return;
      ui.look = +b.dataset.step;
      render();
    });

    /* ------------------------------------------------------------
       6. The picture
       ------------------------------------------------------------ */

    let at = null;

    /** Can the picture be pressed now, to pick or to make an answer? */
    const pressable = (q, w) => !w.solved && !!at && (!!q.tap || (own(q) && styleOf(q) === 'type'));

    function figure(q, w) {
      if (!tool.figure) return;
      const px = el => parseFloat(getComputedStyle(el).fontSize), W = stage.clientWidth;
      const strip = tool.explore && q.explore ? 1.7 * px(document.documentElement) + 34 : 0, H = stage.clientHeight - strip;       // room for "Explore this …"
      if (!W || H <= 0) return;
      const focus = ui.look === null ? w.steps - 1 : ui.look, out = tool.figure(q, { shown: w.steps, focus, lit: ui.hover, draft: w.draft, spec: set.spec, paper: false }, { W, H, fs: px(stage), font: ui.font });
      at = out.at || null;
      svg.setAttribute('viewBox', `0 0 ${W} ${H + strip}`);
      svg.innerHTML = out.svg;
      svg.setAttribute('aria-label', P.describe(q));
      stage.classList.toggle('is-tap', pressable(q, w));
    }

    const partAt = ev => { const r = svg.getBoundingClientRect(); return at(ev.clientX - r.left, ev.clientY - r.top); };
    const point = part => { if (ui.hover !== part) { ui.hover = part; figure(set.question, set.work); } };
    svg.addEventListener('pointermove', ev => { if (ev.pointerType === 'mouse' && pressable(set.question, set.work)) point(partAt(ev)); });
    svg.addEventListener('pointerleave', () => { if (set.items.length) point(null); });
    svg.addEventListener('click', ev => {
      const q = set.question, part = pressable(q, set.work) && partAt(ev);
      if (!part) return;
      ui.hover = null;
      if (!q.tap) { owned(tool.own.tap(part, q, set.work)); return; }
      const c = q.choices.find(x => C.idOf(x) === part);
      if (c) pick(c);
    });

    /* ------------------------------------------------------------
       7. Moving through the set
       ------------------------------------------------------------ */

    function render() {
      if (ui.mode !== 'practice') return;
      if (tool.sync) tool.sync();
      const q = set.question, w = set.work, n = set.items.length, { aside } = set, end = set.at === n - 1, all = w.steps === q.steps.length;
      fillSkills();
      $('prPanel').hidden = ui.settings;
      $('prSettings').hidden = !ui.settings;
      $('prSettingsBtn').setAttribute('aria-expanded', String(ui.settings));

      /* an extra question stands beside the set: its one way on is back */
      $('prPrev').hidden = aside;
      setOff($('prPrev'), set.at === 0);
      $('prCount').textContent = aside ? 'Extra' : `${set.at + 1} of ${n}`;
      $('prCount').setAttribute('aria-label', aside ? `An extra question, like question ${set.at + 1}` : `Question ${set.at + 1} of ${n}`);
      $('prNext').textContent = aside ? `‹ Back to ${set.at + 1}` : end ? 'New set' : 'Next ›';
      $('prNext').setAttribute('aria-label', aside ? `Back to question ${set.at + 1}` : end ? 'New set' : 'Next question');
      setOff($('prUndo'), !set.canUndo);

      question(q);
      fill($('prReply'), reply(q, w));
      $('prMsg').className = 'pr-msg is-' + (ui.flash ? 'info' : w.msg ? w.msg.kind : 'none');
      const told = fill($('prMsg'), ui.flash || (w.msg ? M.html(w.msg.text) : ''));
      $('prMsg').hidden = !$('prMsg').innerHTML;
      const added = fill($('prSteps'), steps(q, w));

      setOff($('prHint'), all || !(q.hints || []).length);
      setOff($('prBack'), !w.steps);
      setOff($('prAll'), all);
      setOff($('prStep'), all);
      $('prExplore').hidden = !w.solved || !tool.explore || !q.explore;

      /* one solid button: the next thing to press */
      const answering = styleOf(q) === 'type' && !w.solved, over = all || (w.solved && !w.steps);
      $('prStep').classList.toggle('btn-primary', !answering && !over);
      $('prNext').classList.toggle('btn-primary', over);

      figure(q, w);
      if (added && w.steps) {
        const box = $('prScroll'), last = $('prSteps').lastElementChild;
        box.scrollTop = box.scrollHeight;
        if (last) last.scrollIntoView({ block: 'nearest' });       // in one column the page scrolls, not the box
      }
      if (told && !$('prMsg').hidden) $('prMsg').scrollIntoView({ block: 'nearest' });       // under a long question it can land below the edge
    }

    /** Something new on the screen: nothing left over from before. flash: { text, html } */
    function fresh(flash = {}) {
      Object.assign(ui, { look: null, hover: null, settings: false, flash: flash.html || esc(flash.text || '') });
      render();
      $('prScroll').scrollTop = 0;
      const q = set.question;
      speak([flash.text, set.aside ? `An extra question, like question ${set.at + 1}.` : `Question ${set.at + 1} of ${set.items.length}.`, M.speech([q.story, say(q.ask)].filter(Boolean).join(' ')), P.describe(q)].filter(Boolean).join(' '));
    }

    /** What to say about a set that came up short, or that asks something twice. */
    function about() {
      const n = set.items.length;
      if (set.missing) {
        const text = `Only ${plural(n, 'different question')} ${n === 1 ? 'fits' : 'fit'} these settings.`;
        return { text, html: `${text} <button type="button" class="btn btn-ghost" data-key="repeat" data-repeat>Repeat some to make ${n + set.missing}</button>` };
      }
      return new Set(set.items.map(q => q.sig)).size < n ? { text: 'Some of these questions come more than once.' } : {};
    }

    $('prMsg').addEventListener('click', ev => { if (ev.target.closest('[data-repeat]')) { start({ ...set.spec, repeats: true }); $('prNext').focus({ preventScroll: true }); } });

    /** Why these settings give no questions. */
    const clash = spec => (P.clash ? P.clash(spec) : ''), nothing = spec => clash(spec) || 'No question fits these settings. Change one and try again.';

    /** Open a set, unless nothing fits. Then nothing has changed. */
    function start(spec) {
      if (clash(spec)) return false;
      const { items, faults = [] } = P.build(spec);
      if (faults.length) console.error('Questions left out of this set:', faults);
      if (!items.length) return false;
      set.open(spec);
      fresh(about());
      return true;
    }

    const newSet = () => start({ ...set.spec, seed: 1 + Math.floor(Math.random() * (P.FIELDS.find(f => f.key === 'seed').max - 1)) });

    act('prPrev', () => { set.go(set.at - 1); fresh(); });
    act('prNext', () => {
      if (!set.aside && set.at === set.items.length - 1) { newSet(); return; }
      set.go(set.aside ? set.at : set.at + 1);
      fresh();
    });
    act('prLike', () => { const got = set.another(); fresh(got ? {} : { text: 'There are no more questions like this one with these settings.' }); });
    act('prReset', () => { set.again(); fresh(); });
    act('prUndo', () => {
      const place = () => [P.key(set.spec), set.question.sig, set.aside].join(), was = place();
      if (!set.undo()) return;
      if (place() !== was) { fresh(); return; }
      Object.assign(ui, { look: null, hover: null, settings: false, flash: '' });
      render();
      speak('Taken back.');
    });

    /* ------------------------------------------------------------
       8. Settings and set codes
       ------------------------------------------------------------ */

    const EVERY = P.SKILLS.map(s => s.id), sameList = (a, b) => a.length === b.length && a.every(x => b.includes(x)), options = key => P.FIELDS.find(f => f.key === key).options;

    function fillSkills() {
      const one = P.SKILLS.length === 1;
      $('prSkill').hidden = one;
      $('prTitle').hidden = !one;
      if (one) { $('prTitle').textContent = P.SKILLS[0].title; return; }
      const now = set.spec.skills, value = now.length === 1 ? now[0] : sameList(now, EVERY) ? 'all' : 'own';
      fill($('prSkill'), P.SKILLS.map(s => `<option value="${s.id}">${s.title}</option>`).join('') + `<option value="all">Mixed review</option><option value="own">${value === 'own' ? `My mix of ${now.length} skills` : 'My own mix…'}</option>`);
      if ($('prSkill').value !== value) $('prSkill').value = value;
    }

    const again = spec => ({ ...spec, repeats: false });       // other settings: other questions, so ask about repeats again

    $('prSkill').addEventListener('change', ev => {
      const v = ev.target.value;
      if (v === 'own') { openSettings(true); return; }
      if (!ui.chosen) ui.style = v === 'all' ? 'mix' : 'reveal';
      const next = again({ ...set.spec, skills: v === 'all' ? EVERY : [v], seed: 0 });
      if (!start(next)) { ui.flash = esc(nothing(next)); render(); }
    });

    const SHARED = {
      style: () => ({ key: 'style', title: 'Answers', kind: 'one', options: [{ v: 'reveal', text: 'I show the steps' }, { v: 'choice', text: 'Multiple choice' }, { v: 'type', text: 'Students type' }, { v: 'mix', text: 'Some of each' }] }),
      count: () => ({ key: 'count', title: 'Questions in a set', kind: 'one', more: true, options: options('count').map(n => ({ v: n, text: String(n) })) }),
      skills: () => ({ key: 'skills', title: 'Skills in this set', kind: 'many', more: true, options: P.SKILLS.map(s => ({ v: s.id, text: s.title })) })
    };
    const form = window.PracticeControls.controls($('prForm'), tool.settings.map(f => (typeof f === 'string' ? SHARED[f]() : f)), (v, key) => {
      if (tool.onSetting) v = tool.onSetting(v, key) || v;
      applyLabel(v);
      return v;
    });

    /** Does this make other questions, or only change how they are answered? */
    const differs = v => P.FIELDS.some(f => f.key !== 'seed' && JSON.stringify([].concat(v[f.key]).sort()) !== JSON.stringify([].concat(set.spec[f.key]).sort()));
    const applyLabel = v => { $('prApply').textContent = !differs(v) && v.style !== ui.style ? 'Done' : 'Make a new set'; $('prFormSay').textContent = ''; };

    function openSettings(unfold) {
      ui.settings = true;
      form.set({ ...set.spec, style: ui.style });
      if (unfold) form.unfold();
      applyLabel(form.get());
      $('prCode').value = P.codes.encode(set.spec);
      $('prLink').textContent = 'Copy link';
      render();
      const first = $('prForm').querySelector(unfold ? '[name="pc-skills"]' : 'input:checked');
      if (first) first.focus({ preventScroll: !unfold });
    }

    function closeSettings() { ui.settings = false; render(); $('prSettingsBtn').focus({ preventScroll: true }); }

    act('prSettingsBtn', () => (ui.settings ? closeSettings() : openSettings()));
    act('prCancel', closeSettings);
    act('prApply', () => {
      const { style, ...spec } = form.get(), other = differs(spec);
      if (style !== ui.style) { ui.style = style; ui.chosen = true; if (!other) { closeSettings(); return; } }
      if (!(other ? start(again({ ...spec, seed: 0 })) : newSet())) { $('prFormSay').textContent = nothing(spec); return; }
      $('prSettingsBtn').focus({ preventScroll: true });
    });

    /** Open the set behind a code. Gives '' when it worked, or what is wrong with the code. Then nothing has changed. */
    function openCode(text) {
      const got = P.codes.open(text);
      return got.say || (start(got.values) ? '' : clash(got.values) || 'No question fits the settings in that code.');
    }

    $('prCodeForm').addEventListener('submit', ev => {
      ev.preventDefault();
      const wrong = openCode($('prCode').value);
      $('prFormSay').textContent = wrong;
      if (wrong) $('prCode').select(); else $('prSettingsBtn').focus({ preventScroll: true });
    });

    /* the part after # never leaves the browser. A copy opened from a disk has no address to share */
    $('prLink').hidden = location.protocol === 'file:';
    act('prLink', async () => {
      const link = location.href.split('#')[0] + '#' + P.codes.encode(set.spec);
      try { await navigator.clipboard.writeText(link); } catch (e) { $('prFormSay').textContent = 'This browser didn’t copy it. The link is ' + link; return; }
      $('prLink').textContent = 'Link copied';
      speak('Link copied.');
    });

    into.addEventListener('keydown', ev => { if (ev.key === 'Escape' && ui.settings) { ev.preventDefault(); closeSettings(); } });

    /* ------------------------------------------------------------
       9. Worksheet and answer key
       Both are made from the set on the screen, in its order.
       ------------------------------------------------------------ */

    const printBox = $('prPrint'), help = $('prHelp'), PAPER = { W: 300, H: 138, fs: 14.5 };
    const paper = window.PracticeControls.controls($('prPrintForm'), [
      { key: 'style', title: 'Answers', kind: 'one', options: [{ v: 'write', text: 'Students write' }, { v: 'choice', text: 'Multiple choice' }] },
      { key: 'room', title: 'Room to work', kind: 'one', options: [{ v: 0.35, text: 'A little' }, { v: 0.8, text: 'Some' }, { v: 1.7, text: 'A lot' }] },
      { key: 'key', title: 'Answer key', kind: 'one', options: [{ v: 'answers', text: 'Answers only' }, { v: 'key', text: 'With every step' }] }
    ]);
    paper.set({ style: 'write', room: 0.8, key: 'answers' });

    function figureOnPaper(q, shown) {
      if (!tool.figure) return '';
      const size = { ...PAPER, H: q.story ? 165 : PAPER.H, font: ui.font };
      return `<svg class="${tool.figureClass || ''}" viewBox="0 0 ${size.W} ${size.H}" width="${size.W}" height="${size.H}" style="font-size:${size.fs}px" role="img" aria-label="${esc(P.describe(q))}">${tool.figure(q, { shown, focus: -1, lit: null, draft: null, spec: set.spec, paper: true }, size).svg}</svg>`;
    }

    /** kind: 'worksheet', 'key' or 'answers'. The steps and the answer are only made for a key. */
    function onPaper(q, kind, { style, room }) {
      const list = q.choices || [], choice = list.length > 0 && style === 'choice', n = q.number, mine = own(q), right = list.findIndex(c => c.ok), texts = list.map(c => M.html(say(c.text)));
      const line = n ? `${M.html(say(n.before)) || 'Answer:'} ____ ${n.after || ''}` : mine ? (tool.own.before ? `${M.html(say(tool.own.before(q)))} ____` : '') : 'Answer: ____';
      const out = {
        ask: (q.story ? `<span class="pr-story">${M.html(q.story)} </span>` : '') + M.html(say(q.ask)), note: M.html(say(q.note)),
        figure: figureOnPaper(q, kind === 'worksheet' ? 0 : q.steps.length), choices: choice ? texts : null, room: n ? room : Math.min(room, 0.35), reply: choice ? 'Answer: ____' : line
      };
      if (kind === 'worksheet') return out;
      const last = !choice && (n || mine);       // the last step is the answer itself
      return {
        ...out, answer: last ? M.html(ending(q)) : (choice ? `(${right + 1}) ` : '') + texts[right],
        steps: q.steps.slice(0, last ? -1 : undefined).map(s => [s.say && M.html(say(s.say)), s.math && `<b>${M.html(say(s.math))}</b>`].filter(Boolean).join(' '))
      };
    }

    const titleOf = () => { const now = set.spec.skills || EVERY; return now.length === 1 ? P.SKILLS.find(s => s.id === now[0]).title : tool.mixed || 'Mixed review'; };
    const print = kind => window.PracticeSheet.print({ kind, title: titleOf(), code: P.codes.encode(set.spec), source: 'MathVisuals ' + tool.name, items: set.items.map(q => onPaper(q, kind, paper.get())) });

    act('prPrintBtn', () => {
      paper.set({ ...paper.get(), style: ui.style === 'choice' ? 'choice' : 'write' });
      $('prPrintSay').textContent = `${titleOf()}, ${plural(set.items.length, 'question')}. The worksheet has no answers on it.`;
      printBox.showModal();
    });
    act('prPrintSheet', () => print('worksheet'));
    act('prPrintKey', () => print(paper.get().key));

    /* ------------------------------------------------------------
       10. Start
       ------------------------------------------------------------ */

    act('prHelpBtn', () => help.showModal());
    [help, printBox].forEach(box => box.addEventListener('click', ev => { if (ev.target === box || ev.target.closest('[data-close]')) box.close(); }));

    const redraw = () => { if (ui.mode === 'practice' && set.items.length) figure(set.question, set.work); };
    new ResizeObserver(redraw).observe(stage);
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => { ui.font++; redraw(); });

    /** Is this a set code that got damaged on the way, and not the name of a place on the page? */
    const meant = hash => !document.getElementById(hash) && (/^[0-9a-z]{4}(-[0-9a-z]{1,4})+$/i.test(hash) || /^(?=.*\d)[0-9a-z]{4,}$/i.test(hash));

    /* …/<tool>/#practice opens here, and # with a set code opens that set. A bad code says so and leaves an open set alone */
    function fromLink() {
      const hash = location.hash.slice(1).replace(/%20/g, ' ').trim();
      if (hash === 'practice') { show('practice'); return; }
      if (!P.codes.open(hash).values && !meant(hash)) return;
      show('practice');
      const wrong = openCode(hash);
      if (!wrong) return;
      const text = 'That link didn’t open its set. ' + wrong;
      ui.flash = esc(text);
      render();
      speak(text);
    }
    window.addEventListener('hashchange', fromLink);
    fromLink();
    if (!app) show('practice');

    return { set, ui, show, openCode, render, problems: P };
  }

  window.PracticeScreen = { mount };
})();
