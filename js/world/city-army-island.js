const ARMY_W = ARMY_BASE.width, ARMY_H = ARMY_BASE.height, ISLAND_BANKS = 5;
const ISLAND_FIT_MARGINS = [3, 1];
let armyZone = null;
const inArmyZone = (tx, ty) => !!armyZone && tx >= armyZone.x0 && tx <= armyZone.x1 && ty >= armyZone.y0 && ty <= armyZone.y1;
const inArmyIsland = (tx, ty) => !!armyZone && tx >= armyZone.island.x0 && tx <= armyZone.island.x1 && ty >= armyZone.island.y0 && ty <= armyZone.island.y1;
function pickArmyIsland() {
  const clearance = HALF_ROAD + T;
  const span = (lines, k, count) => (lines[k + count] - lines[k - 1] - 2 * clearance) / T;
  const superblocks = [];
  for (let j = 2; j <= NY - 3; j++) for (let i = 2; i <= NX - 2 - ARMY_BASE.columns; i++) superblocks.push({ i, j, w: span(colX, i, ARMY_BASE.columns), h: span(rowY, j, 1) });
  const fittingWith = margin => superblocks.filter(s => s.w >= ARMY_W + 2 * ISLAND_BANKS + margin && s.h >= ARMY_H + 2 * ISLAND_BANKS + margin);
  const fitting = ISLAND_FIT_MARGINS.map(fittingWith).find(candidates => candidates.length);
  if (!fitting) throw new Error('no superblock fits the army island');
  return fitting[rndi(0, fitting.length - 1)];
}
const armyDeadNodes = ({ i, j }) => Array.from({ length: ARMY_BASE.columns }, (_, column) => latticeIdOf(i + column, j));
function pickGateColumn(i, di) {
  if (ARMY_BASE.columns === 1 || di < 0) return i;
  return di > 0 ? i + 1 : i + rndi(0, 1);
}
function reserveArmyIsland({ i, j }) {
  for (const deadNode of armyDeadNodes({ i, j })) nodes[deadNode].live = false;
  const x0 = Math.round((colX[i - 1] + colX[i + ARMY_BASE.columns]) / 2 / T - ARMY_W / 2), x1 = x0 + ARMY_W - 1;
  const y0 = Math.round((rowY[j - 1] + rowY[j + 1]) / 2 / T - ARMY_H / 2), y1 = y0 + ARMY_H - 1;
  const [di, dj] = [[0, -1], [1, 0], [0, 1], [-1, 0]][rndi(0, 3)];
  const gateColumn = pickGateColumn(i, di);
  const tileCentre = px => (Math.floor(px / T) + 0.5) * T;
  const gateAxis = di
    ? tileCentre(clamp(rowY[j], (y0 + 4) * T, (y0 + ARMY_H - 4) * T))
    : tileCentre(clamp(colX[gateColumn], (x0 + 4) * T, (x0 + ARMY_W - 4) * T));
  const gateApproach = {
    x: di ? (di < 0 ? x0 - 0.5 : x1 + 1.5) * T : gateAxis,
    y: dj ? (dj < 0 ? y0 - 0.5 : y1 + 1.5) * T : gateAxis,
    edges: [], signal: false, live: true,
  };
  nodes.push(gateApproach);
  const approachIndex = nodes.length - 1, streetIndex = latticeIdOf(gateColumn + di, j + dj), street = nodes[streetIndex];
  if ((di ? street.y : street.x) === gateAxis) addRoadEdge(streetIndex, approachIndex);
  else {
    nodes.push({ x: di ? street.x : gateAxis, y: di ? gateAxis : street.y, edges: [], signal: false, live: true, sharesSignalOf: streetIndex });
    addRoadEdge(streetIndex, nodes.length - 1);
    addRoadEdge(nodes.length - 1, approachIndex);
  }
  const island = { x0: x0 - ISLAND_BANKS, y0: y0 - ISLAND_BANKS, x1: x1 + ISLAND_BANKS, y1: y1 + ISLAND_BANKS };
  const bridge = { x: gateApproach.x, y: gateApproach.y };
  const tileInside = (line, offset) => Math.ceil(line / T - 0.5) + offset;
  const superblock = { x0: tileInside(colX[i - 1], 0), y0: tileInside(rowY[j - 1], 0), x1: tileInside(colX[i + ARMY_BASE.columns], -1), y1: tileInside(rowY[j + 1], -1) };
  armyZone = { x0, y0, x1, y1, island, gateApproach, bridge, superblock };
}
function bakeArmyIsland() {
  if (!armyZone) return;
  const { x0, y0, x1, y1, island, bridge, superblock } = armyZone;
  const gateX = Math.floor(bridge.x / T), gateY = Math.floor(bridge.y / T), deckHalf = HALF_ROAD + T;
  const verticalBridge = gateY < y0 || gateY > y1;
  const beyondGateSide = (x, y) => gateY < y0 ? y < y0 : gateY > y1 ? y > y1 : gateX < x0 ? x < x0 : x > x1;
  const bridgeAxis = verticalBridge ? bridge.x : bridge.y;
  const offDeck = (x, y) => beyondGateSide(x, y) ? Math.abs(((verticalBridge ? x : y) + 0.5) * T - bridgeAxis) : Infinity;
  for (let y = island.y0; y <= island.y1; y++) for (let x = island.x0; x <= island.x1; x++) {
    const ring = Math.max(x0 - x, x - x1, y0 - y, y - y1);
    if (ring < 1) continue;
    const deckOffset = offDeck(x, y);
    grid[gi(x, y)] = deckOffset <= HALF_ROAD ? ROAD : deckOffset <= deckHalf ? SIDEWALK
      : ring === 1 ? GRASS : ring < ISLAND_BANKS ? WATER : SIDEWALK;
  }
  const besideRoad = (x, y) => {
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) if (grid[gi(x + dx, y + dy)] === ROAD) return true;
    return false;
  };
  for (let y = superblock.y0; y <= superblock.y1; y++) for (let x = superblock.x0; x <= superblock.x1; x++) {
    const bankDistance = Math.max(island.x0 - x, x - island.x1, island.y0 - y, y - island.y1);
    const tile = grid[gi(x, y)];
    if (bankDistance < 1 || tile === ROAD || (tile === SIDEWALK && besideRoad(x, y)) || railCentrelineDistance((x + 0.5) * T, (y + 0.5) * T) <= 1.5 * T) continue;
    grid[gi(x, y)] = bankDistance === 1 ? SIDEWALK : GRASS;
  }
}
