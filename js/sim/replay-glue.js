var net = { mode: null, authoritative: false };
let replayPendingRecords = [];
let replayRunEnd = null;
let replayTicks = 0;

const REPLAY_RECORD_APPLIERS = {
  [REPLAY_KIND.dirs]: value => { simFrame.dirs = value; },
  [REPLAY_KIND.fire]: value => { simFrame.fire = value; },
  [REPLAY_KIND.aim]: value => { simFrame.aimQ = value; },
  [REPLAY_KIND.drive]: value => { simFrame.drive = value.slice(); },
  [REPLAY_KIND.action]: value => { simActionQueue.push(value); },
  [REPLAY_KIND.view]: value => { vw = value[0]; vh = value[1]; },
  [REPLAY_KIND.touch]: value => { usingTouch = value === 1; },
};

function feedReplayFrame() {
  for (const record of replayPendingRecords) REPLAY_RECORD_APPLIERS[record.kind](record.value);
  replayPendingRecords = [];
}

function showRunResult() {}

function endGame(reason) {
  if (!started) return;
  started = false;
  paused = false;
  replayRunEnd = reason;
  if (runConfig) finishRun(reason);
}

function replayRunConfig(boot) {
  const config = { mode: boot.mode, job: boot.job, minutes: boot.minutes, roomCode: boot.roomCode, mutators: boot.mutators.slice() };
  if (boot.challengeId !== null) config.challengeId = boot.challengeId;
  return config;
}

function bootReplayRun(boot) {
  runConfig = replayRunConfig(boot);
  gameMinutes = boot.minutes;
  violenceOn = !boot.peace;
  policeOn = boot.police;
  applyMutators(boot.mutators);
  vw = boot.view[0];
  vh = boot.view[1];
  usingTouch = boot.touch === 1;
  started = true;
  gameEvents.enabled = true;
  timeLeft = gameMinutes * 60 * 60;
  matchElapsedFrames = 0;
  player.score = 0;
  resetSurvivalRun();
  startRun();
  simFrameFeed = feedReplayFrame;
}

function tickReplay(records) {
  replayPendingRecords = records;
  update();
  replayTicks++;
}

function replayRecording() {
  if (runState && !runState.replay) runState.replay = stopInputRecording();
  return runState && runState.replay;
}

function replayResult() {
  const recording = replayRecording();
  return { runEnd: replayRunEnd, score: runState ? runState.score : 0, hashes: recording ? recording.hashes.slice() : [], ticks: replayTicks };
}

globalThis.__replay = {
  boot: bootReplayRun,
  tick: tickReplay,
  hash: () => simStateHash(),
  ended: () => !!runState && runState.ended,
  result: replayResult,
};
