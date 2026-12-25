import vm from 'node:vm';
import { createRequire } from 'node:module';
import { pathAroundSolids } from './race-detour-kit.mjs';
import runtime from './sim-runtime.js';
const { createRoomSim, BUNDLE, JS_DIR } = runtime;
const { raceArenaJson, buildRaceCity, RACE_CODES } = createRequire(import.meta.url)('./race-cities.js');
const { crossesSolidTiles } = createRequire(import.meta.url)('./race-path-check.js');
const { loadPureScript } = createRequire(import.meta.url)('./pure-scripts.js');
const { RACE_MAPS, raceMapFor } = loadPureScript('race/race-maps.js', ['RACE_MAPS', 'raceMapFor']);
const { makeSimStubs } = createRequire(import.meta.url)(JS_DIR + '/sim/sim-stubs.js');

let pass = 0, fail = 0;
const ok = (cond, msg) => { if (cond) { pass++; console.log('  OK ', msg); } else { fail++; console.log('  XX FAIL:', msg); } };

const bundleContext = code => {
  const context = makeSimStubs(code, 900, { setTimeout, clearTimeout, setInterval, clearInterval });
  const arenaJson = raceArenaJson(code);
  if (arenaJson) context.ARENA_JSON = arenaJson;
  vm.createContext(context);
  vm.runInContext(BUNDLE, context, { timeout: 5000 });
  return context;
};
const graphShape = graph => JSON.stringify({ worldW: graph.worldW, worldH: graph.worldH, nodes: graph.nodes, edges: graph.edges });
const nodeIndexAt = (view, point) => view.nodes.findIndex(node => node.live !== false && node.x === point.x && node.y === point.y);

console.log('1) catalogue');
const firstContext = bundleContext('RACEFN');
const catalogue = JSON.parse(JSON.stringify(vm.runInContext('RACE_CATALOGUE', firstContext)));
const timeFrames = JSON.parse(JSON.stringify(vm.runInContext('RACE_TIME_FRAMES', firstContext)));
const catalogueCodes = catalogue.map(entry => entry.code);
ok(catalogue.length === 6, 'RACE_CATALOGUE has 6 races');
ok(JSON.stringify(catalogue.map(entry => entry.time).sort()) === JSON.stringify(['day', 'day', 'night', 'night', 'night', 'sunset']), 'two day, one sunset and three night races');
ok(catalogueCodes.every(code => /^[PMG][ABCDEFGHJKMNPQRSTUVWXYZ23456789]{5}$/.test(code)), 'every code is a valid room code');
ok(new Set(catalogueCodes).size === 6, 'codes are distinct');
ok(new Set(catalogueCodes.map(code => code[0])).size >= 2, 'at least two city sizes');
ok(JSON.stringify(timeFrames) === JSON.stringify({ day: 0, sunset: 16200, night: 22500 }), 'RACE_TIME_FRAMES = day 0, sunset 16200, night 22500');

const TURN_COS_MIN = Math.cos(100 * Math.PI / 180);
const unitDirection = (from, to) => {
  const distance = Math.hypot(to.x - from.x, to.y - from.y);
  return { x: (to.x - from.x) / distance, y: (to.y - from.y) / distance };
};
const edgeBetween = (view, first, second) => view.nodes[first].edges.find(edgeIndex => {
  const edge = view.edges[edgeIndex];
  return (edge.a === first && edge.b === second) || (edge.a === second && edge.b === first);
});

catalogue.forEach(({ code, time }, index) => {
  const label = `${code}#${index} (${time})`;
  console.log(`2) race ${label}`);
  const view = createRoomSim(code, { arenaJson: raceArenaJson(code) }).cityView();
  ok(['worldW', 'worldH', 'nodes', 'edges', 'tileAt', 'inArmyIsland'].every(key => key in view), `${label}: cityView exposes worldW, worldH, nodes, edges, tileAt, inArmyIsland`);
  ok(view.nodes.some(node => node.live === false), `${label}: the army island exists (violence on)`);
  const clientContext = bundleContext(code);
  ok(graphShape(clientContext.raceGraphFromCity()) === graphShape(view), `${label}: raceGraphFromCity matches cityView`);
  const track = clientContext.raceTrack(view, code, index);
  ok(track !== null, `${label}: track generated`);
  if (!track) return;
  console.log(`   ${label}: ${track.checkpoints.length} checkpoints, length ${Math.round(track.length)} px, ${track.path.length} path points`);
  ok(track.code === code && track.index === index, `${label}: code and index echoed`);
  ok(track.checkpoints.length >= 8 && track.checkpoints.length <= 12, `${label}: 8-12 checkpoints`);
  ok(track.length >= 12000 && track.length <= 30000, `${label}: length within 12000-30000`);
  const points = [track.start, ...track.path];
  ok(points.every(point => point.x >= 0 && point.x <= view.worldW && point.y >= 0 && point.y <= view.worldH), `${label}: all points inside the world`);
  ok(points.every(point => !view.inArmyIsland(point.x, point.y)), `${label}: no point inside the army island`);
  ok(track.path[0].x === track.start.x && track.path[0].y === track.start.y, `${label}: path starts at the start point`);
  const lastCheckpoint = track.checkpoints[track.checkpoints.length - 1], lastPathPoint = track.path[track.path.length - 1];
  ok(lastPathPoint.x === lastCheckpoint.x && lastPathPoint.y === lastCheckpoint.y, `${label}: path ends at the last checkpoint`);
  const pathNodes = track.path.map(point => nodeIndexAt(view, point));
  ok(pathNodes.every(nodeIndex => nodeIndex >= 0), `${label}: every path point is a live node`);
  const pathEdges = pathNodes.slice(1).map((nodeIndex, step) => edgeBetween(view, pathNodes[step], nodeIndex));
  ok(pathEdges.every(edgeIndex => edgeIndex !== undefined), `${label}: consecutive path points are joined by an edge`);
  ok(new Set(pathEdges).size === pathEdges.length, `${label}: no edge driven twice`);
  const directions = track.path.slice(1).map((point, step) => unitDirection(track.path[step], point));
  ok(directions.slice(1).every((out, step) => directions[step].x * out.x + directions[step].y * out.y >= TURN_COS_MIN - 1e-9), `${label}: no turn sharper than 100 degrees`);
  ok(Math.abs(track.start.angle - Math.atan2(directions[0].y, directions[0].x)) < 1e-9, `${label}: start angle follows the first edge`);
  let searchFrom = 0;
  const checkpointsInOrder = track.checkpoints.every(checkpoint => {
    const found = track.path.findIndex((point, step) => step >= searchFrom && point.x === checkpoint.x && point.y === checkpoint.y);
    searchFrom = found + 1;
    return found >= 0;
  });
  ok(checkpointsInOrder, `${label}: checkpoints appear along the path in order`);
  ok(track.checkpoints.every((point, i) => track.checkpoints.slice(0, i).every(earlier => Math.hypot(earlier.x - point.x, earlier.y - point.y) >= 600)), `${label}: checkpoints at least 600 px apart`);
  const checkpointLegs = track.checkpoints.map((point, i) => unitDirection(i ? track.checkpoints[i - 1] : track.start, point));
  const arrivals = [{ x: Math.cos(track.start.angle), y: Math.sin(track.start.angle) }, ...checkpointLegs.slice(0, -1)];
  ok(checkpointLegs.every((leg, i) => arrivals[i].x * leg.x + arrivals[i].y * leg.y >= TURN_COS_MIN - 1e-9), `${label}: no checkpoint more than 100 degrees off the arrival direction`);
  const edgeSum = pathEdges.reduce((sum, edgeIndex) => sum + (edgeIndex === undefined ? NaN : view.edges[edgeIndex].len), 0);
  ok(Math.abs(edgeSum - track.length) < 1e-6, `${label}: length is the sum of the path edges`);
  ok(track.parMs.gold < track.parMs.silver && track.parMs.silver < track.parMs.bronze, `${label}: gold < silver < bronze`);
  ok(track.parMs.gold === Math.round(track.length / 5 * 1000 / 60), `${label}: gold par from length / 5 at 60 fps`);
  ok(JSON.stringify(clientContext.raceTrack(view, code, index)) === JSON.stringify(track), `${label}: same build twice`);
  ok(JSON.stringify(bundleContext(code).raceTrack(createRoomSim(code, { arenaJson: raceArenaJson(code) }).cityView(), code, index)) === JSON.stringify(track), `${label}: same build from a fresh city`);
});

console.log('3) tiny graph');
const tinyNodes = [{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 100, y: 100 }, { x: 0, y: 100 }].map(point => ({ ...point, edges: [], live: true }));
const tinyEdges = [[0, 1], [1, 2], [2, 3], [3, 0]].map(([a, b], edgeIndex) => {
  tinyNodes[a].edges.push(edgeIndex); tinyNodes[b].edges.push(edgeIndex);
  return { a, b, len: Math.hypot(tinyNodes[b].x - tinyNodes[a].x, tinyNodes[b].y - tinyNodes[a].y) };
});
ok(firstContext.raceTrack({ nodes: tinyNodes, edges: tinyEdges, worldW: 200, worldH: 200, inArmyIsland: () => false }, 'TINY', 0) === null, 'a tiny graph yields no track');

console.log('6) ghost check on every catalogue city');
{
  const TILE = 32, TREE = 4, WATER = 5, PROP = 10, BUILDING = 2;
  const cities = RACE_CODES.map((code, index) => ({ code, index, city: buildRaceCity(index) }));
  ok(cities.length === 6 && cities.every(({ city }) => city && city.track && city.view.tiles.length === city.view.columns * city.view.rows), 'every catalogue entry builds a city on the server');
  const raceCarHalfBox = vm.runInContext('makeParked(0, 0, 0).colH', firstContext);
  ok(raceCarHalfBox === 13, 'race car half collision box is 13 px');
  const solidOf = ({ city }) => [...city.view.solidTiles].sort((first, second) => first - second);
  ok(cities.every(entry => JSON.stringify(solidOf(entry)) === JSON.stringify(raceMapFor(entry.code) ? [BUILDING, TREE, WATER, PROP] : [BUILDING])), 'race maps treat building, tree, water and prop as solid, old tracks only buildings');

  ok(cities.every(({ city }) => pathAroundSolids(city.track.path, city.view).length > 0), 'a car-sized lane around every solid tile exists on every track');

  const horizontalLine = (view, row, firstColumn, lastColumn) => [{ x: firstColumn * TILE, y: row * TILE + TILE / 2 }, { x: (lastColumn + 1) * TILE - 1, y: row * TILE + TILE / 2 }];
  const findTile = (view, kind) => view.tiles.findIndex(tile => tile === kind);
  const crossing = (view, tileIndex) => horizontalLine(view, Math.floor(tileIndex / view.columns), tileIndex % view.columns - 1, tileIndex % view.columns + 1);
  const raceEntries = cities.filter(entry => raceMapFor(entry.code)), oldEntries = cities.filter(entry => !raceMapFor(entry.code));
  for (const { code, city } of raceEntries) {
    for (const [label, kind] of [['tree', TREE], ['water', WATER], ['prop', PROP]]) {
      const samples = crossing(city.view, findTile(city.view, kind));
      ok(crossesSolidTiles(samples, city.view) === true, `${code}: a path over a ${label} tile is refused`);
      ok(crossesSolidTiles(samples, { ...city.view, solidTiles: [BUILDING] }) === false, `${code}: the same ${label} crossing passes with the old buildings-only rule`);
    }
  }
  for (const { code, city } of oldEntries) {
    for (const [label, kind] of [['tree', TREE], ['water', WATER]]) {
      const tileIndex = findTile(city.view, kind);
      ok(tileIndex >= 0 && crossesSolidTiles(crossing(city.view, tileIndex), city.view) === false, `${code}: a path over a ${label} tile is accepted as before`);
    }
    ok(crossesSolidTiles(crossing(city.view, findTile(city.view, BUILDING)), city.view) === true, `${code}: a path over a building is refused as before`);
  }

  const clustersOf = obstacles => {
    const byTile = new Map(obstacles.map(obstacle => [`${obstacle[0]},${obstacle[1]}`, obstacle]));
    const visited = new Set(), clusters = [];
    for (const [key, obstacle] of byTile) {
      if (visited.has(key)) continue;
      const cluster = [], pending = [obstacle];
      visited.add(key);
      while (pending.length) {
        const [column, row] = pending.pop();
        cluster.push([column, row]);
        for (let deltaColumn = -1; deltaColumn <= 1; deltaColumn++) for (let deltaRow = -1; deltaRow <= 1; deltaRow++) {
          const neighbourKey = `${column + deltaColumn},${row + deltaRow}`;
          if (!byTile.has(neighbourKey) || visited.has(neighbourKey)) continue;
          visited.add(neighbourKey);
          pending.push(byTile.get(neighbourKey));
        }
      }
      clusters.push(cluster);
    }
    return clusters;
  };
  const distanceToSegment = (point, from, to) => {
    const lengthSquared = (to.x - from.x) ** 2 + (to.y - from.y) ** 2;
    const along = Math.max(0, Math.min(1, ((point.x - from.x) * (to.x - from.x) + (point.y - from.y) * (to.y - from.y)) / lengthSquared));
    return Math.hypot(point.x - from.x - along * (to.x - from.x), point.y - from.y - along * (to.y - from.y));
  };
  const nearestPathSegment = (path, point) => path.slice(1).map((end, index) => ({ from: path[index], to: end })).sort((first, second) => distanceToSegment(point, first.from, first.to) - distanceToSegment(point, second.from, second.to))[0];
  const roadIsVerticalAt = (path, point) => {
    const nearest = nearestPathSegment(path, point);
    return Math.abs(nearest.to.y - nearest.from.y) > Math.abs(nearest.to.x - nearest.from.x);
  };
  const laneLine = (vertical, across, from, to) => (vertical ? [{ x: across, y: from }, { x: across, y: to }] : [{ x: from, y: across }, { x: to, y: across }]);

  for (const { code, city } of raceEntries) {
    const clusters = clustersOf(RACE_MAPS[code].obstacles);
    ok(clusters.length > 0, `${code}: ${clusters.length} obstacle clusters to check`);
    let throughRefused = 0, edgeAccepted = 0, throughAcceptedByBuildingRule = 0;
    for (const cluster of clusters) {
      const columns = cluster.map(tile => tile[0]), rows = cluster.map(tile => tile[1]);
      const box = { left: Math.min(...columns) * TILE, right: (Math.max(...columns) + 1) * TILE, top: Math.min(...rows) * TILE, bottom: (Math.max(...rows) + 1) * TILE };
      const vertical = roadIsVerticalAt(city.track.path, { x: (box.left + box.right) / 2, y: (box.top + box.bottom) / 2 });
      const [lowEdge, highEdge, alongFrom, alongTo] = vertical ? [box.left, box.right, box.top - 2 * TILE, box.bottom + 2 * TILE] : [box.top, box.bottom, box.left - 2 * TILE, box.right + 2 * TILE];
      const edgeLines = [lowEdge - raceCarHalfBox, highEdge + raceCarHalfBox].map(across => laneLine(vertical, across, alongFrom, alongTo));
      const middle = { x: (box.left + box.right) / 2, y: (box.top + box.bottom) / 2 };
      const roadSegment = nearestPathSegment(city.track.path, middle);
      const freeLane = edgeLines.sort((first, second) => distanceToSegment(first[0], roadSegment.from, roadSegment.to) - distanceToSegment(second[0], roadSegment.from, roadSegment.to))[0];
      if (!crossesSolidTiles(freeLane, city.view)) edgeAccepted++;
      const obstacleColumn = cluster[0][0], obstacleRow = cluster[0][1];
      const through = laneLine(vertical, ((vertical ? obstacleColumn : obstacleRow) + 0.5) * TILE, alongFrom, alongTo);
      if (crossesSolidTiles(through, city.view)) throughRefused++;
      if (!crossesSolidTiles(through, { ...city.view, solidTiles: [BUILDING] })) throughAcceptedByBuildingRule++;
    }
    ok(edgeAccepted === clusters.length, `${code}: a path ${raceCarHalfBox} px from the obstacles on the free side is accepted at all ${clusters.length} clusters (${edgeAccepted})`);
    ok(throughRefused === clusters.length, `${code}: a path straight through is refused at all ${clusters.length} clusters (${throughRefused})`);
    ok(throughAcceptedByBuildingRule === clusters.length, `${code}: the old buildings-only rule would have let all ${clusters.length} through (${throughAcceptedByBuildingRule})`);
  }
}

console.log(`\n${fail === 0 ? '✅' : '❌'}  ${pass} ok, ${fail} fail`);
process.exit(fail === 0 ? 0 : 1);
