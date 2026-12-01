function challengeRunResult(state, outcome) {
  const complete = outcome === 'time';
  return {
    mode: state.mode, job: state.job, titleKey: complete ? 'chal.done.' + state.mode : shiftEndTitleKey(outcome), score: state.score,
    medal: null, bestBefore: null, newBest: false, complete,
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
