/* Whole-site checks.  node site.js links | small | light | dark | offline   (any of them, comma-separated)
   links    every link, anchor, picture, stylesheet and script on every page
   small    privacy, 404, thank-you and style guide: sideways scrolling, script errors, screenshots
   light, dark   contrast of all text on every page, each tool also in the middle of its work,
                 and any request that leaves the site
   offline  the offline copies, opened from disk with every outside request refused */
const { H, open, run, base, fs, path, shot, VP } = require('./lib');
const { PICS, KEYS, SHARE_ONLY } = require('../pictures/make-pictures');
const { SITE } = require('./server');
const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((f) => f.isDirectory() ? walk(path.join(d, f.name)) : [path.join(d, f.name)]);
const PAGES = walk(SITE).filter((f) => f.endsWith('.html')).map((f) => '/' + path.relative(SITE, f).replace(/\\/g, '/').replace(/index\.html$/, ''));

/* every visible piece of text against the color behind it; text over a picture or gradient is listed apart */
const contrast = () => {
  const parse = (c) => { const m = c.match(/[\d.]+/g); if (!m) return null; const v = m.map(Number); return c.startsWith('color(srgb') ? [v[0] * 255, v[1] * 255, v[2] * 255, v[3] ?? 1] : [v[0], v[1], v[2], v[3] ?? 1]; };
  const over = (a, b) => [0, 1, 2].map((i) => a[i] * a[3] + b[i] * (1 - a[3])).concat(1);
  const lum = (c) => { const f = c.slice(0, 3).map((v) => { v /= 255; return v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4; }); return .2126 * f[0] + .7152 * f[1] + .0722 * f[2]; };
  const ratio = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + .05) / (Math.min(x, y) + .05); };
  const out = { n: 0, under7: 0, low: [], unsure: new Set() };
  const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT); const seen = new Set();
  while (w.nextNode()) {
    const t = w.currentNode.textContent.trim(), e = w.currentNode.parentElement; if (!t || !e || /^(SCRIPT|STYLE|NOSCRIPT|TITLE|DESC|OPTION)$/i.test(e.tagName) || seen.has(e)) continue; seen.add(e);
    if (!e.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true })) continue; const r = e.getBoundingClientRect(); if (r.width < 2 || r.height < 2 || e.closest('.sr-only, [aria-disabled=true], :disabled, .skip-link, .pan-label' /* drawn on the pan: measured 4.7:1 light, 6.6:1 dark */)) continue;
    const s = getComputedStyle(e), svg = e instanceof SVGElement; let col = parse(svg ? s.fill : s.color); if (!col) continue;
    let bg = null, a = 1, stack = [], pic = false;
    for (let q = e; q; q = q.parentElement) { const c = getComputedStyle(q); a *= +c.opacity; if (q instanceof SVGElement && q.tagName !== 'svg') continue; const b = parse(c.backgroundColor); if (/gradient|url/.test(c.backgroundImage)) { pic = true; const cs = (c.backgroundImage.match(/(rgba?|color)\([^)]*\)/g) || []).map(parse).filter((x) => x[3] > .5); if (cs.length) { bg = cs; break; } } if (b && b[3] > 0) { stack.push(b); if (b[3] === 1) break; } }
    const bases = (bg || [[255, 255, 255, 1]]).map((b) => stack.reduceRight((acc, l) => over(l, acc), b)); col = [col[0], col[1], col[2], col[3] * a];
    const k = Math.min(...bases.map((b) => ratio(over(col, b), b))); out.n++; if (k < 7) out.under7++; if (k < 4.5) (pic && bases.length > 1 && Math.max(...bases.map((b) => ratio(over(col, b), b))) >= 4.5 ? out.unsure.add(k.toFixed(2) + ' ' + t.slice(0, 24)) : out.low.push(k.toFixed(2) + ' "' + t.slice(0, 28) + '" ' + e.tagName.toLowerCase() + '.' + (e.getAttribute('class') || '').split(' ')[0]));
  }
  return { n: out.n, under7: out.under7, low: out.low.slice(0, 12), unsure: [...out.unsure].slice(0, 5) };
};

const jobs = {
  links: async () => {
    const root = await base(), bad = [], ids = {}, checked = new Map(); let n = 0;
    const get = async (u) => { if (!checked.has(u)) checked.set(u, fetch(u).then(async (r) => ({ s: r.status, b: /html/.test(r.headers.get('content-type')) ? await r.text() : (await r.arrayBuffer(), '') }))); return checked.get(u); };
    const outside = new Set();
    for (const pg of PAGES) {
      const html = (await get(root + pg)).b.replace(/<!--[\s\S]*?-->/g, '');
      const refs = [...html.matchAll(/\s(?:href|src|action)="([^"]*)"/g)].map((m) => m[1]).concat([...html.matchAll(/content="(https:\/\/mathvisuals\.online[^"]*)"/g)].map((m) => m[1]));
      const dup = [...html.matchAll(/\sid="([^"]+)"/g)].map((m) => m[1]); dup.filter((x, i) => dup.indexOf(x) !== i).forEach((x) => bad.push(pg + ' has id twice: ' + x));
      for (let ref of refs) {
        ref = ref.replace(/&amp;/g, '&'); if (/^(data:|mailto:)/.test(ref)) continue; if (!ref) { bad.push(pg + ' empty link'); continue; }
        const u = new URL(ref.replace(/^https:\/\/mathvisuals\.online/, root), root + pg); if (u.origin !== root) { outside.add(u.origin); continue; }
        if (u.pathname === '/contact.php') continue; n++; const r = await get(root + u.pathname + u.search);
        if (r.s !== 200) bad.push(`${pg} → ${ref}: ${r.s}`); else if (u.hash && !new RegExp(`\\sid="${u.hash.slice(1)}"`).test(r.b)) bad.push(`${pg} → ${ref}: no such place on the page`);
      }
      for (const m of html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)) { try { JSON.parse(m[1]); } catch (e) { bad.push(pg + ' structured data: ' + e.message); } }
      if (!/<title>[^<]+<\/title>/.test(html) || (html.match(/<h1[\s>]/g) || []).length !== 1) bad.push(pg + ' title or h1');
    }
    const map = fs.readFileSync(path.join(SITE, 'sitemap.xml'), 'utf8'); for (const m of map.matchAll(/<loc>([^<]*)/g)) { const r = await get(m[1].replace(/^https:\/\/mathvisuals\.online/, root)); if (r.s !== 200) bad.push('sitemap ' + m[1]); }
    const blocked = {}; for (const u of ['/README.md', '/TODO.md', '/data/', '/data/submissions.csv', '/nothing-here']) blocked[u] = (await fetch(root + u)).status;
    return { pages: PAGES.length, links: n, bad, outside: [...outside], blocked, stray: walk(SITE).filter((f) => /\.(md|csv|bak|map)$/.test(f)) };
  },
  small: async (b) => { const o = {}; for (const pg of ['/privacy.html', '/nothing-here', '/thank-you.html', '/style-guide.html']) for (const [vp, theme] of [['laptop', 'light'], ['phone', 'dark']]) { const { page: p, ctx, problems } = await open(b, pg, { vp, theme }); const k = pg.replace(/\W/g, '') + '-' + vp; o[k] = await p.evaluate(() => ({ sideways: document.documentElement.scrollWidth - innerWidth, h1: document.querySelector('h1').innerText })); await shot(p, 'small-' + k, { fullPage: pg === '/style-guide.html' }); if (/style/.test(pg)) { await p.click('#sg-help-open'); o[k].dialog = await p.evaluate(() => document.querySelector('#sg-help').open); await p.keyboard.press('Escape'); } o[k].problems = problems; await ctx.close(); } return o; },
  offline: async (b) => {
    const dir = path.resolve(__dirname, '../portable'), o = {}, slug = { 'Integer Number Line': 'integer-number-line', 'Horizontal Number Line': 'integer-number-line', 'Graphs in Real Life': 'real-life-graphs' };
    await H.pool(fs.readdirSync(dir).filter((f) => f.endsWith('.html')), 4, async (f) => {
      const ctx = await b.newContext({ viewport: VP.laptop }), out = [], errs = []; await ctx.addInitScript(KEYS.init);
      await ctx.route(/^(https?|wss?):/, (r) => { out.push(r.request().url()); r.abort(); });
      const p = await ctx.newPage(); p.setDefaultTimeout(6000); p.on('pageerror', (e) => errs.push(e.message)); p.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
      await p.goto('file:///' + path.join(dir, f).replace(/\\/g, '/')); await p.evaluate(() => document.fonts.ready); const n = f.replace('.html', '');
      let moved = 'worked'; try { await PICS[slug[n] || n.toLowerCase().replace(/ /g, '-')].go(p); } catch (e) { moved = String(e).slice(0, 160); }
      const r = await p.evaluate(() => ({ font: document.fonts.check('16px "Atkinson Hyperlegible"') && [...document.fonts].some((x) => x.status === 'loaded'), links: [...document.querySelectorAll('a[href]')].map((a) => a.getAttribute('href')).filter((h) => !h.startsWith('#')) }));
      for (const l of r.links) if (!/^https?:/.test(l) && !fs.existsSync(path.join(dir, decodeURI(l)))) errs.push('dead link ' + l);
      await shot(p, 'offline-' + n.replace(/ /g, '-')); o[n] = { moved, ...r, requests: out, errs }; await ctx.close();
    });
    return o;
  },
};
for (const theme of ['light', 'dark']) jobs[theme] = async (b) => {
  const o = {}, moves = { ...PICS, ...SHARE_ONLY }; const root = await base();
  await H.pool(PAGES, 5, async (pg) => {
    const { page: p, ctx, problems } = await open(b, pg, { theme, init: KEYS.init }); const left = new Set(); p.on('request', (r) => { if (!r.url().startsWith(root) && !r.url().startsWith('data:')) left.add(r.url().slice(0, 80)); });
    const r = { start: await p.evaluate(contrast) }; const m = /horizontal/.test(pg) ? moves['integer-number-line-horizontal'] : moves[pg.split('/')[2]];
    if (m) { try { await m.go(p); r.working = await p.evaluate(contrast); } catch (e) { r.failed = String(e).slice(0, 200); } }
    o[pg] = { ...r, left: [...left], problems }; await ctx.close();
  });
  return Object.entries(o).map(([k, v]) => { const bad = [...new Set([...(v.start.low), ...((v.working || {}).low || [])])], un = [...new Set([...(v.start.unsure), ...((v.working || {}).unsure || [])])]; return `${k}  ${v.start.n}+${(v.working || {}).n || 0} texts, under 7: ${v.start.under7}+${(v.working || {}).under7 || 0}${bad.length ? '\n   !! ' + bad.join('\n   !! ') : ''}${un.length ? '\n   ? ' + un.join(' | ') : ''}${v.failed ? '\n   FAILED ' + v.failed : ''}${v.left.length ? '\n   LEFT ' + v.left.join() : ''}${v.problems.length ? '\n   ERR ' + v.problems.join() : ''}`; }).join('\n');
};
run(jobs);
