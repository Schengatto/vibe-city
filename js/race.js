const RACE_COUNTDOWN_FRAMES = 180;
const RACE_CHECKPOINT_RADIUS = 80;
const RACE_DNF_FRAMES = 21600;
const RACE_CAR_COLOR = '#ff3ea5';
const RACE_SPLIT_FRAMES = 120;
const RACE_GO_BANNER_MS = 1000;
const RACE_MEDAL_ORDER = ['gold', 'silver', 'bronze'];

let raceState = null;

const isRaceRun = () => !!runConfig && runConfig.mode === 'race';
const raceId = (code, index) => 'race:' + code + ':' + index;
const raceFramesToMs = frames => Math.round(frames * 1000 / RACE_FPS);
const raceFrames = () => matchElapsedFrames - raceState.goFrame;
const formatRaceSeconds = ms => (ms / 1000).toFixed(2);

function formatRaceTime(ms) {
  const centis = Math.floor(Math.max(0, ms) / 10);
  const seconds = Math.floor(centis / 100) % 60;
  return Math.floor(centis / 6000) + ':' + String(seconds).padStart(2, '0') + '.' + String(centis % 100).padStart(2, '0');
}

function pushRaceGhostSample(state) {
  state.recording.push({ x: state.car.x, y: state.car.y, a: state.car.angle });
}

function recordRaceGhost(state, frames) {
  if (frames >= state.recording.length * GHOST_SAMPLE_FRAMES) pushRaceGhostSample(state);
}

function recordRaceGhostFinish(state, frames) {
  if (frames > (state.recording.length - 1) * GHOST_SAMPLE_FRAMES) pushRaceGhostSample(state);
}

function raceMedal(ms, parMs) {
  return RACE_MEDAL_ORDER.find(name => ms <= parMs[name]) || null;
}

function raceCheckpointReached(track, next, x, y) {
  const checkpoint = track.checkpoints[next];
  return !!checkpoint && dist(x, y, checkpoint.x, checkpoint.y) <= RACE_CHECKPOINT_RADIUS;
}

function advanceRace(state, x, y, frames) {
  if (!raceCheckpointReached(state.track, state.next, x, y)) return false;
  state.splits.push(frames);
  state.next++;
  return true;
}

function raceDnfReason(car, frames) {
  if (car.exploded) return 'destroyed';
  if (player.car !== car) return 'left';
  return frames >= RACE_DNF_FRAMES ? 'time' : null;
}

function makeRaceCar(start) {
  const car = makeParked(start.x, start.y, start.angle);
  Object.assign(car, { mass: RACE_CAR.mass, accel: RACE_CAR.accel, top: RACE_CAR.top, gears: RACE_CAR.gears, livery: RACE_CAR.livery, color: RACE_CAR_COLOR });
  return car;
}

function holdRaceCar(car, start) {
  car.x = start.x; car.y = start.y; car.angle = start.angle;
  car.speed = 0; car.kvx = 0; car.kvy = 0;
  player.x = car.x; player.y = car.y;
}

function showRaceBanner(count) {
  if (raceState.bannerCount === count) return;
  raceState.bannerCount = count;
  const panel = $('#bigMsg'); if (!panel) return;
  panel.classList.remove('hidden', 'busted');
  $('#bigTitle').textContent = t('race.track.' + raceState.track.index) + '   ' + raceState.track.code;
  $('#bigCount').textContent = count;
}

function startRaceClock() {
  raceState.phase = 'racing';
  showRaceBanner(t('race.go'));
  setTimeout(() => { const panel = $('#bigMsg'); if (panel && downT <= 0) panel.classList.add('hidden'); }, RACE_GO_BANNER_MS);
}

function endRace(reason) {
  raceState.dnf = reason;
  endGame(reason ? 'dnf' : 'finish');
}

function markRaceSplit(frames) {
  const best = raceState.best;
  const index = raceState.splits.length - 1;
  if (!best || !Number.isFinite(best.splits[index])) return;
  raceState.splitDelta = raceFramesToMs(frames - best.splits[index]);
  raceState.splitUntil = matchElapsedFrames + RACE_SPLIT_FRAMES;
}

function updateRace() {
  if (!raceState || raceState.phase === 'done') return;
  const frames = raceFrames();
  const reason = raceDnfReason(raceState.car, frames);
  if (reason) { endRace(reason); return; }
  if (frames < 0) {
    holdRaceCar(raceState.car, raceState.track.start);
    showRaceBanner(String(Math.ceil(-frames / RACE_FPS)));
    return;
  }
  if (raceState.phase === 'countdown') startRaceClock();
  recordRaceGhost(raceState, frames);
  if (!advanceRace(raceState, raceState.car.x, raceState.car.y, frames)) return;
  if (raceState.next === raceState.track.checkpoints.length) { recordRaceGhostFinish(raceState, frames); endRace(null); return; }
  markRaceSplit(frames);
}

function raceAmbientFrame() {
  return isRaceRun() && raceState ? RACE_TIME_FRAMES[RACE_CATALOGUE[raceState.track.index].time] : null;
}

runModes.race = {
  lowerIsBetter: true,
  formatScore: formatRaceTime,
  formatDelta: formatRaceSeconds,
  start(config) {
    policeOn = false;
    missionsOn = false;
    wanted = 0; wantedHeat = 0; updateStars();
    const track = raceTrack(raceGraphFromCity(), config.roomCode, config.race);
    const car = makeRaceCar(track.start);
    cars.push(car);
    seatPlayerIn(car);
    const id = raceId(track.code, track.index);
    raceState = {
      track, phase: 'countdown', goFrame: matchElapsedFrames + RACE_COUNTDOWN_FRAMES, next: 0, splits: [], car,
      best: raceBestEntry(id), splitDelta: 0, splitUntil: 0, dnf: null, bannerCount: null,
      recording: [], ghosts: makeRaceGhosts(config.ghost === 'pb' ? raceGhostRuns(id) : [], car),
    };
    if (config.ghost === 'world') loadWorldRaceGhosts(raceState, id);
  },
  result(state, outcome) {
    const complete = outcome === 'finish';
    const track = raceState.track;
    const frames = Math.min(Math.max(0, raceFrames()), RACE_DNF_FRAMES);
    const ms = raceFramesToMs(frames);
    const bestBefore = raceState.best ? raceState.best.ms : null;
    const position = complete ? racePlayerPosition(raceState, frames) : raceEntrants(raceState);
    return {
      mode: 'race', job: null, titleKey: complete ? 'race.finish' : 'race.dnf.' + (raceState.dnf || 'quit'), score: ms,
      medal: complete ? raceMedal(ms, track.parMs) : null, bestBefore,
      newBest: complete && !hasRunMutators() && (bestBefore === null || runBeats('race', ms, bestBefore)), complete,
      firstRunKey: 'race.firstRun',
      stats: [
        { key: 'race.checkpoints', value: raceState.next + '/' + track.checkpoints.length },
        { key: 'race.stat.position', value: position + '/' + raceEntrants(raceState) },
      ],
    };
  },
  hud(state) {
    const split = raceHudSplit(state);
    return split ? raceHudHead(state) + '   ' + split : raceHudHead(state);
  },
};

gameEvents.on('run:end', payload => {
  if (!isRaceRun() || !raceState) return;
  raceState.phase = 'done';
  if (!payload.complete || hasRunMutators()) return;
  const id = raceId(raceState.track.code, raceState.track.index);
  const splits = raceState.splits.slice();
  recordRaceBest(id, payload.score, splits, payload.medal);
  saveRaceGhostRun(id, { samples: raceState.recording, ms: payload.score, splits });
});
