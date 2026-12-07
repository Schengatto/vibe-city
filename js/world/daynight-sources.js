const NIGHT_LAMP_SPACING = 8;
const NIGHT_WINDOWS_PER_BUILDING = 3;
const NIGHT_WINDOW_LIT_PERCENT = 60;
const NIGHT_WINDOW_EDGE_INSET = 8;

const nightLightSources = { lamps: null, lampGroups: null, lanterns: null, windows: null };

function nightLightHash(index, slot) {
  let hash = Math.imul(index + 1, 0x9E3779B1) ^ Math.imul(slot + 1, 0x85EBCA6B);
  hash ^= hash >>> 15;
  hash = Math.imul(hash, 0x2C1B3C6D);
  hash ^= hash >>> 12;
  return hash >>> 0;
}

function nightLightRow(worldY) {
  return Math.min(MAP_H - 1, Math.max(0, Math.floor(worldY / T)));
}

function nightLightBucketByRow(points) {
  points.sort((a, b) => a.y - b.y);
  const rowStart = new Int32Array(MAP_H + 1);
  for (const point of points) rowStart[nightLightRow(point.y) + 1]++;
  for (let row = 0; row < MAP_H; row++) rowStart[row + 1] += rowStart[row];
  return { points, rowStart };
}

function nightLightLampBucket() {
  if (nightLightSources.lamps) return nightLightSources.lamps;
  const lamps = [];
  for (let ty = 0; ty < MAP_H; ty++) for (let tx = 0; tx < MAP_W; tx++) {
    if ((tx + ty) % NIGHT_LAMP_SPACING !== 0 || tileAt(tx, ty) !== SIDEWALK) continue;
    if (tileAt(tx - 1, ty) === ROAD || tileAt(tx + 1, ty) === ROAD || tileAt(tx, ty - 1) === ROAD || tileAt(tx, ty + 1) === ROAD) {
      lamps.push({ x: tx * T + T / 2, y: ty * T + T / 2, color: DISTRICT_PALETTE[districtOfTile(tx, ty)].lamp });
    }
  }
  return nightLightSources.lamps = nightLightBucketByRow(lamps);
}

function nightLightLampGroups() {
  if (nightLightSources.lampGroups) return nightLightSources.lampGroups;
  const pointsByColor = new Map();
  for (const lamp of nightLightLampBucket().points) {
    if (!pointsByColor.has(lamp.color)) pointsByColor.set(lamp.color, []);
    pointsByColor.get(lamp.color).push(lamp);
  }
  return nightLightSources.lampGroups = [...pointsByColor].map(([color, points]) => ({ color, bucket: nightLightBucketByRow(points) }));
}

function nightLightLanternBucket() {
  if (nightLightSources.lanterns) return nightLightSources.lanterns;
  return nightLightSources.lanterns = nightLightBucketByRow(chinaLanternPoints().map(({ x, y }) => ({ x, y })));
}

function nightLightWindowBucket() {
  if (nightLightSources.windows) return nightLightSources.windows;
  const windows = [];
  bldgs.forEach((building, index) => {
    const usableWidth = (building.x1 - building.x0 + 1) * T - 2 * NIGHT_WINDOW_EDGE_INSET;
    for (let slot = 0; slot < NIGHT_WINDOWS_PER_BUILDING; slot++) {
      const hash = nightLightHash(index, slot);
      if (hash % 100 >= NIGHT_WINDOW_LIT_PERCENT) continue;
      windows.push({
        x: building.x0 * T + NIGHT_WINDOW_EDGE_INSET + ((hash >>> 8) % 1000) / 1000 * usableWidth,
        y: (building.y1 + 1) * T - building.lift / 2,
      });
    }
  });
  return nightLightSources.windows = nightLightBucketByRow(windows);
}

function buildStreetLamps() {
  return nightLightLampBucket().points;
}

function buildWindowLights() {
  return nightLightWindowBucket().points;
}
