const SP_CITY_CAP_RADIUS = 0.5;
const SP_CITY_ROAD_END_RADIUS = 0.9;
const SP_CITY_DIAGONALS = [[-1, -1], [1, -1], [1, 1], [-1, 1]];

function spCityTraceCornerArc({ x, y, outwardX, outwardY }, radius) {
  ctx.moveTo(x, y - outwardY * radius);
  ctx.arcTo(x, y, x - outwardX * radius, y, radius);
}

function drawSpCityRoundedCorners(corners, { radius, rimWidth, rimColor }, paintOutside) {
  ctx.save();
  ctx.beginPath();
  for (const corner of corners) {
    spCityTraceCornerArc(corner, radius);
    ctx.lineTo(corner.x, corner.y); ctx.closePath();
  }
  ctx.clip();
  paintOutside();
  ctx.restore();
  ctx.beginPath();
  for (const corner of corners) spCityTraceCornerArc(corner, radius);
  ctx.strokeStyle = rimColor; ctx.lineWidth = rimWidth * T; ctx.stroke();
}

function drawSpCityGroundCaps(view, px, py, x, y, field, rimWidth, rimColorOf) {
  const kind = spCityViewKind(view, x, y), isHigh = field.isHigh(kind), isOpposite = isHigh ? field.isLow : field.isHigh;
  if (!isHigh && !field.isLow(kind)) return;
  const corners = SP_CITY_DIAGONALS
    .filter(([dx, dy]) => isOpposite(field.paintedKindAt(view, x + dx, y)) && isOpposite(field.paintedKindAt(view, x, y + dy)))
    .map(([dx, dy]) => ({ x: px + (dx + 1) * T / 2, y: py + (dy + 1) * T / 2, outwardX: dx, outwardY: dy }));
  if (!corners.length) return;
  const source = spCityNearestGround(view, x, y, isOpposite), sourceKind = spCityViewKind(view, source.x, source.y);
  const style = { radius: SP_CITY_CAP_RADIUS * T, rimWidth, rimColor: rimColorOf(isHigh ? sourceKind : kind) };
  drawSpCityRoundedCorners(corners, style, () => drawSpCityGroundMaterial(sourceKind, source, px, py, x, y));
}

function spCityNodeHeadings(node) {
  return node.edges.map(edgeIndex => {
    const edge = edges[edgeIndex], other = nodes[edge.a] === node ? nodes[edge.b] : nodes[edge.a];
    return [Math.sign(Math.round((other.x - node.x) / T)), Math.sign(Math.round((other.y - node.y) / T))];
  });
}

function drawSpCityRoadEndCorner(node, [dx, dy]) {
  const reach = HALF_ROAD + SW_BAND, cornerX = node.x + dx * reach, cornerY = node.y + dy * reach, radius = SP_CITY_ROAD_END_RADIUS * T;
  const tileX = Math.floor((cornerX - dx) / T), tileY = Math.floor((cornerY - dy) / T), kind = spCityGroundKindAt(tileX, tileY);
  if (kind !== SP_CITY_GROUND.sand && kind !== SP_CITY_GROUND.grass) return;
  const rim = kind === SP_CITY_GROUND.sand ? { rimWidth: SP_CITY_SAND_RIM.width, rimColor: SP_CITY_SAND_RIM.onPaving } : { rimWidth: SP_CITY_GRASS_RIM.width, rimColor: SP_CITY_GRASS_RIM.color };
  const corner = { x: cornerX - camX, y: cornerY - camY, outwardX: dx, outwardY: dy };
  drawSpCityRoundedCorners([corner], { radius, ...rim }, () => {
    for (const [x, y] of [[tileX, tileY], [tileX - dx, tileY], [tileX, tileY - dy]]) drawSpCityGroundMaterial(kind, null, x * T - camX, y * T - camY, x, y);
  });
}

function drawSpCityRoadEnds(visibleEdges) {
  for (const node of new Set(visibleEdges.flatMap(edge => [nodes[edge.a], nodes[edge.b]]))) {
    const headings = spCityNodeHeadings(node);
    SP_CITY_DIAGONALS.filter(([dx, dy]) => !headings.some(([hx, hy]) => hx === dx || hy === dy))
      .forEach(diagonal => drawSpCityRoadEndCorner(node, diagonal));
  }
}
