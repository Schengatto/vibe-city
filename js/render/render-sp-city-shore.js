const SP_CITY_SHORE_LEVEL = 0.5;
const SP_CITY_SHORE_REACH = 2;
const SP_CITY_SHORE_SPLITS = 4;
const SP_CITY_SHORE_SPAN = [0.36, 0.58];
const SP_CITY_SHORE_RIM_WIDTH = 0.07;
const SP_CITY_SHORE_CELL = [[0, 0], [1, 0], [1, 1], [0, 1]];
const SP_CITY_SHORE_SOURCES = [-2, -1, 0, 1, 2].flatMap(dy => [-2, -1, 0, 1, 2].map(dx => [dx, dy]))
  .filter(([dx, dy]) => dx || dy).sort((a, b) => a[0] * a[0] + a[1] * a[1] - b[0] * b[0] - b[1] * b[1]);
const SP_CITY_SHORE_RIMS = { sand: 'rgba(118,88,46,.30)', grass: 'rgba(206,188,140,.9)', paving: 'rgba(64,62,58,.5)', quay: 'rgba(64,62,58,.5)' };
const SP_CITY_SHORE_FOAM = [[-0.035, 0, 'rgba(244,252,250,.85)'], [-0.11, -0.08, 'rgba(255,255,255,.25)']];
let spCityShoreSums = null;

function spCitySummedArea(valueAt) {
  const width = MAP_W + 1, sums = new Float64Array(width * (MAP_H + 1));
  for (let y = 0; y < MAP_H; y++) {
    let rowSum = 0;
    for (let x = 0; x < MAP_W; x++) {
      rowSum += valueAt(y * MAP_W + x);
      sums[(y + 1) * width + x + 1] = sums[y * width + x + 1] + rowSum;
    }
  }
  return sums;
}

function spCityBoxMean(sums, x0, y0, x1, y1, outside) {
  const left = Math.max(0, x0), top = Math.max(0, y0), right = Math.min(MAP_W - 1, x1), bottom = Math.min(MAP_H - 1, y1);
  const area = (x1 - x0 + 1) * (y1 - y0 + 1);
  if (left > right || top > bottom) return outside;
  const width = MAP_W + 1, inside = (right - left + 1) * (bottom - top + 1);
  const sum = sums[(bottom + 1) * width + right + 1] - sums[top * width + right + 1] - sums[(bottom + 1) * width + left] + sums[top * width + left];
  return (sum + outside * (area - inside)) / area;
}

const spCityLandSums = () => spCitySummedArea(index => spCityLand[index] ? 1 : 0);

function spCityShoreField(vx, vy) {
  if (!spCityShoreSums) spCityShoreSums = spCityLandSums();
  const reach = SP_CITY_SHORE_REACH;
  return spCityBoxMean(spCityShoreSums, vx - reach, vy - reach, vx + reach - 1, vy + reach - 1, 0);
}

const spCityShoreCorners = (x, y) => [spCityShoreField(x, y), spCityShoreField(x + 1, y), spCityShoreField(x + 1, y + 1), spCityShoreField(x, y + 1)];
const spCityShoreBilinear = (corners, u, v) => (corners[0] + (corners[1] - corners[0]) * u) * (1 - v) + (corners[3] + (corners[2] - corners[3]) * u) * v;
const spCityIsSeaTile = (x, y) => x >= 0 && y >= 0 && x < MAP_W && y < MAP_H && !spCityLand[gi(x, y)] && grid[gi(x, y)] === WATER;

function spCityTraceShoreCell(corners, px, py, i, j, level, sign) {
  const splits = SP_CITY_SHORE_SPLITS, size = T / splits;
  const points = SP_CITY_SHORE_CELL.map(([dx, dy]) => [px + (i + dx) * size, py + (j + dy) * size,
    sign * (spCityShoreBilinear(corners, (i + dx) / splits, (j + dy) / splits) - level)]);
  let started = false;
  const addPoint = (x, y) => {
    if (started) ctx.lineTo(x, y); else ctx.moveTo(x, y);
    started = true;
  };
  points.forEach((from, k) => {
    const to = points[(k + 1) % 4];
    if (from[2] >= 0) addPoint(from[0], from[1]);
    if ((from[2] >= 0) === (to[2] >= 0)) return;
    const t = from[2] / (from[2] - to[2]);
    addPoint(from[0] + (to[0] - from[0]) * t, from[1] + (to[1] - from[1]) * t);
  });
  if (started) ctx.closePath();
}

function spCityTraceShoreRegion(corners, px, py, level, sign) {
  ctx.beginPath();
  for (let j = 0; j < SP_CITY_SHORE_SPLITS; j++) for (let i = 0; i < SP_CITY_SHORE_SPLITS; i++) {
    spCityTraceShoreCell(corners, px, py, i, j, level, sign);
  }
}

function spCityPaintShoreBand(corners, px, py, low, high, paint) {
  const least = Math.min(...corners), most = Math.max(...corners);
  if (most < low || least >= high) return;
  ctx.save();
  if (least < low) { spCityTraceShoreRegion(corners, px, py, low, 1); ctx.clip(); }
  if (most >= high) { spCityTraceShoreRegion(corners, px, py, high, -1); ctx.clip(); }
  paint();
  ctx.restore();
}

function spCityShoreMaterial(tile) {
  if (tile === SAND) return 'sand';
  if (tile === QUAY || tile === PROP) return 'quay';
  return tile === SIDEWALK || tile === ROAD || tile === ALLEY ? 'paving' : 'grass';
}

function spCityShoreSource(x, y) {
  const offset = SP_CITY_SHORE_SOURCES.find(([dx, dy]) => spCityLandmassAt(x + dx, y + dy));
  return offset ? { x: x + offset[0], y: y + offset[1] } : null;
}

function drawSpCityShoreMaterial(material, source, px, py, x, y) {
  if (material === 'sand') return drawSpCitySandTile(px, py, x, y);
  if (material === 'quay') return drawQuayTile(px, py, x, y);
  const district = districtOfTile(source.x, source.y);
  if (material === 'grass') { drawSpCityGrassTintPatch(x, y); return drawGrass(px, py, x, y, district); }
  ctx.fillStyle = spCityBlendedPaletteColor(source.x, source.y, 'sidewalk'); ctx.fillRect(px, py, T, T);
  drawPavingSlabs(px, py, x, y);
}

const spCityFillShoreTile = (px, py, color) => { ctx.fillStyle = color; ctx.fillRect(px, py, T, T); };

function drawSpCityShoreTile(tile, px, py, x, y) {
  const sea = spCityIsSeaTile(x, y);
  if (!sea && (!spCityLandmassAt(x, y) || tile === WATER)) return;
  const corners = spCityShoreCorners(x, y), [spanLow, spanHigh] = SP_CITY_SHORE_SPAN;
  if (Math.max(...corners) < spanLow || Math.min(...corners) >= spanHigh) return;
  const source = sea ? spCityShoreSource(x, y) : { x, y };
  if (!source) return;
  const material = spCityShoreMaterial(grid[gi(source.x, source.y)]), level = SP_CITY_SHORE_LEVEL;
  if (sea) spCityPaintShoreBand(corners, px, py, level, Infinity, () => drawSpCityShoreMaterial(material, source, px, py, x, y));
  else spCityPaintShoreBand(corners, px, py, -Infinity, level, () => drawSpCitySeaPatch(x - 1, y - 1, 3, 3));
  spCityPaintShoreBand(corners, px, py, level, level + SP_CITY_SHORE_RIM_WIDTH, () => spCityFillShoreTile(px, py, SP_CITY_SHORE_RIMS[material]));
  for (const [low, high, color] of SP_CITY_SHORE_FOAM) {
    spCityPaintShoreBand(corners, px, py, level + low, level + high, () => spCityFillShoreTile(px, py, color));
  }
}
