import vm from 'node:vm';
import runtime from './sim-runtime.js';
import stubs from '../js/sim/sim-stubs.js';
const { createRoomSim, BUNDLE } = runtime;

let pass = 0, fail = 0;
const ok = (cond, msg) => { if (cond) { pass++; console.log('  OK ', msg); } else { fail++; console.log('  XX FAIL:', msg); } };

const PINNED_SNAPSHOTS = { GABC12: -1448290908, PABC12: 2040393381, MABC12: -1470611175 };
const SNAPSHOT_TICKS = 300;

function snapshotHash(sim) {
  let hash = 17;
  const mix = value => { hash = (Math.imul(hash, 31) + (Math.round(value * 100) | 0)) | 0; };
  for (const car of sim._cars()) { mix(car.x); mix(car.y); mix(car.angle); mix(car.role.length); mix(car.edge == null ? -1 : car.edge); }
  const counts = sim.counts();
  mix(counts.cars); mix(counts.peds); mix(counts.coins);
  return hash;
}

function tickedSim(code, bundle) {
  const sim = bundle ? createBundleSim(code, bundle) : createRoomSim(code);
  sim.addPlayer('Tester', 0, 'p1');
  for (let i = 0; i < SNAPSHOT_TICKS; i++) sim.tick();
  return sim;
}

function createBundleSim(code, bundle) {
  const context = stubs.makeSimStubs(code, 900, { setTimeout, clearTimeout, setInterval, clearInterval });
  vm.createContext(context);
  vm.runInContext(bundle, context, { timeout: 5000 });
  return context.__sim;
}

function queryPoints(world) {
  const margin = 400, spanX = world.worldW - 2 * margin, spanY = world.worldH - 2 * margin;
  return [[0.5, 0.5], [0.1, 0.1], [0.9, 0.2], [0.3, 0.8], [0.75, 0.6], [0.02, 0.97]]
    .map(([fx, fy]) => [margin + fx * spanX, margin + fy * spanY]);
}

console.log('--- edgesNear vs brute force (GABC12)');
const world = createRoomSim('GABC12');
const helpers = world._spawnBuckets(), buckets = world._spatialBuckets();
const worldInfo = world.worldInfo();
for (const radius of [150, 600, 2200]) {
  let exact = true;
  for (const [x, y] of queryPoints(worldInfo)) {
    const expected = buckets.edges.map((edge, index) => ({ edge, index }))
      .filter(({ edge }) => { const hull = helpers.edgeBucketRect(edge); return hull[0] <= x + radius && hull[2] >= x - radius && hull[1] <= y + radius && hull[3] >= y - radius; })
      .map(({ index }) => index);
    const actual = helpers.edgesNear(x, y, radius);
    if (expected.join() !== actual.join()) exact = false;
  }
  ok(exact, `edgesNear radius ${radius}: every hull within radius, nothing else, ascending`);
}
ok(helpers.edgesNear(worldInfo.worldW / 2, worldInfo.worldH / 2, 2200).length < buckets.edges.length, 'edgesNear narrows the candidate set');

console.log('--- island variants keep each helper contract (GABC12)');
const sim = tickedSim('GABC12');
const island = sim._spawnBuckets();
const centre = sim.playerState('p1');
const car = island.islandSpawnTrafficNear(centre.x, centre.y, 200, 2200);
ok(car && car.role === 'traffic' && Number.isFinite(car.x), 'islandSpawnTrafficNear returns a traffic car');
const carDistance = car ? Math.hypot(car.x - centre.x, car.y - centre.y) : Infinity;
ok(carDistance <= 2200 + 400, 'islandSpawnTrafficNear car lies near the requested ring');
const spot = island.islandRandomParkingNear(centre.x, centre.y, 150, 1800);
ok(spot && Number.isFinite(spot.x) && Number.isFinite(spot.y) && Number.isFinite(spot.angle), 'islandRandomParkingNear returns { x, y, angle }');
ok(island.islandRandomParkingNear(-99999, -99999, 10, 20) === null, 'islandRandomParkingNear returns null with no road in range');
ok(island.islandSpawnTrafficNear(-99999, -99999, 10, 20) === null, 'islandSpawnTrafficNear returns null with no road in range');
let sameNearest = true;
for (const [x, y] of queryPoints(worldInfo)) {
  const expected = island.nearestRoadSpot(x, y), actual = island.islandNearestRoadSpot(x, y);
  if (JSON.stringify(expected) !== JSON.stringify(actual)) sameNearest = false;
}
ok(sameNearest, 'islandNearestRoadSpot equals the full scan { edgeIndex, t, distance }');

console.log('--- sim runs with IS_ISLAND switched on');
const flagSwitched = BUNDLE.replace("const IS_ISLAND = String(CITY_CODE).charAt(0) === 'I';", 'const IS_ISLAND = true;');
const islandBundle = flagSwitched.replace('if (IS_ISLAND) genSpCity(); else genCity();', 'genCity();');
ok(flagSwitched !== BUNDLE, 'bundle carries the IS_ISLAND switch');
ok(islandBundle !== flagSwitched, 'bundle carries the genSpCity swap');
const islandSim = tickedSim('GABC12', islandBundle);
ok(islandSim.counts().cars > 10, `island spawn path populates traffic (${islandSim.counts().cars} cars)`);

console.log('--- P/M/G spawn path untouched');
for (const [code, expected] of Object.entries(PINNED_SNAPSHOTS)) {
  ok(snapshotHash(tickedSim(code)) === expected, `${code} ${SNAPSHOT_TICKS}-tick snapshot hash equals the pre-island value`);
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
