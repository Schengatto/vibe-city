import fs from 'node:fs';
import runtime from './sim-runtime.js';
const { createRoomSim } = runtime;

let pass = 0, fail = 0;
const ok = (cond, msg) => { if (cond) { pass++; console.log('  OK ', msg); } else { fail++; console.log('  XX FAIL:', msg); } };

const SLACK = 1.5, TOLERANCE_PX = 64, FOOT_SPEED = 2.6, SPIDER_TOP = 10.1;
const TELEPORT_PX = 2000, OIL = -2, LEGIT_TICKS = 120;
const budget = (speed, frames) => speed * frames * SLACK + TOLERANCE_PX;
const gap = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const at = entity => ({ x: entity.x, y: entity.y });
const shifted = (point, dx, dy = 0) => ({ x: point.x + dx, y: point.y + dy });

function quietRoom(code) {
  const sim = createRoomSim(code);
  sim.setPolice(false);
  const id = sim.addPlayer('Alice', 0);
  sim.tick();
  sim._peds().length = 0;
  return { sim, id, player: sim._player(id) };
}

const keepOnlyCar = (sim, car) => sim._cars().splice(0, Infinity, car);

function driverRoom(code) {
  const room = quietRoom(code);
  const car = room.sim._cars().find(c => c.role === 'parked') || room.sim._cars()[0];
  keepOnlyCar(room.sim, car);
  car.speed = 0;
  room.player.x = car.x; room.player.y = car.y;
  room.sim.applyInput(room.id, { b: 4 }); room.sim.tick();
  room.sim.applyInput(room.id, { b: 0 });
  return { ...room, car };
}

const reportFoot = (sim, id, point) => sim.applyInput(id, { px: point.x, py: point.y });
const reportCar = (sim, id, point, extra = {}) =>
  sim.applyInput(id, { px: point.x, py: point.y, cx: point.x, cy: point.y, ca: 0, csp: 0, ...extra });

console.log('1) a car report that jumps 2000 px moves the server car by exactly the budget');
{
  const { sim, id, player, car } = driverRoom('GATE01');
  ok(player.car === car, 'the player drives the car');
  const start = at(car), target = shifted(start, TELEPORT_PX);
  reportCar(sim, id, target, { csp: 99 });
  sim.tick();
  const allowed = budget(car.top, 1);
  ok(Math.abs(gap(car, start) - allowed) < 0.01, `car moved ${gap(car, start).toFixed(2)} px, budget ${allowed.toFixed(2)} px`);
  ok(car.x > start.x && Math.abs(car.y - start.y) < 0.01, 'the clamped car keeps the reported direction');
  ok(gap(player, car) < 0.01, 'the driver follows the clamped car');
  ok(car.speed === car.top, `the reported speed 99 is clamped to the car top ${car.top}`);
}

console.log('2) a foot report that jumps 2000 px moves the server player by exactly the budget');
{
  const { sim, id, player } = quietRoom('GATE02');
  const start = at(player);
  reportFoot(sim, id, start);
  sim.tick();
  reportFoot(sim, id, shifted(start, 0, TELEPORT_PX));
  sim.tick();
  const allowed = budget(FOOT_SPEED, 1);
  ok(Math.abs(gap(player, start) - allowed) < 0.01, `player moved ${gap(player, start).toFixed(2)} px, budget ${allowed.toFixed(2)} px`);
}

console.log('3) repeating a far report every tick never beats 1.5 x the foot speed plus one tolerance');
{
  const { sim, id, player } = quietRoom('GATE03');
  const start = at(player), ticks = 30;
  reportFoot(sim, id, start);
  sim.tick();
  for (let tick = 0; tick < ticks; tick++) { reportFoot(sim, id, shifted(start, TELEPORT_PX)); sim.tick(); }
  const allowed = budget(FOOT_SPEED, ticks);
  ok(gap(player, start) <= allowed + 0.01, `after ${ticks} ticks the player is ${gap(player, start).toFixed(1)} px away, cap ${allowed.toFixed(1)} px`);
}

console.log('4) oil dropped right after a teleporting car report lands at the clamped position');
{
  const { sim, id, car } = driverRoom('GATE04');
  car.oil = 2;
  const target = shifted(at(car), TELEPORT_PX);
  reportCar(sim, id, target);
  sim.tick();
  const clamped = at(car);
  reportCar(sim, id, target, { oil: 1 });
  sim.tick();
  const oils = sim.snapshotFor(id).oils;
  ok(oils.length === 1, 'one puddle is dropped');
  ok(oils.length === 1 && gap(oils[0], clamped) <= 32, 'the puddle sits behind the clamped car');
  ok(oils.length === 1 && gap(oils[0], target) > TELEPORT_PX - 300, 'the puddle is nowhere near the reported teleport target');
}

console.log('5) a crate at the reported teleport target is not picked up');
{
  const { sim, id, car } = driverRoom('GATE05');
  car.oil = 0;
  const target = shifted(at(car), TELEPORT_PX), crates = sim._crates();
  crates.splice(0, Infinity, { x: target.x, y: target.y, k: OIL });
  reportCar(sim, id, target);
  sim.tick();
  ok(car.oil === 0, 'the car got no oil');
  ok(crates.some(crate => crate.k === OIL && crate.x === target.x && crate.y === target.y), 'the crate is still there');
}

function driveStraight(code, reportEvery) {
  const { sim, id, player, car } = driverRoom(code);
  car.top = SPIDER_TOP;
  const start = at(car);
  let reported = start, clamped = 0;
  for (let tick = 1; tick <= LEGIT_TICKS; tick++) {
    if (tick % reportEvery === 0) { reported = shifted(start, SPIDER_TOP * tick); reportCar(sim, id, reported, { csp: SPIDER_TOP }); }
    keepOnlyCar(sim, car);
    sim.tick();
    if (gap(car, reported) > 1e-9 || gap(player, reported) > 1e-9) clamped++;
  }
  return clamped;
}

console.log('6) legit driving at the spider top speed is never clamped');
{
  ok(driveStraight('GATE06', 1) === 0, `reporting every tick for ${LEGIT_TICKS} ticks: no clamp`);
  ok(driveStraight('GATE07', 3) === 0, `reporting every 3 ticks for ${LEGIT_TICKS} ticks: no clamp`);
}

console.log('7) after respawn the far report at the respawn point is accepted');
{
  const { sim, id, player } = quietRoom('GATE08');
  const deathPoint = at(player);
  reportFoot(sim, id, deathPoint);
  sim.tick();
  sim._startDown(id, 'dead');
  player.downT = 2;
  for (let tick = 0; tick < 5 && player.downT > 0; tick++) sim.tick();
  ok(player.downT === 0, 'the player respawned');
  const respawnReport = shifted(at(player), 20);
  ok(gap(respawnReport, deathPoint) > budget(FOOT_SPEED, 10), `the respawn point is far from the death point (${gap(respawnReport, deathPoint).toFixed(0)} px)`);
  reportFoot(sim, id, respawnReport);
  sim.tick(); sim.tick();
  ok(gap(player, respawnReport) < 1e-9, 'the server takes the reported respawn position unchanged');
}

console.log('8) after entering and leaving a car a far report is accepted');
{
  const { sim, id, player } = quietRoom('GATE09');
  const walkPoint = at(player);
  reportFoot(sim, id, walkPoint);
  sim.tick();
  const car = sim._cars().find(c => c.role === 'parked' && gap(c, walkPoint) > 500);
  keepOnlyCar(sim, car);
  car.speed = 0;
  player.x = car.x; player.y = car.y;
  sim.applyInput(id, { b: 4 }); sim.tick();
  ok(player.car === car, 'the player entered a car far from the last accepted foot position');
  const carReport = shifted(at(car), 10);
  reportCar(sim, id, carReport);
  sim.tick();
  ok(gap(car, carReport) < 1e-9, 'the first car report after entering is accepted unchanged');
  car.x += 900; player.x = car.x;
  sim.applyInput(id, { b: 4 });
  sim.tick();
  ok(player.car === null, 'the player left the car');
  const footReport = shifted(at(player), 5);
  ok(gap(footReport, carReport) > budget(car.top, 2), 'the exit point is far from the last accepted car report');
  reportFoot(sim, id, footReport);
  sim.tick();
  ok(gap(player, footReport) < 1e-9, 'the first foot report after leaving is accepted unchanged');
}

console.log('9) wiring');
{
  const runtimeList = runtime.SIM_FILES;
  ok(runtimeList.indexOf('sim/reported-position-gate.js') === runtimeList.indexOf('sim/server-sim-glue.js') - 1, 'sim-runtime loads the gate right before the glue');
  const worker = fs.readFileSync(new URL('../js/sim-worker.js', import.meta.url), 'utf8');
  ok(worker.includes("'sim/reported-position-gate.js', 'sim/server-sim-glue.js'"), 'the sim worker loads the gate right before the glue');
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
