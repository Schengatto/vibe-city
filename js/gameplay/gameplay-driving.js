const GEAR_CURVE = {
  2: [0, 0.45062523130541515, 1],
  3: [0, 0.2826900724045612, 0.6273285487934996, 1],
  4: [0, 0.2030630990890589, 0.45062523130541515, 0.7183241256468774, 1],
  5: [0, 0.1571030060463529, 0.34863339895824647, 0.5557429191270674, 0.7736659528546398, 1],
};
function gearTop(c, g) { return c.top * GEAR_CURVE[c.gears || 4][g]; }
function updateDrive(c) {
  unstick(c, c.colH, c.colH);
  let up = held('KeyW','ArrowUp'), down = held('KeyS','ArrowDown');
  let steer = (held('KeyD','ArrowRight') ? 1 : 0) - (held('KeyA','ArrowLeft') ? 1 : 0);
  if (touchDrive.active) {
    const d = angDiff(c.angle, touchDrive.angle);
    if (Math.abs(d) > 2.5) {
      up = false; down = true;
      steer = c.speed < -0.25 ? clamp(-angDiff(c.angle + Math.PI, touchDrive.angle) / 0.3, -1, 1) : 0;
    } else {
      up = true; down = false;
      steer = clamp(d / 0.3, -1, 1);
    }
  }
  if (carSkidding(c)) { steer = 0; up = false; }
  if (!c.gear) { c.gear = 1; c.shiftT = 0; }
  const spd = Math.abs(c.speed);
  while (c.gear > 1 && spd < gearTop(c, c.gear - 1) * 0.82) c.gear--;
  const lo = c.gear > 1 ? gearTop(c, c.gear - 1) : 0;
  const rpm = clamp((spd - lo) / (gearTop(c, c.gear) - lo), 0, 1);
  if (c.shiftT > 0) c.shiftT--;
  else if (up && c.speed >= 0 && rpm >= 0.97 && c.gear < (c.gears || 4)) {
    c.gear++; c.shiftT = gearShiftFrames(c);
  }
  const pull = c.shiftT > 0 ? 0 : (1.45 - 0.8 * rpm) * (1 - 0.07 * (c.gear - 1));
  if (up) c.speed += c.accel * (c.speed >= 0 ? pull : 1);
  else if (down) c.speed -= c.accel * 0.9;
  else c.speed *= c.isSleigh ? 0.985 : 0.96;
  c.speed = clamp(c.speed, -c.top * 0.45, c.top);
  if (Math.abs(c.speed) > 0.25)
    c.angle += steer * vehicleSteerRate(c) * Math.sign(c.speed) * clamp(Math.abs(c.speed) / 3, 0.45, 1);
  moveBox(c, dcos(c.angle) * c.speed, dsin(c.angle) * c.speed, c.colH, c.colH);
  if ((c.hitX || c.hitY) && Math.abs(c.speed) > 2.6) {
    crashCar(c);
    crashBikeRider(c, Math.abs(c.speed));
    truckerCargoImpact(c, Math.abs(c.speed));
    if (typeof storyVehicleImpact === 'function') storyVehicleImpact(c, Math.abs(c.speed));
    if (player.car !== c) return;
    c.speed *= 0.28;
  }
  applyKnockback(c);
  if (!authClient()) {
    runOver(c, true);
    if (MP) runOverPlayer(c, false, player);
    if (c.livery === 'fire' && mDownL) sprayWater(c);
    if (c.isTank) { updateTankGun(c); tankCrush(c); }
    updateCarGun();
  }
  player.x = c.x; player.y = c.y;
  if (c.isBike) updateBikeGun();
  const rev =c.shiftT > 0 ? 0.1 : (Math.abs(c.speed) < 0.15 && !up ? 0 : rpm);
  engineGain(0.03 + Math.abs(c.speed) * 0.002 + rev * 0.03,
             52 + rev * (c.isBike ? 175 : 125) + Math.abs(c.speed) * 5);
}
function crashCar(c) {
  spawnSparks(c.x + dcos(c.angle) * 22, c.y + dsin(c.angle) * 22, 6);
  shake(4, 5); sfx.crash();
}

const BIKE_GUN_KEYS = ['pistol', 'smg'];
const BIKE_FALL_SPEED = 5;
const BIKE_FALL_DAMAGE = 10;
function riderCanShoot(car, w) { return !car || (!!car.isBike && BIKE_GUN_KEYS.includes(w.k)); }
function updateBikeGun() {
  player.aim = datan2(mouseWY() - player.y, mouseWX() - player.x);
  if (player.shootCd > 0) player.shootCd--;
  const w = WEAPONS[player.weaponIdx];
  const triggered = w.auto ? mDownL : mClicked;
  mClicked = false;
  if (authClient() || peaceMode() || !triggered || player.shootCd > 0 || !riderCanShoot(player.car, w)) return;
  pullTrigger(w);
}
function crashBikeRider(c, impactSpeed) {
  if (!c.isBike || c.driver !== 'player' || impactSpeed < BIKE_FALL_SPEED) return;
  eachActivePlayer(v => { if (v.car === c) asPlayer(v, () => throwRiderOffBike(c)); });
}
function throwRiderOffBike(c) {
  if (authClient()) { net.bikeFallReq = true; return; }
  const nx = dcos(c.angle + Math.PI / 2), ny = dsin(c.angle + Math.PI / 2);
  const side = boxHits(c.x + nx * 34, c.y + ny * 34, player.r, player.r) ? -1 : 1;
  player.x = c.x + nx * 34 * side; player.y = c.y + ny * 34 * side;
  c.driver = null; c.speed = 0; c.role = 'parked'; c.edge = null; netAbandonCar(c);
  player.car = null; engineGain(0);
  knockPlayerOffVehicle(player, c);
  player.hurtCd = 0; hurtPlayer(BIKE_FALL_DAMAGE);
  pushEvent(player, 'veh.bikeFall');
}

const SOLDIER_SIDESTEP = 3;
const isOwnSoldier = (c, p) => c.role === 'armycar' && p.role === 'soldier' && ARMY_BASE.full;
function sidestepJeep(soldier, jeep, side) {
  const step = side * SOLDIER_SIDESTEP;
  moveBox(soldier, -dsin(jeep.angle) * step, dcos(jeep.angle) * step, soldier.r, soldier.r);
}
function runOver(c, byPlayer) {
  const sp = Math.abs(c.speed);
  if (sp < 1.6) return;
  const ca = dcos(c.angle), sa = dsin(c.angle);
  for (const p of peds) {
    if (p.ko) continue;
    const dx = p.x - c.x, dy = p.y - c.y;
    const lx = dx * ca + dy * sa;
    const ly = -dx * sa + dy * ca;
    if (Math.abs(lx) < c.w / 2 + p.r && Math.abs(ly) < c.h / 2 + p.r) {
      if (!byPlayer && isOwnSoldier(c, p)) { sidestepJeep(p, c, ly < 0 ? -1 : 1); continue; }
      if (peaceMode()) { shovePed(p, c.angle); continue; }
      knockPed(p, c.angle, sp);
      if (byPlayer && p.role !== 'robber') {
        asPlayer(MP ? c.owner : player, () => {
          cash += 5;
          addScore(pedScore(p), p.x, p.y);
          gameEvents.emit('kill', { victimKind: victimKindOf(p) });
          commitCrime(p.role === 'cop' ? 1.1 : 0.7,
            p.role === 'cop' ? 'crime.runCop' : 'crime.runPed');
        });
      }
    }
  }
}

function shovePed(p, angle) {
  if (p.ko || p.dead) return;
  const side = angle + (random() < 0.5 ? Math.PI / 2 : -Math.PI / 2);
  p.dir = { x: dcos(side), y: dsin(side) };
  p.speed = 2.6; p.panic = 60; p.thinkCd = 20;
  pedSay(p, SAY_PANIC, '#c22822', true);
  sfx.scream(hear(p.x, p.y, 800));
}
function knockPed(p, angle, force) {
  p.ko = true; p.koT = 60 * 7;
  p.getsUp = false; p.angryT = 0;
  p.sayT = 0;
  p.kx = dcos(angle) * clamp(force, 2, 8);
  p.ky = dsin(angle) * clamp(force, 2, 8);
  p.spin = fxRnd(-0.4, 0.4);
  spawnBlood(p.x, p.y);
  decals.push({ x: p.x, y: p.y, r: fxRnd(9, 15), life: 60 * 20 });
  if (decals.length > 70) decals.shift();
  if (random() < 0.6) pickups.push({ x: p.x + rnd(-6, 6), y: p.y + rnd(-6, 6), v: rndi(10, 60), life: 60 * 22, t: 0 });
  sfx.scream(hear(p.x, p.y, 800));
  sfx.thud();
}
