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
function drawRoads() {
  const pad = HALF_ROAD + SW_BAND + 6, visibleEdges = edgesInView(pad);
  ctx.save();
  ctx.lineJoin = 'miter'; ctx.lineCap = 'square';
  paintByDistrict(district => strokeRoadLayers(visibleEdges, roadLayers(district)));
  if (IS_ISLAND) drawSpCityDeckRoads(visibleEdges);
  ctx.restore();
}
function roadLayers(district) {
  const palette = DISTRICT_PALETTE[district];
  return roadLayerStack(palette.sidewalk, palette.road, district === RESIDENTIAL ? RESIDENTIAL_VERGE_COLOR : null);
}
function roadLayerStack(sidewalk, road, vergeColour) {
  const kerbWidth = 2 * HALF_ROAD + 7, verge = vergeColour ? [[vergeColour, kerbWidth + 24]] : [];
  return [[sidewalk, 2 * (HALF_ROAD + SW_BAND)], ...verge, ['#767d87', kerbWidth], [road, 2 * HALF_ROAD]];
}
function strokeRoadLayers(visibleEdges, layers) {
  ctx.beginPath();
  for (const e of visibleEdges) traceEdge(e);
  for (const [colour, width] of layers) {
    ctx.strokeStyle = colour; ctx.lineWidth = width; ctx.stroke();
  }
}
