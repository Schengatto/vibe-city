import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import vm from 'node:vm';
import { createRequire } from 'node:module';
import { drivenLog } from './race-test-kit.mjs';

const require = createRequire(import.meta.url);
let pass = 0, fail = 0;
const ok = (condition, message) => {
  if (condition) { pass++; console.log('  OK ', message); } else { fail++; console.log('  XX FAIL:', message); }
};

const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'lc-race-validate-'));
process.env.BOARDS_FILE = path.join(TMP, 'boards.json');
process.env.GHOSTS_FILE = path.join(TMP, 'ghosts.json');
process.env.TRUST_PROXY = '1';

const boards = require('./boards.js');
const api = require('./http-api.js');
const ghostStore = require('./ghost-store.js');
const { buildRaceCities, raceCity, raceArenaJson, RACE_CODES } = require('./race-cities.js');
const { validatorFor, framesToMs } = require('./run-validate.js');
require('./validators');
const { checkStart, validateRace, RACE_BOARD_IDS } = require('./validators/race.js');
const { createRoomSim, BUNDLE, JS_DIR } = require('./sim-runtime.js');
const { makeSimStubs } = require(path.join(JS_DIR, 'sim/sim-stubs.js'));
const { PURE_FILES } = require('./pure-scripts.js');

const clientTrack = (code, index) => {
  const arenaJson = raceArenaJson(code);
  const context = makeSimStubs(code, 900, { setTimeout, clearTimeout, setInterval, clearInterval });
  if (arenaJson) context.ARENA_JSON = arenaJson;
  vm.createContext(context);
  vm.runInContext(BUNDLE, context, { timeout: 5000 });
  return JSON.stringify(context.raceTrack(createRoomSim(code, { arenaJson }).cityView(), code, index));
};
const raceRun = (index, startedAt, extra = {}) => ({ mode: 'race', roomCode: RACE_CODES[index], race: index, mutators: [], startedAt, nonce: 'n', ...extra });
const finishAt = (startedAt, log) => startedAt + framesToMs(log.frames) + 3000 + 500;
const submitRace = (index, name, log, startedAt = Date.UTC(2026, 11, 1)) => {
  const verdict = validateRace({ run: raceRun(index, startedAt), log, name, now: finishAt(startedAt, log) });
  if (verdict.ok) verdict.boards.forEach(boardId => boards.submit(boardId, { name, value: verdict.value, ms: verdict.ms, meta: verdict.meta }));
  return verdict;
};

console.log('1) wiring');
ok(PURE_FILES.includes('race/ghost.js') && PURE_FILES.includes('race/race-track.js'), 'ghost.js and race-track.js are pure files');
ok(validatorFor('race').maxLogBytes === 20000, 'race log capped at 20000 bytes');
ok(api.BUCKET_RATES.ghosts.perMinute === 20 && api.BUCKET_RATES.ghosts.burst === 5, 'ghosts bucket 20 per minute, burst 5');
ok(RACE_CODES.length === 6 && RACE_BOARD_IDS[0] === `race:${RACE_CODES[0]}:0:v2`, 'one board id per catalogue race');

console.log('2) city build');
ok(checkStart({ roomCode: RACE_CODES[0], race: 0, mutators: [] }).error === 'race_unknown', 'race_unknown before the build');
let scheduled = 0;
const building = buildRaceCities(callback => { scheduled++; setImmediate(callback); });
ok(raceCity(0) === null && scheduled === 1, 'nothing built synchronously');
ok((await building) === 6 && scheduled === 7, 'six cities, one per setImmediate');
ok(buildRaceCities() === building, 'build runs once');
RACE_CODES.forEach((code, index) => {
  const city = raceCity(index);
  ok(city.view.tiles instanceof Uint8Array && city.view.tiles.length === city.view.columns * city.view.rows, `${code}: Uint8Array tile grid`);
  ok(city.view.worldW === city.view.columns * city.view.tilePx, `${code}: grid covers the world`);
  ok(JSON.stringify(city.track) === clientTrack(code, index), `${code}: server track equals the client track`);
});

console.log('3) checkStart');
ok(checkStart({ roomCode: RACE_CODES[1], race: 1, mutators: [] }).ok === true, 'catalogue race accepted');
ok(checkStart({ roomCode: RACE_CODES[1], race: 1 }).ok === true, 'missing mutators accepted');
ok(checkStart({ roomCode: RACE_CODES[1], race: 6, mutators: [] }).error === 'race_unknown', 'index outside the catalogue refused');
ok(checkStart({ roomCode: RACE_CODES[1], race: 2, mutators: [] }).error === 'race_unknown', 'room code of another race refused');
ok(checkStart({ roomCode: RACE_CODES[1], mutators: [] }).error === 'race_unknown', 'missing index refused');
ok(checkStart({ roomCode: RACE_CODES[1], race: 1, mutators: ['tightClock'] }).error === 'mutators_not_allowed', 'mutators refused');

console.log('4) validateRace on the real tracks');
RACE_CODES.forEach((code, index) => {
  const { track, view } = raceCity(index);
  const log = drivenLog(track, undefined, undefined, view.solidTiles.length > 1 ? view : null);
  const startedAt = Date.UTC(2026, 11, 1);
  const verdict = validateRace({ run: raceRun(index, startedAt), log, name: 'Probe', now: finishAt(startedAt, log) });
  ok(verdict.ok === true, `${code}: ghost driven along the track accepted (${verdict.reason || 'ok'})`);
  ok(verdict.value === Math.round(framesToMs(log.frames)) && verdict.boards[0] === `race:${code}:${index}:v2`, `${code}: value in ms on race:${code}:${index}:v2`);
  ok(JSON.stringify(verdict.meta) === JSON.stringify({ splits: log.splits }), `${code}: meta carries the splits`);
});
{
  const log = drivenLog(raceCity(0).track);
  const startedAt = Date.UTC(2026, 11, 1);
  const reasonAt = (run, now) => validateRace({ run, log, name: 'Probe', now }).reason;
  ok(reasonAt(raceRun(0, startedAt), finishAt(startedAt, log) - 6000) === 'elapsed', 'short elapsed time refused');
  ok(reasonAt(raceRun(0, startedAt), finishAt(startedAt, log) + 301_000) === 'elapsed', 'elapsed past the pause budget refused');
  ok(reasonAt(raceRun(0, startedAt, { race: 9 }), finishAt(startedAt, log)) === 'race_unknown', 'unknown race refused');
  ok(reasonAt(raceRun(0, startedAt, { roomCode: RACE_CODES[1] }), finishAt(startedAt, log)) === 'race_unknown', 'race on the wrong city refused');
  ok(reasonAt(raceRun(0, startedAt, { mutators: ['tightClock'] }), finishAt(startedAt, log)) === 'mutators', 'run with mutators refused');
  ok(reasonAt(raceRun(1, startedAt, { roomCode: RACE_CODES[1] }), finishAt(startedAt, log)) !== undefined, 'ghost of another track refused');
}

ghostStore._reset();
console.log('5) board kind and world top-2 ghosts');
{
  const boardId = RACE_BOARD_IDS[3];
  ok(boards.top(boardId).order === 'asc', 'race board ranks ascending');
  for (let entry = 0; entry < 101; entry++) boards.submit(boardId, { name: `p${entry}`, value: 100_000 + entry });
  ok(boards.top(boardId, 500).total === 100, 'race board keeps 100 entries');
  boards.sweep(Date.now() + 3650 * 86_400_000);
  ok(boards.listBoards('race:').includes(boardId), 'race board kept forever');
  const track = raceCity(2).track;
  const ghostNames = () => ghostStore.ghostsFor(RACE_BOARD_IDS[2]).map(entry => entry.name).join();
  ok(submitRace(2, 'Steady', drivenLog(track, 5.5)).ok && ghostNames() === 'Steady', 'first run stores the ghost');
  ok(submitRace(2, 'Slow', drivenLog(track, 5)).ok && ghostNames() === 'Steady,Slow', 'second name becomes the #2 ghost');
  ok(submitRace(2, 'Slower', drivenLog(track, 4.5)).ok && ghostNames() === 'Steady,Slow', 'a third, slower name stores no ghost');
  const fastLog = drivenLog(track);
  ok(submitRace(2, 'Fast', fastLog).ok && ghostNames() === 'Fast,Steady', 'new #1 pushes the old #2 out');
  ok(ghostStore.ghostsFor(RACE_BOARD_IDS[2])[0].ghost === fastLog.ghost && ghostStore.ghostsFor(RACE_BOARD_IDS[2])[0].splits.length > 0, 'the stored ghost keeps the log and its splits');
  const steadyBefore = ghostStore.ghostsFor(RACE_BOARD_IDS[2])[1].ghost;
  ok(submitRace(2, 'steady', drivenLog(track, 5)).ok && ghostStore.ghostsFor(RACE_BOARD_IDS[2])[1].ghost === steadyBefore, 'a slower run of the same name keeps its ghost');
  const improvedLog = drivenLog(track, 6);
  ok(submitRace(2, 'Steady', improvedLog).ok && ghostNames() === 'Fast,Steady' && ghostStore.ghostsFor(RACE_BOARD_IDS[2])[1].ghost === improvedLog.ghost, 'one name holds one slot: its own better run replaces its ghost');
  ok(submitRace(2, 'Twin', drivenLog(track, 6)).ok && ghostNames() === 'Fast,Steady', 'on a tie the ghost already stored wins');
  ghostStore.flush();
  const saved = JSON.parse(fs.readFileSync(process.env.GHOSTS_FILE, 'utf8'));
  ok(saved.v === 2 && saved.ghosts[RACE_BOARD_IDS[2]].fast.name === 'Fast' && Object.keys(saved.ghosts[RACE_BOARD_IDS[2]]).length === 2, 'ghosts flushed to GHOSTS_FILE');
}

console.log('6) HTTP');
const server = http.createServer((req, res) => { if (!api.handleApi(req, res)) { res.writeHead(404); res.end(); } });
await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
const request = (method, route, { body, ip = '10.9.0.1' } = {}) => new Promise(resolve => {
  const payload = body === undefined ? undefined : JSON.stringify(body);
  const headers = { 'x-real-ip': ip };
  if (payload !== undefined) Object.assign(headers, { 'content-type': 'application/json', 'content-length': Buffer.byteLength(payload) });
  const req = http.request({ host: '127.0.0.1', port: server.address().port, path: route, method, headers }, res => {
    let text = '';
    res.on('data', chunk => { text += chunk; });
    res.on('end', () => resolve({ status: res.statusCode, body: JSON.parse(text || 'null') }));
  });
  req.end(payload);
});
{
  const served = await request('GET', `/ghosts?id=${RACE_BOARD_IDS[2]}`, { ip: '10.9.1.1' });
  const stored = ghostStore.ghostsFor(RACE_BOARD_IDS[2]);
  ok(served.status === 200 && served.body.ok === true && served.body.id === RACE_BOARD_IDS[2], 'GET /ghosts answers ok with the board id');
  ok(served.body.ghosts.length === 2 && served.body.ghosts.every((ghost, index) => ghost.ghost === stored[index].ghost && ghost.name === stored[index].name), 'GET /ghosts serves the world #1 and #2 ghosts in order');
  ok(served.body.ghosts.every(ghost => Object.keys(ghost).sort().join() === 'ghost,ms,name,splits'), 'each ghost carries name, ms, splits and ghost only');
  const empty = await request('GET', `/ghosts?id=${RACE_BOARD_IDS[1]}`, { ip: '10.9.1.2' });
  ok(empty.status === 200 && Array.isArray(empty.body.ghosts) && empty.body.ghosts.length === 0, 'empty board answers an empty ghost list');
  ok((await request('GET', '/ghosts?id=race:NOPE:0', { ip: '10.9.1.3' })).status === 400, 'unknown board id refused');
  const burst = [];
  for (let call = 0; call < 6; call++) burst.push((await request('GET', `/ghosts?id=${RACE_BOARD_IDS[1]}`, { ip: '10.9.2.1' })).status);
  ok(burst.slice(0, 5).every(status => status === 200) && burst[5] === 429, 'rate limited after a burst of 5');
  const started = await request('POST', '/runs/start', { body: { mode: 'race', roomCode: RACE_CODES[0], race: 0, mutators: [] }, ip: '10.9.3.1' });
  ok(started.status === 200 && typeof started.body.token === 'string', 'race run starts once the city is built');
  const bigLog = { v: 1, frames: 600, splits: [], ghost: 'A'.repeat(20_100) };
  const submitted = await request('POST', '/runs/submit', { body: { token: started.body.token, name: 'Big', log: bigLog }, ip: '10.9.3.1' });
  ok(submitted.status === 413 && submitted.body.error === 'too_large', 'log over 20000 bytes refused');
}
server.close();
fs.rmSync(TMP, { recursive: true, force: true });

console.log(`\n${fail === 0 ? '✅' : '❌'}  ${pass} ok, ${fail} fail`);
process.exit(fail === 0 ? 0 : 1);
