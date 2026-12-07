import vm from 'node:vm';
import fs from 'node:fs';
import path from 'node:path';
import runtime from './sim-runtime.js';
import stubs from '../js/sim/sim-stubs.js';

const { BUNDLE, JS_DIR } = runtime;

let pass = 0, fail = 0;
const ok = (cond, msg) => { if (cond) { pass++; console.log('  OK ', msg); } else { fail++; console.log('  XX FAIL:', msg); } };

const context = vm.createContext(stubs.makeSimStubs('PSHIFT', 900, { setTimeout, clearTimeout, setInterval, clearInterval }));
vm.runInContext(BUNDLE, context, { timeout: 5000 });
vm.runInContext("LANG = 'en';", context);
for (const file of ['missions/job-score.js', 'runs/run.js', 'runs/run-log.js', 'missions/shift.js', 'missions/shift-vehicle.js']) vm.runInContext(fs.readFileSync(path.join(JS_DIR, file), 'utf8'), context, { filename: file });
const inputSource = fs.readFileSync(path.join(JS_DIR, 'ui/input.js'), 'utf8').replace(/\r\n/g, '\n');
const sliceFrom = (startMarker, endMarker) => {
  const start = inputSource.indexOf(startMarker);
  return inputSource.slice(start, inputSource.indexOf(endMarker, start) + endMarker.length);
};
vm.runInContext(sliceFrom('function toggleCar() {', '\n}\n'), context, { filename: 'ui/input.js' });
vm.runInContext(`missionsOn = true;\n${sliceFrom('function armMissionForCar() {', '\n}\n')}`, context, { filename: 'ui/input.js' });
const run = expr => vm.runInContext(expr, context);

run(`
  var toasts = [], nextCar = null, CAR_ENTER_RADIUS = 52;
  toast = message => toasts.push(message);
  function nearestEnterableCar() { return nextCar; }
  function updateScore() {}
  function endGame() {}
  var sfx = { door() {}, ignition() {}, err() {} };
  var usingTouch = false;
  var net = { authoritative: false, enterEdge: false, mode: null };
  started = true; downT = 0;
  gameEvents.enabled = true;
  var resetJobs = () => {
    cancelTaxi(); cancelPizza(); cancelRescue(); cancelPatrol(); cancelFirejob();
    taxi.waitCd = pizza.waitCd = rescue.waitCd = patrol.waitCd = firejob.waitCd = 0;
  };
  var beginRun = job => {
    cars.length = 0; peds.length = 0; resetJobs();
    runConfig = { mode: 'shift', job, minutes: SHIFT_MINUTES, roomCode: 'PSHIFT', mutators: [] };
    startRun();
  };
  var serviceVehicle = type => makeServiceCar(type, { x: player.x + 20, y: player.y, angle: 0 });
  var enter = car => {
    player.car = null; resetJobs(); toasts.length = 0;
    car.driver = null; car.role = 'parked'; cars.push(car);
    nextCar = car; toggleCar();
    return { seated: player.car === car, toasts: toasts.slice(), waits: { taxi: taxi.waitCd, pizza: pizza.waitCd, rescue: rescue.waitCd, patrol: patrol.waitCd, fire: firejob.waitCd } };
  };
`);

console.log('1) a patrol run hands out only police calls');
const ambulance = run(`(() => { beginRun('patrol'); const entered = enter(serviceVehicle('hospital'));
  for (let frame = 0; frame < 60; frame++) updateRescue();
  return { ...entered, active: rescueActive() }; })()`);
ok(ambulance.seated, 'the cop can still take the ambulance');
ok(ambulance.waits.rescue === 0 && !ambulance.active, 'no rescue call starts in a patrol run');
ok(!ambulance.toasts.includes(run("t('rescue.enter')")), 'no ambulance job invitation in a patrol run');
const offJob = run(`(() => { beginRun('patrol');
  const taxiCar = enter(makeTaxi(makeParked(player.x + 20, player.y, 0)));
  const fireTruck = enter(serviceVehicle('fire'));
  const pizzaBike = enter(serviceVehicle('pizzeria'));
  return { taxi: taxiCar.waits.taxi, fire: fireTruck.waits.fire, pizza: pizzaBike.waits.pizza }; })()`);
ok(offJob.taxi === 0 && offJob.fire === 0 && offJob.pizza === 0, `taxi, fire truck and pizza bike arm nothing in a patrol run (${JSON.stringify(offJob)})`);
const cruiser = run(`(() => { beginRun('patrol'); return enter(serviceVehicle('police')); })()`);
ok(cruiser.waits.patrol > 0, 'another police car still arms the patrol call');

console.log('2) the run job arms its own mission');
const taxiRun = run(`(() => { beginRun('taxi'); return enter(makeTaxi(makeParked(player.x + 20, player.y, 0))); })()`);
ok(taxiRun.waits.taxi > 0 && taxiRun.toasts.includes(run("t('taxi.enter')")), 'a taxi run arms the taxi fare and invites to it');

console.log('3) free roam keeps every job');
const freeRoam = run(`(() => { runConfig = null; return enter(serviceVehicle('hospital')); })()`);
ok(freeRoam.waits.rescue > 0 && freeRoam.toasts.includes(run("t('rescue.enter')")), 'outside a run the ambulance arms the rescue call');

console.log(`\n${pass} passed, ${fail} failed`);
if (fail) process.exit(1);
