function bez(A, B, cx, cy, t) {
  const mt = 1 - t;
  return { x: mt * mt * A.x + 2 * mt * t * cx + t * t * B.x,
           y: mt * mt * A.y + 2 * mt * t * cy + t * t * B.y };
}

const nodes = [];
const edges = [];
const MARGIN = 8, BLOCK_PITCH = 24;
const NX = Math.round((MAP_W - 2 * MARGIN) / BLOCK_PITCH) + 1, NY = Math.round((MAP_H - 2 * MARGIN) / BLOCK_PITCH) + 1;
const ROAD_SEED = hashStr(CITY_CODE + ':ROADS');
function gridLines(count, span, lineSalt, axisSalt) {
  const pitch = span / (count - 1), lines = [];
  for (let k = 0; k < count; k++) {
    let jitter = k === 0 || k === count - 1 ? 0 : (hash2(k + lineSalt, axisSalt ^ ROAD_SEED) % 1000 / 1000 - 0.5) * pitch * 0.30;
    if (k === 1) jitter = Math.max(0, jitter); else if (k === count - 2) jitter = Math.min(0, jitter);
    lines.push(MARGIN * T + k * pitch + jitter);
  }
  return lines;
}
const colX = gridLines(NX, (MAP_W - 2 * MARGIN) * T, 11, 3), rowY = gridLines(NY, (MAP_H - 2 * MARGIN) * T, 5, 17);
function addRoadEdge(a, b) {
  const A = nodes[a], B = nodes[b];
  const e = { a, b, cx: (A.x + B.x) / 2, cy: (A.y + B.y) / 2, len: dhypot(B.x - A.x, B.y - A.y) };
  const idx = edges.length; edges.push(e); A.edges.push(idx); B.edges.push(idx);
}
const latticeIdOf = (i, j) => j * NX + i;
function buildLatticeStreets() {
  const streets = [];
  for (let j = 0; j < NY; j++) for (let i = 0; i < NX; i++) {
    if (i < NX - 1) streets.push({ a: latticeIdOf(i, j), b: latticeIdOf(i + 1, j), ring: j === 0 || j === NY - 1, roll: hash2(i * 3 + 1, (j * 7 + 2) ^ ROAD_SEED) % 3 === 0 });
    if (j < NY - 1) streets.push({ a: latticeIdOf(i, j), b: latticeIdOf(i, j + 1), ring: i === 0 || i === NX - 1, roll: hash2(i * 9 + 4, (j * 5 + 6) ^ ROAD_SEED) % 3 === 0 });
  }
  return streets;
}
function thinLatticeStreets(candidates, nodeCount, keepStreet) {
  const degree = new Uint8Array(nodeCount);
  for (const s of candidates) { degree[s.a]++; degree[s.b]++; }
  for (const s of candidates) {
    const override = arenaStreetOverride(s.a, s.b);
    if (override === false || (override === undefined && !s.ring && s.roll && degree[s.a] >= 4 && degree[s.b] >= 4)) { degree[s.a]--; degree[s.b]--; continue; }
    keepStreet(s);
  }
}
function assignRoadSignals(canSignal) {
  for (let n = 0; n < nodes.length; n++) {
    const node = nodes[n];
    if (node.sharesSignalOf !== undefined) node.signal = nodes[node.sharesSignalOf].signal;
    else if (canSignal(node) && node.edges.length >= 3 && hash2(n * 3 + 2, n + 5) % 3 === 0) node.signal = true;
  }
}
function buildGraph() {
  for (let j = 0; j < NY; j++) for (let i = 0; i < NX; i++) nodes.push({ x: colX[i], y: rowY[j], edges: [], signal: false, live: true });
  const island = PEACE_CITY ? null : pickArmyIsland();
  const armyNode = island ? latticeIdOf(island.i, island.j) : -1;
  const candidates = buildLatticeStreets().filter(s => s.a !== armyNode && s.b !== armyNode);
  thinLatticeStreets(candidates, nodes.length, s => addRoadEdge(s.a, s.b));
  if (island) reserveArmyIsland(island, armyNode);
  assignRoadSignals(() => true);
}

function stampRoadRect(x0, y0, x1, y1) {
  const tx0 = Math.max(0, Math.ceil(x0 / T - 0.5)), tx1 = Math.min(MAP_W - 1, Math.floor(x1 / T - 0.5));
  const ty0 = Math.max(0, Math.ceil(y0 / T - 0.5)), ty1 = Math.min(MAP_H - 1, Math.floor(y1 / T - 0.5));
  for (let ty = ty0; ty <= ty1; ty++) for (let tx = tx0; tx <= tx1; tx++) grid[gi(tx, ty)] = ROAD;
}
function bakeRoads() {
  if (IS_ISLAND) spCityBakeTiles(); else grid.fill(BUILDING);
  for (const e of edges) {
    const A = nodes[e.a], B = nodes[e.b];
    stampRoadRect(Math.min(A.x, B.x) - HALF_ROAD, Math.min(A.y, B.y) - HALF_ROAD, Math.max(A.x, B.x) + HALF_ROAD, Math.max(A.y, B.y) + HALF_ROAD);
  }
}
const walkableTile = t => t === ROAD || t === SIDEWALK || t === ALLEY;
function bakeSidewalksAndBlocks() {
  const copy = grid.slice();
  for (let y = 0; y < MAP_H; y++) for (let x = 0; x < MAP_W; x++) {
    if (copy[gi(x, y)] === ROAD) continue;
    let adj = false;
    for (let dy = -1; dy <= 1 && !adj; dy++) for (let dx = -1; dx <= 1; dx++) {
      const nx = x + dx, ny = y + dy;
      if (nx >= 0 && ny >= 0 && nx < MAP_W && ny < MAP_H && copy[gi(nx, ny)] === ROAD) { adj = true; break; }
    }
    if (adj) grid[gi(x, y)] = SIDEWALK;
  }
  const pondRadiusOf = (bx, by) => 2.0 + (hash2(bx + 4, by + 6) % 100) / 100;
  const shoreIsAllBuilding = (bx, by) => {
    const cxr = (bx + 0.5) * PERIOD, cyr = (by + 0.5) * PERIOD, reach = pondRadiusOf(bx, by) + 1;
    for (let y = Math.floor(cyr - reach); y <= Math.ceil(cyr + reach); y++) for (let x = Math.floor(cxr - reach); x <= Math.ceil(cxr + reach); x++) {
      if (dhypot(x - cxr, y - cyr) > reach) continue;
      if (x < 0 || y < 0 || x >= MAP_W || y >= MAP_H || grid[gi(x, y)] !== BUILDING) return false;
    }
    return true;
  };
  const pondCells = new Uint8Array(DISTRICT_COLS * DISTRICT_ROWS);
  for (let by = 0; by < DISTRICT_ROWS; by++) for (let bx = 0; bx < DISTRICT_COLS; bx++)
    pondCells[by * DISTRICT_COLS + bx] = blockHasPond(bx, by) && !cellTouchesRail(bx, by) && shoreIsAllBuilding(bx, by) ? 1 : 0;
  for (let y = 0; y < MAP_H; y++) for (let x = 0; x < MAP_W; x++) {
    if (grid[gi(x, y)] !== BUILDING) continue;
    const bx = Math.floor(x / PERIOD), by = Math.floor(y / PERIOD), cat = blockCat(bx, by);
    const cxr = (bx + 0.5) * PERIOD, cyr = (by + 0.5) * PERIOD;
    const dxr = x - cxr, dyr = y - cyr, dc = dhypot(dxr, dyr);
    if (cat === PARK_CAT) {
      const pond = pondCells[by * DISTRICT_COLS + bx] === 1;
      const pr = pondRadiusOf(bx, by);
      if (pond && (dxr * dxr) / (pr * pr) + (dyr * dyr) / (pr * pr * 0.56) < 1) grid[gi(x, y)] = WATER;
      else if (Math.abs(dxr) < 0.8 || Math.abs(dyr) < 0.8) grid[gi(x, y)] = SIDEWALK;
      else if (pond && dc < pr + 1.7) grid[gi(x, y)] = hash2(x + 3, y + 11) % 3 === 0 ? TREE : GRASS;
      else if (hash2(x >> 1, y >> 1) % 5 === 0 && hash2(x * 3, y * 5) % 3 !== 0) grid[gi(x, y)] = TREE;
      else grid[gi(x, y)] = GRASS;
    } else if (cat === PLAZA_CAT) {
      if (dc < 1.6) grid[gi(x, y)] = WATER;
      else if (dc > 2.6 && x % PERIOD % 4 === 2 && y % PERIOD % 4 === 2) grid[gi(x, y)] = TREE;
      else grid[gi(x, y)] = SIDEWALK;
    }
  }
}
function carveAlleys() {
  let made = 0;
  for (let attempt = 0; attempt < 700 && made < 90; attempt++) {
    const sx = 2 + hash2(attempt * 13 + 1, attempt * 7 + 5) % (MAP_W - 4);
    const sy = 2 + hash2(attempt * 17 + 3, attempt * 11 + 2) % (MAP_H - 4);
    if (grid[gi(sx, sy)] !== BUILDING) continue;
    const horiz = (hash2(attempt + 1, attempt + 9) & 1) === 0;
    const dx = horiz ? 1 : 0, dy = horiz ? 0 : 1;
    const run = [];
    let x = sx, y = sy;
    while (x >= 1 && y >= 1 && grid[gi(x, y)] === BUILDING) { run.push([x, y]); x -= dx; y -= dy; }
    const negWalk = x >= 0 && y >= 0 && x < MAP_W && y < MAP_H && walkableTile(grid[gi(x, y)]);
    x = sx + dx; y = sy + dy;
    while (x < MAP_W - 1 && y < MAP_H - 1 && grid[gi(x, y)] === BUILDING) { run.push([x, y]); x += dx; y += dy; }
    const posWalk = x >= 0 && y >= 0 && x < MAP_W && y < MAP_H && walkableTile(grid[gi(x, y)]);
    if (run.length >= 3 && run.length <= 14 && (negWalk || posWalk)) {
      for (const [ax, ay] of run) grid[gi(ax, ay)] = ALLEY;
      made++;
    }
  }
}
