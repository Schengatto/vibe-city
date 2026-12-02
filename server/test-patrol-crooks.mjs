import vm from 'node:vm';
import runtime from './sim-runtime.js';
import stubs from '../js/sim-stubs.js';
import { readSource, extractTopLevel } from './render-test-kit.mjs';
const { BUNDLE } = runtime;

let pass = 0, fail = 0;
const ok = (cond, msg) => { if (cond) { pass++; console.log('  OK ', msg); } else { fail++; console.log('  XX FAIL:', msg); } };

const context = vm.createContext(stubs.makeSimStubs('PCROOK1', 900, { setTimeout, clearTimeout, setInterval, clearInterval }));
vm.runInContext(BUNDLE, context, { timeout: 5000 });
const run = expr => vm.runInContext(expr, context);
run(extractTopLevel(readSource('hud.js'), 'nearestEnterableCar'));

run(`
  var RULES = { fireCdMin: 30, fireCdMax: 40 };
  var enemyBullets = () => bullets.filter(bullet => !bullet.fromPlayer).length;
  var withClearLine = (clear, action) => { const realLineClear = lineClear; lineClear = () => clear; try { return action(); } finally { lineClear = realLineClear; } };
  var longestEdgeIndex = () => edges.reduce((best, edge, index) => edge.len > edges[best].len ? index : best, 0);
  var resetScene = () => { cars.length = 0; peds.length = 0; bullets.length = 0; violenceOn = true; player.car = null; };
  var getawayOnLongestEdge = armed => {
    const edgeIndex = longestEdgeIndex(), spot = edgePos(edges[edgeIndex], 0.3);
    player.x = spot.x - 40; player.y = spot.y - 40;
    return spawnGetawayCar(spot.x, spot.y, RULES, armed);
  };
`);

console.log('1) armed robber on foot');
const shot = run(`(() => {
  resetScene();
  const crook = makeCrook(player.x + 150, player.y, RULES, true);
  crook.shootCd = 0;
  const before = enemyBullets();
  withClearLine(true, () => updateArmedRobber(crook));
  return { armed: crook.armed, fired: enemyBullets() - before, cooldown: crook.shootCd, fromPlayer: bullets.at(-1).fromPlayer };
})()`);
ok(shot.armed && shot.fired === 1 && shot.fromPlayer === false, 'an armed robber in range with a clear line fires one cop-like bullet');
ok(shot.cooldown >= 30 && shot.cooldown <= 40, `the next shot waits the level cooldown (${shot.cooldown})`);
const heldFire = run(`(() => {
  resetScene();
  const blocked = makeCrook(player.x + 150, player.y, RULES, true), far = makeCrook(player.x + 600, player.y, RULES, true);
  blocked.shootCd = 0; far.shootCd = 0;
  withClearLine(false, () => updateArmedRobber(blocked));
  withClearLine(true, () => updateArmedRobber(far));
  return enemyBullets();
})()`);
ok(heldFire === 0, 'no shot through a wall or beyond 300 px');
const headings = run(`(() => {
  const crook = makeCrook(0, 0, RULES, true);
  const toward = target => armedRobberHeading(crook, target, dist(0, 0, target.x, target.y)).angle;
  return { far: dcos(toward({ x: 400, y: 0 })), near: dcos(toward({ x: 60, y: 0 })), mid: Math.abs(dcos(toward({ x: 160, y: 0 }))) };
})()`);
ok(headings.far > 0.99 && headings.near < -0.99 && headings.mid < 0.01, 'the armed robber closes in past 200 px, backs off under 120 px and strafes in between');
const dispatched = run(`(() => {
  const realUpdate = updateArmedRobber; let calls = 0;
  updateArmedRobber = () => { calls++; };
  try { updatePed(makeCrook(player.x + 150, player.y, RULES, true)); updatePed(makeCrook(player.x + 150, player.y, RULES, false)); }
  finally { updateArmedRobber = realUpdate; }
  return calls;
})()`);
ok(dispatched === 1, 'updatePed sends only armed robbers to updateArmedRobber');

console.log('2) peace mode');
const peaceful = run(`(() => {
  resetScene(); violenceOn = false;
  const crook = makeCrook(player.x + 150, player.y, RULES, true); crook.shootCd = 0;
  withClearLine(true, () => updateArmedRobber(crook));
  const car = getawayOnLongestEdge(true);
  return { armed: crook.armed, bullets: enemyBullets(), carArmed: car.getawayArmed, taxi: !!car.isTaxi };
})()`);
ok(!peaceful.armed && peaceful.bullets === 0, 'peace mode disarms robbers on foot');
ok(!peaceful.carArmed && peaceful.taxi, 'peace mode turns the armed car into an unarmed taxi');

console.log('3) getaway car');
const looks = run(`(() => {
  resetScene();
  const taxi = getawayOnLongestEdge(false), armed = getawayOnLongestEdge(true);
  return { roles: [taxi.role, armed.role], drivers: [taxi.driver, armed.driver], taxi: !!taxi.isTaxi, armedColor: armed.color, armedTaxi: !!armed.isTaxi, listed: cars.includes(taxi) && cars.includes(armed),
           enterable: nearestEnterableCar(cars, taxi.x, taxi.y, 200) };
})()`);
ok(looks.roles.every(role => role === 'getaway') && looks.listed, 'spawnGetawayCar adds a getaway-role car to the city');
ok(looks.taxi && !looks.armedTaxi && looks.armedColor === '#1c1c22', 'unarmed getaway is a taxi, armed one is a dark car');
ok(looks.drivers.every(driver => driver === 'crook') && looks.enterable === null, 'the crook holds the wheel: the player cannot climb in');
const flight = run(`(() => {
  resetScene();
  const car = getawayOnLongestEdge(false), startDistance = dist(car.x, car.y, player.x, player.y), startEdge = car.edge;
  let changedEdge = false, maxSpeed = 0;
  for (let step = 0; step < 400; step++) { updateCar(car); changedEdge = changedEdge || car.edge !== startEdge; maxSpeed = Math.max(maxSpeed, car.speed); }
  return { startDistance, endDistance: dist(car.x, car.y, player.x, player.y), changedEdge, maxSpeed, role: car.role };
})()`);
ok(flight.endDistance > flight.startDistance + 300, `the getaway car drives away from the player (${Math.round(flight.startDistance)} -> ${Math.round(flight.endDistance)})`);
ok(flight.changedEdge && flight.role === 'getaway', 'it follows the road graph through junctions');
ok(flight.maxSpeed > 3.2, `it drives faster than traffic (${flight.maxSpeed.toFixed(2)})`);
const nodeChoice = run(`(() => {
  resetScene();
  const node = nodes.find(candidate => candidate.edges.length >= 3), nodeIndex = nodes.indexOf(node);
  const farEnd = edgeIndex => { const edge = edges[edgeIndex]; return nodes[edge.a === nodeIndex ? edge.b : edge.a]; };
  const choices = node.edges.map(edgeIndex => ({ edgeIndex, end: farEnd(edgeIndex) }));
  const nearest = choices.reduce((best, choice) => dist(choice.end.x, choice.end.y, node.x, node.y) < dist(best.end.x, best.end.y, node.x, node.y) ? choice : best);
  player.x = nearest.end.x; player.y = nearest.end.y;
  const car = dressGetawayCar(makeTrafficCar(choices[0].edgeIndex, 1, 0.5), RULES, false);
  car.edge = -1;
  let pickedNearest = 0;
  for (let trial = 0; trial < 40; trial++) { enterGetawayNode(car, nodeIndex); if (car.edge === nearest.edgeIndex) pickedNearest++; car.edge = -1; }
  return pickedNearest;
})()`);
ok(nodeChoice === 0, `at a junction it never takes the street that leads to the player (${nodeChoice}/40)`);

console.log('4) armed getaway car fires');
const carFire = run(`(() => {
  resetScene();
  const armed = getawayOnLongestEdge(true), taxi = getawayOnLongestEdge(false);
  armed.shootCd = 0; taxi.shootCd = 0;
  withClearLine(true, () => { getawayShoot(taxi); getawayShoot(armed); });
  return { bullets: enemyBullets(), cooldown: armed.shootCd };
})()`);
ok(carFire.bullets === 1 && carFire.cooldown >= 30 && carFire.cooldown <= 40, 'only the armed getaway car shoots, then waits the level cooldown');

console.log('5) bail-out');
const stuck = run(`(() => {
  resetScene();
  const car = getawayOnLongestEdge(true), edge = edges[car.edge];
  const blocker = makeTrafficCar(car.edge, car.ed, clamp(car.t + car.ed * (70 / edge.len), 0, 1));
  blocker.role = 'player'; blocker.driver = 'player'; cars.push(blocker);
  let bailFrame = -1, crook = null;
  for (let step = 0; step < 240 && !crook; step++) { updateCar(car); crook = getawayBailOut(car); if (crook) bailFrame = step; }
  return { bailFrame, crookRole: crook && crook.role, crookArmed: crook && crook.armed, onFoot: crook && peds.includes(crook),
           carRole: car.role, carDriver: car.driver, crookNear: crook && dist(crook.x, crook.y, car.x, car.y) < 40 };
})()`);
ok(stuck.bailFrame >= 89 && stuck.bailFrame < 240, `boxed in, the robber bails out after ~90 frames (frame ${stuck.bailFrame})`);
ok(stuck.crookRole === 'robber' && stuck.crookArmed && stuck.onFoot && stuck.crookNear, 'the robber steps out armed, next to the car');
ok(stuck.carRole === 'parked' && stuck.carDriver === null, 'the abandoned car is parked and empty');
const wrecks = run(`(() => {
  resetScene();
  const damaged = getawayOnLongestEdge(false); damaged.health = 0;
  const exploded = getawayOnLongestEdge(true); explodeCar(exploded);
  const moving = getawayOnLongestEdge(false);
  const fromDamaged = getawayBailOut(damaged), fromExploded = getawayBailOut(exploded);
  return { damaged: !!fromDamaged && !fromDamaged.armed, exploded: !!fromExploded && fromExploded.armed, moving: getawayBailOut(moving), again: getawayBailOut(damaged) };
})()`);
ok(wrecks.damaged && wrecks.exploded, 'a wrecked or exploded getaway car drops its robber (armed if the car was)');
ok(wrecks.moving === null && wrecks.again === null, 'a running car keeps its robber, and a car bails out only once');

console.log('6) population and release');
const population = run(`(() => {
  resetScene();
  const car = getawayOnLongestEdge(false);
  const control = makeTrafficCar(car.edge, car.ed, car.t); cars.push(control);
  player.x += 20000; player.y += 20000;
  managePopulation();
  const kept = cars.includes(car), controlGone = !cars.includes(control);
  releaseGetawayCar(car);
  return { kept, controlGone, role: car.role, driver: car.driver };
})()`);
ok(population.kept && population.controlGone, 'population cleanup keeps the getaway car while removing far traffic');
ok(population.role === 'traffic' && population.driver === null, 'releaseGetawayCar turns it back into ordinary traffic');
const shoved = run(`(() => {
  resetScene();
  const car = getawayOnLongestEdge(false), startT = car.t;
  shoveCar(car, car.dir.x * 20, car.dir.y * 20);
  return Math.sign(car.t - startT) === car.ed;
})()`);
ok(shoved, 'a shove moves the getaway car along its lane');

console.log('7) wiring');
const gameplaySource = readSource('gameplay.js'), renderSource = readSource('render.js');
ok(extractTopLevel(gameplaySource, 'updateCar').includes("c.role === 'getaway' && typeof updateGetawayCar === 'function'"), 'updateCar hands getaway cars to patrol-crooks.js behind a typeof guard');
ok(extractTopLevel(gameplaySource, 'updatePed').includes("p.armed && typeof updateArmedRobber === 'function'"), 'updatePed hands armed robbers to patrol-crooks.js behind a typeof guard');
ok(renderSource.includes("e.role === 'getaway'") && renderSource.includes('!!p.armed'), 'render draws getaway cars and armed robbers with a gun');

console.log(`\n${pass} passed, ${fail} failed`);
if (fail) process.exit(1);
