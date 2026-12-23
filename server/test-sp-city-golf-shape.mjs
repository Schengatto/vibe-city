import vm from 'node:vm';
import runtime from './sim-runtime.js';
import stubs from '../js/sim/sim-stubs.js';
import { readSource, readRenderSource, extractTopLevel } from './render-test-kit.mjs';

let pass = 0, fail = 0;
const ok = (cond, msg) => { if (cond) { pass++; console.log('  OK ', msg); } else { fail++; console.log('  XX FAIL:', msg); } };

const SHAPE_SOURCE = readSource('render/render-sp-city-golf-shape.js');
const GOLF_SOURCE = readSource('render/render-sp-city-golf.js');
const WOBBLE = Number(extractTopLevel(GOLF_SOURCE, 'SP_CITY_GOLF_WOBBLE').match(/=\s*([\d.]+)/)[1]);
const shapeContext = vm.createContext({ Math });
vm.runInContext(SHAPE_SOURCE, shapeContext);
const outline = (tiles, wobble = () => [0, 0]) => {
  const set = new Set(tiles.map(([x, y]) => x + ',' + y));
  const xs = tiles.map(tile => tile[0]), ys = tiles.map(tile => tile[1]);
  const bounds = { x0: Math.min(...xs), y0: Math.min(...ys), x1: Math.max(...xs), y1: Math.max(...ys) };
  return { set, loops: shapeContext.spCityGolfOutline((x, y) => set.has(x + ',' + y), bounds, wobble) };
};

const turnDegrees = loop => loop.map((point, index) => {
  const previous = loop[(index + loop.length - 1) % loop.length], next = loop[(index + 1) % loop.length];
  const inAngle = Math.atan2(point[1] - previous[1], point[0] - previous[0]), outAngle = Math.atan2(next[1] - point[1], next[0] - point[0]);
  return Math.abs(((outAngle - inAngle + 3 * Math.PI) % (2 * Math.PI)) - Math.PI) * 180 / Math.PI;
});

const squareDistance = ([px, py], tx, ty) => Math.hypot(Math.max(tx - px, 0, px - tx - 1), Math.max(ty - py, 0, py - ty - 1));
function nearestDistance(point, isInside, wanted) {
  let best = Infinity;
  for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) {
    const tx = Math.floor(point[0]) + dx, ty = Math.floor(point[1]) + dy;
    if (isInside(tx, ty) === wanted) best = Math.min(best, squareDistance(point, tx, ty));
  }
  return best;
}
const worstOffset = (loops, isInside) => Math.max(...loops.flat().map(point => Math.max(nearestDistance(point, isInside, true), nearestDistance(point, isInside, false))));

function pointInLoops([px, py], loops) {
  let inside = false;
  for (const loop of loops) for (let index = 0, previous = loop.length - 1; index < loop.length; previous = index++) {
    const [ax, ay] = loop[index], [bx, by] = loop[previous];
    if ((ay > py) !== (by > py) && px < ((bx - ax) * (py - ay)) / (by - ay) + ax) inside = !inside;
  }
  return inside;
}

const worstWobble = (x, y) => [((x * 2 + y * 3) % 2 ? 0.5 : -0.5) * WOBBLE, ((x * 3 + y) % 2 ? -0.5 : 0.5) * WOBBLE];

console.log('golf hazard outline helper');
{
  const lShape = [[0, 0], [1, 0], [2, 0], [3, 0], [0, 1], [1, 1], [2, 1], [3, 1], [0, 2], [1, 2], [0, 3], [1, 3]];
  const { set, loops } = outline(lShape);
  const isInside = (x, y) => set.has(x + ',' + y);
  ok(loops.length === 1, `an L-shaped mask yields one closed outline (${loops.length})`);
  const sharpest = Math.max(...turnDegrees(loops[0]));
  ok(sharpest < 30, `the L outline has no sharp corner or axis-aligned step (sharpest turn ${sharpest.toFixed(1)} deg)`);
  ok(worstOffset(loops, isInside) <= 0.5, `the L outline stays within half a tile of the mask edge (${worstOffset(loops, isInside).toFixed(3)})`);
  const wobbled = outline(lShape, worstWobble).loops;
  ok(worstOffset(wobbled, isInside) <= 0.5, `with the worst wobble the L outline stays within half a tile (${worstOffset(wobbled, isInside).toFixed(3)})`);
  ok(lShape.every(([x, y]) => pointInLoops([x + 0.5, y + 0.5], loops)), 'every L tile centre lies inside the outline');
}
{
  const stairs = [];
  for (let y = 0; y < 12; y++) for (let x = 0; x <= y; x++) stairs.push([x, y]);
  const { loops } = outline(stairs);
  const diagonal = loops[0].filter(([x, y]) => x > 2 && y < 9 && x - y > -1.5);
  const runs = diagonal.slice(1).map((point, index) => Math.abs(Math.atan2(point[1] - diagonal[index][1], point[0] - diagonal[index][0]) * 180 / Math.PI) % 90);
  ok(diagonal.length > 20 && runs.every(angle => angle > 30 && angle < 60), `a one-tile staircase is drawn as a straight diagonal, no axis-aligned steps (${diagonal.length} points)`);
}
{
  const lone = outline([[5, 5]]).loops;
  const area = Math.abs(lone[0].reduce((sum, [x, y], index) => { const [nx, ny] = lone[0][(index + 1) % lone[0].length]; return sum + x * ny - nx * y; }, 0)) / 2;
  ok(lone.length === 1 && area > 0.3 && pointInLoops([5.5, 5.5], lone), `a single tile becomes a rounded blob over its centre (area ${area.toFixed(2)})`);
  ok(outline([[0, 0], [1, 1]]).loops.length === 2, 'diagonal neighbours stay two separate blobs');
}

console.log('golf hazards of the island');
{
  const island = stubs.makeSimStubs('ISLAND', 900, { setTimeout, clearTimeout, setInterval, clearInterval });
  vm.createContext(island);
  vm.runInContext(runtime.BUNDLE, island, { timeout: 30000 });
  vm.runInContext(['tileRandom', 'smoothNoise'].map(name => extractTopLevel(readRenderSource(), name)).join('\n') + '\n' + SHAPE_SOURCE + '\n' + GOLF_SOURCE, island);
  const result = vm.runInContext(`(() => {
    const bounds = spCityGolfBounds(), kinds = [[WATER, spCityGolfKindShapes(WATER, bounds)], [SAND, spCityGolfKindShapes(SAND, bounds)]];
    return { bounds, kinds: kinds.map(([tile, shapes]) => {
      const tiles = [];
      for (let y = bounds.y0; y <= bounds.y1; y++) for (let x = bounds.x0; x <= bounds.x1; x++) if (spCityGolfHazardAt(x, y) && grid[gi(x, y)] === tile) tiles.push([x, y]);
      return { tiles, loops: shapes.map(shape => shape.points.map(([x, y]) => [x / T, y / T])) };
    }) };
  })()`, island);
  for (const [name, { tiles, loops }] of [['pond', result.kinds[0]], ['bunker', result.kinds[1]]]) {
    const set = new Set(tiles.map(([x, y]) => x + ',' + y)), isInside = (x, y) => set.has(x + ',' + y);
    const covered = tiles.filter(([x, y]) => pointInLoops([x + 0.5, y + 0.5], loops)).length;
    ok(tiles.length > 50 && covered / tiles.length >= 0.97, `${name} outlines cover the ${name} tile centres (${covered}/${tiles.length})`);
    const offset = worstOffset(loops, isInside);
    ok(offset <= 0.5, `${name} outlines stay within half a tile of the ${name} tiles (${offset.toFixed(3)})`);
    const sharpest = Math.max(...loops.flatMap(turnDegrees));
    ok(sharpest < 60, `${name} outlines have no tile-step corners (sharpest turn ${sharpest.toFixed(1)} deg)`);
  }
  const roadsideHazards = vm.runInContext(`(() => {
    const bounds = spCityGolfBounds(), reach = [-2, -1, 0, 1, 2];
    const isNearRoadside = (x, y) => reach.some(dy => reach.some(dx => [ROAD, SIDEWALK].includes(grid[gi(x + dx, y + dy)])));
    let count = 0;
    for (let y = bounds.y0; y <= bounds.y1; y++) for (let x = bounds.x0; x <= bounds.x1; x++) if (spCityGolfHazardAt(x, y) && isNearRoadside(x, y)) count++;
    return count;
  })()`, island);
  ok(roadsideHazards === 0, `no pond or bunker tile lies within 2 tiles of a road or sidewalk (${roadsideHazards})`);
}

console.log('golf hazards render wiring');
{
  const world = readSource('render/render-world.js');
  ok(/IS_ISLAND && spCityGolfHazardAt\(x, y\)\) drawGrass/.test(world), 'golf pond and bunker tiles are baked as grass under their outlines');
  ok(/if \(IS_ISLAND\) drawSpCityGolfHazards\(\);\s*return null;/.test(world), 'golf hazards are drawn once per chunk at the end of the ground bake');
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
