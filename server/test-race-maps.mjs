import crypto from 'node:crypto';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import { loadCity, cityDigest } from './arena-test-kit.mjs';
import { bootRealPage } from './page-boot-test-kit.mjs';
import { arenaOf, buildRaceMapCity, tileAtColumnRow, withoutObstacles } from './tools/race-map-city.mjs';
import { generateRaceMap } from './tools/gen-race-map.mjs';
import { raceMapFigures } from './tools/race-map-figures.mjs';

const require = createRequire(import.meta.url);
const { buildRaceCity, raceArenaJson, RACE_CODES } = require('./race-cities.js');
const { createRoomSim, SIM_FILES } = require('./sim-runtime.js');
const { loadPureScript } = require('./pure-scripts.js');
const { RACE_MAPS, RACE_OBSTACLE_KINDS, raceMapFor } = loadPureScript('race/race-maps.js', ['RACE_MAPS', 'RACE_OBSTACLE_KINDS', 'raceMapFor']);
const { RACE_CATALOGUE, raceId } = loadPureScript('race/race-track.js', ['RACE_CATALOGUE', 'raceId']);

let pass = 0, fail = 0;
const ok = (condition, message) => {
  if (condition) { pass++; console.log('  OK ', message); } else { fail++; console.log('  XX FAIL:', message); }
};
const plain = value => JSON.parse(JSON.stringify(value));
const shortHash = data => crypto.createHash('sha256').update(data).digest('hex').slice(0, 16);

function raceMapHash({ arena, obstacles }) {
  return shortHash(JSON.stringify([arena.name, arena.size, arena.seed, arena.edits.roads, arena.edits.blocks, arena.edits.landmarks, obstacles]));
}

const RELEASED_MAPS = [
  { code: 'MTYRE9', index: 4, name: 'Tyre Yard', seed: 'RUBBER', columnsKept: [0, 2, 5, 7], rowsKept: [0, 3, 7, 11, 15], mapHash: 'e058fe99b6f84bcb', tilesHash: '5a52c06ffbb95c33', trackHash: '025ca7abb522ef2f' },
  { code: 'MWEAV7', index: 5, name: 'Weaver', seed: 'LANTERN', columnsKept: [0, 3, 7], rowsKept: [0, 3, 5, 7, 9, 12, 15], mapHash: '93caba1a6011ca15', tilesHash: '4a4fe0914b4be027', trackHash: 'e5cb64bc9ba61cd4' },
];
const TRACKS_BEFORE_THE_MAPS = [
  { code: 'PHRBR2', tilesHash: '1fcf89790f622253', trackHash: '116770282355cc31' },
  { code: 'MTWN42', tilesHash: '7129827f88701ac9', trackHash: '97eb18626a574635' },
  { code: 'GRNG72', tilesHash: '422e223390f13cbd', trackHash: '47bfa46560b2c7c3' },
  { code: 'MBRDG9', tilesHash: '5f59850cf7427117', trackHash: 'f4c63be4ce6dfaf9' },
];
const RACE_CAR_MARGIN = 8, FREE_LANE_MIN = 64, KEEP_CLEAR_MIN = 300, FREE_TILES_ACROSS_MIN = 2;

function checkTargets(released, map) {
  const { code, index } = released;
  const defaultCity = buildRaceMapCity(code, arenaOf('Default', map.arena.seed, []));
  const bareCity = buildRaceMapCity(code, withoutObstacles(map.arena));
  const track = bareCity.track(index);
  ok(map.obstacles.every(([column, row]) => tileAtColumnRow(bareCity, column, row) === bareCity.tileKinds.road), `${code}: every obstacle stands on a road tile`);
  ok(map.obstacles.every(([, , kind]) => RACE_OBSTACLE_KINDS.includes(kind)), `${code}: only known obstacle kinds`);
  ok(new Set(map.obstacles.map(([column, row]) => column + ':' + row)).size === map.obstacles.length, `${code}: no obstacle twice`);
  const figures = raceMapFigures(defaultCity, bareCity, track, map.obstacles);
  const { nearest } = figures;
  ok(figures.junctionsRemoved >= 0.75, `${code}: junctions ${figures.junctionsBefore} -> ${figures.junctionsAfter}`);
  ok(figures.medianStraightTiles >= 48, `${code}: median straight ${figures.medianStraightTiles.toFixed(1)} tiles`);
  ok(figures.trackLength >= 12000 && figures.trackLength <= 30000 && figures.checkpoints >= 8 && figures.checkpoints <= 12, `${code}: track ${Math.round(figures.trackLength)} px, ${figures.checkpoints} checkpoints`);
  ok(figures.clusterSpacing >= 600 && figures.clusterSpacing <= 900, `${code}: ${figures.clusters} clusters, one every ${Math.round(figures.clusterSpacing)} px`);
  ok(figures.clusterSides.every((side, step) => step === 0 || side !== figures.clusterSides[step - 1]), `${code}: clusters alternate sides`);
  ok(figures.blockedMax <= 2, `${code}: at most ${figures.blockedMax} road tiles blocked across`);
  ok(figures.freeLaneMin >= Math.max(FREE_LANE_MIN, bareCity.carBox + 2 * RACE_CAR_MARGIN), `${code}: free lane ${figures.freeLaneMin} px for a ${bareCity.carBox} px car box`);
  ok(Math.min(nearest.start, nearest.checkpoints, nearest.junctions) >= KEEP_CLEAR_MIN, `${code}: start, checkpoints and junctions stay clear (${Object.values(nearest).map(Math.floor)})`);
}

function streetLine(tileAt, isStreet, [tx, ty], dx, dy) {
  let reach = 0;
  while (isStreet(tileAt(tx - dx * (reach + 1), ty - dy * (reach + 1)))) reach++;
  const line = [];
  for (let step = -reach; isStreet(tileAt(tx + dx * step, ty + dy * step)); step++) line.push(tileAt(tx + dx * step, ty + dy * step));
  return line;
}

function checkFreeRoadBesideObstacles({ code, index }, map) {
  const sim = createRoomSim(code, { arenaJson: raceArenaJson(code) });
  const { ROAD, PROP } = sim._tileKinds();
  const isStreet = tile => tile === ROAD || tile === PROP;
  const freeTilesAcross = map.obstacles.map(obstacle => {
    const lines = [[1, 0], [0, 1]].map(([dx, dy]) => streetLine(sim._tileAt, isStreet, obstacle, dx, dy));
    const across = lines[0].length < lines[1].length ? lines[0] : lines[1];
    return Math.max(...across.map(tile => tile === ROAD ? 'r' : 'p').join('').split('p').map(run => run.length));
  });
  ok(Math.min(...freeTilesAcross) >= FREE_TILES_ACROSS_MIN, `${code}: at least ${Math.min(...freeTilesAcross)} free road tiles side by side at each of the ${freeTilesAcross.length} obstacles`);
  const bareTrack = buildRaceMapCity(code, withoutObstacles(map.arena)).track(index);
  ok(JSON.stringify(bareTrack) === JSON.stringify(buildRaceCity(index).track), `${code}: the obstacles do not move the track`);
}

function checkSameCityEverywhere({ code, index }, map) {
  const arenaJson = raceArenaJson(code);
  const page = bootRealPage({ runConfig: { mode: 'race', roomCode: code, race: index, ghost: 'none', mutators: [] } });
  const simDigest = cityDigest(loadCity(code, arenaJson).run);
  ok(cityDigest(page.read) === simDigest, `${code}: page order and sim order build the same city`);
  const simView = createRoomSim(code, { arenaJson }).cityView();
  const { view } = buildRaceCity(index);
  const roomTiles = Uint8Array.from({ length: view.columns * view.rows }, (_, tile) => simView.tileAt(tile % view.columns, Math.floor(tile / view.columns)));
  ok(shortHash(roomTiles) === shortHash(view.tiles), `${code}: room sim and race check build the same grid`);
  ok(page.read('ACTIVE_ARENA_ID') === null && page.read(`activeRaceMap() === RACE_MAPS.${code}`), `${code}: the page of the race holds the map and is no arena room`);
  const obstaclesJson = JSON.stringify(map.obstacles);
  ok(page.read(`${obstaclesJson}.every(([tx, ty, kind]) => raceObstacleAt(tx, ty) === kind && solidTile(tx, ty))`), `${code}: every obstacle is solid and known by kind`);
  ok(JSON.stringify(plain(page.read('raceState.track.path'))) === JSON.stringify(buildRaceCity(index).track.path), `${code}: the page races on the track of the server`);
}

function checkNoObstaclesElsewhere({ code }, map) {
  const playerArena = { ...plain(map.arena), name: 'My own arena' };
  const cities = { 'the default city of the code': loadCity(code), 'a player arena on the code': loadCity(code, JSON.stringify(playerArena)) };
  for (const [label, { run }] of Object.entries(cities)) {
    ok(run('activeRaceMap()') === null && run(`${JSON.stringify(map.obstacles)}.every(([tx, ty]) => raceObstacleAt(tx, ty) === null)`), `${code}: ${label} has no obstacles`);
  }
}

console.log('1) released maps');
ok(JSON.stringify(Object.keys(RACE_MAPS)) === JSON.stringify(RELEASED_MAPS.map(({ code }) => code)), 'every map is listed here');
ok(raceMapFor('PHRBR2') === null && raceMapFor('constructor') === null, 'a code without a map gives null');
ok(JSON.stringify(RELEASED_MAPS.map(({ index }) => RACE_CATALOGUE[index].time)) === JSON.stringify(['day', 'night']), 'one map by day and one by night');
for (const released of RELEASED_MAPS) {
  const { code, index, mapHash, tilesHash, trackHash } = released;
  console.log(`2) ${code}`);
  const map = plain(raceMapFor(code));
  ok(RACE_CATALOGUE[index].code === code, `${code}: the tool index is the catalogue index`);
  ok(map.arena.size === 'M' && map.arena.v === 1, `${code}: size M, arena format 1`);
  checkTargets(released, map);
  const generated = generateRaceMap(released);
  ok(raceMapHash(generated) === raceMapHash(map), `${code}: the tool gives the released map again`);
  ok(raceMapHash(map) === mapHash, `${code}: frozen map ${raceMapHash(map)}`);
  const { view, track } = buildRaceCity(index);
  ok(shortHash(view.tiles) === tilesHash && shortHash(JSON.stringify(track)) === trackHash, `${code}: frozen city ${shortHash(view.tiles)} ${shortHash(JSON.stringify(track))}`);
  checkFreeRoadBesideObstacles(released, map);
  checkSameCityEverywhere(released, map);
  checkNoObstaclesElsewhere(released, map);
}

console.log('3) the four tracks from before');
TRACKS_BEFORE_THE_MAPS.forEach(({ code, tilesHash, trackHash }, index) => {
  const { view, track } = buildRaceCity(index);
  ok(RACE_CODES[index] === code && raceId(code, index) === `race:${code}:${index}:v2` && raceArenaJson(code) === undefined, `${code}: same place in the catalogue, same board id`);
  ok(shortHash(view.tiles) === tilesHash && shortHash(JSON.stringify(track)) === trackHash, `${code}: same city and same track`);
});

console.log('4) load order');
const source = relPath => fs.readFileSync(new URL('../' + relPath, import.meta.url), 'utf8');
const SIM_ORDER = "'runs/mutators.js', 'race/race-maps.js', 'core/i18n.js'";
ok(['server/sim-runtime.js', 'js/sim-worker.js'].every(file => source(file).includes(SIM_ORDER)) && SIM_FILES.includes('race/race-maps.js'), 'sim lists load the maps after the mutators and before i18n');
const pageAt = file => source('index.html').indexOf(`js/${file}`);
ok(pageAt('race/race-maps.js') > pageAt('race/race-track.js') && pageAt('race/race-maps.js') < pageAt('core/i18n.js') && pageAt('race/race-maps.js') < pageAt('arena/arena-boot.js'), 'the page loads the maps before the arena boot');

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
