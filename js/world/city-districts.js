function inPortBand(bx, by) {
  const x = (bx + 0.5) * PERIOD * T, y = (by + 0.5) * PERIOD * T;
  return [y < rowY[1], x > colX[NX - 2], y > rowY[NY - 2], x < colX[1]][portSide] === true;
}
function pickDistricts() {
  const count = DISTRICT_COUNTS[String(CITY_CODE).charAt(0)] ?? 2;
  const ids = [RESIDENTIAL, INDUSTRIAL, CHINATOWN, PORT];
  for (let i = ids.length - 1; i > 0; i--) {
    const j = Math.floor(districtRandom() * (i + 1));
    [ids[i], ids[j]] = [ids[j], ids[i]];
  }
  const chosen = ids.slice(0, count), spare = ids.slice(count);
  const pending = chosen.filter(id => id !== PORT);
  const cellCentre = b => (b + 0.5) * PERIOD;
  const portEdgeDistance = ({ bx, by }) => [cellCentre(by), MAP_W - cellCentre(bx), MAP_H - cellCentre(by), cellCentre(bx)][portSide];
  const setUpPort = () => {
    portSide = MAP_H > MAP_W ? (districtRandom() < 0.5 ? 1 : 3) : Math.floor(districtRandom() * 4);
    portHarbourFirst = districtRandom() < 0.5;
    for (const centre of districtCentres.filter(c => inPortBand(c.bx, c.by) || portEdgeDistance(c) < c.r)) {
      districtCentres.splice(districtCentres.indexOf(centre), 1);
      pending.push(centre.id);
    }
    districtCentres.push({ id: PORT, bx: -1, by: -1, r: 0 });
  };
  if (chosen.includes(PORT)) setUpPort();
  const R = Math.round(Math.min(MAP_W, MAP_H) * DISTRICT_RADIUS_SHARE);
  const island = armyZone && armyZone.island;
  const islandDistance = (x, y) => dhypot(Math.max(island.x0 - x, 0, x - island.x1 - 1), Math.max(island.y0 - y, 0, y - island.y1 - 1));
  const listCandidates = () => {
    const cells = [];
    for (let by = 0; by < DISTRICT_ROWS; by++) for (let bx = 0; bx < DISTRICT_COLS; bx++) {
      const x = cellCentre(bx), y = cellCentre(by);
      const insideRing = x > MARGIN && x < MAP_W - MARGIN && y > MARGIN && y < MAP_H - MARGIN;
      if (insideRing && (!island || islandDistance(x, y) >= PERIOD) && !inPortBand(bx, by)) cells.push({ bx, by });
    }
    return cells;
  };
  const clearance = cell => {
    const x = cellCentre(cell.bx), y = cellCentre(cell.by);
    let nearest = portSide >= 0 ? portEdgeDistance(cell) : Infinity;
    for (const centre of districtCentres)
      if (centre.id !== PORT) nearest = Math.min(nearest, dhypot(x - cellCentre(centre.bx), y - cellCentre(centre.by)));
    return nearest;
  };
  const tryPlace = (id, candidates, r, factor) => {
    for (let attempt = 0; attempt < 200 && candidates.length; attempt++) {
      const cell = candidates[Math.floor(districtRandom() * candidates.length)];
      if (clearance(cell) >= factor * r) { districtCentres.push({ id, bx: cell.bx, by: cell.by, r }); return true; }
    }
    return false;
  };
  while (pending.length) {
    const id = pending.shift(), candidates = listCandidates();
    if (tryPlace(id, candidates, R, 1.5) || tryPlace(id, candidates, R, 1.0) || tryPlace(id, candidates, 0.75 * R, 1.0)) continue;
    if (spare.length) {
      const replacement = spare.shift();
      if (replacement === PORT) setUpPort(); else pending.unshift(replacement);
      continue;
    }
    const widest = candidates.reduce((best, cell) => !best || clearance(cell) > clearance(best) ? cell : best, null);
    if (widest) districtCentres.push({ id, bx: widest.bx, by: widest.by, r: 0.75 * R });
  }
  const inland = districtCentres.filter(centre => centre.id !== PORT);
  for (let by = 0; by < DISTRICT_ROWS; by++) for (let bx = 0; bx < DISTRICT_COLS; bx++) {
    let district = MIXED, nearest = Infinity;
    if (inPortBand(bx, by)) district = PORT;
    else for (const centre of inland) {
      const distance = dhypot((bx - centre.bx) * PERIOD, (by - centre.by) * PERIOD);
      if (distance <= centre.r && distance < nearest) { nearest = distance; district = centre.id; }
    }
    const onIsland = island && bx * PERIOD <= island.x1 && bx * PERIOD + PERIOD - 1 >= island.x0 && by * PERIOD <= island.y1 && by * PERIOD + PERIOD - 1 >= island.y0;
    districtGrid[by * DISTRICT_COLS + bx] = onIsland ? MIXED : district;
  }
  for (const centre of inland) {
    const reached = new Uint8Array(districtGrid.length), stack = [centre.by * DISTRICT_COLS + centre.bx];
    while (stack.length) {
      const cell = stack.pop(), bx = cell % DISTRICT_COLS, by = (cell - bx) / DISTRICT_COLS;
      if (reached[cell] || districtGrid[cell] !== centre.id) continue;
      reached[cell] = 1;
      if (bx > 0) stack.push(cell - 1);
      if (bx < DISTRICT_COLS - 1) stack.push(cell + 1);
      if (by > 0) stack.push(cell - DISTRICT_COLS);
      if (by < DISTRICT_ROWS - 1) stack.push(cell + DISTRICT_COLS);
    }
    for (let cell = 0; cell < districtGrid.length; cell++) if (districtGrid[cell] === centre.id && !reached[cell]) districtGrid[cell] = MIXED;
  }
  for (const centre of inland) districtGrid[centre.by * DISTRICT_COLS + centre.bx] = centre.id;
}
