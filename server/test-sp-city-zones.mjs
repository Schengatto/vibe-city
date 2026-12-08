import vm from 'node:vm';
import runtime from './sim-runtime.js';
import stubs from '../js/sim/sim-stubs.js';

const { BUNDLE } = runtime;

let pass = 0, fail = 0;
const ok = (cond, msg) => { if (cond) { pass++; console.log('  OK ', msg); } else { fail++; console.log('  XX FAIL:', msg); } };

const MAP_W = 736, MAP_H = 896, PERIOD = 14;

function bundleContext(code) {
  const context = stubs.makeSimStubs(code, 900, { setTimeout, clearTimeout, setInterval, clearInterval });
  vm.createContext(context);
  vm.runInContext(BUNDLE, context, { timeout: 30000 });
  return expression => vm.runInContext(expression, context);
}

const read = bundleContext('ISLAND');
const ids = read('({ MIXED, RESIDENTIAL, INDUSTRIAL, CHINATOWN, PORT, DOWNTOWN, HOTEL, VILLA, GOLF_COURSE })');
const zoneAt = (fx, fy) => read(`spCityZoneAt(${Math.floor(fx * MAP_W)}, ${Math.floor(fy * MAP_H)})`);
const landmassAt = (fx, fy) => read(`spCityLandmassAt(${Math.floor(fx * MAP_W)}, ${Math.floor(fy * MAP_H)})`);

console.log('--- district ids');
ok(new Set(Object.values(ids)).size === 9, 'the nine district ids are distinct');
ok(ids.HOTEL === 6 && ids.VILLA === 7 && ids.GOLF_COURSE === 8, 'HOTEL, VILLA and GOLF_COURSE are 6, 7 and 8');
ok(read('DISTRICT_KINDS.length') === 9 && read('DISTRICT_KINDS[GOLF_COURSE]') === -1, 'DISTRICT_KINDS covers every district');

console.log('--- zone at each chain centre');
const chainCentres = [
  ['Downtown', 0.33, 0.22, ids.DOWNTOWN],
  ['Chinatown', 0.31, 0.40, ids.CHINATOWN],
  ['Residential', 0.33, 0.58, ids.RESIDENTIAL],
  ['Industrial', 0.19, 0.64, ids.INDUSTRIAL],
  ['Port', 0.31, 0.74, ids.PORT],
  ['North Point', 0.75, 0.06, ids.MIXED],
  ['Palm Grove', 0.78, 0.40, ids.RESIDENTIAL],
  ['Ocean Beach', 0.72, 0.86, ids.HOTEL],
  ['Coral', 0.53, 0.57, ids.VILLA],
  ['Golf', 0.59, 0.375, ids.GOLF_COURSE],
  ['Pelican', 0.555, 0.15, ids.MIXED],
];
for (const [name, fx, fy, expected] of chainCentres) {
  ok(landmassAt(fx, fy) !== 0, `${name} centre is land`);
  ok(zoneAt(fx, fy) === expected, `${name} centre zone is ${expected} (got ${zoneAt(fx, fy)})`);
}

console.log('--- east rules');
ok(read('spCityZoneAt(4, 4)') === ids.MIXED, 'a sea tile is MIXED');
const eastHotelNearBeach = read(`(() => {
  let found = 0;
  for (let ty = Math.floor(0.30 * MAP_H); ty < Math.floor(0.63 * MAP_H); ty++) for (let tx = 0; tx < MAP_W; tx++) {
    if (spCityLandmassAt(tx, ty) === SP_CITY_LANDMASS.east && spCityZoneAt(tx, ty) === HOTEL) found++;
  }
  return found;
})()`);
ok(eastHotelNearBeach > 0, `east land within reach of the beach is HOTEL (${eastHotelNearBeach} tiles)`);
const eastFarFromBeachNotHotel = read(`(() => {
  let wrong = 0;
  for (let ty = Math.floor(0.30 * MAP_H); ty < Math.floor(0.63 * MAP_H); ty++) for (let tx = 0; tx < MAP_W; tx++) {
    if (spCityLandmassAt(tx, ty) !== SP_CITY_LANDMASS.east) continue;
    let near = false;
    for (let dy = -24; dy <= 24 && !near; dy++) for (let dx = -24; dx <= 24 && !near; dx++) {
      near = spCityLandmassAt(tx + dx, ty + dy) === SP_CITY_LANDMASS.beach;
    }
    if ((spCityZoneAt(tx, ty) === HOTEL) !== near) wrong++;
  }
  return wrong;
})()`);
ok(eastFarFromBeachNotHotel === 0, `east HOTEL matches the 24-tile beach reach exactly (${eastFarFromBeachNotHotel} mismatches)`);

console.log('--- districts and buildings');
const gridMismatches = read(`(() => {
  let wrong = 0;
  for (let by = 0; by < DISTRICT_ROWS; by++) for (let bx = 0; bx < DISTRICT_COLS; bx++) {
    if (districtAt(bx, by) !== spCityZoneAt(Math.min(MAP_W - 1, bx * PERIOD + PERIOD / 2 | 0), Math.min(MAP_H - 1, by * PERIOD + PERIOD / 2 | 0))) wrong++;
  }
  return wrong;
})()`);
ok(gridMismatches === 0, `every district cell equals the zone at its centre tile (${gridMismatches} mismatches)`);
ok(read('districtSeeds.length') === 0, 'no Voronoi district seeds are placed');
const buildingCheck = read(`(() => {
  let wrong = 0;
  const districtsSeen = new Set();
  for (const b of bldgs) {
    const midx = (b.x0 + b.x1) >> 1, midy = (b.y0 + b.y1) >> 1;
    const bx = Math.floor(midx / PERIOD), by = Math.floor(midy / PERIOD);
    const expected = spCityZoneAt(Math.min(MAP_W - 1, bx * PERIOD + PERIOD / 2 | 0), Math.min(MAP_H - 1, by * PERIOD + PERIOD / 2 | 0));
    districtsSeen.add(b.district);
    if (b.district !== expected) wrong++;
  }
  return { wrong, count: bldgs.length, kinds: districtsSeen.size, invalidKind: bldgs.filter(b => !(b.kind >= 0 && b.kind <= 3)).length };
})()`);
ok(buildingCheck.count > 1000, `buildings exist (${buildingCheck.count})`);
ok(buildingCheck.wrong === 0, `every building district equals the zone of its cell (${buildingCheck.wrong} mismatches)`);
ok(buildingCheck.kinds >= 6, `buildings span several districts (${buildingCheck.kinds})`);
ok(buildingCheck.invalidKind === 0, 'every building has a valid kind, including golf course blocks');

console.log('--- P/M/G untouched');
for (const code of ['PABC12', 'GABC12']) {
  const readCity = bundleContext(code);
  ok(readCity('districtSeeds.length') > 0, `${code} still seeds Voronoi districts`);
  ok(readCity('Array.from(districtGrid).every(id => id <= DOWNTOWN)'), `${code} uses only the original districts`);
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
