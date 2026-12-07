const DRIVE_KEYS = ['KeyW', 'KeyS', 'KeyA', 'KeyD'];

function planPath(client, from, to) {
  const graph = client.read('({ nodes: nodes.map(n => ({ x: n.x, y: n.y, edges: n.edges })), edges: edges.map(e => ({ a: e.a, b: e.b, len: e.len })) })');
  const nearest = point => {
    let best = -1, bestDistance = Infinity;
    graph.nodes.forEach((node, index) => {
      if (!node.edges.length) return;
      const distance = Math.hypot(node.x - point.x, node.y - point.y);
      if (distance < bestDistance) { bestDistance = distance; best = index; }
    });
    return best;
  };
  const start = nearest(from), goal = nearest(to);
  const cost = new Map([[start, 0]]), previous = new Map(), open = new Set([start]);
  while (open.size) {
    let current = null;
    for (const node of open) if (current === null || cost.get(node) < cost.get(current)) current = node;
    open.delete(current);
    if (current === goal) break;
    for (const edgeIndex of graph.nodes[current].edges) {
      const edge = graph.edges[edgeIndex];
      const next = edge.a === current ? edge.b : edge.a;
      const nextCost = cost.get(current) + edge.len;
      if (cost.has(next) && cost.get(next) <= nextCost) continue;
      cost.set(next, nextCost); previous.set(next, current); open.add(next);
    }
  }
  const nodesOnPath = [];
  for (let node = goal; node !== undefined; node = previous.get(node)) nodesOnPath.unshift(graph.nodes[node]);
  const path = [];
  let last = from;
  for (const node of nodesOnPath) {
    const length = Math.hypot(node.x - last.x, node.y - last.y) || 1;
    const dx = (node.x - last.x) / length, dy = (node.y - last.y) / length;
    if (length > 60) path.push({ x: node.x - dx * 30 - dy * 18, y: node.y - dy * 30 + dx * 18 });
    last = node;
  }
  return [...path, { x: to.x, y: to.y, final: true }];
}

const angleDiff = (from, to) => { let d = (to - from) % (2 * Math.PI); if (d > Math.PI) d -= 2 * Math.PI; if (d < -Math.PI) d += 2 * Math.PI; return d; };

export function createTaxiBot(client) {
  const held = new Set();
  let path = [], targetKey = '', stuck = 0, reverse = 0, previousPosition = null;
  const setKeys = wanted => {
    for (const key of DRIVE_KEYS) {
      if (wanted.has(key) && !held.has(key)) { client.press(key); held.add(key); }
      if (!wanted.has(key) && held.has(key)) { client.release(key); held.delete(key); }
    }
  };
  const stop = () => setKeys(new Set());
  const brake = car => setKeys(new Set(car && car.speed > 0.3 ? ['KeyS'] : []));
  function step() {
    const state = client.read('JSON.stringify({ car: player.car && { x: player.car.x, y: player.car.y, angle: player.car.angle, speed: player.car.speed }, phase: taxi.phase, target: taxiActive() ? { x: taxiTarget().x, y: taxiTarget().y } : null })');
    const { car, phase, target } = JSON.parse(state);
    if (!car || !target) { brake(car); return; }
    const key = phase + ':' + Math.round(target.x) + ':' + Math.round(target.y);
    if (key !== targetKey) { targetKey = key; path = planPath(client, car, target); }
    while (path.length > 1 && Math.hypot(path[0].x - car.x, path[0].y - car.y) < 70) path.shift();
    const waypoint = path[0];
    const distance = Math.hypot(waypoint.x - car.x, waypoint.y - car.y);
    const turn = angleDiff(car.angle, Math.atan2(waypoint.y - car.y, waypoint.x - car.x));
    if (reverse > 0) { reverse--; setKeys(new Set(['KeyS', turn > 0 ? 'KeyA' : 'KeyD'])); return; }
    const moved = previousPosition ? Math.hypot(car.x - previousPosition.x, car.y - previousPosition.y) : Infinity;
    previousPosition = { x: car.x, y: car.y };
    stuck = moved < 0.3 && !(waypoint.final && distance < 60) ? stuck + 1 : 0;
    if (stuck > 90) { stuck = 0; reverse = 40; targetKey = ''; return; }
    const limit = waypoint.final ? Math.min(7.5, distance / 40) : (Math.abs(turn) > 0.6 ? 2.5 : 7.5);
    const wanted = new Set();
    if (turn > 0.08) wanted.add('KeyD');
    if (turn < -0.08) wanted.add('KeyA');
    if (car.speed < limit && (Math.abs(turn) < 1.2 || car.speed < 1.5)) wanted.add('KeyW');
    else if (car.speed > limit + 0.4 || (Math.abs(turn) >= 1.2 && car.speed > 1.5)) wanted.add('KeyS');
    if (waypoint.final && distance < 50) { brake(car); return; }
    setKeys(wanted);
  }
  return { step, stop };
}
