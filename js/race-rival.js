const RACE_RIVALS = [
  { name: 'race.rival.0', color: '#3dd6ff', cruise: 5.7, corner: 2.8 },
  { name: 'race.rival.1', color: '#ffb02e', cruise: 4.8, corner: 2.35 },
];
const RACE_RIVAL_LOOKAHEAD = 90, RACE_RIVAL_STEER = 0.09, RACE_RIVAL_CORNER_RANGE = 160, RACE_RIVAL_NODE_RADIUS = 70;
const RACE_RIVAL_ACCEL = 0.12, RACE_RIVAL_BRAKE = 0.25;
const RACE_RIVAL_STUCK_SPEED = 0.5, RACE_RIVAL_STUCK_FRAMES = 90;
const RACE_RIVAL_CATCH_UP = 1.1;
const RACE_RIVAL_SCAN = 300, RACE_RIVAL_REAR_GAP = 70, RACE_RIVAL_ALONGSIDE = 60;
const RACE_RIVAL_SLOWER_MARGIN = 0.3, RACE_RIVAL_RETURN_HOLD = 15, RACE_RIVAL_SIDE_PAD = 2, RACE_RIVAL_FOLLOW_GAP = 10;

function makeRaceRival(track, slot, profile) {
  const grid = raceGridSlot(track.start, slot);
  const car = makeRaceCar(grid);
  const rival = { profile, pathIndex: 1, next: 0, finishFrame: null, stuckFrames: 0, grid, laneOffset: LANE, clearFrames: 0 };
  Object.assign(car, { role: 'racer', driver: 'cpu', color: profile.color, rival });
  return car;
}

function raceRivalTarget(path, pathIndex, x, y, laneOffset) {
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
    x: segmentStart.x + direction.x * reach - direction.y * laneOffset,
    y: segmentStart.y + direction.y * reach + direction.x * laneOffset,
  };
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

function raceRivalLaneFrame(path, pathIndex) {
  const from = path[pathIndex - 1];
  const forward = raceUnitDirection(from, path[pathIndex]);
  return { from, forward, side: { x: -forward.y, y: forward.x } };
}

function raceRivalSighting(car, other, frame) {
  const dx = other.x - car.x, dy = other.y - car.y;
  const heading = dcos(other.angle) * frame.forward.x + dsin(other.angle) * frame.forward.y;
  return {
    ahead: dx * frame.forward.x + dy * frame.forward.y,
    offset: (other.x - frame.from.x) * frame.side.x + (other.y - frame.from.y) * frame.side.y,
    speed: (other.speed || 0) * heading,
    reach: car.colH + (other.colH || car.colH),
    length: (car.w + (other.w || car.w)) / 2,
  };
}

function raceRivalSightings(car, frame) {
  const sightings = [];
  for (const other of cars) {
    if (other === car || Math.abs(other.x - car.x) > RACE_RIVAL_SCAN || Math.abs(other.y - car.y) > RACE_RIVAL_SCAN) continue;
    const sighting = raceRivalSighting(car, other, frame);
    if (sighting.ahead > -RACE_RIVAL_REAR_GAP && sighting.ahead < RACE_RIVAL_SCAN) sightings.push(sighting);
  }
  return sightings;
}

const raceRivalInLane = (sighting, laneOffset) => Math.abs(sighting.offset - laneOffset) < sighting.reach;
const raceRivalSlower = (sighting, desiredSpeed) => sighting.speed < desiredSpeed - RACE_RIVAL_SLOWER_MARGIN;

function raceRivalLaneBlocked(sightings, laneOffset, desiredSpeed) {
  return sightings.some(sighting => sighting.ahead > 0 && raceRivalInLane(sighting, laneOffset) && raceRivalSlower(sighting, desiredSpeed));
}

function raceRivalLaneFree(sightings, laneOffset, desiredSpeed) {
  return !sightings.some(sighting => raceRivalInLane(sighting, laneOffset) && (sighting.ahead < RACE_RIVAL_ALONGSIDE || raceRivalSlower(sighting, desiredSpeed)));
}

function raceRivalPickLane(rival, sightings, desiredSpeed) {
  if (rival.laneOffset === LANE) {
    rival.clearFrames = 0;
    if (raceRivalLaneBlocked(sightings, LANE, desiredSpeed) && raceRivalLaneFree(sightings, -LANE, desiredSpeed)) rival.laneOffset = -LANE;
    return;
  }
  rival.clearFrames = raceRivalLaneFree(sightings, LANE, desiredSpeed) ? rival.clearFrames + 1 : 0;
  if (rival.clearFrames >= RACE_RIVAL_RETURN_HOLD) rival.laneOffset = LANE;
}

function raceRivalSafeSpeed(car, frame, sightings, desiredSpeed) {
  const ownOffset = (car.x - frame.from.x) * frame.side.x + (car.y - frame.from.y) * frame.side.y;
  let safeSpeed = desiredSpeed;
  for (const sighting of sightings) {
    if (sighting.ahead <= 0 || Math.abs(sighting.offset - ownOffset) >= sighting.reach + RACE_RIVAL_SIDE_PAD) continue;
    const gap = Math.max(0, sighting.ahead - sighting.length - RACE_RIVAL_FOLLOW_GAP);
    safeSpeed = Math.min(safeSpeed, Math.max(0, sighting.speed) + Math.sqrt(2 * RACE_RIVAL_BRAKE * gap));
  }
  return safeSpeed;
}

function raceRivalTrafficSpeed(car, path, desiredSpeed) {
  const frame = raceRivalLaneFrame(path, car.rival.pathIndex);
  const sightings = raceRivalSightings(car, frame);
  raceRivalPickLane(car.rival, sightings, desiredSpeed);
  return raceRivalSafeSpeed(car, frame, sightings, desiredSpeed);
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
  const targetSpeed = finished ? 0 : raceRivalTrafficSpeed(car, path, raceRivalTargetSpeed(car, path));
  const target = raceRivalTarget(path, car.rival.pathIndex, car.x, car.y, car.rival.laneOffset);
  car.angle = steerToward(car.angle, datan2(target.y - car.y, target.x - car.x), RACE_RIVAL_STEER);
  car.speed += clamp(targetSpeed - car.speed, -RACE_RIVAL_BRAKE, RACE_RIVAL_ACCEL);
  const fromX = car.x, fromY = car.y;
  car.dir = { x: dcos(car.angle), y: dsin(car.angle) };
  moveBox(car, car.dir.x * car.speed, car.dir.y * car.speed, car.colH, car.colH);
  if (finished) return;
  advanceRaceRival(car, track, frames);
  unstickRaceRival(car, path, dist(fromX, fromY, car.x, car.y));
}
