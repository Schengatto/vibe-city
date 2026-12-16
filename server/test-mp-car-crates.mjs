import fs from 'node:fs';
import runtime from './sim-runtime.js';
const { createRoomSim } = runtime;

let pass = 0, fail = 0;
const ok = (cond, msg) => { if (cond) { pass++; console.log('  OK ', msg); } else { fail++; console.log('  XX FAIL:', msg); } };

const OIL = -2, CARGUN = -3;
const kindCrates = (sim, kind) => sim._crates().filter(crate => crate.k === kind);
const weaponCrates = sim => sim._crates().filter(crate => crate.k !== OIL && crate.k !== CARGUN);
const eventKeys = pl => (pl.events || []).map(event => event.k);
const gapTiles = (sim, [a, b]) => Math.hypot(a.x - b.x, a.y - b.y) / sim._tileSize();

function driverSim(code) {
  const sim = createRoomSim(code);
  const id = sim.addPlayer('Alice', 0);
  const player = sim._player(id);
  sim.tick();
  const car = sim._cars().find(c => c.role === 'parked');
  player.x = car.x; player.y = car.y;
  sim.applyInput(id, { b: 4 });
  sim.tick();
  sim.applyInput(id, { b: 0 });
  return { sim, id, player, car };
}

function placeCrateAt(sim, kind, x, y) {
  const crates = sim._crates();
  crates.length = 0;
  crates.push({ x, y, k: kind });
}

console.log('1) two oil and two car-gun crates are seeded far apart, weapon crates keep their count');
for (const code of ['CARCRATE1', 'CARCRATE2', 'CARCRATE3']) {
  const sim = createRoomSim(code);
  sim.addPlayer('Alice', 0);
  sim.tick();
  const oil = kindCrates(sim, OIL), gun = kindCrates(sim, CARGUN);
  ok(oil.length === 2 && gun.length === 2, `${code}: 2 oil and 2 car-gun crates`);
  ok(weaponCrates(sim).length === 40, `${code}: 40 weapon crates (${weaponCrates(sim).length})`);
  ok(gapTiles(sim, oil) >= 8 && gapTiles(sim, gun) >= 8, `${code}: pairs are ${gapTiles(sim, oil).toFixed(0)} and ${gapTiles(sim, gun).toFixed(0)} tiles apart`);
}

console.log('2) a driver refills oil and the car gun, then the crate is consumed');
{
  const { sim, id, player, car } = driverSim('CARCRATE4');
  car.oil = 0; car.gunAmmo = 0;
  placeCrateAt(sim, OIL, car.x + 20, car.y);
  sim.tick();
  ok(car.oil === 3 && !kindCrates(sim, OIL).some(crate => crate.x === car.x + 20), 'the oil crate sets 3 charges and is removed');
  ok(eventKeys(player).includes('crate.oil'), 'the driver gets the oil toast');
  placeCrateAt(sim, CARGUN, car.x + 20, car.y);
  sim.tick();
  ok(car.gunAmmo === 100 && eventKeys(player).includes('crate.carGun'), 'the car-gun crate sets 100 rounds and toasts');
}

console.log('3) on foot, full cars and bikes leave the crate alone');
{
  const { sim, player, car } = driverSim('CARCRATE5');
  car.oil = 3;
  placeCrateAt(sim, OIL, car.x + 20, car.y);
  sim.tick();
  ok(kindCrates(sim, OIL).some(crate => crate.x === car.x + 20), 'a full oil car does not consume the crate');
  car.oil = 0; car.isBike = true;
  sim.tick();
  ok(car.oil === 0 && kindCrates(sim, OIL).some(crate => crate.x === car.x + 20), 'a bike does not consume the crate');
  car.isBike = false; player.car = null; player.x = car.x + 20; player.y = car.y;
  sim.tick();
  ok(kindCrates(sim, OIL).some(crate => crate.x === car.x + 20) && car.oil === 0, 'a player on foot does not consume the crate');
}

console.log('4) a taken crate respawns after 2 s far from the remaining one');
{
  const sim = createRoomSim('CARCRATE6');
  sim.addPlayer('Alice', 0);
  sim.tick();
  const crates = sim._crates(), taken = kindCrates(sim, OIL)[0], remaining = kindCrates(sim, OIL)[1];
  crates.splice(crates.indexOf(taken), 1);
  const weaponsBefore = weaponCrates(sim).length;
  for (let i = 0; i < 119; i++) sim.tick();
  ok(kindCrates(sim, OIL).length === 1, 'no oil refill before 2 s');
  sim.tick();
  const oil = kindCrates(sim, OIL);
  ok(oil.length === 2 && gapTiles(sim, oil) >= 8, `oil refilled to 2, ${gapTiles(sim, oil).toFixed(0)} tiles apart`);
  ok(oil.includes(remaining) && kindCrates(sim, CARGUN).length === 2, 'the other crates stay put');
  ok(weaponCrates(sim).length === weaponsBefore, 'weapon crate count is unaffected by car crates');
}

console.log('5) wiring');
{
  const files = ['server/sim-runtime.js', 'js/sim-worker.js', 'index.html'].map(file => fs.readFileSync(new URL(`../${file}`, import.meta.url), 'utf8'));
  const order = files.map(text => text.indexOf('gameplay-car-crates.js') - text.indexOf('gameplay-pickups.js'));
  ok(order.every(delta => delta > 0), 'the sim lists and index.html load car crates after pickups');
  ok(runtime.SIM_FILES.indexOf('gameplay/gameplay-car-crates.js') === runtime.SIM_FILES.indexOf('gameplay/gameplay-pickups.js') + 1, 'SIM_FILES order');
  const i18n = fs.readFileSync(new URL('../js/core/i18n.js', import.meta.url), 'utf8');
  ok((i18n.match(/'crate\.oil'/g) || []).length === 2 && (i18n.match(/'crate\.carGun'/g) || []).length === 2, 'crate.oil and crate.carGun exist in it and en');
  ok(!/crate\.(oil|carGun)'[^\n]*turn[oi]/.test(i18n), 'no forbidden Italian wording');
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
