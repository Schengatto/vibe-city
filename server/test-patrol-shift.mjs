import vm from 'node:vm';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import runtime from './sim-runtime.js';
import stubs from '../js/sim/sim-stubs.js';

const require = createRequire(import.meta.url);
const { checkShiftLog, shiftScoreExtras } = require('./validators/shift.js');
shiftScoreExtras.length = 0;
const { BUNDLE, JS_DIR } = runtime;

let pass = 0, fail = 0;
const ok = (cond, msg) => { if (cond) { pass++; console.log('  OK ', msg); } else { fail++; console.log('  XX FAIL:', msg); } };

const context = vm.createContext(stubs.makeSimStubs('PSHIFT', 900, { setTimeout, clearTimeout, setInterval, clearInterval }));
vm.runInContext(BUNDLE, context, { timeout: 5000 });
vm.runInContext("LANG = 'en';", context);
for (const file of ['missions/job-score.js', 'runs/run.js', 'runs/run-log.js', 'missions/shift.js', 'missions/shift-vehicle.js']) vm.runInContext(fs.readFileSync(path.join(JS_DIR, file), 'utf8'), context, { filename: file });
const inputSource = fs.readFileSync(path.join(JS_DIR, 'ui/input.js'), 'utf8').replace(/\r\n/g, '\n');
const toggleCarStart = inputSource.indexOf('function toggleCar() {');
vm.runInContext(inputSource.slice(toggleCarStart, inputSource.indexOf('\n}\n', toggleCarStart) + 2), context, { filename: 'ui/input.js' });
const run = expr => vm.runInContext(expr, context);

run(`
  var toasts = [], endCalls = [];
  toast = message => toasts.push(message);
  function armMissionForCar() {}
  function updateScore() {}
  function endGame(reason) { endCalls.push(reason); }
  var net = { authoritative: false, enterEdge: false, mode: null };
  started = true; downT = 0; violenceOn = true;
  gameEvents.enabled = true;
  var configFor = (job, mode = 'shift') => ({ mode, job, minutes: SHIFT_MINUTES, roomCode: 'PSHIFT', mutators: [] });
  var beginRun = (job, mode = 'shift') => {
    cars.length = 0; peds.length = 0; cancelPatrol(); patrol.waitCd = 0; endCalls.length = 0;
    player.owned = WEAPONS.map(weapon => !weapon.price); player.weaponIdx = 0;
    runConfig = configFor(job, mode); startRun();
  };
`);

console.log('1) a patrol shift lets the cop leave the car');
const locks = run(`(() => {
  const lockedFor = (job, mode) => { runConfig = configFor(job, mode); return isVehicleLockedRun(); };
  return { patrol: lockedFor('patrol', 'shift'), daily: lockedFor('patrol', 'daily'), taxi: lockedFor('taxi', 'shift'), race: lockedFor(null, 'race') };
})()`);
ok(!locks.patrol && !locks.daily, 'patrol shift and patrol challenge runs do not lock the player in');
ok(locks.taxi && locks.race, 'other shift jobs and races stay locked');
const exit = run(`(() => {
  beginRun('patrol');
  const car = player.car;
  patrol.arrests = 0; spawnCrime();
  toasts.length = 0; toggleCar();
  return { out: player.car === null && car.driver === null, active: patrolActive(), told: toasts.includes(t('patrol.onFoot')), fails: runState.jobsFailed };
})()`);
ok(exit.out && exit.active && exit.told && exit.fails === 0, 'leaving the patrol car keeps the chase going');
const taxiExit = run(`(() => { beginRun('taxi'); const car = player.car; toggleCar(); return player.car === car; })()`);
ok(taxiExit, 'a taxi shift still keeps the player in the vehicle');

console.log('2) losing the car does not end a patrol shift');
const loss = run(`(() => {
  beginRun('patrol'); player.car = null;
  for (let i = 0; i < SHIFT_WRECK_END_FRAMES * 2; i++) endShiftOnVehicleLoss();
  const patrolEnds = endCalls.slice();
  beginRun('taxi'); player.car = null;
  for (let i = 0; i < SHIFT_WRECK_END_FRAMES; i++) endShiftOnVehicleLoss();
  return { patrolEnds, taxiEnds: endCalls.slice() };
})()`);
ok(loss.patrolEnds.length === 0, 'a patrol shift goes on with the car gone');
ok(loss.taxiEnds.join() === 'wrecked', 'other shift jobs still end as wrecked');
const onFootCalls = run(`(() => {
  const ticksUntilCall = limit => { let ticks = 0; while (!patrolActive() && ticks < limit) { ticks++; updatePatrol(); } return ticks; };
  beginRun('patrol'); cancelPatrol(); player.car = null; patrol.waitCd = 0;
  const firstCall = ticksUntilCall(400);
  const firstActive = patrolActive();
  cancelPatrol(); patrol.waitCd = 0; player.car = { x: player.x, y: player.y, speed: 0, wasPolice: false, driver: 'player' };
  ticksUntilCall(400);
  const inCivilianCar = patrolActive();
  return { firstCall, firstActive, inCivilianCar, callDelay: PATROL_NEXT_CALL_FRAMES };
})()`);
ok(onFootCalls.firstActive && onFootCalls.firstCall <= onFootCalls.callDelay + 1, `a patrol shift on foot still receives calls (${onFootCalls.firstCall} ticks)`);
ok(!onFootCalls.inCivilianCar, 'a patrol shift in a civilian car receives no calls');

console.log('3) run start: pistol and ladder reset');
const startState = run(`(() => {
  const pistolIndex = WEAPONS.findIndex(weapon => weapon.k === 'pistol');
  patrol.arrests = 7; beginRun('patrol');
  const patrolStart = { arrests: patrol.arrests, pistol: player.owned[pistolIndex] && player.weaponIdx === pistolIndex };
  beginRun('taxi');
  const taxiPistol = player.owned[pistolIndex];
  violenceOn = false; beginRun('patrol'); violenceOn = true;
  return { patrolStart, taxiPistol, peacePistol: player.owned[pistolIndex] };
})()`);
ok(startState.patrolStart.arrests === 0, 'starting a run resets the patrol ladder to level 1');
ok(startState.patrolStart.pistol, 'a patrol shift starts with the pistol drawn');
ok(!startState.taxiPistol && !startState.peacePistol, 'no pistol for other jobs or in peace mode');

console.log('4) the player wears the police uniform only in patrol runs');
const taxiUniformShirt = run('JOB_UNIFORMS.taxi.shirt');
const outfits = run(`(() => {
  const civilian = { shirt: '#c0392b', hair: '#3b2a1a' };
  const outfitFor = (job, mode) => { runConfig = job || mode ? configFor(job, mode) : null; return playerOutfit(civilian); };
  return { shift: outfitFor('patrol', 'shift'), weekly: outfitFor('patrol', 'weekly'), taxi: outfitFor('taxi', 'shift'),
           race: outfitFor(null, 'race'), free: outfitFor(null, null), copShirt: makePed(0, 0, 'cop').shirt };
})()`);
ok(outfits.shift.cop && outfits.weekly.cop, 'patrol shift and patrol challenge runs dress the player as a cop');
ok(outfits.shift.shirt === outfits.copShirt, 'the uniform shirt matches the police officers');
ok(!outfits.taxi.cop && outfits.taxi.shirt === taxiUniformShirt && outfits.taxi.hair === '#3b2a1a', 'a taxi run dresses the player as a taxi driver with their own hair');
ok([outfits.race, outfits.free].every(outfit => !outfit.cop && outfit.shirt === '#c0392b' && outfit.hair === '#3b2a1a'),
  "other runs and free play keep the player's own clothes");

console.log('5) the validator accepts a level-4 patrol');
const level4 = run(`(() => {
  beginRun('patrol');
  patrol.arrests = 3; patrol.waitCd = 0; spawnCrime();
  const crooks = patrol.crooks.slice();
  player.car.x = player.x = 10; player.car.y = player.y = 10;
  for (let frame = 0; frame < 420; frame++) { matchElapsedFrames++; updatePatrol(); }
  for (const crook of crooks) { crook.ko = true; matchElapsedFrames++; updatePatrol(); }
  const log = encodeShiftLog(runState, SHIFT_MINUTES * 3600, runConfig);
  return { crooks: crooks.length, armed: crooks.filter(crook => crook.armed).length, done: runState.jobsDone, log };
})()`);
ok(level4.crooks === 3 && level4.armed === 3 && level4.done === 1, 'three armed thieves stopped make one scored job');
const verdict = checkShiftLog(level4.log, { job: 'patrol', roomCode: 'PSHIFT', mutators: [] });
ok(verdict.ok && verdict.jobs === 1 && verdict.score === level4.log.score, `server/validators/shift.js accepts the log (${JSON.stringify(verdict)})`);

console.log(`\n${pass} passed, ${fail} failed`);
if (fail) process.exit(1);
