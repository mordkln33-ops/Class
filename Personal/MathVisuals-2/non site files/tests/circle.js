/* Circle Explorer: the math, what is printed, typing, stepping, dragging, the three demonstrations, Hide, Compare, keyboard, touch, layout.
   node circle.js             everything
   node circle.js math,sweep  any part of the names at the bottom
   Every job returns how many checks ran and the ones that failed; "bad": [] means it passed.
   Expected values are worked out here, not taken from the tool. */
const { open, shot, run, VP } = require('./lib');
const U = '/tools/circle-explorer/', PI = Math.PI;

/* the value of something printed: "≈ 6.283", "8π/3", "6/2π", "1,234.5" */
function valueOf(text) {
  const one = (s) => { const m = s.replace(/[,()\s]/g, '').match(/^(\d*\.?\d*)(π?)$/); if (!m || !(m[1] || m[2])) return NaN; return (m[1] ? +m[1] : 1) * (m[2] ? PI : 1); };
  const [n, d] = text.replace('≈', '').trim().split('/');
  return d === undefined ? one(n) : one(n) / one(d);
}
/* "≈ 15.149" may be off by half of its last place; "= 2π" may not be off at all */
const slack = (text) => (/≈/.test(text) ? 0.5001 * 10 ** -((text.split('.')[1] || '').replace(/\D.*/, '').length) : 1e-9);
const agrees = (text, want) => Math.abs(valueOf(text) - want) <= slack(text) + 1e-9 * want;

async function lab(b, o = {}, go) {
  const { page: p, ctx, problems } = await open(b, o.url || U, o);
  const bad = []; let checks = 0;
  const t = {
    p, ctx,
    ok: (what, pass, got) => { checks++; if (!pass) bad.push(what + (got === undefined ? '' : ' → ' + JSON.stringify(got))); },
    is: (what, got, want) => t.ok(what + ', want ' + JSON.stringify(want), JSON.stringify(got) === JSON.stringify(want), got),
    near: (what, got, want, d = 1e-9) => t.ok(what + ', want ' + want, Math.abs(got - want) <= d, got),
    rest: () => p.waitForFunction(() => motion === 0),
    click: async (s) => { await p.click(s); await t.rest(); },
    press: async (s, k) => { await p.press(s, k); await t.rest(); },
    type: async (box, v) => { await p.fill(box, String(v)); await p.press(box, 'Enter'); await t.rest(); },
    step: async (v) => { await p.selectOption('#stepBox', v); },
    now: () => p.evaluate(() => ({ r: state.r, th: theta(state.t), deg: degOf(state.t), a: state.t.a, b: state.t.b, demo: state.demo, tab: state.tab, undos: past.length })),
    /* words read the way a person does: a fraction is "a/b", a box is its number */
    read: (s) => p.evaluate((s) => [...document.querySelectorAll(s)].filter((e) => e.getClientRects().length).map((e) => { const c = e.cloneNode(true); c.querySelectorAll('.stacked').forEach((f) => { f.textContent = f.children[0].textContent + '/' + f.children[1].textContent; }); c.querySelectorAll('[hidden]').forEach((x) => x.remove()); return c.textContent.replace(/\s+/g, ' ').trim(); }), s),
    one: async (s) => (await t.read(s))[0],
    angle: async () => (await t.one('#reading')).replace(/\s+/g, ' '),
    labels: () => p.evaluate(() => [...svg.querySelectorAll('.lbl')].map((g) => { let out = ''; const k = [...g.children]; for (let i = 0; i < k.length; i++) { if (k[i].classList.contains('small')) { out += k[i].textContent + '/' + k[i + 1].textContent; i++; } else if (k[i].tagName === 'text') out += k[i].textContent; } return out.replace(/\s+/g, ' ').trim(); })),
    say: () => p.evaluate(() => [knob.getAttribute('aria-valuetext'), svg.getAttribute('aria-label'), liveEl.textContent]),
    /* the middle of the circle and its radius, in the window */
    circle: () => p.evaluate(() => { const r = svg.getBoundingClientRect(), c = camera(state); return { x: r.left + c.cx, y: r.top + c.cy, R: c.u * state.r }; }),
    spot: async (deg, k = 1) => { const c = await t.circle(); return [c.x + c.R * k * Math.cos(deg * PI / 180), c.y - c.R * k * Math.sin(deg * PI / 180)]; },
    /* drag the dot through these angles, one degree or so at a time */
    turn: async (...stops) => { const n = await t.now(); await p.mouse.move(...await t.spot(n.deg)); await p.mouse.down(); await t.along(n.deg, ...stops); return async () => { await p.mouse.up(); await t.rest(); }; },
    along: async (from, ...stops) => { for (const to of stops) { const steps = Math.max(1, Math.ceil(Math.abs(to - from) / 12)); for (let i = 1; i <= steps; i++) await p.mouse.move(...await t.spot(from + (to - from) * i / steps)); from = to; } },
    drag: async (...stops) => (await t.turn(...stops))(),
    demo: async (name) => { await p.click('#whyBtn'); await t.click(`[data-demo=${name}]`); },
    do: (what) => t.click(`[data-do="${what}"]`),
    set: (st) => p.evaluate((st) => { stopMotion(); Object.assign(state, fresh(), st); settle(state); render(); }, st),
  };
  await go(t);
  t.ok('no script problems', !problems.length, problems);
  await ctx.close();
  return { checks, bad };
}
const job = (o, go) => (b) => lab(b, o, go);

/* --- the numbers, against ones worked out here --- */
const math = job({}, async (t) => {
  const { p } = t;
  t.is('opening angle', await t.angle(), '90° = π/2 rad = 1/4 turn');
  t.is('opening arc', await t.one('#arcEq'), '1/4 × 8π = 2π units'); t.is('opening sector', await t.one('#areaEq'), '1/4 × 16π = 4π square units');
  t.is('whole formulas', await t.read('.whole'), ['C = 2πr = πd', 'A = πr²']);
  t.is('on the drawing', (await t.labels()).sort(), ['90°', 'Arc', 'Sector', 'r = 4'].sort());
  /* the table in the brief: radius, how the sweep is typed, box, arc and sector as printed, and their values */
  for (const [r, box, typed, arc, area, s, A] of [[4, '#degBox', '0', '0', '0', 0, 0], [4, '#radBox', '1', '4', '8', 4, 8], [4, '#degBox', '90', '2π', '4π', 2 * PI, 4 * PI], [8, '#degBox', '90', '4π', '16π', 4 * PI, 16 * PI], [6, '#degBox', '120', '4π', '12π', 4 * PI, 12 * PI], [4, '#radBox', '3π/2', '6π', '12π', 6 * PI, 12 * PI], [4, '#radBox', '6', '24', '48', 24, 48], [4, '#degBox', '360', '8π', '16π', 8 * PI, 16 * PI]]) {
    await t.type('#sizeBox', r); await t.type(box, typed); const what = `r = ${r}, ${typed}`;
    t.ok(what + ' arc', (await t.one('#arcEq')).endsWith(`= ${arc} units`), await t.one('#arcEq')); t.ok(what + ' sector', (await t.one('#areaEq')).endsWith(`= ${area} square units`), await t.one('#areaEq'));
    const m = await p.evaluate(() => { const m = measure(state.r, state.t); return [m.arc.v, m.area.v]; }); t.near(what + ' s', m[0], s); t.near(what + ' A', m[1], A);
  }
  /* six radians and the rest make the whole circle; the three parts are always the same part */
  const r1 = await p.evaluate(() => [0.5, 1, 2.5, 4, 7.25, 8, 33, 100].map((r) => { const six = measure(r, radians(6)), all = measure(r, FULL); return [r, six.arc.v, six.area.v, all.arc.v, all.area.v]; }));
  for (const [r, s6, a6, s, a] of r1) { const rest = 2 * PI - 6; t.near('six and the rest, arc ' + r, s6 + r * rest, 2 * PI * r, 1e-9 * r); t.near('six and the rest, area ' + r, a6 + r * r * rest / 2, PI * r * r, 1e-9 * r * r); t.near('C ' + r, s, 2 * PI * r, 1e-9 * r); t.near('A ' + r, a, PI * r * r, 1e-9 * r * r); }
  const parts = await p.evaluate(() => { const out = []; for (const r of [0.5, 1, 3, 6.4, 8, 55]) for (const t of [...Array(25).keys()].map((i) => degrees(i * 15)).concat([1, 2, 2.5, 3.3, 6].map(radians), [degrees(0.1), degrees(217), degrees(359.9)])) { const m = measure(r, t); out.push([r, m.th, m.arc.v, m.area.v]); } return out; });
  t.is('s/C = A/πr² = θ/2π', parts.filter(([r, th, s, a]) => Math.abs(s / (2 * PI * r) - th / (2 * PI)) > 1e-12 || Math.abs(a / (PI * r * r) - th / (2 * PI)) > 1e-12), []);
  t.ok('how many', parts.length === 198, parts.length);
});

/* --- every number that is printed is true, and "=" is only for exact ones --- */
const printed = job({}, async (t) => {
  const { p } = t;
  const rows = await p.evaluate(() => {
    const text = (q) => (q.s === '≈' ? '≈ ' : '') + q.M.map((x) => (typeof x === 'string' ? x : x.n + '/' + x.d)).join('');
    const list = []; for (let d = 0; d <= 360; d++) list.push([d, null, degrees(d)]); for (const d of [0.1, 0.5, 22.5, 33.3, 59.999, 89.9, 179.95, 359.5, 359.9, 359.96, 359.999]) list.push([d, null, degrees(d)]);
    for (const v of [0.001, 0.283, 0.5, 1, 1.5, 2, 3, 3.1416, 4, 5, 6, 6.28, 6.2831]) list.push([null, v, radians(v)]); list.push(['mix', null, stepped(degrees(47), 'rad', 1)], ['mix2', null, stepped(degrees(359), 'rad', -1)]);
    return list.flatMap(([d, v, t]) => [1, 4, 6, 7.25, 12.5, 100].map((r) => { const m = measure(r, t); return { d, v, r, deg: text(m.deg), rad: text(m.rad), turn: text(m.turn), arc: text(m.arc), area: text(m.area) }; }));
  });
  const wrong = [], odd = [];
  for (const q of rows) {
    const th = q.d === 'mix' ? 47 * PI / 180 + 1 : q.d === 'mix2' ? 359 * PI / 180 - 1 : q.d === null ? q.v : q.d * PI / 180;
    for (const [k, want] of [['deg', th * 180 / PI], ['rad', th], ['turn', th / (2 * PI)], ['arc', q.r * th], ['area', q.r * q.r * th / 2]]) if (!agrees(q[k], want)) wrong.push([q.r, q.d, q.v, k, q[k], want]);
    if (th < 2 * PI && /^(≈ )?360(\.0*)?$/.test(q.deg)) odd.push(q); if (th < 2 * PI && /^(≈ )?1(\.0*)?$/.test(q.turn)) odd.push(q); if (th > 0 && Object.values(q).some((x) => typeof x === 'string' && /^(≈ )?0(\.0*)?$/.test(x))) odd.push(q); if (/-|−|NaN|Infinity|undefined/.test(JSON.stringify(q))) odd.push(q);
  }
  t.is('every printed number is true', wrong.slice(0, 5), []); t.is('no 360, 1 or 0 that isn’t one, no minus zero', odd.slice(0, 4), []); t.ok('how many', rows.length > 2300, rows.length);
  /* the standard angles, as in any textbook */
  const std = { 0: '0', 30: 'π/6', 45: 'π/4', 60: 'π/3', 90: 'π/2', 120: '2π/3', 135: '3π/4', 150: '5π/6', 180: 'π', 210: '7π/6', 225: '5π/4', 240: '4π/3', 270: '3π/2', 300: '5π/3', 315: '7π/4', 330: '11π/6', 360: '2π' };
  t.is('standard angles in radians', Object.fromEntries(rows.filter((q) => q.r === 4 && std[q.d]).map((q) => [q.d, q.rad])), std);
  /* 1 radian is never "=" 57.3° */
  await t.type('#radBox', 1); t.is('1 rad', await t.angle(), '57.3° ≈ 1 rad = 1/2π turn'); t.ok('nor in words', /about 57\.3 degrees, 1 radians/.test(await p.evaluate(() => describe(measure(state.r, state.t)))));
  await t.type('#degBox', 217); t.is('217°', [await t.angle(), await t.one('#arcEq')], ['217° ≈ 3.787 rad ≈ 217/360 turn', '217/360 × 8π ≈ 15.149 units']);
  await t.type('#degBox', 359.999); t.is('almost a turn', await t.angle(), '359.999° ≈ 6.283 rad ≈ 359.999/360 turn');
  t.ok('drawn as an open sweep, not a full one', await p.evaluate(() => !/Z/.test(document.querySelector('.arc').getAttribute('d')) && /^M[\d. ]+L/.test(document.querySelector('.sector').getAttribute('d'))));
  /* the work, on demand */
  await t.type('#degBox', 90); await t.click('.row-name[data-row=arc]'); t.is('arc work', await t.read('#work .line'), ['C = 2πr = 2π × 4 = 8π ≈ 25.133', '1/4 × 8π = 2π units ≈ 6.283']); t.ok('it says so on the circle', (await t.labels()).includes('Arc = 2π'), await t.labels());
  t.is('arc stands out', await p.evaluate(() => [!!document.querySelector('.arc.is-on'), !!document.querySelector('.sector.is-off')]), [true, true]);
  await t.click('.row-name[data-row=area]'); t.is('sector work', await t.read('#work .line'), ['A = πr² = π × 4² = 16π ≈ 50.265', '1/4 × 16π = 4π square units ≈ 12.566']); t.is('one at a time', await p.evaluate(() => [...document.querySelectorAll('.row-name')].map((b) => b.getAttribute('aria-expanded'))), ['false', 'true']);
  await t.click('.row-name[data-row=area]'); t.is('and closes', await t.read('#work .line'), []);
});

/* --- typing --- */
const typing = job({}, async (t) => {
  const { p } = t, th = async () => (await t.now()).th;
  for (const [s, want] of [['π/3', PI / 3], ['pi/2', PI / 2], ['5π/6', 5 * PI / 6], ['5pi/6', 5 * PI / 6], ['PI', PI], ['2π', 2 * PI], [' 3 π / 4 ', 0.75 * PI], ['0.5π', PI / 2], ['1.5pi', 1.5 * PI], ['2*pi/3', 2 * PI / 3], ['(2/3)π', 2 * PI / 3], ['π/7', PI / 7], ['2', 2], ['2.5', 2.5], ['.5', 0.5], ['1/2', 0.5], ['2 rad', 2], ['0', 0], ['6.2831', 6.2831]]) { await t.type('#radBox', s); t.near('radians ' + s, await th(), want, 1e-12); t.ok('no message for ' + s, await p.isHidden('#angleNote')); }
  await t.type('#radBox', 'π/7'); t.is('π/7 stays as typed', await t.angle(), '25.7° ≈ π/7 rad = 1/14 turn'); t.is('and its arc', await t.one('#arcEq'), '1/14 × 8π = 4π/7 units');
  await t.type('#radBox', '1'); const before = await t.now();
  for (const s of ['', 'abc', 'π/0', '1/0', '7', '3π', '-1', '−1', 'π+1', '2^3', 'π/', '/2', '1/3', 'alert(1)', 'e', '1e1', 'ππ', '1..2', '2.12345', '<b>1</b>', 'π/π']) { await p.fill('#radBox', s); t.near(`"${s}" changes nothing while typing`, await th(), 1); await p.press('#radBox', 'Enter'); t.near(`"${s}" is refused`, await th(), 1); t.ok(`"${s}" gets a message`, await p.isVisible('#angleNote') && (await t.one('#angleNote')).length < 60, await t.one('#angleNote')); }
  await p.press('#radBox', 'Escape'); t.is('Escape brings the number back', [await p.inputValue('#radBox'), await p.isHidden('#angleNote')], ['1', true]); t.is('nothing to undo', (await t.now()).undos, before.undos);
  for (const [s, want] of [['60', 60], ['22.5°', 22.5], ['0', 0], ['360', 360], ['359.999', 359.999]]) { await t.type('#degBox', s); t.near('degrees ' + s, (await t.now()).deg, want); }
  for (const s of ['361', '-5', '400', 'ninety', '90 90', '1.2345', '']) { await t.type('#degBox', s); t.near(`degrees "${s}" refused`, (await t.now()).deg, 359.999); }
  for (const [s, want] of [['2.5', 2.5], ['8', 8], ['0.5', 0.5], ['100', 100], ['.75', 0.75]]) { await t.type('#sizeBox', s); t.is('radius ' + s, (await t.now()).r, want); }
  for (const s of ['0', '-3', '101', 'x', '1.234', '0.4', '']) { await t.type('#sizeBox', s); t.is(`radius "${s}" refused`, (await t.now()).r, 0.75); t.ok('with a message', await p.isVisible('#sizeNote')); }
  /* a rounded number is never read back */
  await t.click('#resetBtn'); await t.type('#radBox', '1'); const u = await t.now(); await p.click('#degBox'); await p.press('#degBox', 'Enter'); await p.click('h1'); const v = await t.now(); t.is('looking at 57.3 doesn’t make it 57.3', [v.a, v.b, v.undos], [u.a, u.b, u.undos]);
  /* a bad number, then away from the box: the last good one returns, the message goes with the next press */
  await p.fill('#degBox', '999'); await p.click('h1'); t.is('leaving', [await p.inputValue('#degBox'), await p.isVisible('#angleNote')], ['57.3', true]); await t.click('#moreBtn'); t.ok('message gone', await p.isHidden('#angleNote'));
  /* the π key */
  await p.click('#radBox'); t.ok('π key is there', await p.isVisible('#piKeys')); await p.fill('#radBox', ''); await p.keyboard.type('5'); await p.click('#piKeys [data-type="π"]'); await p.click('#piKeys [data-type="/"]'); await p.keyboard.type('6'); t.is('typed with keys', await p.inputValue('#radBox'), '5π/6'); await p.click('#piKeys [data-set]'); await t.rest(); t.near('set', await th(), 5 * PI / 6, 1e-12); t.ok('and it is gone', await p.isHidden('#piKeys'));
  t.is('150°', await t.angle(), '150° = 5π/6 rad = 5/12 turn');
});

/* a visitor who asked for less motion: nothing moves in between, so many presses take no time */
const CALM = { init: () => { const m = window.matchMedia.bind(window); window.matchMedia = (q) => (/reduced-motion/.test(q) ? { matches: true, addEventListener() {} } : m(q)); } };

/* --- one press at a time --- */
const steps = job(CALM, async (t) => {
  const { p } = t, STD = [0, 30, 45, 60, 90, 120, 135, 150, 180, 210, 225, 240, 270, 300, 315, 330, 360], deg = async () => (await t.now()).deg;
  const y = await t.angle(), n0 = (await t.now()).undos; for (const s of ['deg', 'rad', 'p6', 'p4', 'p2', 'std']) { await t.step(s); t.is('the step alone moves nothing: ' + s, await t.angle(), y); } t.is('step choices', await p.evaluate(() => [...stepBox.options].map((o) => o.text)), ['Standard angles', '1°', '1 rad', 'π/6', 'π/4', 'π/2']); t.ok('counted', (await t.now()).undos >= n0);
  await t.click('#emptyBtn'); const up = [await deg()]; while (up.length < 30 && await p.getAttribute('#moreBtn', 'aria-disabled') !== 'true') { await t.click('#moreBtn'); up.push(Math.round(await deg() * 1e9) / 1e9); } t.is('standard angles going up', up, STD);
  const down = [await deg()]; while (down.length < 30 && await p.getAttribute('#lessBtn', 'aria-disabled') !== 'true') { await t.click('#lessBtn'); down.push(Math.round(await deg() * 1e9) / 1e9); } t.is('and down', down, STD.slice().reverse());
  await t.type('#degBox', 45); await t.click('#moreBtn'); t.near('45 → 60', await deg(), 60); await t.type('#degBox', 47); await t.click('#lessBtn'); t.near('47 → 45', await deg(), 45); await t.type('#degBox', 47); await t.click('#moreBtn'); t.near('47 → 60', await deg(), 60);
  await t.type('#radBox', 'π/6'); await t.click('#moreBtn'); t.ok('π/6 → π/4', / = π\/4 rad/.test(await t.angle()), await t.angle()); await t.click('#moreBtn'); t.ok('→ π/3', / = π\/3 rad/.test(await t.angle()));
  await t.step('p6'); await t.type('#degBox', 45); await t.click('#moreBtn'); t.near('45 → 75 with π/6', await deg(), 75); t.is('written', await t.angle(), '75° = 5π/12 rad = 5/24 turn');
  await t.click('#emptyBtn'); for (let i = 0; i < 12; i++) await t.click('#moreBtn'); let q = await t.now(); t.is('12 × π/6 is one turn, exactly', [q.a, q.b, await p.evaluate(() => isFull(state.t))], [[2, 1], [0, 1], true]); t.is('+ is off', await p.getAttribute('#moreBtn', 'aria-disabled'), 'true'); await p.click('#moreBtn', { force: true }); t.is('and stays there', (await t.now()).undos, q.undos);
  for (const [s, k] of [['p4', 8], ['p2', 4]]) { await t.step(s); await t.click('#emptyBtn'); for (let i = 0; i < k; i++) await t.click('#moreBtn'); t.ok(`${k} × ${s} is one turn`, await p.evaluate(() => isFull(state.t))); }
  await t.step('rad'); await t.click('#emptyBtn'); for (let i = 1; i <= 6; i++) { await t.click('#moreBtn'); t.is(i + ' rad, exactly', (await t.now()).b, [i, 1]); } await t.click('#moreBtn'); t.is('a seventh stops at one turn', await t.angle(), '360° = 2π rad = 1 turn');
  await t.click('#lessBtn'); t.near('2π − 1', (await t.now()).th, 2 * PI - 1, 1e-12); await t.type('#degBox', 90); await t.click('#moreBtn'); await t.click('#lessBtn'); q = await t.now(); t.is('+ 1 rad − 1 rad', [q.a, q.b], [[1, 2], [0, 1]]);
  await t.step('deg'); await t.type('#degBox', 359); await t.click('#moreBtn'); t.is('359 + 1', await t.angle(), '360° = 2π rad = 1 turn'); await t.type('#degBox', 0.5); await t.click('#lessBtn'); t.is('stops at 0', await t.angle(), '0° = 0 rad = 0 turn'); t.is('− is off', await p.getAttribute('#lessBtn', 'aria-disabled'), 'true');
  /* 0 and one turn: the same place for the dot, two different pictures */
  const pic = () => p.evaluate(() => [knob.style.transform, !!document.querySelector('.arc'), !!document.querySelector('.sector'), svg.querySelectorAll('.radius').length]); const zero = await pic(); await t.click('#fullBtn'); const full = await pic();
  t.is('same place', zero[0], full[0]); t.is('nothing filled at 0', zero.slice(1), [false, false, 1]); t.is('all of it at 360', full.slice(1), [true, true, 1]); t.is('Full turn is off', await p.getAttribute('#fullBtn', 'aria-disabled'), 'true');
  const box = await p.evaluate(() => { const b = document.querySelector('.arc').getBBox(), c = camera(state); return [b.width, b.height].map((x) => x / (2 * c.u * state.r)); }); t.near('the arc goes all the way round', Math.min(...box), 1, 0.001);
  await t.type('#degBox', 270); t.near('270° is the longer arc', await p.evaluate(() => document.querySelector('.arc').getTotalLength() / (camera(state).u * state.r)), 1.5 * PI, 0.002);
  /* radius */
  await t.click('#unitBtn'); t.is('a small circle is drawn closer, and it says so', await t.one('#scale'), 'Zoomed in: 1 square = 1 unit'); await t.click('#resetBtn'); for (const r of [5, 6, 7, 8, 9]) { await t.click('#biggerBtn'); q = await t.now(); t.is('r + 1, angle fixed', [q.r, q.a], [r, [1, 2]]); } await t.click('#unitBtn'); t.is('r = 1', [(await t.now()).r, await t.one('#arcEq'), await t.one('#areaEq'), await p.getAttribute('#smallerBtn', 'aria-disabled')], [1, '1/4 × 2π = π/2 units', '1/4 × π = π/4 square units', 'true']);
  const size = async (r) => { await t.type('#sizeBox', r); return (await t.circle()).R; }; const r1 = await size(1), r1to2 = await size(2) / r1; t.near('1 to 2 is twice as long', r1to2, 2); const [r8, r4, r2] = [await size(8), await size(4), await size(2)]; t.near('twice the radius is drawn twice as long', r4 / r2, 2); t.near('again', r8 / r4, 2);
  await p.fill('#slider', '6.5'); await t.rest(); t.is('slider', [(await t.now()).r, await p.inputValue('#sizeBox')], [6.5, '6.5']);
});

/* --- the dot --- */
const dragging = job({}, async (t) => {
  const { p } = t, deg = async () => (await t.now()).deg;
  await t.drag(100, 118.5); t.near('catches on 120', await deg(), 120); t.is('one Undo', (await t.now()).undos, 1); t.is('radius is still 4', (await t.now()).r, 4); await t.drag(127.2); t.near('whole degrees between them', await deg(), 127); await t.click('#undoBtn'); await t.click('#undoBtn'); t.near('undone', await deg(), 90);
  await p.click('#snapToggle'); await t.drag(118.5); t.near('Snap off: tenths', await deg(), 118.5, 0.11); t.near('a multiple of a tenth', (await deg()) * 10 % 1, 0, 1e-6); await p.click('#snapToggle');
  /* across the starting ray, both ways */
  await t.type('#degBox', 300); let end = await t.turn(350, 380, 400); t.near('stops at one turn', await deg(), 360); await t.along(400, 372); t.near('and waits there', await deg(), 360); await t.along(372, 340, 330); t.near('until the pointer comes back', await deg(), 330); await end();
  await t.type('#degBox', 20); end = await t.turn(5, -10, -40); t.near('stops at 0', await deg(), 0); await t.along(-40, 10, 45); t.near('and comes back', await deg(), 45); await end();
  await t.type('#degBox', 0); await t.drag(40, 90); t.near('from 0 the short way', await deg(), 90); await t.type('#degBox', 360); await t.drag(330, 270); t.near('from 360 the other way', await deg(), 270);
  end = await t.turn(200, 100); const [x, y] = await t.spot(100, 0.3); await p.mouse.move(x, y); t.near('a pointer off the rim still counts', await deg(), 100, 2); await end();
  /* one move that jumps, and one that the system takes away */
  await t.type('#degBox', 90); await p.mouse.move(...await t.spot(90)); await p.mouse.down(); await p.mouse.move(...await t.spot(200)); t.near('a jump goes the short way', await deg(), 200, 1); await p.evaluate(() => knob.dispatchEvent(new PointerEvent('pointercancel', { pointerId: drag.id }))); await p.mouse.move(...await t.spot(300)); t.near('a cancelled drag stops', await deg(), 200, 1); await p.mouse.up(); t.is('and is one Undo', await p.evaluate(() => [drag, gesture]), [null, null]);
  /* everything keeps up while the dot moves */
  await t.type('#degBox', 90); end = await t.turn(142); t.is('live numbers', [await t.angle(), await t.one('#arcEq'), await t.one('#areaEq')], ['142° ≈ 2.478 rad ≈ 142/360 turn', '142/360 × 8π ≈ 9.913 units', '142/360 × 16π ≈ 19.827 square units']); t.ok('live drawing', (await t.labels()).includes('142°')); await end();
  t.ok('the first cue is gone', await p.isHidden('#cue')); await p.mouse.move(...await t.spot(142)); await p.mouse.down(); await p.mouse.up(); t.near('a press alone moves nothing', await deg(), 142);
});

/* --- Wrap the radius --- */
const wrap = job({}, async (t) => {
  const { p } = t; await t.type('#degBox', 60); await t.type('#sizeBox', 5); await t.demo('wrap'); let q = await t.now(); t.is('starts with a straight radius, same size', [q.demo, q.tab, q.th, q.r], ['wrap', 0, 0, 5]);
  const long = () => p.evaluate(() => [...svg.querySelectorAll('.copy')].map((e) => e.getTotalLength() / (camera(state).u * state.r)));
  for (const v of [0, 0.2, 0.4, 0.7, 0.95]) { await p.fill('[data-scrub=bend]', String(v)); await t.rest(); const l = await long(); t.ok(`bent ${v}: both are one radius long`, l.length === 2 && l.every((x) => Math.abs(x - 1) < 0.003), l); }
  await t.do('straight').catch(() => {}); await p.fill('[data-scrub=bend]', '0'); await t.rest(); await t.do('bend'); t.near('1 radian', (await t.now()).th, 1); const l = await long(); t.ok('on the rim it is still one radius', l.every((x) => Math.abs(x - 1) < 0.003), l); t.ok('≈, not =', (await t.one('.demo-body')).includes('1 rad ≈ 57.3°')); t.ok('same length, said twice', (await t.read('.demo-body .line')).filter((s) => /5 units/.test(s)).length === 2); t.is('two labels', (await t.labels()).filter((s) => s === 'r = 5').length, 2);
  /* build a turn */
  await t.do('tab:1'); for (let i = 2; i <= 6; i++) { await t.do('plus'); t.is(i + ' rad', (await t.now()).b, [i, 1]); t.is(i + ' marks', await p.evaluate(() => [svg.querySelectorAll('.mark').length, svg.querySelectorAll('.piece').length]), [i, i]); }
  t.ok('will one more fit?', (await t.one('.demo-body')).includes('Will one more fit?')); t.ok('the gap shows', await p.evaluate(() => Math.abs(document.querySelector('.gap').getTotalLength() / (camera(state).u * state.r) - (2 * Math.PI - 6)) < 0.003)); t.is('no +1 rad now', await p.evaluate(() => !!document.querySelector('[data-do=plus]')), false);
  await t.do('finish'); t.ok('a whole turn', await p.evaluate(() => isFull(state.t))); t.ok('the last piece', (await t.labels()).some((s) => s.includes('2π − 6') && s.includes('≈ 0.283 rad')), await t.labels()); t.is('seven pieces, six marks', await p.evaluate(() => [svg.querySelectorAll('.piece').length, svg.querySelectorAll('.mark').length]), [7, 6]);
  await t.do('unfinish'); t.is('its own Undo goes to 6 rad', (await t.now()).b, [6, 1]); await t.do('finish'); await t.do('minus'); t.near('−1 rad always takes one', (await t.now()).th, 2 * PI - 1, 1e-12); await t.do('zero'); t.is('−1 rad is off at 0', await p.getAttribute('[data-do=minus]', 'aria-disabled'), 'true');
  /* unroll */
  await t.do('tab:2'); await t.do('unroll'); t.ok('C/r = 2π, C = 2πr', /C\/r = 2π, so C = 2πr/.test(await t.one('.demo-body')), await t.one('.demo-body')); t.is('seven cells', await p.evaluate(() => svg.querySelectorAll('.cell').length), 7);
  const strip = await p.evaluate(() => { const u = camera(state).u * state.r, w = [...svg.querySelectorAll('.cell')].map((e) => +e.getAttribute('width') / u); return { w, whole: +document.querySelector('.strip').getAttribute('width') / u, x: [...svg.querySelectorAll('.cell')].map((e) => +e.getAttribute('x')) }; }); t.ok('six radii and the rest', strip.w.slice(0, 6).every((w) => Math.abs(w - 1) < 0.001) && Math.abs(strip.w[6] - (2 * PI - 6)) < 0.001, strip.w); t.near('as long as the rim', strip.whole, 2 * PI, 0.001);
  await p.fill('[data-scrub=unroll]', '0.6'); await t.rest(); t.near('its length never changes', await p.evaluate(() => { const c = camera(state); return [...svg.querySelectorAll('.edge')].slice(-7).reduce((s, e) => s + e.getTotalLength(), 0) / (c.u * state.r); }), 2 * PI, 0.01); await t.do('unroll');
  await t.do('pairs'); t.is('three diameters and the rest', await p.evaluate(() => svg.querySelectorAll('.pair').length), 4); t.ok('C = πd', /C = πd/.test(await t.one('.demo-body')));
  /* resize */
  await t.do('tab:3'); const one = (await t.circle()).R / 5; for (const r of [2, 8, 1, 4]) { await t.do('r:' + r); t.near('one scale for every size: ' + r, (await t.circle()).R / r, one, 0.001); t.is('r = ' + r, [(await t.now()).r, await p.evaluate(() => svg.querySelectorAll('.piece').length)], [r, 7]); const s = await t.read('.demo-body .line'); t.ok('1 rad of angle is r of arc', s.some((x) => x === `1 rad of angle → ${r} ${r === 1 ? 'unit' : 'units'} of arc`), s); }
  await t.do('r:1'); t.ok('r = 1', (await t.one('.demo-body')).includes('same number as the angle. The units differ.')); t.ok('not zoomed in', await p.isHidden('#scale'));
  t.ok('a way back', /Back to 60°, r = 5/.test(await t.one('[data-do=back]')), await t.one('[data-do=back]')); await t.do('back'); q = await t.now(); t.is('the earlier circle', [Math.round(q.deg), q.r], [60, 5]); await t.do('close'); t.is('closed', (await t.now()).demo, null); t.is('nothing to go back to', await t.read('[data-do=back]'), []);
  await t.demo('wrap'); await t.do('bend'); await t.do('close'); t.near('closing keeps the angle', (await t.now()).th, 1); t.ok('and still offers the way back', await p.isVisible('#work [data-do=back]')); await t.do('back'); t.near('60 again', (await t.now()).deg, 60);
});

/* --- Convert --- */
const convert = job({}, async (t) => {
  const { p } = t; await t.type('#degBox', 135); await t.type('#sizeBox', 3); await t.demo('convert'); let q = await t.now(); t.is('keeps the angle and the radius', [Math.round(q.deg), q.r], [135, 3]);
  t.is('one shared part', (await t.read('.demo-body .line'))[0], 'D/360 = θ/2π the same part of a turn');
  await t.do('preset:120'); t.is('degrees to radians', (await t.read('.demo-body .line')).slice(1), ['θ = D/360 × 2π = D × π/180', '120° × π rad/180° = 120π/180 rad = 2π/3 rad']); t.is('° cancels, twice', await p.evaluate(() => [...document.querySelectorAll('.answer s')].map((s) => s.textContent)), ['°', '°']);
  await t.do('preset:3pi4'); t.is('radians to degrees', (await t.read('.demo-body .line')).slice(1), ['D = θ/2π × 360 = θ × 180/π', '3π/4 rad × 180°/π rad = 3 × 180°/4 = 135°']); t.is('π and rad cancel, twice', await p.evaluate(() => [...document.querySelectorAll('.answer s')].map((s) => s.textContent).sort()), ['rad', 'rad', 'π', 'π']);
  t.is('landmarks', (await t.labels()).filter((s) => /180|360/.test(s)), ['180° = π rad', '360° = 2π rad']);
  /* the strip and the circle show the same part */
  for (const d of [0, 1, 45, 120, 217, 300, 360]) { await t.type('#degBox', d); const f = await p.evaluate(() => { const c = document.querySelector('.cell'), a = document.querySelector('.arc'), s = +document.querySelector('.strip').getAttribute('width'); return [c ? +c.getAttribute('width') / s : 0, a ? a.getTotalLength() / (2 * Math.PI * camera(state).u * state.r) : 0]; }); t.near(d + '° strip', f[0], d / 360, 0.001); t.near(d + '° rim', f[1], d / 360, 0.002); }
  /* both directions, for every kind of angle: what is printed at the end is true */
  const ends = await p.evaluate(() => { const out = []; for (const dir of ['rad', 'deg']) for (const t of [0, 1, 7, 30, 37.5, 45, 100, 180, 217, 270, 359, 360].map(degrees).concat([1, 2, 2.5, 6].map(radians), [parseRadians('π/7').value, stepped(degrees(47), 'rad', 1)])) { Object.assign(state, { dir, t }); render(); const c = document.querySelector('.answer .line').cloneNode(true); c.querySelectorAll('.stacked').forEach((f) => { f.textContent = f.children[0].textContent + '/' + f.children[1].textContent; }); out.push([dir, theta(t), c.textContent.replace(/\s+/g, ' ').trim()]); } return out; });
  t.is('every conversion ends in the right number', ends.filter(([dir, th, s]) => { const m = s.match(/([=≈]) ([^=≈]+?)( rad|°)$/); return !m || !agrees((m[1] === '≈' ? '≈ ' : '') + m[2], dir === 'rad' ? th : th * 180 / PI); }), []);
  /* the two routes */
  await t.click('#resetBtn'); await t.type('#degBox', 120); await t.type('#sizeBox', 6); await t.demo('convert'); await t.do('tab:1');
  t.is('arc, two ways', await t.read('.route .line'), ['s = D/360 × 2πr', '120/360 × 2π × 6 = 1/3 × 12π = 4π units', 's = θ/2π × 2πr = rθ θ in radians', '6 × 2π/3 = 4π units']); t.is('2π cancels', await p.evaluate(() => [...document.querySelectorAll('.route s')].map((s) => s.textContent)), ['2π', '2π']);
  await t.do('tab:2'); t.is('sector, two ways', await t.read('.route .line'), ['As = D/360 × πr²', '120/360 × π × 6² = 1/3 × 36π = 12π square units', 'As = θ/2π × πr² = ½r²θ θ in radians', '½ × 6² × 2π/3 = 12π square units']); t.is('π cancels', await p.evaluate(() => [...document.querySelectorAll('.route s')].map((s) => s.textContent)), ['π', 'π']);
  await t.type('#radBox', 2); t.is('in radians', (await t.read('.route .line')).at(-1), '½ × 6² × 2 = 36 square units'); t.ok('degrees are rounded there', (await t.read('.route .line'))[1].startsWith('≈ 114.6/360 × π × 6²'), await t.read('.route .line'));
});

/* --- Why area has a half --- */
const half = job({}, async (t) => {
  const { p } = t; await t.type('#degBox', 90); await t.demo('half'); t.near('starts empty', (await t.now()).th, 0); await t.do('plus'); t.ok('a question first', await p.isVisible('[data-do=show]') && (await t.read('.sums .is-new'))[0] === '1 rad??', await t.read('.sums .is-new')); t.is('nothing given away', (await t.labels()).sort(), ['?', '?']);
  await t.do('show'); t.is('1 rad', await t.read('.sums .is-new td'), ['4', '8']); t.is('on the piece', (await t.labels()).sort(), ['4', '8']); await t.do('plus'); await t.do('show'); t.is('2 rad', await t.read('.sums .is-new td'), ['8', '16']); t.is('the new piece stands out, inside and out', await p.evaluate(() => [svg.querySelectorAll('.piece.is-new').length, svg.querySelectorAll('.edge.is-new').length]), [1, 1]);
  for (let i = 3; i <= 6; i++) { await t.do('plus'); await t.do('show'); t.is(i + ' rad', await t.read('.sums .is-new td'), [String(4 * i), String(8 * i)]); } await t.do('finish'); await t.do('show'); t.is('one turn', await t.read('.sums .is-new'), ['2π rad8π16π']); const l = await t.labels(); t.ok('the last piece adds its part of both', l.includes('≈ 1.133') && l.includes('≈ 2.265'), l); t.near('1.133', 4 * (2 * PI - 6), 1.133, 5e-4); t.near('2.265', 8 * (2 * PI - 6), 2.265, 5e-4);
  await t.type('#radBox', 2.5); t.is('a part of a radian', await t.read('.sums .is-new td'), ['10', '20']); t.ok('its piece is half as much', (await t.labels()).includes('2') && (await t.labels()).filter((s) => s === '4').length === 3, await t.labels());
  /* rearrange: every slice keeps its shape, half the arc on each side */
  await t.do('back'); await t.do('tab:1'); t.near('the angle from before', (await t.now()).deg, 90); await t.type('#degBox', 240);
  for (const n of [8, 16, 32, 64]) {
    await t.do('n:' + n); await t.do('cut:1'); t.is(n + ' slices', await p.evaluate(() => svg.querySelectorAll('.slice').length), n); await t.do('cut:2');
    const g = await p.evaluate(() => { const u = camera(state).u * state.r, el = [...svg.querySelectorAll('.slice:not(.is-left)')], L = el.map((e) => e.getTotalLength() / u), box = el.map((e) => e.getBBox()), tips = el.map((e) => e.getAttribute('d').match(/-?[\d.]+/g).slice(0, 2).map(Number)); return { n: el.length, left: svg.querySelectorAll('.slice.is-left').length, min: Math.min(...L), max: Math.max(...L), step: (tips[2][0] - tips[0][0]) / 2 / u, arcs: document.querySelector('.row-arc').getTotalLength() / u, tall: Math.max(...box.map((b) => b.height)) / u, up: tips.filter((q) => Math.abs(q[1] - tips[0][1]) < 0.1).length, W: geo.W, x: [Math.min(...box.map((b) => b.x)), Math.max(...box.map((b) => b.x + b.width))] }; }), th = 240 * PI / 180;
    t.is(n + ': all moved, the circle stays for reference', [g.n, g.left], [n, n]); t.ok(n + ': same shape, two radii and an arc', Math.abs(g.min - 2 - th / n) < 0.01 && Math.abs(g.max - 2 - th / n) < 0.01, [g.min, g.max, 2 + th / n]); t.near(n + ': step r sin(half a slice)', g.step, Math.sin(th / n / 2), 0.002); t.near(n + ': the curved edges are still all of s', g.arcs, th, 0.01); t.is(n + ': half point each way', g.up, n / 2); t.ok(n + ': on the stage', g.x[0] > 0 && g.x[1] < g.W, g.x);
    const s = await t.read('.sums tr'), w = n * 4 * Math.sin(th / n / 2); t.is(n + ': half the arc', s[0], 'Curved edges on top8π/3 ≈ 8.378'); t.ok(n + ': the straight width is less', agrees('≈ ' + s[1].split('≈ ')[1], w) && valueOf(s[1].split('≈ ')[1]) < 8 * PI / 3, [s[1], w]);
  }
  t.is('the formula', (await t.read('.demo-body .line'))[0], 'As = s/2 × r = rθ/2 × r = ½r²θ'); t.is('and its number', (await t.read('.demo-body .line'))[1], '½ × 4² × 4π/3 = 32π/3 square units'); t.is('labels', (await t.labels()).filter((s) => s === 's/2').length, 2); await t.do('cut:0'); t.is('put back', await p.evaluate(() => svg.querySelectorAll('.slice').length), 0);
  await t.do('cut:2'); await t.type('#radBox', 1); t.is('half of 4 is 2, not about 2', (await t.read('.sums tr'))[0], 'Curved edges on top2'); await t.do('cut:0');
  await t.click('#emptyBtn'); t.ok('zero', /0 square units/.test(await t.one('.demo-body')) && /Press \+/.test(await t.one('.demo-body')), await t.one('.demo-body')); t.ok('no odd paths', await p.evaluate(() => ![...svg.querySelectorAll('path')].some((e) => /NaN|Infinity/.test(e.getAttribute('d')))));
  await t.do('tab:2'); const w = await t.read('.demo-body .line'); t.is('one turn', w, ['C = r × 2π = 2πr', '2π × 4 = 8π units', 'A = ½r² × 2π = πr²', 'π × 4² = 16π square units', 'Base C/2 = πr × height r = πr²']); t.is('½ and 2 cancel', await p.evaluate(() => [...document.querySelectorAll('.demo-body s')].map((s) => s.textContent)), ['½', '2']); t.is('base and height on the drawing', (await t.labels()).filter((s) => s === 'C/2 = πr').length, 2);
});

/* --- a hidden answer shows nowhere --- */
const hide = job({}, async (t) => {
  const { p } = t; await t.type('#radBox', '5π/6'); await t.type('#sizeBox', 6);        // 150°, 5/12, arc 5π, sector 15π
  await p.click('#hideBtn'); for (const k of ['deg', 'rad', 'turn', 'arc', 'area']) await p.click(`#hideMenu [value=${k}]`); await p.keyboard.press('Escape'); t.ok('Escape closes the menu', await p.isHidden('#hideMenu')); t.is('hiding isn’t an Undo step', (await t.now()).undos, 2);
  const all = async () => p.evaluate(() => { const tool = document.querySelector('.ce-app').cloneNode(true); tool.querySelectorAll('[hidden]').forEach((e) => e.remove()); tool.querySelectorAll('.stacked').forEach((f) => { f.textContent = f.children[0].textContent + '/' + f.children[1].textContent; }); const labels = [...document.querySelectorAll('.ce-app [aria-label], .ce-app [aria-valuetext]')].filter((e) => e.getClientRects().length).flatMap((e) => [e.getAttribute('aria-label'), e.getAttribute('aria-valuetext'), e.getAttribute('aria-valuenow')]).filter(Boolean); return (tool.textContent + ' | ' + labels.join(' | ')).replace(/\s+/g, ' '); });
  const GIVE = { deg: [/\b150\b/], rad: [/5π\/6/, /5π ?6/, /2\.61/, /5 pi over 6/], turn: [/5\/12/, /0\.41/, /5 over 12/], arc: [/(^|[^\d])5π(?!\/|\d| ?6)/, /15\.7/, /5 pi units/], area: [/15π/, /47\.1/, /15 pi/] };
  const look = async (where, keys) => { await p.waitForTimeout(700); const s = await all(); for (const k of keys) for (const g of GIVE[k]) t.ok(`${where}: ${k} is hidden`, !g.test(s), (s.match(g) || {}).index === undefined ? '' : s.slice(Math.max(0, s.search(g) - 30), s.search(g) + 30)); };
  const every = Object.keys(GIVE); await look('first screen', every); for (const r of ['arc', 'area']) { await p.click(`.row-name[data-row=${r}]`); await look('work ' + r, every); } t.ok('the drawing asks too', (await t.labels()).includes('Sector = ?') || (await t.labels()).some((s) => /= \?/.test(s)), await t.labels()); await p.click('#tickToggle'); await look('ticks', every); await p.click('#tickToggle');
  t.ok('the givens stay', (await t.labels()).includes('r = 6') && (await t.one('#arcEq')).includes('12π'), await t.one('#arcEq'));
  await t.demo('convert'); for (const i of [0, 1, 2]) { await t.do('tab:' + i); await look('convert ' + i, every); if (!i) { await t.do('dir:deg'); await look('convert, the other way', every); } } await t.do('close'); await t.demo('half'); await t.do('back'); await t.do('tab:1'); for (const c of [0, 1, 2]) { await t.do('cut:' + c); await look('rearrange ' + c, every); } await t.do('close');
  await t.click('#pinBtn'); await look('compare', every); await t.do('unpin');
  /* one at a time */
  await p.click('#reading [data-reveal=deg]'); t.ok('press ? to see it', (await t.angle()).startsWith('150°'), await t.angle()); await look('others stay', ['rad', 'turn', 'arc', 'area']); await p.click('#areaEq [data-reveal=area]'); t.ok('the sector', (await t.one('#areaEq')).endsWith('= 15π square units'), await t.one('#areaEq')); await look('arc stays', ['arc', 'rad', 'turn']);
  await t.click('#moreBtn'); t.ok('changing the angle shows nothing', (await t.one('#arcEq')).includes('?'));
  await t.click('#undoBtn'); t.ok('nor does Undo', (await t.one('#arcEq')).includes('?')); await p.waitForTimeout(5200); t.ok('nor does time', (await t.one('#arcEq')).includes('?')); await t.click('#resetBtn'); t.ok('Start over shows everything', !(await t.one('.rows')).includes('?')); await t.click('#undoBtn'); t.ok('and Undo of that hides it again', (await t.one('#arcEq')).includes('?')); await p.click('#hideBtn'); await p.click('#revealAll'); t.ok('Show all', !(await t.one('.rows')).includes('?'));
});

/* --- Compare, Undo, Start over --- */
const compare = job({}, async (t) => {
  const { p } = t, rows = () => t.read('.compare tbody tr'); await t.click('#pinBtn'); t.is('before is now', await rows(), ['Radius44same', 'Angle90°90°same', 'Arc length2π2πsame', 'Sector area4π4πsame']); const R = (await t.circle()).R;
  await t.do('doubleR'); t.is('twice the radius', await rows(), ['Radius48× 2', 'Angle90°90°same', 'Arc length2π4π× 2', 'Sector area4π16π× 4']); t.near('same scale', (await t.circle()).R / R, 2); t.near('the old one keeps its size', await p.evaluate(() => +document.querySelector('.ghost-rim').getAttribute('r')), R, 0.02); t.is('only the old one is dashed', await p.evaluate(() => [...svg.querySelectorAll('*')].filter((e) => getComputedStyle(e).strokeDasharray !== 'none').every((e) => e.classList.contains('ghost'))), true);
  await t.type('#sizeBox', 4); await t.do('doubleT'); t.is('twice the angle', await rows(), ['Radius44same', 'Angle90°180°× 2', 'Arc length2π4π× 2', 'Sector area4π8π× 2']); await t.do('doubleT'); t.is('a full turn', (await rows())[1], 'Angle90°360°× 4'); t.is('no further', await p.getAttribute('[data-do=doubleT]', 'aria-disabled'), 'true');
  await t.type('#radBox', 1); t.is('different kinds of angle', await rows(), ['Radius44same', 'Angle90°1 rad≈ × 0.637', 'Arc length2π4≈ × 0.637', 'Sector area4π8≈ × 0.637']);
  await t.do('unpin'); t.is('cleared', [await p.isVisible('#rows'), await p.evaluate(() => svg.querySelectorAll('.ghost').length)], [true, 0]); await t.type('#sizeBox', 60); await t.click('#pinBtn'); t.is('too big to double', await p.getAttribute('[data-do=doubleR]', 'aria-disabled'), 'true'); await t.click('#pinBtn'); await t.click('#emptyBtn'); await t.click('#pinBtn'); t.is('nothing to double', await p.getAttribute('[data-do=doubleT]', 'aria-disabled'), 'true');
  /* a demonstration and back: the comparison is still there */
  await t.demo('convert'); t.is('hidden meanwhile', await p.isVisible('#compare'), false); await t.do('close'); t.is('still saved', await p.isVisible('#compare'), true);
  await t.click('#resetBtn'); let q = await t.now(); t.is('Start over', [q.r, q.a, q.demo, await p.isVisible('#rows'), await p.inputValue('#stepBox')], [4, [1, 2], null, true, 'std']); await t.click('#undoBtn'); t.is('Undo brings it back', await p.isVisible('#compare'), true);
  for (let i = 0; i < 60 && await p.getAttribute('#undoBtn', 'aria-disabled') !== 'true'; i++) await t.click('#undoBtn'); q = await t.now(); t.is('all the way back', [q.r, q.a, q.undos, await p.isVisible('#rows')], [4, [1, 2], 0, true]);
});

/* --- without a mouse --- */
const keyboard = job({}, async (t) => {
  const { p } = t, deg = async () => (await t.now()).deg; await p.focus('#knob'); await t.press('#knob', 'ArrowRight'); t.near('arrow: next standard angle', await deg(), 120); await t.press('#knob', 'ArrowDown'); t.near('and back', await deg(), 90); await t.press('#knob', 'End'); t.near('End', await deg(), 360); await t.press('#knob', 'Home'); t.near('Home', await deg(), 0); await t.step('deg'); await t.press('#knob', 'ArrowUp'); t.near('1°', await deg(), 1);
  t.is('says', [await p.getAttribute('#knob', 'aria-valuetext'), await p.getAttribute('#knob', 'aria-valuenow')], ['1 degrees', '1']); await p.waitForTimeout(1000); await t.click('#resetBtn');
  /* everything can be reached, has a name and shows where you are */
  await p.evaluate(() => document.querySelector('.site-nav a').focus()); const seen = []; for (let i = 0; i < 60; i++) { await p.keyboard.press('Tab'); const e = await p.evaluate(() => { const a = document.activeElement; if (!a.closest('.ce-app')) return a.closest('#about-tool') ? 'end' : null; const box = a.matches('.names input') ? a.parentNode : a, s = getComputedStyle(box); return { id: a.id || a.dataset.row || a.className, ring: s.outlineStyle === 'solid' && parseFloat(s.outlineWidth) >= 3, name: !!(a.getAttribute('aria-label') || a.textContent.trim() || (a.labels && a.labels.length)) }; }); if (e === 'end') break; if (e) seen.push(e); }
  for (const id of ['whyBtn', 'snapToggle', 'tickToggle', 'hideBtn', 'pinBtn', 'helpBtn', 'undoBtn', 'resetBtn', 'knob', 'degBox', 'radBox', 'stepBox', 'moreBtn', 'lessBtn', 'emptyBtn', 'fullBtn', 'sizeBox', 'slider', 'unitBtn', 'arc', 'area']) t.ok('Tab reaches ' + id, seen.some((e) => e.id === id), seen.map((e) => e.id).join(' ')); t.is('each has a ring and a name', seen.filter((e) => !e.ring || !e.name), []);
  /* a demonstration from the keyboard */
  await p.focus('#whyBtn'); await p.keyboard.press('Enter'); t.is('menu takes the focus', await p.evaluate(() => document.activeElement.dataset.demo), 'wrap'); await p.keyboard.press('Escape'); t.is('Escape gives it back', await p.evaluate(() => document.activeElement.id), 'whyBtn'); await p.keyboard.press('Enter'); await p.keyboard.press('Tab'); await p.keyboard.press('Tab'); await p.keyboard.press('Enter'); await t.rest(); t.is('opened', [(await t.now()).demo, await p.evaluate(() => document.activeElement.id)], ['half', 'demoTitle']);
  await p.focus('[data-do=plus]'); await p.keyboard.press('Enter'); await t.rest(); t.is('focus stays in place through question and answer', await p.evaluate(() => document.activeElement.dataset.do), 'show'); await p.keyboard.press('Enter'); await t.rest(); await p.keyboard.press('Enter'); await t.rest(); t.near('two radians by pressing Enter', (await t.now()).th, 2); await p.focus('[data-do=close]'); await p.keyboard.press('Enter'); await t.rest(); t.is('closing goes back to Show why', await p.evaluate(() => document.activeElement.id), 'whyBtn');
  /* one short message, when things have settled */
  await t.click('#resetBtn'); await p.waitForTimeout(900); await p.evaluate(() => { window.said = []; new MutationObserver(() => said.push(liveEl.textContent)).observe(liveEl, { childList: true, characterData: true, subtree: true }); }); await t.drag(120, 180, 270); await p.waitForTimeout(900); t.is('one message for a whole drag', await p.evaluate(() => said), ['Radius 4. Sweep 270 degrees, 3 pi over 2 radians, 3 over 4 of a turn. Arc length 6 pi units. Sector area 12 pi square units.']);
  await p.click('#helpBtn'); t.ok('help', await p.isVisible('#helpDialog')); await p.keyboard.press('Escape'); t.ok('closes', await p.isHidden('#helpDialog'));
});

/* --- a finger (simulated) --- */
const touch = job({ vp: 'phone' }, async (t) => {
  const { p, ctx } = t, cdp = await ctx.newCDPSession(p), send = (type, q) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: q ? [{ x: q[0], y: q[1] }] : [] });
  const swipe = async (from, ...to) => { await send('touchStart', await t.spot(from)); for (const d of to) { for (let i = 1; i <= 8; i++) await send('touchMove', await t.spot(from + (d - from) * i / 8)); from = d; } await send('touchEnd'); await t.rest(); };
  await p.locator('#stage').scrollIntoViewIfNeeded(); const y = await p.evaluate(() => scrollY); await swipe(90, 180, 271); t.near('dragged with a finger', (await t.now()).deg, 270); t.is('the page stays still', await p.evaluate(() => scrollY), y); await swipe(270, 350, 390); t.near('stops at one turn', (await t.now()).deg, 360);
  await p.waitForTimeout(600);  // a browser ignores a tap right after a swipe
  await p.tap('#lessBtn'); await p.waitForTimeout(150); await t.rest(); t.near('tap −', (await t.now()).deg, 330); await p.tap('#whyBtn'); await p.tap('[data-demo=wrap]'); await t.rest(); await p.waitForTimeout(400); t.ok('the demonstration and the circle are both in view', await p.evaluate(() => { const a = document.querySelector('[data-do=bend]').getBoundingClientRect(), b = stage.getBoundingClientRect(); return a.top > 0 && a.bottom < innerHeight && b.bottom > 200 && a.top >= b.bottom; }), await p.evaluate(() => [document.querySelector('[data-do=bend]').getBoundingClientRect().top, stage.getBoundingClientRect().bottom])); await p.tap('[data-do=bend]'); await t.rest(); t.near('1 rad', (await t.now()).th, 1);
  /* the π key while typing */
  await p.tap('#radBox'); await p.fill('#radBox', ''); await p.tap('#piKeys [data-type="π"]'); await p.tap('#piKeys [data-type="/"]'); await p.keyboard.type('3'); const k = await p.evaluate(() => [...document.querySelectorAll('#piKeys button')].map((b) => b.getBoundingClientRect()).every((b) => b.width >= 44 && b.height >= 44 && b.left >= 0 && b.right <= innerWidth)); t.ok('keys are large and on the screen', k); await p.tap('#piKeys [data-set]'); await t.rest(); t.near('π/3', (await t.now()).th, PI / 3, 1e-12);
});

/* --- less motion: no in-between pictures --- */
const calmJob = job(CALM, async (t) => {
  const { p } = t; for (const s of ['#moreBtn', '#biggerBtn', '#fullBtn']) { await p.click(s); t.is('at once: ' + s, await p.evaluate(() => [motion, ui.at]), [0, null]); } await p.click('#whyBtn'); await p.click('[data-demo=wrap]'); await p.click('[data-do=bend]'); t.is('the bend too', await p.evaluate(() => [motion, state.bend, document.querySelectorAll('.copy').length]), [0, 1, 2]);
});

/* --- the window changes size --- */
const windowSize = job({}, async (t) => { const { p } = t; await t.type('#degBox', 200); const n = (await t.now()).undos; for (const [w, h] of [[1024, 768], [390, 844], [1920, 1080], [1366, 768]]) { await p.setViewportSize({ width: w, height: h }); await p.waitForFunction(() => geo.W === stage.clientWidth && geo.H === stage.clientHeight); const [x, y] = await t.spot(200), k = await p.evaluate(() => { const r = knob.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; }); t.ok(`${w}×${h}: the dot is on the rim`, Math.hypot(x - k[0], y - k[1]) < 1, [x, y, k]); } t.is('no extra Undo', (await t.now()).undos, n); });

/* --- other screens: the buttons stay on one line and nothing in the panel needs scrolling --- */
const screens = job({}, async (t) => {
  const { p } = t; for (const [w, h] of [[1280, 720], [1152, 720], [1280, 800], [1440, 900], [1536, 730], [2560, 1080], [3840, 2160]]) {
    await p.setViewportSize({ width: w, height: h }); await p.waitForFunction(() => geo.W === stage.clientWidth && geo.H === stage.clientHeight); await p.waitForTimeout(150);
    t.is(`${w}×${h}`, await p.evaluate(() => { const panel = document.querySelector('.ce-panel'), out = [], a = degrees(150), back = { r: 4, t: degrees(90) }; const see = (name, st) => { Object.assign(state, fresh(), st); settle(state); render(); if (panel.scrollHeight - panel.clientHeight > 1 || panel.scrollWidth > panel.clientWidth) out.push([name, panel.scrollHeight - panel.clientHeight]); };
      see('first', { t: a }); see('arc', { t: a, row: 'arc' }); see('sector', { t: a, r: 5.5, row: 'area' }); see('compare', { t: a, pin: { r: 3, t: degrees(200), hide: [] } }); see('bend', { demo: 'wrap', t: radians(1), bend: 1, back }); see('build', { demo: 'wrap', tab: 1, t: radians(6), back }); see('unroll', { demo: 'wrap', tab: 2, t: FULL, unroll: 1, pairs: true, back }); see('resize', { demo: 'wrap', tab: 3, t: FULL, r: 1, back }); [0, 1, 2].forEach((tab) => see('convert ' + tab, { demo: 'convert', tab, t: a, back })); see('by radians', { demo: 'half', tab: 0, t: FULL, back }); see('rearrange', { demo: 'half', tab: 1, cut: 2, t: a, back }); see('full turn', { demo: 'half', tab: 2, cut: 2, t: FULL, back });
      if (document.querySelector('.ce-bar').clientHeight > 1.7 * undoBtn.offsetHeight) out.push('the bar takes two lines'); return out; }), []);
  }
});

/* --- every setting: words off each other, inside the stage; nothing cut off in the panel --- */
const sweep = (vp) => job({ vp }, async (t) => {
  const r = await t.p.evaluate(() => {
    const out = { states: 0, clash: {}, edge: {}, panel: {} }, note = (box, key, st, px) => { if (!box[key] || box[key].px < px) box[key] = { px: +px.toFixed(1), st }; }, panel = document.querySelector('.ce-panel'), wide = innerWidth > 950;
    const check = (st, ticks = false) => {
      Object.assign(state, fresh(), st); settle(state); ui.at = null; ui.ticks = ticks; ui.cue = false; render(); out.states++;
      const tag = JSON.stringify([degOf(state.t).toFixed(1), { ...st, t: undefined }, ticks]), z = svg.getBoundingClientRect(), words = [...svg.querySelectorAll('.lbl')].map((g) => { const b = g.getBoundingClientRect(), k = 0.14 * b.height; return { name: g.textContent.slice(0, 12).replace(/[\d.]+/g, '#'), l: b.left - z.left, r: b.right - z.left, t: b.top - z.top + k, b: b.bottom - z.top - k }; });
      const e = at(camera(state), state.r * camera(state).u, theta(state.t)), q = 0.42 * geo.fs; words.push({ name: 'dot', l: e.x - q, r: e.x + q, t: e.y - q, b: e.y + q });
      words.forEach((a, i) => { const o = Math.max(-a.l, -a.t, a.r - geo.W, a.b - geo.H); if (o > 1.5) note(out.edge, a.name, tag, o); words.slice(i + 1).forEach((b) => { const d = Math.min(a.r - b.l, b.r - a.l, a.b - b.t, b.b - a.t); if (d > 3) note(out.clash, a.name + ' / ' + b.name, tag, d); }); });
      const w = panel.scrollWidth - panel.clientWidth; if (w > 0) note(out.panel, 'sideways', tag, w); if (wide && panel.scrollHeight - panel.clientHeight > 1) note(out.panel, 'down', tag, panel.scrollHeight - panel.clientHeight);
      const R = panel.getBoundingClientRect(); panel.querySelectorAll('.eq, .line, .reading, table, .acts, .demo-head, .seg').forEach((l) => { if (!l.offsetWidth) return; [...l.children].forEach((c) => { const x = c.getBoundingClientRect(); if (x.right > R.right + 1) note(out.panel, 'cut off: ' + (l.className || l.tagName), tag, x.right - R.right); }); });
    };
    const angles = STANDARD.concat([1, 3, 8, 15, 20, 75, 105, 165, 195, 217, 255, 285, 345, 352, 357, 359]).map(degrees).concat([1, 2, 3, 4, 5, 6].map(radians), [degrees(0.1), degrees(359.9), parseRadians('11π/12').value]);
    for (const r of [1, 2, 4, 5.5, 8, 12.5, 100]) for (const t of angles) { check({ r, t }); check({ r, t, row: 'arc' }, true); check({ r, t, row: 'area' }); }
    for (const r of [2, 4, 8, 37]) for (const t of angles) for (const pin of [{ r: 4, t: degrees(90), hide: [] }, { r: 3, t: degrees(200), hide: [] }]) check({ r, t, pin });
    for (const r of [1, 2, 4, 8, 12.5]) for (const t of angles) { for (const tab of [1, 3]) check({ r, t, demo: 'wrap', tab }); check({ r, t, demo: 'wrap', tab: 2, unroll: 1, pairs: true }); for (const tab of [0, 1, 2]) check({ r, t, demo: 'convert', tab, dir: tab ? 'deg' : 'rad', back: { r: 4, t: degrees(90) } }); check({ r, t, demo: 'convert', dir: 'deg' }); check({ r, t, demo: 'half', tab: 0, back: { r: 4, t: degrees(90) } }); for (const [cut, slices] of [[0, 8], [1, 16], [2, 8], [2, 64]]) check({ r, t, demo: 'half', tab: 1, cut, slices }); }
    for (const r of [1, 2, 4, 8, 12.5]) { for (const bend of [0, 1]) check({ r, t: bend ? radians(1) : NONE, bend, demo: 'wrap', tab: 0 }); check({ r, t: FULL, demo: 'half', tab: 2, cut: 2 }); check({ r, t: FULL, demo: 'half', tab: 0, ask: true }); }
    return out;
  });
  t.ok('words on words', !Object.keys(r.clash).length, r.clash); t.ok('words past the edge', !Object.keys(r.edge).length, r.edge); t.ok('panel', !Object.keys(r.panel).length, r.panel); t.ok('states', r.states > 3500, r.states);
});

/* --- sizes, targets, what is in view, and pictures to look at --- */
const layout = (vp, theme = 'light') => job({ vp, theme }, async (t) => {
  const { p } = t, wide = VP[vp].width > 950, name = `circle-${vp}-${theme}`;
  const look = async (what) => {
    const r = await p.evaluate(() => {
      const root = parseFloat(getComputedStyle(document.documentElement).fontSize), seen = (e) => e.getClientRects().length && getComputedStyle(e).visibility !== 'hidden';
      const small = [...document.querySelectorAll('.ce-app button, .ce-app .names, .ce-app select, .ce-app input:not([type=checkbox]), .knob')].filter(seen).map((e) => [e.id || e.dataset.do || e.innerText.slice(0, 14), Math.round(e.getBoundingClientRect().width), Math.round(e.getBoundingClientRect().height)]).filter((x) => x[1] < 44 || x[2] < 44);
      const tiny = [...document.querySelectorAll('.ce-app *')].filter((e) => seen(e) && !e.closest('svg') && [...e.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim())).map((e) => [e.textContent.slice(0, 12), parseFloat(getComputedStyle(e).fontSize) / root]).filter((x) => x[1] < 0.795);
      const view = (e) => { const b = e.getBoundingClientRect(); return b.top >= 0 && b.bottom <= innerHeight + 1; };
      return { small, tiny, sideways: document.documentElement.scrollWidth - innerWidth, inView: ['.tool-frame', '#stage', '#reading', '#moreBtn', '#sizeBox', '.ce-panel'].every((s) => view(document.querySelector(s))), stage: stage.clientWidth / innerWidth, solid: [...document.querySelectorAll('.ce-app .btn-primary')].filter(seen).length };
    });
    t.ok(what + ': targets 44 or more', !r.small.length, r.small); t.ok(what + ': no tiny text', !r.tiny.length, r.tiny.slice(0, 4)); t.ok(what + ': no sideways scrolling', r.sideways <= 0, r.sideways); t.ok(what + ': at most one solid button', r.solid <= 1, r.solid); if (wide) { t.ok(what + ': all in one view', r.inView); t.ok(what + ': the drawing has most of the width', r.stage > 0.55, r.stage); }
  };
  const top = (s) => p.evaluate((s) => document.querySelector(s).getBoundingClientRect().top + scrollY, s);
  await look('open'); await shot(p, name + '-1'); const y = await top('#arcEq'), h = await p.evaluate(() => stage.clientHeight); if (wide) t.is('two readings in the first view', await p.evaluate(() => [...document.querySelectorAll('.eq')].every((e) => e.getBoundingClientRect().bottom < innerHeight)), true);
  await t.click('.row-name[data-row=arc]'); await t.type('#degBox', 217); await look('arc open'); t.near('the reading stays in its place', await top('#arcEq'), y, 0.6); t.is('so does the drawing', await p.evaluate(() => stage.clientHeight), h);
  /* numbers don't push each other around */
  const x = () => p.evaluate(() => ['#degBox', '#radBox', '#moreBtn', '#fullBtn', '#sizeBox', '#slider'].map((s) => Math.round(document.querySelector(s).getBoundingClientRect().left))); const x0 = await x(); for (const d of [0, 7, 100, 210, 360]) { await t.type('#degBox', d); t.is('controls stay put at ' + d, await x(), x0); } await shot(p, name + '-2');
  for (const [d, n] of [['wrap', 4], ['convert', 3], ['half', 3]]) { await t.demo(d); for (let i = 0; i < n; i++) { await t.do('tab:' + i); await look(`${d} ${i + 1}`); if (d === 'wrap' && i === 0) await t.do('bend'); if (d === 'wrap' && i === 2) { await t.do('unroll'); await t.do('pairs'); } if (d === 'half' && i === 0) { await t.do('plus'); await t.do('show'); } if (d === 'half' && i === 1) await t.do('cut:2'); await look(`${d} ${i + 1}, done`); if (!wide) await p.evaluate(() => { const b = demoBox.getBoundingClientRect(); scrollBy(0, b.top - stage.getBoundingClientRect().height - 8); }); await shot(p, `${name}-${d}${i + 1}`); if (!wide) await p.evaluate(() => scrollTo(0, 0)); } await t.do('back').catch(() => {}); await t.do('close'); }
  await t.click('#pinBtn'); await t.do('doubleR'); await look('compare'); await shot(p, name + '-3'); await p.click('#hideBtn'); await look('hide menu'); t.ok('the menu is on the screen', await p.evaluate(() => { const b = document.querySelector('#hideMenu').getBoundingClientRect(); return b.left >= 0 && b.right <= innerWidth && b.bottom <= Math.max(innerHeight, 700); }));
});

/* --- from the homepage and back, the way a teacher does it --- */
const visit = job({ url: '/' }, async (t) => {
  const { p } = t; const card = p.locator('.tool-card', { hasText: 'Circle Explorer' });
  t.is('one card, in Geometry', await p.evaluate(() => [...document.querySelectorAll('.tool-card')].filter((c) => /Circle Explorer/.test(c.innerText)).map((c) => c.closest('section').id)), ['geometry']); t.ok('its words', (await card.innerText()).includes('Drag a radius around the circle to measure an arc and its sector.'), await card.innerText());
  await card.scrollIntoViewIfNeeded(); await p.waitForFunction(() => { const i = document.querySelector('img[src*="circle-explorer"]'); return i.complete && i.naturalWidth === 800; }); await card.screenshot({ path: require('path').join(__dirname, 'screens', 'circle-card.png') });
  await card.locator('a').click(); await p.waitForURL('**' + U); t.is('opens ready to use', await p.evaluate(() => [document.querySelector('h1').innerText, state.r, degOf(state.t)]), ['Circle Explorer', 4, 90]);
  await t.type('#degBox', 200); await p.click('a:has-text("All tools")'); await p.waitForURL(/\/#tools$/); await p.locator('footer a', { hasText: 'Circle Explorer' }).click(); await p.waitForURL('**' + U); t.is('from the footer too, starting fresh', await p.evaluate(() => degOf(state.t)), 90);
  await p.click('.breadcrumb a:has-text("Geometry")'); await p.waitForURL(/#geometry$/); t.ok('breadcrumb goes to Geometry', true); await p.goto((await p.url()).replace(/\/#.*/, '/tools/trig-ratio-explorer/')); await p.locator('.aside-card a', { hasText: 'Circle Explorer' }).click(); await p.waitForURL('**' + U); t.ok('from Related tools', true);
});

run({ math, printed, typing, steps, dragging, wrap, convert, half, hide, compare, keyboard, touch, calm: calmJob, window: windowSize, screens, visit,
  'sweep-laptop': sweep('laptop'), 'sweep-wide': sweep('tabletWide'), 'sweep-phone': sweep('phone'), 'sweep-tablet': sweep('tablet'),
  'layout-laptop': layout('laptop'), 'layout-dark': layout('laptop', 'dark'), 'layout-hd': layout('hd'), 'layout-wide': layout('tabletWide'), 'layout-widedark': layout('tabletWide', 'dark'), 'layout-tablet': layout('tablet', 'dark'), 'layout-phone': layout('phone'), 'layout-phonedark': layout('phone', 'dark'), 'layout-zoom': layout('zoom200') });
