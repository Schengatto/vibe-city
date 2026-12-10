const SP_CITY_DECK_KEYS = ['road', 'sidewalk', 'roadWear'];
let spCityDeckPalettes = null, spCityDeckPalettesMask = null;

const spCityDeckRegion = deck => ({ x: deck.x0 * T, y: (deck.y0 - 1) * T, w: (deck.x1 - deck.x0 + 1) * T, h: (deck.y1 - deck.y0 + 3) * T });

const spCityDeckAtTile = (tx, ty) => spCityBridgeDecks.find(deck => tx >= deck.x0 && tx <= deck.x1 && ty >= deck.y0 && ty <= deck.y1);

const spCityDeckAtPoint = (x, y) => spCityDeckAtTile(Math.floor(x / T), Math.floor(y / T));

function spCityParseColour(colour) {
  if (colour.startsWith('#')) return [1, 3, 5].map(start => parseInt(colour.slice(start, start + 2), 16)).concat(1);
  return colour.slice(colour.indexOf('(') + 1, -1).split(',').map(Number);
}

function spCityLerpColour(from, to, along) {
  const [red, green, blue, alpha] = from.map((channel, index) => channel + (to[index] - channel) * along);
  return `rgba(${Math.round(red)},${Math.round(green)},${Math.round(blue)},${+alpha.toFixed(3)})`;
}

function spCityDeckEndPalettes(deck) {
  const row = Math.floor((deck.y0 + deck.y1) / 2);
  return [deck.x0 - 1, deck.x1 + 1].map(tx => DISTRICT_PALETTE[districtOfTile(tx, row)]);
}

function spCityBuildDeckPalette(deck) {
  const ends = spCityDeckEndPalettes(deck), span = Math.max(1, deck.x1 - deck.x0);
  const [from, to] = ends.map(palette => SP_CITY_DECK_KEYS.map(key => spCityParseColour(palette[key])));
  const columnPalette = column => Object.fromEntries(SP_CITY_DECK_KEYS.map((key, index) => [key, spCityLerpColour(from[index], to[index], column / span)]));
  return { ends, columns: Array.from({ length: deck.x1 - deck.x0 + 1 }, (_, column) => columnPalette(column)) };
}

function spCityDeckPalettesOfMap() {
  if (spCityDeckPalettes && spCityDeckPalettesMask === spCityBridgeMask) return spCityDeckPalettes;
  spCityDeckPalettes = new Map(spCityBridgeDecks.map(deck => [deck, spCityBuildDeckPalette(deck)]));
  spCityDeckPalettesMask = spCityBridgeMask;
  return spCityDeckPalettes;
}

function spCityDeckTilePalette(tx, ty) {
  const deck = spCityDeckAtTile(tx, ty);
  return deck ? spCityDeckPalettesOfMap().get(deck).columns[tx - deck.x0] : null;
}

function clipOutSpCityDecks() {
  ctx.beginPath(); ctx.rect(0, 0, vw, vh);
  for (const deck of spCityBridgeDecks) {
    const region = spCityDeckRegion(deck);
    ctx.rect(region.x - camX, region.y - camY, region.w, region.h);
  }
  ctx.clip('evenodd');
}

const spCityDeckRegionInView = region => region.x + region.w > camX && region.x < camX + vw && region.y + region.h > camY && region.y < camY + vh;

function spCityDeckGradient(deck, ends, key) {
  const gradient = ctx.createLinearGradient((deck.x0 + 0.5) * T - camX, 0, (deck.x1 + 0.5) * T - camX, 0);
  gradient.addColorStop(0, ends[0][key]); gradient.addColorStop(1, ends[1][key]);
  return gradient;
}

const spCityDeckLayers = (deck, ends) => roadLayerStack(spCityDeckGradient(deck, ends, 'sidewalk'), spCityDeckGradient(deck, ends, 'road'), null);

function drawSpCityDeckRoads(visibleEdges) {
  for (const [deck, palette] of spCityDeckPalettesOfMap()) {
    const region = spCityDeckRegion(deck);
    if (!spCityDeckRegionInView(region)) continue;
    ctx.save(); ctx.beginPath(); ctx.rect(region.x - camX, region.y - camY, region.w, region.h); ctx.clip();
    strokeRoadLayers(visibleEdges, spCityDeckLayers(deck, palette.ends));
    ctx.restore();
  }
}
