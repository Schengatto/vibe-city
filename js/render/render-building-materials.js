const SHADOW_LENGTH_PER_LIFT = 1.6;
const WINDOW_TONES = ['rgba(255,226,150,.80)', 'rgba(176,204,228,.55)', 'rgba(150,184,212,.45)', 'rgba(26,36,50,.75)'];
const WALL_LAYOUT = {
  house:     { floorHeight: 99, bay: 11, windowWidth: 4 },
  apartment: { floorHeight: 5, bay: 7, windowWidth: 3 },
  shop:      { floorHeight: 5, bay: 8, windowWidth: 4 },
  tower:     { floorHeight: 4, bay: 4, windowWidth: 3 },
  warehouse: null,
  workshop:  { floorHeight: 99, bay: 12, windowWidth: 8 },
  pagoda:    { floorHeight: 99, bay: 10, windowWidth: 4 },
  chinashop: { floorHeight: 5, bay: 8, windowWidth: 4 },
  hotel:     { floorHeight: 5, bay: 6, windowWidth: 3 },
  villa:     { floorHeight: 99, bay: 11, windowWidth: 4 },
};
function buildingRandom(seed) {
  return tileRandom(seed);
}
function rectsOverlap(a, b) {
  return a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
}
const MATERIAL_TILE = 64;
const materialPatterns = new Map();
registerCanvasCacheReset(() => materialPatterns.clear());
function transposedPainter(name) {
  return (tile, random) => {
    tile.setTransform(0, 1, 1, 0, 0, 0);
    MATERIAL_PAINTERS[name](tile, random);
  };
}
const MATERIAL_PAINTERS = {
  gravel(tile, random) {
    const tones = ['rgba(34,28,20,.16)', 'rgba(255,250,236,.12)', 'rgba(150,118,78,.13)'];
    const wrap = value => (value + MATERIAL_TILE) % MATERIAL_TILE;
    for (let k = 0; k < 700; k++) {
      tile.fillStyle = tones[Math.floor(random() * tones.length)];
      tile.fillRect(Math.floor(random() * MATERIAL_TILE), Math.floor(random() * MATERIAL_TILE), 1, 1);
    }
    for (let k = 0; k < 170; k++) {
      const centerX = Math.floor(random() * MATERIAL_TILE), centerY = Math.floor(random() * MATERIAL_TILE);
      tile.fillStyle = tones[Math.floor(random() * tones.length)];
      for (let pebble = 3 + Math.floor(random() * 4); pebble > 0; pebble--) {
        tile.fillRect(wrap(centerX + Math.floor(random() * 3) - 1), wrap(centerY + Math.floor(random() * 3) - 1), 1, 1);
      }
    }
    for (let k = 0; k < 36; k++) {
      const x = Math.floor(random() * (MATERIAL_TILE - 2)), y = Math.floor(random() * (MATERIAL_TILE - 2));
      tile.fillStyle = random() < 0.5 ? 'rgba(255,248,232,.14)' : 'rgba(60,48,32,.14)'; tile.fillRect(x, y, 2, 2);
      tile.fillStyle = 'rgba(255,255,255,.16)'; tile.fillRect(x, y, 1, 1);
      tile.fillStyle = 'rgba(0,0,0,.22)'; tile.fillRect(x + 1, y + 1, 1, 1);
    }
  },
  tar(tile, random) {
    tile.fillStyle = 'rgba(0,0,0,.10)';
    for (let k = 0; k < 600; k++) tile.fillRect(Math.floor(random() * MATERIAL_TILE), Math.floor(random() * MATERIAL_TILE), 1, 1);
    for (let k = 0; k < 3; k++) {
      const w = 6 + Math.floor(random() * 12), h = 4 + Math.floor(random() * 8);
      const x = Math.floor(random() * (MATERIAL_TILE - w)), y = Math.floor(random() * (MATERIAL_TILE - h));
      tile.fillStyle = 'rgba(0,0,0,.08)'; tile.fillRect(x, y, w, h);
      tile.fillStyle = 'rgba(255,255,255,.08)'; tile.fillRect(x, y, w, 1); tile.fillRect(x, y, 1, h);
    }
    for (let row = 0; row < MATERIAL_TILE; row += 16) {
      tile.fillStyle = 'rgba(255,255,255,.14)'; tile.fillRect(0, row, MATERIAL_TILE, 1);
      tile.fillStyle = 'rgba(0,0,0,.34)'; tile.fillRect(0, row + 15, MATERIAL_TILE, 1);
      tile.fillStyle = 'rgba(0,0,0,.24)'; tile.fillRect(Math.floor(random() * MATERIAL_TILE), row + 1, 1, 14);
    }
  },
  metal(tile, random) {
    for (let x = 0; x < MATERIAL_TILE; x += 4) {
      tile.fillStyle = 'rgba(255,255,255,.22)'; tile.fillRect(x, 0, 1, MATERIAL_TILE);
      tile.fillStyle = 'rgba(0,0,0,.30)'; tile.fillRect(x + 2, 0, 1, MATERIAL_TILE);
    }
    tile.fillStyle = 'rgba(0,0,0,.26)'; tile.fillRect(0, MATERIAL_TILE - 1, MATERIAL_TILE, 1);
    tile.fillStyle = 'rgba(0,0,0,.08)';
    for (let k = 0; k < 200; k++) tile.fillRect(Math.floor(random() * MATERIAL_TILE), Math.floor(random() * MATERIAL_TILE), 1, 2);
  },
  tilesH(tile) {
    for (let y = 0; y < MATERIAL_TILE; y += 4) {
      const offset = (y / 4) % 2 * 4;
      for (let x = offset - 8; x < MATERIAL_TILE; x += 8) {
        tile.fillStyle = 'rgba(0,0,0,.34)'; tile.fillRect(x, y, 1, 3);
        tile.fillStyle = 'rgba(255,255,255,.22)'; tile.fillRect(x + 1, y, 2, 3);
        tile.fillStyle = 'rgba(0,0,0,.16)'; tile.fillRect(x + 5, y, 2, 3);
      }
      tile.fillStyle = 'rgba(0,0,0,.36)'; tile.fillRect(0, y + 3, MATERIAL_TILE, 1);
    }
  },
  tilesV: transposedPainter('tilesH'),
  metalH: transposedPainter('metal'),
  brickV: transposedPainter('brick'),
  panelV: transposedPainter('panel'),
  brick(tile, random) {
    for (let y = 0; y < MATERIAL_TILE; y += 4) {
      const offset = (y / 4) % 2 * 4;
      for (let x = offset - 8; x < MATERIAL_TILE; x += 8) {
        tile.fillStyle = `rgba(0,0,0,${(random() * 0.18).toFixed(3)})`; tile.fillRect(x + 1, y, 7, 3);
        tile.fillStyle = 'rgba(255,255,255,.24)'; tile.fillRect(x, y, 1, 3);
      }
      tile.fillStyle = 'rgba(255,255,255,.24)'; tile.fillRect(0, y + 3, MATERIAL_TILE, 1);
    }
  },
  panel(tile, random) {
    for (let y = 0; y < MATERIAL_TILE; y += 8) for (let x = 0; x < MATERIAL_TILE; x += 16) {
      tile.fillStyle = random() < 0.5 ? `rgba(0,0,0,${(random() * 0.09).toFixed(3)})` : `rgba(255,255,255,${(random() * 0.08).toFixed(3)})`;
      tile.fillRect(x, y, 16, 8);
      tile.fillStyle = 'rgba(255,255,255,.16)'; tile.fillRect(x, y, 15, 1); tile.fillRect(x, y, 1, 7);
      tile.fillStyle = 'rgba(0,0,0,.30)'; tile.fillRect(x + 15, y, 1, 8); tile.fillRect(x, y + 7, 16, 1);
    }
    tile.fillStyle = 'rgba(0,0,0,.10)';
    for (let k = 0; k < 300; k++) tile.fillRect(Math.floor(random() * MATERIAL_TILE), Math.floor(random() * MATERIAL_TILE), 1, 1);
  },
};
function materialPattern(name) {
  if (!materialPatterns.has(name)) {
    const tile = document.createElement('canvas');
    tile.width = MATERIAL_TILE; tile.height = MATERIAL_TILE;
    const tileContext = tile.getContext('2d');
    MATERIAL_PAINTERS[name](tileContext, buildingRandom(hash2(name.length * 977, name.charCodeAt(0) * 131 + name.charCodeAt(name.length - 1))));
    materialPatterns.set(name, tileContext.createPattern(tile, 'repeat'));
  }
  return materialPatterns.get(name);
}
function drawRoofSurface(x, y, w, h, color, material) {
  if (w <= 0 || h <= 0) return;
  ctx.fillStyle = color; ctx.fillRect(x, y, w, h);
  ctx.fillStyle = materialPattern(material); ctx.fillRect(x, y, w, h);
  const random = buildingRandom(hash2(x + camX, y + camY));
  const stains = 3 + Math.floor(random() * 3);
  for (let k = 0; k < stains; k++) {
    const radius = 4 + random() * Math.min(w, h) * 0.2;
    const sx = x + random() * w, sy = y + random() * h;
    const left = Math.max(x, sx - radius), top = Math.max(y, sy - radius);
    const stain = ctx.createRadialGradient(sx, sy, 0, sx, sy, radius);
    stain.addColorStop(0, 'rgba(24,20,14,.12)'); stain.addColorStop(1, 'rgba(24,20,14,0)');
    ctx.fillStyle = stain; ctx.fillRect(left, top, Math.min(x + w, sx + radius) - left, Math.min(y + h, sy + radius) - top);
  }
  const light = ctx.createLinearGradient(x, y, x + w, y + h);
  light.addColorStop(0, 'rgba(255,255,255,.12)'); light.addColorStop(0.5, 'rgba(255,255,255,0)'); light.addColorStop(1, 'rgba(0,0,0,.12)');
  ctx.fillStyle = light; ctx.fillRect(x, y, w, h);
}
function planRoofProps(random, roof, pool, count, reserved, placedOnBuilding = []) {
  const placed = [];
  const typeCount = type => [...placedOnBuilding, ...placed].filter(prop => prop.type === type).length;
  for (let attempt = 0; attempt < count * 8 && placed.length < count; attempt++) {
    const kind = pool[Math.floor(random() * pool.length)];
    const w = kind.w[0] + Math.floor(random() * (kind.w[1] - kind.w[0] + 1));
    const h = kind.h[0] + Math.floor(random() * (kind.h[1] - kind.h[0] + 1));
    const slackX = roof.w - 8 - w, slackY = roof.h - 8 - h;
    if (slackX < 0 || slackY < 0) continue;
    if (kind.max && typeCount(kind.type) >= kind.max) continue;
    const prop = { type: kind.type, x: roof.x + 4 + Math.floor(random() * (slackX + 1)), y: roof.y + 4 + Math.floor(random() * (slackY + 1)), w, h, height: kind.height };
    const spaced = { x: prop.x - 2, y: prop.y - 2, w: w + 4, h: h + 4 };
    if (reserved.some(rect => rectsOverlap(rect, spaced)) || placed.some(other => rectsOverlap(other, spaced))) continue;
    placed.push(prop);
  }
  return placed;
}
function drawPropBox(x, y, w, h, height, color) {
  fillPolygon(buildingShadowPolygon(x, y, w, h, height * SHADOW_LENGTH_PER_LIFT), 'rgba(10,14,24,.30)');
  const depth = Math.max(1, Math.min(Math.round(height * 0.5), Math.floor(Math.min(w, h) / 3)));
  const topW = w - depth, topH = h - depth;
  fillPolygon([[x, y + topH], [x + topW, y + topH], [x + w, y + h], [x, y + h]], shade(color, -0.34));
  fillPolygon([[x + topW, y], [x + w, y], [x + w, y + h], [x + topW, y + topH]], shade(color, -0.52));
  ctx.fillStyle = color; ctx.fillRect(x, y, topW, topH);
  ctx.fillStyle = shade(color, 0.30); ctx.fillRect(x, y, topW, 1); ctx.fillRect(x, y, 1, topH);
  return { topW, topH, depth };
}
function drawRoundPropShadow(cx, cy, radius, length) {
  const offset = radius * Math.SQRT1_2;
  ctx.fillStyle = 'rgba(10,14,24,.30)'; ctx.beginPath();
  ctx.moveTo(cx - offset, cy + offset); ctx.lineTo(cx + offset, cy - offset);
  ctx.lineTo(cx + offset + length, cy - offset + length); ctx.lineTo(cx - offset + length, cy + offset + length); ctx.closePath();
  ctx.moveTo(cx + length + radius, cy + length); ctx.arc(cx + length, cy + length, radius, 0, TAU);
  ctx.fill();
}
