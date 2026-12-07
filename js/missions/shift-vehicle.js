const SHIFT_WRECK_END_FRAMES = 60;
const SHIFT_ON_FOOT_LIMIT_FRAMES = 30 * 60;

let shiftWreckFrames = 0;
let shiftJobVehicle = null;
let shiftOnFootFrames = 0;

const isShiftVehicleIntact = () => !!shiftJobVehicle && !shiftJobVehicle.exploded && cars.includes(shiftJobVehicle);
const runEnterableCars = () => isOnFootTimedRun() ? cars.filter(car => car === shiftJobVehicle) : cars;
const shiftOnFootSecondsLeft = () => Math.ceil((SHIFT_ON_FOOT_LIMIT_FRAMES - shiftOnFootFrames) / 60);
const shiftOnFootHud = () => shiftOnFootFrames > 0 ? t('shift.hudOnFoot', { seconds: shiftOnFootSecondsLeft() }) + '   ' : '';

function resetShiftVehicle(car) {
  car.runVehicle = true;
  shiftJobVehicle = car;
  shiftWreckFrames = 0;
  shiftOnFootFrames = 0;
}

function endShiftOnVehicleLoss() {
  if (player.car || isPatrolShiftRun()) { shiftWreckFrames = 0; clearShiftOnFoot(); return; }
  if (isOnFootTimedRun() && isShiftVehicleIntact()) { tickShiftOnFoot(); return; }
  if (++shiftWreckFrames >= SHIFT_WRECK_END_FRAMES) endGame('wrecked');
}

function clearShiftOnFoot() {
  if (shiftOnFootFrames === 0) return;
  shiftOnFootFrames = 0;
  updateShiftHud();
}

function tickShiftOnFoot() {
  if (++shiftOnFootFrames >= SHIFT_ON_FOOT_LIMIT_FRAMES) { endGame('onFoot'); return; }
  if (shiftOnFootFrames === 1) toast(t('shift.onFootWarn', { seconds: shiftOnFootSecondsLeft() }));
  if (shiftOnFootFrames % 60 === 1) updateShiftHud();
}
