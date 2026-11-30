const SHIFT_ROOM_CODE = 'PSHIFT';
const SHIFT_JOBS = ['taxi', 'pizza', 'ambulance', 'patrol', 'fire'];
const SHIFT_RECOVERY_FRAMES = 180;
const SHIFT_RECOVERY_RADIUS = 400;
const SHIFT_SPAWN_MAX_DISTANCE = SHIFT_RECOVERY_RADIUS - HALF_ROAD;
const SHIFT_GO_MESSAGE_MS = 2000;
const SHIFT_MEDAL_ORDER = ['bronze', 'silver', 'gold'];
const SHIFT_JOB_ICONS = { taxi: 'taxi', pizza: 'pizza', ambulance: 'ambulance', patrol: 'police-car', fire: 'fire-truck' };
const SHIFT_VEHICLE_KINDS = { taxi: 'taxi', pizza: 'delivery', ambulance: 'ambulance', patrol: 'police', fire: 'fire' };
const SHIFT_SERVICE_TYPES = { pizza: 'pizzeria', ambulance: 'hospital', patrol: 'police', fire: 'fire' };

let shiftOnFootFrames = 0;

const isShiftRun = () => !!runConfig && runConfig.mode === 'shift';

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

const MEDAL_TRACK_HEADROOM = 1.25;

function medalTrackView(thresholds, best, previous) {
  const end = Math.max(thresholds.gold * MEDAL_TRACK_HEADROOM, best == null ? 0 : best);
  return {
    end,
    ticks: SHIFT_MEDAL_ORDER.map(medal => ({ medal, at: thresholds[medal] / end })),
    fill: Math.min(best == null ? 0 : best, end) / end,
    previousAt: previous == null ? null : Math.min(previous, end) / end,
  };
}

function createMedalTrack(job, best, { previous = null, labels = false, hero = false } = {}) {
  const thresholds = MEDAL_THRESHOLDS[job];
  const view = medalTrackView(thresholds, best, previous);
  const percent = share => (share * 100).toFixed(1) + '%';
  const track = document.createElement('div');
  track.className = hero ? 'medal-track hero' : 'medal-track';
  track.setAttribute('aria-hidden', 'true');
  const fill = document.createElement('span');
  fill.className = 'fill';
  fill.setAttribute('style', 'width:' + percent(view.fill));
  track.appendChild(fill);
  if (view.previousAt !== null) {
    const marker = document.createElement('span');
    marker.className = 'prev';
    marker.setAttribute('style', 'left:' + percent(view.previousAt));
    const markerLabel = document.createElement('small');
    markerLabel.textContent = t('shift.previous', { score: formatRunScore(previous) });
    marker.appendChild(markerLabel);
    track.appendChild(marker);
  }
  for (const tick of view.ticks) {
    const mark = document.createElement('span');
    mark.className = 'tick';
    mark.setAttribute('style', 'left:' + percent(tick.at));
    mark.appendChild(createShiftMedalIcon(tick.medal, best != null && best >= thresholds[tick.medal], thresholds[tick.medal]));
    if (labels) {
      const thresholdLabel = document.createElement('small');
      thresholdLabel.textContent = formatRunScore(thresholds[tick.medal]);
      mark.appendChild(thresholdLabel);
    }
    track.appendChild(mark);
  }
  return track;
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
  const active = !!runState && runState.mode === 'shift';
  el.classList.toggle('hidden', !active);
  if (active) el.textContent = runModes.shift.hud(runState);
}

function isFreeShiftVehicle(car, job) {
  return !car.driver && vehicleKindOf(car) === SHIFT_VEHICLE_KINDS[job];
}

function updateShiftRecovery() {
  const job = runConfig.job;
  if (player.car || cars.some(car => isFreeShiftVehicle(car, job) && dist(car.x, car.y, player.x, player.y) <= SHIFT_RECOVERY_RADIUS)) {
    shiftOnFootFrames = 0;
    return;
  }
  if (++shiftOnFootFrames < SHIFT_RECOVERY_FRAMES) return;
  shiftOnFootFrames = 0;
  const spot = shiftSpawnSpot();
  if (!spot) return;
  cars.push(shiftVehicleFor(job, spot));
  toast(t('shift.newVehicle'));
}

function createShiftMedalIcon(medal, earned, goalScore) {
  const icon = makeIcon(earned ? 'medal-fill' : 'medal', 'medal ' + medal + (earned ? '' : ' missing'));
  const tooltip = document.createElementNS(SVG_NAMESPACE, 'title');
  tooltip.textContent = earned ? t('shift.medalTaken.' + medal) : t('shift.medalAt.' + medal, { score: formatRunScore(goalScore) });
  icon.appendChild(tooltip);
  return icon;
}

function createShiftJobButton(job) {
  const best = shiftBestEntry(job);
  const earnedMedals = shiftEarnedMedals(job);
  const nextMedal = nextShiftMedal(job, best && best.current ? best.score : 0);

  const bestLabel = document.createElement('span'); bestLabel.className = 'job-best';
  bestLabel.textContent = best ? t('shift.best', { score: formatRunScore(best.score) }) : t('shift.noBest');
  if (best && !best.current) { bestLabel.classList.add('old'); bestLabel.title = t('shift.oldRules'); }
  const goalLabel = document.createElement('span'); goalLabel.className = 'job-next';
  goalLabel.textContent = nextMedal ? t('shift.goal.' + nextMedal.medal, { score: formatRunScore(nextMedal.threshold) }) : t('shift.goal.all');
  const sub = document.createElement('span'); sub.className = 'job-sub';
  sub.append(bestLabel, goalLabel);
  const name = document.createElement('span'); name.className = 'job-t'; name.textContent = t('shift.job.' + job);
  const text = document.createElement('span'); text.className = 'job-text';
  text.append(name, sub);

  const medals = document.createElement('span'); medals.className = 'job-medals';
  medals.setAttribute('aria-label', t('shift.medalCount', { n: earnedMedals.length }));
  for (const medal of SHIFT_MEDAL_ORDER) medals.appendChild(createShiftMedalIcon(medal, earnedMedals.includes(medal), MEDAL_THRESHOLDS[job][medal]));
  const go = document.createElement('span'); go.className = 'job-go'; go.textContent = t('shift.start');

  const row = document.createElement('button'); row.className = 'job';
  row.setAttribute('type', 'button');
  row.append(makeIcon(SHIFT_JOB_ICONS[job], 'job-ico'), text, medals, go);
  row.onclick = () => launchRun({ mode: 'shift', job, minutes: SHIFT_MINUTES, roomCode: SHIFT_ROOM_CODE, mutators: [] });
  return row;
}

function renderShiftPanel() {
  const list = $('#shiftList'); if (!list) return;
  list.textContent = '';
  for (const job of SHIFT_JOBS) list.appendChild(createShiftJobButton(job));
}

runModes.shift = {
  start(config) {
    gameMinutes = config.minutes;
    missionsOn = true;
    shiftOnFootFrames = 0;
    const car = shiftVehicleFor(config.job, shiftSpawnSpot() || { x: player.x, y: player.y, angle: 0 });
    cars.push(car);
    seatPlayerIn(car);
    updateScore();
    updateShiftHud();
    showShiftGoMessage(config.job);
  },
  result(state, outcome) {
    const complete = outcome === 'time';
    const best = shiftBestEntry(state.job);
    const bestBefore = best && best.current ? best.score : null;
    return {
      mode: 'shift', job: state.job, titleKey: complete ? 'shift.done' : 'shift.abandoned', score: state.score,
      medal: complete ? shiftMedal(state.job, state.score) : null, bestBefore,
      newBest: complete && !hasRunMutators() && state.score > (bestBefore === null ? 0 : bestBefore), complete,
      stats: [{ key: 'shift.jobsDone', value: state.jobsDone }, { key: 'shift.jobsFailed', value: state.jobsFailed }],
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
  const points = Math.round(jobScore(payload) * runScoreMultiplier(payload));
  runState.score += points;
  runState.jobsDone++;
  scorePop(points, player.x, player.y);
  updateShiftHud();
});

gameEvents.on('run:end', payload => {
  if (!isShiftRun() || !payload.complete || hasRunMutators()) return;
  recordShiftBest(payload.job, payload.score, payload.medal, payload.jobsDone);
});

gameEvents.on('job:fail', payload => {
  if (!isShiftRun() || !runState || runState.ended || payload.job !== runState.job) return;
  runState.jobsFailed++;
  updateShiftHud();
});
