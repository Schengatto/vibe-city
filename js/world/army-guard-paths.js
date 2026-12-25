const ARMY_PATH_MARGIN = 2, ARMY_GATE_HALF_WIDTH = 2;
const ARMY_PATH_COLUMNS = ARMY_W + 2 * ARMY_PATH_MARGIN, ARMY_PATH_ROWS = ARMY_H + 2 * ARMY_PATH_MARGIN;
const ARMY_PATH_STEPS = [[1, 0], [-1, 0], [0, 1], [0, -1]];
const armyPathFields = new Map();

const armyTileOf = point => ({ x: Math.floor(point.x / T), y: Math.floor(point.y / T) });
function armyGateOutward(lm) {
  const gate = armyTileOf(lm.gate);
  return { x: (gate.x === lm.x1) - (gate.x === lm.x0), y: (gate.y === lm.y1) - (gate.y === lm.y0) };
}
function armyBridgePoint(lm) {
  const outward = armyGateOutward(lm);
  return { x: lm.gate.x + outward.x * ARMY_PATH_MARGIN * T, y: lm.gate.y + outward.y * ARMY_PATH_MARGIN * T };
}
function isArmyGateApproach(lm, tileX, tileY) {
  const gate = armyTileOf(lm.gate), outward = armyGateOutward(lm);
  const dx = tileX - gate.x, dy = tileY - gate.y;
  const depth = dx * outward.x + dy * outward.y, lateral = Math.abs(dx * outward.y + dy * outward.x);
  return depth > 0 && depth <= ARMY_PATH_MARGIN && lateral <= ARMY_GATE_HALF_WIDTH;
}
function isArmyPathGround(lm, tileX, tileY) {
  const isInsideFence = tileX >= lm.x0 && tileX <= lm.x1 && tileY >= lm.y0 && tileY <= lm.y1;
  return (isInsideFence || isArmyGateApproach(lm, tileX, tileY)) && !solidTile(tileX, tileY);
}
const armyPathCell = (lm, tileX, tileY) =>
  (tileY - lm.y0 + ARMY_PATH_MARGIN) * ARMY_PATH_COLUMNS + tileX - lm.x0 + ARMY_PATH_MARGIN;

function buildArmyPathField(lm, tileX, tileY) {
  const field = new Int16Array(ARMY_PATH_COLUMNS * ARMY_PATH_ROWS).fill(-1);
  const queueX = [tileX], queueY = [tileY];
  field[armyPathCell(lm, tileX, tileY)] = 0;
  for (let i = 0; i < queueX.length; i++) {
    const distance = field[armyPathCell(lm, queueX[i], queueY[i])] + 1;
    for (const [dx, dy] of ARMY_PATH_STEPS) {
      const x = queueX[i] + dx, y = queueY[i] + dy, cell = armyPathCell(lm, x, y);
      if (field[cell] !== -1 || !isArmyPathGround(lm, x, y)) continue;
      field[cell] = distance;
      queueX.push(x); queueY.push(y);
    }
  }
  return field;
}
function armyPathField(lm, tileX, tileY) {
  if (!isArmyPathGround(lm, tileX, tileY)) return null;
  const key = gi(tileX, tileY);
  if (!armyPathFields.has(key)) armyPathFields.set(key, buildArmyPathField(lm, tileX, tileY));
  return armyPathFields.get(key);
}

function nextGuardStep(guard, lm, target) {
  const targetTile = armyTileOf(target), { x, y } = armyTileOf(guard);
  if (!isArmyPathGround(lm, x, y)) return playerInBase(lm, guard) ? target : lm.gate;
  const field = armyPathField(lm, targetTile.x, targetTile.y);
  if (!field) return target;
  const distance = field[armyPathCell(lm, x, y)];
  const closer = ARMY_PATH_STEPS.find(([dx, dy]) =>
    isArmyPathGround(lm, x + dx, y + dy) && field[armyPathCell(lm, x + dx, y + dy)] === distance - 1);
  return distance > 0 && closer ? armyTileCentre(x + closer[0], y + closer[1]) : target;
}
