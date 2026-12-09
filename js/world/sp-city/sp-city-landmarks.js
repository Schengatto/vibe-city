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
