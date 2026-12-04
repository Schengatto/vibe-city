const CHALLENGE_UNRECORDED_BEST = Object.freeze({ bestBefore: null, newBest: false });

function storeChallengeBest(challengeId, score) {
  const nowMs = Date.now();
  const recorded = recordDailyBest(store.get('dailyBests', {}), challengeId, score, nowMs, nowMs);
  store.set('dailyBests', recorded.bests);
  return recorded;
}

function challengeRunResult(state, outcome) {
  const complete = outcome === 'time';
  const best = complete ? storeChallengeBest(runConfig.challengeId, state.score) : CHALLENGE_UNRECORDED_BEST;
  return {
    mode: state.mode, job: state.job, titleKey: complete ? 'chal.done.' + state.mode : shiftEndTitleKey(outcome), score: state.score,
    medal: complete ? challengeMedal(state.job, state.score, runConfig.minutes) : null, bestBefore: best.bestBefore, newBest: best.newBest, complete,
    stats: [{ key: 'shift.jobsDone', value: state.jobsDone }, { key: 'shift.jobsFailed', value: state.jobsFailed }],
  };
}

function createChallengeRunMode() {
  return {
    start: config => runModes.shift.start(config),
    result: challengeRunResult,
    resultIcon: result => SHIFT_JOB_ICONS[result.job],
    hud: state => runModes.shift.hud(state),
  };
}

runModes.daily = createChallengeRunMode();
runModes.weekly = createChallengeRunMode();

if (typeof module !== 'undefined') module.exports = { challengeRunResult, createChallengeRunMode };
