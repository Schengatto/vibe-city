function railPlace(c) {
  const e = edges[c.edge], p = edgePos(e, c.t), tan = edgeTangent(e, c.t);
  const dx = tan.x * c.ed, dy = tan.y * c.ed;
  c.x = p.x - dy * LANE; c.y = p.y + dx * LANE;
  c.dir = { x: dx, y: dy };
  c.angle = datan2(dy, dx);
}

function boxHits(cx, cy, hw, hh) {
  const x0 = Math.floor((cx - hw) / T), x1 = Math.floor((cx + hw) / T);
  const y0 = Math.floor((cy - hh) / T), y1 = Math.floor((cy + hh) / T);
  for (let ty = y0; ty <= y1; ty++) for (let tx = x0; tx <= x1; tx++)
    if (solidTile(tx, ty)) return true;
  return false;
}
function moveBox(e, dx, dy, hw, hh) {
  e.hitX = false; e.hitY = false;
  if (dx !== 0) {
    const nx = e.x + dx;
    if (!boxHits(nx, e.y, hw, hh)) e.x = nx;
    else {
      const sx = dx > 0 ? Math.floor((nx + hw) / T) * T - hw - 0.01
                        : (Math.floor((nx - hw) / T) + 1) * T + hw + 0.01;
      if (!boxHits(sx, e.y, hw, hh)) e.x = sx;
      e.hitX = true;
    }
  }
  if (dy !== 0) {
    const ny = e.y + dy;
    if (!boxHits(e.x, ny, hw, hh)) e.y = ny;
    else {
      const sy = dy > 0 ? Math.floor((ny + hh) / T) * T - hh - 0.01
                        : (Math.floor((ny - hh) / T) + 1) * T + hh + 0.01;
      if (!boxHits(e.x, sy, hw, hh)) e.y = sy;
      e.hitY = true;
    }
  }
}
function unstick(e, hw, hh) {
  if (!boxHits(e.x, e.y, hw, hh)) return;
  const tx = Math.floor(e.x / T), ty = Math.floor(e.y / T);
  for (let r = 1; r <= 6; r++)
    for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
      if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
      const wx = (tx + dx + 0.5) * T, wy = (ty + dy + 0.5) * T;
      if (!boxHits(wx, wy, hw, hh)) { e.x = wx; e.y = wy; return; }
    }
}

function randomTileNear(cx, cy, rmin, rmax, ok, source = random, keepHostileGround = false) {
  for (let i = 0; i < 60; i++) {
    const a = source() * TAU, d = rmin + source() * (rmax - rmin);
    const wx = cx + dcos(a) * d, wy = cy + dsin(a) * d;
    const tx = Math.floor(wx / T), ty = Math.floor(wy / T);
    if (tx < 2 || ty < 2 || tx >= MAP_W - 2 || ty >= MAP_H - 2) continue;
    if (IS_ISLAND && !keepHostileGround && spCityRejectsTile(tx, ty)) continue;
    if (ok(tx, ty)) return { x: (tx + 0.5) * T, y: (ty + 0.5) * T, tx, ty };
  }
  return null;
}
const randomRoadNear = (cx, cy, rmin, rmax) => randomTileNear(cx, cy, rmin, rmax, (tx, ty) => tileAt(tx, ty) === ROAD);
const randomArmyRoadNear = (cx, cy, rmin, rmax) => randomTileNear(cx, cy, rmin, rmax, (tx, ty) => tileAt(tx, ty) === ROAD, random, true);
const randomWalkNear = (cx, cy, rmin, rmax) => randomTileNear(cx, cy, rmin, rmax,
  (tx, ty) => { const t = tileAt(tx, ty); return (t === SIDEWALK || t === GRASS || t === ROAD || t === ALLEY || t === SAND || t === QUAY) && !inArmyIsland(tx, ty) && !spCityOnBridge(tx, ty); });
const randomPublicRoadNear = (cx, cy, rmin, rmax, source) => randomTileNear(cx, cy, rmin, rmax, (tx, ty) => tileAt(tx, ty) === ROAD && !inArmyIsland(tx, ty), source);
const randomPublicSidewalkNear = (cx, cy, rmin, rmax, source) => randomTileNear(cx, cy, rmin, rmax, (tx, ty) => tileAt(tx, ty) === SIDEWALK && !inArmyIsland(tx, ty), source);
