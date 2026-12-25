import { routeLegs, routeKeepClearPoints, tileAtColumnRow } from './race-map-city.mjs';

export const KEEP_CLEAR_PX = 300;
const RAIL_CLEAR_PX = 128;
const CLUSTER_SPACING_PX = 520;
const ROAD_TILES_MIN = 4, ROAD_TILES_MAX = 5;
const CLUSTER_SHAPES = [
  [[0, 'outer', 'tyres'], [0, 'inner', 'barrier'], [1, 'inner', 'barrier'], [2, 'inner', 'barrier']],
  [[0, 'inner', 'tyres'], [0, 'outer', 'tyres'], [1, 'inner', 'tyres'], [1, 'outer', 'tyres']],
  [[0, 'outer', 'barrier'], [1, 'inner', 'barrier'], [2, 'inner', 'barrier']],
  [[0, 'inner', 'barrier'], [0, 'outer', 'barrier'], [1, 'inner', 'tyres']],
  [[0, 'outer', 'tyres'], [1, 'inner', 'barrier'], [1, 'outer', 'barrier']],
];

export function tileDistance(city, [column, row], point) {
  const { tilePx } = city;
  const outside = (value, low) => Math.max(low - value, 0, value - low - tilePx);
  return Math.hypot(outside(point.x, column * tilePx), outside(point.y, row * tilePx));
}

export function roadAcross(city, leg, along) {
  const { tilePx } = city, horizontal = leg.dx !== 0;
  const lineTile = Math.floor((horizontal ? leg.from.x + leg.dx * along : leg.from.y + leg.dy * along) / tilePx);
  const axisTile = Math.floor((horizontal ? leg.from.y : leg.from.x) / tilePx);
  const tileOf = across => horizontal ? [lineTile, across] : [across, lineTile];
  const isStreet = across => Object.values(city.tileKinds).includes(tileAtColumnRow(city, ...tileOf(across)));
  let first = axisTile, last = axisTile;
  while (isStreet(first - 1)) first--;
  while (isStreet(last + 1)) last++;
  return Array.from({ length: last - first + 1 }, (_, step) => tileOf(first + step));
}

function blockedTiles(tilesAcross, leg, side) {
  const highIsRight = leg.dx > 0 || leg.dy < 0;
  const firstFree = tilesAcross.length - ROAD_TILES_MIN;
  return (side === 'right') === highIsRight
    ? { inner: tilesAcross[2], outer: tilesAcross[3] }
    : { inner: tilesAcross[firstFree + 1], outer: tilesAcross[firstFree] };
}

function clusterAt(city, leg, along, side, shape) {
  const tiles = [];
  for (const [step, depth, kind] of shape) {
    const tilesAcross = roadAcross(city, leg, along + step * city.tilePx);
    if (tilesAcross.length < ROAD_TILES_MIN || tilesAcross.length > ROAD_TILES_MAX) return null;
    tiles.push([...blockedTiles(tilesAcross, leg, side)[depth], kind]);
  }
  return tiles;
}

function clusterIsClear(city, cluster, keepClear) {
  return cluster.every(tile => tileAtColumnRow(city, tile[0], tile[1]) === city.tileKinds.road
    && keepClear.every(point => tileDistance(city, tile, point) >= KEEP_CLEAR_PX)
    && city.railCrossings.every(crossing => tileDistance(city, tile, crossing) >= RAIL_CLEAR_PX));
}

export function placeRaceObstacles(city, track) {
  const keepClear = Object.values(routeKeepClearPoints(city, track)).flat();
  const clusters = [];
  let nextAt = 0;
  const placeOn = (leg, along) => {
    if (leg.startsAt + along < nextAt) return;
    const side = clusters.length % 2 ? 'left' : 'right';
    const cluster = clusterAt(city, leg, along, side, CLUSTER_SHAPES[clusters.length % CLUSTER_SHAPES.length]);
    if (!cluster || !clusterIsClear(city, cluster, keepClear)) return;
    clusters.push(cluster);
    nextAt = leg.startsAt + along + CLUSTER_SPACING_PX;
  };
  for (const leg of routeLegs(city, track)) {
    for (let along = KEEP_CLEAR_PX; along < leg.length + city.tilePx; along += city.tilePx) placeOn(leg, along);
  }
  return clusters.flat();
}
