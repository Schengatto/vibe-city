'use strict';

const fs = require('node:fs');
const path = require('node:path');

const FILE = process.env.GHOSTS_FILE || path.join(__dirname, 'data', 'ghosts.json');
const SAVE_DEBOUNCE_MS = 5_000;
const BOARD_ID_PATTERN = /^race:[A-Z0-9]{4,12}:\d{1,2}$/;

const log = (...parts) => console.log(new Date().toISOString(), '[ghosts]', ...parts);

const ghosts = new Map();
let dirty = false, saveTimer = null, ioBroken = false;

function isStoredGhost(boardId, entry) {
  return BOARD_ID_PATTERN.test(boardId) && Boolean(entry) && typeof entry.name === 'string'
    && typeof entry.ghost === 'string' && Number.isFinite(entry.ms) && Number.isFinite(entry.at);
}

function ghostFor(boardId) {
  const entry = ghosts.get(boardId);
  return entry ? { ...entry } : null;
}

function storeGhost(boardId, { name, ms, at, ghost }) {
  const entry = { name, ms, at, ghost };
  if (!isStoredGhost(boardId, entry)) return false;
  ghosts.set(boardId, entry);
  touch();
  return true;
}

function touch() {
  dirty = true;
  if (saveTimer || ioBroken) return;
  saveTimer = setTimeout(() => { saveTimer = null; save(); }, SAVE_DEBOUNCE_MS);
  saveTimer.unref?.();
}

function save() {
  if (!dirty || ioBroken) return;
  const tmp = FILE + '.tmp';
  try {
    fs.mkdirSync(path.dirname(FILE), { recursive: true });
    fs.writeFileSync(tmp, JSON.stringify({ v: 1, savedAt: Date.now(), ghosts: Object.fromEntries(ghosts) }));
    fs.renameSync(tmp, FILE);
    dirty = false;
  } catch (error) {
    ioBroken = true;
    log('save failed on', FILE, '-', error.message, '(ghosts stay in RAM)');
    try { fs.unlinkSync(tmp); } catch {}
  }
}

function quarantineCorruptFile(reason) {
  const quarantined = `${FILE}.bad-${Date.now()}`;
  log('unreadable file', FILE, '-', reason, '(moved to', quarantined, ', starting empty)');
  try { fs.renameSync(FILE, quarantined); } catch {}
}

function load() {
  let data;
  try {
    data = JSON.parse(fs.readFileSync(FILE, 'utf8'));
  } catch (error) {
    if (error.code !== 'ENOENT') quarantineCorruptFile(error.message);
    return;
  }
  if (!data || typeof data !== 'object' || !data.ghosts || typeof data.ghosts !== 'object') {
    quarantineCorruptFile('unexpected shape');
    return;
  }
  Object.entries(data.ghosts)
    .filter(([boardId, entry]) => isStoredGhost(boardId, entry))
    .forEach(([boardId, { name, ms, at, ghost }]) => ghosts.set(boardId, { name, ms, at, ghost }));
  log(ghosts.size, 'ghosts loaded from', FILE);
}

function flush() {
  clearTimeout(saveTimer); saveTimer = null;
  save();
}

function _reset() {
  ghosts.clear();
  dirty = false; ioBroken = false;
  clearTimeout(saveTimer); saveTimer = null;
}

load();

module.exports = { ghostFor, storeGhost, flush, save, _reset, FILE };
