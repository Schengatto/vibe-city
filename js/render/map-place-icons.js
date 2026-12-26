const MAP_ICON_VIEWBOX = 24;
const MAP_ICON_LIGHT_INK = '#ffffff';
const MAP_ICON_DARK_INK = '#14161c';
const MAP_ICON_MIN_SIZE = 15;
const MAP_ICON_MAX_SIZE = 26;
const MAP_ICON_SIZE_PER_MAP_PIXEL = 0.032;
const MAP_ICON_GLYPH_SHARE = 0.66;
const MAP_ICON_SPACING = 1.12;
const MAP_ICON_SPREAD_PASSES = 40;

const MAP_PLACES = {
  police: {
    labelKey: 'map.police', color: '#4a6fd2', ink: MAP_ICON_LIGHT_INK,
    glyph: 'M12 1.500l8.500 3v6.500c0 5.200-3.600 9.300-8.500 11.500-4.900-2.200-8.500-6.300-8.500-11.500V4.500z M12 6.500l1.500 3.400 3.700.4-2.800 2.500.8 3.600L12 14.500l-3.200 1.900.8-3.600-2.800-2.500 3.700-.4z',
  },
  hospital: {
    labelKey: 'map.hospital', color: '#e84a4a', ink: MAP_ICON_LIGHT_INK,
    glyph: 'M8.500 2.500h7v6h6v7h-6v6h-7v-6h-6v-7h6z',
  },
  fire: {
    labelKey: 'map.fire', color: '#e07a2a', ink: MAP_ICON_DARK_INK,
    glyph: 'M12.500 1c.8 4.500 7 6.800 7 13.500a7.500 7.500 0 0 1-15 0c0-3.300 1.700-5.300 3-7.200.4 1.700 1 2.600 2.200 3.200C9.400 7 10.300 3.700 12.500 1z M12 20.500a3 3 0 0 0 3-3c0-2-2-2.800-3-5-1 2.200-3 3-3 5a3 3 0 0 0 3 3z',
  },
  bank: {
    labelKey: 'map.bank', color: '#e0c04a', ink: MAP_ICON_DARK_INK,
    glyph: 'M12 2l10 5.500V10H2V7.500z M4 11.500h3.500v6H4z M10.250 11.500h3.500v6h-3.500z M16.500 11.500H20v6h-3.500z M2 19h20v3H2z',
  },
  market: {
    labelKey: 'map.market', color: '#3ab0a0', ink: MAP_ICON_DARK_INK,
    glyph: 'M1 2.500h4.300L6.300 6H22.500l-2.700 9.500H7.300L3.800 5H1z M9 17a2.300 2.300 0 1 0 0 4.600 2.300 2.300 0 0 0 0-4.600z M18 17a2.300 2.300 0 1 0 0 4.600 2.300 2.300 0 0 0 0-4.600z',
  },
  pizzeria: {
    labelKey: 'map.pizzeria', color: '#ff8a3a', badge: '#fff1cf', ink: '#b3261e',
    glyph: 'M2 6c6-5 14-5 20 0l-1.400 2.300c-5.200-4-12-4-17.200 0z M4.300 9.800c4.700-3.400 10.700-3.400 15.400 0L12 23z M9.500 10.500a1.700 1.700 0 1 0 0 3.400 1.700 1.700 0 0 0 0-3.400z M13.700 13.800a1.600 1.600 0 1 0 0 3.200 1.600 1.600 0 0 0 0-3.200z',
  },
  gunshop: {
    labelKey: 'map.gunshop', color: '#c04ad2', ink: MAP_ICON_LIGHT_INK,
    glyph: 'M1.500 5H22v6h-9.500l-1.200 3.800H8.800L7.300 21H1.800l2.700-10h-3z',
  },
  army: {
    labelKey: 'map.army', color: '#6a8a3a', ink: MAP_ICON_LIGHT_INK,
    glyph: 'M12 2l9 6.500V13l-9-6.500L3 13V8.500z M12 10.500l9 6.500v4.500L12 15l-9 6.500V17z',
  },
  mechanic: {
    labelKey: 'map.mechanic', color: '#c8d23a', ink: MAP_ICON_DARK_INK,
    glyph: 'M22 7a6 6 0 0 1-8 5.700l-7.200 7.500a2.800 2.800 0 0 1-4-4L10.300 9A6 6 0 0 1 17.500 2l-3.300 3.500.6 3.500 3.500.6z',
  },
};

const mapPlaceBadge = type => MAP_PLACES[type].badge ?? MAP_PLACES[type].color;

const mapIconGlyphPaths = new Map();
function mapIconGlyphPath(type) {
  if (!mapIconGlyphPaths.has(type)) mapIconGlyphPaths.set(type, new Path2D(MAP_PLACES[type].glyph));
  return mapIconGlyphPaths.get(type);
}

function mapIconSize(mapPixels, pixelRatio) {
  const scaled = mapPixels * MAP_ICON_SIZE_PER_MAP_PIXEL;
  return Math.min(MAP_ICON_MAX_SIZE * pixelRatio, Math.max(MAP_ICON_MIN_SIZE * pixelRatio, scaled));
}

function drawMapPlaceIcon(g, type, x, y, size) {
  const place = MAP_PLACES[type];
  g.save();
  g.translate(x, y);
  g.beginPath();
  g.arc(0, 0, size / 2, 0, TAU);
  g.fillStyle = mapPlaceBadge(type);
  g.fill();
  g.strokeStyle = MAP_ICON_DARK_INK;
  g.lineWidth = size * 0.09;
  g.stroke();
  const glyphScale = size * MAP_ICON_GLYPH_SHARE / MAP_ICON_VIEWBOX;
  g.scale(glyphScale, glyphScale);
  g.translate(-MAP_ICON_VIEWBOX / 2, -MAP_ICON_VIEWBOX / 2);
  g.fillStyle = place.ink;
  g.fill(mapIconGlyphPath(type), 'evenodd');
  g.restore();
}

function pushIconsApart(first, second, minDistance) {
  const dx = second.x - first.x, dy = second.y - first.y;
  const distance = Math.hypot(dx, dy);
  if (distance >= minDistance) return false;
  const push = (minDistance - distance) / 2;
  const unitX = distance ? dx / distance : 1, unitY = distance ? dy / distance : 0;
  first.x -= unitX * push; first.y -= unitY * push;
  second.x += unitX * push; second.y += unitY * push;
  return true;
}

function spreadMapIcons(icons, minDistance) {
  for (let pass = 0; pass < MAP_ICON_SPREAD_PASSES; pass++) {
    let moved = false;
    icons.forEach((first, index) => {
      for (const second of icons.slice(index + 1)) moved = pushIconsApart(first, second, minDistance) || moved;
    });
    if (!moved) return;
  }
}

function drawMapPlaceIcons(g, places, view) {
  const size = mapIconSize(view.mapPixels, view.pixelRatio);
  const icons = places.filter(place => MAP_PLACES[place.type]).map(place => ({
    type: place.type,
    x: view.offsetX + (place.x0 + place.x1 + 1) / 2 * view.tilePixels,
    y: view.offsetY + (place.y0 + place.y1 + 1) / 2 * view.tilePixels,
  }));
  spreadMapIcons(icons, size * MAP_ICON_SPACING);
  for (const icon of icons) drawMapPlaceIcon(g, icon.type, icon.x, icon.y, size);
}
