const RACE_OBSTACLE_SHADOWS = [[9, 0.16], [5, 0.26]];
const RACE_OBSTACLE_CORNERS = [
  { vertical: 'north', horizontal: 'west', dx: -1, dy: -1 },
  { vertical: 'north', horizontal: 'east', dx: 1, dy: -1 },
  { vertical: 'south', horizontal: 'east', dx: 1, dy: 1 },
  { vertical: 'south', horizontal: 'west', dx: -1, dy: 1 },
];
const BARRIER_SLOPE = 10, BARRIER_BAND = 8, BARRIER_CORNER_RADIUS = 6;
const BARRIER_WHITE = '#d9dad6', BARRIER_RED = '#b93a2e', BARRIER_CONCRETE = '#9b9d9e';
const BARRIER_FACE_TONES = {
  north: { foot: 'rgba(0,0,0,.05)', steep: 'rgba(0,0,0,.15)', ridge: 'rgba(255,255,255,.34)' },
  west: { foot: 'rgba(0,0,0,.10)', steep: 'rgba(0,0,0,.22)', ridge: 'rgba(255,255,255,.24)' },
  east: { foot: 'rgba(8,10,20,.34)', steep: 'rgba(8,10,20,.48)', ridge: 'rgba(8,10,20,.38)' },
  south: { foot: 'rgba(8,10,20,.42)', steep: 'rgba(8,10,20,.56)', ridge: 'rgba(8,10,20,.46)' },
};
const TYRES_PER_SIDE = 2, TYRE_BED_COLOR = '#101115', TYRE_BED_RADIUS = 9;
const TYRE_RUBBER = ['#5d616b', '#363941', '#1a1b20'];
const TYRE_PAINTS = [['#f4f3ee', '#cfcfca', '#7d7e7e'], ['#e2604f', '#b8372b', '#631b16']];

const isRaceBarrier = (tx, ty) => raceObstacleAt(tx, ty) === 'barrier';
function raceObstacleSides(tx, ty, isJoined) {
  return { north: isJoined(tx, ty - 1), east: isJoined(tx + 1, ty), south: isJoined(tx, ty + 1), west: isJoined(tx - 1, ty) };
}
function raceObstacleInView([tx, ty]) {
  const px = tx * T - camX, py = ty * T - camY;
  return px > -2 * T && py > -2 * T && px < vw + T && py < vh + T;
}
function drawRaceObstacleGround(px, py, tx, ty) {
  ctx.fillStyle = roadColorAt(tx, ty); ctx.fillRect(px, py, T, T);
  drawAsphaltGrain(px, py, tx, ty);
}
function drawRaceObstacles() {
  const raceMap = activeRaceMap();
  if (!raceMap) return;
  const visibleObstacles = raceMap.obstacles.filter(raceObstacleInView);
  if (!visibleObstacles.length) return;
  drawRaceObstacleShadows(visibleObstacles);
  for (const [tx, ty, kind] of visibleObstacles) {
    if (kind === 'tyres') drawRaceTyres(tx, ty);
    else drawRaceBarrier(tx, ty);
  }
  for (const [tx, ty, kind] of visibleObstacles) if (kind === 'barrier') drawBarrierCouplers(tx, ty);
}
function drawRaceObstacleShadows(obstacles) {
  for (const [length, alpha] of RACE_OBSTACLE_SHADOWS) {
    ctx.fillStyle = `rgba(8,11,20,${alpha})`; ctx.beginPath();
    for (const [tx, ty] of obstacles) tracePolygon(buildingShadowPolygon(tx * T - camX, ty * T - camY, T, T, length));
    ctx.fill();
  }
}
function traceObstacleTile(tx, ty, cornerRadius) {
  const near = raceObstacleSides(tx, ty, raceObstacleAt), px = tx * T - camX, py = ty * T - camY;
  const radii = RACE_OBSTACLE_CORNERS.map(({ vertical, horizontal, dx, dy }) =>
    near[vertical] || near[horizontal] || raceObstacleAt(tx + dx, ty + dy) ? 0 : cornerRadius);
  const points = [[px, py], [px + T, py], [px + T, py + T], [px, py + T]];
  ctx.beginPath(); ctx.moveTo(px + T / 2, py);
  for (const corner of [1, 2, 3, 0]) ctx.arcTo(...points[corner], ...points[(corner + 1) % 4], radii[corner]);
  ctx.closePath();
}

function drawRaceBarrier(tx, ty) {
  const px = tx * T - camX, py = ty * T - camY, rand = tileRandom(hash2(tx * 3 + 11, ty * 7 + 5));
  const joined = raceObstacleSides(tx, ty, isRaceBarrier);
  ctx.save();
  traceObstacleTile(tx, ty, BARRIER_CORNER_RADIUS);
  ctx.fillStyle = BARRIER_WHITE; ctx.fill(); ctx.clip();
  drawBarrierBands(px, py, barrierBandSides(tx, ty, joined));
  drawBarrierWear(px, py, rand);
  drawBarrierFaces(px, py, joined);
  drawBarrierJoints(px, py, joined);
  ctx.restore();
}
function barrierBandSides(tx, ty, joined) {
  const near = joined.north || joined.south || joined.east || joined.west ? joined : raceObstacleSides(tx, ty, raceObstacleAt);
  const alongColumn = near.north || near.south, alongRow = near.east || near.west;
  if (alongColumn && alongRow) return near;
  return { north: alongColumn, south: alongColumn, east: !alongColumn, west: !alongColumn };
}
function drawBarrierBands(px, py, whiteEnds) {
  const left = whiteEnds.west ? BARRIER_BAND : 0, right = whiteEnds.east ? BARRIER_BAND : 0;
  const top = whiteEnds.north ? BARRIER_BAND : 0, bottom = whiteEnds.south ? BARRIER_BAND : 0;
  ctx.fillStyle = BARRIER_RED; ctx.fillRect(px + left, py + top, T - left - right, T - top - bottom);
}
function drawBarrierWear(px, py, rand) {
  ctx.fillStyle = BARRIER_CONCRETE;
  for (let chip = 0; chip < 7; chip++) {
    ctx.globalAlpha = 0.35 + rand() * 0.5;
    ctx.beginPath();
    ctx.ellipse(px + rand() * T, py + rand() * T, 0.6 + rand() * 1.8, 0.5 + rand() * 0.9, rand() * TAU, 0, TAU);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
  ctx.strokeStyle = 'rgba(20,20,24,.30)'; ctx.lineWidth = 1.4; ctx.beginPath();
  for (let scuff = 0; scuff < 2; scuff++) {
    const x = px + 4 + rand() * (T - 14), y = py + 4 + rand() * (T - 14);
    ctx.moveTo(x, y); ctx.quadraticCurveTo(x + 5, y + rand() * 4, x + 6 + rand() * 5, y + rand() * 9);
  }
  ctx.stroke();
}
function drawBarrierFaces(px, py, joined) {
  const faces = barrierFacePolygons(px, py, joined);
  const slopes = { north: [px, py, 0, 1], south: [px, py + T, 0, -1], west: [px, py, 1, 0], east: [px + T, py, -1, 0] };
  for (const [side, polygons] of Object.entries(faces)) {
    if (!polygons.length) continue;
    const [x, y, inX, inY] = slopes[side], tone = BARRIER_FACE_TONES[side];
    const slope = ctx.createLinearGradient(x, y, x + inX * BARRIER_SLOPE, y + inY * BARRIER_SLOPE);
    for (const [stop, color] of [[0, tone.foot], [0.36, tone.foot], [0.44, tone.steep], [0.74, tone.steep], [0.84, tone.ridge], [1, tone.ridge]]) slope.addColorStop(stop, color);
    ctx.fillStyle = slope; ctx.beginPath(); polygons.forEach(tracePolygon); ctx.fill();
  }
}
function barrierFacePolygons(px, py, joined) {
  const near = BARRIER_SLOPE, far = T - BARRIER_SLOPE;
  const middles = {
    north: [[near, 0], [far, 0], [far, near], [near, near]], south: [[near, far], [far, far], [far, T], [near, T]],
    west: [[0, near], [near, near], [near, far], [0, far]], east: [[far, near], [T, near], [T, far], [far, far]],
  };
  const faces = { north: [], east: [], south: [], west: [] };
  const addFace = (side, points) => faces[side].push(points.map(([x, y]) => [px + x, py + y]));
  for (const side of Object.keys(middles)) if (!joined[side]) addFace(side, middles[side]);
  for (const { vertical, horizontal, dx, dy } of RACE_OBSTACLE_CORNERS) {
    const outerX = dx > 0 ? T : 0, outerY = dy > 0 ? T : 0, innerX = dx > 0 ? far : near, innerY = dy > 0 ? far : near;
    addFace(joined[vertical] ? horizontal : vertical, [[outerX, outerY], [innerX, outerY], [innerX, innerY]]);
    addFace(joined[horizontal] ? vertical : horizontal, [[outerX, outerY], [outerX, innerY], [innerX, innerY]]);
  }
  return faces;
}
function drawBarrierJoints(px, py, joined) {
  ctx.fillStyle = 'rgba(12,13,18,.62)';
  if (joined.north) ctx.fillRect(px, py, T, 1);
  if (joined.west) ctx.fillRect(px, py, 1, T);
  ctx.fillStyle = 'rgba(255,255,255,.35)';
  if (joined.north) ctx.fillRect(px + BARRIER_SLOPE, py + 1, T - 2 * BARRIER_SLOPE, 1);
  if (joined.west) ctx.fillRect(px + 1, py + BARRIER_SLOPE, 1, T - 2 * BARRIER_SLOPE);
}
function drawBarrierCouplers(tx, ty) {
  for (const side of [-1, 1]) {
    if (!isRaceBarrier(tx + side, ty + 1) || raceObstacleAt(tx + side, ty) || raceObstacleAt(tx, ty + 1)) continue;
    drawBarrierCoupler((tx + (side + 1) / 2) * T - camX, (ty + 1) * T - camY, side * Math.PI / 4);
  }
}
function drawBarrierCoupler(x, y, angle) {
  ctx.save();
  ctx.translate(x, y); ctx.rotate(angle);
  ctx.fillStyle = 'rgba(0,0,0,.4)'; roundRect(-11, -4, 23, 11, 4); ctx.fill();
  ctx.fillStyle = '#5c616b'; roundRect(-11, -5, 22, 10, 4); ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,.35)'; ctx.fillRect(-8, -4, 16, 1.4);
  ctx.fillStyle = '#23252b'; ctx.beginPath(); ctx.arc(-7, 0, 1.8, 0, TAU); ctx.arc(7, 0, 1.8, 0, TAU); ctx.fill();
  ctx.restore();
}

function drawRaceTyres(tx, ty) {
  const px = tx * T - camX, py = ty * T - camY, rand = tileRandom(hash2(tx * 7 + 3, ty * 5 + 17));
  const spacing = T / TYRES_PER_SIDE, slots = TYRES_PER_SIDE * TYRES_PER_SIDE, whiteSlot = Math.floor(rand() * slots);
  traceObstacleTile(tx, ty, TYRE_BED_RADIUS);
  ctx.fillStyle = TYRE_BED_COLOR; ctx.fill();
  for (let slot = 0; slot < slots; slot++) {
    const column = slot % TYRES_PER_SIDE, row = Math.floor(slot / TYRES_PER_SIDE);
    const paintRoll = rand();
    const colors = slot === whiteSlot ? TYRE_PAINTS[0] : paintRoll < 0.3 ? TYRE_PAINTS[1] : TYRE_RUBBER;
    drawStackedTyre(px + (column + 0.5) * spacing + rand() - 0.5, py + (row + 0.5) * spacing + rand() - 0.5, spacing / 2 + 0.2, colors);
  }
}
function drawStackedTyre(x, y, radius, [light, middle, dark]) {
  const ring = (size, from, to) => { ctx.beginPath(); ctx.arc(x, y, radius * size, from, to); };
  ctx.fillStyle = 'rgba(0,0,0,.5)'; ctx.beginPath(); ctx.arc(x + 1.4, y + 1.4, radius, 0, TAU); ctx.fill();
  ctx.fillStyle = TYRE_RUBBER[2]; ring(1, 0, TAU); ctx.fill();
  const sidewall = ctx.createRadialGradient(x - radius * 0.4, y - radius * 0.45, radius * 0.1, x, y, radius);
  sidewall.addColorStop(0, light); sidewall.addColorStop(0.55, middle); sidewall.addColorStop(1, dark);
  ctx.fillStyle = sidewall; ring(0.86, 0, TAU); ctx.fill();
  ctx.lineWidth = 0.7; ctx.strokeStyle = 'rgba(0,0,0,.42)'; ring(0.68, 0, TAU); ctx.stroke();
  ctx.lineWidth = 1; ctx.strokeStyle = 'rgba(255,255,255,.30)'; ring(0.84, Math.PI, Math.PI * 1.6); ctx.stroke();
  ctx.fillStyle = '#07080a'; ring(0.42, 0, TAU); ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,.22)'; ring(0.42, 0, Math.PI / 2); ctx.stroke();
}
