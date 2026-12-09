const ISLAND_NEAREST_ROAD_START_RADIUS = 8 * T;
const ISLAND_PARKING_ATTEMPTS = 80;
const ISLAND_TRAFFIC_ATTEMPTS = 40;

function edgeHullOverlapsRect(edge, x0, y0, x1, y1) {
  const hull = edgeBucketRect(edge);
  return hull[0] <= x1 && hull[2] >= x0 && hull[1] <= y1 && hull[3] >= y0;
}

function edgesNear(x, y, radiusPx) {
  const x0 = x - radiusPx, y0 = y - radiusPx, x1 = x + radiusPx, y1 = y + radiusPx;
  return bucketQueryRect(worldEdgeBuckets, x0, y0, x1, y1).filter(edgeIndex => edgeHullOverlapsRect(edges[edgeIndex], x0, y0, x1, y1));
}

function edgeMidpointInRing(edgeIndex, cx, cy, rmin, rmax) {
  const midpoint = edgePos(edges[edgeIndex], 0.5), distance = dist(midpoint.x, midpoint.y, cx, cy);
  return distance >= rmin && distance <= rmax;
}

function islandSpawnTrafficNear(cx, cy, rmin, rmax) {
  const candidates = edgesNear(cx, cy, rmax).filter(edgeIndex => !spCityEdgeBlocksSpawn(edgeIndex) && edgeMidpointInRing(edgeIndex, cx, cy, rmin, rmax));
  if (!candidates.length) return null;
  for (let i = 0; i < ISLAND_TRAFFIC_ATTEMPTS; i++) {
    const edgeIndex = pick(candidates);
    const direction = random() < 0.5 ? 1 : -1;
    const car = dressTrafficCar(makeTrafficCar(edgeIndex, direction, direction > 0 ? rnd(0.05, 0.5) : rnd(0.5, 0.95)));
    if (cars.some(other => other.role !== 'parked' && dist(other.x, other.y, car.x, car.y) < (other.w + car.w) / 2 + 24)) continue;
    return car;
  }
  return null;
}

function edgePassesWithin(edgeIndex, cx, cy, radius) {
  for (let step = 0; step <= 8; step++) {
    const point = edgePos(edges[edgeIndex], step / 8);
    if (dist(point.x, point.y, cx, cy) < radius) return true;
  }
  return false;
}

function parkingSpotOnEdge(edge, cx, cy, rmin, rmax) {
  const t = rnd(0.15, 0.85), point = edgePos(edge, t), distance = dist(point.x, point.y, cx, cy);
  if (distance < rmin || distance > rmax) return null;
  const tangent = edgeTangent(edge, t), side = random() < 0.5 ? 1 : -1, offset = HALF_ROAD - 12;
  const x = point.x - tangent.y * offset * side, y = point.y + tangent.x * offset * side;
  const tx = Math.floor(x / T), ty = Math.floor(y / T);
  if (tx < 2 || ty < 2 || tx >= MAP_W - 2 || ty >= MAP_H - 2) return null;
  if (tileAt(tx, ty) !== ROAD || inArmyIsland(tx, ty) || spCityOnBridge(tx, ty)) return null;
  if (cars.some(other => dist(other.x, other.y, x, y) < ((other.w || 46) + 46) / 2 + 14)) return null;
  return { x, y, angle: datan2(tangent.y, tangent.x) };
}

function islandRandomParkingNear(cx, cy, rmin, rmax) {
  const near = edgesNear(cx, cy, rmax).filter(edgeIndex => !spCityEdgeBlocksSpawn(edgeIndex) && edgePassesWithin(edgeIndex, cx, cy, rmax));
  if (!near.length) return null;
  for (let i = 0; i < ISLAND_PARKING_ATTEMPTS; i++) {
    const spot = parkingSpotOnEdge(edges[pick(near)], cx, cy, rmin, rmax);
    if (spot) return spot;
  }
  return null;
}

function bestRoadSpotAmong(candidates, x, y) {
  let best = null;
  for (const edgeIndex of candidates) {
    const sample = closestSampleOnEdge(edges[edgeIndex], x, y);
    if (!best || sample.distance < best.distance) best = { edgeIndex, t: sample.t, distance: sample.distance };
  }
  return best;
}

function islandNearestRoadSpot(x, y) {
  const worldReach = Math.max(WORLD_W, WORLD_H);
  let radius = ISLAND_NEAREST_ROAD_START_RADIUS;
  while (true) {
    const best = bestRoadSpotAmong(edgesNear(x, y, radius), x, y);
    if (best && best.distance <= radius) return best;
    if (radius >= worldReach) return best;
    radius *= 2;
  }
}
