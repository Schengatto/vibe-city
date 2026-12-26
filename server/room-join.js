'use strict';

module.exports = { addPlayer, handleCreate, handleJoin };

const crypto = require('node:crypto');
const { MAX_ROOMS, SHIRTS } = require('./server-config');
const { serverBuild } = require('./server-build');
const { now, log, broadcast, sendRaw, roomElapsedFrames } = require('./server-util');
const { rooms, queue } = require('./room-state');
const { normalizedBuild, deviceOf, clampRank, clampLook, playerEntry, normalizedPlayerName } = require('./player-fields');
const { handshakeSimFields, ensureHost } = require('./host-election');
const { restartReachability } = require('./reachability');
const { activeCount, roomLeftFrames, roster, liveRooms, startArenaRound } = require('./room-lifecycle');
const { sendQueued, enqueue, pumpQueue } = require('./room-queue');
const { createRoom } = require('./room-create');
const { roomCodeAllowed } = require('./room-code');
const { roomArenaFields, arenaIdField } = require('./room-arena');

function shirtTaken(room, shirt, exceptId) {
  return [...room.players.values()].some(other => other.id !== exceptId && other.shirtIdx === shirt);
}
function preferredShirtIfFree(room, preferred, exceptId) {
  if (preferred === null) return null;
  return shirtTaken(room, preferred, exceptId) ? null : preferred;
}
function firstFreeShirt(room, joinOrderSlot, exceptId) {
  const scanOrder = Array.from({ length: SHIRTS }, (_, step) => (joinOrderSlot + step) % SHIRTS);
  return scanOrder.find(shirt => !shirtTaken(room, shirt, exceptId)) ?? joinOrderSlot;
}
function addPlayer(ws, room, hello) {
  const n = ++room.idSeq;
  const id = 'p' + n;
  const look = clampLook(hello.look);
  const shirtIdx = preferredShirtIfFree(room, look.shirt, id) ?? firstFreeShirt(room, (n - 1) % SHIRTS, id);
  const p = {
    id, name: normalizedPlayerName(hello), shirtIdx, title: look.title,
    token: crypto.randomUUID(), ws: null, gone: false, dropTimer: null,
    playedMs: 0, activeSince: 0, recorded: false,
    dev: deviceOf(hello), build: normalizedBuild(hello.build), rank: clampRank(hello.rank),
    lastHostPingAt: 0, hostPingC: null, heardAt: 0, heardSince: 0,
  };
  room.players.set(id, p);
  if (room.sim) room.sim.addPlayer(p.name, p.shirtIdx, p.id);
  ensureHost(room);
  bindWs(ws, room, p);
  sendRaw(ws, {
    t: 'ok', id: p.id, shirtIdx: p.shirtIdx, minutes: room.minutes, police: room.police, dayNight: room.dayNight,
    left: roomLeftFrames(room), elapsed: roomElapsedFrames(room), players: roster(room, p.id), token: p.token, ...handshakeSimFields(room),
    build: serverBuild(), ...arenaIdField(room),
  });
  broadcast(room, { t: 'join', ...playerEntry(p) }, p.id);
  sendRaw(room.hostLink, { t: 'join', ...playerEntry(p) });
  log('join', room.code, p.id, p.name, `(${activeCount(room)}/${room.max})`);
}
function refreshLook(room, p, look) {
  p.title = look.title;
  const shirtIdx = preferredShirtIfFree(room, look.shirt, p.id);
  if (shirtIdx === null || shirtIdx === p.shirtIdx) return;
  p.shirtIdx = shirtIdx;
  if (room.sim) room.sim.setPlayerShirt(p.id, shirtIdx);
}
function bindWs(ws, room, p) {
  p.ws = ws;
  ws._room = room;
  ws._pid = p.id;
  if (!p.activeSince) p.activeSince = now();
  restartReachability(p);
}

function handleCreate(ws, m) {
  if (ws._q) return;
  const code = String(m.code || '').toUpperCase();
  if (!roomCodeAllowed(code)) { sendRaw(ws, { t: 'no', r: 'badcode' }); return; }
  if (m.qtoken) {
    const e = queue.find(x => x.qtoken === m.qtoken);
    if (e) {
      clearTimeout(e.dropTimer); e.dropTimer = null;
      e.gone = false; e.ws = ws; ws._q = true;
      log('queue resume', code, `pos ${queue.indexOf(e) + 1}`);
      sendQueued(e, queue.indexOf(e));
      pumpQueue();
      return;
    }
  }
  const existing = rooms.get(code);
  if (existing && existing.alwaysOn) { sendRaw(ws, { t: 'no', r: 'exists' }); return; }
  if (existing && !existing.ended && existing.players.size > 0) { sendRaw(ws, { t: 'no', r: 'exists' }); return; }
  if (!roomArenaFields(m)) { sendRaw(ws, { t: 'no', r: 'noarena' }); return; }
  if (liveRooms() >= MAX_ROOMS) { enqueue(ws, { ...m, code }); return; }
  createRoom(ws, m);
}
function handleJoin(ws, m) {
  const code = String(m.code || '').toUpperCase();
  const room = rooms.get(code);
  if (!room) { sendRaw(ws, { t: 'no', r: 'notfound' }); return; }
  if (m.token && room.retiredTokens && room.retiredTokens.has(m.token)) { sendRaw(ws, { t: 'end' }); return; }

  if (m.token) {
    const p = [...room.players.values()].find(pp => pp.token === m.token);
    if (p && room.ended) { sendRaw(ws, { t: 'end' }); return; }
    if (p) {
      clearTimeout(p.dropTimer); p.dropTimer = null;
      const wasGone = p.gone; p.gone = false;
      p.dev = deviceOf(m); p.build = normalizedBuild(m.build); p.rank = clampRank(m.rank);
      refreshLook(room, p, clampLook(m.look));
      ensureHost(room);
      bindWs(ws, room, p);
      sendRaw(ws, {
        t: 'ok', id: p.id, shirtIdx: p.shirtIdx, minutes: room.minutes, police: room.police, dayNight: room.dayNight,
        left: roomLeftFrames(room), elapsed: roomElapsedFrames(room), players: roster(room, p.id), token: p.token, resumed: true, ...handshakeSimFields(room),
        build: serverBuild(), ...arenaIdField(room),
      });
      if (wasGone) broadcast(room, { t: 'join', ...playerEntry(p) }, p.id);
      log('resume', room.code, p.id, p.name);
      return;
    }
  }

  if (room.ended) { sendRaw(ws, { t: 'no', r: 'notfound' }); return; }
  if (!room.public && (room.pass || '') !== String(m.pass || '')) { sendRaw(ws, { t: 'no', r: 'pass' }); return; }
  if (activeCount(room) >= room.max) { sendRaw(ws, { t: 'no', r: 'full' }); return; }
  if (room.alwaysOn && room.idle) startArenaRound(room);
  addPlayer(ws, room, m);
}
