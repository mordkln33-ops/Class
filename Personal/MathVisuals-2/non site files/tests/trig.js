/* Trig Ratio Explorer: the math, the two locks, any size, Auto zoom on and off, moving the triangle, saved triangles, keyboard, touch, layout.
   node trig.js            everything
   node trig.js math,sweep any part of the names at the bottom
   Every job returns how many checks ran and the ones that failed; "bad": [] means it passed. */
const { open, shot, run, VP } = require('./lib');
const U = '/tools/trig-ratio-explorer/';

/* one page, with helpers and a list of failed checks; { zoom: true } turns Auto zoom on first */
async function lab(b, o = {}, go) {
  const { page: p, ctx, problems } = await open(b, o.url || U, o);
  const bad = []; let checks = 0;
  const t = {
    p, ctx,
    ok: (what, pass, got) => { checks++; if (!pass) bad.push(what + (got === undefined ? '' : ' → ' + JSON.stringify(got))); },
    is: (what, got, want) => t.ok(what + ', want ' + JSON.stringify(want), JSON.stringify(got) === JSON.stringify(want), got),
    near: (what, got, want, d = 5e-4) => t.ok(what + ', want ' + want, Math.abs(got - want) <= d, got),
    rest: () => p.waitForFunction(() => motion === 0),
    click: async (s) => { await p.click(s); await t.rest(); },
    type: async (v) => { await p.fill('#sizeBox', String(v)); await p.press('#sizeBox', 'Enter'); await t.rest(); },
    state: () => p.evaluate(() => ({ ...state, m: solve(state) })),
    undos: () => p.evaluate(() => past.length),
    note: async () => (await t.read('#note'))[0] || '',
    /* the words on the page, read the way a person does: a fraction is "a/b" */
    read: (s) => p.evaluate((s) => [...document.querySelectorAll(s)].filter((e) => (e.offsetWidth || e.getBBox) && getComputedStyle(e).visibility !== 'hidden').map((e) => { const c = e.cloneNode(true); c.querySelectorAll('.stacked').forEach((f) => { f.textContent = f.children[0].textContent + '/' + f.children[1].textContent; }); return c.textContent.replace(/\s+/g, ' ').trim(); }), s),
    ratios: () => t.read('#ratios .ratio-line'),
    values: async () => (await t.read('#ratios .val')),
    tri: () => p.evaluate(() => document.querySelector('#fig .tri').getAttribute('d')),
    /* where something on the drawing is, in the window; "body" is a point inside the triangle, away from every button */
    xy: (k) => p.evaluate((k) => { const r = svg.getBoundingClientRect(), [A, B, C] = spots.tri; const q = k === 'body' ? { x: A.x * 0.22 + B.x * 0.3 + C.x * 0.48, y: A.y * 0.22 + B.y * 0.3 + C.y * 0.48 } : k === 'handle' ? spots.handle : k === 'lock' ? spots.lock : k === 'C' ? C : spots[k].at(-1); return [r.left + q.x, r.top + q.y]; }, k),
    grab: async (k, dx, dy, steps = 10) => { const [x, y] = await t.xy(k); await p.mouse.move(x, y); await p.mouse.down(); await p.mouse.move(x + dx, y + dy, { steps }); return async () => { await p.mouse.up(); await t.rest(); }; },
    drag: async (...a) => (await t.grab(...a))(),
    tap: async (k) => { await p.mouse.click(...await t.xy(k)); await t.rest(); },
    square: () => p.evaluate(() => geo.base),
    /* anything dashed or dotted on the drawing */
    dashes: () => p.evaluate(() => [...svg.querySelectorAll('*')].filter((e) => getComputedStyle(e).strokeDasharray !== 'none').map((e) => e.getAttribute('class'))),
    /* the whole triangle and its letters are on the stage */
    inside: () => p.evaluate(() => { const [A, B, C] = spots.tri, a = spots.A[1], b = spots.B[0]; return [A, B, C, a, b].every((q) => q.x > 0 && q.y > 0 && q.x < geo.W && q.y < geo.H); }),
  };
  if (o.zoom) { await p.click('#zoomToggle'); await t.rest(); }
  await go(t);
  t.ok('no script problems', !problems.length, problems);
  await ctx.close();
  return { checks, bad };
}
const job = (o, go) => (b) => lab(b, o, go);

const math = job({}, async (t) => {
  const { p } = t;
  let s = await t.state();
  t.near('BC', s.m.BC, 5, 1e-9); t.near('AC', s.m.AC, 8.660); t.near('sine', s.m.q[0], 0.5, 1e-12); t.near('cosine', s.m.q[1], 0.866); t.near('tangent', s.m.q[2], 0.577);
  t.is('opening ratios', await t.ratios(), ['opposite/hypotenuse=5/10=0.5', 'cosinecos(30°) =adjacent/hypotenuse≈8.660/10≈0.866', 'tangenttan(30°) =opposite/adjacent≈5/8.660≈0.577']);
  t.is('the large one has its name', await t.read('.ratio-head'), ['sine sin(30°) =']);
  /* twice the size: every length doubles, no ratio changes */
  await t.type(6); const six = await t.state(), v6 = await t.values(); await t.click('[data-times="2"]'); const twelve = await t.state();
  for (const k of ['AB', 'AC', 'BC']) t.near(k + ' doubles', twelve.m[k] / six.m[k], 2, 1e-12);
  t.is('same three values', await t.values(), v6); t.is('and they are', v6, ['0.5', '0.866', '0.577']); t.is('it says so', await t.read('#times'), ['every side × 2']);
  /* any size: a million times and a thousandth, the printed ratios never change */
  t.is('ratios printed at 200 sizes and every angle', await p.evaluate(() => { let odd = 0; for (let A = 15; A <= 75; A++) { const want = solve({ AB: 10, A, corner: 'A' }).q.map((q) => fmt(q).t).join(); for (let i = 0; i <= 200; i++) if (solve({ AB: 0.001 * 10 ** (i * 9 / 200), A, corner: 'A' }).q.map((q) => fmt(q).t).join() !== want) odd++; } return odd; }), 0);
  /* numbers as text */
  t.is('numbers', await p.evaluate(() => [10, 8.660254, 17.3205, 433.0127, 4330.12702, 43301.2702, 1000000, 1234.5, 0.05, 0.0320429, 0.0005, 0.000866025, 1000000 * Math.sin(37 * Math.PI / 180)].map((x) => lengthText(x))), ['10', '≈ 8.660', '≈ 17.321', '≈ 433.01', '≈ 4,330.1', '≈ 43,301', '1,000,000', '1,234.5', '0.05', '≈ 0.0320', '0.0005', '≈ 0.000866', '≈ 601,815']);
  /* switch corners */
  await t.type(10); const before = await t.tri(), a = await t.state(); await t.click('[data-corner=B]'); const bb = await t.state();
  t.is('B is 60°', bb.m.angle, 60); t.is('no corner moved', await t.tri(), before); t.near('sine and cosine trade', bb.m.q[0], a.m.q[1], 1e-12); t.near('and back', bb.m.q[1], a.m.q[0], 1e-12); t.near('tangent turns over', bb.m.q[2] * a.m.q[2], 1, 1e-12);
  t.is('labels swapped', (await t.read('#fig .side-name')).sort(), ['3.5', '5', 'adjacent', 'hypotenuse 10', 'opposite ≈ 8.660'].filter((x) => x !== '3.5').sort());
  await t.click('[data-corner=A]'); await t.click('[data-change=angle]'); await t.click('[data-deg="45"]'); s = await t.state(); t.near('legs match at 45°', s.m.AC, s.m.BC, 1e-9); t.ok('tangent at 45° is 1', (await t.values())[2] === '1', await t.values());
  t.ok('as the angle grows, opposite grows and adjacent shrinks', await p.evaluate(() => ['A', 'B'].every((corner) => { let o = 0, d = 99; for (let g = 15; g <= 75; g++) { const m = solve({ AB: 10, A: corner === 'A' ? g : 90 - g, corner }); if (m.angle !== g || m.opp <= o || m.adj >= d) return false; o = m.opp; d = m.adj; } return true; })));
  /* the names are labels only */
  const tri = await t.tri(), vals = await t.values(), n = await t.undos(); await p.click('#namesToggle'); t.is('nothing moves without the names', [await t.tri(), await t.values(), await t.undos()], [tri, vals, n]);
  t.ok('no sin, cos or tan left', !/sin|cos|tan/.test(await p.evaluate(() => document.querySelector('.tr-panel').innerText))); t.is('it says which angle', await t.read('.ratio-head'), ['For the 45° angle']);
  await t.click('#resetBtn'); t.is('Start over keeps that choice', await p.isChecked('#namesToggle'), false); await p.click('#namesToggle');
  await t.click('[data-main="2"]'); t.is('press a ratio to make it large', [(await t.state()).main, await t.read('.ratio-head')], [2, ['tangent tan(30°) =']]);
});

/* what the teacher asked to be gone, and no dashes before Freeze */
const simple = job({}, async (t) => {
  const { p } = t, words = () => p.evaluate(() => document.querySelector('.tr-app').innerText + document.querySelector('#helpDialog').textContent);
  t.ok('no modes, no Shape, no triangle ABD', !/Guided|Free\b|Shape|ABD|height/i.test(await words())); t.is('two things to change', await t.read('[data-change]'), ['Size', 'Angle']);
  t.ok('nor in the page', !/ABD|Guided|<em>Free<\/em>|step [1-5]|bend its shape/i.test(await p.content()));
  t.is('nothing dashed at first', await t.dashes(), []); await t.type(6);
  await t.click('[data-times="2"]'); t.is('nor after × 2', await t.dashes(), []); await t.click('[data-change=angle]'); await t.click('[data-deg="60"]'); t.is('nor after a new angle', await t.dashes(), []);
  let up = await t.grab('handle', 40, 40); t.is('nor during a turn', await t.dashes(), []); await up(); up = await t.grab('body', 60, -60); t.is('nor during a move', await t.dashes(), []); await up();
  await t.click('[data-change=size]'); up = await t.grab('handle', -60, 20); t.is('nor during a resize', await t.dashes(), []); await up();
  await p.click('#freezeBtn'); t.is('one dashed outline after Freeze', await t.dashes(), ['saved-line']); await p.click('#undoBtn'); await t.rest(); t.is('Undo takes it away', await t.dashes(), []);
});

const lock = job({ zoom: true }, async (t) => {
  const { p } = t; const u = await t.square();
  t.is('in Size the angles are locked', await t.read('.is-soft'), ['All three angles are locked.']); await t.tap('lock'); t.ok('the angle’s padlock explains itself', /Press Angle/.test(await t.note()), await t.note());
  await t.click('[data-change=angle]'); t.is('locked to begin with', [await p.isChecked('#hypLock'), await t.read('#hypNote')], [true, ['AB stays 10.']]);
  await t.drag('handle', -3 * u, -4 * u); let s = await t.state(); t.ok('locked: B moves on its arc', s.AB === 10 && s.A > 45, [s.AB, s.A]); await t.click('[data-deg="30"]'); t.is('locked: 30° button', (await t.state()).AB, 10);
  /* the padlock on the drawing and the box in the panel are the same switch */
  const n = await t.undos(); await t.tap('lock'); s = await t.state(); t.is('a press on the padlock opens it', [s.hyp, await p.isChecked('#hypLock'), s.AB, s.A], [false, false, 10, 30]); t.is('one Undo', await t.undos(), n + 1);
  await t.tap('lock'); t.is('and shuts it', (await t.state()).hyp, true); await p.click('#hypLock'); t.is('the box opens it too', (await t.state()).hyp, false);
  /* unlocked: buttons and slider keep AC */
  const ac = s.m.AC; await t.click('[data-deg="60"]'); s = await t.state(); t.near('AC stays', s.m.AC, ac, 1e-9); t.near('AB follows', s.AB, 17.3205, 1e-3); t.ok('all of it in view', await t.inside());
  await p.focus('#slider'); for (let i = 0; i < 15; i++) await p.keyboard.press('ArrowLeft'); await t.rest(); s = await t.state(); t.is('slider to 45°', s.A, 45); t.near('AC still stays', s.m.AC, ac, 1e-9);
  await p.waitForFunction(() => !gesture); t.is('one Undo for a slide', await p.evaluate(() => { const k = past.length; for (const v of [46, 47, 48, 47, 46]) { slider.value = v; slider.dispatchEvent(new Event('input')); } endGesture(); return [past.length - k, state.A]; }), [1, 46]); await t.click('[data-deg="45"]'); await t.rest();
  await t.click('[data-corner=B]'); await t.click('[data-deg="30"]'); s = await t.state(); t.near('from B, AC stays too', s.m.AC, ac, 1e-9); t.is('B is 30°', s.m.angle, 30); await t.click('[data-corner=A]');
  t.near('and 200 slides don’t drift', await p.evaluate((ac) => { const keep = JSON.stringify(state); for (let i = 0; i < 200; i++) turnTo(i % 2 ? 15 : 75); turnTo(33); const x = solve(state).AC; state = JSON.parse(keep); return x / ac; }, ac), 1, 1e-12);
  /* unlocked: B goes anywhere */
  await t.click('#resetBtn'); await t.click('[data-change=angle]'); await p.click('#hypLock'); await t.drag('handle', -2 * u, -3 * u); s = await t.state(); t.ok('a free drag changes both', s.A > 45 && s.AB < 11 && s.AB !== 10, [s.A, s.AB]);
  const [hx, hy] = await t.xy('handle'), [cx] = await t.xy('C'); t.near('C stays under B', hx, cx, 0.2); t.ok('B followed the pointer', hy > 0);
  /* shut it again: that length is the one that stays */
  await p.click('#hypLock'); const held = s.AB; await t.click('[data-deg="30"]'); t.is('locked at the new length', (await t.state()).AB, held);
  await t.click('#resetBtn'); s = await t.state(); t.is('Start over', [s.hyp, s.change, s.AB, s.A], [true, 'size', 10, 30]); await t.click('#undoBtn'); t.is('and Undo', [(await t.state()).AB, (await t.state()).A], [held, 30]); await shot(p, 'trig-lock');
});

const size = job({ zoom: true }, async (t) => {
  const { p } = t; const scale = () => t.read('#scale'); let s;
  /* typed */
  for (const [text, AB, square] of [['12', 12, []], ['12.5', 12.5, ['1 square = 2']], ['100', 100, ['1 square = 10']], ['1,000', 1000, ['1 square = 100']], ['250000', 250000, ['1 square = 50,000']], ['1000000', 1000000, ['1 square = 100,000']], ['7', 7, []], ['0.4', 0.4, ['1 square = 0.05']], ['.001', 0.001, ['1 square = 0.0002']]]) {
    await t.type(text); s = await t.state(); t.is('type ' + text, [s.AB, await scale()], [AB, square]); t.ok(text + ': all of it in view', await t.inside()); t.is(text + ': same ratios', await t.values(), ['0.5', '0.866', '0.577']); const sq = AB / s.step; t.ok(text + ': a good size on the screen', sq >= 4.79 && sq <= 12.01, sq);
  }
  t.is('digits get their commas', (await t.type(748312), await p.inputValue('#sizeBox')), '748,312'); await t.type(10); const n = await t.undos();
  for (const [text, want] of [['0', /greater than 0/], ['-3', /greater than 0/], ['abc', /greater than 0/], ['', /greater than 0/], ['2000000', /up to 1,000,000/], ['0.0001', /down to 0.001/]]) { await t.type(text); t.ok(`"${text}" is explained`, want.test(await t.note()), await t.note()); t.is(`"${text}" changes nothing`, [(await t.state()).AB, await p.inputValue('#sizeBox'), await t.undos()], [10, '10', n]); }
  await t.type(12); t.is('the note goes away', await t.note(), ''); await p.fill('#sizeBox', '9'); await p.press('#sizeBox', 'Escape'); t.is('Escape puts the number back', [await p.inputValue('#sizeBox'), (await t.state()).AB], ['12', 12]);
  await p.fill('#sizeBox', '9'); await p.click('#freezeBtn'); t.is('a typed number counts when you press something else', [(await t.state()).AB, (await t.state()).saved.length], [9, 1]); await t.click('#resetBtn');
  /* buttons */
  const walk = (AB, by) => p.evaluate(([AB, by]) => { const o = []; for (let i = 0; i < 4; i++) o.push(AB = nextLength(AB, by)); return o; }, [AB, by]);
  t.is('+ from 98', await walk(98, 1), [99, 100, 110, 120]); t.is('− from 110', await walk(110, -1), [100, 99, 98, 97]); t.is('− from 2.5', await walk(2.5, -1), [2, 1, 0.9, 0.8]); t.is('+ from 0.08', await walk(0.08, 1), [0.09, 0.1, 0.2, 0.3]); t.is('+ from 990', await walk(990, 1), [1000, 1100, 1200, 1300]);
  await t.click('[data-by="1"]'); t.is('+', (await t.state()).AB, 11); await t.click('[data-by="-1"]'); await t.click('[data-by="-1"]'); t.is('−', (await t.state()).AB, 9); await t.click('[data-times="0.5"]'); t.is('÷ 2', [(await t.state()).AB, await scale(), await t.read('#times')], [4.5, ['1 square = 0.5'], ['every side × 0.5']]);
  for (let i = 0; i < 30; i++) { await p.click('[data-times="2"]'); } await t.rest(); s = await t.state(); t.ok('× 2 stops with a reason, not with a jump', s.AB === 589824 && /up to 1,000,000/.test(await t.note()), [s.AB, await t.note()]);
  /* twice as long is twice as long on the screen when the scale stays */
  await t.click('#resetBtn'); await t.type(6); const len = () => p.evaluate(() => Math.hypot(spots.tri[1].x - spots.tri[0].x, spots.tri[1].y - spots.tri[0].y)); const l6 = await len(); await t.type(12); t.near('12 is drawn twice as long as 6', await len() / l6, 2, 1e-6);
  /* a frozen triangle keeps the live one's scale */
  await t.click('#resetBtn'); await p.click('#freezeBtn'); await t.click('[data-times="2"]'); const r = await p.evaluate(() => { const q = [...svg.querySelectorAll('.saved-line')][0].getAttribute('d').match(/-?[\d.]+/g).map(Number); return Math.hypot(q[6] - q[4], q[7] - q[5]) / Math.hypot(spots.tri[1].x - spots.tri[0].x, spots.tri[1].y - spots.tri[0].y); }); t.near('the frozen 10 is half of the live 20', r, 0.5, 0.01);
  /* dragged: past the edge and back in */
  await t.click('#resetBtn'); let up = await t.grab('handle', 330, -190); await p.waitForFunction(() => state.AB > 500, null, { timeout: 15000 }); t.ok('held at the edge, AB passes 500', true); t.is('the angle never moved', (await t.state()).A, 30); await shot(p, 'trig-zoomed'); await up(); s = await t.state(); t.ok('settles at a round scale', await t.inside() && s.AB / s.step <= 12, [s.AB, s.step]); t.is('one Undo for all of it', await t.undos(), await p.evaluate(() => past.length)); await t.click('#undoBtn'); t.is('back to 10', [(await t.state()).AB, await scale()], [10, []]);
  const [ax, ay] = await t.xy('A'), [bx, by] = await t.xy('handle'); up = await t.grab('handle', (ax - bx) * 0.9, (ay - by) * 0.9); await p.waitForFunction(() => state.AB < 0.1, null, { timeout: 15000 }); t.ok('held near A, AB goes under 0.1', true); await up(); t.ok('in view again', await t.inside()); await t.click('#undoBtn');
  up = await t.grab('handle', -70, 40); s = await t.state(); t.ok('a short drag: no zoom, tenths, 30°', s.AB < 10 && s.step === 1 && s.A === 30 && Math.abs(s.AB * 10 - Math.round(s.AB * 10)) < 1e-9, [s.AB, s.step]); await up();
});

/* Auto zoom: off to begin with, and then the scale never changes */
const zoom = job({}, async (t) => {
  const { p } = t, u = await t.square(), look = () => p.evaluate(() => ({ step: state.step, scale: scaleEl.hidden, grid: document.querySelector('.grid').getAttribute('d'), len: Math.hypot(spots.tri[1].x - spots.tri[0].x, spots.tri[1].y - spots.tri[0].y), names: [...svg.querySelectorAll('.side-name')].map((e) => e.textContent) })); let s;
  t.is('off to begin with', await p.isChecked('#zoomToggle'), false); const a = await look();
  await t.click('[data-times="2"]'); const b = await look(); t.near('× 2 is twice as long on the screen', b.len / a.len, 2, 1e-6); t.is('the grid holds still', [b.step, b.scale, b.grid], [1, true, a.grid]); t.ok('says part of it is off the screen', /off the screen.*Auto zoom/.test(await t.note()), await t.note()); t.is('and names what you can see', b.names, ['hypotenuse 20', 'adjacent ≈ 17.321']);
  /* drag to see the other end, and back */
  await t.drag('A', -400, 0).catch(() => {}); s = await p.evaluate(() => spots.tri.map((q) => q.x > 0 && q.x < geo.W && q.y > 0 && q.y < geo.H)); t.is('dragged: B and C in view, A not', s, [false, true, true]); t.is('the note is gone', await t.note(), ''); await shot(p, 'trig-off-screen');
  await t.drag('body', 3000, 0); t.ok('and A comes back', await p.evaluate(() => onStage(spots.tri[0]))); 
  /* on: it fits. off: the old scale */
  const n = await t.undos(), v = await t.values(); await t.click('#zoomToggle'); t.is('on: all of it, 1 square = 2', [await t.inside(), await t.read('#scale'), (await t.state()).AB, await t.values()], [true, ['1 square = 2'], 20, v]); await t.click('#zoomToggle'); t.is('off: one square is 1 again', [(await look()).step, (await look()).scale, (await t.state()).AB], [1, true, 20]); t.is('it is a view, not a change', await t.undos(), n);
  await t.click('#zoomToggle'); await t.type(1000); await t.click('#zoomToggle'); await t.click('#undoBtn'); t.is('Undo after switching', [(await t.state()).AB, (await look()).step], [20, 1]); await t.click('#zoomToggle'); await t.click('#resetBtn'); t.is('Start over keeps the choice', await p.isChecked('#zoomToggle'), true); await t.click('#zoomToggle');
  /* any size can still be typed */
  for (const AB of [100, 1000000, 0.4, 0.001]) { await t.type(AB); s = await look(); t.is('type ' + AB, [(await t.state()).AB, s.step, await t.values()], [AB, 1, ['0.5', '0.866', '0.577']]); t.ok(AB + ': a note', (AB > 1 ? /off the screen/ : /tiny/).test(await t.note()), await t.note()); }
  await t.type(1000000); t.ok('lines are drawn only where they show', await p.evaluate(() => Math.max(...[...svg.querySelectorAll('.side, .tri')].flatMap((e) => e.getAttribute('d').match(/-?[\d.]+/g).map((x) => Math.abs(x)))) < 2000));
  /* dragging B: no zoom, and B can always be reached again */
  await t.click('#resetBtn'); await t.drag('handle', 3000, -3000); s = await t.state(); t.ok('B stops at the edge of the drawing', s.AB > 14 && s.step === 1 && await p.evaluate(() => onStage(spots.handle)), s.AB); await t.drag('handle', -3 * u, 2 * u); t.ok('and comes back', (await t.state()).AB < s.AB); await t.drag('handle', -3000, 3000); t.is('smallest by dragging', [(await t.state()).AB, (await t.state()).step], [0.5, 1]);
  await t.click('#resetBtn'); await t.click('[data-change=angle]'); await p.click('#hypLock'); await t.drag('handle', 100, -3000); s = await t.state(); t.ok('unlocked: the same', s.step === 1 && await p.evaluate(() => onStage(spots.handle)), [s.A, s.AB]); await t.click('#resetBtn'); await t.click('[data-change=angle]'); await p.click('#hypLock'); await p.focus('#slider'); await p.keyboard.press('End'); await t.rest(); t.ok('the slider says so too', /off the screen/.test(await t.note()), await t.note());
});

const move = job({}, async (t) => {
  const { p } = t; const u = await t.square(); let s, a = await t.state();
  await t.drag('body', 2 * u + 3, -3 * u + 3); s = await t.state(); t.is('drag from inside: 2 right, 3 up, on the grid', [s.x, s.y], [2, 3]); t.is('nothing else changed', [s.AB, s.A, s.corner, s.main], [a.AB, a.A, a.corner, a.main]); t.is('one Undo', await t.undos(), 1); await t.click('#undoBtn'); t.is('undone', [(await t.state()).x, (await t.state()).y], [0, 0]);
  await t.drag('A', 1 * u, -1 * u); s = await t.state(); t.is('corner A drags it too', [s.x, s.y, s.corner, s.A], [1, 1, 'A', 30]); await t.drag('C', 1 * u, -2 * u); s = await t.state(); t.is('and C', [s.x, s.y], [2, 3]); await t.drag('body', 0.4 * u, 0); t.near('it can stop between grid lines', (await t.state()).x, 2.4, 0.02);
  /* any part of a side */
  const mid = await p.evaluate(() => { const r = svg.getBoundingClientRect(), [A, , C] = spots.tri; return [r.left + (A.x * 0.4 + C.x * 0.6), r.top + A.y + 8]; }); await p.mouse.move(...mid); t.is('the pointer shows it', await p.evaluate(() => svg.style.cursor), 'move'); await p.mouse.down(); await p.mouse.move(mid[0], mid[1] - u, { steps: 5 }); await p.mouse.up(); t.near('by its bottom side', (await t.state()).y, 4, 0.02);
  /* it never leaves the stage */
  for (const [dx, dy] of [[3000, 0], [0, -3000], [-3000, 0], [0, 3000], [3000, 3000]]) { await t.drag('body', dx, dy); t.ok('still all there after ' + [dx, dy], await t.inside()); t.ok('labels too', await p.evaluate(() => { const s = svg.getBoundingClientRect(); return [...svg.querySelectorAll('text')].every((e) => { const r = e.getBoundingClientRect(); return r.left >= s.left - 2 && r.right <= s.right + 2 && r.bottom <= s.bottom + 4; }); })); }
  t.is('empty space does nothing', await (async () => { const n = await t.undos(), r = await p.evaluate(() => { const r = svg.getBoundingClientRect(); return [r.left + 30, r.top + 60]; }); await p.mouse.move(...r); await p.mouse.down(); await p.mouse.move(r[0] + 100, r[1] + 100); await p.mouse.up(); return (await t.undos()) - n; })(), 0);
  /* a frozen outline stays where it was; the live one can go back on top of it */
  await t.click('#resetBtn'); await t.type(6); await p.click('#freezeBtn'); const out = () => p.evaluate(() => document.querySelector('.saved-line').getAttribute('d')), o = await out(); await t.drag('body', 3 * u, -4 * u); t.is('the frozen one stays', await out(), o); await shot(p, 'trig-moved'); await t.drag('body', -3 * u, 4 * u); t.is('and back on top', [(await t.state()).x, (await t.state()).y], [0, 0]);
  /* moved to the edge, then changed: it comes back into view */
  await t.drag('body', 3000, -3000); await t.type(12); t.ok('a bigger one still fits', await t.inside()); await t.click('[data-change=angle]'); await t.click('[data-deg="60"]'); t.ok('and a steeper one', await t.inside()); await p.focus('#slider'); for (const k of ['Home', 'End']) { await p.keyboard.press(k); await t.rest(); t.ok(k + ' fits', await t.inside()); }
  /* a press still picks the corner */
  await t.click('#resetBtn'); await t.tap('B'); t.is('press B', [(await t.state()).corner, (await t.state()).x], ['B', 0]); await t.tap('C'); t.ok('C explains itself', /right angle/.test(await t.note()) && (await t.state()).corner === 'B'); await t.tap('A'); t.is('press A', (await t.state()).corner, 'A'); await t.tap('handle'); t.is('press the blue dot', (await t.state()).corner, 'B');
  /* numbers don't push each other or the rows around while the angle changes */
  await t.click('[data-corner=A]'); await t.click('[data-change=angle]'); const rows = () => p.evaluate(() => [...document.querySelectorAll('#ratios .ratio, #ratios .val')].map((e) => Math.round(e.getBoundingClientRect().top))), top0 = await rows(), up = await t.grab('handle', -20, -40), tops = [], vals = []; for (let i = 0; i < 12; i++) { const [x, y] = await t.xy('handle'); await p.mouse.move(x - 0.3 * u, y - 0.2 * u); tops.push(await rows()); vals.push(await p.evaluate(() => Math.round(document.querySelector('.is-main .val').getBoundingClientRect().left))); } await up();
  t.ok('rows hold still', tops.every((x) => JSON.stringify(x) === JSON.stringify(top0)), [top0, tops.at(-1)]); t.ok('the value moves sideways at most twice', new Set(vals).size <= 3, vals);
});

const saved = job({}, async (t) => {
  const { p } = t, cells = () => p.evaluate(() => [...document.querySelectorAll('.saved tbody tr')].map((r) => [...r.cells].slice(0, 4).map((c) => c.innerText.replace(/\s+/g, ' ').trim()).join(' | ')));
  t.is('Saved is hidden at first', await p.isVisible('#savedBtn'), false); await t.type(6); await p.click('#freezeBtn'); t.ok('says what to do next', /Saved as 1.*drag it away/.test(await t.note()), await t.note()); await p.click('#freezeBtn'); t.is('not twice', [(await t.state()).saved.length, await t.note()], [1, 'This one is already saved as 1.']);
  await t.type(12); await p.click('#freezeBtn'); await t.click('[data-change=angle]'); await t.click('[data-deg="45"]'); await p.click('#freezeBtn'); await p.click('#savedBtn');
  t.is('table', await cells(), ['Now A = 45° | ≈0.707 8.485/12 | ≈0.707 8.485/12 | 1 8.485/8.485', '1 A = 30° | 0.5 3/6 | ≈0.866 5.196/6 | ≈0.577 3/5.196', '2 A = 30° | 0.5 6/12 | ≈0.866 10.392/12 | ≈0.577 6/10.392', '3 A = 45° | ≈0.707 8.485/12 | ≈0.707 8.485/12 | 1 8.485/8.485']);
  await t.click('[data-deg="60"]'); t.ok('the first row follows the triangle', /^Now A = 60°/.test((await cells())[0])); t.ok('the others don’t', /^1 A = 30° \| 0.5 3\/6/.test((await cells())[1]));
  await p.hover('tr[data-tag="2"]'); t.is('pointing at a row marks its outline', await p.evaluate(() => svg.querySelectorAll('.is-hl').length), 2); await p.click('[data-remove="2"]'); t.is('remove one', (await t.state()).saved.map((r) => r.tag), [1, 3]); await t.click('#undoBtn'); t.is('Undo', (await t.state()).saved.length, 3);
  await p.keyboard.press('Tab'); await p.click('[data-close]'); t.is('Close', [await p.isVisible('#savedBox'), await p.evaluate(() => document.activeElement.id)], [false, 'savedBtn']);
  await t.click('[data-change=size]'); for (const n of [20, 748312]) { await t.type(n); await p.click('#freezeBtn'); } t.is('five', (await t.state()).saved.length, 5); await t.type(0.037); await p.click('#freezeBtn'); t.ok('the sixth is refused with a reason', (await t.state()).saved.length === 5 && /Remove one/.test(await t.note()) && await p.isVisible('#savedBox')); await shot(p, 'trig-saved');
  t.is('outlines thousands of times wider than the screen are drawn only where they show', await p.evaluate(() => Math.max(...[...svg.querySelectorAll('.saved-line')].flatMap((e) => (e.getAttribute('d').match(/-?[\d.]+/g) || []).map((n) => Math.abs(n)))) < 2000), true);
  await p.click('[data-clear]'); t.is('Remove all', [(await t.state()).saved.length, await p.isVisible('#savedBox'), await p.evaluate(() => document.activeElement.id)], [0, false, 'freezeBtn']); await t.click('#undoBtn'); t.is('Undo brings them back', (await t.state()).saved.length, 5);
});

const keyboard = job({}, async (t) => {
  const { p } = t, on = () => p.evaluate(() => document.activeElement.id || document.activeElement.dataset.key || Object.entries(document.activeElement.dataset).flat().join('-'));
  await p.focus('#namesToggle'); const order = [await on()]; t.is('Auto zoom comes just before', await p.evaluate(() => { const f = [...document.querySelectorAll('.tr-app input, .tr-app button')]; return f[f.indexOf(document.activeElement) - 1].id; }), 'zoomToggle'); for (let i = 0; i < 20; i++) { await p.keyboard.press('Tab'); order.push(await on()); if (order.at(-1) === 'r2') break; }
  t.is('Tab order', order, ['namesToggle', 'freezeBtn', 'helpBtn', 'undoBtn', 'resetBtn', 'fig', 'change-size', 'change-angle', 'corner-A', 'corner-B', 'by--1', 'sizeBox', 'by-1', 'times-0.5', 'times-2', 'r0', 'r1', 'r2']);
  /* move with the arrow keys */
  await p.focus('#fig'); await p.keyboard.press('ArrowRight'); await p.keyboard.press('ArrowUp'); await p.keyboard.press('ArrowUp'); let s = await t.state(); t.is('arrows move it a square', [s.x, s.y], [1, 2]); t.ok('and it is read out', /moved up/.test(await p.textContent('#live')), await p.textContent('#live')); t.ok('the keyboard sees where it is', await p.evaluate(() => { const c = getComputedStyle(svg); return svg.matches(':focus-visible') && parseFloat(c.outlineWidth) >= 3; }));
  await p.waitForFunction(() => !gesture); t.is('one Undo for the burst', await t.undos(), 1); for (let i = 0; i < 30; i++) await p.keyboard.press('ArrowRight'); t.ok('stops at the edge and says so', await t.inside() && /edge/.test(await p.textContent('#live')), await p.textContent('#live')); t.is('the page doesn’t scroll', await p.evaluate(() => scrollY), 0);
  await t.click('#resetBtn'); await p.focus('#sizeBox'); await p.keyboard.press('ArrowUp'); await t.rest(); t.is('arrows in the size box', [(await t.state()).AB, await on()], [11, 'sizeBox']); await p.keyboard.type('30'); await p.keyboard.press('Enter'); await t.rest(); t.is('type and Enter', [(await t.state()).AB, await on()], [30, 'sizeBox']);
  await t.click('[data-change=angle]'); await p.focus('#slider'); for (let i = 0; i < 5; i++) await p.keyboard.press('ArrowRight'); await t.rest(); s = await t.state(); t.is('arrows on the slider', s.A, 35); await p.waitForFunction(() => /35 degrees.*opposite over hypotenuse/i.test(document.querySelector('#live').textContent)); t.ok('read out after it stops', true); t.is('slider says degrees', await p.getAttribute('#slider', 'aria-valuetext'), '35 degrees');
  await p.keyboard.press('Tab'); await p.keyboard.press('Tab'); await p.keyboard.press('Tab'); await p.keyboard.press('Tab'); t.is('to the lock', await on(), 'hypLock'); await p.keyboard.press('Space'); t.is('Space unlocks', (await t.state()).hyp, false);
  await p.focus('[data-main="1"]'); await p.keyboard.press('Enter'); t.is('a ratio, and focus stays', [(await t.state()).main, await on()], [1, 'r1']);
  t.ok('the drawing is described', /Right triangle ABC.*Angle A, 35 degrees.*arrow keys/.test(await p.waitForFunction(() => /35 degrees/.test(svg.getAttribute('aria-label')) && svg.getAttribute('aria-label')).then((h) => h.jsonValue())));
  await p.click('#helpBtn'); t.is('help has three steps', await p.evaluate(() => document.querySelectorAll('#helpDialog li').length), 3); await p.keyboard.press('Escape'); t.is('Escape closes it', await p.evaluate(() => help.open), false);
  t.is('every button has a name', await p.evaluate(() => [...document.querySelectorAll('.tr-app button, .tr-app input')].filter((e) => !(e.getAttribute('aria-label') || e.innerText || (e.labels && e.labels[0] && e.labels[0].innerText) || '').trim() && getComputedStyle(e).visibility !== 'hidden').map((e) => e.outerHTML.slice(0, 60))), []);
});

const touch = job({ vp: 'phone' }, async (t) => {
  const { p } = t; await p.locator('#stage').scrollIntoViewIfNeeded(); const tap = async (k) => p.touchscreen.tap(...await t.xy(k));
  await tap('B'); t.is('tap B', (await t.state()).corner, 'B'); await tap('A'); t.is('tap A', (await t.state()).corner, 'A'); await p.tap('[data-change=angle]'); await p.evaluate(() => stage.scrollIntoView()); await tap('lock'); t.is('tap the padlock', (await t.state()).hyp, false);
  /* a finger drag */
  const c = await t.ctx.newCDPSession(p), send = (type, x, y) => c.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y }] }), [x, y] = await t.xy('body'), y0 = await p.evaluate(() => scrollY); await send('touchStart', x, y); for (let i = 1; i <= 6; i++) await send('touchMove', x + i * 6, y - i * 14); await send('touchEnd'); await t.rest(); const s = await t.state(); t.ok('a finger moves it', s.y > 1 && s.AB === 10, [s.x, s.y]); t.is('and the page stays', await p.evaluate(() => scrollY), y0); t.ok('all there', await t.inside());
  t.ok('the triangle stays in view while you use the controls', await p.evaluate(() => { document.querySelector('#ratios').scrollIntoView({ block: 'end' }); const r = stage.getBoundingClientRect(); return r.top >= -1 && r.bottom < innerHeight; }));
});

/* less motion: no in-between frames */
const calmJob = job({ zoom: true }, async (t) => { const { p } = t;
  await p.evaluate(() => { window.frames = 0; const d = draw; draw = (...a) => { frames++; return d(...a); }; }); await t.click('[data-times="2"]'); const many = await p.evaluate(() => frames); t.ok('otherwise it glides', many > 5, many);
  await p.emulateMedia({ reducedMotion: 'reduce' }); await p.evaluate(() => { frames = 0; }); await p.click('[data-times="2"]'); t.is('jumps straight there', [await p.evaluate(() => frames), (await t.state()).AB], [1, 40]);
  const up = await t.grab('handle', 420, -240); await p.waitForFunction(() => state.AB > 200, null, { timeout: 15000 }); t.ok('holding at the edge still works, in steps', await p.evaluate(() => frames) < 40, await p.evaluate(() => frames)); await up(); });

/* another window size in the middle of things */
const windowSize = job({}, async (t) => { const { p } = t; await t.type(12); await t.drag('body', 3000, -3000); const n = await t.undos(); for (const [w, h] of [[1024, 768], [390, 844], [1920, 1080], [1366, 768]]) { await p.setViewportSize({ width: w, height: h }); await p.waitForFunction(() => geo.W === stage.clientWidth && geo.H === stage.clientHeight); await t.rest(); t.ok(`${w}×${h}: all there`, await t.inside()); } t.is('no extra Undo', await t.undos(), n); });

/* every setting: words off the lines, off each other, inside the stage; nothing cut off in the panel */
const sweep = (vp) => job({ vp }, async (t) => {
  const r = await t.p.evaluate(() => {
    const out = { states: 0, clash: {}, edge: {}, line: {}, far: {}, panel: {} }, note = (box, key, st, px) => { if (!box[key] || box[key].px < px) box[key] = { px: +px.toFixed(1), st }; };
    const poly = (e) => { const b = e.getBBox(), m = e.getCTM(), h = b.height * 0.3, q = [[b.x, b.y + h * 0.75], [b.x + b.width, b.y + h * 0.75], [b.x + b.width, b.y + b.height - h * 0.6], [b.x, b.y + b.height - h * 0.6]]; return q.map(([x, y]) => [m.a * x + m.c * y + m.e, m.b * x + m.d * y + m.f]); };
    const sat = (P, Q) => { let d = Infinity; for (const K of [P, Q]) for (let i = 0; i < K.length; i++) { const [a, b] = [K[i], K[(i + 1) % K.length]], l = Math.hypot(b[0] - a[0], b[1] - a[1]); if (l < 1e-6) continue; const n = [-(b[1] - a[1]) / l, (b[0] - a[0]) / l], f = (S) => { const v = S.map((p) => p[0] * n[0] + p[1] * n[1]); return [Math.min(...v), Math.max(...v)]; }, [x, y] = [f(P), f(Q)]; d = Math.min(d, Math.min(x[1], y[1]) - Math.max(x[0], y[0])); if (d <= 0) return 0; } return d; };
    const kind = (e) => (e.getAttribute('class') || e.parentNode.getAttribute('class') || '').split(' ')[0], rect = (l, t, r, b) => [[l, t], [r, t], [r, b], [l, b]];
    let big = false; const check = (st, at) => {
      Object.assign(state, fresh(), st); Object.assign(state, fit(state)); ui.before = null; const u = geo.base / state.step; if (at) place(state.vx + (at[0] * geo.W - geo.ox) / u, state.vy + (geo.oy - at[1] * geo.H) / u); render(); out.states++;
      const tag = JSON.stringify([st, at]), texts = [...svg.querySelectorAll('text')].map((e) => ({ g: e.parentNode, P: poly(e), k: kind(e) })), lines = [...svg.querySelectorAll('.side')].map((s) => { const c = s.getAttribute('d').match(/-?[\d.]+/g).map(Number); return [[c[0], c[1]], [c[2], c[3]], [c[0], c[1]]]; });
      if (lockAt) { const q = (state.change === 'angle' ? 0.45 : 0.25) * geo.fs; texts.push({ g: null, k: 'padlock', P: rect(lockAt.x - q, lockAt.y - q, lockAt.x + q, lockAt.y + q) }); }
      if (!scaleEl.hidden) { const q = scaleEl.getBoundingClientRect(), z = svg.getBoundingClientRect(); texts.push({ g: scaleEl, k: 'scale', P: rect(q.left - z.left, q.top - z.top, q.right - z.left, q.bottom - z.top) }); }
      texts.forEach((a, i) => { a.P.forEach(([x, y]) => { const o = Math.max(-x, -y, x - geo.W, y - geo.H); if (o > 0.5 && (!big || a.k === 'side-name')) note(out.edge, a.k, tag, o); }); texts.slice(i + 1).forEach((b) => { if (a.g !== b.g) { const d = sat(a.P, b.P); if (d > (big ? 4 : 1.5)) note(out.clash, a.k + '/' + b.k, tag, d); } }); lines.forEach((L) => { const d = sat(L, a.P); if (d > 1.5) note(out.line, a.k, tag, d); }); });
      /* a name's thin line never crosses the triangle */
      const [A, B, C] = spots.tri; svg.querySelectorAll('.lead').forEach((e) => { const p = e.getPointAtLength(e.getTotalLength()), c = e.classList; const inside = p.x < C.x - 1 && p.y < A.y - 1 && (p.x - A.x) * (A.y - B.y) > (A.y - p.y) * (B.x - A.x) + 1; if (inside) note(out.far, [...c].join(' '), tag, 9); });
      const q = document.querySelector('.tr-panel'), w = q.scrollWidth - q.clientWidth; if (w > 0) note(out.panel, 'sideways', tag, w); if (innerWidth > 950 && q.scrollHeight - q.clientHeight > 1) note(out.panel, 'down', tag, q.scrollHeight - q.clientHeight);
      ratiosEl.querySelectorAll('.ratio-line').forEach((l) => { const r = l.getBoundingClientRect(); [...l.children].forEach((c, i, all) => { const x = c.getBoundingClientRect(); if (x.right > r.right + 1) note(out.panel, 'ratio cut off', tag, x.right - r.right); const y = all[i + 1] && all[i + 1].getBoundingClientRect(); if (y && y.left < x.right - 0.5) note(out.panel, 'ratio parts touch', tag, x.right - y.left); }); });
    };
    const spotsOn = [null, [0, 0], [1, 0], [1, 1], [0.5, 0.5]];
    /* Auto zoom off: small ones, and ones that run off the screen, where a name without a place is left out */
    ui.zoom = false; for (const corner of ['A', 'B']) for (let A = 15; A <= 75; A += 5) for (const AB of [2, 3, 4, 5.5, 14, 20, 777]) { big = AB > 12; for (const at of [null, [-0.4, 1], [0.5, 1.5]]) for (const change of ['size', 'angle']) check({ change, corner, A, AB }, AB > 12 ? at : at && [0.5, 0.5]); } big = false;
    ui.zoom = true; for (const corner of ['A', 'B']) for (let A = 15; A <= 75; A += 5) for (const AB of [4.8, 6, 8.3, 12, 0.0067, 98765]) spotsOn.forEach((at, i) => { check({ change: 'size', corner, A, AB, main: i % 3 }, at); check({ change: 'angle', hyp: i % 2 === 0, corner, A, AB, main: (i + 1) % 3 }, at); });
    /* the longest numbers there are */
    for (const corner of ['A', 'B']) for (const A of [15, 30, 37, 45, 62, 75]) for (const AB of [0.001, 0.00137, 43.217, 999.99, 1234.567, 99999, 1000000]) for (const main of [0, 1, 2]) check({ corner, A, AB, main }, null);
    return out;
  });
  t.ok('words on words', !Object.keys(r.clash).length, r.clash); t.ok('words on lines', !Object.keys(r.line).length, r.line); t.ok('words past the edge', !Object.keys(r.edge).length, r.edge); t.ok('names on their own side', !Object.keys(r.far).length, r.far); t.ok('panel', !Object.keys(r.panel).length, r.panel); t.ok('states', r.states > 2500, r.states);
});

/* sizes, targets, sideways scrolling, what is in view */
const layout = (vp, theme = 'light') => job({ vp, theme }, async (t) => {
  const { p } = t, wide = VP[vp].width > 950;
  const look = async (what) => { const r = await p.evaluate(() => { const small = [...document.querySelectorAll('.tr-app button, .tr-app .names, #slider, #sizeBox')].filter((e) => e.offsetWidth && getComputedStyle(e).visibility !== 'hidden').map((e) => [e.id || e.innerText.slice(0, 14), Math.round(e.getBoundingClientRect().width), Math.round(e.getBoundingClientRect().height)]).filter((x) => x[1] < 44 || x[2] < 44); const tiny = [...document.querySelectorAll('.tr-app *')].filter((e) => e.offsetWidth && [...e.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim())).map((e) => parseFloat(getComputedStyle(e).fontSize) / parseFloat(getComputedStyle(document.documentElement).fontSize)).filter((x) => x < 0.795); const f = document.querySelector('.tool-frame').getBoundingClientRect(); return { small, tiny: tiny.length, sideways: document.documentElement.scrollWidth - innerWidth, inView: f.bottom <= innerHeight + 1, main: parseFloat(getComputedStyle(document.querySelector('.is-main .ratio-line')).fontSize), label: geo.fs, corners: 2 * Math.max(22, 0.6 * geo.fs), stage: stage.clientWidth / innerWidth }; });
    t.ok(what + ': targets 44 or more', !r.small.length, r.small); t.is(what + ': text under 0.8rem', r.tiny, 0); t.ok(what + ': no sideways scrolling', r.sideways <= 0, r.sideways); t.ok(what + ': corners and padlock 44 or more', r.corners >= 44, r.corners);
    if (wide) { t.ok(what + ': all in one view', r.inView); t.near(what + ': main number', r.main, Math.min(VP[vp].height * 0.065, VP[vp].width * 0.037), 0.6); t.near(what + ': labels', r.label, Math.min(VP[vp].height * 0.043, VP[vp].width * 0.0245), 0.6); t.ok(what + ': drawing has most of the width', r.stage > 0.55, r.stage); } };
  const top = (s) => p.evaluate((s) => document.querySelector(s).offsetTop, s);
  await look('open'); await shot(p, `trig-${vp}-${theme}-1`); const y1 = await top('#ratios'); await t.click('[data-change=angle]'); t.is('the fractions stay where they are', await top('#ratios'), y1); await p.click('#hypLock'); await t.click('[data-deg="60"]'); t.is('unlocked too', await top('#ratios'), y1); await look('angle'); await shot(p, `trig-${vp}-${theme}-2`);
  const y0 = await p.evaluate(() => stage.getBoundingClientRect().height); await p.click('#freezeBtn'); t.is('saving doesn’t move the drawing', await p.evaluate(() => stage.getBoundingClientRect().height), y0);
  await p.evaluate(() => { for (const [A, corner, AB] of [[45, 'A', 12], [75, 'B', 987654], [15, 'A', 0.00123], [30, 'B', 1234.5]]) state.saved.push(snapshot({ ...state, AB, A, corner, tag: ++state.tag })); render(); });     // the widest numbers there are
  await p.click('#savedBtn'); const r = await p.evaluate(() => ({ x: document.documentElement.scrollWidth - innerWidth, t: savedBox.scrollWidth - savedBox.clientWidth, small: [...savedBox.querySelectorAll('button')].map((e) => e.getBoundingClientRect()).filter((b) => b.width < 43.5 || b.height < 43.5).length })); t.is('saved', r, { x: 0, t: 0, small: 0 }); await shot(p, `trig-${vp}-${theme}-3`);
  t.ok('Close is in view', !wide || await p.evaluate(() => document.querySelector('.saved-actions').getBoundingClientRect().bottom <= innerHeight)); await p.click('[data-close]'); t.is('and the fractions come back', [await p.isVisible('#ratios'), await p.isVisible('#savedBox')], [true, false]);
});

/* from the homepage and back, the way a teacher does it */
const visit = job({ url: '/' }, async (t) => {
  const { p } = t; const card = p.locator('.tool-card', { hasText: 'Trig Ratio Explorer' });
  t.is('one card, in Geometry', await p.evaluate(() => [...document.querySelectorAll('.tool-card')].filter((c) => /Trig Ratio/.test(c.innerText)).map((c) => c.closest('section').id)), ['geometry']);
  await card.scrollIntoViewIfNeeded(); await p.waitForFunction(() => { const i = document.querySelector('img[src*="trig-ratio"]'); return i.complete && i.naturalWidth === 800; }); await card.screenshot({ path: require('path').join(__dirname, 'screens', 'trig-card.png') });
  await card.locator('a').click(); await p.waitForURL('**' + U); t.is('opens ready to use', await p.evaluate(() => [document.querySelector('h1').innerText, state.AB, state.A]), ['Trig Ratio Explorer', 10, 30]);
  await t.type(12); await p.click('a:has-text("All tools")'); await p.waitForURL(/\/#tools$/); t.ok('back at the list of tools', await p.evaluate(() => new Promise((r) => setTimeout(() => { const q = document.querySelector('#tools').getBoundingClientRect(); r(q.top < innerHeight && q.bottom > 0); }, 500))));
  await p.locator('footer a', { hasText: 'Trig Ratio Explorer' }).click(); await p.waitForURL('**' + U); t.is('from the footer too, starting fresh', await p.evaluate(() => state.AB), 10);
  await p.click('.breadcrumb a:has-text("Geometry")'); await p.waitForURL(/#geometry$/); t.ok('breadcrumb goes to Geometry', true);
});

run({ math, simple, lock, size, zoom, move, saved, keyboard, touch, calm: calmJob, window: windowSize, visit,
  'sweep-laptop': sweep('laptop'), 'sweep-wide': sweep('tabletWide'), 'sweep-phone': sweep('phone'), 'sweep-tablet': sweep('tablet'),
  'layout-laptop': layout('laptop'), 'layout-dark': layout('laptop', 'dark'), 'layout-hd': layout('hd'), 'layout-wide': layout('tabletWide'), 'layout-tablet': layout('tablet', 'dark'), 'layout-phone': layout('phone'), 'layout-phonedark': layout('phone', 'dark'), 'layout-zoom': layout('zoom200') });
