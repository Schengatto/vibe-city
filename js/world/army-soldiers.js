const SOLDIER_FIRE_RANGE = 360;
const NO_ARMY_TARGET = Object.freeze({ chase: null, shootAt: null });

function guardTarget(guard, lm) {
  const nearest = nearestArmyTarget(guard.x, guard.y);
  if (!ARMY_BASE.full || !guard.guard) return { chase: nearest, shootAt: nearest };
  const intruder = nearestArmyTarget(guard.x, guard.y, v => isArmyHostile(v) && playerInBase(lm, v));
  return { chase: intruder, shootAt: intruder || nearest };
}
function soldierChaseStep(p, lm, tp) {
  if (!ARMY_BASE.full || !(p.guard || p.yard)) return tp;
  if (p.guard) return nextGuardStep(p, lm, tp);
  if (!playerInBase(lm, p)) return tp;
  return nextGuardStep(p, lm, playerInBase(lm, tp) ? tp : armyBridgePoint(lm));
}
function updateSoldier(p) {
  const lm = landmarks[p.baseLm];
  const { chase, shootAt } = armyAlertT === 0 ? NO_ARMY_TARGET : guardTarget(p, lm);
  if (chase) { chaseArmyTarget(p, lm, chase); return; }
  updateGuardIdle(p);
  if (shootAt) shootFromDuty(p, shootAt);
}
function chaseArmyTarget(p, lm, tp) {
  const d = dhypot(tp.x - p.x, tp.y - p.y) || 1;
  const step = soldierChaseStep(p, lm, tp), hasDirectWay = step === tp || lineClear(p.x, p.y, tp.x, tp.y);
  const stepX = step.x - p.x, stepY = step.y - p.y, stepLength = dhypot(stepX, stepY) || 1;
  p.dir = { x: stepX / stepLength, y: stepY / stepLength }; p.speed = 2.1;
  const faced = hasDirectWay ? tp : step;
  p.facing = datan2(faced.y - p.y, faced.x - p.x);
  if (d < 460 && fxRandom() < 0.02) pedSay(p, SAY_ARMY, '#3d5226');
  const advance = d > 100 || !hasDirectWay ? p.speed : 0.3;
  moveBox(p, p.dir.x * advance, p.dir.y * advance, p.r, p.r);
  p.walk += advance > 0.5 ? 0.25 : 0;
  fireAtArmyTarget(p, tp, d);
}
function shootFromDuty(p, tp) {
  const d = dist(p.x, p.y, tp.x, tp.y);
  if (d < SOLDIER_FIRE_RANGE && lineClear(p.x, p.y, tp.x, tp.y)) p.facing = datan2(tp.y - p.y, tp.x - p.x);
  fireAtArmyTarget(p, tp, d);
}
function fireAtArmyTarget(p, tp, d) {
  if (p.shootCd > 0) p.shootCd--;
  if (d >= SOLDIER_FIRE_RANGE || p.shootCd > 0 || !lineClear(p.x, p.y, tp.x, tp.y)) return;
  soldierShoot(p, tp);
  p.shootCd = survivalCooldown(rndi(30, 50));
}
function updateGuardIdle(p) {
  if (!p.guard) return;
  const lm = landmarks[p.baseLm];
  if (!lm) return;
  const onDuty = p.duty.post || p.duty.route[p.routeIndex];
  const target = playerInBase(lm, p) ? onDuty : lm.gate;
  const d = dhypot(target.x - p.x, target.y - p.y);
  if (d > 4) {
    const step = ARMY_BASE.full ? nextGuardStep(p, lm, target) : target;
    const a = datan2(step.y - p.y, step.x - p.x);
    p.speed = d > 4 * T ? 1.6 : 0.9;
    p.dir = { x: dcos(a), y: dsin(a) };
    moveBox(p, p.dir.x * p.speed, p.dir.y * p.speed, p.r, p.r);
    p.facing = a; p.walk += 0.2;
    return;
  }
  p.speed = 0; p.walk = 0;
  if (p.duty.post) { p.facing = p.duty.post.facing; return; }
  if (p.pauseT > 0) { p.pauseT--; return; }
  p.routeIndex = (p.routeIndex + 1) % p.duty.route.length;
  p.pauseT = rndi(60, 140);
}
function soldierShoot(p, tp) {
  if (peaceMode()) return;
  tp = tp || nearestPlayer(p.x, p.y);
  const a = datan2(tp.y - p.y, tp.x - p.x) + rnd(-0.1, 0.1);
  bullets.push({ x: p.x + dcos(a) * 12, y: p.y + dsin(a) * 12,
                 vx: dcos(a) * 12, vy: dsin(a) * 12, life: 58, fromPlayer: false });
  spawnMuzzle(p.x + dcos(a) * 12, p.y + dsin(a) * 12, a);
  sfx.copShoot(hear(p.x, p.y, 700));
}
function sendYardReinforcement(lm) {
  const spot = armySpotIn(lm.layout.musterYard, 40);
  if (!spot) return;
  peds.push(Object.assign(makeSoldier(spot.x, spot.y), { shootCd: rndi(45, 100), yard: true, baseLm: landmarks.indexOf(lm) }));
}
function sendReinforcementJeep(lm) {
  const spot = randomArmyRoadNear(lm.door.x, lm.door.y, 80, 520);
  if (spot) cars.push(makeArmyCar(spot.x, spot.y));
}
function chasingSoldiers() {
  const isChasing = p => p.role === 'soldier' && (!ARMY_BASE.full || (!p.guard && (!p.yard || !!survivalRun)));
  return peds.filter(isChasing).length;
}
