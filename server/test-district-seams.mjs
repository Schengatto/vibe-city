import vm from 'node:vm';
import { readSource, readCitySource, readRenderSource, extractTopLevel, createRecordingContext } from './render-test-kit.mjs';

let pass = 0, fail = 0;
const ok = (cond, msg) => { if (cond) { pass++; console.log('  OK ', msg); } else { fail++; console.log('  XX FAIL:', msg); } };

const CITY = readCitySource(), RENDER = readRenderSource(), CORE = readSource('core/core.js');
const PRELUDE = [
  [CORE, 'TAU'], [CITY, 'T'], [CITY, 'HALF_ROAD'], [CITY, 'MIXED'], [CITY, 'ROOF_COLS'], [CITY, 'bez'],
  [RENDER, 'DISTRICT_PALETTE'], [RENDER, 'ROAD_TILE_UNSET'], [RENDER, 'roadTileDistrictCache'], [RENDER, 'edgeDistrict'],
  [RENDER, 'roadColorAt'], [RENDER, 'roadTileDistrictAt'], [RENDER, 'roadTileDistricts'], [RENDER, 'markEdgeRoadTiles'], [RENDER, 'markTilesAround'],
  [RENDER, 'BOLLARD_COLOR'], [RENDER, 'BOLLARD_CAP_COLOR'], [RENDER, 'drawKerbBollard'], [RENDER, 'ARMY_GATE_BOLLARD_STEPS'],
  [RENDER, 'armyGateRoadColor'], [RENDER, 'drawArmyGateBollards'], [RENDER, 'drawArmyGate'],
  [RENDER, 'STYLE_ROOF'], [RENDER, 'DOWNTOWN_TOWER_ROOF'], [RENDER, 'PORT_ROOF_COLORS'], [RENDER, 'isDowntownTower'],
  [RENDER, 'buildingRoofPalette'], [RENDER, 'buildingRoofColor'],
].map(([source, name]) => extractTopLevel(source, name)).join('\n');

const TILE = 32, MAP_SIZE = 20;
const tileCenter = tile => tile * TILE + TILE / 2;

function createWorld({ districtOf, roads }) {
  const recorder = createRecordingContext();
  const nodes = roads.flatMap(([from, to]) => [{ x: tileCenter(from[0]), y: tileCenter(from[1]) }, { x: tileCenter(to[0]), y: tileCenter(to[1]) }]);
  const edges = roads.map((road, index) => {
    const A = nodes[2 * index], B = nodes[2 * index + 1];
    return { a: 2 * index, b: 2 * index + 1, cx: (A.x + B.x) / 2, cy: (A.y + B.y) / 2, len: Math.hypot(B.x - A.x, B.y - A.y) };
  });
  const world = vm.createContext({ ctx: recorder.context, Math, districtOf, nodes, edges });
  vm.runInContext(`${PRELUDE}
    const MAP_W = ${MAP_SIZE}, MAP_H = ${MAP_SIZE}, IS_ISLAND = false, spCityLand = null;
    const grid = new Uint8Array(MAP_W * MAP_H), gi = (x, y) => y * MAP_W + x;
    const districtOfTile = (x, y) => districtOf(x, y);
    let camX = 0, camY = 0;`, world);
  return { recorder, run: code => vm.runInContext(code, world) };
}

const IDS = createWorld({ districtOf: () => 0, roads: [] }).run('({ MIXED, RESIDENTIAL, INDUSTRIAL, PORT, DOWNTOWN })');
const { MIXED, RESIDENTIAL, INDUSTRIAL, PORT, DOWNTOWN } = IDS;

console.log('seam rule: road tiles take the district of their road segment');
{
  const districtOf = (x, y) => x >= 10 ? MIXED : (y < 8 ? RESIDENTIAL : DOWNTOWN);
  const { run } = createWorld({ districtOf, roads: [[[2, 3], [14, 3]], [[3, 3], [3, 15]]] });
  const roadDistrict = (x, y) => run(`roadTileDistrictAt(${x}, ${y})`);
  ok(districtOf(12, 3) === MIXED && roadDistrict(12, 3) === RESIDENTIAL, 'a road tile past the cell edge keeps its segment district, not the raw cell');
  ok(roadDistrict(9, 3) === roadDistrict(10, 3), 'one road segment has one district across the cell edge');
  ok(roadDistrict(3, 3) === Math.max(RESIDENTIAL, DOWNTOWN), 'a junction tile takes the max district of its segments');
  ok(roadDistrict(3, 12) === DOWNTOWN, 'the vertical segment paints its own district');
  ok(roadDistrict(15, 12) === MIXED, 'a tile off every road falls back to its cell district');
  ok(roadDistrict(-1, 3) === districtOf(-1, 3), 'a tile outside the map falls back to its cell district');
  ok(run('roadTileDistricts() === roadTileDistricts()'), 'road tile districts are cached per world');
}

console.log('army gate paving and bollards');
{
  const gateDraw = district => {
    const { recorder, run } = createWorld({ districtOf: () => district, roads: [[[2, 4], [18, 4]]] });
    run(`drawArmyGate({ gate: { x: ${10 * TILE}, y: ${5 * TILE + TILE / 2} }, x0: 6, y0: 5, x1: 14, y1: 12 })`);
    const fills = recorder.calls.filter(([name]) => name === 'set:fillStyle').map(([, [value]]) => value);
    const bollardColor = run('BOLLARD_COLOR');
    return { fills, bollards: fills.filter(fill => fill === bollardColor).length, roadOf: id => run(`DISTRICT_PALETTE[${id}].road`) };
  };
  const port = gateDraw(PORT), mixed = gateDraw(MIXED), industrial = gateDraw(INDUSTRIAL);
  ok(port.fills[0] === port.roadOf(PORT) && port.fills[0] !== '#33363d', 'Port gate paving uses the Port road colour');
  ok(industrial.fills[0] === industrial.roadOf(INDUSTRIAL), 'Industrial gate paving uses the Industrial road colour');
  ok(mixed.fills[0] === '#33363d', 'Midtown gate paving keeps the plain asphalt');
  ok(port.bollards === 6 && mixed.bollards === 6, 'six kerb bollards flank the gate');
}

console.log('Port roofs');
{
  const { run } = createWorld({ districtOf: () => MIXED, roads: [] });
  const roofOf = (district, style, h) => run(`buildingRoofColor({ district: ${district}, style: '${style}', h: ${h} })`);
  const portColors = run('PORT_ROOF_COLORS'), hashes = [0, 128, 256, 384, 512, 640, 99999, 123456789];
  ok(hashes.every(h => portColors.includes(roofOf(PORT, 'warehouse', h))), 'Port buildings take a Port roof colour');
  ok(hashes.every(h => roofOf(PORT, 'warehouse', h) === roofOf(PORT, 'warehouse', h)), 'Port roof colour is deterministic in b.h');
  ok(new Set(hashes.map(h => roofOf(PORT, 'warehouse', h))).size > 1, 'Port roofs vary with b.h');
  ok(['warehouse', 'workshop'].every(style => hashes.every(h => {
    const colors = run(`STYLE_ROOF['${style}'].colors`);
    return roofOf(INDUSTRIAL, style, h) === colors[(h >>> 7) % colors.length];
  })), 'Industrial roofs keep the style palette');
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
