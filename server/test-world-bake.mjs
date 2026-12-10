import vm from 'node:vm';
import { readSource, extractTopLevel } from './render-test-kit.mjs';

let pass = 0, fail = 0;
const ok = (cond, msg) => { if (cond) { pass++; console.log('  OK ', msg); } else { fail++; console.log('  XX FAIL:', msg); } };

const TILE = 32;
const WORLD_SIDE = 368 * TILE;
const BUILDING_SPACING_TILES = 4;
const TILES_PER_SIDE = WORLD_SIDE / TILE;
const TILES_PER_CHUNK_ROW = 512 / TILE + 1;
const UNIT_COST_MS = { tile: 0.1, roadTile: 0.1, building: 1, street: 1.5, trees: 1, railway: 1, props: 0.5, landmark: 1, frost: 0.5 };
const MAX_UNIT_COST_MS = Math.max(...Object.values(UNIT_COST_MS), UNIT_COST_MS.tile * TILES_PER_CHUNK_ROW, UNIT_COST_MS.street + UNIT_COST_MS.roadTile * TILES_PER_CHUNK_ROW);
const UNITS_PER_BUILDING = 3;
const ROAD_ROW_PERIOD = 5;
const ROAD = 1;
const PREFETCH_RING = [0, 1, 2].flatMap(cy => [0, 1, 2].map(cx => [cx, cy]));
const BUILDINGS_SOURCE = ['visibleBuildingUnits', 'drawBuildingUnits', 'drawBuildings']
  .map(name => extractTopLevel(readSource('render/render-buildings.js'), name)).join('\n');
const LANDMARKS_SOURCE = ['drawLandmarks', 'drawLandmarkIfVisible']
  .map(name => extractTopLevel(readSource('render/render-landmarks.js'), name)).join('\n');
const ROAD_SURFACE_SOURCE = ['drawRoadSurfaceTiles', 'drawRoadSurfaceRow']
  .map(name => extractTopLevel(readSource('render/render-street-layer.js'), name)).join('\n');
const BUCKETS_SOURCE = ['WORLD_BUCKET_TILES', 'WORLD_BUCKET_PX', 'EMPTY_BUCKET', 'makeSpatialBuckets', 'clampBucketCell', 'bucketCellRange', 'appendToBucketCell', 'bucketInsertRect', 'bucketQueryRect', 'bucketWorldItems', 'buildingBucketRect']
  .map(name => extractTopLevel(readSource('world/spatial-buckets.js'), name)).join('\n') + '\nconst worldBldgBuckets = bucketWorldItems(bldgs, buildingBucketRect);';

function gridOfBuildings() {
  const buildings = [];
  for (let y0 = 0; y0 + 1 < TILES_PER_SIDE; y0 += BUILDING_SPACING_TILES)
    for (let x0 = 0; x0 + 1 < TILES_PER_SIDE; x0 += BUILDING_SPACING_TILES)
      buildings.push({ id: buildings.length, x0, y0, x1: x0 + 1, y1: y0 + 1 });
  return buildings;
}
function gridWithRoadRows() {
  const grid = new Uint8Array(TILES_PER_SIDE * TILES_PER_SIDE);
  for (let y = 0; y < TILES_PER_SIDE; y += ROAD_ROW_PERIOD) grid.fill(ROAD, y * TILES_PER_SIDE, (y + 1) * TILES_PER_SIDE);
  return grid;
}
const BUILDINGS = gridOfBuildings();
const LANDMARKS = [2, 20, 38].flatMap(y0 => [1, 6, 11, 16, 21, 26, 31, 36, 41].map(x0 => ({ x0, y0, x1: x0 + 1, y1: y0 + 1 })))
  .map((landmark, id) => ({ id, ...landmark }));

function loadBakeWorld(viewWidth = 393, viewHeight = 851) {
  const clock = { now: 0 };
  const bakeLog = [], drawnBakeSteps = [];
  const sandbox = {
    Math, Map, performance: { now: () => clock.now },
    T: TILE, WORLD_W: WORLD_SIDE, WORLD_H: WORLD_SIDE, bldgs: BUILDINGS, landmarks: LANDMARKS,
    MAP_W: TILES_PER_SIDE, MAP_H: TILES_PER_SIDE, ROAD, SIDEWALK: 2, grid: gridWithRoadRows(),
    gi: (x, y) => y * TILES_PER_SIDE + x, IS_ISLAND: false,
    ctx: { drawImage: chunk => drawnBakeSteps.push(chunk.bakeStep) }, camX: 0, camY: 0, vw: viewWidth, vh: viewHeight,
    document: { createElement: () => ({ getContext: () => ({}) }) }, registerCanvasCacheReset() {},
  };
  vm.createContext(sandbox);
  vm.runInContext(readSource('render/render-world.js') + '\n' + readSource('render/render-world-lookahead.js') + '\n' + BUCKETS_SOURCE + '\n' + BUILDINGS_SOURCE + '\n' + LANDMARKS_SOURCE + '\n' + ROAD_SURFACE_SOURCE, sandbox);
  const drawUnit = (kind, detail = []) => {
    bakeLog.push([kind, sandbox.camX, sandbox.camY, ...detail]);
    clock.now += UNIT_COST_MS[kind];
  };
  Object.assign(sandbox, {
    drawTile: (tile, px, py, x, y) => drawUnit('tile', [x, y]),
    drawStreetLayerPart: drawPart => { drawUnit('street'); return drawPart(); },
    drawRoads() {}, drawRoadDecals() {}, drawMarkings() {}, drawCrosswalks() {}, drawStreetFurniture() {},
    drawRoadSurfaceTile: (tile, x, y) => drawUnit('roadTile', [x, y]),
    drawTreeLayer: () => drawUnit('trees'),
    drawRailway: () => drawUnit('railway'),
    drawWorldProps: () => drawUnit('props'),
    drawLandmark: landmark => drawUnit('landmark', [landmark.id]),
    drawWorldFrost: () => drawUnit('frost'),
    plannedBuildingUnits: (building, px, py) => Array.from({ length: UNITS_PER_BUILDING }, (unused, unit) => () => drawUnit('building', [building.id, px, py, unit])),
  });
  const world = vm.runInContext('({ WORLD_BAKE_STEPS, WORLD_PREFETCH_BUDGET_MS, worldChunks, worldChunkAt, prefetchWorldChunks, drawWorld, bakeTimeBudget })', sandbox);
  return { sandbox, clock, bakeLog, drawnBakeSteps, world };
}

function chunkFullyBaked(world, cx, cy) {
  const chunk = world.worldChunks.get(cx + ',' + cy);
  return Boolean(chunk) && chunk.bakeStep === world.WORLD_BAKE_STEPS.length;
}

function bakeRingAtOnce() {
  const { world, bakeLog } = loadBakeWorld();
  for (const [cx, cy] of PREFETCH_RING) world.worldChunkAt(cx, cy);
  return bakeLog;
}

function bakeRingByPrefetch() {
  const { world, bakeLog, clock } = loadBakeWorld();
  const frameCosts = [], frameEnds = [];
  const ringBaked = () => PREFETCH_RING.every(([cx, cy]) => chunkFullyBaked(world, cx, cy));
  while (!ringBaked() && frameCosts.length < 1000) {
    const frameStart = clock.now;
    world.prefetchWorldChunks(1, 1, 1, 1);
    frameCosts.push(clock.now - frameStart);
    frameEnds.push(bakeLog.length);
  }
  return { bakeLog, frameCosts, frameEnds, budget: world.WORLD_PREFETCH_BUDGET_MS, ringBaked: ringBaked() };
}

function driveAcrossWorld(viewWidth, viewHeight) {
  const { sandbox, world, drawnBakeSteps } = loadBakeWorld(viewWidth, viewHeight);
  for (let step = 0; step < 600; step++) {
    sandbox.camX = Math.min(WORLD_SIDE - viewWidth, step * 13);
    sandbox.camY = Math.min(WORLD_SIDE - viewHeight, Math.abs(Math.sin(step / 60)) * 4000);
    world.drawWorld();
  }
  return { drawnBakeSteps, fullBake: world.WORLD_BAKE_STEPS.length };
}

console.log('World chunk bake in slices');
const atOnceLog = bakeRingAtOnce();
const sliced = bakeRingByPrefetch();
ok(atOnceLog.some(([kind]) => kind === 'building'), 'the ring bake draws buildings through the real drawBuildings');
ok(atOnceLog.some(([kind]) => kind === 'tile'), 'the ring bake draws ground tiles through the real drawGroundTiles');
ok(atOnceLog.some(([kind]) => kind === 'landmark'), 'the ring bake draws landmarks through the real drawLandmarks');
const tileKey = ([, camX, camY, x, y]) => [camX, camY, x, y].join();
const groundAndRoadTiles = sliced.bakeLog.filter(([kind]) => kind === 'tile' || kind === 'roadTile').map(tileKey);
ok(groundAndRoadTiles.length === PREFETCH_RING.length * TILES_PER_CHUNK_ROW ** 2 && new Set(groundAndRoadTiles).size === groundAndRoadTiles.length, 'every tile of the ring is drawn exactly once, as ground or road surface');
ok(sliced.ringBaked, 'prefetch completes every chunk of the ring');
const isStreetClip = ([kind]) => kind === 'street';
const drawSequence = log => JSON.stringify(log.filter(entry => !isStreetClip(entry)));
ok(drawSequence(sliced.bakeLog) === drawSequence(atOnceLog), 'sliced bake repeats the exact draw sequence of the unlimited bake');
ok(sliced.bakeLog.filter(isStreetClip).length > atOnceLog.filter(isStreetClip).length, 'a road surface resumed in a later frame clips the street layer again');
const lastEntriesOfFrames = sliced.frameEnds.map(end => sliced.bakeLog[end - 1]).filter(Boolean);
ok(lastEntriesOfFrames.some(([kind, , , , , , unit]) => kind === 'building' && unit < UNITS_PER_BUILDING - 1), 'a prefetch frame can stop between the units of one building');
ok(sliced.frameCosts.length > PREFETCH_RING.length, `a chunk bake spans more than one frame (${sliced.frameCosts.length} frames for ${PREFETCH_RING.length} chunks)`);
const worstFrame = Math.max(...sliced.frameCosts);
ok(worstFrame <= sliced.budget + MAX_UNIT_COST_MS, `every prefetch frame stays within ${sliced.budget} ms + one unit (worst ${worstFrame} ms)`);

function budgetAnswersForUnits(unitCosts) {
  const { world, clock } = loadBakeWorld();
  const hasTime = world.bakeTimeBudget(4);
  return unitCosts.map(unitCost => { clock.now += unitCost; return hasTime(); });
}
ok(budgetAnswersForUnits([1, 1, 1]).join() === 'true,true,false', 'the budget stops before a unit as long as the last one would overrun it');
ok(budgetAnswersForUnits([0.5, 3, 0, 0]).join() === 'true,false,false,false', 'once the budget answers no it keeps answering no');
ok(budgetAnswersForUnits([0, 0.1, 0.1]).every(Boolean), 'cheap units keep running inside the budget');

for (const [viewWidth, viewHeight] of [[393, 851], [851, 393]]) {
  const { drawnBakeSteps, fullBake } = driveAcrossWorld(viewWidth, viewHeight);
  ok(drawnBakeSteps.length > 0 && drawnBakeSteps.every(bakeStep => bakeStep === fullBake), `${viewWidth}x${viewHeight}: every chunk drawn on screen is fully baked`);
}

console.log(`\n${pass} passed, ${fail} failed`);
if (fail) process.exit(1);
