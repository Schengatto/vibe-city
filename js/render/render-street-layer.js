function drawStreetLayerPart(drawPart) {
  ctx.save();
  clipOutTiles(IS_ISLAND ? spCityStreetLayerClipsOut : solidTile);
  const resumeAt = drawPart();
  ctx.restore();
  return resumeAt;
}
function drawRoadSurfaceTiles(firstRow = 0, hasTime = unlimitedBakeTime) {
  const { x0, y0, x1, y1 } = visibleTileRange();
  for (let y = Math.max(y0, firstRow); y <= y1; y++) {
    drawRoadSurfaceRow(y, x0, x1);
    if (y < y1 && !hasTime()) return y + 1;
  }
  return null;
}
function drawRoadSurfaceRow(y, x0, x1) {
  for (let x = x0; x <= x1; x++) {
    const t = grid[gi(x, y)];
    if (isRoadSurfaceTile(t, x, y)) drawRoadSurfaceTile(t, x, y);
  }
}
function drawRoadSurfaceTile(t, x, y) {
  const px = Math.floor(x * T - camX), py = Math.floor(y * T - camY);
  if (t === SIDEWALK) { ctx.fillStyle = 'rgba(0,0,0,.06)'; ctx.fillRect(px, py, T, 1); ctx.fillRect(px, py, 1, T); }
  else drawAsphaltGrain(px, py, x, y);
  if (tileAt(x, y - 1) === BUILDING) { ctx.fillStyle = 'rgba(0,0,0,.20)'; ctx.fillRect(px, py, T, 5); }
  if (tileAt(x - 1, y) === BUILDING) { ctx.fillStyle = 'rgba(0,0,0,.14)'; ctx.fillRect(px, py, 5, T); }
  drawBridgeParapets(px, py, x, y);
}
