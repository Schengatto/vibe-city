'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { STATIC_DIR } = require('./server-config');

const VERSION_FILE = path.join(STATIC_DIR, 'version.json');
let _buildCache = { mtimeMs: -1, build: '' };
function serverBuild() {
  if (process.env.LC_BUILD) return process.env.LC_BUILD;
  try {
    const mtimeMs = fs.statSync(VERSION_FILE).mtimeMs;
    if (mtimeMs !== _buildCache.mtimeMs) {
      _buildCache = { mtimeMs, build: JSON.parse(fs.readFileSync(VERSION_FILE, 'utf8')).build || '' };
    }
    return _buildCache.build;
  } catch { return ''; }
}

module.exports = { serverBuild };
