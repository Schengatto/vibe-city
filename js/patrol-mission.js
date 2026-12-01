// ---------- PATROL CAR missions 🚔 ----------
// Get into a patrol car (parked in front of the station): the alarm goes off — a robber
// is fleeing a bank or a market. Catch up and stop them by pulling alongside (or the
// old-fashioned way…) before they disappear for good.
const patrol = { phase: 'idle', robber: null, pay: 0, timer: 0, timer0: 1, legDistance: 0, waitCd: 0, arrests: 0 };
const patrolActive = () => patrol.phase !== 'idle';
function spawnCrime() {
  // Crime scene: the nearest bank or market in range, otherwise a pavement.
  const spots = landmarks.filter(l => (l.type === 'bank' || l.type === 'market') &&
    dist(l.door.x, l.door.y, player.x, player.y) < 2400);
  const lm = spots.length ? jobPick(spots) : null;
  const cx = lm ? lm.door.x : player.x, cy = lm ? lm.door.y : player.y;
  const p = randomPublicSidewalkNear(cx, cy, lm ? 60 : 600, lm ? 260 : 1600, jobRandom);
  if (!p) { patrol.waitCd = 60; return; }
  const r = makePed(p.x, p.y, 'robber');
  r.shirt = '#2e2e34'; r.hair = '#1a1a1e';            // dressed in dark colours, a proper crook
  peds.push(r);
  patrol.phase = 'chase'; patrol.robber = r;
  patrol.pay = 45;
  patrol.legDistance = dist(player.x, player.y, p.x, p.y);
  patrol.timer0 = Math.round((Math.round(patrol.legDistance / 2.2) + 60 * 14) * TUNING.jobTimerScale);
  patrol.timer = patrol.timer0;                       // when time runs out the thief vanishes
  gameEvents.emit('job:start', { job: 'patrol', x: p.x, y: p.y, pay: patrol.pay, timerTotal: patrol.timer0 });
  toast(t(lm ? (lm.type === 'bank' ? 'patrol.bank' : 'patrol.market') : 'patrol.street'));
  flashSiren();
}
function completeArrest(hard) {
  const bonus = patrol.timer > patrol.timer0 * 0.5 ? 20 : 0;   // caught quickly → bonus
  cash += patrol.pay + bonus; updateCash(); sfx.coin();
  gameEvents.emit('job:complete', { job: 'patrol', x: patrol.robber.x, y: patrol.robber.y, pay: patrol.pay, tip: bonus,
    timerLeft: patrol.timer, timerTotal: patrol.timer0, distance: patrol.legDistance });
  addScore(SCORE.mission.patrol, player.x, player.y);
  patrol.arrests++;
  toast(hard ? t(bonus ? 'patrol.downBonus' : 'patrol.down', { pay: patrol.pay, bonus })
             : t(bonus ? 'patrol.arrestBonus' : 'patrol.arrest', { pay: patrol.pay, bonus }));
  const r = patrol.robber;                            // taken away with sirens blaring
  if (r && !r.ko) { const i = peds.indexOf(r); if (i >= 0) peds.splice(i, 1); }
  patrol.phase = 'idle'; patrol.robber = null; patrol.waitCd = 200;
}
function cancelPatrol(msg, reason) {
  if (reason && patrolActive()) gameEvents.emit('job:fail', { job: 'patrol', reason });
  if (patrol.robber) { patrol.robber.role = 'civ'; patrol.robber.thinkCd = 0; }   // melts into the crowd
  patrol.phase = 'idle'; patrol.robber = null; patrol.waitCd = 0;
  if (msg) toast(t(msg));
}
function updatePatrol() {
  if (patrol.waitCd > 0 && player.car && player.car.wasPolice && --patrol.waitCd === 0) spawnCrime();
  if (!patrolActive()) return;
  const c = player.car;
  if (!c || !c.wasPolice) { cancelPatrol('patrol.cancel', 'vehicle'); return; }   // got out, or the patrol car was destroyed
  const r = patrol.robber;
  if (!r) { cancelPatrol(); return; }
  if (r.ko || r.dead) { completeArrest(true); return; }         // floored: stopped all the same
  if (--patrol.timer <= 0) { cancelPatrol('patrol.escaped', 'escaped'); patrol.waitCd = 240; return; }
  if (dist(c.x, c.y, r.x, r.y) < 62 && Math.abs(c.speed) < 0.9) completeArrest(false);
}
