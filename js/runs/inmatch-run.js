const PHONE_PROGRESS_KEY = 'phoneMissions';
const PHONE_FRAMES_PER_MINUTE = 3600;

let inMatchDeadlineFrame = 0;
let inMatchCar = null;
let inMatchSavedMissionsOn = true;
let inMatchSavedProgress = null;

const PHONE_TIMER_REFRESH_FRAMES = 20;
const PHONE_TIMER_LOW_SECONDS = 60;

const isInMatchRun = () => !!runConfig && runConfig.inMatch === true;

const readPhoneProgress = day => phoneProgressForDay(store.get(PHONE_PROGRESS_KEY, null), day);

function recordPhoneOutcome(state, outcome) {
  if (outcome !== 'time') return { progress: null, bestBefore: null, newBest: false };
  return markPhoneDone(readPhoneProgress(runConfig.day), runConfig.missionIndex, state.score);
}

function updateInMatchTimer() {
  const el = $('#timer'); if (!el) return;
  const seconds = Math.max(0, Math.ceil((inMatchDeadlineFrame - matchElapsedFrames) / 60));
  el.classList.remove('hidden');
  el.textContent = `⏱ ${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
  el.classList.toggle('low', seconds <= PHONE_TIMER_LOW_SECONDS);
}

function captureFreePlayProgress() {
  return {
    rides: taxi.rides, pizzaJobs: pizza.jobs, rescueJobs: rescue.jobs, fireJobs: firejob.jobs,
    arrests: patrol.arrests, truckerDeliveries: trucker.deliveries, mutators: activeMutatorIds.slice(),
  };
}

function restoreFreePlayProgress() {
  const saved = inMatchSavedProgress;
  inMatchSavedProgress = null;
  if (!saved) { resetMutators(); return; }
  taxi.rides = saved.rides; pizza.jobs = saved.pizzaJobs; rescue.jobs = saved.rescueJobs;
  firejob.jobs = saved.fireJobs; patrol.arrests = saved.arrests;
  trucker.deliveries = saved.truckerDeliveries;
  applyMutators(saved.mutators);
}

function cancelFreePlayJobs() {
  cancelTaxi(null, 'toggle'); cancelPizza(null, 'toggle'); cancelRescue(null, 'toggle');
  cancelPatrol(null, 'toggle'); cancelFirejob(null, 'toggle'); cancelTrucker(null, 'toggle');
  taxi.waitCd = pizza.waitCd = rescue.waitCd = patrol.waitCd = firejob.waitCd = trucker.waitCd = 0;
}

function inMatchRunResult(state, outcome) {
  const complete = outcome === 'time';
  const recorded = recordPhoneOutcome(state, outcome);
  return {
    mode: 'call', job: state.job, titleKey: complete ? 'phone.result.done' : shiftEndTitleKey(outcome), score: state.score,
    medal: complete ? challengeMedal(state.job, state.score, runConfig.minutes) : null,
    bestBefore: recorded.bestBefore, newBest: recorded.newBest, complete,
    stats: [{ key: 'shift.jobsDone', value: state.jobsDone }, { key: 'shift.jobsFailed', value: state.jobsFailed }],
  };
}

function startInMatchRunMode(config) {
  const car = inMatchCar;
  inMatchCar = null;
  resetShiftVehicle(car);
  missionsOn = true;
  armMissionForCar();
  applyMutators(config.mutators);
  updateMutatorBadges();
  inMatchDeadlineFrame = matchElapsedFrames + config.minutes * PHONE_FRAMES_PER_MINUTE;
  if (config.job === 'patrol') grantPistol();
  updateShiftHud();
  updateInMatchTimer();
}

runModes.call = {
  start: startInMatchRunMode,
  result: inMatchRunResult,
  resultIcon: result => SHIFT_JOB_ICONS[result.job],
  hud: state => runModes.shift.hud(state),
};

function startInMatchRun(mission, car) {
  inMatchSavedMissionsOn = missionsOn;
  inMatchSavedProgress = captureFreePlayProgress();
  inMatchCar = car;
  runConfig = {
    mode: 'call', inMatch: true, missionId: mission.id, missionIndex: mission.index, day: mission.day,
    job: mission.job, minutes: mission.minutes, mutators: mission.mutators.slice(),
  };
  wanted = 0; wantedHeat = 0; updateStars();
  cancelFreePlayJobs();
  startRun();
}

function resetInMatchRun() {
  runState = null;
  runConfig = null;
  restoreFreePlayProgress();
  updateMutatorBadges();
  missionsOn = inMatchSavedMissionsOn;
  if (shiftJobVehicle) shiftJobVehicle.runVehicle = false;
  shiftJobVehicle = null;
  shiftWreckFrames = 0;
  shiftOnFootFrames = 0;
  const hud = $('#shiftHud'); if (hud) hud.classList.add('hidden');
  updateTimer();
}

function finishInMatchRun(reason) {
  if (!isInMatchRun() || !runState || runState.ended) return null;
  const result = runModes.call.result(runState, reason);
  if (result.complete) store.set(PHONE_PROGRESS_KEY, recordPhoneOutcome(runState, reason).progress);
  gameEvents.emit('run:end', {
    mode: result.mode, job: result.job, score: result.score, medal: result.medal, complete: result.complete,
    newBest: result.newBest, bestBefore: result.bestBefore, jobsDone: runState.jobsDone, jobsFailed: runState.jobsFailed,
  });
  runState.ended = true;
  showPhoneResult(result);
  resetInMatchRun();
  gameEvents.emit('phone:missionEnd', { reason });
  return result;
}

function abortInMatchRun() {
  if (!isInMatchRun()) return;
  resetInMatchRun();
  gameEvents.emit('phone:missionEnd', { reason: 'cancel' });
}

function tickInMatchRun() {
  if (!isInMatchRun()) return;
  if (matchElapsedFrames >= inMatchDeadlineFrame) { finishInMatchRun('time'); return; }
  if ((inMatchDeadlineFrame - matchElapsedFrames) % PHONE_TIMER_REFRESH_FRAMES === 0) updateInMatchTimer();
}
