import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { loadPureScript } = require('./pure-scripts.js');
const { WebSocket: HeaderWebSocket } = require('ws');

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
  env: { ...process.env, PORT: String(PORT), SIM_MODE: 'server', PUBLIC_ARENA: 'off', ARENAS_FILE, TRUST_PROXY: '1' },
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

function openOnce(ip) {
  return new Promise((res, rej) => {
    const url = `ws://127.0.0.1:${PORT}`;
    const ws = ip ? new HeaderWebSocket(url, { headers: { 'x-real-ip': ip } }) : new WebSocket(url);
    ws.inbox = [];
    ws.addEventListener('message', e => ws.inbox.push(JSON.parse(String(e.data))));
    ws.addEventListener('open', () => res(ws));
    ws.addEventListener('error', rej);
  });
}
const clients = [];
async function exchange(hello, ip) {
  const ws = await withConnectRetry(() => openOnce(ip));
  clients.push(ws);
  ws.send(JSON.stringify(hello));
  return waitFor(() => ws.inbox.find(m => m.t === 'ok' || m.t === 'no' || m.t === 'end'));
}
const fetchJson = async route => (await withConnectRetry(() => fetch(`http://127.0.0.1:${PORT}${route}`))).json();
const quitMatch = socket => socket.send(JSON.stringify({ t: 'leave', quit: true }));
const closeNewestRoom = () => quitMatch(clients[clients.length - 1]);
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
  closeNewestRoom();

  console.log('\n3) unknown or malformed arena ids are refused');
  for (const [label, arenaId] of [['unknown', 'zzzzzzzzzzzz'], ['short', 'abc'], ['uppercase', arena.id.toUpperCase()], ['number', 42], ['object', { id: arena.id }]]) {
    const refused = await exchange(createHello({ code: 'NOAR01', arenaId }));
    ok(refused?.t === 'no' && refused.r === 'noarena', `${label} id gets no/noarena`);
  }
  const missing = await exchange({ t: 'join', code: 'NOAR01', name: 'Bob' });
  ok(missing?.t === 'no' && missing.r === 'notfound', 'a refused create leaves no room behind');
  ok(await arenaPlays() === 1, 'refused creates record no play');

  console.log('\n4) one play per arena, owner and day');
  const sameOwner = await exchange(createHello({ code: 'ARNA02', arenaId: arena.id }));
  ok(sameOwner?.t === 'ok' && await arenaPlays() === 1, 'a second room from the same address records no new play');
  closeNewestRoom();
  const otherOwner = await exchange(createHello({ code: 'ARNA03', arenaId: arena.id }), '203.0.113.9');
  ok(otherOwner?.t === 'ok' && await arenaPlays() === 2, 'a room from another address records one more play');
  closeNewestRoom();
  const otherOwnerAgain = await exchange(createHello({ code: 'ARNA04', arenaId: arena.id }), '203.0.113.9');
  ok(otherOwnerAgain?.t === 'ok' && await arenaPlays() === 2, 'that address counts once a day');
  closeNewestRoom();

  console.log('\n5) fractional minutes floor to one');
  const tiny = await exchange(createHello({ code: 'TINY01', minutes: 1e-9 }));
  const tinySocket = clients[clients.length - 1];
  ok(tiny?.t === 'ok' && tiny.minutes === 1, `minutes 1e-9 becomes 1 (${tiny?.minutes})`);
  await wait(300);
  ok(!tinySocket.inbox.some(m => m.t === 'end'), 'the room has not ended 300 ms later');
  quitMatch(tinySocket);
  const untimed = await exchange(createHello({ code: 'UNTIM1', minutes: 0 }));
  ok(untimed?.t === 'ok' && untimed.minutes === 0, 'minutes 0 keeps the room without a time limit');
  closeNewestRoom();
  const huge = await exchange(createHello({ code: 'HUGE01', minutes: 1e9 }));
  const hugeSocket = clients[clients.length - 1];
  ok(huge?.t === 'ok' && huge.minutes === 60, `minutes 1e9 is capped at 60 (${huge?.minutes})`);
  await wait(300);
  ok(!hugeSocket.inbox.some(m => m.t === 'end'), 'the capped room has not ended 300 ms later');
  quitMatch(hugeSocket);

  console.log('\n6) leave frees the seat at once');
  const hostSocket = clients[0];
  const leaveMessage = JSON.stringify({ t: 'leave' });
  const typer = await exchange({ t: 'join', code: 'ARNA01', name: 'Typer' });
  const typerSocket = clients[clients.length - 1];
  typerSocket.send(leaveMessage);
  typerSocket.send(leaveMessage);
  const leaveSeen = await waitFor(() => hostSocket.inbox.find(m => m.t === 'leave' && m.id === typer?.id));
  ok(typer?.t === 'ok' && !!leaveSeen, 'the host gets leave for the seat before the grace period');
  await wait(300);
  ok(hostSocket.inbox.filter(m => m.t === 'leave' && m.id === typer?.id).length === 1, 'a second leave is ignored');
  const rejoined = await exchange({ t: 'join', code: 'ARNA01', name: 'Typer' });
  ok(rejoined?.t === 'ok' && !rejoined.players.some(entry => entry.id === typer?.id), 'the next join sees no ghost of the left seat');

  console.log('\n7) leave from a stale socket or a lone player keeps the seat');
  const stale = await exchange({ t: 'join', code: 'ARNA01', name: 'Stale' });
  const staleSocket = clients[clients.length - 1];
  const resumedStale = await exchange({ t: 'join', code: 'ARNA01', name: 'Stale', token: stale?.token });
  staleSocket.send(leaveMessage);
  await wait(300);
  ok(resumedStale?.resumed === true && !hostSocket.inbox.some(m => m.t === 'leave' && m.id === stale?.id), 'a leave from the replaced socket keeps the resumed seat');
  const lone = await exchange(createHello({ code: 'LONE01' }));
  clients[clients.length - 1].send(leaveMessage);
  await wait(300);
  ok(lone?.t === 'ok' && !!await listedRoom('LONE01'), 'a lone creator leave keeps the room listed until the grace');
  const lateCreate = await exchange(createHello({ code: 'LONE01' }), '203.0.113.20');
  ok(lateCreate?.t === 'no' && lateCreate.r === 'exists', 'the lone room slot is still held');

  console.log('\n8) quitting the match frees the seat at once, even for the last player');
  const quitHost = await exchange(createHello({ code: 'QUIT01' }), '203.0.113.30');
  const quitHostSocket = clients[clients.length - 1];
  const quitGuest = await exchange({ t: 'join', code: 'QUIT01', name: 'Quitter' }, '203.0.113.31');
  quitMatch(clients[clients.length - 1]);
  const quitSeen = await waitFor(() => quitHostSocket.inbox.find(m => m.t === 'leave' && m.id === quitGuest?.id));
  ok(quitHost?.t === 'ok' && quitGuest?.t === 'ok' && !!quitSeen, 'a quitting guest leaves the room before the grace period');
  quitMatch(quitHostSocket);
  await wait(300);
  ok(!await listedRoom('QUIT01'), 'the last player quitting closes the room at once');
  const reopened = await exchange(createHello({ code: 'QUIT01' }), '203.0.113.32');
  ok(reopened?.t === 'ok', 'the code is free again right after the quit');
} finally {
  for (const ws of clients) try { ws.close(); } catch {}
  srv.kill();
  await wait(200);
  fs.rmSync(TMP, { recursive: true, force: true, maxRetries: 5 });
}

console.log(failures ? `\n${failures} FAILED` : '\nall ok');
process.exit(failures ? 1 : 0);
