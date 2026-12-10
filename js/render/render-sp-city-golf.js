const SP_CITY_GOLF_WOBBLE = 0.3;
const SP_CITY_GOLF_VIEW_MARGIN = 2 * T;
const spCityGolfState = { grid: null, land: null, shapes: null };

const spCityGolfHazardAt = (x, y) => spCityLandmassAt(x, y) === SP_CITY_LANDMASS.golf && (grid[gi(x, y)] === WATER || grid[gi(x, y)] === SAND);

const spCityGolfWobble = (x, y) => [(smoothNoise(x * 0.9 + 31, y * 0.9) - 0.5) * SP_CITY_GOLF_WOBBLE, (smoothNoise(x * 0.9, y * 0.9 + 57) - 0.5) * SP_CITY_GOLF_WOBBLE];

function spCityGolfBounds() {
  const bounds = { x0: MAP_W, y0: MAP_H, x1: -1, y1: -1 };
  for (let index = 0; index < grid.length; index++) {
    if (spCityLand[index] !== SP_CITY_LANDMASS.golf) continue;
    const x = index % MAP_W, y = (index - x) / MAP_W;
    bounds.x0 = Math.min(bounds.x0, x); bounds.x1 = Math.max(bounds.x1, x);
    bounds.y0 = Math.min(bounds.y0, y); bounds.y1 = Math.max(bounds.y1, y);
  }
  return bounds;
}

function spCityGolfLoopShape(loop) {
  const points = loop.map(([x, y]) => [x * T, y * T]), xs = points.map(point => point[0]), ys = points.map(point => point[1]);
  return { points, x0: Math.min(...xs), y0: Math.min(...ys), x1: Math.max(...xs), y1: Math.max(...ys) };
}

function spCityGolfKindShapes(tile, bounds) {
  const inside = (x, y) => spCityGolfHazardAt(x, y) && grid[gi(x, y)] === tile;
  return spCityGolfOutline(inside, bounds, spCityGolfWobble).map(spCityGolfLoopShape);
}

function spCityGolfShapesOfMap() {
  if (spCityGolfState.shapes && spCityGolfState.grid === grid && spCityGolfState.land === spCityLand) return spCityGolfState.shapes;
  const bounds = spCityGolfBounds();
  spCityGolfState.shapes = bounds.x1 < 0 ? { ponds: [], bunkers: [] } : {
    ponds: spCityGolfKindShapes(WATER, bounds), bunkers: spCityGolfKindShapes(SAND, bounds),
    pondTint: spCityGolfTintCanvas(bounds, WATER, spCityGolfWritePondPixel), sandTint: spCityGolfTintCanvas(bounds, SAND, spCityGolfWriteSandPixel),
  };
  spCityGolfState.grid = grid; spCityGolfState.land = spCityLand;
  return spCityGolfState.shapes;
}

function spCityGolfPathInView(shapes) {
  const margin = SP_CITY_GOLF_VIEW_MARGIN, visible = shapes.filter(shape =>
    shape.x1 + margin > camX && shape.x0 - margin < camX + vw && shape.y1 + margin > camY && shape.y0 - margin < camY + vh);
  if (!visible.length) return null;
  const path = new Path2D();
  for (const { points } of visible) {
    path.moveTo(points[0][0], points[0][1]);
    for (let index = 1; index < points.length; index++) path.lineTo(points[index][0], points[index][1]);
    path.closePath();
  }
  return path;
}

function spCityGolfTilesInView(tile) {
  const { x0, y0, x1, y1 } = visibleTileRange(), tiles = [];
  for (let y = y0 - 1; y <= y1 + 1; y++) for (let x = x0 - 1; x <= x1 + 1; x++) {
    if (spCityGolfHazardAt(x, y) && grid[gi(x, y)] === tile) tiles.push([x, y]);
  }
  return tiles;
}

function drawSpCityGolfHazards() {
  const shapes = spCityGolfShapesOfMap();
  const ponds = spCityGolfPathInView(shapes.ponds), bunkers = spCityGolfPathInView(shapes.bunkers);
  if (!ponds && !bunkers) return;
  ctx.save();
  ctx.translate(-camX, -camY);
  ctx.lineJoin = 'round';
  if (bunkers) drawSpCityGolfBunkers(bunkers, shapes.sandTint);
  if (ponds) drawSpCityGolfPonds(ponds, spCityGolfTilesInView(WATER), shapes.pondTint);
  ctx.restore();
}

function spCityPrepareGolfRender() {
  if (!IS_ISLAND || typeof Image === 'undefined') return;
  spCityGolfShapesOfMap();
  spCityGolfRippleTexture();
}

spCityPrepareGolfRender();
