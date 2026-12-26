let runConfig = null;
let runState = null;
const runModes = {};
const SHIFT_SCORED_MODES = ['shift', 'daily', 'weekly', 'call'];
const ON_FOOT_TIMED_MODES = ['daily', 'call'];
const VEHICLE_LOCKED_MODES = [...SHIFT_SCORED_MODES, 'race', 'xmas'];
const isPatrolShiftRun = () => !!runConfig && SHIFT_SCORED_MODES.includes(runConfig.mode) && runConfig.job === 'patrol';
const isOnFootTimedRun = () => !!runConfig && ON_FOOT_TIMED_MODES.includes(runConfig.mode) && !isPatrolShiftRun();
const isVehicleLockedRun = () => !!runConfig && VEHICLE_LOCKED_MODES.includes(runConfig.mode) && !isPatrolShiftRun() && !isOnFootTimedRun();
const isXmasRun = () => !!runConfig && runConfig.mode === 'xmas';
const POLICE_UNIFORM = { shirt: '#20407a', hair: '#1a1a2a', cop: true };
const SANTA_OUTFIT = { shirt: '#c8202a', hair: '#f4f4f4', cop: false, santa: true };
const JOB_UNIFORMS = {
  patrol: POLICE_UNIFORM,
  taxi: { shirt: '#f2c230', cap: '#1e1e22' },
  pizza: { shirt: '#c8322a', cap: '#f4efe4' },
  ambulance: { shirt: '#eef2f0', cap: '#d0312d' },
  fire: { shirt: '#a8843c', helmet: '#c8241e' },
  trucker: { shirt: '#f08a24', cap: '#2a2a2e' },
};
const jobUniform = () => !!runConfig && SHIFT_SCORED_MODES.includes(runConfig.mode) ? JOB_UNIFORMS[runConfig.job] || null : null;
const playerOutfit = person => isXmasRun() ? SANTA_OUTFIT : ({ hair: person.hair, cop: false, ...(jobUniform() || { shirt: typeof lookShirtColor === 'function' ? lookShirtColor(person) : person.shirt }) });

const RUN_LOG_TYPES = ['run:start', 'job:pickup', 'job:start', 'job:complete', 'job:fail', 'wanted:change', 'player:down', 'vehicle:enter', 'vehicle:damage', 'combo:change', 'combo:break', 'run:end'];
const RUN_LOG_MAX = 600;
const RUN_LOG_DAMAGE_MIN = 4;
const RUN_MEDAL_GLYPHS = { gold: '🥇', silver: '🥈', bronze: '🥉' };
const RUN_TARGET_KEYS = { beaten: 'ch.targetBeaten', tie: 'ch.targetTie', missed: 'ch.targetMissed' };

let runScoreMultiplier = () => 1;
let runShareHandler = null;

const hasReplayMode = mode => SHIFT_SCORED_MODES.includes(mode);

function startRunRecording() {
  if (typeof startInputRecording !== 'function' || !hasReplayMode(runState.mode) || matchElapsedFrames !== 0) return;
  simViewW = vw;
  simViewH = vh;
  startInputRecording({ view: [vw, vh], touch: usingTouch });
}

function launchRun(config) {
  if (!spExtraModesOn()) return;
  store.set('spIntent', { code: config.roomCode, mins: config.minutes || 0, violence: config.violence !== false, name: playerName, runConfig: config });
  location.hash = 'room=' + config.roomCode;
  location.reload();
}

function startRun() {
  if (!runConfig) return;
  runState = {
    mode: runConfig.mode, job: runConfig.job || null, score: 0, jobsDone: 0, jobsFailed: 0,
    startFrame: matchElapsedFrames, log: [], logTruncated: false, ended: false, replay: null,
  };
  if (typeof resetJobRandom === 'function') resetJobRandom();
  if (typeof resetSimRandom === 'function') resetSimRandom();
  if (typeof resetPatrolLadder === 'function') resetPatrolLadder();
  if (typeof resetJobLadder === 'function') resetJobLadder();
  startRunRecording();
  gameEvents.emit('run:start', {
    mode: runState.mode, job: runState.job, rules: SHIFT_RULES_VERSION, mutators: (runConfig.mutators || []).slice(),
  });
  const mode = runModes[runConfig.mode];
  if (mode && mode.start) mode.start(runConfig);
}

function recordRunEvent(type, payload) {
  if (!runState || runState.ended) return;
  if (type === 'vehicle:damage' && !(payload.amount >= RUN_LOG_DAMAGE_MIN)) return;
  if (runState.log.length >= RUN_LOG_MAX) { runState.logTruncated = true; return; }
  runState.log.push(Object.assign({ type, frame: payload.frame }, payload));
}

for (const type of RUN_LOG_TYPES) gameEvents.on(type, payload => recordRunEvent(type, payload));

function buildRunResult(state, outcome) {
  const mode = runModes[state.mode];
  if (mode && mode.result) return mode.result(state, outcome);
  return { mode: state.mode, job: state.job, titleKey: null, score: state.score, medal: null, bestBefore: null, newBest: false, complete: outcome === 'time', stats: [] };
}

const RUN_THOUSANDS_SEPARATORS = { it: '.', en: ',' };

function formatRunScore(value) {
  const rounded = Math.round(Number(value));
  const grouped = String(Math.abs(rounded)).replace(/\B(?=(\d{3})+(?!\d))/g, RUN_THOUSANDS_SEPARATORS[LANG] || ',');
  return rounded < 0 ? '-' + grouped : grouped;
}

const formatRunDelta = (delta, formatMagnitude = formatRunScore) => (delta < 0 ? '−' : '+') + formatMagnitude(Math.abs(delta));

const runModeOf = modeName => runModes[modeName] || {};

const formatRunValue = (modeName, value) => (runModeOf(modeName).formatScore || formatRunScore)(value);

const runBeats = (modeName, score, other) => runModeOf(modeName).lowerIsBetter ? score < other : score > other;

const hasRunMutators = () => !!runConfig.mutators && runConfig.mutators.length > 0;

function runBestLine(result) {
  if (!result.complete) return '';
  if (result.bestBefore === null) return t(result.firstRunKey || 'shift.firstRun');
  const delta = formatRunDelta(result.score - result.bestBefore, runModeOf(result.mode).formatDelta);
  return result.newBest ? t('shift.newBest') + ' (' + delta + ')' : t('shift.bestDelta', { best: formatRunValue(result.mode, result.bestBefore), delta });
}

function runTargetLine(target, modeName) {
  if (!target) return '';
  const key = target.beaten ? RUN_TARGET_KEYS.beaten : target.tie ? RUN_TARGET_KEYS.tie : RUN_TARGET_KEYS.missed;
  const text = t(key, { score: formatRunValue(modeName, target.score), from: target.from });
  return text === key ? '' : text;
}

function abandonRunWithoutResult() {
  runState.ended = true;
  gameEvents.enabled = false;
  location.reload();
}

function finishRun(outcome) {
  if (!runState || runState.ended) return;
  if (outcome === 'quit' && runModeOf(runState.mode).quitShowsNoResult) { abandonRunWithoutResult(); return; }
  const result = buildRunResult(runState, outcome);
  const target = runConfig && runConfig.target;
  const lowerIsBetter = !!runModeOf(result.mode).lowerIsBetter;
  const targetComparable = !lowerIsBetter || result.complete;
  result.target = target ? {
    score: target.score, from: target.from,
    beaten: targetComparable && runBeats(result.mode, result.score, target.score),
    tie: targetComparable && result.score === target.score,
  } : null;
  if (typeof stopInputRecording === 'function') runState.replay = stopInputRecording();
  gameEvents.emit('run:end', {
    mode: result.mode, job: result.job, score: result.score, medal: result.medal, complete: result.complete,
    newBest: result.newBest, bestBefore: result.bestBefore, jobsDone: runState.jobsDone, jobsFailed: runState.jobsFailed,
  });
  runState.ended = true;
  gameEvents.enabled = false;
  showRunResult(result);
}
