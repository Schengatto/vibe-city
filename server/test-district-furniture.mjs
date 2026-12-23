import vm from 'node:vm';
import { readSource, readCitySource, readRenderSource, extractTopLevel, createRecordingContext } from './render-test-kit.mjs';

let pass = 0, fail = 0;
const ok = (cond, msg) => { if (cond) { pass++; console.log('  OK ', msg); } else { fail++; console.log('  XX FAIL:', msg); } };

const CITY = readCitySource(), RENDER = readRenderSource(), CORE = readSource('core/core.js');
const PRELUDE = [
  [CORE, 'TAU'], [CITY, 'T'], [CITY, 'PERIOD'], [CITY, 'HALF_ROAD'], [CITY, 'ROAD'], [CITY, 'MIXED'], [CITY, 'RES_KIND'],
  [CITY, 'BUILD_CAT'], [CITY, 'hash2'], [RENDER, 'SW_BAND'], [RENDER, 'WATER_SIDES'], [RENDER, 'DISTRICT_PALETTE'],
  [RENDER, 'FLOWER_COLS'], [RENDER, 'BROADLEAF_PALETTES'], [RENDER, 'BLOSSOM_PALETTES'], [RENDER, 'CONIFER_PALETTE'],
  [RENDER, 'tileRandom'], [RENDER, 'smoothNoise'], [RENDER, 'grassColor'], [RENDER, 'drawGrass'], [RENDER, 'drawPavingSlabs'],
  [RENDER, 'districtCourtFill'], [RENDER, 'tracePolygon'], [RENDER, 'fillPolygon'], [RENDER, 'drawGrassQuarters'], [RENDER, 'treeOnSpCityLawn'], [RENDER, 'treeInPlanter'],
  [RENDER, 'planterPavingFillAt'], [RENDER, 'drawPlanter'], [RENDER, 'drawTreeShadow'], [RENDER, 'canopyLobes'], [RENDER, 'fillLobes'],
  [RENDER, 'drawBroadleaf'], [RENDER, 'drawConifer'], [RENDER, 'drawTreeOnTile'], [RENDER, 'paintOffDecks'], [RENDER, 'edgeDistrict'],
].map(([source, name]) => extractTopLevel(source, name)).join('\n');
const FURNITURE_FILES = ['render/render-district-furniture.js', 'render/render-street-furniture.js'];
const SIZE = 12, KERB = 2.1 * 32 + 3.5, RIBBON = 2.1 * 32 + 1.65 * 32;

function createWorld({ rows = [[3]], districtOf = () => 0, rowY = [], colX = [], nodes = [], edges = [], paintDistrict = 0, cat = 1 } = {}) {
  const recorder = createRecordingContext();
  const world = vm.createContext({ ctx: recorder.context, Math, rows, districtOf, rowY, colX, nodes, edges, paintDistrict, cat });
  vm.runInContext(`${PRELUDE}
    const MAP_H = rows.length, MAP_W = rows[0].length, CITY_W = MAP_W, IS_ISLAND = false;
    const tileAt = (x, y) => x < 0 || y < 0 || x >= MAP_W || y >= MAP_H ? BUILDING : rows[y][x];
    const districtOfTile = (x, y) => districtOf(x, y);
    const blockCat = () => cat, blockKind = () => RES_KIND;
    const paintByDistrict = paint => paint(paintDistrict);
    const edgeVisible = () => true;
    const edgesInView = () => edges, bucketItemsInView = (buckets, items) => items, worldNodeBuckets = null;
    let camX = 0, camY = 0, vw = 1200, vh = 1200;`, world);
  for (const file of FURNITURE_FILES) vm.runInContext(readSource(file), world);
  return { recorder, run: code => vm.runInContext(code, world) };
}
const fillStyles = calls => calls.filter(([name]) => name === 'set:fillStyle').map(([, [value]]) => value);
const drawnWith = (calls, drawCall) => {
  let style = null;
  const drawn = [];
  for (const [name, args] of calls) {
    if (name === 'set:fillStyle' || name === 'set:strokeStyle') style = args[0];
    if (name === drawCall) drawn.push({ style, args });
  }
  return drawn;
};
const onAsphalt = ([x, y], centre = 600) => Math.abs(y - centre) < KERB || Math.abs(x - centre) < KERB;
const inRibbon = ([x, y], centre = 600) => Math.abs(y - centre) <= RIBBON || Math.abs(x - centre) <= RIBBON;

console.log('1) court furniture per district');
{
  const ROWS = Array.from({ length: SIZE }, (_, y) => Array(SIZE).fill(y < 4 ? 0 : y === 4 ? 1 : 7));
  const courtDraw = district => {
    const world = createWorld({ rows: ROWS, districtOf: () => district, rowY: [64] });
    for (let y = 5; y < SIZE; y++) for (let x = 0; x < SIZE; x++) world.run(`drawDistrictFurniture(COURT, ${x * 32}, ${y * 32}, ${x}, ${y})`);
    return { world, calls: world.recorder.calls, fills: new Set(fillStyles(world.recorder.calls)) };
  };
  const residential = courtDraw(1), industrial = courtDraw(2), midtown = courtDraw(0), downtown = courtDraw(5), port = courtDraw(4);
  const { HEDGE_COLOR, PALLET_COLOR, CHAIN_POST_COLOR, POOL_WATER_COLOR } = residential.world.run('({ HEDGE_COLOR, PALLET_COLOR, CHAIN_POST_COLOR, POOL_WATER_COLOR })');
  ok(residential.fills.has(HEDGE_COLOR), 'Residential court draws the hedge colour');
  const hedges = drawnWith(residential.calls, 'fillRect').filter(({ style }) => style === HEDGE_COLOR);
  ok(hedges.some(({ args }) => args[1] === 64 + RIBBON) && hedges.every(({ args }) => args[1] >= 64 + RIBBON),
    'hedge starts at the sidewalk ribbon edge, never under it');
  ok(residential.fills.has(POOL_WATER_COLOR), 'Residential inner court gets a pool');
  ok(industrial.fills.has(PALLET_COLOR) && industrial.fills.has(CHAIN_POST_COLOR), 'Industrial court draws pallets and fence posts');
  ok(!industrial.fills.has(HEDGE_COLOR) && !residential.fills.has(PALLET_COLOR), 'details stay in their district');
  ok(midtown.calls.length === 0, 'Midtown court draws nothing extra');
  ok(![downtown, port].some(({ fills }) => fills.has(HEDGE_COLOR) || fills.has(PALLET_COLOR) || fills.has(POOL_WATER_COLOR)), 'Downtown and Port courts get no hedges, pallets or pools');
  const grassWorld = createWorld({ rows: ROWS.map(row => row.map(tile => tile === 7 ? 3 : tile)), districtOf: () => 1, rowY: [64] });
  grassWorld.run('drawDistrictFurniture(GRASS, 0, 160, 0, 5)');
  ok(fillStyles(grassWorld.recorder.calls).includes(HEDGE_COLOR), 'Residential grass lot edge gets the hedge too');
  const roadless = createWorld({ rows: ROWS, districtOf: () => 1 });
  roadless.run('drawDistrictFurniture(COURT, 0, 160, 0, 5)');
  ok(!fillStyles(roadless.recorder.calls).includes(HEDGE_COLOR), 'no hedge without a road line to measure from');
}

const CROSS_NODES = [{ x: 600, y: 600, edges: [0, 1, 2, 3] }, { x: 0, y: 600, edges: [0] }, { x: 1200, y: 600, edges: [1] }, { x: 600, y: 0, edges: [2] }, { x: 600, y: 1200, edges: [3] }];
const CROSS_EDGES = [1, 2, 3, 4].map(b => ({ a: 0, b, len: 600 }));
const crossWorld = (paintDistrict, districtOf = () => paintDistrict) => createWorld({ nodes: CROSS_NODES, edges: CROSS_EDGES, paintDistrict, districtOf });

console.log('2) street furniture after the roads');
{
  const port = crossWorld(4);
  port.run('drawStreetFurniture()');
  const portColor = port.run('PORT_LINE_COLOR');
  const portPoints = drawnWith(port.recorder.calls, 'lineTo').concat(drawnWith(port.recorder.calls, 'moveTo')).filter(({ style }) => style === portColor);
  ok(portPoints.length === 16, `Port paints two yellow lines along each street (${portPoints.length / 2} segments)`);
  ok(portPoints.every(({ args }) => !onAsphalt(args) && inRibbon(args)), 'Port lines stay inside the visible sidewalk band');
  const downtown = crossWorld(5);
  downtown.run('drawStreetFurniture()');
  const planterColor = downtown.run('CORNER_PLANTER_COLOR');
  ok(drawnWith(downtown.recorder.calls, 'fillRect').filter(({ style }) => style === planterColor).length === 4, 'Downtown puts a planter on each of the 4 corners');
  const downtownArcs = drawnWith(downtown.recorder.calls, 'arc');
  ok(downtownArcs.length > 4 && downtownArcs.every(({ args }) => !onAsphalt([args[0] + args[2], args[1] + args[2]]) && !onAsphalt([args[0] - args[2], args[1] - args[2]]) && inRibbon(args)),
    'Downtown bollards and shrubs stay on the sidewalk');
  const midtown = crossWorld(0);
  midtown.run('drawStreetFurniture()');
  ok(midtown.recorder.calls.length === 0, 'Midtown streets get no extra furniture');
}

console.log('3) Chinatown lantern strings');
{
  const china = crossWorld(0, x => (x * 32 < 600 ? 3 : 0));
  const points = china.run('chinaLanternPoints()');
  china.run('drawStreetFurniture()');
  const lanternColor = china.run('LANTERN_COLOR');
  const drawn = drawnWith(china.recorder.calls, 'arc').filter(({ style }) => style === lanternColor).map(({ args }) => `${args[0].toFixed(2)},${args[1].toFixed(2)}`);
  ok(points.length > 0 && points.every(point => point.x < 600), 'lanterns hang only over Chinatown streets');
  ok(points.every(point => Math.abs(point.y - 600) < 2.1 * 32), 'lanterns hang over the asphalt');
  ok(drawn.length === points.length && points.every(point => drawn.includes(`${point.x.toFixed(2)},${point.y.toFixed(2)}`)), 'glow points match the drawn lanterns');
  ok(china.run('chinaLanternPoints().length === chinaLanternPoints().length && chinaLanternStrings() === chinaLanternStrings()'), 'lantern strings are built once');
}

console.log('4) trees per district');
{
  const treeFills = (district, cat = 1) => {
    const world = createWorld({ rows: Array.from({ length: 10 }, () => Array(10).fill(4)), districtOf: () => district, cat });
    for (let y = 0; y < 10; y++) for (let x = 0; x < 10; x++) world.run(`drawTreeOnTile(${x}, ${y})`);
    return { fills: new Set(fillStyles(world.recorder.calls)), world };
  };
  const { BROADLEAF_PALETTES, BLOSSOM_PALETTES, CONIFER_PALETTE } = treeFills(0).world.run('({ BROADLEAF_PALETTES, BLOSSOM_PALETTES, CONIFER_PALETTE })');
  const has = (fills, palettes) => palettes.some(palette => fills.has(palette[0]));
  const midtown = treeFills(0).fills, residential = treeFills(1).fills, chinatown = treeFills(3).fills, downtown = treeFills(5).fills;
  ok(has(midtown, [CONIFER_PALETTE]) && has(midtown, BLOSSOM_PALETTES) && has(midtown, BROADLEAF_PALETTES), 'Midtown keeps the conifer, blossom and broadleaf mix');
  ok(!has(residential, [CONIFER_PALETTE]) && has(residential, BLOSSOM_PALETTES) && has(residential, BROADLEAF_PALETTES), 'Residential grows broadleaf and blossom, no conifers');
  ok(chinatown.has(BLOSSOM_PALETTES[0][0]) && !has(chinatown, [CONIFER_PALETTE, ...BROADLEAF_PALETTES, BLOSSOM_PALETTES[1]]), 'Chinatown grows pink blossom only');
  ok(downtown.has(BROADLEAF_PALETTES[1][0]) && !has(downtown, [CONIFER_PALETTE, ...BLOSSOM_PALETTES]), 'Downtown trees are the planter tree');
  const parkPlanter = createWorld({ districtOf: () => 5, cat: 1 });
  parkPlanter.run('drawPlanter(0, 0, 2, 2)');
  const parkFills = fillStyles(parkPlanter.recorder.calls);
  ok(parkFills[0].startsWith('rgb(') && parkFills.includes('#868b93'), 'Downtown park planter sits on grass');
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
