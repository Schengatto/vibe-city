const PATROL_PAY = 45;
const PATROL_QUICK_BONUS = 20;
const PATROL_CRIME_RANGE = 2400;
const PATROL_MAX_LEG_DISTANCE = 2700;
const PATROL_ACCOMPLICE_MIN_GAP = 30;
const PATROL_ACCOMPLICE_SPREAD = 90;
const PATROL_RETRY_FRAMES = 60;
const PATROL_NEXT_CALL_FRAMES = 200;
const PATROL_GETAWAY_WINDOW_FRAMES = 45 * 60;
const PATROL_CAR_ARREST_RANGE = 62;
const PATROL_CAR_ARREST_SPEED = 0.9;
const PATROL_FOOT_ARREST_RANGE = 22;
const PATROL_ARREST_GRACE_FRAMES = 45;
const PISTOL_WEAPON_INDEX = WEAPONS.findIndex(weapon => weapon.k === 'pistol');

const patrol = { phase: 'idle', crooks: [], getaway: null, total: 0, stopped: 0, lastStop: null, pay: 0, timer: 0, timer0: 1, legDistance: 0, waitCd: 0, arrests: 0 };
const patrolActive = () => patrol.phase !== 'idle';
const patrolTargets = () => patrol.getaway ? [...patrol.crooks, patrol.getaway] : patrol.crooks;

function nearestPatrolTarget() {
  let nearest = null, nearestDistance = Infinity;
  for (const target of patrolTargets()) {
    const distance = dist(target.x, target.y, player.x, player.y);
    if (distance < nearestDistance) { nearest = target; nearestDistance = distance; }
  }
  return nearest;
}

function grantPistol() {
  if (peaceMode()) return;
  player.owned[PISTOL_WEAPON_INDEX] = true;
  grantWeaponAmmo(player, PISTOL_WEAPON_INDEX);
  if (player.weaponIdx !== 0) return;
  player.weaponIdx = PISTOL_WEAPON_INDEX;
  updateWeapon();
}

function spawnPatrolCrook(position, rules, armed) {
  const crook = makeCrook(position.x, position.y, rules, armed);
  peds.push(crook);
  return crook;
}

const accompliceSpot = spot => randomPublicSidewalkNear(spot.x, spot.y, PATROL_ACCOMPLICE_MIN_GAP, PATROL_ACCOMPLICE_SPREAD, jobRandom) || spot;

function placePatrolCrew(spot, rules) {
  patrol.getaway = rules.vehicle ? spawnGetawayCar(spot.x, spot.y, rules, rules.vehicle === 'armed') : null;
  const footCount = rules.onFoot + (rules.vehicle && !patrol.getaway ? 1 : 0);
  patrol.crooks = Array.from({ length: footCount }, (_, index) =>
    spawnPatrolCrook(index ? accompliceSpot(spot) : spot, rules, index >= footCount - rules.armedOnFoot));
  patrol.total = patrolTargets().length;
  patrol.stopped = 0; patrol.lastStop = null;
  return patrol.getaway || patrol.crooks[0];
}

function spawnCrime() {
  const spots = landmarks.filter(l => (l.type === 'bank' || l.type === 'market') &&
    dist(l.door.x, l.door.y, player.x, player.y) < PATROL_CRIME_RANGE);
  const landmark = spots.length ? jobPick(spots) : null;
  const sceneX = landmark ? landmark.door.x : player.x, sceneY = landmark ? landmark.door.y : player.y;
  const spot = randomPublicSidewalkNear(sceneX, sceneY, landmark ? 60 : 600, landmark ? 260 : 1600, jobRandom);
  if (!spot) { patrol.waitCd = PATROL_RETRY_FRAMES; return; }
  const rules = patrolLevel(patrol.arrests, peaceMode());
  const first = placePatrolCrew(spot, rules);
  patrol.phase = 'chase';
  patrol.pay = PATROL_PAY;
  patrol.legDistance = Math.min(PATROL_MAX_LEG_DISTANCE, dist(player.x, player.y, first.x, first.y));
  patrol.timer0 = Math.round((rules.vehicle ? PATROL_GETAWAY_WINDOW_FRAMES : Math.round(patrol.legDistance / JOB_TRAVEL_PX_PER_FRAME.patrol) + 60 * 14) * TUNING.jobTimerScale);
  patrol.timer = patrol.timer0;
  grantPistol();
  gameEvents.emit('job:start', { job: 'patrol', x: first.x, y: first.y, pay: patrol.pay, timerTotal: patrol.timer0 });
  const sceneKey = landmark ? (landmark.type === 'bank' ? 'patrol.bank' : 'patrol.market') : 'patrol.street';
  toast(t(sceneKey) + ' ' + t(patrolStopKey(rules)) + ' · ' + t(patrolIntroKey(rules), { level: rules.level, count: patrol.total }) + (patrol.getaway ? ' · ' + t('patrol.dragOutHint') : ''));
  flashSiren();
}

function crookCaught(crook) {
  if (frame - crook.spawnFrame < PATROL_ARREST_GRACE_FRAMES) return false;
  const car = player.car;
  if (car) return dist(car.x, car.y, crook.x, crook.y) < PATROL_CAR_ARREST_RANGE && Math.abs(car.speed) < PATROL_CAR_ARREST_SPEED;
  return !crook.armed && dist(player.x, player.y, crook.x, crook.y) < PATROL_FOOT_ARREST_RANGE;
}

function patrolStopKind(crook) {
  if (crook.ko || crook.dead) return 'down';
  return crookCaught(crook) ? 'arrest' : null;
}

function removePed(ped) {
  const index = peds.indexOf(ped);
  if (index >= 0) peds.splice(index, 1);
}

function recordPatrolStop(x, y, hard) {
  patrol.stopped++;
  patrol.lastStop = { x, y, hard };
  if (patrol.stopped < patrol.total) toast(t('patrol.progress', { stopped: patrol.stopped, total: patrol.total }));
}

function stopCrook(crook, kind) {
  patrol.crooks = patrol.crooks.filter(other => other !== crook);
  if (kind === 'arrest') removePed(crook);
  recordPatrolStop(crook.x, crook.y, kind === 'down');
}

function stopCaughtCrooks() {
  for (const crook of patrol.crooks.slice()) {
    const kind = patrolStopKind(crook);
    if (kind) stopCrook(crook, kind);
  }
}

function stopWreckedGetaway() {
  const car = patrol.getaway;
  if (!car || !getawayWrecked(car)) return;
  patrol.getaway = null;
  recordPatrolStop(car.x, car.y, true);
}

function dragOutGetawayDriver() {
  const car = draggableGetawayCar();
  if (!car) return false;
  throwOutGetawayDriver(car);
  if (car !== patrol.getaway) return true;
  patrol.getaway = null;
  toast(t('patrol.draggedOut'));
  recordPatrolStop(car.x, car.y, false);
  return true;
}

function endPatrolMission(waitFrames) {
  patrol.phase = 'idle'; patrol.crooks = []; patrol.getaway = null; patrol.lastStop = null;
  patrol.waitCd = waitFrames;
}

function completeArrest() {
  const bonus = patrol.timer > 0 ? PATROL_QUICK_BONUS : 0;
  const { x, y, hard } = patrol.lastStop;
  cash += patrol.pay + bonus; updateCash(); sfx.coin();
  gameEvents.emit('job:complete', { job: 'patrol', x, y, pay: patrol.pay, tip: bonus,
    timerLeft: patrol.timer, timerTotal: patrol.timer0, distance: patrol.legDistance });
  addScore(SCORE.mission.patrol, player.x, player.y);
  patrol.arrests++;
  const toastKey = hard ? (bonus ? 'patrol.downBonus' : 'patrol.down') : (bonus ? 'patrol.arrestBonus' : 'patrol.arrest');
  toast(t(toastKey, { pay: patrol.pay, bonus }));
  endPatrolMission(PATROL_NEXT_CALL_FRAMES);
}

function releaseCrook(crook) {
  crook.role = 'civ'; crook.armed = false; crook.thinkCd = 0;
}

function cancelPatrol(msg, reason) {
  if (reason && patrolActive()) gameEvents.emit('job:fail', { job: 'patrol', reason });
  for (const crook of patrol.crooks) releaseCrook(crook);
  if (patrol.getaway) releaseGetawayCar(patrol.getaway);
  endPatrolMission(0);
  if (msg) toast(t(msg));
}

const inPatrolShiftRun = () => typeof isPatrolShiftRun === 'function' && isPatrolShiftRun();
const patrolCallReady = () => player.car ? !!player.car.wasPolice : inPatrolShiftRun();

function tickPatrolCall() {
  if (patrolActive() || !patrolCallReady()) return;
  if (patrol.waitCd === 0 && inPatrolShiftRun()) patrol.waitCd = PATROL_NEXT_CALL_FRAMES;
  if (patrol.waitCd > 0 && --patrol.waitCd === 0) spawnCrime();
}

function updatePatrol() {
  tickPatrolCall();
  if (!patrolActive()) return;
  if (player.car && !player.car.wasPolice) { cancelPatrol('patrol.cancel', 'vehicle'); return; }
  stopWreckedGetaway();
  stopCaughtCrooks();
  if (!patrolTargets().length) { completeArrest(); return; }
  if (patrol.timer > 0) patrol.timer--;
}
