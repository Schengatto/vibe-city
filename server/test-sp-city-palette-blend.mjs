import vm from 'node:vm';
import { readSource } from './render-test-kit.mjs';

let pass = 0, fail = 0;
const ok = (cond, msg) => { if (cond) { pass++; console.log('  OK ', msg); } else { fail++; console.log('  XX FAIL:', msg); } };

const PERIOD = 14, MAP_W = 56, MAP_H = 28, T = 32;
const DISTRICTS = { MIXED: 0, RESIDENTIAL: 1, INDUSTRIAL: 2, CHINATOWN: 3, PORT: 4, DOWNTOWN: 5, HOTEL: 6, VILLA: 7, GOLF_COURSE: 8 };
const TILES = { ROAD: 0, SIDEWALK: 1, BUILDING: 2, GRASS: 3, WATER: 4, TREE: 5, COURT: 6, ALLEY: 7, SAND: 8 };
const SOURCES = [
  'render-district-palette', 'render-road-districts', 'render-sp-city-shore', 'render-sp-city-blend',
  'render-sp-city-road-blend', 'render-sp-city-ground-field', 'render-sp-city-ground-edge',
];

function createCity({ isIsland, districtAt, rows = [] }) {
  const grid = new Uint8Array(MAP_W * MAP_H).fill(TILES.GRASS);
  rows.forEach((row, y) => [...row].forEach((tile, x) => { grid[y * MAP_W + x] = { g: TILES.GRASS, p: TILES.SIDEWALK, s: TILES.SAND }[tile]; }));
  const context = vm.createContext({
    ...DISTRICTS, ...TILES, PERIOD, MAP_W, MAP_H, T, IS_ISLAND: isIsland, DISTRICT_COLS: MAP_W / PERIOD, DISTRICT_ROWS: MAP_H / PERIOD,
    camX: 0, camY: 0, vw: 8 * T, vh: 8 * T, grid, gi: (x, y) => y * MAP_W + x,
    districtAt, spCityRenderDistrictAt: districtAt, roadTileDistrict: districtAt,
    registerCanvasCacheReset: () => {}, spCityGolfHazardAt: () => false,
    visibleTileRange: () => ({ x0: 0, y0: 0, x1: 8, y1: 8 }), smoothNoise: () => 0.5,
  });
  for (const name of SOURCES) vm.runInContext(readSource(`render/${name}.js`), context, { filename: `${name}.js` });
  return expression => vm.runInContext(expression, context);
}

const rgbOf = colour => colour.startsWith('#') ? [1, 3, 5].map(start => parseInt(colour.slice(start, start + 2), 16)) : colour.match(/\d+/g).map(Number);
const largestStep = colours => Math.max(...colours.slice(1).flatMap((colour, index) => colour.map((channel, c) => Math.abs(channel - colours[index][c]))));
const columnDistricts = bx => bx < 2 ? DISTRICTS.DOWNTOWN : DISTRICTS.HOTEL;
const crossing = Array.from({ length: MAP_W }, (_, x) => x);

console.log('--- palette colours fade between district cells on the single-player city');
const island = createCity({ isIsland: true, districtAt: columnDistricts });
for (const key of ['sidewalk', 'alley', 'road']) {
  const blended = crossing.map(x => rgbOf(island(`districtColorAt(${x}, 13, '${key}')`)));
  const hardStep = largestStep([DISTRICTS.DOWNTOWN, DISTRICTS.HOTEL].map(id => rgbOf(island(`DISTRICT_PALETTE[${id}].${key}`))));
  ok(largestStep(blended) <= Math.ceil(hardStep / PERIOD) + 1, `${key}: no hard step between neighbouring tiles (${largestStep(blended)} against ${hardStep})`);
  ok(largestStep([blended[0], rgbOf(island(`DISTRICT_PALETTE[DOWNTOWN].${key}`))]) === 0, `${key}: far from the seam the district keeps its own colour`);
}
const court = crossing.map(x => rgbOf(island(`spCityBlendedCourtColor(${x}, 13, '#4d5058')`)));
ok(largestStep(court) <= 12, 'court: no hard step between neighbouring tiles');
ok(rgbOf(island("roadColorAt(27, 13)")).join() === rgbOf(island("districtColorAt(27, 13, 'road')")).join(), 'road tiles use the blended colour');

console.log('--- grass tint is one continuous surface');
const tintAt = (city, x) => city(`(() => { const data = [0, 0, 0, 0]; spCityWriteGrassTint(data, 0, ${x}, 13); return data; })()`);
const tints = crossing.map(x => Array.from(tintAt(island, x)).slice(0, 3));
ok(largestStep(tints) <= 6, `grass changes by at most 6 levels per tile (${largestStep(tints).toFixed(1)})`);
const [darkGrass, lightGrass] = JSON.parse(island('JSON.stringify(DISTRICT_PALETTE[DOWNTOWN].grass)'));
ok(tints[0].every((channel, c) => Math.abs(channel - (darkGrass[c] + lightGrass[c]) / 2) < 1e-6), 'grass keeps the district range away from seams');

console.log('--- road layers composite to the blend weights');
const shares = JSON.parse(island(`(() => {
  const districts = [DOWNTOWN, HOTEL];
  return JSON.stringify([10, 20, 27, 28, 35, 50].map(x => {
    const top = spCityLayerAlpha(districts, 1, x, 13);
    const wanted = spCityBlendWeights(x + 0.5, 13.5).filter(([district]) => district === HOTEL).reduce((sum, [, weight]) => sum + weight, 0);
    return Math.abs(top - wanted);
  }));
})()`));
ok(shares.every(difference => difference < 1e-9), 'the masked layer covers exactly its share of the road');

console.log('--- other maps keep the flat district palette');
const multiplayer = createCity({ isIsland: false, districtAt: columnDistricts });
ok(crossing.every(x => multiplayer(`districtColorAt(${x}, 13, 'sidewalk') === DISTRICT_PALETTE[districtOfTile(${x}, 13)].sidewalk`)), 'sidewalks are not blended off the island');

console.log('--- ground edges');
const beach = createCity({ isIsland: true, districtAt: columnDistricts, rows: ['ggggssssss', 'ggggssssss', 'ppppssssss', 'ggggssssss', 'ggggssssss', 'ggggssssss'] });
const paintedUnderSand = (x, y) => beach(`spCityKindUnderSand(spCityGroundView(), ${x}, ${y})`);
ok(paintedUnderSand(4, 1) === beach('SP_CITY_GROUND.grass'), 'sand beside grass sits on grass');
const cove = createCity({ isIsland: true, districtAt: columnDistricts, rows: ['ggggssssss', 'ppppssssss', 'gggggsssss', 'gggggsssss'] });
ok(cove('spCityKindUnderSand(spCityGroundView(), 4, 1)') === cove('SP_CITY_GROUND.grass'), 'grass wins over paving at the same distance');
ok(cove('spCityKindUnderSand(spCityGroundView(), 3, 1)') === cove('SP_CITY_GROUND.paving'), 'tiles that are not sand keep their own kind');
const missedEdges = city => city(`(() => {
  const view = spCityGroundView();
  let missed = 0;
  for (const field of [SP_CITY_SAND_FIELD, SP_CITY_GRASS_FIELD]) for (let y = 0; y <= 8; y++) for (let x = 0; x <= 8; x++) {
    if (spCityGroundEdgeCorners(view, x, y, field) && !field.isMixedNear(view, spCityViewIndex(view, x, y))) missed++;
  }
  return missed;
})()`);
ok(missedEdges(beach) === 0 && missedEdges(cove) === 0, 'the uniform-ground shortcut never skips a tile that has an edge');
ok(cove('SP_CITY_SAND_FIELD.isMixedNear(spCityGroundView(), spCityViewIndex(spCityGroundView(), 0, 7))') === false, 'uniform ground takes the shortcut');

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
