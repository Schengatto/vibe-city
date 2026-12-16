const TRUCKER_DAMAGE_TOAST_FRAMES = 45;
const TRUCKER_DEST_FALLBACK_MIN_PX = 1200;

const truckerLevel = () => jobLevel(trucker.deliveries);
const truckerCargoName = () => t('trucker.cargo.' + trucker.cargo);
const freightKm = distance => (distance / 1000).toFixed(1);

function pickTruckerDestination(from, level) {
  const { minPx, maxPx } = freightDistanceWindow(level);
  const windows = [[minPx, maxPx], [TRUCKER_DEST_FALLBACK_MIN_PX, maxPx], [TRUCKER_DEST_FALLBACK_MIN_PX, Infinity]];
  for (const [windowMin, windowMax] of windows) {
    const doors = freightDoorsBetween(from, windowMin, windowMax);
    if (doors.length) return jobPick(doors);
  }
  return null;
}

function loseTruckerCargo(car) {
  const explosive = trucker.cargo === 'explosive';
  cancelTrucker(explosive ? 'trucker.exploded' : 'trucker.destroyed', 'lost');
  if (explosive) damageCar(car, car.health + 1, car.angle);
  else trucker.waitCd = TRUCKER_NEXT_ORDER_FRAMES;
}

function applyTruckerCargoLoss(car, loss) {
  if (!(loss > 0)) return;
  trucker.integrity = Math.max(0, trucker.integrity - loss);
  if (trucker.integrity <= 0) { loseTruckerCargo(car); return; }
  if (trucker.damageToastCd > 0) return;
  trucker.damageToastCd = TRUCKER_DAMAGE_TOAST_FRAMES;
  toast(t('trucker.damaged', { loss: Math.ceil(loss) }));
}

function truckerCargoImpact(car, impact) {
  if (trucker.phase !== 'haul' || !car || car !== player.car) return;
  applyTruckerCargoLoss(car, freightImpactLoss(trucker.cargo, impact, truckerLevel()));
}

function truckerHealthCheck(car) {
  const drop = Math.max(0, trucker.carHealth - car.health);
  trucker.carHealth = car.health;
  applyTruckerCargoLoss(car, freightHealthLoss(trucker.cargo, drop, truckerLevel()));
}

function tickTruckerTimers() {
  if (trucker.damageToastCd > 0) trucker.damageToastCd--;
  if (trucker.phase === 'haul' && trucker.timer > 0 && --trucker.timer === 0) toast(t('trucker.late'));
}
