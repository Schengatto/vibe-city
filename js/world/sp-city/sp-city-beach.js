const SP_CITY_SHORE_DEPTH_CAP = 6;
const SP_CITY_BEACH_CLUSTER_CELL = 11;
const SP_CITY_BEACH_CLUSTER_SEED = 89;
const SP_CITY_BEACH_CLUSTER_LEVEL = 0.3;
const SP_CITY_BEACH_DRY_LINE = 3;
const SP_CITY_BEACH_PALM_LINE = 9;
const SP_CITY_BEACH_PALM_SPACING = 23;

let spCityShoreDepth = null;
const spCityBeachProps = [];

function spCityBuildShoreDepth() {
  const depth = new Uint8Array(MAP_W * MAP_H);
  for (let index = 0; index < depth.length; index++) depth[index] = spCityLand[index] ? 0 : SP_CITY_SHORE_DEPTH_CAP;
  spCityRelaxSeaDistance(depth, 1);
  spCityRelaxSeaDistance(depth, -1);
  spCityShoreDepth = depth;
  return depth;
}

const SP_CITY_PALM_CLEARANCE = [[-1, -1], [0, -1], [1, -1], [-1, 0], [1, 0], [-1, 1], [0, 1], [1, 1]];

const spCityBeachSandAt = (x, y) => spCityLandmassAt(x, y) === SP_CITY_LANDMASS.beach && grid[gi(x, y)] === SAND;

const spCityPalmHasClearance = (x, y) => SP_CITY_PALM_CLEARANCE.every(([dx, dy]) => {
  const tile = grid[gi(x + dx, y + dy)];
  return tile !== BUILDING && tile !== ROAD;
});

function spCityBeachPropKind(x, y, h) {
  const seaDistance = spCitySeaDistanceAt(x, y);
  if (seaDistance < SP_CITY_BEACH_DRY_LINE) return null;
  if (seaDistance >= SP_CITY_BEACH_PALM_LINE) return h % SP_CITY_BEACH_PALM_SPACING === 0 && spCityPalmHasClearance(x, y) ? 'palm' : null;
  if (spCityValueNoise(x, y, SP_CITY_BEACH_CLUSTER_CELL, SP_CITY_BEACH_CLUSTER_SEED) < SP_CITY_BEACH_CLUSTER_LEVEL) return null;
  const pick = (h >>> 8) % 6;
  if (pick === 0) return 'umbrella';
  return pick === 1 ? 'towel' : null;
}

function spCityBakeBeach() {
  spCityBuildShoreDepth();
  spCityBeachProps.length = 0;
  for (let y = 1; y < MAP_H - 1; y++) for (let x = 1; x < MAP_W - 1; x++) {
    if (!spCityBeachSandAt(x, y)) continue;
    const h = hash2(x * 7 + 3, y * 13 + 5), kind = spCityBeachPropKind(x, y, h);
    if (kind) spCityBeachProps.push({ kind, x, y, h });
  }
}
