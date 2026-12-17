import {
  FOOT_SPEED, SPIDER_TOP, TELEPORT_PX, budget, gap, at, shifted,
  ok, finish, quietRoom, keepOnlyCar, driverRoom, reportFoot, reportCar,
} from './reported-position-gate-test-kit.mjs';

const STEP_OUT_PX = 34, REVERSE_SHARE = 0.45, FALL_TICKS_MAX = 60, LOOP_TICKS = 80;
const finitePoint = point => Number.isFinite(point.x) && Number.isFinite(point.y);

function respawnedRoom(code) {
  const room = quietRoom(code);
  reportFoot(room.sim, room.id, at(room.player));
  room.sim.tick();
  room.sim._startDown(room.id, 'dead');
  room.player.downT = 2;
  for (let tick = 0; tick < 5 && room.player.downT > 0; tick++) room.sim.tick();
  return room;
}

console.log('1) leaving a car keeps the gate continuous: the next foot report near the step-out spot is accepted');
{
  const { sim, id, player, car } = driverRoom('RESET01');
  car.top = SPIDER_TOP;
  const start = at(car);
  let lastReport = start;
  for (let tick = 1; tick <= 10; tick++) {
    lastReport = shifted(start, SPIDER_TOP * tick);
    reportCar(sim, id, lastReport, { csp: SPIDER_TOP });
    keepOnlyCar(sim, car);
    sim.tick();
  }
  sim.applyInput(id, { b: 4 });
  sim.tick();
  ok(player.car === null, 'the player left the car');
  ok(gap(car, lastReport) < 1e-9, 'a legit car is not moved when its driver leaves');
  const footReport = shifted(at(player), 5);
  reportFoot(sim, id, footReport);
  sim.tick();
  ok(gap(player, footReport) < 1e-9, 'the first foot report after leaving is accepted unchanged');
}

console.log('2) a rapid enter / drive / exit loop gains no extra tolerance');
{
  const { sim, id, player, car } = driverRoom('RESET02');
  car.top = SPIDER_TOP;
  sim.applyInput(id, { b: 4 }); sim.tick();
  const start = at(car), ahead = shifted(start, TELEPORT_PX);
  let entries = 0;
  for (let tick = 0; tick < LOOP_TICKS; tick++) {
    const phase = tick % 4;
    if (phase === 0) reportFoot(sim, id, at(car));
    if (phase === 1 || phase === 3) sim.applyInput(id, { b: 4 });
    if (phase === 2) reportCar(sim, id, ahead, { ca: -Math.PI / 2 });
    keepOnlyCar(sim, car);
    sim.tick();
    if (phase === 1 && player.car === car) entries++;
  }
  ok(entries >= LOOP_TICKS / 4 - 1, `the player entered the car ${entries} times`);
  const allowed = budget(car.top, LOOP_TICKS);
  ok(gap(car, start) <= allowed + 0.01, `the car moved ${gap(car, start).toFixed(1)} px, cap ${allowed.toFixed(1)} px`);
  ok(gap(player, start) <= allowed + STEP_OUT_PX, `the player moved ${gap(player, start).toFixed(1)} px, cap ${(allowed + STEP_OUT_PX).toFixed(1)} px`);
}

console.log('3) a bike thrown off right after a teleporting report rests at its honest position');
{
  const { sim, id, player, car } = driverRoom('RESET03');
  car.isBike = true; car.top = SPIDER_TOP;
  const start = at(car);
  reportCar(sim, id, shifted(start, TELEPORT_PX));
  sim.tick();
  ok(gap(car, start) > 60, `the teleporting report moved the bike ${gap(car, start).toFixed(1)} px (tolerance)`);
  sim.applyInput(id, { b: 16 });
  sim.tick();
  ok(player.car === null, 'the rider was thrown off');
  for (let tick = 0; tick < FALL_TICKS_MAX && player.fallT > 0; tick++) { keepOnlyCar(sim, car); sim.tick(); }
  keepOnlyCar(sim, car);
  sim.tick();
  ok(gap(car, start) < 1e-9, `after the fall the bike is back on its trail (${gap(car, start).toFixed(2)} px from the start)`);
  ok(finitePoint(player), 'the rider position is finite');
}

console.log('4) a string position after respawn is ignored and cannot turn the gate into string math');
{
  const { sim, id, player } = respawnedRoom('RESET04');
  ok(player.downT === 0, 'the player respawned');
  const respawnPoint = at(player);
  sim.applyInput(id, { px: String(respawnPoint.x + 20), py: String(respawnPoint.y) });
  sim.tick();
  reportFoot(sim, id, shifted(respawnPoint, TELEPORT_PX));
  sim.tick();
  ok(typeof player.x === 'number' && finitePoint(player), `the player position is a finite number (${player.x}, ${player.y})`);
  const allowed = budget(FOOT_SPEED, 1) + 20;
  ok(gap(player, respawnPoint) <= allowed + 0.01, `the player moved ${gap(player, respawnPoint).toFixed(1)} px from the respawn point, cap ${allowed.toFixed(1)} px`);
}

console.log('5) a non-finite car angle or speed is ignored, so leaving the car never yields NaN');
{
  const { sim, id, player, car } = driverRoom('RESET05');
  const angle = car.angle, report = shifted(at(car), 5);
  reportCar(sim, id, report, { ca: 1e999, csp: 'fast' });
  sim.tick();
  ok(car.angle === angle, 'an infinite angle leaves the car angle unchanged');
  reportCar(sim, id, report, { ca: '1' });
  sim.tick();
  ok(car.angle === angle, 'a string angle leaves the car angle unchanged');
  sim.applyInput(id, { b: 4 });
  sim.tick();
  reportFoot(sim, id, at(player));
  sim.tick();
  ok(player.car === null, 'the player left the car');
  ok(finitePoint(player) && finitePoint(car), 'player and car positions stay finite');
}

console.log('6) the reported reverse speed is clamped to the reverse gear limit');
{
  const { sim, id, car } = driverRoom('RESET06');
  reportCar(sim, id, at(car), { csp: -99 });
  sim.tick();
  ok(car.speed === -car.top * REVERSE_SHARE, `reverse speed -99 is clamped to ${(-car.top * REVERSE_SHARE).toFixed(2)}`);
}

finish();
