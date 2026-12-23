import vm from 'node:vm';
import { readSource, readCitySource, readRenderSource, extractTopLevel, createRecordingContext } from './render-test-kit.mjs';

let pass = 0, fail = 0;
const ok = (cond, msg) => { if (cond) { pass++; console.log('  OK ', msg); } else { fail++; console.log('  XX FAIL:', msg); } };

const PERIOD = 14, MAP_W = 56, MAP_H = 28, T = 32, VIEW_TILES = 8;
const DISTRICTS = { MIXED: 0, RESIDENTIAL: 1, INDUSTRIAL: 2, CHINATOWN: 3, PORT: 4, DOWNTOWN: 5, HOTEL: 6, VILLA: 7, GOLF_COURSE: 8 };
const TILES = { ROAD: 0, SIDEWALK: 1, BUILDING: 2, GRASS: 3, WATER: 4, TREE: 5, COURT: 6, ALLEY: 7, SAND: 8, QUAY: 9, PROP: 10 };
const BLOCKS = { BUILD_CAT: 0, PARK_CAT: 1, PLAZA_CAT: 2, RES_KIND: 0, OFF_KIND: 1, HOTEL_KIND: 2, CHINA_KIND: 3, VILLA_KIND: 4 };
const TILE_OF_LETTER = { g: TILES.GRASS, p: TILES.SIDEWALK, s: TILES.SAND, t: TILES.TREE };
const SOURCES = [
  'terrain', 'tiles', 'trees', 'roads', 'district-palette', 'road-districts', 'sp-city-deck', 'sp-city-shore', 'sp-city-blend',
  'sp-city-road-blend', 'sp-city-ground-field', 'sp-city-ground-edge', 'sp-city-ground-caps',
];

function createCanvas() {
  const { context } = createRecordingContext();
  context.createImageData = (width, height) => ({ width, height, data: new Uint8ClampedArray(width * height * 4) });
  return { width: 0, height: 0, getContext: () => context };
}

function createCity({ isIsland = true, leftDistrict = 'DOWNTOWN', rightDistrict = 'HOTEL', rows = [], viewLeft = 0, nodes = [], edges = [], cat = BLOCKS.BUILD_CAT } = {}) {
  const grid = new Uint8Array(MAP_W * MAP_H).fill(TILES.GRASS), { context: target, calls } = createRecordingContext();
  rows.forEach((row, y) => [...row].forEach((letter, x) => { grid[y * MAP_W + x] = TILE_OF_LETTER[letter]; }));
  const districtAt = bx => DISTRICTS[bx < 2 ? leftDistrict : rightDistrict];
  const world = vm.createContext({
    ...DISTRICTS, ...TILES, ...BLOCKS, PERIOD, MAP_W, MAP_H, T, CITY_W: MAP_W, IS_ISLAND: isIsland, TAU: Math.PI * 2,
    DISTRICT_COLS: MAP_W / PERIOD, DISTRICT_ROWS: MAP_H / PERIOD, HALF_ROAD: 2.1 * T, SW_BAND: 1.65 * T,
    ctx: target, target, camX: viewLeft * T, camY: 0, vw: VIEW_TILES * T, vh: VIEW_TILES * T, frame: 0, document: { createElement: createCanvas },
    grid, nodes, edges, gi: (x, y) => y * MAP_W + x, districtAt, spCityRenderDistrictAt: districtAt, blockCat: () => cat, blockKind: () => BLOCKS.OFF_KIND,
    registerCanvasCacheReset: () => {}, spCityGolfHazardAt: () => false, drawSpCityGolfHazards: () => {}, unlimitedBakeTime: () => true,
    spCityVillaLotGrid: new Uint8Array(MAP_W * MAP_H), spCityLand: new Uint8Array(MAP_W * MAP_H).fill(1), spCityLandmassAt: () => 1,
    SP_CITY_LANDMASS: { golf: 5, coral: 6 }, spCityBridgeDecks: [], spCityBridgeMask: null,
    visibleTileRange: () => ({ x0: viewLeft, y0: 0, x1: viewLeft + VIEW_TILES, y1: VIEW_TILES }), paintedRows: [],
    bez: (from, to, cx, cy, along) => ({ x: from.x + (to.x - from.x) * along, y: from.y + (to.y - from.y) * along }),
    drawSpCitySandTile: (px, py) => target.fillRect(px, py, T, T),
  });
  vm.runInContext(extractTopLevel(readCitySource(), 'hash2'), world);
  for (const name of SOURCES) vm.runInContext(readSource(`render/render-${name}.js`), world, { filename: `render-${name}.js` });
  vm.runInContext(`${extractTopLevel(readRenderSource(), 'drawGroundTiles')}\nconst drawGroundRow = y => paintedRows.push(y);`, world);
  const run = expression => vm.runInContext(expression, world);
  const callsOf = expression => { calls.length = 0; run(expression); return calls.map(([name, args]) => ({ name, args })); };
  return { run, callsOf };
}

const count = (calls, name) => calls.filter(call => call.name === name).length;
const isBalanced = calls => count(calls, 'save') === count(calls, 'restore');
const channelsOf = colour => colour.slice(colour.indexOf('(') + 1, -1).split(',').map(Number);

console.log('--- grass base');
{
  const { run, callsOf } = createCity();
  const firstSlice = callsOf('drawGroundTiles(0, () => false)');
  ok(count(firstSlice, 'drawImage') === 1, 'the grass base is painted once when the bake starts');
  const resumed = callsOf('drawGroundTiles(1, () => true)');
  ok(count(resumed, 'drawImage') === 0, 'a resumed bake does not paint the grass base over finished rows');
  ok(run('paintedRows.join()') === '0,1,2,3,4,5,6,7,8', 'both slices together paint every row once');
}

console.log('--- ground edges');
{
  const staircase = ['gggggggggg', 'ggggggggss', 'ggggggssss', 'gggggsssss', 'ggggssssss', 'gggsssssss', 'ggssssssss', 'gsssssssss', 'ssssssssss', 'ssssssssss'];
  const { run, callsOf } = createCity({ rows: staircase });
  const crossedTiles = JSON.parse(run(`(() => {
    const view = spCityGroundView(), tiles = [];
    for (let y = 1; y < 8; y++) for (let x = 1; x < 8; x++) {
      const edge = spCityGroundEdgeCorners(view, x, y, SP_CITY_SAND_FIELD);
      if (edge && Math.min(...edge.corners) < SP_CITY_EDGE_LEVEL && Math.max(...edge.corners) > SP_CITY_EDGE_LEVEL) tiles.push([x, y]);
    }
    return JSON.stringify(tiles);
  })()`));
  const painted = crossedTiles.map(([x, y]) => callsOf(`drawSpCityGroundEdgeTile(${x * T}, ${y * T}, ${x}, ${y})`));
  ok(painted.length >= 6 && painted.every(calls => count(calls, 'clip') >= 2 && count(calls, 'fillRect') >= 2), `every tile the edge crosses paints the other ground and the rim through a clip (${painted.length} tiles)`);
  ok(painted.every(isBalanced), 'edge painting restores the canvas state');
  ok(callsOf(`drawSpCityGroundEdgeTile(${7 * T}, ${7 * T}, 7, 7)`).length === 0, 'uniform ground paints nothing');
}

console.log('--- rounded path ends');
{
  const path = ['gggggggg', 'gggpgggg', 'gggpgggg', 'gggpgggg', 'gggpgggg', 'gggggggg'];
  const { callsOf } = createCity({ rows: path });
  const pathEnd = callsOf(`drawSpCityGroundEdgeTile(${3 * T}, ${4 * T}, 3, 4)`);
  ok(count(pathEnd, 'clip') === 1 && count(pathEnd, 'drawImage') === 1 && count(pathEnd, 'stroke') === 1, 'a one-tile path end is covered with grass through a clip and gets a rim');
  ok(count(pathEnd, 'arcTo') === 4 && isBalanced(pathEnd), 'both corners of the path end are rounded');
  ok(count(callsOf(`drawSpCityGroundEdgeTile(${3 * T}, ${3 * T}, 3, 3)`), 'arcTo') === 0, 'the middle of the path stays straight');
}

console.log('--- blended roads');
const roadNodes = [20, 28, 36].map((x, index) => ({ x: x * T, y: 10 * T, edges: [[0], [0, 1], [1]][index] }));
const roadEdges = [[0, 1], [1, 2]].map(([a, b]) => ({ a, b, cx: (roadNodes[a].x + roadNodes[b].x) / 2, cy: 10 * T, len: 8 * T }));
{
  const { run, callsOf } = createCity({ viewLeft: 24, nodes: roadNodes, edges: roadEdges });
  const roads = callsOf('drawSpCityBlendedRoads(edges)');
  ok(count(roads, 'stroke') === 3 && count(roads, 'drawImage') === 1, 'the first district is stroked directly and the second is composited over it');
  ok(run('ctx === target') && run("spCityRoadBlendState.scratch.getContext('2d').globalCompositeOperation") === 'source-over', 'the canvas and the composite mode are restored');
  run("spCityDrawTileField = () => { throw new Error('field failed'); }");
  ok(run("(() => { try { drawSpCityBlendedRoads(edges); return false; } catch (error) { return error.message === 'field failed' && ctx === target; } })()"), 'the canvas is restored when a layer fails');
}
{
  const { callsOf } = createCity({ viewLeft: 24, nodes: roadNodes, edges: roadEdges });
  const ends = callsOf('drawSpCityRoadEnds(edges)');
  ok(count(ends, 'clip') === 4 && count(ends, 'stroke') === 4 && count(ends, 'arcTo') === 8, 'both dead ends get two rounded corners and the through node none');
  ok(isBalanced(ends), 'road ends restore the canvas state');
}

console.log('--- road wear');
{
  const wearAt = (city, x) => channelsOf(city.run(`spCityRoadWearAt(${x}, 13)`));
  const island = createCity({ leftDistrict: 'INDUSTRIAL', rightDistrict: 'DOWNTOWN' });
  const alphas = Array.from({ length: MAP_W }, (_, x) => wearAt(island, x)[3]);
  const alphaStep = Math.max(...alphas.slice(1).map((alpha, index) => Math.abs(alpha - alphas[index])));
  ok(alphaStep <= 0.02, `wear opacity has no hard step between neighbouring tiles (${alphaStep.toFixed(3)})`);
  ok(wearAt(island, 2).join() === '222,212,186,0.22' && wearAt(island, 53).join() === '255,255,255,0.03', 'away from the seam each district keeps its own wear');
  const wearFills = city => city.callsOf('drawAsphaltGrain(0, 0, 27, 13)').filter(call => call.name === 'set:fillStyle').map(call => call.args[0]);
  ok(wearFills(island).includes(island.run('spCityRoadWearAt(27, 13)')), 'asphalt grain uses the blended wear on the island');
  const multiplayer = createCity({ isIsland: false, leftDistrict: 'INDUSTRIAL', rightDistrict: 'DOWNTOWN' });
  ok(wearFills(multiplayer).includes('rgba(222,212,186,.22)'), 'other maps keep the flat district wear');
}

console.log('--- paving under planters');
for (const [name, cat] of [['office', BLOCKS.BUILD_CAT], ['plaza', BLOCKS.PLAZA_CAT]]) {
  const { run, callsOf } = createCity({ rows: ['gggt'], cat });
  const planterBase = callsOf('drawPlanter(0, 0, 3, 0)').find(call => call.name === 'set:fillStyle').args[0];
  ok(run('spCityPavingFillAt(3, 0)') === planterBase, `${name} planters and the edges around them share one paving colour (${planterBase})`);
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
