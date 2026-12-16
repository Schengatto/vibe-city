const BUILDING_DOOR_OFFSETS = [
  b => ({ x: (b.x0 + b.x1) / 2 + 0.5, y: b.y1 + 1.5 }),
  b => ({ x: b.x1 + 1.5, y: (b.y0 + b.y1) / 2 + 0.5 }),
  b => ({ x: b.x0 - 0.5, y: (b.y0 + b.y1) / 2 + 0.5 }),
  b => ({ x: (b.x0 + b.x1) / 2 + 0.5, y: b.y0 - 0.5 }),
];

function buildingDoorAt(building, tilePx) {
  const offset = BUILDING_DOOR_OFFSETS[building.face];
  if (!offset) return null;
  const tile = offset(building);
  return { x: tile.x * tilePx, y: tile.y * tilePx };
}

if (typeof module !== 'undefined') module.exports = { BUILDING_DOOR_OFFSETS, buildingDoorAt };
