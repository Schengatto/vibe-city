'use strict';

const vm = require('node:vm');
const { bundleContext } = require('./race-cities');

const SHIFT_CITY_ROOM_CODE = 'PSHIFT';
const SHIFT_CITY_RETRY_MS = 60000;

const CITY_PROBES = `(() => {
  const doorsByKey = new Map();
  for (const building of bldgs) {
    const door = building.style === 'warehouse' ? buildingDoor(building) : null;
    if (door) doorsByKey.set(Math.round(door.x) + ',' + Math.round(door.y), door);
  }
  const haulFrom = (bay, deliveries) => {
    const destination = truckerShiftDestination(bay, deliveries);
    if (!destination) return null;
    const { cargo, urgent } = truckerShiftOrder(deliveries);
    const distance = dist(bay.x, bay.y, destination.x, destination.y);
    return { cargo, urgent, x: destination.x, y: destination.y, distance, gross: freightGrossPay(distance, cargo, urgent) };
  };
  return { doorsByKey, haulFrom, nextOrderFrames: TRUCKER_NEXT_ORDER_FRAMES };
})()`;

const log = (...parts) => console.log(new Date().toISOString(), '[shift-city]', ...parts);

const doorKey = (x, y) => Math.round(x) + ',' + Math.round(y);

function buildShiftCity() {
  const { doorsByKey, haulFrom, nextOrderFrames } = vm.runInContext(CITY_PROBES, bundleContext(SHIFT_CITY_ROOM_CODE));
  const memo = new Map();
  const haulFor = (bayX, bayY, deliveries) => {
    const bay = doorsByKey.get(doorKey(bayX, bayY));
    if (!bay) return null;
    const memoKey = doorKey(bayX, bayY) + ',' + deliveries;
    if (!memo.has(memoKey)) {
      const haul = haulFrom(bay, deliveries);
      memo.set(memoKey, haul && { ...haul });
    }
    return memo.get(memoKey);
  };
  const doors = () => Array.from(doorsByKey.values(), door => ({ x: Math.round(door.x), y: Math.round(door.y) }));
  return { isWarehouseDoor: (x, y) => doorsByKey.has(doorKey(x, y)), haulFor, doors, nextOrderFrames };
}

function createShiftCityProvider({ now = Date.now, build = buildShiftCity } = {}) {
  let city = null;
  let failedAt = null;
  return function shiftCity() {
    if (city) return city;
    if (failedAt !== null && now() - failedAt < SHIFT_CITY_RETRY_MS) return null;
    try {
      city = build();
      failedAt = null;
      return city;
    } catch (error) {
      failedAt = now();
      log('build failed', error && error.message);
      return null;
    }
  };
}

const shiftCity = createShiftCityProvider();

function warmShiftCity() {
  const city = shiftCity();
  if (city) log(city.doors().length, 'warehouse doors ready');
}

module.exports = { shiftCity, warmShiftCity, createShiftCityProvider, buildShiftCity, SHIFT_CITY_RETRY_MS };
