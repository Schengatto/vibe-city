'use strict';

const fs = require('node:fs');
const path = require('node:path');

const REPLAY_OUTCOMES = Object.freeze(['replay-ok', 'replay-diverged', 'replay-score', 'replay-budget', 'replay-error', 'replay-crash', 'replay-shape', 'replay-missing', 'replay-toolong', 'replay-stale-build', 'replay-skipped']);
const REPLAY_ENGINES = Object.freeze(['chromium', 'firefox', 'webkit', 'other']);
const REPLAY_RUN_MODES = Object.freeze(['shift', 'daily', 'weekly']);
const COUNTED_REPLAY_MODES = Object.freeze(['shadow', 'enforce']);
const SAVE_DEBOUNCE_MS = 5000;
const KEPT_DAYS = 90;
const MS_PER_DAY = 86400000;
const DAY_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const TOTAL_KEYS = ['ticks', 'cpuMs'];
const MAX_KEYS = ['maxCpuMsPerTick', 'maxCpuMsRun'];

const log = (...parts) => console.log(new Date().toISOString(), '[replay-stats]', ...parts);
const fileOf = () => process.env.REPLAY_STATS_FILE || path.join(__dirname, 'data', 'replay-stats.json');
const isCount = value => typeof value === 'number' && Number.isFinite(value) && value >= 0;
const isPlainObject = value => Boolean(value) && typeof value === 'object' && !Array.isArray(value);
const countOrZero = value => (isCount(value) ? value : 0);
const dayOf = timestamp => new Date(timestamp).toISOString().slice(0, 10);
const emptyCell = () => ({ outcomes: {}, ticks: 0, cpuMs: 0, maxCpuMsPerTick: 0, maxCpuMsRun: 0 });

let days = {};
let loaded = false;
let dirty = false;
let saveTimer = null;
let writeFailed = false;
let unreadableFile = null;

function cellFrom(raw) {
  const cell = emptyCell();
  if (!raw || typeof raw !== 'object') return cell;
  for (const outcome of REPLAY_OUTCOMES) {
    if (isCount(raw.outcomes && raw.outcomes[outcome])) cell.outcomes[outcome] = raw.outcomes[outcome];
  }
  for (const key of [...TOTAL_KEYS, ...MAX_KEYS]) cell[key] = countOrZero(raw[key]);
  return cell;
}

function childrenFrom(raw, knownKeys, build) {
  const result = {};
  if (!raw || typeof raw !== 'object') return result;
  for (const key of knownKeys) {
    if (raw[key] && typeof raw[key] === 'object') result[key] = build(raw[key]);
  }
  return result;
}

const byReplayMode = raw => childrenFrom(raw, COUNTED_REPLAY_MODES, cellFrom);
const byRunMode = raw => childrenFrom(raw, REPLAY_RUN_MODES, byReplayMode);
const byEngine = raw => childrenFrom(raw, REPLAY_ENGINES, byRunMode);

function prune(now) {
  const oldestKept = dayOf(now - (KEPT_DAYS - 1) * MS_PER_DAY);
  for (const day of Object.keys(days)) if (day < oldestKept) delete days[day];
}

function freeQuarantineName(file) {
  let stamp = Date.now();
  while (fs.existsSync(`${file}.bad-${stamp}`)) stamp++;
  return `${file}.bad-${stamp}`;
}

function setAsideUnreadable() {
  if (!unreadableFile) return;
  const quarantined = freeQuarantineName(unreadableFile);
  try {
    fs.renameSync(unreadableFile, quarantined);
    log('unreadable stats file moved to', quarantined);
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
  }
  unreadableFile = null;
}

function load() {
  loaded = true;
  days = {};
  try {
    const raw = JSON.parse(fs.readFileSync(fileOf(), 'utf8'));
    if (!isPlainObject(raw) || !isPlainObject(raw.days)) throw new Error('unexpected shape');
    for (const day of Object.keys(raw.days)) {
      if (DAY_PATTERN.test(day)) days[day] = byEngine(raw.days[day]);
    }
    prune(Date.now());
  } catch (error) {
    if (error.code === 'ENOENT') return;
    log('stats file not loaded:', error.message);
    unreadableFile = fileOf();
    try { setAsideUnreadable(); } catch (renameError) { log('stats file not set aside:', renameError.message); }
  }
}

function flush() {
  if (saveTimer) { clearTimeout(saveTimer); saveTimer = null; }
  if (!dirty) return;
  const file = fileOf();
  const temporary = file + '.tmp';
  try {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    setAsideUnreadable();
    fs.writeFileSync(temporary, JSON.stringify({ v: 1, savedAt: Date.now(), days }));
    fs.renameSync(temporary, file);
    dirty = false;
    writeFailed = false;
  } catch (error) {
    if (!writeFailed) log('stats file not written:', error.message);
    writeFailed = true;
  }
}

function touch() {
  dirty = true;
  if (saveTimer) return;
  saveTimer = setTimeout(() => { saveTimer = null; flush(); }, SAVE_DEBOUNCE_MS);
  saveTimer.unref();
}

function cellFor(day, engine, runMode, replayMode) {
  const engines = days[day] || (days[day] = {});
  const runModes = engines[engine] || (engines[engine] = {});
  const replayModes = runModes[runMode] || (runModes[runMode] = {});
  return replayModes[replayMode] || (replayModes[replayMode] = emptyCell());
}

function record(entry, now = Date.now()) {
  const { engine, runMode, replayMode, outcome, ticks, cpuMs } = entry || {};
  if (!REPLAY_ENGINES.includes(engine) || !REPLAY_RUN_MODES.includes(runMode)) return;
  if (!COUNTED_REPLAY_MODES.includes(replayMode) || !REPLAY_OUTCOMES.includes(outcome)) return;
  if (!loaded) load();
  const timestamp = Number.isFinite(now) ? now : Date.now();
  const runTicks = countOrZero(ticks);
  const runCpuMs = countOrZero(cpuMs);
  const cell = cellFor(dayOf(timestamp), engine, runMode, replayMode);
  cell.outcomes[outcome] = (cell.outcomes[outcome] || 0) + 1;
  if (runTicks > 0) {
    cell.ticks += runTicks;
    cell.cpuMs += runCpuMs;
    cell.maxCpuMsPerTick = Math.max(cell.maxCpuMsPerTick, runCpuMs / runTicks);
  }
  cell.maxCpuMsRun = Math.max(cell.maxCpuMsRun, runCpuMs);
  prune(timestamp);
  touch();
}

function snapshot() {
  if (!loaded) load();
  return { v: 1, days: JSON.parse(JSON.stringify(days)) };
}

function _reset() {
  if (saveTimer) clearTimeout(saveTimer);
  saveTimer = null;
  days = {};
  loaded = false;
  dirty = false;
  writeFailed = false;
  unreadableFile = null;
}

module.exports = { record, flush, snapshot, _reset, REPLAY_OUTCOMES, REPLAY_ENGINES, REPLAY_RUN_MODES, COUNTED_REPLAY_MODES };
