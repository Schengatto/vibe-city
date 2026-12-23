const treeOnSpCityLawn = (x, y) => IS_ISLAND && (spCityLandmassAt(x, y) === SP_CITY_LANDMASS.golf || spCityVillaLotGrid[gi(x, y)] > 0);
function treeInPlanter(x, y) {
  if (treeOnSpCityLawn(x, y)) return false;
  const bx = Math.floor(x / PERIOD), by = Math.floor(y / PERIOD), cat = blockCat(bx, by);
  return x < CITY_W && (cat === PLAZA_CAT || (cat === BUILD_CAT && blockKind(bx, by) === OFF_KIND));
}
function planterPavingFillAt(x, y, district = districtOfTile(x, y)) {
  const isPlaza = blockCat(Math.floor(x / PERIOD), Math.floor(y / PERIOD)) === PLAZA_CAT;
  return isPlaza ? districtColorAt(x, y, 'sidewalk') : districtCourtFillAt('#7e838c', district, x, y);
}
function drawPlanter(px, py, x, y, district = districtOfTile(x, y)) {
  const cat = blockCat(Math.floor(x / PERIOD), Math.floor(y / PERIOD));
  if (cat === PARK_CAT) drawGrass(px, py, x, y, district);
  else {
    ctx.fillStyle = planterPavingFillAt(x, y, district); ctx.fillRect(px, py, T, T);
    drawPavingSlabs(px, py, x, y);
  }
  ctx.fillStyle = 'rgba(0,0,0,.25)'; ctx.fillRect(px + 6, py + 6, T - 8, T - 8);
  ctx.fillStyle = '#868b93'; ctx.fillRect(px + 4, py + 4, T - 8, T - 8);
  ctx.fillStyle = '#aeb3ba'; ctx.fillRect(px + 4, py + 4, T - 8, 2); ctx.fillRect(px + 4, py + 4, 2, T - 8);
  ctx.fillStyle = '#4b3a2a'; ctx.fillRect(px + 7, py + 7, T - 14, T - 14);
}
function drawTreeShadow(cx, cy, radius) {
  ctx.fillStyle = 'rgba(12,28,14,.16)';
  ctx.beginPath(); ctx.arc(cx + radius * 0.45, cy + radius * 0.55, radius * 1.08, 0, TAU); ctx.fill();
  ctx.beginPath(); ctx.arc(cx + radius * 0.55, cy + radius * 0.65, radius * 0.85, 0, TAU); ctx.fill();
}
function canopyLobes(rand) {
  const count = 6 + Math.floor(rand() * 3), turn = rand() * TAU;
  return Array.from({ length: count }, (_, i) => {
    const angle = turn + i / count * TAU, reach = 0.36 + rand() * 0.12;
    return { dx: Math.cos(angle) * reach, dy: Math.sin(angle) * reach, r: 0.46 + rand() * 0.14 };
  });
}
function fillLobes(cx, cy, radius, lobes, color) {
  ctx.fillStyle = color; ctx.beginPath();
  ctx.moveTo(cx + radius * 0.62, cy); ctx.arc(cx, cy, radius * 0.62, 0, TAU);
  for (const lobe of lobes) {
    const lx = cx + lobe.dx * radius, ly = cy + lobe.dy * radius, lr = lobe.r * radius;
    ctx.moveTo(lx + lr, ly); ctx.arc(lx, ly, lr, 0, TAU);
  }
  ctx.fill();
}
function drawBroadleaf(cx, cy, radius, palette, rand) {
  const lobes = canopyLobes(rand);
  drawTreeShadow(cx, cy, radius);
  fillLobes(cx, cy, radius, lobes, palette[0]);
  fillLobes(cx - radius * 0.12, cy - radius * 0.14, radius * 0.8, lobes, palette[1]);
  ctx.fillStyle = palette[2];
  for (let k = 0; k < 3; k++) {
    const angle = Math.PI * 1.25 + (rand() - 0.5) * 1.6, reach = radius * (0.2 + rand() * 0.3);
    ctx.beginPath(); ctx.arc(cx - radius * 0.1 + Math.cos(angle) * reach, cy - radius * 0.1 + Math.sin(angle) * reach, radius * (0.16 + rand() * 0.1), 0, TAU); ctx.fill();
  }
  ctx.fillStyle = 'rgba(0,0,0,.14)';
  for (let k = 0; k < 4; k++) {
    const angle = rand() * TAU, reach = radius * rand() * 0.6;
    ctx.beginPath(); ctx.arc(cx + Math.cos(angle) * reach + radius * 0.1, cy + Math.sin(angle) * reach + radius * 0.1, 1 + rand() * 0.8, 0, TAU); ctx.fill();
  }
}
function drawConifer(cx, cy, radius, rand) {
  const points = 12, turn = rand() * TAU;
  const star = (scale, shift) => Array.from({ length: points * 2 }, (_, i) => {
    const angle = turn + i / (points * 2) * TAU, reach = radius * scale * (i % 2 ? 0.78 : 1);
    return [cx - shift + Math.cos(angle) * reach, cy - shift + Math.sin(angle) * reach];
  });
  drawTreeShadow(cx, cy, radius * 0.9);
  fillPolygon(star(1, 0), CONIFER_PALETTE[0]);
  fillPolygon(star(0.72, radius * 0.1), CONIFER_PALETTE[1]);
  fillPolygon(star(0.4, radius * 0.16), CONIFER_PALETTE[2]);
}
function drawTreeOnTile(x, y) {
  const rand = tileRandom(hash2(x * 7 + 1, y * 13 + 4)), district = districtOfTile(x, y);
  const px = Math.floor(x * T - camX), py = Math.floor(y * T - camY);
  if (district === DOWNTOWN || treeInPlanter(x, y)) { drawBroadleaf(px + T / 2, py + T / 2, 12, BROADLEAF_PALETTES[1], rand); return; }
  const cx = px + T / 2 + (rand() - 0.5) * 6, cy = py + T / 2 + (rand() - 0.5) * 6;
  const species = rand();
  if (district === CHINATOWN) drawBroadleaf(cx, cy, 10 + rand() * 3, BLOSSOM_PALETTES[0], rand);
  else if (species < 0.2 && district !== RESIDENTIAL) drawConifer(cx, cy, 10 + rand() * 3, rand);
  else if (species < (district === RESIDENTIAL ? 0.35 : 0.28)) drawBroadleaf(cx, cy, 9 + rand() * 3, BLOSSOM_PALETTES[Math.floor(rand() * BLOSSOM_PALETTES.length)], rand);
  else drawBroadleaf(cx, cy, 11 + rand() * 5, BROADLEAF_PALETTES[Math.floor(rand() * BROADLEAF_PALETTES.length)], rand);
}
function drawTrees(x0, y0, x1, y1) {
  for (let y = Math.max(0, y0 - 1); y <= Math.min(MAP_H - 1, y1 + 1); y++)
    for (let x = Math.max(0, x0 - 1); x <= Math.min(MAP_W - 1, x1 + 1); x++)
      if (grid[gi(x, y)] === TREE) drawTreeOnTile(x, y);
}

function shade(hex, f) {
  const n = parseInt(hex.slice(1), 16);
  let r = (n >> 16) & 255, g = (n >> 8) & 255, b = n & 255;
  if (f >= 0) { r += (255 - r) * f; g += (255 - g) * f; b += (255 - b) * f; }
  else { r *= 1 + f; g *= 1 + f; b *= 1 + f; }
  return `rgb(${r | 0},${g | 0},${b | 0})`;
}
