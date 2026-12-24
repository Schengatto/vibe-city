'use strict';

const boards = require('./boards');
const runs = require('./runs');
const { hasValidator, validatorFor, validateRun, isInt } = require('./run-validate');
const { hashIp, chargeGlobalBucket } = require('./rate-limit');
const { finishWithReplay, pendingAnswer } = require('./replay-flow');
const { SHIFT_JOBS } = require('./shift-jobs');

const DEFAULT_BOARD_LIMIT = 20;
const MAX_BOARD_LIMIT = 50;
const MAX_MUTATORS = 8;
const DEFAULT_MAX_LOG_BYTES = 65_536;
const MAX_RACE_INDEX = 15;
const MAX_RAW_NAME_LENGTH = 64;
const ROOM_CODE_PATTERN = /^[A-Z0-9]{4,12}$/;
const CHALLENGE_ID_PATTERN = /^(daily:\d{4}-\d{2}-\d{2}|weekly:\d{4}-W\d{2})$/;
const MUTATOR_ID_PATTERN = /^[a-zA-Z0-9]{1,24}$/;
const NAME_PATTERN = /^[\p{L}\p{N} ._'-]{1,14}$/u;
const FORMAT_CHARS_PATTERN = /\p{Cf}/u;
const START_CHECK_ERRORS = new Set(['challenge_mismatch', 'challenge_not_current', 'mutators_not_allowed', 'race_unknown', 'event_closed', 'stale_build']);
const BAD_REQUEST = Object.freeze({ ok: false, error: 'bad_request' });
const VALIDATOR_FAILURE = Object.freeze({ ok: false, reason: 'validator_error' });

const log = (...parts) => console.log(new Date().toISOString(), '[api]', ...parts);

function normalizeName(raw) {
  if (typeof raw !== 'string' || raw.length > MAX_RAW_NAME_LENGTH) return null;
  const composed = raw.normalize('NFC');
  if (FORMAT_CHARS_PATTERN.test(composed)) return null;
  const name = composed.replace(/[ \t]+/g, ' ').replace(/^ | $/g, '');
  return NAME_PATTERN.test(name) ? name : null;
}
function matches(pattern, value) { return typeof value === 'string' && pattern.test(value); }

function startRun(req, res, { body, now }) {
  const { mode, job, challengeId, race, mutators } = body;
  if (!hasValidator(mode)) return { ok: false, error: 'unsupported_mode' };
  const roomCode = typeof body.roomCode === 'string' ? body.roomCode.toUpperCase() : '';
  if (!ROOM_CODE_PATTERN.test(roomCode)) return BAD_REQUEST;
  if ((mode === 'shift' || job != null) && !SHIFT_JOBS.includes(job)) return BAD_REQUEST;
  if (challengeId != null && !matches(CHALLENGE_ID_PATTERN, challengeId)) return BAD_REQUEST;
  if (race != null && !isInt(race, 0, MAX_RACE_INDEX)) return BAD_REQUEST;
  if (mutators != null && !(Array.isArray(mutators) && mutators.length <= MAX_MUTATORS
      && mutators.every(mutatorId => matches(MUTATOR_ID_PATTERN, mutatorId)))) return BAD_REQUEST;
  const { checkStart } = validatorFor(mode);
  if (checkStart) {
    const verdict = checkStart({ ...body, roomCode }, now);
    if (!verdict || !verdict.ok) return { ok: false, error: START_CHECK_ERRORS.has(verdict && verdict.error) ? verdict.error : 'bad_request' };
  }
  const issued = runs.issue({ mode, job, roomCode, challengeId, race, mutators }, now);
  return issued.token.length > runs.MAX_TOKEN_LENGTH ? BAD_REQUEST : { ok: true, ...issued };
}

function logBytesExceeded(runLog, maxLogBytes) {
  try { return Buffer.byteLength(JSON.stringify(runLog ?? null)) > (maxLogBytes || DEFAULT_MAX_LOG_BYTES); } catch { return true; }
}
function runVerdict(ctx) {
  try { return validateRun(ctx) || { ok: false, reason: 'no_verdict' }; } catch (error) {
    log('validator-error', ctx.run.mode, error && error.message);
    return VALIDATOR_FAILURE;
  }
}
function writeBoards(verdict, name, now) {
  const boardResults = verdict.boards.map(boardId => ({
    id: boardId,
    ...(boards.submit(boardId, { name, value: verdict.value, ms: verdict.ms, at: now, meta: verdict.meta })
      || { rank: null, best: null, improved: false }),
    total: boards.top(boardId, 1).total,
  }));
  return { ok: true, value: verdict.value, boards: boardResults };
}

function consumeWith(run, response) {
  runs.consumeRun(run, response);
  return response;
}

function submitRun(req, res, { body, now, ip }) {
  const verified = runs.verify(body.token, now);
  if (!verified.ok) return verified;
  chargeGlobalBucket('submit', now);
  const { run } = verified;
  const known = runs.storedResponse(run) || pendingAnswer(run);
  if (known) return known;
  const name = normalizeName(body.name);
  if (!name) return { ok: false, error: 'bad_name' };
  if (logBytesExceeded(body.log, validatorFor(run.mode)?.maxLogBytes)) return { ok: false, error: 'too_large' };
  const verdict = runVerdict({ run, log: body.log, name, now });
  if (verdict === VALIDATOR_FAILURE) return { ok: false, error: 'server_error' };
  if (!verdict.ok) {
    log('run-rejected', run.mode, verdict.reason, hashIp(ip));
    return consumeWith(run, { ok: false, error: 'rejected' });
  }
  const acceptRun = value => consumeWith(run, writeBoards({ ...verdict, value }, name, now));
  return finishWithReplay({ run, log: body.log, replay: body.replay, verdict, ip, userAgent: req?.headers?.['user-agent'], acceptRun });
}

function runStatus(req, res, { body, now }) {
  const verified = runs.verify(body.token, now);
  if (!verified.ok) return verified;
  return runs.storedResponse(verified.run) || pendingAnswer(verified.run) || { ok: false, error: 'unknown_run' };
}

function boardLimit(rawLimit) {
  const limit = Number.parseInt(rawLimit, 10);
  return Number.isFinite(limit) ? Math.max(1, Math.min(MAX_BOARD_LIMIT, limit)) : DEFAULT_BOARD_LIMIT;
}
function readBoard(req, res, { query }) {
  const result = boards.top(query.get('id'), boardLimit(query.get('limit')), normalizeName(query.get('name')));
  return result.ok ? result : BAD_REQUEST;
}

module.exports = { startRun, submitRun, runStatus, readBoard, normalizeName, DEFAULT_MAX_LOG_BYTES };
