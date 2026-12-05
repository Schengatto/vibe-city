const CAREER_RECORD_CAP = 1e9;
const CAREER_JOB_KINDS = ['taxi', 'pizza', 'ambulance', 'patrol', 'fire'];
const CAREER_RUN_MODES = ['shift', 'daily', 'weekly', 'survival', 'race'];
const CAREER_MEDAL_KINDS = ['gold', 'silver', 'bronze'];
const CAREER_SESSION_SECONDS_MAX = 14400;
const CAREER_SCALAR_FIELDS = ['runsCompleted', 'jobsDone', 'jobsFailed', 'tips', 'newBests', 'bestCombo', 'mpMatches', 'mpWins', 'mpKills', 'playSeconds', 'goalsDone', 'daysPlayed'];
const CAREER_COUNTER_GROUPS = { runs: CAREER_RUN_MODES, jobsByKind: CAREER_JOB_KINDS, medals: CAREER_MEDAL_KINDS };
const CAREER_DAY_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

function careerDayId(ms) {
  return new Date(ms).toISOString().slice(0, 10);
}

function careerZeroCounters(keys) {
  return Object.fromEntries(keys.map(key => [key, 0]));
}

function emptyCareerRecord() {
  const record = { v: 1, firstDay: null, lastDay: null };
  for (const field of CAREER_SCALAR_FIELDS) record[field] = 0;
  for (const [group, keys] of Object.entries(CAREER_COUNTER_GROUPS)) record[group] = careerZeroCounters(keys);
  return record;
}

function careerIsCounter(value) {
  return Number.isInteger(value) && value >= 0 && value <= CAREER_RECORD_CAP;
}

function careerSanitizeCounters(source, keys) {
  if (source === undefined) return careerZeroCounters(keys);
  if (source === null || typeof source !== 'object' || Array.isArray(source)) return null;
  const counters = {};
  for (const key of keys) {
    const value = source[key] === undefined ? 0 : source[key];
    if (!careerIsCounter(value)) return null;
    counters[key] = value;
  }
  return counters;
}

function careerSanitizeDay(value) {
  if (value === undefined || value === null) return null;
  return typeof value === 'string' && CAREER_DAY_PATTERN.test(value) ? value : undefined;
}

function sanitizeCareerRecord(value) {
  if (value === null || typeof value !== 'object' || Array.isArray(value) || value.v !== 1) return null;
  const record = emptyCareerRecord();
  for (const field of CAREER_SCALAR_FIELDS) {
    const amount = value[field] === undefined ? 0 : value[field];
    if (!careerIsCounter(amount)) return null;
    record[field] = amount;
  }
  for (const [group, keys] of Object.entries(CAREER_COUNTER_GROUPS)) {
    record[group] = careerSanitizeCounters(value[group], keys);
    if (record[group] === null) return null;
  }
  record.firstDay = careerSanitizeDay(value.firstDay);
  record.lastDay = careerSanitizeDay(value.lastDay);
  return record.firstDay === undefined || record.lastDay === undefined ? null : record;
}

function careerBump(current, amount) {
  return Math.min(CAREER_RECORD_CAP, current + amount);
}

function careerCloneRecord(record) {
  return { ...record, runs: { ...record.runs }, jobsByKind: { ...record.jobsByKind }, medals: { ...record.medals } };
}

function careerNonNegativeInteger(value) {
  return Number.isFinite(value) && value > 0 ? Math.floor(value) : 0;
}

function careerApplyRunEnd(draft, payload) {
  if (!CAREER_RUN_MODES.includes(payload.mode)) return false;
  draft.runs[payload.mode] = careerBump(draft.runs[payload.mode], 1);
  if (payload.complete === true) draft.runsCompleted = careerBump(draft.runsCompleted, 1);
  if (CAREER_MEDAL_KINDS.includes(payload.medal)) draft.medals[payload.medal] = careerBump(draft.medals[payload.medal], 1);
  if (payload.newBest === true) draft.newBests = careerBump(draft.newBests, 1);
  return true;
}

function careerApplyJobComplete(draft, payload) {
  if (!CAREER_JOB_KINDS.includes(payload.job)) return false;
  draft.jobsDone = careerBump(draft.jobsDone, 1);
  draft.jobsByKind[payload.job] = careerBump(draft.jobsByKind[payload.job], 1);
  if (payload.tip > 0) draft.tips = careerBump(draft.tips, 1);
  return true;
}

function careerApplyJobFail(draft) {
  draft.jobsFailed = careerBump(draft.jobsFailed, 1);
  return true;
}

function careerApplyComboChange(draft, payload) {
  const multiplier = careerNonNegativeInteger(payload.multiplier);
  if (multiplier <= draft.bestCombo) return false;
  draft.bestCombo = Math.min(multiplier, CAREER_RECORD_CAP);
  return true;
}

function careerApplyMatchEnd(draft, payload) {
  if (payload.reason !== 'time') return false;
  draft.mpMatches = careerBump(draft.mpMatches, 1);
  draft.mpKills = careerBump(draft.mpKills, careerNonNegativeInteger(payload.kills));
  if (payload.place === 1 && payload.players >= 2) draft.mpWins = careerBump(draft.mpWins, 1);
  return true;
}

function careerApplyGoalDone(draft) {
  draft.goalsDone = careerBump(draft.goalsDone, 1);
  return true;
}

function careerApplyPlaySeconds(draft, payload) {
  const seconds = Math.min(careerNonNegativeInteger(payload.seconds), CAREER_SESSION_SECONDS_MAX);
  if (seconds === 0) return false;
  draft.playSeconds = careerBump(draft.playSeconds, seconds);
  return true;
}

const CAREER_EVENT_HANDLERS = {
  'run:end': careerApplyRunEnd,
  'job:complete': careerApplyJobComplete,
  'job:fail': careerApplyJobFail,
  'combo:change': careerApplyComboChange,
  'match:end': careerApplyMatchEnd,
  'goal:done': careerApplyGoalDone,
  'play:seconds': careerApplyPlaySeconds,
};

function careerStampDay(draft, dayId) {
  if (!CAREER_DAY_PATTERN.test(dayId) || draft.lastDay === dayId) return;
  draft.daysPlayed = careerBump(draft.daysPlayed, 1);
  draft.firstDay = draft.firstDay || dayId;
  draft.lastDay = dayId;
}

function applyRecordEvent(record, type, payload, dayId) {
  if (!Object.prototype.hasOwnProperty.call(CAREER_EVENT_HANDLERS, type)) return record;
  const draft = careerCloneRecord(record);
  if (!CAREER_EVENT_HANDLERS[type](draft, payload || {})) return record;
  careerStampDay(draft, dayId);
  return draft;
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = { CAREER_RECORD_CAP, CAREER_JOB_KINDS, CAREER_RUN_MODES, careerDayId, emptyCareerRecord, sanitizeCareerRecord, applyRecordEvent };
}
