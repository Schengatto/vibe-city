const SP_CITY_UNRESOLVED_DISTRICT = 255;
let spCityRenderDistricts = null, spCityRenderLandCells = null, spCityRenderDistrictsLand = null, spCityRenderDistrictsBridgeMask = null;

const spCityCellCentreIsLand = (bx, by) => spCityLandmassAt(Math.min(MAP_W - 1, Math.floor(bx * PERIOD + PERIOD / 2)), Math.min(MAP_H - 1, Math.floor(by * PERIOD + PERIOD / 2))) !== 0;

const spCityCellInGrid = (bx, by) => bx >= 0 && by >= 0 && bx < DISTRICT_COLS && by < DISTRICT_ROWS;

function spCityLandTilesOfCell(land, bx, by) {
  const tiles = [], x1 = Math.min(MAP_W, (bx + 1) * PERIOD), y1 = Math.min(MAP_H, (by + 1) * PERIOD);
  for (let ty = by * PERIOD; ty < y1; ty++) {
    for (let tx = bx * PERIOD; tx < x1; tx++) {
      if (land[ty * MAP_W + tx]) tiles.push(tx, ty);
    }
  }
  return tiles;
}

function spCityMajorZone(tiles) {
  const counts = new Map();
  let major = MIXED, majorCount = 0;
  for (let index = 0; index < tiles.length; index += 2) {
    const zone = spCityZoneAt(tiles[index], tiles[index + 1]), count = (counts.get(zone) || 0) + 1;
    counts.set(zone, count);
    if (count > majorCount) { major = zone; majorCount = count; }
  }
  return major;
}

function spCityCellLand(land, bx, by) {
  const tiles = spCityLandTilesOfCell(land, bx, by), landTiles = tiles.length / 2;
  if (spCityCellCentreIsLand(bx, by)) return { district: districtAt(bx, by), landTiles };
  return { district: landTiles ? spCityMajorZone(tiles) : SP_CITY_UNRESOLVED_DISTRICT, landTiles };
}

function spCityRingCells(bx, by, radius) {
  const cells = [];
  for (let dy = -radius; dy <= radius; dy++) {
    for (let dx = -radius; dx <= radius; dx++) {
      if (Math.max(Math.abs(dx), Math.abs(dy)) === radius) cells.push({ bx: bx + dx, by: by + dy, distance: dx * dx + dy * dy });
    }
  }
  return cells;
}

const spCityCloserLandCell = (best, cell) => cell.distance < best.distance || (cell.distance === best.distance && cell.landTiles > best.landTiles) ? cell : best;

function spCityNearestLandDistrict(landCells, bx, by) {
  const withLand = cell => ({ ...cell, ...landCells[cell.by * DISTRICT_COLS + cell.bx] });
  for (let radius = 1; radius <= Math.max(DISTRICT_COLS, DISTRICT_ROWS); radius++) {
    const ring = spCityRingCells(bx, by, radius).filter(cell => spCityCellInGrid(cell.bx, cell.by)).map(withLand).filter(cell => cell.landTiles > 0);
    if (ring.length) return ring.reduce(spCityCloserLandCell).district;
  }
  return MIXED;
}

function spCityPaintDeckCells(renderDistricts, landCells, deck) {
  const row = Math.floor((deck.y0 + deck.y1) / 2), middle = (deck.x0 + deck.x1 + 1) / 2;
  const landDistrictBeside = tx => landCells[Math.floor(row / PERIOD) * DISTRICT_COLS + Math.floor(tx / PERIOD)].district;
  const west = landDistrictBeside(deck.x0 - 1), east = landDistrictBeside(deck.x1 + 1);
  for (let by = Math.floor(deck.y0 / PERIOD); by <= Math.floor(deck.y1 / PERIOD); by++) {
    for (let bx = Math.floor(deck.x0 / PERIOD); bx <= Math.floor(deck.x1 / PERIOD); bx++) {
      const cell = by * DISTRICT_COLS + bx;
      if (!landCells[cell].landTiles) renderDistricts[cell] = bx * PERIOD + PERIOD / 2 < middle ? west : east;
    }
  }
}

function spCityBuildRenderDistricts() {
  const land = spCityLand;
  const landCells = Array.from({ length: DISTRICT_COLS * DISTRICT_ROWS }, (_, cell) => spCityCellLand(land, cell % DISTRICT_COLS, Math.floor(cell / DISTRICT_COLS)));
  const renderDistricts = Uint8Array.from(landCells, cell => cell.district);
  for (const deck of spCityBridgeDecks) spCityPaintDeckCells(renderDistricts, landCells, deck);
  spCityRenderDistricts = renderDistricts;
  spCityRenderLandCells = landCells;
  spCityRenderDistrictsLand = land;
  spCityRenderDistrictsBridgeMask = spCityBridgeMask;
}

function spCityRenderDistrictAt(bx, by) {
  if (!spCityCellInGrid(bx, by)) return MIXED;
  const stale = spCityRenderDistrictsLand !== spCityLand || spCityRenderDistrictsBridgeMask !== spCityBridgeMask;
  if (stale || !spCityRenderDistricts) spCityBuildRenderDistricts();
  const cell = by * DISTRICT_COLS + bx;
  if (spCityRenderDistricts[cell] === SP_CITY_UNRESOLVED_DISTRICT) spCityRenderDistricts[cell] = spCityNearestLandDistrict(spCityRenderLandCells, bx, by);
  return spCityRenderDistricts[cell];
}
