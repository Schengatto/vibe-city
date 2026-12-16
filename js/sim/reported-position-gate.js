const REPORTED_POSITION_SLACK = 1.5;
const REPORTED_POSITION_TOLERANCE_PX = 64;
const REPORTED_FOOT_MAX_SPEED = 2.6;

function reportedCarTop(car) {
  return Number.isFinite(car.top) ? car.top : FASTEST_VEHICLE_TOP;
}

function reportedFootMaxSpeed(pl) {
  return pl.car ? Math.max(REPORTED_FOOT_MAX_SPEED, reportedCarTop(pl.car)) : REPORTED_FOOT_MAX_SPEED;
}

function newReportedPositionSlot(x, y, car) {
  return { x, y, trailX: x, trailY: y, frame, car };
}

function resetReportedPositionGate(pl, x = pl.x, y = pl.y) {
  pl.footReportGate = newReportedPositionSlot(x, y, null);
  pl.carReportGate = pl.car ? newReportedPositionSlot(pl.car.x, pl.car.y, pl.car) : null;
}

function footReportGate(pl) {
  if (!pl.footReportGate) pl.footReportGate = newReportedPositionSlot(pl.x, pl.y, null);
  return pl.footReportGate;
}

function carReportGate(pl) {
  const car = pl.car;
  if (!pl.carReportGate || pl.carReportGate.car !== car) pl.carReportGate = newReportedPositionSlot(car.x, car.y, car);
  return pl.carReportGate;
}

function pointWithinReach(originX, originY, x, y, reach) {
  if (!Number.isFinite(x) || !Number.isFinite(y)) return { x: originX, y: originY };
  const distance = dist(x, y, originX, originY);
  if (distance <= reach) return { x, y };
  const scale = reach / distance;
  return { x: originX + (x - originX) * scale, y: originY + (y - originY) * scale };
}

function gateFreshReportedPoint(slot, reportedX, reportedY, maxSpeed) {
  const speedReach = maxSpeed * (frame - slot.frame) * REPORTED_POSITION_SLACK;
  const accepted = pointWithinReach(slot.trailX, slot.trailY, +reportedX, +reportedY, speedReach + REPORTED_POSITION_TOLERANCE_PX);
  const trail = pointWithinReach(slot.trailX, slot.trailY, accepted.x, accepted.y, speedReach);
  slot.x = accepted.x; slot.y = accepted.y;
  slot.trailX = trail.x; slot.trailY = trail.y; slot.frame = frame;
}

function applyGatedPositionReport(pl) {
  const fresh = pl.freshReport === true;
  pl.freshReport = false;
  const foot = footReportGate(pl);
  if (fresh) gateFreshReportedPoint(foot, pl.rx, pl.ry, reportedFootMaxSpeed(pl));
  pl.x = foot.x; pl.y = foot.y;
  if (!pl.car || pl.rcx == null) return;
  const car = pl.car, top = reportedCarTop(car), slot = carReportGate(pl);
  if (fresh) gateFreshReportedPoint(slot, pl.rcx, pl.rcy, top);
  car.x = slot.x; car.y = slot.y;
  if (pl.rca != null) car.angle = pl.rca;
  if (Number.isFinite(pl.rcsp)) car.speed = clamp(pl.rcsp, -top, top);
}
