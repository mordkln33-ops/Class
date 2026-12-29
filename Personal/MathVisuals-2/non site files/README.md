# MathVisuals

Free math tools to project while you teach, by Mordechai Klein.
A plain static site (HTML, CSS, JavaScript) plus one small PHP file for the contact form. No frameworks.

## The two folders

- **`MathVisuals.online/`** is the site. Everything inside it gets uploaded, and nothing else does.
- **`non site files/`** stays on this computer: these notes, the offline copies, and the scripts that check the site and take its pictures.

## After changing anything

From the `MathVisuals-2` folder:

```
node "non site files/portable/build.js"
```

This one command renews the version codes in the pages (so browsers fetch the changed files) and rebuilds every offline copy.

If a tool looks different afterwards, retake its pictures with `node "non site files/pictures/make-pictures.js" pemdas`
(any part of the tool's folder name, or no name for all of them).

## Folder structure

```
MathVisuals.online/
├── index.html                 Home: hero, tools by topic, about, FAQ, contact form
├── style-guide.html           Living style guide (colors, type, components) — noindex
├── privacy.html               Privacy policy (linked in every footer and from the contact form)
├── thank-you.html             Shown after the contact form is sent without JavaScript
├── 404.html                   "Page not found" (root-relative links; see .htaccess)
├── contact.php                Receives contact-form posts → data/submissions.csv (+ email)
├── data/                      Contact submissions (blocked from the web by data/.htaccess)
├── tools/
│   ├── integer-number-line/   index.html (vertical) + horizontal.html
│   ├── fraction-visualizer/
│   ├── pemdas-balance/        Order of operations on a balance scale
│   ├── equation-balance/      Solve for x + literal equations on a balance scale
│   ├── polynomial-playground/
│   ├── graphing-explorer/
│   ├── real-life-graphs/
│   ├── linear-functions/      Real-life lines on intervals: rates, trips, average speed
│   ├── exponential-growth/    Growth, decay, compound and continuous interest
│   ├── probability-manipulator/
│   ├── bell-curve-simulator/
│   ├── shape-transformations/
│   ├── line-constructions/
│   ├── trig-ratio-explorer/   Why sine, cosine and tangent depend only on the angle, and practice with worksheets
│   └── circle-explorer/       Arcs, sectors and radians
├── assets/
│   ├── css/
│   │   ├── site.css           THE style guide in code: tokens + shared components
│   │   ├── home.css           Home, thank-you, 404 and privacy page layout
│   │   ├── style-guide.css    Style guide page layout
│   │   └── tools/*.css        One stylesheet per tool (layout + tool-specific colors)
│   ├── js/
│   │   ├── theme-init.js      Applies light/dark mode before the page paints (in <head>)
│   │   ├── site.js            Dark-mode toggle, mobile menu, contact form, footer year
│   │   ├── style-guide.js     Live color values + contrast ratios on the style guide
│   │   └── tools/*.js         One script per tool
│   └── img/                   Logo, favicons, homepage pictures (cards/*.webp), pictures for shared links (og/*.jpg)
├── .htaccess                  404 page, caching, compression, security headers
├── robots.txt, sitemap.xml, site.webmanifest

non site files/
├── README.md, TODO.md         These notes and the launch checklist
├── CHANGES.md                 What changed from the old MathVisuals folder
├── stamp-version.js           Version codes on the css and js links (portable/build.js runs it)
├── portable/                  One self-contained file per tool, and build.js, which makes them
├── pictures/                  make-pictures.js takes the homepage and sharing pictures from the real tools
├── practice-examples/         A small tool that uses the practice parts. Only for the tests
└── tests/                     A read-only local server and one check script per tool
```

Each page loads, in order: `theme-init.js` → Google Font → `site.css` → its own stylesheet → its own script (deferred) → `site.js` (deferred).
The only inline code is each page's JSON-LD structured data, which search engines require inline.

Links to the site's own css and js files end in `?v=` and a code made from the file's contents. Don't edit the codes by hand.

Linear Functions and Exponential Growth share `assets/css/tools/function-graph.css`. The two balance-scale tools share a core: `assets/css/tools/balance-core.css` and `assets/js/tools/balance-core.js`
(exact fractions, expression trees, typesetting, the expression builder, the order-of-operations step engine,
the scale itself, and the animation pace timer). PEMDAS Balance and Equation Balance each load the core first,
then their own `pemdas-balance.*` / `equation-balance.*` files.

## Practice parts

Any tool can have a Practice half: questions one at a time, steps the teacher reveals, answers students pick or type, settings, a worksheet and
an answer key. The shared parts are the `practice-*` files. They know nothing about any subject. The Trig Ratio Explorer uses them.

| File | What it does |
| --- | --- |
| `practice-core.js` | Random numbers from a seed, set codes, sets without repeats, the check on every question, history (Undo, Another like this), hints and steps, checking typed answers, the small math markup. No page; also runs in Node |
| `practice-controls.js` | The settings form, from a list of fields. A field is only shown when it does something |
| `practice-screen.js`, `practice.css` | The screen. `PracticeScreen.mount({ … })` makes it inside an empty `<section>`; everything it takes is listed at the top of the file |
| `practice-sheet.js`, `practice-sheet.css` | The worksheet and the separate answer key |

A tool adds its own files. In trig they are:

| File | What it does |
| --- | --- |
| `trig-problems.js` | The nine kinds of question, their answers, known mistakes, hints and steps. Only math |
| `trig-figure.js` | Draws a question's triangle, on the screen or on paper. It borrows the label placement from `trig-ratio-explorer.js` |
| `trig-practice.js`, `trig-practice.css` | What the shared screen can't know: the settings, the fraction to build, "Explore this triangle", Show sin, cos, tan |

The smallest complete example is `practice-examples/fraction-strip.*`. It isn't on the site. `node server.js` in `tests/` shows it at
`/practice-examples/fraction-strip.html`.

Rules worth keeping:

- A question starts from the numbers that are printed, and the answer is worked out from those. It is rounded once, at the end.
- A wrong choice comes from a known mistake, and says something about that mistake without giving the answer.
- Exactly one choice is right, and no two are worth the same. The core refuses a question that breaks this, and the tests look for refusals.
- When too few questions fit the settings, the set is shorter and says so. It never fills up with another skill.
- What a step shows on the drawing is data (`show`), so the screen, the key and the tests all see the same thing.
- "Another like this" stands beside the set. The set keeps its numbers, its order and its paper copy.
- The first character of a set code stands for one version of one tool: **T** trig, **F** the fraction strip. Never give two tools the same one.
  When a tool's `FIELDS` or questions change, take a new letter and put the old one in `codec(…, { old: 'T' })`. Old codes are then refused with a
  reason instead of opening other questions.

To add a kind of trig question: a line in `SKILLS`, its name in the `skills` flags, `make`, `first` and `build`, and a solver of its own in
`tests/trig-problems.js` that finds the answer again from the printed words and numbers.

`…/tools/trig-ratio-explorer/#practice` opens Practice, and `#` with a set code opens that set.

## Portable (offline) copies

`portable/build.js` makes one `portable/<Tool Name>.html` per tool, with every stylesheet, script, the logo and the font inside it.
Copy a file to a USB drive and double-click it: no internet needed. The two number lines link to each other, and Equation Balance
links to PEMDAS Balance, so keep those files together. To add a tool, add a line to `TOOLS` at the top of the script.

## Checking the site

The scripts in `tests/` open the site in a separate, throw-away browser. They need the copy of Playwright in
`Personal/MathVisuals-audit`, so keep that folder. From `non site files/tests`:

- `node server.js` opens the site at http://127.0.0.1:8137. It never runs PHP, so the form can't send or save anything.
- `node site.js` checks every link, contrast in both themes, requests to other sites, and the offline copies.
- `node pemdas.js` (or any other tool's file) checks one tool's layout and math. Screenshots go to `tests/screens`.
- The Trig Ratio Explorer has three: `trig.js` (the explorer), `trig-practice.js` (Practice, on the screen and on paper) and `trig-problems.js`
  (the questions, about 200,000 checks in two seconds, no browser). `trig-golden.json` is a recording of 1,650 questions: if one of them changes,
  a set code on a printed worksheet no longer opens the same questions. After a change you meant, `node trig-problems.js save` records them again.
- The shared practice parts have two: `practice-core.js` (no browser) and `practice-screen.js` (the fraction strip).

## Before going live

1. **Domain.** The site uses `https://mathvisuals.online` in every `.html` file, `sitemap.xml` and `robots.txt`
   (canonical links, Open Graph tags and structured data). If the domain changes, a project-wide find-and-replace is enough.
2. **Contact email.** `CONTACT_TO` at the top of `contact.php` receives the suggestions. On any server that can't send mail
   (a default XAMPP install can't), every submission is still saved to `data/submissions.csv`.
   If you add anything that collects or stores new information, update `privacy.html` and its "Last updated" date.
3. **Root folder.** The site is built to sit at the domain root. It also works from a sub-folder (for example on XAMPP),
   except the custom 404 page, whose links are root-relative.
4. **Search Console.** Submit `sitemap.xml` in Google Search Console and Bing Webmaster Tools.

## The style guide in brief

Full reference: open `style-guide.html`. Tokens live at the top of `assets/css/site.css`.

| Area | Rule |
| --- | --- |
| Font | Atkinson Hyperlegible (400/700) for everything; system monospace (`--font-mono`) for typed equations |
| Size | Two jobs. For the teacher: a fluid root size, about 18px on a laptop. For the class: `--fs-board` (6.5% of the screen height) and `--fs-board-label` (4.3%) |
| Type scale | `--fs-xs` 0.8rem → `--fs-4xl`. Nothing smaller than 0.8rem |
| Contrast | Body text aims for 7:1, all text ≥ 4.5:1, UI boundaries ≥ 3:1, in light and dark mode |
| Borders | 2px for every boundary, 3px for selected or active, 6px for color bands |
| Corners | 8px inputs, 12px buttons, 18px panels/cards/modals, pill for tags/toggles |
| Buttons | `.btn` + `.btn-primary` / `.btn-ghost` / `.btn-danger` / `.btn-solid-danger`, sizes `.btn-sm` / `.btn-lg`; at least 44px tall. A custom color is one line: `.my-btn { --btn-bg: var(--data-5); }` |
| Actions | `.tool-actions`, top right, always in this order: How it works, Undo, Start over |
| Math | `.stacked` fractions, − for minus, ≈ for rounded, red only for wrong or negative, dashed before and solid after |
| Data colors | `--data-1` … `--data-8`, ≥ 4.5:1 in both themes |
| Dark mode | `html[data-theme="dark"]` swaps the color tokens. Choice is saved in `localStorage` (`mv-theme`); otherwise the OS setting is followed |

## Adding a new tool

1. Create `tools/<tool-name>/index.html` by copying an existing tool page. Update the `<title>`, meta description,
   canonical URL, Open Graph tags, JSON-LD and breadcrumb, then replace the `tool-frame` contents and the teacher notes.
2. Add `assets/css/tools/<tool-name>.css` using only `site.css` tokens, plus a `html[data-theme="dark"]` block if the tool has its own colors.
3. Add `assets/js/tools/<tool-name>.js`. If it draws colors in JavaScript, listen for `document`'s `themechange` event.
4. Add a card in the right category on `index.html`, a link in every page's footer, and a `<url>` in `sitemap.xml`.
5. Add it to `TOOLS` in `non site files/portable/build.js` and to `PICS` in `non site files/pictures/make-pictures.js`, then run both.
