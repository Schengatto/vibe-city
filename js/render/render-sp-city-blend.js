const spCityPaletteRgbCache = new Map();
const spCityGrassTintState = { canvas: null, key: '', tileX: 0, tileY: 0 };
registerCanvasCacheReset(() => { spCityGrassTintState.canvas = null; spCityGrassTintState.key = ''; });

function spCityHexRgb(hex) {
  let rgb = spCityPaletteRgbCache.get(hex);
  if (rgb) return rgb;
  const value = parseInt(hex.slice(1), 16);
  rgb = [value >> 16, (value >> 8) & 255, value & 255];
  spCityPaletteRgbCache.set(hex, rgb);
  return rgb;
}

const spCityClampedDistrictAt = (bx, by) =>
  renderDistrictAt(Math.max(0, Math.min(DISTRICT_COLS - 1, bx)), Math.max(0, Math.min(DISTRICT_ROWS - 1, by)));

function spCityBlendWeights(tileX, tileY) {
  const u = tileX / PERIOD - 0.5, v = tileY / PERIOD - 0.5;
  const bx = Math.floor(u), by = Math.floor(v), along = u - bx, down = v - by;
  return [
    [spCityClampedDistrictAt(bx, by), (1 - along) * (1 - down)], [spCityClampedDistrictAt(bx + 1, by), along * (1 - down)],
    [spCityClampedDistrictAt(bx, by + 1), (1 - along) * down], [spCityClampedDistrictAt(bx + 1, by + 1), along * down],
  ];
}

function spCityBlendRgb(tileX, tileY, rgbOfDistrict) {
  const mixed = [0, 0, 0];
  for (const [district, weight] of spCityBlendWeights(tileX, tileY)) {
    const rgb = rgbOfDistrict(district);
    mixed[0] += rgb[0] * weight; mixed[1] += rgb[1] * weight; mixed[2] += rgb[2] * weight;
  }
  return mixed;
}

const spCityRgbCss = ([red, green, blue]) => `rgb(${Math.round(red)},${Math.round(green)},${Math.round(blue)})`;

const spCityBlendedPaletteColor = (x, y, key) =>
  spCityRgbCss(spCityBlendRgb(x + 0.5, y + 0.5, district => spCityHexRgb(DISTRICT_PALETTE[district][key])));

const spCityBlendedCourtColor = (x, y, blockKindFill) =>
  spCityRgbCss(spCityBlendRgb(x + 0.5, y + 0.5, district => spCityHexRgb(district === MIXED ? blockKindFill : DISTRICT_PALETTE[district].court)));

function spCityBuildTileField(tileX, tileY, columns, rows, writePixel) {
  const canvas = document.createElement('canvas');
  canvas.width = columns; canvas.height = rows;
  const context = canvas.getContext('2d'), image = context.createImageData(columns, rows);
  for (let row = 0; row < rows; row++) {
    for (let column = 0; column < columns; column++) writePixel(image.data, (row * columns + column) * 4, tileX + column, tileY + row);
  }
  context.putImageData(image, 0, 0);
  return canvas;
}

function spCityViewTileField(writePixel) {
  const { x0, y0, x1, y1 } = visibleTileRange();
  const tileX = x0 - 1, tileY = y0 - 1;
  return { canvas: spCityBuildTileField(tileX, tileY, x1 - x0 + 3, y1 - y0 + 3, writePixel), tileX, tileY };
}

function spCityDrawTileField(field) {
  ctx.imageSmoothingEnabled = true;
  ctx.drawImage(field.canvas, field.tileX * T - camX, field.tileY * T - camY, field.canvas.width * T, field.canvas.height * T);
}

function spCityWriteGrassTint(data, offset, x, y) {
  const lushness = 0.7 * smoothNoise(x / 7, y / 7) + 0.3 * smoothNoise(x / 2.3 + 50, y / 2.3 + 50);
  const dark = spCityBlendRgb(x + 0.5, y + 0.5, district => DISTRICT_PALETTE[district].grass[0]);
  const light = spCityBlendRgb(x + 0.5, y + 0.5, district => DISTRICT_PALETTE[district].grass[1]);
  for (let channel = 0; channel < 3; channel++) data[offset + channel] = dark[channel] + (light[channel] - dark[channel]) * lushness;
  data[offset + 3] = 255;
}

function spCityGrassTint() {
  const key = `${camX},${camY},${vw},${vh}`;
  if (spCityGrassTintState.key === key && spCityGrassTintState.canvas) return spCityGrassTintState;
  Object.assign(spCityGrassTintState, spCityViewTileField(spCityWriteGrassTint), { key });
  return spCityGrassTintState;
}

const drawSpCityGrassBase = () => spCityDrawTileField(spCityGrassTint());

function drawSpCityGrassTintPatch(x, y) {
  const tint = spCityGrassTint(), left = x - 1 - tint.tileX, top = y - 1 - tint.tileY;
  ctx.imageSmoothingEnabled = true;
  ctx.drawImage(tint.canvas, left, top, 3, 3, (x - 1) * T - camX, (y - 1) * T - camY, 3 * T, 3 * T);
}
