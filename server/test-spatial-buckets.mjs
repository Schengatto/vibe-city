import runtime from './sim-runtime.js';
const { createRoomSim } = runtime;

let pass = 0, fail = 0;
const ok = (cond, msg) => { if (cond) { pass++; console.log('  OK ', msg); } else { fail++; console.log('  XX FAIL:', msg); } };

const RANDOM_RECTS = 50;
const ROAD_VIEW_PAD = 126;
const SHADOW_PER_LIFT = 1.6;
const NODE_VIEW_REACH = 120;

function seededRandom(seed) {
  let state = seed;
  return () => { state = (state * 1664525 + 1013904223) >>> 0; return state / 4294967296; };
}

function randomRects(world, count) {
  const random = seededRandom(20260907);
  return Array.from({ length: count }, () => {
    const x0 = random() * world.worldW, y0 = random() * world.worldH;
    return [x0, y0, x0 + 200 + random() * 2400, y0 + 200 + random() * 2400];
  });
}

const rangeOverlaps = (minA, maxA, minB, maxB) => maxA >= minB && minA <= maxB;
const rectsTouch = (a, b) => rangeOverlaps(a[0], a[2], b[0], b[2]) && rangeOverlaps(a[1], a[3], b[1], b[3]);

function edgeHull(graph, e, pad) {
  const A = graph.nodes[e.a], B = graph.nodes[e.b];
  return [Math.min(A.x, B.x, e.cx) - pad, Math.min(A.y, B.y, e.cy) - pad, Math.max(A.x, B.x, e.cx) + pad, Math.max(A.y, B.y, e.cy) + pad];
}

function fullScan(items, touchesRect) {
  return items.map((item, index) => touchesRect(item) ? index : -1).filter(index => index >= 0);
}

function isAscendingAndUnique(indices) {
  return indices.every((index, position) => position === 0 || index > indices[position - 1]);
}

function checkQuery(label, queryIndices, scanIndices, rect) {
  const queried = Array.from(queryIndices);
  const candidates = new Set(queried);
  const survivors = queried.filter(index => scanIndices.has(index));
  ok(isAscendingAndUnique(queried), `${label}: indices ascending and unique ${JSON.stringify(rect.map(Math.round))}`);
  ok(survivors.length === scanIndices.size && [...scanIndices].every(index => candidates.has(index)), `${label}: query is a superset of the full-scan cull set (${scanIndices.size} items)`);
}

console.log('buckets return a superset of the full-scan cull set, in array order');
const sim = createRoomSim('GABC12');
const world = sim.worldInfo(), data = sim._spatialBuckets();
const { bldgs, nodes, edges, roadDeco, crosswalks, query } = data;
const graph = { nodes, edges };
const rects = randomRects(world, RANDOM_RECTS);

const buildingTouches = (b, rect, reach) => rectsTouch([b.x0 * 32, b.y0 * 32, (b.x1 + 1) * 32 + reach * b.lift, (b.y1 + 1) * 32 + reach * b.lift], rect);
const sizes = { bldgs: 0, edges: 0, nodes: 0, deco: 0, crosswalks: 0 };
for (const rect of rects) {
  const [x0, y0, x1, y1] = rect;
  const bldgScan = new Set(fullScan(bldgs, b => buildingTouches(b, rect, 0)));
  const shadowReach = data.maxBuildingLift * SHADOW_PER_LIFT;
  const shadowScan = new Set(fullScan(bldgs, b => buildingTouches(b, rect, SHADOW_PER_LIFT)));
  const edgeScan = new Set(fullScan(edges, e => rectsTouch(edgeHull(graph, e, ROAD_VIEW_PAD), rect)));
  const nodeScan = new Set(fullScan(nodes, n => rectsTouch([n.x - NODE_VIEW_REACH, n.y - NODE_VIEW_REACH, n.x + NODE_VIEW_REACH, n.y + NODE_VIEW_REACH], rect)));
  const decoScan = new Set(fullScan(roadDeco, d => rectsTouch([d.x - 40, d.y - 40, d.x + 40, d.y + 40], rect)));
  const crosswalkScan = new Set(fullScan(crosswalks, c => rectsTouch([c.x - 90, c.y - 90, c.x + 90, c.y + 90], rect)));
  checkQuery('buildings', query(data.bldgBuckets, x0, y0, x1, y1), bldgScan, rect);
  checkQuery('shadows', query(data.bldgBuckets, x0 - shadowReach, y0 - shadowReach, x1, y1), shadowScan, rect);
  checkQuery('edges', query(data.edgeBuckets, x0 - (ROAD_VIEW_PAD - 67.2), y0 - (ROAD_VIEW_PAD - 67.2), x1 + (ROAD_VIEW_PAD - 67.2), y1 + (ROAD_VIEW_PAD - 67.2)), edgeScan, rect);
  checkQuery('nodes', query(data.nodeBuckets, x0 - NODE_VIEW_REACH, y0 - NODE_VIEW_REACH, x1 + NODE_VIEW_REACH, y1 + NODE_VIEW_REACH), nodeScan, rect);
  checkQuery('road decals', query(data.decoBuckets, x0 - 40, y0 - 40, x1 + 40, y1 + 40), decoScan, rect);
  checkQuery('crosswalks', query(data.crosswalkBuckets, x0 - 90, y0 - 90, x1 + 90, y1 + 90), crosswalkScan, rect);
  sizes.bldgs += bldgScan.size; sizes.edges += edgeScan.size; sizes.nodes += nodeScan.size; sizes.deco += decoScan.size; sizes.crosswalks += crosswalkScan.size;
}
ok(Object.values(sizes).every(total => total > 0), `the random rects touch every kind of item (${JSON.stringify(sizes)})`);

console.log('an item spanning several cells is returned once');
{
  const buckets = data.makeBuckets(64 * 32);
  data.insertRect(buckets, 7, 100, 100, 5000, 5000);
  data.insertRect(buckets, 3, 4000, 4000, 4100, 4100);
  const wholeWorld = query(buckets, 0, 0, world.worldW, world.worldH);
  ok(wholeWorld.filter(index => index === 7).length === 1, 'a rect covering 3x3 cells appears once in a whole-world query');
  ok(Array.from(wholeWorld).join() === '3,7', 'indices come back ascending even when inserted out of order');
  ok(Array.from(query(buckets, 4050, 4050, 4060, 4060)).join() === '3,7', 'a one-cell query returns every item of that cell in order');
  ok(query(buckets, 0, 0, 10, 10).length === 1 && query(buckets, 0, 0, 10, 10)[0] === 7, 'a corner query returns only the items that reach that cell');
}

console.log('rects outside the world clamp to the border cells');
{
  const buckets = data.makeBuckets(64 * 32);
  data.insertRect(buckets, 1, -500, -500, -400, -400);
  data.insertRect(buckets, 2, world.worldW + 400, world.worldH + 400, world.worldW + 500, world.worldH + 500);
  ok(Array.from(query(buckets, 0, 0, 10, 10)).join() === '1', 'a rect left of the world lands in the first cell');
  ok(Array.from(query(buckets, world.worldW - 10, world.worldH - 10, world.worldW, world.worldH)).join() === '2', 'a rect past the far edge lands in the last cell');
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
