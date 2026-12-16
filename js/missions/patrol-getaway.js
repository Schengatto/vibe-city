const GETAWAY_FIRE_RANGE = 340;
const GETAWAY_MUZZLE_OFFSET = 30;
const GETAWAY_MAX_SPEED = 4.8;
const GETAWAY_ARMED_COLOR = '#1c1c22';
const GETAWAY_DISABLED_HEALTH_SHARE = 0.35;
const GETAWAY_DRAG_OUT_REACH = 52;
const GETAWAY_DRAG_OUT_SPEED = 0.6;
const GETAWAY_DRAGGED_OUT_KO_FRAMES = 60 * 7;

function closestSampleOnEdge(edge, x, y) {
  let best = { t: 0.5, distance: Infinity };
  for (let t = 0.1; t < 0.95; t += 0.2) {
    const point = edgePos(edge, t), distance = dist(point.x, point.y, x, y);
    if (distance < best.distance) best = { t, distance };
  }
  return best;
}

function nearestRoadSpot(x, y) {
  if (IS_ISLAND) return islandNearestRoadSpot(x, y);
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
  if (armed) car.color = GETAWAY_ARMED_COLOR;
  else makeTaxi(car);
  car.maxSpeed = GETAWAY_MAX_SPEED; car.accel = 0.2;
  car.getawayArmed = armed; car.fireCdMin = rules.fireCdMin; car.fireCdMax = rules.fireCdMax;
  car.shootCd = rndi(40, 70); car.getawayFullHealth = car.health;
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

const getawayDisabled = car => car.health <= car.getawayFullHealth * GETAWAY_DISABLED_HEALTH_SHARE;

function holdDisabledGetaway(car) {
  car.speed = 0; car.smoking = true;
}

function updateGetawayCar(car) {
  if (getawayDisabled(car)) { holdDisabledGetaway(car); return; }
  if (carSkidding(car)) return;
  const edge = edges[car.edge];
  car.speed = Math.max(0, car.speed + clamp(getawaySpeedCap(car, edge) - car.speed, -TRAFFIC_BRAKE, car.accel * 1.4));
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

const getawayDriverReachable = (car, x, y) => car.role === 'getaway' && Math.abs(car.speed) < GETAWAY_DRAG_OUT_SPEED &&
  dist(car.x, car.y, x, y) < GETAWAY_DRAG_OUT_REACH;
const draggableGetawayCar = () => patrol.getaway && !player.car && getawayDriverReachable(patrol.getaway, player.x, player.y) ? patrol.getaway : null;

function throwOutGetawayDriver(car) {
  const exit = getawayExitSpot(car), flingAngle = datan2(exit.y - car.y, exit.x - car.x);
  const occupant = makeCrook(exit.x, exit.y, { fireCdMin: car.fireCdMin, fireCdMax: car.fireCdMax }, false);
  Object.assign(occupant, { ko: true, getsUp: false, koT: GETAWAY_DRAGGED_OUT_KO_FRAMES, kx: dcos(flingAngle) * 3.4, ky: dsin(flingAngle) * 3.4, spin: fxRnd(-0.5, 0.5) });
  peds.push(occupant);
  parkGetawayCar(car);
  sfx.door(); sfx.thud();
  return occupant;
}

function releaseGetawayCar(car) {
  if (car.role !== 'getaway') return;
  car.role = 'traffic'; car.driver = null;
}
