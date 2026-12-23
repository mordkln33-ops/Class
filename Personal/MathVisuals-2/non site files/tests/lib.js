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
module.exports = { H, VP, open, shot, txt, run, base, fs, path, SHOTS };
