import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { isFreePoliceCar, needsPatrolCar, patrolCarGuideTarget } = require('../js/missions/patrol-car-guide.js');

let pass = 0, fail = 0;
const ok = (cond, msg) => { if (cond) { pass++; console.log('  OK ', msg); } else { fail++; console.log('  XX FAIL:', msg); } };

const policeCar = (x, y, driver = null) => ({ x, y, wasPolice: true, driver });
const civilianCar = (x, y) => ({ x, y, wasPolice: false, driver: null });
const policeStation = (x, y) => ({ type: 'police', door: { x, y } });
const hospital = (x, y) => ({ type: 'hospital', door: { x, y } });

console.log('1) when the guide is needed');
ok(needsPatrolCar(civilianCar(0, 0), true), 'patrol run in a civilian car needs a police car');
ok(!needsPatrolCar(policeCar(0, 0), true), 'patrol run in a police car does not');
ok(!needsPatrolCar(null, true), 'patrol run on foot does not');
ok(!needsPatrolCar(civilianCar(0, 0), false), 'outside a patrol run nothing is needed');

console.log('2) free police cars');
ok(isFreePoliceCar(policeCar(0, 0)), 'empty police car is free');
ok(isFreePoliceCar(policeCar(0, 0, 'net')), "police car with a 'net' driver is free");
ok(!isFreePoliceCar(policeCar(0, 0, 'player')), 'police car driven by the player is not free');
ok(!isFreePoliceCar(civilianCar(0, 0)), 'civilian car is not a police car');

console.log('3) target choice');
const nearPolice = policeCar(300, 0);
const target = patrolCarGuideTarget([civilianCar(10, 0), policeCar(900, 0), nearPolice, policeCar(50, 0, 'player')], [policeStation(100, 0)], 0, 0);
ok(target === nearPolice, 'nearest free police car wins over the station and over busy or civilian cars');
const stationDoor = patrolCarGuideTarget([civilianCar(10, 0)], [hospital(20, 0), policeStation(800, 0), policeStation(400, 0)], 0, 0);
ok(stationDoor && stationDoor.x === 400 && stationDoor.y === 0, 'no police car loaded: nearest police station door');
ok(patrolCarGuideTarget([], [hospital(20, 0)], 0, 0) === null, 'no police car and no station: no target');

console.log(`\n${pass} passed, ${fail} failed`);
if (fail) process.exit(1);
