const RACE_CATALOGUE = [
  { code: 'PHRBR2', time: 'day' },
  { code: 'MTWN42', time: 'sunset' },
  { code: 'GRNG72', time: 'night' },
  { code: 'MBRDG9', time: 'night' },
  { code: 'MTYRE9', time: 'day' },
  { code: 'MWEAV7', time: 'night' },
];
const CITY_GEN_VERSION = 3;
const BOARD_CITY_VERSION = 2;
const raceId = (code, index) => `race:${code}:${index}:v${BOARD_CITY_VERSION}`;
const legacyRaceId = (code, index) => `race:${code}:${index}`;
const RACE_TIME_FRAMES = { day: 0, sunset: 16200, night: 22500 };
const RACE_CHECKPOINTS_MIN = 8, RACE_CHECKPOINTS_MAX = 12;
const RACE_LEG_MIN = 900, RACE_LEG_MAX = 3500;
const RACE_CHECKPOINT_SPACING = 600;
const RACE_LENGTH_MIN = 12000, RACE_LENGTH_MAX = 30000;
const RACE_TURN_COS_MIN = -0.1736481776669303;
const RACE_STRAIGHT_CHANCE = 0.55;
const RACE_ATTEMPTS = 200;
const RACE_PAR_SPEEDS = { gold: 5.0, silver: 4.4, bronze: 3.8 };
const RACE_FPS = 60;
const RACE_CAR = { mass: 1.0, accel: 0.16, top: 6.2, gears: 5, livery: 'race' };

function raceUnitDirection(from, to) {
  const dx = to.x - from.x, dy = to.y - from.y;
  const distance = dhypot(dx, dy);
  return { x: dx / distance, y: dy / distance };
}

function raceRouteExits(graph, node, heading, usedEdges) {
  const exits = [];
  for (const edgeIndex of graph.nodes[node].edges) {
    if (usedEdges.has(edgeIndex)) continue;
    const edge = graph.edges[edgeIndex];
    const neighbour = edge.a === node ? edge.b : edge.a;
    const neighbourNode = graph.nodes[neighbour];
    if (neighbourNode.live === false || graph.inArmyIsland(neighbourNode.x, neighbourNode.y)) continue;
    const direction = raceUnitDirection(graph.nodes[node], neighbourNode);
    const dot = heading ? heading.x * direction.x + heading.y * direction.y : 0;
    if (dot < RACE_TURN_COS_MIN) continue;
    exits.push({ edgeIndex, neighbour, direction, dot });
  }
  return exits.sort((first, second) => second.dot - first.dot || first.edgeIndex - second.edgeIndex);
}

function raceKeepsDirection(anchor, arrival, point) {
  const direction = raceUnitDirection(anchor, point);
  return arrival.x * direction.x + arrival.y * direction.y >= RACE_TURN_COS_MIN;
}

function raceCheckpointFits(graph, checkpointNodes, node) {
  const point = graph.nodes[node];
  return !checkpointNodes.includes(node)
    && checkpointNodes.every(earlier => dhypot(graph.nodes[earlier].x - point.x, graph.nodes[earlier].y - point.y) >= RACE_CHECKPOINT_SPACING);
}

function raceRouteAttempt(graph, candidates, rand) {
  const checkpointCount = RACE_CHECKPOINTS_MIN + Math.floor(rand() * (RACE_CHECKPOINTS_MAX - RACE_CHECKPOINTS_MIN + 1));
  const startNode = candidates[Math.floor(rand() * candidates.length)];
  const drawLegTarget = () => RACE_LEG_MIN + rand() * (RACE_LEG_MAX - RACE_LEG_MIN);
  const usedEdges = new Set();
  const pathNodes = [startNode], checkpointNodes = [];
  let heading = null, node = startNode, length = 0, legLength = 0, legTarget = drawLegTarget(), startAngle = 0;
  let anchor = graph.nodes[startNode], arrival = null;
  while (checkpointNodes.length < checkpointCount) {
    const exits = raceRouteExits(graph, node, heading, usedEdges);
    if (!exits.length) return null;
    const exit = rand() < RACE_STRAIGHT_CHANCE ? exits[0] : exits[Math.floor(rand() * exits.length)];
    const edgeLength = graph.edges[exit.edgeIndex].len;
    if (!heading) {
      startAngle = datan2(exit.direction.y, exit.direction.x);
      arrival = exit.direction;
    }
    usedEdges.add(exit.edgeIndex);
    length += edgeLength;
    legLength += edgeLength;
    heading = exit.direction;
    node = exit.neighbour;
    pathNodes.push(node);
    const point = graph.nodes[node];
    if (legLength >= legTarget && raceCheckpointFits(graph, checkpointNodes, node) && raceKeepsDirection(anchor, arrival, point)) {
      checkpointNodes.push(node);
      arrival = raceUnitDirection(anchor, point);
      anchor = point;
      legLength = 0;
      legTarget = drawLegTarget();
    }
    if (legLength > RACE_LEG_MAX * 2) return null;
  }
  if (length < RACE_LENGTH_MIN || length > RACE_LENGTH_MAX) return null;
  const pointOf = nodeIndex => ({ x: graph.nodes[nodeIndex].x, y: graph.nodes[nodeIndex].y });
  return {
    start: { ...pointOf(startNode), angle: startAngle },
    checkpoints: checkpointNodes.map(pointOf),
    path: pathNodes.map(pointOf),
    length,
  };
}

function raceParMs(length, speed) {
  return Math.round(length / speed * 1000 / RACE_FPS);
}

function raceTrack(graph, code, index) {
  const candidates = [];
  graph.nodes.forEach((node, nodeIndex) => {
    if (node.live !== false && !graph.inArmyIsland(node.x, node.y)) candidates.push(nodeIndex);
  });
  if (!candidates.length) return null;
  for (let attempt = 0; attempt < RACE_ATTEMPTS; attempt++) {
    const track = raceRouteAttempt(graph, candidates, mulberry32(hashStr(code + ':RACE:' + index + ':' + attempt)));
    if (!track) continue;
    return {
      code, index,
      start: track.start,
      checkpoints: track.checkpoints,
      path: track.path,
      length: track.length,
      parMs: {
        gold: raceParMs(track.length, RACE_PAR_SPEEDS.gold),
        silver: raceParMs(track.length, RACE_PAR_SPEEDS.silver),
        bronze: raceParMs(track.length, RACE_PAR_SPEEDS.bronze),
      },
    };
  }
  return null;
}

function raceGraphFromCity() {
  return { worldW: WORLD_W, worldH: WORLD_H, nodes, edges, inArmyIsland: (x, y) => inArmyIsland(Math.floor(x / T), Math.floor(y / T)) };
}
