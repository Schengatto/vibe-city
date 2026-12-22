const trucker = { phase: 'idle', cargo: null, urgent: false, bay: null, dest: null, integrity: 100, carHealth: 0, gross: 0, timer: 0, timer0: 1, legDistance: 0, waitCd: 0, damageToastCd: 0, deliveries: 0 };
const truckerActive = () => trucker.phase !== 'idle';
const truckerTarget = () => trucker.phase === 'load' ? trucker.bay : trucker.phase === 'haul' ? trucker.dest : null;
const TRUCKER_RETRY_FRAMES = 60;
const TRUCKER_NEXT_ORDER_FRAMES = 120;

const inTruckerShiftRun = () => typeof isShiftRun === 'function' && isShiftRun() && runConfig.job === 'trucker';
const truckerLevel = () => inTruckerShiftRun() ? freightShiftLevel(trucker.deliveries) : jobLevel(trucker.deliveries);
const truckerDistanceWindow = () => inTruckerShiftRun() ? freightShiftDistanceWindow(truckerLevel()) : freightDistanceWindow(truckerLevel());
const truckerCargoName = () => t('trucker.cargo.' + trucker.cargo);
const freightKm = distance => (distance / 1000).toFixed(1);

function resetTruckerOrder() {
  Object.assign(trucker, { phase: 'idle', cargo: null, urgent: false, bay: null, dest: null, gross: 0, timer: 0, waitCd: 0 });
}

function freeTruckerOrder() {
  const level = truckerLevel();
  const cargo = pickFreightCargo(level, jobRandom());
  return { cargo, urgent: jobRandom() < freightUrgentChance(level) };
}

function offerTruckerOrder(car) {
  const bay = nearestWarehouseDoor(car.x, car.y);
  if (!bay) { trucker.waitCd = TRUCKER_RETRY_FRAMES; return; }
  const order = inTruckerShiftRun() ? truckerShiftOrder(trucker.deliveries) : freeTruckerOrder();
  trucker.cargo = order.cargo;
  trucker.urgent = order.urgent;
  trucker.bay = bay;
  trucker.phase = 'load';
  toast(t('trucker.load') + jobLevelLineAt('trucker', truckerLevel()));
}

function loadTruckerCargo(car) {
  const dest = inTruckerShiftRun() ? truckerShiftDestination(trucker.bay, trucker.deliveries) : pickTruckerDestination(trucker.bay, truckerDistanceWindow());
  if (!dest) { resetTruckerOrder(); trucker.waitCd = TRUCKER_RETRY_FRAMES; return; }
  const distance = dist(trucker.bay.x, trucker.bay.y, dest.x, dest.y);
  const urgencyScale = trucker.urgent ? FREIGHT_URGENT_TIMER : 1;
  Object.assign(trucker, { phase: 'haul', dest, legDistance: distance, integrity: 100, carHealth: car.health });
  trucker.gross = freightGrossPay(distance, trucker.cargo, trucker.urgent);
  trucker.timer = Math.round((Math.round(distance / JOB_TRAVEL_PX_PER_FRAME.trucker) + FREIGHT_TIMER_BASE_FRAMES) * ladderTimerScale(trucker.deliveries) * urgencyScale);
  trucker.timer0 = trucker.timer;
  gameEvents.emit('job:pickup', { job: 'trucker', x: dest.x, y: dest.y, cargo: trucker.cargo });
  gameEvents.emit('job:start', { job: 'trucker', x: dest.x, y: dest.y, pay: trucker.gross, timerTotal: trucker.timer0, cargo: trucker.cargo, urgent: trucker.urgent, bayX: trucker.bay.x, bayY: trucker.bay.y });
  const loaded = t('trucker.loaded', { cargo: truckerCargoName(), km: freightKm(distance), pay: trucker.gross });
  toast(trucker.urgent ? loaded + ' · ' + t('trucker.urgent') : loaded);
  sfx.door();
}

function completeTrucker() {
  const integrity = Math.round(trucker.integrity);
  const { bonus, total } = freightPayout(trucker.gross, trucker.timer > 0, trucker.integrity);
  cash += total; updateCash(); sfx.coin();
  gameEvents.emit('job:complete', { job: 'trucker', x: trucker.dest.x, y: trucker.dest.y, pay: total, gross: trucker.gross, tip: bonus,
    timerLeft: trucker.timer, timerTotal: trucker.timer0, distance: trucker.legDistance, cargo: trucker.cargo, integrity, urgent: trucker.urgent });
  addScore(SCORE.mission.trucker, player.x, player.y);
  trucker.deliveries++;
  toast(t('trucker.delivered', { pay: total, integrity }));
  resetTruckerOrder();
  trucker.waitCd = TRUCKER_NEXT_ORDER_FRAMES;
}

function cancelTrucker(msgKey, reason) {
  if (reason && truckerActive()) gameEvents.emit('job:fail', { job: 'trucker', reason, cargo: trucker.cargo });
  resetTruckerOrder();
  if (msgKey) toast(t(msgKey));
}

function leaveTrucker() {
  if (trucker.phase === 'haul') { cancelTrucker('trucker.abandon', 'abandon'); return; }
  resetTruckerOrder();
  toast(t('veh.out'));
}

function dropTruckerVehicle() {
  if (trucker.phase === 'haul') cancelTrucker('trucker.wrecked', 'vehicle');
  else resetTruckerOrder();
}

const truckerArrivedAt = (car, target) => dist(car.x, car.y, target.x, target.y) < FREIGHT_ARRIVAL_PX && Math.abs(car.speed) < FREIGHT_ARRIVAL_SPEED;

function updateTrucker() {
  tickTruckerTimers();
  const car = player.car;
  if (trucker.waitCd > 0 && car && car.isFreight && --trucker.waitCd === 0) offerTruckerOrder(car);
  if (!truckerActive()) return;
  if (!car || !car.isFreight || car.health <= 0) { dropTruckerVehicle(); return; }
  if (trucker.phase === 'load') {
    if (truckerArrivedAt(car, trucker.bay)) loadTruckerCargo(car);
    return;
  }
  truckerHealthCheck(car);
  if (truckerActive() && truckerArrivedAt(car, trucker.dest)) completeTrucker();
}
