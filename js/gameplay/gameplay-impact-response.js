const IMPACT_RESTITUTION = 0.45;
const KNOCKBACK_FRICTION = 0.86, DERAILED_FRICTION = 0.94;
const WALL_BOUNCE = -0.35;
const REVERSE_SPEED_SHARE = 0.45;
const DERAIL_IMPULSE = 2.4, HEAVY_HIT_MASS_RATIO = 1.6;
const DERAIL_BASE_FRAMES = 40, DERAIL_FRAMES_PER_IMPULSE = 12, MAX_DERAIL_FRAMES = 140;
const SPIN_GAIN = 0.12, MAX_SPIN_RATE = 0.12, SPIN_DAMPING = 0.85, SPIN_REST = 0.002;
const IMMOVABLE_REMOTE_MASS_FACTOR = 8;
const FREE_BODY_ROLES = new Set(['parked', 'police', 'armycar']);
const RAIL_SPEED_LIMITS = { min: 0, max: Infinity };

const derailable = c => c.role === 'traffic' && c.edge != null;
const isDerailed = c => c.derailT > 0 && derailable(c);

function shoveCar(c, dx, dy) {
  if (isDerailed(c)) {
    const startX = c.x, startY = c.y;
    moveBox(c, dx, dy, c.colH, c.colH);
    c.kox += c.x - startX; c.koy += c.y - startY;
    return;
  }
  if (railBound(c)) {
    const along = dx * c.dir.x + dy * c.dir.y;
    c.t = clamp(c.t + (along / Math.max(1, edges[c.edge].len)) * c.ed, 0, 1);
  }
  moveBox(c, dx, dy, c.colH, c.colH);
}
const carVel = c => ({ x: dcos(c.angle) * c.speed + c.kvx, y: dsin(c.angle) * c.speed + c.kvy });

function impulseSpeedLimits(c) {
  if (railBound(c)) return RAIL_SPEED_LIMITS;
  const top = c.top || Infinity;
  return { min: -top * REVERSE_SPEED_SHARE, max: top };
}
function derailCar(c, impulse) {
  if (!isDerailed(c)) {
    c.kvx += dcos(c.angle) * c.speed; c.kvy += dsin(c.angle) * c.speed;
    c.speed = 0;
  }
  const frames = Math.min(MAX_DERAIL_FRAMES, DERAIL_BASE_FRAMES + impulse * DERAIL_FRAMES_PER_IMPULSE);
  c.derailT = Math.max(c.derailT || 0, Math.round(frames));
}
function applyImpulse(c, dvx, dvy, allowDerail = false) {
  if (allowDerail && derailable(c) && dhypot(dvx, dvy) > DERAIL_IMPULSE) derailCar(c, dhypot(dvx, dvy));
  if (FREE_BODY_ROLES.has(c.role) || isDerailed(c)) { c.kvx += dvx; c.kvy += dvy; return; }
  const ca = dcos(c.angle), sa = dsin(c.angle);
  const limits = impulseSpeedLimits(c);
  const newSpeed = clamp(c.speed + dvx * ca + dvy * sa, limits.min, limits.max);
  const along = newSpeed - c.speed;
  c.speed = newSpeed;
  c.kvx += dvx - ca * along;
  c.kvy += dvy - sa * along;
}
function spinFromImpact(c, contactX, contactY, dvx, dvy) {
  if (c.isTank) return;
  const w = c.w || 46, h = c.h || 24;
  const inertiaArmSquared = (w * w + h * h) / 12;
  const torque = (contactX - c.x) * dvy - (contactY - c.y) * dvx;
  c.yaw = clamp((c.yaw || 0) + torque * SPIN_GAIN / inertiaArmSquared, -MAX_SPIN_RATE, MAX_SPIN_RATE);
}
function kickVehicle(c, striker, dvx, dvy, contact) {
  const massRatio = (striker.mass || nominalVehicleMass(striker)) / (c.mass || nominalVehicleMass(c));
  const heavyHit = massRatio >= HEAVY_HIT_MASS_RATIO;
  applyImpulse(c, dvx, dvy, heavyHit);
  if (heavyHit) spinFromImpact(c, contact.px, contact.py, dvx, dvy);
}
function settleSpin(c) {
  if (!c.yaw) return 0;
  const step = c.yaw;
  c.yaw *= SPIN_DAMPING;
  if (Math.abs(c.yaw) < SPIN_REST) c.yaw = 0;
  return step;
}
function bounceOffWalls(c, friction) {
  if (c.hitX) { if (Math.abs(c.kvx) > 2.2) spawnSparks(c.x, c.y, 3); c.kvx *= WALL_BOUNCE; }
  if (c.hitY) { if (Math.abs(c.kvy) > 2.2) spawnSparks(c.x, c.y, 3); c.kvy *= WALL_BOUNCE; }
  c.kvx *= friction; c.kvy *= friction;
  if (Math.abs(c.kvx) < 0.05) c.kvx = 0;
  if (Math.abs(c.kvy) < 0.05) c.kvy = 0;
}
function applyKnockback(c) {
  c.angle += settleSpin(c);
  if (!c.kvx && !c.kvy) return;
  moveBox(c, c.kvx, c.kvy, c.colH, c.colH);
  bounceOffWalls(c, KNOCKBACK_FRICTION);
}
function slideDerailedCar(c) {
  const laneX = c.x, laneY = c.y;
  c.x = laneX + c.kox; c.y = laneY + c.koy;
  moveBox(c, c.kvx, c.kvy, c.colH, c.colH);
  bounceOffWalls(c, DERAILED_FRICTION);
  c.kox = c.x - laneX; c.koy = c.y - laneY;
  c.koa += settleSpin(c);
  c.angle += c.koa;
  c.derailT--;
  if (c.derailT === 0) reanchorToRoad(c);
}
function reanchorToRoad(c) {
  const actualX = c.x, actualY = c.y;
  const along = c.kox * c.dir.x + c.koy * c.dir.y;
  c.t = clamp(c.t + (along / Math.max(1, edges[c.edge].len)) * c.ed, 0, 1);
  railPlace(c);
  c.kox = actualX - c.x; c.koy = actualY - c.y;
  c.koa = angDiff(0, c.koa);
}
function vehicleImpactSeverity(target, striker) {
  const strikerMass = striker.mass || nominalVehicleMass(striker), targetMass = target.mass || nominalVehicleMass(target);
  return clamp(Math.sqrt(strikerMass / targetMass), 0.5, 2);
}
function remoteContactMass(remote) {
  const mass = remote.mass || nominalVehicleMass(remote);
  return remote.role === 'parked' || remote.role === 'police' ? mass * IMMOVABLE_REMOTE_MASS_FACTOR : mass;
}
