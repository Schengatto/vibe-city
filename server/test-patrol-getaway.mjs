import vm from 'node:vm';
import runtime from './sim-runtime.js';
import stubs from '../js/sim/sim-stubs.js';
import { readSource, extractTopLevel } from './render-test-kit.mjs';
const { BUNDLE } = runtime;

let pass = 0, fail = 0;
const ok = (cond, msg) => { if (cond) { pass++; console.log('  OK ', msg); } else { fail++; console.log('  XX FAIL:', msg); } };

const context = vm.createContext(stubs.makeSimStubs('PGETAWAY1', 900, { setTimeout, clearTimeout, setInterval, clearInterval }));
vm.runInContext(BUNDLE, context, { timeout: 5000 });
const run = expr => vm.runInContext(expr, context);
run(extractTopLevel(readSource('ui/hud.js'), 'nearestEnterableCar'));

run(`
  var toasts = [], events = [];
  toast = message => toasts.push(message);
  gameEvents.enabled = true;
  for (const type of ['job:start', 'job:complete', 'job:fail']) gameEvents.on(type, payload => events.push(Object.assign({ type }, payload)));
  var policeCar = () => ({ x: player.x, y: player.y, speed: 0, wasPolice: true, driver: 'player' });
  var startLevel = completed => {
    cancelPatrol(); cars.length = 0; peds.length = 0; bullets.length = 0;
    events.length = 0; toasts.length = 0; violenceOn = true;
    player.car = policeCar(); patrol.arrests = completed; resetJobRandom();
    spawnCrime(); frame += PATROL_ARREST_GRACE_FRAMES;
    return patrol;
  };
  var longestEdgeIndex = () => edges.reduce((best, edge, index) => edge.len > edges[best].len ? index : best, 0);
  var moveToLongestEdge = car => { car.edge = longestEdgeIndex(); car.ed = 1; car.t = 0.3; car.speed = 0; railPlace(car); return car; };
  var standBeside = (car, gap) => { player.car = null; player.x = car.x + gap; player.y = car.y; };
  var withClearLine = action => { const realLineClear = lineClear; lineClear = () => true; try { return action(); } finally { lineClear = realLineClear; } };
  var enemyBullets = () => bullets.filter(bullet => !bullet.fromPlayer).length;
  var completions = () => events.filter(event => event.type === 'job:complete');
`);

console.log('1) getaway levels get the 45 s bonus window');
const windows = run(`(() => {
  const getawayLevel = startLevel(2), getawayTotal = getawayLevel.timer0, hasCar = !!getawayLevel.getaway;
  const footLevel = startLevel(0);
  return { hasCar, getawayTotal, footTotal: footLevel.timer0, footFormula: Math.round((Math.round(footLevel.legDistance / 3.1) + 840) * TUNING.jobTimerScale),
           window: Math.round(2700 * TUNING.jobTimerScale) };
})()`);
ok(windows.hasCar && windows.getawayTotal === windows.window, `a getaway level gets timerTotal = 45 s scaled (${windows.getawayTotal})`);
ok(windows.footTotal === windows.footFormula, 'an on-foot level keeps the distance timer');

console.log('2) a stuck getaway car does not bail out');
const stuck = run(`(() => {
  const mission = startLevel(2), car = moveToLongestEdge(mission.getaway);
  const blocker = makeTrafficCar(car.edge, 1, car.t + 70 / edges[car.edge].len);
  blocker.speed = 0; cars.push(blocker);
  const pedCount = peds.length;
  for (let step = 0; step < 400; step++) { frame++; updateCar(car); updatePatrol(); }
  return { open: patrolActive() && mission.getaway === car && car.role === 'getaway' && car.driver === 'crook', crooks: mission.crooks.length,
           peds: peds.length - pedCount, behind: car.t < blocker.t, bailOutGone: typeof getawayBailOut === 'undefined' };
})()`);
ok(stuck.open && stuck.crooks === 0 && stuck.peds === 0, 'blocked for 400 frames, the driver stays in the car and the mission stays open');
ok(stuck.behind && stuck.bailOutGone, 'the car waits behind the blocker and the bail-out code is gone');

console.log('3) a car at 35% health or less is disabled');
const disabled = run(`(() => {
  const mission = startLevel(4), car = moveToLongestEdge(mission.getaway);
  standBeside(car, 150);
  car.health = car.getawayFullHealth * 0.35; car.shootCd = 0; car.speed = 3;
  const start = { x: car.x, y: car.y }, before = enemyBullets();
  withClearLine(() => { for (let step = 0; step < 120; step++) updateCar(car); });
  return { armed: car.getawayArmed, moved: dist(start.x, start.y, car.x, car.y), speed: car.speed, fired: enemyBullets() - before, smoking: car.smoking };
})()`);
ok(disabled.armed && disabled.moved === 0 && disabled.speed === 0, 'the disabled armed getaway car stays put at speed 0');
ok(disabled.fired === 0 && disabled.smoking === true, 'it holds fire and smokes');
const healthy = run(`(() => {
  const mission = startLevel(4), car = moveToLongestEdge(mission.getaway);
  standBeside(car, 150);
  car.health = car.getawayFullHealth * 0.36; car.shootCd = 0;
  const before = enemyBullets();
  withClearLine(() => { for (let step = 0; step < 20; step++) updateCar(car); });
  return enemyBullets() - before;
})()`);
ok(healthy > 0, `above 35% the same car still shoots (${healthy})`);

console.log('4) dragging the driver out');
const dragged = run(`(() => {
  const mission = startLevel(2), car = mission.getaway;
  car.speed = 0;
  standBeside(car, 30);
  const pedCount = peds.length, done = dragOutGetawayDriver();
  const occupant = peds[peds.length - 1];
  const state = { done, newPeds: peds.length - pedCount, ko: occupant.ko && !occupant.getsUp, stopped: mission.stopped, cleared: mission.getaway === null,
    role: car.role, driver: car.driver, toast: toasts.includes(t('patrol.draggedOut')), enterable: nearestEnterableCar(cars, player.x, player.y, 52) === car };
  updatePatrol();
  const completion = completions()[0];
  return { ...state, completed: !patrolActive() && !!completion && completion.tip === 20 };
})()`);
ok(dragged.done && dragged.newPeds === 1 && dragged.ko, 'the driver is thrown out knocked out');
ok(dragged.stopped === 1 && dragged.cleared && dragged.toast, 'the driver counts as stopped at once, with the dragged-out toast');
ok(dragged.role === 'parked' && dragged.driver === null && dragged.enterable, 'the car is left parked and empty, ready to be taken on the next press');
ok(dragged.completed, 'the mission completes with the bonus inside the window');
const refused = run(`(() => {
  const mission = startLevel(2), car = mission.getaway;
  standBeside(car, 30); car.speed = 0.8;
  const moving = dragOutGetawayDriver();
  car.speed = 0; standBeside(car, 80);
  const far = dragOutGetawayDriver();
  standBeside(car, 30); player.car = policeCar();
  const driving = dragOutGetawayDriver();
  return { moving, far, driving, intact: mission.getaway === car && car.role === 'getaway' && car.driver === 'crook' };
})()`);
ok(!refused.moving && !refused.far && !refused.driving && refused.intact, 'no drag-out while the car moves, from too far or from inside a car');
const toggleSource = extractTopLevel(readSource('ui/input.js'), 'toggleCar');
ok(toggleSource.indexOf('dragOutGetawayDriver()') > 0 && toggleSource.indexOf('dragOutGetawayDriver()') < toggleSource.indexOf('nearestEnterableCar('), 'toggleCar on foot tries the drag-out before entering a car');

console.log('5) a wrecked getaway car counts its driver as stopped');
const wrecked = run(`(() => {
  const mission = startLevel(2), pedCount = peds.length;
  mission.getaway.health = 0; updatePatrol();
  const completion = completions()[0];
  return { completed: !patrolActive() && !!completion, peds: peds.length - pedCount, toast: toasts[toasts.length - 1] };
})()`);
ok(wrecked.completed && wrecked.peds === 0, 'a wreck completes the mission without dropping a robber on foot');
ok(wrecked.toast === run(`t('patrol.downBonus', { pay: 45, bonus: 20 })`), 'the wreck reads as a hard stop');
const gang = run(`(() => {
  const mission = startLevel(6), car = mission.getaway, total = mission.total;
  cars.splice(cars.indexOf(car), 1); updatePatrol();
  return { total, stopped: mission.stopped, open: patrolActive() && mission.getaway === null };
})()`);
ok(gang.total > 1 && gang.stopped === 1 && gang.open, 'with accomplices on foot, the removed getaway car counts one stop and the chase goes on');

console.log(`\n${pass} passed, ${fail} failed`);
if (fail) process.exit(1);
