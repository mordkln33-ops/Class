/* ============================================================
   Practice sheet: a set of questions on paper
   Knows nothing about the subject. Used by the Trig Ratio Explorer;
   see "Practice parts" in the README.

   print({ title, kind, code, source, items })
     kind     'worksheet' or 'key'. Only a key gets answers and steps
     items    everything here is ready-made HTML:
              { ask, note, figure, choices: [...], room: inches, reply, answer, steps: [...] }
   The caller leaves answer and steps out of a worksheet, so they are
   not on the page at all.
   ============================================================ */
'use strict';

(function () {
  const esc = window.PracticeCore.escape, LINE = '<span class="sheet-line"></span>';

  function item(q, i, key) {
    return `<article class="sheet-item"><b class="sheet-no">${i + 1}</b><div class="sheet-body">` +
      `<p class="sheet-ask">${q.ask}</p>${q.note ? `<p class="sheet-note">${q.note}</p>` : ''}${q.figure || ''}` +
      `${q.choices ? `<ol class="sheet-choices">${q.choices.map((c, n) => `<li>(${n + 1}) ${c}</li>`).join('')}</ol>` : ''}` +
      (key ? `<ol class="sheet-steps">${q.steps.map(s => `<li>${s}</li>`).join('')}</ol><p class="sheet-answer">${q.answer}</p>`
        : `<div class="sheet-room" style="height:${q.room}in"></div><p class="sheet-reply">${q.reply.replace('____', LINE)}</p>`) +
      '</div></article>';
  }

  function make({ title, kind, code, source, items }) {
    const key = kind === 'key', el = document.createElement('section'), rows = [];
    for (let i = 0; i < items.length; i += 2) rows.push(`<div class="sheet-row">${items.slice(i, i + 2).map((q, n) => item(q, i + n, key)).join('')}</div>`);
    el.className = `sheet is-${kind}`;
    el.innerHTML = `<header class="sheet-head"><h1>${esc(title)}</h1>${key ? '<p class="sheet-key">Answer key</p>' : `<p class="sheet-who">Name ${LINE} Date ${LINE}</p>`}</header>${rows.join('')}` +
      `<footer class="sheet-foot"><span>Set ${esc(code)}</span><span>${esc(source)}</span></footer>`;
    return el;
  }

  let sheet = null;
  function clear() {
    if (sheet) sheet.remove();
    sheet = null;
    document.documentElement.classList.remove('is-printing');
  }

  /* The sheet is only ever visible to the printer. Some tablets say they are done before they have drawn the page,
     so it is taken away at the next press, not at "afterprint". */
  ['pointerdown', 'keydown'].forEach(type => window.addEventListener(type, clear, true));

  function print(what) {
    clear();
    sheet = make(what);
    document.body.append(sheet);
    document.documentElement.classList.add('is-printing');
    window.print();
  }

  window.PracticeSheet = { print, clear };
})();
