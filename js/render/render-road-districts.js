const ROAD_TILE_UNSET = 255;
const roadTileDistrictCache = { source: null, districts: null };
const roadColorAt = (x, y) => IS_ISLAND ? spCityBlendedPaletteColor(x, y, 'road') : DISTRICT_PALETTE[roadTileDistrictAt(x, y)].road;
const edgeDistrict = edge => districtOfTile(edge.cx / T, edge.cy / T);

function edgesByDistrict(edgeList) {
  const groups = new Map();
  for (const edge of edgeList) {
    const district = edgeDistrict(edge);
    if (!groups.has(district)) groups.set(district, []);
    groups.get(district).push(edge);
  }
  return [...groups].sort(([first], [second]) => first - second);
}
function roadTileDistrictAt(x, y) {
  if (x < 0 || y < 0 || x >= MAP_W || y >= MAP_H) return districtOfTile(x, y);
  const district = roadTileDistricts()[gi(x, y)];
  return district === ROAD_TILE_UNSET ? districtOfTile(x, y) : district;
}
function roadTileDistricts() {
  const source = IS_ISLAND ? spCityLand : grid;
  if (roadTileDistrictCache.source === source) return roadTileDistrictCache.districts;
  const districts = new Uint8Array(MAP_W * MAP_H).fill(ROAD_TILE_UNSET);
  for (const edge of edges) markEdgeRoadTiles(districts, edge, edgeDistrict(edge));
  roadTileDistrictCache.source = source; roadTileDistrictCache.districts = districts;
  return districts;
}
function markEdgeRoadTiles(districts, edge, district) {
  const A = nodes[edge.a], B = nodes[edge.b], steps = Math.max(1, Math.ceil(edge.len / T)), reach = Math.ceil(HALF_ROAD / T);
  for (let step = 0; step <= steps; step++) {
    const point = bez(A, B, edge.cx, edge.cy, step / steps);
    markTilesAround(districts, Math.floor(point.x / T), Math.floor(point.y / T), reach, district);
  }
}
function markTilesAround(districts, tileX, tileY, reach, district) {
  const x0 = Math.max(0, tileX - reach), x1 = Math.min(MAP_W - 1, tileX + reach);
  const y0 = Math.max(0, tileY - reach), y1 = Math.min(MAP_H - 1, tileY + reach);
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
    const index = gi(x, y), current = districts[index];
    districts[index] = current === ROAD_TILE_UNSET ? district : Math.max(current, district);
  }
}
