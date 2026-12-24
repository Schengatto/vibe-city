'use strict';

const runs = require('./runs');
const { validatorFor } = require('./run-validate');
const { rateLimitKey } = require('./rate-limit');
const { createReplayQueue } = require('./replay-queue');
const { replayPool } = require('./replay-pool');
const { readReplayMode } = require('./replay-mode');
const { engineFamily, outcomeOf, recordOutcome, SKIPPED } = require('./replay-outcome');

const SERVER_BUSY = Object.freeze({ ok: false, error: 'server_busy', retryAfter: 30 });

const pendingRuns = new Map();
let queue = createReplayQueue({ run: replayPool.run });

const failureOf = error => ({ ok: false, reason: 'replay_failure', detail: error && error.message });
const isPending = submission => pendingRuns.get(submission.run.nonce) === submission;

function pendingAnswer(run) {
  if (!pendingRuns.has(run.nonce)) return null;
  return { ok: true, pending: true, position: Math.max(0, queue.position(run.nonce)) };
}

function refuseRun(run, error) {
  const response = { ok: false, error };
  runs.consumeRun(run, response);
  return response;
}

function settleAllPending() {
  const submissions = [...pendingRuns.values()];
  pendingRuns.clear();
  for (const submission of submissions) {
    try { submission.acceptRun(submission.verdict.value); } catch (error) {
      console.error(new Date().toISOString(), '[replay] settle-error', error && error.message);
    }
  }
}

function modeAfterSettling() {
  const mode = readReplayMode();
  if (mode !== 'enforce') settleAllPending();
  return mode;
}

function enqueue({ run, ip, replay }) {
  return queue.submit({ nonce: run.nonce, ipKey: rateLimitKey(ip), replay, shouldRun: () => modeAfterSettling() !== 'off' });
}

function settleJudged(submission, judgement) {
  if (!isPending(submission)) return;
  const { run, verdict, acceptRun } = submission;
  pendingRuns.delete(run.nonce);
  if (outcomeOf(judgement, verdict.value) === SKIPPED) return;
  if (judgement.ok) acceptRun(judgement.value);
  else refuseRun(run, 'rejected');
}

async function finishJob(submission, job) {
  let result, judgement;
  try {
    result = await job;
    modeAfterSettling();
    judgement = submission.validator.judge(submission, result);
    settleJudged(submission, judgement);
  } catch (error) {
    if (isPending(submission)) pendingRuns.delete(submission.run.nonce);
    judgement = failureOf(error);
  }
  recordOutcome(submission, judgement, result || undefined);
}

function startReplay(submission) {
  finishJob(submission, enqueue(submission));
}

function checkInShadow(submission) {
  try {
    const prepared = submission.validator.prepare(submission);
    if (!prepared.ok) return recordOutcome(submission, prepared);
    startReplay({ ...submission, replay: prepared.replay });
  } catch (error) {
    recordOutcome(submission, failureOf(error));
  }
}

function submitForVerification(submission) {
  const { run, validator } = submission;
  try {
    const prepared = validator.prepare(submission);
    if (!prepared.ok) {
      const response = refuseRun(run, prepared.reason === 'stale_build' ? 'stale_build' : 'rejected');
      recordOutcome(submission, prepared);
      return response;
    }
    const pendingSubmission = { ...submission, replay: prepared.replay };
    pendingRuns.set(run.nonce, pendingSubmission);
    startReplay(pendingSubmission);
  } catch (error) {
    pendingRuns.delete(run.nonce);
    if (!error || error.code !== 'server_busy') recordOutcome(submission, failureOf(error));
    return SERVER_BUSY;
  }
  return runs.storedResponse(run) || pendingAnswer(run) || SERVER_BUSY;
}

function finishWithReplay({ userAgent, log, ...submitted }) {
  const { run, verdict, acceptRun } = submitted;
  const validator = validatorFor(run.mode)?.replay;
  const replayMode = validator ? readReplayMode() : 'off';
  if (replayMode === 'off') return acceptRun(verdict.value);
  const submission = { ...submitted, log: { mutators: log.mutators, frames: log.frames }, validator, replayMode, engine: engineFamily(userAgent) };
  if (replayMode === 'enforce') return submitForVerification(submission);
  const response = acceptRun(verdict.value);
  setImmediate(checkInShadow, submission);
  return response;
}

const pendingReplayCount = () => pendingRuns.size;

function _setReplayPool(pool) {
  pendingRuns.clear();
  queue = createReplayQueue({ run: pool.run });
}

module.exports = { finishWithReplay, pendingAnswer, pendingReplayCount, _setReplayPool };
