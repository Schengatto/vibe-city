import vm from 'node:vm';
import runtime from './sim-runtime.js';
import stubs from '../js/sim/sim-stubs.js';

const { BUNDLE } = runtime;

let pass = 0, fail = 0;
const ok = (cond, msg) => { if (cond) { pass++; console.log('  OK ', msg); } else { fail++; console.log('  XX FAIL:', msg); } };

const TICKS = 1500, SAMPLE_EVERY = 25, MIN_CARS = 6, GATE_RADIUS = 1200;

function bundleContext(code) {
  const context = stubs.makeSimStubs(code, 900, { setTimeout, clearTimeout, setInterval, clearInterval });
  vm.createContext(context);
  vm.runInContext(BUNDLE, context, { timeout: 30000 });
  return expression => vm.runInContext(expression, context);
}

const FIND_NODE = `(landmass => {
  const node = nodes.find(candidate => {
    const tx = Math.floor(candidate.x / T), ty = Math.floor(candidate.y / T);
    return spCityLandmassAt(tx, ty) === landmass && !spCityOnBridge(tx, ty) && !spCityEdgeIsHostile(candidate.edges[0]);
  });
  return node ? { x: node.x, y: node.y } : null;
})`;

const SIMULATE = (spot, ticks, sampleEvery) => `(() => {
  const spot = ${JSON.stringify(spot)};
  const id = __sim.addPlayer('Tester', 0, 'p1');
  const walker = __sim._player(id);
  walker.x = spot.x; walker.y = spot.y; walker.rx = spot.x; walker.ry = spot.y; walker.hasReport = true;
  walker.wanted = 3; walker.wantedHeat = 3; walker.crimeCd = ${ticks * 4};
  const tally = { samples: 0, pedSamples: 0, carSamples: 0, copSamples: 0, wet: [], bridgeCars: 0, maxCars: 0, nearSpotCars: 0 };
  const wetTile = entity => tileAt(Math.floor(entity.x / T), Math.floor(entity.y / T)) === WATER;
  const record = (kind, entity) => { if (wetTile(entity)) tally.wet.push({ kind, role: entity.role, x: Math.round(entity.x), y: Math.round(entity.y), tick: tally.samples }); };
  for (let tick = 1; tick <= ${ticks}; tick++) {
    __sim.tick();
    if (tick % ${sampleEvery}) continue;
    tally.samples++;
    for (const ped of peds) { tally.pedSamples++; if (ped.role === 'cop') tally.copSamples++; record(ped.role === 'cop' ? 'cop' : 'ped', ped); }
    for (const car of cars) {
      tally.carSamples++;
      if (car.role === 'police') tally.copSamples++;
      record(car.role === 'police' ? 'cop' : 'car', car);
      if (car.edge != null && spCityBridgeEdgeSet.has(car.edge)) tally.bridgeCars++;
    }
    tally.maxCars = Math.max(tally.maxCars, cars.length);
  }
  tally.finalCars = cars.length;
  tally.finalPeds = peds.length;
  tally.nearSpotCars = cars.filter(car => Math.hypot(car.x - spot.x, car.y - spot.y) < ${GATE_RADIUS}).length;
  return tally;
})()`;

const probe = bundleContext('ISLAND');
const gate = probe('(() => { const node = nodes[spCityPelicanGateNode]; return { x: node.x, y: node.y }; })()');
const positions = [
  ['fixed spawn', probe('spCitySpawnPoint()')],
  ['east island', probe(`${FIND_NODE}(SP_CITY_LANDMASS.east)`)],
  ['Coral Key', probe(`${FIND_NODE}(SP_CITY_LANDMASS.coral)`)],
  ['Pelican gate approach', gate],
  ['bridge deck', probe('edgePos(edges[[...spCityBridgeEdgeSet].find(edgeIndex => !spCityEdgeTouchesGate(edgeIndex))], 0.5)')],
];

let totalBridgeCars = 0, totalCopSamples = 0;
for (const [name, spot] of positions) {
  console.log(`--- ${name}`);
  ok(spot && Number.isFinite(spot.x) && Number.isFinite(spot.y), `${name} position found`);
  if (!spot) continue;
  const tally = bundleContext('ISLAND')(SIMULATE(spot, TICKS, SAMPLE_EVERY));
  console.log(`  spot (${Math.round(spot.x)}, ${Math.round(spot.y)}): ${tally.samples} samples, ${tally.pedSamples} ped, ${tally.carSamples} car, ${tally.copSamples} cop observations, final ${tally.finalCars} cars / ${tally.finalPeds} peds, ${tally.nearSpotCars} cars within ${GATE_RADIUS}, ${tally.bridgeCars} bridge-edge car observations`);
  ok(tally.pedSamples > 0 && tally.carSamples > 0, `${name}: peds and cars were sampled`);
  if (spot === gate) console.log(`  gate census: ${tally.finalPeds} peds, ${tally.finalCars} cars, ${tally.copSamples} cop observations (cop check skipped here)`);
  else ok(tally.copSamples > 0, `${name}: cops were sampled (${tally.copSamples})`);
  ok(tally.wet.length === 0, `${name}: nothing stands on water${tally.wet.length ? ` (${JSON.stringify(tally.wet.slice(0, 5))}, ${tally.wet.length} total)` : ''}`);
  if (spot === gate) ok(tally.nearSpotCars >= 1, `${name}: at least one car near the gate (${tally.nearSpotCars})`);
  else ok(tally.finalCars >= MIN_CARS, `${name}: at least ${MIN_CARS} cars exist (${tally.finalCars})`);
  totalBridgeCars += tally.bridgeCars;
  totalCopSamples += tally.copSamples;
}

console.log('--- bridges');
ok(totalBridgeCars > 0, `at least one car drove a bridge edge over all runs (${totalBridgeCars} observations)`);
ok(totalCopSamples > 0, `cops were observed over all runs (${totalCopSamples})`);

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
