const DISTRICT_TUNING = {
  P: { weights: { [MIXED]: 0.6, [RESIDENTIAL]: 1, [INDUSTRIAL]: 1.15, [CHINATOWN]: 0.85, [DOWNTOWN]: 0.7 }, chinatownOffset: 0.25, industrialShift: 0, midtownRadius: 0.5, midtownSeeds: 4 },
  M: { weights: { [MIXED]: 0.5, [RESIDENTIAL]: 1.35, [INDUSTRIAL]: 1.8, [CHINATOWN]: 0.9, [DOWNTOWN]: 1.35 }, chinatownOffset: 0.3, industrialShift: 0.15, midtownRadius: 0.3, midtownSeeds: 8 },
  G: { weights: { [MIXED]: 1, [RESIDENTIAL]: 1.6, [INDUSTRIAL]: 1.15, [CHINATOWN]: 1.1, [DOWNTOWN]: 1.05 }, chinatownOffset: 0.15, industrialShift: 0.05, midtownRadius: 0.5, midtownSeeds: 5 },
};
const DISTRICT_NOISE = 0.6;
const INCOMPATIBLE_DISTRICT_PAIRS = [[RESIDENTIAL, INDUSTRIAL], [RESIDENTIAL, PORT], [DOWNTOWN, INDUSTRIAL], [DOWNTOWN, PORT], [CHINATOWN, INDUSTRIAL]];
const districtsClash = (first, second) => INCOMPATIBLE_DISTRICT_PAIRS.some(([a, b]) => (first === a && second === b) || (first === b && second === a));
const citySizeKey = () => _mapDims === MAP_DIMS.G ? 'G' : _mapDims === MAP_DIMS.M ? 'M' : 'P';
const districtTuning = () => DISTRICT_TUNING[citySizeKey()];
function inSideBand(bx, by, side) {
  const x = (bx + 0.5) * PERIOD * T, y = (by + 0.5) * PERIOD * T;
  return [y < rowY[1], x > colX[NX - 2], y > rowY[NY - 2], x < colX[1]][side] === true;
}
function inPortBand(bx, by) {
  return inSideBand(bx, by, portSide);
}
const cityIsSmall = () => citySizeKey() === 'P';
const cityIsLarge = () => citySizeKey() === 'G';
function cityHasPort() {
  return !cityIsSmall() || hashStr(CITY_CODE + ':PORT') % 2 === 0;
}
function cityHasChinatown() {
  return !cityIsSmall() || hashStr(CITY_CODE + ':CHINA') % 2 === 0;
}
function setUpPort() {
  portSide = MAP_H > MAP_W ? (districtRandom() < 0.5 ? 1 : 3) : Math.floor(districtRandom() * 4);
  portHarbourFirst = districtRandom() < 0.5;
}
const districtSideLength = side => side % 2 ? DISTRICT_ROWS : DISTRICT_COLS;
const districtCellAt = (side, depth, along) => [[along, depth], [DISTRICT_COLS - 1 - depth, along], [along, DISTRICT_ROWS - 1 - depth], [depth, along]][side];
function sideBandDepth(side) {
  const middle = Math.floor(districtSideLength(side) / 2);
  let depth = 0;
  while (inSideBand(...districtCellAt(side, depth, middle), side)) depth++;
  return depth;
}
function onArmyIsland(bx, by) {
  const island = armyZone && armyZone.island;
  return !!island && bx * PERIOD <= island.x1 && bx * PERIOD + PERIOD - 1 >= island.x0 && by * PERIOD <= island.y1 && by * PERIOD + PERIOD - 1 >= island.y0;
}
function islandClearance({ bx, by }) {
  const island = armyZone && armyZone.island;
  if (!island) return Infinity;
  const x = (bx + 0.5) * PERIOD, y = (by + 0.5) * PERIOD;
  return dhypot(Math.max(island.x0 - x, 0, x - island.x1 - 1), Math.max(island.y0 - y, 0, y - island.y1 - 1));
}
function seedableDistrictCells() {
  const cells = [];
  for (let by = 0; by < DISTRICT_ROWS; by++) for (let bx = 0; bx < DISTRICT_COLS; bx++) {
    if (!inPortBand(bx, by) && islandClearance({ bx, by }) >= PERIOD) cells.push({ bx, by });
  }
  return cells;
}
function addDistrictSeed(cells, id, bx, by) {
  const free = cells.filter(cell => !districtSeeds.some(seed => seed.bx === cell.bx && seed.by === cell.by));
  if (!free.length) return null;
  const keepsApart = cell => !districtSeeds.some(seed => districtsClash(seed.id, id) && dhypot(cell.bx - seed.bx, cell.by - seed.by) < 2);
  const spaced = free.filter(keepsApart);
  const distance = cell => dhypot(cell.bx - bx, cell.by - by);
  const chosen = (spaced.length ? spaced : free).reduce((best, cell) => distance(cell) < distance(best) ? cell : best);
  districtSeeds.push({ id, bx: chosen.bx, by: chosen.by, weight: districtTuning().weights[id] });
  return chosen;
}
function placeDowntownSeed(cells) {
  if (!cells.length) return null;
  const centreX = MAP_W / 2 / PERIOD - 0.5, centreY = MAP_H / 2 / PERIOD - 0.5;
  const distance = cell => dhypot(cell.bx - centreX, cell.by - centreY);
  const core = cells.reduce((best, cell) => distance(cell) < distance(best) ? cell : best);
  const jitterX = Math.floor(districtRandom() * 3) - 1, jitterY = Math.floor(districtRandom() * 3) - 1;
  return addDistrictSeed(cells, DOWNTOWN, core.bx + jitterX, core.by + jitterY);
}
function placeIndustrialSeeds(cells, side) {
  const depth = (portSide >= 0 ? sideBandDepth(side) : 0) + 1, length = districtSideLength(side);
  const shift = (districtRandom() < 0.5 ? -1 : 1) * (districtTuning().industrialShift + 0.2 * districtRandom());
  addDistrictSeed(cells, INDUSTRIAL, ...districtCellAt(side, depth, Math.round((0.5 + shift) * (length - 1))));
  if (!cityIsLarge()) return;
  const railCells = cells.filter(cell => cellTouchesRail(cell.bx, cell.by));
  const flankEnd = districtRandom() < 0.5 ? 1 : length - 2;
  addDistrictSeed(railCells, INDUSTRIAL, ...districtCellAt(side, depth + Math.round(0.2 * length), flankEnd));
}
function placeResidentialSeeds(cells, industrialSide) {
  const side = (industrialSide + 2) % 4, length = districtSideLength(side), depth = 2;
  addDistrictSeed(cells, RESIDENTIAL, ...districtCellAt(side, depth, 2));
  addDistrictSeed(cells, RESIDENTIAL, ...districtCellAt(side, depth, length - 3));
  if (cityIsLarge()) addDistrictSeed(cells, RESIDENTIAL, ...districtCellAt(side, depth, Math.floor(length / 2)));
}
function placeChinatownSeed(cells, downtown, industrialSide) {
  const [awayX, awayY] = [[0, 1], [-1, 0], [0, -1], [1, 0]][industrialSide];
  const lateral = Math.floor(districtRandom() * 3) - 1, offset = Math.round(districtTuning().chinatownOffset * Math.min(DISTRICT_COLS, DISTRICT_ROWS));
  addDistrictSeed(cells, CHINATOWN, downtown.bx + awayX * offset + awayY * lateral, downtown.by + awayY * offset + awayX * lateral);
}
function placeMidtownSeeds(cells, downtown) {
  const radius = districtTuning().midtownRadius * Math.min(DISTRICT_COLS, DISTRICT_ROWS);
  for (let k = 0; k < districtTuning().midtownSeeds; k++) {
    const angle = (k + 0.5) * TAU / districtTuning().midtownSeeds;
    addDistrictSeed(cells, MIXED, Math.round(downtown.bx + radius * dcos(angle)), Math.round(downtown.by + radius * dsin(angle)));
  }
}
function districtOfCell(bx, by) {
  if (IS_ISLAND) return spCityZoneAtCell(bx, by);
  if (onArmyIsland(bx, by)) return MIXED;
  if (inPortBand(bx, by)) return PORT;
  let nearestId = MIXED, nearestScore = Infinity;
  for (const seed of districtSeeds) {
    const score = dhypot(bx - seed.bx, by - seed.by) / seed.weight + districtRandom() * DISTRICT_NOISE;
    if (score < nearestScore) { nearestScore = score; nearestId = seed.id; }
  }
  return nearestId;
}
function assignDistrictCells() {
  for (let cell = 0; cell < districtGrid.length; cell++) districtGrid[cell] = districtOfCell(cell % DISTRICT_COLS, Math.floor(cell / DISTRICT_COLS));
  for (const seed of districtSeeds) districtGrid[seed.by * DISTRICT_COLS + seed.bx] = seed.id;
}
function pickDistricts() {
  if (IS_ISLAND) return assignDistrictCells();
  if (cityHasPort()) setUpPort();
  const cells = seedableDistrictCells();
  const industrialSide = portSide >= 0 ? portSide : Math.floor(districtRandom() * 4);
  const downtown = placeDowntownSeed(cells);
  placeIndustrialSeeds(cells, industrialSide);
  placeResidentialSeeds(cells, industrialSide);
  if (downtown && cityHasChinatown()) placeChinatownSeed(cells, downtown, industrialSide);
  if (downtown) placeMidtownSeeds(cells, downtown);
  assignDistrictCells();
}
