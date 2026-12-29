/* Helpers for testing the new site in a separate, throw-away browser.
   Needs the Playwright copy in ../../../MathVisuals-audit (nothing is installed here).
   The suggestion form's address is always blocked, so a test can never send it. */
'use strict';
const path = require('path'), fs = require('fs');
const H = require(path.resolve(__dirname, '../../../MathVisuals-audit/lib/harness'));
const server = require('./server');
const VP = {
  laptop: { width: 1366, height: 768 }, hd: { width: 1920, height: 1080 },
  tablet: { width: 768, height: 1024, isMobile: true, hasTouch: true },
  tabletWide: { width: 1024, height: 768, isMobile: true, hasTouch: true },
  phone: { width: 390, height: 844, isMobile: true, hasTouch: true },
  zoom200: { width: 683, height: 384, deviceScaleFactor: 2 },
};
let srv;
const base = async () => { if (!srv) srv = server.start(0); return (await srv).url; };
async function open(browser, url, { vp = 'laptop', theme = 'light', dsf, init } = {}) {
  const { width, height, ...dev } = VP[vp];
  if (dsf) dev.deviceScaleFactor = dsf;
  const ctx = await browser.newContext({ viewport: { width, height }, ...dev, colorScheme: theme });
  await ctx.route('**/contact.php*', (r) => r.abort());
  if (init) await ctx.addInitScript(init);
  const page = await ctx.newPage(); page.setDefaultTimeout(6000);
  const problems = [];
  page.on('pageerror', (e) => problems.push('script error: ' + e.message));
  page.on('console', (m) => { if (m.type() === 'error' && !/404|403/.test(m.text())) problems.push('console: ' + m.text()); });
  const res = await page.goto(/^(file|http)/.test(url) ? url : (await base()) + url, { waitUntil: 'load' });
  await page.evaluate(() => document.fonts.ready); await page.waitForTimeout(250);
  return { page, ctx, problems, status: res ? res.status() : null };
}
/* Contrast on a practice screen, for a page that has a T (see trig-practice.js): const { look, sum } = T.contrast(); look() after every press; sum() at the end. */
const CONTRAST = () => { T.contrast = () => {
    const rgb = (s) => { const c = document.createElement('canvas').getContext('2d', { willReadFrequently: true }); c.fillStyle = s; c.fillRect(0, 0, 1, 1); const d = c.getImageData(0, 0, 1, 1).data; return [d[0], d[1], d[2], d[3] / 255]; }, memo = {}, col = (s) => (memo[s] = memo[s] || rgb(s)), lum = (c) => { const [r, g, b] = c.map((v) => { v /= 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; }, ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((m, n) => n - m); return (x + 0.05) / (y + 0.05); };
    const under = (e) => { const stack = []; for (let n = e; n; n = n.parentElement) { const c = col(getComputedStyle(n).backgroundColor); if (c[3] > 0) stack.push(c); if (c[3] === 1) break; } return stack.reverse().reduce((t, c) => t.map((v, i) => v * (1 - c[3]) + c[i] * c[3]), [255, 255, 255]); };
    const low = {}; let n = 0, least = 99; const look = () => { const root = T.$('practiceBox'), dialogs = [...document.querySelectorAll('dialog[open]')], stage = under(T.$('prStage')); const walk = document.createTreeWalker(dialogs[0] || root, NodeFilter.SHOW_TEXT); while (walk.nextNode()) { const e = walk.currentNode.parentElement; if (!walk.currentNode.data.trim() || !T.seen(e) || e.closest('[aria-disabled=true],.sr-only,option')) continue; const svg = e.closest('svg'), s = getComputedStyle(e), c = ratio(col(svg ? s.fill : s.color), svg ? stage : under(e)); n++; least = Math.min(least, c); if (c < 4.5) low[e.className.baseVal ?? e.className ?? e.tagName] = [walk.currentNode.data.trim().slice(0, 24), Math.round(c * 100) / 100]; } };
    return { look, sum: () => ({ n, least: Math.round(least * 100) / 100, low }) };
}; };
/* What a PDF says, in the order it was drawn. pdftotext comes with Git for Windows; without it this gives null */
function pdfText(pdf) {
  const file = path.join(require('os').tmpdir(), 'mv-' + process.pid + '-' + Math.random().toString(36).slice(2) + '.pdf'); fs.writeFileSync(file, pdf);
  const got = ['pdftotext', 'C:/Program Files/Git/mingw64/bin/pdftotext.exe'].map((exe) => require('child_process').spawnSync(exe, ['-raw', '-enc', 'UTF-8', file, '-'], { encoding: 'utf8' })).find((r) => r.status === 0); fs.unlinkSync(file);
  return got ? got.stdout : null;
}
const SHOTS = path.join(__dirname, 'screens');
const shot = (page, name, o = {}) => page.screenshot({ path: path.join(SHOTS, name + '.png'), ...o });
const txt = (page, sel) => page.evaluate((s) => { const e = document.querySelector(s); return e && e.getBoundingClientRect().width ? e.innerText.replace(/\s+/g, ' ').trim() : null; }, sel);
/* jobs: { name: async (browser) => result }. They run side by side; one failure never stops the rest. */
async function run(jobs, size = 5) {
  const only = process.argv[2]; const browser = await H.launch(); const out = {};
  const list = Object.entries(jobs).filter(([k]) => !only || only.split(",").some((o) => k.includes(o)));
  await H.pool(list, size, async ([k, fn]) => { try { out[k] = await Promise.race([fn(browser), new Promise((_, no) => setTimeout(() => no(new Error("took over 40 s")), 40000))]); } catch (e) { out[k] = { ERROR: String(e.stack || e).slice(0, 600) }; } });
  await Promise.race([browser.close(), new Promise((r) => setTimeout(r, 4000))]); if (srv) (await srv).close();
  for (const [k] of list) console.log(`\n## ${k}\n${typeof out[k] === 'string' ? out[k] : JSON.stringify(out[k])}`);
  setTimeout(() => process.exit(0), 300);
  return out;
}
module.exports = { H, VP, CONTRAST, pdfText, open, shot, txt, run, base, fs, path, SHOTS };
