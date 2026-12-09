let spCitySpawnCache = null;

const SP_CITY_SAVE_TAG = 'sp-city-greater-v1';

const spCityNodeTile = node => ({ tx: Math.floor(node.x / T), ty: Math.floor(node.y / T) });

const spCityIsWaterTile = (tx, ty) => tileAt(tx, ty) === WATER;

const spCityOnPelican = (tx, ty) => spCityLandmassAt(tx, ty) === SP_CITY_LANDMASS.pelican;

const spCityRejectsTile = (tx, ty) => spCityIsWaterTile(tx, ty) || spCityOnPelican(tx, ty) || spCityOnBridge(tx, ty);

const spCityNodeOnPelican = node => {
  const { tx, ty } = spCityNodeTile(node);
  return spCityOnPelican(tx, ty);
};

function spCityNodeIsDowntown(node) {
  const { tx, ty } = spCityNodeTile(node);
  return spCityZoneAt(tx, ty) === DOWNTOWN && !spCityOnBridge(tx, ty);
}

function spCityNearestNodeTo(candidates, x, y) {
  let nearest = null, nearestDistance = Infinity;
  for (const node of candidates) {
    const distance = dist(node.x, node.y, x, y);
    if (distance >= nearestDistance) continue;
    nearest = node;
    nearestDistance = distance;
  }
  return nearest;
}

function spCityComputeSpawn() {
  const downtown = nodes.filter(spCityNodeIsDowntown);
  if (!downtown.length) return nodes[Math.floor(nodes.length / 2)];
  const centreX = downtown.reduce((sum, node) => sum + node.x, 0) / downtown.length;
  const centreY = downtown.reduce((sum, node) => sum + node.y, 0) / downtown.length;
  return spCityNearestNodeTo(downtown, centreX, centreY);
}

function spCitySpawnPoint() {
  if (!spCitySpawnCache) spCitySpawnCache = spCityComputeSpawn();
  return { x: spCitySpawnCache.x, y: spCitySpawnCache.y };
}

function spCityEdgeTouchesGate(edgeIndex) {
  const edge = edges[edgeIndex];
  return edge.a === spCityPelicanGateNode || edge.b === spCityPelicanGateNode;
}

function spCityEdgeIsHostile(edgeIndex) {
  if (!IS_ISLAND || spCityEdgeTouchesGate(edgeIndex)) return false;
  const edge = edges[edgeIndex];
  return [nodes[edge.a], nodes[edge.b]].some(spCityNodeOnPelican);
}

const spCityEdgeBlocksSpawn = edgeIndex => IS_ISLAND && (spCityEdgeIsHostile(edgeIndex) || (spCityBridgeEdgeSet.has(edgeIndex) && !spCityEdgeTouchesGate(edgeIndex)));
