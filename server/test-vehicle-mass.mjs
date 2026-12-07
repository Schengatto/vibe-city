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

console.log('# a lorry ramming a traffic taxi derails it, the taxi slides off and returns to its lane');
const derail = run(`(() => {
  let edgeIndex = 0;
  edges.forEach((edge, index) => { if (edge.len > edges[edgeIndex].len) edgeIndex = index; });
  const taxi = makeTaxi(makeCar(0, 0, 'traffic'));
  taxi.edge = edgeIndex; taxi.t = 0.4; taxi.ed = 1; taxi.speed = 1; railPlace(taxi);
  const lorry = makeLorry(makeCar(0, 0, 'traffic'));
  lorry.role = 'stolen'; lorry.driver = null; lorry.edge = null; lorry.angle = taxi.angle; lorry.speed = 6;
  const gap = (taxi.w + lorry.w) / 2 - 4;
  lorry.x = taxi.x - taxi.dir.x * gap; lorry.y = taxi.y - taxi.dir.y * gap;
  cars.length = 0; cars.push(lorry, taxi); resolveCarCollisions();
  const hitState = { derailT: taxi.derailT, speed: taxi.speed, push: Math.hypot(taxi.kvx, taxi.kvy), lorrySpeed: lorry.speed };
  cars.length = 0; cars.push(taxi);
  for (let frame = 0; frame < 25; frame++) updateCar(taxi);
  const slide = Math.hypot(taxi.kox, taxi.koy);
  for (let frame = 0; frame < 260; frame++) updateCar(taxi);
  return { ...hitState, slide, settled: Math.hypot(taxi.kox, taxi.koy), koa: taxi.koa, derailEnd: taxi.derailT };
})()`);
ok(derail.derailT > 0 && derail.speed === 0, `the taxi leaves its lane (derailT ${derail.derailT})`);
ok(derail.push > 5, `the taxi is thrown forward (${derail.push.toFixed(2)})`);
ok(derail.lorrySpeed > 6 * 0.7, `the lorry keeps most of its speed (${derail.lorrySpeed.toFixed(2)})`);
ok(derail.slide > 20, `the taxi slides away instead of springing back (${derail.slide.toFixed(1)} px)`);
ok(derail.derailEnd === 0 && derail.settled < 2 && Math.abs(derail.koa) < 0.01, `the taxi glides back to its lane (${derail.settled.toFixed(2)} px)`);

console.log('# an off-centre hit spins the light vehicle, not the heavy one');
const spin = run(`(() => {
  const saloon = makeParked(0, 0, 0); saloon.mass = 1.15;
  const lorry = makeLorry(makeCar(0, 0, 'traffic'));
  lorry.role = 'stolen'; lorry.driver = null; lorry.edge = null; lorry.angle = Math.PI / 2; lorry.speed = 6;
  lorry.x = 15; lorry.y = -(saloon.h / 2 + lorry.w / 2) + 4;
  cars.length = 0; cars.push(lorry, saloon); resolveCarCollisions();
  return { saloonYaw: saloon.yaw, lorryYaw: lorry.yaw || 0 };
})()`);
ok(Math.abs(spin.saloonYaw) > 0.05, `the saloon spins (${spin.saloonYaw.toFixed(3)} rad/frame)`);
ok(Math.abs(spin.saloonYaw) > Math.abs(spin.lorryYaw) * 5, `the lorry barely turns (${spin.lorryYaw.toFixed(4)} rad/frame)`);

console.log('# a driven bike hit head-on keeps the impulse beyond its reverse speed as knockback');
const headOnBike = run(`(() => {
  const bike = makeMoto(makeCar(0, 0, 'traffic'));
  bike.role = 'player'; bike.driver = null; bike.edge = null; bike.angle = 0; bike.speed = 5;
  const lorry = makeLorry(makeCar(0, 0, 'traffic'));
  lorry.role = 'stolen'; lorry.driver = null; lorry.edge = null; lorry.angle = Math.PI; lorry.speed = 5;
  bike.x = 0; bike.y = 0; lorry.x = (bike.w + lorry.w) / 2 - 4; lorry.y = 0;
  cars.length = 0; cars.push(bike, lorry); resolveCarCollisions();
  return { speed: bike.speed, reverseCap: -bike.top * 0.45, kvx: bike.kvx };
})()`);
ok(headOnBike.speed >= headOnBike.reverseCap - 1e-9, `bike speed stays in its reverse range (${headOnBike.speed.toFixed(2)})`);
ok(headOnBike.kvx < -2, `the rest of the hit throws the bike back (${headOnBike.kvx.toFixed(2)})`);

console.log('# remote vehicles and damage use their profile mass');
ok(run(`nominalVehicleMass({ livery: 'bus' })`) === 7, 'a remote bus weighs as a bus');
ok(run(`nominalVehicleMass({ isBike: true })`) === 0.55, 'a remote bike weighs as a bike');
ok(run(`nominalVehicleMass({})`) === 1.15, 'an unknown remote car weighs as an average saloon');
ok(run(`remoteContactMass({ isBike: true })`) === 0.55, 'a remote rider car is pushed by its owner: no extra mass');
ok(run(`remoteContactMass({ role: 'parked', mass: 1 })`) === 8, 'a remote parked car nobody pushes stays quasi-immovable');
ok(run(`vehicleImpactSeverity({ mass: 0.55 }, { mass: 6 })`) === 2, 'a bike hit by a lorry takes double damage');
ok(run(`vehicleImpactSeverity({ mass: 6 }, { mass: 0.55 })`) === 0.5, 'a lorry hit by a bike takes half damage');

console.log(`\n${pass} OK, ${fail} FAIL`);
process.exit(fail ? 1 : 0);
