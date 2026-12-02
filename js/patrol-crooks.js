const CROOK_SHIRT = '#2e2e34';
const CROOK_HAIR = '#1a1a1e';
const CROOK_FIRE_RANGE = 300;
const CROOK_NEAR_DISTANCE = 120;
const CROOK_FAR_DISTANCE = 200;
const CROOK_MUZZLE_OFFSET = 12;
const GETAWAY_FIRE_RANGE = 340;
const GETAWAY_MUZZLE_OFFSET = 30;
const GETAWAY_STUCK_FRAMES = 90;
const GETAWAY_STUCK_SPEED = 0.3;
const GETAWAY_MAX_SPEED = 4.4;
const GETAWAY_ARMED_COLOR = '#1c1c22';

function makeCrook(x, y, rules, armed) {
  const crook = makePed(x, y, 'robber');
  crook.shirt = CROOK_SHIRT; crook.hair = CROOK_HAIR;
  crook.armed = !!armed && !peaceMode();
  crook.fireCdMin = rules.fireCdMin; crook.fireCdMax = rules.fireCdMax;
  crook.shootCd = rndi(30, 55); crook.strafeSide = 1;
  crook.spawnFrame = frame;
  return crook;
}

function crookCanShoot(shooter, target, range) {
  return !peaceMode() && shooter.shootCd === 0 && dist(shooter.x, shooter.y, target.x, target.y) < range &&
    lineClear(shooter.x, shooter.y, target.x, target.y);
}

function fireCrookBullet(x, y, target, muzzleOffset) {
  const angle = datan2(target.y - y, target.x - x) + rnd(-0.13, 0.13);
  const bulletX = x + dcos(angle) * muzzleOffset, bulletY = y + dsin(angle) * muzzleOffset;
  bullets.push({ x: bulletX, y: bulletY, vx: dcos(angle) * 11, vy: dsin(angle) * 11, life: 60, fromPlayer: false });
  spawnMuzzle(bulletX, bulletY, angle);
  sfx.copShoot(hear(x, y, 700));
}

function armedRobberHeading(crook, target, distance) {
  const toward = datan2(target.y - crook.y, target.x - crook.x);
  if (distance > CROOK_FAR_DISTANCE) return { angle: toward, speed: 1.9 };
  if (distance < CROOK_NEAR_DISTANCE) return { angle: toward + Math.PI, speed: 2.15 };
  return { angle: toward + crook.strafeSide * Math.PI / 2, speed: 1.2 };
}

function updateArmedRobber(crook) {
  const target = nearestPlayer(crook.x, crook.y);
  if (--crook.thinkCd <= 0) { crook.strafeSide = random() < 0.5 ? 1 : -1; crook.thinkCd = rndi(30, 70); }
  const heading = armedRobberHeading(crook, target, dist(crook.x, crook.y, target.x, target.y));
  crook.dir = dirOffArmyIsland(crook, { x: dcos(heading.angle), y: dsin(heading.angle) }); crook.speed = heading.speed;
  moveBox(crook, crook.dir.x * crook.speed, crook.dir.y * crook.speed, crook.r, crook.r);
  if (crook.hitX || crook.hitY) crook.strafeSide = -crook.strafeSide;
  crook.walk += 0.25; crook.facing = datan2(target.y - crook.y, target.x - crook.x);
  if (crook.shootCd > 0) crook.shootCd--;
  if (!crookCanShoot(crook, target, CROOK_FIRE_RANGE)) return;
  fireCrookBullet(crook.x, crook.y, target, CROOK_MUZZLE_OFFSET);
  crook.shootCd = survivalCooldown(rndi(crook.fireCdMin, crook.fireCdMax));
}

function closestSampleOnEdge(edge, x, y) {
  let best = { t: 0.5, distance: Infinity };
  for (let t = 0.1; t < 0.95; t += 0.2) {
    const point = edgePos(edge, t), distance = dist(point.x, point.y, x, y);
    if (distance < best.distance) best = { t, distance };
  }
  return best;
}

function nearestRoadSpot(x, y) {
  let best = null;
  edges.forEach((edge, edgeIndex) => {
    const sample = closestSampleOnEdge(edge, x, y);
    if (!best || sample.distance < best.distance) best = { edgeIndex, t: sample.t, distance: sample.distance };
  });
  return best;
}

function directionAwayFrom(edgeIndex, t, threat) {
  const edge = edges[edgeIndex], point = edgePos(edge, t), tangent = edgeTangent(edge, t);
  return tangent.x * (point.x - threat.x) + tangent.y * (point.y - threat.y) >= 0 ? 1 : -1;
}

function dressGetawayCar(car, rules, armed) {
  car.role = 'getaway'; car.driver = 'crook'; car.riderShirt = CROOK_SHIRT;
  car.maxSpeed = GETAWAY_MAX_SPEED; car.accel = 0.2;
  car.getawayArmed = armed; car.fireCdMin = rules.fireCdMin; car.fireCdMax = rules.fireCdMax;
  car.shootCd = rndi(40, 70); car.stuckFrames = 0;
  if (armed) car.color = GETAWAY_ARMED_COLOR;
  else makeTaxi(car);
  return car;
}

function spawnGetawayCar(x, y, rules, armed) {
  const spot = nearestRoadSpot(x, y);
  if (!spot) return null;
  const direction = directionAwayFrom(spot.edgeIndex, spot.t, nearestPlayer(x, y));
  const car = dressGetawayCar(makeTrafficCar(spot.edgeIndex, direction, spot.t), rules, !!armed && !peaceMode());
  cars.push(car);
  return car;
}

function getawaySpeedCap(car, edge) {
  const tangentNow = edgeTangent(edge, car.t), tangentAhead = edgeTangent(edge, clamp(car.t + car.ed * 0.06, 0, 1));
  const turn = Math.abs(angDiff(datan2(tangentNow.y, tangentNow.x), datan2(tangentAhead.y, tangentAhead.x)));
  const bendCap = car.maxSpeed * (1 - clamp(turn * 1.6, 0, 0.6));
  const gap = gapAhead(car, T * 5, true);
  return Math.min(bendCap, clamp((gap - SAFE_GAP) * 0.16, 0, car.maxSpeed));
}

function enterGetawayNode(car, nodeIndex) {
  const node = nodes[nodeIndex], threat = nearestPlayer(node.x, node.y);
  let choice = { edgeIndex: car.edge, direction: -car.ed, score: -Infinity };
  for (const edgeIndex of node.edges) {
    if (edgeIndex === car.edge && node.edges.length > 1) continue;
    const edge = edges[edgeIndex], direction = edge.a === nodeIndex ? 1 : -1;
    const farNode = nodes[direction > 0 ? edge.b : edge.a];
    const score = dist(farNode.x, farNode.y, threat.x, threat.y) + rnd(0, 120);
    if (score > choice.score) choice = { edgeIndex, direction, score };
  }
  car.edge = choice.edgeIndex; car.ed = choice.direction; car.t = choice.direction > 0 ? 0 : 1;
  railPlace(car);
}

function advanceGetawayCar(car, edge) {
  car.t += car.ed * (car.speed / Math.max(1, edge.len));
  if (car.ed > 0 && car.t >= 1) enterGetawayNode(car, edge.b);
  else if (car.ed < 0 && car.t <= 0) enterGetawayNode(car, edge.a);
  else railPlace(car);
}

function getawayShoot(car) {
  if (!car.getawayArmed) return;
  if (car.shootCd > 0) car.shootCd--;
  const target = nearestPlayer(car.x, car.y);
  if (!crookCanShoot(car, target, GETAWAY_FIRE_RANGE)) return;
  fireCrookBullet(car.x, car.y, target, GETAWAY_MUZZLE_OFFSET);
  car.shootCd = survivalCooldown(rndi(car.fireCdMin, car.fireCdMax));
}

function updateGetawayCar(car) {
  const edge = edges[car.edge];
  car.speed = Math.max(0, car.speed + clamp(getawaySpeedCap(car, edge) - car.speed, -TRAFFIC_BRAKE, car.accel * 1.4));
  car.stuckFrames = Math.abs(car.speed) < GETAWAY_STUCK_SPEED ? car.stuckFrames + 1 : 0;
  advanceGetawayCar(car, edge);
  applyRailKnockback(car);
  getawayShoot(car);
  runOverPlayer(car, false);
  runOver(car, false);
}

function getawayExitSpot(car) {
  const sideX = dcos(car.angle + Math.PI / 2), sideY = dsin(car.angle + Math.PI / 2), reach = car.h / 2 + 14;
  const spots = [{ x: car.x + sideX * reach, y: car.y + sideY * reach }, { x: car.x - sideX * reach, y: car.y - sideY * reach }];
  return spots.find(spot => !boxHits(spot.x, spot.y, 7, 7)) || { x: car.x, y: car.y };
}

const getawayWrecked = car => car.exploded || car.health <= 0 || !cars.includes(car);

function parkGetawayCar(car) {
  car.role = 'parked'; car.driver = null; car.speed = 0; car.edge = null;
}

function getawayBailOut(car) {
  if (car.role !== 'getaway') return null;
  if (!getawayWrecked(car) && car.stuckFrames < GETAWAY_STUCK_FRAMES) return null;
  const exit = getawayExitSpot(car);
  const crook = makeCrook(exit.x, exit.y, { fireCdMin: car.fireCdMin, fireCdMax: car.fireCdMax }, car.getawayArmed);
  peds.push(crook);
  parkGetawayCar(car);
  sfx.door();
  return crook;
}

function releaseGetawayCar(car) {
  if (car.role !== 'getaway') return;
  car.role = 'traffic'; car.driver = null;
}
