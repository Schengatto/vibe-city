const CARJACK_GUN_SHARE = 0.1;
const CARJACK_UNIFORM_GUN_SHARE = 0.5;
const CARJACK_RECLAIM_FRAMES = 60 * 10;
const CARJACK_GUN_FRAMES = 60 * 8;
const CARJACK_FLEE_PANIC_FRAMES = 60 * 3;
const CARJACK_FLEE_SPEED = 2.4;
const CARJACK_RUN_SPEED = 2.1;
const CARJACK_GIVE_UP_DISTANCE = 620;
const CARJACK_DOOR_REACH = 40;
const CARJACK_PULL_OUT_MAX_SPEED = 1;
const CARJACK_GUN_RANGE = 280;
const CARJACK_GUN_KEEP_DISTANCE = 150;
const CARJACK_MUZZLE_OFFSET = 12;
const CARJACK_SAY_COLOR = '#c22822';

function pickCarjackReaction(owner, roll) {
  const gunShare = owner.copDress || owner.soldierDress ? CARJACK_UNIFORM_GUN_SHARE : CARJACK_GUN_SHARE;
  if (roll < gunShare) return peaceMode() ? 'reclaim' : 'gun';
  return roll < gunShare + (1 - gunShare) / 2 ? 'flee' : 'reclaim';
}

function stolenVehicleLine(owner) {
  if (owner.copDress) return 'say.stolenPolice';
  return owner.stolenCar && owner.stolenCar.isBike ? 'say.stolenBike' : 'say.stolenCar';
}

function startCarjackReaction(owner) {
  owner.carjackReaction = pickCarjackReaction(owner, random());
  const armed = owner.carjackReaction === 'gun';
  pedSay(owner, armed ? 'say.carjackGun' : stolenVehicleLine(owner), CARJACK_SAY_COLOR, true);
  sfx.yell(hear(owner.x, owner.y, 700));
  if (owner.carjackReaction === 'flee') { fleeFromThief(owner); return; }
  owner.angryT = armed ? CARJACK_GUN_FRAMES : CARJACK_RECLAIM_FRAMES;
  owner.armed = armed;
  if (armed) owner.shootCd = rndi(30, 50);
}

function fleeFromThief(owner) {
  const thief = nearestPlayer(owner.x, owner.y);
  const away = datan2(owner.y - thief.y, owner.x - thief.x);
  owner.dir = { x: dcos(away), y: dsin(away) };
  owner.speed = CARJACK_FLEE_SPEED; owner.panic = CARJACK_FLEE_PANIC_FRAMES; owner.thinkCd = 20;
}

function updateCarjackedOwner(owner) {
  owner.angryT--;
  if (owner.carjackReaction === 'gun') updateArmedOwner(owner);
  else updateReclaimingOwner(owner);
}

function calmOwnerDown(owner) {
  owner.angryT = 0; owner.speed = 0; owner.thinkCd = 0;
  owner.armed = false; owner.carjackReaction = null; owner.stolenCar = null;
}

function runOwnerToward(owner, x, y, stopDistance) {
  const angle = datan2(y - owner.y, x - owner.x);
  owner.facing = angle;
  if (dist(owner.x, owner.y, x, y) <= stopDistance) { owner.speed = 0; owner.walk += 0.45; return; }
  owner.dir = { x: dcos(angle), y: dsin(angle) }; owner.speed = CARJACK_RUN_SPEED;
  moveBox(owner, owner.dir.x * owner.speed, owner.dir.y * owner.speed, owner.r, owner.r);
  owner.walk += 0.3;
}

function stolenCarGone(car) { return !car || car.exploded || cars.indexOf(car) < 0; }

function updateReclaimingOwner(owner) {
  const car = owner.stolenCar;
  if (owner.angryT <= 0 || stolenCarGone(car) || dist(owner.x, owner.y, car.x, car.y) > CARJACK_GIVE_UP_DISTANCE) {
    calmOwnerDown(owner);
    return;
  }
  runOwnerToward(owner, car.x, car.y, 0);
  if (owner.sayT === 0 && fxRandom() < 0.03) pedSay(owner, SAY_CARJACK, CARJACK_SAY_COLOR, true);
  if (dist(owner.x, owner.y, car.x, car.y) < CARJACK_DOOR_REACH + car.h / 2) tryTakeCarBack(owner, car);
}

function tryTakeCarBack(owner, car) {
  if (Math.abs(car.speed) >= CARJACK_PULL_OUT_MAX_SPEED) return;
  const thief = playerDrivingCar(car);
  if (thief) pullThiefOut(thief);
  if (car.driver) return;
  driveStolenCarAway(owner, car);
}

function playerDrivingCar(car) {
  if (!MP) return player.car === car ? player : null;
  for (const pl of MP) if (pl.car === car) return pl;
  return null;
}

function pullThiefOut(thief) {
  const car = thief.car;
  if (MP) { simEnterExit(thief); if (!thief.car) knockPlayerOffVehicle(thief, car); pushEvent(thief, 'veh.reclaimed'); return; }
  if (inVehicleLockedRun()) return;
  toggleCar();
  if (player.car) return;
  knockPlayerOffVehicle(player, car);
  toast(t('veh.reclaimed'));
}

function driveStolenCarAway(owner, car) {
  const spot = nearestRoadSpot(car.x, car.y);
  if (!spot) { calmOwnerDown(owner); return; }
  car.role = 'traffic'; car.driver = null; car.owner = null;
  car.edge = spot.edgeIndex; car.t = spot.t; car.junctionTurn = null;
  car.ed = directionAwayFrom(spot.edgeIndex, spot.t, nearestPlayer(car.x, car.y));
  railPlace(car);
  peds.splice(peds.indexOf(owner), 1);
  sfx.door();
}

function updateArmedOwner(owner) {
  const thief = nearestPlayer(owner.x, owner.y), target = thief.car || thief;
  if (owner.angryT <= 0 || peaceMode() || dist(owner.x, owner.y, target.x, target.y) > CARJACK_GIVE_UP_DISTANCE) {
    calmOwnerDown(owner);
    return;
  }
  runOwnerToward(owner, target.x, target.y, CARJACK_GUN_KEEP_DISTANCE);
  if (owner.shootCd > 0) owner.shootCd--;
  if (!crookCanShoot(owner, target, CARJACK_GUN_RANGE)) return;
  fireCrookBullet(owner.x, owner.y, target, CARJACK_MUZZLE_OFFSET);
  owner.shootCd = rndi(45, 80);
}
