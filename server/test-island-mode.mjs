import vm from 'node:vm';
import runtime from './sim-runtime.js';
import { readSource, extractTopLevel } from './render-test-kit.mjs';
import { worldSize } from './run-validate.js';

const { createRoomSim } = runtime;

let pass = 0, fail = 0;
const ok = (cond, msg) => { if (cond) { pass++; console.log('  OK ', msg); } else { fail++; console.log('  XX FAIL:', msg); } };

const T = 32, ISLAND_TILES = 1536, WATER = 5, ROAD = 0, GRASS = 3, ISLAND_CODE = 'ISLAND';
const islandOptions = { timeout: 30000 };

const island = createRoomSim(ISLAND_CODE, islandOptions);
const info = island.worldInfo();
ok(info.worldW === ISLAND_TILES * T && info.worldH === ISLAND_TILES * T, 'island map is 1536x1536');
ok(info.isIsland === true, 'the island code turns island mode on');

let borderIsSea = true;
for (let i = 0; i < ISLAND_TILES; i++) {
  const last = ISLAND_TILES - 1;
  if (island._tileAt(i, 0) !== WATER || island._tileAt(i, last) !== WATER || island._tileAt(0, i) !== WATER || island._tileAt(last, i) !== WATER) borderIsSea = false;
}
ok(borderIsSea, 'the map border is sea');

const centre = ISLAND_TILES / 2;
ok(island._tileAt(centre, centre) === GRASS, 'the centre of the island is land');
ok(island._tileAt(centre + 590, centre) !== WATER && island._tileAt(centre + 610, centre) === WATER, 'the land disc has a radius of 600 tiles');

const { nodes, edges } = island._roadGraph();
ok(nodes.length === 4 && edges.length === 4, 'the placeholder loop has 4 junctions and 4 streets');
ok(edges.every(e => nodes[e.a].x === nodes[e.b].x || nodes[e.a].y === nodes[e.b].y), 'every loop street is axis-aligned');
ok(island._tileAt(centre + 300, centre) === ROAD && island._tileAt(centre, centre - 300) === ROAD, 'the loop is paved at radius 300');

const again = createRoomSim(ISLAND_CODE, islandOptions);
ok(island._worldDigest() === again._worldDigest(), 'island generation is deterministic');

ok(createRoomSim('PABC12').worldInfo().isIsland === false, 'P never becomes the island');
ok(createRoomSim('GABC12').worldInfo().isIsland === false, 'G never becomes the island');
ok(createRoomSim('XABCD').worldInfo().isIsland === false, 'X never becomes the island');

const hostSource = readSource('ui/ui-host.js');
const sizedRoomCodeContext = vm.createContext({ Math });
vm.runInContext(extractTopLevel(hostSource, 'makeSizedRoomCode'), sizedRoomCodeContext);
const sizedCodeLeaksIsland = ['P', 'M', 'G'].some(size => {
  for (let draw = 0; draw < 500; draw++) {
    if (!/^[PMG]/.test(vm.runInContext(`makeSizedRoomCode('${size}')`, sizedRoomCodeContext))) return true;
  }
  return false;
});
ok(!sizedCodeLeaksIsland, 'makeSizedRoomCode never returns I');
ok(vm.runInContext("makeSizedRoomCode('I')", sizedRoomCodeContext)[0] === 'P', 'makeSizedRoomCode refuses the island size letter');

const coreSource = readSource('core/core.js');
const generatorStart = coreSource.indexOf('ROOM_FROM_URL || ') + 'ROOM_FROM_URL || '.length;
const generatorSource = coreSource.slice(generatorStart, coreSource.indexOf(';\nconst random =', generatorStart));
const anonymousStartsWithIsland = Array.from({ length: 500 }, () => vm.runInContext(generatorSource, vm.createContext({ Math }))).some(code => code[0] === 'I');
ok(!anonymousStartsWithIsland, 'anonymous codes never start with I');

ok(worldSize(ISLAND_CODE).w === ISLAND_TILES * T && worldSize(ISLAND_CODE).h === ISLAND_TILES * T, 'world size I is known to the server');

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
