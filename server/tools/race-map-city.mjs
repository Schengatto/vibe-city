import vm from 'node:vm';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const runtime = require('../sim-runtime.js');
const { makeSimStubs } = require('../../js/sim/sim-stubs.js');

const DRAFT_ARENA_NAME = 'Draft';
const CITY_FACTS = `({
  tilePx: T, columns: MAP_W, rows: MAP_H, latticeColumns: NX, latticeRows: NY,
  tileKinds: { road: ROAD, prop: PROP }, carBox: 2 * vehicleColH(false, makeParked(0, 0, 0).h),
  tiles: Array.from(grid), nodes, edges, streets: buildLatticeStreets(), deadNodes: nodes.flatMap((node, id) => (node.live ? [] : [id])),
  arenaErrors: arenaCityErrors(), railCrossings
})`;

export function buildRaceMapCity(code, arena) {
  const context = makeSimStubs(code, 900, { setTimeout, clearTimeout, setInterval, clearInterval });
  if (arena) context.ARENA_JSON = JSON.stringify(arena);
  vm.createContext(context);
  vm.runInContext(runtime.BUNDLE, context, { timeout: 5000 });
  const facts = JSON.parse(vm.runInContext(`JSON.stringify(${CITY_FACTS})`, context));
  const track = index => JSON.parse(JSON.stringify(context.raceTrack(context.__sim.cityView(), code, index)));
  return { ...facts, track, read: expression => vm.runInContext(expression, context) };
}

export function withoutObstacles(arena) {
  return { ...arena, name: DRAFT_ARENA_NAME };
}

export function arenaOf(name, seed, roads) {
  return { v: 1, name, size: 'M', seed, edits: { roads, blocks: [], landmarks: [] } };
}

export const tileAtColumnRow = (city, column, row) => city.tiles[row * city.columns + column];

export function routeLegs(city, track) {
  let travelled = 0;
  return track.path.slice(1).map((to, step) => {
    const from = track.path[step], length = Math.hypot(to.x - from.x, to.y - from.y);
    const leg = { from, to, length, startsAt: travelled, dx: Math.sign(to.x - from.x), dy: Math.sign(to.y - from.y) };
    travelled += length;
    return leg;
  });
}

const samePoint = (first, second) => first.x === second.x && first.y === second.y;

export function routeKeepClearPoints(city, track) {
  const legs = routeLegs(city, track);
  const bends = legs.slice(1).filter((leg, step) => leg.dx !== legs[step].dx || leg.dy !== legs[step].dy).map(leg => leg.from);
  const junctions = city.nodes.filter(node => node.edges.length >= 3 && track.path.some(point => samePoint(point, node)));
  return { start: [track.start], checkpoints: track.checkpoints, junctions, bends };
}
