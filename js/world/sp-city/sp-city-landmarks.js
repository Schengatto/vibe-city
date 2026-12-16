const SP_CITY_LANDMARK_FACTOR = 2;
const SP_CITY_UNSCALED_SERVICES = ['army'];

const spCityScaledLandmarkCount = count => (IS_ISLAND ? count * SP_CITY_LANDMARK_FACTOR : count);

function spCityScaleServiceCounts(counts) {
  if (!IS_ISLAND) return counts;
  const scaled = {};
  for (const type of Object.keys(counts)) {
    scaled[type] = SP_CITY_UNSCALED_SERVICES.includes(type) ? counts[type] : counts[type] * SP_CITY_LANDMARK_FACTOR;
  }
  return scaled;
}

function spCityLandmarkSiteAllowed(def, x0, y0) {
  if (!IS_ISLAND) return true;
  const landmass = spCityLandmassAt(x0 + (def.w >> 1), y0 + (def.h >> 1));
  return landmass === SP_CITY_LANDMASS.west || landmass === SP_CITY_LANDMASS.east;
}

function spCityEastLandmarkSpot(def) {
  if (!IS_ISLAND || !GUARANTEED_LANDMARKS.includes(def.type)) return null;
  for (let attempt = 0; attempt < LANDMARK_RANDOM_TRIES; attempt++) {
    const x0 = rndi(6, MAP_W - def.w - 6), y0 = rndi(6, MAP_H - def.h - 6);
    const centreLandmass = spCityLandmassAt(x0 + (def.w >> 1), y0 + (def.h >> 1));
    if (centreLandmass === SP_CITY_LANDMASS.east && fitsLandmark(def, x0, y0, LANDMARK_SPACING)) return { x0, y0 };
  }
  return null;
}

const MECHANIC_DEF = { type: 'mechanic', w: 6, h: 5 };
const MECHANIC_LANDMASSES = [SP_CITY_LANDMASS.west, SP_CITY_LANDMASS.east];

function mechanicCentreLandmass(x0, y0) {
  return spCityLandmassAt(x0 + (MECHANIC_DEF.w >> 1), y0 + (MECHANIC_DEF.h >> 1));
}

function mechanicDoorTouchesRoad(x0, y0) {
  const door = landmarkDoor({ x0, y0, x1: x0 + MECHANIC_DEF.w - 1, y1: y0 + MECHANIC_DEF.h - 1, cx: 0, cy: 0 });
  const doorX = Math.floor(door.x / T), doorY = Math.floor(door.y / T);
  return [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => tileAt(doorX + dx, doorY + dy) === ROAD);
}

function mechanicSpotFits(landmass, x0, y0, spacing) {
  return mechanicCentreLandmass(x0, y0) === landmass && fitsLandmark(MECHANIC_DEF, x0, y0, spacing) && mechanicDoorTouchesRoad(x0, y0);
}

function spCityMechanicSpot(landmass, random) {
  const { w, h } = MECHANIC_DEF;
  for (let attempt = 0; attempt < LANDMARK_RANDOM_TRIES; attempt++) {
    const x0 = 6 + Math.floor(random() * (MAP_W - w - 11)), y0 = 6 + Math.floor(random() * (MAP_H - h - 11));
    if (mechanicSpotFits(landmass, x0, y0, LANDMARK_SPACING)) return { x0, y0 };
  }
  for (let y0 = 6; y0 <= MAP_H - h - 6; y0++) for (let x0 = 6; x0 <= MAP_W - w - 6; x0++) {
    if (mechanicSpotFits(landmass, x0, y0, 0)) return { x0, y0 };
  }
  return null;
}

function placeMechanics() {
  if (!IS_ISLAND) return;
  const random = makeRandomStream(hashStr(CITY_CODE + ':MECHANIC'));
  for (const landmass of MECHANIC_LANDMASSES) {
    const spot = spCityMechanicSpot(landmass, random);
    if (spot) registerLandmark(MECHANIC_DEF, spot.x0, spot.y0);
  }
}
