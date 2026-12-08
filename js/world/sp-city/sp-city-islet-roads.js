const SP_CITY_BRIDGE_BAND = 4;
const SP_CITY_CORAL_ROW_OFFSET = 13;
const SP_CITY_MIN_EDGE_TILES = 4;

const spCityBridgeRows = [];

function spCityNearestRow(tileY) {
  let nearest = 0;
  for (let j = 1; j < NY; j++) if (Math.abs(rowY[j] - tileY * T) < Math.abs(rowY[nearest] - tileY * T)) nearest = j;
  return nearest;
}

function spCityKeptColumn(draft, i, j, landmass) {
  if (draft.latticeDraftId[latticeIdOf(i, j)] < 0) return false;
  return spCityLandmassAt(Math.floor(colX[i] / T), Math.floor(rowY[j] / T)) === landmass;
}

function spCityBridgeSpan(draft, bridge, j) {
  let westI = -1, gateI = 0, eastI = -1;
  for (let i = 0; i < NX && colX[i] < bridge.toFx * T; i++) {
    gateI = i;
    if (spCityKeptColumn(draft, i, j, SP_CITY_LANDMASS.west)) westI = i;
  }
  for (let i = westI + 1; i < NX && eastI < 0; i++) if (spCityKeptColumn(draft, i, j, SP_CITY_LANDMASS.east)) eastI = i;
  const endsAtGate = spCityLandmassAt(Math.floor(bridge.toFx), Math.floor(bridge.fy)) === SP_CITY_LANDMASS.pelican;
  const closesOnEast = !endsAtGate && eastI >= 0;
  return { j, westI, endI: closesOnEast ? eastI : gateI, closesOnEast };
}

function spCityStreetUnderBridge(street, spans) {
  if (street.b !== street.a + 1) return false;
  const j = Math.floor(street.a / NX), i = street.a % NX;
  return spans.some(span => span.j === j && i >= span.westI && i < span.endI);
}

function spCityCoralColumnIsClear(tx, rowTile, southTile) {
  for (let ty = rowTile; ty <= southTile; ty++) {
    if (spCityLandmassAt(tx, ty) !== SP_CITY_LANDMASS.coral) return false;
    if (ty > rowTile + SP_CITY_BRIDGE_BAND && spCitySeaDistanceAt(tx, ty) < SP_CITY_ROAD_CLEARANCE) return false;
  }
  return true;
}

function spCityCoralLoop(span) {
  const y = rowY[span.j], southY = y + SP_CITY_CORAL_ROW_OFFSET * T;
  const rowTile = Math.floor(y / T), southTile = Math.floor(southY / T);
  const firstTile = Math.floor(colX[span.westI] / T), lastTile = Math.floor(colX[span.endI] / T);
  let longest = null, runStart = -1;
  for (let tx = firstTile; tx <= lastTile + 1; tx++) {
    const clear = tx <= lastTile && spCityCoralColumnIsClear(tx, rowTile, southTile);
    if (clear && runStart < 0) runStart = tx;
    if (clear || runStart < 0) continue;
    if (!longest || tx - runStart > longest.eastTile - longest.westTile + 1) longest = { westTile: runStart, eastTile: tx - 1 };
    runStart = -1;
  }
  if (!longest || longest.eastTile === longest.westTile) return null;
  return { westX: (longest.westTile + 0.5) * T, eastX: (longest.eastTile + 0.5) * T, southY };
}

function spCityAddBridgeRow(draft, span, extraXs) {
  const y = rowY[span.j], lastI = span.closesOnEast ? span.endI - 1 : span.endI;
  const clearOfExtras = x => extraXs.every(extraX => Math.abs(extraX - x) >= SP_CITY_MIN_EDGE_TILES * T);
  const xs = [...extraXs];
  for (let i = span.westI + 1; i <= lastI; i++) if (clearOfExtras(colX[i])) xs.push(colX[i]);
  xs.sort((left, right) => left - right);
  const idByX = new Map(xs.map(x => [x, spCityAddDraftNode(draft, x, y)]));
  const rowIds = [draft.latticeDraftId[latticeIdOf(span.westI, span.j)], ...xs.map(x => idByX.get(x))];
  if (span.closesOnEast) rowIds.push(draft.latticeDraftId[latticeIdOf(span.endI, span.j)]);
  for (let k = 1; k < rowIds.length; k++) spCityAddDraftEdge(draft, rowIds[k - 1], rowIds[k], true);
  return idByX;
}

function spCityAddBridgeWithIslets(draft, span) {
  const coral = spCityCoralLoop(span);
  const rowIdByX = spCityAddBridgeRow(draft, span, coral ? [coral.westX, coral.eastX] : []);
  if (!coral) return;
  const southWest = spCityAddDraftNode(draft, coral.westX, coral.southY);
  const southEast = spCityAddDraftNode(draft, coral.eastX, coral.southY);
  spCityAddDraftEdge(draft, rowIdByX.get(coral.westX), southWest, false);
  spCityAddDraftEdge(draft, southWest, southEast, false);
  spCityAddDraftEdge(draft, southEast, rowIdByX.get(coral.eastX), false);
}
