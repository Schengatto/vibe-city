import vm from 'node:vm';
import runtime from './sim-runtime.js';
import stubs from '../js/sim/sim-stubs.js';
const { BUNDLE } = runtime;
let pass = 0, fail = 0;
const ok = (cond, msg) => { if (cond) { pass++; console.log('  OK ', msg); } else { fail++; console.log('  XX FAIL:', msg); } };

const context = vm.createContext(stubs.makeSimStubs('PSHOVE1', 900, { setTimeout, clearTimeout, setInterval, clearInterval }));
vm.runInContext(BUNDLE, context, { timeout: 5000 });
const run = expr => vm.runInContext(expr, context);

const OVERLAP = 6;
const openSpot = run(`(() => {
  for (let y = 200; y < 4000; y += 40) for (let x = 200; x < 4000; x += 40) {
    let clear = true;
    for (let dx = -120; dx <= 120 && clear; dx += 20) clear = !boxHits(x + dx, y, 14, 14);
    if (clear) return { x, y };
  }
  return null;
})()`);
ok(openSpot !== null, 'an obstacle-free spot exists for the overlap scenario');
const separate = (left, right, leftSpeed = 0) => run(`(() => {
  const left = ${left}, right = ${right};
  for (const car of [left, right]) { car.y = ${openSpot.y}; car.angle = 0; car.speed = 0; car.kvx = 0; car.kvy = 0; }
  left.x = ${openSpot.x}; left.speed = ${leftSpeed};
  right.x = left.x + (left.w + right.w) / 2 - ${OVERLAP};
  const leftStart = left.x, rightStart = right.x;
  cars.length = 0; cars.push(left, right); resolveCarCollisions();
  return { leftMoved: Math.abs(left.x - leftStart), rightMoved: Math.abs(right.x - rightStart) };
})()`);
const loose = factory => `Object.assign(${factory}, { role: 'stolen', driver: null, edge: null })`;

console.log('# the lighter vehicle is pushed out of an overlap more than the heavier one');
const lorryAndSaloon = separate(loose(`makeLorry(makeCar(0, 0, 'traffic'))`), loose(`Object.assign(makeCar(0, 0, 'traffic'), { mass: 1.15 })`));
ok(lorryAndSaloon.rightMoved > lorryAndSaloon.leftMoved * 2, `the saloon moves more than the lorry (saloon ${lorryAndSaloon.rightMoved.toFixed(2)}, lorry ${lorryAndSaloon.leftMoved.toFixed(2)})`);
ok(Math.abs(lorryAndSaloon.leftMoved + lorryAndSaloon.rightMoved - OVERLAP) < 0.5, 'the whole overlap is resolved');
const saloonAndLorry = separate(loose(`Object.assign(makeCar(0, 0, 'traffic'), { mass: 1.15 })`), loose(`makeLorry(makeCar(0, 0, 'traffic'))`));
ok(saloonAndLorry.leftMoved > saloonAndLorry.rightMoved * 2, `the order of the pair does not matter (saloon ${saloonAndLorry.leftMoved.toFixed(2)}, lorry ${saloonAndLorry.rightMoved.toFixed(2)})`);

console.log('# a parked car yields less than a moving one');
const movingIntoParked = separate(loose(`Object.assign(makeCar(0, 0, 'traffic'), { mass: 1.15 })`), `Object.assign(makeParked(0, 0, 0), { mass: 1.15 })`, 3);
ok(movingIntoParked.rightMoved < movingIntoParked.leftMoved, `the parked car moves less (parked ${movingIntoParked.rightMoved.toFixed(2)}, moving ${movingIntoParked.leftMoved.toFixed(2)})`);

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
