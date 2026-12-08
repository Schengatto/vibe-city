import vm from 'node:vm';
import { readSource, extractTopLevel } from './render-test-kit.mjs';

let pass = 0, fail = 0;
const ok = (cond, msg) => { if (cond) { pass++; console.log('  OK ', msg); } else { fail++; console.log('  XX FAIL:', msg); } };

const TILE = 32;
const WORLD_SIDE = 368 * TILE;
const BUILDING_SPACING_TILES = 4;
const UNIT_COST_MS = { ground: 2, building: 1, street: 1.5, trees: 1, overlays: 0.5 };
const MAX_UNIT_COST_MS = Math.max(...Object.values(UNIT_COST_MS));
const PREFETCH_RING = [0, 1, 2].flatMap(cy => [0, 1, 2].map(cx => [cx, cy]));
const BUILDINGS_SOURCE = ['drawBuildingIfVisible', 'drawBuildings']
  .map(name => extractTopLevel(readSource('render/render-buildings.js'), name)).join('\n');
const BUCKETS_SOURCE = ['WORLD_BUCKET_TILES', 'WORLD_BUCKET_PX', 'EMPTY_BUCKET', 'makeSpatialBuckets', 'clampBucketCell', 'bucketCellRange', 'appendToBucketCell', 'bucketInsertRect', 'bucketQueryRect', 'bucketWorldItems', 'buildingBucketRect']
  .map(name => extractTopLevel(readSource('world/spatial-buckets.js'), name)).join('\n') + '\nconst worldBldgBuckets = bucketWorldItems(bldgs, buildingBucketRect);';

function gridOfBuildings() {
  const buildings = [];
  const tilesPerSide = WORLD_SIDE / TILE;
  for (let y0 = 0; y0 + 1 < tilesPerSide; y0 += BUILDING_SPACING_TILES)
    for (let x0 = 0; x0 + 1 < tilesPerSide; x0 += BUILDING_SPACING_TILES)
      buildings.push({ id: buildings.length, x0, y0, x1: x0 + 1, y1: y0 + 1 });
  return buildings;
}
const BUILDINGS = gridOfBuildings();

function loadBakeWorld(viewWidth = 393, viewHeight = 851) {
  const clock = { now: 0 };
  const bakeLog = [], drawnBakeSteps = [];
  const sandbox = {
    Math, Map, performance: { now: () => clock.now },
    T: TILE, WORLD_W: WORLD_SIDE, WORLD_H: WORLD_SIDE, bldgs: BUILDINGS,
    ctx: { drawImage: chunk => drawnBakeSteps.push(chunk.bakeStep) }, camX: 0, camY: 0, vw: viewWidth, vh: viewHeight,
    document: { createElement: () => ({ getContext: () => ({}) }) },
  };
  vm.createContext(sandbox);
  vm.runInContext(readSource('render/render-world.js') + '\n' + BUCKETS_SOURCE + '\n' + BUILDINGS_SOURCE, sandbox);
  const drawUnit = (kind, detail = []) => {
    bakeLog.push([kind, sandbox.camX, sandbox.camY, ...detail]);
    clock.now += UNIT_COST_MS[kind];
  };
  Object.assign(sandbox, {
    drawGroundTiles: () => drawUnit('ground'),
    drawStreetLayer: () => drawUnit('street'),
    drawTreeLayer: () => drawUnit('trees'),
    drawWorldOverlays: () => drawUnit('overlays'),
    drawPlannedBuilding: (building, px, py) => drawUnit('building', [building.id, px, py]),
  });
  const world = vm.runInContext('({ WORLD_BAKE_STEPS, WORLD_PREFETCH_BUDGET_MS, worldChunks, worldChunkAt, prefetchWorldChunks, drawWorld })', sandbox);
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
  const frameCosts = [];
  const ringBaked = () => PREFETCH_RING.every(([cx, cy]) => chunkFullyBaked(world, cx, cy));
  while (!ringBaked() && frameCosts.length < 1000) {
    const frameStart = clock.now;
    world.prefetchWorldChunks(1, 1, 1, 1);
    frameCosts.push(clock.now - frameStart);
  }
  return { bakeLog, frameCosts, budget: world.WORLD_PREFETCH_BUDGET_MS, ringBaked: ringBaked() };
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
ok(sliced.ringBaked, 'prefetch completes every chunk of the ring');
ok(JSON.stringify(sliced.bakeLog) === JSON.stringify(atOnceLog), 'sliced bake repeats the exact call sequence of the unlimited bake');
ok(sliced.frameCosts.length > PREFETCH_RING.length, `a chunk bake spans more than one frame (${sliced.frameCosts.length} frames for ${PREFETCH_RING.length} chunks)`);
const worstFrame = Math.max(...sliced.frameCosts);
ok(worstFrame <= sliced.budget + MAX_UNIT_COST_MS, `every prefetch frame stays within ${sliced.budget} ms + one unit (worst ${worstFrame} ms)`);

for (const [viewWidth, viewHeight] of [[393, 851], [851, 393]]) {
  const { drawnBakeSteps, fullBake } = driveAcrossWorld(viewWidth, viewHeight);
  ok(drawnBakeSteps.length > 0 && drawnBakeSteps.every(bakeStep => bakeStep === fullBake), `${viewWidth}x${viewHeight}: every chunk drawn on screen is fully baked`);
}

console.log(`\n${pass} passed, ${fail} failed`);
if (fail) process.exit(1);
