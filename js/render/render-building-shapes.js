function tracePolygon(points) {
  ctx.moveTo(points[0][0], points[0][1]);
  for (let i = 1; i < points.length; i++) ctx.lineTo(points[i][0], points[i][1]);
  ctx.closePath();
}
function fillPolygon(points, color) {
  ctx.fillStyle = color; ctx.beginPath(); tracePolygon(points); ctx.fill();
}
function buildingShadowPolygon(px, py, W, H, length) {
  return [[px, py], [px + W, py], [px + W + length, py + length],
          [px + W + length, py + H + length], [px + length, py + H + length], [px, py + H]];
}
function hipRoofPlanes(x, y, w, h) {
  const inset = Math.min(w, h) / 2;
  const ax = x + inset, ay = y + inset, bx = x + w - inset, by = y + h - inset;
  return {
    north: [[x, y], [x + w, y], [bx, ay], [ax, ay]],
    west:  [[x, y + h], [x, y], [ax, ay], [ax, by]],
    south: [[x + w, y + h], [x, y + h], [ax, by], [bx, by]],
    east:  [[x + w, y], [x + w, y + h], [bx, by], [bx, ay]],
  };
}
const ROOF_PLANE_TONES = { north: 0.22, west: 0.08, south: -0.18, east: -0.34 };
function gableRoofPlanes(x, y, w, h) {
  if (w >= h) {
    const ridgeY = y + h / 2;
    return {
      a: [[x, y], [x + w, y], [x + w, ridgeY], [x, ridgeY]],
      b: [[x, ridgeY], [x + w, ridgeY], [x + w, y + h], [x, y + h]],
      ridge: [[x, ridgeY], [x + w, ridgeY]],
    };
  }
  const ridgeX = x + w / 2;
  return {
    a: [[x, y], [ridgeX, y], [ridgeX, y + h], [x, y + h]],
    b: [[ridgeX, y], [x + w, y], [x + w, y + h], [ridgeX, y + h]],
    ridge: [[ridgeX, y], [ridgeX, y + h]],
  };
}
function drawBuildingShadows() {
  const casters = [];
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, 0, vw, vh);
  for (const b of bucketItemsInView(worldBldgBuckets, bldgs, worldBuildingMaxLift * SHADOW_LENGTH_PER_LIFT)) {
    const px = b.x0 * T - camX, py = b.y0 * T - camY;
    const W = (b.x1 - b.x0 + 1) * T, H = (b.y1 - b.y0 + 1) * T;
    const length = b.lift * SHADOW_LENGTH_PER_LIFT;
    if (px + W + length < 0 || py + H + length < 0 || px > vw || py > vh) continue;
    ctx.rect(px, py, W, H);
    casters.push({ px, py, W, H, length });
  }
  ctx.clip('evenodd');
  for (const [lengthFactor, alpha] of [[1, 0.22], [0.5, 0.16]]) {
    ctx.fillStyle = `rgba(14,20,34,${alpha})`;
    ctx.beginPath();
    for (const c of casters) tracePolygon(buildingShadowPolygon(c.px, c.py, c.W, c.H, c.length * lengthFactor));
    ctx.fill();
  }
  ctx.restore();
}
function windowTone(b, column, floor) {
  const roll = hash2(b.h + column * 31, floor * 17 + 5) % 10;
  return WINDOW_TONES[roll === 0 ? 0 : roll < 3 ? 1 : roll < 5 ? 2 : 3];
}
const FACADE_MATERIALS = {
  house: ['brick', 'brickV'], apartment: ['brick', 'brickV'], shop: ['brick', 'brickV'],
  tower: ['panel', 'panelV'], warehouse: ['metal', 'metalH'], workshop: ['metal', 'metalH'],
  pagoda: ['brick', 'brickV'], chinashop: ['brick', 'brickV'],
  hotel: ['panel', 'panelV'], villa: ['brick', 'brickV'],
};
function drawBuildingWalls(b, px, py, W, H, L) {
  const rw = W - L, rh = H - L;
  const tint = (buildingRandom(b.h ^ 0x51ed2701)() * 2 - 1) * 0.06;
  const [southMaterial, eastMaterial] = FACADE_MATERIALS[b.style];
  const faces = [
    { polygon: [[px, py + rh], [px + rw, py + rh], [px + W, py + H], [px, py + H]], tone: -0.38, material: southMaterial,
      fill: axisFiller(true, px, py + rh), length: rw, ground: [px, py + rh, px, py + H], columnSeed: 0 },
    { polygon: [[px + rw, py], [px + W, py], [px + W, py + H], [px + rw, py + rh]], tone: -0.58, material: eastMaterial,
      fill: axisFiller(false, px + rw, py), length: rh, ground: [px + rw, py, px + W, py], columnSeed: 97 },
  ];
  const layout = WALL_LAYOUT[b.style];
  const floors = layout ? Math.max(1, Math.floor((L - 3) / layout.floorHeight)) : 0;
  const windowDepth = layout ? Math.max(1, Math.min(layout.floorHeight - 2, L - 5)) : 0;
  for (const face of faces) {
    fillPolygon(face.polygon, shade(b.col, face.tone + tint));
    ctx.fillStyle = materialPattern(face.material); ctx.beginPath(); tracePolygon(face.polygon); ctx.fill();
    const groundShade = ctx.createLinearGradient(...face.ground);
    groundShade.addColorStop(0, 'rgba(0,0,0,0)'); groundShade.addColorStop(1, 'rgba(0,0,0,.18)');
    ctx.fillStyle = groundShade; ctx.beginPath(); tracePolygon(face.polygon); ctx.fill();
    if (!layout) continue;
    const columns = [];
    for (let along = 4; along <= face.length - layout.windowWidth - 3; along += layout.bay) columns.push(along);
    for (let floor = 0; floor < floors; floor++) {
      const offset = 2 + floor * layout.floorHeight;
      if (floor > 0) { ctx.fillStyle = 'rgba(255,255,255,.16)'; face.fill(0, offset - 2, face.length + offset - 2, 1); }
      ctx.fillStyle = 'rgba(0,0,0,.34)';
      for (const along of columns) face.fill(along, offset - 1, layout.windowWidth, 1);
      columns.forEach((along, column) => { ctx.fillStyle = windowTone(b, column + face.columnSeed, floor); face.fill(along, offset, layout.windowWidth, windowDepth); });
      ctx.fillStyle = 'rgba(255,255,255,.32)';
      for (const along of columns) face.fill(along, offset + windowDepth, layout.windowWidth, 1);
    }
  }
  ctx.fillStyle = 'rgba(0,0,0,.28)';
  ctx.fillRect(px, py + H - 2, W, 2); ctx.fillRect(px + W - 2, py, 2, H);
  ctx.strokeStyle = 'rgba(255,255,255,.12)'; ctx.lineWidth = 1;
  ctx.beginPath(); ctx.moveTo(px + rw + 0.5, py + rh + 0.5); ctx.lineTo(px + W - 0.5, py + H - 0.5); ctx.stroke();
}
function pitchedRoofPlanes(shape, x, y, w, h) {
  if (shape === 'hip') {
    const planes = hipRoofPlanes(x, y, w, h), inset = Math.min(w, h) / 2;
    const ax = x + inset, ay = y + inset, bx = x + w - inset, by = y + h - inset;
    return {
      sides: ['north', 'west', 'south', 'east'].map(side => [side, planes[side]]),
      lines: [[[x, y], [ax, ay]], [[x + w, y], [bx, ay]], [[x, y + h], [ax, by]], [[x + w, y + h], [bx, by]], [[ax, ay], [bx, by]]],
    };
  }
  const planes = gableRoofPlanes(x, y, w, h);
  return { sides: w >= h ? [['north', planes.a], ['south', planes.b]] : [['west', planes.a], ['east', planes.b]], lines: [planes.ridge] };
}
function drawHouseRoof(x, y, w, h, color, shape) {
  const { sides, lines } = pitchedRoofPlanes(shape, x, y, w, h);
  for (const [side, plane] of sides) {
    fillPolygon(plane, shade(color, ROOF_PLANE_TONES[side]));
    ctx.fillStyle = materialPattern(side === 'north' || side === 'south' ? 'tilesH' : 'tilesV'); ctx.beginPath(); tracePolygon(plane); ctx.fill();
  }
  ctx.lineCap = 'round';
  for (const [strokeStyle, lineWidth, offset] of [['rgba(10,14,24,.45)', 1, 1.5], [shade(color, 0.42), 2, 0]]) {
    ctx.strokeStyle = strokeStyle; ctx.lineWidth = lineWidth; ctx.beginPath();
    for (const [[x1, y1], [x2, y2]] of lines) { ctx.moveTo(x1 + offset, y1 + offset); ctx.lineTo(x2 + offset, y2 + offset); }
    ctx.stroke();
  }
  ctx.lineCap = 'butt';
  ctx.strokeStyle = 'rgba(10,8,6,.55)'; ctx.lineWidth = 1; ctx.strokeRect(x + 0.5, y + 0.5, w - 1, h - 1);
}
function drawPagodaRoof(x, y, w, h, color) {
  const left = x - 3, top = y - 3, right = x + w + 3, bottom = y + h + 3, middleX = x + w / 2, middleY = y + h / 2;
  ctx.fillStyle = shade(color, -0.3); ctx.beginPath();
  ctx.moveTo(left, top);
  ctx.quadraticCurveTo(middleX, top + 3, right, top);
  ctx.quadraticCurveTo(right - 3, middleY, right, bottom);
  ctx.quadraticCurveTo(middleX, bottom - 3, left, bottom);
  ctx.quadraticCurveTo(left + 3, middleY, left, top);
  ctx.fill();
  drawHouseRoof(x + 2, y + 2, w - 4, h - 4, color, 'hip');
  const planes = hipRoofPlanes(x + 2, y + 2, w - 4, h - 4);
  ctx.strokeStyle = '#d4af37'; ctx.lineWidth = 3; ctx.lineCap = 'round'; ctx.beginPath();
  ctx.moveTo(...planes.north[3]); ctx.lineTo(...planes.south[3]);
  ctx.stroke(); ctx.lineCap = 'butt';
}
function southRoofZone(shape, roof) {
  if (roof.w < roof.h) return null;
  const ridge = Math.round(roof.h / 2), inset = shape === 'hip' ? Math.max(0, ridge - 3) : 0;
  const zone = { x: roof.x + inset, y: roof.y + ridge + 2, w: roof.w - 2 * inset, h: roof.h - ridge - 2 };
  return zone.w > 8 && zone.h > 8 ? zone : null;
}
