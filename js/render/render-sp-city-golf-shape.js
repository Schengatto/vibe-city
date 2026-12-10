const SP_CITY_GOLF_CELL_CORNERS = [[0, 0], [1, 0], [1, 1], [0, 1]];
const SP_CITY_GOLF_CELL_EDGES = [[1, 0.5], [1.5, 1], [1, 1.5], [0.5, 1]];
const SP_CITY_GOLF_SMOOTHING_PASSES = 3;
const SP_CITY_GOLF_RELAX_WEIGHT = 0.3;
const SP_CITY_GOLF_RELAX_MIN_POINTS = 8;

function spCityGolfCellSegments(inside, i, j) {
  const flags = SP_CITY_GOLF_CELL_CORNERS.map(([dx, dy]) => inside(i + dx, j + dy));
  const crossed = [0, 1, 2, 3].filter(edge => flags[edge] !== flags[(edge + 1) % 4]);
  if (crossed.length === 2) return [crossed];
  if (crossed.length === 0) return [];
  return [0, 1, 2, 3].filter(corner => flags[corner]).map(corner => [(corner + 3) % 4, corner]);
}

function spCityGolfLinkSegment(links, i, j, segment) {
  const [from, to] = segment.map(edge => [i + SP_CITY_GOLF_CELL_EDGES[edge][0], j + SP_CITY_GOLF_CELL_EDGES[edge][1]]);
  const fromKey = from.join(','), toKey = to.join(',');
  if (!links.has(fromKey)) links.set(fromKey, { point: from, next: [] });
  if (!links.has(toKey)) links.set(toKey, { point: to, next: [] });
  links.get(fromKey).next.push(toKey);
  links.get(toKey).next.push(fromKey);
}

function spCityGolfWalkLoop(links, startKey, visited) {
  const loop = [];
  let previousKey = null, key = startKey;
  while (key && !visited.has(key)) {
    visited.add(key);
    const node = links.get(key);
    loop.push(node.point);
    const nextKey = node.next.find(candidate => candidate !== previousKey && !visited.has(candidate));
    previousKey = key; key = nextKey;
  }
  return loop;
}

function spCityGolfMaskLoops(inside, x0, y0, x1, y1) {
  const links = new Map();
  for (let j = y0 - 1; j <= y1; j++) for (let i = x0 - 1; i <= x1; i++) {
    for (const segment of spCityGolfCellSegments(inside, i, j)) spCityGolfLinkSegment(links, i, j, segment);
  }
  const visited = new Set(), loops = [];
  for (const key of links.keys()) {
    if (!visited.has(key)) loops.push(spCityGolfWalkLoop(links, key, visited));
  }
  return loops.filter(loop => loop.length >= 3);
}

function spCityGolfChaikin(loop) {
  return loop.flatMap((point, index) => {
    const next = loop[(index + 1) % loop.length];
    return [[point[0] * 0.75 + next[0] * 0.25, point[1] * 0.75 + next[1] * 0.25], [point[0] * 0.25 + next[0] * 0.75, point[1] * 0.25 + next[1] * 0.75]];
  });
}

function spCityGolfRelax(loop) {
  const weight = SP_CITY_GOLF_RELAX_WEIGHT;
  return loop.map((point, index) => {
    const previous = loop[(index + loop.length - 1) % loop.length], next = loop[(index + 1) % loop.length];
    return [0, 1].map(axis => point[axis] * (1 - weight) + (previous[axis] + next[axis]) * weight / 2);
  });
}

function spCityGolfSmoothLoop(loop, wobble) {
  const relaxed = loop.length < SP_CITY_GOLF_RELAX_MIN_POINTS ? loop : spCityGolfRelax(loop);
  let smooth = relaxed.map(([x, y]) => {
    const [offsetX, offsetY] = wobble(x, y);
    return [x + offsetX, y + offsetY];
  });
  for (let pass = 0; pass < SP_CITY_GOLF_SMOOTHING_PASSES; pass++) smooth = spCityGolfChaikin(smooth);
  return smooth;
}

function spCityGolfOutline(inside, bounds, wobble) {
  return spCityGolfMaskLoops(inside, bounds.x0, bounds.y0, bounds.x1, bounds.y1).map(loop => spCityGolfSmoothLoop(loop, wobble));
}
