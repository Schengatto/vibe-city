const COMBO_MODES = ['shift', 'daily', 'weekly'];
const COMBO_BREAK_EVENTS = ['job:fail', 'vehicle:damage', 'wanted:change', 'player:down'];

let comboRun = null;

const comboModeActive = () => !!runConfig && COMBO_MODES.includes(runConfig.mode);
const comboActive = () => comboModeActive() && !!comboRun;

function comboScoreJob(payload) {
  if (!comboActive()) return 1;
  const outcome = comboApply(comboRun, 'job:complete', payload);
  comboRun = outcome.state;
  if (outcome.change) gameEvents.emit('combo:change', outcome.change);
  return outcome.applied;
}

function comboBreakPayload(type, payload) {
  return type === 'vehicle:damage' ? { ...payload, amount: Math.round(payload.amount) } : payload;
}

function comboHandleBreak(type, payload) {
  if (!comboActive()) return;
  if (type === 'job:fail' && payload.job !== runState.job) return;
  const outcome = comboApply(comboRun, type, comboBreakPayload(type, payload));
  comboRun = outcome.state;
  if (outcome.broke) gameEvents.emit('combo:break', outcome.broke);
}

function comboResultRows() {
  const combo = comboRun || comboInitial();
  return [{ key: 'combo.best', value: 'x' + combo.best }, { key: 'combo.breaks', value: combo.breaks }];
}

runScoreMultiplier = comboScoreJob;

gameEvents.on('run:start', () => { comboRun = comboModeActive() ? comboInitial() : null; });
gameEvents.on('run:end', () => { comboRun = null; });
for (const type of COMBO_BREAK_EVENTS) gameEvents.on(type, payload => comboHandleBreak(type, payload));
