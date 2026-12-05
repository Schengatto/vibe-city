'use strict';

const stats = require('./stats-store');
const { isAdminToken } = require('./arena-admin');
const { registerApiRoute } = require('./http-api');

const BODY_KEYS = ['id', 'day0', 'event', 'lang', 'touch'];
const ID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const DAY_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const BEARER_PATTERN = /^Bearer (\S+)$/i;
const DAYS_PATTERN = /^\d{1,3}$/;
const DAY_MS = 86_400_000;
const DEFAULT_SUMMARY_DAYS = 30;
const BAD_REQUEST = Object.freeze({ ok: false, error: 'bad_request' });
const BAD_TOKEN = Object.freeze({ ok: false, error: 'bad_token' });

function isRealDay(text) {
  if (typeof text !== 'string' || !DAY_PATTERN.test(text)) return false;
  const parsed = Date.parse(`${text}T00:00:00Z`);
  return !Number.isNaN(parsed) && stats.dayOf(parsed) === text;
}
function isDayInRange(day, nowMs) {
  return isRealDay(day)
    && day >= stats.dayOf(nowMs - stats.STATS_KEEP_DAYS * DAY_MS)
    && day <= stats.dayOf(nowMs + DAY_MS);
}
function hasExactKeys(body) {
  const keys = Object.keys(body);
  return keys.length === BODY_KEYS.length && BODY_KEYS.every(key => keys.includes(key));
}

function validateStatsEvent(body, nowMs) {
  if (!body || typeof body !== 'object' || Array.isArray(body) || !hasExactKeys(body)) return null;
  const { id, day0, event, lang, touch } = body;
  const isValid = typeof id === 'string' && ID_PATTERN.test(id)
    && isDayInRange(day0, nowMs)
    && stats.STATS_EVENTS.includes(event)
    && stats.STATS_LANGS.includes(lang)
    && typeof touch === 'boolean';
  return isValid ? { id, day0, event, lang, touch } : null;
}

function recordStatsEvent(req, res, { body, now }) {
  const payload = validateStatsEvent(body, now);
  if (!payload) return BAD_REQUEST;
  stats.recordEvent(payload, now);
  return { ok: true };
}

function parseDayCount(rawDays) {
  if (rawDays === null) return DEFAULT_SUMMARY_DAYS;
  const dayCount = DAYS_PATTERN.test(rawDays) ? Number(rawDays) : 0;
  return dayCount >= 1 && dayCount <= stats.STATS_KEEP_DAYS ? dayCount : 0;
}

function readSummary(req, res, { query, now }) {
  const bearer = BEARER_PATTERN.exec(String(req.headers.authorization || ''));
  if (!bearer || !isAdminToken(bearer[1])) return BAD_TOKEN;
  const dayCount = parseDayCount(query.get('days'));
  if (!dayCount) return BAD_REQUEST;
  return { ok: true, days: stats.summary(dayCount, now) };
}

registerApiRoute('POST', '/stats/event', recordStatsEvent, 'statsEvent');
registerApiRoute('GET', '/stats/summary', readSummary, 'statsSummary');

module.exports = { validateStatsEvent };
