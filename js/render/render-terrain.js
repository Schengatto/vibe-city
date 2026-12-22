const FLOWER_COLS = ['#f2ecf6', '#ffd23a', '#e86a8a', '#b48cf0'];
const BROADLEAF_PALETTES = [['#24562a', '#367a36', '#5c9e48'], ['#2a6130', '#3f893c', '#6dab52'], ['#33592a', '#4f7f34', '#86a84c']];
const BLOSSOM_PALETTES = [['#9c4a68', '#cf7898', '#f2bcd0'], ['#8f8a9c', '#d6d0e0', '#f7f3fb']];
const CONIFER_PALETTE = ['#173f27', '#245e36', '#3f8250'];
const WATER_SIDES = [[0, -1], [0, 1], [-1, 0], [1, 0]];
const SOFT_SHORES = [GRASS, TREE, COURT, SAND, QUAY];

function tileRandom(seed) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let mixed = Math.imul(state ^ (state >>> 15), 1 | state);
    mixed ^= mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed);
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296;
  };
}
function smoothNoise(x, y) {
  const ix = Math.floor(x), iy = Math.floor(y);
  const fx = x - ix, fy = y - iy;
  const sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy);
  const corner = (cornerX, cornerY) => ((hash2(cornerX + 7, cornerY + 3) >>> 16) & 255) / 255;
  const top = corner(ix, iy) + (corner(ix + 1, iy) - corner(ix, iy)) * sx;
  const bottom = corner(ix, iy + 1) + (corner(ix + 1, iy + 1) - corner(ix, iy + 1)) * sx;
  return top + (bottom - top) * sy;
}
function grassColor(tileX, tileY, [grassDark, grassLight] = DISTRICT_PALETTE[MIXED].grass) {
  const lushness = 0.7 * smoothNoise(tileX / 7, tileY / 7) + 0.3 * smoothNoise(tileX / 2.3 + 50, tileY / 2.3 + 50);
  const channel = i => Math.round(grassDark[i] + (grassLight[i] - grassDark[i]) * lushness);
  return `rgb(${channel(0)},${channel(1)},${channel(2)})`;
}
function drawGrassQuarters(px, py, x, y, districtGrass) {
  const half = T / 2;
  for (let quarter = 0; quarter < 4; quarter++) {
    const qx = quarter & 1, qy = quarter >> 1;
    ctx.fillStyle = grassColor(x + qx / 2, y + qy / 2, districtGrass);
    ctx.fillRect(px + qx * half, py + qy * half, half, half);
  }
}
function drawGrass(px, py, x, y, district = districtOfTile(x, y)) {
  if (!IS_ISLAND) drawGrassQuarters(px, py, x, y, DISTRICT_PALETTE[district].grass);
  const rand = tileRandom(hash2(x * 3 + 1, y * 5 + 2));
  for (let blade = 0; blade < 7; blade++) {
    ctx.fillStyle = blade % 3 ? 'rgba(20,60,20,.16)' : 'rgba(215,240,160,.12)';
    ctx.fillRect(px + rand() * (T - 2), py + rand() * (T - 2), 1 + rand(), 1 + rand());
  }
  if (rand() < 0.06) {
    ctx.fillStyle = FLOWER_COLS[Math.floor(rand() * FLOWER_COLS.length)];
    const fx = px + 6 + rand() * (T - 12), fy = py + 6 + rand() * (T - 12);
    for (let petal = 0; petal < 5; petal++) ctx.fillRect(fx + rand() * 8 - 4, fy + rand() * 8 - 4, 2, 2);
  }
}
function drawPavingSlabs(px, py, x, y) {
  const rand = tileRandom(hash2(x * 11 + 5, y * 17 + 3));
  const half = T / 2;
  for (let slab = 0; slab < 4; slab++) {
    const tint = rand() - 0.5;
    ctx.fillStyle = tint > 0 ? `rgba(255,255,255,${(tint * 0.10).toFixed(3)})` : `rgba(0,0,0,${(-tint * 0.10).toFixed(3)})`;
    ctx.fillRect(px + (slab & 1) * half, py + (slab >> 1) * half, half, half);
  }
  ctx.fillStyle = 'rgba(0,0,0,.12)';
  ctx.fillRect(px, py, T, 1); ctx.fillRect(px, py + half, T, 1); ctx.fillRect(px, py, 1, T); ctx.fillRect(px + half, py, 1, T);
  ctx.fillStyle = 'rgba(255,255,255,.07)';
  ctx.fillRect(px, py + 1, T, 1); ctx.fillRect(px, py + half + 1, T, 1); ctx.fillRect(px + 1, py, 1, T); ctx.fillRect(px + half + 1, py, 1, T);
  if (rand() < 0.08) {
    ctx.fillStyle = 'rgba(30,30,30,.10)'; ctx.beginPath();
    ctx.ellipse(px + 4 + rand() * (T - 8), py + 4 + rand() * (T - 8), 3 + rand() * 3, 2 + rand() * 2, rand() * TAU, 0, TAU);
    ctx.fill();
  }
}
function drawAsphaltGrain(px, py, x, y) {
  const rand = tileRandom(hash2(x * 5 + 3, y * 9 + 1));
  const roadWear = (IS_ISLAND && spCityDeckTilePalette(x, y)?.roadWear) || DISTRICT_PALETTE[roadTileDistrictAt(x, y)].roadWear;
  for (let speck = 0; speck < 10; speck++) {
    ctx.fillStyle = speck & 1 ? roadWear : 'rgba(0,0,0,.16)';
    ctx.fillRect(px + rand() * T, py + rand() * T, 1 + rand() * 1.5, 1);
  }
  if (rand() < 0.04) {
    let cx = px + rand() * T, cy = py + rand() * T;
    ctx.strokeStyle = 'rgba(10,10,12,.35)'; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(cx, cy);
    for (let segment = 0; segment < 4; segment++) { cx += rand() * 10 - 5; cy += rand() * 10 - 5; ctx.lineTo(cx, cy); }
    ctx.stroke();
  }
}
function edgeBand(px, py, dx, dy, thickness) {
  ctx.fillRect(dx > 0 ? px + T - thickness : px, dy > 0 ? py + T - thickness : py, dx ? thickness : T, dy ? thickness : T);
}
function fadeFromEdge(px, py, dx, dy, depth, color, alpha) {
  const sx = dx > 0 ? px + T : px, sy = dy > 0 ? py + T : py;
  const fade = ctx.createLinearGradient(sx, sy, sx - dx * depth, sy - dy * depth);
  fade.addColorStop(0, `rgba(${color},${alpha})`); fade.addColorStop(1, `rgba(${color},0)`);
  ctx.fillStyle = fade; ctx.fillRect(px, py, T, T);
}
function drawWaterTile(px, py, x, y) {
  const sea = IS_ISLAND && spCityIsSeaTile(x, y);
  if (!sea) { ctx.fillStyle = '#245a86'; ctx.fillRect(px, py, T, T); }
  const h = hash2(x, y);
  const tw = 0.55 + 0.45 * Math.sin(frame * 0.05 + (h & 15));
  ctx.fillStyle = `rgba(255,255,255,${0.05 + 0.08 * tw})`;
  ctx.fillRect(px + (h & 15), py + 5 + ((h >> 4) & 7), 6, 2);
  ctx.fillRect(px + ((h >> 8) & 15), py + 19 + ((h >> 12) & 5), 5, 2);
  if (sea) return;
  for (const [dx, dy] of WATER_SIDES) {
    const neighbour = tileAt(x + dx, y + dy);
    if (neighbour === WATER || x + dx < 0 || y + dy < 0 || x + dx >= MAP_W || y + dy >= MAP_H) continue;
    fadeFromEdge(px, py, dx, dy, 14, '120,190,200', 0.5);
    if (dx < 0 || dy < 0) fadeFromEdge(px, py, dx, dy, 7, '0,0,0', 0.3);
    if (SOFT_SHORES.includes(neighbour)) {
      ctx.fillStyle = 'rgba(230,245,250,.45)'; edgeBand(px, py, dx, dy, 1.5);
    } else {
      ctx.fillStyle = '#b4b9c0'; edgeBand(px, py, dx, dy, 3);
      ctx.fillStyle = 'rgba(255,255,255,.35)'; edgeBand(px, py, dx, dy, 1);
    }
  }
}
function drawSandTile(px, py, x, y) {
  if (IS_ISLAND) return drawSpCitySandTile(px, py, x, y);
  ctx.fillStyle = '#d9c48e'; ctx.fillRect(px, py, T, T);
  const h = hash2(x, y);
  ctx.fillStyle = 'rgba(120,90,40,.14)'; ctx.fillRect(px + (h & 15), py + ((h >> 4) & 15), 3, 2);
  ctx.fillStyle = 'rgba(255,255,255,.18)'; ctx.fillRect(px + ((h >> 8) & 15), py + ((h >> 12) & 15), 2, 2);
  if (h % 7 === 0) { ctx.fillStyle = '#e9dcc0'; ctx.fillRect(px + ((h >> 5) & 15) + 4, py + ((h >> 9) & 15) + 4, 3, 2); }
}
function drawQuayTile(px, py, x, y) {
  ctx.fillStyle = '#a39d90'; ctx.fillRect(px, py, T, T);
  ctx.fillStyle = 'rgba(0,0,0,.10)'; ctx.fillRect(px, py + T / 2, T, 1); ctx.fillRect(px + T / 2, py, 1, T);
  if (hash2(x, y) % 5 === 0) { ctx.fillStyle = 'rgba(255,255,255,.10)'; ctx.fillRect(px + 4, py + 4, 9, 3); }
  if (IS_ISLAND) return;
  for (const [dx, dy] of WATER_SIDES) {
    if (tileAt(x + dx, y + dy) !== WATER) continue;
    ctx.fillStyle = '#6d6a63'; edgeBand(px, py, dx, dy, 3);
    ctx.fillStyle = 'rgba(255,255,255,.22)'; edgeBand(px - dx, py - dy, dx, dy, 1);
  }
}
