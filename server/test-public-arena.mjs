import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { publicArenaConfig, pinAlwaysOnFirst } = require('./public-arena.js');

const PORT = Number(process.env.TEST_PORT) || 8812;
const GRACE_MS = 1500;
const ROUND_MINUTES = 0.05;
const ROUND_MS = ROUND_MINUTES * 60_000;
const CONNECT_TIMEOUT_MS = 60_000;
const MESSAGE_TIMEOUT_MS = 5_000;
const ARENA = 'PARENA';

const wait = ms => new Promise(r => setTimeout(r, ms));
let failures = 0;
const ok = (cond, msg) => { console.log('  ' + (cond ? 'OK ' : 'FAIL ') + msg); if (!cond) failures++; };

console.log('\n0) publicArenaConfig');
const defaults = publicArenaConfig({});
ok(defaults.enabled && defaults.code === ARENA && defaults.max === 6 && defaults.minutes === 10 && !defaults.forceServerSim,
  `defaults (${JSON.stringify(defaults)})`);
ok(!publicArenaConfig({ PUBLIC_ARENA: 'off' }).enabled, 'PUBLIC_ARENA=off disables the arena');
ok(!publicArenaConfig({ PUBLIC_ARENA_CODE: 'a-b' }).enabled, 'invalid code disables the arena');
ok(publicArenaConfig({ PUBLIC_ARENA_CODE: 'lobby1' }).code === 'LOBBY1', 'code is uppercased');
ok(publicArenaConfig({ PUBLIC_ARENA_MAX: '50' }).max === 8 && publicArenaConfig({ PUBLIC_ARENA_MAX: '1' }).max === 2, 'max clamped to 2..8');
ok(publicArenaConfig({ PUBLIC_ARENA_MINUTES: '99' }).minutes === 30 && publicArenaConfig({ PUBLIC_ARENA_MINUTES: '-3' }).minutes === 0.01,
  'minutes clamped to 0.01..30');
ok(publicArenaConfig({ PUBLIC_ARENA_SIM: 'server' }).forceServerSim, 'PUBLIC_ARENA_SIM=server forces the server sim');
ok(pinAlwaysOnFirst([{ code: 'A' }, { code: 'B', alwaysOn: true }, { code: 'C' }]).map(r => r.code).join() === 'B,A,C',
  'pinAlwaysOnFirst keeps the rest in order');

const srv = spawn('node', ['index.js'], {
  cwd: import.meta.dirname,
  env: { ...process.env, PORT: String(PORT), SIM_MODE: 'host', GRACE_MS: String(GRACE_MS), MAX_ROOMS: '1',
         PUBLIC_ARENA_MINUTES: String(ROUND_MINUTES) },
  stdio: ['ignore', 'ignore', 'pipe'],
});
srv.stderr.on('data', d => process.stdout.write('  [srv:err] ' + d));

async function withConnectRetry(connectOnce) {
  const deadline = performance.now() + CONNECT_TIMEOUT_MS;
  for (;;) {
    try { return await connectOnce(); }
    catch (err) { if (performance.now() > deadline) throw err; }
    await wait(100);
  }
}

async function waitFor(readValue, timeoutMs = MESSAGE_TIMEOUT_MS) {
  const deadline = performance.now() + timeoutMs;
  for (;;) {
    const value = await readValue();
    if (value || performance.now() > deadline) return value;
    await wait(50);
  }
}

function openOnce() {
  return new Promise((res, rej) => {
    const ws = new WebSocket(`ws://127.0.0.1:${PORT}`);
    ws.inbox = [];
    ws.addEventListener('message', e => ws.inbox.push(JSON.parse(e.data)));
    ws.addEventListener('open', () => res(ws));
    ws.addEventListener('error', rej);
  });
}
const open = () => withConnectRetry(openOnce);
const send = (ws, m) => ws.send(JSON.stringify(m));
const findT = (ws, t) => ws.inbox.find(m => m.t === t);
const answered = ws => waitFor(() => findT(ws, 'ok') || findT(ws, 'no') || findT(ws, 'end') || findT(ws, 'queued'));
const getJson = route => withConnectRetry(() => fetch(`http://127.0.0.1:${PORT}${route}`).then(r => r.json()));
const listedRooms = async () => (await getJson('/rooms')).rooms;
const arenaEntry = async () => (await listedRooms()).find(r => r.code === ARENA);
const arenaHealth = async () => (await getJson('/health')).publicArena;
const isIdle = entry => entry?.players === 0 && entry?.leftSec === null;

async function request(message) {
  const ws = await open();
  send(ws, { name: 'Ann', ...message });
  await answered(ws);
  return ws;
}

const clients = [];
try {
  console.log('\n1) idle arena listed at boot');
  const bootList = await listedRooms();
  ok(bootList[0]?.code === ARENA && bootList[0]?.alwaysOn === true, `arena listed first with alwaysOn (${JSON.stringify(bootList[0])})`);
  ok(isIdle(bootList[0]), 'idle arena: players 0, leftSec null');
  ok((await arenaHealth())?.state === 'idle', '/health reports the arena idle');

  console.log('\n2) the arena code cannot be created');
  const hijacker = await request({ t: 'create', code: ARENA, max: 4, minutes: 5 });
  clients.push(hijacker);
  ok(findT(hijacker, 'no')?.r === 'exists', 'create PARENA is rejected with exists');

  console.log('\n3) first join starts a round');
  const player = await request({ t: 'join', code: ARENA });
  clients.push(player);
  const oldToken = findT(player, 'ok')?.token;
  ok(!!oldToken, 'join PARENA succeeds');
  const running = await arenaEntry();
  ok(running?.players === 1 && running?.leftSec > 0, `arena running (${running?.players} players, ${running?.leftSec}s left)`);
  ok((await arenaHealth())?.state === 'running', '/health reports the arena running');

  console.log('\n4) the arena never takes a MAX_ROOMS slot');
  const other = await request({ t: 'create', code: 'ABCD', max: 4, minutes: 5 });
  clients.push(other);
  ok(!!findT(other, 'ok') && !findT(other, 'queued'), 'creating ABCD with MAX_ROOMS=1 is not queued');
  other.close();

  console.log('\n5) round end returns the arena to idle');
  ok(!!(await waitFor(() => findT(player, 'end'), ROUND_MS + 3_000)), 'the player receives end');
  ok(isIdle(await waitFor(async () => { const e = await arenaEntry(); return isIdle(e) && e; })), 'arena idle again after the round');

  console.log('\n6) old token is turned away, a fresh join starts a new round');
  player.close();
  const returning = await request({ t: 'join', code: ARENA, token: oldToken });
  clients.push(returning);
  ok(!!findT(returning, 'end') && !findT(returning, 'ok'), 'reconnect with the old token gets end');
  const joinedAt = performance.now();
  const fresh = await request({ t: 'join', code: ARENA });
  clients.push(fresh);
  ok(!!findT(fresh, 'ok'), 'a fresh join starts a new round');

  console.log('\n7) emptied mid-round arena goes back to idle');
  fresh.close();
  const idleEntry = await waitFor(async () => { const e = await arenaEntry(); return isIdle(e) && e; }, GRACE_MS + 3_000);
  const idleAfterMs = performance.now() - joinedAt;
  ok(isIdle(idleEntry) && idleAfterMs < ROUND_MS, `arena idle after the grace window, before the round end (${Math.round(idleAfterMs)}ms)`);
  ok((await arenaHealth())?.state === 'idle', '/health reports the arena idle');
  await wait(GRACE_MS + 500);
  ok(isIdle(await arenaEntry()), 'arena still listed once the retired round is torn down');

  for (const ws of clients) { try { ws.close(); } catch {} }
  await wait(200);
  console.log(failures ? `\n${failures} test FAILED` : '\nall public arena tests passed');
} catch (err) {
  console.error('test error:', err); failures++;
} finally {
  srv.kill('SIGTERM');
  await wait(200);
  process.exit(failures ? 1 : 0);
}
