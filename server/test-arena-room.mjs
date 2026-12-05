import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { loadPureScript } = require('./pure-scripts.js');

const PORT = Number(process.env.TEST_PORT) || 8804;
const CONNECT_TIMEOUT_MS = 60_000;
const MESSAGE_TIMEOUT_MS = 5_000;

const { parseArenaJson } = loadPureScript('arena/arena-rules.js', ['parseArenaJson']);
const arena = parseArenaJson(JSON.stringify({
  v: 1, name: 'Room arena', size: 'P', seed: 'ROOMAR',
  edits: { roads: [[9, 10, 0]], blocks: [[1, 1, 'park']], landmarks: [] },
}));
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'lc-arena-room-'));
const ARENAS_FILE = path.join(TMP, 'arenas.json');
fs.writeFileSync(ARENAS_FILE, JSON.stringify({
  arenas: {
    [arena.id]: {
      json: arena.json, name: 'Room arena', size: 'P', plays: 0, created: Date.now(),
      tokenHash: '0'.repeat(64), ownerKey: 'test-owner',
    },
  },
}));

const srv = spawn('node', ['index.js'], {
  cwd: import.meta.dirname,
  env: { ...process.env, PORT: String(PORT), SIM_MODE: 'server', PUBLIC_ARENA: 'off', ARENAS_FILE },
  stdio: ['ignore', 'ignore', 'pipe'],
});
srv.stderr.on('data', d => process.stdout.write('  [srv:err] ' + d));

const wait = ms => new Promise(r => setTimeout(r, ms));
let failures = 0;
const ok = (cond, msg) => { console.log('  ' + (cond ? 'OK ' : 'FAIL ') + msg); if (!cond) failures++; };

async function withConnectRetry(connectOnce) {
  const deadline = performance.now() + CONNECT_TIMEOUT_MS;
  for (;;) {
    try { return await connectOnce(); }
    catch (err) { if (performance.now() > deadline) throw err; }
    await wait(100);
  }
}

async function waitFor(readValue) {
  const deadline = performance.now() + MESSAGE_TIMEOUT_MS;
  for (;;) {
    const value = readValue();
    if (value || performance.now() > deadline) return value;
    await wait(20);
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
const clients = [];
async function exchange(hello) {
  const ws = await withConnectRetry(openOnce);
  clients.push(ws);
  ws.send(JSON.stringify(hello));
  return waitFor(() => ws.inbox.find(m => m.t === 'ok' || m.t === 'no' || m.t === 'end'));
}
const fetchJson = async route => (await withConnectRetry(() => fetch(`http://127.0.0.1:${PORT}${route}`))).json();
const listedRoom = async code => (await fetchJson('/rooms')).rooms.find(r => r.code === code);
const arenaPlays = async () => (await fetchJson('/arenas')).arenas.find(entry => entry.id === arena.id)?.plays;
const createHello = fields => ({ t: 'create', name: 'Ann', max: 4, minutes: 5, public: true, title: 'Arena room', ...fields });

try {
  ok(arena.ok && /^[0-9a-z]{12}$/.test(arena.id), 'fixture arena parses to a 12-char id');

  console.log('\n1) arena room carries arenaId in ok, resume ok and /rooms');
  ok(await arenaPlays() === 0, 'arena starts with 0 plays');
  const hostOk = await exchange(createHello({ code: 'ARNA01', arenaId: arena.id }));
  ok(hostOk?.t === 'ok' && hostOk.arenaId === arena.id, `create ok carries arenaId (${hostOk?.arenaId})`);
  ok(hostOk?.sim === true, 'the server sim starts on the arena city');
  const guestOk = await exchange({ t: 'join', code: 'ARNA01', name: 'Bob' });
  ok(guestOk?.t === 'ok' && guestOk.arenaId === arena.id, 'join ok carries arenaId');
  const resumedOk = await exchange({ t: 'join', code: 'ARNA01', name: 'Bob', token: guestOk?.token });
  ok(resumedOk?.resumed === true && resumedOk.arenaId === arena.id, 'resume ok carries arenaId');
  const arenaEntry = await listedRoom('ARNA01');
  ok(arenaEntry?.arenaId === arena.id, '/rooms entry carries arenaId');
  ok(await arenaPlays() === 1, 'creating the room records one play');

  console.log('\n2) room without an arena has no arenaId key');
  const plainOk = await exchange(createHello({ code: 'PLAIN1' }));
  ok(plainOk?.t === 'ok' && !('arenaId' in plainOk), 'create ok has no arenaId key');
  const plainEntry = await listedRoom('PLAIN1');
  ok(!!plainEntry && !('arenaId' in plainEntry), '/rooms entry has no arenaId key');

  console.log('\n3) unknown or malformed arena ids are refused');
  for (const [label, arenaId] of [['unknown', 'zzzzzzzzzzzz'], ['short', 'abc'], ['uppercase', arena.id.toUpperCase()], ['number', 42], ['object', { id: arena.id }]]) {
    const refused = await exchange(createHello({ code: 'NOAR01', arenaId }));
    ok(refused?.t === 'no' && refused.r === 'noarena', `${label} id gets no/noarena`);
  }
  const missing = await exchange({ t: 'join', code: 'NOAR01', name: 'Bob' });
  ok(missing?.t === 'no' && missing.r === 'notfound', 'a refused create leaves no room behind');
  ok(await arenaPlays() === 1, 'refused creates record no play');
} finally {
  for (const ws of clients) try { ws.close(); } catch {}
  srv.kill();
  await wait(200);
  fs.rmSync(TMP, { recursive: true, force: true, maxRetries: 5 });
}

console.log(failures ? `\n${failures} FAILED` : '\nall ok');
process.exit(failures ? 1 : 0);
