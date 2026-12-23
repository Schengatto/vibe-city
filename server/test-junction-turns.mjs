import vm from 'node:vm';
import runtime from './sim-runtime.js';
import stubs from '../js/sim/sim-stubs.js';
import { readSource } from './render-test-kit.mjs';
const { BUNDLE } = runtime;

let pass = 0, fail = 0;
const ok = (cond, msg) => { if (cond) { pass++; console.log('  OK ', msg); } else { fail++; console.log('  XX FAIL:', msg); } };

const MAX_SIDE_JUMP = 3;
const MAX_HEADING_STEP = 0.2;
const TRAFFIC_FRAMES = 3600;

function loadCity(code) {
  const context = vm.createContext(stubs.makeSimStubs(code, 900, { setTimeout, clearTimeout, setInterval, clearInterval }));
  vm.runInContext(BUNDLE, context, { timeout: 10000 });
  vm.runInContext(`
    var watchStep = (car, step) => {
      const before = { x: car.x, y: car.y, angle: car.angle, edge: car.edge, ed: car.ed };
      step();
      return {
        excess: Math.hypot(car.x - before.x, car.y - before.y) - car.speed,
        heading: Math.abs(angDiff(before.angle, car.angle)),
        crossed: car.edge !== before.edge || car.ed !== before.ed,
      };
    };
    var driveThrough = (edgeIndex, direction, exit, speed) => {
      const car = makeTrafficCar(edgeIndex, direction, direction > 0 ? 0 : 1);
      car.t = direction > 0 ? 1 - Math.min(1, 120 / edges[edgeIndex].len) : Math.min(1, 120 / edges[edgeIndex].len);
      railPlace(car); car.speed = speed;
      const worst = { excess: 0, heading: 0, crossed: 0 };
      for (let step = 0; step < 400 && !(worst.crossed && !car.junctionTurn); step++) {
        const seen = watchStep(car, () => advanceAlongRoad(car, () => exit));
        worst.excess = Math.max(worst.excess, seen.excess); worst.heading = Math.max(worst.heading, seen.heading);
        worst.crossed += seen.crossed ? 1 : 0;
      }
      return { ...worst, finished: !car.junctionTurn && car.edge === exit.edgeIndex && car.ed === exit.direction };
    };
    var everyManoeuvre = speed => edges.flatMap((edge, edgeIndex) => [1, -1].flatMap(direction => {
      const nodeIndex = direction > 0 ? edge.b : edge.a, node = nodes[nodeIndex];
      if (node.live === false || edge.len < SHORT_LINK_LENGTH) return [];
      return node.edges.filter(out => edges[out].len >= SHORT_LINK_LENGTH && (out !== edgeIndex || node.edges.length === 1)).map(out => {
        const exitDirection = out === edgeIndex ? -direction : edges[out].a === nodeIndex ? 1 : -1;
        const exit = { edgeIndex: out, direction: exitDirection };
        const alignment = planJunctionTurn(makeTrafficCar(edgeIndex, direction, direction > 0 ? 0.99 : 0.01), () => exit).alignment;
        return { alignment, ...driveThrough(edgeIndex, direction, exit, speed) };
      });
    }));
  `, context);
  return expr => vm.runInContext(expr, context);
}

const smooth = manoeuvre => manoeuvre.finished && manoeuvre.crossed === 1 && manoeuvre.excess < MAX_SIDE_JUMP && manoeuvre.heading < MAX_HEADING_STEP;
const describe = list => `${list.length} driven, worst jump ${Math.max(...list.map(m => m.excess)).toFixed(1)} px, worst heading step ${Math.max(...list.map(m => m.heading)).toFixed(2)} rad`;

const run = loadCity('PJOG1');

console.log('1) every manoeuvre follows a continuous curve');
const manoeuvres = run('everyManoeuvre(2)');
const corners = manoeuvres.filter(m => Math.abs(m.alignment) < 0.5);
const straights = manoeuvres.filter(m => m.alignment > 0.9);
const uTurns = manoeuvres.filter(m => m.alignment < -0.9);
ok(corners.length > 0 && corners.every(smooth), `corners: ${describe(corners)}`);
ok(straights.length > 0 && straights.every(smooth), `straight crossings: ${describe(straights)}`);
ok(uTurns.length > 0 && uTurns.every(smooth), `dead-end U-turns: ${describe(uTurns)}`);

console.log('2) a junction stub shorter than the curve is crossed in one curve');
const stub = run(`(() => {
  const jogIndex = nodes.findIndex(node => node.sharesSignalOf !== undefined), streetIndex = nodes[jogIndex].sharesSignalOf;
  const stubIndex = nodes[jogIndex].edges.find(index => edges[index].a === streetIndex || edges[index].b === streetIndex);
  const approachIndex = nodes[jogIndex].edges.find(index => index !== stubIndex);
  const direction = edges[approachIndex].b === jogIndex ? 1 : -1;
  const car = makeTrafficCar(approachIndex, direction, direction > 0 ? 0.99 : 0.01);
  return { length: edges[stubIndex].len, stubIndex, exitIndex: planJunctionTurn(car, pickTrafficExit).exit.edgeIndex, approachIndex };
})()`);
ok(stub.length < 54 && stub.exitIndex !== stub.stubIndex && stub.exitIndex !== stub.approachIndex, `the ${Math.round(stub.length)} px stub is skipped`);

console.log('3) a car pushed back during a turn leaves and rejoins the curve without a jump');
const pushed = run(`(() => {
  const edgeIndex = edges.reduce((best, edge, index) => edge.len > edges[best].len ? index : best, 0);
  const car = makeTrafficCar(edgeIndex, 1, 1 - 60 / edges[edgeIndex].len);
  car.speed = 1; advanceAlongRoad(car, pickTrafficExit);
  let worst = 0;
  for (let step = 0; step < 40; step++) {
    const x = car.x, y = car.y;
    car.t -= 1 / edges[edgeIndex].len; railPlace(car);
    worst = Math.max(worst, Math.hypot(car.x - x, car.y - y));
  }
  return worst;
})()`);
ok(pushed < MAX_SIDE_JUMP, `worst step while pushed back: ${pushed.toFixed(1)} px`);

console.log('4) live traffic and getaway cars never teleport');
for (const code of ['PJOG1', 'MJOG2', 'GJOG3']) {
  const live = loadCity(code)(`(() => {
    const fleet = cars.filter(car => car.role === 'traffic');
    const getaway = fleet[0]; getaway.role = 'getaway'; getaway.getawayFullHealth = getaway.health; getaway.getawayArmed = false;
    const worst = { excess: 0, heading: 0, crossings: 0, getawayCrossings: 0 };
    for (let step = 0; step < ${TRAFFIC_FRAMES}; step++) {
      frame++; updateLights();
      for (const car of fleet) {
        const seen = watchStep(car, () => updateCar(car));
        worst.excess = Math.max(worst.excess, seen.excess); worst.heading = Math.max(worst.heading, seen.heading);
        if (seen.crossed) worst[car === getaway ? 'getawayCrossings' : 'crossings']++;
      }
    }
    return worst;
  })()`);
  ok(live.crossings > 50 && live.getawayCrossings > 0, `${code}: ${live.crossings} traffic and ${live.getawayCrossings} getaway crossings`);
  ok(live.excess < MAX_SIDE_JUMP && live.heading < MAX_HEADING_STEP, `${code}: worst jump ${live.excess.toFixed(1)} px, worst heading step ${live.heading.toFixed(2)} rad`);
}

console.log('5) the module keeps the project code style');
const source = readSource('world/junction-turn.js');
ok(source.split('\n').length <= 181 && !/\/\/|\/\*/.test(source), 'junction-turn.js stays within 180 lines without comments');

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
