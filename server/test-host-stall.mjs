import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { mock } from 'node:test';

const BUILD = 'test-build';
process.env.LC_BUILD = BUILD;
process.env.SIM_MODE = 'host';
process.env.LEADERBOARD_FILE = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'lc-host-stall-')), 'board.json');
for (const name of ['HOST_STALL_MS', 'HOST_BIND_MS']) delete process.env[name];

mock.timers.enable({ apis: ['setInterval', 'setTimeout', 'Date'], now: 1_000_000 });

const require = createRequire(import.meta.url);
const { HOST_STALL_MS, HOST_BIND_MS, HOST_STALL_CHECK_MS, REACHABLE_GAP_MS } = require('./server-config.js');
const { restartReachability, noteHeard, reachableFor } = require('./reachability.js');
const { newRoom } = require('./room-create.js');
const { rooms } = require('./room-state.js');
const { addPlayer } = require('./room-join.js');
const { startHostWatch, stopHostWatch, migrateHostIfPossible } = require('./host-election.js');
const { onHostLinkHello, onHostLinkMessage, onHostLinkClose } = require('./host-link.js');

const PING_MS = 1000;
const HOST_STATE_MS = 500;
const STEP_MS = 100;
const WARM_UP_MS = 20_000;

let pass = 0, fail = 0;
const ok = (condition, label) => { if (condition) { pass++; console.log('  OK ', label); } else { fail++; console.log('  XX FAIL:', label); } };

const logLines = [];
const realLog = console.log;
function captureServerLog(run) {
  console.log = (...parts) => logLines.push(parts.join(' '));
  try { return run(); } finally { console.log = realLog; }
}

class FakeSocket {
  readyState = 1;
  bufferedAmount = 0;
  inbox = [];
  send(text) { this.inbox.push(JSON.parse(text)); }
  close() { this.readyState = 3; }
  terminate() { this.readyState = 3; }
}

function createRoom(code) {
  const room = newRoom(code, { max: 8, minutes: 0, police: true, dayNight: true });
  rooms.set(code, room);
  startHostWatch(room);
  return room;
}
function join(room, name, dev = 'desktop') {
  const ws = new FakeSocket();
  captureServerLog(() => addPlayer(ws, room, { name, dev, build: BUILD }));
  return room.players.get(ws._pid);
}
function bindHostLink(room) {
  const link = new FakeSocket();
  const { token } = room.players.get(room.hostId);
  captureServerLog(() => onHostLinkHello(link, Buffer.from(JSON.stringify({ t: 'hostlink', code: room.code, token }))));
  return link;
}
const sendHostState = link => captureServerLog(() => onHostLinkMessage(link, Buffer.from('{"t":"hst","players":[],"scores":[]}'), false));

function play(durationMs, { hostLink = null, pinging = [] }) {
  for (let elapsed = STEP_MS; elapsed <= durationMs; elapsed += STEP_MS) {
    captureServerLog(() => mock.timers.tick(STEP_MS));
    if (hostLink && elapsed % HOST_STATE_MS === 0) sendHostState(hostLink);
    if (elapsed % PING_MS === 0) for (const player of pinging) noteHeard(player);
  }
}
function msUntilHostChanges(room, limitMs, activity) {
  const hostBefore = room.hostId;
  for (let elapsed = PING_MS; elapsed <= limitMs; elapsed += PING_MS) {
    play(PING_MS, activity);
    if (room.hostId !== hostBefore) return elapsed;
  }
  return Infinity;
}
function runningRoom(code) {
  const room = createRoom(code);
  const host = join(room, 'Ann');
  const guest = join(room, 'Ben');
  const hostLink = bindHostLink(room);
  play(WARM_UP_MS, { hostLink, pinging: [host, guest] });
  return { room, host, guest, hostLink };
}
const lastLog = text => logLines.filter(line => line.includes(text)).pop() || '';
const closeRoom = room => { stopHostWatch(room); rooms.delete(room.code); };

console.log('reachability');
{
  const player = { heardAt: 0, heardSince: 0 };
  const start = 50_000;
  ok(!reachableFor(player, 0, start), 'a player never heard is not reachable');
  restartReachability(player, start);
  ok(reachableFor(player, 0, start) && !reachableFor(player, 1, start), 'a player just bound is reachable now, for no time yet');
  noteHeard(player, start + REACHABLE_GAP_MS);
  ok(reachableFor(player, REACHABLE_GAP_MS, start + REACHABLE_GAP_MS), 'a gap as long as the limit does not break the streak');
  ok(!reachableFor(player, 0, start + 2 * REACHABLE_GAP_MS + 1), 'a player silent for longer than the gap is not reachable');
  noteHeard(player, start + 2 * REACHABLE_GAP_MS + 1);
  ok(reachableFor(player, 0, start + 2 * REACHABLE_GAP_MS + 1) && !reachableFor(player, 1, start + 2 * REACHABLE_GAP_MS + 1), 'coming back starts a new streak');
}

console.log('limits');
ok(HOST_STALL_MS === 15_000 && HOST_BIND_MS === 10_000, `a silent host is kept for ${HOST_STALL_MS} ms, a missing one for ${HOST_BIND_MS} ms`);

console.log('hole common to all players');
for (const holeMs of [3000, 10_000, 25_000]) {
  const { room, host, guest, hostLink } = runningRoom('HOLE' + holeMs);
  play(holeMs, {});
  play(WARM_UP_MS, { hostLink, pinging: [host, guest] });
  ok(room.hostId === host.id && room.hostLink === hostLink, `the host stays after a common hole of ${holeMs} ms`);
  ok(lastLog(`host back ${room.code}`).includes(`${host.id} silentMs=`), `the log measures it (${lastLog(`host back ${room.code}`)})`);
  closeRoom(room);
}
{
  const { room, host, guest, hostLink } = runningRoom('LATEHOST');
  play(25_000, {});
  play(HOST_STALL_MS - 1000, { pinging: [guest] });
  sendHostState(hostLink);
  play(WARM_UP_MS, { hostLink, pinging: [host, guest] });
  ok(room.hostId === host.id, 'after a common hole the host has a full limit from the return of the other player');
  closeRoom(room);
}

console.log('hole of the host only');
{
  const { room, host, guest, hostLink } = runningRoom('HOSTHOLE');
  play(HOST_STALL_MS - 1000, { pinging: [guest] });
  sendHostState(hostLink);
  play(PING_MS, { hostLink, pinging: [host, guest] });
  ok(room.hostId === host.id, 'the host stays after a hole shorter than the limit');
  const elapsedMs = msUntilHostChanges(room, 60_000, { pinging: [guest] });
  ok(room.hostId === guest.id && elapsedMs >= HOST_STALL_MS && elapsedMs <= HOST_STALL_MS + PING_MS, `a dead host is replaced by a reachable player (${elapsedMs} ms)`);
  ok(lastLog('reason=stall').includes(`${room.code} ${guest.id}`), 'the log says stall');
  closeRoom(room);
}

console.log('who can replace a silent host');
{
  const { room, host } = runningRoom('NOBODY');
  ok(msUntilHostChanges(room, 60_000, {}) === Infinity && room.hostId === host.id, 'nobody reachable: the host stays');
  closeRoom(room);
}
{
  const { room, host } = runningRoom('JOINER');
  play(WARM_UP_MS, {});
  const joiner = join(room, 'Cal');
  play(HOST_STALL_MS - 1000, { pinging: [joiner] });
  ok(room.hostId === host.id, 'a new player does not replace the host before a full limit');
  play(2000, { pinging: [joiner] });
  ok(room.hostId === joiner.id, 'after a full limit the new player does');
  closeRoom(room);
}
{
  const { room, host } = runningRoom('DESKTOP');
  const touchGuest = join(room, 'Tom', 'touch');
  play(HOST_STALL_MS + HOST_STALL_CHECK_MS, { pinging: [touchGuest] });
  ok(room.hostId === touchGuest.id && room.hostId !== host.id, 'a reachable phone is picked over a desktop that went silent');
  closeRoom(room);
}

console.log('host that never sends a frame');
{
  const room = createRoom('NOBIND');
  const host = join(room, 'Ann');
  const guest = join(room, 'Ben');
  const elapsedMs = msUntilHostChanges(room, 60_000, { pinging: [host, guest] });
  ok(room.hostId === guest.id && elapsedMs >= HOST_BIND_MS && elapsedMs <= HOST_BIND_MS + PING_MS, `it is replaced after the bind limit (${elapsedMs} ms)`);
  ok(lastLog('reason=bind').includes('NOBIND'), 'the log says bind');
  closeRoom(room);
}

console.log('elections that do not wait');
{
  const { room, host, guest, hostLink } = runningRoom('LINKCLOSE');
  captureServerLog(() => onHostLinkClose(hostLink, 1006));
  ok(room.hostId === guest.id, 'a closed host link is replaced at once');
  ok(lastLog('hostlink closed LINKCLOSE').includes(`${host.id} code=1006`), 'the closed link is logged with its code');
  closeRoom(room);
}
{
  const { room, guest } = runningRoom('PREFER');
  const touchGuest = join(room, 'Tom', 'touch');
  play(5000, { pinging: [touchGuest] });
  captureServerLog(() => migrateHostIfPossible(room, 'disconnect'));
  ok(room.hostId === touchGuest.id && guest.id !== touchGuest.id, 'a player heard now is preferred');
  closeRoom(room);
}
{
  const { room, guest } = runningRoom('ANYONE');
  play(5000, {});
  captureServerLog(() => migrateHostIfPossible(room, 'disconnect'));
  ok(room.hostId === guest.id, 'with nobody heard now any eligible player is taken');
  closeRoom(room);
}

console.log(`\n${pass} OK, ${fail} FAIL`);
process.exit(fail ? 1 : 0);
