# Adding Practice to a tool

Practice asks questions one at a time beside a tool. The teacher shows the steps, or students choose, type or press the picture.
It has settings, set codes, links, a worksheet and an answer key. No server, account or network is involved.

The shared parts are the `practice-*` files. They know nothing about any subject. A tool brings its questions, its picture and its settings.

| Look at | For |
| --- | --- |
| `practice-examples/fraction-strip.js` | A picture, two skills, an answer given by pressing the picture |
| `practice-examples/rounding.js` | No picture, typed answers with rounding, settings that don't go together |
| `trig-problems.js`, `trig-figure.js`, `trig-practice.js` | A full tool: nine skills, Explore beside Practice, questions tested without a browser |

`node tests/server.js` shows the two examples at `http://127.0.0.1:8137/practice-examples/fraction-strip.html` and `…/rounding.html`. They are not on the site.

## 1. The smallest tool that works

`tests/practice-screen.js` runs this code, so it stays true. In the page:

```html
<link rel="stylesheet" href="../../assets/css/tools/practice.css">
<link rel="stylesheet" href="../../assets/css/tools/practice-sheet.css">
<script src="../../assets/js/tools/practice-core.js" defer></script>
<script src="../../assets/js/tools/practice-controls.js" defer></script>
<script src="../../assets/js/tools/practice-sheet.js" defer></script>
<script src="../../assets/js/tools/practice-screen.js" defer></script>
<!-- then the tool's own script, then site.js -->

<div class="tool-frame" id="tool">
  <section id="practiceBox" aria-label="Practice" hidden></section>
</div>
```

The tool's own script:

```js
'use strict';
(function () {
  const C = window.PracticeCore;

  /* every setting that changes the questions. The set code is made from these */
  const FIELDS = [
    { key: 'size', options: ['small', 'big'] },
    { key: 'count', options: [5, 10, 20] },
    { key: 'seed', max: 2 ** 16 }
  ];
  const codes = C.codec('X', FIELDS), key = s => codes.encode(s);

  /* one question. Everything is worked out from the number that is printed. r is the only source of chance */
  function make(r, s) {
    const radius = r.int(3, s.size === 'small' ? 12 : 60), answer = 2 * radius;
    return {
      sig: 'diameter,' + radius,
      ask: `A circle has a radius of ${radius} cm. What is its diameter?`,
      choices: r.shuffle([
        { text: `${answer} cm`, ok: true },
        { text: `${radius / 2} cm`, ok: false, say: 'That is half of the radius. Is the diameter longer or shorter?' },
        { text: `${radius ** 2} cm`, ok: false, say: 'That is the radius times itself.' },
        { text: `${radius} cm`, ok: false, say: 'That is the radius.' }
      ]),
      number: { value: answer, dp: 0, before: 'd =', after: 'cm', units: ['cm'] },
      hints: ['How much of the circle does the radius cross?', 'The diameter goes all the way across.'],
      steps: [
        { say: 'The diameter is two radii, end to end.', math: `d = 2 · ${radius}` },
        { math: `d = ${answer} cm`, end: true }
      ]
    };
  }

  window.CirclePractice = window.PracticeScreen.mount({
    into: document.getElementById('practiceBox'),
    name: 'Circle Explorer',
    problems: {
      FIELDS, codes, key,
      DEFAULTS: { size: 'small', count: 5, seed: 1 },
      SKILLS: [{ id: 'diameter', title: 'Radius to diameter' }],
      build: s => C.buildSet(Array.from({ length: s.count }, () => r => make(r, s)), key(s), { repeats: s.repeats }),
      like: (q, r, s) => make(r, s),
      describe: () => ''
    },
    settings: [
      { key: 'size', title: 'Numbers', kind: 'one', options: [{ v: 'small', text: 'Up to 12' }, { v: 'big', text: 'Up to 60' }] },
      'style', 'count'
    ]
  });
})();
```

## 2. Beside a tool that already exists

1. Put the switch in the top left corner of the tool's own screen, in a row of its own with `padding: var(--space-2) var(--space-3) 0`.
   Practice puts the same buttons in the same corner of its screen, so they don't move when they are pressed. `.tr-modes` in trig shows how.

   ```html
   <div class="mode-switch" id="modes" role="group" aria-label="Explore or practice">
     <button type="button" data-mode="explore" aria-pressed="true">Explore</button>
     <button type="button" data-mode="practice" aria-pressed="false">Practice</button>
   </div>
   ```

2. Put the empty `<section>` from part 1 inside `.tool-frame`, after the element that holds the tool's screen.
   Its id can't be `practice`: a link that ends in `#practice` would scroll to it and push the header off the screen.
3. Add the stylesheets and scripts, in the order of part 1.
4. Mount with two more options: `app`, the element that holds the tool's screen, and `modes: document.getElementById('modes')`.
   Practice hides and shows `app`. It never changes what is in it, so the explorer is as it was when you come back.
5. The questions go in `<tool>-problems.js`, which must not touch the page, so Node can test them. Start and end the file the way `trig-problems.js` does.
   The drawing goes in `<tool>-figure.js` and the mount in `<tool>-practice.js`, with its colors in `<tool>-practice.css`.
6. Run `node "non site files/portable/build.js"`. It finds the new files in the page by itself.

Check three things in the tool's own script:

- Hidden, it is 0 pixels wide. If it draws when its size changes (`ResizeObserver`), it has to skip that one: `if (!stage.clientWidth) return;`
- A key it listens for on the whole page (`document.addEventListener('keydown', …)`) should do nothing while it is hidden.
- Its ids must not begin with `pr`.

For the **Circle Explorer** that means:

- `<div class="ce-modes">` with the switch, first in `#app`, and in its stylesheet:

  ```css
  .ce-app { grid-template: "modes bar" auto "head stage" auto "panel stage" minmax(0, 1fr) / 42% minmax(0, 1fr); }
  .ce-modes { grid-area: modes; align-self: start; padding: var(--space-2) var(--space-3) 0; }
  ```

- the section after `#app`, and `app: document.getElementById('app')`;
- the line for a width of 0 at the top of `resize()` in `circle-explorer.js`.

The test puts part 1 into that page this way, only in the test browser, and goes back and forth. No file of the Circle Explorer has been changed.

## 3. A question

A plain object. The shared parts read only these:

| | |
| --- | --- |
| `sig` | Its content as text. Two questions with the same `sig` are the same question, and a set never has both |
| `skill` | The id of its skill, when there are several. `like` uses it |
| `ask`, `story`, `note` | The question; what comes before it in a word problem; a small line under it for what to assume |
| `choices` | `[{ text, ok, say, id }]`. Exactly one is `ok`. `say` names the mistake without giving the answer. `id` only when the text could change |
| `number` | What a typed answer is checked against. See part 4 |
| `build` | Anything. The tool checks this answer itself |
| `tap` | Set when pressing the picture picks one of the `choices` |
| `hints` | Texts, the gentlest first. Each one helps with the next decision |
| `steps` | `[{ say, math, why, end }]` and anything your picture needs, for example `show`. The last one has `end: true` and is the answer |
| `explore` | Whatever your explorer needs to open the same example |

It needs `steps` and at least one of `choices`, `number` and `build`. Everything else on the object is yours.

**Writing math:** `[[3|4]]` is a stacked fraction and `{name:text}` is text in the class `c-name`, for the screen, the paper and the screen reader at once.
Type the real − × ÷ · ≈ °. Words that are read differently than written go in `PracticeCore.math({ aloud: { cos: 'cosine' } })`; hand the result over as `problems.math`.

**Length:** the question is 37 pixels tall on a 1366 × 768 screen. Two lines is the most that leaves room for the steps.

## 4. Answers

The teacher chooses under Answers: *I show the steps*, *Multiple choice*, *Students type* or *Some of each*. A question that can't be asked
that way is asked the other way.

| `number` | Accepts |
| --- | --- |
| `{ value, dp }` | The value rounded once, half up, to `dp` places. More digits or fewer get a message, not a mistake |
| `{ value, dp, places: true }` | The same, and the zeros count: 7.0, not 7 |
| `{ value, exact: true }` | Any equal fraction or decimal |
| `{ value, exact: true, lowest: true }` | Only lowest terms. 6/10 gets "Now simplify the fraction." |

Also: `before` and `after` (text beside the box), `units: ['cm']` (words that may follow the number), `sample` (the example shown when something can't be read)
and `wrongs: [{ value, say }]` (known mistakes). For an exact answer like 12π, make `value` 12, `after: 'π'` and `units: ['π']`.

An empty box, letters, or a zero on the bottom get a message and are never counted as a try. Nothing that is typed is ever run as code.

**An answer of the tool's own**, for example shading a picture, is the `own` option:

| | |
| --- | --- |
| `when(q)` | Is this question answered this way? |
| `html(q, work)` | The controls in the panel. Give each button a `data-key`, so the keyboard keeps its place. One of them has `data-check` |
| `press(data, q, work)` | A button was pressed; `data` is its `dataset`. Give `{ draft, speak }` to keep something half done, or `{ result: { ok, say }, more }` to check it. `{ empty: true, say }` as the result isn't counted |
| `tap(part, q, work)` | The same, for a press on the picture. `part` comes from your `figure` |
| `before(q)` | What stands before the line to write on, on paper. Leave it out when the picture is the answer |

`html` needs a button for everything `tap` can do: not everyone can press a picture.

## 5. The picture

`figure(q, view, size)` gives `{ svg, at }`: the inside of an `<svg>`, as text. Without `figure` there is no picture and the question gets the whole width.

| | |
| --- | --- |
| `view.shown` | How many steps are out |
| `view.focus` | The step that is lit, or −1. It must be less than `shown` |
| `view.lit`, `view.draft` | The part under the pointer; what `own` has half done |
| `view.spec`, `view.paper` | The settings; true on a worksheet or key, where nothing is lit |
| `size.W`, `size.H`, `size.fs` | The room and the size of the letters, in pixels. Never measure the page: paper has no page to measure |
| `at(x, y)` | The part of the picture at a point, as text, or `null`. Only needed when it can be pressed |

A step may light something up or add to the picture. **It never moves or changes what was given.** Work out one scale for all the steps.

## 6. What may be seen, and when

| Before | On the page |
| --- | --- |
| The first press | The question, the picture as given, the choices without a mark on any. **Nothing else**, also not in a label, a title or a hidden element |
| Hint | That hint |
| A wrong answer | "Not yet." and the choice's `say`. The question stays |
| Next step | The steps so far, and what they show on the picture |
| A right answer, or the last step | The answer |

`describe(q)` is what a screen reader says about the picture. It says what is drawn, never the answer.
A worksheet never has anything on it that was shown on the screen. It is made from the question as given.

## 7. Settings, seeds and codes

- `FIELDS` lists every setting that changes the questions, with `count` and `seed`. Several skills are `{ key: 'skills', flags: ['name', 'shade'] }`, and a spec then has `skills: ['name']`.
- `settings` lists what the teacher sees: `{ key, title, kind: 'one' | 'many', options: [{ v, text }], more, when, note }`. `'style'`, `'count'` and `'skills'` stand for the shared ones.
  Use `when` so that a setting that does nothing isn't offered, and `more: true` for what few people change.
- `clash(spec)` gives a sentence when settings don't go together, and `''` when they do. It is asked before any question is made.
- `onSetting(values, key)` can change other settings along, the way a level sets the numbers.
- **The same settings and seed always give the same set.** So: only `r` for chance (`r.int(lo, hi)`, `r.pick(list)`, `r.chance(p)`, `r.shuffle(list)`), never `Math.random` or the date.
  `make` may give `null` when a draw doesn't work out; it is asked again, up to 400 times. When nothing new is left, the set is shorter and says so.
- **The first letter of a code is one version of one tool.** Taken: **T** trig, **F** the strip, **R** rounding, and X in this guide. Never I, L, O or U. When `FIELDS` or the questions change after a code
  could have been printed, take a new letter and put the old one in `codec('V', FIELDS, { old: 'T' })`. Old codes are then refused with a reason instead of opening other questions.
- `…/#practice` opens Practice and `…/#T0ZM-7900-004` opens that set. A code holds only settings and a seed: no answers, names or progress.

## 8. Everything `mount` takes

`into`, `name`, `problems` and `settings` are needed. The rest is listed, one line each, at the top of `practice-screen.js`:
`app`, `modes`, `extra`, `help`, `mixed`, `onSetting`, `text`, `note`, `figure`, `figureClass`, `own`, `explore`, `enter`, `sync`.

It gives back `{ set, ui, show, openCode, render, problems }`. `set` is the session: `set.question`, `set.items`, `set.step()`, `set.undo()` and `set.tally()`,
which counts each question once as independent, assisted, revealed or open. No screen shows that count yet.

## 9. Rules worth keeping

- A question starts from the numbers that are printed, and the answer is worked out from those. It is rounded once, at the end.
- A wrong choice comes from a known mistake.
- Exactly one choice is right and no two are worth the same: 1/2 and 0.5 are the same answer. The core leaves out a question that breaks this and names it in the
  console. The tests look for those.
- A set never fills up with another skill, or with repeats nobody asked for.
- "Another like this" stands beside the set. The set keeps its numbers, its order and its paper copy.
- No praise, no scores, no timers, no names. Nothing is saved in the browser.

## 10. Tests

From `non site files/tests`:

| | |
| --- | --- |
| `node practice-core.js` | The logic, in under a second, without a browser. Also that no two tools share a code letter |
| `node practice-screen.js` | Both examples and this guide: teacher and students, mouse, touch and keyboard, links, paper, sizes, contrast, and a search of the page for the answer |
| `node trig-problems.js`, `node trig-practice.js` | Trig's questions; trig on the same screen |

A new tool needs two of its own. `<tool>-problems.js` runs in Node: thousands of questions, each answered a second time **from its printed words and numbers**,
`fault` never finding anything, and a recording of some sets (`trig-golden.json`) so that a code on a printed worksheet keeps opening the same questions.
`<tool>-practice.js` runs in the browser: its picture at every size and step, nothing cut off, nothing given away. Copy trig's and take out what is about triangles.

A test browser is not a phone, a projector or a printer. Print one worksheet and one key, and read the board from the back row.
