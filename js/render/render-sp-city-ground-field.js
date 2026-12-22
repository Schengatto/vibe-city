const SP_CITY_GROUND = { none: 0, sand: 1, grass: 2, paving: 3 };
const SP_CITY_GROUND_MARGIN = 3;
const SP_CITY_SAND_REACH = 2;
const SP_CITY_GRASS_REACH = 1;
const SP_CITY_GROUND_BLOCKS = [[-1, -1], [0, -1], [-1, 0], [0, 0]];
const spCityGroundViewState = { key: '', grid: null, left: 0, top: 0, columns: 0, kinds: null };

function spCityTreeGround(x, y) {
  if (districtOfTile(x, y) !== DOWNTOWN && !treeInPlanter(x, y)) return SP_CITY_GROUND.grass;
  return blockCat(Math.floor(x / PERIOD), Math.floor(y / PERIOD)) === PARK_CAT ? SP_CITY_GROUND.grass : SP_CITY_GROUND.paving;
}

function spCityCourtGround(x, y) {
  const kind = blockKind(Math.floor(x / PERIOD), Math.floor(y / PERIOD));
  return kind === RES_KIND || kind === VILLA_KIND ? SP_CITY_GROUND.grass : SP_CITY_GROUND.paving;
}

function spCityGroundKindAt(x, y) {
  if (x < 0 || y < 0 || x >= MAP_W || y >= MAP_H) return SP_CITY_GROUND.none;
  const tile = grid[gi(x, y)];
  if (tile === GRASS || spCityGolfHazardAt(x, y)) return SP_CITY_GROUND.grass;
  if (tile === SAND) return SP_CITY_GROUND.sand;
  if (tile === SIDEWALK || tile === ALLEY) return SP_CITY_GROUND.paving;
  if (tile === TREE) return spCityTreeGround(x, y);
  return tile === COURT ? spCityCourtGround(x, y) : SP_CITY_GROUND.none;
}

function spCityGroundView() {
  const key = `${camX},${camY},${vw},${vh}`, view = spCityGroundViewState;
  if (view.key === key && view.grid === grid) return view;
  const { x0, y0, x1, y1 } = visibleTileRange(), margin = SP_CITY_GROUND_MARGIN;
  const left = x0 - margin, top = y0 - margin, columns = x1 - x0 + 1 + 2 * margin, rows = y1 - y0 + 1 + 2 * margin;
  const kinds = Uint8Array.from({ length: columns * rows }, (_, index) => spCityGroundKindAt(left + index % columns, top + Math.floor(index / columns)));
  return Object.assign(view, { key, grid, left, top, columns, kinds });
}

const spCityViewKind = (view, x, y) => view.kinds[(y - view.top) * view.columns + x - view.left];

function spCityGroundShare(view, vertexX, vertexY, reach, isHigh, isLow) {
  let high = 0, low = 0;
  for (let y = vertexY - reach; y < vertexY + reach; y++) {
    for (let x = vertexX - reach; x < vertexX + reach; x++) {
      const kind = spCityViewKind(view, x, y);
      if (isHigh(kind)) high++; else if (isLow(kind)) low++;
    }
  }
  return high + low ? high / (high + low) : 0.5;
}

const spCityGroundCorners = (view, x, y, { reach, isHigh, isLow }) =>
  SP_CITY_SHORE_CELL.map(([dx, dy]) => spCityGroundShare(view, x + dx, y + dy, reach, isHigh, isLow));

const SP_CITY_SAND_FIELD = { reach: SP_CITY_SAND_REACH, isHigh: kind => kind === SP_CITY_GROUND.sand, isLow: kind => kind > SP_CITY_GROUND.sand };
const SP_CITY_GRASS_FIELD = { reach: SP_CITY_GRASS_REACH, isHigh: kind => kind === SP_CITY_GROUND.grass, isLow: kind => kind === SP_CITY_GROUND.paving };

function spCityGroundIsThin(view, x, y, sameSide) {
  const sameAt = (tileX, tileY) => sameSide(spCityViewKind(view, tileX, tileY));
  return !SP_CITY_GROUND_BLOCKS.some(([dx, dy]) =>
    sameAt(x + dx, y + dy) && sameAt(x + dx + 1, y + dy) && sameAt(x + dx, y + dy + 1) && sameAt(x + dx + 1, y + dy + 1));
}

function spCityGroundEdgeCorners(view, x, y, field) {
  const corners = spCityGroundCorners(view, x, y, field);
  if (corners.every(value => value === corners[0])) return null;
  const isHigh = field.isHigh(spCityViewKind(view, x, y)), mean = (corners[0] + corners[1] + corners[2] + corners[3]) / 4;
  const outvoted = isHigh ? mean < 0.5 : mean > 0.5;
  return outvoted && spCityGroundIsThin(view, x, y, isHigh ? field.isHigh : field.isLow) ? null : { corners, isHigh };
}
