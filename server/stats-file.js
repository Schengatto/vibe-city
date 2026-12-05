'use strict';

const fs = require('node:fs');
const path = require('node:path');

const FILE = process.env.STATS_FILE || path.join(__dirname, 'data', 'stats.json');
const FILE_VERSION = 1;

const log = (...parts) => console.log(new Date().toISOString(), '[stats]', ...parts);

function quarantineCorruptFile(reason) {
  const quarantined = `${FILE}.bad-${Date.now()}`;
  log('unreadable file', FILE, '-', reason, '(moved to', quarantined, ', starting empty)');
  try { fs.renameSync(FILE, quarantined); } catch {}
}

function readDays() {
  let data;
  try {
    data = JSON.parse(fs.readFileSync(FILE, 'utf8'));
  } catch (error) {
    if (error.code !== 'ENOENT') quarantineCorruptFile(error.message);
    return {};
  }
  const isValidShape = data && data.version === FILE_VERSION && data.days
    && typeof data.days === 'object' && !Array.isArray(data.days);
  if (isValidShape) return data.days;
  quarantineCorruptFile('unexpected shape');
  return {};
}

function writeDays(days) {
  const tmp = FILE + '.tmp';
  try {
    fs.mkdirSync(path.dirname(FILE), { recursive: true });
    fs.writeFileSync(tmp, JSON.stringify({ version: FILE_VERSION, days }));
    fs.renameSync(tmp, FILE);
    return true;
  } catch (error) {
    log('save failed on', FILE, '-', error.message, '(stats stay in RAM)');
    try { fs.unlinkSync(tmp); } catch {}
    return false;
  }
}

module.exports = { FILE, readDays, writeDays, log };
