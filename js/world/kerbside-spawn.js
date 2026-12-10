const KERB_NEIGHBOUR_OFFSETS = [[-1, -1], [0, -1], [1, -1], [-1, 0], [1, 0], [-1, 1], [0, 1], [1, 1]];
const KERBSIDE_EDGE_OFFSETS = [HALF_ROAD + T * 0.5, HALF_ROAD + T];

const tileTouchesRoad = (tx, ty) => KERB_NEIGHBOUR_OFFSETS.some(([dx, dy]) => tileAt(tx + dx, ty + dy) === ROAD);

const isKerbsideSidewalk = (tx, ty) => tileAt(tx, ty) === SIDEWALK && !inArmyIsland(tx, ty) && tileTouchesRoad(tx, ty);

function kerbsideTileFits(tx, ty, cx, cy, rmin, rmax) {
  if (tx < 2 || ty < 2 || tx >= MAP_W - 2 || ty >= MAP_H - 2) return false;
  if (spCityRejectsTile(tx, ty) || !isKerbsideSidewalk(tx, ty)) return false;
  const distance = dist((tx + 0.5) * T, (ty + 0.5) * T, cx, cy);
  return distance >= rmin && distance <= rmax;
}

function kerbsideTilesBesideEdge(edge, cx, cy, rmin, rmax) {
  const tiles = [], steps = Math.max(2, Math.ceil(edge.len / T));
  for (let step = 0; step <= steps; step++) {
    const point = edgePos(edge, step / steps), tangent = edgeTangent(edge, step / steps);
    for (const offset of KERBSIDE_EDGE_OFFSETS) {
      tiles.push([Math.floor((point.x - tangent.y * offset) / T), Math.floor((point.y + tangent.x * offset) / T)]);
      tiles.push([Math.floor((point.x + tangent.y * offset) / T), Math.floor((point.y - tangent.x * offset) / T)]);
    }
  }
  return tiles.filter(([tx, ty]) => kerbsideTileFits(tx, ty, cx, cy, rmin, rmax));
}

const kerbsideTilesAlongRoads = (cx, cy, rmin, rmax) => edgesNear(cx, cy, rmax).flatMap(edgeIndex => kerbsideTilesBesideEdge(edges[edgeIndex], cx, cy, rmin, rmax));

function kerbsideTileAlongRoads(cx, cy, rmin, rmax, source) {
  const worldReach = Math.max(WORLD_W, WORLD_H);
  for (let reach = rmax; ; reach *= 2) {
    const tiles = kerbsideTilesAlongRoads(cx, cy, rmin, reach);
    if (tiles.length) {
      const [tx, ty] = tiles[Math.floor(source() * tiles.length)];
      return { x: (tx + 0.5) * T, y: (ty + 0.5) * T, tx, ty };
    }
    if (reach >= worldReach) return null;
  }
}

function randomPublicKerbsideNear(cx, cy, rmin, rmax, source = random) {
  if (!IS_ISLAND) return randomPublicSidewalkNear(cx, cy, rmin, rmax, source);
  return randomTileNear(cx, cy, rmin, rmax, isKerbsideSidewalk, source) || kerbsideTileAlongRoads(cx, cy, rmin, rmax, source);
}
