const PORT_STRIP = 5;
const portProps = [];
function bakePortEdge() {
  if (portSide < 0) return;
  const len = portSide % 2 ? MAP_H : MAP_W, harbourLen = Math.round(0.4 * len);
  const harbourStart = portHarbourFirst ? 0 : len - harbourLen, harbourEnd = harbourStart + harbourLen;
  const tileOf = (s, d) => [[s, d], [MAP_W - 1 - d, s], [s, MAP_H - 1 - d], [d, s]][portSide];
  const sea = [[0, -1], [1, 0], [0, 1], [-1, 0]][portSide];
  for (let s = 0; s < len; s++) for (let d = 0; d < PORT_STRIP; d++) {
    const [x, y] = tileOf(s, d);
    grid[gi(x, y)] = d <= 2 ? WATER : d === 4 || (s >= harbourStart && s < harbourEnd) ? QUAY : SAND;
  }
  for (let s = Math.max(6, harbourStart); s <= Math.min(len - 8, harbourEnd - 1); s++) {
    const i = s - harbourStart, width = i % 14 === 4 ? 2 : i % 14 === 9 ? 3 : 0;
    if (!width || s + width > harbourEnd) continue;
    for (let k = 0; k < width; k++) for (let d = 3; d <= 4; d++) { const [x, y] = tileOf(s + k, d); grid[gi(x, y)] = PROP; }
    const [ax, ay] = tileOf(s, 3), [bx, by] = tileOf(s + width - 1, 4);
    portProps.push({ kind: width === 2 ? 'crane' : 'containers', x0: Math.min(ax, bx), y0: Math.min(ay, by), x1: Math.max(ax, bx), y1: Math.max(ay, by), sea });
  }
}
function genCity() { buildGraph(); pickDistricts(); applyArenaBlocks(); settleDistrictBorders(); bakeRoads(); bakeSidewalksAndBlocks(); bakeRailCorridor(); bakeArmyIsland(); bakePortEdge(); carveAlleys(); }
if (IS_ISLAND) genSpCity(); else genCity();
if (!IS_ISLAND && activeRaceMap()) stampRaceObstacles(activeRaceMap());

const tileAt = (tx, ty) => (tx < 0 || ty < 0 || tx >= MAP_W || ty >= MAP_H) ? BUILDING : grid[gi(tx, ty)];
const solidTile = (tx, ty) => { const t = tileAt(tx, ty); return t === BUILDING || t === TREE || t === WATER || t === PROP; };

function pickChinaGate() {
  const mapCentre = { x: WORLD_W / 2, y: WORLD_H / 2 };
  const distanceToCentre = point => dhypot(point.x - mapCentre.x, point.y - mapCentre.y);
  const tileOfPoint = point => tileAt(Math.floor(point.x / T), Math.floor(point.y / T));
  const inChinatown = node => districtAt(Math.floor(node.x / T / PERIOD), Math.floor(node.y / T / PERIOD)) === CHINATOWN;
  const findPillar = (centre, direction) => {
    for (let step = 1; step <= 24; step++) {
      const point = { x: centre.x + direction.x * step * T / 4, y: centre.y + direction.y * step * T / 4 };
      if (tileOfPoint(point) !== SIDEWALK) continue;
      const further = { x: point.x + direction.x * T / 4, y: point.y + direction.y * T / 4 };
      return tileOfPoint(further) === SIDEWALK ? further : point;
    }
    return null;
  };
  const junctions = nodes.filter(node => node.live && node.edges.length >= 3 && inChinatown(node))
    .sort((a, b) => distanceToCentre(a) - distanceToCentre(b));
  for (const junction of junctions) {
    const otherEnds = junction.edges.map(index => edges[index]).map(edge => nodes[nodes[edge.a] === junction ? edge.b : edge.a]);
    const towardsCentre = otherEnds.reduce((best, end) => distanceToCentre(end) < distanceToCentre(best) ? end : best);
    const length = dhypot(towardsCentre.x - junction.x, towardsCentre.y - junction.y);
    const direction = { x: (towardsCentre.x - junction.x) / length, y: (towardsCentre.y - junction.y) / length };
    const centre = { x: junction.x + direction.x * 4.5 * T, y: junction.y + direction.y * 4.5 * T };
    if (tileOfPoint(centre) !== ROAD) continue;
    const left = findPillar(centre, { x: direction.y, y: -direction.x });
    const right = findPillar(centre, { x: -direction.y, y: direction.x });
    if (left && right) return { x: centre.x, y: centre.y, angle: datan2(direction.y, direction.x), left, right };
  }
  return null;
}
const chinaGate = pickChinaGate();
