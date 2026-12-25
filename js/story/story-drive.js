const STORY_DRIVE_SPEEDS = { follow: 3.2, hunt: 6.0 };
const STORY_DRIVE_ACCEL = 0.2;
const STORY_DRIVE_PARK_REACH = 40;

function storyShorterDirection(route, spot) {
  const edge = edges[spot.edgeIndex];
  if (spot.edgeIndex === route.goal.edgeIndex) return route.goal.t >= spot.t ? 1 : -1;
  const towardEnd = (1 - spot.t) * edge.len + route.nodeDistance[edge.b];
  const towardStart = spot.t * edge.len + route.nodeDistance[edge.a];
  return towardEnd <= towardStart ? 1 : -1;
}

function storyKeepPoseWithKnockback(car, before) {
  car.kox = before.x - car.x; car.koy = before.y - car.y;
  car.koa = angDiff(car.angle, before.angle);
}

function putStoryCarOnRoad(car, route, mode) {
  const before = { x: car.x, y: car.y, angle: car.angle };
  const ownDrive = { maxSpeed: car.maxSpeed, accel: car.accel };
  const spot = nearestRoadSpot(car.x, car.y);
  car.role = 'getaway'; car.driver = 'crook'; car.getawayFullHealth = car.health;
  car.maxSpeed = STORY_DRIVE_SPEEDS[mode]; car.accel = STORY_DRIVE_ACCEL;
  car.edge = spot.edgeIndex; car.t = spot.t; car.ed = storyShorterDirection(route, spot);
  car.junctionTurn = null; car.speed = 0; car.kvx = 0; car.kvy = 0;
  railPlace(car);
  storyKeepPoseWithKnockback(car, before);
  car.storyDrive = { mode, route, ownDrive };
}

function storyCarAtGoal(car, route) {
  if (car.edge !== route.goal.edgeIndex) return false;
  const goalPoint = edgePos(edges[route.goal.edgeIndex], route.goal.t);
  return dist(car.x, car.y, goalPoint.x, goalPoint.y) < STORY_DRIVE_PARK_REACH;
}

function storyParkDrivenCar(car) {
  parkGetawayCar(car);
  car.storyDrive = null;
}

function driveStoryCar(car) {
  if (getawayDisabled(car)) { holdDisabledGetaway(car); return; }
  const { mode, route } = car.storyDrive;
  const speedCap = mode === 'hunt' ? getawayBendCap(car, edges[car.edge]) : getawaySpeedCap(car, edges[car.edge]);
  car.speed = Math.max(0, car.speed + clamp(speedCap - car.speed, -TRAFFIC_BRAKE, car.accel * 1.4));
  advanceAlongRoad(car, (nodeIndex, arrival) => storyRouteExit(route, nodeIndex, arrival));
  applyRailKnockback(car);
  runOverPlayer(car, false);
  runOver(car, false);
  if (mode === 'follow' && storyCarAtGoal(car, route)) storyParkDrivenCar(car);
}
