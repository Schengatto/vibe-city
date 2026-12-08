import vm from 'node:vm';
import runtime from './sim-runtime.js';
import stubs from '../js/sim/sim-stubs.js';

const { BUNDLE, createRoomSim } = runtime;

let pass = 0, fail = 0;
const ok = (cond, msg) => { if (cond) { pass++; console.log('  OK ', msg); } else { fail++; console.log('  XX FAIL:', msg); } };

const T = 32, MAP_W = 736, MAP_H = 896, SEA_BORDER = 8, BRIDGE_BAND = 4, VERGE = 2;
const islandOptions = { timeout: 30000 };

function bundleContext(code) {
  const context = stubs.makeSimStubs(code, 900, { setTimeout, clearTimeout, setInterval, clearInterval });
  vm.createContext(context);
  vm.runInContext(BUNDLE, context, islandOptions);
  return expression => vm.runInContext(expression, context);
}

function timedSim(code) {
  const startedAt = performance.now();
  const sim = createRoomSim(code, islandOptions);
  return { sim, ms: performance.now() - startedAt };
}

console.log('--- size and determinism');
createRoomSim('GABC12');
const cityRuns = [timedSim('GABC12'), timedSim('GABC12')];
const islandRuns = [timedSim('ISLAND'), timedSim('ISLAND')];
const info = islandRuns[0].sim.worldInfo();
ok(info.worldW === MAP_W * T && info.worldH === MAP_H * T, `the island world is ${MAP_W}x${MAP_H} tiles`);
ok(info.isIsland === true, 'the island code turns island mode on');
ok(islandRuns[0].sim._worldDigest() === islandRuns[1].sim._worldDigest(), 'two island sims give the same world digest');

console.log('--- tiles');
const read = bundleContext('ISLAND');
const { WATER, ROAD, SIDEWALK, BUILDING } = read('({ WATER, ROAD, SIDEWALK, BUILDING })');
const grid = read('grid'), land = read('spCityLand'), bridgeRowYs = read('spCityBridgeRows.map(j => rowY[j])');
const tileOf = (x, y) => grid[y * MAP_W + x];
const isSea = (x, y) => x < 0 || y < 0 || x >= MAP_W || y >= MAP_H || land[y * MAP_W + x] === 0;
const inBridgeBand = y => bridgeRowYs.some(rowYpx => Math.abs((y + 0.5) * T - rowYpx) <= BRIDGE_BAND * T);

let borderIsWater = true;
for (let y = 0; y < MAP_H; y++) for (let x = 0; x < MAP_W; x++) {
  const edgeDistance = Math.min(x, y, MAP_W - 1 - x, MAP_H - 1 - y);
  if (edgeDistance < SEA_BORDER && tileOf(x, y) !== WATER) borderIsWater = false;
}
ok(borderIsWater, `the ${SEA_BORDER}-tile border is all WATER`);

const pavedOrBuilt = new Set([ROAD, SIDEWALK, BUILDING]);
let strayTiles = 0;
for (let y = 0; y < MAP_H; y++) for (let x = 0; x < MAP_W; x++) {
  if (pavedOrBuilt.has(tileOf(x, y)) && isSea(x, y) && !inBridgeBand(y)) strayTiles++;
}
ok(strayTiles === 0, `no road, sidewalk or building on the sea outside a bridge band (${strayTiles} stray)`);

const nearSea = (x, y) => {
  for (let dy = -VERGE; dy <= VERGE; dy++) for (let dx = -VERGE; dx <= VERGE; dx++) if (isSea(x + dx, y + dy)) return true;
  return false;
};
let buildingTiles = 0, coastalBuildings = 0;
for (let y = 0; y < MAP_H; y++) for (let x = 0; x < MAP_W; x++) {
  if (tileOf(x, y) !== BUILDING) continue;
  buildingTiles++;
  if (nearSea(x, y)) coastalBuildings++;
}
ok(buildingTiles > 50000, `the city is built up (${buildingTiles} building tiles)`);
ok(coastalBuildings === 0, `every building tile is land at least ${VERGE} tiles from water (${coastalBuildings} too close)`);

console.log('--- rail');
ok(read('RAIL_ENABLED') === false, 'RAIL_ENABLED is false for ISLAND');
for (const code of ['PABC12', 'MABC12', 'GABC12']) ok(bundleContext(code)('RAIL_ENABLED') === true, `RAIL_ENABLED is true for ${code}`);

console.log('--- generation time');
const cityMs = Math.min(...cityRuns.map(run => run.ms)), islandMs = Math.min(...islandRuns.map(run => run.ms));
ok(islandMs <= 2.5 * cityMs, `ISLAND gen ${islandMs.toFixed(0)} ms is at most 2.5x GABC12 ${cityMs.toFixed(0)} ms`);
ok(islandMs <= 15000, `ISLAND gen ${islandMs.toFixed(0)} ms is at most 15 s`);

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
