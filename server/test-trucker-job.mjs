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

console.log('2b) free play only and restocking');
const nonFreePlay = worldContext('PABC12');
const outside = nonFreePlay(`(() => {
  const seeded = cars.filter(car => car.isFreight).length;
  const parkedAgain = parkFreightLorries();
  player.x = 0; player.y = 0; restockFreightLorries();
  return { seeded, parkedAgain, after: cars.filter(car => car.isFreight).length };
})()`);
ok(outside.seeded === 0 && outside.parkedAgain === 0 && outside.after === 0, 'worlds outside single-player free play never get freight lorries');
const restockProbe = `(() => {
  MP = null;
  const freight = () => cars.filter(car => car.isFreight);
  const before = freight().length;
  for (const lorry of freight()) cars.splice(cars.indexOf(lorry), 1);
  const door = buildingDoor(freightDepotWarehouses()[0]);
  player.x = door.x; player.y = door.y; restockFreightLorries();
  const nearPlayer = freight().filter(lorry => dist(lorry.x, lorry.y, door.x, door.y) < 350).length;
  player.x = 0; player.y = 0; restockFreightLorries();
  const restocked = freight().length;
  restockFreightLorries();
  const stable = freight().length;
  return { before, nearPlayer, restocked, stable, spots: freight().map(lorry => Math.round(lorry.x) + ':' + Math.round(lorry.y)).join() };
})()`;
const restock = worldContext('ISLAND')(restockProbe);
ok(restock.nearPlayer === 0, 'no lorry is restocked in front of the player');
ok(restock.restocked >= 1 && restock.restocked <= 4 && restock.restocked === restock.before, `destroyed lorries are replaced at the depots (${restock.before} -> ${restock.restocked})`);
ok(restock.stable === restock.restocked, 'a full fleet is left alone');
ok(worldContext('ISLAND')(restockProbe).spots === restock.spots, 'restocking is deterministic for the same world');
ok(/frame % FREIGHT_RESTOCK_EVERY_FRAMES === 0\) restockFreightLorries\(\)/.test(readSource('gameplay/gameplay-population.js')), 'population management restocks the lorries on a timer');

console.log('2c) impact hooks');
const drivingSource = readSource('gameplay/gameplay-driving.js');
ok(drivingSource.indexOf('truckerCargoImpact(c, Math.abs(c.speed))') > 0 && drivingSource.indexOf('truckerCargoImpact(c, Math.abs(c.speed))') < drivingSource.indexOf('if (player.car !== c) return;'), 'the wall impact reaches the cargo before the on-foot early return');
ok(/if \(player\.car === a \|\| player\.car === b\) truckerCargoImpact\(player\.car, imp\)/.test(readSource('gameplay/gameplay-car-collisions.js')), 'car-to-car crashes reach the cargo');
const wallBlast = island(`(() => {
  resetTruckerTest(); startHaul(); trucker.cargo = 'explosive'; trucker.integrity = 1;
  const lorry = player.car;
  truckerCargoImpact(lorry, 10);
  return { exploded: !!lorry.exploded, removed: !cars.includes(lorry), phase: trucker.phase };
})()`);
ok(wallBlast.exploded && wallBlast.removed && wallBlast.phase === 'idle', 'an explosive blow-up on impact destroys the lorry and ends the job');

console.log('3) delivery');
const delivered = island(`(() => {
  resetTruckerTest(); startHaul();
  const cashBefore = cash, expected = freightPayout(trucker.gross, true, 100).total, gross = trucker.gross;
  driveTo(trucker.dest);
  const complete = jobEvents.find(event => event.type === 'job:complete');
  return { gained: cash - cashBefore, expected, gross, completeGross: complete && complete.gross, tip: complete && complete.tip, pay: complete && complete.pay, deliveries: trucker.deliveries, phase: trucker.phase, target: truckerTarget() };
})()`);
ok(delivered.tip > 0 && delivered.pay === delivered.expected, `on-time delivery pays ${delivered.pay} with a bonus of ${delivered.tip}`);
ok(delivered.gross > 0 && delivered.completeGross === delivered.gross, 'job:complete carries the gross pay fixed at load time');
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
  const hit = damage => {
    resetTruckerTest(); startHaul(); trucker.cargo = 'explosive';
    player.car.health -= damage;
    const healthAfterHit = player.car.health;
    for (let i = 0; i < 5; i++) updateTrucker();
    return { healthAfterHit, reasons: failsOf().map(event => event.reason) };
  };
  return { wreck: hit(200), survivor: hit(90) };
})()`);
ok(gunfire.wreck.healthAfterHit <= 0 && gunfire.wreck.reasons.join() === 'vehicle', 'a hit that wrecks the lorry fails the haul once with reason vehicle');
ok(gunfire.survivor.healthAfterHit > 0 && gunfire.survivor.reasons.join() === 'lost', 'a hit that leaves the lorry alive but cracks explosive cargo fails once with reason lost');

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
const downed = island(`(() => {
  resetTruckerTest(); startHaul();
  const messages = []; const realToast = toast; toast = message => messages.push(message);
  cancelTrucker(null, 'down');
  toast = realToast;
  return { phase: trucker.phase, reasons: failsOf().map(event => event.reason), messages };
})()`);
ok(downed.phase === 'idle' && downed.reasons.join() === 'down' && downed.messages.length === 0, 'going down mid-haul fails the job with reason down and no wrecked toast');
ok(readSource('gameplay/gameplay-down.js').includes("cancelTrucker(null, 'down');"), 'startDown cancels the trucker job');
const foreign = island(`(() => {
  resetTruckerTest();
  const lorry = makeLorry(makeParked(player.x, player.y, 0));
  cars.push(lorry); player.car = lorry; lorry.driver = 'player'; trucker.waitCd = 40;
  for (let i = 0; i < 60; i++) updateTrucker();
  return trucker.phase;
})()`);
ok(foreign === 'idle', 'a lorry without isFreight never offers freight');
ok(/c\.isFreight && !truckerActive\(\)\) trucker\.waitCd = callDelay/.test(readSource('ui/input.js')), 'only freight lorries arm the trucker job');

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

console.log('9) trucker shift ladder, window and cargo loss');
ok(island('typeof isShiftRun') === 'undefined' && island('(resetTruckerTest(), trucker.deliveries = 2, truckerLevel())') === island('jobLevel(2)'), 'without shift.js (sim worker) the free-play level is used');
const shift = worldContext('PSHIFT');
shift(`globalThis.runConfig = null; globalThis.isShiftRun = () => !!runConfig && runConfig.mode === 'shift';`);
const ladder = shift(`(() => {
  runConfig = { mode: 'shift', job: 'trucker' };
  resetTruckerTest(); trucker.deliveries = 2;
  const level = truckerLevel(), shiftWindow = truckerDistanceWindow();
  startHaul();
  const distance = trucker.dest ? dist(trucker.bay.x, trucker.bay.y, trucker.dest.x, trucker.dest.y) : -1;
  runConfig = { mode: 'shift', job: 'taxi' };
  const taxiRunLevel = truckerLevel();
  runConfig = null;
  return { level, shiftWindow, distance, phase: trucker.phase, taxiRunLevel, freeLevel: truckerLevel(), freeWindow: truckerDistanceWindow(),
    expectedFreeWindow: freightDistanceWindow(jobLevel(2)), freeLevelExpected: jobLevel(2) };
})()`);
ok(ladder.level === 5 && ladder.shiftWindow.minPx === 2500 && ladder.shiftWindow.maxPx === 4600, `a trucker shift run after 2 deliveries is level 5 with the shift window (${ladder.level}, ${ladder.shiftWindow.minPx}-${ladder.shiftWindow.maxPx})`);
ok(ladder.phase === 'haul' && ladder.distance >= 1200 && ladder.distance <= 4600, `the shift destination lies within 1200-4600 px (${Math.round(ladder.distance)})`);
ok(ladder.taxiRunLevel === ladder.freeLevelExpected, 'another shift job leaves the trucker on the free-play ladder');
ok(ladder.freeLevel === ladder.freeLevelExpected && ladder.freeWindow.minPx === ladder.expectedFreeWindow.minPx && ladder.freeWindow.maxPx === ladder.expectedFreeWindow.maxPx, 'outside a run the free-play level and window are used');
shift(readSource('runs/combo.js'));
shift(readSource('runs/combo-run.js'));
const fragileLoss = shift(`(() => {
  runConfig = { mode: 'shift', job: 'trucker' }; globalThis.runState = { job: 'trucker' };
  gameEvents.emit('run:start', {});
  comboRun = { ...comboRun, streak: 2, multiplier: 2, best: 2 };
  const comboBreaks = []; gameEvents.on('combo:break', payload => comboBreaks.push(payload));
  resetTruckerTest(); startHaul();
  const lorry = player.car;
  trucker.cargo = 'fragile';
  loseTruckerCargo(lorry);
  const comboAfter = { ...comboRun };
  gameEvents.emit('run:end', {});
  runConfig = null;
  return { fails: failsOf().map(event => event.reason), waitCd: trucker.waitCd, phase: trucker.phase, sameLorry: player.car === lorry && !lorry.exploded && lorry.health > 0,
    comboBreaks, comboAfter };
})()`);
ok(fragileLoss.fails.join() === 'lost' && fragileLoss.phase === 'idle', 'losing fragile cargo in a shift fails the job with reason lost');
ok(fragileLoss.comboBreaks.some(broke => broke.reason === 'fail' && broke.multiplier === 2) && fragileLoss.comboAfter.multiplier === 1 && fragileLoss.comboAfter.streak === 0,
  'losing fragile cargo breaks an x2 combo back to x1');
ok(fragileLoss.waitCd === 120 && fragileLoss.sameLorry, 'the same lorry gets the next order after 120 frames');
const orderToast = shift(`(() => {
  runConfig = { mode: 'shift', job: 'trucker' };
  resetTruckerTest(); trucker.deliveries = 1;
  const messages = []; const realToast = toast; toast = message => messages.push(message);
  boardFreshLorry(); trucker.waitCd = 1; updateTrucker();
  toast = realToast; runConfig = null;
  return { first: messages[0], expected: t('trucker.load') + jobLevelLineAt('trucker', freightShiftLevel(1)), freeLevelLine: jobLevelLine('trucker', 1) };
})()`);
ok(orderToast.first === orderToast.expected && orderToast.first.includes('Level 3') && orderToast.freeLevelLine.includes('Level 2'), `the order toast of a trucker shift run shows the shift level 3, not the free-play level 2 (${orderToast.first})`);

console.log('10) reproducible order and loading bay in the log');
const shiftTruckerContext = () => {
  const context = worldContext('PSHIFT');
  context(`globalThis.runConfig = { mode: 'shift', job: 'trucker' }; globalThis.isShiftRun = () => !!runConfig && runConfig.mode === 'shift';`);
  return context;
};
const sameOrder = shiftTruckerContext()(`(() => {
  resetTruckerTest(); trucker.deliveries = 3;
  const expected = truckerShiftOrder(3), seen = [];
  const offerAgain = () => { boardFreshLorry(); trucker.waitCd = 1; updateTrucker(); seen.push({ cargo: trucker.cargo, urgent: trucker.urgent, phase: trucker.phase }); };
  offerAgain();
  loadTruckerCargo(player.car); cancelTrucker('trucker.destroyed', 'lost');
  offerAgain();
  dropTruckerVehicle();
  offerAgain();
  return { expected, seen };
})()`);
ok(sameOrder.seen.length === 3 && sameOrder.seen.every(seen => seen.phase === 'load' && seen.cargo === sameOrder.expected.cargo && seen.urgent === sameOrder.expected.urgent), 'the same completed deliveries offer the same order after a lost and after a dropped order');
const orderPurity = island(`(() => {
  const first = truckerShiftOrder(4), second = truckerShiftOrder(4), other = truckerShiftOrder(5);
  boardFreshLorry(); const bay = nearestWarehouseDoor(player.car.x, player.car.y);
  const destination = truckerShiftDestination(bay, 4), again = truckerShiftDestination(bay, 4);
  return { stable: JSON.stringify(first) === JSON.stringify(second), differs: JSON.stringify(first) !== JSON.stringify(other),
    destinationStable: !!destination && destination.x === again.x && destination.y === again.y, isShiftRun: typeof isShiftRun };
})()`);
ok(orderPurity.stable && orderPurity.differs && orderPurity.destinationStable && orderPurity.isShiftRun === 'undefined', 'the shift order and destination are pure functions of the deliveries and run without shift.js');
const freeDraws = worldContext('ISLAND')(`(() => {
  resetTruckerTest(); trucker.deliveries = 5; startHaul();
  return { next: jobRandom(), cargo: trucker.cargo, urgent: trucker.urgent, destination: trucker.dest, bay: trucker.bay, phase: trucker.phase };
})()`);
const freeReference = worldContext('ISLAND')(`(() => {
  resetTruckerTest(); trucker.deliveries = 5; boardFreshLorry();
  const level = jobLevel(5), cargoRoll = jobRandom(), urgentRoll = jobRandom(), destinationRoll = jobRandom();
  const bay = nearestWarehouseDoor(player.car.x, player.car.y);
  const destination = pickTruckerDestination(bay, freightDistanceWindow(level), () => destinationRoll);
  return { next: jobRandom(), cargo: pickFreightCargo(level, cargoRoll), urgent: urgentRoll < freightUrgentChance(level), destination, bay };
})()`);
ok(freeDraws.phase === 'haul' && freeDraws.next === freeReference.next, 'free play consumes exactly 3 jobRandom draws per loaded order');
ok(freeDraws.cargo === freeReference.cargo && freeDraws.urgent === freeReference.urgent && freeDraws.destination.x === freeReference.destination.x && freeDraws.destination.y === freeReference.destination.y,
  'free play picks cargo, urgency and destination from the three draws in the old order');
const shiftDraws = shiftTruckerContext()(`(() => {
  resetTruckerTest(); trucker.deliveries = 2; startHaul();
  const start = jobEvents.find(event => event.type === 'job:start');
  return { next: jobRandom(), phase: trucker.phase, start, bay: trucker.bay };
})()`);
const shiftReference = shiftTruckerContext()(`(() => { resetTruckerTest(); boardFreshLorry(); return { next: jobRandom() }; })()`);
ok(shiftDraws.phase === 'haul' && shiftDraws.next === shiftReference.next, 'a shift order consumes no jobRandom draw');
ok(shiftDraws.start.bayX === shiftDraws.bay.x && shiftDraws.start.bayY === shiftDraws.bay.y, 'job:start carries the loading bay');

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
