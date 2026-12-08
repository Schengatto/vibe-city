const VILLA_HEDGE_THICKNESS = 7;
const VILLA_HEDGE_DARK = '#2f6a34';
const VILLA_HEDGE_LIGHT = '#4d8f45';
const VILLA_POOL_RIM = '#e8e4d8';
const VILLA_POOL_WATER = '#4fb3d9';
const VILLA_POOL_HIGHLIGHT = '#6cc6e6';

function villaLotNeighbourIsOutside(x, y) {
  return spCityVillaLawnGrid[gi(x, y)] === 0;
}

function drawVillaHedgeStrip(px, py, width, height) {
  ctx.fillStyle = VILLA_HEDGE_DARK; ctx.fillRect(px, py, width, height);
  ctx.fillStyle = VILLA_HEDGE_LIGHT; ctx.fillRect(px + 1, py + 1, Math.max(1, width - 2), Math.max(1, height - 3));
}

function drawVillaHedge(px, py, x, y) {
  const thickness = VILLA_HEDGE_THICKNESS;
  if (villaLotNeighbourIsOutside(x, y - 1)) drawVillaHedgeStrip(px, py, T, thickness);
  if (villaLotNeighbourIsOutside(x, y + 1)) drawVillaHedgeStrip(px, py + T - thickness, T, thickness);
  if (villaLotNeighbourIsOutside(x - 1, y)) drawVillaHedgeStrip(px, py, thickness, T);
  if (villaLotNeighbourIsOutside(x + 1, y)) drawVillaHedgeStrip(px + T - thickness, py, thickness, T);
}

function drawVillaPool(px, py) {
  const rimInset = 2, waterInset = 4;
  ctx.fillStyle = VILLA_POOL_RIM; ctx.fillRect(px + rimInset, py + rimInset, T - rimInset * 2, T - rimInset * 2);
  ctx.fillStyle = VILLA_POOL_WATER; ctx.fillRect(px + waterInset, py + waterInset, T - waterInset * 2, T - waterInset * 2);
  ctx.fillStyle = VILLA_POOL_HIGHLIGHT; ctx.fillRect(px + waterInset, py + waterInset, T - waterInset * 2, 2);
}

function drawVillaLawnTile(px, py, x, y, district) {
  drawGrass(px, py, x, y, district);
  const lawn = spCityVillaLawnGrid ? spCityVillaLawnGrid[gi(x, y)] : 0;
  if (lawn === SP_CITY_POOL) { drawVillaPool(px, py); return; }
  if (lawn === SP_CITY_HEDGE) drawVillaHedge(px, py, x, y);
  const h = hash2(x + 9, y + 27);
  if (lawn === SP_CITY_LAWN && h % 7 === 0) drawBroadleaf(px + 10 + (h & 7), py + 12 + ((h >> 3) & 7), 5, BROADLEAF_PALETTES[2], tileRandom(h));
}
