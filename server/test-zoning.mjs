import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import runtime from './sim-runtime.js';
import { createRequire } from 'node:module';
import {
  MIXED, RESIDENTIAL, INDUSTRIAL, CHINATOWN, PORT, DOWNTOWN, PERIOD, THEME_NAMES, CODES,
  loadCity, readDistricts, listWrong, describe, loadAllCities, createChecker,
} from './districts-test-helpers.mjs';
const { buildSimWorkerBundle } = createRequire(import.meta.url)('../build-sim-worker.js');
const { ok, finish } = createChecker();

const G_BANDS = { [DOWNTOWN]: [0.08, 0.16], [RESIDENTIAL]: [0.25, 0.45], [INDUSTRIAL]: [0.12, 0.25], [CHINATOWN]: [0.05, 0.12], [MIXED]: [0.15, 0.35] };
const widenBands = (bands, points) => Object.fromEntries(Object.entries(bands).map(([id, [low, high]]) => [id, [Math.max(0, low - points), high + points]]));
const SHARE_BANDS = { P: widenBands(G_BANDS, 0.05), M: G_BANDS, G: G_BANDS };
const INCOMPATIBLE = [[RESIDENTIAL, INDUSTRIAL], [RESIDENTIAL, PORT], [DOWNTOWN, INDUSTRIAL], [DOWNTOWN, PORT], [CHINATOWN, INDUSTRIAL]];
const clash = (a, b) => INCOMPATIBLE.some(([p, q]) => (a === p && b === q) || (a === q && b === p));
const onIsland = (island, bx, by) => !!island && bx * PERIOD <= island.x1 && bx * PERIOD + PERIOD - 1 >= island.x0 && by * PERIOD <= island.y1 && by * PERIOD + PERIOD - 1 >= island.y0;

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

console.log('1) zoning');
const loaded = loadAllCities();
const present = (code, id) => loaded[code].districts.grid.includes(id);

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
const paintedArena = arenaSeed && loadCity('PROOM5', JSON.stringify({ v: 1, name: 'Painted', size: 'P', seed: arenaSeed, edits: { roads: [], blocks: [[...paintedCell, 'residential']], landmarks: [] } })).run;
const paintedKept = !!paintedArena && paintedArena(`(() => {
  const [bx, by] = ${JSON.stringify(paintedCell)};
  const around = [[1, 0], [-1, 0], [0, 1], [0, -1]].map(([dx, dy]) => districtAt(bx + dx, by + dy));
  return districtAt(bx, by) === RESIDENTIAL && arenaPaintedCells[by * DISTRICT_COLS + bx] === 1 && !around.includes(INDUSTRIAL);
})()`);
ok(paintedKept, `arena painted cell kept (seed ${arenaSeed}, cell ${paintedCell})`);

const downtownSeed = readDistricts(loadCity('PDST000').run).seeds.find(seed => seed.id === DOWNTOWN);
const paintedSeedArena = loadCity('PROOM6', JSON.stringify({ v: 1, name: 'Painted seed', size: 'P', seed: 'DST000', edits: { roads: [], blocks: [[downtownSeed.bx, downtownSeed.by, 'mixed']], landmarks: [] } })).run;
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

finish();
