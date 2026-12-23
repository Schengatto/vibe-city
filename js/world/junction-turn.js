const JUNCTION_REACH = HALF_ROAD;
const SHORT_LINK_LENGTH = LANE * 3;
const MAX_LINKED_NODES = 3;
const TURN_SLOWDOWN = 0.3;

const distanceToNode = car => (car.ed > 0 ? 1 - car.t : car.t) * edges[car.edge].len;
const distanceFromNode = car => (car.ed > 0 ? car.t : 1 - car.t) * edges[car.edge].len;
const nodeAtRoadEnd = road => road.direction > 0 ? edges[road.edgeIndex].b : edges[road.edgeIndex].a;
const roadPositionFromStart = (road, distance) => {
  const share = clamp(distance / Math.max(1, edges[road.edgeIndex].len), 0, 1);
  return road.direction > 0 ? share : 1 - share;
};

function lanePose(edgeIndex, direction, t) {
  const edge = edges[edgeIndex], center = edgePos(edge, t), tangent = edgeTangent(edge, t);
  const dx = tangent.x * direction, dy = tangent.y * direction;
  return { x: center.x - dy * LANE, y: center.y + dx * LANE, dx, dy };
}

function arrivalHeading(road) {
  const pose = lanePose(road.edgeIndex, road.direction, road.direction > 0 ? 1 : 0);
  return { x: pose.dx, y: pose.dy };
}

function exitPastShortLinks(arrival, chooseExit) {
  let exit = chooseExit(nodeAtRoadEnd(arrival), arrival);
  for (let hop = 1; hop < MAX_LINKED_NODES && edges[exit.edgeIndex].len < SHORT_LINK_LENGTH; hop++) {
    exit = chooseExit(nodeAtRoadEnd(exit), exit);
  }
  return exit;
}

function arcBetween(start, end) {
  const alignment = start.dx * end.dx + start.dy * end.dy;
  const chord = dhypot(end.x - start.x, end.y - start.y);
  const handle = chord * 2 / (3 * (1 + Math.sqrt(Math.max(0, (1 + alignment) / 2))));
  return {
    alignment,
    points: [
      start,
      { x: start.x + start.dx * handle, y: start.y + start.dy * handle },
      { x: end.x - end.dx * handle, y: end.y - end.dy * handle },
      end,
    ],
  };
}

function planJunctionTurn(car, chooseExit) {
  const exit = exitPastShortLinks({ edgeIndex: car.edge, direction: car.ed }, chooseExit);
  const entryReach = clamp(distanceToNode(car), 1, JUNCTION_REACH);
  const exitReach = Math.max(1, Math.min(JUNCTION_REACH, edges[exit.edgeIndex].len / 2));
  const start = lanePose(car.edge, car.ed, car.t);
  const end = lanePose(exit.edgeIndex, exit.direction, roadPositionFromStart(exit, exitReach));
  return { exit, entryReach, exitReach, ...arcBetween(start, end) };
}

const isOnJunctionExit = car => car.edge === car.junctionTurn.exit.edgeIndex && car.ed === car.junctionTurn.exit.direction;

function junctionProgress(car) {
  const turn = car.junctionTurn;
  if (!turn) return null;
  const progress = isOnJunctionExit(car)
    ? 0.5 + distanceFromNode(car) / turn.exitReach / 2
    : 0.5 - distanceToNode(car) / turn.entryReach / 2;
  return progress >= 0 && progress <= 1 ? progress : null;
}

function arcVelocity([p0, p1, p2, p3], s) {
  const r = 1 - s, a = 3 * r * r, b = 6 * r * s, c = 3 * s * s;
  return {
    x: a * (p1.x - p0.x) + b * (p2.x - p1.x) + c * (p3.x - p2.x),
    y: a * (p1.y - p0.y) + b * (p2.y - p1.y) + c * (p3.y - p2.y),
  };
}

function junctionPose(car) {
  const s = junctionProgress(car);
  if (s === null) return null;
  const [p0, p1, p2, p3] = car.junctionTurn.points;
  const r = 1 - s, a = r * r * r, b = 3 * r * r * s, c = 3 * r * s * s, d = s * s * s;
  const velocity = arcVelocity(car.junctionTurn.points, s), pace = dhypot(velocity.x, velocity.y) || 1;
  return {
    x: a * p0.x + b * p1.x + c * p2.x + d * p3.x,
    y: a * p0.y + b * p1.y + c * p2.y + d * p3.y,
    dx: velocity.x / pace, dy: velocity.y / pace,
  };
}

function roadDistancePerPixel(car) {
  const s = junctionProgress(car);
  if (s === null) return 1;
  const turn = car.junctionTurn, velocity = arcVelocity(turn.points, s);
  return 2 * (isOnJunctionExit(car) ? turn.exitReach : turn.entryReach) / Math.max(1, dhypot(velocity.x, velocity.y));
}

function crossJunctionNode(car) {
  const { exit, entryReach, exitReach } = car.junctionTurn;
  const overshoot = Math.min(exitReach, -distanceToNode(car) * exitReach / entryReach);
  car.edge = exit.edgeIndex; car.ed = exit.direction;
  car.t = roadPositionFromStart(exit, overshoot);
}

function junctionSpeedShare(car) {
  return junctionProgress(car) === null ? 1 : 1 - TURN_SLOWDOWN * (1 - car.junctionTurn.alignment);
}

function advanceAlongRoad(car, chooseExit) {
  if (!car.junctionTurn && distanceToNode(car) <= JUNCTION_REACH) car.junctionTurn = planJunctionTurn(car, chooseExit);
  car.t += car.ed * car.speed * roadDistancePerPixel(car) / Math.max(1, edges[car.edge].len);
  if (distanceToNode(car) <= 0) crossJunctionNode(car);
  else if (car.junctionTurn && isOnJunctionExit(car) && distanceFromNode(car) >= car.junctionTurn.exitReach) car.junctionTurn = null;
  railPlace(car);
}
