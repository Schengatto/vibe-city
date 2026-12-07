const ARENA_NO_BLOCK_CAT = 255;
const ARENA_LANDMARK_EDGE = 6;
const arenaPlacementErrors = [];
let arenaBlockCats = null;
let arenaRoadSwitches = null;

function arenaStreetOverride(a, b) {
  if (!ACTIVE_ARENA) return undefined;
  if (!arenaRoadSwitches) arenaRoadSwitches = new Map(ACTIVE_ARENA.edits.roads.map(([nodeA, nodeB, on]) => [nodeA + ':' + nodeB, on === 1]));
  return arenaRoadSwitches.get(a + ':' + b);
}

function arenaDistrictId(kind) {
  return { mixed: MIXED, residential: RESIDENTIAL, industrial: INDUSTRIAL, chinatown: CHINATOWN, port: PORT, downtown: DOWNTOWN }[kind];
}

function arenaKindCat(kind) {
  return { park: PARK_CAT, plaza: PLAZA_CAT }[kind] ?? BUILD_CAT;
}

function applyArenaBlocks() {
  if (!ACTIVE_ARENA) return;
  arenaBlockCats = new Uint8Array(DISTRICT_COLS * DISTRICT_ROWS).fill(ARENA_NO_BLOCK_CAT);
  for (const [bx, by, kind] of ACTIVE_ARENA.edits.blocks) {
    const cell = by * DISTRICT_COLS + bx, district = arenaDistrictId(kind);
    if (district !== undefined) { districtGrid[cell] = district; arenaPaintedCells[cell] = 1; }
    arenaBlockCats[cell] = arenaKindCat(kind);
  }
}

function arenaBlockCat(bx, by) {
  if (!arenaBlockCats || bx < 0 || by < 0 || bx >= DISTRICT_COLS || by >= DISTRICT_ROWS) return undefined;
  const cat = arenaBlockCats[by * DISTRICT_COLS + bx];
  return cat === ARENA_NO_BLOCK_CAT ? undefined : cat;
}

function arenaCellSpan(cell, mapSpan, size) {
  return { first: Math.max(ARENA_LANDMARK_EDGE, cell * PERIOD), last: Math.min(cell * PERIOD + PERIOD - 1, mapSpan - size - ARENA_LANDMARK_EDGE) };
}

function arenaLandmarkSpot(def, bx, by) {
  const columns = arenaCellSpan(bx, MAP_W, def.w), rows = arenaCellSpan(by, MAP_H, def.h);
  for (let y0 = rows.first; y0 <= rows.last; y0++) for (let x0 = columns.first; x0 <= columns.last; x0++) {
    if (rectAllBuilding(x0 - 1, y0 - 1, def.w + 2, def.h + 2)) return { x0, y0 };
  }
  return null;
}

function placeArenaLandmarks() {
  const placed = {};
  if (!ACTIVE_ARENA) return placed;
  for (const [type, bx, by] of ACTIVE_ARENA.edits.landmarks) {
    const def = LM_DEFS.find(candidate => candidate.type === type);
    const spot = arenaLandmarkSpot(def, bx, by);
    if (!spot) { arenaPlacementErrors.push({ code: 'landmark-no-room', at: [type, bx, by] }); continue; }
    registerLandmark(def, spot.x0, spot.y0).arena = true;
    placed[type] = (placed[type] || 0) + 1;
  }
  return placed;
}
