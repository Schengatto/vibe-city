const SP_CITY_PORT_PROP_SPACING = 14;
const SP_CITY_PORT_PROP_DEPTH = 2;
const SP_CITY_PORT_APRON_DEPTH = 3;
const SP_CITY_PORT_SEA_DIRECTIONS = [[0, -1], [1, 0], [0, 1], [-1, 0]];

const spCityOnPortApron = (x, y) => spCityZoneAt(x, y) === PORT && spCitySeaDistanceAt(x, y) <= SP_CITY_PORT_APRON_DEPTH;

const spCityIsPortGreen = (x, y) => {
  const tile = grid[gi(x, y)];
  return (tile === GRASS || tile === TREE) && spCityLandmassAt(x, y) === SP_CITY_LANDMASS.west && spCityOnPortApron(x, y);
};

function spCityPortSeaDirection(x, y) {
  return SP_CITY_PORT_SEA_DIRECTIONS.find(([dx, dy]) => spCityLandmassAt(x + dx, y + dy) === 0) || null;
}

function spCityBakeQuayApron() {
  for (let y = 1; y < MAP_H - 1; y++) for (let x = 1; x < MAP_W - 1; x++) {
    if (spCityIsPortGreen(x, y)) grid[gi(x, y)] = QUAY;
  }
}

function spCityPortFootprint(x, y, sea, width) {
  const lateral = [Math.abs(sea[1]), Math.abs(sea[0])];
  const tiles = [];
  for (let along = 0; along < width; along++) for (let depth = 0; depth < SP_CITY_PORT_PROP_DEPTH; depth++) {
    tiles.push({ x: x + lateral[0] * along - sea[0] * depth, y: y + lateral[1] * along - sea[1] * depth, depth });
  }
  return tiles;
}

function spCityPortFootprintFits(tiles, sea) {
  return tiles.every(({ x, y, depth }) => {
    if (depth > 0) return grid[gi(x, y)] === QUAY && spCityZoneAt(x, y) === PORT;
    const direction = spCityPortSeaDirection(x, y);
    return grid[gi(x, y)] === QUAY && direction !== null && direction[0] === sea[0] && direction[1] === sea[1];
  });
}

const spCityPortSiteIsFree = (x, y, anchors) =>
  anchors.every(anchor => Math.max(Math.abs(anchor.x - x), Math.abs(anchor.y - y)) >= SP_CITY_PORT_PROP_SPACING);

function spCityPlacePortProp(x, y, anchors) {
  const sea = spCityPortSeaDirection(x, y);
  if (!sea) return;
  const kind = portProps.length % 2 === 0 ? 'crane' : 'containers';
  const tiles = spCityPortFootprint(x, y, sea, kind === 'crane' ? 2 : 3);
  if (!spCityPortFootprintFits(tiles, sea)) return;
  for (const tile of tiles) grid[gi(tile.x, tile.y)] = PROP;
  const xs = tiles.map(tile => tile.x), ys = tiles.map(tile => tile.y);
  portProps.push({ kind, x0: Math.min(...xs), y0: Math.min(...ys), x1: Math.max(...xs), y1: Math.max(...ys), sea });
  anchors.push({ x, y });
}

function spCityBakePortProps() {
  const anchors = [];
  for (let y = 1; y < MAP_H - 1; y++) for (let x = 1; x < MAP_W - 1; x++) {
    if (grid[gi(x, y)] !== QUAY || !spCityPortSiteIsFree(x, y, anchors)) continue;
    spCityPlacePortProp(x, y, anchors);
  }
}

function spCityBakePortCoast() {
  spCityBakeQuayApron();
  spCityBakePortProps();
}
