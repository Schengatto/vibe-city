function minimapPixels(grid, mapW, mapH, step, colorOf) {
  const w = Math.ceil(mapW / step), h = Math.ceil(mapH / step);
  const data = new Uint8ClampedArray(w * h * 4);
  let offset = 0;
  for (let py = 0; py < h; py++) {
    const rowStart = py * step * mapW;
    for (let px = 0; px < w; px++) {
      const tx = px * step, ty = py * step;
      const rgb = colorOf(grid[rowStart + tx], tx, ty);
      data[offset++] = rgb >> 16 & 255;
      data[offset++] = rgb >> 8 & 255;
      data[offset++] = rgb & 255;
      data[offset++] = 255;
    }
  }
  return { data, w, h };
}
