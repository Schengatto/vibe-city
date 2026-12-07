const HEDGE_COLOR = '#3f6b35';
const HEDGE_LIGHT_COLOR = '#5e8f4b';
const PICKET_COLOR = '#ece4d2';
const CHAIN_RAIL_COLOR = '#a3a69f';
const CHAIN_POST_COLOR = '#4a4e53';
const PALLET_COLOR = '#a27a48';
const POOL_WATER_COLOR = '#4fb3d9';
const POOL_RIM_COLOR = '#e6e1d3';
const LOT_EDGE_DEPTH = 6;
const CONTAINER_COLS = ['#b5452f', '#2f6fa8', '#3f8a4a', '#c99a2e', '#7a4a8a'];
const POOL_SURROUND = [[-1, -1], [0, -1], [1, -1], [-1, 0], [1, 0], [-1, 1], [0, 1], [1, 1]];

function drawDistrictFurniture(tileKind, px, py, x, y, district = districtOfTile(x, y), h = hash2(x + 9, y + 27)) {
  if (district === RESIDENTIAL) drawLotEdges(px, py, x, y, hash2(x >> 2, y >> 2) % 3 === 0 ? drawPicketFence : drawHedge);
  if (tileKind !== COURT) return;
  if (district === INDUSTRIAL) drawLotEdges(px, py, x, y, drawChainFence);
  drawDistrictCourtDetail(px, py, x, y, h, district);
}
function drawLotEdges(px, py, x, y, drawEdge) {
  for (const [dx, dy] of WATER_SIDES) {
    if (tileAt(x + dx, y + dy) !== SIDEWALK && tileAt(x + 2 * dx, y + 2 * dy) !== SIDEWALK) continue;
    const start = lotEdgeStart(x, y, dx, dy);
    if (start > -LOT_EDGE_DEPTH && start < T) drawEdge(px, py, dx, start);
  }
}
function lotEdgeStart(x, y, dx, dy) {
  const lines = dx ? colX : rowY, tileStart = (dx ? x : y) * T, ribbon = HALF_ROAD + SW_BAND;
  if (dx + dy < 0) return lines.findLast(line => line < tileStart) + ribbon - tileStart;
  return lines.find(line => line > tileStart + T) - ribbon - LOT_EDGE_DEPTH - tileStart;
}
function fillAcross(px, py, dx, from, to, alongFrom = 0, alongLength = T) {
  const near = Math.max(0, from), far = Math.min(T, to);
  if (far <= near) return;
  if (dx) ctx.fillRect(px + near, py + alongFrom, far - near, alongLength);
  else ctx.fillRect(px + alongFrom, py + near, alongLength, far - near);
}
function drawHedge(px, py, dx, start) {
  ctx.fillStyle = HEDGE_COLOR; fillAcross(px, py, dx, start, start + LOT_EDGE_DEPTH);
  ctx.fillStyle = HEDGE_LIGHT_COLOR;
  for (let along = 2; along < T; along += 8) fillAcross(px, py, dx, start + 1, start + 3, along, 4);
}
function drawPicketFence(px, py, dx, start) {
  ctx.fillStyle = PICKET_COLOR; fillAcross(px, py, dx, start + 2, start + 3.5);
  for (let along = 1; along < T; along += 4) fillAcross(px, py, dx, start + 1, start + 5, along, 2);
}
function drawChainFence(px, py, dx, start) {
  ctx.fillStyle = CHAIN_RAIL_COLOR; fillAcross(px, py, dx, start + 2, start + 3.5);
  ctx.fillStyle = CHAIN_POST_COLOR;
  for (let along = 2; along < T; along += 8) fillAcross(px, py, dx, start + 1, start + 4.5, along, 3);
}
function poolFits(x, y) {
  return POOL_SURROUND.every(([dx, dy]) => {
    const tile = tileAt(x + dx, y + dy);
    return tile === COURT || tile === GRASS;
  });
}
function drawPool(px, py) {
  ctx.fillStyle = POOL_RIM_COLOR; ctx.fillRect(px + 3, py + 5, T - 6, T - 10);
  ctx.fillStyle = POOL_WATER_COLOR; ctx.fillRect(px + 5, py + 7, T - 10, T - 14);
  ctx.fillStyle = 'rgba(255,255,255,.35)'; ctx.fillRect(px + 8, py + 10, 7, 1.5); ctx.fillRect(px + 14, py + 17, 6, 1.5);
}
function drawPallet(px, py, h) {
  const x = px + 4 + (h & 7), y = py + 6 + ((h >> 3) & 7);
  ctx.fillStyle = 'rgba(0,0,0,.25)'; ctx.fillRect(x + 1, y + 1, 12, 10);
  ctx.fillStyle = PALLET_COLOR; ctx.fillRect(x, y, 12, 10);
  ctx.fillStyle = 'rgba(60,40,20,.45)'; ctx.fillRect(x, y + 3, 12, 1); ctx.fillRect(x, y + 6, 12, 1);
}
function drawDistrictCourtDetail(px, py, x, y, h, district) {
  if (district === RESIDENTIAL) {
    if (h % 8 === 1 && poolFits(x, y)) drawPool(px, py);
    return;
  }
  if (district === CHINATOWN) {
    if (h % 5 !== 0) return;
    const lanternX = px + 8 + (h & 15), lanternY = py + 10 + ((h >> 4) & 11);
    ctx.fillStyle = '#d8342a'; ctx.beginPath(); ctx.arc(lanternX, lanternY, 4, 0, TAU); ctx.fill();
    ctx.fillStyle = '#e8c04a'; ctx.fillRect(lanternX - 2, lanternY - 5, 4, 2);
    return;
  }
  if (district !== INDUSTRIAL && district !== PORT) return;
  if (h % 7 === 3) {
    ctx.fillStyle = 'rgba(10,10,12,.35)'; ctx.beginPath();
    ctx.ellipse(px + 8 + (h & 15), py + 10 + ((h >> 4) & 11), 6, 4, 0, 0, TAU); ctx.fill();
  }
  if (district === INDUSTRIAL && h % 11 === 5) drawPallet(px, py, h);
  if (h % 13 !== 0) return;
  ctx.fillStyle = CONTAINER_COLS[h % 5]; ctx.fillRect(px + 4, py + 10, 24, 12);
  ctx.fillStyle = 'rgba(0,0,0,.28)';
  for (let rib = 8; rib < 28; rib += 4) ctx.fillRect(px + rib, py + 10, 1, 12);
  ctx.fillStyle = 'rgba(255,255,255,.16)'; ctx.fillRect(px + 4, py + 10, 24, 2);
}
