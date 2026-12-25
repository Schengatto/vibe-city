import { routeKeepClearPoints, routeLegs, tileAtColumnRow } from './race-map-city.mjs';
import { roadAcross, tileDistance } from './race-map-obstacles.mjs';

const CLUSTER_GAP_TILES = 4;

export const junctionCount = city => city.nodes.filter(node => node.edges.length >= 3).length;

function runLengthFrom(city, junction, firstEdge) {
  let node = junction, edgeIndex = firstEdge, length = 0;
  while (true) {
    const edge = city.edges[edgeIndex];
    length += edge.len;
    node = edge.a === node ? edge.b : edge.a;
    const roads = city.nodes[node].edges;
    if (roads.length !== 2) return length;
    edgeIndex = roads.find(road => road !== edgeIndex);
  }
}

export function medianStraightTiles(city) {
  const lengths = city.nodes
    .flatMap((node, index) => node.edges.length >= 3 ? node.edges.map(edge => runLengthFrom(city, index, edge)) : [])
    .sort((first, second) => first - second);
  return lengths[Math.floor((lengths.length - 1) / 2)] / city.tilePx;
}

export function obstacleClusters(obstacles) {
  const clusters = [];
  for (const [column, row] of obstacles) {
    const joins = cluster => cluster.some(([otherColumn, otherRow]) => Math.hypot(column - otherColumn, row - otherRow) <= CLUSTER_GAP_TILES);
    const cluster = clusters.find(joins);
    if (cluster) cluster.push([column, row]);
    else clusters.push([[column, row]]);
  }
  return clusters;
}

function legWithTile(city, track, [column, row]) {
  const centre = { x: (column + 0.5) * city.tilePx, y: (row + 0.5) * city.tilePx };
  for (const leg of routeLegs(city, track)) {
    const along = (centre.x - leg.from.x) * leg.dx + (centre.y - leg.from.y) * leg.dy;
    const aside = Math.abs((centre.x - leg.from.x) * leg.dy) + Math.abs((centre.y - leg.from.y) * leg.dx);
    if (along >= 0 && along <= leg.length && aside < 3 * city.tilePx) return { leg, along };
  }
  return null;
}

export function crossSection(city, track, tile, obstacles) {
  const place = legWithTile(city, track, tile);
  if (!place) return null;
  const blockedKeys = new Set(obstacles.map(([column, row]) => column + ':' + row));
  const street = roadAcross(city, place.leg, place.along);
  const isFree = ([column, row]) => tileAtColumnRow(city, column, row) === city.tileKinds.road && !blockedKeys.has(column + ':' + row);
  let widest = 0, run = 0;
  for (const across of street) {
    run = isFree(across) ? run + 1 : 0;
    widest = Math.max(widest, run);
  }
  return { roadTiles: street.length, blockedTiles: street.filter(across => !isFree(across)).length, freeLanePx: widest * city.tilePx, side: sideOfTile(city, place.leg, tile), at: place.leg.startsAt + place.along };
}

function sideOfTile(city, leg, [column, row]) {
  const across = ((row + 0.5) * city.tilePx - leg.from.y) * leg.dx - ((column + 0.5) * city.tilePx - leg.from.x) * leg.dy;
  return across > 0 ? 'right' : 'left';
}

export function nearestKeepClear(city, track, obstacles) {
  const distances = {};
  for (const [kind, points] of Object.entries(routeKeepClearPoints(city, track))) {
    distances[kind] = Math.min(...obstacles.flatMap(tile => points.map(point => tileDistance(city, tile, point))));
  }
  return distances;
}

export function raceMapFigures(defaultCity, city, track, obstacles) {
  const sections = obstacles.map(tile => crossSection(city, track, tile, obstacles));
  const clusters = obstacleClusters(obstacles);
  const before = junctionCount(defaultCity), after = junctionCount(city);
  return {
    junctionsBefore: before, junctionsAfter: after, junctionsRemoved: 1 - after / before,
    medianStraightTiles: medianStraightTiles(city),
    trackLength: track.length, checkpoints: track.checkpoints.length,
    routeJunctions: routeKeepClearPoints(city, track).junctions.length,
    clusters: clusters.length, clusterSpacing: track.length / clusters.length,
    clusterStarts: clusters.map(([tile]) => Math.round(crossSection(city, track, tile, obstacles).at)),
    clusterSides: clusters.map(([tile]) => crossSection(city, track, tile, obstacles).side),
    freeLaneMin: Math.min(...sections.map(section => section.freeLanePx)),
    blockedMax: Math.max(...sections.map(section => section.blockedTiles)),
    nearest: nearestKeepClear(city, track, obstacles),
  };
}
