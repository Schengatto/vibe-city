const NET_WATER_SPREAD = 0.09, NET_WATER_NOZZLE = 26, NET_BURNING_CAR_REACH = 26;
const NET_WATER_PLAYER_REACH = 11, NET_WATER_PUSH = 0.4;

function netSprayJet(x, y, angle, fromRival) {
  for (let i = 0; i < 3; i++) {
    const dropAngle = angle + fxRnd(-NET_WATER_SPREAD, NET_WATER_SPREAD), speed = fxRnd(6.5, 8.5);
    water.push({ x: x + Math.cos(angle) * NET_WATER_NOZZLE, y: y + Math.sin(angle) * NET_WATER_NOZZLE,
                 vx: Math.cos(dropAngle) * speed, vy: Math.sin(dropAngle) * speed, life: fxRndi(20, 30), rival: fromRival });
  }
}
function netOwnSprayAngle() {
  const truck = player.car;
  if (!truck || truck.livery !== 'fire' || !mDownL || downT > 0) return null;
  return Math.atan2(mouseWY() - truck.y, mouseWX() - truck.x);
}
function netSprayFromTrucks() {
  const ownAngle = netOwnSprayAngle();
  if (ownAngle !== null) {
    netSprayJet(player.car.x, player.car.y, ownAngle, false);
    if (frame % 7 === 0) sfx.spray();
  }
  for (const ghost of net.players.values())
    if (ghost.car && ghost.sprayAngle != null) netSprayJet(ghost.car.x, ghost.car.y, ghost.sprayAngle, true);
}
function netDropQuenched(drop) {
  return fires.some(fire => dist(drop.x, drop.y, fire.x, fire.y) < fire.r + 6)
    || cars.some(car => car.burning && dist(drop.x, drop.y, car.x, car.y) < NET_BURNING_CAR_REACH);
}
function netSteamPuff(drop) {
  if (frame % 2 !== 0) return;
  parts.push({ x: drop.x, y: drop.y, vx: fxRnd(-0.5, 0.5), vy: fxRnd(-1.3, -0.4),
               life: fxRndi(10, 22), color: '#cfd6dd', size: fxRnd(3, 6), kind: 'smoke' });
}
function netDropPushesMe(drop) {
  if (!drop.rival || player.car || downT > 0) return false;
  if (dist(drop.x, drop.y, player.x, player.y) >= NET_WATER_PLAYER_REACH) return false;
  moveBox(player, drop.vx * NET_WATER_PUSH, drop.vy * NET_WATER_PUSH, player.r, player.r);
  return true;
}
function netStepWater() {
  for (let i = water.length - 1; i >= 0; i--) {
    const drop = water[i];
    drop.x += drop.vx; drop.y += drop.vy; drop.life--;
    const blocked = drop.life <= 0 || solidTile(Math.floor(drop.x / T), Math.floor(drop.y / T));
    const quenched = !blocked && netDropQuenched(drop);
    if (quenched) netSteamPuff(drop);
    if (blocked || quenched || netDropPushesMe(drop)) water.splice(i, 1);
  }
}
function netUpdateWater() {
  netSprayFromTrucks();
  netStepWater();
}
