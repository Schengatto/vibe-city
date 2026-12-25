export const TILE_PX = 32;
export const RACE_CAR_HALF_BOX_PX = 13;

const NEIGHBOUR_OFFSETS = [-1, 0, 1].flatMap(deltaColumn => [-1, 0, 1].map(deltaRow => [deltaColumn, deltaRow]));
const tileKey = (column, row) => `${column},${row}`;

function neighbourKeys([column, row]) {
  return NEIGHBOUR_OFFSETS.map(([deltaColumn, deltaRow]) => tileKey(column + deltaColumn, row + deltaRow));
}

function collectCluster(startTile, tileByKey, visited) {
  const cluster = [], pending = [startTile];
  visited.add(tileKey(startTile[0], startTile[1]));
  while (pending.length) {
    const tile = pending.pop();
    cluster.push([tile[0], tile[1]]);
    const unseen = neighbourKeys(tile).filter(key => tileByKey.has(key) && !visited.has(key));
    unseen.forEach(key => visited.add(key));
    pending.push(...unseen.map(key => tileByKey.get(key)));
  }
  return cluster;
}

export function clustersOf(obstacles) {
  const tileByKey = new Map(obstacles.map(obstacle => [tileKey(obstacle[0], obstacle[1]), obstacle]));
  const visited = new Set();
  const clusters = [];
  for (const tile of tileByKey.values()) {
    if (!visited.has(tileKey(tile[0], tile[1]))) clusters.push(collectCluster(tile, tileByKey, visited));
  }
  return clusters;
}

export function distanceToSegment(point, from, to) {
  const lengthSquared = (to.x - from.x) ** 2 + (to.y - from.y) ** 2;
  const along = Math.max(0, Math.min(1, ((point.x - from.x) * (to.x - from.x) + (point.y - from.y) * (to.y - from.y)) / lengthSquared));
  return Math.hypot(point.x - from.x - along * (to.x - from.x), point.y - from.y - along * (to.y - from.y));
}

export function nearestPathSegment(path, point) {
  const segments = path.slice(1).map((end, index) => ({ from: path[index], to: end }));
  return segments.sort((first, second) => distanceToSegment(point, first.from, first.to) - distanceToSegment(point, second.from, second.to))[0];
}

export function laneLine(vertical, across, from, to) {
  return vertical ? [{ x: across, y: from }, { x: across, y: to }] : [{ x: from, y: across }, { x: to, y: across }];
}

export function clusterBox(cluster) {
  const columns = cluster.map(tile => tile[0]), rows = cluster.map(tile => tile[1]);
  return { left: Math.min(...columns) * TILE_PX, right: (Math.max(...columns) + 1) * TILE_PX, top: Math.min(...rows) * TILE_PX, bottom: (Math.max(...rows) + 1) * TILE_PX };
}

export function clusterRoadGeometry(cluster, path) {
  const box = clusterBox(cluster);
  const middle = { x: (box.left + box.right) / 2, y: (box.top + box.bottom) / 2 };
  const { from, to } = nearestPathSegment(path, middle);
  const vertical = Math.abs(to.y - from.y) > Math.abs(to.x - from.x);
  const travelSign = Math.sign(vertical ? to.y - from.y : to.x - from.x);
  const [lowLateral, highLateral, lowAlong, highAlong] = vertical ? [box.left, box.right, box.top, box.bottom] : [box.top, box.bottom, box.left, box.right];
  const roadLateral = vertical ? from.x : from.y;
  const freeOnHighSide = Math.abs(highLateral + RACE_CAR_HALF_BOX_PX - roadLateral) < Math.abs(lowLateral - RACE_CAR_HALF_BOX_PX - roadLateral);
  return { vertical, travelSign, lowLateral, highLateral, lowAlong, highAlong, freeOnHighSide, middle };
}

export function freeLaneLine(cluster, path) {
  const { vertical, lowLateral, highLateral, lowAlong, highAlong, freeOnHighSide } = clusterRoadGeometry(cluster, path);
  const across = freeOnHighSide ? highLateral + RACE_CAR_HALF_BOX_PX : lowLateral - RACE_CAR_HALF_BOX_PX;
  return laneLine(vertical, across, lowAlong - 2 * TILE_PX, highAlong + 2 * TILE_PX);
}

export function throughLine(cluster, path) {
  const { vertical, lowAlong, highAlong } = clusterRoadGeometry(cluster, path);
  const across = ((vertical ? cluster[0][0] : cluster[0][1]) + 0.5) * TILE_PX;
  return laneLine(vertical, across, lowAlong - 2 * TILE_PX, highAlong + 2 * TILE_PX);
}
