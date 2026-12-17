import {
  SPIDER_TOP, TELEPORT_PX, budget, gap, at, shifted,
  ok, finish, keepOnlyCar, driverRoom, reportFoot, reportCar,
} from './reported-position-gate-test-kit.mjs';

const PING_PONG_TICKS = 40, DRIVE_TICKS = 10, GREEDY_STEP_PX = 40, MIN_STEALS = 3, STEP_OUT_PX = 34;
const STEP_OUT_AHEAD_ANGLE = -Math.PI / 2;

function twoDriverRoom(code) {
  const room = driverRoom(code);
  room.car.top = SPIDER_TOP;
  const rivalId = room.sim.addPlayer('Bob', 1);
  const rival = room.sim._player(rivalId);
  rival.x = room.car.x; rival.y = room.car.y + 30;
  return { ...room, rivalId, rival };
}

function reportSeat(room, seat, stealNow) {
  const { sim, car } = room, greedy = shifted(at(car), GREEDY_STEP_PX);
  if (seat.pl.car === car) reportCar(sim, seat.id, greedy, { ca: STEP_OUT_AHEAD_ANGLE });
  else if (stealNow) reportCar(sim, seat.id, greedy, { b: 4, ca: STEP_OUT_AHEAD_ANGLE });
  else reportFoot(sim, seat.id, at(car));
}

function playPingPongTick(room, tick) {
  const { sim, car } = room;
  const seats = [{ id: room.id, pl: room.player }, { id: room.rivalId, pl: room.rival }];
  for (const seat of seats) { seat.pl.fallT = 0; reportSeat(room, seat, tick % 2 === 0); }
  keepOnlyCar(sim, car);
  const driverBefore = car.owner;
  sim.tick();
  return car.owner !== driverBefore;
}

console.log('1) two clients stealing one car back and forth keep it within one driver budget');
{
  const room = twoDriverRoom('JACK01');
  const { car } = room;
  const start = at(car);
  let steals = 0;
  for (let tick = 0; tick < PING_PONG_TICKS; tick++) if (playPingPongTick(room, tick)) steals++;
  ok(steals >= MIN_STEALS, `the car changed hands ${steals} times`);
  const allowed = budget(car.top, PING_PONG_TICKS);
  ok(gap(car, start) <= allowed + 0.01, `the car moved ${gap(car, start).toFixed(1)} px, cap ${allowed.toFixed(1)} px`);
  const playerCap = allowed + STEP_OUT_PX;
  for (const pl of [room.player, room.rival]) {
    ok(gap(pl, start) <= playerCap, `${pl.name} moved ${gap(pl, start).toFixed(1)} px, cap ${playerCap.toFixed(1)} px`);
  }
}

console.log('2) a car left by a driver who died in it carries no unearned offset to the next driver');
{
  const room = twoDriverRoom('JACK02');
  const { sim, id, rivalId, rival, car } = room;
  const start = at(car), ahead = shifted(start, TELEPORT_PX);
  reportCar(sim, id, ahead);
  keepOnlyCar(sim, car);
  sim.tick();
  sim._startDown(id, 'dead');
  rival.x = car.x; rival.y = car.y + 30;
  sim.applyInput(rivalId, { b: 4 });
  keepOnlyCar(sim, car);
  sim.tick();
  ok(rival.car === car, 'the rival took the car of the dead driver');
  for (let tick = 0; tick < DRIVE_TICKS; tick++) {
    reportCar(sim, rivalId, ahead);
    keepOnlyCar(sim, car);
    sim.tick();
  }
  const allowed = budget(car.top, DRIVE_TICKS + 2);
  ok(gap(car, start) <= allowed + 0.01, `the car moved ${gap(car, start).toFixed(1)} px, cap ${allowed.toFixed(1)} px`);
}

finish();
