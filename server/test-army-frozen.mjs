import crypto from 'node:crypto';
import { createRequire } from 'node:module';
import runtime from './sim-runtime.js';

const { createRoomSim } = runtime;
const { raceArenaJson } = createRequire(import.meta.url)('./race-cities.js');

const TILE = 32, NEXT_RANDOMS = 32, BOOT_TIMEOUT_MS = 30000;
const INTRUSION_TICKS = 1200, RESTOCK_TICKS = 600, OUTSIDE_TICKS = 300, HOSTILE_TICKS = 1080;
const RESTOCK_DISTANCE = 900, PARKED_RANGE = 600, OUTSIDE_GATE_DISTANCE = 3 * TILE;
const PHASES = ['boot', 'intrusion', 'restock', 'outside'];
const PINS = {
  PHRBR2: ['30b57be06721bcf0', '32ddc80ca045f6a5', '692406ea98245c17', '55f82fa9257c1a78'],
  MTWN42: ['72353ece33af43ce', 'e1146d60833329d5', 'b22ff4c1e736f816', 'e7b471df2f5fe88d'],
  GRNG72: ['7b4c48204854d8f2', 'a67382de88ddf355', 'e76b0aa5c7c9c975', '143e8c538dae21f0'],
  MBRDG9: ['42955f35e6cf764d', '88ba95d3efac86d3', '7044defff3de5b4a', 'e5a2b38b5dbe0883'],
  PXMAS: ['2f88e8349f612c49', '0d00096a1ff4bd99', '53e3f5e6376ebe59', 'ffb468c335ab119c'],
  PSHIFT: ['be9eaba999c6ea1e', '494950fd8efe5038', 'b1335d57968342d6', '26314fe8d3e02ee6'],
  MTYRE9: ['87aa6eff4f09a59a', '8994516fb28bc114', '9a7af022b5d5126b', 'cff60029692c7637'],
  MWEAV7: ['72c344112575b912', 'd283eb1538d7c158', '7c27dd3a065fa147', '646a73e319ed5681'],
};

let pass = 0, fail = 0;
const ok = (cond, msg) => { if (cond) { pass++; console.log('  OK ', msg); } else { fail++; console.log('  XX FAIL:', msg); } };

const placed = (kind, thing) => [kind, Math.round(thing.x), Math.round(thing.y)];
const isArmyService = car => car.serviceType === 'army' || car.serviceType === 'armyjeep';
const isInBase = (base, p) => p.x > base.x0 * TILE && p.x < (base.x1 + 1) * TILE && p.y > base.y0 * TILE && p.y < (base.y1 + 1) * TILE;
const centreOf = area => ({ x: (area.x0 + area.x1 + 1) / 2 * TILE, y: (area.y0 + area.y1 + 1) / 2 * TILE });

function fold(sim) {
  const state = [
    sim._cars().map(car => placed(car.role, car)),
    sim._peds().map(ped => placed(ped.role, ped)),
    sim._turrets().map(turret => [...placed('turret', turret), Math.round(turret.ang * 100)]),
    sim._drawGameplayRandom(NEXT_RANDOMS),
  ];
  return crypto.createHash('sha256').update(JSON.stringify(state)).digest('hex').slice(0, 16);
}

function garrison(sim, base) {
  const parked = type => sim._cars().filter(car => car.role === 'parked' && car.serviceType === type &&
    Math.hypot(car.x - base.cx, car.y - base.cy) < PARKED_RANGE).length;
  return { tanks: parked('army'), jeeps: parked('armyjeep'), guards: sim._peds().filter(ped => ped.guard && !ped.dead).length };
}

function removeWhere(list, matches) {
  for (let i = list.length - 1; i >= 0; i--) if (matches(list[i])) list.splice(i, 1);
}

function emptyBase(sim) {
  removeWhere(sim._cars(), car => car.role === 'parked' && isArmyService(car));
  removeWhere(sim._peds(), ped => ped.guard);
}

function outsideGate({ gate, x0, y0, x1, y1 }) {
  const sides = [
    [gate.x / TILE - x0, -1, 0], [x1 + 1 - gate.x / TILE, 1, 0],
    [gate.y / TILE - y0, 0, -1], [y1 + 1 - gate.y / TILE, 0, 1],
  ];
  const [, dx, dy] = sides.reduce((nearest, side) => (side[0] < nearest[0] ? side : nearest));
  return { x: gate.x + dx * OUTSIDE_GATE_DISTANCE, y: gate.y + dy * OUTSIDE_GATE_DISTANCE };
}

function holdPlayer(sim, player, spot, ticks) {
  for (let i = 0; i < ticks; i++) {
    Object.assign(player, { x: spot.x, y: spot.y, health: 100 });
    sim.tick();
  }
}

function runCity(code) {
  const arenaJson = raceArenaJson(code);
  const sim = createRoomSim(code, { arenaJson, timeout: BOOT_TIMEOUT_MS });
  const base = sim._landmarks().find(landmark => landmark.type === 'army');
  const booted = garrison(sim, base);
  const folds = [fold(sim)];
  ok(sim._turrets().length > 0, `${code}: the base has turrets`);
  const player = sim._player(sim.addPlayer('Pin', 0));
  const isUp = () => !(player.downT > 0) && !player.deaths;

  holdPlayer(sim, player, centreOf(base.layout.musterYard), INTRUSION_TICKS);
  ok(isUp() && isInBase(base, player) && player.armyHostileT > 0, `${code}: the intrusion raises the alarm`);
  folds.push(fold(sim));

  emptyBase(sim);
  const emptied = garrison(sim, base);
  Object.assign(player, { armyHostileT: 0, spawnProtT: RESTOCK_TICKS });
  holdPlayer(sim, player, { x: base.cx - RESTOCK_DISTANCE, y: base.cy }, RESTOCK_TICKS);
  ok(isUp() && !player.armyHostileT, `${code}: the alarm is over during the restock`);
  if (!arenaJson) checkRefill(code, booted, emptied, garrison(sim, base));
  folds.push(fold(sim));

  Object.assign(player, { armyHostileT: HOSTILE_TICKS, spawnProtT: 0 });
  holdPlayer(sim, player, outsideGate(base), OUTSIDE_TICKS);
  ok(isUp() && !isInBase(base, player) && player.armyHostileT > 0, `${code}: the player is hostile outside the gate`);
  folds.push(fold(sim));
  return folds;
}

function checkRefill(code, booted, emptied, refilled) {
  const isFilled = Object.values(booted).every(count => count > 0);
  const isEmpty = Object.values(emptied).every(count => count === 0);
  const expected = JSON.stringify(booted), actual = JSON.stringify(refilled);
  ok(isFilled && isEmpty && expected === actual, `${code}: the emptied base is refilled, expected ${expected} actual ${actual}`);
}

for (const [code, pins] of Object.entries(PINS)) {
  runCity(code).forEach((actual, i) => ok(actual === pins[i], `${code} ${PHASES[i]}: expected ${pins[i]} actual ${actual}`));
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail || !pass ? 1 : 0);
