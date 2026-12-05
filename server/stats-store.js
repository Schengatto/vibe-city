'use strict';

const runs = require('./runs');
const statsFile = require('./stats-file');

const STATS_EVENTS = ['visit', 'name_set', 'match_start', 'car_entered', 'run_end', 'installed'];
const STATS_LANGS = ['it', 'en'];
const STATS_KEEP_DAYS = 400;
const STATS_MAX_DAILY_KEYS = 200000;
const SAVE_DEBOUNCE_MS = 5_000;
const DAY_MS = 86_400_000;
const DAY_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const DEDUPE_KEY_LENGTH = 16;
const RATE_SCALE = 1000;
const RETURN_D1_GAP = 1;
const RETURN_D7_GAP = 7;

const days = new Map();
let dedupeDay = '', dedupeKeys = new Set(), maxKeys = STATS_MAX_DAILY_KEYS;
let dirty = false, saveTimer = null, ioBroken = false;

const dayOf = nowMs => new Date(nowMs).toISOString().slice(0, 10);
const dayGap = (laterDay, earlierDay) => Math.round((Date.parse(laterDay) - Date.parse(earlierDay)) / DAY_MS);
const zeroCounts = keys => Object.fromEntries(keys.map(key => [key, 0]));
const toCount = value => (Number.isFinite(value) && value > 0 ? Math.floor(value) : 0);
const toCounts = (raw, keys) => Object.fromEntries(keys.map(key => [key, toCount(raw?.[key])]));
const toRate = (count, total) => (total ? Math.round((count / total) * RATE_SCALE) / RATE_SCALE : null);

function emptyRecord() {
  return {
    newIds: 0, newByLang: zeroCounts(STATS_LANGS), newTouch: 0,
    events: zeroCounts(STATS_EVENTS), newEvents: zeroCounts(STATS_EVENTS), returnD1: 0, returnD7: 0,
  };
}
function sanitizeRecord(raw) {
  return {
    newIds: toCount(raw.newIds), newByLang: toCounts(raw.newByLang, STATS_LANGS), newTouch: toCount(raw.newTouch),
    events: toCounts(raw.events, STATS_EVENTS), newEvents: toCounts(raw.newEvents, STATS_EVENTS),
    returnD1: toCount(raw.returnD1), returnD7: toCount(raw.returnD7),
  };
}
function recordFor(day) {
  if (!days.has(day)) days.set(day, emptyRecord());
  return days.get(day);
}

function claimDedupeKey(serverDay, { id, event }) {
  if (serverDay !== dedupeDay) { dedupeDay = serverDay; dedupeKeys = new Set(); }
  const key = runs.keyedHash(`${serverDay}|${id}|${event}`).slice(0, DEDUPE_KEY_LENGTH);
  if (dedupeKeys.has(key)) return 'duplicate';
  if (dedupeKeys.size >= maxKeys) return 'capped';
  dedupeKeys.add(key);
  return 'counted';
}

function countNewVisit(record, { lang, touch }) {
  record.newIds++;
  record.newByLang[lang]++;
  if (touch) record.newTouch++;
}
function countReturn(day0, serverDay) {
  const gap = dayGap(serverDay, day0);
  if (gap === RETURN_D1_GAP) recordFor(day0).returnD1++;
  if (gap === RETURN_D7_GAP) recordFor(day0).returnD7++;
}
function countEvent(payload, serverDay) {
  const { event, day0 } = payload;
  const record = recordFor(serverDay);
  record.events[event]++;
  if (day0 >= serverDay) {
    record.newEvents[event]++;
    if (event === 'visit') countNewVisit(record, payload);
  }
  if (event === 'visit') countReturn(day0, serverDay);
}

function recordEvent(payload, nowMs) {
  const serverDay = dayOf(nowMs);
  const claim = claimDedupeKey(serverDay, payload);
  if (claim !== 'counted') return claim;
  countEvent(payload, serverDay);
  scheduleSave();
  return claim;
}

function summarizeDay(day) {
  const record = days.get(day) || emptyRecord();
  return {
    day, ...structuredClone(record),
    d1Rate: toRate(record.returnD1, record.newIds), d7Rate: toRate(record.returnD7, record.newIds),
  };
}
function summary(dayCount, nowMs) {
  return Array.from({ length: dayCount }, (_, offset) => summarizeDay(dayOf(nowMs - offset * DAY_MS)));
}

function dropExpiredDays() {
  const oldestKept = dayOf(Date.now() - STATS_KEEP_DAYS * DAY_MS);
  for (const day of days.keys()) if (day < oldestKept) days.delete(day);
}
function scheduleSave() {
  dirty = true;
  if (saveTimer || ioBroken) return;
  saveTimer = setTimeout(() => { saveTimer = null; save(); }, SAVE_DEBOUNCE_MS);
  saveTimer.unref?.();
}
function save() {
  if (!dirty || ioBroken) return;
  dropExpiredDays();
  if (statsFile.writeDays(Object.fromEntries(days))) dirty = false;
  else ioBroken = true;
}
function flush() {
  clearTimeout(saveTimer); saveTimer = null;
  save();
}

function load() {
  for (const [day, raw] of Object.entries(statsFile.readDays())) {
    if (DAY_PATTERN.test(day) && raw && typeof raw === 'object') days.set(day, sanitizeRecord(raw));
  }
  statsFile.log(days.size, 'days loaded from', statsFile.FILE);
}
function _reset({ maxKeys: keyCap = STATS_MAX_DAILY_KEYS } = {}) {
  days.clear();
  dedupeDay = ''; dedupeKeys = new Set(); maxKeys = keyCap;
  dirty = false; ioBroken = false;
  clearTimeout(saveTimer); saveTimer = null;
}

load();

module.exports = {
  recordEvent, summary, flush, _reset, dayOf,
  FILE: statsFile.FILE, STATS_EVENTS, STATS_LANGS, STATS_KEEP_DAYS, STATS_MAX_DAILY_KEYS,
};
