const SP_CITY_VERGE = 2;
const SP_CITY_ROAD_REACH = 3;
const SP_CITY_ROAD_CLEARANCE = SP_CITY_ROAD_REACH + SP_CITY_VERGE + 1;
const SP_CITY_MIN_STUB_TILES = 8;

function spCityPointIsClear(x, y) {
  const tx = Math.floor(x / T), ty = Math.floor(y / T), landmass = spCityLandmassAt(tx, ty);
  if (landmass !== SP_CITY_LANDMASS.west && landmass !== SP_CITY_LANDMASS.east) return false;
  return spCitySeaDistanceAt(tx, ty) >= SP_CITY_ROAD_CLEARANCE;
}

function spCityClearSteps(from, to) {
  const stepX = Math.sign(to.x - from.x) * T, stepY = Math.sign(to.y - from.y) * T;
  const steps = Math.floor((Math.abs(to.x - from.x) + Math.abs(to.y - from.y)) / T);
  let cleared = 0;
  while (cleared < steps && spCityPointIsClear(from.x + stepX * (cleared + 1), from.y + stepY * (cleared + 1))) cleared++;
  return { cleared, steps, stepX, stepY };
}

function spCityAddDraftNode(draft, x, y) {
  draft.nodes.push({ x, y });
  return draft.nodes.length - 1;
}

function spCityAddDraftEdge(draft, a, b, onBridgeRow) {
  draft.edges.push({ a, b, onBridgeRow });
}

function spCityAddLatticeNodes(draft) {
  for (let j = 0; j < NY; j++) for (let i = 0; i < NX; i++) {
    if (spCityPointIsClear(colX[i], rowY[j])) draft.latticeDraftId[latticeIdOf(i, j)] = spCityAddDraftNode(draft, colX[i], rowY[j]);
  }
}

function spCityAddCoastalStub(draft, fromDraftId, towards) {
  const from = draft.nodes[fromDraftId], run = spCityClearSteps(from, towards);
  if (run.cleared < SP_CITY_MIN_STUB_TILES) return;
  const coastId = spCityAddDraftNode(draft, from.x + run.stepX * run.cleared, from.y + run.stepY * run.cleared);
  spCityAddDraftEdge(draft, fromDraftId, coastId, false);
}

function spCityLatticePoint(latticeId) {
  return { x: colX[latticeId % NX], y: rowY[Math.floor(latticeId / NX)] };
}

function spCitySortLatticeStreets(draft, skipStreet) {
  const clearStreets = [], clippedStreets = [];
  for (const street of buildLatticeStreets()) {
    if (skipStreet(street)) continue;
    const a = draft.latticeDraftId[street.a], b = draft.latticeDraftId[street.b];
    if (a < 0 && b < 0) continue;
    const bothKept = a >= 0 && b >= 0;
    const run = bothKept ? spCityClearSteps(draft.nodes[a], draft.nodes[b]) : null;
    if (run && run.cleared === run.steps) clearStreets.push({ a, b, ring: street.ring, roll: street.roll });
    else clippedStreets.push(street);
  }
  return { clearStreets, clippedStreets };
}

function spCityAddLatticeStreets(draft, skipStreet) {
  const { clearStreets, clippedStreets } = spCitySortLatticeStreets(draft, skipStreet);
  thinLatticeStreets(clearStreets, draft.nodes.length, street => spCityAddDraftEdge(draft, street.a, street.b, false));
  for (const street of clippedStreets) {
    const a = draft.latticeDraftId[street.a], b = draft.latticeDraftId[street.b];
    if (a >= 0) spCityAddCoastalStub(draft, a, spCityLatticePoint(street.b));
    if (b >= 0) spCityAddCoastalStub(draft, b, spCityLatticePoint(street.a));
  }
}
