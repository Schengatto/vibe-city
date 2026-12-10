const SP_CITY_GOLF_TINT_SCALE = 2;
const SP_CITY_GOLF_POND_SHALLOW = [60, 122, 156];
const SP_CITY_GOLF_POND_DEEP = [22, 64, 110];
const SP_CITY_GOLF_DEPTH_REACH = 2;
registerCanvasCacheReset(() => { spCityGolfState.shapes = null; });

function spCityGolfTileDepths(bounds, tile) {
  const width = bounds.x1 - bounds.x0 + 1, height = bounds.y1 - bounds.y0 + 1, depths = new Float32Array(width * height);
  const reach = SP_CITY_GOLF_DEPTH_REACH, area = (2 * reach + 1) ** 2;
  const isTile = (x, y) => spCityGolfHazardAt(x, y) && grid[gi(x, y)] === tile ? 1 : 0;
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    let count = 0;
    for (let dy = -reach; dy <= reach; dy++) for (let dx = -reach; dx <= reach; dx++) count += isTile(bounds.x0 + x + dx, bounds.y0 + y + dy);
    depths[y * width + x] = count / area;
  }
  return depths;
}

function spCityGolfWritePondPixel(data, offset, u, v, depth) {
  const swell = (smoothNoise(u / 2.5 + 11, v / 2.5 + 5) - 0.5) * 18 + (smoothNoise(u * 1.3, v * 1.3 + 40) - 0.5) * 8;
  for (let channel = 0; channel < 3; channel++) {
    data[offset + channel] = SP_CITY_GOLF_POND_SHALLOW[channel] + (SP_CITY_GOLF_POND_DEEP[channel] - SP_CITY_GOLF_POND_SHALLOW[channel]) * depth + swell;
  }
  data[offset + 3] = 255;
}

function spCityGolfWriteSandPixel(data, offset, u, v, depth) {
  const dune = 0.65 * smoothNoise(u / 3 + 3, v / 3 + 8) + 0.35 * smoothNoise(u + 21, v + 13);
  data[offset] = 150; data[offset + 1] = 110; data[offset + 2] = 58;
  data[offset + 3] = 255 * (0.06 + 0.2 * dune + 0.08 * depth);
}

function spCityGolfDepthAt(depths, columns, rows, column, row) {
  const left = Math.max(0, Math.min(columns - 1, Math.floor(column))), top = Math.max(0, Math.min(rows - 1, Math.floor(row)));
  const right = Math.min(columns - 1, left + 1), bottom = Math.min(rows - 1, top + 1);
  const along = Math.max(0, Math.min(1, column - left)), down = Math.max(0, Math.min(1, row - top));
  const upper = depths[top * columns + left] * (1 - along) + depths[top * columns + right] * along;
  const lower = depths[bottom * columns + left] * (1 - along) + depths[bottom * columns + right] * along;
  return upper * (1 - down) + lower * down;
}

function spCityGolfTintCanvas(bounds, tile, writePixel) {
  const scale = SP_CITY_GOLF_TINT_SCALE, columns = bounds.x1 - bounds.x0 + 1, rows = bounds.y1 - bounds.y0 + 1;
  const depths = spCityGolfTileDepths(bounds, tile), canvas = document.createElement('canvas');
  canvas.width = columns * scale; canvas.height = rows * scale;
  const context = canvas.getContext('2d'), image = context.createImageData(canvas.width, canvas.height);
  for (let py = 0; py < canvas.height; py++) for (let px = 0; px < canvas.width; px++) {
    const column = (px + 0.5) / scale, row = (py + 0.5) / scale;
    if (!depths[Math.floor(row) * columns + Math.floor(column)]) continue;
    const depth = spCityGolfDepthAt(depths, columns, rows, column - 0.5, row - 0.5);
    writePixel(image.data, (py * canvas.width + px) * 4, bounds.x0 + column, bounds.y0 + row, depth);
  }
  context.putImageData(image, 0, 0);
  return { canvas, bounds };
}

function spCityGolfDrawTint({ canvas, bounds }) {
  const scale = SP_CITY_GOLF_TINT_SCALE;
  const left = Math.max(bounds.x0, Math.floor(camX / T) - 2), top = Math.max(bounds.y0, Math.floor(camY / T) - 2);
  const right = Math.min(bounds.x1 + 1, Math.ceil((camX + vw) / T) + 2), bottom = Math.min(bounds.y1 + 1, Math.ceil((camY + vh) / T) + 2);
  if (right <= left || bottom <= top) return;
  ctx.drawImage(canvas, (left - bounds.x0) * scale, (top - bounds.y0) * scale, (right - left) * scale, (bottom - top) * scale,
    left * T, top * T, (right - left) * T, (bottom - top) * T);
}
