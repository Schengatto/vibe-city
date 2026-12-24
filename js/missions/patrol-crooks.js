const CROOK_SHIRT = '#2e2e34';
const CROOK_HAIR = '#1a1a1e';
const CROOK_FIRE_RANGE = 300;
const CROOK_NEAR_DISTANCE = 120;
const CROOK_FAR_DISTANCE = 200;
const CROOK_MUZZLE_OFFSET = 12;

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

function aimCrookAt(crook, target) {
  crook.facing = datan2(target.y - crook.y, target.x - crook.x);
  if (crook.shootCd > 0) crook.shootCd--;
  if (!crookCanShoot(crook, target, CROOK_FIRE_RANGE)) return;
  fireCrookBullet(crook.x, crook.y, target, CROOK_MUZZLE_OFFSET);
  crook.shootCd = survivalCooldown(rndi(crook.fireCdMin, crook.fireCdMax));
}

function updateArmedRobber(crook) {
  const target = nearestPlayer(crook.x, crook.y);
  if (--crook.thinkCd <= 0) { crook.strafeSide = random() < 0.5 ? 1 : -1; crook.thinkCd = rndi(30, 70); }
  const heading = armedRobberHeading(crook, target, dist(crook.x, crook.y, target.x, target.y));
  crook.dir = dirOffArmyIsland(crook, { x: dcos(heading.angle), y: dsin(heading.angle) }); crook.speed = heading.speed;
  moveBox(crook, crook.dir.x * crook.speed, crook.dir.y * crook.speed, crook.r, crook.r);
  if (crook.hitX || crook.hitY) crook.strafeSide = -crook.strafeSide;
  crook.walk += 0.25;
  aimCrookAt(crook, target);
}

