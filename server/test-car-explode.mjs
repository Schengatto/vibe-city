import runtime from './sim-runtime.js';
const { createRoomSim } = runtime;

let pass = 0, fail = 0;
const ok = (cond, msg) => { if (cond) { pass++; console.log('  OK ', msg); } else { fail++; console.log('  XX FAIL:', msg); } };

function parkUnder(car, pl) {
  car.x = pl.x; car.y = pl.y; car.angle = 0; car.speed = 0; car.role = 'parked'; car.edge = null;
}

console.log('a driver who is not the last player leaves an exploded car');
const sim = createRoomSim('BOOM01');
const driverId = sim.addPlayer('Driver', 0);
const lastId = sim.addPlayer('Last', 1);
const driver = sim._player(driverId), last = sim._player(lastId);
const cars = sim._cars();
const burningCar = cars.find(c => !c.driver);
parkUnder(burningCar, driver);
sim.applyInput(driverId, { b: 4 });
sim.tick();
ok(driver.car === burningCar, 'the driver is at the wheel');

driver.health = 100;
last.x = driver.x + 2000; last.y = driver.y;
burningCar.burning = true; burningCar.health = 0.05;
for (let i = 0; i < 5; i++) sim.tick();
ok(!cars.includes(burningCar), 'the burning car exploded');
ok(driver.downT === 0, 'the driver survived the blast');
ok(driver.car === null, 'the driver is on foot after the explosion');
ok(sim.snapshotFor(driverId).me.car === null, 'the snapshot no longer reports a driven car');

const nextCar = cars.find(c => !c.driver);
parkUnder(nextCar, driver);
driver.rx = driver.x; driver.ry = driver.y;
sim.applyInput(driverId, { b: 4 });
sim.tick();
ok(driver.car === nextCar, 'a single E press enters the next car');

console.log(`\n${fail ? '❌' : '✅'}  ${pass} ok, ${fail} fail`);
process.exit(fail ? 1 : 0);
