'use strict';

const boards = require('../boards');
const { registerValidator, framesToMs } = require('../run-validate');
const { loadPureScript } = require('../pure-scripts');
const { registerApiRoute } = require('../http-api');
const { checkShiftLog } = require('./shift');

const { challengeById, currentChallengeIds, isChallengeRetained } = loadPureScript(
  'challenges/challenge-def.js', ['challengeById', 'currentChallengeIds', 'isChallengeRetained'],
);
const { MUTATORS } = loadPureScript('runs/mutators.js', ['MUTATORS']);

const CHALLENGE_KINDS = ['daily', 'weekly'];
const MINUTE_MS = 60_000;
const ELAPSED_EARLY_SLACK_MS = 5_000;
const ELAPSED_PAUSE_BUDGET_MS = 30 * MINUTE_MS;
const TIGHT_CLOCK_TIMER_SCALE = MUTATORS.tightClock.tuning.jobTimerScale;

for (const kind of CHALLENGE_KINDS) boards.defineBoardKind(kind, { order: 'desc', maxEntries: 100 });

function plainChallenge(def) {
  return def ? JSON.parse(JSON.stringify(def)) : null;
}

function currentChallenge(kind, nowMs) {
  return plainChallenge(challengeById(currentChallengeIds(nowMs)[kind]));
}

function sameSet(first, second) {
  if (!Array.isArray(first) || !Array.isArray(second) || first.length !== second.length) return false;
  const secondIds = new Set(second);
  return secondIds.size === new Set(first).size && first.every(mutatorId => secondIds.has(mutatorId));
}

function checkStart(body, nowMs) {
  const def = currentChallenge(body.mode, nowMs);
  if (!def || body.challengeId !== def.id) return { ok: false, error: 'challenge_not_current', status: 409 };
  const mutatorsDiffer = body.mutators != null && !sameSet(body.mutators, def.mutators);
  if (body.roomCode !== def.roomCode || body.job !== def.job || mutatorsDiffer) {
    return { ok: false, error: 'challenge_mismatch', status: 400 };
  }
  return { ok: true };
}

function pruneChallengeBoards(nowMs) {
  const expiredIds = CHALLENGE_KINDS
    .flatMap(kind => boards.listBoards(`${kind}:`))
    .filter(boardId => !isChallengeRetained(boardId, nowMs));
  for (const boardId of expiredIds) boards.deleteBoard(boardId);
  return expiredIds;
}

function validateChallenge({ run, log, now }) {
  const def = plainChallenge(challengeById(run.challengeId));
  if (!def || def.kind !== run.mode) return { ok: false, reason: 'challenge' };
  if (!isChallengeRetained(run.challengeId, now)) return { ok: false, reason: 'expired' };
  if (!log || typeof log !== 'object' || !sameSet(log.mutators, def.mutators) || log.minutes !== def.minutes) {
    return { ok: false, reason: 'shape' };
  }
  const shiftMs = def.minutes * MINUTE_MS;
  const elapsedMs = now - run.startedAt;
  if (elapsedMs < shiftMs - ELAPSED_EARLY_SLACK_MS || elapsedMs > shiftMs + ELAPSED_PAUSE_BUDGET_MS) {
    return { ok: false, reason: 'elapsed' };
  }
  const timerScale = def.mutators.includes('tightClock') ? TIGHT_CLOCK_TIMER_SCALE : 1;
  const verdict = checkShiftLog(log, { ...run, job: def.job, roomCode: def.roomCode, mutators: log.mutators },
    { timerScale, minutes: def.minutes });
  if (!verdict.ok) return verdict;
  pruneChallengeBoards(now);
  return { ok: true, value: verdict.score, ms: framesToMs(log.frames), boards: [def.id], meta: { jobs: verdict.jobs } };
}

function readChallenges(req, res, { now }) {
  return { ok: true, now, daily: currentChallenge('daily', now), weekly: currentChallenge('weekly', now) };
}

for (const kind of CHALLENGE_KINDS) registerValidator(kind, { validate: validateChallenge, checkStart });
registerApiRoute('GET', '/challenges', readChallenges, 'challenges');
pruneChallengeBoards(Date.now());

module.exports = { checkStart, validateChallenge, pruneChallengeBoards, currentChallenge, sameSet };
