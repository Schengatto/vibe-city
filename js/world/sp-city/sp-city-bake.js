const SP_CITY_BASE_TILES = [WATER, BUILDING, BUILDING, SAND, GRASS, GRASS, BUILDING];

function spCityBakeTiles() {
  for (let index = 0; index < grid.length; index++) grid[index] = SP_CITY_BASE_TILES[spCityLand[index]];
}

const SP_CITY_POND_STEPS = [[1, 0], [-1, 0], [0, 1], [0, -1]];

const spCityVergeKeepsTile = tile => tile === ROAD || tile === SIDEWALK || tile === SAND;

function spCityDrainPond(start) {
  const stack = [start];
  grid[start] = GRASS;
  while (stack.length) {
    const current = stack.pop(), x = current % MAP_W, y = (current - x) / MAP_W;
    for (const [dx, dy] of SP_CITY_POND_STEPS) {
      const next = gi(x + dx, y + dy);
      if (x + dx < 0 || y + dy < 0 || x + dx >= MAP_W || y + dy >= MAP_H || grid[next] !== WATER || !spCityLand[next]) continue;
      grid[next] = GRASS;
      stack.push(next);
    }
  }
}

function spCityDrainShorePonds() {
  for (let index = 0; index < grid.length; index++) {
    if (grid[index] === WATER && spCityLand[index] && spCitySeaDistance[index] <= SP_CITY_VERGE) spCityDrainPond(index);
  }
}

function spCityBakeVerge() {
  spCityDrainShorePonds();
  for (let index = 0; index < grid.length; index++) {
    if (!spCityLand[index] || spCitySeaDistance[index] > SP_CITY_VERGE || spCityVergeKeepsTile(grid[index])) continue;
    grid[index] = GRASS;
  }
}
