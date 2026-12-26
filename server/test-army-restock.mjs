import vm from 'node:vm';
import runtime from './sim-runtime.js';
import stubs from '../js/sim/sim-stubs.js';

let pass = 0, fail = 0;
const ok = (cond, msg) => { if (cond) { pass++; console.log('  OK ', msg); } else { fail++; console.log('  XX FAIL:', msg); } };
const FULL_CITIES = ['PABC12', 'MABC12', 'GABC12', 'ISLAND'], COMPACT_CITY = 'PSHIFT';
const FAR_AWAY = 5000, IN_SIGHT = 500;

const HELPERS = `
var base = landmarks.find(lm => lm.type === 'army');
var standAt = distance => { MP = [{ x: base.cx + distance, y: base.cy, r: 8, downT: 0 }]; };
var pushOffSlot = (serviceType, slot, push) => {
  const car = cars.find(c => c.serviceType === serviceType && isOnArmySlot(c, slot));
  car.x += push.x; car.y += push.y;
  return car;
};
var isSlotTaken = slot => cars.some(car => isOnArmySlot(car, slot));
var isEverySlotTidy = (serviceType, slots) => slots.every(slot =>
  cars.filter(car => car.serviceType === serviceType && dist(car.x, car.y, slot.x, slot.y) < 1).length === 1);
var inBase = serviceType => armyVehiclesInBase(serviceType).length;
var lookAt = (spot, width, height) => {
  cameraActive = true; simViewW = width; simViewH = height;
  camBaseX = spot.x - 40; camBaseY = spot.y - 40;
};
var drivesOverSoldier = (byPlayer, sideways) => {
  const { x, y } = armyBridgePoint(base);
  const jeep = Object.assign(makeArmyCar(x, y), { role: 'armycar', angle: 0, speed: 3 });
  const soldier = makeSoldier(x, y + sideways);
  peds.length = 0; peds.push(soldier);
  runOver(jeep, byPlayer);
  return { ko: !!soldier.ko, movedAway: Math.abs(soldier.y - y) > Math.abs(sideways), movedAlong: soldier.x !== x };
};
`;

function openCity(code) {
  const context = stubs.makeSimStubs(code, 900, { setTimeout, clearTimeout, setInterval, clearInterval });
  vm.createContext(context);
  vm.runInContext(runtime.BUNDLE, context, { timeout: 60000 });
  vm.runInContext(HELPERS, context);
  return source => vm.runInContext(source, context);
}

function checkPushedVehicle(code, run, { serviceType, slots, count, push }) {
  run(`var pushed = pushOffSlot('${serviceType}', base.layout.${slots}[1], ${JSON.stringify(push)}); standAt(${IN_SIGHT}); restockArmyBase(base);`);
  ok(run(`cars.includes(pushed)`), `${code}: a ${serviceType} pushed by ${push.x}, ${push.y} stays where it is while a player is near`);
  run(`standAt(${FAR_AWAY}); restockArmyBase(base);`);
  ok(run(`!cars.includes(pushed) && isEverySlotTidy('${serviceType}', base.layout.${slots}) && inBase('${serviceType}') === ${count}`),
    `${code}: out of sight the pushed ${serviceType} goes back to a slot and the base holds ${count}`);
}

function checkStrayPlanning(code, run) {
  const fillBase = `cars.length = 0; MP = []; parkArmyVehicles(base); var tanks = base.layout.tankSlots, jeeps = base.layout.jeepSlots;`;
  run(`${fillBase} var tank = pushOffSlot('army', tanks[0], { x: 0, y: 0 }), jeep = pushOffSlot('armyjeep', jeeps[0], { x: 0, y: 0 });
       Object.assign(tank, { x: jeeps[0].x, y: jeeps[0].y }); Object.assign(jeep, { x: tanks[0].x, y: tanks[0].y });
       standAt(${FAR_AWAY}); restockArmyBase(base);`);
  ok(run(`isEverySlotTidy('army', tanks) && isEverySlotTidy('armyjeep', jeeps)`), `${code}: a tank and a jeep on each other's slot both go back`);

  run(`${fillBase} var inYard = pushOffSlot('armyjeep', jeeps[1], { x: 0, y: 0 }); Object.assign(inYard, { x: base.cx, y: base.cy });
       var blocking = pushOffSlot('armyjeep', jeeps[2], { x: 0, y: 30 }); var isReachable = spot => spot !== jeeps[1];
       removeStrayArmyVehicles(base, isReachable); parkArmyVehicles(base, isReachable);`);
  ok(run(`cars.includes(inYard) && !cars.includes(blocking) && inBase('armyjeep') === 4`), `${code}: only the stray that can be parked again is removed, and the base keeps 4 jeeps`);

  run(`${fillBase} var spotted = pushOffSlot('armyjeep', jeeps[3], { x: 0, y: 0 }); Object.assign(spotted, { x: base.cx, y: base.cy });
       var isHidden = spot => spot !== spotted; removeStrayArmyVehicles(base, isHidden);`);
  ok(run('cars.includes(spotted)'), `${code}: a stray in sight stays, even if its slot is out of sight`);

  run(`${fillBase} cars.splice(cars.findIndex(car => isOnArmySlot(car, tanks[0])), 1);
       MP = [{ x: tanks[0].x + 1500, y: tanks[0].y, r: 8, downT: 0 }];
       var normalView = [simViewW, simViewH]; simViewW = 4000; simViewH = 100; restockArmyBase(base);`);
  ok(run('!isSlotTaken(tanks[0])'), `${code}: on a wide screen no tank appears inside half the view`);
  run('[simViewW, simViewH] = normalView; restockArmyBase(base);');
  ok(run('isSlotTaken(tanks[0])'), `${code}: at the same distance on a normal screen the tank comes back`);
}

function checkCamera(code, run) {
  run(`standAt(${FAR_AWAY}); var emptied = base.layout.tankSlots[0]; cars.splice(cars.findIndex(c => isOnArmySlot(c, emptied)), 1);`);
  run('lookAt(emptied, 80, 80); restockArmyBase(base);');
  ok(run('!isSlotTaken(emptied)'), `${code}: no tank appears in the camera view, even with the player far away`);
  run(`var post = base.guardDuties.find(duty => duty.post); peds.splice(peds.findIndex(p => p.duty === post), 1);
       lookAt(guardStart(post), 80, 80); restockArmyBase(base);`);
  ok(run('!peds.some(p => p.duty === post)'), `${code}: no guard appears in the camera view`);
  run('cameraActive = false; restockArmyBase(base);');
  ok(run('isSlotTaken(emptied) && peds.some(p => p.duty === post)'), `${code}: outside the view the tank and the guard come back`);
}

for (const code of FULL_CITIES) {
  const run = openCity(code);
  for (const push of [{ x: 65, y: 0 }, { x: 30, y: 0 }, { x: 0, y: -70 }]) {
    checkPushedVehicle(code, run, { serviceType: 'army', slots: 'tankSlots', count: 3, push });
    checkPushedVehicle(code, run, { serviceType: 'armyjeep', slots: 'jeepSlots', count: 4, push });
  }
  checkStrayPlanning(code, run);
  checkCamera(code, run);
  for (const sideways of [-6, 6]) {
    const { ko, movedAway, movedAlong } = run(`drivesOverSoldier(false, ${sideways})`);
    ok(!ko && movedAway && !movedAlong, `${code}: a soldier ${sideways} px off the axis steps aside from an army jeep`);
  }
  ok(run(`drivesOverSoldier(true, 6)`).ko, `${code}: a stolen jeep still knocks a soldier down`);
}
ok(openCity(COMPACT_CITY)(`drivesOverSoldier(false, 6)`).ko, `${COMPACT_CITY}: the compact base keeps its old rule`);

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail || !pass ? 1 : 0);
