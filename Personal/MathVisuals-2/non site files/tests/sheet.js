/* Puts several screenshots on one sheet so they can be checked together: node sheet.js out a b c */
const { H, SHOTS, path } = require('./lib'); const [out, ...names] = process.argv.slice(2);
(async () => { const b = await H.launch(); const p = await b.newPage({ viewport: { width: 1640, height: 900 } }); const fs = require('fs');
  const im = names.map((n) => `<figure><img src="data:image/png;base64,${fs.readFileSync(path.join(SHOTS, n + '.png')).toString('base64')}"><figcaption>${n}</figcaption></figure>`).join('');
  await p.setContent(`<style>body{margin:8px;font:14px sans-serif;display:flex;flex-wrap:wrap;gap:10px;background:#888}figure{margin:0}img{max-width:800px;max-height:900px;display:block}</style>${im}`); await p.waitForTimeout(200);
  await p.screenshot({ path: path.join(SHOTS, out + '.png'), fullPage: true }); await b.close(); })();
