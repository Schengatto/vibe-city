const WORLD_CHUNK = 512;
const WORLD_CHUNKS_X = Math.ceil(WORLD_W / WORLD_CHUNK);
const WORLD_CHUNKS_Y = Math.ceil(WORLD_H / WORLD_CHUNK);
const WORLD_PREFETCH_BUDGET_MS = 4;
const WORLD_BAKE_STEPS = [
  () => drawGroundTiles(),
  (resumeAt, hasTime) => drawBuildings(resumeAt, hasTime),
  () => drawStreetLayer(),
  () => drawTreeLayer(),
  () => drawWorldOverlays(),
];
const worldChunks = new Map();
const unlimitedBakeTime = () => true;

function createWorldChunk() {
  const chunk = document.createElement('canvas');
  chunk.width = WORLD_CHUNK; chunk.height = WORLD_CHUNK;
  chunk.bakeStep = 0; chunk.resumeAt = 0;
  return chunk;
}
function worldChunkBaked(chunk) {
  return chunk.bakeStep >= WORLD_BAKE_STEPS.length;
}
function advanceWorldChunkBake(chunk, cx, cy, hasTime) {
  const _ctx = ctx, _camX = camX, _camY = camY, _vw = vw, _vh = vh;
  ctx = chunk.getContext('2d'); camX = cx * WORLD_CHUNK; camY = cy * WORLD_CHUNK; vw = WORLD_CHUNK; vh = WORLD_CHUNK;
  while (!worldChunkBaked(chunk) && hasTime()) {
    const resumeAt = WORLD_BAKE_STEPS[chunk.bakeStep](chunk.resumeAt, hasTime);
    chunk.resumeAt = resumeAt == null ? 0 : resumeAt;
    if (resumeAt == null) chunk.bakeStep++;
  }
  ctx = _ctx; camX = _camX; camY = _camY; vw = _vw; vh = _vh;
}
function worldChunkEntry(cx, cy) {
  const key = cx + ',' + cy;
  let chunk = worldChunks.get(key);
  if (!chunk) { chunk = createWorldChunk(); worldChunks.set(key, chunk); }
  return chunk;
}
function worldChunkAt(cx, cy) {
  const chunk = worldChunkEntry(cx, cy);
  if (!worldChunkBaked(chunk)) advanceWorldChunkBake(chunk, cx, cy, unlimitedBakeTime);
  return chunk;
}
function prefetchWorldChunks(cx0, cy0, cx1, cy1) {
  const deadline = performance.now() + WORLD_PREFETCH_BUDGET_MS;
  const hasTime = () => performance.now() < deadline;
  for (let cy = Math.max(0, cy0 - 1); cy <= Math.min(WORLD_CHUNKS_Y - 1, cy1 + 1); cy++)
    for (let cx = Math.max(0, cx0 - 1); cx <= Math.min(WORLD_CHUNKS_X - 1, cx1 + 1); cx++) {
      const chunk = worldChunkEntry(cx, cy);
      if (worldChunkBaked(chunk)) continue;
      advanceWorldChunkBake(chunk, cx, cy, hasTime);
      return;
    }
}
function drawWorld() {
  const cx0 = Math.max(0, Math.floor(camX / WORLD_CHUNK));
  const cy0 = Math.max(0, Math.floor(camY / WORLD_CHUNK));
  const cx1 = Math.min(WORLD_CHUNKS_X - 1, Math.floor((camX + vw) / WORLD_CHUNK));
  const cy1 = Math.min(WORLD_CHUNKS_Y - 1, Math.floor((camY + vh) / WORLD_CHUNK));
  for (let cy = cy0; cy <= cy1; cy++) for (let cx = cx0; cx <= cx1; cx++)
    ctx.drawImage(worldChunkAt(cx, cy), Math.floor(cx * WORLD_CHUNK - camX), Math.floor(cy * WORLD_CHUNK - camY));
  prefetchWorldChunks(cx0, cy0, cx1, cy1);
  evictFarWorldChunks(cx0, cy0, cx1, cy1);
}
function evictFarWorldChunks(cx0, cy0, cx1, cy1) {
  if (worldChunks.size <= (cx1 - cx0 + 3) * (cy1 - cy0 + 3)) return;
  for (const key of [...worldChunks.keys()]) {
    const i = key.indexOf(','), kx = +key.slice(0, i), ky = +key.slice(i + 1);
    if (kx < cx0 - 1 || kx > cx1 + 1 || ky < cy0 - 1 || ky > cy1 + 1) worldChunks.delete(key);
  }
}
function visibleTileRange() {
  return {
    x0: Math.max(0, Math.floor(camX / T)), y0: Math.max(0, Math.floor(camY / T)),
    x1: Math.min(MAP_W - 1, Math.ceil((camX + vw) / T)), y1: Math.min(MAP_H - 1, Math.ceil((camY + vh) / T)),
  };
}
function isRoadSurfaceTile(tile, x, y) {
  return tile === ROAD || (tile === SIDEWALK && roadAdjacent(x, y));
}
function drawGroundTiles() {
  const { x0, y0, x1, y1 } = visibleTileRange();
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
    const t = grid[gi(x, y)];
    if (isRoadSurfaceTile(t, x, y)) continue;
    drawTile(t, Math.floor(x * T - camX), Math.floor(y * T - camY), x, y);
  }
}
function drawRoadSurfaceTile(t, x, y) {
  const px = Math.floor(x * T - camX), py = Math.floor(y * T - camY);
  if (t === SIDEWALK) { ctx.fillStyle = 'rgba(0,0,0,.06)'; ctx.fillRect(px, py, T, 1); ctx.fillRect(px, py, 1, T); }
  else drawAsphaltGrain(px, py, x, y);
  if (tileAt(x, y - 1) === BUILDING) { ctx.fillStyle = 'rgba(0,0,0,.20)'; ctx.fillRect(px, py, T, 5); }
  if (tileAt(x - 1, y) === BUILDING) { ctx.fillStyle = 'rgba(0,0,0,.14)'; ctx.fillRect(px, py, 5, T); }
  drawBridgeParapets(px, py, x, y);
}
function drawStreetLayer() {
  const { x0, y0, x1, y1 } = visibleTileRange();
  ctx.save();
  clipOutTiles(solidTile);
  drawRoads();
  drawRoadDecals();
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
    const t = grid[gi(x, y)];
    if (isRoadSurfaceTile(t, x, y)) drawRoadSurfaceTile(t, x, y);
  }
  drawMarkings();
  drawCrosswalks();
  drawStreetFurniture();
  ctx.restore();
}
function drawTreeLayer() {
  const { x0, y0, x1, y1 } = visibleTileRange();
  ctx.save();
  clipOutTiles((x, y) => tileAt(x, y) === BUILDING);
  drawTrees(x0, y0, x1, y1);
  ctx.restore();
}
function drawWorldOverlays() {
  drawRailway();
  drawBuildingShadows();
  drawPortProps(portProps);
  if (chinaGate) drawChinaGatePillars(chinaGate);
  drawLandmarks();
  if (TUNING.snow) frostCanvas(ctx, vw, vh);
}
function roadAdjacent(x, y) {
  for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
    if (dx === 0 && dy === 0) continue;
    if (tileAt(x + dx, y + dy) === ROAD) return true;
  }
  return false;
}
function traceEdge(e) {
  const A = nodes[e.a], B = nodes[e.b], steps = Math.max(6, Math.ceil(e.len / (T * 0.7)));
  for (let s = 0; s <= steps; s++) {
    const p = bez(A, B, e.cx, e.cy, s / steps);
    if (s === 0) ctx.moveTo(p.x - camX, p.y - camY); else ctx.lineTo(p.x - camX, p.y - camY);
  }
}
function edgeVisible(e, pad) {
  const A = nodes[e.a], B = nodes[e.b];
  const minx = Math.min(A.x, B.x, e.cx) - pad, maxx = Math.max(A.x, B.x, e.cx) + pad;
  const miny = Math.min(A.y, B.y, e.cy) - pad, maxy = Math.max(A.y, B.y, e.cy) + pad;
  return !(maxx < camX || minx > camX + vw || maxy < camY || miny > camY + vh);
}
const SW_BAND = 1.65 * T;
function clipOutTiles(isClippedOut) {
  const x0 = Math.max(0, Math.floor(camX / T)), y0 = Math.max(0, Math.floor(camY / T));
  const x1 = Math.min(MAP_W - 1, Math.floor((camX + vw) / T)), y1 = Math.min(MAP_H - 1, Math.floor((camY + vh) / T));
  ctx.beginPath();
  ctx.rect(0, 0, vw, vh);
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
    if (isClippedOut(x, y)) ctx.rect(x * T - camX, y * T - camY, T, T);
  }
  ctx.clip('evenodd');
}
function drawRoads() {
  const pad = HALF_ROAD + SW_BAND + 6, visibleEdges = edges.filter(e => edgeVisible(e, pad));
  ctx.save();
  ctx.lineJoin = 'miter'; ctx.lineCap = 'square';
  paintByDistrict(district => strokeRoadLayers(visibleEdges, district));
  ctx.restore();
}
function roadLayers(district) {
  const palette = DISTRICT_PALETTE[district], kerbWidth = 2 * HALF_ROAD + 7;
  const verge = district === RESIDENTIAL ? [[RESIDENTIAL_VERGE_COLOR, kerbWidth + 24]] : [];
  return [[palette.sidewalk, 2 * (HALF_ROAD + SW_BAND)], ...verge, ['#767d87', kerbWidth], [palette.road, 2 * HALF_ROAD]];
}
function strokeRoadLayers(visibleEdges, district) {
  ctx.beginPath();
  for (const e of visibleEdges) traceEdge(e);
  for (const [colour, width] of roadLayers(district)) {
    ctx.strokeStyle = colour; ctx.lineWidth = width; ctx.stroke();
  }
}
