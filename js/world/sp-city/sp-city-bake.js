const SP_CITY_BASE_TILES = [WATER, BUILDING, BUILDING, SAND, GRASS, GRASS, BUILDING];

function spCityBakeTiles() {
  for (let index = 0; index < grid.length; index++) grid[index] = SP_CITY_BASE_TILES[spCityLand ? spCityLand[index] : 0];
}

const spCityVergeKeepsTile = tile => tile === ROAD || tile === SIDEWALK || tile === SAND;

function spCityBakeVerge() {
  for (let index = 0; index < grid.length; index++) {
    if (!spCityLand[index] || spCitySeaDistance[index] > SP_CITY_VERGE || spCityVergeKeepsTile(grid[index])) continue;
    grid[index] = GRASS;
  }
}
