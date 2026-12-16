const CAR_OIL_MAX = 3;
const CAR_GUN_AMMO_MAX = 100;
const CAR_GUN = { cd: 6, spd: 13, life: 44, spread: 0.05, dmgCar: 6, pvp: 6 };
const CAR_GUN_NOSE = 24;

function carHasGun(car) {
  return !!car && !car.isBike && !car.isTank && !car.isTrainSegment && (car.gunAmmo | 0) > 0;
}

function updateCarGun() {
  const car = player.car;
  if (!carHasGun(car)) return;
  if (player.shootCd > 0) player.shootCd--;
  if (peaceMode() || !mDownL || player.shootCd > 0) return;
  player.shootCd = CAR_GUN.cd;
  if (MP) player.spawnProtT = 0;
  fireCarGun(car);
}

function fireCarGun(car) {
  const heading = car.angle + rnd(-CAR_GUN.spread, CAR_GUN.spread);
  const noseX = car.x + dcos(car.angle) * CAR_GUN_NOSE, noseY = car.y + dsin(car.angle) * CAR_GUN_NOSE;
  bullets.push({ x: noseX, y: noseY, vx: dcos(heading) * CAR_GUN.spd, vy: dsin(heading) * CAR_GUN.spd,
                 life: CAR_GUN.life, fromPlayer: true, carGun: true, dmg: CAR_GUN.dmgCar, owner: player, pvp: CAR_GUN.pvp,
                 lagTicks: lagMsToTicks(player.input && player.input.lagMs) });
  car.gunAmmo--;
  player.aim = car.angle;
  spawnMuzzle(noseX, noseY, car.angle);
  shake(2, 3);
  sfx.smg();
  netShotFired(CAR_GUN);
}
