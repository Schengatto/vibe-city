import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import runtime from './sim-runtime.js';
import stubs from '../js/sim/sim-stubs.js';
import { readSource } from './render-test-kit.mjs';

let pass = 0, fail = 0;
const ok = (cond, msg) => { if (cond) { pass++; console.log('  OK ', msg); } else { fail++; console.log('  XX FAIL:', msg); } };

function worldContext(code) {
  const context = vm.createContext(stubs.makeSimStubs(code, 900, { setTimeout, clearTimeout, setInterval, clearInterval }));
  vm.runInContext(runtime.BUNDLE, context, { timeout: 60000 });
  const run = expression => vm.runInContext(expression, context);
  run(`globalThis.jobEvents = []; gameEvents.enabled = true;
    for (const type of ['job:pickup', 'job:start', 'job:complete', 'job:fail']) gameEvents.on(type, payload => jobEvents.push({ type, ...payload }));
    globalThis.boardFreshLorry = () => {
      const lorry = makeFreightLorry({ x: player.x, y: player.y, angle: 0 });
      cars.push(lorry); player.car = lorry; lorry.driver = 'player'; lorry.role = 'player'; lorry.speed = 0;
      return lorry;
    };
    globalThis.resetTruckerTest = () => { cancelTrucker(); jobEvents.length = 0; trucker.deliveries = 0; };
    globalThis.driveTo = target => { player.car.x = target.x; player.car.y = target.y; player.car.speed = 0; updateTrucker(); };
    globalThis.startHaul = () => { boardFreshLorry(); trucker.waitCd = 1; updateTrucker(); driveTo(trucker.bay); return trucker.phase; };
    globalThis.failsOf = () => jobEvents.filter(event => event.type === 'job:fail');`);
  return run;
}

console.log('1) freight lorries on the island');
const island = worldContext('ISLAND');
const parked = island(`(() => {
  const describe = () => {
    const lorries = cars.filter(car => car.isFreight);
    const spacing = Math.min(Infinity, ...lorries.flatMap((a, i) => lorries.slice(i + 1).map(b => dist(a.x, a.y, b.x, b.y))));
    const nearDoor = lorries.every(lorry => bldgs.some(b => b.style === 'warehouse' && buildingDoor(b) && dist(lorry.x, lorry.y, buildingDoor(b).x, buildingDoor(b).y) <= 340));
    return { n: lorries.length, spacing, parked: lorries.every(lorry => lorry.role === 'parked' && lorry.livery === 'lorry'), nearDoor };
  };
  const seeded = describe();
  for (const lorry of cars.filter(car => car.isFreight)) cars.splice(cars.indexOf(lorry), 1);
  const count = parkFreightLorries();
  return { seeded, count, again: describe() };
})()`);
ok(parked.seeded.n >= 1 && parked.seeded.n <= 4, `the world seed parks 1..4 freight lorries (${parked.seeded.n})`);
ok(parked.count >= 1 && parked.count <= 4 && parked.again.n === parked.count, `parkFreightLorries returns the parked count (${parked.count})`);
ok(parked.again.parked && parked.seeded.parked, 'every freight lorry is a parked lorry');
ok(parked.again.spacing >= 1700 && parked.seeded.spacing >= 1700, `freight lorries stand at least 1700 px apart (${Math.round(parked.again.spacing)})`);
ok(parked.again.nearDoor, 'every freight lorry is parked by a warehouse door');

console.log('2) load and haul');
const loaded = island(`(() => {
  resetTruckerTest(); boardFreshLorry(); trucker.waitCd = 1; updateTrucker();
  const load = { phase: trucker.phase, target: truckerTarget() === trucker.bay,
    bayIsWarehouse: bldgs.some(b => b.style === 'warehouse' && buildingDoor(b) && buildingDoor(b).x === trucker.bay.x && buildingDoor(b).y === trucker.bay.y) };
  driveTo(trucker.bay);
  const distance = dist(trucker.bay.x, trucker.bay.y, trucker.dest.x, trucker.dest.y);
  const expectedTimer = Math.round((Math.round(distance / JOB_TRAVEL_PX_PER_FRAME.trucker) + FREIGHT_TIMER_BASE_FRAMES) * ladderTimerScale(0));
  return { load, phase: trucker.phase, cargo: trucker.cargo, distance, window: freightDistanceWindow(1), types: jobEvents.map(event => event.type),
    targetIsDest: truckerTarget() === trucker.dest, timerOk: trucker.timer === expectedTimer, carHealth: trucker.carHealth === player.car.health };
})()`);
ok(loaded.load.phase === 'load' && loaded.load.target && loaded.load.bayIsWarehouse, 'in a freight lorry the order sends the driver to a warehouse door');
ok(loaded.phase === 'haul' && loaded.targetIsDest && loaded.cargo === 'normal', 'stopping at the bay loads normal cargo at level 1');
ok(loaded.types.join() === 'job:pickup,job:start', 'loading emits job:pickup then job:start');
const inWindow = loaded.distance >= loaded.window.minPx && loaded.distance <= loaded.window.maxPx;
ok(inWindow || loaded.distance >= 1200, `destination is ${Math.round(loaded.distance)} px from the bay (window ${loaded.window.minPx}-${loaded.window.maxPx}, fallback 1200)`);
ok(loaded.timerOk && loaded.carHealth, 'haul timer follows the trucker pace and the car health is recorded');

console.log('3) delivery');
const delivered = island(`(() => {
  const cashBefore = cash, expected = freightPayout(trucker.gross, true, 100).total;
  driveTo(trucker.dest);
  const complete = jobEvents.find(event => event.type === 'job:complete');
  return { gained: cash - cashBefore, expected, tip: complete && complete.tip, pay: complete && complete.pay, deliveries: trucker.deliveries, phase: trucker.phase, target: truckerTarget() };
})()`);
ok(delivered.tip > 0 && delivered.pay === delivered.expected, `on-time delivery pays ${delivered.pay} with a bonus of ${delivered.tip}`);
ok(delivered.gained === delivered.expected, 'cash grows by the payout total');
ok(delivered.deliveries === 1 && delivered.phase === 'idle' && delivered.target === null, 'the delivery counts and the job goes idle');

console.log('4) cargo impacts');
const impacts = island(`(() => {
  resetTruckerTest(); startHaul();
  truckerCargoImpact(player.car, 4);
  const afterFour = trucker.integrity;
  for (let i = 0; i < 100; i++) truckerCargoImpact(player.car, 2);
  const afterSoft = trucker.integrity;
  let lowest = 100;
  for (let i = 0; i < 20; i++) { truckerCargoImpact(player.car, 10); lowest = Math.min(lowest, trucker.integrity); }
  return { afterFour, afterSoft, lowest, final: trucker.integrity, phase: trucker.phase, fails: failsOf().map(event => event.reason) };
})()`);
ok(impacts.afterFour === 91, `an impact of 4 costs normal cargo 9% (${impacts.afterFour})`);
ok(impacts.afterSoft === 91, 'a hundred impacts of 2 cost nothing');
ok(impacts.lowest === 0 && impacts.final === 0, 'heavy impacts drive the integrity to 0 and never below');
ok(impacts.phase === 'idle' && impacts.fails.join() === 'lost', 'lost cargo fails the job once with reason lost');

console.log('5) explosive cargo');
const blast = island(`(() => {
  resetTruckerTest(); startHaul(); trucker.cargo = 'explosive';
  const lorry = player.car;
  for (let i = 0; i < 20; i++) truckerCargoImpact(lorry, 10);
  for (let i = 0; i < 5; i++) updateTrucker();
  return { fails: failsOf().map(event => event.reason), health: lorry.health };
})()`);
ok(blast.fails.join() === 'lost' && blast.health <= 0, 'explosive cargo at 0% fails once and blows the lorry up');
const gunfire = island(`(() => {
  resetTruckerTest(); startHaul(); trucker.cargo = 'explosive';
  player.car.health -= 200;
  for (let i = 0; i < 5; i++) updateTrucker();
  return failsOf().length;
})()`);
ok(gunfire === 1, 'a 200 hp hit on explosive cargo fails the job exactly once');

console.log('6) leaving and foreign lorries');
const leaving = island(`(() => {
  resetTruckerTest(); boardFreshLorry(); trucker.waitCd = 1; updateTrucker();
  const loadPhase = trucker.phase; leaveTrucker();
  const afterLoad = { phase: trucker.phase, fails: failsOf().length };
  startHaul(); leaveTrucker();
  return { loadPhase, afterLoad, haulFails: failsOf().map(event => event.reason) };
})()`);
ok(leaving.loadPhase === 'load' && leaving.afterLoad.phase === 'idle' && leaving.afterLoad.fails === 0, 'leaving while loading goes idle without a job:fail');
ok(leaving.haulFails.join() === 'abandon', 'leaving while hauling fails the job with reason abandon');
const foreign = island(`(() => {
  resetTruckerTest();
  const lorry = makeLorry(makeParked(player.x, player.y, 0));
  cars.push(lorry); player.car = lorry; lorry.driver = 'player'; trucker.waitCd = 40;
  for (let i = 0; i < 60; i++) updateTrucker();
  return trucker.phase;
})()`);
ok(foreign === 'idle', 'a lorry without isFreight never offers freight');
ok(/c\.isFreight && !truckerActive\(\)\) trucker\.waitCd = 40/.test(readSource('ui/input.js')), 'only freight lorries arm the trucker job');

console.log('7) late delivery and level 8');
const late = island(`(() => {
  resetTruckerTest(); startHaul(); trucker.timer = 0;
  const gross = trucker.gross;
  driveTo(trucker.dest);
  const complete = jobEvents.find(event => event.type === 'job:complete');
  return { tip: complete.tip, pay: complete.pay, expected: Math.round(gross * 0.7), fails: failsOf().length };
})()`);
ok(late.tip === 0 && late.pay === late.expected && late.fails === 0, `a late delivery pays 70% without a bonus (${late.pay})`);
const explosiveAtEight = island(`(() => {
  resetTruckerTest(); trucker.deliveries = 7;
  let seed = 1;
  for (; seed < 100000; seed++) { jobRandom.reset(seed); if (jobRandom() >= 0.99) break; }
  jobRandom.reset(seed);
  boardFreshLorry(); trucker.waitCd = 1; updateTrucker();
  return trucker.cargo;
})()`);
ok(explosiveAtEight === 'explosive', 'level 8 with a 0.99 roll loads explosive cargo');
ok(typeof island('simStateHash()') === 'number', 'the sim hash folds the trucker job in');
ok(readSource('missions/trucker-job.js').includes('JOB_TRAVEL_PX_PER_FRAME.trucker)'), 'the haul timer reads the shared trucker pace');

console.log('8) save and maps without warehouses');
const city = worldContext('SAVE12');
city(fs.readFileSync(path.join(runtime.JS_DIR, 'core/save.js'), 'utf8'));
const saved = city(`(() => {
  trucker.deliveries = 5;
  const state = captureSave(); trucker.deliveries = 0; applySave(state);
  const restored = trucker.deliveries;
  resetJobLadder();
  return { stored: state.missions.trucker, restored, reset: trucker.deliveries };
})()`);
ok(saved.stored === 5 && saved.restored === 5, 'the save keeps the delivery count');
ok(saved.reset === 0, 'resetJobLadder zeroes the delivery count');
const bare = city(`(() => {
  bldgs.length = 0; resetTruckerTest();
  const count = parkFreightLorries();
  trucker.waitCd = 0; updateTrucker();
  const idleTarget = truckerTarget();
  boardFreshLorry(); trucker.waitCd = 1; updateTrucker();
  return { count, idleTarget, phase: trucker.phase, waitCd: trucker.waitCd };
})()`);
ok(bare.count === 0, 'a map without warehouses parks no freight lorry');
ok(bare.idleTarget === null && bare.phase === 'idle' && bare.waitCd === 60, 'without warehouses the job stays idle and retries later');

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
