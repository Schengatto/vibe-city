'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { STATIC_DIR } = require('./server-config');

const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8', '.webmanifest': 'application/manifest+json',
  '.css': 'text/css; charset=utf-8', '.png': 'image/png', '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon', '.webp': 'image/webp', '.map': 'application/json',
};
function cacheControl(rel) {
  if (/\.[0-9a-f]{10}\.js$/.test(rel)) return 'public, max-age=31536000, immutable';
  if (rel === 'version.json') return 'no-store';
  if (rel === 'index.html' || rel === '' || rel === 'sw.js' || rel === 'manifest.webmanifest')
    return 'no-cache, must-revalidate';
  if (rel.startsWith('icons/')) return 'public, max-age=86400';
  return 'public, max-age=3600';
}
function serveStatic(req, res) {
  let rel = decodeURIComponent((req.url.split('?')[0] || '/')).replace(/^\/+/, '');
  if (rel === '') rel = 'index.html';
  const full = path.join(STATIC_DIR, rel);
  if (!full.startsWith(STATIC_DIR + path.sep) && full !== STATIC_DIR) { res.writeHead(403); res.end(); return; }
  fs.stat(full, (err, st) => {
    if (err || !st.isFile()) {
      if (rel !== 'index.html' && !path.extname(rel)) return sendFile(res, path.join(STATIC_DIR, 'index.html'), 'index.html', req.method);
      res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' }); res.end('Not found'); return;
    }
    sendFile(res, full, rel, req.method);
  });
}
function sendFile(res, full, rel, method) {
  const headers = { 'content-type': MIME[path.extname(full)] || 'application/octet-stream',
                    'cache-control': cacheControl(rel) };
  if (method === 'HEAD') { res.writeHead(200, headers); res.end(); return; }
  const stream = fs.createReadStream(full);
  stream.on('open', () => { res.writeHead(200, headers); stream.pipe(res); });
  stream.on('error', () => { if (!res.headersSent) res.writeHead(500); res.end(); });
}

module.exports = { serveStatic };
