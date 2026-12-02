import vm from 'node:vm';
import runtime from './sim-runtime.js';
import stubs from '../js/sim-stubs.js';
const { BUNDLE } = runtime;

let pass = 0, fail = 0;
const ok = (cond, msg) => { if (cond) { pass++; console.log('  OK ', msg); } else { fail++; console.log('  XX FAIL:', msg); } };

const context = vm.createContext(stubs.makeSimStubs('PATROL1', 900, { setTimeout, clearTimeout, setInterval, clearInterval }));
vm.runInContext(BUNDLE, context, { timeout: 5000 });
const run = expr => vm.runInContext(expr, context);

run(`
  var toasts = [], events = [];
  toast = message => toasts.push(message);
  gameEvents.enabled = true;
  for (const type of ['job:start', 'job:complete', 'job:fail']) gameEvents.on(type, payload => events.push(Object.assign({ type }, payload)));
  var policeCar = () => ({ x: player.x, y: player.y, speed: 0, wasPolice: true, driver: 'player' });
  var startLevel = (completed, peaceful = false) => {
    cancelPatrol(); cars.length = 0; peds.length = 0; bullets.length = 0;
    events.length = 0; toasts.length = 0; violenceOn = !peaceful;
    player.car = policeCar(); patrol.arrests = completed; resetJobRandom();
    spawnCrime(); frame += PATROL_ARREST_GRACE_FRAMES;
    return patrol;
  };
  var standNextTo = (target, gap) => { player.car = null; player.x = target.x + gap; player.y = target.y; };
  var countWhere = (list, test) => list.filter(test).length;
`);

console.log('1) the crew follows the ladder');
const crews = run(`JSON.stringify([0, 1, 2, 3, 4, 5].map(completed => {
  const mission = startLevel(completed);
  const start = events.find(event => event.type === 'job:start');
  return {
    onFoot: mission.crooks.length, armed: countWhere(mission.crooks, crook => crook.armed),
    car: mission.getaway ? (mission.getaway.getawayArmed ? 'armed' : 'taxi') : null, total: mission.total,
    inPeds: mission.crooks.every(crook => peds.includes(crook)), pay: start && start.pay,
    timerOk: start && start.timerTotal === Math.round((Math.round(mission.legDistance / 2.2) + 840) * TUNING.jobTimerScale),
    legOk: mission.legDistance <= 2700,
  };
}))`);
const expected = [
  { onFoot: 1, armed: 0, car: null, total: 1 }, { onFoot: 2, armed: 1, car: null, total: 2 }, { onFoot: 0, armed: 0, car: 'taxi', total: 1 },
  { onFoot: 3, armed: 3, car: null, total: 3 }, { onFoot: 0, armed: 0, car: 'armed', total: 1 }, { onFoot: 1, armed: 1, car: 'armed', total: 2 },
];
JSON.parse(crews).forEach((crew, index) => {
  const want = expected[index];
  ok(crew.onFoot === want.onFoot && crew.armed === want.armed && crew.car === want.car && crew.total === want.total,
    `level ${index + 1}: ${want.onFoot} on foot (${want.armed} armed), car ${want.car}`);
  ok(crew.inPeds && crew.pay === 45 && crew.timerOk && crew.legOk, `level ${index + 1}: crooks walk the city, job:start pays 45 with the usual timer`);
});

console.log('2) completion only when everyone is stopped, on-foot arrest');
const stepwise = run(`(() => {
  const mission = startLevel(1);
  const [thief, gunman] = mission.crooks;
  thief.x = gunman.x + 300; thief.y = gunman.y;
  standNextTo(gunman, -10); updatePatrol();
  const gunmanKept = mission.crooks.length === 2 && patrolActive();
  standNextTo(thief, 10); updatePatrol();
  const thiefArrested = mission.crooks.length === 1 && !peds.includes(thief) && patrolActive() && !events.some(event => event.type === 'job:complete');
  const progressShown = toasts.includes(t('patrol.progress', { stopped: 1, total: 2 }));
  gunman.ko = true; updatePatrol();
  const completions = events.filter(event => event.type === 'job:complete');
  return JSON.stringify({ gunmanKept, thiefArrested, progressShown, completions, idle: !patrolActive(), arrests: patrol.arrests,
    gunmanLies: peds.includes(gunman), gunmanAt: [gunman.x, gunman.y] });
})()`);
const steps = JSON.parse(stepwise);
ok(steps.gunmanKept, 'an armed crook on his feet cannot be cuffed on foot');
ok(steps.thiefArrested, 'walking up to an unarmed thief arrests him; the mission goes on without the player in a car');
ok(steps.progressShown, 'a progress toast counts the stopped crooks');
ok(steps.completions.length === 1 && steps.completions[0].pay === 45 && steps.completions[0].tip === 20, 'job:complete fires once, pay 45 and the quick bonus');
ok(steps.completions[0].x === steps.gunmanAt[0] && steps.completions[0].y === steps.gunmanAt[1], 'job:complete sits at the last crook stopped');
ok(steps.idle && steps.arrests === 2 && steps.gunmanLies, 'the mission ends, the ladder climbs and the floored crook stays on the ground');

const byCar = run(`(() => {
  const mission = startLevel(0);
  const thief = mission.crooks[0];
  player.car = Object.assign(policeCar(), { x: thief.x + 30, y: thief.y, speed: 2 }); updatePatrol();
  const tooFast = patrolActive();
  player.car.speed = 0.5; updatePatrol();
  return { tooFast, arrested: !patrolActive() && !peds.includes(thief), toast: toasts[toasts.length - 1] };
})()`);
ok(byCar.tooFast && byCar.arrested, 'the patrol car still arrests by pulling up slowly next to the thief');
ok(byCar.toast === run(`t('patrol.arrestBonus', { pay: 45, bonus: 20 })`), 'the arrest toast keeps its wording');

console.log('3) getaway car');
const bailOut = run(`(() => {
  const mission = startLevel(2);
  const car = mission.getaway;
  updatePatrol();
  const occupied = patrolActive() && mission.crooks.length === 0;
  car.health = 0; updatePatrol();
  const robber = mission.crooks[0];
  const bailed = !mission.getaway && !!robber && peds.includes(robber) && toasts.includes(t('patrol.bailedOut'));
  robber.ko = true; updatePatrol();
  return { occupied, bailed, done: !patrolActive() && events.filter(event => event.type === 'job:complete').length === 1 };
})()`);
ok(bailOut.occupied, 'an occupied getaway car keeps the mission open');
ok(bailOut.bailed, 'a wrecked getaway car drops its robber, who joins the crooks to stop');
ok(bailOut.done, 'stopping the bailed-out robber completes the mission');

console.log('4) cancel and escape');
const wrongCar = run(`(() => {
  const mission = startLevel(1);
  const crooks = mission.crooks.slice();
  player.car = Object.assign(policeCar(), { wasPolice: false }); updatePatrol();
  const fail = events.find(event => event.type === 'job:fail');
  return { reason: fail && fail.reason, idle: !patrolActive(), blended: crooks.every(crook => crook.role === 'civ' && !crook.armed && peds.includes(crook)) };
})()`);
ok(wrongCar.reason === 'vehicle' && wrongCar.idle, 'getting into a non-police car cancels the mission as vehicle');
ok(wrongCar.blended, 'cancelled crooks melt into the crowd unarmed');
const escape = run(`(() => {
  const mission = startLevel(5);
  const crooks = mission.crooks.slice(), car = mission.getaway;
  mission.timer = 1; updatePatrol();
  const fail = events.find(event => event.type === 'job:fail');
  return { reason: fail && fail.reason, vanished: crooks.every(crook => !peds.includes(crook)), released: car.role === 'traffic' && car.driver === null,
    cleared: patrol.crooks.length === 0 && patrol.getaway === null, wait: patrol.waitCd };
})()`);
ok(escape.reason === 'escaped' && escape.vanished && escape.released, 'on timeout the crooks vanish and the getaway car rejoins traffic');
ok(escape.cleared && escape.wait === 240, 'escape clears the mission and waits before the next call');
const downCancel = run(`(() => { const mission = startLevel(4); const car = mission.getaway; cancelPatrol(null, 'down'); return car.role === 'traffic' && !patrolActive(); })()`);
ok(downCancel, 'every cancel path releases the getaway car');

console.log('5) pistol and peace mode');
const pistol = run(`(() => {
  const pistolIndex = WEAPONS.findIndex(weapon => weapon.k === 'pistol');
  player.owned = WEAPONS.map(weapon => !weapon.price); player.weaponIdx = 0;
  startLevel(0);
  const granted = player.owned[pistolIndex] && player.weaponIdx === pistolIndex;
  player.owned = WEAPONS.map(weapon => !weapon.price); player.owned[3] = true; player.weaponIdx = 3;
  startLevel(0);
  const keptChoice = player.owned[pistolIndex] && player.weaponIdx === 3;
  player.owned = WEAPONS.map(weapon => !weapon.price); player.weaponIdx = 0;
  const mission = startLevel(3, true);
  const peaceful = !player.owned[pistolIndex] && player.weaponIdx === 0 && mission.crooks.length === 3 && mission.crooks.every(crook => !crook.armed);
  violenceOn = true;
  return { granted, keptChoice, peaceful };
})()`);
ok(pistol.granted, 'a patrol mission hands a pistol to an unarmed cop and draws it');
ok(pistol.keptChoice, 'a cop already holding a weapon keeps it');
ok(pistol.peaceful, 'peace mode grants no pistol and arms no crook');

console.log('6) guidance');
const guidance = run(`(() => {
  const mission = startLevel(5);
  const [accomplice] = mission.crooks, car = mission.getaway;
  player.x = car.x + 5; player.y = car.y;
  const towardCar = nearestPatrolTarget() === car;
  player.x = accomplice.x + 5; player.y = accomplice.y;
  return { towardCar, towardAccomplice: nearestPatrolTarget() === accomplice, both: patrolTargets().length === 2 };
})()`);
ok(guidance.both && guidance.towardCar && guidance.towardAccomplice, 'the guide arrow points at the nearest live criminal, getaway car included');

console.log('7) an armed robber backing off stays off the army island');
const ISLAND_RUN = `(() => {
  const island = armyZone.island, edgeX = [island.x0 * T - 40, (island.x1 + 1) * T + 40], edgeY = [island.y0 * T - 40, (island.y1 + 1) * T + 40];
  const centreX = (edgeX[0] + edgeX[1]) / 2, centreY = (edgeY[0] + edgeY[1]) / 2;
  const onIsland = p => { const tx = Math.floor(p.x / T), ty = Math.floor(p.y / T); return tx >= island.x0 && tx <= island.x1 && ty >= island.y0 && ty <= island.y1; };
  let reached = 0;
  for (let k = 0; k < 24; k++) {
    const angle = k / 24 * Math.PI * 2;
    const x = clamp(centreX + Math.cos(angle) * 1e5, edgeX[0], edgeX[1]), y = clamp(centreY + Math.sin(angle) * 1e5, edgeY[0], edgeY[1]);
    const crook = makeCrook(x, y, { fireCdMin: 30, fireCdMax: 40 }, true);
    for (let frame = 0; frame < 240 && !onIsland(crook); frame++) {
      player.x = crook.x + Math.cos(angle) * 80; player.y = crook.y + Math.sin(angle) * 80; bullets.length = 0;
      updateArmedRobber(crook);
    }
    if (onIsland(crook)) reached++;
  }
  return reached;
})()`;
const guardedReached = run(ISLAND_RUN);
const unguardedReached = run(`(() => { const guard = dirOffArmyIsland; dirOffArmyIsland = (ped, dir) => dir; try { return ${ISLAND_RUN}; } finally { dirOffArmyIsland = guard; } })()`);
ok(unguardedReached > 0, `without the island guard the setup does push robbers onto the island (${unguardedReached})`);
ok(guardedReached === 0, `no armed robber backs onto the army island (${guardedReached} did)`);

console.log(`\n${pass} passed, ${fail} failed`);
if (fail) process.exit(1);
