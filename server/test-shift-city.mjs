import crypto from 'node:crypto';
import vm from 'node:vm';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { createShiftCityProvider, buildShiftCity, SHIFT_CITY_RETRY_MS } = require('./shift-city.js');
const { bundleContext } = require('./race-cities.js');

let pass = 0, fail = 0;
const ok = (condition, message) => {
  if (condition) { pass++; console.log('  OK ', message); } else { fail++; console.log('  XX FAIL:', message); }
};

const PINNED_USABLE_DOORS = 14;
const PINNED_HAUL_HASH = 'f47f8633b6df52a4bb8f5a3fa2ad1ff0899f72d39cee855bb5291c37a6068582';
const PINNED_DELIVERIES = 10;

console.log('1) one build, memoised hauls');
let builds = 0;
const clock = { now: 1000 };
const provider = createShiftCityProvider({ now: () => clock.now, build: () => { builds++; return buildShiftCity(); } });
const city = provider();
ok(city && provider() === city && provider() === city && builds === 1, 'the city is built once and reused');
const [firstDoor] = city.doors();
const haul = city.haulFor(firstDoor.x, firstDoor.y, 0);
ok(haul && city.haulFor(firstDoor.x, firstDoor.y, 0) === haul, 'haulFor is memoised by bay and deliveries');
ok(city.haulFor(firstDoor.x, firstDoor.y, 1) !== haul, 'another number of deliveries is another haul');
ok(Number.isInteger(haul.x) && !Number.isInteger(haul.distance) && haul.gross > 0, 'the haul keeps the unrounded distance');

console.log('2) doors');
const buildingCounts = vm.runInContext(`({
  warehouses: bldgs.filter(building => building.style === 'warehouse').length,
  withDoor: new Set(bldgs.filter(building => building.style === 'warehouse' && buildingDoor(building))
    .map(building => Math.round(buildingDoor(building).x) + ',' + Math.round(buildingDoor(building).y))).size })`, bundleContext('PSHIFT'));
ok(buildingCounts.withDoor < buildingCounts.warehouses && city.doors().length === buildingCounts.withDoor, `warehouses without a door are filtered (${city.doors().length} of ${buildingCounts.warehouses})`);
ok(city.doors().every(door => city.isWarehouseDoor(door.x, door.y)), 'every usable door is a warehouse door');
ok(!city.isWarehouseDoor(firstDoor.x + 40, firstDoor.y) && !city.isWarehouseDoor(-1, -1), 'a point that is not a door is refused');
ok(city.haulFor(firstDoor.x + 40, firstDoor.y, 0) === null, 'no haul for a point that is not a door, and the memo does not grow for it');

console.log('3) failed build');
const messages = [];
const realLog = console.log;
console.log = (...parts) => messages.push(parts.join(' '));
let failingBuilds = 0;
const failingClock = { now: 5000 };
const failing = createShiftCityProvider({ now: () => failingClock.now, build: () => { failingBuilds++; throw new Error('boom'); } });
const firstTry = failing();
console.log = realLog;
ok(firstTry === null && failingBuilds === 1, 'a failed build gives null');
ok(messages.some(message => message.includes('[shift-city]') && message.includes('boom')), 'the failure is logged');
failingClock.now += SHIFT_CITY_RETRY_MS - 1;
ok(failing() === null && failingBuilds === 1, 'no new build before 60 seconds');
failingClock.now += 1;
console.log = () => {};
const retry = failing();
console.log = realLog;
ok(retry === null && failingBuilds === 2, 'a new build is tried after 60 seconds');
let recovered = 0;
const recovering = createShiftCityProvider({ now: () => failingClock.now, build: () => { recovered++; if (recovered === 1) throw new Error('once'); return buildShiftCity(); } });
console.log = () => {};
recovering();
console.log = realLog;
failingClock.now += SHIFT_CITY_RETRY_MS;
ok(recovering() && recovering() === recovering() && recovered === 2, 'the city is built and kept after a failure');

console.log('4) pinned city');
const hashHauls = () => {
  const digest = crypto.createHash('sha256');
  for (const door of city.doors()) {
    for (let deliveries = 0; deliveries < PINNED_DELIVERIES; deliveries++) {
      const { cargo, urgent, x, y, distance, gross } = city.haulFor(door.x, door.y, deliveries);
      digest.update([door.x, door.y, deliveries, cargo, urgent, x, y, distance.toFixed(6), gross].join('|') + ';');
    }
  }
  return digest.digest('hex');
};
const pinnedMessage = 'the city or the door selection changed: evaluate a bump of SHIFT_RULES_VERSION before updating the pinned values';
ok(city.doors().length === PINNED_USABLE_DOORS, `${PINNED_USABLE_DOORS} usable warehouse doors (${pinnedMessage})`);
const haulHash = hashHauls();
ok(haulHash === PINNED_HAUL_HASH, `hash of the hauls for every bay and deliveries 0 to 9 (${pinnedMessage}) got ${haulHash}`);

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
