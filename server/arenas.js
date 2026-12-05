'use strict';

const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { findEvictableId } = require('./arena-eviction');

const FILE = process.env.ARENAS_FILE || path.join(__dirname, 'data', 'arenas.json');
const SAVE_DEBOUNCE_MS = 5_000;
const MAX_ARENAS = 1000;
const MAX_ARENAS_PER_OWNER = 20;
const MAX_JSON_CHARS = 16384;
const DEFAULT_LIMIT = 50;
const MAX_LIMIT = 100;
const ID_PATTERN = /^[0-9a-z]{12}$/;
const TOKEN_HASH_PATTERN = /^[0-9a-f]{64}$/;

const log = (...parts) => console.log(new Date().toISOString(), '[arenas]', ...parts);

const arenas = new Map();
let dirty = false, saveTimer = null, ioBroken = false;

function hashToken(token) { return crypto.createHash('sha256').update(token).digest('hex'); }
function isValidEntry(id, stored) {
  return ID_PATTERN.test(id) && Boolean(stored)
    && typeof stored.json === 'string' && stored.json.length <= MAX_JSON_CHARS
    && typeof stored.tokenHash === 'string' && TOKEN_HASH_PATTERN.test(stored.tokenHash)
    && typeof stored.name === 'string' && typeof stored.size === 'string' && typeof stored.ownerKey === 'string'
    && Number.isFinite(stored.plays) && Number.isFinite(stored.created);
}
function tokenMatches(token, tokenHash) {
  if (typeof token !== 'string') return false;
  const given = Buffer.from(hashToken(token));
  const expected = Buffer.from(tokenHash);
  return given.length === expected.length && crypto.timingSafeEqual(given, expected);
}
function countOwnedBy(ownerKey) {
  let count = 0;
  for (const stored of arenas.values()) if (stored.ownerKey === ownerKey) count++;
  return count;
}

function lookup(id) {
  const stored = arenas.get(id);
  if (!stored) return null;
  return { json: stored.json, name: stored.name, size: stored.size, plays: stored.plays, created: stored.created };
}
function clampLimit(limit) {
  if (!Number.isFinite(limit)) return DEFAULT_LIMIT;
  return Math.min(MAX_LIMIT, Math.max(1, Math.floor(limit)));
}
function list(limit) {
  return [...arenas.entries()]
    .map(([id, stored]) => ({ id, name: stored.name, size: stored.size, plays: stored.plays, created: stored.created }))
    .sort((left, right) => right.created - left.created)
    .slice(0, clampLimit(limit));
}
function capacityError(ownerKey, now) {
  if (arenas.size >= MAX_ARENAS && findEvictableId(arenas, now) === null) return 'store_full';
  if (countOwnedBy(ownerKey) >= MAX_ARENAS_PER_OWNER) return 'owner_full';
  return null;
}
function evictOldestStale(now) {
  const id = findEvictableId(arenas, now);
  if (id === null) return;
  log('evicted', id, 'created', new Date(arenas.get(id).created).toISOString());
  arenas.delete(id);
}
function publish({ id, json, name, size, ownerKey, now }) {
  if (arenas.has(id)) return { ok: false, error: 'exists' };
  const error = capacityError(ownerKey, now);
  if (error) return { ok: false, error };
  if (arenas.size >= MAX_ARENAS) evictOldestStale(now);
  const token = crypto.randomBytes(24).toString('base64url');
  arenas.set(id, { json, name, size, plays: 0, created: now, tokenHash: hashToken(token), ownerKey });
  scheduleSave();
  return { ok: true, token };
}
function remove(id, token) {
  const stored = arenas.get(id);
  if (!stored) return 'not_found';
  if (!tokenMatches(token, stored.tokenHash)) return 'bad_token';
  arenas.delete(id);
  scheduleSave();
  return 'deleted';
}
function removeAsOperator(id) {
  if (!arenas.delete(id)) return 'not_found';
  scheduleSave();
  return 'deleted';
}
function recordPlay(id) {
  const stored = arenas.get(id);
  if (!stored) return false;
  stored.plays++;
  scheduleSave();
  return true;
}

function scheduleSave() {
  dirty = true;
  if (saveTimer || ioBroken) return;
  saveTimer = setTimeout(() => { saveTimer = null; save(); }, SAVE_DEBOUNCE_MS);
  saveTimer.unref?.();
}
function save() {
  if (!dirty || ioBroken) return;
  const data = { v: 1, arenas: Object.fromEntries(arenas) };
  const tmp = FILE + '.tmp';
  try {
    fs.mkdirSync(path.dirname(FILE), { recursive: true });
    fs.writeFileSync(tmp, JSON.stringify(data));
    fs.renameSync(tmp, FILE);
    dirty = false;
  } catch (error) {
    ioBroken = true;
    log('save failed on', FILE, '-', error.message, '(arenas stay in RAM)');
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
  if (!data || typeof data !== 'object' || !data.arenas || typeof data.arenas !== 'object' || Array.isArray(data.arenas)) {
    quarantineCorruptFile('unexpected shape');
    return;
  }
  for (const [id, stored] of Object.entries(data.arenas)) {
    if (arenas.size >= MAX_ARENAS) break;
    if (!isValidEntry(id, stored)) { log('skipped invalid entry', id); continue; }
    const { json, name, size, plays, created, tokenHash, ownerKey } = stored;
    arenas.set(id, { json, name, size, plays, created, tokenHash, ownerKey });
  }
  log(arenas.size, 'arenas loaded from', FILE);
}

function flush() {
  clearTimeout(saveTimer); saveTimer = null;
  save();
}
function _reset() {
  arenas.clear();
  dirty = false; ioBroken = false;
  clearTimeout(saveTimer); saveTimer = null;
}

load();

module.exports = {
  lookup, list, capacityError, publish, remove, removeAsOperator, recordPlay, flush, save, _reset,
  FILE, MAX_ARENAS, MAX_ARENAS_PER_OWNER, ID_PATTERN,
};
