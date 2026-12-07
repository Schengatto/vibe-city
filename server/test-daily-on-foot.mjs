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
const jsFiles = ['missions/job-score.js', 'runs/run.js', 'runs/run-log.js', 'missions/shift.js', 'missions/shift-vehicle.js', 'challenges/challenge-run.js'];
for (const file of jsFiles) vm.runInContext(fs.readFileSync(path.join(JS_DIR, file), 'utf8'), context, { filename: file });
const inputSource = fs.readFileSync(path.join(JS_DIR, 'ui/input.js'), 'utf8').replace(/\r\n/g, '\n');
const toggleCarStart = inputSource.indexOf('function toggleCar() {');
vm.runInContext(inputSource.slice(toggleCarStart, inputSource.indexOf('\n}\n', toggleCarStart) + 2), context, { filename: 'ui/input.js' });
const run = expr => vm.runInContext(expr, context);

run(`
  var toasts = [], endCalls = [], offeredCars = null, CAR_ENTER_RADIUS = 52;
  toast = message => toasts.push(message);
  function armMissionForCar() {}
  function updateScore() {}
  function endGame(reason) { endCalls.push(reason); }
  function nearestEnterableCar(list) { offeredCars = list; return list[0] || null; }
  var sfx = { door() {}, ignition() {}, err() {} };
  var usingTouch = false;
  var net = { authoritative: false, enterEdge: false, mode: null };
  started = true; downT = 0; violenceOn = true;
  gameEvents.enabled = true;
  var beginRun = (job, mode) => {
    cars.length = 0; peds.length = 0; endCalls.length = 0; toasts.length = 0;
    runConfig = { mode, job, minutes: SHIFT_MINUTES, roomCode: 'PSHIFT', mutators: [], challengeId: mode + '-test' };
    startRun();
    return player.car;
  };
  var tickOnFoot = frames => { for (let i = 0; i < frames; i++) endShiftOnVehicleLoss(); };
`);

console.log('1) the daily challenge lets the player leave the job vehicle');
const locks = run(`(() => {
  const lockedFor = (job, mode) => { runConfig = { mode, job }; return isVehicleLockedRun(); };
  return { dailyTaxi: lockedFor('taxi', 'daily'), dailyFire: lockedFor('fire', 'daily'), weeklyTaxi: lockedFor('taxi', 'weekly'), shiftTaxi: lockedFor('taxi', 'shift') };
})()`);
ok(!locks.dailyTaxi && !locks.dailyFire, 'daily challenge runs do not lock the player in');
ok(locks.weeklyTaxi && locks.shiftTaxi, 'weekly challenges and shifts keep the lock');
const exit = run(`(() => {
  const car = beginRun('taxi', 'daily');
  toggleCar();
  return { out: player.car === null && car.driver === null, flagged: car.runVehicle === true, kept: cars.includes(car) };
})()`);
ok(exit.out && exit.kept, 'the exit key leaves the taxi parked in the world');
ok(exit.flagged, 'the job vehicle is flagged so the population manager never despawns it');
const weekly = run(`(() => { const car = beginRun('taxi', 'weekly'); toggleCar(); return player.car === car && toasts.includes(t('run.lockedIn')); })()`);
ok(weekly, 'a weekly challenge still keeps the player in and says why');

console.log('2) thirty seconds on foot end the challenge');
const countdown = run(`(() => {
  beginRun('ambulance', 'daily'); toggleCar(); toasts.length = 0;
  tickOnFoot(1);
  const warned = toasts.includes(t('shift.onFootWarn', { seconds: 30 }));
  tickOnFoot(29 * 60);
  const hudAt1 = runModes.daily.hud(runState);
  tickOnFoot(60 - 2);
  const beforeEnd = endCalls.length;
  tickOnFoot(1);
  return { warned, hudAt1, beforeEnd, calls: endCalls.slice() };
})()`);
ok(countdown.warned, 'stepping out warns about the 30 s limit');
ok(countdown.hudAt1.startsWith(run("t('shift.hudOnFoot', { seconds: 1 })")), `the HUD leads with the seconds left (${countdown.hudAt1})`);
ok(countdown.beforeEnd === 0 && countdown.calls.join() === 'onFoot', 'the run ends as onFoot exactly at 30 s');
ok(run("shiftEndTitleKey('onFoot')") === 'shift.onFoot' && run("t('shift.onFoot', { job: 'TAXI' })").includes('TAXI'), 'the early end has its own result title');

console.log('3) getting back in stops the countdown');
const reentry = run(`(() => {
  const car = beginRun('pizza', 'daily'); toggleCar();
  tickOnFoot(25 * 60);
  toggleCar();
  const back = player.car === car;
  tickOnFoot(1);
  const hudInCar = runModes.daily.hud(runState);
  toggleCar(); tickOnFoot(29 * 60);
  return { back, cleared: !hudInCar.includes('🚶'), calls: endCalls.slice() };
})()`);
ok(reentry.back && reentry.cleared, 're-entering the job vehicle clears the countdown');
ok(reentry.calls.length === 0, 'a later exit gets a fresh 30 s');

console.log('4) only the job vehicle can be entered');
const enterable = run(`(() => {
  const car = beginRun('taxi', 'daily'); toggleCar();
  const other = makeParked(player.x + 10, player.y, 0); cars.unshift(other);
  toggleCar();
  const daily = { offered: offeredCars.slice(), boarded: player.car };
  runConfig = null;
  const free = runEnterableCars().length === cars.length;
  return { onlyJobCar: daily.offered.length === 1 && daily.offered[0] === car, boarded: daily.boarded === car, free };
})()`);
ok(enterable.onlyJobCar && enterable.boarded, 'a daily run offers only its job vehicle to the enter key');
ok(enterable.free, 'free play offers every car');

console.log('5) losing the vehicle while on foot still wrecks the run');
const wreck = run(`(() => {
  const car = beginRun('fire', 'daily'); toggleCar();
  tickOnFoot(10);
  car.exploded = true;
  tickOnFoot(SHIFT_WRECK_END_FRAMES);
  return endCalls.slice();
})()`);
ok(wreck.join() === 'wrecked', 'an exploded job vehicle ends the run as wrecked');

console.log('6) the player wears the job uniform');
const uniforms = run(`(() => {
  const civilian = { shirt: '#c0392b', hair: '#3b2a1a' };
  const outfitFor = (job, mode) => { runConfig = { mode, job }; return playerOutfit(civilian); };
  const result = { fire: outfitFor('fire', 'daily'), pizza: outfitFor('pizza', 'daily'), ambulance: outfitFor('ambulance', 'daily'), race: outfitFor(null, 'race') };
  runConfig = null;
  return result;
})()`);
ok(uniforms.fire.helmet && uniforms.pizza.cap && uniforms.ambulance.cap, 'firefighters wear a helmet, pizza riders and paramedics a cap');
ok(new Set([uniforms.fire.shirt, uniforms.pizza.shirt, uniforms.ambulance.shirt]).size === 3 && uniforms.fire.shirt !== '#c0392b', 'each job has its own shirt');
ok(!uniforms.race.cap && !uniforms.race.helmet && uniforms.race.shirt === '#c0392b', 'races keep the player clothes');

console.log(`\n${pass} passed, ${fail} failed`);
if (fail) process.exit(1);
