/* Homepage and sharing pictures. Opens each tool, stops it in the middle of a move, and saves
   - that part of the screen as assets/img/cards/<name>.webp (800 × 500; the big one at the top is 1040 × 650)
   - the whole tool as assets/img/og/<name>.jpg (1200 × 630), the picture shown when a link is shared.
   Run it again after a tool changes how it looks:  node make-pictures.js  (or: node make-pictures.js line,bell)
   "look" as the second word also saves the whole screen next to this file, to choose a crop. */
'use strict';
const path = require('path'), fs = require('fs');
const { H, open, VP } = require('../tests/lib');
Object.assign(VP, { low: { width: 1366, height: 650 }, tall: { width: 1366, height: 905 }, share: { width: 1366, height: 717 } });
const OUT = path.resolve(__dirname, '../../MathVisuals.online/assets/img/cards');
const T = (n) => '/tools/' + n + '/';
const wait = (p, ms) => p.waitForTimeout(ms);
/* the same "random" run every time, so a picture only changes when the tool does */
const KEYS = { init: () => { let a = 7; Math.random = () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; try { localStorage.setItem('mv-pace-pemdas-balance', '0.3'); localStorage.setItem('mv-pace-equation-balance', '0.3'); localStorage.setItem('mv-pace-polynomial-playground', '0'); } catch (e) {} } };
const settle = async (p) => { await wait(p, 200); await p.waitForFunction(() => !document.querySelector('.flyer') && document.querySelector('#paceBar').hidden, null, { timeout: 15000 }); await wait(p, 900); };
/* each picture: the tool, what to do, and the part of the screen to keep: [left, top, width] in screen pixels (height is 5/8 of the width) */
const PICS = {
  'integer-number-line': { go: async (p) => { await p.fill('#addInput', '3'); await p.keyboard.press('Enter'); await wait(p, 700); await p.fill('#subtractInput', '-2'); await p.keyboard.press('Enter'); await wait(p, 1200); }, view: 'tall', clip: [0, 50, 1366] },
  'fraction-visualizer': { go: async (p) => { for (const [k, v] of [['#aNum', 1], ['#aDen', 2], ['#bNum', 2], ['#bDen', 3]]) await p.fill(k, String(v)); await p.selectOption('#operation', 'mul'); await p.click('#calcButton'); await p.click('#calcButton'); await wait(p, 900); }, view: 'low', clip: [683, 104, 683] },
  'pemdas-balance': { go: tipped, clip: [500, 166, 812] },
  'pemdas-balance-hero': { tool: 'pemdas-balance', go: tipped, clip: [500, 166, 812], size: [1040, 650] },
  'equation-balance': { go: async (p) => { await p.evaluate(() => { document.querySelector('#algSetup').open = true; }); await p.click('input[name=algSource][value=build] + span'); await p.click('#algBuilder'); await p.click('[data-target=algBuilder] [data-key=clear]'); for (const c of '3x+4=19') { if (/\d/.test(c)) await p.keyboard.press(c); else await p.click(`[data-target=algBuilder] [data-key="${c}"]`); } await p.click('#algPlace'); await wait(p, 300); await p.click('input[name=algOp][value="−"] + span'); await p.click('#amtField'); for (let i = 0; i < 4; i++) await p.keyboard.press('Backspace'); await p.keyboard.type('4'); await p.click('input[name=algSide][value=left] + span'); await p.click('#algApply'); await settle(p); await p.evaluate(() => { document.querySelector('#xChip').style.display = 'none'; }); }, clip: [518, 165, 742] },
  'polynomial-playground': { go: async (p) => { await p.fill('#exprInput', '3(x + 2) − 2x + 5'); await p.click('#buildBtn'); await wait(p, 600); await p.evaluate(() => { const d = document.querySelector('#delay'); d.value = d.max; d.dispatchEvent(new Event('input')); }); await p.click('#distributeBtn'); await p.locator('.pp-group').first().click({ position: { x: 6, y: 12 } }); await wait(p, 600); await p.click('#nextBtn'); await wait(p, 900); }, clip: [470, 186, 800] },
  'graphing-explorer': { go: async (p) => { for (const [x, y] of [[0, 1], [1, 4]]) { const q = await p.evaluate(([x, y]) => { const s = document.querySelector('#graph'), r = s.getBoundingClientRect(), V = s.viewBox.baseVal.width, k = r.width / V, o = (V - 600) / 2 + 300; return { x: r.left + (o + 30 * x) * k, y: r.top + (o - 30 * y) * k }; }, [x, y]); await p.mouse.click(q.x, q.y); await wait(p, 100); } await p.click('#gxAsk button'); await wait(p, 700); }, clip: [780, 215, 500] },
  'real-life-graphs': { go: async (p) => { for (const [k, v] of Object.entries({ yLabel: 'Distance', yUnits: 'miles', xLabel: 'Time', xUnits: 'hours', coords: '(0, 0), (2, 6), (4, 12), (6, 12), (8, 16)' })) await p.fill('#' + k, v); await p.keyboard.press('Enter'); await wait(p, 200); await p.check('input[value=connect]'); await p.click('#rocBtn'); for (const x of [2, 4]) { const r = await p.locator(`.pt[data-x="${x}"] .pt-dot`).boundingBox(); await p.mouse.click(r.x + r.width / 2, r.y + r.height / 2); await wait(p, 100); } await p.click('#rocShow'); await wait(p, 500); }, clip: [410, 165, 940] },
  'linear-functions': { go: async (p) => { await p.locator('#startBox .example-btn', { hasText: 'Taxi' }).click(); await wait(p, 1500); }, clip: [590, 181, 776] },
  'exponential-growth': { go: async (p) => { await p.fill('#eqInput', 'y = 100(1.1)^x'); await p.press('#eqInput', 'Tab'); await p.click('#submitBtn'); await p.check('#showLinear'); await p.evaluate(() => scrollTo(0, 0)); await wait(p, 1500); }, clip: [518, 142, 848] },
  'shape-transformations': { go: async (p) => { await p.click('#drawView [type=submit]'); await p.click('[data-move=reflect]'); await p.check('input[name=line][value="y-axis"]'); await p.click('#formView [type=submit]'); await wait(p, 900); }, clip: [765, 128, 500] },
  'line-constructions': { go: async (p) => {
    const make = async (n) => { await p.click('[data-tool=length]'); await p.fill('#lenIn', String(n)); await p.click('[data-key=create]'); };
    await make(10); await p.click('[data-tool=parallel]'); await p.click('[data-key=create]'); await make(8);
    const at = (x, y) => p.evaluate(([x, y]) => { const r = svg.getBoundingClientRect(); return [r.left + X(x), r.top + Y(y)]; }, [x, y]);
    const drag = async (a, b) => { await p.mouse.move(...await at(...a)); await p.mouse.down(); await p.mouse.move(...await at((a[0] + b[0]) / 2, (a[1] + b[1]) / 2), { steps: 4 }); await p.mouse.move(...await at(...b), { steps: 6 }); await p.mouse.up(); };
    const [e, f] = await p.evaluate(() => ['E', 'F'].map((l) => { const d = model.dots.find((q) => q.letter === l); return [d.x, d.y]; }));
    const c = Math.cos(Math.PI / 3), s = Math.sin(Math.PI / 3);
    await drag(f, [e[0] + 8 * c, e[1] + 8 * s]); await drag([e[0] + 2 * c, e[1] + 2 * s], [2 * c - 2, 1.5 - 2 * s]);
    await p.click('[data-tool=mang]'); for (let i = 0; i < 8; i++) await p.locator('.opt[data-kind=a]').nth(i).click(); await p.click('[data-act=cancel]'); await p.mouse.move(5, 5); await wait(p, 900); }, clip: [570, 125, 740] },
  'trig-ratio-explorer': { go: async (p) => { const size = async (n) => { await p.fill('#sizeBox', String(n)); await p.press('#sizeBox', 'Enter'); await wait(p, 600); }; for (const n of [6, 9]) { await size(n); await p.click('#freezeBtn'); } await size(12); await p.evaluate(() => document.activeElement.blur()); }, clip: [576, 268, 776] },
  'circle-explorer': { go: async (p) => { await p.click('.row-name[data-row=arc]'); await wait(p, 300); }, clip: [651, 233, 640] },
  'probability-manipulator': { go: async (p) => { await p.click('#exampleBtn'); await p.click('#combineBtn'); await wait(p, 300); for (let i = 0; i < 3 && !(await p.locator('#bigGrid .is-out').count()); i++) await p.click('#nextBtn'); await wait(p, 700); }, view: 'low', clip: [545, 122, 810] },
  'bell-curve-simulator': { go: async (p) => { await p.click('#openSimBtn'); await p.click('#simGo'); await p.click('#skipBtn'); await wait(p, 700); }, clip: [510, 176, 842] },
};
const resize = (p, png, W, Hh, type) => p.evaluate(async ([src, W, Hh, type]) => { const i = new Image(); i.src = src; await i.decode(); const c = document.createElement('canvas'); c.width = W; c.height = Hh; const g = c.getContext('2d'); g.imageSmoothingQuality = 'high'; g.drawImage(i, 0, 0, W, Hh); return c.toDataURL(type, 0.86); }, ['data:image/png;base64,' + png.toString('base64'), W, Hh, type]);
async function tipped(p) {
  await p.evaluate(() => { document.querySelector('#pmSetup').open = true; });
  await p.click('input[name=pmSource][value=build] + span'); await p.click('#pmBuilder'); await p.click('[data-target=pmBuilder] [data-key=clear]');
  for (const c of '3+4×2') { if (/\d/.test(c)) await p.keyboard.press(c); else await p.click(`[data-target=pmBuilder] [data-key="${c}"]`); }
  await p.click('#cardR button[data-i="1"]'); await wait(p, 300); await p.click('#pmSubmit'); await settle(p);
}
const numberLine = PICS['integer-number-line'].go;
const SHARE_ONLY = { 'integer-number-line-horizontal': { url: '/tools/integer-number-line/horizontal.html', go: numberLine }, home: { url: '/', go: async () => {} } };

/* tests/site.js uses the same moves to check each tool in the middle of its work */
module.exports = { PICS, KEYS, SHARE_ONLY };

if (require.main === module) (async () => {
  const [only, look] = process.argv.slice(2), t0 = Date.now();
  const want = ([k]) => !only || only === 'all' || only.split(',').some((o) => k.includes(o));
  const list = Object.entries(PICS).filter(want);
  fs.mkdirSync(OUT, { recursive: true });
  const b = await H.launch();
  const one = async ([name, { tool = name, view = 'laptop', go, clip: [x, y, w], size: [W, Hh] = [800, 500] }]) => {
    try {
      const { page: p, problems } = await open(b, T(tool), { vp: view, dsf: 2, init: KEYS.init });
      await go(p); await p.mouse.move(4, 4); await p.evaluate(() => document.activeElement.blur()); await wait(p, 150);
      if (look) await p.screenshot({ path: path.join(__dirname, 'look-' + name + '.png') });
      const url = await resize(p, await p.screenshot({ clip: { x, y, width: w, height: w * 5 / 8 } }), W, Hh, 'image/webp');
      const buf = Buffer.from(url.split(',')[1], 'base64'); fs.writeFileSync(path.join(OUT, name + '.webp'), buf);
      console.log(name, Math.round(buf.length / 1024) + ' KB', problems.join() || '');
    } catch (e) { console.log(name, 'FAILED', String(e).slice(0, 260)); }
  };
  const share = async ([name, { url, go }]) => {
    try {
      const { page: p } = await open(b, url || T(name), { vp: 'share', dsf: 2, init: KEYS.init });
      await go(p); await p.mouse.move(4, 4); await p.evaluate(() => { document.activeElement.blur(); scrollTo(0, 0); }); await wait(p, 150);
      const jpg = await resize(p, await p.screenshot(), 1200, 630, 'image/jpeg'), buf = Buffer.from(jpg.split(',')[1], 'base64');
      fs.writeFileSync(path.join(OUT, '../og', name + '.jpg'), buf); console.log('share', name, Math.round(buf.length / 1024) + ' KB');
    } catch (e) { console.log('share', name, 'FAILED', String(e).slice(0, 260)); }
  };
  await H.pool(list, 3, one);
  await H.pool([...list.filter(([k]) => k !== 'pemdas-balance-hero'), ...Object.entries(SHARE_ONLY).filter(want)], 3, share);
  await Promise.race([b.close(), new Promise((r) => setTimeout(r, 4000))]);
  console.log(Math.round((Date.now() - t0) / 1000) + ' s'); process.exit(0);
})();
