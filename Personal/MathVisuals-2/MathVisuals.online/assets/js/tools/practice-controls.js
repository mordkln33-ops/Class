/* ============================================================
   Practice controls: a settings form made from a list
   Knows nothing about the subject. Used by the Trig Ratio Explorer;
   see "Practice parts" in the README.

   A field:
     { key, title, kind: 'one' | 'many', options: [{ v, text, say }],
       more: true          goes under "More settings"
       when: values => bool    only shown when it does something
       note: values => text }  a line under it
   Values stay as they were for a field that isn't shown.
   ============================================================ */
'use strict';

(function () {
  const esc = window.PracticeCore.escape;

  /**
   * form: where to draw. onChange(values, key) runs after every press; return new values to change others along with it.
   * get() and set(values) read and write all of them.
   */
  function controls(form, fields, onChange) {
    let values = {}, open = false;

    function field(f) {
      const type = f.kind === 'many' ? 'checkbox' : 'radio', note = f.note && f.note(values);
      const options = f.options.map((o, i) => {
        const on = f.kind === 'many' ? values[f.key].includes(o.v) : values[f.key] === o.v;
        return `<label class="pill"><input type="${type}" name="pc-${f.key}" value="${i}"${on ? ' checked' : ''}${o.say ? ` aria-label="${esc(o.say)}"` : ''}><span>${esc(o.text)}</span></label>`;
      }).join('');
      return `<fieldset data-key="${f.key}"><legend>${esc(f.title)}</legend><div class="pills">${options}</div>${note ? `<p class="pc-note">${esc(note)}</p>` : ''}</fieldset>`;
    }

    function draw() {
      const f = document.activeElement, was = f && form.contains(f) && f.name ? [f.name, f.value] : null;
      const shown = fields.filter(x => !x.when || x.when(values)), more = shown.filter(x => x.more);
      form.innerHTML = shown.filter(x => !x.more).map(field).join('') + (more.length ? `<details${open ? ' open' : ''}><summary>More settings</summary>${more.map(field).join('')}</details>` : '');
      const box = form.querySelector('details');
      if (box) box.addEventListener('toggle', () => { open = box.open; });
      if (was) { const again = form.querySelector(`[name="${was[0]}"][value="${was[1]}"]`); if (again) again.focus({ preventScroll: true }); }
    }

    form.addEventListener('change', ev => {
      const key = ev.target.name && ev.target.name.slice(3), f = fields.find(x => x.key === key);
      if (!f) return;
      const v = f.options[+ev.target.value].v;
      if (f.kind === 'one') values = { ...values, [key]: v };
      else {
        const next = f.options.map(o => o.v).filter(o => (o === v ? ev.target.checked : values[key].includes(o)));
        if (next.length) values = { ...values, [key]: next };      // at least one stays on
      }
      values = (onChange && onChange(values, key)) || values;
      draw();
    });

    return { get: () => values, set(v) { values = { ...v }; draw(); }, unfold() { open = true; draw(); } };
  }

  window.PracticeControls = { controls };
})();
