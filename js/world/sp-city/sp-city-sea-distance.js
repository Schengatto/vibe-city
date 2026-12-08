const SP_CITY_SEA_DISTANCE_CAP = 32;

let spCitySeaDistance = null;

const spCityPassNeighborMin = (distance, index, direction) => {
  const back = index - direction, up = index - direction * MAP_W;
  let nearest = distance[back];
  if (distance[up - direction] < nearest) nearest = distance[up - direction];
  if (distance[up] < nearest) nearest = distance[up];
  if (distance[up + direction] < nearest) nearest = distance[up + direction];
  return nearest;
};

function spCityRelaxSeaDistance(distance, direction) {
  for (let step = 1; step < MAP_H - 1; step++) {
    const y = direction > 0 ? step : MAP_H - 1 - step;
    for (let column = 1; column < MAP_W - 1; column++) {
      const index = y * MAP_W + (direction > 0 ? column : MAP_W - 1 - column);
      if (!distance[index]) continue;
      const reached = spCityPassNeighborMin(distance, index, direction) + 1;
      if (reached < distance[index]) distance[index] = reached;
    }
  }
}

function spCityBuildSeaDistance() {
  const distance = new Uint8Array(MAP_W * MAP_H);
  for (let index = 0; index < distance.length; index++) distance[index] = spCityLand[index] ? SP_CITY_SEA_DISTANCE_CAP : 0;
  spCityRelaxSeaDistance(distance, 1);
  spCityRelaxSeaDistance(distance, -1);
  spCitySeaDistance = distance;
  return distance;
}

function spCitySeaDistanceAt(tx, ty) {
  if (!spCitySeaDistance || tx < 0 || ty < 0 || tx >= MAP_W || ty >= MAP_H) return 0;
  return spCitySeaDistance[ty * MAP_W + tx];
}
