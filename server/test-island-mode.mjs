import vm from 'node:vm';
import runtime from './sim-runtime.js';
import { readSource, extractTopLevel } from './render-test-kit.mjs';
import { worldSize } from './run-validate.js';

const { createRoomSim } = runtime;

let pass = 0, fail = 0;
const ok = (cond, msg) => { if (cond) { pass++; console.log('  OK ', msg); } else { fail++; console.log('  XX FAIL:', msg); } };

const T = 32, ISLAND_W = 736, ISLAND_H = 896, WATER = 5, ISLAND_CODE = 'ISLAND';
const islandOptions = { timeout: 30000 };

const island = createRoomSim(ISLAND_CODE, islandOptions);
const info = island.worldInfo();
ok(info.worldW === ISLAND_W * T && info.worldH === ISLAND_H * T, 'island map is 736x896');
ok(info.isIsland === true, 'the island code turns island mode on');

let borderIsSea = true;
for (let x = 0; x < ISLAND_W; x++) if (island._tileAt(x, 0) !== WATER || island._tileAt(x, ISLAND_H - 1) !== WATER) borderIsSea = false;
for (let y = 0; y < ISLAND_H; y++) if (island._tileAt(0, y) !== WATER || island._tileAt(ISLAND_W - 1, y) !== WATER) borderIsSea = false;
ok(borderIsSea, 'the map border is sea');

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

ok(worldSize(ISLAND_CODE).w === ISLAND_W * T && worldSize(ISLAND_CODE).h === ISLAND_H * T, 'world size I is known to the server');

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
