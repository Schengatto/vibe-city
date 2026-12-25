import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import runtime from './sim-runtime.js';
import stubs from '../js/sim/sim-stubs.js';

let pass = 0, fail = 0;
const ok = (cond, msg) => { if (cond) { pass++; console.log('  OK ', msg); } else { fail++; console.log('  XX FAIL:', msg); } };

const TIGHT_CITY = 'P3VJ92';
const FULL_CITIES = ['PABC12', 'MABC12', 'GABC12', TIGHT_CITY, 'GQRS12', 'ISLAND'];
const COMPACT_CITY = 'PSHIFT';

function loadCity(code) {
  const context = vm.createContext(stubs.makeSimStubs(code, 900, { setTimeout, clearTimeout, setInterval, clearInterval }));
  vm.runInContext(runtime.BUNDLE, context, { timeout: 60000 });
  return expression => vm.runInContext(expression, context);
}

const READ_BASE = `(() => {
  const base = landmarks.find(landmark => landmark.type === 'army');
  return JSON.stringify({
    x0: base.x0, y0: base.y0, x1: base.x1, y1: base.y1, gate: base.gate, layout: base.layout, posts: base.guardDuties.map(duty => duty.post).filter(Boolean),
    turrets: turrets.map(turret => ({ x: turret.x, y: turret.y })), turretRange: TURRET_RANGE,
    parked: cars.filter(car => ['army', 'armyjeep'].includes(car.serviceType)).map(car => ({ x: car.x, y: car.y })),
    island: armyZone.island, onIslet: IS_ISLAND, deadNodes: nodes.filter(node => !node.live).length,
    bridge: { x: Math.floor(armyZone.bridge.x / T), y: Math.floor(armyZone.bridge.y / T) },
    mapW: MAP_W, mapH: MAP_H, tile: T, building: BUILDING, road: ROAD, water: WATER,
  });
})()`;

function tilesOf({ x0, y0, x1, y1 }) {
  const tiles = [];
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) tiles.push([x, y]);
  return tiles;
}
const inside = ({ x0, y0, x1, y1 }, x, y) => x >= x0 && x <= x1 && y >= y0 && y <= y1;

function reachesMainland({ base, grid, blockedTiles }) {
  const start = Math.floor(base.gate.y / base.tile) * base.mapW + Math.floor(base.gate.x / base.tile);
  const seen = new Set([start]), queue = [start];
  while (queue.length) {
    const index = queue.pop(), x = index % base.mapW, y = (index - x) / base.mapW;
    if (!inside(base.island, x, y)) return true;
    const next = [[x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]].map(([nx, ny]) => ny * base.mapW + nx);
    const open = next.filter(tile => !seen.has(tile) && !blockedTiles.has(tile) && ![base.water, base.building].includes(grid[tile]));
    for (const tile of open) { seen.add(tile); queue.push(tile); }
  }
  return false;
}

const PELICAN_LEAVES = `(blockBridge => {
  const base = landmarks.find(landmark => landmark.type === 'army'), start = gi(Math.floor(base.gate.x / T), Math.floor(base.gate.y / T));
  const seen = new Uint8Array(grid.length), queue = [start];
  seen[start] = 1;
  while (queue.length) {
    const index = queue.pop(), x = index % MAP_W, y = (index - x) / MAP_W, landmass = spCityLandmassAt(x, y);
    if (landmass && landmass !== SP_CITY_LANDMASS.pelican) return true;
    for (const [nx, ny] of [[x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]]) {
      const next = gi(nx, ny);
      if (seen[next] || grid[next] === WATER || grid[next] === BUILDING || (blockBridge && spCityOnBridge(nx, ny))) continue;
      seen[next] = 1; queue.push(next);
    }
  }
  return false;
})`;

function bridgeTilesOf(base) {
  const { bridge, island, mapW } = base, tiles = new Set();
  const vertical = bridge.y < base.y0 || bridge.y > base.y1;
  for (let offset = -4; offset <= 4; offset++) for (let step = -1; step <= 1; step++) {
    const x = vertical ? bridge.x + offset : bridge.x + 3 * Math.sign(bridge.x - base.x0) + step;
    const y = vertical ? bridge.y + 3 * Math.sign(bridge.y - base.y0) + step : bridge.y + offset;
    if (inside(island, x, y)) tiles.add(y * mapW + x);
  }
  return tiles;
}

function checkBuildings(code, base, tileAt) {
  const { layout, x0, y0, x1, y1 } = base;
  ok(layout.buildings.length === 8 && layout.garages.length === 2 && layout.barracks.length === 4, `${code}: 4 barracks, 2 garages, headquarters and depot`);
  ok(layout.buildings.flatMap(tilesOf).every(([x, y]) => tileAt(x, y) === base.building), `${code}: every building is solid`);
  const ring = tilesOf({ x0: x0 + 1, y0: y0 + 1, x1: x1 - 1, y1: y1 - 1 }).filter(([x, y]) => !inside({ x0: x0 + 3, y0: y0 + 3, x1: x1 - 3, y1: y1 - 3 }, x, y));
  const avenues = layout.avenues.flatMap(tilesOf);
  ok(ring.concat(avenues).every(([x, y]) => tileAt(x, y) !== base.building), `${code}: the ring road and the avenues are free`);
  const open = [layout.musterYard, layout.tankBay, layout.motorPool, layout.helipad].flatMap(tilesOf);
  ok(open.every(([x, y]) => tileAt(x, y) !== base.building), `${code}: muster yard, bays and helipad are free`);
  ok(tilesOf(base).every(([x, y]) => tileAt(x, y) !== base.road), `${code}: no road tile inside the fence`);
}

function checkPosts(code, base, tileAt) {
  const { layout, tile } = base;
  const walkableAt = ({ x, y }) => tileAt(Math.floor(x / tile), Math.floor(y / tile)) !== base.building;
  const onRect = (rect, { x, y }) => inside(rect, Math.floor(x / tile), Math.floor(y / tile));
  ok(layout.tankSlots.length === 3 && layout.tankSlots.every(slot => walkableAt(slot) && onRect(layout.tankBay, slot)), `${code}: 3 free tank slots in the tank bay`);
  ok(layout.jeepSlots.length === 4 && layout.jeepSlots.every(slot => walkableAt(slot) && onRect(layout.motorPool, slot)), `${code}: 4 free jeep slots in the motor pool`);
  ok(base.posts.length > 0 && base.posts.every(walkableAt), `${code}: guard posts stand on free tiles`);
  ok(base.parked.length > 0 && base.parked.every(car => onRect(layout.motorPool, car) || onRect(layout.tankBay, car)), `${code}: military vehicles are parked in the bays`);
}

function checkTurrets(code, base, tileAt) {
  const { turrets, tile } = base;
  ok(turrets.length === 6 && new Set(turrets.map(turret => `${turret.x},${turret.y}`)).size === 6, `${code}: 6 turrets on 6 posts`);
  const gateDistances = turrets.map(turret => Math.hypot(turret.x - base.gate.x, turret.y - base.gate.y));
  ok(Math.min(...gateDistances) >= 3 * tile, `${code}: no turret stands in the gate opening`);
  const free = tilesOf(base).filter(([x, y]) => tileAt(x, y) !== base.building);
  const uncovered = free.filter(([x, y]) => !turrets.some(turret => Math.hypot(turret.x - (x + 0.5) * tile, turret.y - (y + 0.5) * tile) < base.turretRange));
  ok(uncovered.length === 0, `${code}: every walkable tile is within range of a turret`);
}

const LABEL_HALF_WIDTH = 110, GATE_HALF_OPENING = 80;
function checkLabel(code, run, base) {
  run(fs.readFileSync(path.join(runtime.JS_DIR, 'render/render-army-yard.js'), 'utf8'));
  const { labelX, cx } = JSON.parse(run(`(() => { const lm = landmarks.find(l => l.type === 'army'); return JSON.stringify({ labelX: armyLabelX(lm, lm.cx), cx: lm.cx }); })()`));
  const northGate = Math.floor(base.gate.y / base.tile) === base.y0;
  const insideFence = labelX - LABEL_HALF_WIDTH > base.x0 * base.tile && labelX + LABEL_HALF_WIDTH < (base.x1 + 1) * base.tile;
  const clearOfGate = Math.abs(labelX - base.gate.x) >= LABEL_HALF_WIDTH + GATE_HALF_OPENING;
  ok(northGate && code !== COMPACT_CITY ? insideFence && clearOfGate : labelX === cx, `${code}: the base label leaves a north gate free (north gate: ${northGate})`);
}

function checkFullBase(code) {
  const run = loadCity(code), base = JSON.parse(run(READ_BASE)), grid = Array.from(run('grid'));
  const tileAt = (x, y) => grid[y * base.mapW + x];
  ok(base.x1 - base.x0 + 1 === 40 && base.y1 - base.y0 + 1 === 26, `${code}: the base is 40x26 tiles`);
  ok(base.deadNodes === (code === 'ISLAND' ? 0 : 2), `${code}: ${base.deadNodes} dead nodes`);
  checkBuildings(code, base, tileAt);
  checkPosts(code, base, tileAt);
  checkTurrets(code, base, tileAt);
  checkLabel(code, run, base);
  const reachable = blockBridge => base.onIslet ? run(`${PELICAN_LEAVES}(${blockBridge})`)
    : reachesMainland({ base, grid, blockedTiles: blockBridge ? bridgeTilesOf(base) : new Set() });
  ok(reachable(false), `${code}: the gate opens on the mainland`);
  ok(!reachable(true), `${code}: without the bridge the base is cut off`);
}

function checkCompactBase(code) {
  const run = loadCity(code), base = JSON.parse(run(READ_BASE)), { x0, y0, x1, y1, tile } = base;
  const corners = [[x0 + 1, y0 + 1], [x1 - 1, y0 + 1], [x0 + 1, y1 - 1], [x1 - 1, y1 - 1]];
  ok(x1 - x0 + 1 === 26 && y1 - y0 + 1 === 20 && base.deadNodes === 1, `${code}: the board city keeps the 26x20 base and one dead node`);
  ok(JSON.stringify(base.turrets) === JSON.stringify(corners.map(([x, y]) => ({ x: (x + 0.5) * tile, y: (y + 0.5) * tile }))), `${code}: 4 corner turrets in the old order`);
  checkLabel(code, run, base);
}

for (const code of FULL_CITIES) checkFullBase(code);
checkCompactBase(COMPACT_CITY);

const gateSides = new Set(['PAAA01', 'PAAA02', 'PAAA03', 'PAAA04', 'PAAA05', 'PAAA06', 'PAAA07', 'PAAA08'].map(code => {
  const base = JSON.parse(loadCity(code)(READ_BASE));
  return base.bridge.y < base.y0 ? 'north' : base.bridge.y > base.y1 ? 'south' : base.bridge.x < base.x0 ? 'west' : 'east';
}));
ok(gateSides.size >= 3, `the gate side changes with the seed (${[...gateSides].join(', ')})`);

console.log(`\n${pass} ok, ${fail} failed`);
process.exit(fail ? 1 : 0);
