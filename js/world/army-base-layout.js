const TURRET_GATE_CLEARANCE = 4, TURRET_SIDE_STEP = 5;
const armyTileCentre = (tx, ty) => ({ x: (tx + 0.5) * T, y: (ty + 0.5) * T });
const armyRectFrom = lm => (left, top, right, bottom) => ({ x0: lm.x0 + left, y0: lm.y0 + top, x1: lm.x0 + right, y1: lm.y0 + bottom });

function compactArmyLayout(lm) {
  const rect = armyRectFrom(lm), garage = rect(3, 15, 11, 16);
  const barracks = [rect(3, 3, 11, 4), rect(3, 7, 11, 8)];
  const headquarters = rect(15, 4, 21, 7), depot = rect(20, 11, 22, 16);
  return {
    interior: rect(1, 1, 24, 18),
    lawns: [rect(3, 3, 11, 8), rect(14, 3, 22, 8), rect(3, 11, 11, 16), rect(14, 11, 22, 16)],
    avenues: [],
    barracks, headquarters, depot,
    garages: [garage],
    musterYard: rect(3, 5, 11, 6),
    motorPool: rect(3, 11, 11, 14),
    tankBay: null,
    tankSlots: [], jeepSlots: [],
    helipad: rect(14, 11, 19, 16),
    flagpole: armyTileCentre(lm.x0 + 18, lm.y0 + 8),
    buildings: [...barracks, headquarters, garage, depot],
  };
}

function fullArmyLayout(lm) {
  const rect = armyRectFrom(lm);
  const slotAt = column => ({ x: (lm.x0 + column + 0.5) * T, y: (lm.y0 + 16) * T, angle: -Math.PI / 2 });
  const barracks = [rect(3, 3, 10, 4), rect(12, 3, 18, 4), rect(3, 10, 10, 11), rect(12, 10, 18, 11)];
  const garages = [rect(3, 18, 18, 19), rect(21, 18, 31, 19)];
  const headquarters = rect(22, 4, 28, 8), depot = rect(33, 14, 36, 22);
  return {
    interior: rect(1, 1, 38, 24),
    lawns: [rect(3, 3, 18, 11), rect(21, 3, 36, 11), rect(3, 14, 18, 22), rect(21, 14, 36, 22)],
    avenues: [rect(19, 1, 20, 24), rect(1, 12, 38, 13)],
    barracks, headquarters, depot, garages,
    musterYard: rect(3, 5, 18, 9),
    motorPool: rect(21, 14, 31, 17),
    tankBay: rect(3, 14, 18, 17),
    tankSlots: [5, 10, 15].map(slotAt), jeepSlots: [22, 25, 28, 31].map(slotAt),
    helipad: rect(31, 4, 36, 9),
    flagpole: armyTileCentre(lm.x0 + 25, lm.y0 + 10),
    buildings: [...barracks, headquarters, ...garages, depot],
  };
}

const armyBaseLayout = lm => ARMY_BASE.full ? fullArmyLayout(lm) : compactArmyLayout(lm);

function longSideTurretColumn(lm, fenceRow) {
  const middle = lm.x0 + ARMY_W / 2;
  const gateColumn = Math.floor(lm.gate.x / T), gateRow = Math.floor(lm.gate.y / T);
  if (gateRow !== fenceRow || Math.abs(gateColumn - middle) > TURRET_GATE_CLEARANCE) return middle;
  return gateColumn > middle ? middle - TURRET_SIDE_STEP : middle + TURRET_SIDE_STEP;
}

function armyTurretPosts(lm) {
  const left = lm.x0 + 1, right = lm.x1 - 1, top = lm.y0 + 1, bottom = lm.y1 - 1;
  const corners = [[left, top], [right, top], [left, bottom], [right, bottom]];
  const longSides = ARMY_BASE.full ? [[longSideTurretColumn(lm, lm.y0), top], [longSideTurretColumn(lm, lm.y1), bottom]] : [];
  return [...corners, ...longSides].map(([tx, ty]) => armyTileCentre(tx, ty));
}
