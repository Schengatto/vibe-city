const PORT_LINE_COLOR = '#e3b52b';
const PORT_LINE_INSET = 14;
const CORNER_PLANTER_COLOR = '#6c7077';
const CORNER_SHRUB_COLOR = '#3f7a3a';
const BOLLARD_COLOR = '#2e3138';
const BOLLARD_CAP_COLOR = '#b8bec6';
const LANTERN_COLOR = '#d8342a';
const LANTERN_CAP_COLOR = '#e8c04a';
const LANTERN_STRING_COLOR = '#2a1a16';
const LANTERN_STRING_SPACING = 6 * T;
const LANTERN_SAG = 5;
const LANTERN_SPREAD = [-0.55, 0, 0.55];
const CORNER_QUADRANTS = [[1, 1, 5], [-1, 1, 6], [1, -1, 9], [-1, -1, 10]];
const streetFurnitureCache = { lanternStrings: null };

function drawStreetFurniture() {
  const visibleEdges = edgesInView(HALF_ROAD + SW_BAND + 6);
  paintOffDecks(() => drawPortKerbLines(visibleEdges.filter(edge => edgeDistrict(edge) === PORT)));
  paintByDistrict(district => district === DOWNTOWN && drawDowntownCorners());
  drawChinaLanterns();
}
function nearView(x, y, reach) {
  return x > camX - reach && x < camX + vw + reach && y > camY - reach && y < camY + vh + reach;
}
function drawPortKerbLines(visibleEdges) {
  if (!visibleEdges.length) return;
  ctx.strokeStyle = PORT_LINE_COLOR; ctx.lineWidth = 3; ctx.beginPath();
  for (const e of visibleEdges) traceKerbLines(nodes[e.a], nodes[e.b]);
  ctx.stroke();
}
function traceKerbLines(A, B) {
  const ribbon = HALF_ROAD + SW_BAND, inset = HALF_ROAD + PORT_LINE_INSET, length = Math.hypot(B.x - A.x, B.y - A.y);
  if (length <= 2 * ribbon) return;
  const ux = (B.x - A.x) / length, uy = (B.y - A.y) / length;
  for (const side of [-inset, inset]) {
    ctx.moveTo(A.x + ux * ribbon - uy * side - camX, A.y + uy * ribbon + ux * side - camY);
    ctx.lineTo(B.x - ux * ribbon - uy * side - camX, B.y - uy * ribbon + ux * side - camY);
  }
}
function drawDowntownCorners() {
  const reach = HALF_ROAD + SW_BAND;
  for (const node of bucketItemsInView(worldNodeBuckets, nodes, reach)) if (nearView(node.x, node.y, reach)) drawNodeCorners(node, nodeDirectionMask(node));
}
function nodeDirectionMask(node) {
  let mask = 0;
  for (const index of node.edges) {
    const edge = edges[index], other = nodes[edge.a] === node ? nodes[edge.b] : nodes[edge.a];
    mask |= other.x > node.x ? 1 : other.x < node.x ? 2 : other.y > node.y ? 4 : 8;
  }
  return mask;
}
function drawNodeCorners(node, mask) {
  for (const [sx, sy, needed] of CORNER_QUADRANTS) {
    if ((mask & needed) === needed) drawDowntownCorner(node.x - camX, node.y - camY, sx, sy);
  }
}
function drawDowntownCorner(cx, cy, sx, sy) {
  const corner = HALF_ROAD + SW_BAND * 0.55, kerbside = HALF_ROAD + 9;
  const px = cx + sx * corner, py = cy + sy * corner;
  ctx.fillStyle = 'rgba(0,0,0,.25)'; ctx.fillRect(px - 6, py - 6, 16, 16);
  ctx.fillStyle = CORNER_PLANTER_COLOR; ctx.fillRect(px - 8, py - 8, 16, 16);
  ctx.fillStyle = '#3b2f25'; ctx.fillRect(px - 6, py - 6, 12, 12);
  ctx.fillStyle = CORNER_SHRUB_COLOR; ctx.beginPath(); ctx.arc(px, py, 5, 0, TAU); ctx.fill();
  for (let step = 0; step < 3; step++) {
    const along = HALF_ROAD + 14 + step * 12;
    drawKerbBollard(cx + sx * along, cy + sy * kerbside);
    drawKerbBollard(cx + sx * kerbside, cy + sy * along);
  }
}
function drawKerbBollard(x, y) {
  ctx.fillStyle = 'rgba(0,0,0,.28)'; ctx.beginPath(); ctx.arc(x + 1, y + 1, 3, 0, TAU); ctx.fill();
  ctx.fillStyle = BOLLARD_COLOR; ctx.beginPath(); ctx.arc(x, y, 3, 0, TAU); ctx.fill();
  ctx.fillStyle = BOLLARD_CAP_COLOR; ctx.fillRect(x - 1, y - 1, 2, 2);
}
function chinaLanternStrings() {
  if (streetFurnitureCache.lanternStrings) return streetFurnitureCache.lanternStrings;
  return streetFurnitureCache.lanternStrings = edges.flatMap(edge => edgeLanternStrings(nodes[edge.a], nodes[edge.b]));
}
function edgeLanternStrings(A, B) {
  const length = Math.hypot(B.x - A.x, B.y - A.y), margin = HALF_ROAD + SW_BAND + T / 2, usable = length - 2 * margin;
  if (usable < 0) return [];
  const count = Math.floor(usable / LANTERN_STRING_SPACING) + 1, ux = (B.x - A.x) / length, uy = (B.y - A.y) / length;
  return Array.from({ length: count }, (_, k) => margin + (count === 1 ? usable / 2 : k * usable / (count - 1)))
    .map(along => ({ x: A.x + ux * along, y: A.y + uy * along, nx: -uy, ny: ux }))
    .filter(string => districtOfTile(string.x / T, string.y / T) === CHINATOWN && !(IS_ISLAND && spCityDeckAtPoint(string.x, string.y)));
}
function lanternsOfString(string) {
  const span = HALF_ROAD + 4;
  return LANTERN_SPREAD.map(fraction => {
    const across = fraction * HALF_ROAD, sag = LANTERN_SAG * (1 - (across / span) ** 2);
    return { x: string.x + string.nx * across + string.ny * sag, y: string.y + string.ny * across - string.nx * sag };
  });
}
function chinaLanternPoints() {
  return chinaLanternStrings().flatMap(string => lanternsOfString(string));
}
function drawChinaLanterns() {
  const reach = HALF_ROAD + 16;
  for (const string of chinaLanternStrings()) if (nearView(string.x, string.y, reach)) drawLanternString(string);
}
function drawLanternString(string) {
  const span = HALF_ROAD + 4, x = string.x - camX, y = string.y - camY;
  ctx.strokeStyle = LANTERN_STRING_COLOR; ctx.lineWidth = 1.5; ctx.beginPath();
  ctx.moveTo(x - string.nx * span, y - string.ny * span);
  ctx.quadraticCurveTo(x + string.ny * LANTERN_SAG * 2, y - string.nx * LANTERN_SAG * 2, x + string.nx * span, y + string.ny * span);
  ctx.stroke();
  for (const lantern of lanternsOfString(string)) drawStreetLantern(lantern.x - camX, lantern.y - camY);
}
function drawStreetLantern(x, y) {
  ctx.fillStyle = 'rgba(0,0,0,.25)'; ctx.beginPath(); ctx.ellipse(x + 2, y + 3, 5, 4, 0, 0, TAU); ctx.fill();
  ctx.fillStyle = LANTERN_COLOR; ctx.beginPath(); ctx.arc(x, y, 5, 0, TAU); ctx.fill();
  ctx.fillStyle = LANTERN_CAP_COLOR; ctx.fillRect(x - 3, y - 6, 6, 2); ctx.fillRect(x - 1, y + 5, 2, 3);
  ctx.fillStyle = 'rgba(255,220,160,.55)'; ctx.fillRect(x - 2, y - 2, 2, 2);
}
