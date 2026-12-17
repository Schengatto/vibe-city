import runtime from './sim-runtime.js';
const { createRoomSim } = runtime;

export const SLACK = 1.5, TOLERANCE_PX = 64, FOOT_SPEED = 2.6, SPIDER_TOP = 10.1;
export const TELEPORT_PX = 2000, OIL = -2, LEGIT_TICKS = 120;
export const budget = (speed, frames) => speed * frames * SLACK + TOLERANCE_PX;
export const gap = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
export const at = entity => ({ x: entity.x, y: entity.y });
export const shifted = (point, dx, dy = 0) => ({ x: point.x + dx, y: point.y + dy });

let pass = 0, fail = 0;
export const ok = (cond, msg) => { if (cond) { pass++; console.log('  OK ', msg); } else { fail++; console.log('  XX FAIL:', msg); } };
export function finish() {
  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
}

export function quietRoom(code) {
  const sim = createRoomSim(code);
  sim.setPolice(false);
  const id = sim.addPlayer('Alice', 0);
  sim.tick();
  sim._peds().length = 0;
  return { sim, id, player: sim._player(id) };
}

export const keepOnlyCar = (sim, car) => sim._cars().splice(0, Infinity, car);

export function driverRoom(code) {
  const room = quietRoom(code);
  const car = room.sim._cars().find(c => c.role === 'parked') || room.sim._cars()[0];
  keepOnlyCar(room.sim, car);
  car.speed = 0;
  room.player.x = car.x; room.player.y = car.y;
  room.sim.applyInput(room.id, { b: 4 }); room.sim.tick();
  room.sim.applyInput(room.id, { b: 0 });
  return { ...room, car };
}

export const reportFoot = (sim, id, point) => sim.applyInput(id, { px: point.x, py: point.y });
export const reportCar = (sim, id, point, extra = {}) =>
  sim.applyInput(id, { px: point.x, py: point.y, cx: point.x, cy: point.y, ca: 0, csp: 0, ...extra });
