const RACE_RIVALS = [
  { name: 'race.rival.0', color: '#3dd6ff', cruise: 5.7, corner: 2.8 },
  { name: 'race.rival.1', color: '#ffb02e', cruise: 4.8, corner: 2.35 },
];
const RACE_RIVAL_LOOKAHEAD = 90, RACE_RIVAL_STEER = 0.09, RACE_RIVAL_CORNER_RANGE = 160, RACE_RIVAL_NODE_RADIUS = 70;
const RACE_RIVAL_ACCEL = 0.12, RACE_RIVAL_BRAKE = 0.25;
const RACE_RIVAL_STUCK_SPEED = 0.5, RACE_RIVAL_STUCK_FRAMES = 90;
const RACE_RIVAL_CATCH_UP = 1.1;
const RACE_RIVAL_UNSTICK_STEP = 30, RACE_RIVAL_UNSTICK_REACH = 600, RACE_RIVAL_UNSTICK_CLEAR = 60;

function makeRaceRival(track, slot, profile) {
  const grid = raceGridSlot(track.start, slot);
  const car = makeRaceCar(grid);
  const rival = { profile, pathIndex: 1, next: 0, finishFrame: null, stuckFrames: 0, grid, laneOffset: LANE, clearFrames: 0 };
  Object.assign(car, { role: 'racer', driver: 'cpu', color: profile.color, rival });
  return car;
}

function raceRivalAlong(from, to, x, y) {
  const length = dist(from.x, from.y, to.x, to.y);
  return clamp(((x - from.x) * (to.x - from.x) + (y - from.y) * (to.y - from.y)) / length, 0, length);
}

function raceRivalPathPoint(path, pathIndex, along, laneOffset) {
  let index = pathIndex, remaining = along, segmentLength = dist(path[index - 1].x, path[index - 1].y, path[index].x, path[index].y);
  while (index < path.length - 1 && remaining > segmentLength) {
    remaining -= segmentLength;
    index++;
    segmentLength = dist(path[index - 1].x, path[index - 1].y, path[index].x, path[index].y);
  }
  const segmentStart = path[index - 1];
  const direction = raceUnitDirection(segmentStart, path[index]);
  const reach = Math.min(remaining, segmentLength);
  return {
    x: segmentStart.x + direction.x * reach - direction.y * laneOffset,
    y: segmentStart.y + direction.y * reach + direction.x * laneOffset,
    index, direction, overshoot: remaining - reach,
  };
}

function raceRivalTarget(path, pathIndex, x, y, laneOffset) {
  return raceRivalPathPoint(path, pathIndex, raceRivalAlong(path[pathIndex - 1], path[pathIndex], x, y) + RACE_RIVAL_LOOKAHEAD, laneOffset);
}

function raceRivalCornerSpeed(car, path) {
  const { profile, pathIndex } = car.rival;
  const corner = path[pathIndex];
  if (pathIndex >= path.length - 1 || dist(car.x, car.y, corner.x, corner.y) > RACE_RIVAL_CORNER_RANGE) return profile.cruise;
  const incoming = raceUnitDirection(path[pathIndex - 1], corner), outgoing = raceUnitDirection(corner, path[pathIndex + 1]);
  const straightness = clamp(incoming.x * outgoing.x + incoming.y * outgoing.y, 0, 1);
  return profile.corner + (profile.cruise - profile.corner) * straightness;
}

function raceRivalTargetSpeed(car, path) {
  const catchUp = raceState.next > car.rival.next ? RACE_RIVAL_CATCH_UP : 1;
  return Math.min(raceRivalCornerSpeed(car, path) * catchUp, RACE_CAR.top);
}

function advanceRaceRival(car, track, frames) {
  const rival = car.rival, path = track.path;
  while (rival.pathIndex < path.length - 1 && dist(car.x, car.y, path[rival.pathIndex].x, path[rival.pathIndex].y) <= RACE_RIVAL_NODE_RADIUS) rival.pathIndex++;
  if (!raceCheckpointReached(track, rival.next, car.x, car.y)) return;
  rival.next++;
  if (rival.next === track.checkpoints.length) rival.finishFrame = frames;
}

function raceRivalSpotClear(car, spot) {
  if (boxHits(spot.x, spot.y, car.colH, car.colH)) return false;
  return cars.every(other => other === car || dist(other.x, other.y, spot.x, spot.y) >= RACE_RIVAL_UNSTICK_CLEAR);
}

function raceRivalUnstickSpot(car, track) {
  const path = track.path, pathIndex = car.rival.pathIndex;
  const along = raceRivalAlong(path[pathIndex - 1], path[pathIndex], car.x, car.y);
  const clearFrom = raceRivalBlockageAhead(car, path);
  let next = car.rival.next;
  for (let walked = RACE_RIVAL_UNSTICK_STEP; walked <= RACE_RIVAL_UNSTICK_REACH; walked += RACE_RIVAL_UNSTICK_STEP) {
    const spot = raceRivalPathPoint(path, pathIndex, along + walked, LANE);
    if (spot.overshoot > 0) return null;
    if (raceCheckpointReached(track, next, spot.x, spot.y)) next++;
    if (walked > clearFrom && raceRivalSpotClear(car, spot)) return { ...spot, next };
  }
  return null;
}

function unstickRaceRival(car, track, moved, frames) {
  const rival = car.rival;
  rival.stuckFrames = moved < RACE_RIVAL_STUCK_SPEED ? rival.stuckFrames + 1 : 0;
  if (rival.stuckFrames < RACE_RIVAL_STUCK_FRAMES) return;
  rival.stuckFrames = 0;
  const spot = raceRivalUnstickSpot(car, track);
  if (!spot) return;
  placeRaceCar(car, { x: spot.x, y: spot.y, angle: datan2(spot.direction.y, spot.direction.x) });
  Object.assign(rival, { pathIndex: spot.index, next: spot.next, laneOffset: LANE, clearFrames: 0 });
  if (rival.next === track.checkpoints.length) rival.finishFrame = frames;
}

function updateRaceRival(car, frames) {
  if (car.exploded) return;
  const track = raceState.track, path = track.path;
  const finished = car.rival.finishFrame !== null;
  const targetSpeed = finished ? 0 : raceRivalTrafficSpeed(car, path, raceRivalTargetSpeed(car, path));
  const target = raceRivalTarget(path, car.rival.pathIndex, car.x, car.y, car.rival.laneOffset);
  car.angle = steerToward(car.angle, datan2(target.y - car.y, target.x - car.x), RACE_RIVAL_STEER);
  car.speed += clamp(targetSpeed - car.speed, -RACE_RIVAL_BRAKE, RACE_RIVAL_ACCEL);
  const fromX = car.x, fromY = car.y;
  car.dir = { x: dcos(car.angle), y: dsin(car.angle) };
  moveBox(car, car.dir.x * car.speed, car.dir.y * car.speed, car.colH, car.colH);
  if (finished) return;
  advanceRaceRival(car, track, frames);
  unstickRaceRival(car, track, dist(fromX, fromY, car.x, car.y), frames);
}
