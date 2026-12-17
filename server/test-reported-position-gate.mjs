import fs from 'node:fs';
import runtime from './sim-runtime.js';
import {
  FOOT_SPEED, SPIDER_TOP, TELEPORT_PX, OIL, LEGIT_TICKS, budget, gap, at, shifted,
  ok, finish, quietRoom, keepOnlyCar, driverRoom, reportFoot, reportCar,
} from './reported-position-gate-test-kit.mjs';

console.log('1) a car report that jumps 2000 px moves the server car by exactly the budget');
{
  const { sim, id, player, car } = driverRoom('GATE01');
  ok(player.car === car, 'the player drives the car');
  reportCar(sim, id, at(car));
  sim.tick();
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

console.log('8) wiring');
{
  const runtimeList = runtime.SIM_FILES;
  ok(runtimeList.indexOf('sim/reported-position-gate.js') === runtimeList.indexOf('sim/server-sim-glue.js') - 1, 'sim-runtime loads the gate right before the glue');
  const worker = fs.readFileSync(new URL('../js/sim-worker.js', import.meta.url), 'utf8');
  ok(worker.includes("'sim/reported-position-gate.js', 'sim/server-sim-glue.js'"), 'the sim worker loads the gate right before the glue');
}

finish();
