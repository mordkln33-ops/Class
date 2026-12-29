/* Read-only local server for the MathVisuals site.
   - Serves MathVisuals.online at the root, the way it will be deployed.
   - Mirrors .htaccess: custom 404 page, no folder listings, /data/ blocked.
   - Never runs PHP. contact.php is answered with a fake reply, so testing the
     form cannot write data/submissions.csv or send an email. Put the word
     "FAIL" in the idea field to get the error reply.
   - Also shows ../practice-examples at /practice-examples/. That folder is not
     part of the site and is never uploaded.
   Usage: node server.js [port]   (default 8137, this computer only) */
'use strict';
const http = require('http');
const fs = require('fs');
const path = require('path');

const SITE = path.resolve(__dirname, '../../MathVisuals.online');
const EXAMPLES = path.resolve(__dirname, '../practice-examples');
const TYPES = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8', '.json': 'application/json',
  '.svg': 'image/svg+xml', '.webp': 'image/webp', '.jpg': 'image/jpeg',
  '.png': 'image/png', '.ico': 'image/x-icon', '.xml': 'application/xml',
  '.txt': 'text/plain; charset=utf-8', '.webmanifest': 'application/manifest+json',
};

function contact(req, res) {
  let body = '';
  req.on('data', (c) => { body += c; });
  req.on('end', () => {
    const ok = req.method === 'POST' && !body.includes('FAIL');
    if ((req.headers.accept || '').includes('application/json')) {
      res.writeHead(ok ? 200 : 422, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ ok, message: ok
        ? 'Thank you! Your idea has been sent. I read every suggestion.'
        : 'Sorry, your idea could not be saved right now. Please try again later.' }));
    } else {
      res.writeHead(303, { Location: ok ? '/thank-you.html' : '/index.html?error=1#contact' });
      res.end();
    }
  });
}

function send(res, status, file) {
  res.writeHead(status, {
    'Content-Type': TYPES[path.extname(file).toLowerCase()] || 'application/octet-stream',
    'Cache-Control': 'no-store',
  });
  fs.createReadStream(file).pipe(res);
}

function handler(req, res) {
  let pathname;
  try { pathname = decodeURIComponent(new URL(req.url, 'http://x').pathname); }
  catch { res.writeHead(400).end(); return; }
  if (pathname === '/contact.php') { contact(req, res); return; }
  if (req.method !== 'GET' && req.method !== 'HEAD') { res.writeHead(405).end(); return; }

  const example = pathname.match(/^\/practice-examples\/([\w-]+\.(?:html|css|js))$/);
  if (example && fs.existsSync(path.join(EXAMPLES, example[1]))) { send(res, 200, path.join(EXAMPLES, example[1])); return; }

  let file = path.normalize(path.join(SITE, pathname));
  const inside = file === SITE || file.startsWith(SITE + path.sep);
  const rel = path.relative(SITE, file).toLowerCase();
  if (!inside || rel.split(path.sep)[0] === 'data' || /(^|[\\/])\.|\.(php|md)$/.test(rel)) {
    res.writeHead(403, { 'Content-Type': 'text/plain' }).end('Forbidden');
    return;
  }
  let stat = fs.statSync(file, { throwIfNoEntry: false });
  if (stat && stat.isDirectory()) {
    if (!pathname.endsWith('/')) { res.writeHead(301, { Location: pathname + '/' }).end(); return; }
    file = path.join(file, 'index.html');
    stat = fs.statSync(file, { throwIfNoEntry: false });
  }
  if (stat && stat.isFile()) send(res, 200, file);
  else send(res, 404, path.join(SITE, '404.html'));
}

/* port 0 = any free port */
function start(port = 0) {
  return new Promise((resolve, reject) => {
    const server = http.createServer(handler);
    server.on('error', reject);
    server.listen(port, '127.0.0.1', () => resolve({
      url: `http://127.0.0.1:${server.address().port}`,
      close: () => new Promise((r) => { server.closeAllConnections(); server.close(r); }),
    }));
  });
}

module.exports = { start, SITE };
if (require.main === module) {
  start(Number(process.argv[2]) || 8137)
    .then((s) => console.log(`MathVisuals (read-only) at ${s.url}  -  Ctrl+C to stop`));
}
