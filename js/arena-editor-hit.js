const ARENA_EDITOR_ZOOM_LIMIT = 8;
const ARENA_EDITOR_TAP_DISTANCE = 8;
const ARENA_EDITOR_BLOCK_SIZE = 14;
const ARENA_EDITOR_ROAD_REACH = 0.35 * 24;

function arenaEditorViewFit(w, h, canvasW, canvasH) {
  const scale = Math.min(canvasW / w, canvasH / h);
  return { scale, fitScale: scale, ox: (canvasW - w * scale) / 2, oy: (canvasH - h * scale) / 2 };
}

function arenaEditorViewZoom(view, factor, sx, sy) {
  const fitScale = view.fitScale || view.scale;
  const scale = Math.min(fitScale * ARENA_EDITOR_ZOOM_LIMIT, Math.max(fitScale, view.scale * factor));
  const ratio = scale / view.scale;
  return { scale, fitScale, ox: sx - (sx - view.ox) * ratio, oy: sy - (sy - view.oy) * ratio };
}

function arenaEditorViewPan(view, dx, dy) {
  return { ...view, ox: view.ox + dx, oy: view.oy + dy };
}

function arenaEditorScreenToTile(view, sx, sy) {
  return { tx: (sx - view.ox) / view.scale, ty: (sy - view.oy) / view.scale };
}

function arenaEditorIsTap(startX, startY, endX, endY) {
  return Math.hypot(endX - startX, endY - startY) < ARENA_EDITOR_TAP_DISTANCE;
}

function arenaEditorPointToSegment(px, py, ax, ay, bx, by) {
  const dx = bx - ax, dy = by - ay;
  const lengthSquared = dx * dx + dy * dy;
  const along = lengthSquared === 0 ? 0 : Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / lengthSquared));
  return Math.hypot(px - (ax + along * dx), py - (ay + along * dy));
}

function arenaEditorLatticeNodeCount(payload, nx) {
  return nx * Math.floor(payload.nodes.length / nx);
}

function arenaEditorCandidateRoads(nx, nodeCount) {
  const roads = [];
  for (let a = 0; a < nodeCount; a++) {
    const column = a % nx, row = (a - column) / nx;
    const rowCount = nodeCount / nx;
    if (column < nx - 1) roads.push({ a, b: a + 1, ring: row === 0 || row === rowCount - 1 });
    if (row < rowCount - 1) roads.push({ a, b: a + nx, ring: column === 0 || column === nx - 1 });
  }
  return roads;
}

function arenaEditorRoadHit(payload, nx, tx, ty, nodeCount) {
  let nearest = null, nearestDistance = ARENA_EDITOR_ROAD_REACH;
  for (const road of arenaEditorCandidateRoads(nx, nodeCount)) {
    const from = payload.nodes[road.a], to = payload.nodes[road.b];
    if (road.ring || !from || !to || from[2] === false || to[2] === false) continue;
    const distance = arenaEditorPointToSegment(tx, ty, from[0], from[1], to[0], to[1]);
    if (distance > nearestDistance) continue;
    nearest = { kind: 'road', a: road.a, b: road.b };
    nearestDistance = distance;
  }
  return nearest;
}

function arenaEditorCellHit(payload, tx, ty, kind) {
  const bx = Math.floor(tx / ARENA_EDITOR_BLOCK_SIZE), by = Math.floor(ty / ARENA_EDITOR_BLOCK_SIZE);
  if (bx < 0 || by < 0 || bx >= payload.cols || by >= payload.rows) return null;
  return { kind, bx, by };
}

function arenaEditorLandmarkAt(payload, tx, ty) {
  const found = payload.landmarks.find(([, x0, y0, x1, y1]) => tx >= x0 && tx < x1 + 1 && ty >= y0 && ty < y1 + 1);
  if (!found) return null;
  return { kind: 'landmark', bx: Math.floor(found[1] / ARENA_EDITOR_BLOCK_SIZE), by: Math.floor(found[2] / ARENA_EDITOR_BLOCK_SIZE) };
}

function arenaEditorHit(payload, nx, tx, ty, tool) {
  if (!payload || !payload.nodes) return null;
  const nodeCount = arenaEditorLatticeNodeCount(payload, nx);
  if (tool === 'road') return arenaEditorRoadHit(payload, nx, tx, ty, nodeCount);
  if (tool === 'block') return arenaEditorCellHit(payload, tx, ty, 'block');
  if (tool === 'landmark') return arenaEditorCellHit(payload, tx, ty, 'landmark');
  if (tool !== 'erase') return null;
  return arenaEditorLandmarkAt(payload, tx, ty) || arenaEditorCellHit(payload, tx, ty, 'block') || arenaEditorRoadHit(payload, nx, tx, ty, nodeCount);
}
