import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import runtime from './sim-runtime.js';
import stubs from '../js/sim/sim-stubs.js';
import { createRequire } from 'node:module';
import { loadCity as loadArenaCity } from './arena-test-kit.mjs';
const { BUNDLE } = runtime;
const { buildSimWorkerBundle } = createRequire(import.meta.url)('../build-sim-worker.js');

let pass = 0, fail = 0;
const ok = (cond, msg) => { if (cond) { pass++; console.log('  OK ', msg); } else { fail++; console.log('  XX FAIL:', msg); } };

const CODES = {
  P: ['PHRBR2', 'PDST00', 'PDST01', 'PDST02', 'PDST03', 'PDST04', 'PDST05', 'PDST06'],
  M: ['MTWN42', 'MBRDG9', 'MDST00', 'MDST01', 'MDST02', 'MDST03', 'MDST04', 'MDST05'],
  G: ['GRNG72', 'GDST00', 'GDST01', 'GDST02', 'GDST03', 'GDST04', 'GDST05', 'GDST06'],
};
function loadCity(code) {
  const context = vm.createContext(stubs.makeSimStubs(code, 900, { setTimeout, clearTimeout, setInterval, clearInterval }));
  vm.runInContext(BUNDLE, context, { timeout: 5000 });
  return { run: expr => vm.runInContext(expr, context) };
}
const readDistricts = run => run(`({ cols: DISTRICT_COLS, rows: DISTRICT_ROWS, grid: Array.from(districtGrid), seeds: districtSeeds.map(s => ({ ...s })), portSide, island: armyZone && { ...armyZone.island } })`);

const MIXED = 0, RESIDENTIAL = 1, INDUSTRIAL = 2, CHINATOWN = 3, PORT = 4, DOWNTOWN = 5, PERIOD = 14;
const MAP_SIZES = { P: [184, 184], M: [184, 368], G: [368, 368] };
const THEME_NAMES =['midtown', 'residential', 'industrial', 'chinatown', 'port', 'downtown'];
const G_BANDS = { [DOWNTOWN]: [0.08, 0.16], [RESIDENTIAL]: [0.25, 0.45], [INDUSTRIAL]: [0.12, 0.25], [CHINATOWN]: [0.05, 0.12], [MIXED]: [0.15, 0.35] };
const widenBands = (bands, points) => Object.fromEntries(Object.entries(bands).map(([id, [low, high]]) => [id, [Math.max(0, low - points), high + points]]));
const SHARE_BANDS = { P: widenBands(G_BANDS, 0.05), M: G_BANDS, G: G_BANDS };
const INCOMPATIBLE = [[RESIDENTIAL, INDUSTRIAL], [RESIDENTIAL, PORT], [DOWNTOWN, INDUSTRIAL], [DOWNTOWN, PORT], [CHINATOWN, INDUSTRIAL]];
const clash = (a, b) => INCOMPATIBLE.some(([p, q]) => (a === p && b === q) || (a === q && b === p));
const onIsland = (island, bx, by) => !!island && bx * PERIOD <= island.x1 && bx * PERIOD + PERIOD - 1 >= island.x0 && by * PERIOD <= island.y1 && by * PERIOD + PERIOD - 1 >= island.y0;
const describe = shares => shares.length ? `${Math.min(...shares).toFixed(3)}-${Math.max(...shares).toFixed(3)}` : 'none';

function neighboursOf({ cols, rows }, cell) {
  const bx = cell % cols, by = Math.floor(cell / cols), around = [];
  if (bx > 0) around.push(cell - 1);
  if (bx < cols - 1) around.push(cell + 1);
  if (by > 0) around.push(cell - cols);
  if (by < rows - 1) around.push(cell + cols);
  return around;
}
function countRegions(districts, id) {
  const reached = new Set();
  let regions = 0;
  districts.grid.forEach((d, start) => {
    if (d !== id || reached.has(start)) return;
    regions++;
    const stack = [start];
    while (stack.length) {
      const cell = stack.pop();
      if (reached.has(cell) || districts.grid[cell] !== id) continue;
      reached.add(cell);
      stack.push(...neighboursOf(districts, cell));
    }
  });
  return regions;
}
function playableShares(districts) {
  const counts = new Array(THEME_NAMES.length).fill(0);
  let playable = 0;
  districts.grid.forEach((d, cell) => {
    if (d === PORT || onIsland(districts.island, cell % districts.cols, Math.floor(cell / districts.cols))) return;
    playable++;
    counts[d]++;
  });
  return counts.map(count => count / playable);
}

console.log('1) districts');
const loaded = {};
for (const [size, codes] of Object.entries(CODES)) for (const code of codes) {
  const city = loadCity(code);
  loaded[code] = {
    size, run: city.run, districts: readDistricts(city.run),
    cats: city.run('Array.from({ length: DISTRICT_COLS * DISTRICT_ROWS }, (_, i) => { const bx = i % DISTRICT_COLS, by = Math.floor(i / DISTRICT_COLS); return { cat: blockCat(bx, by), rail: cellTouchesRail(bx, by) }; })'),
  };
}
const present = (code, id) => loaded[code].districts.grid.includes(id);
const listWrong = codes => codes.length ? ': ' + codes.slice(0, 6).join(', ') : '';

const mixedOnly = Object.keys(loaded).filter(code => ![RESIDENTIAL, INDUSTRIAL, DOWNTOWN].every(id => present(code, id)));
ok(mixedOnly.length === 0, `no MIXED-only city (${Object.keys(loaded).length} codes)` + listWrong(mixedOnly));

const evenHash = (code, salt) => loaded[code].run(`hashStr(${JSON.stringify(code + salt)}) % 2 === 0`);
const smallWrong = CODES.P.filter(code => present(code, PORT) !== evenHash(code, ':PORT') || present(code, CHINATOWN) !== evenHash(code, ':CHINA') || !present(code, MIXED));
const smallPorts = CODES.P.filter(code => present(code, PORT)).length, smallChinatowns = CODES.P.filter(code => present(code, CHINATOWN)).length;
ok(smallWrong.length === 0, `P composition: port and chinatown follow the code hash (${smallPorts} ports, ${smallChinatowns} chinatowns of ${CODES.P.length})` + listWrong(smallWrong));

const largeWrong = [...CODES.M, ...CODES.G].filter(code => ![MIXED, RESIDENTIAL, INDUSTRIAL, CHINATOWN, PORT, DOWNTOWN].every(id => present(code, id)));
ok(largeWrong.length === 0, 'M/G composition: all six themes' + listWrong(largeWrong));

ok(loaded.PHRBR2.districts.portSide >= 0, 'PHRBR2 has a port');

const crowdedSeedCity = readDistricts(loadCity('PV0011').run);
ok([RESIDENTIAL, INDUSTRIAL, DOWNTOWN].every(id => crowdedSeedCity.grid.includes(id)), 'PV0011 keeps residential, industrial and downtown');
const crowdedSeeds = [];
for (const [code, districts] of [['PV0011', crowdedSeedCity], ...Object.entries(loaded).map(([code, { districts }]) => [code, districts])]) districts.seeds.forEach(seed => {
  const near = districts.seeds.find(other => clash(seed.id, other.id) && Math.hypot(seed.bx - other.bx, seed.by - other.by) < 2);
  if (near) crowdedSeeds.push(`${code} ${THEME_NAMES[seed.id]}@${seed.bx},${seed.by}-${THEME_NAMES[near.id]}@${near.bx},${near.by}`);
});
ok(crowdedSeeds.length === 0, 'incompatible seeds at least 2 cells apart' + listWrong(crowdedSeeds));
const shortSidePorts = CODES.M.filter(code => ![1, 3].includes(loaded[code].districts.portSide));
ok(shortSidePorts.length === 0, 'M port on long side' + listWrong(shortSidePorts));

const sharesByTheme = { P: {}, M: {}, G: {} }, outOfBand = [];
for (const [code, { size, districts }] of Object.entries(loaded)) {
  const shares = playableShares(districts);
  for (const [id, [low, high]] of Object.entries(SHARE_BANDS[size])) {
    if (Number(id) === CHINATOWN && !present(code, CHINATOWN)) continue;
    (sharesByTheme[size][THEME_NAMES[id]] ||= []).push(shares[id]);
    if (shares[id] < low || shares[id] > high) outOfBand.push(`${code} ${THEME_NAMES[id]} ${shares[id].toFixed(3)}`);
  }
}
const shareSummary = Object.entries(sharesByTheme).map(([size, themes]) => size + ' ' + Object.entries(themes).map(([name, shares]) => `${name} ${describe(shares)}`).join(', ')).join('; ');
ok(outOfBand.length === 0, `shares inside the bands (${shareSummary})` + listWrong(outOfBand));

const touching = [];
for (const [code, { districts }] of Object.entries(loaded)) districts.grid.forEach((d, cell) => {
  const other = neighboursOf(districts, cell).find(next => clash(d, districts.grid[next]));
  if (other !== undefined) touching.push(`${code}@${cell}:${THEME_NAMES[d]}-${THEME_NAMES[districts.grid[other]]}`);
});
ok(touching.length === 0, 'no incompatible neighbours' + listWrong(touching));

const split = [];
for (const [code, { districts }] of Object.entries(loaded)) for (const id of [RESIDENTIAL, INDUSTRIAL, CHINATOWN, PORT, DOWNTOWN]) {
  const seeds = id === PORT ? 1 : districts.seeds.filter(seed => seed.id === id).length;
  if (countRegions(districts, id) > seeds) split.push(`${code} ${THEME_NAMES[id]} ${countRegions(districts, id)}/${seeds}`);
}
ok(split.length === 0, 'contiguous: at most one region per seed' + listWrong(split));

const offCentre = Object.entries(loaded).filter(([, { districts: { cols, rows, seeds } }]) => {
  const downtown = seeds.find(seed => seed.id === DOWNTOWN);
  return !downtown || Math.hypot(downtown.bx - (cols - 1) / 2, downtown.by - (rows - 1) / 2) > 0.25 * Math.max(cols, rows);
}).map(([code]) => code);
ok(offCentre.length === 0, 'downtown central' + listWrong(offCentre));

const unstable = Object.values(CODES).map(codes => codes[1]).filter(code => {
  const again = readDistricts(loadCity(code).run), first = loaded[code].districts;
  return again.grid.join() !== first.grid.join() || again.portSide !== first.portSide;
});
const distinctP = new Set(CODES.P.map(code => loaded[code].districts.grid.join())).size;
ok(unstable.length === 0 && distinctP === CODES.P.length, `determinism (${distinctP}/${CODES.P.length} distinct P maps)` + listWrong(unstable));

const WORKER_BUNDLE = new vm.Script(buildSimWorkerBundle(path.resolve(runtime.JS_DIR, '..')), { filename: 'sim-worker-bundle.js' });
function workerCity(code) {
  const scope = {
    location: { hash: '#room=' + code }, name: code, navigator: { userAgent: 'fake-worker' },
    postMessage: () => {}, WebSocket: class {}, TextEncoder, TextDecoder, performance, console,
    setTimeout, clearTimeout, setInterval: () => 0, clearInterval: () => {},
  };
  scope.self = scope;
  vm.createContext(scope);
  WORKER_BUNDLE.runInContext(scope, { timeout: 5000 });
  return expression => vm.runInContext(expression, scope);
}
const disagreeing = Object.values(CODES).map(codes => codes[0]).filter(code => {
  const roomSim = runtime.createRoomSim(code), worker = workerCity(code);
  const roomGrid = roomSim.worldInfo.constructor('return Array.from(districtGrid).join()')();
  return roomSim.worldInfo().sig !== worker('__sim.worldInfo().sig') || roomGrid !== worker('Array.from(districtGrid).join()');
});
ok(disagreeing.length === 0, 'sim agreement: room and worker build the same districts' + listWrong(disagreeing));

const DEEP_INDUSTRIAL = `(() => {
  const industrial = (bx, by) => districtAt(bx, by) === INDUSTRIAL;
  for (let by = 1; by < DISTRICT_ROWS - 1; by++) for (let bx = 1; bx < DISTRICT_COLS - 1; bx++) {
    if (!cellTouchesRail(bx, by) && [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]].every(([dx, dy]) => industrial(bx + dx, by + dy))) return [bx, by];
  }
  return null;
})()`;
const arenaSeed = ['S33D01', 'DST000', 'DST001', 'DST002', 'DST003'].find(seed => loadCity('P' + seed).run(DEEP_INDUSTRIAL));
const paintedCell = arenaSeed && loadCity('P' + arenaSeed).run(DEEP_INDUSTRIAL);
const paintedArena = arenaSeed && loadArenaCity('PROOM5', JSON.stringify({ v: 1, name: 'Painted', size: 'P', seed: arenaSeed, edits: { roads: [], blocks: [[...paintedCell, 'residential']], landmarks: [] } })).run;
const paintedKept = !!paintedArena && paintedArena(`(() => {
  const [bx, by] = ${JSON.stringify(paintedCell)};
  const around = [[1, 0], [-1, 0], [0, 1], [0, -1]].map(([dx, dy]) => districtAt(bx + dx, by + dy));
  return districtAt(bx, by) === RESIDENTIAL && arenaPaintedCells[by * DISTRICT_COLS + bx] === 1 && !around.includes(INDUSTRIAL);
})()`);
ok(paintedKept, `arena painted cell kept (seed ${arenaSeed}, cell ${paintedCell})`);

const downtownSeed = readDistricts(loadCity('PDST000').run).seeds.find(seed => seed.id === DOWNTOWN);
const paintedSeedArena = loadArenaCity('PROOM6', JSON.stringify({ v: 1, name: 'Painted seed', size: 'P', seed: 'DST000', edits: { roads: [], blocks: [[downtownSeed.bx, downtownSeed.by, 'mixed']], landmarks: [] } })).run;
const paintedSeedGrid = paintedSeedArena('Array.from(districtGrid)');
const downtownCells = paintedSeedGrid.filter(id => id === DOWNTOWN).length;
ok(paintedSeedArena(`districtAt(${downtownSeed.bx}, ${downtownSeed.by})`) === MIXED && downtownCells >= 2, `downtown survives an arena painting over its seed (${downtownCells} cells)`);

const islandOverlaps = [];
for (const [code, { districts }] of Object.entries(loaded)) {
  const { island } = districts;
  if (!island) continue;
  districts.grid.forEach((d, cell) => {
    const bx = cell % districts.cols, by = Math.floor(cell / districts.cols);
    if (d !== MIXED && onIsland(island, bx, by)) islandOverlaps.push(`${code}@${bx},${by}`);
  });
}
ok(islandOverlaps.length === 0, 'no district cell overlaps the army island' + listWrong(islandOverlaps));

const MAIN_STREAM_CALL = /\b(rnd|rndi|random)\s*[.(]/;
const zoningOnMainStream = ['world/city-districts.js', 'world/city-district-borders.js'].filter(file => MAIN_STREAM_CALL.test(fs.readFileSync(path.join(runtime.JS_DIR, file), 'utf8')));
ok(zoningOnMainStream.length === 0, 'zoning never draws from the main random stream' + listWrong(zoningOnMainStream));

const kindMismatch = Object.entries(loaded).filter(([, { run }]) => run('bldgs.every(b => { const d = districtAt(Math.floor(((b.x0 + b.x1) >> 1) / PERIOD), Math.floor(((b.y0 + b.y1) >> 1) / PERIOD)); return d === MIXED || b.kind === DISTRICT_KINDS[d]; })') !== true).map(([code]) => code);
ok(kindMismatch.length === 0, 'blockKind follows districts' + (kindMismatch.length ? ': ' + kindMismatch.join(', ') : ''));

const PLAZA_CAT = 2, PARK_CAT = 1;
const plazas = [];
let residentialCells = 0, residentialParks = 0;
for (const [code, { districts, cats }] of Object.entries(loaded)) districts.grid.forEach((d, cell) => {
  const { cat, rail } = cats[cell];
  if (rail) return;
  if ((d === INDUSTRIAL || d === PORT) && cat === PLAZA_CAT) plazas.push(`${code}@${cell}`);
  if (d === RESIDENTIAL) { residentialCells++; if (cat === PARK_CAT) residentialParks++; }
});
ok(plazas.length === 0, 'no plazas in industrial or port cells' + (plazas.length ? ': ' + plazas.slice(0, 5).join(', ') : ''));
const parkShare = residentialParks / residentialCells;
ok(parkShare >= 0.27, `residential parks about 1/3 (${residentialParks}/${residentialCells} = ${parkShare.toFixed(3)})`);

console.log('2) port');
const K = loaded[CODES.P[0]].run('({ ROAD, SIDEWALK, WATER, SAND, QUAY, PROP, PORT_STRIP })');
const STRIP = '(() => { const len = portSide % 2 ? MAP_H : MAP_W, rows = []; for (let s = 0; s < len; s++) { const row = []; for (let d = 0; d <= PORT_STRIP + 1; d++) { const [x, y] = [[s, d], [MAP_W - 1 - d, s], [s, MAP_H - 1 - d], [d, s]][portSide]; row.push(grid[gi(x, y)]); } rows.push(row); } return rows; })()';
const toSideDepth = (x, y, side, mapW, mapH) => [[x, y], [y, mapW - 1 - x], [x, mapH - 1 - y], [y, x]][side];
const portCodes = Object.keys(loaded).filter(code => loaded[code].districts.portSide >= 0);
const portP = portCodes.filter(code => code.startsWith('P')).length;
const bandWrong = [], harbourWrong = [], roadWater = [], propWrong = [], harbourShares = [];
for (const code of portCodes) {
  const { run, size } = loaded[code], strip = run(STRIP), len = strip.length, [mapW, mapH] = MAP_SIZES[size];
  const side = run('portSide'), harbourFirst = run('portHarbourFirst');
  for (let s = 6; s <= len - 7; s++) {
    const [d0, d1, d2, d3, d4, d5] = strip[s];
    if (![d0, d1, d2].every(t => t === K.WATER) || ![K.SAND, K.QUAY, K.PROP].includes(d3) || ![K.QUAY, K.PROP].includes(d4) || d5 !== K.SIDEWALK) { bandWrong.push(`${code}@${s}`); break; }
  }
  const harbourLen = strip.filter(row => row[3] !== K.SAND).length, share = harbourLen / len;
  harbourShares.push(share);
  const harbourStart = harbourFirst ? 0 : len - harbourLen;
  const inHarbour = s => s >= harbourStart && s < harbourStart + harbourLen;
  if (share < 0.35 || share > 0.45 || strip.some((row, s) => inHarbour(s) && row[3] === K.SAND)) harbourWrong.push(code);
  strip.forEach((row, s) => row.forEach((t, d) => {
    if (t !== K.WATER || d > K.PORT_STRIP) return;
    const neighbours = [strip[s - 1]?.[d], strip[s + 1]?.[d], row[d - 1], row[d + 1]];
    if (neighbours.includes(K.ROAD)) roadWater.push(`${code}@${s},${d}`);
  }));
  const props = run('portProps.map(p => ({ ...p }))');
  for (const p of props) for (let y = p.y0; y <= p.y1; y++) for (let x = p.x0; x <= p.x1; x++) {
    const [s, d] = toSideDepth(x, y, side, mapW, mapH);
    if (strip[s][d] !== K.PROP || (d !== 3 && d !== 4) || !inHarbour(s)) propWrong.push(`${code}@${x},${y}`);
  }
  if (props.length < 2) propWrong.push(`${code}: ${props.length} props`);
}
ok(portP >= 3 && bandWrong.length === 0, `port band structure (${portCodes.length} port codes, ${portP} on P)` + (bandWrong.length ? ': ' + bandWrong.join(', ') : ''));
ok(harbourWrong.length === 0, `harbour about 40% (${describe(harbourShares)})` + (harbourWrong.length ? ': ' + harbourWrong.join(', ') : ''));
ok(roadWater.length === 0, 'no ROAD touching WATER on the port side' + (roadWater.length ? ': ' + roadWater.slice(0, 5).join(', ') : ''));
const solidKinds = loaded[portCodes[0]].run('(() => { const find = kind => { const i = grid.indexOf(kind); return solidTile(i % MAP_W, Math.floor(i / MAP_W)); }; return { prop: find(PROP), sand: find(SAND), quay: find(QUAY) }; })()');
ok(propWrong.length === 0 && solidKinds.prop === true && solidKinds.sand === false && solidKinds.quay === false,
  'props solid and on the quay' + (propWrong.length ? ': ' + propWrong.slice(0, 5).join(', ') : '') + ` (solidTile ${JSON.stringify(solidKinds)})`);

const missingLandmarks = Object.entries(loaded).filter(([, { run }]) => run("landmarks.filter(l => l.type !== 'army').length") !== 14).map(([code]) => code);
ok(missingLandmarks.length === 0, 'all landmarks placed' + (missingLandmarks.length ? ': ' + missingLandmarks.join(', ') : ''));

const { JS_DIR } = runtime;
const guardMisses = [];
let solidLineHasProp = false;
for (const file of fs.readdirSync(JS_DIR, { recursive: true }).filter(name => name.endsWith('.js'))) fs.readFileSync(path.join(JS_DIR, file), 'utf8').split('\n').forEach((line, index) => {
  if (/t === BUILDING \|\| t === TREE \|\| t === WATER/.test(line) && !line.includes('t === PROP')) guardMisses.push(`${file}:${index + 1}`);
  if (line.includes('const solidTile') && line.includes('t === PROP')) solidLineHasProp = true;
});
ok(guardMisses.length === 0 && solidLineHasProp, 'every inline solid check includes PROP' + (guardMisses.length ? ': ' + guardMisses.join(', ') : '') + (solidLineHasProp ? '' : ' (solidTile misses PROP)'));

const walkWrong = [];
for (const size of ['P', 'M', 'G']) {
  const code = portCodes.find(c => c.startsWith(size));
  if (!code) { walkWrong.push(`${size}: no port code`); continue; }
  const sim = runtime.createRoomSim(code), kinds = sim._tileKinds(), { run } = loaded[code];
  const quay = run('(() => { const len = portSide % 2 ? MAP_H : MAP_W; for (let s = len >> 1; s < len; s++) for (const k of [s, len - 1 - s]) { const [x, y] = [[k, 4], [MAP_W - 5, k], [k, MAP_H - 5], [4, k]][portSide]; if (grid[gi(x, y)] === QUAY) return { x: (x + 0.5) * T, y: (y + 0.5) * T }; } })()');
  const tileOf = (x, y) => sim._tileAt(Math.floor(x / 32), Math.floor(y / 32));
  let softLanding = false;
  for (let k = 0; k < 300; k++) {
    const spot = sim._randomWalkNear(quay.x, quay.y, 0, 400);
    if (!spot) continue;
    const t = sim._tileAt(spot.tx, spot.ty);
    if (t === kinds.WATER || t === kinds.PROP) walkWrong.push(`${code}: walk spot on ${t}`);
    if (t === kinds.SAND || t === kinds.QUAY) softLanding = true;
  }
  if (!softLanding) walkWrong.push(`${code}: never on sand or quay`);
  const id = sim.addPlayer('Tester', 0, 'p1'), player = sim._player(id);
  player.x = quay.x; player.y = quay.y;
  for (let f = 0; f < 600; f++) sim.tick();
  for (const p of sim._peds()) { const t = tileOf(p.x, p.y); if (t === kinds.WATER || t === kinds.PROP) walkWrong.push(`${code}: ped on ${t}`); }
  for (const c of sim._cars()) {
    const t = tileOf(c.x, c.y);
    if (t === kinds.WATER || t === kinds.PROP || (c.role === 'traffic' && (t === kinds.SAND || t === kinds.QUAY))) walkWrong.push(`${code}: ${c.role} car on ${t}`);
  }
}
ok(walkWrong.length === 0, 'peds accept sand and quay, never sea or props' + (walkWrong.length ? ': ' + [...new Set(walkWrong)].slice(0, 6).join(', ') : ''));

console.log('3) residential and industrial looks');
const LOOK_STATS = `(() => {
  const stats = { houses: 0, buildings: 0, apartments: 0, wrongApartments: 0, trees: 0, courts: 0, industrialTrees: 0, wrongIndustrial: 0, industrialBuildings: 0 };
  for (const b of bldgs) {
    if (b.district === RESIDENTIAL) {
      stats.buildings++;
      if (b.style === 'house') stats.houses++;
      if (b.style === 'apartment') { stats.apartments++; if (b.lift !== 11) stats.wrongApartments++; }
    } else if (b.district === INDUSTRIAL || b.district === PORT) {
      stats.industrialBuildings++;
      if (b.style !== 'warehouse' && b.style !== 'workshop') stats.wrongIndustrial++;
    }
  }
  for (let y = 0; y < MAP_H; y++) for (let x = 0; x < MAP_W; x++) {
    const bx = Math.floor(x / PERIOD), by = Math.floor(y / PERIOD), district = districtAt(bx, by), t = grid[gi(x, y)];
    if (blockCat(bx, by) !== BUILD_CAT) continue;
    if (district === RESIDENTIAL) { if (t === TREE) stats.trees++; else if (t === COURT) stats.courts++; }
    else if (district === INDUSTRIAL && t === TREE) stats.industrialTrees++;
  }
  return stats;
})()`;
const residentialStats = [], industrialStats = [];
for (const [code, { run, districts }] of Object.entries(loaded)) {
  const present = new Set(districts.grid);
  if (!present.has(RESIDENTIAL) && !present.has(INDUSTRIAL) && !present.has(PORT)) continue;
  const stats = run(LOOK_STATS);
  if (present.has(RESIDENTIAL)) residentialStats.push({ code, ...stats });
  if (present.has(INDUSTRIAL) || present.has(PORT)) industrialStats.push({ code, ...stats });
}
const houseShares = residentialStats.map(s => s.houses / s.buildings);
const treeShares = residentialStats.map(s => s.trees / (s.trees + s.courts));
const shareRange = shares => `${Math.min(...shares).toFixed(2)}-${Math.max(...shares).toFixed(2)}`;
ok(residentialStats.length > 0 && residentialStats.every(s => s.buildings > 0) && houseShares.every(share => share >= 0.6),
  `residential: houses >= 60% of buildings (${residentialStats.length} codes, ${shareRange(houseShares)})`);
ok(residentialStats.every(s => s.apartments > 0), 'every residential code has apartments');
ok(residentialStats.every(s => s.wrongApartments === 0), 'residential apartments all at lift 11');
const STOREY_LIFT_AUDIT = `(() => {
  const baseLift = { apartment: 11, tower: 16 }, audit = { tall: 0, wrong: 0 };
  for (const b of bldgs) {
    if (b.district === RESIDENTIAL || !(b.style in baseLift)) continue;
    audit.tall++;
    if (![0, 4, 8].includes(b.lift - baseLift[b.style])) audit.wrong++;
  }
  return audit;
})()`;
const storeyAudits = Object.values(loaded).map(({ run }) => run(STOREY_LIFT_AUDIT));
ok(storeyAudits.some(a => a.tall > 0) && storeyAudits.every(a => a.wrong === 0), 'apartment and tower storey variation is always 0, 4 or 8');
ok(residentialStats.every(s => s.trees + s.courts > 0) && treeShares.every(share => share >= 0.18 && share <= 0.32),
  `residential courts: trees 18-32% (${shareRange(treeShares)})`);
ok(industrialStats.length > 0 && industrialStats.every(s => s.wrongIndustrial === 0 && s.industrialBuildings > 0),
  `industrial and port buildings are warehouse or workshop (${industrialStats.length} codes, ${industrialStats.reduce((sum, s) => sum + s.industrialBuildings, 0)} buildings)`);
ok(industrialStats.every(s => s.industrialTrees === 0), 'no TREE in built-up industrial cells');

console.log('4) chinatown');
const CHINA_BUILDINGS = `(() => {
  const stats = { buildings: 0, wrong: 0 };
  for (const b of bldgs) {
    if (b.district !== CHINATOWN) continue;
    stats.buildings++;
    if (b.kind !== CHINA_KIND || (b.style !== 'pagoda' && b.style !== 'chinashop')) stats.wrong++;
  }
  return stats;
})()`;
const CHINA_GATE = `(() => {
  if (!chinaGate) return null;
  const tileOf = point => tileAt(Math.floor(point.x / T), Math.floor(point.y / T));
  const distanceToGate = node => Math.hypot(node.x - chinaGate.x, node.y - chinaGate.y);
  const junction = nodes.reduce((best, node) => distanceToGate(node) < distanceToGate(best) ? node : best);
  const leftTile = tileOf(chinaGate.left), rightTile = tileOf(chinaGate.right);
  return {
    onRoad: tileOf(chinaGate) === ROAD, pillarsOnSidewalk: leftTile === SIDEWALK && rightTile === SIDEWALK,
    pillarsPassable: !solidTile(Math.floor(chinaGate.left.x / T), Math.floor(chinaGate.left.y / T)) && !solidTile(Math.floor(chinaGate.right.x / T), Math.floor(chinaGate.right.y / T)),
    junctionDistrict: districtAt(Math.floor(junction.x / T / PERIOD), Math.floor(junction.y / T / PERIOD)),
    gateDistance: distanceToGate(junction) / T,
  };
})()`;
const chinaBuildingStats = [], gateWrong = [];
for (const [code, { run, districts }] of Object.entries(loaded)) {
  const hasChinatown = districts.grid.includes(CHINATOWN), gate = run(CHINA_GATE);
  if (hasChinatown) chinaBuildingStats.push({ code, ...run(CHINA_BUILDINGS) });
  if (hasChinatown !== (gate !== null)) gateWrong.push(`${code}: gate ${gate !== null} but chinatown ${hasChinatown}`);
  else if (gate && !(gate.onRoad && gate.pillarsOnSidewalk && gate.pillarsPassable && gate.junctionDistrict === CHINATOWN && Math.abs(gate.gateDistance - 4.5) < 0.01)) gateWrong.push(`${code}: ${JSON.stringify(gate)}`);
}
ok(chinaBuildingStats.length > 0 && chinaBuildingStats.every(s => s.buildings > 0 && s.wrong === 0),
  `chinatown buildings are pagoda or chinashop (${chinaBuildingStats.length} codes, ${chinaBuildingStats.reduce((sum, s) => sum + s.buildings, 0)} buildings)`);
ok(gateWrong.length === 0, 'paifang: present exactly with a chinatown, on the road, pillars on passable sidewalk, junction in chinatown' + (gateWrong.length ? ': ' + gateWrong.slice(0, 4).join('; ') : ''));

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
