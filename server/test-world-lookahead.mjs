import vm from 'node:vm';
import { readSource } from './render-test-kit.mjs';

let pass = 0, fail = 0;
const ok = (cond, msg) => { if (cond) { pass++; console.log('  OK ', msg); } else { fail++; console.log('  XX FAIL:', msg); } };

const TILE = 32;
const WORLD_SIDE = 368 * TILE;
const CHUNK = 512;
const STEP_COST_MS = 10;
const WARM_UP_FRAMES = 30;
const VIEW = [393, 851];
const COLUMN_X = 5 * CHUNK + 60;
const BAKE_STEP_NAMES = ['drawGroundTiles', 'drawBuildings', 'drawStreetLayerPart', 'drawRoads', 'drawRoadDecals', 'drawRoadSurfaceTiles', 'drawMarkings', 'drawCrosswalks', 'drawStreetFurniture', 'drawTreeLayer', 'drawRailway', 'drawWorldProps', 'drawLandmarks', 'drawWorldFrost'];

function loadWorld(isIsland) {
  const clock = { now: 0 };
  const sandbox = {
    Math, Map, performance: { now: () => clock.now },
    T: TILE, WORLD_W: WORLD_SIDE, WORLD_H: WORLD_SIDE, IS_ISLAND: isIsland,
    ctx: { drawImage: () => {} }, camX: COLUMN_X, camY: 0, vw: VIEW[0], vh: VIEW[1],
    document: { createElement: () => ({ getContext: () => ({}) }) }, registerCanvasCacheReset() {},
  };
  vm.createContext(sandbox);
  vm.runInContext(readSource('render/render-world.js') + '\n' + readSource('render/render-world-lookahead.js'), sandbox);
  for (const name of BAKE_STEP_NAMES) sandbox[name] = () => { clock.now += STEP_COST_MS; return null; };
  return sandbox;
}

function bakeChunk(sandbox, cx, cy) {
  vm.runInContext(`advanceWorldChunkBake(worldChunkEntry(${cx}, ${cy}), ${cx}, ${cy}, unlimitedBakeTime)`, sandbox);
}

function travel(sandbox, stepX, stepY, frames) {
  for (let frame = 0; frame < frames; frame++) {
    sandbox.camX += stepX; sandbox.camY += stepY;
    vm.runInContext('trackWorldTravel(camX, camY)', sandbox);
  }
}

function nextChunkAfterTravel(stepX, stepY) {
  const sandbox = loadWorld(true);
  sandbox.camY = 3 * CHUNK + 60;
  travel(sandbox, stepX, stepY, 30);
  sandbox.camX = COLUMN_X; sandbox.camY = 3 * CHUNK + 60;
  for (const cy of [3, 4]) bakeChunk(sandbox, 5, cy);
  return vm.runInContext('nextWorldChunkToPrefetch(5, 3, 5, 4)', sandbox);
}

function driveDown(isIsland, pixelsPerFrame, frames) {
  const sandbox = loadWorld(isIsland);
  let syncBakes = 0, warmedUp = false;
  vm.runInContext('this.bakedBeforeDraw = (cx, cy) => { const chunk = worldChunks.get(cx + "," + cy); return !!chunk && worldChunkBaked(chunk); };', sandbox);
  const drawChunk = sandbox.worldChunkAt;
  sandbox.worldChunkAt = (cx, cy) => { if (warmedUp && !sandbox.bakedBeforeDraw(cx, cy)) syncBakes++; return drawChunk(cx, cy); };
  for (let frame = 0; frame < frames; frame++) {
    sandbox.camY = Math.min(WORLD_SIDE - VIEW[1], frame * pixelsPerFrame);
    vm.runInContext('drawWorld()', sandbox);
    warmedUp = frame >= WARM_UP_FRAMES;
  }
  return syncBakes;
}

console.log('Travel heading');
{
  const sandbox = loadWorld(true);
  travel(sandbox, 0, 8, 40);
  ok(vm.runInContext('worldHeadingSign(worldTravel.velocityY)', sandbox) === 1, 'driving down points the heading down');
  ok(vm.runInContext('worldHeadingSign(worldTravel.velocityX)', sandbox) === 0, 'no sideways heading on a straight drive');
  const velocityBeforeJump = vm.runInContext('worldTravel.velocityY', sandbox);
  travel(sandbox, 0, 3 * CHUNK, 1);
  ok(vm.runInContext('worldTravel.velocityY', sandbox) === velocityBeforeJump, 'a camera jump longer than a chunk does not change the heading');
  travel(sandbox, 0, 0, 60);
  ok(vm.runInContext('worldHeadingSign(worldTravel.velocityY)', sandbox) === 0, 'a still camera has no heading');
}

console.log('Prefetch order on the island');
ok(JSON.stringify(nextChunkAfterTravel(0, 8)) === '{"cx":5,"cy":5}', 'driving down bakes the chunk straight ahead first');
ok(JSON.stringify(nextChunkAfterTravel(0, -8)) === '{"cx":5,"cy":2}', 'driving up bakes the chunk straight above first');
ok(nextChunkAfterTravel(-8, 0).cx === 4, 'driving left bakes the left column first');
ok(nextChunkAfterTravel(8, 0).cx === 6, 'driving right bakes the right column first');

console.log('Other cities keep the row order');
{
  const sandbox = loadWorld(false);
  sandbox.camY = 3 * CHUNK + 60;
  travel(sandbox, 0, 8, 30);
  vm.runInContext('prefetchWorldChunks(5, 3, 5, 4)', sandbox);
  ok(vm.runInContext('[...worldChunks.keys()][0]', sandbox) === '4,2', 'the first prefetched chunk is the top-left corner of the ring');
}

console.log('Fast straight drive');
const islandSyncBakes = driveDown(true, 24, 400);
const rowOrderSyncBakes = driveDown(false, 24, 400);
ok(islandSyncBakes < rowOrderSyncBakes, `heading-first prefetch bakes fewer chunks on draw (${islandSyncBakes} vs ${rowOrderSyncBakes} in row order)`);
ok(islandSyncBakes === 0, `once up to speed the island drive never waits for a chunk on draw (${islandSyncBakes})`);

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
