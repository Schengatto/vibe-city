const SP_CITY_NOISE_REACH = 8;
const SP_CITY_SEA_BORDER = 8;
const SP_CITY_EDGE_FADE = 24;
const SP_CITY_MIN_LAND_COMPONENT = 64;
const SP_CITY_NEIGHBOR_OFFSETS = [[1, 0], [-1, 0], [0, 1], [0, -1]];

let spCityLand = null;

function spCityLatticeValue(ix, iy, seed) {
  let h = Math.imul(ix, 374761393) ^ Math.imul(iy, 668265263) ^ Math.imul(seed, 2246822519);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 2147483647.5 - 1;
}

function spCityValueNoise(x, y, cellSize, seed) {
  const gx = x / cellSize, gy = y / cellSize;
  const ix = Math.floor(gx), iy = Math.floor(gy);
  const fx = gx - ix, fy = gy - iy;
  const sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy);
  const top = spCityLatticeValue(ix, iy, seed) * (1 - sx) + spCityLatticeValue(ix + 1, iy, seed) * sx;
  const bottom = spCityLatticeValue(ix, iy + 1, seed) * (1 - sx) + spCityLatticeValue(ix + 1, iy + 1, seed) * sx;
  return top * (1 - sy) + bottom * sy;
}

function spCityNoise(x, y) {
  return 5 * spCityValueNoise(x, y, 40, 11) + 3 * spCityValueNoise(x, y, 14, 23);
}

function spCitySegmentDistance(x, y, [ax, ay], [bx, by]) {
  const dx = bx - ax, dy = by - ay, lengthSquared = dx * dx + dy * dy;
  const t = lengthSquared ? Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / lengthSquared)) : 0;
  const offsetX = x - ax - t * dx, offsetY = y - ay - t * dy;
  return Math.sqrt(offsetX * offsetX + offsetY * offsetY);
}

function spCityChainDistance(x, y, points) {
  if (points.length === 1) return spCitySegmentDistance(x, y, points[0], points[0]);
  let nearest = Infinity;
  for (let k = 1; k < points.length; k++) {
    nearest = Math.min(nearest, spCitySegmentDistance(x, y, points[k - 1], points[k]));
  }
  return nearest;
}

function spCityStampChain(land, landmassId, { points, radius }) {
  const margin = radius + SP_CITY_NOISE_REACH;
  const xs = points.map(point => point[0]), ys = points.map(point => point[1]);
  const minX = Math.max(0, Math.floor(Math.min(...xs) - margin)), maxX = Math.min(MAP_W - 1, Math.ceil(Math.max(...xs) + margin));
  const minY = Math.max(0, Math.floor(Math.min(...ys) - margin)), maxY = Math.min(MAP_H - 1, Math.ceil(Math.max(...ys) + margin));
  for (let ty = minY; ty <= maxY; ty++) {
    for (let tx = minX; tx <= maxX; tx++) {
      const index = ty * MAP_W + tx;
      if (land[index] !== 0) continue;
      const edgeDistance = Math.min(tx, ty, MAP_W - 1 - tx, MAP_H - 1 - ty);
      if (edgeDistance < SP_CITY_SEA_BORDER) continue;
      const distance = spCityChainDistance(tx, ty, points);
      if (distance >= margin) continue;
      const edgeFade = Math.max(0, SP_CITY_EDGE_FADE - edgeDistance);
      if (distance >= radius + spCityNoise(tx, ty) - edgeFade) continue;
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

function spCityBuildLand() {
  const land = new Uint8Array(MAP_W * MAP_H);
  for (const name of Object.keys(SP_CITY_LANDS)) {
    for (const chain of SP_CITY_LANDS[name]) spCityStampChain(land, SP_CITY_LANDMASS[name], chain);
  }
  spCityRemoveSpecks(land);
  spCityLand = land;
  return land;
}

function spCityLandmassAt(tx, ty) {
  if (!spCityLand || tx < 0 || ty < 0 || tx >= MAP_W || ty >= MAP_H) return 0;
  return spCityLand[(ty | 0) * MAP_W + (tx | 0)];
}
