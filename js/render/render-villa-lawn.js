const VILLA_HEDGE_THICKNESS = 7;
const VILLA_HEDGE_DARK = '#2f6a34';
const VILLA_HEDGE_LIGHT = '#4d8f45';
const VILLA_POOL_RIM = '#e8e4d8';
const VILLA_POOL_WATER = '#4fb3d9';
const VILLA_POOL_HIGHLIGHT = '#6cc6e6';
const VILLA_POOL_RIM_WIDTH = 3;

function spCityStreetLayerClipsOut(x, y) {
  if (spCityVillaLotGrid[gi(x, y)] > 0) return true;
  return tileAt(x, y) === TREE ? spCityTreeGround(x, y) !== SP_CITY_GROUND.grass : solidTile(x, y);
}

function villaLotNeighbourIsOutside(x, y, neighbourX, neighbourY) {
  return spCityVillaLotGrid[gi(neighbourX, neighbourY)] !== spCityVillaLotGrid[gi(x, y)];
}

function drawVillaHedgeStrip(px, py, width, height) {
  ctx.fillStyle = VILLA_HEDGE_DARK; ctx.fillRect(px, py, width, height);
  ctx.fillStyle = VILLA_HEDGE_LIGHT; ctx.fillRect(px + 1, py + 1, Math.max(1, width - 2), Math.max(1, height - 3));
}

function drawVillaHedge(px, py, x, y) {
  const thickness = VILLA_HEDGE_THICKNESS;
  if (villaLotNeighbourIsOutside(x, y, x, y - 1)) drawVillaHedgeStrip(px, py, T, thickness);
  if (villaLotNeighbourIsOutside(x, y, x, y + 1)) drawVillaHedgeStrip(px, py + T - thickness, T, thickness);
  if (villaLotNeighbourIsOutside(x, y, x - 1, y)) drawVillaHedgeStrip(px, py, thickness, T);
  if (villaLotNeighbourIsOutside(x, y, x + 1, y)) drawVillaHedgeStrip(px + T - thickness, py, thickness, T);
}

function villaTileIsPool(x, y) {
  return spCityVillaLawnGrid[gi(x, y)] === SP_CITY_POOL;
}

function drawVillaPool(px, py, x, y) {
  const rim = VILLA_POOL_RIM_WIDTH;
  const northEdge = !villaTileIsPool(x, y - 1), southEdge = !villaTileIsPool(x, y + 1);
  const westEdge = !villaTileIsPool(x - 1, y), eastEdge = !villaTileIsPool(x + 1, y);
  ctx.fillStyle = VILLA_POOL_WATER; ctx.fillRect(px, py, T, T);
  ctx.fillStyle = VILLA_POOL_HIGHLIGHT;
  if (northEdge) ctx.fillRect(px, py + rim, T, 2);
  ctx.fillStyle = VILLA_POOL_RIM;
  if (northEdge) ctx.fillRect(px, py, T, rim);
  if (southEdge) ctx.fillRect(px, py + T - rim, T, rim);
  if (westEdge) ctx.fillRect(px, py, rim, T);
  if (eastEdge) ctx.fillRect(px + T - rim, py, rim, T);
}

function drawVillaLawnTile(px, py, x, y, district) {
  drawGrass(px, py, x, y, district);
  const lawn = spCityVillaLawnGrid ? spCityVillaLawnGrid[gi(x, y)] : 0;
  if (lawn === SP_CITY_POOL) { drawVillaPool(px, py, x, y); return; }
  if (lawn === SP_CITY_HEDGE) drawVillaHedge(px, py, x, y);
  const h = hash2(x + 9, y + 27);
  if (lawn === SP_CITY_LAWN && h % 7 === 0) drawBroadleaf(px + 10 + (h & 7), py + 12 + ((h >> 3) & 7), 5, BROADLEAF_PALETTES[2], tileRandom(h));
}
