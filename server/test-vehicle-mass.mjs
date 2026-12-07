import vm from 'node:vm';
import runtime from './sim-runtime.js';
import stubs from '../js/sim/sim-stubs.js';
const { BUNDLE } = runtime;
let pass = 0, fail = 0;
const ok = (cond, msg) => { if (cond) { pass++; console.log('  OK ', msg); } else { fail++; console.log('  XX FAIL:', msg); } };

const context = vm.createContext(stubs.makeSimStubs('PMASS01', 900, { setTimeout, clearTimeout, setInterval, clearInterval }));
vm.runInContext(BUNDLE, context, { timeout: 5000 });
const run = expr => vm.runInContext(expr, context);

console.log('# steering slows down with mass');
const steerOf = factory => run(`vehicleSteerRate(${factory})`);
const saloonSteer = run(`vehicleSteerRate({ mass: 1.15 })`);
const lorrySteer = steerOf(`makeLorry(makeCar(0, 0, 'traffic'))`);
const busSteer = steerOf(`makeBus(makeCar(0, 0, 'traffic'))`);
ok(lorrySteer < saloonSteer * 0.65, `lorry turns much slower than a saloon (${lorrySteer.toFixed(4)} vs ${saloonSteer.toFixed(4)})`);
ok(busSteer <= lorrySteer, `bus turns no faster than the lorry (${busSteer.toFixed(4)})`);
ok(run(`vehicleSteerRate({ mass: 0.85 })`) > run(`vehicleSteerRate({ mass: 1.45 })`), 'a light saloon turns quicker than a heavy one');
ok(steerOf(`makeMoto(makeCar(0, 0, 'traffic'))`) === 0.075, 'bikes keep their nimble steering');
ok(steerOf(`makeServiceCar('army', { x: 0, y: 0, angle: 0 })`) === 0.045, 'tanks keep their track steering');
ok(run(`gearShiftFrames({ mass: 1 })`) === 11 && run(`gearShiftFrames({ mass: 12 })`) === 25, 'gear shift time grows with mass up to a cap');

console.log('# impacts exchange momentum by mass');
const ram = (attacker, target) => run(`(() => {
  const attacker = ${attacker}, target = ${target};
  attacker.x = 0; attacker.y = 0; attacker.angle = 0; attacker.speed = 6; attacker.kvx = 0; attacker.kvy = 0;
  attacker.role = 'stolen'; attacker.driver = null; attacker.edge = null;
  target.x = (attacker.w + target.w) / 2 - 4; target.y = 0; target.angle = 0; target.speed = 0; target.kvx = 0; target.kvy = 0;
  target.mass = 1.15;
  cars.length = 0; cars.push(attacker, target); resolveCarCollisions();
  return { attackerSpeed: attacker.speed, targetPush: target.kvx };
})()`);
const lorryRam = ram(`makeLorry(makeCar(0, 0, 'traffic'))`, `makeParked(0, 0, 0)`);
ok(lorryRam.attackerSpeed > 6 * 0.7, `the lorry keeps most of its speed (${lorryRam.attackerSpeed.toFixed(2)})`);
ok(lorryRam.targetPush > 6, `the saloon is thrown forward (${lorryRam.targetPush.toFixed(2)})`);
const saloonRam = ram(`Object.assign(makeCar(0, 0, 'traffic'), { mass: 1.15 })`, `makeParked(0, 0, 0)`);
ok(lorryRam.targetPush > saloonRam.targetPush * 1.4, `a lorry shoves harder than a saloon (${saloonRam.targetPush.toFixed(2)})`);
const intoLorry = run(`(() => {
  const saloon = Object.assign(makeCar(0, 0, 'traffic'), { mass: 1.15 }), lorry = makeLorry(makeParked(0, 0, 0));
  saloon.x = 0; saloon.y = 0; saloon.angle = 0; saloon.speed = 6; saloon.kvx = 0; saloon.kvy = 0;
  saloon.role = 'stolen'; saloon.driver = null; saloon.edge = null;
  lorry.x = (saloon.w + lorry.w) / 2 - 4; lorry.y = 0; lorry.angle = 0; lorry.speed = 0; lorry.kvx = 0; lorry.kvy = 0;
  cars.length = 0; cars.push(saloon, lorry); resolveCarCollisions();
  return { saloonSpeed: saloon.speed, lorryPush: lorry.kvx };
})()`);
ok(intoLorry.saloonSpeed < 0 && intoLorry.lorryPush < 2.5, `a saloon bounces off a lorry (${intoLorry.saloonSpeed.toFixed(2)}, lorry ${intoLorry.lorryPush.toFixed(2)})`);

console.log('# rail-bound traffic is pushed back, not stopped dead');
const headOn = run(`(() => {
  const car = makeCar(0, 0, 'traffic');
  car.edge = 0; car.angle = 0; car.speed = 2; car.kvx = 0; car.kvy = 0;
  applyImpulse(car, -5, 0);
  return { speed: car.speed, kvx: car.kvx };
})()`);
ok(headOn.speed === 0 && Math.abs(headOn.kvx + 3) < 1e-9, `the reverse part of the impulse becomes knockback (speed ${headOn.speed}, kvx ${headOn.kvx})`);

console.log(`\n${pass} OK, ${fail} FAIL`);
process.exit(fail ? 1 : 0);
