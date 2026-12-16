const OIL_SLICK = { radius: 18, life: 1800, grace: 90, skidFrames: 45 };
const OIL_DROP_OFFSET = 30;
const OIL_SKID_YAW_STEP = 0.02, OIL_SKID_SPEED_DECAY = 0.97;
const oilSlicks = [];
let oilSlickSeq = 1;

function dropOil(car) {
  if (!car || (car.oil | 0) <= 0) return false;
  car.oil--;
  oilSlicks.push({ id: oilSlickSeq++, x: car.x - dcos(car.angle) * OIL_DROP_OFFSET, y: car.y - dsin(car.angle) * OIL_DROP_OFFSET,
                   life: OIL_SLICK.life, ownerCar: car, graceT: OIL_SLICK.grace });
  return true;
}

function dropOilFromPlayerCar() {
  const car = player.car;
  if (!car || downT > 0 || peaceMode()) return false;
  if ((car.oil | 0) <= 0) { toast(t('oil.empty')); return false; }
  sfx.thud();
  if (authClient()) { net.oilReq = true; return true; }
  return dropOil(car);
}

const oilSkiddable = car => !car.isTrainSegment && !car.isTank && car.role !== 'parked' && !car.exploded;
const oilDerailable = car => derailable(car) || car.role === 'getaway';
const slickGraceHolds = (slick, car) => slick.graceT > 0 && (!slick.ownerCar || slick.ownerCar === car);

function slickCatchesCar(slick, car) {
  if (car.lastOilId === slick.id || !oilSkiddable(car) || slickGraceHolds(slick, car)) return false;
  return dist(car.x, car.y, slick.x, slick.y) < OIL_SLICK.radius;
}

function skidCar(car) {
  car.skidDir = car.lastOilId % 2 ? 1 : -1;
  car.yaw = car.skidDir * MAX_SPIN_RATE;
  if (oilDerailable(car)) { derailCar(car, 0); return; }
  car.skidT = OIL_SLICK.skidFrames;
}

function carSkidding(car) {
  if (!(car.skidT > 0)) return false;
  car.skidT--;
  car.speed *= OIL_SKID_SPEED_DECAY;
  car.yaw = clamp((car.yaw || 0) + car.skidDir * OIL_SKID_YAW_STEP, -MAX_SPIN_RATE, MAX_SPIN_RATE);
  return true;
}

function coastSkidding(car) {
  if (!carSkidding(car)) return false;
  moveBox(car, dcos(car.angle) * car.speed, dsin(car.angle) * car.speed, car.colH, car.colH);
  applyKnockback(car);
  car.dir = { x: dcos(car.angle), y: dsin(car.angle) };
  return true;
}

function catchCarOnSlick(slick, car) {
  if (!slickCatchesCar(slick, car)) return;
  car.lastOilId = slick.id;
  skidCar(car);
}

const serverSimulatesSkid = car => !(MP && car.driver === 'player');

function skidCarsOnSlick(slick) {
  for (const car of cars) if (serverSimulatesSkid(car)) catchCarOnSlick(slick, car);
}

function updateOilSlicks() {
  for (let i = oilSlicks.length - 1; i >= 0; i--) {
    const slick = oilSlicks[i];
    if (--slick.life <= 0) { oilSlicks.splice(i, 1); continue; }
    if (slick.graceT > 0) slick.graceT--;
    skidCarsOnSlick(slick);
  }
}

function skidLocalCarOnSlicks() {
  const car = player.car;
  if (!car) return;
  for (const slick of oilSlicks) catchCarOnSlick(slick, car);
}
