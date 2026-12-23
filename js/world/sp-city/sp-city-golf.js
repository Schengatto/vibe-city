const SP_CITY_GOLF_POND_LEVEL = 0.56;
const SP_CITY_GOLF_BUNKER_LEVEL = 0.68;
const SP_CITY_GOLF_GROVE_LEVEL = 0.72;
const SP_CITY_GOLF_SHORE_CLEARANCE = 4;
const SP_CITY_GOLF_ROAD_CLEARANCE = 2;
const SP_CITY_GOLF_ROAD_FADE = 8;
const SP_CITY_GOLF_ROAD_FADE_STEP = 0.05;

const spCityIsRoadside = tile => tile === ROAD || tile === SIDEWALK;

function spCityRoadsideOnRing(tx, ty, radius) {
  for (let step = -radius; step <= radius; step++) {
    const ring = [[step, -radius], [step, radius], [-radius, step], [radius, step]];
    if (ring.some(([dx, dy]) => spCityIsRoadside(grid[gi(tx + dx, ty + dy)]))) return true;
  }
  return false;
}

function spCityGolfRoadDistance(tx, ty) {
  let distance = 1;
  while (distance < SP_CITY_GOLF_ROAD_FADE && !spCityRoadsideOnRing(tx, ty, distance)) distance++;
  return distance;
}

function spCityGolfHazardFits(tx, ty, noise, level) {
  if (noise <= level || spCitySeaDistance[gi(tx, ty)] < SP_CITY_GOLF_SHORE_CLEARANCE) return false;
  const roadDistance = spCityGolfRoadDistance(tx, ty);
  return roadDistance > SP_CITY_GOLF_ROAD_CLEARANCE && noise > level + (SP_CITY_GOLF_ROAD_FADE - roadDistance) * SP_CITY_GOLF_ROAD_FADE_STEP;
}

function spCityGolfTile(tx, ty) {
  const pondNoise = spCityValueNoise(tx, ty, 13, 41), bunkerNoise = spCityValueNoise(tx, ty, 8, 53);
  if (pondNoise > SP_CITY_GOLF_POND_LEVEL) return spCityGolfHazardFits(tx, ty, pondNoise, SP_CITY_GOLF_POND_LEVEL) ? WATER : GRASS;
  if (bunkerNoise > SP_CITY_GOLF_BUNKER_LEVEL) return spCityGolfHazardFits(tx, ty, bunkerNoise, SP_CITY_GOLF_BUNKER_LEVEL) ? SAND : GRASS;
  const scatter = hash2(tx * 3 + 17, ty * 5 + 29);
  const inGrove = spCityValueNoise(tx, ty, 6, 67) > SP_CITY_GOLF_GROVE_LEVEL && scatter % 2 === 0;
  return inGrove || scatter % 70 === 0 ? TREE : GRASS;
}

function spCityBakeGolf() {
  for (let index = 0; index < grid.length; index++) {
    if (spCityLand[index] !== SP_CITY_LANDMASS.golf || grid[index] !== GRASS) continue;
    const x = index % MAP_W;
    grid[index] = spCityGolfTile(x, (index - x) / MAP_W);
  }
}
