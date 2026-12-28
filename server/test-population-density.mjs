import vm from 'node:vm';
import runtime from './sim-runtime.js';
import stubs from '../js/sim/sim-stubs.js';
const { BUNDLE } = runtime;

let pass = 0, fail = 0;
const ok = (cond, msg) => { if (cond) { pass++; console.log('  OK ', msg); } else { fail++; console.log('  XX FAIL:', msg); } };

const context = vm.createContext(stubs.makeSimStubs('DENSITY1', 900, { setTimeout, clearTimeout, setInterval, clearInterval }));
vm.runInContext(BUNDLE, context, { timeout: 5000 });
const run = expr => vm.runInContext(expr, context);

run(`
  var RADIUS = 1470;
  var HERE = { x: 4000, y: 4000 }, FAR = { x: 4000 + 2 * RADIUS + 1, y: 4000 };
  var civiliansAt = (spot, count) => Array.from({ length: count }, () => ({ role: 'civ', x: spot.x, y: spot.y }));
  var withPlayers = (list, action) => { const before = MP; MP = list; try { return action(); } finally { MP = before; } };
  var count = (list, belongs) => list.filter(belongs).length;
  var spawnDirectly = players => spawnAmbientPopulation({
    nP: players ? players.length : 1, nCiv: count(peds, isAmbientCivilian), nTraf: count(cars, isAmbientTraffic), nPark: count(cars, isAmbientParked),
    nTaxi: count(cars, isAmbientTaxi), nDeliv: count(cars, isAmbientDelivery), inMin: 700, inMax: 1100, despawnR: RADIUS,
  });
  var spawnAttempts = ({ players, population, focus, frameNumber = 0, spawn = spawnDirectly }) => {
    const real = { landmarks: restockLandmarkVehicles, tile: randomTileNear, traffic: spawnTrafficNear, parking: randomParkingNear, freight: restockFreightLorries, centre: spawnCentre };
    const attempts = { civilians: 0, traffic: 0, parked: 0 };
    const savedFrame = frame, savedPeds = peds.splice(0), savedCars = cars.splice(0);
    randomTileNear = () => { attempts.civilians++; return null; };
    spawnTrafficNear = () => { attempts.traffic++; return null; };
    randomParkingNear = () => { attempts.parked++; return null; };
    restockFreightLorries = () => {};
    restockLandmarkVehicles = () => {};
    spawnCentre = () => focus;
    frame = frameNumber;
    peds.push(...population.peds); cars.push(...population.cars);
    try {
      withPlayers(players, () => spawn(players));
    } finally {
      randomTileNear = real.tile; spawnTrafficNear = real.traffic; randomParkingNear = real.parking; restockFreightLorries = real.freight; spawnCentre = real.centre; restockLandmarkVehicles = real.landmarks;
      frame = savedFrame;
      peds.length = 0; peds.push(...savedPeds); cars.length = 0; cars.push(...savedCars);
    }
    return attempts;
  };
  var fullArea = spot => ({
    peds: civiliansAt(spot, TUNING.civilianCap),
    cars: [
      ...Array.from({ length: TUNING.trafficCap }, (_, index) => ({ role: 'traffic', x: spot.x, y: spot.y, isTaxi: index < TAXI_CAP, isDelivery: index >= TAXI_CAP && index < TAXI_CAP + DELIVERY_CAP })),
      ...Array.from({ length: PARKED_CAP }, () => ({ role: 'parked', parkedDecor: true, x: spot.x, y: spot.y })),
    ],
  });
`);

console.log('1) room in an area');
const room = expr => run(`withPlayers([HERE, HERE], () => ${expr})`);
ok(room('areaHasRoom(HERE, RADIUS, civiliansAt(HERE, 25), isAmbientCivilian, 26)') === true, 'one below the cap leaves room');
ok(room('areaHasRoom(HERE, RADIUS, civiliansAt(HERE, 26), isAmbientCivilian, 26)') === false, 'an area at the cap has no room');
ok(room('areaHasRoom(HERE, RADIUS, civiliansAt(FAR, 26), isAmbientCivilian, 26)') === true, 'population of another area does not count');
ok(room("areaHasRoom(HERE, RADIUS, civiliansAt(HERE, 26).map(ped => ({ ...ped, role: 'cop' })), isAmbientCivilian, 26)") === true, 'other roles do not count');
ok(run('withPlayers([HERE], () => areaHasRoom(HERE, RADIUS, civiliansAt(HERE, 99), isAmbientCivilian, 26))') === true, 'a single player in a match keeps only the global cap');
ok(run('withPlayers(null, () => areaHasRoom(HERE, RADIUS, civiliansAt(HERE, 99), isAmbientCivilian, 26))') === true, 'single player keeps only the global cap');

console.log('2) spawning with two players');
const together = run('spawnAttempts({ players: [HERE, HERE], population: fullArea(HERE), focus: HERE })');
ok(together.civilians === 0 && together.traffic === 0 && together.parked === 0, 'two players together add nothing to a full area');
const lonely = run('spawnAttempts({ players: [HERE, FAR], population: fullArea(HERE), focus: FAR })');
ok(lonely.civilians === 1 && lonely.traffic === 2 && lonely.parked === 1, 'a player in an empty area still gets civilians, traffic, taxis and parked cars');
const delivery = focus => run(`spawnAttempts({ players: [HERE, FAR], population: fullArea(HERE), focus: ${focus}, frameNumber: 20 })`).traffic;
ok(delivery('HERE') === 0 && delivery('FAR') === 1, 'delivery bikes follow the same rule');
const managed = focus => run(`spawnAttempts({ players: [HERE, FAR], population: fullArea(HERE), focus: ${focus}, spawn: managePopulation })`);
ok(managed('HERE').traffic === 0 && managed('HERE').parked === 0, 'the population manager applies the cap to a full area');
ok(managed('FAR').traffic === 2 && managed('FAR').parked === 1, 'the population manager still fills an empty area');

console.log('3) single player');
const alone = run('spawnAttempts({ players: null, population: { peds: [], cars: [] }, focus: HERE })');
ok(alone.civilians === 1 && alone.traffic === 2 && alone.parked === 1, 'single player spawns as before');

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
