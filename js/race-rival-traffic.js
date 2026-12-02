const RACE_RIVAL_SCAN = 300, RACE_RIVAL_REAR_GAP = 70, RACE_RIVAL_ALONGSIDE = 60;
const RACE_RIVAL_SLOWER_MARGIN = 0.3, RACE_RIVAL_RETURN_HOLD = 15, RACE_RIVAL_SIDE_PAD = 2, RACE_RIVAL_FOLLOW_GAP = 10;
const RACE_RIVAL_PULL_OUT_GAP = 170;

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

function raceRivalBlockerAhead(sightings, laneOffset, desiredSpeed) {
  const blockers = sightings.filter(sighting => sighting.ahead > 0 && raceRivalInLane(sighting, laneOffset) && raceRivalSlower(sighting, desiredSpeed));
  return Math.min(Infinity, ...blockers.map(sighting => sighting.ahead));
}

function raceRivalLaneFree(sightings, laneOffset, desiredSpeed) {
  return !sightings.some(sighting => raceRivalInLane(sighting, laneOffset) && (sighting.ahead < RACE_RIVAL_ALONGSIDE || raceRivalSlower(sighting, desiredSpeed)));
}

const raceRivalPassThreat = (sightings, desiredSpeed) => sightings.some(sighting => sighting.ahead > 0 && raceRivalInLane(sighting, -LANE) && raceRivalSlower(sighting, desiredSpeed));

function raceRivalPickLane(rival, sightings, desiredSpeed) {
  const blockerAhead = raceRivalBlockerAhead(sightings, LANE, desiredSpeed);
  if (rival.laneOffset === LANE) {
    rival.clearFrames = 0;
    if (blockerAhead < Infinity && raceRivalLaneFree(sightings, -LANE, desiredSpeed)) rival.laneOffset = -LANE;
    return;
  }
  if (blockerAhead > RACE_RIVAL_ALONGSIDE && blockerAhead < Infinity && raceRivalPassThreat(sightings, desiredSpeed)) {
    rival.laneOffset = LANE;
    return;
  }
  rival.clearFrames = raceRivalLaneFree(sightings, LANE, desiredSpeed) ? rival.clearFrames + 1 : 0;
  if (rival.clearFrames >= RACE_RIVAL_RETURN_HOLD) rival.laneOffset = LANE;
}

function raceRivalFollowGap(sighting, laneOffset) {
  return sighting.speed < RACE_RIVAL_STUCK_SPEED && raceRivalInLane(sighting, laneOffset) ? RACE_RIVAL_PULL_OUT_GAP : RACE_RIVAL_FOLLOW_GAP;
}

function raceRivalSafeSpeed(car, frame, sightings, desiredSpeed) {
  const ownOffset = (car.x - frame.from.x) * frame.side.x + (car.y - frame.from.y) * frame.side.y;
  let safeSpeed = desiredSpeed;
  for (const sighting of sightings) {
    if (sighting.ahead <= 0 || Math.abs(sighting.offset - ownOffset) >= sighting.reach + RACE_RIVAL_SIDE_PAD) continue;
    const gap = Math.max(0, sighting.ahead - sighting.length - raceRivalFollowGap(sighting, car.rival.laneOffset));
    safeSpeed = Math.min(safeSpeed, Math.max(0, sighting.speed) + Math.sqrt(2 * RACE_RIVAL_BRAKE * gap));
  }
  return safeSpeed;
}

function raceRivalBlockageAhead(car, path) {
  const frame = raceRivalLaneFrame(path, car.rival.pathIndex);
  const ownOffset = (car.x - frame.from.x) * frame.side.x + (car.y - frame.from.y) * frame.side.y;
  const ahead = raceRivalSightings(car, frame).filter(sighting => sighting.ahead > 0);
  const nearest = blockers => Math.min(Infinity, ...blockers.map(sighting => sighting.ahead));
  const inCorridor = nearest(ahead.filter(sighting => Math.abs(sighting.offset - ownOffset) < sighting.reach + RACE_RIVAL_SIDE_PAD));
  const inLane = nearest(ahead.filter(sighting => raceRivalInLane(sighting, LANE) && sighting.speed < RACE_RIVAL_STUCK_SPEED));
  return Math.max(...[inCorridor, inLane].filter(Number.isFinite), 0);
}

function raceRivalTrafficSpeed(car, path, desiredSpeed) {
  const frame = raceRivalLaneFrame(path, car.rival.pathIndex);
  const sightings = raceRivalSightings(car, frame);
  raceRivalPickLane(car.rival, sightings, desiredSpeed);
  return raceRivalSafeSpeed(car, frame, sightings, desiredSpeed);
}
