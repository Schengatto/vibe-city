'use strict';

const boards = require('../boards');
const { registerValidator, framesToMs, checkElapsed, isInt, worldSize } = require('../run-validate');
const { loadPureScript } = require('../pure-scripts');
const { parseEvents, walkJobs, sameMutators, LOG_VERSION, FRAMES_PER_MINUTE, FRAME_SLACK, MAX_EVENTS } = require('./shift');
const { giftLogFailure } = require('./xmas-gift-checks');

const { XMAS_RULES, giftPoints, giftTimer, isXmasOpen, xmasEventYear, xmasBoardId } = loadPureScript('events/xmas-event.js',
  ['XMAS_RULES', 'giftPoints', 'giftTimer', 'isXmasOpen', 'xmasEventYear', 'xmasBoardId']);

const XMAS_ROOM_CODE = XMAS_RULES.roomCode;
const XMAS_FRAMES = XMAS_RULES.minutes * FRAMES_PER_MINUTE;
const XMAS_BOARD_RETAIN_DAYS = 400;
const NO_MUTATORS = Object.freeze([]);

const GIFT_RULE = Object.freeze({
  minDistance: XMAS_RULES.minDoorPx,
  maxDistance: XMAS_RULES.maxDoorPx,
  pay: () => XMAS_RULES.basePoints,
  payTolerance: 0,
  timer: distance => giftTimer(distance),
  tip: () => 0,
  pickup: false,
});

boards.defineBoardKind('xmas', { order: 'desc', maxEntries: XMAS_RULES.boardLimit, retainDays: XMAS_BOARD_RETAIN_DAYS });

function xmasHeaderFailure(log) {
  if (!log || typeof log !== 'object' || log.v !== LOG_VERSION || !Number.isInteger(log.rules)) return 'shape';
  if (log.job !== XMAS_RULES.job || log.minutes !== XMAS_RULES.minutes) return 'shape';
  if (!isInt(log.frames, XMAS_FRAMES - FRAME_SLACK, XMAS_FRAMES + FRAME_SLACK) || !Number.isInteger(log.score)) return 'shape';
  if (!sameMutators(log.mutators, NO_MUTATORS)) return 'shape';
  if (!Array.isArray(log.events) || log.events.length > MAX_EVENTS) return 'events';
  return null;
}

function checkXmasLog(log, run) {
  const headerReason = xmasHeaderFailure(log);
  if (headerReason) return { ok: false, reason: headerReason };
  const world = worldSize(run.roomCode);
  const events = parseEvents(log.events, log.frames, world);
  if (!events) return { ok: false, reason: 'events' };
  const { reason, completions } = walkJobs(events, GIFT_RULE, 1, world);
  if (reason) return { ok: false, reason };
  const giftReason = giftLogFailure(events);
  if (giftReason) return { ok: false, reason: giftReason };
  const score = completions.reduce((sum, { timerLeft, timerTotal }) => sum + giftPoints(timerLeft, timerTotal), 0);
  if (score !== log.score) return { ok: false, reason: 'score' };
  if (score <= 0) return { ok: false, reason: 'empty' };
  return { ok: true, score, gifts: completions.length };
}

const isXmasRunToken = run => run.roomCode === XMAS_ROOM_CODE && run.job == null && sameMutators(run.mutators, NO_MUTATORS);

function validateXmas({ run, log, now }) {
  if (!isXmasRunToken(run)) return { ok: false, reason: 'shape' };
  const year = xmasEventYear(run.startedAt);
  if (year === null) return { ok: false, reason: 'event_closed' };
  const verdict = checkXmasLog(log, run);
  if (!verdict.ok) return verdict;
  if (checkElapsed(log.frames, run, now)) return { ok: false, reason: 'elapsed' };
  return {
    ok: true,
    value: verdict.score,
    ms: framesToMs(log.frames),
    boards: [xmasBoardId(year)],
    meta: { gifts: verdict.gifts },
  };
}

const hasForeignStartFields = ({ job, challengeId, race }) => job != null || challengeId != null || race != null;

function checkXmasStart(body, now) {
  if (body.roomCode !== XMAS_ROOM_CODE || hasForeignStartFields(body)) return { ok: false, error: 'bad_request' };
  if (!isXmasOpen(now)) return { ok: false, error: 'event_closed' };
  return Array.isArray(body.mutators) && body.mutators.length ? { ok: false, error: 'mutators_not_allowed' } : { ok: true };
}

registerValidator('xmas', { validate: validateXmas, checkStart: checkXmasStart });

module.exports = { checkXmasLog, GIFT_RULE, XMAS_ROOM_CODE };
