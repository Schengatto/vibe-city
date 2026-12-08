const SP_CITY_HOTEL_BEACH_REACH = 24;
const SP_CITY_ZONE_BY_ISLET = {
  [SP_CITY_LANDMASS.pelican]: MIXED,
  [SP_CITY_LANDMASS.golf]: GOLF_COURSE,
  [SP_CITY_LANDMASS.coral]: VILLA,
  [SP_CITY_LANDMASS.beach]: MIXED,
};

let spCityBeachDistance = null;

function spCityBuildBeachDistance() {
  const distance = new Uint8Array(MAP_W * MAP_H);
  for (let index = 0; index < distance.length; index++) {
    distance[index] = spCityLand[index] === SP_CITY_LANDMASS.beach ? 0 : SP_CITY_SEA_DISTANCE_CAP;
  }
  spCityRelaxSeaDistance(distance, 1);
  spCityRelaxSeaDistance(distance, -1);
  spCityBeachDistance = distance;
  return distance;
}

const spCityEastZone = (tx, ty) => {
  if (ty > 0.63 * MAP_H || spCityBeachDistance[ty * MAP_W + tx] <= SP_CITY_HOTEL_BEACH_REACH) return HOTEL;
  return ty < 0.30 * MAP_H ? MIXED : RESIDENTIAL;
};

const spCityWestZone = (tx, ty) => {
  const fx = tx / MAP_W, fy = ty / MAP_H;
  if (fx < 0.235 && fy > 0.5) return INDUSTRIAL;
  if (fy < 0.27) return DOWNTOWN;
  if (fy < 0.45) return CHINATOWN;
  return fy < 0.72 ? RESIDENTIAL : PORT;
};

function spCityZoneAt(tx, ty) {
  const landmass = spCityLandmassAt(tx, ty);
  if (landmass === SP_CITY_LANDMASS.west) return spCityWestZone(tx | 0, ty | 0);
  if (landmass === SP_CITY_LANDMASS.east) return spCityEastZone(tx | 0, ty | 0);
  return landmass in SP_CITY_ZONE_BY_ISLET ? SP_CITY_ZONE_BY_ISLET[landmass] : MIXED;
}

function spCityZoneAtCell(bx, by) {
  const centreX = Math.min(MAP_W - 1, Math.floor(bx * PERIOD + PERIOD / 2));
  const centreY = Math.min(MAP_H - 1, Math.floor(by * PERIOD + PERIOD / 2));
  return spCityZoneAt(centreX, centreY);
}
