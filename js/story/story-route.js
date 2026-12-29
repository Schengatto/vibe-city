const STORY_PACE_PX_PER_TICK = 4;

function storyTimeLimitTicks(roadPx, slack) {
  return Math.round(roadPx / STORY_PACE_PX_PER_TICK * slack);
}

function storyHeapPush(heap, node, distance) {
  heap.push({ node, distance });
  let child = heap.length - 1;
  while (child > 0) {
    const parent = (child - 1) >> 1;
    if (heap[parent].distance <= heap[child].distance) return;
    [heap[parent], heap[child]] = [heap[child], heap[parent]];
    child = parent;
  }
}

function storyHeapSmallestOf(heap, parent) {
  const left = parent * 2 + 1, right = left + 1;
  let smallest = parent;
  if (left < heap.length && heap[left].distance < heap[smallest].distance) smallest = left;
  if (right < heap.length && heap[right].distance < heap[smallest].distance) smallest = right;
  return smallest;
}

function storyHeapPop(heap) {
  const top = heap[0], last = heap.pop();
  if (heap.length === 0) return top;
  heap[0] = last;
  let parent = 0, smallest = storyHeapSmallestOf(heap, parent);
  while (smallest !== parent) {
    [heap[parent], heap[smallest]] = [heap[smallest], heap[parent]];
    parent = smallest;
    smallest = storyHeapSmallestOf(heap, parent);
  }
  return top;
}

function storyRelaxNode(distances, heap, node, distance) {
  if (distance >= distances[node]) return;
  distances[node] = distance;
  storyHeapPush(heap, node, distance);
}

function storyNodeDistances(goal, closedEdges = new Set()) {
  const distances = new Float64Array(nodes.length).fill(Infinity), heap = [];
  const goalEdge = edges[goal.edgeIndex];
  storyRelaxNode(distances, heap, goalEdge.a, goal.t * goalEdge.len);
  storyRelaxNode(distances, heap, goalEdge.b, (1 - goal.t) * goalEdge.len);
  while (heap.length > 0) {
    const { node, distance } = storyHeapPop(heap);
    if (distance > distances[node]) continue;
    for (const edgeIndex of nodes[node].edges) {
      if (closedEdges.has(edgeIndex)) continue;
      const edge = edges[edgeIndex];
      storyRelaxNode(distances, heap, edge.a === node ? edge.b : edge.a, distance + edge.len);
    }
  }
  return distances;
}

function storyRouteTo(x, y, closedEdges = typeof storyClosedEdges === 'function' ? storyClosedEdges() : new Set()) {
  const goal = nearestRoadSpot(x, y);
  return { goal, nodeDistance: storyNodeDistances(goal, closedEdges), closedEdges };
}

function storyExitCost(route, nodeIndex, edgeIndex) {
  const edge = edges[edgeIndex], leavesFromA = edge.a === nodeIndex;
  if (edgeIndex === route.goal.edgeIndex) return (leavesFromA ? route.goal.t : 1 - route.goal.t) * edge.len;
  if (route.closedEdges?.has(edgeIndex)) return Infinity;
  return edge.len + route.nodeDistance[leavesFromA ? edge.b : edge.a];
}

function storyExitsToTry(route, nodeIndex) {
  const exits = nodes[nodeIndex].edges;
  const open = exits.filter(edgeIndex => edgeIndex === route.goal.edgeIndex || !route.closedEdges?.has(edgeIndex));
  return open.length > 0 ? open : exits;
}

function storyRouteExit(route, nodeIndex, arrival) {
  let best = null;
  for (const edgeIndex of storyExitsToTry(route, nodeIndex)) {
    const cost = storyExitCost(route, nodeIndex, edgeIndex);
    const winsTie = !!best && cost === best.cost && best.edgeIndex === arrival.edgeIndex;
    if (!best || cost < best.cost || winsTie) best = { edgeIndex, cost, direction: edges[edgeIndex].a === nodeIndex ? 1 : -1 };
  }
  return { edgeIndex: best.edgeIndex, direction: best.direction };
}

function storyRoadSpotDistance(route, spot) {
  const edge = edges[spot.edgeIndex];
  const viaStart = spot.t * edge.len + route.nodeDistance[edge.a];
  const viaEnd = (1 - spot.t) * edge.len + route.nodeDistance[edge.b];
  const alongGoalEdge = spot.edgeIndex === route.goal.edgeIndex ? Math.abs(spot.t - route.goal.t) * edge.len : Infinity;
  return Math.min(viaStart, viaEnd, alongGoalEdge);
}

function storyNearestPlaceFromPlayer(placeKeys) {
  if (!placeKeys.length) return null;
  const route = storyRouteTo(player.x, player.y);
  const places = placeKeys.map(storyPlace);
  const roads = places.map(place => storyRoadDistance(route, place.x, place.y));
  return places[roads.indexOf(Math.min(...roads))];
}

function storyRoadDistance(route, x, y) {
  const spot = nearestRoadSpot(x, y);
  return spot.distance + route.goal.distance + storyRoadSpotDistance(route, spot);
}
