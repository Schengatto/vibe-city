import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { loadCity, cityDigest } from './arena-test-kit.mjs';

const require = createRequire(import.meta.url);
const ROOT_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const { createRoomSim } = require('./sim-runtime.js');
const { buildSimWorkerBundle } = require('../build-sim-worker.js');

let pass = 0, fail = 0;
const ok = (cond, msg) => { if (cond) { pass++; console.log('  OK ', msg); } else { fail++; console.log('  XX FAIL:', msg); } };

const arenaDef = edits => ({ v: 1, name: 'Grid parity', size: 'P', seed: 'GRIDP1', edits: { roads: [], blocks: [], landmarks: [], ...edits } });
const editedJson = JSON.stringify(arenaDef({ roads: [[9, 10, 0]], blocks: [[3, 3, 'park'], [6, 5, 'plaza']] }));
const WORKER_BUNDLE = new vm.Script(buildSimWorkerBundle(ROOT_DIR), { filename: 'sim-worker-bundle.js' });

function workerCity(roomCode, arenaJson) {
  const scope = {
    location: { hash: '#room=' + roomCode }, name: roomCode, navigator: { userAgent: 'fake-worker' },
    postMessage: () => {}, WebSocket: class {}, TextEncoder, TextDecoder, performance, console,
    setTimeout, clearTimeout, setInterval: () => 0, clearInterval: () => {}, ARENA_JSON: arenaJson,
  };
  scope.self = scope;
  vm.createContext(scope);
  WORKER_BUNDLE.runInContext(scope, { timeout: 5000 });
  return { run: expression => vm.runInContext(expression, scope) };
}

function roomSimCity(roomCode, arenaJson) {
  const sim = createRoomSim(roomCode, { arenaJson });
  return { run: expression => sim.worldInfo.constructor(`return (${expression});`)(), sim };
}

const throwsUndecodable = load => {
  try { load(); } catch (error) { return String(error.message).includes('does not decode'); }
  return false;
};

const pageDigest = cityDigest(loadCity('ROOMA1', editedJson).run);
const plainDigest = cityDigest(loadCity('ROOMA1', JSON.stringify(arenaDef({}))).run);
ok(pageDigest !== plainDigest, 'the edits change the city (non-trivial arena)');
ok(cityDigest(loadCity('XQ7Z9K', editedJson).run) === pageDigest, 'page loader: two room codes give the same grid');

const worker = workerCity('WRK001', editedJson);
ok(worker.run('ACTIVE_ARENA !== null && CITY_CODE === "PGRIDP1"'), 'worker bundle decodes the arena');
ok(cityDigest(worker.run) === pageDigest, 'worker bundle gives the page grid');

const roomSim = roomSimCity('SIM001', editedJson);
ok(roomSim.run('ACTIVE_ARENA !== null && ROOM_CODE === "SIM001"'), 'room sim keeps its room code and decodes the arena');
ok(cityDigest(roomSim.run) === pageDigest, 'createRoomSim with arenaJson gives the page grid');
ok(roomSim.sim.worldInfo().sig === worker.run('__sim.worldInfo().sig'), 'room sim and worker report the same world signature');

const roomCodeSim = roomSimCity('SIM001');
ok(roomCodeSim.run('ACTIVE_ARENA === null') && cityDigest(roomCodeSim.run) === cityDigest(loadCity('SIM001').run), 'createRoomSim without arenaJson keeps the room-code city');

ok(throwsUndecodable(() => createRoomSim('SIM002', { arenaJson: '{' })), 'createRoomSim throws on an undecodable arena');
ok(throwsUndecodable(() => createRoomSim('SIM002', { arenaJson: JSON.stringify({ ...arenaDef({}), v: 2 }) })), 'createRoomSim throws on an unknown arena version');
ok(throwsUndecodable(() => workerCity('WRK002', '{')), 'worker bundle throws on an undecodable arena');

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
