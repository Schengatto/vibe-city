const RACE_GHOST_ALPHA = 0.4;
const RACE_GHOST_COLORS = ['#ffd23a', '#c8d2e0'];
const RACE_GHOST_LABEL_LIFT = 26;

function makeRaceGhosts(runs, car) {
  return runs.map((run, index) => ({
    ...run,
    car: { x: car.x, y: car.y, angle: car.angle, w: car.w, h: car.h, color: RACE_GHOST_COLORS[index], livery: RACE_CAR.livery, role: 'ghost', speed: RACE_CAR.top },
  }));
}

function raceGhostProgress(ghost, frames) {
  const next = ghost.splits.filter(split => split <= frames).length;
  const finished = next >= ghost.splits.length;
  return { next, finishFrame: finished ? ghost.splits[ghost.splits.length - 1] : null, position: ghostSampleAt(ghost.samples, frames) };
}

function raceStandingGroup(standing) {
  if (standing.out) return 3;
  return standing.finishFrame !== null ? 0 : 1;
}

function raceStanding(checkpoints, id, point, next, finishFrame, out) {
  const checkpoint = checkpoints[next];
  return { id, finishFrame, next, distance: checkpoint ? dist(point.x, point.y, checkpoint.x, checkpoint.y) : 0, out };
}

function racePlayerStanding(state) {
  const checkpoints = state.track.checkpoints;
  const finished = state.next === checkpoints.length;
  return raceStanding(checkpoints, 'player', state.car, state.next, finished ? state.splits[state.splits.length - 1] : null, !finished && !!state.dnf);
}

function raceStandings(state, frames) {
  const checkpoints = state.track.checkpoints;
  const ghostStandings = state.ghosts.map((ghost, index) => {
    const progress = raceGhostProgress(ghost, frames);
    return raceStanding(checkpoints, index, progress.position, progress.next, progress.finishFrame, false);
  });
  return [racePlayerStanding(state), ...ghostStandings].sort((first, second) => raceStandingGroup(first) - raceStandingGroup(second)
    || first.finishFrame - second.finishFrame || second.next - first.next || first.distance - second.distance);
}

const racePlayerPosition = (state, frames) => raceStandings(state, frames).findIndex(standing => standing.id === 'player') + 1;
const raceEntrants = state => state.ghosts.length + 1;

function drawRaceGhostLabel(ghost, index) {
  ctx.fillStyle = RACE_GHOST_COLORS[index]; ctx.font = 'bold 13px Trebuchet MS'; ctx.textAlign = 'center';
  const rank = t('race.ghost.rank', { n: index + 1 });
  ctx.fillText(ghost.name ? rank + ' ' + ghost.name : rank,ghost.car.x - camX, ghost.car.y - camY - RACE_GHOST_LABEL_LIFT);
}

function drawRaceGhosts(frames) {
  raceState.ghosts.forEach((ghost, index) => {
    const sample = ghostSampleAt(ghost.samples, frames);
    Object.assign(ghost.car, { x: sample.x, y: sample.y, angle: sample.a });
    ctx.save();
    ctx.globalAlpha = RACE_GHOST_ALPHA;
    drawCar(ghost.car);
    drawRaceGhostLabel(ghost, index);
    ctx.restore();
  });
}
