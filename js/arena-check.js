const ARENA_MAX_ROAD_DISTANCE = 12;

function arenaRoadOnArmyErrors() {
  const armyNode = nodes.findIndex(node => !node.live);
  return ACTIVE_ARENA.edits.roads.filter(([nodeA, nodeB]) => nodeA === armyNode || nodeB === armyNode).map(road => ({ code: 'road-on-army', at: road }));
}

function arenaNodeNeighbours(nodeIndex) {
  return nodes[nodeIndex].edges.map(edgeIndex => edges[edgeIndex].a === nodeIndex ? edges[edgeIndex].b : edges[edgeIndex].a);
}

function arenaDisconnectedErrors() {
  const start = nodes.findIndex(node => node.edges.length > 0);
  if (start < 0) return [];
  const reached = new Uint8Array(nodes.length), queue = [start];
  reached[start] = 1;
  for (let head = 0; head < queue.length; head++) {
    const unvisited = arenaNodeNeighbours(queue[head]).filter(next => !reached[next]);
    for (const next of unvisited) { reached[next] = 1; queue.push(next); }
  }
  const stranded = nodes.findIndex((node, nodeIndex) => node.edges.length > 0 && !reached[nodeIndex]);
  return stranded < 0 ? [] : [{ code: 'roads-disconnected', at: stranded }];
}

function arenaRailBlockErrors() {
  return ACTIVE_ARENA.edits.blocks.filter(([bx, by]) => cellTouchesRail(bx, by)).map(block => ({ code: 'block-on-rail', at: block }));
}

function arenaDoorlessLandmarkErrors() {
  return landmarks.filter(landmark => landmark.arena && landmark.door.x === landmark.cx && landmark.door.y === landmark.cy)
    .map(landmark => ({ code: 'landmark-no-door', at: [landmark.type, Math.floor(landmark.x0 / PERIOD), Math.floor(landmark.y0 / PERIOD)] }));
}

function arenaTileNeighbours(tileIndex) {
  const x = tileIndex % MAP_W, y = (tileIndex - x) / MAP_W, neighbours = [];
  if (x > 0) neighbours.push(tileIndex - 1);
  if (x < MAP_W - 1) neighbours.push(tileIndex + 1);
  if (y > 0) neighbours.push(tileIndex - MAP_W);
  if (y < MAP_H - 1) neighbours.push(tileIndex + MAP_W);
  return neighbours;
}

function arenaRoadDistances() {
  const distances = new Int16Array(grid.length).fill(-1), queue = new Int32Array(grid.length);
  let tail = 0;
  for (let tileIndex = 0; tileIndex < grid.length; tileIndex++) {
    if (!walkableTile(grid[tileIndex])) continue;
    distances[tileIndex] = 0;
    queue[tail++] = tileIndex;
  }
  for (let head = 0; head < tail; head++) {
    const tileIndex = queue[head];
    if (distances[tileIndex] === ARENA_MAX_ROAD_DISTANCE) continue;
    const unvisited = arenaTileNeighbours(tileIndex).filter(next => distances[next] < 0);
    for (const next of unvisited) { distances[next] = distances[tileIndex] + 1; queue[tail++] = next; }
  }
  return distances;
}

function arenaUnreachableBlockErrors() {
  const distances = arenaRoadDistances();
  for (let tileIndex = 0; tileIndex < grid.length; tileIndex++) {
    const x = tileIndex % MAP_W, y = (tileIndex - x) / MAP_W;
    if (grid[tileIndex] === BUILDING && distances[tileIndex] < 0 && !inArmyZone(x, y)) return [{ code: 'block-unreachable', at: [Math.floor(x / PERIOD), Math.floor(y / PERIOD)] }];
  }
  return [];
}

function arenaCityErrors() {
  if (!ACTIVE_ARENA) return [];
  return [
    ...arenaPlacementErrors,
    ...arenaRoadOnArmyErrors(),
    ...arenaDisconnectedErrors(),
    ...arenaRailBlockErrors(),
    ...arenaDoorlessLandmarkErrors(),
    ...arenaUnreachableBlockErrors(),
  ];
}
