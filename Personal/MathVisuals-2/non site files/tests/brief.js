/* Short summary of layout results: node brief.js screens/s1.txt … */
const fs = require('fs');
for (const f of process.argv.slice(2)) for (const b of fs.readFileSync(f, 'utf8').split(/\n## /).slice(1)) { const i = b.indexOf('\n'), n = b.slice(0, i); let o; try { o = JSON.parse(b.slice(i + 1).trim()); } catch (e) { console.log(n, b.slice(0, 300)); continue; } if (o.ERROR) { console.log(n, 'ERROR', o.ERROR.slice(0, 300)); continue; }
  const parts = Object.entries(o).filter(([, v]) => v && v.frame); if (!parts.length) { console.log(n, JSON.stringify(o).slice(0, 1200)); continue; } console.log(n, 'problems:', (o.problems || []).join() || 'none');
  for (const [k, v] of parts) console.log('  ', k, Object.entries(v).filter(([, x]) => !Array.isArray(x)).map(([a, x]) => a + ' ' + x).join(', '), Object.entries(v).filter(([, x]) => Array.isArray(x) && x.length).map(([a, x]) => '!! ' + a + ' ' + x.join()).join(' ')); }
