const SHIFT_ROOM_CODE = 'PSHIFT';
const SHIFT_JOBS = ['taxi', 'pizza', 'ambulance', 'patrol', 'fire'];
const SHIFT_SPAWN_MAX_DISTANCE = 400 - HALF_ROAD;
const SHIFT_WRECK_END_FRAMES = 60;
const SHIFT_EARLY_END_TITLES = { wrecked: 'shift.wrecked', dead: 'shift.dead', busted: 'shift.busted' };
const SHIFT_GO_MESSAGE_MS = 2000;
const SHIFT_MEDAL_ORDER = ['bronze', 'silver', 'gold'];
const SHIFT_JOB_ICONS = { taxi: 'taxi', pizza: 'pizza', ambulance: 'ambulance', patrol: 'police-car', fire: 'fire-truck' };
const SHIFT_SERVICE_TYPES = { pizza: 'pizzeria', ambulance: 'hospital', patrol: 'police', fire: 'fire' };

let shiftWreckFrames = 0;

const isShiftRun = () => !!runConfig && SHIFT_SCORED_MODES.includes(runConfig.mode);

const SHIFT_VEHICLE_JOBS = [
  ['taxi', car => car.isTaxi],
  ['pizza', car => car.isDelivery],
  ['ambulance', car => car.livery === 'ambulance'],
  ['fire', car => car.livery === 'fire'],
  ['patrol', car => car.wasPolice],
];
const missionJobOfVehicle = car => (SHIFT_VEHICLE_JOBS.find(([, drivesJob]) => drivesJob(car)) || [null])[0];
const isOffJobVehicle = car => isShiftRun() && missionJobOfVehicle(car) !== runConfig.job;

const shiftEndTitleKey = outcome => SHIFT_EARLY_END_TITLES[outcome] || 'shift.abandoned';

function readShiftBests() {
  const bests = store.get('shiftBests', {});
  return bests !== null && typeof bests === 'object' && !Array.isArray(bests) ? bests : {};
}

function shiftBestEntry(job) {
  const entry = readShiftBests()[job];
  if (!entry || !Number.isFinite(entry.score)) return null;
  return { score: entry.score, medal: entry.medal || null, current: entry.rules === SHIFT_RULES_VERSION };
}

function shiftEarnedMedals(job) {
  const best = shiftBestEntry(job);
  const medalRank = best && best.current ? SHIFT_MEDAL_ORDER.indexOf(best.medal) : -1;
  return SHIFT_MEDAL_ORDER.slice(0, medalRank + 1);
}

function shiftMedalTally() {
  const tally = { gold: 0, silver: 0, bronze: 0 };
  for (const job of SHIFT_JOBS) for (const medal of shiftEarnedMedals(job)) tally[medal]++;
  return tally;
}

function betterShiftMedal(first, second) {
  return SHIFT_MEDAL_ORDER.indexOf(second) > SHIFT_MEDAL_ORDER.indexOf(first) ? second : first;
}

function recordShiftBest(job, score, medal, jobs) {
  const previous = shiftBestEntry(job);
  const keepsPrevious = !!previous && previous.current;
  if (keepsPrevious && score <= previous.score) return;
  const bests = readShiftBests();
  bests[job] = { score, medal: keepsPrevious ? betterShiftMedal(previous.medal, medal) : medal, jobs, rules: SHIFT_RULES_VERSION, date: Date.now() };
  store.set('shiftBests', bests);
}

function nextShiftMedal(job, score) {
  const thresholds = MEDAL_THRESHOLDS[job];
  const medal = SHIFT_MEDAL_ORDER.find(name => score < thresholds[name]);
  return medal ? { medal, threshold: thresholds[medal] } : null;
}

function shiftVehicleFor(job, point) {
  if (job === 'taxi') return makeTaxi(makeParked(point.x, point.y, point.angle));
  return makeServiceCar(SHIFT_SERVICE_TYPES[job], point);
}

function shiftSpawnSpot() {
  return randomParkingNear(player.x, player.y, 40, SHIFT_SPAWN_MAX_DISTANCE);
}

function seatPlayerIn(car) {
  player.car = car; car.driver = 'player';
  player.x = car.x; player.y = car.y;
  gameEvents.emit('vehicle:enter', { vehicleKind: vehicleKindOf(car) });
  car.role = 'player';
  netAssignCarId(car);
  armMissionForCar();
}

function showShiftGoMessage(job) {
  const panel = $('#bigMsg'); if (!panel) return;
  panel.classList.remove('hidden', 'busted');
  $('#bigTitle').textContent = t('shift.go', { job: t('shift.job.' + job).toUpperCase() });
  $('#bigCount').textContent = '';
  setTimeout(() => { if (downT <= 0) panel.classList.add('hidden'); }, SHIFT_GO_MESSAGE_MS);
}

function updateShiftHud() {
  const el = $('#shiftHud'); if (!el) return;
  const active = !!runState && SHIFT_SCORED_MODES.includes(runState.mode);
  el.classList.toggle('hidden', !active);
  if (active) el.textContent = runModes.shift.hud(runState);
}

function endShiftOnVehicleLoss() {
  if (player.car || isPatrolShiftRun()) { shiftWreckFrames = 0; return; }
  if (++shiftWreckFrames >= SHIFT_WRECK_END_FRAMES) endGame('wrecked');
}

runModes.shift = {
  start(config) {
    gameMinutes = config.minutes;
    missionsOn = true;
    shiftWreckFrames = 0;
    const car = shiftVehicleFor(config.job, shiftSpawnSpot() || { x: player.x, y: player.y, angle: 0 });
    cars.push(car);
    seatPlayerIn(car);
    if (config.job === 'patrol') grantPistol();
    updateScore();
    updateShiftHud();
    showShiftGoMessage(config.job);
  },
  result(state, outcome) {
    const complete = outcome === 'time';
    const best = shiftBestEntry(state.job);
    const bestBefore = best && best.current ? best.score : null;
    return {
      mode: 'shift', job: state.job, titleKey: complete ? 'shift.done' : shiftEndTitleKey(outcome), score: state.score,
      medal: complete ? shiftMedal(state.job, state.score) : null, bestBefore,
      newBest: complete && !hasRunMutators() && state.score > (bestBefore === null ? 0 : bestBefore), complete,
      stats: [{ key: 'shift.jobsDone', value: state.jobsDone }, { key: 'shift.jobsFailed', value: state.jobsFailed }, ...(complete ? comboResultRows() : [])],
    };
  },
  resultIcon: result => SHIFT_JOB_ICONS[result.job],
  resultTrack: result => createMedalTrack(result.job, result.score, { previous: result.bestBefore, labels: true, hero: true }),
  hud(state) {
    const head = t('shift.hud', {
      job: t('shift.job.' + state.job).toUpperCase(), score: formatRunScore(state.score), done: state.jobsDone, failed: state.jobsFailed,
    });
    const next = nextShiftMedal(state.job, state.score);
    return next ? head + '   ' + t('shift.hudNext', { medal: RUN_MEDAL_GLYPHS[next.medal], score: formatRunScore(next.threshold) }) : head;
  },
};

gameEvents.on('job:complete', payload => {
  if (!isShiftRun() || !runState || runState.ended || payload.job !== runState.job) return;
  const multiplier = runScoreMultiplier(payload);
  const points = Math.round(jobScore(payload) * multiplier);
  runState.score += points; runState.jobsDone++;
  scorePop(points, player.x, player.y, multiplier);
  updateShiftHud();
});

gameEvents.on('run:end', payload => {
  if (!runConfig || runConfig.mode !== 'shift' || !payload.complete || hasRunMutators()) return;
  recordShiftBest(payload.job, payload.score, payload.medal, payload.jobsDone);
});

gameEvents.on('job:fail', payload => {
  if (!isShiftRun() || !runState || runState.ended || payload.job !== runState.job) return;
  runState.jobsFailed++;
  updateShiftHud();
});
