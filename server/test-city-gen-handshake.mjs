import vm from 'node:vm';
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { readSource, extractTopLevel } from './render-test-kit.mjs';

const require = createRequire(import.meta.url);
const { CITY_GEN_VERSION, staleCityGenReply } = require('./city-gen-version.js');

const PORT = Number(process.env.TEST_PORT) || 8805;
const CONNECT_TIMEOUT_MS = 60_000;
const MESSAGE_TIMEOUT_MS = 5_000;
const STALE_GEN = CITY_GEN_VERSION - 1;

let failures = 0;
const ok = (cond, msg) => { console.log('  ' + (cond ? 'OK ' : 'FAIL ') + msg); if (!cond) failures++; };
const wait = ms => new Promise(resolve => setTimeout(resolve, ms));

console.log('1) server reads the client generator version');
const raceTrackVersion = Number(readSource('race/race-track.js').match(/^const CITY_GEN_VERSION = (\d+);/m)[1]);
ok(CITY_GEN_VERSION === raceTrackVersion, `server CITY_GEN_VERSION matches js/race/race-track.js (${CITY_GEN_VERSION})`);
ok(staleCityGenReply({ t: 'join', gen: CITY_GEN_VERSION }) === null, 'same version: no reply');
ok(staleCityGenReply({ t: 'join' }) === null, 'hello without gen (older bundle): no reply');
ok(staleCityGenReply({ t: 'ping', gen: STALE_GEN }) === null, 'non room messages are ignored');
ok(JSON.stringify(staleCityGenReply({ t: 'create', gen: STALE_GEN })) === JSON.stringify({ t: 'no', r: 'reload', gen: CITY_GEN_VERSION }), 'stale create: reload reply with the server version');

console.log('2) client reload helpers');
const netSource = readSource('net/net-connect.js');
const reloadSource = ['CITY_GEN_RELOAD_KEY', 'netCityGenReloadAllowed', 'netReloadForCityGen', 'netClientInfo'].map(name => extractTopLevel(netSource, name)).join('\n');
function createPage(mode) {
  const storage = new Map();
  const calls = { shutdowns: 0, rejoins: [], reloads: 0 };
  const context = vm.createContext({
    CITY_GEN_VERSION, ACTIVE_ARENA_ID: 'ARENA1', usingTouch: false, window: { LC_BUILD: 'b1' },
    currentRankLevel: () => 3,
    store: { get: (key, fallback) => (storage.has(key) ? storage.get(key) : fallback), set: (key, value) => storage.set(key, value) },
    net: { mode, hello: { code: 'PABCDE' }, pass: 'pw' },
    netShutdown: () => { calls.shutdowns++; context.net.hello = null; context.net.mode = null; },
    arenaRoomRejoin: (code, pass, arenaId) => calls.rejoins.push([code, pass, arenaId]),
    location: { reload: () => { calls.reloads++; } },
  });
  vm.runInContext(reloadSource, context);
  return { calls, storage, run: code => vm.runInContext(code, context) };
}
const joiner = createPage('client');
ok(joiner.run('netClientInfo()').gen === CITY_GEN_VERSION, 'handshake info carries CITY_GEN_VERSION');
ok(joiner.run(`netCityGenReloadAllowed(${CITY_GEN_VERSION + 1})`) === true, 'first mismatch: reload allowed');
joiner.run(`netReloadForCityGen(${CITY_GEN_VERSION + 1})`);
ok(joiner.calls.shutdowns === 1 && JSON.stringify(joiner.calls.rejoins) === JSON.stringify([['PABCDE', 'pw', 'ARENA1']]), 'joining client shuts down and reloads into the same room');
ok(joiner.run(`netCityGenReloadAllowed(${CITY_GEN_VERSION + 1})`) === false, 'same server version again: no second reload');
const host = createPage('host');
host.run(`netReloadForCityGen(${CITY_GEN_VERSION + 1})`);
ok(host.calls.reloads === 1 && host.calls.rejoins.length === 0, 'host reloads the page');

console.log('3) client wiring');
ok(/if \(m\.t === 'no' && m\.r === 'reload' && netCityGenReloadAllowed\(m\.gen\)\) \{ settled = true; clearTimeout\(timer\); netQueueEnd\(\); netReloadForCityGen\(m\.gen\); return; \}\n\s*if \(m\.t === 'no'\)/.test(netSource), 'a reload answer reloads before the generic refusal');
const roomSource = readSource('net/net-room.js');
ok(roomSource.includes("if (m.r === 'notfound' || m.r === 'reload') { net.wantOpen = false;") && roomSource.includes("if (m.r === 'reload') netUpdatePrompt();"), 'in-game reload answer stops reconnecting and shows the update banner');
ok(/const NET_ERRS = \[[^\]]*'reload'/.test(readSource('ui/ui-host.js')), 'second mismatch shows the reload error message');

console.log('4) server handshake');
const srv = spawn('node', ['index.js'], {
  cwd: import.meta.dirname,
  env: { ...process.env, PORT: String(PORT), SIM_MODE: 'server', PUBLIC_ARENA: 'off' },
  stdio: ['ignore', 'ignore', 'pipe'],
});
srv.stderr.on('data', data => process.stdout.write('  [srv:err] ' + data));

function openOnce() {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(`ws://127.0.0.1:${PORT}`);
    ws.inbox = [];
    ws.addEventListener('message', event => ws.inbox.push(JSON.parse(event.data)));
    ws.addEventListener('open', () => resolve(ws));
    ws.addEventListener('error', reject);
  });
}
async function open() {
  const deadline = performance.now() + CONNECT_TIMEOUT_MS;
  for (;;) {
    try { return await openOnce(); }
    catch (err) { if (performance.now() > deadline) throw err; }
    await wait(100);
  }
}
async function answerTo(hello) {
  const ws = await open();
  ws.send(JSON.stringify(hello));
  const deadline = performance.now() + MESSAGE_TIMEOUT_MS;
  while (!ws.inbox.some(m => m.t === 'ok' || m.t === 'no') && performance.now() < deadline) await wait(20);
  clients.push(ws);
  return ws.inbox.find(m => m.t === 'ok' || m.t === 'no');
}

const clients = [];
try {
  const staleCreate = await answerTo({ t: 'create', code: 'PGEN01', name: 'Ann', max: 4, minutes: 5, gen: STALE_GEN });
  ok(staleCreate?.t === 'no' && staleCreate.r === 'reload' && staleCreate.gen === CITY_GEN_VERSION, 'stale create is refused with a reload');
  const created = await answerTo({ t: 'create', code: 'PGEN01', name: 'Ann', max: 4, minutes: 5, gen: CITY_GEN_VERSION });
  ok(created?.t === 'ok', 'matching create opens the room');
  const staleJoin = await answerTo({ t: 'join', code: 'PGEN01', name: 'Bob', gen: STALE_GEN });
  ok(staleJoin?.t === 'no' && staleJoin.r === 'reload', 'stale join is refused with a reload');
  const joined = await answerTo({ t: 'join', code: 'PGEN01', name: 'Bob', gen: CITY_GEN_VERSION });
  ok(joined?.t === 'ok', 'matching join enters the room');
  const legacyJoin = await answerTo({ t: 'join', code: 'PGEN01', name: 'Cid' });
  ok(legacyJoin?.t === 'ok', 'join without gen (older bundle) still enters');
} catch (err) {
  console.error('test error:', err); failures++;
} finally {
  for (const ws of clients) { try { ws.close(); } catch {} }
  srv.kill('SIGTERM');
  await wait(200);
  console.log(failures ? `\n${failures} test FAILED` : '\nall city generator handshake tests passed');
  process.exit(failures ? 1 : 0);
}
