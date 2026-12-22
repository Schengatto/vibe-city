const SHIFT_LOG_VERSION = 1;
const SHIFT_LOG_TUPLES = {
  'job:start': entry => ['js', Math.round(entry.x), Math.round(entry.y), Math.round(entry.pay), Math.round(entry.timerTotal)],
  'job:pickup': entry => ['jp', Math.round(entry.x), Math.round(entry.y)],
  'job:complete': entry => ['jc', Math.round(entry.x), Math.round(entry.y), Math.round(entry.pay), Math.round(entry.tip),
    Math.round(entry.timerLeft), Math.round(entry.timerTotal), Math.round(entry.distance)],
  'job:fail': entry => ['jf', entry.reason],
  'vehicle:damage': entry => ['vd', Math.round(entry.amount)],
  'player:down': entry => ['pd', entry.reason],
  'combo:change': entry => ['cc', entry.multiplier, Math.round(entry.streak)],
  'combo:break': entry => ['cb', entry.reason, entry.multiplier],
};
const SHIFT_JOB_LOG_TUPLES = {
  trucker: {
    'job:start': entry => ['ts', Math.round(entry.x), Math.round(entry.y), Math.round(entry.pay), Math.round(entry.timerTotal), entry.cargo, entry.urgent ? 1 : 0, Math.round(entry.bayX), Math.round(entry.bayY)],
    'job:complete': entry => ['tc', Math.round(entry.x), Math.round(entry.y), Math.round(entry.gross), Math.round(entry.tip),
      Math.round(entry.timerLeft), Math.round(entry.timerTotal), Math.round(entry.distance), entry.cargo, entry.urgent ? 1 : 0, Math.round(entry.integrity)],
  },
};
const shiftLogTupleOf = (job, type) => (SHIFT_JOB_LOG_TUPLES[job] || {})[type] || SHIFT_LOG_TUPLES[type];

function encodeShiftLog(state, frames, config) {
  if (state.logTruncated) return null;
  const minutes = config && config.minutes ? config.minutes : SHIFT_MINUTES;
  const mutators = config && Array.isArray(config.mutators) ? config.mutators.slice() : [];
  const events = [];
  for (const entry of state.log) {
    const toTuple = shiftLogTupleOf(state.job, entry.type);
    if (!toTuple || (entry.type.startsWith('job:') && entry.job !== state.job)) continue;
    const [code, ...values] = toTuple(entry);
    events.push([code, entry.frame - state.startFrame, ...values]);
  }
  return { v: SHIFT_LOG_VERSION, rules: SHIFT_RULES_VERSION, job: state.job, minutes, frames, score: state.score, mutators, events };
}

if (typeof module !== 'undefined') module.exports = { encodeShiftLog, SHIFT_LOG_TUPLES, SHIFT_JOB_LOG_TUPLES, SHIFT_LOG_VERSION };
