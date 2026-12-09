const spCityBridgeDecks = [];
let spCityBridgeMask = null;

function spCityBridgeRowExtents() {
  const extents = new Map();
  for (const edgeIndex of spCityBridgeEdgeSet) {
    const edge = edges[edgeIndex], a = nodes[edge.a], b = nodes[edge.b];
    const known = extents.get(a.y) || { minX: Infinity, maxX: -Infinity };
    known.minX = Math.min(known.minX, a.x, b.x);
    known.maxX = Math.max(known.maxX, a.x, b.x);
    extents.set(a.y, known);
  }
  return extents;
}

function spCityDeckRows(centreY) {
  return { y0: Math.ceil((centreY - HALF_ROAD) / T - 0.5) - 1, y1: Math.floor((centreY + HALF_ROAD) / T - 0.5) + 1 };
}

function spCityDeckColumnHasWater(tx, rows) {
  for (let ty = rows.y0; ty <= rows.y1; ty++) if (!spCityLand[gi(tx, ty)]) return true;
  return false;
}

function spCityBridgeWaterRuns(rows, firstTile, lastTile) {
  const runs = [];
  let runStart = -1;
  for (let tx = firstTile; tx <= lastTile + 1; tx++) {
    const wet = tx <= lastTile && spCityDeckColumnHasWater(tx, rows);
    if (wet && runStart < 0) runStart = tx;
    if (wet || runStart < 0) continue;
    runs.push({ x0: runStart, x1: tx - 1 });
    runStart = -1;
  }
  return runs;
}

function spCityStampDeck(deck) {
  for (let ty = deck.y0; ty <= deck.y1; ty++) for (let tx = deck.x0; tx <= deck.x1; tx++) {
    if (!spCityLand[gi(tx, ty)]) spCityBridgeMask[gi(tx, ty)] = 1;
  }
}

function spCityBuildBridgeDecks() {
  spCityBridgeDecks.length = 0;
  spCityBridgeMask = new Uint8Array(MAP_W * MAP_H);
  for (const [y, extent] of spCityBridgeRowExtents()) {
    const rows = spCityDeckRows(y);
    for (const run of spCityBridgeWaterRuns(rows, Math.floor(extent.minX / T), Math.floor(extent.maxX / T))) {
      const deck = { x0: run.x0, y0: rows.y0, x1: run.x1, y1: rows.y1 };
      spCityBridgeDecks.push(deck);
      spCityStampDeck(deck);
    }
  }
}

function spCityOnBridge(tx, ty) {
  if (!spCityBridgeMask || tx < 0 || ty < 0 || tx >= MAP_W || ty >= MAP_H) return false;
  return spCityBridgeMask[gi(tx, ty)] === 1;
}
