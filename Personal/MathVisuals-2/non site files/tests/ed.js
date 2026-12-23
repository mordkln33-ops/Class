/* Small strict find-and-replace helper used while editing: stops if a piece of text is missing or not unique. */
const fs = require('fs');
module.exports = (file, pairs) => { let t = fs.readFileSync(file, 'utf8'); const crlf = t.includes('\r\n'); if (crlf) t = t.replace(/\r\n/g, '\n');
  for (const [a, b, all] of pairs) { const n = t.split(a).length - 1; if (!n || (n > 1 && !all)) throw new Error(file + ': found ' + n + '× ' + JSON.stringify(a.slice(0, 90))); t = t.split(a).join(b); }
  fs.writeFileSync(file, crlf ? t.replace(/\n/g, '\r\n') : t); };
