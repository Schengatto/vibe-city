const RACE_COUNTDOWN_FRAMES = 180;
const RACE_CHECKPOINT_RADIUS = 80;
const RACE_DNF_FRAMES = 21600;
const RACE_CAR = { mass: 1.0, accel: 0.16, top: 6.2, gears: 5, livery: 'race' };
const RACE_CAR_COLOR = '#ff3ea5';
const RACE_SPLIT_FRAMES = 120;
const RACE_GO_BANNER_MS = 1000;
const RACE_MEDAL_ORDER = ['gold', 'silver', 'bronze'];
const RACE_RING_COLOR = '#33e0ff';
const RACE_RING_FADED_ALPHA = 0.3;
const RACE_HUD_COLOR = '#ffd23a';
const RACE_AHEAD_COLOR = '#3dff9e';
const RACE_BEHIND_COLOR = '#ff5a5a';

let raceState = null;
let racePickCity = RACE_CITIES[0];
let racePickTrack = 0;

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

function readRaceBests() {
  const bests = store.get('raceBests', {});
  return bests !== null && typeof bests === 'object' && !Array.isArray(bests) ? bests : {};
}

function raceBestEntry(id) {
  const entry = readRaceBests()[id];
  return entry && Number.isFinite(entry.ms) ? entry : null;
}

function recordRaceBest(id, ms, splits, medal) {
  const bests = readRaceBests();
  const previous = bests[id];
  if (previous && Number.isFinite(previous.ms) && !runBeats('race', ms, previous.ms)) return;
  bests[id] = { ms, splits, medal, at: Date.now() };
  store.set('raceBests', bests);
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
  $('#bigTitle').textContent = t('race.city.' + raceState.track.code) + '   ' + t('race.track.' + raceState.track.index);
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
  if (!advanceRace(raceState, raceState.car.x, raceState.car.y, frames)) return;
  if (raceState.next === raceState.track.checkpoints.length) { endRace(null); return; }
  markRaceSplit(frames);
}

function raceHudHead(state) {
  return t('race.cp', { n: state.next, total: state.track.checkpoints.length }) + '   ' + formatRaceTime(raceFramesToMs(raceFrames()));
}

function raceHudSplit(state) {
  return matchElapsedFrames < state.splitUntil ? t('race.split', { delta: formatRunDelta(state.splitDelta, formatRaceSeconds) }) : '';
}

function drawRaceRing(checkpoint, alpha) {
  if (!checkpoint) return;
  const x = checkpoint.x - camX, y = checkpoint.y - camY;
  if (x < -RACE_CHECKPOINT_RADIUS || y < -RACE_CHECKPOINT_RADIUS || x > vw + RACE_CHECKPOINT_RADIUS || y > vh + RACE_CHECKPOINT_RADIUS) return;
  ctx.save();
  ctx.globalAlpha = alpha; ctx.strokeStyle = RACE_RING_COLOR; ctx.lineWidth = 6;
  ctx.beginPath(); ctx.arc(x, y, RACE_CHECKPOINT_RADIUS, 0, TAU); ctx.stroke();
  ctx.restore();
}

function drawRaceHud() {
  const head = raceHudHead(raceState);
  const split = raceHudSplit(raceState);
  ctx.font = 'bold 16px Trebuchet MS'; ctx.textAlign = 'left';
  const headText = split ? head + '   ' : head;
  const headWidth = ctx.measureText(headText).width;
  const width = headWidth + (split ? ctx.measureText(split).width : 0);
  const left = vw / 2 - width / 2;
  ctx.fillStyle = 'rgba(0,0,0,.55)'; roundRect(left - 12, 10, width + 24, 28, 14); ctx.fill();
  ctx.fillStyle = RACE_HUD_COLOR; ctx.fillText(headText, left, 30);
  if (split) { ctx.fillStyle = raceState.splitDelta <= 0 ? RACE_AHEAD_COLOR : RACE_BEHIND_COLOR; ctx.fillText(split, left + headWidth, 30); }
}

function drawRace() {
  if (!raceState || raceState.phase === 'done') return;
  const checkpoints = raceState.track.checkpoints;
  drawRaceRing(checkpoints[raceState.next + 1], RACE_RING_FADED_ALPHA);
  drawRaceRing(checkpoints[raceState.next], 1);
  drawGuide(checkpoints[raceState.next], RACE_RING_COLOR, null);
  drawRaceHud();
}

function createRaceTrackRow(index, best) {
  const row = document.createElement('button'); row.className = 'raceRow' + (index === racePickTrack ? ' active' : '');
  const name = document.createElement('span'); name.className = 'shiftJob'; name.textContent = (index + 1) + '  ' + t('race.track.' + index);
  const bestLabel = document.createElement('span'); bestLabel.className = 'shiftBest';
  bestLabel.textContent = best ? t('race.best', { time: formatRaceTime(best.ms) }) + (RUN_MEDAL_GLYPHS[best.medal] ? ' ' + RUN_MEDAL_GLYPHS[best.medal] : '') : t('race.none');
  row.append(name, bestLabel);
  row.onclick = () => { racePickTrack = index; renderRacePanel(); };
  return row;
}

function renderRacePanel() {
  const tabs = $('#raceCities'), list = $('#raceList'); if (!tabs || !list) return;
  tabs.textContent = ''; list.textContent = '';
  for (const code of RACE_CITIES) {
    const tab = document.createElement('button'); tab.className = 'boardTab' + (code === racePickCity ? ' active' : '');
    tab.textContent = t('race.city.' + code);
    tab.onclick = () => { racePickCity = code; renderRacePanel(); };
    tabs.appendChild(tab);
  }
  for (let index = 0; index < RACES_PER_CITY; index++) list.appendChild(createRaceTrackRow(index, raceBestEntry(raceId(racePickCity, index))));
}

function launchSelectedRace() {
  const ghost = document.querySelector('input[name="raceGhost"]:checked');
  launchRun({ mode: 'race', roomCode: racePickCity, race: racePickTrack, ghost: ghost ? ghost.value : 'none', mutators: [] });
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
    raceState = {
      track, phase: 'countdown', goFrame: matchElapsedFrames + RACE_COUNTDOWN_FRAMES, next: 0, splits: [], car,
      best: raceBestEntry(raceId(track.code, track.index)), splitDelta: 0, splitUntil: 0, dnf: null, bannerCount: null,
    };
  },
  result(state, outcome) {
    const complete = outcome === 'finish';
    const track = raceState.track;
    const ms = raceFramesToMs(Math.min(Math.max(0, raceFrames()), RACE_DNF_FRAMES));
    const bestBefore = raceState.best ? raceState.best.ms : null;
    return {
      mode: 'race', job: null, titleKey: complete ? 'race.finish' : 'race.dnf.' + (raceState.dnf || 'quit'), score: ms,
      medal: complete ? raceMedal(ms, track.parMs) : null, bestBefore,
      newBest: complete && !hasRunMutators() && (bestBefore === null || runBeats('race', ms, bestBefore)), complete,
      firstRunKey: 'race.firstRun',
      stats: [{ key: 'race.checkpoints', value: raceState.next + '/' + track.checkpoints.length }],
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
  recordRaceBest(raceId(raceState.track.code, raceState.track.index), payload.score, raceState.splits.slice(), payload.medal);
});
