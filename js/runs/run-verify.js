const RUN_REPLAY_MODES = ['shift', 'daily', 'weekly'];
const RUN_STATUS_POLL_MS = 3000;
const RUN_STATUS_POLL_CEILING_MS = 300000;
const RUN_BUSY_RETRIES = 3;
const RUN_BUSY_WAIT_SECONDS = 30;
const RUN_RATE_LIMIT_WAIT_SECONDS = 3;
const RUN_RETRY_AFTER_MIN_SECONDS = 1;
const RUN_RETRY_AFTER_MAX_SECONDS = 60;
const RUN_KEEP_POLLING_ERRORS = ['rate_limited', 'network', 'server_error'];
const RUN_VERIFY_KEYS = {
  verifying: 'board.status.verifying', verified: 'board.status.verified', notVerified: 'board.status.notVerified', busy: 'board.status.busy',
  tooLong: 'board.status.tooLong',
};
const RUN_OUTCOME_BY_ERROR = { stale_build: 'stale', server_busy: 'busy' };

let runVerifyController = null;

function replayBootHeader(config, recording) {
  return {
    roomCode: String(config.roomCode).toUpperCase(), peace: !violenceOn, minutes: config.minutes || SHIFT_MINUTES, police: policeOn,
    mutators: (config.mutators || []).slice(), mode: config.mode, job: config.job, challengeId: config.challengeId || null,
    rules: SHIFT_RULES_VERSION, view: recording.view.slice(), touch: recording.touch,
  };
}

async function replayFieldsFor(log, config, recording) {
  if (!log || !(log.score > 0) || !recording) return {};
  try {
    const boot = replayBootHeader(config, recording);
    return { replay: await packReplay({ build: runBuild(), frames: log.frames, boot, records: recording.records, hashes: recording.hashes }) };
  } catch {
    return {};
  }
}

async function submitShiftWithReplay(session, log, job, config, recording) {
  try {
    await submitShiftRun(session, log, job, await replayFieldsFor(log, config, recording));
  } catch (error) {
    console.error('replay submission failed', error);
  }
}

function retryAfterMs(answer, fallbackSeconds) {
  const seconds = answer.retryAfter || fallbackSeconds;
  return Math.min(Math.max(seconds, RUN_RETRY_AFTER_MIN_SECONDS), RUN_RETRY_AFTER_MAX_SECONDS) * 1000;
}

function replayOutcome(answer, replayFields) {
  if (answer.ok && !Array.isArray(answer.boards)) return { status: 'failed', answer: { ok: false, error: 'server_error' } };
  if (answer.ok) return { status: 'verified', answer };
  if (answer.error === 'rejected') return { status: replayFields.replay === null ? 'tooLong' : 'rejected', answer };
  return { status: RUN_OUTCOME_BY_ERROR[answer.error] || 'failed', answer };
}

async function sendWithBusyRetry(send) {
  let answer = await send();
  for (let retry = 0; retry < RUN_BUSY_RETRIES && answer.error === 'server_busy'; retry++) {
    await waitRunApi(retryAfterMs(answer, RUN_BUSY_WAIT_SECONDS));
    answer = await send();
  }
  return answer;
}

const resultPanelClosed = () => {
  const panel = $('#runResultPanel');
  return !!panel && panel.classList.contains('hidden');
};

async function pollRunStatus(token, { everyMs, maxMs, signal, resubmit, replayFields }) {
  const startedAt = Date.now();
  let waitMs = everyMs, resubmitted = false;
  while (Date.now() - startedAt < maxMs) {
    await waitRunApi(waitMs);
    if (signal.aborted || resultPanelClosed()) return { status: 'aborted' };
    let answer = await runClient.status(token, { signal });
    if (answer.error === 'unknown_run' && !resubmitted) {
      answer = await resubmit();
      resubmitted = answer.error !== 'rate_limited';
    }
    waitMs = answer.error === 'rate_limited' ? retryAfterMs(answer, RUN_RATE_LIMIT_WAIT_SECONDS) : everyMs;
    if (answer.pending || RUN_KEEP_POLLING_ERRORS.includes(answer.error)) continue;
    return replayOutcome(answer, replayFields);
  }
  return { status: 'pending' };
}

async function submitWithReplay(token, log, replayFields, { signal, onPending }) {
  const send = () => sendWithBusyRetry(() => runClient.submit(token, log, replayFields));
  const answer = await send();
  if (!answer.pending) return replayOutcome(answer, replayFields);
  if (signal.aborted) return { status: 'aborted' };
  onPending();
  return pollRunStatus(token, { everyMs: RUN_STATUS_POLL_MS, maxMs: RUN_STATUS_POLL_CEILING_MS, signal, resubmit: send, replayFields });
}

function showRunVerify(state) {
  const element = $('#runResultVerify'); if (!element) return;
  element.textContent = t(RUN_VERIFY_KEYS[state]);
  element.classList.remove('hidden');
}

function promptStaleBuild() {
  if (typeof netUpdatePrompt === 'function') netUpdatePrompt();
}

function cancelReplayVerification() {
  if (runVerifyController) runVerifyController.abort();
  runVerifyController = null;
}

function showReplayOutcome({ status, answer }, job, wasQueued) {
  if (status === 'pending' || status === 'aborted') return;
  if (status === 'busy' || status === 'tooLong') { hideRunBoardStatus(); return showRunVerify(status); }
  if (status === 'stale') promptStaleBuild();
  showRunBoardStatus(runBoardStatusFor(answer), { boards: answer.boards, job });
  if (wasQueued) showRunVerify(status === 'verified' ? 'verified' : 'notVerified');
}

async function submitReplayRun(token, log, job, replayFields) {
  cancelReplayVerification();
  const controller = runVerifyController = new AbortController();
  let wasQueued = false;
  const onPending = () => {
    wasQueued = true;
    hideRunBoardStatus();
    showRunVerify('verifying');
  };
  const outcome = await submitWithReplay(token, log, replayFields, { signal: controller.signal, onPending });
  if (controller.signal.aborted || resultPanelClosed()) return;
  showReplayOutcome(outcome, job, wasQueued);
}

gameEvents.on('run:start', cancelReplayVerification);

if (typeof module !== 'undefined') {
  module.exports = { replayBootHeader, replayFieldsFor, submitWithReplay, pollRunStatus, submitReplayRun, RUN_REPLAY_MODES };
}
