const ARENA_MAX_ROAD_DISTANCE = 12;

function arenaRoadOnArmyErrors() {
  const isDead = nodeId => nodes[nodeId]?.live === false;
  return ACTIVE_ARENA.edits.roads.filter(([nodeA, nodeB, added]) => added === 1 && (isDead(nodeA) || isDead(nodeB))).map(road => ({ code: 'road-on-army', at: road }));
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

const ARENA_TILE_STEPS = [[-1, -1], [0, -1], [1, -1], [-1, 0], [1, 0], [-1, 1], [0, 1], [1, 1]];

function arenaTileInside(x, y) {
  return x >= 0 && y >= 0 && x < MAP_W && y < MAP_H;
}

function arenaTileNeighbours(tileIndex) {
  const x = tileIndex % MAP_W, y = (tileIndex - x) / MAP_W;
  return ARENA_TILE_STEPS.filter(([dx, dy]) => arenaTileInside(x + dx, y + dy)).map(([dx, dy]) => tileIndex + dy * MAP_W + dx);
}

function arenaCanSpread(distances, tileIndex) {
  return distances[tileIndex] < ARENA_MAX_ROAD_DISTANCE;
}

function arenaUnreachableBuilding(distance, tileIndex) {
  const x = tileIndex % MAP_W;
  return distance < 0 && grid[tileIndex] === BUILDING && !inArmyZone(x, (tileIndex - x) / MAP_W);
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
    if (!arenaCanSpread(distances, tileIndex)) continue;
    const unvisited = arenaTileNeighbours(tileIndex).filter(next => distances[next] < 0);
    for (const next of unvisited) { distances[next] = distances[tileIndex] + 1; queue[tail++] = next; }
  }
  return distances;
}

function arenaUnreachableBlockErrors() {
  const tileIndex = arenaRoadDistances().findIndex(arenaUnreachableBuilding);
  if (tileIndex < 0) return [];
  const x = tileIndex % MAP_W, y = (tileIndex - x) / MAP_W;
  return [{ code: 'block-unreachable', at: [Math.floor(x / PERIOD), Math.floor(y / PERIOD)] }];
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

const ARENA_PREVIEW_MAX_ERRORS = 20;

function arenaPreviewPayload() {
  return {
    w: MAP_W,
    h: MAP_H,
    grid: grid.slice(),
    nodes: nodes.map(node => [node.x / T, node.y / T, node.live !== false]),
    edges: edges.map(edge => [edge.a, edge.b]),
    districts: districtGrid.slice(),
    cols: DISTRICT_COLS,
    rows: DISTRICT_ROWS,
    landmarks: landmarks.map(landmark => [landmark.type, landmark.x0, landmark.y0, landmark.x1, landmark.y1]),
    errors: arenaCityErrors().slice(0, ARENA_PREVIEW_MAX_ERRORS),
  };
}
