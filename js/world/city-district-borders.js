const DISTRICT_PRIORITY = { [MIXED]: 0, [RESIDENTIAL]: 1, [INDUSTRIAL]: 2, [CHINATOWN]: 3, [DOWNTOWN]: 4, [PORT]: 5 };
const INCOMPATIBLE_DISTRICT_PAIRS = [[RESIDENTIAL, INDUSTRIAL], [RESIDENTIAL, PORT], [DOWNTOWN, INDUSTRIAL], [DOWNTOWN, PORT], [CHINATOWN, INDUSTRIAL]];
const districtsClash = (first, second) => INCOMPATIBLE_DISTRICT_PAIRS.some(([a, b]) => (first === a && second === b) || (first === b && second === a));
function districtNeighbours(cell) {
  const bx = cell % DISTRICT_COLS, by = (cell - bx) / DISTRICT_COLS, neighbours = [];
  if (bx > 0) neighbours.push(cell - 1);
  if (bx < DISTRICT_COLS - 1) neighbours.push(cell + 1);
  if (by > 0) neighbours.push(cell - DISTRICT_COLS);
  if (by < DISTRICT_ROWS - 1) neighbours.push(cell + DISTRICT_COLS);
  return neighbours;
}
function demoteClashingCell(cell, other) {
  const cellIsLower = DISTRICT_PRIORITY[districtGrid[cell]] < DISTRICT_PRIORITY[districtGrid[other]];
  const [lower, higher] = cellIsLower ? [cell, other] : [other, cell];
  const target = !arenaPaintedCells[lower] ? lower : !arenaPaintedCells[higher] ? higher : -1;
  if (target < 0) return false;
  districtGrid[target] = MIXED;
  return true;
}
function settleClashesOnce() {
  let changed = false;
  for (let cell = 0; cell < districtGrid.length; cell++) {
    const clashing = districtNeighbours(cell).filter(other => districtsClash(districtGrid[cell], districtGrid[other]));
    for (const other of clashing) changed = demoteClashingCell(cell, other) || changed;
  }
  return changed;
}
function floodDistrictFrom(start, id, reached) {
  const stack = [start];
  while (stack.length) {
    const cell = stack.pop();
    if (reached[cell] || districtGrid[cell] !== id) continue;
    reached[cell] = 1;
    stack.push(...districtNeighbours(cell));
  }
}
function survivingSeedCell(seed) {
  let nearest = -1, nearestDistance = Infinity;
  for (let cell = 0; cell < districtGrid.length; cell++) {
    if (districtGrid[cell] !== seed.id) continue;
    const bx = cell % DISTRICT_COLS, dx = bx - seed.bx, dy = (cell - bx) / DISTRICT_COLS - seed.by;
    if (dx * dx + dy * dy < nearestDistance) { nearest = cell; nearestDistance = dx * dx + dy * dy; }
  }
  return nearest;
}
function keepSeedRegions() {
  const reached = new Uint8Array(districtGrid.length);
  for (const seed of districtSeeds) {
    const start = survivingSeedCell(seed);
    if (start >= 0) floodDistrictFrom(start, seed.id, reached);
  }
  for (let cell = 0; cell < districtGrid.length; cell++) {
    const id = districtGrid[cell];
    if (!reached[cell] && !arenaPaintedCells[cell] && id !== MIXED && id !== PORT) districtGrid[cell] = MIXED;
  }
}
function settleDistrictBorders() {
  while (settleClashesOnce());
  keepSeedRegions();
}
