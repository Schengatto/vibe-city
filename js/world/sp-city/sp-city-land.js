const SP_CITY_NOISE_REACH = 8;
const SP_CITY_SEA_BORDER = 8;
const SP_CITY_EDGE_FADE = 24;
const SP_CITY_MIN_LAND_COMPONENT = 64;
const SP_CITY_NEIGHBOR_OFFSETS = [[1, 0], [-1, 0], [0, 1], [0, -1]];

const spCityMath = Math;

let spCityLand = null;

const spCityLatticeValue = (ix, iy, seed) => {
  let h = spCityMath.imul(ix, 374761393) ^ spCityMath.imul(iy, 668265263) ^ spCityMath.imul(seed, 2246822519);
  h = spCityMath.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 2147483647.5 - 1;
};

const spCityValueNoise = (x, y, cellSize, seed) => {
  const gx = x / cellSize, gy = y / cellSize;
  const ix = spCityMath.floor(gx), iy = spCityMath.floor(gy);
  const fx = gx - ix, fy = gy - iy;
  const sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy);
  const top = spCityLatticeValue(ix, iy, seed) * (1 - sx) + spCityLatticeValue(ix + 1, iy, seed) * sx;
  const bottom = spCityLatticeValue(ix, iy + 1, seed) * (1 - sx) + spCityLatticeValue(ix + 1, iy + 1, seed) * sx;
  return top * (1 - sy) + bottom * sy;
};

const spCityNoise = (x, y) => {
  return 5 * spCityValueNoise(x, y, 40, 11) + 3 * spCityValueNoise(x, y, 14, 23);
};

const spCitySegmentDistance = (x, y, start, end) => {
  const ax = start[0], ay = start[1], dx = end[0] - ax, dy = end[1] - ay, lengthSquared = dx * dx + dy * dy;
  const t = lengthSquared ? spCityMath.max(0, spCityMath.min(1, ((x - ax) * dx + (y - ay) * dy) / lengthSquared)) : 0;
  const offsetX = x - ax - t * dx, offsetY = y - ay - t * dy;
  return spCityMath.sqrt(offsetX * offsetX + offsetY * offsetY);
};

const spCityChainDistance = (x, y, points) => {
  if (points.length === 1) return spCitySegmentDistance(x, y, points[0], points[0]);
  let nearest = spCitySegmentDistance(x, y, points[0], points[1]);
  for (let k = 2; k < points.length; k++) {
    nearest = spCityMath.min(nearest, spCitySegmentDistance(x, y, points[k - 1], points[k]));
  }
  return nearest;
};

function spCityStampChain(land, landmassId, { points, radius }) {
  const margin = radius + SP_CITY_NOISE_REACH;
  const xs = points.map(point => point[0]), ys = points.map(point => point[1]);
  const minX = spCityMath.max(0, spCityMath.floor(spCityMath.min(...xs) - margin)), maxX = spCityMath.min(MAP_W - 1, spCityMath.ceil(spCityMath.max(...xs) + margin));
  const minY = spCityMath.max(0, spCityMath.floor(spCityMath.min(...ys) - margin)), maxY = spCityMath.min(MAP_H - 1, spCityMath.ceil(spCityMath.max(...ys) + margin));
  for (let ty = minY; ty <= maxY; ty++) {
    for (let tx = minX; tx <= maxX; tx++) {
      const index = ty * MAP_W + tx;
      if (land[index] !== 0) continue;
      const edgeDistance = spCityMath.min(tx, ty, MAP_W - 1 - tx, MAP_H - 1 - ty);
      if (edgeDistance < SP_CITY_SEA_BORDER) continue;
      const distance = spCityChainDistance(tx, ty, points);
      if (distance >= margin) continue;
      const edgeFade = spCityMath.max(0, SP_CITY_EDGE_FADE - edgeDistance);
      const surelyInside = distance < radius - SP_CITY_NOISE_REACH - edgeFade;
      if (!surelyInside && distance >= radius + spCityNoise(tx, ty) - edgeFade) continue;
      land[index] = landmassId;
    }
  }
}

function spCityFloodComponent(land, visited, queue, start) {
  const landmassId = land[start];
  let head = 0, tail = 0;
  queue[tail++] = start;
  visited[start] = 1;
  while (head < tail) {
    const index = queue[head++];
    const x = index % MAP_W, y = (index - x) / MAP_W;
    for (const [dx, dy] of SP_CITY_NEIGHBOR_OFFSETS) {
      const nx = x + dx, ny = y + dy;
      if (nx < 0 || ny < 0 || nx >= MAP_W || ny >= MAP_H) continue;
      const neighbor = ny * MAP_W + nx;
      if (visited[neighbor] || land[neighbor] !== landmassId) continue;
      visited[neighbor] = 1;
      queue[tail++] = neighbor;
    }
  }
  return tail;
}

function spCityRemoveSpecks(land) {
  const visited = new Uint8Array(land.length);
  const queue = new Int32Array(land.length);
  for (let start = 0; start < land.length; start++) {
    if (land[start] === 0 || visited[start]) continue;
    const size = spCityFloodComponent(land, visited, queue, start);
    if (size >= SP_CITY_MIN_LAND_COMPONENT) continue;
    for (let k = 0; k < size; k++) land[queue[k]] = 0;
  }
}

function spCitySmoothCoastTile(land, index) {
  let landNeighbours = 0, neighbourLandmass = 0;
  for (const step of [1, -1, MAP_W, -MAP_W]) {
    const landmassId = land[index + step];
    if (!landmassId) continue;
    landNeighbours++;
    neighbourLandmass = neighbourLandmass || landmassId;
  }
  const replacement = land[index] ? (landNeighbours <= 1 ? 0 : land[index]) : (landNeighbours >= 3 ? neighbourLandmass : 0);
  if (replacement === land[index]) return false;
  land[index] = replacement;
  return true;
}

function spCitySmoothCoast(land) {
  let changed = true;
  while (changed) {
    changed = false;
    for (let y = 1; y < MAP_H - 1; y++) for (let x = 1; x < MAP_W - 1; x++) changed = spCitySmoothCoastTile(land, y * MAP_W + x) || changed;
  }
}

function spCityBuildLand() {
  const land = new Uint8Array(MAP_W * MAP_H);
  for (const name of Object.keys(SP_CITY_LANDS)) {
    for (const chain of SP_CITY_LANDS[name]) spCityStampChain(land, SP_CITY_LANDMASS[name], chain);
  }
  spCityRemoveSpecks(land);
  spCitySmoothCoast(land);
  spCityLand = land;
  return land;
}

function spCityLandmassAt(tx, ty) {
  if (!spCityLand || tx < 0 || ty < 0 || tx >= MAP_W || ty >= MAP_H) return 0;
  return spCityLand[(ty | 0) * MAP_W + (tx | 0)];
}
