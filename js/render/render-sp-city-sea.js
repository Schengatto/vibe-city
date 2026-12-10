const SP_CITY_SEA_SHALLOW = [98, 196, 192];
const SP_CITY_SEA_MID = [46, 134, 168];
const SP_CITY_SEA_DEEP = [34, 86, 132];
const SP_CITY_SEA_MID_DEPTH = 0.4;
const SP_CITY_SEA_BLUR = 2;
const SP_CITY_SEA_SWELL = 16;
const SP_CITY_SAND_TEXTURE = 'icons/terrain-beach.png';
const SP_CITY_SAND_TEXTURE_TILES = 4;
const spCitySeaState = { canvas: null, sandImage: null, sandRequested: false };
registerCanvasCacheReset(() => { spCitySeaState.canvas = null; });

function spCityWriteSeaPixel(data, offset, x, y, depthSums) {
  const blur = SP_CITY_SEA_BLUR;
  const depth = spCityBoxMean(depthSums, x - blur, y - blur, x + blur, y + blur, SP_CITY_SHORE_DEPTH_CAP) / SP_CITY_SHORE_DEPTH_CAP;
  const deep = depth >= SP_CITY_SEA_MID_DEPTH;
  const from = deep ? SP_CITY_SEA_MID : SP_CITY_SEA_SHALLOW, to = deep ? SP_CITY_SEA_DEEP : SP_CITY_SEA_MID;
  const amount = deep ? (depth - SP_CITY_SEA_MID_DEPTH) / (1 - SP_CITY_SEA_MID_DEPTH) : depth / SP_CITY_SEA_MID_DEPTH;
  const swell = (smoothNoise(x / 9, y / 9) - 0.5) * SP_CITY_SEA_SWELL * depth;
  data[offset] = from[0] + (to[0] - from[0]) * amount + swell;
  data[offset + 1] = from[1] + (to[1] - from[1]) * amount + swell;
  data[offset + 2] = from[2] + (to[2] - from[2]) * amount + swell;
  data[offset + 3] = 255;
}

function spCityBuildSeaCanvas() {
  const depthSums = spCitySummedArea(index => spCityShoreDepth[index]);
  const canvas = document.createElement('canvas');
  canvas.width = MAP_W; canvas.height = MAP_H;
  const context = canvas.getContext('2d'), image = context.createImageData(MAP_W, MAP_H), data = image.data;
  for (let y = 0; y < MAP_H; y++) for (let x = 0; x < MAP_W; x++) spCityWriteSeaPixel(data, (y * MAP_W + x) * 4, x, y, depthSums);
  context.putImageData(image, 0, 0);
  return canvas;
}

function drawSpCitySeaPatch(tx, ty, width, height) {
  if (!spCitySeaState.canvas) spCitySeaState.canvas = spCityBuildSeaCanvas();
  const left = Math.max(0, tx), top = Math.max(0, ty);
  const right = Math.min(MAP_W, tx + width), bottom = Math.min(MAP_H, ty + height);
  ctx.drawImage(spCitySeaState.canvas, left, top, right - left, bottom - top,
    left * T - camX, top * T - camY, (right - left) * T, (bottom - top) * T);
}

function drawSpCitySeaRow(y, x0, x1) {
  ctx.save();
  ctx.beginPath();
  let runStart = -1, wetRuns = 0;
  for (let x = x0; x <= x1 + 1; x++) {
    const wet = x <= x1 && spCityIsSeaTile(x, y);
    if (wet && runStart < 0) runStart = x;
    if (wet || runStart < 0) continue;
    ctx.rect(runStart * T - camX, y * T - camY, (x - runStart) * T, T);
    runStart = -1;
    wetRuns++;
  }
  if (wetRuns) {
    ctx.clip();
    drawSpCitySeaPatch(x0 - 1, y - 1, x1 - x0 + 3, 3);
  }
  ctx.restore();
}

function spCitySandImage() {
  if (spCitySeaState.sandRequested || typeof Image === 'undefined') return spCitySeaState.sandImage;
  spCitySeaState.sandRequested = true;
  const image = new Image();
  image.onload = () => { spCitySeaState.sandImage = image; worldChunks.clear(); };
  image.src = SP_CITY_SAND_TEXTURE;
  return null;
}

function drawSpCitySandTile(px, py, x, y) {
  const image = spCitySandImage(), tiles = SP_CITY_SAND_TEXTURE_TILES, half = T / 2;
  if (image) ctx.drawImage(image, (x % tiles) * T, (y % tiles) * T, T, T, px, py, T, T);
  else { ctx.fillStyle = '#e2d3a6'; ctx.fillRect(px, py, T, T); }
  for (let quarter = 0; quarter < 4; quarter++) {
    const qx = quarter & 1, qy = quarter >> 1, dune = smoothNoise(x / 6 + qx / 12, y / 6 + qy / 12);
    ctx.fillStyle = `rgba(160,118,62,${(0.2 * dune).toFixed(3)})`;
    ctx.fillRect(px + qx * half, py + qy * half, half, half);
  }
  const h = hash2(x * 5 + 1, y * 3 + 7);
  if (h % 9 === 0) { ctx.fillStyle = 'rgba(255,252,240,.8)'; ctx.fillRect(px + (h & 15) + 6, py + ((h >> 4) & 15) + 6, 3, 2); }
  if (h % 13 === 1) { ctx.fillStyle = 'rgba(96,80,60,.35)'; ctx.fillRect(px + ((h >> 8) & 15) + 4, py + ((h >> 12) & 15) + 4, 2, 2); }
}

function spCityPrepareSeaRender() {
  if (!IS_ISLAND || typeof Image === 'undefined') return;
  spCityShoreSums = spCityLandSums();
  spCitySeaState.canvas = spCityBuildSeaCanvas();
  spCitySandImage();
}

spCityPrepareSeaRender();
