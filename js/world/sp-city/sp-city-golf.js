const SP_CITY_GOLF_POND_LEVEL = 0.56;
const SP_CITY_GOLF_BUNKER_LEVEL = 0.68;
const SP_CITY_GOLF_GROVE_LEVEL = 0.72;
const SP_CITY_GOLF_SHORE_CLEARANCE = 4;

function spCityGolfTile(tx, ty) {
  if (spCityValueNoise(tx, ty, 13, 41) > SP_CITY_GOLF_POND_LEVEL) return WATER;
  if (spCityValueNoise(tx, ty, 8, 53) > SP_CITY_GOLF_BUNKER_LEVEL) return SAND;
  const scatter = hash2(tx * 3 + 17, ty * 5 + 29);
  const inGrove = spCityValueNoise(tx, ty, 6, 67) > SP_CITY_GOLF_GROVE_LEVEL && scatter % 2 === 0;
  return inGrove || scatter % 70 === 0 ? TREE : GRASS;
}

function spCityBakeGolf() {
  for (let index = 0; index < grid.length; index++) {
    if (spCityLand[index] !== SP_CITY_LANDMASS.golf || grid[index] !== GRASS) continue;
    const x = index % MAP_W, y = (index - x) / MAP_W, tile = spCityGolfTile(x, y);
    const needsInland = tile === WATER || tile === SAND;
    grid[index] = needsInland && spCitySeaDistance[index] < SP_CITY_GOLF_SHORE_CLEARANCE ? GRASS : tile;
  }
}
