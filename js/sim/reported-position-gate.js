const REPORTED_POSITION_SLACK = 1.5;
const REPORTED_POSITION_TOLERANCE_PX = 64;
const REPORTED_FOOT_MAX_SPEED = 2.6;

function storeReportedPosition(pl, cmd) {
  if (!Number.isFinite(cmd.px) || !Number.isFinite(cmd.py)) return;
  pl.rx = cmd.px; pl.ry = cmd.py; pl.hasReport = true; pl.freshReport = true;
  if (!Number.isFinite(cmd.cx) || !Number.isFinite(cmd.cy)) { pl.rcx = null; return; }
  pl.rcx = cmd.cx; pl.rcy = cmd.cy;
  pl.rca = Number.isFinite(cmd.ca) ? cmd.ca : null;
  pl.rcsp = Number.isFinite(cmd.csp) ? cmd.csp : null;
}

function reportedCarTop(car) {
  return Number.isFinite(car.top) ? car.top : FASTEST_VEHICLE_TOP;
}

function reportedFootMaxSpeed(pl) {
  return pl.car ? Math.max(REPORTED_FOOT_MAX_SPEED, reportedCarTop(pl.car)) : REPORTED_FOOT_MAX_SPEED;
}

function newReportedPositionSlot(x, y, car) {
  return { x, y, trailX: x, trailY: y, frame, car };
}

function shiftReportedPositionSlot(slot, x, y) {
  if (!Number.isFinite(x) || !Number.isFinite(y)) return;
  slot.trailX += x - slot.x; slot.trailY += y - slot.y;
  slot.x = x; slot.y = y;
}

function releaseReportedCar(pl) {
  const slot = pl.carReportGate;
  pl.carReportGate = null;
  if (slot.car.driver) return;
  slot.car.x += slot.trailX - slot.x; slot.car.y += slot.trailY - slot.y;
}

function resetReportedPositionGate(pl, x, y) {
  if (pl.carReportGate) releaseReportedCar(pl);
  pl.footReportGate = newReportedPositionSlot(x, y, null);
}

function footReportGate(pl) {
  if (!pl.footReportGate) pl.footReportGate = newReportedPositionSlot(pl.x, pl.y, null);
  return pl.footReportGate;
}

function carReportGate(pl) {
  if (!pl.carReportGate) pl.carReportGate = newReportedPositionSlot(pl.car.x, pl.car.y, pl.car);
  return pl.carReportGate;
}

function pointWithinReach(originX, originY, x, y, reach) {
  if (!Number.isFinite(originX) || !Number.isFinite(originY)) return { x, y };
  const distance = dist(x, y, originX, originY);
  if (distance <= reach) return { x, y };
  const scale = reach / distance;
  return { x: originX + (x - originX) * scale, y: originY + (y - originY) * scale };
}

function gateFreshReportedPoint(slot, reportedX, reportedY, maxSpeed) {
  const speedReach = maxSpeed * (frame - slot.frame) * REPORTED_POSITION_SLACK;
  const accepted = pointWithinReach(slot.trailX, slot.trailY, reportedX, reportedY, speedReach + REPORTED_POSITION_TOLERANCE_PX);
  const trail = pointWithinReach(slot.trailX, slot.trailY, accepted.x, accepted.y, speedReach);
  slot.x = accepted.x; slot.y = accepted.y;
  slot.trailX = trail.x; slot.trailY = trail.y; slot.frame = frame;
}

function applyGatedPositionReport(pl) {
  const fresh = pl.freshReport === true;
  pl.freshReport = false;
  const foot = footReportGate(pl);
  if (pl.carReportGate && pl.carReportGate.car !== pl.car) { releaseReportedCar(pl); shiftReportedPositionSlot(foot, pl.x, pl.y); }
  if (fresh) gateFreshReportedPoint(foot, pl.rx, pl.ry, reportedFootMaxSpeed(pl));
  pl.x = foot.x; pl.y = foot.y;
  if (!pl.car) return;
  const car = pl.car, top = reportedCarTop(car), slot = carReportGate(pl);
  if (pl.rcx == null) return;
  if (fresh) gateFreshReportedPoint(slot, pl.rcx, pl.rcy, top);
  car.x = slot.x; car.y = slot.y;
  if (pl.rca != null) car.angle = pl.rca;
  if (pl.rcsp != null) car.speed = clamp(pl.rcsp, -top * REVERSE_SPEED_SHARE, top);
}
