'use strict';

const fs = require('node:fs');
const path = require('node:path');

const FILE = process.env.GHOSTS_FILE || path.join(__dirname, 'data', 'ghosts.json');
const SAVE_DEBOUNCE_MS = 5_000;
const BOARD_ID_PATTERN = /^race:[A-Z0-9]{4,12}:\d{1,2}(:v\d{1,3})?$/;

const log = (...parts) => console.log(new Date().toISOString(), '[ghosts]', ...parts);

const FILE_VERSION = 2;

const ghosts = new Map();
let dirty = false, saveTimer = null, ioBroken = false;

const isSplitList = splits => Array.isArray(splits) && splits.length > 0 && splits.every(Number.isInteger);

function isStoredGhost(boardId, key, entry) {
  return BOARD_ID_PATTERN.test(boardId) && typeof key === 'string' && key.length > 0 && Boolean(entry)
    && typeof entry.name === 'string' && typeof entry.ghost === 'string' && Number.isFinite(entry.ms)
    && Number.isFinite(entry.at) && isSplitList(entry.splits);
}

function ghostsFor(boardId) {
  const board = ghosts.get(boardId);
  if (!board) return [];
  return [...board.values()].sort((first, second) => first.ms - second.ms || first.at - second.at)
    .map(entry => ({ ...entry, splits: entry.splits.slice() }));
}

function storeGhost(boardId, key, { name, ms, at, ghost, splits }) {
  const entry = { name, ms, at, ghost, splits };
  if (!isStoredGhost(boardId, key, entry)) return false;
  if (!ghosts.has(boardId)) ghosts.set(boardId, new Map());
  ghosts.get(boardId).set(key, { ...entry, splits: splits.slice() });
  touch();
  return true;
}

function keepGhosts(boardId, keys) {
  const board = ghosts.get(boardId);
  if (!board) return;
  const stale = [...board.keys()].filter(key => !keys.includes(key));
  if (!stale.length) return;
  stale.forEach(key => board.delete(key));
  if (!board.size) ghosts.delete(boardId);
  touch();
}

function serializedGhosts() {
  return Object.fromEntries([...ghosts].map(([boardId, board]) => [boardId, Object.fromEntries(board)]));
}

function loadBoard(boardId, board) {
  if (!board || typeof board !== 'object' || Array.isArray(board)) return;
  Object.entries(board)
    .filter(([key, entry]) => isStoredGhost(boardId, key, entry))
    .forEach(([key, { name, ms, at, ghost, splits }]) => {
      if (!ghosts.has(boardId)) ghosts.set(boardId, new Map());
      ghosts.get(boardId).set(key, { name, ms, at, ghost, splits: splits.slice() });
    });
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
    fs.writeFileSync(tmp, JSON.stringify({ v: FILE_VERSION, savedAt: Date.now(), ghosts: serializedGhosts() }));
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
  if (data.v !== FILE_VERSION) { log('ghost file version', data.v, 'has no splits, starting empty'); return; }
  Object.entries(data.ghosts).forEach(([boardId, board]) => loadBoard(boardId, board));
  log(ghosts.size, 'ghost boards loaded from', FILE);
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

module.exports = { ghostsFor, storeGhost, keepGhosts, flush, save, _reset, FILE };
