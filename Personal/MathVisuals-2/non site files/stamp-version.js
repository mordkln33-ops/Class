/* =====================================================================
   Version stamps: makes browsers fetch a stylesheet or script again
   as soon as it changes
   ---------------------------------------------------------------------
   Browsers keep the site's .css and .js files for a month (see
   .htaccess). Each link to one ends in ?v= and a short code made from
   the file's contents, so a changed file gets a new address and an
   unchanged one stays saved.

   Run:   node "non site files/stamp-version.js"   (from MathVisuals-2)
   portable/build.js runs it for you.
   ===================================================================== */
'use strict';

var fs = require('fs');
var path = require('path');
var crypto = require('crypto');

var SITE = path.join(__dirname, '..', 'MathVisuals.online');
var LINK = /(href|src)="((?:\.\.\/|\/)*)(assets\/(?:css|js)\/[^"?]+\.(?:css|js))(?:\?v=[^"]*)?"/g;

function pages(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).reduce(function (list, f) {
    var full = path.join(dir, f.name);
    if (f.isDirectory()) { return list.concat(pages(full)); }
    return /\.html$/.test(f.name) ? list.concat(full) : list;
  }, []);
}

function code(file) {
  /* a missing file stops the script here, which is what we want */
  return crypto.createHash('sha256').update(fs.readFileSync(path.join(SITE, file))).digest('hex').slice(0, 8);
}

function stamp() {
  var changed = 0, all = pages(SITE);
  all.forEach(function (page) {
    var before = fs.readFileSync(page, 'utf8');
    var after = before.replace(LINK, function (m, attr, up, file) {
      return attr + '="' + up + file + '?v=' + code(file) + '"';
    });
    if (after !== before) { fs.writeFileSync(page, after); changed++; }
  });
  console.log('Version stamps: ' + changed + ' of ' + all.length + ' pages updated');
}

module.exports = stamp;
if (require.main === module) { stamp(); }
