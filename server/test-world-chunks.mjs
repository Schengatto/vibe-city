import vm from 'node:vm';
import { readSource } from './render-test-kit.mjs';

let pass = 0, fail = 0;
const ok = (cond, msg) => { if (cond) { pass++; console.log('  OK ', msg); } else { fail++; console.log('  XX FAIL:', msg); } };

const BYTES_PER_PIXEL = 4;
const PHONE_CHUNK_BUDGET_BYTES = 24 * 1024 * 1024;
const PHONE_VIEWPORTS = [[393, 851], [851, 393], [412, 915], [915, 412], [360, 800]];
const TILE = 32;
const WORLD_SIDE = 368 * TILE;

function loadChunkCache(viewWidth, viewHeight, isIsland) {
  const drawn = [];
  const screenContext = { drawImage: (canvas, x, y) => drawn.push({ canvas, x, y }) };
  const sandbox = {
    Math, Map, performance,
    T: TILE, WORLD_W: WORLD_SIDE, WORLD_H: WORLD_SIDE, IS_ISLAND: isIsland,
    ctx: screenContext, camX: 0, camY: 0, vw: viewWidth, vh: viewHeight,
    document: { createElement: () => ({ width: 0, height: 0, getContext: () => ({}) }) }, registerCanvasCacheReset() {},
  };
  vm.createContext(sandbox);
  vm.runInContext(readSource('render/render-world.js') + '\n' + readSource('render/render-world-lookahead.js'), sandbox);
  vm.runInContext('drawGroundTiles = drawBuildings = drawStreetLayerPart = drawRoads = drawRoadDecals = drawRoadSurfaceTiles = drawMarkings = drawCrosswalks = drawStreetFurniture = drawTreeLayer = drawRailway = drawWorldProps = drawLandmarks = drawWorldFrost = () => null; this.chunkCache = worldChunks; this.chunkSide = WORLD_CHUNK;', sandbox);
  return { sandbox, drawn };
}

function cachedBytes(cache) {
  let bytes = 0;
  for (const canvas of cache.values()) bytes += canvas.width * canvas.height * BYTES_PER_PIXEL;
  return bytes;
}

function viewportCovered(drawn, viewWidth, viewHeight, side) {
  const minX = Math.min(...drawn.map(d => d.x)), minY = Math.min(...drawn.map(d => d.y));
  const maxX = Math.max(...drawn.map(d => d.x + side)), maxY = Math.max(...drawn.map(d => d.y + side));
  return minX <= 0 && minY <= 0 && maxX >= viewWidth && maxY >= viewHeight;
}

function driveAcrossWorld(viewWidth, viewHeight, isIsland) {
  const { sandbox, drawn } = loadChunkCache(viewWidth, viewHeight, isIsland);
  let peakBytes = 0, uncoveredFrames = 0;
  for (let step = 0; step < 900; step++) {
    sandbox.camX = Math.min(WORLD_SIDE - viewWidth, step * 13);
    sandbox.camY = Math.min(WORLD_SIDE - viewHeight, Math.abs(Math.sin(step / 60)) * 4000);
    drawn.length = 0;
    vm.runInContext('drawWorld()', sandbox);
    if (!viewportCovered(drawn, viewWidth, viewHeight, sandbox.chunkSide)) uncoveredFrames++;
    peakBytes = Math.max(peakBytes, cachedBytes(sandbox.chunkCache));
  }
  return { peakBytes, uncoveredFrames };
}

console.log('World chunk cache memory');
for (const [viewWidth, viewHeight, isIsland] of PHONE_VIEWPORTS.flatMap(viewport => [[...viewport, false], [...viewport, true]])) {
  const { peakBytes, uncoveredFrames } = driveAcrossWorld(viewWidth, viewHeight, isIsland);
  const label = `${viewWidth}x${viewHeight}${isIsland ? ' island' : ''}`;
  ok(peakBytes <= PHONE_CHUNK_BUDGET_BYTES, `${label}: peak chunk cache ${(peakBytes / 1048576).toFixed(1)} MB within ${PHONE_CHUNK_BUDGET_BYTES / 1048576} MB`);
  ok(uncoveredFrames === 0, `${label}: every frame draws chunks over the whole viewport`);
}

function showChunksAt(sandbox, chunkX, chunkY) {
  sandbox.camX = chunkX * sandbox.chunkSide + 10;
  sandbox.camY = chunkY * sandbox.chunkSide + 10;
  for (let frame = 0; frame < 30; frame++) vm.runInContext('drawWorld()', sandbox);
}

console.log('World chunk cache reuse');
{
  const { sandbox } = loadChunkCache(393, 851, true);
  showChunksAt(sandbox, 5, 5);
  const seenChunk = sandbox.chunkCache.get('5,5');
  showChunksAt(sandbox, 7, 5);
  ok(sandbox.chunkCache.get('5,5') === seenChunk, 'a chunk that left the ring is kept while there is room');
  showChunksAt(sandbox, 5, 5);
  ok(sandbox.chunkCache.get('5,5') === seenChunk, 'coming back shows the same chunk without drawing it again');
}
{
  const { sandbox } = loadChunkCache(393, 851, true);
  showChunksAt(sandbox, 5, 5);
  for (const chunkX of [8, 11, 14]) showChunksAt(sandbox, chunkX, 5);
  const keys = [...sandbox.chunkCache.keys()];
  ok(!keys.includes('5,5') && keys.includes('11,5'), 'the chunks shown longest ago are dropped first');
  const ring = [];
  for (let cy = 4; cy <= 7; cy++) for (let cx = 13; cx <= 15; cx++) ring.push(`${cx},${cy}`);
  ok(ring.every(key => keys.includes(key)), 'the view and its ring are never dropped');
}
{
  const { sandbox } = loadChunkCache(1920, 1080, true);
  showChunksAt(sandbox, 5, 5);
  showChunksAt(sandbox, 12, 5);
  const visible = [];
  for (let cy = 5; cy <= 7; cy++) for (let cx = 12; cx <= 15; cx++) visible.push(`${cx},${cy}`);
  ok(sandbox.chunkCache.size === 30 && visible.every(key => sandbox.chunkCache.has(key)), 'a large screen keeps its whole view and ring, above the phone limit');
}

console.log(`\n${pass} passed, ${fail} failed`);
if (fail) process.exit(1);
