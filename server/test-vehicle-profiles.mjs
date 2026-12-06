import vm from 'node:vm';
import { createRequire } from 'node:module';
import runtime from './sim-runtime.js';
import stubs from '../js/sim/sim-stubs.js';

const require = createRequire(import.meta.url);
const { loadPureScript, PURE_FILES } = require('./pure-scripts.js');
const { BUNDLE } = runtime;
let pass = 0, fail = 0;
const ok = (cond, msg) => { if (cond) { pass++; console.log('  OK ', msg); } else { fail++; console.log('  XX FAIL:', msg); } };

const context = vm.createContext(stubs.makeSimStubs('PPROF01', 900, { setTimeout, clearTimeout, setInterval, clearInterval }));
vm.runInContext(BUNDLE, context, { timeout: 5000 });
const run = expr => vm.runInContext(expr, context);
const SPEED_BOOST = 1.35;
const sample = (factory, count = 40) => run(`Array.from({ length: ${count} }, () => { const c = ${factory}; return { mass: c.mass, accel: c.accel, top: c.top, maxSpeed: c.maxSpeed, gears: c.gears }; })`);
const maxOf = (cars, field) => Math.max(...cars.map(car => car[field]));
const minOf = (cars, field) => Math.min(...cars.map(car => car[field]));

console.log('# top speed at least 1.35x the old one');
const OLD_TOP = {
  saloon: [4.1, 5.7, `makeCar(0, 0, 'traffic')`],
  taxi: [4.1, 5.7, `makeTaxi(makeCar(0, 0, 'traffic'))`],
  moto: [5.8, 6.4, `makeMoto(makeCar(0, 0, 'traffic'))`],
  spider: [7.5, 7.5, `makeSpider(makeCar(0, 0, 'traffic'))`],
  bus: [4.2, 4.2, `makeBus(makeCar(0, 0, 'traffic'))`],
  lorry: [4.5, 4.5, `makeLorry(makeCar(0, 0, 'traffic'))`],
  police: [5.8, 5.8, `makeCar(0, 0, 'police')`],
  ambulance: [5.5, 5.5, `makeServiceCar('hospital', { x: 0, y: 0, angle: 0 })`],
  fire: [4.2, 4.2, `makeServiceCar('fire', { x: 0, y: 0, angle: 0 })`],
  armored: [4.4, 4.4, `makeServiceCar('bank', { x: 0, y: 0, angle: 0 })`],
  market: [4.6, 4.6, `makeServiceCar('market', { x: 0, y: 0, angle: 0 })`],
  gunshop: [4.8, 4.8, `makeServiceCar('gunshop', { x: 0, y: 0, angle: 0 })`],
  tank: [3.0, 3.0, `makeServiceCar('army', { x: 0, y: 0, angle: 0 })`],
  armyjeep: [5.2, 5.2, `makeArmyCar(0, 0)`],
};
const samples = {};
for (const [kind, [oldMin, oldMax, factory]] of Object.entries(OLD_TOP)) {
  samples[kind] = sample(factory);
  const lowest = minOf(samples[kind], 'top'), highest = maxOf(samples[kind], 'top');
  ok(lowest >= oldMin * SPEED_BOOST - 0.1 && highest >= oldMax * SPEED_BOOST - 0.1, `${kind}: top ${lowest.toFixed(2)}-${highest.toFixed(2)} vs old ${oldMin}-${oldMax}`);
}
ok(minOf(samples.taxi, 'top') > (minOf(samples.saloon, 'top') + maxOf(samples.saloon, 'top')) / 2, 'taxi is quicker than an average saloon');
ok(run('RACE_CAR.top') === 6.2, 'race car top speed untouched');

console.log('# variety by type');
const averageMass = kind => samples[kind].reduce((sum, car) => sum + car.mass, 0) / samples[kind].length;
const massOrder = ['moto', 'spider', 'saloon', 'police', 'ambulance', 'market', 'armyjeep', 'armored', 'fire', 'lorry', 'bus', 'tank'];
ok(massOrder.every((kind, index) => index === 0 || averageMass(massOrder[index - 1]) <= averageMass(kind)), `mass grows from bike to tank (${massOrder.map(kind => averageMass(kind).toFixed(2)).join(' ')})`);
ok(new Set(Object.keys(OLD_TOP).map(kind => maxOf(samples[kind], 'top'))).size >= 12, 'types have their own top speed');
const saloons = sample(`makeCar(0, 0, 'traffic')`, 80);
const heaviest = saloons.reduce((best, car) => car.mass > best.mass ? car : best), lightest = saloons.reduce((best, car) => car.mass < best.mass ? car : best);
ok(heaviest.mass - lightest.mass > 0.4, `saloons vary in mass (${lightest.mass.toFixed(2)}-${heaviest.mass.toFixed(2)})`);
ok(heaviest.top < lightest.top && heaviest.accel < lightest.accel && heaviest.maxSpeed < lightest.maxSpeed, 'a heavier saloon is slower and pulls away more slowly');

console.log('# AI cruise speeds');
ok(minOf(samples.saloon, 'maxSpeed') >= 2.4 && maxOf(samples.saloon, 'maxSpeed') <= 3.4, 'saloon AI cruises at 2.4-3.4, below its top speed');
ok(minOf(samples.police, 'maxSpeed') === 5.1 && minOf(samples.armyjeep, 'maxSpeed') === 4.8, 'chasing AIs speed up with the player cars');
ok(run(`dressGetawayCar(makeCar(0, 0, 'traffic'), { fireCdMin: 40, fireCdMax: 70 }, false).maxSpeed`) === 4.8, 'getaway taxi keeps the getaway speed, not the taxi cruise');

console.log('# shift validator travel cap');
ok(PURE_FILES.includes('world/vehicle-profiles.js'), 'vehicle-profiles.js staged as a pure file');
const { FASTEST_VEHICLE_TOP } = loadPureScript('world/vehicle-profiles.js', ['FASTEST_VEHICLE_TOP']);
ok(FASTEST_VEHICLE_TOP === Math.max(...Object.values(samples).map(cars => maxOf(cars, 'top'))), `fastest top speed ${FASTEST_VEHICLE_TOP} matches the fastest vehicle`);

console.log(`\n${pass} OK, ${fail} FAIL`);
process.exit(fail ? 1 : 0);
