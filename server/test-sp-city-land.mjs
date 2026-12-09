import vm from 'node:vm';
import { readSource } from './render-test-kit.mjs';

let pass = 0, fail = 0;
const ok = (cond, msg) => { if (cond) { pass++; console.log('  OK ', msg); } else { fail++; console.log('  XX FAIL:', msg); } };

const MAP_W = 736, MAP_H = 896, BORDER = 8;
const bundle = [
  `const MAP_W = ${MAP_W}, MAP_H = ${MAP_H};`,
  readSource('world/sp-city/sp-city-macro.js'),
  readSource('world/sp-city/sp-city-land.js'),
  '({ SP_CITY_LANDMASS, SP_CITY_LANDS, SP_CITY_BRIDGES, spCityNoise, spCityChainDistance, spCityBuildLand, spCityLandmassAt, currentLand: () => spCityLand });',
].join('\n');
const api = vm.runInContext(bundle, vm.createContext({}));
const { SP_CITY_LANDMASS, SP_CITY_LANDS, SP_CITY_BRIDGES } = api;

const land = api.spCityBuildLand();
const countOf = id => land.reduce((total, value) => total + (value === id ? 1 : 0), 0);
const landTiles = land.reduce((total, value) => total + (value ? 1 : 0), 0);
const landmassNames = Object.keys(SP_CITY_LANDMASS);

function countComponents(id) {
  const visited = new Uint8Array(land.length);
  let components = 0;
  for (let start = 0; start < land.length; start++) {
    if (land[start] !== id || visited[start]) continue;
    components++;
    const stack = [start];
    visited[start] = 1;
    while (stack.length) {
      const index = stack.pop();
      const x = index % MAP_W, y = (index - x) / MAP_W;
      const neighbors = [x > 0 && index - 1, x < MAP_W - 1 && index + 1, y > 0 && index - MAP_W, y < MAP_H - 1 && index + MAP_W];
      for (const neighbor of neighbors) {
        if (neighbor === false || visited[neighbor] || land[neighbor] !== id) continue;
        visited[neighbor] = 1;
        stack.push(neighbor);
      }
    }
  }
  return components;
}

function chainCentre({ points }) {
  const middle = Math.floor(points.length / 2);
  if (points.length % 2) return points[middle];
  const [ax, ay] = points[middle - 1], [bx, by] = points[middle];
  return [(ax + bx) / 2, (ay + by) / 2];
}

const counts = Object.fromEntries(landmassNames.map(name => [name, countOf(SP_CITY_LANDMASS[name])]));
console.log('  land tiles', landTiles, JSON.stringify(counts));

ok(landTiles > 255000 && landTiles < 285000, `land tile count ${landTiles} within 255k..285k`);
ok(land.length === MAP_W * MAP_H, 'land grid covers the whole map');
ok(api.spCityBuildLand().every((value, index) => value === land[index]), 'two builds are identical');
const rebuilt = api.spCityBuildLand();
ok(api.currentLand() === rebuilt, 'build stores the grid in the shared global');

let borderLand = 0;
for (let y = 0; y < MAP_H; y++) {
  for (let x = 0; x < MAP_W; x++) {
    const insideBorder = x >= BORDER && y >= BORDER && x < MAP_W - BORDER && y < MAP_H - BORDER;
    if (!insideBorder && land[y * MAP_W + x]) borderLand++;
  }
}
ok(borderLand === 0, '8-tile border is all sea');

const coastFaults = [];
for (let y = 1; y < MAP_H - 1; y++) for (let x = 1; x < MAP_W - 1; x++) {
  const landNeighbours = [[1, 0], [-1, 0], [0, 1], [0, -1]].filter(([dx, dy]) => land[(y + dy) * MAP_W + x + dx]).length;
  const isLand = land[y * MAP_W + x] > 0;
  if ((isLand && landNeighbours <= 1) || (!isLand && landNeighbours >= 3)) coastFaults.push([x, y]);
}
ok(coastFaults.length === 0, `no 1-tile water notch or land spike on the coast (${coastFaults.length}: ${JSON.stringify(coastFaults.slice(0, 5))})`);

for (const name of landmassNames) {
  ok(counts[name] > 0 && countComponents(SP_CITY_LANDMASS[name]) === 1, `${name} is one 4-connected component`);
}

for (const name of landmassNames) {
  SP_CITY_LANDS[name].forEach((chain, chainIndex) => {
    const [cx, cy] = chainCentre(chain);
    const found = api.spCityLandmassAt(Math.floor(cx), Math.floor(cy));
    const expected = name === 'beach' ? SP_CITY_LANDMASS.east : SP_CITY_LANDMASS[name];
    ok(found === expected, `${name} chain ${chainIndex} centre is land id ${expected} (found ${found})`);
  });
}

ok(api.spCityLandmassAt(Math.floor(0.55 * MAP_W), Math.floor(0.80 * MAP_H)) === 0, 'bay point is sea');
ok(api.spCityLandmassAt(-1, 5) === 0 && api.spCityLandmassAt(5, MAP_H) === 0, 'out of bounds reads as sea');

const insideEastShape = (x, y) => SP_CITY_LANDS.east.some(({ points, radius }) => api.spCityChainDistance(x, y, points) < radius + api.spCityNoise(x, y));
let beachInsideEast = 0;
for (let index = 0; index < land.length; index++) {
  if (land[index] !== SP_CITY_LANDMASS.beach) continue;
  if (insideEastShape(index % MAP_W, Math.floor(index / MAP_W))) beachInsideEast++;
}
ok(counts.beach > 0 && beachInsideEast === 0, 'beach tiles never overlap east');
const beachSampleX = 640, beachSampleY = Math.floor(0.25 * MAP_H);
ok(land[beachSampleY * MAP_W + beachSampleX] === SP_CITY_LANDMASS.beach, `the sand strip east of the east landmass at (${beachSampleX}, ${beachSampleY}) reads beach`);

let noiseMin = Infinity, noiseMax = -Infinity, noiseRepeatable = true;
for (let y = -50; y < 900; y += 7) {
  for (let x = -50; x < 750; x += 7) {
    const value = api.spCityNoise(x, y);
    noiseMin = Math.min(noiseMin, value);
    noiseMax = Math.max(noiseMax, value);
    if (value !== api.spCityNoise(x, y)) noiseRepeatable = false;
  }
}
ok(noiseRepeatable && noiseMin >= -8 && noiseMax <= 8 && noiseMax - noiseMin > 6, `noise deterministic within +-8 (${noiseMin.toFixed(2)}..${noiseMax.toFixed(2)})`);

ok(SP_CITY_BRIDGES.length === 5 && SP_CITY_BRIDGES.every(({ fy, fromFx, toFx }) => fy > 0 && fy < MAP_H && fromFx < toFx && toFx < MAP_W), 'five bridges in tile units');
ok(Math.abs(SP_CITY_BRIDGES[1].fy - 0.38 * MAP_H) < 1e-9 && Math.abs(SP_CITY_BRIDGES[1].toFx - 0.72 * MAP_W) < 1e-9, 'bridge rows scale with the map');

console.log(`${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
