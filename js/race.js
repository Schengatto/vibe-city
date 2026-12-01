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
const RACE_RIVALS = [
  { name: 'race.rival.0', color: '#3dd6ff', cruise: 5.3, corner: 2.6 },
  { name: 'race.rival.1', color: '#ffb02e', cruise: 4.5, corner: 2.2 },
];
const RACE_GRID_SIDE = 40, RACE_GRID_BACK = 60, RACE_GRID_AHEAD = 30;
const RACE_RIVAL_LOOKAHEAD = 90, RACE_RIVAL_STEER = 0.09, RACE_RIVAL_CORNER_RANGE = 160, RACE_RIVAL_NODE_RADIUS = 70;
const RACE_RIVAL_ACCEL = 0.12, RACE_RIVAL_BRAKE = 0.25;
const RACE_RIVAL_STUCK_SPEED = 0.5, RACE_RIVAL_STUCK_FRAMES = 90;
const RACE_GHOSTS_LIMIT = 12;
const RACE_GHOST_ALPHA = 0.4;

let raceState = null;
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
  if (previous && Number.isFinite(previous.ms) && !runBeats('race', ms, previous.ms)) return false;
  bests[id] = { ms, splits, medal, at: Date.now() };
  store.set('raceBests', bests);
  return true;
}

function readRaceGhosts() {
  const ghosts = store.get('raceGhosts', {});
  return ghosts !== null && typeof ghosts === 'object' && !Array.isArray(ghosts) ? ghosts : {};
}

function raceGhostSamples(id) {
  const entry = readRaceGhosts()[id];
  return entry && typeof entry.ghost === 'string' ? ghostDecode(entry.ghost) : null;
}

const raceGhostSavedAt = entry => entry && Number.isFinite(entry.at) ? entry.at : 0;

function trimRaceGhosts(ghosts, limit) {
  return Object.fromEntries(Object.entries(ghosts).sort((first, second) => raceGhostSavedAt(second[1]) - raceGhostSavedAt(first[1])).slice(0, limit));
}

function saveRaceGhost(id, samples) {
  const ghost = ghostEncode(samples);
  const ghosts = readRaceGhosts();
  delete ghosts[id];
  if (ghost) ghosts[id] = { ghost, at: Date.now() };
  store.set('raceGhosts', trimRaceGhosts(ghosts, RACE_GHOSTS_LIMIT));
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

function makeRaceGhostCar(car) {
  return { x: car.x, y: car.y, angle: car.angle, w: car.w, h: car.h, color: RACE_CAR_COLOR, livery: RACE_CAR.livery, role: 'ghost', speed: RACE_CAR.top };
}

function placeRaceCar(car, spot) {
  car.x = spot.x; car.y = spot.y; car.angle = spot.angle;
  car.speed = 0; car.kvx = 0; car.kvy = 0;
}

function holdRaceCar(car, start) {
  placeRaceCar(car, start);
  player.x = car.x; player.y = car.y;
}

const raceOnRoad = point => tileAt(Math.floor(point.x / T), Math.floor(point.y / T)) === ROAD;

function raceGridSlot(start, slot) {
  const forwardX = dcos(start.angle), forwardY = dsin(start.angle);
  const side = slot === 1 ? -RACE_GRID_SIDE : RACE_GRID_SIDE;
  const beside = { x: start.x - forwardY * side, y: start.y + forwardX * side };
  const behind = { x: start.x - forwardX * RACE_GRID_BACK * slot, y: start.y - forwardY * RACE_GRID_BACK * slot };
  const ahead = { x: start.x + forwardX * RACE_GRID_AHEAD * slot, y: start.y + forwardY * RACE_GRID_AHEAD * slot };
  const spot = [beside, behind].find(raceOnRoad) || ahead;
  return { x: spot.x, y: spot.y, angle: start.angle };
}

function makeRaceRival(track, slot, profile) {
  const grid = raceGridSlot(track.start, slot);
  const car = makeRaceCar(grid);
  Object.assign(car, { role: 'racer', driver: 'cpu', color: profile.color, rival: { profile, pathIndex: 1, next: 0, finishFrame: null, stuckFrames: 0, grid } });
  return car;
}

function raceRivalTarget(path, pathIndex, x, y) {
  const from = path[pathIndex - 1], to = path[pathIndex];
  const firstLength = dist(from.x, from.y, to.x, to.y);
  const along = clamp(((x - from.x) * (to.x - from.x) + (y - from.y) * (to.y - from.y)) / firstLength, 0, firstLength);
  let index = pathIndex, remaining = along + RACE_RIVAL_LOOKAHEAD, segmentLength = firstLength;
  while (index < path.length - 1 && remaining > segmentLength) {
    remaining -= segmentLength;
    index++;
    segmentLength = dist(path[index - 1].x, path[index - 1].y, path[index].x, path[index].y);
  }
  const segmentStart = path[index - 1];
  const direction = raceUnitDirection(segmentStart, path[index]);
  const reach = Math.min(remaining, segmentLength);
  return {
    x: segmentStart.x + direction.x * reach - direction.y * LANE,
    y: segmentStart.y + direction.y * reach + direction.x * LANE,
  };
}

function raceRivalTargetSpeed(car, path) {
  const { profile, pathIndex } = car.rival;
  const corner = path[pathIndex];
  if (pathIndex >= path.length - 1 || dist(car.x, car.y, corner.x, corner.y) > RACE_RIVAL_CORNER_RANGE) return profile.cruise;
  const incoming = raceUnitDirection(path[pathIndex - 1], corner), outgoing = raceUnitDirection(corner, path[pathIndex + 1]);
  const straightness = clamp(incoming.x * outgoing.x + incoming.y * outgoing.y, 0, 1);
  return profile.corner + (profile.cruise - profile.corner) * straightness;
}

function advanceRaceRival(car, track, frames) {
  const rival = car.rival, path = track.path;
  while (rival.pathIndex < path.length - 1 && dist(car.x, car.y, path[rival.pathIndex].x, path[rival.pathIndex].y) <= RACE_RIVAL_NODE_RADIUS) rival.pathIndex++;
  if (!raceCheckpointReached(track, rival.next, car.x, car.y)) return;
  rival.next++;
  if (rival.next === track.checkpoints.length) rival.finishFrame = frames;
}

function unstickRaceRival(car, path, moved) {
  const rival = car.rival;
  rival.stuckFrames = moved < RACE_RIVAL_STUCK_SPEED ? rival.stuckFrames + 1 : 0;
  if (rival.stuckFrames < RACE_RIVAL_STUCK_FRAMES) return;
  const back = path[rival.pathIndex - 1], ahead = path[rival.pathIndex];
  placeRaceCar(car, { x: back.x, y: back.y, angle: datan2(ahead.y - back.y, ahead.x - back.x) });
  rival.stuckFrames = 0;
}

function updateRaceRival(car, frames) {
  if (car.exploded) return;
  const track = raceState.track, path = track.path;
  const finished = car.rival.finishFrame !== null;
  const target = raceRivalTarget(path, car.rival.pathIndex, car.x, car.y);
  const targetSpeed = finished ? 0 : raceRivalTargetSpeed(car, path);
  car.angle = steerToward(car.angle, datan2(target.y - car.y, target.x - car.x), RACE_RIVAL_STEER);
  car.speed += clamp(targetSpeed - car.speed, -RACE_RIVAL_BRAKE, RACE_RIVAL_ACCEL);
  const fromX = car.x, fromY = car.y;
  car.dir = { x: dcos(car.angle), y: dsin(car.angle) };
  moveBox(car, car.dir.x * car.speed, car.dir.y * car.speed, car.colH, car.colH);
  if (finished) return;
  advanceRaceRival(car, track, frames);
  unstickRaceRival(car, path, dist(fromX, fromY, car.x, car.y));
}

function raceStandingGroup(standing) {
  if (standing.out) return standing.id === 'player' ? 3 : 2;
  return standing.finishFrame !== null ? 0 : 1;
}

function raceStandings(state) {
  const checkpoints = state.track.checkpoints;
  const standing = (id, car, next, finishFrame, out) => {
    const checkpoint = checkpoints[next];
    return { id, finishFrame, next, distance: checkpoint ? dist(car.x, car.y, checkpoint.x, checkpoint.y) : 0, out };
  };
  const playerFinished = state.next === checkpoints.length;
  const standings = [standing('player', state.car, state.next, playerFinished ? state.splits[state.splits.length - 1] : null, !playerFinished && !!state.dnf)];
  state.rivals.forEach((car, index) => standings.push(standing(index, car, car.rival.next, car.rival.finishFrame, !!car.exploded && car.rival.finishFrame === null)));
  return standings.sort((first, second) => raceStandingGroup(first) - raceStandingGroup(second)
    || first.finishFrame - second.finishFrame || second.next - first.next || first.distance - second.distance);
}

const racePlayerPosition = state => raceStandings(state).findIndex(standing => standing.id === 'player') + 1;
const raceEntrants = state => state.rivals.length + 1;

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
    raceState.rivals.forEach(rival => placeRaceCar(rival, rival.rival.grid));
    showRaceBanner(String(Math.ceil(-frames / RACE_FPS)));
    return;
  }
  if (raceState.phase === 'countdown') startRaceClock();
  recordRaceGhost(raceState, frames);
  raceState.rivals.forEach(rival => updateRaceRival(rival, frames));
  if (!advanceRace(raceState, raceState.car.x, raceState.car.y, frames)) return;
  if (raceState.next === raceState.track.checkpoints.length) { recordRaceGhostFinish(raceState, frames); endRace(null); return; }
  markRaceSplit(frames);
}

function raceHudHead(state) {
  return t('race.position', { n: racePlayerPosition(state), total: raceEntrants(state) }) + '   '
    + t('race.cp', { n: state.next, total: state.track.checkpoints.length }) + '   ' + formatRaceTime(raceFramesToMs(raceFrames()));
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
  const left = vw / 2 - width / 2, top = hudBandBottom() + 8;
  ctx.fillStyle = 'rgba(0,0,0,.55)'; roundRect(left - 12, top, width + 24, 28, 14); ctx.fill();
  ctx.fillStyle = RACE_HUD_COLOR; ctx.fillText(headText, left, top + 20);
  if (split) { ctx.fillStyle = raceState.splitDelta <= 0 ? RACE_AHEAD_COLOR : RACE_BEHIND_COLOR; ctx.fillText(split, left + headWidth, top + 20); }
}

function drawRaceGhost() {
  if (!raceState.ghost) return;
  const sample = ghostSampleAt(raceState.ghost, raceFrames());
  Object.assign(raceState.ghostCar, { x: sample.x, y: sample.y, angle: sample.a });
  ctx.save();
  ctx.globalAlpha = RACE_GHOST_ALPHA;
  drawCar(raceState.ghostCar);
  ctx.restore();
}

function drawRace() {
  if (!raceState || raceState.phase === 'done') return;
  drawRaceGhost();
  const checkpoints = raceState.track.checkpoints;
  drawRaceRing(checkpoints[raceState.next + 1], RACE_RING_FADED_ALPHA);
  drawRaceRing(checkpoints[raceState.next], 1);
  drawGuide(checkpoints[raceState.next], RACE_RING_COLOR, null);
  drawRaceHud();
}

function createRaceTrackRow(index, best) {
  const { code, time } = RACE_CATALOGUE[index];
  const row = document.createElement('button'); row.className = 'raceRow' + (index === racePickTrack ? ' active' : '');
  const name = document.createElement('span'); name.className = 'shiftJob'; name.textContent = (index + 1) + '  ' + t('race.track.' + index);
  const detail = document.createElement('span'); detail.className = 'raceDetail';
  detail.textContent = code + ' · ' + t('race.size.' + code[0]) + ' · ' + t('race.time.' + time);
  const bestLabel = document.createElement('span'); bestLabel.className = 'shiftBest';
  bestLabel.textContent = best ? t('race.best', { time: formatRaceTime(best.ms) }) + (RUN_MEDAL_GLYPHS[best.medal] ? ' ' + RUN_MEDAL_GLYPHS[best.medal] : '') : t('race.none');
  row.append(name, detail, bestLabel);
  row.onclick = () => { racePickTrack = index; renderRacePanel(); };
  return row;
}

function renderRacePanel() {
  const list = $('#raceList'); if (!list) return;
  list.textContent = '';
  RACE_CATALOGUE.forEach(({ code }, index) => list.appendChild(createRaceTrackRow(index, raceBestEntry(raceId(code, index)))));
}

function launchSelectedRace() {
  const ghost = document.querySelector('input[name="raceGhost"]:checked');
  launchRun({ mode: 'race', roomCode: RACE_CATALOGUE[racePickTrack].code, race: racePickTrack, ghost: ghost ? ghost.value : 'none', mutators: [] });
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
    const rivals = RACE_RIVALS.map((profile, index) => makeRaceRival(track, index + 1, profile));
    cars.push(...rivals);
    const id = raceId(track.code, track.index);
    const ghost = config.ghost === 'pb' ? raceGhostSamples(id) : null;
    raceState = {
      track, phase: 'countdown', goFrame: matchElapsedFrames + RACE_COUNTDOWN_FRAMES, next: 0, splits: [], car, rivals,
      best: raceBestEntry(id), splitDelta: 0, splitUntil: 0, dnf: null, bannerCount: null,
      recording: [], ghost, ghostCar: ghost && makeRaceGhostCar(car),
    };
  },
  result(state, outcome) {
    const complete = outcome === 'finish';
    const track = raceState.track;
    const ms = raceFramesToMs(Math.min(Math.max(0, raceFrames()), RACE_DNF_FRAMES));
    const bestBefore = raceState.best ? raceState.best.ms : null;
    const position = complete ? racePlayerPosition(raceState) : raceEntrants(raceState);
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
  raceState.rivals.forEach(rival => { const index = cars.indexOf(rival); if (index >= 0) cars.splice(index, 1); });
  if (!payload.complete || hasRunMutators()) return;
  const id = raceId(raceState.track.code, raceState.track.index);
  if (recordRaceBest(id, payload.score, raceState.splits.slice(), payload.medal)) saveRaceGhost(id, raceState.recording);
});
