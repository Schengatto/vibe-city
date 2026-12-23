const SP_CITY_EDGE_LEVEL = 0.5;
const SP_CITY_SAND_RIM = { width: 0.03, onGrass: 'rgba(92,84,38,.34)', onPaving: 'rgba(96,82,58,.42)' };
const SP_CITY_GRASS_RIM = { width: 0.05, color: 'rgba(30,58,24,.30)' };

function spCityPavingFillAt(x, y) {
  const tile = grid[gi(x, y)], kind = blockKind(Math.floor(x / PERIOD), Math.floor(y / PERIOD));
  if (tile === TREE) return planterPavingFillAt(x, y);
  if (tile === COURT) return spCityBlendedCourtColor(x, y, courtKindFill(kind));
  return spCityBlendedPaletteColor(x, y, tile === ALLEY ? 'alley' : 'sidewalk');
}

function spCityNearestGround(view, x, y, accepts) {
  const accepted = SP_CITY_SHORE_SOURCES.filter(([dx, dy]) => accepts(spCityViewKind(view, x + dx, y + dy)));
  if (!accepted.length) return null;
  const distance = ([dx, dy]) => dx * dx + dy * dy, nearest = accepted.filter(offset => distance(offset) === distance(accepted[0]));
  const [dx, dy] = nearest.find(offset => spCityViewKind(view, x + offset[0], y + offset[1]) === SP_CITY_GROUND.grass) || nearest[0];
  return { x: x + dx, y: y + dy };
}

function spCityKindUnderSand(view, x, y) {
  const kind = spCityViewKind(view, x, y);
  if (kind !== SP_CITY_GROUND.sand) return kind;
  const source = spCityNearestGround(view, x, y, SP_CITY_SAND_FIELD.isLow);
  return source ? spCityViewKind(view, source.x, source.y) : kind;
}

function drawSpCityGroundMaterial(kind, source, px, py, x, y) {
  if (kind === SP_CITY_GROUND.sand) return drawSpCitySandTile(px, py, x, y);
  if (kind === SP_CITY_GROUND.grass) { drawSpCityGrassTintPatch(x, y); return drawGrass(px, py, x, y); }
  ctx.fillStyle = spCityPavingFillAt(source.x, source.y); ctx.fillRect(px, py, T, T);
  drawPavingSlabs(px, py, x, y);
}

function drawSpCityGroundEdge(view, px, py, x, y, field, rimWidth, rimColorOf) {
  if (!field.isMixedNear(view, spCityViewIndex(view, x, y))) return;
  const edge = spCityGroundEdgeCorners(view, x, y, field);
  if (!edge) return drawSpCityGroundCaps(view, px, py, x, y, field, rimWidth, rimColorOf);
  const { corners, isHigh } = edge, level = SP_CITY_EDGE_LEVEL, reachesHigh = Math.max(...corners) > level;
  const source = spCityNearestGround(view, x, y, isHigh ? field.isLow : field.isHigh);
  if (!source) return;
  const sourceKind = spCityViewKind(view, source.x, source.y), paintSource = () => drawSpCityGroundMaterial(sourceKind, source, px, py, x, y);
  if (isHigh) spCityPaintShoreBand(corners, px, py, -Infinity, level, paintSource);
  else if (reachesHigh) spCityPaintShoreBand(corners, px, py, level, Infinity, paintSource);
  if (!reachesHigh) return;
  const lowKind = isHigh ? sourceKind : spCityViewKind(view, x, y);
  spCityPaintShoreBand(corners, px, py, level, level + rimWidth, () => spCityFillShoreTile(px, py, rimColorOf(lowKind)));
}

const spCitySandRimColor = lowKind => lowKind === SP_CITY_GROUND.grass ? SP_CITY_SAND_RIM.onGrass : SP_CITY_SAND_RIM.onPaving;

function drawSpCityGroundEdgeTile(px, py, x, y) {
  if (spCityVillaLotGrid[gi(x, y)] > 0) return;
  const view = spCityGroundView(), kind = spCityViewKind(view, x, y);
  if (kind === SP_CITY_GROUND.none) return;
  if (kind !== SP_CITY_GROUND.sand) drawSpCityGroundEdge(view, px, py, x, y, SP_CITY_GRASS_FIELD, SP_CITY_GRASS_RIM.width, () => SP_CITY_GRASS_RIM.color);
  drawSpCityGroundEdge(view, px, py, x, y, SP_CITY_SAND_FIELD, SP_CITY_SAND_RIM.width, spCitySandRimColor);
}
