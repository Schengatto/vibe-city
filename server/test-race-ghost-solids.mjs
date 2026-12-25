import vm from 'node:vm';
import { createRequire } from 'node:module';
import { pathAroundSolids } from './race-detour-kit.mjs';
import { TILE_BUILDING, TILE_TREE, TILE_WATER, TILE_PROP } from './race-test-kit.mjs';
import { RACE_CAR_HALF_BOX_PX, TILE_PX, clustersOf, freeLaneLine, throughLine } from './race-solid-kit.mjs';
import { driveCarAroundCluster } from './race-scrape-kit.mjs';

const require = createRequire(import.meta.url);
const { buildRaceCity, bundleContext, RACE_CODES } = require('./race-cities.js');
const { crossesSolidTiles } = require('./race-path-check.js');
const { loadPureScript } = require('./pure-scripts.js');
const { RACE_MAPS, raceMapFor } = loadPureScript('race/race-maps.js', ['RACE_MAPS', 'raceMapFor']);

let pass = 0, fail = 0;
const ok = (cond, msg) => { if (cond) { pass++; console.log('  OK ', msg); } else { fail++; console.log('  XX FAIL:', msg); } };

const BUILDING_ONLY = [TILE_BUILDING], RACE_MAP_SOLIDS = [TILE_BUILDING, TILE_TREE, TILE_WATER, TILE_PROP];
const sorted = values => [...values].sort((first, second) => first - second);
const sameSet = (first, second) => JSON.stringify(sorted(first)) === JSON.stringify(sorted(second));

console.log('1) every catalogue city');
const cities = RACE_CODES.map((code, index) => ({ code, index, city: buildRaceCity(index) }));
ok(cities.length === RACE_CODES.length && cities.every(({ city }) => city && city.track && city.view.tiles.length === city.view.columns * city.view.rows), 'every catalogue entry builds a city on the server');
const raceEntries = cities.filter(({ code }) => raceMapFor(code)), oldEntries = cities.filter(({ code }) => !raceMapFor(code));
ok(oldEntries.map(entry => entry.index).join() === '0,1,2,3' && raceEntries.map(entry => entry.index).join() === '4,5', 'entries 0-3 are the old tracks, 4-5 the race maps');
ok(oldEntries.every(({ city }) => sameSet(city.view.solidTiles, BUILDING_ONLY)), 'entries 0-3 treat only buildings as solid');
ok(raceEntries.every(({ city }) => sameSet(city.view.solidTiles, RACE_MAP_SOLIDS)), 'entries 4-5 treat building, tree, water and prop as solid');
const raceCarHalfBox = vm.runInContext('makeParked(0, 0, 0).colH', bundleContext('RACEFN'));
ok(raceCarHalfBox === RACE_CAR_HALF_BOX_PX, `the race car half collision box is ${RACE_CAR_HALF_BOX_PX} px`);
ok(cities.every(({ city }) => pathAroundSolids(city.track.path, city.view).length > 0), 'a car-sized lane around every solid tile exists on every track');

console.log('2) crossings');
const tileIndexOf = (view, kind) => view.tiles.findIndex(tile => tile === kind);
const crossing = (view, kind) => {
  const tileIndex = tileIndexOf(view, kind), column = tileIndex % view.columns, row = Math.floor(tileIndex / view.columns);
  return tileIndex < 0 ? null : [{ x: (column - 1) * TILE_PX, y: (row + 0.5) * TILE_PX }, { x: (column + 2) * TILE_PX - 1, y: (row + 0.5) * TILE_PX }];
};
for (const { code, city } of raceEntries) {
  for (const [label, kind] of [['tree', TILE_TREE], ['water', TILE_WATER], ['prop', TILE_PROP]]) {
    const samples = crossing(city.view, kind);
    ok(samples && crossesSolidTiles(samples, city.view), `${code}: a path over a ${label} tile is refused`);
    ok(samples && !crossesSolidTiles(samples, { ...city.view, solidTiles: BUILDING_ONLY }), `${code}: the same ${label} crossing passes with the old buildings-only rule`);
  }
}
for (const { code, city } of oldEntries) {
  for (const [label, kind] of [['tree', TILE_TREE], ['water', TILE_WATER]]) {
    const samples = crossing(city.view, kind);
    ok(samples && !crossesSolidTiles(samples, city.view), `${code}: a path over a ${label} tile is accepted as before`);
  }
  const samples = crossing(city.view, TILE_BUILDING);
  ok(samples && crossesSolidTiles(samples, city.view), `${code}: a path over a building is refused as before`);
}

console.log('3) edge of the free lane');
for (const { code, city } of raceEntries) {
  const clusters = clustersOf(RACE_MAPS[code].obstacles);
  const path = city.track.path;
  const edgeAccepted = clusters.filter(cluster => !crossesSolidTiles(freeLaneLine(cluster, path), city.view)).length;
  const throughRefused = clusters.filter(cluster => crossesSolidTiles(throughLine(cluster, path), city.view)).length;
  const throughAcceptedByOldRule = clusters.filter(cluster => !crossesSolidTiles(throughLine(cluster, path), { ...city.view, solidTiles: BUILDING_ONLY })).length;
  ok(clusters.length > 0, `${code}: ${clusters.length} obstacle clusters to check`);
  ok(edgeAccepted === clusters.length, `${code}: a path ${raceCarHalfBox} px from the obstacles on the free side is accepted at all ${clusters.length} clusters (${edgeAccepted})`);
  ok(throughRefused === clusters.length, `${code}: a path straight through is refused at all ${clusters.length} clusters (${throughRefused})`);
  ok(throughAcceptedByOldRule === clusters.length, `${code}: the old buildings-only rule would have let all ${clusters.length} through (${throughAcceptedByOldRule})`);
}

console.log('4) the real car scrapes along an obstacle cluster');
for (const { code, index, city } of raceEntries) {
  const clusters = clustersOf(RACE_MAPS[code].obstacles);
  const cluster = clusters.sort((first, second) => second.length - first.length)[0];
  const drive = driveCarAroundCluster({ code, index, cluster, city });
  ok(drive.samples.length > 20, `${code}: the car drove ${drive.samples.length} ghost samples (${drive.frames} frames)`);
  ok(drive.closestGapPx <= 1, `${code}: the car box came within 1 px of the obstacle (${drive.closestGapPx.toFixed(2)} px)`);
  ok(drive.hitFrames > 0, `${code}: the real collision code stopped the car against it (${drive.hitFrames} frames)`);
  ok(drive.passedCluster, `${code}: the car went past the cluster`);
  ok(drive.turnedRoundCorner, `${code}: the car turned round the corner into the lane behind the obstacle`);
  ok(!crossesSolidTiles(drive.samples, city.view), `${code}: the server accepts the path of the real car`);
}

console.log(`\n${fail === 0 ? '✅' : '❌'}  ${pass} ok, ${fail} fail`);
process.exit(fail === 0 ? 0 : 1);
